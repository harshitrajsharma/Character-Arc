import type { Prisma } from "@/generated/prisma/client"
import { getFirstPartyToolManifest } from "@/lib/tools/registry"
import { matchesTrustedManifest } from "@/lib/tools/manifest-identity"
import { ensureToolDefaultGrants } from "@/lib/tools/installation-grants"

import { nativeLearningModuleKeys } from "@/lib/workspaces/native-modules"

/** Provision only absent native modules. Existing installations and grants are authoritative. */
export async function provisionDefaultCoreTools(
  tx: Prisma.TransactionClient,
  workspaceId: string,
  userId: string,
  missingKeys: readonly string[] = nativeLearningModuleKeys
) {
  const manifests = missingKeys.flatMap((key) => {
    const manifest = getFirstPartyToolManifest(key)
    return manifest ? [manifest] : []
  })
  const definitions = await tx.toolDefinition.findMany({
    where: { key: { in: [...missingKeys] }, enabled: true },
    select: {
      id: true,
      key: true,
      releases: {
        where: {
          status: "PUBLISHED",
          version: {
            in: manifests.map((manifest) => manifest.release.version),
          },
        },
        select: { id: true, version: true, manifest: true },
      },
    },
  })
  let availableDefinitions = 0
  for (const definition of definitions) {
    const manifest = manifests.find(
      (candidate) => candidate.tool.key === definition.key
    )
    const release = definition.releases.find(
      (candidate) => candidate.version === manifest?.release.version
    )
    // Registry deployment may intentionally omit/disable a tool. Never activate it here.
    if (!manifest || !release || !matchesTrustedManifest(release.manifest, manifest)) continue
    availableDefinitions++
    const [installation] = await tx.toolInstallation.createManyAndReturn({
      skipDuplicates: true,
      data: {
        workspaceId,
        installedById: userId,
        toolDefinitionId: definition.id,
        toolReleaseId: release.id,
        status: "ACTIVE",
      },
      select: { id: true },
    })
    if (!installation) continue
    await ensureToolDefaultGrants(
      tx,
      workspaceId,
      installation.id,
      manifest.defaultGrants
    )
  }
  return availableDefinitions === missingKeys.length
}
