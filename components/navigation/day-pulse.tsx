"use client"

import { useEffect, useState } from "react"
import { cn } from "@/lib/utils"
import { dayProgress, getDayPhase } from "./day-phase"

type DayPulseProps = {
  className?: string
}

export function DayPulse({ className }: DayPulseProps) {
  const [now, setNow] = useState<Date | null>(null)

  useEffect(() => {
    const update = () => setNow(new Date())
    update()

    // 60-second update interval aligns with minute-level progress change
    const interval = window.setInterval(update, 60_000)
    return () => window.clearInterval(interval)
  }, [])

  const progress = now ? dayProgress(now) : 0
  const roundedProgress = Math.round(progress)
  const phase = getDayPhase(progress)

  return (
    <div
      tabIndex={0}
      role="progressbar"
      aria-label="Current day progress"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={now ? roundedProgress : undefined}
      className={cn(
        "group/day hidden shrink-0 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring md:block md:w-40",
        className
      )}
    >
      <div className="flex items-center gap-2">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-border">
          <div
            className="relative h-full origin-left overflow-hidden rounded-full transition-transform duration-500 ease-out motion-reduce:transition-none"
            style={{
              transform: `scaleX(${progress / 100})`,
              background: `linear-gradient(
                90deg,
                ${phase.cssVar},
                ${phase.accentCssVar}
              )`,
              boxShadow: `
                0 0 10px
                color-mix(in oklch, ${phase.cssVar} 45%, transparent)
              `,
            }}
          >
            <div className="day-progress-sweep absolute inset-0 bg-[linear-gradient(90deg,transparent,white_50%,transparent)] opacity-45" />
          </div>
        </div>

        <span
          aria-hidden="true"
          className="w-8 text-right font-mono text-xs text-muted-foreground tabular-nums"
        >
          {roundedProgress}%
        </span>
      </div>

      <div
        aria-hidden="true"
        className="mt-1 grid h-4 overflow-hidden text-[11px] leading-4 text-muted-foreground"
      >
        <span className="col-start-1 row-start-1 truncate transition-[opacity,translate] duration-200 ease-out group-hover/day:opacity-0 group-focus-visible/day:opacity-0 motion-safe:group-hover/day:-translate-y-1 motion-safe:group-focus-visible/day:-translate-y-1 motion-reduce:transition-none">
          {now ? phase.message : "Your day is loading."}
        </span>
        <span className="col-start-1 row-start-1 opacity-0 transition-[opacity,translate] duration-200 ease-out group-hover/day:opacity-100 group-focus-visible/day:opacity-100 motion-safe:translate-y-1 motion-safe:group-hover/day:translate-y-0 motion-safe:group-focus-visible/day:translate-y-0 motion-reduce:transition-none">
          Current day progress
        </span>
      </div>
    </div>
  )
}
