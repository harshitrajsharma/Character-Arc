"use client"

import { useEffect, useRef, useState } from "react"
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

const initialScroll = { overflow: false, before: false, after: false }

export function AssessmentSectionTabs({
  sections,
  activeSection,
  questionCount,
  showAll = sections.length > 1,
  onSelect,
}: {
  sections: Array<{ key: string; title: string; count: number }>
  activeSection: string
  questionCount: number
  showAll?: boolean
  onSelect: (key: string) => void
}) {
  const strip = useRef<HTMLDivElement>(null)
  const viewport = useRef<HTMLDivElement>(null)
  const tabs = useRef<HTMLDivElement>(null)
  const [scroll, setScroll] = useState(initialScroll)
  const hasSections = sections.length > 0

  useEffect(() => {
    const container = strip.current
    const visible = viewport.current
    const content = tabs.current
    if (!container || !visible || !content) return

    const measure = () => {
      // Compare against the whole strip so its arrows cannot keep themselves visible.
      const overflow = content.offsetWidth - container.clientWidth > 1
      const before = visible.scrollLeft > 1
      const after =
        visible.scrollWidth - visible.clientWidth - visible.scrollLeft > 1
      setScroll((previous) =>
        previous.overflow === overflow &&
        previous.before === before &&
        previous.after === after
          ? previous
          : { overflow, before, after }
      )
    }

    const observer = new ResizeObserver(measure)
    observer.observe(container)
    observer.observe(visible)
    observer.observe(content)
    visible.addEventListener("scroll", measure, { passive: true })
    return () => {
      observer.disconnect()
      visible.removeEventListener("scroll", measure)
    }
  }, [hasSections])

  useEffect(() => {
    const visible = viewport.current
    const selected = tabs.current?.querySelector('[aria-pressed="true"]')
    if (!visible || !selected) return

    const frame = visible.getBoundingClientRect()
    const tab = selected.getBoundingClientRect()
    if (tab.left < frame.left) visible.scrollBy({ left: tab.left - frame.left })
    else if (tab.right > frame.right)
      visible.scrollBy({ left: tab.right - frame.right })
  }, [activeSection, scroll.overflow])

  function scrollTabs(direction: -1 | 1) {
    const visible = viewport.current
    if (visible)
      visible.scrollBy({ left: direction * visible.clientWidth * 0.8 })
  }

  const choices =
    showAll && hasSections
      ? [{ key: "ALL", title: "All", count: questionCount }, ...sections]
      : sections

  return (
    <nav
      aria-label="Assessment sections"
      className="flex min-w-0 flex-1 items-center gap-2"
    >
      <span className="shrink-0 text-xs font-semibold text-muted-foreground">
        Sections
      </span>
      {choices.length === 0 ? (
        <span className="text-xs font-medium">
          All questions ({questionCount})
        </span>
      ) : (
        <div ref={strip} className="flex min-w-0 flex-1 items-center">
          {scroll.overflow && (
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              className="shrink-0 rounded-none border-border bg-card"
              aria-label="Scroll sections left"
              disabled={!scroll.before}
              onClick={() => scrollTabs(-1)}
            >
              <ChevronLeftIcon aria-hidden="true" />
            </Button>
          )}
          <div
            ref={viewport}
            className="min-w-0 flex-1 [scrollbar-width:none] overflow-x-auto motion-safe:scroll-smooth [&::-webkit-scrollbar]:hidden"
          >
            <div ref={tabs} className="flex w-max items-center gap-1 py-1">
              {choices.map(({ key, title, count }) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => onSelect(key)}
                  aria-pressed={activeSection === key}
                  className={cn(
                    "flex min-h-8 shrink-0 items-center rounded-none border px-2.5 text-xs font-medium focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring",
                    activeSection === key
                      ? "border-(--cbt-accent) bg-(--cbt-accent) text-white"
                      : "border-border bg-card text-muted-foreground hover:bg-muted"
                  )}
                >
                  {title} ({count})
                </button>
              ))}
            </div>
          </div>
          {scroll.overflow && (
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              className="shrink-0 rounded-none border-border bg-card"
              aria-label="Scroll sections right"
              disabled={!scroll.after}
              onClick={() => scrollTabs(1)}
            >
              <ChevronRightIcon aria-hidden="true" />
            </Button>
          )}
        </div>
      )}
    </nav>
  )
}
