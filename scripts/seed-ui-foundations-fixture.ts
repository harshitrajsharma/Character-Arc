import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { prisma } from "../lib/prisma"
import { publishAssessmentVersion } from "../lib/tools/mock-tests/publication"
import { requireBrowserMutationOptIn } from "./lib/browser-test-config"

requireBrowserMutationOptIn()
const database = new URL(process.env.DATABASE_URL ?? "")
assert.equal(database.host, "127.0.0.1:55432")
assert.equal(database.pathname, "/character_arc_fixture")
const workspaceSlug = process.env.E2E_WORKSPACE_SLUG
assert.ok(workspaceSlug, "Supply the isolated workspace slug.")

try {
  const fixture = await prisma.$transaction(async (tx) => {
    const workspace = await tx.workspace.findUniqueOrThrow({
      where: { slug: workspaceSlug },
      select: { id: true, createdById: true },
    })
    const workspaceId = workspace.id
    const userId = workspace.createdById
    assert.ok(userId, "The fixture workspace must have an owner.")
    const slug = "ui-foundations-regression"
    const existing = await tx.block.findFirst({
      where: {
        workspaceId,
        slug,
        blockType: { key: "mock-tests.assessment" },
      },
      select: { id: true },
    })
    if (existing) {
      const attempt = await tx.attempt.findFirstOrThrow({
        where: {
          workspaceId,
          userId,
          assessmentId: existing.id,
          status: "EVALUATED",
        },
        select: { id: true },
      })
      return { paperId: existing.id, attemptId: attempt.id }
    }
    const installation = await tx.toolInstallation.findFirstOrThrow({
      where: {
        workspaceId,
        status: "ACTIVE",
        toolDefinition: { key: "core.mock-tests" },
      },
      select: { id: true },
    })
    const assessmentType = await tx.blockType.findUniqueOrThrow({
      where: { key: "mock-tests.assessment" },
      select: { id: true },
    })
    const { id: paperId } = await tx.block.create({
      data: {
        workspaceId,
        blockTypeId: assessmentType.id,
        originToolInstallationId: installation.id,
        title: "UI foundations regression paper",
        slug,
        createdById: userId,
        visibility: "WORKSPACE",
      },
      select: { id: true },
    })
    const publishedAt = new Date()
    await tx.assessment.create({
      data: {
        blockId: paperId,
        workspaceId,
        status: "PUBLISHED",
        publishedAt,
        totalMarks: 3,
        durationMinutes: 10,
        blueprint: {
          sections: [
            { key: "math", title: "Math" },
            { key: "ALL", title: "ALL" },
          ],
        },
      },
    })
    // Interleave two sections and all three verdicts so filtering must keep
    // original question ordinals. ALL also exercises the filter's null sentinel.
    const examples = [
      {
        questionId: randomUUID(),
        section: "math",
        factor: 4,
        answer: "16",
        correct: true,
      },
      {
        questionId: randomUUID(),
        section: "ALL",
        factor: 5,
        answer: "0",
        correct: false,
      },
      {
        questionId: randomUUID(),
        section: "math",
        factor: 6,
        answer: null,
        correct: null,
      },
    ]
    await tx.question.createMany({
      data: examples.map(({ questionId, factor }) => ({
        id: questionId,
        workspaceId,
        authoredById: userId,
        kind: "NUMERIC",
        status: "PUBLISHED",
        stem: `<p>What is 4 × ${factor}?</p>`,
        publishedAt,
      })),
    })
    await tx.questionSolution.createMany({
      data: examples.map(({ questionId, factor }) => ({
        workspaceId,
        questionId,
        numericAnswer: 4 * factor,
      })),
    })
    await tx.assessmentQuestion.createMany({
      data: examples.map(({ questionId, section }, position) => ({
        workspaceId,
        assessmentId: paperId,
        questionId,
        section,
        position,
      })),
    })
    const versionId = await publishAssessmentVersion(
      tx,
      workspaceId,
      paperId,
      1
    )
    const { id: attemptId } = await tx.attempt.create({
      data: {
        workspaceId,
        assessmentId: paperId,
        versionId,
        userId,
        status: "EVALUATED",
        score: 1,
        maxScore: 3,
        correctCount: 1,
        incorrectCount: 1,
        unansweredCount: 1,
        submittedAt: publishedAt,
        evaluatedAt: publishedAt,
        showOnLeaderboard: false,
      },
      select: { id: true },
    })
    await tx.attemptResponse.createMany({
      data: examples.map(({ questionId, answer, correct }) => ({
        workspaceId,
        attemptId,
        questionId,
        answerText: answer,
        isCorrect: correct,
        awardedMarks: correct ? 1 : 0,
      })),
    })
    return { paperId, attemptId }
  })
  console.log(JSON.stringify(fixture))
} finally {
  await prisma.$disconnect()
}
