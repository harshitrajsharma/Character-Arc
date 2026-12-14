import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { prisma } from "../lib/prisma.ts"
import { requireBrowserMutationOptIn } from "./lib/browser-test-config.ts"

requireBrowserMutationOptIn()
const database = new URL(process.env.DATABASE_URL ?? "")
assert.equal(database.host, "127.0.0.1:55432")
assert.equal(database.pathname, "/character_arc_fixture")
const workspaceSlug = process.env.E2E_WORKSPACE_SLUG
assert.ok(workspaceSlug)
const slug = "math-authoring-profile-one"
const formulas = [
  String.raw`\frac{d}{dx}\left(e^{-x^2}\sin(2x)\right)`,
  String.raw`\det\begin{pmatrix}a & 1\\ 2 & b\end{pmatrix}`,
  String.raw`\int_0^1 x^2(1-x)^3\,dx`,
  String.raw`\sum_{k=1}^{n}\frac{k}{k+1}`,
]

try {
  const paperId = await prisma.$transaction(async (tx) => {
    const workspace = await tx.workspace.findUniqueOrThrow({
      where: { slug: workspaceSlug },
      select: { id: true, createdById: true },
    })
    const workspaceId = workspace.id
    const userId = workspace.createdById
    assert.ok(userId)
    const previous = await tx.block.findFirst({
      where: { workspaceId, slug, blockType: { key: "mock-tests.assessment" } },
      select: { id: true },
    })
    if (previous) return previous.id
    const installation = await tx.toolInstallation.findFirstOrThrow({
      where: {
        workspaceId,
        status: "ACTIVE",
        toolDefinition: { key: "core.mock-tests" },
      },
      select: { id: true },
    })
    const blockType = await tx.blockType.findUniqueOrThrow({
      where: { key: "mock-tests.assessment" },
      select: { id: true },
    })
    const paper = await tx.block.create({
      data: {
        workspaceId,
        blockTypeId: blockType.id,
        originToolInstallationId: installation.id,
        title: "Mathematical authoring performance fixture",
        slug,
        createdById: userId,
        visibility: "WORKSPACE",
      },
      select: { id: true },
    })
    const sections = formulas.map((_, index) => ({
      key: `part-${index + 1}`,
      title: `Part ${index + 1}`,
    }))
    await tx.assessment.create({
      data: {
        blockId: paper.id,
        workspaceId,
        status: "DRAFT",
        durationMinutes: 180,
        totalMarks: 144,
        blueprint: { sections },
      },
    })
    const questions = sections.flatMap((section, group) =>
      Array.from({ length: 12 }, (_, index) => {
        const position = group * 12 + index
        const math = formulas[group].replaceAll("&", "&amp;")
        return {
          id: randomUUID(),
          position,
          section: section.key,
          stem: `<p>Use the given expression to determine the requested value. Show the intermediate algebra or calculus used to justify your answer.</p><div data-math-block="true" data-tex="${math}"></div><p>Evaluate at parameter <span data-math-inline="true" data-tex="t=${position + 1}"></span> and round the final result to two decimal places.</p>`,
        }
      })
    )
    await tx.question.createMany({
      data: questions.map(({ id, stem }) => ({
        id,
        stem,
        workspaceId,
        authoredById: userId,
        kind: "NUMERIC",
        status: "DRAFT",
      })),
    })
    await tx.assessmentQuestion.createMany({
      data: questions.map(({ id, position, section }) => ({
        questionId: id,
        workspaceId,
        assessmentId: paper.id,
        position,
        section,
        marks: 3,
      })),
    })
    return paper.id
  })
  console.log(JSON.stringify({ paperId, questions: 48, sections: 4 }))
} finally {
  await prisma.$disconnect()
}
