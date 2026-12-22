import Link from "next/link"
import { ArrowRightIcon } from "lucide-react"
import { buttonVariants } from "@/components/ui/button"
import { LandingContainer } from "@/components/landing/primitives"

export function LandingFinalCta() {
  return (
    <section aria-labelledby="final-cta-title">
      <LandingContainer className="flex flex-col items-start justify-between gap-8 py-16 sm:py-20 lg:flex-row lg:items-center">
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
            Create your workspace, connect the AI app you already use, and let
            it keep your syllabus and mock tests organized for you.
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
      </LandingContainer>
    </section>
  )
}
