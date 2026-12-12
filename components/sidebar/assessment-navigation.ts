import { HistoryIcon, LibraryIcon, UsersIcon } from "lucide-react"

import { workspaceRoutes } from "@/lib/routes/workspace-tools"

export function getAssessmentLibraryLinks(slug: string) {
  const home = workspaceRoutes.mockTests.home(slug)
  return [
    {
      key: "questions",
      title: "Question bank",
      url: workspaceRoutes.mockTests.questions(slug),
      icon: LibraryIcon,
    },
    {
      key: "community",
      title: "Community",
      url: `${home}?tab=community`,
      icon: UsersIcon,
    },
    {
      key: "attempts",
      title: "Attempt history",
      url: `${home}?tab=attempts`,
      icon: HistoryIcon,
    },
  ] as const
}

export function getAssessmentDestination(
  pathname: string,
  assessmentsPath: string,
  tab: string | null
) {
  if (pathname === assessmentsPath) {
    if (tab === "community") return "community"
    if (tab === "attempts") return "attempts"
    return "assessments"
  }
  if (!pathname.startsWith(`${assessmentsPath}/`)) return null
  if (
    pathname === `${assessmentsPath}/questions` ||
    pathname.startsWith(`${assessmentsPath}/questions/`)
  ) {
    return "questions"
  }
  if (pathname.startsWith(`${assessmentsPath}/attempts/`)) return "attempts"
  return "assessments"
}
