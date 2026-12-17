import type { CockpitStageKey } from "@/lib/workspaces/workspace-home-cockpit"

export const COCKPIT_STAGE_STYLES: Record<
  CockpitStageKey,
  {
    pillClass: string
    dotClass: string
    fillClass: string
    inkClass: string
  }
> = {
  Learn: {
    pillClass: "bg-brand-cyan-soft text-brand-cyan-ink",
    dotClass: "bg-brand-cyan",
    fillClass: "bg-brand-cyan",
    inkClass: "text-brand-cyan-ink",
  },
  Revise: {
    pillClass: "bg-brand-neon-soft text-brand-neon-ink",
    dotClass: "bg-brand-neon",
    fillClass: "bg-brand-neon",
    inkClass: "text-brand-neon-ink",
  },
  Practice: {
    pillClass: "bg-brand-amber-soft text-brand-amber-ink",
    dotClass: "bg-brand-amber",
    fillClass: "bg-brand-amber",
    inkClass: "text-brand-amber-ink",
  },
  Test: {
    pillClass: "bg-brand-violet-soft text-brand-violet-ink",
    dotClass: "bg-brand-violet",
    fillClass: "bg-brand-violet",
    inkClass: "text-brand-violet-ink",
  },
}
