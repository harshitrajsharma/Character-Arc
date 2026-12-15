import {
  BlockKind,
  RelationCardinality,
  ToolReleaseStatus,
} from "../../generated/prisma/enums"
import { config } from "dotenv"
import { getTrustedToolRelease, listFirstPartyToolManifests } from "./registry"
import { matchesTrustedManifest } from "./manifest-identity"
import type { Prisma } from "@/generated/prisma/client"
import type { ToolManifest } from "./contracts"
import { pathToFileURL } from "node:url"
import { openReleaseDatabase } from "./release-database"

export async function publishTrustedReleases(
  tx: Prisma.TransactionClient,
  manifests: readonly ToolManifest[]
) {
  for (const manifest of manifests) {
    const trusted = getTrustedToolRelease(
      manifest.tool.key,
      manifest.release.version
    )
    if (!trusted || !matchesTrustedManifest(manifest, trusted.manifest))
      throw new Error(
        "Registry publication requires an exact trusted manifest."
      )
    // 1. Upsert Tool Definition
    const toolDef = await tx.toolDefinition.upsert({
      where: { key: manifest.tool.key },
      update: {
        name: manifest.tool.name,
        description: manifest.tool.description,
        icon: manifest.tool.icon,
      },
      create: {
        key: manifest.tool.key,
        name: manifest.tool.name,
        description: manifest.tool.description,
        icon: manifest.tool.icon,
        enabled: true,
      },
    })

    const identity = {
      toolDefinitionId: toolDef.id,
      version: manifest.release.version,
    }
    const published = await tx.toolRelease.upsert({
      where: { toolDefinitionId_version: identity },
      update: {},
      create: {
        ...identity,
        schemaVersion: manifest.release.schemaVersion,
        status: ToolReleaseStatus.PUBLISHED,
        manifest: JSON.parse(JSON.stringify(manifest)),
        publishedAt: new Date(),
      },
    })
    if (
      published.schemaVersion !== manifest.release.schemaVersion ||
      !matchesTrustedManifest(published.manifest, manifest) ||
      published.status === "DEPRECATED"
    ) {
      throw new Error(
        `Published release conflict for ${manifest.tool.key}@${manifest.release.version}. Stage a new version.`
      )
    }
    if (published.status === "DRAFT") {
      const staged = await tx.toolRelease.updateMany({
        where: {
          id: published.id,
          status: "DRAFT",
          manifest: { equals: published.manifest! },
        },
        data: { status: "PUBLISHED", publishedAt: new Date() },
      })
      if (staged.count !== 1)
        throw new Error("Staged release changed during publication.")
    }

    // 3. Upsert Block Types
    for (const bt of manifest.blockTypes) {
      await tx.blockType.upsert({
        where: { key: bt.key },
        update: {
          name: bt.name,
          description: bt.description,
          kind:
            bt.kind === "entity"
              ? BlockKind.ENTITY
              : bt.kind === "container"
                ? BlockKind.CONTAINER
                : BlockKind.CONTENT,
          schemaVersion: bt.schemaVersion,
          isSystem: false,
        },
        create: {
          key: bt.key,
          toolDefinitionId: toolDef.id,
          name: bt.name,
          description: bt.description,
          kind:
            bt.kind === "entity"
              ? BlockKind.ENTITY
              : bt.kind === "container"
                ? BlockKind.CONTAINER
                : BlockKind.CONTENT,
          schemaVersion: bt.schemaVersion,
          isSystem: false,
        },
      })
    }
  }

  // 4. Upsert Relation Types (Requires second pass so source/target blocks are guaranteed to exist)
  for (const manifest of manifests) {
    for (const rt of manifest.relationTypes) {
      const sourceBlock = await tx.blockType.findUnique({
        where: { key: rt.sourceBlockTypeKey },
      })
      const targetBlock = await tx.blockType.findUnique({
        where: { key: rt.targetBlockTypeKey },
      })

      if (!sourceBlock || !targetBlock) {
        throw new Error(
          `Cannot publish relation ${rt.key}: source or target missing.`
        )
      }

      await tx.blockRelationType.upsert({
        where: { key: rt.key },
        update: {
          name: rt.name,
          description: rt.description,
          cardinality:
            rt.cardinality === "one_to_one"
              ? RelationCardinality.ONE_TO_ONE
              : rt.cardinality === "one_to_many"
                ? RelationCardinality.ONE_TO_MANY
                : RelationCardinality.MANY_TO_MANY,
        },
        create: {
          key: rt.key,
          sourceBlockTypeId: sourceBlock.id,
          targetBlockTypeId: targetBlock.id,
          name: rt.name,
          description: rt.description,
          cardinality:
            rt.cardinality === "one_to_one"
              ? RelationCardinality.ONE_TO_ONE
              : rt.cardinality === "one_to_many"
                ? RelationCardinality.ONE_TO_MANY
                : RelationCardinality.MANY_TO_MANY,
          isSystem: false,
        },
      })
    }
  }
}

export async function syncTools(
  toolKeys: readonly string[] = [],
  version?: string,
  target: "local-db" | "remote-db" = "local-db"
) {
  if (target === "remote-db" && !version)
    throw new Error("Remote staging requires an explicit tool and version.")
  if (version && toolKeys.length !== 1)
    throw new Error("--version requires exactly one --tool.")
  const available = listFirstPartyToolManifests()
  const selected = toolKeys.length
    ? toolKeys.map((key) =>
        version
          ? getTrustedToolRelease(key, version)?.manifest
          : available.find(({ tool }) => tool.key === key)
      )
    : available
  if (selected.some((manifest) => !manifest))
    throw new Error("Registry publication requires a trusted tool release.")
  const url =
    process.env.CHARACTER_ARC_RELEASE_DATABASE_URL ??
    (target === "local-db" ? process.env.DATABASE_URL : undefined)
  const db = openReleaseDatabase(target, url ?? "")
  try {
    await db.$transaction(
      (tx) => publishTrustedReleases(tx, selected as ToolManifest[]),
      {
        isolationLevel: "Serializable",
        timeout: 30_000,
      }
    )
    console.log("Registry releases published. Installation pointers preserved.")
  } finally {
    await db.$disconnect()
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  // Fixture seeding keeps its legacy local command. Remote staging never loads an
  // implicit dotenv database target.
  const args = process.argv.slice(2)
  const remote = args.includes("--target=remote-db")
  if (!remote) {
    config({ path: ".env.local", quiet: true })
    config({ quiet: true })
  }
  const selected = args
    .filter((value) => value.startsWith("--tool="))
    .map((value) => value.slice(7))
  const versions = args
    .filter((value) => value.startsWith("--version="))
    .map((value) => value.slice(10))
  const valid =
    args.length === selected.length + versions.length + (remote ? 2 : 0) &&
    versions.length <= 1 &&
    !versions.includes("") &&
    (!remote || args.includes("--confirm"))
  const operation = valid
    ? syncTools(selected, versions[0], remote ? "remote-db" : "local-db")
    : Promise.reject(
        new Error(
          "Use --tool=KEY and optional --version=VERSION. Remote staging also requires --target=remote-db --confirm."
        )
      )
  operation.catch((error) => {
    console.error(
      error instanceof Error && error.constructor === Error
        ? error.message
        : "Registry publication failed. No release changes committed."
    )
    process.exitCode = 1
  })
}
