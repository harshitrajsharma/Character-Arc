"use client"

import Link, { useLinkStatus } from "next/link"
import { useRouter } from "next/navigation"
import {
  useCallback,
  useEffect,
  useRef,
  useTransition,
  type ComponentProps,
  type RefObject,
} from "react"
import { useBreadcrumbIntent } from "./breadcrumb-context"
import type { BreadcrumbHint } from "./breadcrumb-model"

type Props = Omit<ComponentProps<typeof Link>, "href"> & {
  href: string
  breadcrumb?: BreadcrumbHint
}

/** Keep Next's normal prefetch, modifier-click and history semantics. */
export function BreadcrumbLink({
  href,
  breadcrumb,
  onNavigate,
  children,
  ...props
}: Props) {
  const { begin, finish } = useBreadcrumbIntent()
  const intentRef = useRef<number | null>(null)
  return (
    <Link
      {...props}
      href={href}
      onNavigate={(event) => {
        let prevented = false
        onNavigate?.({
          preventDefault() {
            prevented = true
            event.preventDefault()
          },
        })
        if (!prevented) intentRef.current = begin(href, breadcrumb)
      }}
    >
      {children}
      <TrackLinkCompletion intentRef={intentRef} finish={finish} />
    </Link>
  )
}

function TrackLinkCompletion({
  intentRef,
  finish,
}: {
  intentRef: RefObject<number | null>
  finish: (id: number) => void
}) {
  const { pending } = useLinkStatus()
  useNavigationCompletion(pending, intentRef, finish)
  return null
}

function useNavigationCompletion(
  pending: boolean,
  intentRef: RefObject<number | null>,
  finish: (id: number) => void
) {
  useEffect(() => {
    if (!pending && intentRef.current !== null) {
      finish(intentRef.current)
      intentRef.current = null
    }
  }, [pending, intentRef, finish])
}

/** Programmatic navigation can use the same lifecycle as tracked links. */
export function useBreadcrumbPush() {
  const router = useRouter()
  const { begin, finish } = useBreadcrumbIntent()
  const [pending, startTransition] = useTransition()
  const intentRef = useRef<number | null>(null)
  useNavigationCompletion(pending, intentRef, finish)

  return useCallback(
    (href: string, hint?: BreadcrumbHint) => {
      intentRef.current = begin(href, hint)
      startTransition(() => router.push(href))
    },
    [begin, router]
  )
}
