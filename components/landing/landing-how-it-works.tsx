import {
  MessageSquareTextIcon,
  PlugZapIcon,
  UserPlusIcon,
} from "lucide-react"
import { LandingContainer } from "@/components/landing/primitives"

const steps = [
  {
    title: "Create your free workspace",
    description:
      "Sign up in seconds with no paid tiers and no API keys to buy or paste.",
    icon: UserPlusIcon,
  },
  {
    title: "Connect your AI app once",
    description:
      "Link ChatGPT, Claude, Gemini, or any compatible AI app to your workspace in a couple of clicks.",
    icon: PlugZapIcon,
  },
  {
    title: "Chat to plan, open the app to track & test",
    description:
      "Your AI updates your syllabus, adds questions, and queues drills or mock tests; you open Character Arc to track progress, drill in the Practice Room, and take timed CBT exams as one loop.",
    icon: MessageSquareTextIcon,
  },
] as const

export function LandingHowItWorks() {
  return (
    <section
      id="workflow"
      aria-labelledby="workflow-title"
      className="scroll-mt-24 border-y border-border bg-muted/40"
    >
      <LandingContainer className="py-16 sm:py-20">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold tracking-widest text-brand-neon-ink uppercase">
            How it works
          </p>
          <h2
            id="workflow-title"
            className="mt-3 font-heading text-3xl font-semibold text-balance sm:text-4xl"
          >
            Three simple steps. Zero busywork.
          </h2>
        </div>
        <ol className="mt-12 grid gap-8 md:grid-cols-3 md:gap-10">
          {steps.map((step, index) => (
            <li
              key={step.title}
              className="min-w-0 rounded-2xl border border-border bg-card p-6"
            >
              <div className="flex items-center justify-between gap-3">
                <span className="font-mono text-xs font-medium text-muted-foreground">
                  0{index + 1}
                </span>
                <span className="flex size-10 items-center justify-center rounded-xl bg-brand-neon-soft text-brand-neon-ink">
                  <step.icon className="size-5" aria-hidden="true" />
                </span>
              </div>
              <h3 className="mt-5 font-heading text-lg font-semibold text-foreground">
                {step.title}
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">
                {step.description}
              </p>
            </li>
          ))}
        </ol>
      </LandingContainer>
    </section>
  )
}
