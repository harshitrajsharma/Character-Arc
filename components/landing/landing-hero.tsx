import Link from "next/link"
import { ArrowDownIcon, ArrowRightIcon, SparklesIcon } from "lucide-react"
import { buttonVariants } from "@/components/ui/button"
import { LandingAskAi } from "@/components/landing/landing-ask-ai"
import {
  LandingStagger,
  LandingStaggerItem,
} from "@/components/landing/landing-motion"
import { LandingContainer } from "@/components/landing/primitives"

export function LandingHero() {
  return (
    <section
      aria-labelledby="landing-title"
      className="relative overflow-hidden border-b border-border"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(color-mix(in_oklch,var(--foreground)_11%,transparent)_1px,transparent_1px)] bg-size-[24px_24px] mask-[radial-gradient(ellipse_72%_68%_at_50%_0%,black,transparent)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_22%_12%,color-mix(in_oklch,var(--brand-neon)_10%,transparent),transparent_48%),radial-gradient(circle_at_78%_16%,color-mix(in_oklch,var(--brand-violet)_12%,transparent),transparent_48%)] dark:bg-[radial-gradient(circle_at_22%_12%,color-mix(in_oklch,var(--brand-neon)_18%,transparent),transparent_50%),radial-gradient(circle_at_78%_16%,color-mix(in_oklch,var(--brand-violet)_18%,transparent),transparent_50%)]"
      />
      <LandingContainer className="relative pt-10 pb-14 sm:pt-12 sm:pb-16 lg:pt-14">
        <LandingStagger className="mx-auto flex max-w-4xl flex-col items-center text-center">
          <LandingStaggerItem>
            <p className="inline-flex min-h-8 items-center gap-2 rounded-full border border-brand-neon-line bg-brand-neon-soft px-3.5 py-1 text-xs font-medium text-brand-neon-ink sm:text-sm">
              <SparklesIcon className="size-3.5 shrink-0" aria-hidden="true" />
              Free · Built for Indian competitive &amp; CBT exams · No API keys
            </p>
          </LandingStaggerItem>
          <LandingStaggerItem>
            <h1
              id="landing-title"
              className="mt-5 font-heading text-4xl leading-[1.08] font-semibold tracking-tight text-balance text-foreground sm:text-5xl lg:text-[56px]"
            >
              You can&apos;t track a whole exam
              <span className="block text-brand-neon-ink">
                inside endless AI chats.
              </span>
            </h1>
          </LandingStaggerItem>
          <LandingStaggerItem>
            <p className="mt-4 max-w-2xl text-base leading-relaxed text-pretty text-muted-foreground sm:text-lg">
              Chat with ChatGPT, Claude, or Gemini — Character Arc runs your
              full Learn → Revise → Practice → Test loop with shared multi-exam
              subjects, a reusable Question Bank, instant Practice Room, and a
              TCS iON–style CBT exam room.
            </p>
          </LandingStaggerItem>
          <LandingStaggerItem className="w-full min-[420px]:w-auto">
            <div className="mt-6 flex w-full flex-col justify-center gap-3 min-[420px]:w-auto min-[420px]:flex-row">
              <Link
                href="/signup"
                className={buttonVariants({
                  size: "lg",
                  className: "min-h-11 px-6",
                })}
              >
                Start free
                <ArrowRightIcon data-icon="inline-end" aria-hidden="true" />
              </Link>
              <Link
                href="#product"
                className={buttonVariants({
                  variant: "outline",
                  size: "lg",
                  className: "min-h-11 px-6",
                })}
              >
                See features
                <ArrowDownIcon data-icon="inline-end" aria-hidden="true" />
              </Link>
            </div>
          </LandingStaggerItem>
        </LandingStagger>
        <LandingAskAi />
      </LandingContainer>
    </section>
  )
}
