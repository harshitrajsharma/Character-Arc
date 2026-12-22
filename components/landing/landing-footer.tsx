import Link from "next/link"
import {
  CharacterArcLogo,
  CharacterArcMark,
} from "@/components/brand/character-arc-logo"
import { LandingContainer } from "@/components/landing/primitives"

export function LandingFooter() {
  return (
    <footer className="border-t border-border">
      <LandingContainer className="flex flex-col items-start justify-between gap-6 py-8 lg:flex-row lg:items-center">
        <div>
          <div className="flex items-center gap-2">
            <CharacterArcMark />
            <CharacterArcLogo className="h-6 w-auto sm:h-7" />
          </div>
          <p className="mt-2 max-w-sm text-xs text-muted-foreground">
            Free exam preparation workspace and TCS iON–style CBT mock exams for
            Indian competitive exams — powered by the AI app you already use.
          </p>
        </div>
        <nav
          aria-label="Footer"
          className="flex flex-wrap items-center gap-x-6 gap-y-1 text-sm font-medium"
        >
          <Link
            href="#ask-ai"
            className="inline-flex min-h-11 items-center rounded-sm text-muted-foreground underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring"
          >
            Ask your AI
          </Link>
          <Link
            href="#product"
            className="inline-flex min-h-11 items-center rounded-sm text-muted-foreground underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring"
          >
            Features
          </Link>
          <Link
            href="#workflow"
            className="inline-flex min-h-11 items-center rounded-sm text-muted-foreground underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring"
          >
            How it works
          </Link>
          <Link
            href="/llms.txt"
            className="inline-flex min-h-11 items-center rounded-sm text-muted-foreground underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring"
          >
            llms.txt
          </Link>
          <Link
            href="/skills/exam-prep-coach.md"
            className="inline-flex min-h-11 items-center rounded-sm text-muted-foreground underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring"
          >
            Exam Prep skill
          </Link>
          <Link
            href="/skills/mock-test-builder.md"
            className="inline-flex min-h-11 items-center rounded-sm text-muted-foreground underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring"
          >
            Mock Test skill
          </Link>
          <Link
            href="/login"
            className="inline-flex min-h-11 items-center rounded-sm text-muted-foreground underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring"
          >
            Sign in
          </Link>
          <Link
            href="/signup"
            className="inline-flex min-h-11 items-center rounded-sm text-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
          >
            Start free
          </Link>
        </nav>
      </LandingContainer>
      <div className="flex justify-center bg-brand-neon pt-2">
        <CharacterArcLogo className="h-28 w-auto brightness-100 dark:brightness-100 sm:h-44" />
      </div>
    </footer>
  )
}
