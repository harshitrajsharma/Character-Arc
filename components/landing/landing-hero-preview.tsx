"use client"

import { useState } from "react"
import { AnimatePresence, motion, useReducedMotion } from "motion/react"
import {
  BookOpenCheckIcon,
  ClipboardCheckIcon,
  LayoutGridIcon,
  LibraryIcon,
} from "lucide-react"

import { cn } from "@/lib/utils"

const HERO_TABS = [
  {
    id: "home",
    label: "Home & Timeline",
    route: "characterarc.xyz/workspace",
    badge: "Multi-exam sync",
    lightSrc: "/landing/01-workspace-dashboard-light.png",
    darkSrc: "/landing/01-workspace-dashboard-dark.png",
    alt: "Character Arc Workspace Home showing IBPS PO 2027, SBI PO 2027, Up next drills, and Study Timeline heatmap with streaks",
  },
  {
    id: "questions",
    label: "Question Bank",
    route: "characterarc.xyz/assessments/questions",
    badge: "KaTeX + SVG/Mermaid",
    lightSrc: "/landing/03-question-bank-light.png",
    darkSrc: "/landing/03-question-bank-dark.png",
    alt: "Character Arc Question Bank with expanded Banking DI question, inline SVG bar chart, KaTeX math, PYQ badge, and tags",
  },
  {
    id: "practice",
    label: "Practice Room",
    route: "characterarc.xyz/assessments/practice",
    badge: "0ms instant check",
    lightSrc: "/landing/04-practice-room-light.png",
    darkSrc: "/landing/04-practice-room-dark.png",
    alt: "Character Arc Practice Room showing instant answer check, KaTeX worked solution, Past history, palette, and calculator",
  },
  {
    id: "matrix",
    label: "Mastery Matrix",
    route: "characterarc.xyz/assessments/analysis",
    badge: "Retake comparison",
    lightSrc: "/landing/06-attempt-analysis-light.png",
    darkSrc: "/landing/06-attempt-analysis-dark.png",
    alt: "Character Arc Attempt Mastery Matrix comparing three mock test retakes across Flawless, Remediated, Regression, and Persistent gap states",
  },
] as const

const TAB_ICONS = {
  home: LayoutGridIcon,
  questions: LibraryIcon,
  practice: BookOpenCheckIcon,
  matrix: ClipboardCheckIcon,
} as const

export function LandingHeroPreview() {
  const [activeId, setActiveId] =
    useState<(typeof HERO_TABS)[number]["id"]>("home")
  const prefersReduced = useReducedMotion()
  const activeTab =
    HERO_TABS.find((tab) => tab.id === activeId) ?? HERO_TABS[0]

  return (
    <div className="mx-auto mt-10 w-full max-w-5xl sm:mt-12">
      <div className="mb-3.5 flex justify-center">
        <div
          role="tablist"
          aria-label="Preview Character Arc screens"
          className="inline-flex max-w-full flex-wrap items-center justify-center gap-1 rounded-full border border-border bg-card/90 p-1 shadow-xs backdrop-blur-xs"
        >
        {HERO_TABS.map((tab) => {
          const Icon = TAB_ICONS[tab.id]
          const isActive = tab.id === activeId
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-controls={`hero-panel-${tab.id}`}
              id={`hero-tab-${tab.id}`}
              onClick={() => setActiveId(tab.id)}
              className={cn(
                "relative inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                isActive
                  ? "text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {isActive ? (
                <motion.span
                  layoutId="hero-preview-pill"
                  aria-hidden="true"
                  transition={
                    prefersReduced
                      ? { duration: 0 }
                      : { type: "spring", stiffness: 420, damping: 34 }
                  }
                  className="absolute inset-0 rounded-full border border-border bg-background shadow-xs"
                />
              ) : null}
              <Icon className="relative z-10 size-3.5 shrink-0" aria-hidden="true" />
              <span className="relative z-10">{tab.label}</span>
            </button>
          )
        })}
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-lg">
        <div
          aria-hidden="true"
          className="flex items-center justify-between gap-3 border-b border-border/70 bg-muted/50 px-3.5 py-2.5 sm:px-4"
        >
          <div className="flex min-w-0 items-center gap-2">
            <div className="flex shrink-0 items-center gap-1.5">
              <span className="size-2.5 rounded-full bg-muted-foreground/25" />
              <span className="size-2.5 rounded-full bg-muted-foreground/25" />
              <span className="size-2.5 rounded-full bg-muted-foreground/25" />
            </div>
            <span className="ml-2 truncate rounded-md border border-border/70 bg-background/80 px-2.5 py-0.5 font-mono text-[11px] text-muted-foreground">
              {activeTab.route}
            </span>
          </div>
          <span className="hidden shrink-0 items-center rounded-full border border-brand-neon-line/60 bg-brand-neon-soft px-2.5 py-0.5 text-[11px] font-medium text-brand-neon-ink sm:inline-flex">
            {activeTab.badge}
          </span>
        </div>

        <div
          id={`hero-panel-${activeTab.id}`}
          role="tabpanel"
          aria-labelledby={`hero-tab-${activeTab.id}`}
          className="relative aspect-16/10 w-full overflow-hidden bg-card"
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={activeTab.id}
              initial={prefersReduced ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReduced ? undefined : { opacity: 0, y: -6 }}
              transition={{ duration: prefersReduced ? 0 : 0.22 }}
              className="size-full"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={activeTab.lightSrc}
                alt={activeTab.alt}
                width={2880}
                height={1800}
                decoding="async"
                className="block size-full object-cover object-top dark:hidden"
              />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={activeTab.darkSrc}
                alt={activeTab.alt}
                width={2880}
                height={1800}
                decoding="async"
                className="hidden size-full object-cover object-top dark:block"
              />
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </div>
  )
}
