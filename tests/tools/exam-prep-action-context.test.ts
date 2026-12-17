// @ts-expect-error Bun supplies this module at test runtime.
import { beforeEach, describe, expect, mock, test } from "bun:test"

mock.module("server-only", () => ({}))
mock.module("react", () => ({
  cache: <T extends (...args: never[]) => unknown>(fn: T) => fn,
}))

let claimsSub: string | null = "user-1"
let paused = false
let workspaceRow: {
  id: string
  slug: string
  members: Array<{ role: "OWNER" | "EDITOR" | "VIEWER" }>
  toolInstallations?: Array<{ id: string }>
} | null = null

const workspaceFindFirst = mock(async (_args: Record<string, unknown>) => workspaceRow)
const toolInstallationFindFirst = mock(async () => null)

mock.module("@/lib/auth/session", () => ({
  requireVerifiedClaims: async () => ({ sub: claimsSub }),
}))

mock.module("next/navigation", () => ({
  notFound: () => {
    const error = new Error("NEXT_NOT_FOUND")
    error.name = "NotFoundError"
    throw error
  },
}))

mock.module("@/lib/tools/availability", () => ({
  isToolPaused: () => paused,
}))

mock.module("@/lib/prisma", () => ({
  prisma: {
    workspace: { findFirst: workspaceFindFirst },
    toolInstallation: { findFirst: toolInstallationFindFirst },
  },
}))

beforeEach(() => {
  claimsSub = "user-1"
  paused = false
  workspaceRow = {
    id: "ws-1",
    slug: "demo-ws",
    members: [{ role: "OWNER" }],
    toolInstallations: [{ id: "inst-1" }],
  }
  workspaceFindFirst.mockClear()
  toolInstallationFindFirst.mockClear()
})

describe("getExamPrepActionContext single-query authorization", () => {
  test("resolves workspace identity and active installation in one query", async () => {
    const { getExamPrepActionContext, getExamPrepWriteContext } = await import(
      "@/lib/tools/definitions/exam-prep/action-context"
    )

    const context = await getExamPrepActionContext("demo-ws")
    expect(context).toEqual({
      userId: "user-1",
      workspaceId: "ws-1",
      workspaceSlug: "demo-ws",
      installationId: "inst-1",
      role: "OWNER",
    })
    expect(workspaceFindFirst).toHaveBeenCalledTimes(1)
    expect(toolInstallationFindFirst).not.toHaveBeenCalled()

    await expect(getExamPrepWriteContext("demo-ws")).resolves.toMatchObject({
      workspaceId: "ws-1",
      installationId: "inst-1",
    })
  })

  test("fails closed for missing workspace, missing installation, paused tool, and VIEWER write access", async () => {
    const {
      ExamPrepActionContextError,
      getExamPrepActionContext,
      getExamPrepWriteContext,
    } = await import("@/lib/tools/definitions/exam-prep/action-context")

    workspaceRow = null
    await expect(getExamPrepActionContext("demo-ws")).rejects.toThrow(
      "NEXT_NOT_FOUND"
    )

    workspaceRow = {
      id: "ws-1",
      slug: "demo-ws",
      members: [{ role: "OWNER" }],
      toolInstallations: [],
    }
    await expect(getExamPrepActionContext("demo-ws")).rejects.toMatchObject({
      code: "NOT_AVAILABLE",
    })

    paused = true
    await expect(getExamPrepActionContext("demo-ws")).rejects.toMatchObject({
      code: "NOT_AVAILABLE",
    })

    paused = false
    workspaceRow = {
      id: "ws-1",
      slug: "demo-ws",
      members: [{ role: "VIEWER" }],
      toolInstallations: [{ id: "inst-1" }],
    }
    await expect(getExamPrepWriteContext("demo-ws")).rejects.toBeInstanceOf(
      ExamPrepActionContextError
    )
  })
})
