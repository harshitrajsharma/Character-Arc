import assert from "node:assert/strict"
import { createClient } from "@supabase/supabase-js"
import { prisma } from "../../lib/prisma"
import { provisionUserIdentity } from "../../lib/auth/provision-user"
import { publishAssessmentVersion } from "../../lib/tools/mock-tests/publication"
import { freezeAttempts } from "../../lib/tools/mock-tests/submission"

const authOrigin = "http://127.0.0.1:55421"
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL, authOrigin)
for (const key of ["DATABASE_URL", "DIRECT_URL"]) {
  const database = new URL(process.env[key] ?? "")
  assert.equal(database.protocol, "postgresql:")
  assert.equal(database.host, "127.0.0.1:55432")
  assert.equal(database.pathname, "/character_arc_fixture")
}
const workspaceSlug = process.env.E2E_WORKSPACE_SLUG ?? ""
assert.match(workspaceSlug, /^personal-[a-f0-9-]{36}$/)

async function localUser(
  email: string | undefined,
  password: string | undefined
) {
  assert.ok(email && password, "Run seed through the fixture environment")
  const supabase = createClient(
    authOrigin,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      auth: { persistSession: false, autoRefreshToken: false },
    }
  )
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  })
  assert.ok(!error && data.user, "Local seed account could not sign in")
  return data.user
}

async function provision() {
  const learner = await localUser(
    process.env.E2E_USER_EMAIL,
    process.env.E2E_USER_PASSWORD
  )
  const reviewer = await localUser(
    process.env.FIXTURE_REVIEWER_EMAIL,
    process.env.FIXTURE_REVIEWER_PASSWORD
  )
  assert.equal(workspaceSlug, `personal-${learner.id}`)
  for (const account of [learner, reviewer]) {
    assert.ok(
      await provisionUserIdentity(prisma, account),
      "Synchronize the local tool registry first"
    )
  }
  const workspace = await prisma.workspace.findUniqueOrThrow({
    where: { slug: workspaceSlug },
  })
  await prisma.workspaceMember.upsert({
    where: {
      workspaceId_userId: { workspaceId: workspace.id, userId: reviewer.id },
    },
    create: { workspaceId: workspace.id, userId: reviewer.id, role: "EDITOR" },
    update: {},
  })
}

async function seedAssessments() {
  const workspace = await prisma.workspace.findUniqueOrThrow({
    where: { slug: workspaceSlug },
  })
  const workspaceId = workspace.id
  const userId = workspace.createdById!
  const assessmentExamples = [
    {
      slug: "gate-cse-draft",
      title: "GATE CSE • Algebra and algorithms draft",
      state: "draft",
    },
    {
      slug: "gate-cse-active",
      title: "GATE CSE • Timed practice in progress",
      state: "active",
    },
    {
      slug: "gate-cse-awaiting-results",
      title: "GATE CSE • Submitted practice",
      state: "submitted",
    },
    {
      slug: "gate-cse-released",
      title: "GATE CSE • Diagnostic with released results",
      state: "released",
    },
    {
      slug: "gate-cse-available",
      title: "GATE CSE • Number theory practice",
      state: "available",
    },
  ] as const
  const now = new Date()
  const inSevenDays = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000)
  const publishedAt = new Date(now.getTime() - 60 * 60 * 1000)

  await prisma.$transaction(
    async (tx) => {
      // Skip complete seeded data, retaining any edits and progress made in the app.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`cloud-seed:${workspaceId}`}, 0))`
      if (
        await tx.block.findUnique({
          where: {
            workspaceId_slug: { workspaceId, slug: "gate-cse-available" },
          },
        })
      )
        return

      const exam = await tx.block.findFirstOrThrow({
        where: { workspaceId, title: "GATE Computer Science 2027 - Demo" },
        select: { id: true },
      })
      const [subject] = await tx.blockRelation.findMany({
        where: {
          workspaceId,
          fromBlockId: exam.id,
          examSubject: { isNot: null },
        },
        orderBy: { toBlock: { title: "asc" } },
        take: 1,
        select: { id: true, toBlockId: true },
      })
      assert.ok(subject, "The GATE demo syllabus did not create any subjects")
      const installations = await tx.toolInstallation.findMany({
        where: { workspaceId, status: "ACTIVE" },
        include: { toolDefinition: { select: { key: true } } },
      })
      const installation = (key: string) => {
        const found = installations.find(
          (row) => row.toolDefinition.key === key
        )
        assert.ok(found, `Workspace is missing ${key}`)
        return found.id
      }
      await tx.scheduledTest.create({
        data: {
          workspaceId,
          userId,
          examId: exam.id,
          subjectId: subject.toBlockId,
          examSubjectRelationId: subject.id,
          installationId: installation("core.exam-prep"),
          title: "GATE weekly subject checkpoint",
          scope: "SUBJECT",
          status: "SCHEDULED",
          scheduledFor: inSevenDays,
          durationMinutes: 30,
          totalMarks: 20,
        },
      })

      const questions = [
        {
          stem: '<p>Find the determinant of <span data-math-inline="true" data-tex="\\begin{pmatrix}2&1\\\\1&2\\end{pmatrix}"></span>.</p>',
          numericAnswer: 3,
          explanation: "<p>The determinant is 2 × 2 − 1 × 1 = 3.</p>",
        },
        {
          stem: '<p>How many edges does a tree with <span data-math-inline="true" data-tex="n=8"></span> vertices have?</p>',
          numericAnswer: 7,
          explanation: "<p>A tree on n vertices has n − 1 edges.</p>",
        },
        {
          stem: '<p>Evaluate <span data-math-inline="true" data-tex="\\sum_{k=1}^{4} k"></span>.</p>',
          numericAnswer: 10,
          explanation: "<p>Add 1 + 2 + 3 + 4.</p>",
        },
      ]
      const bank = []
      for (const question of questions) {
        bank.push(
          await tx.question.create({
            data: {
              workspaceId,
              authoredById: userId,
              kind: "NUMERIC",
              status: "PUBLISHED",
              publishedAt,
              stem: question.stem,
              solution: {
                create: {
                  workspaceId,
                  numericAnswer: question.numericAnswer,
                  explanation: question.explanation,
                },
              },
            },
            select: { id: true },
          })
        )
      }

      const assessmentType = await tx.blockType.findUniqueOrThrow({
        where: { key: "mock-tests.assessment" },
      })
      for (const example of assessmentExamples) {
        const paper = await tx.block.create({
          data: {
            workspaceId,
            slug: example.slug,
            title: example.title,
            createdById: userId,
            blockTypeId: assessmentType.id,
            originToolInstallationId: installation("core.mock-tests"),
            visibility: "WORKSPACE",
            status: "ACTIVE",
          },
        })
        const draft = example.state === "draft"
        await tx.assessment.create({
          data: {
            blockId: paper.id,
            workspaceId,
            examBlockId: exam.id,
            status: draft ? "DRAFT" : "PUBLISHED",
            publishedAt: draft ? null : publishedAt,
            durationMinutes: 30,
            totalMarks: bank.length,
            instructions: "Enter a numeric answer for each question.",
            blueprint: {
              calculatorAllowed: true,
              sections: [{ key: "math", title: "Engineering Mathematics" }],
            },
            questions: {
              create: bank.map((question, position) => ({
                workspaceId,
                questionId: question.id,
                position,
                section: "math",
              })),
            },
          },
        })
        if (draft) continue
        const versionId = await publishAssessmentVersion(
          tx,
          workspaceId,
          paper.id,
          1,
          {
            resultReleaseAt: example.state === "submitted" ? inSevenDays : null,
            revealSolutions: true,
          }
        )
        if (example.state === "available") continue

        const released = example.state === "released"
        const attempt: { id: string } = await tx.attempt.create({
          select: { id: true },
          data: {
            workspaceId,
            userId,
            assessmentId: paper.id,
            versionId,
            status: released ? "EVALUATED" : "IN_PROGRESS",
            startedAt: publishedAt,
            deadlineAt: new Date(now.getTime() + 30 * 60 * 1000),
            ...(released
              ? {
                  submittedAt: publishedAt,
                  evaluatedAt: publishedAt,
                  score: 2,
                  maxScore: 3,
                  correctCount: 2,
                  incorrectCount: 1,
                  unansweredCount: 0,
                  timeSpentSeconds: 300,
                }
              : {}),
            responses: {
              create: (released || example.state === "submitted"
                ? bank
                : bank.slice(0, 1)
              ).map((question, position) => {
                const correct = position !== 2
                return {
                  workspaceId,
                  questionId: question.id,
                  answerText: String(
                    correct ? questions[position].numericAnswer : 9
                  ),
                  answeredAt: released ? publishedAt : now,
                  ...(released
                    ? { isCorrect: correct, awardedMarks: correct ? 1 : 0 }
                    : {}),
                }
              }),
            },
          },
        })
        if (example.state === "submitted")
          assert.equal(await freezeAttempts(tx, [attempt.id], now, null), 1)
      }
    },
    { timeout: 30000 }
  )
  console.log(
    "Local question bank, checkpoints, assessments and attempt states are ready."
  )
}

try {
  const mode = process.argv[2]
  assert.ok(mode === "provision" || mode === "assessments")
  if (mode === "provision") await provision()
  else await seedAssessments()
} finally {
  await prisma.$disconnect()
}
