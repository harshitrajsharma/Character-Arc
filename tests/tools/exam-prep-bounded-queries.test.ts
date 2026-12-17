// @ts-expect-error Bun supplies this module at test runtime.
import { beforeEach, describe, expect, mock, test } from "bun:test"

mock.module("server-only", () => ({}))
mock.module("next/cache", () => ({
  revalidatePath: () => {},
}))

const WORKSPACE_ID = "11111111-1111-4111-8111-111111111111"
const INSTALLATION_ID = "22222222-2222-4222-8222-222222222222"
const EXAM_ID = "33333333-3333-4333-8333-333333333333"

const blockFindMany = mock(async (_args: Record<string, unknown>) => [])
const blockRelationFindMany = mock(async (_args: Record<string, unknown>) => [])

mock.module("@/lib/tools/definitions/exam-prep/action-context", () => ({
  ExamPrepActionContextError: class extends Error {},
  getExamPrepActionContext: async () => ({
    userId: "user-1",
    workspaceId: WORKSPACE_ID,
    workspaceSlug: "demo-ws",
    installationId: INSTALLATION_ID,
    role: "OWNER",
  }),
}))

mock.module("@/lib/prisma", () => ({
  prisma: {
    block: {
      findFirst: async () => ({ id: EXAM_ID }),
      findMany: blockFindMany,
    },
    blockRelationType: {
      findUnique: async () => ({ id: "rel-type-1" }),
    },
    blockRelation: {
      findMany: blockRelationFindMany,
    },
  },
}))

beforeEach(() => {
  blockFindMany.mockClear()
  blockRelationFindMany.mockClear()
})

describe("Exam Prep bounded queries", () => {
  test("listSettingsExams passes deterministic orderBy and explicit take limit", async () => {
    const { listSettingsExams } = await import(
      "@/lib/tools/exam-prep/actions/settings-queries"
    )
    await listSettingsExams("demo-ws")
    expect(blockFindMany).toHaveBeenCalledTimes(1)
    expect(blockFindMany.mock.calls[0]?.[0]).toMatchObject({
      take: 200,
      orderBy: [{ title: "asc" }, { id: "asc" }],
    })
  })

  test("getAttachableSubjectsAction bounds both attachedRelations and subjects with deterministic orderBy", async () => {
    const { getAttachableSubjectsAction } = await import(
      "@/lib/tools/exam-prep/actions/subject-actions"
    )
    await getAttachableSubjectsAction("demo-ws", EXAM_ID)

    expect(blockRelationFindMany).toHaveBeenCalledTimes(1)
    expect(blockRelationFindMany.mock.calls[0]?.[0]).toMatchObject({
      take: 500,
      orderBy: [{ position: "asc" }, { id: "asc" }],
    })

    expect(blockFindMany).toHaveBeenCalledTimes(1)
    expect(blockFindMany.mock.calls[0]?.[0]).toMatchObject({
      take: 500,
      orderBy: [{ title: "asc" }, { id: "asc" }],
    })
  })
})
