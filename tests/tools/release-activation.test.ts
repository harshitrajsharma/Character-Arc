// @ts-expect-error Bun supplies this module in test runs.
import { describe, expect, test } from "bun:test"
import type { Prisma } from "@/generated/prisma/client"
import { BlockKind, RelationCardinality } from "@/generated/prisma/enums"
import { changeInstalledRelease } from "@/lib/tools/release-activation"
import { listTrustedToolReleases } from "@/lib/tools/registry"

type StoredRelease = {
  id: string
  toolDefinitionId: string
  version: string
  status: string
  schemaVersion: number
  manifest: unknown
}

type StoredRun = {
  id: string
  workspaceId: string
  installationId: string
  toolReleaseId: string
  actionKey: string
  invocationSource: string
  status: string
  payload: { output: Record<string, unknown> }
}

function toBlockKind(kind: string): BlockKind {
  if (kind === "entity") return BlockKind.ENTITY
  if (kind === "container") return BlockKind.CONTAINER
  return BlockKind.CONTENT
}

function toCardinality(cardinality: string): RelationCardinality {
  if (cardinality === "one_to_one") return RelationCardinality.ONE_TO_ONE
  if (cardinality === "one_to_many") return RelationCardinality.ONE_TO_MANY
  return RelationCardinality.MANY_TO_MANY
}

function createReleaseActivationHarness(opts: {
  toolKey: string
  initialVersion: string
  installationStatus?: string
  tamperReleaseVersion?: string
  tamperTargetSchemaVersion?: number
  unpublishedTargetVersion?: string
  unpublishedCurrent?: boolean
}) {
  const workspaceId = "11111111-1111-4111-8111-111111111111"
  const installationId = "22222222-2222-4222-8222-222222222222"
  const toolDefinitionId = "33333333-3333-4333-8333-333333333333"

  const releasesByVersion = new Map<string, StoredRelease>()
  const releasesById = new Map<string, StoredRelease>()
  const blockTypes = new Map<
    string,
    {
      id: string
      key: string
      toolDefinitionId: string
      kind: BlockKind
      schemaVersion: number
      isSystem: boolean
    }
  >()
  const relationTypes = new Map<
    string,
    {
      id: string
      key: string
      sourceBlockTypeId: string
      targetBlockTypeId: string
      cardinality: RelationCardinality
      isSystem: boolean
    }
  >()

  const trustedForTool = listTrustedToolReleases({ includePaused: true }).filter(
    (entry) => entry.manifest.tool.key === opts.toolKey
  )

  let seq = 1
  for (const trusted of trustedForTool) {
    const manifestClone = structuredClone(trusted.manifest) as {
      tool: { description: string }
      release: { version: string; schemaVersion: number }
    }
    if (opts.tamperReleaseVersion === trusted.manifest.release.version) {
      manifestClone.tool.description = "TAMPERED DESCRIPTION"
    }
    const releaseId = `44444444-4444-4444-8444-${String(seq++).padStart(12, "0")}`
    const isCurrentUnpublished =
      opts.unpublishedCurrent &&
      trusted.manifest.release.version === opts.initialVersion
    const isTargetUnpublished =
      opts.unpublishedTargetVersion === trusted.manifest.release.version
    const row: StoredRelease = {
      id: releaseId,
      toolDefinitionId,
      version: trusted.manifest.release.version,
      status: isCurrentUnpublished || isTargetUnpublished ? "DRAFT" : "PUBLISHED",
      schemaVersion:
        opts.tamperTargetSchemaVersion !== undefined &&
        trusted.manifest.release.version !== opts.initialVersion
          ? opts.tamperTargetSchemaVersion
          : trusted.manifest.release.schemaVersion,
      manifest: manifestClone,
    }
    releasesByVersion.set(row.version, row)
    releasesById.set(row.id, row)

    for (const block of trusted.manifest.blockTypes) {
      if (!blockTypes.has(block.key)) {
        blockTypes.set(block.key, {
          id: `bt-${block.key}`,
          key: block.key,
          toolDefinitionId,
          kind: toBlockKind(block.kind),
          schemaVersion: block.schemaVersion,
          isSystem: false,
        })
      }
    }
    for (const relation of trusted.manifest.relationTypes) {
      if (!relationTypes.has(relation.key)) {
        const src = blockTypes.get(relation.sourceBlockTypeKey)!
        const tgt = blockTypes.get(relation.targetBlockTypeKey)!
        relationTypes.set(relation.key, {
          id: `rt-${relation.key}`,
          key: relation.key,
          sourceBlockTypeId: src.id,
          targetBlockTypeId: tgt.id,
          cardinality: toCardinality(relation.cardinality),
          isSystem: false,
        })
      }
    }
  }

  const initialRelease = releasesByVersion.get(opts.initialVersion)
  if (!initialRelease) {
    throw new Error(`Missing release ${opts.toolKey}@${opts.initialVersion}`)
  }

  let installation = {
    id: installationId,
    workspaceId,
    toolDefinitionId,
    status: opts.installationStatus ?? "ACTIVE",
    toolReleaseId: initialRelease.id,
    updatedAt: new Date("2026-12-17T00:00:00.000Z"),
  }
  const runs = new Map<string, StoredRun>()

  const tx = {
    toolInstallation: {
      findFirst: async (args: {
        where: {
          id: string
          workspaceId: string
          status: string
        }
      }) => {
        if (
          args.where.id !== installation.id ||
          args.where.workspaceId !== installation.workspaceId ||
          args.where.status !== installation.status
        ) {
          return null
        }
        return {
          ...installation,
          toolDefinition: { key: opts.toolKey },
          toolRelease: releasesById.get(installation.toolReleaseId)!,
        }
      },
      updateMany: async (args: {
        where: {
          id: string
          workspaceId: string
          status: string
          toolReleaseId: string
          updatedAt: Date
        }
        data: {
          toolReleaseId: string
          updatedAt: Date
        }
      }) => {
        if (
          args.where.id !== installation.id ||
          args.where.workspaceId !== installation.workspaceId ||
          args.where.status !== installation.status ||
          args.where.toolReleaseId !== installation.toolReleaseId ||
          args.where.updatedAt.getTime() !== installation.updatedAt.getTime()
        ) {
          return { count: 0 }
        }
        installation = {
          ...installation,
          toolReleaseId: args.data.toolReleaseId,
          updatedAt: args.data.updatedAt,
        }
        return { count: 1 }
      },
    },
    toolRelease: {
      findUnique: async (args: {
        where: {
          toolDefinitionId_version: { toolDefinitionId: string; version: string }
        }
      }) => {
        const key = args.where.toolDefinitionId_version
        if (key.toolDefinitionId !== toolDefinitionId) return null
        return releasesByVersion.get(key.version) ?? null
      },
    },
    blockType: {
      findUnique: async (args: { where: { key: string } }) =>
        blockTypes.get(args.where.key) ?? null,
    },
    blockRelationType: {
      findUnique: async (args: { where: { key: string } }) =>
        relationTypes.get(args.where.key) ?? null,
    },
    toolRun: {
      findFirst: async (args: {
        where: {
          id: string
          installationId: string
          workspaceId: string
          actionKey: string
          invocationSource: string
          status: string
        }
      }) => {
        const run = runs.get(args.where.id)
        if (!run) return null
        if (
          run.installationId !== args.where.installationId ||
          run.workspaceId !== args.where.workspaceId ||
          run.actionKey !== args.where.actionKey ||
          run.invocationSource !== args.where.invocationSource ||
          run.status !== args.where.status
        ) {
          return null
        }
        return {
          toolReleaseId: run.toolReleaseId,
          payload: run.payload,
        }
      },
      create: async (args: {
        data: {
          id: string
          workspaceId: string
          installationId: string
          toolReleaseId: string
          actionKey: string
          invocationSource: string
          status: string
          payload: { create: { output: Record<string, unknown> } }
        }
      }) => {
        runs.set(args.data.id, {
          id: args.data.id,
          workspaceId: args.data.workspaceId,
          installationId: args.data.installationId,
          toolReleaseId: args.data.toolReleaseId,
          actionKey: args.data.actionKey,
          invocationSource: args.data.invocationSource,
          status: args.data.status,
          payload: { output: args.data.payload.create.output },
        })
        return runs.get(args.data.id)!
      },
    },
    $queryRaw: async () => [{ role: "postgres" }],
  } as unknown as Prisma.TransactionClient

  return {
    workspaceId,
    installationId,
    tx,
    getInstallation: () => installation,
    getCurrentVersion: () =>
      releasesById.get(installation.toolReleaseId)!.version,
    getRuns: () => [...runs.values()],
  }
}

describe("changeInstalledRelease cross-handler-version cutover and fail-closed safety", () => {
  test("allows reviewed bridge upgrades and rollbacks across distinct handler versions", async () => {
    for (const [toolKey, fromVersion, toVersion] of [
      ["core.exam-prep", "1.12.0", "1.14.0"],
      ["core.exam-prep", "1.13.0", "1.14.0"],
      ["core.exam-prep", "1.12.0", "1.15.0"],
      ["core.exam-prep", "1.13.0", "1.15.0"],
      ["core.exam-prep", "1.14.0", "1.15.0"],
      ["core.exam-prep", "1.12.0", "1.16.0"],
      ["core.exam-prep", "1.13.0", "1.16.0"],
      ["core.exam-prep", "1.14.0", "1.16.0"],
      ["core.exam-prep", "1.15.0", "1.16.0"],
      ["core.exam-prep", "1.12.0", "1.17.0"],
      ["core.exam-prep", "1.13.0", "1.17.0"],
      ["core.exam-prep", "1.14.0", "1.17.0"],
      ["core.exam-prep", "1.15.0", "1.17.0"],
      ["core.exam-prep", "1.16.0", "1.17.0"],
      ["core.mock-tests", "1.4.0", "1.6.0"],
      ["core.mock-tests", "1.4.1", "1.6.0"],
      ["core.mock-tests", "1.5.0", "1.6.0"],
      ["core.mock-tests", "1.4.0", "1.7.0"],
      ["core.mock-tests", "1.4.1", "1.7.0"],
      ["core.mock-tests", "1.5.0", "1.7.0"],
      ["core.mock-tests", "1.6.0", "1.7.0"],
      ["core.mock-tests", "1.4.0", "1.8.0"],
      ["core.mock-tests", "1.4.1", "1.8.0"],
      ["core.mock-tests", "1.5.0", "1.8.0"],
      ["core.mock-tests", "1.6.0", "1.8.0"],
      ["core.mock-tests", "1.7.0", "1.8.0"],
      ["core.mock-tests", "1.4.0", "1.9.0"],
      ["core.mock-tests", "1.4.1", "1.9.0"],
      ["core.mock-tests", "1.5.0", "1.9.0"],
      ["core.mock-tests", "1.6.0", "1.9.0"],
      ["core.mock-tests", "1.7.0", "1.9.0"],
      ["core.mock-tests", "1.8.0", "1.9.0"],
      ["core.mock-tests", "1.4.0", "1.10.0"],
      ["core.mock-tests", "1.4.1", "1.10.0"],
      ["core.mock-tests", "1.5.0", "1.10.0"],
      ["core.mock-tests", "1.6.0", "1.10.0"],
      ["core.mock-tests", "1.7.0", "1.10.0"],
      ["core.mock-tests", "1.8.0", "1.10.0"],
      ["core.mock-tests", "1.9.0", "1.10.0"],
      ["core.mock-tests", "1.4.0", "1.11.0"],
      ["core.mock-tests", "1.4.1", "1.11.0"],
      ["core.mock-tests", "1.5.0", "1.11.0"],
      ["core.mock-tests", "1.6.0", "1.11.0"],
      ["core.mock-tests", "1.7.0", "1.11.0"],
      ["core.mock-tests", "1.8.0", "1.11.0"],
      ["core.mock-tests", "1.9.0", "1.11.0"],
      ["core.mock-tests", "1.10.0", "1.11.0"],
      ["core.mock-tests", "1.4.0", "1.12.0"],
      ["core.mock-tests", "1.4.1", "1.12.0"],
      ["core.mock-tests", "1.5.0", "1.12.0"],
      ["core.mock-tests", "1.6.0", "1.12.0"],
      ["core.mock-tests", "1.7.0", "1.12.0"],
      ["core.mock-tests", "1.8.0", "1.12.0"],
      ["core.mock-tests", "1.9.0", "1.12.0"],
      ["core.mock-tests", "1.10.0", "1.12.0"],
      ["core.mock-tests", "1.11.0", "1.12.0"],
      ["core.mock-tests", "1.4.0", "1.13.0"],
      ["core.mock-tests", "1.4.1", "1.13.0"],
      ["core.mock-tests", "1.5.0", "1.13.0"],
      ["core.mock-tests", "1.6.0", "1.13.0"],
      ["core.mock-tests", "1.7.0", "1.13.0"],
      ["core.mock-tests", "1.8.0", "1.13.0"],
      ["core.mock-tests", "1.9.0", "1.13.0"],
      ["core.mock-tests", "1.10.0", "1.13.0"],
      ["core.mock-tests", "1.11.0", "1.13.0"],
      ["core.mock-tests", "1.12.0", "1.13.0"],
      ["core.mock-tests", "1.4.0", "1.4.1"],
    ] as const) {
      const harness = createReleaseActivationHarness({
        toolKey,
        initialVersion: fromVersion,
      })

      const activated = await changeInstalledRelease(harness.tx, {
        workspaceId: harness.workspaceId,
        installationId: harness.installationId,
        expectedVersion: fromVersion,
        version: toVersion,
      })

      expect(activated.previousVersion).toBe(fromVersion)
      expect(activated.version).toBe(toVersion)
      expect(harness.getCurrentVersion()).toBe(toVersion)

      const rolledBack = await changeInstalledRelease(harness.tx, {
        workspaceId: harness.workspaceId,
        installationId: harness.installationId,
        receiptId: activated.receiptId,
      })

      expect(rolledBack.previousVersion).toBe(toVersion)
      expect(rolledBack.version).toBe(fromVersion)
      expect(rolledBack.activationReceiptId).toBe(activated.receiptId)
      expect(harness.getCurrentVersion()).toBe(fromVersion)
      expect(harness.getRuns().map((r) => r.actionKey)).toEqual([
        "registry.release.activate",
        "registry.release.rollback",
      ])
    }
  })

  test("rejects unreviewed release transitions and does not mutate installation", async () => {
    for (const [toolKey, fromVersion, unreviewedTarget] of [
      ["core.exam-prep", "1.12.0", "1.13.0"],
      ["core.exam-prep", "1.13.0", "1.12.0"],
      ["core.mock-tests", "1.4.0", "1.5.0"],
      ["core.mock-tests", "1.4.1", "1.5.0"],
      ["core.mock-tests", "1.5.0", "1.4.0"],
    ] as const) {
      const harness = createReleaseActivationHarness({
        toolKey,
        initialVersion: fromVersion,
      })

      await expect(
        changeInstalledRelease(harness.tx, {
          workspaceId: harness.workspaceId,
          installationId: harness.installationId,
          expectedVersion: fromVersion,
          version: unreviewedTarget,
        })
      ).rejects.toThrow("reviewed controlled cutover")

      expect(harness.getCurrentVersion()).toBe(fromVersion)
      expect(harness.getRuns()).toHaveLength(0)
    }
  })

  test("fails closed on tampered current/target manifests, schema mismatch, unpublished releases, stale version, and stale receipt", async () => {
    const tamperedCurrent = createReleaseActivationHarness({
      toolKey: "core.mock-tests",
      initialVersion: "1.4.0",
      tamperReleaseVersion: "1.4.0",
    })
    await expect(
      changeInstalledRelease(tamperedCurrent.tx, {
        workspaceId: tamperedCurrent.workspaceId,
        installationId: tamperedCurrent.installationId,
        expectedVersion: "1.4.0",
        version: "1.6.0",
      })
    ).rejects.toThrow("exact reviewed compatible artifacts")

    const tamperedTarget = createReleaseActivationHarness({
      toolKey: "core.mock-tests",
      initialVersion: "1.4.0",
      tamperReleaseVersion: "1.6.0",
    })
    await expect(
      changeInstalledRelease(tamperedTarget.tx, {
        workspaceId: tamperedTarget.workspaceId,
        installationId: tamperedTarget.installationId,
        expectedVersion: "1.4.0",
        version: "1.6.0",
      })
    ).rejects.toThrow("differs from the trusted artifact")

    const unpublishedTarget = createReleaseActivationHarness({
      toolKey: "core.exam-prep",
      initialVersion: "1.12.0",
      unpublishedTargetVersion: "1.14.0",
    })
    await expect(
      changeInstalledRelease(unpublishedTarget.tx, {
        workspaceId: unpublishedTarget.workspaceId,
        installationId: unpublishedTarget.installationId,
        expectedVersion: "1.12.0",
        version: "1.14.0",
      })
    ).rejects.toThrow("unpublished, unavailable, or differs")

    const schemaMismatch = createReleaseActivationHarness({
      toolKey: "core.exam-prep",
      initialVersion: "1.12.0",
      tamperTargetSchemaVersion: 99,
    })
    await expect(
      changeInstalledRelease(schemaMismatch.tx, {
        workspaceId: schemaMismatch.workspaceId,
        installationId: schemaMismatch.installationId,
        expectedVersion: "1.12.0",
        version: "1.14.0",
      })
    ).rejects.toThrow("differs from the trusted artifact")

    const staleReceiptHarness = createReleaseActivationHarness({
      toolKey: "core.exam-prep",
      initialVersion: "1.12.0",
    })
    const firstActivation = await changeInstalledRelease(staleReceiptHarness.tx, {
      workspaceId: staleReceiptHarness.workspaceId,
      installationId: staleReceiptHarness.installationId,
      expectedVersion: "1.12.0",
      version: "1.14.0",
    })
    await changeInstalledRelease(staleReceiptHarness.tx, {
      workspaceId: staleReceiptHarness.workspaceId,
      installationId: staleReceiptHarness.installationId,
      expectedVersion: "1.14.0",
      version: "1.12.0",
    })
    // Replaying the superseded activation receipt after state already moved back must fail.
    await expect(
      changeInstalledRelease(staleReceiptHarness.tx, {
        workspaceId: staleReceiptHarness.workspaceId,
        installationId: staleReceiptHarness.installationId,
        receiptId: firstActivation.receiptId,
      })
    ).rejects.toThrow("Activation receipt does not match")
  })
})
