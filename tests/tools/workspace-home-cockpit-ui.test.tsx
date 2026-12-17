// @ts-expect-error Bun supplies this module at test runtime.
import { describe, expect, test } from "bun:test"
import { renderToStaticMarkup } from "react-dom/server"
import WorkspaceLoading from "@/app/(app)/workspace/[workspaceSlug]/loading"
import { AiCopilotCard } from "@/components/workspace/ai-copilot-card"
import { ExamHorizonCard } from "@/components/workspace/exam-horizon-card"
import { StudyQueueCard } from "@/components/workspace/study-queue-card"
import { TestTrajectoryCard } from "@/components/workspace/test-trajectory-card"
import { WorkspaceHomeView } from "@/components/workspace/workspace-home"
import { getAssistantPromptLaunchDescriptors } from "@/lib/mcp/oauth/assistant-onboarding"
import {
  buildActiveExamSnapshot,
  buildCopilotWorkflows,
  buildStudyQueue,
  computeTrajectoryStats,
  type CockpitAttemptItem,
} from "@/lib/workspaces/workspace-home-cockpit"
import type {
  BaseTopic,
  SubjectWithRelations,
} from "@/types/progressapp/domain"

const NOW = new Date("2026-12-17T10:00:00.000Z")

function makeTopic(
  id: string,
  name: string,
  learned: boolean,
  revisions = 0,
  practices = 0
): BaseTopic {
  return {
    id,
    name,
    important: true,
    learningStatus: learned,
    revisionCount: revisions,
    practiceCount: practices,
    testCount: 0,
    position: 0,
    learningCompletedAt: learned ? NOW : null,
    lastRevised: null,
    lastPracticed: null,
    nextRevision: null,
    chapterId: `ch-${id}`,
    createdAt: NOW,
    updatedAt: NOW,
  }
}

function makeSubject(
  id: string,
  name: string,
  weightage: number,
  topics: BaseTopic[]
): SubjectWithRelations {
  return {
    id,
    name,
    weightage,
    isRequired: true,
    expectedMarks: null,
    foundationLevel: "Beginner",
    overallProgress: 0,
    learningProgress: 0,
    revisionProgress: 0,
    practiceProgress: 0,
    testProgress: 0,
    position: 0,
    userId: "u-1",
    createdAt: NOW,
    updatedAt: NOW,
    chapterCount: 1,
    topicCount: topics.length,
    chapters: [
      {
        id: `ch-${id}`,
        name: `${name} Core`,
        important: true,
        overallProgress: 0,
        learningProgress: 0,
        revisionProgress: 0,
        practiceProgress: 0,
        testProgress: 0,
        position: 0,
        subjectId: id,
        createdAt: NOW,
        updatedAt: NOW,
        topicCount: topics.length,
        topics,
        testRecords: [],
        subject: null as unknown as SubjectWithRelations,
      },
    ],
    tests: [],
    mockTests: [],
  }
}

const sampleSubjects: SubjectWithRelations[] = Array.from(
  { length: 7 },
  (_, index) =>
    makeSubject(`subj-${index + 1}`, `Subject ${index + 1}`, 15, [
      makeTopic(
        `topic-${index + 1}-a`,
        `Topic ${index + 1}A`,
        index < 2,
        index === 0 ? 3 : 0,
        index === 0 ? 3 : 0
      ),
      makeTopic(`topic-${index + 1}-b`, `Topic ${index + 1}B`, false),
    ])
)

const sampleActiveExam = buildActiveExamSnapshot({
  exam: {
    id: "exam-csit",
    title: "GATE CSIT",
    examCode: "CS",
    expectedStartDate: "2027-02-06",
    officialStartAt: null,
    scheduleStatus: "expected",
  },
  rawSubjects: sampleSubjects,
  timeZone: "Asia/Kolkata",
  referenceDateIso: "2026-12-17",
  now: NOW,
})

const sampleAttempts: CockpitAttemptItem[] = [
  {
    id: "att-1",
    assessmentId: "paper-1",
    title: "Diagnostic Mock #1",
    assessmentTitle: "Diagnostic Mock #1",
    isShared: false,
    score: 32,
    maxScore: 100,
    percentage: 32,
    evaluatedAt: "2026-12-01T10:00:00.000Z",
    startedAt: "2026-12-01T09:00:00.000Z",
    submittedAt: "2026-12-01T10:00:00.000Z",
    durationSeconds: 1800,
    correctCount: 10,
    incorrectCount: 8,
    unansweredCount: 12,
    href: "/workspace/prep/assessments/attempts/att-1/analysis",
  },
  {
    id: "att-2",
    assessmentId: "paper-2",
    title: "Full Syllabus Mock #2",
    assessmentTitle: "Full Syllabus Mock #2",
    isShared: false,
    score: 68,
    maxScore: 100,
    percentage: 68,
    evaluatedAt: "2026-12-15T10:00:00.000Z",
    startedAt: "2026-12-15T09:00:00.000Z",
    submittedAt: "2026-12-15T10:00:00.000Z",
    durationSeconds: 2400,
    correctCount: 21,
    incorrectCount: 3,
    unansweredCount: 6,
    href: "/workspace/prep/assessments/attempts/att-2/analysis",
  },
]

describe("Workspace Home Cockpit pure calculations & workflows", () => {
  test("computes stage spectrum counts, trajectory stats, study queue priorities, and 4 copilot workflows", () => {
    expect(sampleActiveExam.daysLeft).toBe(51)
    expect(sampleActiveExam.dateLabel).toBe("Feb 6, 2027")
    expect(sampleActiveExam.subjectCount).toBe(7)
    expect(sampleActiveExam.topicCount).toBe(14)
    expect(sampleActiveExam.stageMetrics.map((m) => m.label)).toEqual([
      "Learn",
      "Revise",
      "Practice",
      "Test",
    ])

    const stats = computeTrajectoryStats(sampleAttempts)
    expect(stats).toEqual({
      avgPercent: 50,
      bestPercent: 68,
      attemptCount: 2,
    })

    expect(
      computeTrajectoryStats([
        { ...sampleAttempts[0], score: -5, percentage: -5 },
      ])
    ).toEqual({
      avgPercent: -5,
      bestPercent: -5,
      attemptCount: 1,
    })

    const queue = buildStudyQueue({
      workspaceSlug: "prep",
      activeExamId: sampleActiveExam.id,
      rawSubjects: sampleSubjects,
      recommendations: sampleActiveExam.recommendations,
      weakTopics: [
        {
          blockId: "topic-2-a",
          title: "Topic 2A",
          blockTypeKey: "exam-prep.topic",
          proficiency: 34,
          confidence: 0.4,
          evidenceCount: 2,
        },
      ],
      latestResult: sampleAttempts[1],
      now: NOW,
      limit: 5,
    })

    expect(queue.length).toBeGreaterThanOrEqual(3)
    expect(queue.length).toBeLessThanOrEqual(5)
    expect(queue[0]?.stage).toBe("Test")
    expect(
      queue.some(
        (item) => item.stage === "Revise" && item.title === "Topic 2A"
      )
    ).toBe(true)

    const workflows = buildCopilotWorkflows({
      workspaceName: "Prep Hub",
      activeExam: sampleActiveExam,
      weakTopics: [
        {
          blockId: "topic-2-a",
          title: "Deadlocks",
          blockTypeKey: "exam-prep.topic",
          proficiency: 30,
          confidence: 0.5,
          evidenceCount: 2,
        },
      ],
      latestResult: sampleAttempts[1],
    })
    expect(workflows.map((w) => w.id)).toEqual([
      "weak-topic-drill",
      "daily-plan",
      "custom-mock",
      "diagnose-mistakes",
    ])
    expect(workflows[0]?.prompt).toContain("GATE CSIT")
    expect(workflows[0]?.prompt).toContain("Deadlocks")
    expect(workflows[3]?.prompt).toContain("Full Syllabus Mock #2")
  })
})

describe("Workspace Home Cockpit UI composition & interactions", () => {
  test("renders switcher tabs, live MCP status pill, Exam Horizon card, reused ExamSubjectRecommendations & SubjectCard (max 6), and Cockpit body", () => {
    const html = renderToStaticMarkup(
      <WorkspaceHomeView
        data={{
          workspace: {
            id: "ws-1",
            userId: "u-1",
            name: "Prep Hub",
            slug: "prep",
            kind: "PERSONAL",
            role: "OWNER",
            timezone: "Asia/Kolkata",
          },
          installations: [],
          hasExamPrep: true,
          hasAssessments: true,
          activeAttempt: null,
          today: "2026-12-17",
          selectedExamId: "exam-csit",
          exams: [
            {
              id: "exam-csit",
              title: "GATE CSIT",
              examCode: "CS",
              expectedStartDate: "2027-02-06",
              officialStartAt: null,
              scheduleStatus: "expected",
              daysLeft: 51,
              dateLabel: "Feb 6, 2027",
              countdownLabel: "51d left",
              countdownTone: "upcoming",
              scheduleStatusLabel: "Expected",
              updatedAt: "2026-12-17T00:00:00.000Z",
            },
            {
              id: "exam-da",
              title: "GATE DA",
              examCode: "DA",
              expectedStartDate: "2027-02-14",
              officialStartAt: null,
              scheduleStatus: "announced",
              daysLeft: 59,
              dateLabel: "Feb 14, 2027",
              countdownLabel: "59d left",
              countdownTone: "upcoming",
              scheduleStatusLabel: "Announced",
              updatedAt: "2026-12-16T00:00:00.000Z",
            },
          ],
          activeExam: sampleActiveExam,
          studyQueue: [
            {
              id: "q-1",
              stage: "Revise",
              title: "Deadlocks",
              meta: "Subject 2 · 30% proficiency",
              href: "/workspace/prep/exam-prep/exam-csit/subjects/subj-2?stage=revision",
            },
          ],
          recentAttempts: sampleAttempts,
          latestResult: sampleAttempts[1],
          pendingSubmission: null,
          scheduledTests: [],
          weakTopics: [],
          mcpStatus: { activeConnections: 2 },
          papers: [],
        }}
      />
    )

    // Switcher bar (only shown when >1 exam) + calm AI pill + All exams
    expect(html).toContain("/workspace/prep?exam=exam-csit")
    expect(html).toContain("/workspace/prep?exam=exam-da")
    expect(html).toContain('aria-current="page"')
    expect(html).toContain("AI connected · 2")
    expect(html).not.toContain("MCP Connected")
    expect(html).toContain('href="/workspace/prep/exam-prep"')

    // Exam Horizon card + canonical 4-stage spectrum colors without duplicate countdown pill
    const horizonHtml = renderToStaticMarkup(
      <ExamHorizonCard workspaceSlug="prep" exam={sampleActiveExam} />
    )
    expect(horizonHtml).toContain("51 days left")
    expect(horizonHtml).not.toContain("51d left")
    expect(html).toContain("51 days left")
    expect(html).toContain("Feb 6, 2027 · Expected")
    expect(html).toContain("7 subjects · 14 topics")
    expect(html).toContain("Stage readiness")
    expect(html).toContain("bg-brand-cyan")
    expect(html).toContain("bg-brand-neon")
    expect(html).toContain("bg-brand-amber")
    expect(html).toContain("bg-brand-violet")

    // Reused protected ExamSubjectRecommendations + top-6 SubjectCard grid
    expect(html).toContain("Recommended next")
    expect(html).toContain("Jump into a subject")
    expect(html).toContain("View all 7 subjects")
    expect(html).toContain("Subject 6")
    expect(html).not.toContain(">Subject 7<")
  })

  test("omits redundant exam switcher bar when only one exam exists", () => {
    const singleExamHtml = renderToStaticMarkup(
      <WorkspaceHomeView
        data={{
          workspace: {
            id: "ws-1",
            userId: "u-1",
            name: "Prep Hub",
            slug: "prep",
            kind: "PERSONAL",
            role: "OWNER",
            timezone: "Asia/Kolkata",
          },
          installations: [],
          hasExamPrep: true,
          hasAssessments: true,
          activeAttempt: null,
          today: "2026-12-17",
          selectedExamId: "exam-csit",
          exams: [
            {
              id: "exam-csit",
              title: "GATE CSIT",
              examCode: "CS",
              expectedStartDate: "2027-02-06",
              officialStartAt: null,
              scheduleStatus: "expected",
              daysLeft: 51,
              dateLabel: "Feb 6, 2027",
              countdownLabel: "51d left",
              countdownTone: "upcoming",
              scheduleStatusLabel: "Expected",
              updatedAt: "2026-12-17T00:00:00.000Z",
            },
          ],
          activeExam: sampleActiveExam,
          studyQueue: [],
          recentAttempts: [],
          latestResult: null,
          pendingSubmission: null,
          scheduledTests: [],
          weakTopics: [],
          mcpStatus: { activeConnections: 0 },
          papers: [],
        }}
      />
    )
    expect(singleExamHtml).not.toContain('aria-label="Exam switcher"')
    expect(singleExamHtml).toContain("Connect AI")
  })

  test("AiCopilotCard supports tab switching, Reset on edited prompt, and reuses ChatGPT/Claude/Gemini assistant launch helpers", () => {
    const workflows = buildCopilotWorkflows({
      workspaceName: "Prep Hub",
      activeExam: sampleActiveExam,
      weakTopics: [],
      latestResult: sampleAttempts[1],
    })
    const editedHtml = renderToStaticMarkup(
      <AiCopilotCard
        workspaceName="Prep Hub"
        workspaceSlug="prep"
        scopeKey="exam-csit"
        examTitle="GATE CSIT"
        mcpActiveConnections={1}
        workflows={workflows}
        activeWorkflowId="custom-mock"
        onWorkflowChange={() => {}}
        initialDrafts={{
          "exam-csit:custom-mock": "Custom prompt override",
        }}
      />
    )

    expect(editedHtml).toContain("Custom prompt override")
    expect(editedHtml).toContain("Reset")
    expect(editedHtml).toContain("Copy prompt")
    expect(editedHtml).toContain("Open in ChatGPT")
    expect(editedHtml).toContain("Open in Claude")
    expect(editedHtml).toContain("Open in Gemini")

    const launchDescriptors = getAssistantPromptLaunchDescriptors(
      "Custom prompt override"
    )
    expect(launchDescriptors[0]?.launchMethod).toBe("url-prefill")
    expect(launchDescriptors[0]?.launchUrl).toBe(
      "https://chatgpt.com/?q=Custom%20prompt%20override"
    )
    expect(launchDescriptors[1]?.launchMethod).toBe("url-prefill")
    expect(launchDescriptors[1]?.launchUrl).toBe(
      "https://claude.ai/new?q=Custom%20prompt%20override"
    )
    expect(launchDescriptors[2]?.launchMethod).toBe("clipboard-handoff")
    expect(launchDescriptors[2]?.launchUrl).toBe(
      "https://gemini.google.com/app"
    )
  })

  test("TestTrajectoryCard updates Selected Attempt Inspector and renders empty CTA; StudyQueueCard renders checked state", () => {
    const selectedHtml = renderToStaticMarkup(
      <TestTrajectoryCard
        workspaceSlug="prep"
        attempts={sampleAttempts}
        pendingSubmission={null}
        hasAssessments={true}
        initialSelectedAttemptId="att-1"
      />
    )
    expect(selectedHtml).toContain("50%") // Avg Score (32+68)/2
    expect(selectedHtml).toContain("68%") // Best
    expect(selectedHtml).toContain("Diagnostic Mock #1")
    expect(selectedHtml).toContain("32 / 100")
    expect(selectedHtml).toContain(
      "/workspace/prep/assessments/attempts/att-1/analysis"
    )

    const emptyHtml = renderToStaticMarkup(
      <TestTrajectoryCard
        workspaceSlug="prep"
        attempts={[]}
        pendingSubmission={null}
        hasAssessments={true}
        onSelectCustomMock={() => {}}
      />
    )
    expect(emptyHtml).toContain("No evaluated tests yet")
    expect(emptyHtml).toContain("Custom Mock in AI Assistant")

    const singleAttemptHtml = renderToStaticMarkup(
      <TestTrajectoryCard
        workspaceSlug="prep"
        attempts={[sampleAttempts[0]]}
        pendingSubmission={null}
        hasAssessments={true}
      />
    )
    expect(singleAttemptHtml).toContain("One evaluated attempt recorded")
    expect(singleAttemptHtml).not.toContain("Score trajectory across last")

    const queueHtml = renderToStaticMarkup(
      <StudyQueueCard
        workspaceSlug="prep"
        activeExamId="exam-csit"
        items={[
          {
            id: "task-1",
            stage: "Learn",
            title: "Graph Traversal",
            meta: "Algorithms · Chapter 1",
            href: "/workspace/prep/exam-prep/exam-csit/subjects/subj-1",
          },
          {
            id: "task-2",
            stage: "Practice",
            title: "DP Memoization",
            meta: "Algorithms · Chapter 2",
            href: "/workspace/prep/exam-prep/exam-csit/subjects/subj-2",
          },
        ]}
        initialCheckedIds={{ "task-1": true }}
      />
    )
    expect(queueHtml).toContain("1/2 done")
    expect(queueHtml).toContain("line-through")
  })

  test("WorkspaceLoading skeleton exposes accessible status and motion-reduce classes", () => {
    const loadingHtml = renderToStaticMarkup(<WorkspaceLoading />)
    expect(loadingHtml).toContain('role="status"')
    expect(loadingHtml).toContain('aria-busy="true"')
    expect(loadingHtml).toContain("motion-reduce:animate-none")
  })
})
