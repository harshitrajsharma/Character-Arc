import { workspaceRoutes } from "@/lib/routes/workspace-tools"

export type BreadcrumbSegment = {
  label: string
  href?: string
  id?: string
}

export type BreadcrumbState = {
  segments: BreadcrumbSegment[]
  backHref?: string
  backLabel?: string
}

export type BreadcrumbHint = {
  label?: string
  id?: string
  ancestors?: BreadcrumbSegment[]
}

export type BreadcrumbPresentation = BreadcrumbState & {
  phase: "resolved" | "anticipated" | "loading" | "unavailable"
}

const routeOrigin = "https://navigation.invalid"

export function breadcrumbPath(href: string) {
  if (!href.startsWith("/") || href.startsWith("//") || href.includes("\\"))
    return null
  const url = new URL(href, routeOrigin)
  if (url.origin !== routeOrigin) return null
  return url.pathname.replace(/\/$/, "") || "/"
}

export function breadcrumbWorkspace(pathname: string) {
  return pathname.match(/^\/workspace\/([^/]+)(?:\/|$)/)?.[1] ?? null
}

export function segmentIdentity(pathname: string, segment: BreadcrumbSegment) {
  return (
    segment.id ?? (segment.href && breadcrumbPath(segment.href)) ?? pathname
  )
}

const primaryPaths = new Set(["/", "/dashboard", "/workspace", "/tools"])

export function usesPrimaryNavigation(pathname: string) {
  return primaryPaths.has(pathname) || /^\/workspace\/[^/]+$/.test(pathname)
}

function routeOutline(path: string, workspace: string | null) {
  const workspaceHome = workspace ? `/workspace/${workspace}` : null
  if (!workspaceHome || !path.startsWith(workspaceHome + "/"))
    return path.startsWith("/tools/")
      ? [{ label: "Learning features", href: "/tools" }]
      : []

  const segments = [{ label: "Workspace", href: workspaceHome }]
  const moduleName = path.slice(workspaceHome.length + 1).split("/")[0]
  if (moduleName === "assessments") {
    const home = workspaceHome + "/assessments"
    segments.push({ label: "Assessments", href: home })
    if (path === home + "/questions" || path.startsWith(home + "/questions/"))
      segments.push({ label: "Question Bank", href: home + "/questions" })
  }
  if (moduleName === "exam-prep")
    segments.push({ label: "Exam Prep", href: workspaceHome + "/exam-prep" })
  return segments
}

const staticDestinations = new Map([
  ["exam-prep", "Exam Prep"],
  ["exam-prep/new", "New Exam"],
  ["assessments", "Assessments"],
  ["assessments/authoring", "Authoring Suite"],
  ["assessments/questions", "Question Bank"],
  ["assessments/questions/new", "New Question"],
])

export function presentDestination({
  pathname,
  workspace,
  committed,
  known,
  hint,
  unavailable,
}: {
  pathname: string
  workspace: string | null
  committed?: BreadcrumbState | null
  known?: BreadcrumbState
  hint?: BreadcrumbHint
  unavailable?: boolean
}): BreadcrumbPresentation | null {
  if (usesPrimaryNavigation(pathname) && !unavailable) return null
  const outline = routeOutline(pathname, workspace)
  if (unavailable)
    return {
      segments: [
        ...outline.filter(({ href }) => href !== pathname),
        { label: "Unavailable", id: `unavailable:${pathname}` },
      ],
      backHref: outline.findLast(({ href }) => href !== pathname)?.href,
      phase: "unavailable",
    }

  const staticLabel = workspace
    ? staticDestinations.get(pathname.slice(`/workspace/${workspace}/`.length))
    : undefined
  if (known && !hint && !staticLabel) return { ...known, phase: "anticipated" }

  // Reuse an ancestor from the current, authorized hierarchy if it is the target.
  const targetIndex =
    committed?.segments.findIndex(
      (segment) => segment.href && breadcrumbPath(segment.href) === pathname
    ) ?? -1
  if (committed && targetIndex >= 0 && !hint?.label && !staticLabel) {
    const segments = committed.segments.slice(0, targetIndex + 1)
    return { segments, backHref: segments.at(-2)?.href, phase: "anticipated" }
  }

  const possibleAncestors = [...outline, ...(committed?.segments ?? [])]
  const related = possibleAncestors.filter((segment) => {
    const href = segmentIdentity(pathname, segment)
    return href.startsWith("/") && pathname.startsWith(href + "/")
  })
  const ancestors = hint?.ancestors
    ? [
        ...related.filter(
          (segment) =>
            !hint.ancestors?.some(({ href }) => href === segment.href)
        ),
        ...hint.ancestors,
      ]
    : related
  const segments = Array.from(
    new Map(
      ancestors.map((segment) => [segmentIdentity(pathname, segment), segment])
    ).values()
  )
  const label = hint?.label ?? staticLabel
  const destination = hint?.id ?? pathname
  const parents = segments.filter(
    (item) => segmentIdentity(pathname, item) !== destination
  )
  const backHref = parents.at(-1)?.href
  if (label)
    return {
      segments: [...parents, { label, href: pathname, id: hint?.id }],
      backHref,
      phase: hint ? "anticipated" : "resolved",
    }

  return {
    segments: [...segments, { label: "Loading…", id: `loading:${pathname}` }],
    backHref,
    phase: "loading",
  }
}

export function assessmentAnalysisHint(
  workspaceSlug: string,
  assessmentId: string,
  title: string,
  shared = false
): BreadcrumbHint {
  return {
    label: "Analysis",
    ancestors: [
      {
        label: title,
        href: shared
          ? workspaceRoutes.mockTests.share(assessmentId)
          : workspaceRoutes.mockTests.detail(workspaceSlug, assessmentId),
      },
    ],
  }
}

export function examSubjectHint(
  workspaceSlug: string,
  examId: string,
  examTitle: string,
  subjectTitle: string
): BreadcrumbHint {
  return {
    label: subjectTitle,
    ancestors: [
      {
        label: examTitle,
        href: workspaceRoutes.examPrep.exam(workspaceSlug, examId),
      },
    ],
  }
}
