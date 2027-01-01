import Link from "next/link"
import {
  ArrowRightIcon,
  BookOpenIcon,
  ClipboardCheckIcon,
  LayersIcon,
  LibraryIcon,
  RotateCcwIcon,
  TargetIcon,
} from "lucide-react"

import { cn } from "@/lib/utils"

const LOOP_STAGES = [
  {
    key: "learn",
    label: "Learn",
    detail: "Shared syllabus & topics",
    href: "#step-02",
    icon: BookOpenIcon,
    accentClass: "border-brand-cyan-line bg-brand-cyan-soft text-brand-cyan-ink",
  },
  {
    key: "revise",
    label: "Revise",
    detail: "Standard & High Yield reps",
    href: "#step-02",
    icon: RotateCcwIcon,
    accentClass: "border-brand-neon-line bg-brand-neon-soft text-brand-neon-ink",
  },
  {
    key: "practice",
    label: "Practice",
    detail: "Instant untimed drills",
    href: "#step-04",
    icon: TargetIcon,
    accentClass:
      "border-brand-amber-line bg-brand-amber-soft text-brand-amber-ink",
  },
  {
    key: "test",
    label: "Test",
    detail: "CBT mocks & mastery matrix",
    href: "#step-05",
    icon: ClipboardCheckIcon,
    accentClass:
      "border-brand-violet-line bg-brand-violet-soft text-brand-violet-ink",
  },
] as const

const STEP_ANCHORS = [
  { label: "01 Home", href: "#step-01" },
  { label: "02 Syllabus", href: "#step-02" },
  { label: "03 Question Bank", href: "#step-03" },
  { label: "04 Practice Room", href: "#step-04" },
  { label: "05 CBT Room", href: "#step-05" },
  { label: "06 Mastery Matrix", href: "#step-06" },
] as const

export function LandingLoopStrip() {
  return (
    <div className="mt-12 rounded-2xl border border-border bg-card/80 p-5 shadow-xs backdrop-blur-xs sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 pb-4">
        <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-foreground">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-neon-line bg-brand-neon-soft px-3 py-1 text-brand-neon-ink">
            <LayersIcon className="size-3.5" aria-hidden="true" />
            Multi-exam shared subjects
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-violet-line bg-brand-violet-soft px-3 py-1 text-brand-violet-ink">
            <LibraryIcon className="size-3.5" aria-hidden="true" />
            1 reusable Question Bank
          </span>
        </div>
        <p className="text-xs text-muted-foreground">
          Every stage feeds straight into the next
        </p>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr] lg:items-center lg:gap-2">
        {LOOP_STAGES.map((stage, idx) => (
          <div
            key={stage.key}
            className="contents"
          >
            <Link
              href={stage.href}
              className={cn(
                "group flex items-center gap-3 rounded-xl border border-border bg-background/80 p-3.5 transition-all duration-200 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none [@media(hover:hover)]:hover:-translate-y-0.5 [@media(hover:hover)]:hover:border-brand-neon-line [@media(hover:hover)]:hover:shadow-xs"
              )}
            >
              <span
                className={cn(
                  "flex size-9 shrink-0 items-center justify-center rounded-lg border",
                  stage.accentClass
                )}
              >
                <stage.icon className="size-4" aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block font-heading text-sm font-semibold text-foreground">
                  {stage.label}
                </span>
                <span className="block truncate text-xs text-muted-foreground">
                  {stage.detail}
                </span>
              </span>
            </Link>
            {idx < LOOP_STAGES.length - 1 ? (
              <ArrowRightIcon
                aria-hidden="true"
                className="hidden size-4 shrink-0 text-muted-foreground/60 lg:block"
              />
            ) : null}
          </div>
        ))}
      </div>

      <nav
        aria-label="Walkthrough steps"
        className="mt-4 flex flex-wrap items-center gap-2 border-t border-border/70 pt-4"
      >
        <span className="mr-1 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
          Jump to:
        </span>
        {STEP_ANCHORS.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="inline-flex min-h-7 items-center rounded-full border border-border bg-background px-2.5 py-0.5 text-xs font-medium text-muted-foreground transition-colors hover:border-brand-neon-line hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            {item.label}
          </Link>
        ))}
      </nav>
    </div>
  )
}
