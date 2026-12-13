"use client"

import * as React from "react"
import { usePathname } from "next/navigation"
import {
  breadcrumbPath,
  breadcrumbWorkspace,
  presentDestination,
  type BreadcrumbHint,
  type BreadcrumbPresentation,
  type BreadcrumbState,
} from "./breadcrumb-model"

type Intent = { id: number; pathname: string; hint?: BreadcrumbHint }
type Navigation = {
  pathname: string
  resolved: BreadcrumbState | null
  previous: BreadcrumbState | null
  known: ReadonlyMap<string, BreadcrumbState>
  intent: Intent | null
  unavailable: boolean
}

const BreadcrumbContext = React.createContext<BreadcrumbPresentation | null>(
  null
)
const RegisterBreadcrumbs = React.createContext<
  (pathname: string, state: BreadcrumbState | null) => void
>(() => {})
const TrackNavigation = React.createContext<{
  begin: (href: string, hint?: BreadcrumbHint) => number | null
  finish: (id: number) => void
}>({ begin: () => null, finish: () => {} })

export function BreadcrumbProvider({
  children,
  workspaceSlugs,
}: {
  children: React.ReactNode
  workspaceSlugs: readonly string[]
}) {
  const pathname = breadcrumbPath(usePathname()) ?? "/"
  const [navigation, setNavigation] = React.useState<Navigation>(() => ({
    pathname,
    resolved: null,
    previous: null,
    known: new Map(),
    intent: null,
    unavailable: false,
  }))
  const nextIntent = React.useRef(0)
  const workspace = breadcrumbWorkspace(pathname)
  const authorized =
    workspace !== null &&
    workspaceSlugs.some((slug) => encodeURIComponent(slug) === workspace)

  if (navigation.pathname !== pathname) {
    const sameWorkspace =
      authorized && breadcrumbWorkspace(navigation.pathname) === workspace
    // Update in the pathname render so no old current-page state is committed.
    setNavigation({
      pathname,
      resolved: null,
      previous: sameWorkspace
        ? (navigation.resolved ?? navigation.previous)
        : null,
      known: sameWorkspace ? navigation.known : new Map(),
      intent:
        sameWorkspace && navigation.intent?.pathname === pathname
          ? navigation.intent
          : null,
      unavailable: false,
    })
  }

  const register = React.useCallback(
    (path: string, state: BreadcrumbState | null) => {
      setNavigation((current) => {
        if (current.pathname !== path) return current
        // The route, not an optimistic link, owns the cached entity labels.
        const known = new Map(current.known)
        known.delete(path)
        if (state && breadcrumbWorkspace(path)) known.set(path, state)
        if (known.size > 16) known.delete(known.keys().next().value!)
        return {
          ...current,
          resolved: state,
          known,
          intent: current.intent?.pathname === path ? null : current.intent,
          unavailable: !state,
        }
      })
    },
    []
  )

  const begin = React.useCallback(
    (href: string, hint?: BreadcrumbHint) => {
      const target = breadcrumbPath(href)
      const id = ++nextIntent.current
      setNavigation((current) => {
        const workspace = breadcrumbWorkspace(current.pathname)
        const intent =
          target &&
          target !== current.pathname &&
          workspace &&
          workspaceSlugs.some(
            (slug) => encodeURIComponent(slug) === workspace
          ) &&
          breadcrumbWorkspace(target) === workspace
            ? { id, pathname: target, hint }
            : null
        return current.intent || intent ? { ...current, intent } : current
      })
      return id
    },
    [workspaceSlugs]
  )

  const finish = React.useCallback((id: number) => {
    setNavigation((current) =>
      current.intent?.id === id && current.intent.pathname !== current.pathname
        ? { ...current, intent: null }
        : current
    )
  }, [])

  React.useEffect(() => {
    const cancel = () =>
      setNavigation((current) =>
        current.intent ? { ...current, intent: null } : current
      )
    window.addEventListener("popstate", cancel)
    return () => window.removeEventListener("popstate", cancel)
  }, [])

  const intentId = navigation.intent?.id
  React.useEffect(() => {
    if (intentId === undefined) return
    const timeout = window.setTimeout(() => {
      setNavigation((current) =>
        current.intent?.id === intentId ? { ...current, intent: null } : current
      )
    }, 12_000)
    return () => window.clearTimeout(timeout)
  }, [intentId])

  const tracking = React.useMemo(() => ({ begin, finish }), [begin, finish])
  const intent = authorized ? navigation.intent : null
  const current = authorized || !workspace ? navigation.resolved : null
  const presented = intent
    ? presentDestination({
        pathname: intent.pathname,
        workspace,
        committed: current ?? navigation.previous,
        known: navigation.known.get(intent.pathname),
        hint: intent.hint,
      })
    : current
      ? { ...current, phase: "resolved" as const }
      : presentDestination({
          pathname,
          workspace: authorized ? workspace : null,
          committed: authorized ? navigation.previous : null,
          known: authorized ? navigation.known.get(pathname) : undefined,
          unavailable: navigation.unavailable,
        })

  const breadcrumbs =
    intent && intent.pathname !== pathname && presented?.phase === "resolved"
      ? { ...presented, phase: "anticipated" as const }
      : presented

  return (
    <TrackNavigation.Provider value={tracking}>
      <RegisterBreadcrumbs.Provider value={register}>
        <BreadcrumbContext.Provider value={breadcrumbs}>
          {children}
        </BreadcrumbContext.Provider>
      </RegisterBreadcrumbs.Provider>
    </TrackNavigation.Provider>
  )
}

export function useBreadcrumb() {
  return React.useContext(BreadcrumbContext)
}

export function useBreadcrumbIntent() {
  return React.useContext(TrackNavigation)
}

/** A page supplies its own canonical path, even if the router has moved on. */
export function SetNavbarBreadcrumbs({
  pathname,
  segments,
  backHref,
  backLabel,
}: BreadcrumbState & { pathname: string }) {
  const activePath = breadcrumbPath(usePathname())
  const register = React.useContext(RegisterBreadcrumbs)
  const serialized = JSON.stringify(segments)
  React.useLayoutEffect(() => {
    if (pathname !== activePath) return
    const segments = JSON.parse(serialized) as BreadcrumbState["segments"]
    const last = segments.at(-1)
    if (last && !last.href) last.href = pathname
    register(pathname, { segments, backHref, backLabel })
  }, [register, activePath, pathname, serialized, backHref, backLabel])
  return null
}

/** Used only by the App Router's rendered not-found and error boundaries. */
export function BreadcrumbUnavailable() {
  const register = React.useContext(RegisterBreadcrumbs)
  const route = usePathname()
  const [pathname] = React.useState(() => breadcrumbPath(route))
  React.useLayoutEffect(() => {
    if (pathname) register(pathname, null)
  }, [register, pathname])
  return null
}
