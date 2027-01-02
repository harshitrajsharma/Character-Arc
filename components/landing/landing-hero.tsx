import Link from "next/link"
import { ArrowDownIcon, ArrowRightIcon, SparklesIcon } from "lucide-react"
import { buttonVariants } from "@/components/ui/button"
import { LandingAskAi } from "@/components/landing/landing-ask-ai"
import { LandingHeroPreview } from "@/components/landing/landing-hero-preview"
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
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(color-mix(in_oklch,var(--foreground)_10%,transparent)_1px,transparent_1px)] bg-size-[24px_24px] mask-[radial-gradient(ellipse_75%_60%_at_50%_0%,black,transparent)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_22%_8%,color-mix(in_oklch,var(--brand-neon)_10%,transparent),transparent_48%),radial-gradient(circle_at_78%_12%,color-mix(in_oklch,var(--brand-violet)_11%,transparent),transparent_48%)] dark:bg-[radial-gradient(circle_at_22%_8%,color-mix(in_oklch,var(--brand-neon)_18%,transparent),transparent_50%),radial-gradient(circle_at_78%_12%,color-mix(in_oklch,var(--brand-violet)_18%,transparent),transparent_50%)]"
      />
      <LandingContainer className="relative pt-6 pb-12 sm:pt-10 sm:pb-16 lg:pt-12">
        <LandingStagger className="mx-auto flex max-w-4xl flex-col items-center text-center">
          <LandingStaggerItem>
            <p className="inline-flex min-h-7 max-w-full items-center justify-center gap-1.5 rounded-full border border-brand-neon-line bg-brand-neon-soft px-3 py-1 text-[11px] leading-none font-medium whitespace-nowrap text-brand-neon-ink sm:min-h-8 sm:px-3.5 sm:text-xs">
              <SparklesIcon className="size-3.5 shrink-0" aria-hidden="true" />
              <span>
                Free ·{" "}
                <span className="hidden sm:inline">
                  Built for Indian competitive &amp;{" "}
                </span>
                <span className="sm:hidden">Indian </span>
                CBT exams · No API keys
              </span>
            </p>
          </LandingStaggerItem>
          <LandingStaggerItem>
            <h1
              id="landing-title"
              className="mt-4 font-heading text-[30px] leading-[1.08] font-semibold tracking-tight text-balance text-foreground min-[390px]:text-[34px] sm:text-5xl lg:text-[54px]"
            >
              You can&apos;t track a whole exam
              <span className="block text-brand-neon-ink">
                inside endless AI chats.
              </span>
            </h1>
          </LandingStaggerItem>
          <LandingStaggerItem>
            <p className="mt-3.5 max-w-2xl text-sm leading-relaxed text-pretty text-muted-foreground sm:mt-4 sm:text-base">
              Chat with ChatGPT, Claude, or Gemini — Character Arc runs your
              full{" "}
              <span className="whitespace-nowrap font-medium text-foreground/90">
                Learn → Revise → Practice → Test
              </span>{" "}
              loop with shared multi-exam subjects, a reusable Question Bank,
              instant Practice Room, and a TCS iON–style CBT exam room.
            </p>
          </LandingStaggerItem>
          <LandingStaggerItem className="flex w-full justify-center sm:w-auto">
            <div className="mt-5 grid w-full max-w-sm grid-cols-2 gap-2.5 sm:mt-6 sm:flex sm:w-auto sm:max-w-none sm:flex-row sm:justify-center sm:gap-3">
              <Link
                href="/signup"
                className={buttonVariants({
                  size: "lg",
                  className: "min-h-11 px-4 sm:px-6",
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
                  className:
                    "min-h-11 border border-border bg-card/90 px-4 hover:bg-card sm:px-6 dark:border-border dark:bg-card/90",
                })}
              >
                See features
                <ArrowDownIcon data-icon="inline-end" aria-hidden="true" />
              </Link>
            </div>
          </LandingStaggerItem>
        </LandingStagger>
        <LandingAskAi />
        <LandingHeroPreview />
      </LandingContainer>
    </section>
  )
}
