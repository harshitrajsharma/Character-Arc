import type { ReactNode } from "react"
import {
  ArrowDownIcon,
  ArrowRightIcon,
  CheckCircle2Icon,
  LayersIcon,
  MessageSquareTextIcon,
  PlugZapIcon,
  SparklesIcon,
  UserPlusIcon,
} from "lucide-react"

import { LandingReveal } from "@/components/landing/landing-motion"
import { LandingContainer } from "@/components/landing/primitives"

type WorkflowStep = {
  title: string
  description: string
  icon: typeof UserPlusIcon
  preview: ReactNode
}

const steps: readonly WorkflowStep[] = [
  {
    title: "Create your free workspace",
    description:
      "Sign up in seconds with no paid tiers, no credit cards, and no API keys to buy or paste.",
    icon: UserPlusIcon,
    preview: (
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1 rounded-full border border-brand-neon-line/60 bg-brand-neon-soft px-2.5 py-0.5 text-[11px] font-medium text-brand-neon-ink">
            <SparklesIcon className="size-3" aria-hidden="true" />
            Free · No API keys
          </span>
          <span className="text-[11px] text-muted-foreground">Ready in 10s</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {["IBPS PO", "SBI PO", "GATE"].map((exam) => (
            <span
              key={exam}
              className="rounded-md border border-border bg-card px-2 py-0.5 text-[11px] font-medium text-foreground"
            >
              {exam}
            </span>
          ))}
        </div>
        <div className="flex items-center gap-1.5 border-t border-border/70 pt-2 text-[11px] text-muted-foreground">
          <LayersIcon className="size-3.5 shrink-0 text-success-ink" aria-hidden="true" />
          <span>Shared subjects synced</span>
        </div>
      </div>
    ),
  },
  {
    title: "Connect your AI app once",
    description:
      "Link ChatGPT, Claude, Gemini, or any MCP-compatible AI app to your workspace in a couple of clicks.",
    icon: PlugZapIcon,
    preview: (
      <div className="space-y-2.5">
        <div className="flex flex-wrap gap-1.5">
          {["ChatGPT", "Claude", "Gemini"].map((app) => (
            <span
              key={app}
              className="rounded-md border border-border bg-card px-2 py-0.5 text-[11px] font-medium text-foreground"
            >
              {app}
            </span>
          ))}
        </div>
        <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-2.5 py-1.5">
          <span className="truncate font-mono text-[11px] text-muted-foreground">
            characterarc.xyz/api/mcp
          </span>
          <span className="inline-flex shrink-0 items-center gap-1.5 text-[11px] font-medium text-success-ink">
            <span className="size-2 rounded-full bg-success" aria-hidden="true" />
            Connected
          </span>
        </div>
      </div>
    ),
  },
  {
    title: "Chat to plan, open to practice & test",
    description:
      "Update your syllabus and queue drills straight from chat, then open Character Arc to track progress and test under real CBT pressure.",
    icon: MessageSquareTextIcon,
    preview: (
      <div className="space-y-2">
        <div className="rounded-lg border border-border bg-card px-2.5 py-1.5 text-[11px] leading-snug text-foreground">
          &ldquo;Log revision &amp; queue 15 weak-topic PYQs&rdquo;
        </div>
        <div className="flex justify-center">
          <ArrowDownIcon
            className="size-3.5 text-muted-foreground/70"
            aria-hidden="true"
          />
        </div>
        <div className="space-y-1 text-[11px] text-foreground">
          <div className="flex items-center gap-1.5">
            <CheckCircle2Icon
              className="size-3.5 shrink-0 text-success-ink"
              aria-hidden="true"
            />
            <span>Syllabus &amp; streak updated</span>
          </div>
          <div className="flex items-center gap-1.5">
            <CheckCircle2Icon
              className="size-3.5 shrink-0 text-success-ink"
              aria-hidden="true"
            />
            <span>15Q Practice drill ready</span>
          </div>
        </div>
      </div>
    ),
  },
]

export function LandingHowItWorks() {
  return (
    <section
      id="workflow"
      aria-labelledby="workflow-title"
      className="relative scroll-mt-24 overflow-hidden border-y border-border bg-muted/35"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_20%_25%,color-mix(in_oklch,var(--brand-neon)_6%,transparent),transparent_52%),radial-gradient(circle_at_82%_75%,color-mix(in_oklch,var(--brand-violet)_7%,transparent),transparent_52%)] dark:bg-[radial-gradient(circle_at_20%_25%,color-mix(in_oklch,var(--brand-neon)_12%,transparent),transparent_52%),radial-gradient(circle_at_82%_75%,color-mix(in_oklch,var(--brand-violet)_12%,transparent),transparent_52%)]"
      />
      <LandingContainer className="relative py-16 sm:py-20">
        <LandingReveal className="max-w-2xl">
          <p className="text-xs font-semibold tracking-widest text-brand-neon-ink uppercase">
            How it works
          </p>
          <h2
            id="workflow-title"
            className="mt-3 font-heading text-3xl font-semibold text-balance sm:text-4xl"
          >
            Three simple steps. Zero busywork.
          </h2>
          <p className="mt-3 text-base leading-relaxed text-pretty text-muted-foreground">
            Set up once, connect your favorite AI, and let every chat feed
            directly into your study workspace.
          </p>
        </LandingReveal>

        <div className="relative mt-12">
          <ol className="grid gap-6 md:grid-cols-3 md:gap-8">
            {steps.map((step, index) => (
              <li key={step.title} className="relative min-w-0">
                <LandingReveal delay={index * 0.08} className="h-full">
                  <div className="relative flex h-full flex-col rounded-2xl border border-border bg-card p-6 transition-all duration-200 [@media(hover:hover)]:hover:-translate-y-0.5 [@media(hover:hover)]:hover:border-brand-neon-line/60 [@media(hover:hover)]:hover:shadow-sm">
                    <div className="flex items-center justify-between gap-3">
                      <span className="inline-flex h-7 items-center rounded-full border border-border bg-background px-2.5 font-mono text-xs font-medium text-muted-foreground">
                        0{index + 1}
                      </span>
                      <span className="flex size-10 items-center justify-center rounded-xl border border-brand-neon-line/50 bg-brand-neon-soft text-brand-neon-ink">
                        <step.icon className="size-5" aria-hidden="true" />
                      </span>
                    </div>
                    <h3 className="mt-5 font-heading text-lg font-semibold text-foreground">
                      {step.title}
                    </h3>
                    <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">
                      {step.description}
                    </p>
                    <div className="mt-auto pt-5">
                      <div className="flex min-h-[112px] flex-col justify-center rounded-xl border border-border bg-background/70 p-3">
                        {step.preview}
                      </div>
                    </div>
                  </div>
                </LandingReveal>
                {index < steps.length - 1 ? (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute top-11 -right-4 z-10 hidden size-8 translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-brand-neon-line/50 bg-card text-brand-neon-ink shadow-xs md:flex"
                  >
                    <ArrowRightIcon className="size-3.5" aria-hidden="true" />
                  </span>
                ) : null}
              </li>
            ))}
          </ol>
        </div>
      </LandingContainer>
    </section>
  )
}
