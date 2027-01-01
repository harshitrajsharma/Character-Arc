import {
  HistoryIcon,
  LibraryIcon,
  ListChecksIcon,
  TargetIcon,
  UsersIcon,
} from "lucide-react"

import { isCommunityDiscoveryEnabled } from "@/lib/tools/availability"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"

export function getAssessmentLibraryLinks(
  slug: string,
  options?: { communityEnabled?: boolean }
) {
  const communityEnabled =
    options?.communityEnabled ?? isCommunityDiscoveryEnabled()
  const home = workspaceRoutes.mockTests.home(slug)
  return [
    {
      key: "practice",
      title: "Practice room",
      url: workspaceRoutes.mockTests.practice(slug),
      icon: TargetIcon,
    },
    {
      key: "questions",
      title: "Question bank",
      url: workspaceRoutes.mockTests.questions(slug),
      icon: LibraryIcon,
    },
    ...(communityEnabled
      ? [
          {
            key: "community",
            title: "Community",
            url: `${home}?tab=community`,
            icon: UsersIcon,
          } as const,
        ]
      : []),
    {
      key: "attempts",
      title: "Assessment history",
      url: `${home}?tab=attempts`,
      icon: HistoryIcon,
    },
    {
      key: "practice-history",
      title: "Practice history",
      url: `${workspaceRoutes.mockTests.practice(slug)}?tab=history`,
      icon: ListChecksIcon,
    },
  ] as const
}

export function getAssessmentDestination(
  pathname: string,
  assessmentsPath: string,
  tab: string | null,
  options?: { communityEnabled?: boolean }
) {
  const communityEnabled =
    options?.communityEnabled ?? isCommunityDiscoveryEnabled()
  if (pathname === assessmentsPath) {
    if (communityEnabled && tab === "community") return "community"
    if (tab === "attempts") return "attempts"
    return "assessments"
  }
  if (!pathname.startsWith(`${assessmentsPath}/`)) return null
  if (pathname === `${assessmentsPath}/practice` && tab === "history") {
    return "practice-history"
  }
  if (
    pathname === `${assessmentsPath}/practice` ||
    pathname.startsWith(`${assessmentsPath}/practice/`)
  ) {
    return "practice"
  }
  if (
    pathname === `${assessmentsPath}/questions` ||
    pathname.startsWith(`${assessmentsPath}/questions/`)
  ) {
    return "questions"
  }
  if (pathname.startsWith(`${assessmentsPath}/attempts/`)) return "attempts"
  return "assessments"
}
