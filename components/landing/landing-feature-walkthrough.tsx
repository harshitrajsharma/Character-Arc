import { existsSync } from "node:fs"
import { join } from "node:path"
import { CheckCircle2Icon, ImageIcon } from "lucide-react"

import { LandingContainer } from "@/components/landing/primitives"
import { cn } from "@/lib/utils"

export const LANDING_SCREENSHOTS = [
  {
    lightSrc: "/landing/01-workspace-dashboard-light.png",
    darkSrc: "/landing/01-workspace-dashboard-dark.png",
    expectedPath:
      "public/landing/01-workspace-dashboard-{light,dark}.png",
    eyebrow: "Dashboard",
    title: "One visual home for any competitive exam",
    description:
      "Works for any Indian competitive or CBT-based exam — such as GATE, JEE, NEET, SSC, Banking/IBPS/SBI, CAT, CUET, Railways/RRB, or UPSC/State PSC — with every subject and milestone in view.",
    bullets: [
      "Rep-based progress across every subject and study stage",
      "Exam countdown, horizon, and clear daily focus",
      "Smart suggestions on what to revise or test next",
    ],
  },
  {
    lightSrc: "/landing/02-subject-syllabus-light.png",
    darkSrc: "/landing/02-subject-syllabus-dark.png",
    expectedPath: "public/landing/02-subject-syllabus-{light,dark}.png",
    eyebrow: "Syllabus & reps",
    title: "Syllabus, High Yield topics & revision reps",
    description:
      "Structure your preparation cleanly instead of digging through pinned chat messages. Tell your AI what you studied today and watch the tracker update automatically.",
    bullets: [
      "Exam → Subject → Chapter → Topic hierarchy",
      "Standard (3 reps) vs High Yield (5 reps) configurable targets",
      "Scheduled tests and external coaching score logs alongside topics",
    ],
  },
  {
    lightSrc: "/landing/03-cbt-exam-room-light.png",
    darkSrc: "/landing/03-cbt-exam-room-dark.png",
    expectedPath: "public/landing/03-cbt-exam-room-{light,dark}.png",
    eyebrow: "CBT exam room",
    title: "Real TCS iON–style CBT exam room",
    description:
      "Practice under the same screen layout and pressure you will face on exam day, launched straight from a link your AI publishes for you.",
    bullets: [
      "Question palette: Answered, Not Answered, Marked for Review, and Not Visited",
      "Countdown timer, section switching, question shuffling, and virtual calculator",
      "MCQ, MSQ, True/False, and Numeric (NAT) with accurate negative marking",
    ],
  },
  {
    lightSrc: "/landing/04-attempt-analysis-light.png",
    darkSrc: "/landing/04-attempt-analysis-dark.png",
    expectedPath: "public/landing/04-attempt-analysis-{light,dark}.png",
    eyebrow: "Analysis & feedback loop",
    title: "Instant analysis that feeds your study plan",
    description:
      "The moment you submit, Character Arc auto-grades your attempt and ties every mistake back to your syllabus so your AI knows what to drill next.",
    bullets: [
      "Question Performance Heatmap and Attempt Mastery Matrix",
      "Section-wise accuracy, negative-marking loss, and worked solutions",
      "Weak topics linked straight back to Exam Prep progress",
    ],
  },
] as const

export function LandingFeatureWalkthrough() {
  return (
    <section
      id="product"
      aria-labelledby="product-title"
      className="scroll-mt-24 py-16 sm:py-24"
    >
      <LandingContainer>
        <div className="mx-auto max-w-2xl text-center">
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
            Every syllabus update, revision rep, and mock test result stays
            organized in one calm workspace.
          </p>
        </div>

        <div className="mt-14 space-y-16 sm:mt-20 sm:space-y-24">
          {LANDING_SCREENSHOTS.map((feature, index) => {
            const lightFilePath = join(
              process.cwd(),
              "public",
              feature.lightSrc.replace(/^\//, "")
            )
            const darkFilePath = join(
              process.cwd(),
              "public",
              feature.darkSrc.replace(/^\//, "")
            )
            const hasImages =
              existsSync(lightFilePath) && existsSync(darkFilePath)
            const reverse = index % 2 === 1

            return (
              <div
                key={feature.lightSrc}
                className="grid items-center gap-8 lg:grid-cols-12 lg:gap-12"
              >
                <div
                  className={cn(
                    "min-w-0 lg:col-span-7",
                    reverse && "lg:order-2"
                  )}
                >
                  <div className="relative aspect-[16/10] w-full overflow-hidden rounded-2xl border border-border bg-card shadow-xs">
                    {hasImages ? (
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
            )
          })}
        </div>
      </LandingContainer>
    </section>
  )
}
