import type { Prisma } from "@/generated/prisma/client"
import type { ToolExecutionPrincipal } from "./contracts"
import { matchesTrustedManifest } from "./manifest-identity"
import { canChangeInstalledRelease, getTrustedToolRelease } from "./registry"
import { ToolActionExecutionError } from "./errors"

type RunBinding = {
  actorId: string | null
  actionKey: string
  handlerVersion: string
  inputHash: string
}

/** Check the key's binding before replaying or replacing a failed reservation. */
export function assertToolRunBinding(run: RunBinding, expected: RunBinding) {
  if (
    run.actorId !== expected.actorId ||
    run.actionKey !== expected.actionKey ||
    run.handlerVersion !== expected.handlerVersion ||
    run.inputHash !== expected.inputHash
  ) {
    throw new ToolActionExecutionError(
      "This idempotency key was already used for a different action or input.",
      "INVALID_INPUT"
    )
  }
}

/** Keep historical slot hashes stable so a new credential cannot run a duplicate. */
export function assertRunCredential(
  run: { credentialId?: string | null; credentialSource?: string | null },
  principal: ToolExecutionPrincipal
) {
  if (
    (run.credentialId ?? null) !== (principal.credential?.id ?? null) ||
    (run.credentialSource ?? null) !== (principal.credential?.source ?? null)
  )
    throw new ToolActionExecutionError(
      "This idempotency key cannot be used with the current credential.",
      "INVALID_INPUT"
    )
}

/** Cross-release retries require an explicitly reviewed pair and the exact old artifact. */
export async function assertReplayRelease(
  tx: Pick<Prisma.TransactionClient, "toolRelease">,
  toolKey: string,
  originalId: string,
  currentId: string
) {
  if (originalId === currentId) return
  const releases = await tx.toolRelease.findMany({
    where: {
      id: { in: [originalId, currentId] },
      toolDefinition: { key: toolKey },
    },
  })
  const original = releases.find(({ id }) => id === originalId)
  const current = releases.find(({ id }) => id === currentId)
  const trusted = original && getTrustedToolRelease(toolKey, original.version)
  if (
    !original ||
    !current ||
    !trusted ||
    !canChangeInstalledRelease(toolKey, original.version, current.version) ||
    original.schemaVersion !== trusted.manifest.release.schemaVersion ||
    !matchesTrustedManifest(original.manifest, trusted.manifest)
  )
    throw new ToolActionExecutionError(
      "This idempotency key belongs to an incompatible release.",
      "INVALID_INPUT"
    )
}
