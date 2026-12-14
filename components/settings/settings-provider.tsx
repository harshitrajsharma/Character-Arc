"use client"

import * as React from "react"
import { useParams } from "next/navigation"
import dynamic from "next/dynamic"
import { getSettingsModalData } from "@/lib/workspaces/settings-actions"
import type {
  SettingsDestination,
  SettingsSectionKey,
} from "./settings-destination"

const SettingsDialog = dynamic(
  () => import("./settings-dialog").then((module) => module.SettingsDialog),
  { ssr: false }
)

type SettingsData = Awaited<ReturnType<typeof getSettingsModalData>>
type User = SettingsData["user"]
type Entry = {
  destination: SettingsDestination
  workspaceSlug?: string
  origin: string
}

type SettingsContextType = {
  isOpen: boolean
  openSettings: (
    destination?: SettingsDestination | SettingsSectionKey,
    workspaceSlug?: string,
    trigger?: HTMLElement | null
  ) => void
}

const SettingsContext = React.createContext<SettingsContextType | null>(null)
const historyKey = "characterArcSettings"

export function useSettings() {
  const context = React.useContext(SettingsContext)
  if (!context)
    throw new Error("useSettings must be used within a SettingsProvider")
  return context
}

export function SettingsProvider({
  children,
  initialUser,
  initialWorkspaces,
}: {
  children: React.ReactNode
  initialUser?: User
  initialWorkspaces?: Array<{
    id: string
    name: string
    slug: string
    kind: string
    role?: string
  }>
}) {
  const [entry, setEntry] = React.useState<Entry | null>(null)
  const [data, setData] = React.useState<SettingsData>()
  const [isLoading, setIsLoading] = React.useState(false)
  const [loadFailed, setLoadFailed] = React.useState(false)
  const generation = React.useRef(0)
  const opener = React.useRef<HTMLElement | null>(null)
  const requestClose = React.useRef<(() => void) | null>(null)
  const params = useParams()
  const currentSlug =
    typeof params?.workspaceSlug === "string" ? params.workspaceSlug : undefined
  const currentEntry = React.useRef<Entry | null>(null)

  const loadData = React.useCallback(async (slug?: string) => {
    const request = ++generation.current
    setIsLoading(true)
    setLoadFailed(false)
    try {
      const result = await getSettingsModalData(slug)
      if (request === generation.current) setData(result)
    } catch {
      if (request === generation.current) setLoadFailed(true)
    } finally {
      if (request === generation.current) setIsLoading(false)
    }
  }, [])

  const openSettings = React.useCallback(
    (
      target?: SettingsDestination | SettingsSectionKey,
      slug?: string,
      trigger?: HTMLElement | null
    ) => {
      if (currentEntry.current) return
      const next: Entry = {
        destination:
          typeof target === "string"
            ? { kind: "section", section: target }
            : (target ?? { kind: "root" }),
        workspaceSlug: slug ?? currentSlug ?? initialWorkspaces?.[0]?.slug,
        origin: window.location.href,
      }
      const focused = trigger ?? document.activeElement
      opener.current = focused instanceof HTMLElement ? focused : null
      currentEntry.current = next
      history.pushState({ [historyKey]: true }, "", next.origin)
      setData(undefined)
      setEntry(next)
      void loadData(next.workspaceSlug)
    },
    [currentSlug, initialWorkspaces, loadData]
  )

  const close = React.useCallback(() => {
    const previous = currentEntry.current
    currentEntry.current = null
    generation.current += 1
    setEntry(null)
    if (
      previous &&
      window.location.href === previous.origin &&
      history.state?.[historyKey]
    )
      history.back()
    window.requestAnimationFrame(() => {
      if (opener.current?.isConnected)
        opener.current.focus({ preventScroll: true })
    })
  }, [])

  React.useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key === ",") {
        event.preventDefault()
        if (currentEntry.current) (requestClose.current ?? close)()
        else openSettings()
      }
    }
    function handlePopState() {
      const active = currentEntry.current
      if (!active) return
      if (window.location.href !== active.origin) {
        close()
        return
      }
      if (history.state?.[historyKey]) return
      // Restore this single entry while the dialog decides whether an edit can be left.
      history.pushState({ [historyKey]: true }, "", active.origin)
      ;(requestClose.current ?? close)()
    }
    window.addEventListener("keydown", handleKeyDown)
    window.addEventListener("popstate", handlePopState)
    return () => {
      window.removeEventListener("keydown", handleKeyDown)
      window.removeEventListener("popstate", handlePopState)
    }
  }, [close, openSettings])

  React.useEffect(() => {
    const active = currentEntry.current
    if (active && new URL(active.origin).pathname !== window.location.pathname)
      close()
  }, [currentSlug, close])

  const fallback = initialWorkspaces?.find(
    (workspace) => workspace.slug === entry?.workspaceSlug
  )
  const workspace =
    data?.workspace ??
    (fallback ? { ...fallback, description: null, createdAt: "" } : undefined)
  const user = data?.user ?? initialUser

  return (
    <SettingsContext.Provider value={{ isOpen: Boolean(entry), openSettings }}>
      {children}
      {entry && workspace && (
        <SettingsDialog
          open
          onOpenChange={(open) => {
            if (!open) close()
          }}
          defaultDestination={entry.destination}
          requestCloseRef={requestClose}
          finalFocus={opener}
          user={user}
          workspace={workspace}
          settingsUnavailable={loadFailed}
          onReload={() => void loadData(entry.workspaceSlug)}
          origin={data?.origin ?? window.location.origin}
          isLoading={isLoading}
        />
      )}
    </SettingsContext.Provider>
  )
}
