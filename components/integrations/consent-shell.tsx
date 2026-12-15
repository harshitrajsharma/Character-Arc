"use client"

import Link from "next/link"
import { MoonIcon, ShieldCheckIcon, SunIcon } from "lucide-react"
import { useTheme } from "next-themes"

import { CharacterArcMark } from "@/components/brand/character-arc-logo"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"

function ThemeToggleButton() {
  const { resolvedTheme, setTheme } = useTheme()

  function handleToggle() {
    const isDark = resolvedTheme
      ? resolvedTheme === "dark"
      : document.documentElement.classList.contains("dark")
    setTheme(isDark ? "light" : "dark")
  }

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className="size-11 rounded-full text-muted-foreground hover:text-foreground sm:size-9"
      onClick={handleToggle}
    >
      <SunIcon aria-hidden="true" className="hidden dark:block" />
      <MoonIcon aria-hidden="true" className="block dark:hidden" />
      <span className="sr-only dark:hidden">Switch to dark mode</span>
      <span className="sr-only hidden dark:block">Switch to light mode</span>
    </Button>
  )
}

export function ConsentShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="app-backdrop min-h-svh w-full text-foreground">
      <a
        href="#consent-main"
        className="sr-only fixed top-3 left-3 z-50 rounded-full bg-primary px-4 py-3 text-sm font-medium text-primary-foreground focus:not-sr-only"
      >
        Skip to authorization details
      </a>

      <div className="mx-auto flex min-h-svh w-full max-w-2xl flex-col justify-center gap-4 px-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-8">
        <header className="flex min-w-0 items-center justify-between gap-3 px-1">
          <div className="flex min-w-0 items-center gap-2.5">
            <Link
              href="/"
              className="inline-flex min-h-11 items-center gap-2.5 rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/40 sm:min-h-9"
              aria-label="Character Arc home"
            >
              <CharacterArcMark />
              <span className="font-heading text-base font-semibold tracking-tight text-foreground">
                Character Arc
              </span>
            </Link>
            <Badge
              variant="outline"
              className="hidden border-border/80 bg-card/60 text-muted-foreground sm:inline-flex"
            >
              <ShieldCheckIcon aria-hidden="true" />
              Authorization
            </Badge>
          </div>
          <ThemeToggleButton />
        </header>

        <main id="consent-main" className="min-w-0">
          {children}
        </main>
      </div>
    </div>
  )
}
