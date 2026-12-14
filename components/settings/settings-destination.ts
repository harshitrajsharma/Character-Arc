export type SettingsSectionKey =
  "profile" | "appearance" | "workspace" | "members" | "mcp" | "developer"

export type ExamSettingsSection =
  "identity" | "preparation" | "pattern" | "reference" | "access"
export type SubjectSettingsSection =
  "standard" | "high-yield" | "tests" | "explainer"

export type SettingsDestination =
  | { kind: "root" }
  | { kind: "section"; section: SettingsSectionKey }
  | { kind: "exams" }
  | { kind: "exam"; examId: string; section?: ExamSettingsSection }
  | { kind: "subjects"; examId: string }
  | {
      kind: "subject"
      examId: string
      subjectId: string
      section?: SubjectSettingsSection
    }

export function settingsParent(
  destination: SettingsDestination
): SettingsDestination | null {
  switch (destination.kind) {
    case "root":
      return null
    case "exam":
      return destination.section
        ? { kind: "exam", examId: destination.examId }
        : { kind: "exams" }
    case "subjects":
      return { kind: "exam", examId: destination.examId }
    case "subject":
      return destination.section
        ? {
            kind: "subject",
            examId: destination.examId,
            subjectId: destination.subjectId,
          }
        : { kind: "subjects", examId: destination.examId }
    default:
      return { kind: "root" }
  }
}

export function settingsScope(destination: SettingsDestination) {
  if (destination.kind === "exam") return `exam:${destination.examId}`
  if (destination.kind === "subject")
    return `subject:${destination.examId}:${destination.subjectId}`
  return null
}

export type SettingsDraft = {
  scope: string
  formId: string
  dirty: boolean
  pending: boolean
  valid: boolean
  problem?: string
  reset: () => void
}
