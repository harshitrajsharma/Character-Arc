"use client"

import * as React from "react"
import { useParams, usePathname } from "next/navigation"
import dynamic from "next/dynamic"
import { getSettingsModalData } from "@/lib/workspaces/settings-actions"
import {
  type SettingsDestination,
  type SettingsDraft,
  type SettingsSectionKey,
} from "./settings-destination"
import {
  createSettingsHistoryController,
  type SettingsHistorySnapshot,
  type SettingsLeaveRequest,
} from "./settings-history"

const SettingsDialog = dynamic(
  () => import("./settings-dialog").then((module) => module.SettingsDialog),
  { ssr: false }
)

type SettingsData = Awaited<ReturnType<typeof getSettingsModalData>>
type User = SettingsData["user"]

export type SettingsNavigationActions = {
  navigate: (
    next: SettingsDestination | null,
    options?: { isDesktopViewport?: boolean }
  ) => void
  back: () => void
  close: () => void
  reportDraft: (draft: SettingsDraft) => void
  continueEditing: () => void
  discardAndContinue: () => void
  beginSaveAndContinue: () => SettingsLeaveRequest | null
  cancelSaveAndContinueValidation: () => void
  completeSave: () => void
  failSave: () => void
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
  const [snapshot, setSnapshot] =
    React.useState<SettingsHistorySnapshot | null>(null)
  const [data, setData] = React.useState<SettingsData>()
  const [isLoading, setIsLoading] = React.useState(false)
  const [loadFailed, setLoadFailed] = React.useState(false)
  const generation = React.useRef(0)
  const opener = React.useRef<HTMLElement | null>(null)
  const controllerRef = React.useRef<ReturnType<
    typeof createSettingsHistoryController
  > | null>(null)
  const params = useParams()
  const pathname = usePathname()
  const currentSlug =
    typeof params?.workspaceSlug === "string" ? params.workspaceSlug : undefined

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

  React.useEffect(() => {
    const controller = createSettingsHistoryController(
      {
        getState: () => window.history.state,
        getLocationHref: () => window.location.href,
        getLocationPathnameWithSearch: () =>
          `${window.location.pathname}${window.location.search}`,
        pushState: (state, url) => window.history.pushState(state, "", url),
        replaceState: (state, url) =>
          window.history.replaceState(state, "", url),
        back: () => window.history.back(),
        go: (delta) => window.history.go(delta),
        createId: () =>
          typeof crypto !== "undefined" &&
          typeof crypto.randomUUID === "function"
            ? crypto.randomUUID()
            : `settings-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        onFocusReturn: () => {
          generation.current += 1
          window.requestAnimationFrame(() => {
            if (opener.current?.isConnected) {
              opener.current.focus({ preventScroll: true })
            }
          })
        },
      },
      setSnapshot
    )
    controllerRef.current = controller
    controller.clearStaleMarkerOnMount()

    function handlePopState(event: PopStateEvent) {
      controller.handlePopState(event.state)
    }
    window.addEventListener("popstate", handlePopState)
    return () => {
      window.removeEventListener("popstate", handlePopState)
      controllerRef.current = null
    }
  }, [])

  const openSettings = React.useCallback(
    (
      target?: SettingsDestination | SettingsSectionKey,
      slug?: string,
      trigger?: HTMLElement | null
    ) => {
      const controller = controllerRef.current
      if (!controller || controller.getSnapshot()) return
      const destination: SettingsDestination =
        typeof target === "string"
          ? { kind: "section", section: target }
          : (target ?? { kind: "root" })
      const resolvedSlug = slug ?? currentSlug ?? initialWorkspaces?.[0]?.slug
      const focused = trigger ?? document.activeElement
      opener.current = focused instanceof HTMLElement ? focused : null
      if (controller.open(destination, resolvedSlug)) {
        setData(undefined)
        void loadData(resolvedSlug)
      }
    },
    [currentSlug, initialWorkspaces, loadData]
  )

  React.useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key === ",") {
        event.preventDefault()
        const controller = controllerRef.current
        if (!controller) return
        if (controller.getSnapshot()) controller.close()
        else openSettings()
      }
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [openSettings])

  React.useEffect(() => {
    const controller = controllerRef.current
    const active = controller?.getSnapshot()
    if (!controller || !active) return
    const originPath = new URL(active.originHref).pathname
    if (pathname !== originPath) {
      controller.dismissOnRouteChange()
    }
  }, [pathname, currentSlug])

  const actions = React.useMemo<SettingsNavigationActions>(
    () => ({
      navigate: (next, options) =>
        controllerRef.current?.navigate(next, options),
      back: () => controllerRef.current?.back(),
      close: () => controllerRef.current?.close(),
      reportDraft: (nextDraft) => controllerRef.current?.reportDraft(nextDraft),
      continueEditing: () => controllerRef.current?.continueEditing(),
      discardAndContinue: () => controllerRef.current?.discardAndContinue(),
      beginSaveAndContinue: () =>
        controllerRef.current?.beginSaveAndContinue() ?? null,
      cancelSaveAndContinueValidation: () =>
        controllerRef.current?.cancelSaveAndContinueValidation(),
      completeSave: () => controllerRef.current?.completeSave(),
      failSave: () => controllerRef.current?.failSave(),
    }),
    []
  )

  const fallback = initialWorkspaces?.find(
    (workspace) => workspace.slug === snapshot?.workspaceSlug
  )
  const workspace =
    data?.workspace ??
    (fallback ? { ...fallback, description: null, createdAt: "" } : undefined)
  const user = data?.user ?? initialUser

  return (
    <SettingsContext.Provider
      value={{ isOpen: Boolean(snapshot), openSettings }}
    >
      {children}
      {snapshot && workspace && (
        <SettingsDialog
          open
          snapshot={snapshot}
          actions={actions}
          finalFocus={opener}
          user={user}
          workspace={workspace}
          settingsUnavailable={loadFailed}
          onReload={() => void loadData(snapshot.workspaceSlug)}
          origin={data?.origin ?? window.location.origin}
          isLoading={isLoading}
        />
      )}
    </SettingsContext.Provider>
  )
}
