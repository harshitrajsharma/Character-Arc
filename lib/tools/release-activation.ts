import { createHash, randomUUID } from "node:crypto"
import type { Prisma } from "@/generated/prisma/client"
import { canonicalJson, matchesTrustedManifest } from "./manifest-identity"
import { ensureReleaseBlocks, ensureReleaseRelations } from "./release-metadata"
import { canChangeInstalledRelease, getTrustedToolRelease } from "./registry"

const activateAction = "registry.release.activate"
const rollbackAction = "registry.release.rollback"
const recoverAction = "registry.release.recover-inactive"

export type ReleaseChange =
  | {
      workspaceId: string
      installationId: string
      expectedVersion: string
      version: string
      recover?: {
        status: "DISABLED" | "REMOVED"
        releaseId: string
        fingerprint: string
      }
    }
  | { workspaceId: string; installationId: string; receiptId: string }

export async function changeInstalledRelease(
  tx: Prisma.TransactionClient,
  request: ReleaseChange
) {
  const recovery = "expectedVersion" in request ? request.recover : undefined
  const expectedStatus = recovery?.status ?? "ACTIVE"
  const installation = await tx.toolInstallation.findFirst({
    where: {
      id: request.installationId,
      workspaceId: request.workspaceId,
      status: expectedStatus,
      workspace: { archivedAt: null },
      toolDefinition: { enabled: true },
    },
    include: { toolDefinition: { select: { key: true } }, toolRelease: true },
  })
  if (!installation)
    throw new Error(
      "Selected installation is unavailable in the expected state."
    )
  const toolKey = installation.toolDefinition.key
  const current = installation.toolRelease
  let targetVersion: string
  let targetId: string | undefined
  let activationReceiptId: string | null = null

  if ("receiptId" in request) {
    const receipt = await tx.toolRun.findFirst({
      where: {
        id: request.receiptId,
        installationId: installation.id,
        workspaceId: installation.workspaceId,
        actionKey: activateAction,
        invocationSource: "registry",
        status: "SUCCEEDED",
      },
      select: { toolReleaseId: true, payload: { select: { output: true } } },
    })
    const data = receipt?.payload?.output
    if (
      !receipt ||
      receipt.toolReleaseId !== current.id ||
      !data ||
      typeof data !== "object" ||
      Array.isArray(data) ||
      data.updatedAt !== installation.updatedAt.toISOString() ||
      typeof data.previousVersion !== "string" ||
      typeof data.previousReleaseId !== "string"
    ) {
      throw new Error(
        "Activation receipt does not match the current installation state."
      )
    }
    targetVersion = data.previousVersion
    targetId = data.previousReleaseId
    activationReceiptId = request.receiptId
  } else {
    if (current.version !== request.expectedVersion)
      throw new Error(
        "Installation release changed. Read the current state before activating."
      )
    targetVersion = request.version
  }

  const trustedCurrent = getTrustedToolRelease(toolKey, current.version)
  const trustedNext = getTrustedToolRelease(toolKey, targetVersion)
  if (
    recovery &&
    (current.id !== recovery.releaseId ||
      current.toolDefinitionId !== installation.toolDefinitionId ||
      createHash("sha256")
        .update(canonicalJson(current.manifest))
        .digest("hex") !== recovery.fingerprint ||
      (trustedCurrent &&
        matchesTrustedManifest(current.manifest, trustedCurrent.manifest)))
  )
    throw new Error(
      "Inactive recovery source does not match the reviewed historical artifact."
    )
  if (
    !trustedNext ||
    (!recovery &&
      (!trustedCurrent ||
        trustedCurrent.handlerVersion !== trustedNext.handlerVersion ||
        current.status !== "PUBLISHED" ||
        current.toolDefinitionId !== installation.toolDefinitionId ||
        current.schemaVersion !==
          trustedCurrent.manifest.release.schemaVersion ||
        !matchesTrustedManifest(current.manifest, trustedCurrent.manifest)))
  ) {
    throw new Error(
      "Current and target releases must be exact reviewed compatible artifacts."
    )
  }
  if (
    !recovery &&
    !canChangeInstalledRelease(toolKey, current.version, targetVersion)
  )
    throw new Error(
      "This release transition requires a reviewed controlled cutover."
    )

  const next = await tx.toolRelease.findUnique({
    where: {
      toolDefinitionId_version: {
        toolDefinitionId: installation.toolDefinitionId,
        version: targetVersion,
      },
    },
  })
  if (
    !next ||
    (targetId && next.id !== targetId) ||
    next.status !== "PUBLISHED" ||
    next.schemaVersion !== trustedNext.manifest.release.schemaVersion ||
    !matchesTrustedManifest(next.manifest, trustedNext.manifest)
  ) {
    throw new Error(
      "Target release is unpublished, unavailable, or differs from the trusted artifact."
    )
  }

  await ensureReleaseBlocks(
    tx,
    installation.toolDefinitionId,
    trustedNext.manifest
  )
  await ensureReleaseRelations(tx, trustedNext.manifest)
  if (!recovery && trustedCurrent) {
    await ensureReleaseBlocks(
      tx,
      installation.toolDefinitionId,
      trustedCurrent.manifest
    )
    await ensureReleaseRelations(tx, trustedCurrent.manifest)
  }

  const updatedAt = new Date(
    Math.max(Date.now(), installation.updatedAt.getTime() + 1)
  )
  const change = await tx.toolInstallation.updateMany({
    where: {
      id: installation.id,
      workspaceId: installation.workspaceId,
      status: expectedStatus,
      toolReleaseId: current.id,
      updatedAt: installation.updatedAt,
      toolDefinition: { enabled: true },
      workspace: { archivedAt: null },
    },
    data: { toolReleaseId: next.id, updatedAt },
  })
  if (change.count !== 1)
    throw new Error(
      "Installation changed concurrently. No activation committed."
    )

  const [operator] = await tx.$queryRaw<
    Array<{ role: string }>
  >`SELECT current_user AS role`
  const receiptId = randomUUID()
  const receipt = {
    previousReleaseId: current.id,
    previousVersion: current.version,
    releaseId: next.id,
    version: next.version,
    updatedAt: updatedAt.toISOString(),
    activationReceiptId,
    status: expectedStatus,
  }
  await tx.toolRun.create({
    data: {
      id: receiptId,
      workspaceId: installation.workspaceId,
      installationId: installation.id,
      toolReleaseId: next.id,
      actionKey: recovery
        ? recoverAction
        : activationReceiptId
          ? rollbackAction
          : activateAction,
      handlerVersion: "registry.1",
      invocationSource: "registry",
      status: "SUCCEEDED",
      idempotencyKey: `registry-${receiptId}`,
      inputHash: createHash("sha256")
        .update(canonicalJson(request))
        .digest("hex"),
      manifestHash: createHash("sha256")
        .update(canonicalJson(next.manifest))
        .digest("hex"),
      startedAt: updatedAt,
      completedAt: updatedAt,
      payload: {
        create: {
          input: { ...request, databaseRole: operator.role },
          output: receipt,
        },
      },
    },
  })
  return { receiptId, ...receipt }
}
