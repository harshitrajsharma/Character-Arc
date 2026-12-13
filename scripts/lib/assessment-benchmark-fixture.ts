import assert from "node:assert/strict"
import { createHmac, randomUUID } from "node:crypto"
import type { User } from "@supabase/supabase-js"

const authOrigin = "http://127.0.0.1:55421"
const candidateEmailPrefix = "character-arc-benchmark"

export function getAssessmentBenchmarkConfig() {
  assert.equal(
    process.env.E2E_ALLOW_MUTATIONS,
    "1",
    "The benchmark creates synthetic fixture records"
  )
  assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL, authOrigin)
  for (const key of ["DATABASE_URL", "DIRECT_URL"]) {
    const url = new URL(process.env[key] ?? "postgresql://invalid")
    assert.equal(url.protocol, "postgresql:")
    assert.equal(url.host, "127.0.0.1:55432")
    assert.equal(url.pathname, "/character_arc_fixture")
  }
  const appOrigin = process.env.E2E_BASE_URL ?? ""
  assert.match(
    appOrigin,
    /^http:\/\/127\.0\.0\.1:32[0-9]{2}$/,
    "Use a loopback fixture app"
  )
  const passwordSource = process.env.E2E_USER_PASSWORD
  assert.ok(passwordSource, "Run through scripts/cloud-fixture/run.sh")
  assert.match(
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ?? "",
    /^\//,
    "Use the fixture's system Chromium"
  )
  return { appOrigin, authOrigin, passwordSource }
}

async function getFixtureCandidate(index: number, passwordSource: string) {
  const email = `${candidateEmailPrefix}-${index + 1}@example.com`
  const password = `LocalBench9-${createHmac("sha256", passwordSource).update(email).digest("base64url")}`
  const displayName = `Benchmark candidate ${index + 1}`
  const auth = (path: string) =>
    fetch(`${authOrigin}/auth/v1/${path}`, {
      method: "POST",
      redirect: "error",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email,
        password,
        data: { full_name: displayName },
      }),
      signal: AbortSignal.timeout(10_000),
    })

  let session = await auth("token?grant_type=password")
  if (session.status === 400) {
    const signup = await auth("signup")
    assert.ok(signup.ok, `Fixture signup failed with HTTP ${signup.status}`)
    session = await auth("token?grant_type=password")
  }
  assert.ok(session.ok, `Fixture sign-in failed with HTTP ${session.status}`)
  const { user } = (await session.json()) as { user?: User }
  assert.match(user?.id ?? "", /^[0-9a-f-]{36}$/i)
  return { user: user!, email, password }
}

export async function seedAssessmentBenchmark(
  candidateCount: number,
  questionCount: number,
  durationMinutes: number
) {
  const { passwordSource } = getAssessmentBenchmarkConfig()
  const [
    { prisma },
    { provisionUserIdentity },
    { ensureToolDefaultGrants },
    { parseToolManifest },
  ] = await Promise.all([
    import("../../lib/prisma"),
    import("../../lib/auth/provision-user"),
    import("../../lib/tools/installation-grants"),
    import("../../lib/tools/contracts"),
  ])
  const candidates: Awaited<ReturnType<typeof getFixtureCandidate>>[] = []
  for (let index = 0; index < candidateCount; index++) {
    const candidate = await getFixtureCandidate(index, passwordSource)
    await provisionUserIdentity(prisma, candidate.user)
    candidates.push(candidate)
  }

  const slug = `benchmark-${randomUUID()}`
  const ownerId = candidates[0].user.id
  const assessmentId = randomUUID()
  const targetId = randomUUID()
  const questions = Array.from({ length: questionCount }, (_, position) => ({
    id: randomUUID(),
    position,
    correctOptionId: randomUUID(),
    numeric: position % 2 === 0,
  }))

  await prisma.$transaction(
    async (tx) => {
      const workspace = await tx.workspace.create({
        data: {
          slug,
          kind: "SHARED",
          name: "Assessment benchmark fixture",
          createdById: ownerId,
        },
      })
      const workspaceId = workspace.id
      await tx.workspaceMember.createMany({
        data: candidates.map(({ user }, index) => ({
          workspaceId,
          userId: user.id,
          role: index === 0 ? "OWNER" : "EDITOR",
        })),
      })
      async function installPublishedTool(toolKey: string, version?: string) {
        // The running production build can predate the working tree during measurement.
        const release = await tx.toolRelease.findFirstOrThrow({
          where: {
            status: "PUBLISHED",
            version,
            toolDefinition: { key: toolKey, enabled: true },
          },
          orderBy: { publishedAt: "desc" },
        })
        const installation = await tx.toolInstallation.create({
          data: {
            workspaceId,
            installedById: ownerId,
            toolDefinitionId: release.toolDefinitionId,
            toolReleaseId: release.id,
          },
        })
        await ensureToolDefaultGrants(
          tx,
          workspaceId,
          installation.id,
          parseToolManifest(release.manifest).defaultGrants
        )
        return installation
      }

      const assessmentTool = await installPublishedTool(
        "core.mock-tests",
        process.env.ASSESSMENT_BENCHMARK_RELEASE
      )
      const examPrepTool = await installPublishedTool("core.exam-prep")
      const [assessmentType, topicType] = await Promise.all([
        tx.blockType.findUniqueOrThrow({
          where: { key: "mock-tests.assessment" },
        }),
        tx.blockType.findUniqueOrThrow({ where: { key: "exam-prep.topic" } }),
      ])
      await tx.block.createMany({
        data: [
          {
            id: assessmentId,
            workspaceId,
            blockTypeId: assessmentType.id,
            originToolInstallationId: assessmentTool.id,
            title: "Benchmark assessment",
            slug: "benchmark-assessment",
            createdById: ownerId,
            visibility: "WORKSPACE",
          },
          {
            id: targetId,
            workspaceId,
            blockTypeId: topicType.id,
            originToolInstallationId: examPrepTool.id,
            title: "Benchmark skill topic",
            slug: "benchmark-topic",
            createdById: ownerId,
            visibility: "WORKSPACE",
          },
        ],
      })
      await tx.assessment.create({
        data: {
          workspaceId,
          blockId: assessmentId,
          status: "PUBLISHED",
          durationMinutes,
          totalMarks: questionCount,
          publishedAt: new Date(),
        },
      })
      await tx.question.createMany({
        data: questions.map(({ id, position, numeric }) => ({
          id,
          workspaceId,
          authoredById: ownerId,
          status: "PUBLISHED",
          publishedAt: new Date(),
          kind: numeric ? "NUMERIC" : "SINGLE_CHOICE",
          stem: `<p>Benchmark question ${position + 1}. ${numeric ? "Enter 123456." : "Select the correct result for 3 + 4."}</p>`,
        })),
      })
      const choiceQuestions = questions.filter((question) => !question.numeric)
      await tx.questionOption.createMany({
        data: choiceQuestions.flatMap(({ id: questionId, correctOptionId }) => [
          {
            id: correctOptionId,
            workspaceId,
            questionId,
            key: "A",
            position: 0,
            content: "<p>7</p>",
          },
          {
            workspaceId,
            questionId,
            key: "B",
            position: 1,
            content: "<p>8</p>",
          },
        ]),
      })
      await tx.questionSolution.createMany({
        data: questions.map(({ id: questionId, numeric }) => ({
          workspaceId,
          questionId,
          numericAnswer: numeric ? 123456 : null,
        })),
      })
      await tx.questionSolutionOption.createMany({
        data: choiceQuestions.map(
          ({ id: questionId, correctOptionId: questionOptionId }) => ({
            workspaceId,
            questionId,
            questionOptionId,
          })
        ),
      })
      await tx.questionTarget.createMany({
        data: questions.map(({ id: questionId }) => ({
          workspaceId,
          questionId,
          blockId: targetId,
        })),
      })
      await tx.assessmentQuestion.createMany({
        data: questions.map(({ id: questionId, position }) => ({
          workspaceId,
          assessmentId,
          questionId,
          position,
        })),
      })
    },
    { timeout: 20_000 }
  )
  const workspace = await prisma.workspace.findUniqueOrThrow({
    where: { slug },
  })
  return { prisma, candidates, workspace, assessmentId, questions, targetId }
}
