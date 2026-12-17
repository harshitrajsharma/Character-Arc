"use client"

import { useState } from "react"
import type {
  CockpitAttemptItem,
  CockpitCopilotWorkflow,
  CockpitCopilotWorkflowId,
  CockpitStudyQueueItem,
} from "@/lib/workspaces/workspace-home-cockpit"
import { AiCopilotCard } from "./ai-copilot-card"
import { StudyQueueCard } from "./study-queue-card"
import { TestTrajectoryCard } from "./test-trajectory-card"
import {
  UpcomingTestsCard,
  type CockpitScheduledTestItem,
} from "./upcoming-tests-card"

export function WorkspaceCockpitBody({
  workspaceName,
  workspaceSlug,
  activeExamId,
  activeExamTitle,
  studyQueue,
  copilotWorkflows,
  mcpActiveConnections,
  recentAttempts,
  pendingSubmission,
  scheduledTests,
  today,
  hasExamPrep,
  hasAssessments,
}: {
  workspaceName: string
  workspaceSlug: string
  activeExamId: string | null
  activeExamTitle: string | null
  studyQueue: readonly CockpitStudyQueueItem[]
  copilotWorkflows: readonly CockpitCopilotWorkflow[]
  mcpActiveConnections: number
  recentAttempts: readonly CockpitAttemptItem[]
  pendingSubmission: {
    id: string
    assessmentId: string
    title: string
    submittedAt: string
    releaseAt: string | null
    processing: string | null
  } | null
  scheduledTests: readonly CockpitScheduledTestItem[]
  today: string
  hasExamPrep: boolean
  hasAssessments: boolean
}) {
  const [activeWorkflowId, setActiveWorkflowId] =
    useState<CockpitCopilotWorkflowId>("weak-topic-drill")

  const copilotSectionId = "ai-copilot-studio"
  const showExamOperations = hasExamPrep && Boolean(activeExamId)

  function handleSelectCustomMock() {
    setActiveWorkflowId("custom-mock")
    if (typeof document !== "undefined") {
      const reducedMotion =
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches
      document
        .getElementById(copilotSectionId)
        ?.scrollIntoView({
          behavior: reducedMotion ? "auto" : "smooth",
          block: "nearest",
        })
    }
  }

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left column (lg:col-span-7): Today's Study Queue (when exam active) + AI Study Assistant */}
      <div className="flex min-w-0 flex-col gap-6 lg:col-span-7">
        {showExamOperations ? (
          <StudyQueueCard
            workspaceSlug={workspaceSlug}
            activeExamId={activeExamId}
            items={studyQueue}
          />
        ) : null}

        <AiCopilotCard
          id={copilotSectionId}
          workspaceName={workspaceName}
          workspaceSlug={workspaceSlug}
          scopeKey={activeExamId ?? workspaceSlug}
          examTitle={activeExamTitle}
          mcpActiveConnections={mcpActiveConnections}
          workflows={copilotWorkflows}
          activeWorkflowId={activeWorkflowId}
          onWorkflowChange={setActiveWorkflowId}
        />
      </div>

      {/* Right column (lg:col-span-5): Test Trajectory + Upcoming Tests (when exam active) */}
      <div className="flex min-w-0 flex-col gap-6 lg:col-span-5">
        <TestTrajectoryCard
          workspaceSlug={workspaceSlug}
          attempts={recentAttempts}
          pendingSubmission={pendingSubmission}
          hasAssessments={hasAssessments}
          onSelectCustomMock={handleSelectCustomMock}
        />

        {showExamOperations ? (
          <UpcomingTestsCard
            workspaceSlug={workspaceSlug}
            activeExamId={activeExamId}
            scheduledTests={scheduledTests}
            today={today}
          />
        ) : null}
      </div>
    </div>
  )
}
