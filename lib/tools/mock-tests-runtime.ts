/**
 * Runtime helpers for core.mock-tests action executors: idempotent tool runs,
 * serializable transactions, and installation authorization. Modeled on the
 * exam-prep scheduled-test runtime, but scoped to the `core.mock-tests`
 * installation so handlers stay tool-safe.
 */
import { runActionTransaction } from "./action-transaction"
import crypto from "node:crypto"

import { prisma } from "@/lib/prisma"
import { ToolActionExecutionError } from "@/lib/tools/errors"
import { assertToolRunBinding, assertRunCredential, assertReplayRelease } from "./run-binding"
import type { ExecuteToolActionInput } from "@/lib/tools/execute-tool-action"
import type {
  JsonValue,
  ToolActionResult,
  ToolExecutionPrincipal,
} from "@/lib/tools/contracts"
import { Prisma, ToolRunStatus } from "../../generated/prisma/client"

const SERIALIZABLE_TRANSACTION_ATTEMPTS = 3

export function hashInput(input: unknown): string {
  return crypto.createHash("sha256").update(canonicalJson(input)).digest("hex")
}

function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value)
  }
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(",")}]`
  }
  return `{${Object.entries(value as Record<string, unknown>)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, entry]) => `${JSON.stringify(key)}:${canonicalJson(entry)}`)
    .join(",")}}`
}

function reportUnexpectedError(error: unknown, fallback: string) {
  console.error(`[mock-tests] ${fallback}`, error)
  return fallback
}

export function requireActor(principal: ToolExecutionPrincipal) {
  if (!principal.actorId) {
    throw new ToolActionExecutionError(
      "Workspace write access is required.",
      "FORBIDDEN"
    )
  }
  return principal.actorId
}

export async function withMockTestsSerializableTransaction<T>(
  input: ExecuteToolActionInput,
  operation: (tx: Prisma.TransactionClient) => Promise<T>,
  maxWait?: number
) {
  let lastError: unknown

  for (
    let attempt = 0;
    attempt < SERIALIZABLE_TRANSACTION_ATTEMPTS;
    attempt += 1
  ) {
    try {
      return await runActionTransaction(prisma, input, operation, {
        timeout: 30000,
        maxWait,
      })
    } catch (error) {
      lastError = error
      const code =
        error instanceof Prisma.PrismaClientKnownRequestError
          ? error.code
          : null
      if (
        code !== "P2034" ||
        attempt === SERIALIZABLE_TRANSACTION_ATTEMPTS - 1
      ) {
        throw error
      }
    }
  }

  throw lastError
}

async function requireRuntimeAuthorization(
  tx: Prisma.TransactionClient,
  input: ExecuteToolActionInput,
  actorId: string
) {
  const installation = await tx.toolInstallation.findFirst({
    where: {
      id: input.installationId,
      ...(input.authorizedReleaseId
        ? { toolReleaseId: input.authorizedReleaseId }
        : {}),
      workspaceId: input.workspaceId,
      status: "ACTIVE",
      toolDefinition: { key: "core.mock-tests", enabled: true },
      toolRelease: { status: "PUBLISHED" },
      workspace: {
        archivedAt: null,
        members: {
          some: { userId: actorId, role: { in: ["OWNER", "EDITOR"] } },
        },
      },
    },
    select: {
      toolReleaseId: true,
      toolRelease: { select: { manifest: true } },
    },
  })
  if (!installation)
    throw new ToolActionExecutionError(
      "Current workspace write access and an active Assessments module are required.",
      "FORBIDDEN"
    )
  return installation
}

export type ReservedToolRun = {
  runId: string
  replay: ToolActionResult | null
}

function readSucceededRun(record: {
  id: string
  payload: { output: Prisma.JsonValue | null } | null
}): ToolActionResult {
  const output = record.payload?.output
  if (!output || typeof output !== "object" || Array.isArray(output)) {
    throw new ToolActionExecutionError(
      "The previous action result is unavailable.",
      "RUN_FAILED"
    )
  }
  const stored = output as Record<string, unknown>
  const createdBlockIds = Array.isArray(stored.createdBlockIds)
    ? stored.createdBlockIds.filter(
        (value): value is string => typeof value === "string"
      )
    : []
  const evidenceIds = Array.isArray(stored.evidenceIds)
    ? stored.evidenceIds.filter(
        (value): value is string => typeof value === "string"
      )
    : []
  const data =
    stored.data &&
    typeof stored.data === "object" &&
    !Array.isArray(stored.data)
      ? (stored.data as Record<string, JsonValue>)
      : undefined

  return {
    runId: record.id,
    status: "succeeded",
    rootBlockId:
      typeof stored.rootBlockId === "string" ? stored.rootBlockId : undefined,
    createdBlockIds,
    evidenceIds,
    data,
  }
}

function resolveExistingRun(
  existing: {
    id: string
    actorId: string | null
    actionKey: string
    handlerVersion: string
    inputHash: string
    status: ToolRunStatus
    errorMessage: string | null
    payload: { output: Prisma.JsonValue | null } | null
  },
  actorId: string,
  actionKey: string,
  handlerVersion: string,
  inputHash: string
): ReservedToolRun {
  assertToolRunBinding(existing, {
    actorId,
    actionKey,
    handlerVersion,
    inputHash,
  })
  if (existing.status === ToolRunStatus.SUCCEEDED) {
    return { runId: existing.id, replay: readSucceededRun(existing) }
  }
  if (existing.status === ToolRunStatus.FAILED) {
    throw new ToolActionExecutionError(
      existing.errorMessage || "The previous action attempt failed.",
      "RUN_FAILED"
    )
  }
  if (existing.status === ToolRunStatus.CANCELLED) {
    throw new ToolActionExecutionError(
      "The previous action was cancelled.",
      "RUN_FAILED"
    )
  }
  throw new ToolActionExecutionError(
    "This action is already being processed. Retry shortly with the same key and arguments.",
    "RUN_IN_PROGRESS"
  )
}

export async function reserveMockTestsRun(
  input: ExecuteToolActionInput,
  principal: ToolExecutionPrincipal,
  handlerVersion: string,
  actionKey: string,
  actionInput: object,
  transaction?: Prisma.TransactionClient
): Promise<ReservedToolRun> {
  const actorId = requireActor(principal)
  const inputHash = hashInput(actionInput)
  const scopedIdempotencyKey = `mt1_${hashInput({
    actorId,
    actionKey,
    key: input.idempotencyKey,
  })}`

  async function reserve(tx: Prisma.TransactionClient) {
    const installation = await requireRuntimeAuthorization(tx, input, actorId)
    const existing = await tx.toolRun.findFirst({
      where: {
        installationId: input.installationId,
        actorId,
        actionKey,
        idempotencyKey: scopedIdempotencyKey,
      },
      include: { payload: { select: { output: true } } },
    })
    if (existing) {
      assertRunCredential(existing, principal)
      await assertReplayRelease(tx, input.toolKey, existing.toolReleaseId, installation.toolReleaseId)
      if (existing.status === ToolRunStatus.FAILED) {
        assertToolRunBinding(existing, {
          actorId,
          actionKey,
          handlerVersion,
          inputHash,
        })
        // A failed attempt never committed its domain changes, so a retry
        // with the same idempotency key is a fresh attempt instead of a
        // permanently poisoned key.
        await tx.toolRunPayload.deleteMany({
          where: { toolRunId: existing.id },
        })
        await tx.toolRun.delete({ where: { id: existing.id } })
      } else {
        return resolveExistingRun(
          existing,
          actorId,
          actionKey,
          handlerVersion,
          inputHash
        )
      }
    }

    const run = await tx.toolRun.create({
      data: {
        id: crypto.randomUUID(),
        workspaceId: input.workspaceId,
        installationId: input.installationId,
        toolReleaseId: installation.toolReleaseId,
        actorId,
        actionKey,
        handlerVersion,
        invocationSource: principal.invocationSource,
        credentialId: principal.credential?.id,
        credentialSource: principal.credential?.source,
        idempotencyKey: scopedIdempotencyKey,
        inputHash,
        manifestHash: hashInput(installation.toolRelease.manifest),
        status: ToolRunStatus.RUNNING,
        startedAt: new Date(),
        payload: {
          create: { input: actionInput as Prisma.InputJsonValue },
        },
      },
    })
    return { runId: run.id, replay: null }
  }

  if (transaction) return reserve(transaction)
  try {
    return await withMockTestsSerializableTransaction(input, reserve)
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return withMockTestsSerializableTransaction(input, async (tx) => {
        const existing = await tx.toolRun.findFirst({
          where: {
            installationId: input.installationId,
            idempotencyKey: scopedIdempotencyKey,
          },
          include: { payload: { select: { output: true } } },
        })
        if (!existing) throw error
        const installation = await requireRuntimeAuthorization(tx, input, actorId)
        assertRunCredential(existing, principal)
        await assertReplayRelease(tx, input.toolKey, existing.toolReleaseId, installation.toolReleaseId)
        return resolveExistingRun(existing, actorId, actionKey, handlerVersion, inputHash)
      })
    }
    throw error
  }
}

export async function completeMockTestsRun(
  tx: Prisma.TransactionClient,
  runId: string,
  output: Record<string, JsonValue>
) {
  await tx.toolRun.update({
    where: { id: runId },
    data: {
      status: ToolRunStatus.SUCCEEDED,
      completedAt: new Date(),
      payload: { update: { output: output as Prisma.InputJsonValue } },
    },
  })
}

export async function failMockTestsRunAndThrow(
  runId: string,
  error: unknown,
  fallback: string
): Promise<never> {
  const isPublicError = error instanceof ToolActionExecutionError
  const code = isPublicError ? error.code : "RUN_FAILED"
  const message = isPublicError
    ? error.message
    : reportUnexpectedError(error, fallback)

  if (runId && runId !== "no-run") {
    try {
      await prisma.$transaction(async (tx) => {
        const failed = await tx.toolRun.updateMany({
          where: { id: runId, status: ToolRunStatus.RUNNING },
          data: {
            status: ToolRunStatus.FAILED,
            errorCode: code,
            errorMessage: message,
            completedAt: new Date(),
          },
        })
        if (failed.count === 1) {
          await tx.toolRunPayload.update({
            where: { toolRunId: runId },
            data: {
              error: { code, message } as Prisma.InputJsonValue,
            },
          })
        }
      })
    } catch (auditError) {
      console.error("[mock-tests] Failed to persist ToolRun failure", {
        runId,
        auditError,
      })
    }
  }

  if (isPublicError) throw error
  throw new ToolActionExecutionError(message, "RUN_FAILED")
}
