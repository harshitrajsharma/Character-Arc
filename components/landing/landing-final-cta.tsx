import Link from "next/link"
import { ArrowRightIcon } from "lucide-react"
import { buttonVariants } from "@/components/ui/button"
import { LandingReveal } from "@/components/landing/landing-motion"
import { LandingContainer } from "@/components/landing/primitives"

export function LandingFinalCta() {
  return (
    <section
      aria-labelledby="final-cta-title"
      className="relative overflow-hidden"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(color-mix(in_oklch,var(--foreground)_10%,transparent)_1px,transparent_1px)] bg-size-[24px_24px] mask-[radial-gradient(ellipse_68%_78%_at_50%_50%,black,transparent)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_15%_50%,color-mix(in_oklch,var(--brand-neon)_9%,transparent),transparent_50%),radial-gradient(circle_at_85%_50%,color-mix(in_oklch,var(--brand-violet)_11%,transparent),transparent_50%)] dark:bg-[radial-gradient(circle_at_15%_50%,color-mix(in_oklch,var(--brand-neon)_16%,transparent),transparent_50%),radial-gradient(circle_at_85%_50%,color-mix(in_oklch,var(--brand-violet)_16%,transparent),transparent_50%)]"
      />
      <LandingContainer className="relative py-16 sm:py-20">
        <LandingReveal className="flex flex-col items-start justify-between gap-8 lg:flex-row lg:items-center">
          <div>
            <p className="mb-3 text-xs font-semibold tracking-widest text-brand-neon-ink uppercase">
              Free · No API keys needed
            </p>
            <h2
              id="final-cta-title"
              className="max-w-2xl font-heading text-3xl font-semibold text-balance sm:text-4xl"
            >
              Give your exam prep a real memory and CBT exam room.
            </h2>
            <p className="mt-4 max-w-xl text-base text-muted-foreground">
              Create your workspace, connect the AI app you already use, and
              run your full Learn → Revise → Practice → Test loop in one place.
            </p>
          </div>
          <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
            <Link
              href="/signup"
              className={buttonVariants({
                size: "lg",
                className: "min-h-11 w-full shrink-0 px-6 sm:w-auto",
              })}
            >
              Start free
              <ArrowRightIcon data-icon="inline-end" aria-hidden="true" />
            </Link>
            <Link
              href="#ask-ai"
              className={buttonVariants({
                variant: "outline",
                size: "lg",
                className: "min-h-11 w-full shrink-0 px-6 sm:w-auto",
              })}
            >
              Ask your AI about it
            </Link>
          </div>
        </LandingReveal>
      </LandingContainer>
    </section>
  )
}
