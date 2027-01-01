"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { usePathname, useRouter } from "next/navigation"
import { useTheme } from "next-themes"
import { useSettings } from "@/components/settings/settings-provider"
import { isCommunityDiscoveryEnabled } from "@/lib/tools/availability"
import {
  SearchIcon,
  XIcon,
  WrenchIcon,
  SettingsIcon,
  SunIcon,
  MoonIcon,
  LayersIcon,
  BookOpenIcon,
  FileCheckIcon,
  HistoryIcon,
  LibraryIcon,
  ListChecksIcon,
  Loader2Icon,
  SparklesIcon,
  TargetIcon,
  UsersIcon,
} from "lucide-react"

import { Button, buttonVariants } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty"
import { Input } from "@/components/ui/input"
import { Kbd, KbdGroup } from "@/components/ui/kbd"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { mapToolIcon } from "@/lib/tools/presentation"
import type { getAppShellData } from "@/lib/workspaces/workspace-access"
import { getWorkspaceQuickSearchIndexAction } from "@/lib/workspaces/actions/quick-search-actions"
import {
  formatQuickSearchAssessmentStatus,
  matchesQuickSearch,
  type WorkspaceQuickSearchIndex,
} from "@/lib/workspaces/quick-search"
import { workspaceRoutes } from "@/lib/routes/workspace-tools"
import {
  getLearningDestinations,
  getNavbarDestinations,
  resolveNavigationWorkspace,
} from "./navbar-data"
import { cn } from "@/lib/utils"

type AppShellData = NonNullable<Awaited<ReturnType<typeof getAppShellData>>>
type AppShellInstallation = AppShellData[number]["installations"][number]

type CommandCategory =
  | "Navigation"
  | "Exams & Subjects"
  | "Practice & Assessments"
  | "Workspace & Tools"
  | "Quick Actions"

type SearchResult = {
  key: string
  label: string
  description: string
  category: CommandCategory
  href?: string
  action?: () => void
  icon: React.ElementType
  badge?: string
}

type NavbarSearchProps = {
  memberships?: AppShellData
}

const LISTBOX_ID = "navbar-search-results"
const QUICK_SEARCH_CACHE_TTL_MS = 60_000
const quickSearchCache = new Map<
  string,
  { data: WorkspaceQuickSearchIndex; expiresAt: number }
>()

export function NavbarSearch({ memberships }: NavbarSearchProps) {
  const router = useRouter()
  const pathname = usePathname()
  const { theme, setTheme } = useTheme()
  const { openSettings } = useSettings()
  const inputRef = useRef<HTMLInputElement>(null)
  const fetchTokenRef = useRef(0)
  const [query, setQuery] = useState("")
  const [open, setOpen] = useState(false)
  const [selectedIndex, setSelectedIndex] = useState(0)
  const [quickIndexState, setQuickIndexState] = useState<{
    slug: string | null
    data: WorkspaceQuickSearchIndex | null
  }>({ slug: null, data: null })
  const [loadingIndex, setLoadingIndex] = useState(false)

  const primaryWorkspace = resolveNavigationWorkspace(
    pathname,
    memberships ?? []
  )
  const primarySlug = primaryWorkspace?.slug
  const quickIndex =
    primarySlug && quickIndexState.slug === primarySlug
      ? quickIndexState.data
      : null

  const ensureQuickSearchIndex = useCallback((slug: string) => {
    const cached = quickSearchCache.get(slug)
    if (cached && cached.expiresAt > Date.now()) {
      fetchTokenRef.current += 1
      setQuickIndexState((prev) =>
        prev.slug === slug && prev.data === cached.data
          ? prev
          : { slug, data: cached.data }
      )
      setLoadingIndex(false)
      return
    }

    const token = ++fetchTokenRef.current
    setLoadingIndex(true)
    void getWorkspaceQuickSearchIndexAction(slug)
      .then((data) => {
        quickSearchCache.set(slug, {
          data,
          expiresAt: Date.now() + QUICK_SEARCH_CACHE_TTL_MS,
        })
        if (fetchTokenRef.current === token) {
          setQuickIndexState({ slug, data })
        }
      })
      .catch(() => {
        // Keep static navigation usable if quick-search fetch fails.
      })
      .finally(() => {
        if (fetchTokenRef.current === token) {
          setLoadingIndex(false)
        }
      })
  }, [])

  const setSearchOpen = useCallback(
    (nextOpen: boolean) => {
      setOpen(nextOpen)
      setSelectedIndex(0)
      if (nextOpen && primarySlug) {
        ensureQuickSearchIndex(primarySlug)
      } else if (!nextOpen) {
        setQuery("")
      }
    },
    [primarySlug, ensureQuickSearchIndex]
  )

  useEffect(() => {
    const toggleSearch = (event: globalThis.KeyboardEvent) => {
      const usesSearchShortcut =
        (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k"

      if (!usesSearchShortcut) return

      event.preventDefault()
      setSearchOpen(!open)
    }

    window.addEventListener("keydown", toggleSearch)
    return () => window.removeEventListener("keydown", toggleSearch)
  }, [open, setSearchOpen])

  useEffect(() => {
    const handleOpenSearch = () => setSearchOpen(true)
    window.addEventListener("character-arc:open-search", handleOpenSearch)
    return () =>
      window.removeEventListener("character-arc:open-search", handleOpenSearch)
  }, [setSearchOpen])

  const allDestinations = useMemo<SearchResult[]>(() => {
    if (!open) return []
    const items: SearchResult[] = []

    // 1. Navigation items
    const navItems = [
      ...getLearningDestinations(
        primarySlug,
        primaryWorkspace?.installations.map((i) => i.toolDefinition.key) ?? []
      ),
      ...getNavbarDestinations(primarySlug).filter(
        (item) => item.key === "tools"
      ),
    ]
    navItems.forEach((dest) => {
      items.push({
        key: dest.key,
        label: dest.label,
        description: dest.description,
        category: "Navigation",
        href: dest.href,
        icon: dest.icon,
      })
    })

    // 1.5. Quick-search workspace entities (lazy-loaded & cached)
    if (primarySlug && quickIndex) {
      for (const exam of quickIndex.exams) {
        items.push({
          key: `exam-${exam.id}`,
          label: exam.title,
          description: "Exam syllabus & progress",
          category: "Exams & Subjects",
          href: workspaceRoutes.examPrep.exam(primarySlug, exam.id),
          icon: BookOpenIcon,
          badge: "Exam",
        })
      }
      for (const subject of quickIndex.subjects) {
        items.push({
          key: `subject-${subject.examId}-${subject.id}`,
          label: subject.title,
          description: subject.examTitle,
          category: "Exams & Subjects",
          href: workspaceRoutes.examPrep.subject(
            primarySlug,
            subject.examId,
            subject.id
          ),
          icon: LayersIcon,
          badge: "Subject",
        })
      }
      for (const session of quickIndex.practiceSessions) {
        items.push({
          key: `practice-session-${session.id}`,
          label: session.title,
          description: session.note ?? "Active practice session",
          category: "Practice & Assessments",
          href: workspaceRoutes.mockTests.practiceSession(
            primarySlug,
            session.id
          ),
          icon: session.source === "agent" ? SparklesIcon : TargetIcon,
          badge: session.source === "agent" ? "Agent" : "Practice",
        })
      }
      for (const assessment of quickIndex.assessments) {
        items.push({
          key: `assessment-${assessment.id}`,
          label: assessment.title,
          description: formatQuickSearchAssessmentStatus(assessment.status),
          category: "Practice & Assessments",
          href: workspaceRoutes.mockTests.detail(primarySlug, assessment.id),
          icon: FileCheckIcon,
          badge: "Assessment",
        })
      }
    }

    // 2. Workspaces & Installed Tools
    if (memberships) {
      memberships.forEach((workspace) => {
        items.push({
          key: `workspace-${workspace.id}`,
          label: workspace.name,
          description: `${workspace.kind === "PERSONAL" ? "Personal" : "Team"} Workspace`,
          category: "Workspace & Tools",
          href: `/workspace/${encodeURIComponent(workspace.slug)}`,
          icon: LayersIcon,
          badge: "Workspace",
        })

        workspace.installations.forEach(
          (installation: AppShellInstallation) => {
            if (
              workspace.slug === primarySlug &&
              ["core.exam-prep", "core.mock-tests"].includes(
                installation.toolDefinition.key
              )
            )
              return
            const toolHome = workspaceRoutes.toolHome(
              workspace.slug,
              installation.toolDefinition.key
            )
            if (toolHome) {
              items.push({
                key: `tool-${installation.id}`,
                label: installation.toolDefinition.name,
                description: `Tool in ${workspace.name}`,
                category: "Workspace & Tools",
                href: toolHome,
                icon:
                  mapToolIcon(installation.toolDefinition.icon) || WrenchIcon,
                badge: "Installed",
              })
            }
          }
        )
      })
    }

    // 3. Quick Actions
    if (primarySlug) {
      const canCreate = primaryWorkspace?.role !== "VIEWER"
      const keys =
        primaryWorkspace?.installations.map((i) => i.toolDefinition.key) ?? []
      if (keys.includes("core.mock-tests"))
        items.push(
          {
            key: "practice-room",
            label: "Practice room",
            description: "Untimed instant-feedback question drills",
            category: "Navigation",
            href: workspaceRoutes.mockTests.practice(primarySlug),
            icon: TargetIcon,
          },
          {
            key: "question-bank",
            label: "Question bank",
            description: "Browse and reuse workspace questions",
            category: "Navigation",
            href: workspaceRoutes.mockTests.questions(primarySlug),
            icon: LibraryIcon,
          },
          ...(isCommunityDiscoveryEnabled()
            ? [
                {
                  key: "community",
                  label: "Community assessments",
                  description: "Discover shared papers",
                  category: "Navigation" as const,
                  href: `${workspaceRoutes.mockTests.home(primarySlug)}?tab=community`,
                  icon: UsersIcon,
                },
              ]
            : []),
          {
            key: "attempt-history",
            label: "Assessment history",
            description: "Your test attempts and results",
            category: "Navigation",
            href: `${workspaceRoutes.mockTests.home(primarySlug)}?tab=attempts`,
            icon: HistoryIcon,
          },
          {
            key: "practice-history",
            label: "Practice history",
            description: "Completed Practice Room drills and scores",
            category: "Navigation",
            href: `${workspaceRoutes.mockTests.practice(primarySlug)}?tab=history`,
            icon: ListChecksIcon,
          }
        )
      if (canCreate && keys.includes("core.exam-prep"))
        items.push({
          key: "action-new-exam",
          label: "Add Exam & Syllabus",
          description: "Setup a syllabus tracker in Exam Prep",
          category: "Quick Actions",
          href: workspaceRoutes.examPrep.new(primarySlug),
          icon: BookOpenIcon,
          badge: "Action",
        })
      if (canCreate && keys.includes("core.mock-tests"))
        items.push({
          key: "action-new-mock",
          label: "Create assessment",
          description: "Author or generate a new practice test",
          category: "Quick Actions",
          href: workspaceRoutes.mockTests.new(primarySlug),
          icon: FileCheckIcon,
          badge: "Action",
        })
      items.push({
        key: "action-settings",
        label: "Workspace Settings",
        description: "Manage account, learning, and AI connections",
        category: "Quick Actions",
        action: () => {
          setOpen(false)
          openSettings(undefined, primarySlug)
        },
        icon: SettingsIcon,
        badge: "Settings",
      })
    }

    // Global toggle theme action
    items.push({
      key: "action-toggle-theme",
      label: `Switch to ${theme === "dark" ? "Light" : "Dark"} Mode`,
      description: "Toggle app appearance",
      category: "Quick Actions",
      action: () => setTheme(theme === "dark" ? "light" : "dark"),
      icon: theme === "dark" ? SunIcon : MoonIcon,
      badge: "Theme",
    })

    return items
  }, [
    open,
    memberships,
    primarySlug,
    primaryWorkspace,
    quickIndex,
    theme,
    setTheme,
    openSettings,
  ])

  const results = useMemo(() => {
    if (!query.trim()) return allDestinations

    return allDestinations.filter((item) =>
      matchesQuickSearch([item.label, item.description, item.badge], query)
    )
  }, [query, allDestinations])

  const safeSelectedIndex = results.length
    ? Math.min(selectedIndex, results.length - 1)
    : 0

  function executeResult(item: SearchResult) {
    if (item.action) {
      item.action()
      setSearchOpen(false)
      return
    }

    if (item.href) {
      setSearchOpen(false)
      router.push(item.href)
    }
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault()
      setSelectedIndex((prev) => (prev + 1) % Math.max(1, results.length))
    } else if (event.key === "ArrowUp") {
      event.preventDefault()
      setSelectedIndex(
        (prev) => (prev - 1 + results.length) % Math.max(1, results.length)
      )
    } else if (event.key === "Enter") {
      event.preventDefault()
      if (results[safeSelectedIndex]) {
        executeResult(results[safeSelectedIndex])
      }
    }
  }

  return (
    <Dialog open={open} onOpenChange={setSearchOpen}>
      <Tooltip>
        <TooltipTrigger
          render={
            <DialogTrigger
              aria-label="Search Character Arc (Cmd+K)"
              className={cn(
                buttonVariants({ variant: "ghost", size: "icon" }),
                "rounded-full"
              )}
            />
          }
        >
          <SearchIcon className="size-4" aria-hidden="true" />
        </TooltipTrigger>
        <TooltipContent side="bottom">
          Search or jump to...
          <KbdGroup className="ml-1.5">
            <Kbd>Ctrl</Kbd>
            <span aria-hidden="true">+</span>
            <Kbd>K</Kbd>
          </KbdGroup>
        </TooltipContent>
      </Tooltip>

      <DialogContent
        initialFocus={inputRef}
        showCloseButton={false}
        className="flex flex-col gap-3 p-4 sm:max-w-xl"
      >
        <DialogHeader className="sr-only">
          <DialogTitle>Command & Search</DialogTitle>
          <DialogDescription>
            Search destinations, active tools, or run actions.
          </DialogDescription>
        </DialogHeader>

        <div className="flex min-w-0 shrink-0 items-center gap-2 border-b border-border/50 pb-3">
          <SearchIcon
            className="size-4 shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            ref={inputRef}
            type="search"
            role="combobox"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setSelectedIndex(0)
            }}
            onKeyDown={handleKeyDown}
            placeholder="Type a command or search..."
            aria-label="Search destinations and tools"
            aria-expanded
            aria-autocomplete="list"
            aria-controls={results.length ? LISTBOX_ID : undefined}
            aria-activedescendant={
              results[safeSelectedIndex]
                ? `${LISTBOX_ID}-option-${results[safeSelectedIndex].key}`
                : undefined
            }
            spellCheck={false}
            className="h-10 min-w-0 flex-1 border-none bg-transparent shadow-none focus-visible:ring-0"
          />
          <Kbd className="hidden md:inline-block">Esc</Kbd>
          <DialogClose
            aria-label="Close search"
            render={
              <Button
                variant="ghost"
                size="icon"
                className="size-11 md:hidden"
              />
            }
          >
            <XIcon aria-hidden="true" />
          </DialogClose>
        </div>

        <p role="status" aria-live="polite" className="sr-only">
          {results.length > 0
            ? `${results.length} result${results.length === 1 ? "" : "s"} available. Use arrow keys to navigate, Enter to select.`
            : "No results found."}
        </p>

        {loadingIndex && !quickIndex ? (
          <div className="flex items-center gap-2 px-3 py-1 text-xs text-muted-foreground">
            <Loader2Icon
              className="size-3.5 shrink-0 animate-spin"
              aria-hidden="true"
            />
            <span>Loading exams, practice sessions, and assessments…</span>
          </div>
        ) : null}

        {results.length ? (
          <div
            id={LISTBOX_ID}
            role="listbox"
            aria-label="Search results"
            className="flex max-h-80 min-h-0 flex-col gap-1 overflow-y-auto overscroll-contain pt-1"
          >
            {results.map((item, index) => {
              const Icon = item.icon
              const isSelected = index === safeSelectedIndex

              return (
                <button
                  type="button"
                  key={item.key}
                  id={`${LISTBOX_ID}-option-${item.key}`}
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => executeResult(item)}
                  onMouseEnter={() => setSelectedIndex(index)}
                  className={cn(
                    "flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    isSelected
                      ? "bg-accent font-medium text-accent-foreground"
                      : "text-muted-foreground hover:bg-accent/50 hover:text-foreground"
                  )}
                >
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-muted text-foreground">
                    <Icon className="size-3.5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <span className="block truncate text-sm">{item.label}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {item.description}
                    </span>
                  </div>
                  {item.badge ? (
                    <span className="shrink-0 rounded-full bg-muted/80 px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                      {item.badge}
                    </span>
                  ) : null}
                </button>
              )
            })}
          </div>
        ) : (
          <Empty variant="compact">
            <EmptyHeader>
              <EmptyTitle>No results found</EmptyTitle>
              <EmptyDescription>
                Try searching for &quot;Workspace&quot;, &quot;Exam&quot;,
                &quot;Question&quot;, or &quot;Settings&quot;.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
      </DialogContent>
    </Dialog>
  )
}
