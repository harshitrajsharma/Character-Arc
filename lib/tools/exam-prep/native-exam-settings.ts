import "server-only"

import crypto from "node:crypto"
import { createHash } from "node:crypto"
import { prisma } from "@/lib/prisma"
import { validateToolActionInput } from "@/lib/tools/action-contract"
import { examPrepManifest } from "@/lib/tools/definitions/exam-prep/manifest"
import { ToolActionExecutionError } from "@/lib/tools/errors"
import { canonicalJson, matchesTrustedManifest } from "@/lib/tools/manifest-identity"
import { getTrustedToolRelease } from "@/lib/tools/registry"
import {
  BlockVisibility,
  Prisma,
  ToolRunStatus,
} from "../../../generated/prisma/client"

export type NativeExamSettingsInput = {
  examId: string
  examCode: string | null
  conductingBody: string | null
  targetMarks: number | null
  targetRank: number | null
  scheduleStatus:
    | "EXPECTED"
    | "ANNOUNCED"
    | "CONFIRMED"
    | "POSTPONED"
    | "CANCELLED"
  expectedStartDate: string | null
  expectedEndDate: string | null
  patternVersion: number
  durationMinutes: number | null
  totalMarks: number | null
  officialUrl: string | null
  scoringRules: {
    correctMarks?: number
    incorrectMarks?: number
    unansweredMarks?: number
  }
}

export type NativeExamGovernanceInput = {
  title: string
  summary: string
  allowAgentAccess: boolean
  visibility: "PRIVATE" | "WORKSPACE" | "PUBLIC"
}

function hashInput(value: unknown): string {
  return createHash("sha256").update(canonicalJson(value)).digest("hex")
}

function toDate(value: unknown): Date | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null
  }
  const parsed = new Date(`${value}T00:00:00.000Z`)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

/**
 * Atomically saves Exam Prep settings AND native-only identity/access controls
 * (`title`, `summary`, `allowAgentAccess`, `visibility`) while recording an
 * audit run whose input matches the trusted `exam.update-settings` contract.
 */
export async function saveNativeExamSettings(params: {
  workspaceId: string
  installationId: string
  actorId: string
  idempotencyKey: string
  settings: NativeExamSettingsInput
  governance: NativeExamGovernanceInput
}) {
  const contractCheck = validateToolActionInput(
    examPrepManifest,
    "exam.update-settings",
    params.settings
  )
  if (!contractCheck.success) {
    throw new ToolActionExecutionError(
      "Exam settings do not satisfy the action input contract.",
      "INVALID_INPUT"
    )
  }

  const runPayloadInput = params.settings
  const auditHash = hashInput({
    settings: params.settings,
    governance: params.governance,
  })

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await prisma.$transaction(
        async (tx) => {
          const member = await tx.workspaceMember.findFirst({
            where: {
              workspaceId: params.workspaceId,
              userId: params.actorId,
              workspace: { archivedAt: null },
            },
            select: { role: true },
          })
          if (!member || member.role === "VIEWER") {
            throw new ToolActionExecutionError(
              "Workspace write access is required.",
              "FORBIDDEN"
            )
          }

          const installation = await tx.toolInstallation.findFirst({
            where: {
              id: params.installationId,
              workspaceId: params.workspaceId,
              status: "ACTIVE",
              toolDefinition: { key: "core.exam-prep", enabled: true },
            },
            include: { toolRelease: true },
          })
          const trustedRelease = installation
            ? getTrustedToolRelease(
                "core.exam-prep",
                installation.toolRelease.version
              )
            : undefined
          if (
            !installation ||
            installation.toolRelease.status !== "PUBLISHED" ||
            !trustedRelease ||
            installation.toolRelease.schemaVersion !==
              trustedRelease.manifest.release.schemaVersion ||
            !matchesTrustedManifest(
              installation.toolRelease.manifest,
              trustedRelease.manifest
            )
          ) {
            throw new ToolActionExecutionError(
              "The active Exam Prep installation is unavailable.",
              "NOT_AVAILABLE"
            )
          }

          const existingRun = await tx.toolRun.findFirst({
            where: {
              installationId: params.installationId,
              idempotencyKey: params.idempotencyKey,
            },
            select: {
              id: true,
              status: true,
              actorId: true,
              actionKey: true,
              inputHash: true,
            },
          })
          if (existingRun) {
            if (
              existingRun.actorId !== params.actorId ||
              existingRun.actionKey !== "exam.update-settings" ||
              existingRun.inputHash !== auditHash
            ) {
              throw new ToolActionExecutionError(
                "This idempotency key was already used for different settings.",
                "INVALID_INPUT"
              )
            }
            if (existingRun.status === ToolRunStatus.SUCCEEDED) {
              return { runId: existingRun.id, examId: params.settings.examId }
            }
            throw new ToolActionExecutionError(
              "A previous settings save is incomplete. Retry saving again.",
              "RUN_FAILED"
            )
          }

          const exam = await tx.block.findFirst({
            where: {
              id: params.settings.examId,
              workspaceId: params.workspaceId,
              originToolInstallationId: params.installationId,
              status: "ACTIVE",
              archivedAt: null,
              blockType: { key: "exam-prep.exam" },
            },
            select: { id: true },
          })
          if (!exam) {
            throw new ToolActionExecutionError(
              "This exam is no longer available in this workspace.",
              "NOT_AVAILABLE"
            )
          }

          const runId = crypto.randomUUID()
          await tx.toolRun.create({
            data: {
              id: runId,
              workspaceId: params.workspaceId,
              installationId: params.installationId,
              toolReleaseId: installation.toolReleaseId,
              actorId: params.actorId,
              actionKey: "exam.update-settings",
              handlerVersion: "exam-prep.exam.update-settings.native.v1",
              invocationSource: "web",
              status: ToolRunStatus.RUNNING,
              idempotencyKey: params.idempotencyKey,
              inputHash: auditHash,
              manifestHash: hashInput(installation.toolRelease.manifest),
              startedAt: new Date(),
              payload: {
                create: { input: runPayloadInput as Prisma.InputJsonValue },
              },
            },
          })

          await tx.examBlock.update({
            where: { blockId: exam.id },
            data: {
              examCode: params.settings.examCode,
              conductingBody: params.settings.conductingBody,
              targetMarks: params.settings.targetMarks,
              targetRank: params.settings.targetRank,
              scheduleStatus: params.settings.scheduleStatus,
              expectedStartDate: toDate(params.settings.expectedStartDate),
              expectedEndDate: toDate(params.settings.expectedEndDate),
              patternVersion: params.settings.patternVersion,
              durationMinutes: params.settings.durationMinutes,
              totalMarks: params.settings.totalMarks,
              officialUrl: params.settings.officialUrl,
              scoringRules: params.settings.scoringRules,
            },
          })

          const nextVisibility =
            params.governance.visibility === "PUBLIC"
              ? BlockVisibility.PUBLIC
              : params.governance.visibility === "WORKSPACE"
                ? BlockVisibility.WORKSPACE
                : BlockVisibility.PRIVATE

          await tx.block.update({
            where: { id: exam.id },
            data: {
              title: params.governance.title.trim(),
              summary: params.governance.summary.trim() || null,
              allowAgentAccess: params.governance.allowAgentAccess,
              visibility: nextVisibility,
              revision: { increment: 1 },
            },
          })

          await tx.toolRun.update({
            where: { id: runId },
            data: {
              status: ToolRunStatus.SUCCEEDED,
              completedAt: new Date(),
              payload: {
                update: {
                  output: {
                    rootBlockId: exam.id,
                    createdBlockIds: [],
                    evidenceIds: [],
                  },
                },
              },
            },
          })

          return { runId, examId: exam.id }
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
      )
    } catch (error) {
      const code =
        error instanceof Prisma.PrismaClientKnownRequestError
          ? error.code
          : null
      if (code === "P2034" && attempt < 2) continue
      throw error
    }
  }
  throw new ToolActionExecutionError(
    "Could not save exam settings. Try again.",
    "RUN_FAILED"
  )
}
