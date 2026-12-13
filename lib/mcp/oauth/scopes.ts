import type { ToolManifest } from "@/lib/tools/contracts"
import { isNativeLearningModule } from "@/lib/workspaces/native-modules"

const learnerWrites = new Set([
  "exam.create",
  "subject.create",
  "topic.set-progress",
  "assessment.create",
  "attempt.create",
  "attempt.record-answer",
  "attempt.record-answers",
  "attempt.submit",
])

export function isOAuthActionAllowed(
  tool: string,
  action: ToolManifest["actions"][number],
  canWrite: boolean
) {
  return (
    isNativeLearningModule(tool) &&
    (action.readOnly || (canWrite && learnerWrites.has(action.key)))
  )
}
