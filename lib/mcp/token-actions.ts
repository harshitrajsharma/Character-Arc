"use server"

import { createHash, randomBytes, randomUUID } from "node:crypto"
import { z } from "zod"
import { requireVerifiedClaims } from "@/lib/auth/session"
import { evaluateStoredDeveloperKeyPolicy } from "@/lib/mcp/credential-policy"
import { prisma } from "@/lib/prisma"
import type { Prisma } from "@/generated/prisma/client"
import {
  SUPPORTED_CAPABILITY_RUNTIME_FLOOR,
  buildActiveCapabilityCatalog,
  countToolsForCapabilityGrants,
  formatCapabilityKey,
  getCapabilityIssuanceFloorStatus,
  getLegacyDeveloperKeyGrants,
  listDeveloperKeyCapabilities,
  listDeveloperKeyProfiles,
  normalizeCredentialPurpose,
  parseCapabilityGrants,
  type CapabilityGrantRef,
  type DeveloperKeyProfileKey,
} from "@/lib/tools/capability-catalog"
import { maskMcpTokenPrefix } from "./token-metadata"

const PROFILE_KEYS = [
  "read_only",
  "oauth_workspace",
  "non_destructive_authoring",
  "full_workbench",
  "custom",
] as const

const createInput = z.object({
  workspaceId: z.uuid(),
  name: z.string().trim().min(1).max(80),
  purpose: z.string().trim().max(200).nullable().optional(),
  profileKey: z.enum(PROFILE_KEYS).optional(),
  capabilityKeys: z
    .array(z.string().trim().min(3).max(130))
    .max(200)
    .optional(),
  expiresInDays: z.number().int().min(1).max(3650).nullable().optional(),
})
const revokeInput = z.object({ workspaceId: z.uuid(), tokenId: z.uuid() })
const rotateInput = z.object({
  workspaceId: z.uuid(),
  tokenId: z.uuid(),
  expiresInDays: z.number().int().min(1).max(3650).nullable().optional(),
})

function resolveRequestedTokenCapabilities(input: {
  profileKey?: DeveloperKeyProfileKey
  capabilityKeys?: string[]
}): {
  profileKey: DeveloperKeyProfileKey
  grants: CapabilityGrantRef[]
} {
  const catalog = buildActiveCapabilityCatalog()
  const profileKey: DeveloperKeyProfileKey =
    input.profileKey ??
    (input.capabilityKeys && input.capabilityKeys.length > 0
      ? "custom"
      : "oauth_workspace")

  if (profileKey === "custom") {
    const keys = input.capabilityKeys ?? []
    if (keys.length === 0) {
      throw new Error(
        "Select at least one capability when using the custom key profile."
      )
    }
    const refs: Array<{ id: string; major: number }> = []
    for (const key of keys) {
      const atIndex = key.lastIndexOf("@")
      const majorRaw = atIndex > 0 ? key.slice(atIndex + 1) : ""
      if (atIndex <= 0 || !/^\d+$/.test(majorRaw)) {
        throw new Error("One or more selected capabilities are invalid.")
      }
      refs.push({ id: key.slice(0, atIndex), major: Number(majorRaw) })
    }
    const parsed = parseCapabilityGrants(refs, {
      surface: "developer-key",
      allowEmpty: false,
      catalog,
    })
    if (!parsed.valid) {
      throw new Error(
        "One or more selected capabilities are invalid or unavailable."
      )
    }
    return { profileKey: "custom", grants: parsed.grants }
  }

  const profile = listDeveloperKeyProfiles(catalog).find(
    (item) => item.key === profileKey
  )
  if (!profile) {
    throw new Error("Choose a valid developer key profile.")
  }
  return { profileKey, grants: [...profile.grants] }
}

async function requireOwner(
  workspaceId: string,
  userId: string,
  tx: Prisma.TransactionClient
) {
  const member = await tx.workspaceMember.findFirst({
    where: { workspaceId, userId, workspace: { archivedAt: null } },
    select: { role: true },
  })
  if (member?.role !== "OWNER")
    throw new Error("Only the workspace owner can manage agent keys.")
}

export async function getDeveloperKeyCatalog(workspaceId: string) {
  if (!z.uuid().safeParse(workspaceId).success)
    throw new Error("A valid workspace is required.")
  const claims = await requireVerifiedClaims()
  const member = await prisma.workspaceMember.findFirst({
    where: { workspaceId, userId: claims.sub, workspace: { archivedAt: null } },
    select: { role: true },
  })
  if (!member) throw new Error("Workspace access is required.")
  const catalog = buildActiveCapabilityCatalog()
  return {
    role: member.role,
    issuanceFloorAllowed: getCapabilityIssuanceFloorStatus().allowed,
    profiles: listDeveloperKeyProfiles(catalog),
    capabilities: listDeveloperKeyCapabilities(catalog),
  }
}

/** The secret is returned only by this explicit owner action; only its hash and display prefix are stored. */
export async function createMcpToken(input: {
  workspaceId: string
  name: string
  purpose?: string | null
  profileKey?: DeveloperKeyProfileKey
  capabilityKeys?: string[]
  expiresInDays?: number | null
}) {
  const parsed = createInput.safeParse(input)
  if (!parsed.success)
    throw new Error(
      "Choose a key name between 1 and 80 characters and valid key settings."
    )

  const floor = getCapabilityIssuanceFloorStatus()
  if (!floor.allowed) {
    throw new Error(
      "Issuing new scoped developer keys is currently paused until the deployment runtime floor is ready."
    )
  }

  const { profileKey, grants } = resolveRequestedTokenCapabilities({
    profileKey: parsed.data.profileKey,
    capabilityKeys: parsed.data.capabilityKeys,
  })
  const purpose = normalizeCredentialPurpose(parsed.data.purpose)
  const expiresAt = parsed.data.expiresInDays
    ? new Date(Date.now() + parsed.data.expiresInDays * 86_400_000)
    : null
  const serializedGrants = grants.map(({ id, major }) => ({ id, major }))

  const claims = await requireVerifiedClaims()
  const userId = claims.sub
  const rawSecret = `mcp_sec_${randomBytes(32).toString("hex")}`
  const created = await prisma.$transaction(
    async (tx) => {
      await requireOwner(parsed.data.workspaceId, userId, tx)
      const active = await tx.mcpToken.count({
        where: { workspaceId: parsed.data.workspaceId, revokedAt: null },
      })
      if (active >= 50)
        throw new Error(
          "Revoke an unused key before creating another. A workspace supports up to 50 active keys."
        )
      return tx.mcpToken.create({
        data: {
          workspaceId: parsed.data.workspaceId,
          createdById: userId,
          name: parsed.data.name,
          purpose,
          profileKey,
          grantModel: "CAPABILITY_GRANTS",
          capabilityGrants: serializedGrants as Prisma.InputJsonValue,
          grantVersion: randomUUID(),
          minRuntimeFloor: SUPPORTED_CAPABILITY_RUNTIME_FLOOR,
          expiresAt,
          keyHash: createHash("sha256").update(rawSecret).digest("hex"),
          keyPrefix: maskMcpTokenPrefix(rawSecret),
        },
        select: {
          id: true,
          name: true,
          keyPrefix: true,
          createdAt: true,
        },
      })
    },
    { isolationLevel: "Serializable" }
  )
  return {
    ...created,
    rawSecret,
    createdAt: created.createdAt.toISOString(),
    purpose,
    profileKey,
    grantModel: "CAPABILITY_GRANTS" as const,
    isLegacy: false,
    capabilityGrants: serializedGrants,
    effectiveToolCount: countToolsForCapabilityGrants(grants, {
      surface: "developer-key",
    }),
    expiresAt: expiresAt?.toISOString() ?? null,
    isExpired: false,
    rotatedFromId: null,
  }
}

export async function listMcpTokens(workspaceId: string) {
  if (!z.uuid().safeParse(workspaceId).success)
    throw new Error("A valid workspace is required.")
  const claims = await requireVerifiedClaims()
  const member = await prisma.workspaceMember.findFirst({
    where: { workspaceId, userId: claims.sub, workspace: { archivedAt: null } },
    select: { role: true },
  })
  if (!member) throw new Error("Workspace access is required.")
  const tokens = await prisma.mcpToken.findMany({
    where: { workspaceId, revokedAt: null },
    select: {
      id: true,
      name: true,
      purpose: true,
      profileKey: true,
      keyPrefix: true,
      grantModel: true,
      capabilityGrants: true,
      minRuntimeFloor: true,
      expiresAt: true,
      rotatedFromId: true,
      createdAt: true,
      lastUsedAt: true,
    },
    orderBy: { createdAt: "desc" },
    take: 100,
  })
  const catalog = buildActiveCapabilityCatalog()
  const entryByKey = new Map(catalog.map((entry) => [entry.key, entry]))
  const now = new Date()

  return tokens.map((token) => {
    const grantModel =
      token.grantModel === "CAPABILITY_GRANTS"
        ? ("CAPABILITY_GRANTS" as const)
        : ("LEGACY_COMPAT" as const)
    const policy = evaluateStoredDeveloperKeyPolicy(token, { now })
    const effectiveGrants = policy.valid
      ? policy.capabilityGrants ??
        (grantModel === "LEGACY_COMPAT"
          ? getLegacyDeveloperKeyGrants(catalog)
          : [])
      : []
    const isExpired = Boolean(
      token.expiresAt && token.expiresAt.getTime() <= now.getTime()
    )
    return {
      id: token.id,
      name: token.name,
      purpose: token.purpose ?? null,
      profileKey:
        token.profileKey ??
        (grantModel === "LEGACY_COMPAT" ? "legacy_full" : "custom"),
      keyPrefix: maskMcpTokenPrefix(token.keyPrefix),
      grantModel,
      isLegacy: grantModel === "LEGACY_COMPAT",
      capabilityGrants: effectiveGrants.map(({ id, major }) => {
        const key = formatCapabilityKey({ id, major })
        const entry = entryByKey.get(key)
        return {
          id,
          major,
          key,
          title: entry?.title ?? key,
          effect: entry?.effect ?? "read",
        }
      }),
      effectiveToolCount: policy.valid
        ? countToolsForCapabilityGrants(effectiveGrants, {
            surface: "developer-key",
            role: member.role,
            grantModel,
            catalog,
          })
        : 0,
      expiresAt: token.expiresAt?.toISOString() ?? null,
      isExpired,
      rotatedFromId: token.rotatedFromId ?? null,
      createdAt: token.createdAt.toISOString(),
      lastUsedAt: token.lastUsedAt?.toISOString() ?? null,
    }
  })
}

export async function rotateMcpToken(input: {
  workspaceId: string
  tokenId: string
  expiresInDays?: number | null
}) {
  const parsed = rotateInput.safeParse(input)
  if (!parsed.success)
    throw new Error("A valid workspace, key, and expiry setting are required.")

  const floor = getCapabilityIssuanceFloorStatus()
  if (!floor.allowed) {
    throw new Error(
      "Rotating developer keys is currently paused until the deployment runtime floor is ready."
    )
  }

  const claims = await requireVerifiedClaims()
  const rawSecret = `mcp_sec_${randomBytes(32).toString("hex")}`
  const now = new Date()

  const rotated = await prisma.$transaction(
    async (tx) => {
      await requireOwner(parsed.data.workspaceId, claims.sub, tx)
      const existing = await tx.mcpToken.findFirst({
        where: {
          id: parsed.data.tokenId,
          workspaceId: parsed.data.workspaceId,
          revokedAt: null,
        },
        select: {
          id: true,
          name: true,
          purpose: true,
          profileKey: true,
          grantModel: true,
          capabilityGrants: true,
          minRuntimeFloor: true,
          expiresAt: true,
        },
      })
      if (!existing) {
        throw new Error("The key is no longer active in this workspace.")
      }
      const existingFloor = existing.minRuntimeFloor ?? 1
      if (
        !Number.isInteger(existingFloor) ||
        existingFloor < 1 ||
        existingFloor > SUPPORTED_CAPABILITY_RUNTIME_FLOOR
      ) {
        throw new Error(
          "This key requires a newer runtime floor and cannot be rotated on this deployment."
        )
      }
      const existingExpired =
        existing.expiresAt !== null &&
        existing.expiresAt !== undefined &&
        existing.expiresAt.getTime() <= now.getTime()
      if (existingExpired && parsed.data.expiresInDays === undefined) {
        throw new Error(
          "This key has expired. Choose a new expiration setting before rotating it."
        )
      }

      const catalog = buildActiveCapabilityCatalog()
      let resolvedGrants: CapabilityGrantRef[]
      let resolvedProfileKey = existing.profileKey
      if (existing.grantModel === "LEGACY_COMPAT") {
        if (
          existing.capabilityGrants !== null &&
          existing.capabilityGrants !== undefined
        ) {
          const currentParsed = parseCapabilityGrants(
            existing.capabilityGrants,
            { surface: "developer-key", allowEmpty: false, catalog }
          )
          if (!currentParsed.valid) {
            throw new Error(
              "This key holds invalid capability grants and cannot be rotated."
            )
          }
          resolvedGrants = currentParsed.grants
        } else {
          resolvedGrants = getLegacyDeveloperKeyGrants(catalog)
        }
        resolvedProfileKey = resolvedProfileKey ?? "full_workbench"
      } else {
        const currentParsed = parseCapabilityGrants(existing.capabilityGrants, {
          surface: "developer-key",
          allowEmpty: false,
          catalog,
        })
        if (!currentParsed.valid) {
          throw new Error(
            "This key holds unsupported capability grants and cannot be rotated."
          )
        }
        resolvedGrants = currentParsed.grants
        resolvedProfileKey = resolvedProfileKey ?? "custom"
      }

      const nextExpiresAt =
        parsed.data.expiresInDays !== undefined
          ? parsed.data.expiresInDays
            ? new Date(Date.now() + parsed.data.expiresInDays * 86_400_000)
            : null
          : existing.expiresAt

      const revoked = await tx.mcpToken.updateMany({
        where: {
          id: existing.id,
          workspaceId: parsed.data.workspaceId,
          revokedAt: null,
        },
        data: { revokedAt: now },
      })
      if (!revoked.count) {
        throw new Error("The key was already rotated or revoked concurrently.")
      }

      const serializedGrants = resolvedGrants.map(({ id, major }) => ({
        id,
        major,
      }))
      const replacement = await tx.mcpToken.create({
        data: {
          workspaceId: parsed.data.workspaceId,
          createdById: claims.sub,
          name: existing.name,
          purpose: existing.purpose,
          profileKey: resolvedProfileKey,
          grantModel: "CAPABILITY_GRANTS",
          capabilityGrants: serializedGrants as Prisma.InputJsonValue,
          grantVersion: randomUUID(),
          minRuntimeFloor: SUPPORTED_CAPABILITY_RUNTIME_FLOOR,
          expiresAt: nextExpiresAt,
          rotatedFromId: existing.id,
          keyHash: createHash("sha256").update(rawSecret).digest("hex"),
          keyPrefix: maskMcpTokenPrefix(rawSecret),
        },
        select: {
          id: true,
          name: true,
          keyPrefix: true,
          createdAt: true,
        },
      })

      return {
        replacement,
        existingId: existing.id,
        purpose: existing.purpose ?? null,
        profileKey: resolvedProfileKey,
        grants: resolvedGrants,
        serializedGrants,
        expiresAt: nextExpiresAt,
      }
    },
    { isolationLevel: "Serializable" }
  )

  return {
    ...rotated.replacement,
    rawSecret,
    createdAt: rotated.replacement.createdAt.toISOString(),
    purpose: rotated.purpose,
    profileKey: rotated.profileKey,
    grantModel: "CAPABILITY_GRANTS" as const,
    isLegacy: false,
    capabilityGrants: rotated.serializedGrants,
    effectiveToolCount: countToolsForCapabilityGrants(rotated.grants, {
      surface: "developer-key",
    }),
    expiresAt: rotated.expiresAt?.toISOString() ?? null,
    isExpired: false,
    rotatedFromId: rotated.existingId,
  }
}

export async function revokeMcpToken(input: {
  workspaceId: string
  tokenId: string
}) {
  const parsed = revokeInput.safeParse(input)
  if (!parsed.success)
    throw new Error("A valid workspace and key are required.")
  const claims = await requireVerifiedClaims()
  const result = await prisma.$transaction(async (tx) => {
    await requireOwner(parsed.data.workspaceId, claims.sub, tx)
    return tx.mcpToken.updateMany({
      where: {
        id: parsed.data.tokenId,
        workspaceId: parsed.data.workspaceId,
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    })
  })
  if (!result.count)
    throw new Error("The active key is no longer available in this workspace.")
  return { success: true }
}
