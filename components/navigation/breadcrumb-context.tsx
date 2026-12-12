"use client"

import * as React from "react"
import { usePathname } from "next/navigation"

export type BreadcrumbSegment = {
  label: string
  href?: string
}

export type BreadcrumbState = {
  segments: BreadcrumbSegment[]
  backHref?: string
  backLabel?: string
}

type StoredBreadcrumbs = {
  pathname: string
  state: BreadcrumbState
  owner: symbol
}

const BreadcrumbContext = React.createContext<BreadcrumbState | null>(null)
const RegisterBreadcrumbs = React.createContext<
  (pathname: string, state: BreadcrumbState) => () => void
>(() => () => {})

export function BreadcrumbProvider({
  children,
}: {
  children: React.ReactNode
}) {
  const [stored, setStored] = React.useState<StoredBreadcrumbs | null>(null)
  const pathname = usePathname()

  const register = React.useCallback(
    (pathname: string, state: BreadcrumbState) => {
      const owner = Symbol()
      setStored({ pathname, state, owner })
      return () =>
        setStored((current) => (current?.owner === owner ? null : current))
    },
    []
  )

  const breadcrumbs = stored?.pathname === pathname ? stored.state : null

  return (
    <RegisterBreadcrumbs.Provider value={register}>
      <BreadcrumbContext.Provider value={breadcrumbs}>
        {children}
      </BreadcrumbContext.Provider>
    </RegisterBreadcrumbs.Provider>
  )
}

export function useBreadcrumb() {
  return React.useContext(BreadcrumbContext)
}

/**
 * Client component to declare custom breadcrumbs for a server or client page
 */
export function SetNavbarBreadcrumbs({
  segments,
  backHref,
  backLabel,
}: {
  segments: BreadcrumbSegment[]
  backHref?: string
  backLabel?: string
}) {
  const register = React.useContext(RegisterBreadcrumbs)
  const pathname = usePathname()
  const serialized = JSON.stringify(segments)

  React.useLayoutEffect(() => {
    return register(pathname, {
      segments: JSON.parse(serialized) as BreadcrumbSegment[],
      backHref,
      backLabel,
    })
  }, [register, pathname, serialized, backHref, backLabel])

  return null
}
