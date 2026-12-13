"use client"

import Link from "next/link"
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react"
import {
  AnimatePresence,
  motion,
  useIsPresent,
  useReducedMotion,
} from "motion/react"

import type { BreadcrumbSegment, BreadcrumbState } from "./breadcrumb-context"
import { cn } from "@/lib/utils"
import { isToolPaused } from "@/lib/tools/availability"
import { NavigationLinkFeedback } from "./navigation-link-feedback"

function formatToolSlug(slug: string): string {
  if (slug === "core.exam-prep" || slug === "exam-prep") return "Exam Prep"
  if (slug === "core.goals-paths" || slug === "goals-paths")
    return "Goals & Paths"
  if (
    slug === "core.mock-tests" ||
    slug === "mock-tests" ||
    slug === "assessments"
  )
    return "Assessments"
  return slug
    .replace(/^core\./, "")
    .split(/[-_]/)
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1))
    .join(" ")
}

export function resolvePathnameBreadcrumbs(
  pathname: string,
  workspaceSlug?: string
): BreadcrumbState | null {
  // Root primary pages - show primary links instead of breadcrumbs
  if (
    pathname === "/" ||
    pathname === "/dashboard" ||
    pathname === "/workspace" ||
    pathname === "/tools" ||
    (workspaceSlug &&
      pathname === `/workspace/${encodeURIComponent(workspaceSlug)}`)
  ) {
    return null
  }

  // Workspace subpages
  if (pathname.startsWith("/workspace/")) {
    const parts = pathname.split("/").filter(Boolean)
    // parts = ['workspace', slug, toolKey, ...]
    const currentSlug = parts[1] || workspaceSlug || ""
    const wsHome = `/workspace/${encodeURIComponent(currentSlug)}`

    if (parts.length === 2) {
      // /workspace/[slug] -> root workspace page
      return null
    }

    const tool = parts[2]
    if (tool === "exam-prep") {
      const examHome = `${wsHome}/exam-prep`
      if (parts.length === 3) {
        return {
          segments: [
            { label: "Workspace", href: wsHome },
            { label: "Exam Prep" },
          ],
          backHref: wsHome,
        }
      }
      if (parts[3] === "new") {
        return {
          segments: [
            { label: "Exam Prep", href: examHome },
            { label: "New Exam" },
          ],
          backHref: examHome,
        }
      }
      const examId = parts[3]
      const examUrl = `${examHome}/${encodeURIComponent(examId)}`
      if (parts.length === 4) {
        return {
          segments: [
            { label: "Exam Prep", href: examHome },
            { label: "Exam Details" },
          ],
          backHref: examHome,
        }
      }
      if (parts[4] === "settings") {
        return {
          segments: [
            { label: "Exam Prep", href: examHome },
            { label: "Exam", href: examUrl },
            { label: "Settings" },
          ],
          backHref: examUrl,
        }
      }
      if (parts[4] === "subjects" && parts[5]) {
        return {
          segments: [{ label: "Exam", href: examUrl }, { label: "Subject" }],
          backHref: examUrl,
        }
      }
    }

    if (tool === "mock-tests" || tool === "assessments") {
      const assessmentHome = `${wsHome}/assessments`
      if (parts.length === 3) {
        return {
          segments: [
            { label: "Workspace", href: wsHome },
            { label: "Assessments" },
          ],
          backHref: wsHome,
        }
      }
      if (parts[3] === "authoring") {
        return {
          segments: [
            { label: "Assessments", href: assessmentHome },
            { label: "Authoring" },
          ],
          backHref: assessmentHome,
        }
      }
      if (parts[3] === "questions") {
        if (parts[4] === "new") {
          return {
            segments: [
              { label: "Questions", href: `${assessmentHome}/questions` },
              { label: "New Question" },
            ],
            backHref: `${assessmentHome}/questions`,
          }
        }
        return {
          segments: [
            { label: "Assessments", href: assessmentHome },
            { label: "Question Bank" },
          ],
          backHref: assessmentHome,
        }
      }
      if (parts[3] === "new") {
        return {
          segments: [
            { label: "Assessments", href: assessmentHome },
            { label: "New Test" },
          ],
          backHref: assessmentHome,
        }
      }
      if (parts[3] === "attempts" && parts[5] === "analysis") {
        return {
          segments: [
            { label: "Assessments", href: assessmentHome },
            { label: "Attempt Analysis" },
          ],
          backHref: assessmentHome,
        }
      }
      const testId = parts[3]
      const testUrl = `${assessmentHome}/${encodeURIComponent(testId)}`
      if (parts[4] === "edit") {
        return {
          segments: [
            { label: "Assessments", href: assessmentHome },
            { label: "Test Paper", href: testUrl },
            { label: "Edit" },
          ],
          backHref: testUrl,
        }
      }
      return {
        segments: [
          { label: "Assessments", href: assessmentHome },
          { label: "Test Paper" },
        ],
        backHref: assessmentHome,
      }
    }

    if (tool === "goals-paths") {
      if (isToolPaused("core.goals-paths")) return null
      const goalsHome = `${wsHome}/goals-paths`
      if (parts.length === 3) {
        return {
          segments: [
            { label: "Workspace", href: wsHome },
            { label: "Goals & Paths" },
          ],
          backHref: wsHome,
        }
      }
      if (parts[3] === "new") {
        return {
          segments: [
            { label: "Goals & Paths", href: goalsHome },
            { label: "New Arc" },
          ],
          backHref: goalsHome,
        }
      }
      const arcId = parts[3]
      const arcUrl = `${goalsHome}/${encodeURIComponent(arcId)}`
      if (parts[4] === "edit") {
        return {
          segments: [
            { label: "Goals & Paths", href: goalsHome },
            { label: "Arc", href: arcUrl },
            { label: "Edit" },
          ],
          backHref: arcUrl,
        }
      }
      return {
        segments: [
          { label: "Goals & Paths", href: goalsHome },
          { label: "Arc Details" },
        ],
        backHref: goalsHome,
      }
    }

    return {
      segments: [
        { label: "Workspace", href: wsHome },
        { label: formatToolSlug(tool) },
      ],
      backHref: wsHome,
    }
  }

  // /tools/[toolSlug]
  if (pathname.startsWith("/tools/")) {
    const slug = pathname.replace("/tools/", "")
    if (isToolPaused(slug.startsWith("core.") ? slug : `core.${slug}`)) return null
    return {
      segments: [
        { label: "Learning features", href: "/tools" },
        { label: formatToolSlug(slug) },
      ],
      backHref: "/tools",
    }
  }

  return null
}

export function NavbarBreadcrumbs({
  pathname,
  state,
}: {
  pathname: string
  state: BreadcrumbState
}) {
  const reduceMotion = useReducedMotion()
  const { segments, backHref, backLabel = "Go back" } = state
  const transition = {
    duration: reduceMotion ? 0 : 0.18,
    ease: "easeOut" as const,
  }

  return (
    <nav
      aria-label="Breadcrumb"
      className="relative flex max-w-[52vw] min-w-0 items-center gap-1.5 rounded-full border border-border/40 bg-background/50 p-1 shadow-2xs backdrop-blur-md xl:max-w-[58vw]"
    >
      {backHref ? (
        <Link
          href={backHref}
          aria-label={backLabel}
          className="group relative flex size-7 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-foreground/10 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronLeftIcon className="size-3.5" aria-hidden="true" />
          <NavigationLinkFeedback />
        </Link>
      ) : null}

      <ol className="relative flex min-w-0 items-center gap-1">
        <AnimatePresence initial={false} mode="popLayout">
          {segments.map((segment, idx) => {
            const isLast = idx === segments.length - 1
            const key = isLast ? pathname : (segment.href ?? `group-${idx}`)

            return (
              <motion.li
                key={key}
                layout={reduceMotion ? false : "position"}
                initial={reduceMotion ? false : { opacity: 0, x: 4 }}
                animate={{ opacity: 1, x: 0 }}
                exit={reduceMotion ? undefined : { opacity: 0, x: -4 }}
                transition={transition}
                className="flex min-w-0 items-center gap-1"
              >
                {idx > 0 && (
                  <ChevronRightIcon
                    className="size-3 shrink-0 text-muted-foreground/40"
                    aria-hidden="true"
                  />
                )}

                <BreadcrumbLabel segment={segment} current={isLast} />
              </motion.li>
            )
          })}
        </AnimatePresence>
      </ol>
    </nav>
  )
}

function BreadcrumbLabel({
  segment,
  current,
}: {
  segment: BreadcrumbSegment
  current: boolean
}) {
  const present = useIsPresent()
  const className =
    "flex min-w-0 items-center gap-1 truncate rounded-full px-2.5 py-1 text-xs transition-colors select-none motion-reduce:transition-none"

  if (current || !segment.href) {
    return (
      <span
        aria-current={current && present ? "page" : undefined}
        aria-hidden={!present || undefined}
        title={segment.label}
        className={cn(
          className,
          current
            ? "max-w-36 bg-foreground/10 font-semibold text-foreground shadow-xs sm:max-w-56 md:max-w-64 dark:bg-foreground/15"
            : "max-w-40 font-medium text-muted-foreground"
        )}
      >
        <span className="truncate">{segment.label}</span>
      </span>
    )
  }

  return (
    <Link
      href={segment.href}
      inert={!present}
      title={segment.label}
      className={cn(
        className,
        "group relative max-w-40 font-medium text-muted-foreground hover:bg-foreground/5 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      )}
    >
      <span className="truncate">{segment.label}</span>
      <NavigationLinkFeedback />
    </Link>
  )
}
