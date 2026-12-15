import type { Prisma } from "@/generated/prisma/client"
import { BlockKind, RelationCardinality } from "@/generated/prisma/enums"
import type { ToolManifest } from "./contracts"

function incompatible(key: string): never {
  throw new Error(
    `Shared registry metadata for ${key} needs a reviewed controlled cutover.`
  )
}

export async function ensureReleaseBlocks(
  tx: Prisma.TransactionClient,
  definitionId: string,
  manifest: ToolManifest,
  allowAdd = false
) {
  for (const block of manifest.blockTypes) {
    const fields = {
      toolDefinitionId: definitionId,
      kind:
        block.kind === "entity"
          ? BlockKind.ENTITY
          : block.kind === "container"
            ? BlockKind.CONTAINER
            : BlockKind.CONTENT,
      schemaVersion: block.schemaVersion,
      isSystem: false,
    }
    const existing = await tx.blockType.findUnique({
      where: { key: block.key },
    })
    if (!existing && allowAdd) {
      await tx.blockType.create({
        data: {
          key: block.key,
          name: block.name,
          description: block.description,
          ...fields,
        },
      })
      continue
    }
    if (
      !existing ||
      existing.toolDefinitionId !== fields.toolDefinitionId ||
      existing.kind !== fields.kind ||
      existing.schemaVersion !== fields.schemaVersion ||
      existing.isSystem !== fields.isSystem
    )
      incompatible(block.key)
    // Names and descriptions are shared display metadata. Staging never rewrites them.
  }
}

export async function ensureReleaseRelations(
  tx: Prisma.TransactionClient,
  manifest: ToolManifest,
  allowAdd = false
) {
  for (const relation of manifest.relationTypes) {
    const [source, target, existing] = await Promise.all([
      tx.blockType.findUnique({
        where: { key: relation.sourceBlockTypeKey },
        select: { id: true },
      }),
      tx.blockType.findUnique({
        where: { key: relation.targetBlockTypeKey },
        select: { id: true },
      }),
      tx.blockRelationType.findUnique({ where: { key: relation.key } }),
    ])
    if (!source || !target) incompatible(relation.key)
    const fields = {
      sourceBlockTypeId: source.id,
      targetBlockTypeId: target.id,
      cardinality:
        relation.cardinality === "one_to_one"
          ? RelationCardinality.ONE_TO_ONE
          : relation.cardinality === "one_to_many"
            ? RelationCardinality.ONE_TO_MANY
            : RelationCardinality.MANY_TO_MANY,
      isSystem: false,
    }
    if (!existing && allowAdd) {
      await tx.blockRelationType.create({
        data: {
          key: relation.key,
          name: relation.name,
          description: relation.description,
          ...fields,
        },
      })
      continue
    }
    if (
      !existing ||
      existing.sourceBlockTypeId !== fields.sourceBlockTypeId ||
      existing.targetBlockTypeId !== fields.targetBlockTypeId ||
      existing.cardinality !== fields.cardinality ||
      existing.isSystem !== fields.isSystem
    )
      incompatible(relation.key)
  }
}
