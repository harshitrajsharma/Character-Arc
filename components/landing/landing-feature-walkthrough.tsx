import { existsSync } from "node:fs"
import { join } from "node:path"
import { CheckCircle2Icon, ImageIcon } from "lucide-react"

import { LandingLoopStrip } from "@/components/landing/landing-loop-strip"
import { LandingReveal } from "@/components/landing/landing-motion"
import { LandingContainer } from "@/components/landing/primitives"
import { cn } from "@/lib/utils"

export interface LandingScreenshotItem {
  stepId: string
  routeLabel: string
  stageTag: string
  lightSrc?: string
  darkSrc: string
  expectedPath: string
  eyebrow: string
  title: string
  description: string
  bullets: readonly string[]
}

export const LANDING_SCREENSHOTS: readonly LandingScreenshotItem[] = [
  {
    stepId: "step-01",
    routeLabel: "characterarc.xyz/workspace",
    stageTag: "Multi-exam sync",
    lightSrc: "/landing/01-workspace-dashboard-light.png",
    darkSrc: "/landing/01-workspace-dashboard-dark.png",
    expectedPath:
      "public/landing/01-workspace-dashboard-{light,dark}.png",
    eyebrow: "Home & Study Timeline",
    title: "One visual home for multiple exams",
    description:
      "Works for any Indian competitive or CBT-based exam — such as GATE, JEE, NEET, SSC, Banking/IBPS/SBI, CAT, CUET, Railways/RRB, or UPSC/State PSC — with shared subjects synced automatically across every exam.",
    bullets: [
      "Track multiple exams at once (e.g., IBPS PO, SBI PO & RBI Grade B) with shared subjects synced automatically",
      "Study Timeline heatmap, daily activity feed, and Current/Max Streak cards",
      "Up next focus strip and exam countdowns so every session starts clear",
    ],
  },
  {
    stepId: "step-02",
    routeLabel: "characterarc.xyz/exams/ibps-po",
    stageTag: "Shared syllabus",
    lightSrc: "/landing/02-subject-syllabus-light.png",
    darkSrc: "/landing/02-subject-syllabus-dark.png",
    expectedPath: "public/landing/02-subject-syllabus-{light,dark}.png",
    eyebrow: "Shared Syllabus & Reps",
    title: "Syllabus, High Yield topics & revision reps",
    description:
      "Structure your preparation cleanly instead of digging through pinned chat messages. Update a common subject once and progress stays synced across every exam that shares it.",
    bullets: [
      "Exam → Subject → Chapter → Topic hierarchy where shared/common subjects stay synced across exams",
      "Standard (3 reps) vs High Yield (5 reps) configurable targets",
      "Scheduled tests and external coaching score logs alongside topics",
    ],
  },
  {
    stepId: "step-03",
    routeLabel: "characterarc.xyz/assessments/questions",
    stageTag: "KaTeX + SVG/Mermaid",
    lightSrc: "/landing/03-question-bank-light.png",
    darkSrc: "/landing/03-question-bank-dark.png",
    expectedPath: "public/landing/03-question-bank-{light,dark}.png",
    eyebrow: "Question Bank",
    title:
      "Build a reusable question bank with math, diagrams & source provenance.",
    description:
      "Author questions directly or let your connected AI generate and link them over MCP — complete with KaTeX math, crisp vector diagrams, and difficulty levels.",
    bullets: [
      "Author manually or generate via AI over MCP with KaTeX math and inline SVG / Mermaid diagrams",
      "Every question tracks PYQ / book source provenance, exam year/marks, tags, and descriptive difficulty (Basic → Advanced)",
      "Linked straight to syllabus topics so questions power both Practice Room drills and timed CBT papers",
    ],
  },
  {
    stepId: "step-04",
    routeLabel: "characterarc.xyz/assessments/practice",
    stageTag: "0ms instant check",
    lightSrc: "/landing/04-practice-room-light.png",
    darkSrc: "/landing/04-practice-room-dark.png",
    expectedPath: "public/landing/04-practice-room-{light,dark}.png",
    eyebrow: "Practice Room & History",
    title: "Turn your Question Bank into instant, untimed drills.",
    description:
      "Drill specific topics or missed PYQs without spinning up a full timed mock — every check runs instantaneously with explanations, history, and topic links.",
    bullets: [
      "Custom or AI-curated drills filtered by subject, PYQ, difficulty, or history (Unseen, Wrong before, Mastered)",
      "Instant 0ms answer checks with worked KaTeX explanations, virtual scientific calculator, and per-question history",
      "Full searchable Practice History where every check feeds directly into your weak-area mastery",
    ],
  },
  {
    stepId: "step-05",
    routeLabel: "characterarc.xyz/assessments/cbt",
    stageTag: "TCS iON CBT",
    lightSrc: "/landing/05-cbt-exam-room-light.png",
    darkSrc: "/landing/05-cbt-exam-room-dark.png",
    expectedPath: "public/landing/05-cbt-exam-room-{light,dark}.png",
    eyebrow: "CBT Exam Room",
    title: "Real TCS iON–style CBT exam room",
    description:
      "Practice under the same screen layout and pressure you will face on exam day, launched straight from a link your AI publishes for you.",
    bullets: [
      "Question palette: Answered, Not Answered, Marked for Review, and Not Visited",
      "Countdown timer, section switching, question shuffling, and virtual calculator",
      "MCQ, MSQ, True/False, and exact Numeric (NAT) with accurate negative marking",
    ],
  },
  {
    stepId: "step-06",
    routeLabel: "characterarc.xyz/assessments/analysis",
    stageTag: "Retake matrix",
    lightSrc: "/landing/06-attempt-analysis-light.png",
    darkSrc: "/landing/06-attempt-analysis-dark.png",
    expectedPath: "public/landing/06-attempt-analysis-{light,dark}.png",
    eyebrow: "Analysis & Attempt Mastery Matrix",
    title: "Compare every retake with the Attempt Mastery Matrix.",
    description:
      "Stack multiple mock test attempts side-by-side question by question to spot repeated traps, track mistakes turned into mastered answers across retakes, and watch accuracy and timing improve over time — feeding directly back into weak-topic mastery and your AI coach.",
    bullets: [
      "Attempt Mastery Matrix compares every retake side-by-side with Flawless, Remediated, Regression, and Persistent gap diagnoses",
      "Track score, accuracy, and per-question speed improvement alongside official keys and worked solutions",
      "Unified mastery across Practice Room + Mock Tests feeds weak topics straight back to Exam Prep and your AI coach",
    ],
  },
]

export function LandingFeatureWalkthrough() {
  return (
    <section
      id="product"
      aria-labelledby="product-title"
      className="scroll-mt-24 py-16 sm:py-24"
    >
      <LandingContainer>
        <LandingReveal className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-semibold tracking-widest text-brand-neon-ink uppercase">
            Inside Character Arc
          </p>
          <h2
            id="product-title"
            className="mt-3 font-heading text-3xl font-semibold text-balance sm:text-4xl"
          >
            Your AI does the setup. You focus on learning and testing.
          </h2>
          <p className="mt-4 text-base leading-relaxed text-pretty text-muted-foreground">
            Follow the full Learn → Revise → Practice → Test loop — every
            syllabus update, Question Bank item, Practice drill, and mock test
            stays organized in one calm workspace.
          </p>
        </LandingReveal>

        <LandingReveal delay={0.06}>
          <LandingLoopStrip />
        </LandingReveal>

        <div className="mt-14 space-y-16 sm:mt-20 sm:space-y-24">
          {LANDING_SCREENSHOTS.map((feature, index) => {
            const darkFilePath = join(
              process.cwd(),
              "public",
              feature.darkSrc.replace(/^\//, "")
            )
            const hasDarkImage = existsSync(darkFilePath)
            const lightFilePath = feature.lightSrc
              ? join(
                  process.cwd(),
                  "public",
                  feature.lightSrc.replace(/^\//, "")
                )
              : null
            const hasLightImage = Boolean(
              lightFilePath && existsSync(lightFilePath)
            )
            const hasPair = Boolean(
              feature.lightSrc && hasLightImage && hasDarkImage
            )
            const reverse = index % 2 === 1

            return (
              <LandingReveal key={feature.darkSrc}>
                <div
                  id={feature.stepId}
                  className="grid scroll-mt-24 items-center gap-8 lg:grid-cols-12 lg:gap-12"
                >
                  <div
                    className={cn(
                      "min-w-0 lg:col-span-7",
                      reverse && "lg:order-2"
                    )}
                  >
                    <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm transition-[transform,box-shadow] duration-300 [@media(hover:hover)]:hover:-translate-y-0.5 [@media(hover:hover)]:hover:shadow-md">
                      <div
                        aria-hidden="true"
                        className="flex items-center justify-between gap-3 border-b border-border/70 bg-muted/40 px-3.5 py-2"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <div className="flex shrink-0 items-center gap-1.5">
                            <span className="size-2.5 rounded-full bg-muted-foreground/25" />
                            <span className="size-2.5 rounded-full bg-muted-foreground/25" />
                            <span className="size-2.5 rounded-full bg-muted-foreground/25" />
                          </div>
                          <span className="ml-2 truncate rounded-md border border-border/60 bg-background/70 px-2.5 py-0.5 font-mono text-[11px] text-muted-foreground">
                            {feature.routeLabel}
                          </span>
                        </div>
                        <span className="hidden shrink-0 items-center rounded-full border border-border bg-background/80 px-2 py-0.5 text-[10px] font-medium text-muted-foreground sm:inline-flex">
                          {feature.stageTag}
                        </span>
                      </div>

                      <div className="relative aspect-16/10 w-full overflow-hidden bg-card">
                        {hasPair && feature.lightSrc ? (
                          <>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={feature.lightSrc}
                              alt={feature.title}
                              width={2880}
                              height={1800}
                              loading="lazy"
                              decoding="async"
                              className="block size-full object-cover object-top dark:hidden"
                            />
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={feature.darkSrc}
                              alt={feature.title}
                              width={2880}
                              height={1800}
                              loading="lazy"
                              decoding="async"
                              className="hidden size-full object-cover object-top dark:block"
                            />
                          </>
                        ) : hasDarkImage ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            src={feature.darkSrc}
                            alt={feature.title}
                            width={2880}
                            height={1800}
                            loading="lazy"
                            decoding="async"
                            className="block size-full object-cover object-top"
                          />
                        ) : (
                          <div className="flex size-full flex-col items-center justify-center bg-surface-inset px-6 text-center">
                            <span className="flex size-12 items-center justify-center rounded-xl border border-border bg-card text-muted-foreground">
                              <ImageIcon className="size-6" aria-hidden="true" />
                            </span>
                            <p className="mt-4 text-sm font-medium text-foreground">
                              {feature.eyebrow} preview
                            </p>
                            <p className="mt-2 rounded-full border border-border bg-card px-3 py-1 font-mono text-xs text-muted-foreground">
                              {feature.expectedPath}
                            </p>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  <div
                    className={cn(
                      "min-w-0 lg:col-span-5",
                      reverse && "lg:order-1"
                    )}
                  >
                    <p className="text-xs font-semibold tracking-widest text-brand-neon-ink uppercase">
                      0{index + 1} · {feature.eyebrow}
                    </p>
                    <h3 className="mt-3 font-heading text-2xl font-semibold text-balance sm:text-3xl">
                      {feature.title}
                    </h3>
                    <p className="mt-4 text-base leading-relaxed text-pretty text-muted-foreground">
                      {feature.description}
                    </p>
                    <ul className="mt-6 space-y-3">
                      {feature.bullets.map((bullet) => (
                        <li
                          key={bullet}
                          className="flex items-start gap-2.5 text-sm leading-relaxed text-foreground"
                        >
                          <CheckCircle2Icon
                            className="mt-0.5 size-4 shrink-0 text-success-ink"
                            aria-hidden="true"
                          />
                          <span>{bullet}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </LandingReveal>
            )
          })}
        </div>
      </LandingContainer>
    </section>
  )
}
