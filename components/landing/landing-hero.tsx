import Link from "next/link"
import { ArrowDownIcon, ArrowRightIcon, SparklesIcon } from "lucide-react"
import { buttonVariants } from "@/components/ui/button"
import { LandingAskAi } from "@/components/landing/landing-ask-ai"
import { LandingContainer } from "@/components/landing/primitives"

export function LandingHero() {
  return (
    <section
      aria-labelledby="landing-title"
      className="border-b border-border"
    >
      <LandingContainer className="pt-10 pb-14 sm:pt-12 sm:pb-16 lg:pt-14">
        <div className="mx-auto flex max-w-4xl flex-col items-center text-center">
          <p className="inline-flex min-h-8 items-center gap-2 rounded-full border border-brand-neon-line bg-brand-neon-soft px-3.5 py-1 text-xs font-medium text-brand-neon-ink sm:text-sm">
            <SparklesIcon className="size-3.5 shrink-0" aria-hidden="true" />
            Free · Built for Indian competitive &amp; CBT exams · No API keys
          </p>
          <h1
            id="landing-title"
            className="mt-5 font-heading text-4xl leading-[1.08] font-semibold tracking-tight text-balance text-foreground sm:text-5xl lg:text-[56px]"
          >
            You can&apos;t track a whole exam
            <span className="block text-brand-neon-ink">
              inside endless AI chats.
            </span>
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-relaxed text-pretty text-muted-foreground sm:text-lg">
            Chat with ChatGPT, Claude, or Gemini — Character Arc is the visual
            progress tracker and TCS iON–style CBT exam room your AI updates for
            you.
          </p>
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
        </div>
        <LandingAskAi />
      </LandingContainer>
    </section>
  )
}
