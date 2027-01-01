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
    step: "01",
    label: "Learn",
    detail: "Shared syllabus & topics",
    href: "#step-02",
    icon: BookOpenIcon,
    accentClass: "border-brand-cyan-line bg-brand-cyan-soft text-brand-cyan-ink",
  },
  {
    key: "revise",
    step: "02",
    label: "Revise",
    detail: "Standard & High Yield reps",
    href: "#step-02",
    icon: RotateCcwIcon,
    accentClass: "border-brand-neon-line bg-brand-neon-soft text-brand-neon-ink",
  },
  {
    key: "practice",
    step: "03",
    label: "Practice",
    detail: "Instant untimed drills",
    href: "#step-04",
    icon: TargetIcon,
    accentClass:
      "border-brand-amber-line bg-brand-amber-soft text-brand-amber-ink",
  },
  {
    key: "test",
    step: "04",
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
    <div className="mt-12 overflow-hidden rounded-2xl border border-border bg-card/80 p-5 shadow-xs backdrop-blur-xs sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-4">
        <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-foreground">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-neon-line bg-brand-neon-soft px-3 py-1 text-brand-neon-ink">
            <LayersIcon className="size-3.5 shrink-0" aria-hidden="true" />
            Multi-exam shared subjects
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-violet-line bg-brand-violet-soft px-3 py-1 text-brand-violet-ink">
            <LibraryIcon className="size-3.5 shrink-0" aria-hidden="true" />
            1 reusable Question Bank
          </span>
        </div>
        <p className="text-xs text-muted-foreground">
          Every stage feeds the next
        </p>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {LOOP_STAGES.map((stage) => (
          <Link
            key={stage.key}
            href={stage.href}
            className="group flex min-w-0 flex-col gap-2.5 rounded-xl border border-border bg-background/80 p-3.5 transition-all duration-200 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none [@media(hover:hover)]:hover:-translate-y-0.5 [@media(hover:hover)]:hover:border-brand-neon-line [@media(hover:hover)]:hover:shadow-xs"
          >
            <div className="flex min-w-0 items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  className={cn(
                    "flex size-8 shrink-0 items-center justify-center rounded-lg border",
                    stage.accentClass
                  )}
                >
                  <stage.icon className="size-4" aria-hidden="true" />
                </span>
                <span className="truncate font-heading text-sm font-semibold text-foreground">
                  {stage.label}
                </span>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1 font-mono text-[11px] font-medium text-muted-foreground">
                {stage.step}
                <ArrowRightIcon
                  aria-hidden="true"
                  className="size-3 text-brand-neon-ink opacity-0 transition-all duration-200 group-focus-visible:opacity-100 [@media(hover:hover)]:group-hover:translate-x-0.5 [@media(hover:hover)]:group-hover:opacity-100"
                />
              </span>
            </div>
            <span className="truncate text-xs text-muted-foreground">
              {stage.detail}
            </span>
          </Link>
        ))}
      </div>

      <nav
        aria-label="Walkthrough steps"
        className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-border/60 pt-3.5"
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
