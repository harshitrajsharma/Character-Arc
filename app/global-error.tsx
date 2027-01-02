"use client"

import { useEffect, useTransition } from "react"
import { CircleAlertIcon, RotateCcwIcon } from "lucide-react"

import "./globals.css"

type GlobalErrorProps = {
  error: Error & { digest?: string }
  retry?: () => void
  unstable_retry?: () => void
}

export default function GlobalError({
  error,
  retry,
  unstable_retry,
}: GlobalErrorProps) {
  const [, startTransition] = useTransition()
  const onRetry = retry ?? unstable_retry

  useEffect(() => {
    console.error(error)
  }, [error])

  function handleRetry() {
    if (onRetry) {
      startTransition(() => {
        onRetry()
      })
      return
    }
    window.location.reload()
  }

  return (
    <html lang="en">
      <body className="flex min-h-svh w-full flex-col items-center justify-center bg-background px-4 py-16 text-foreground antialiased">
        <div className="w-full max-w-md rounded-3xl border border-border bg-card p-8 text-center shadow-xs">
          <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
            <CircleAlertIcon className="size-6" aria-hidden="true" />
          </div>
          <h1 className="mt-5 font-heading text-xl font-semibold tracking-tight text-foreground">
            Something went wrong
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            The application encountered an unexpected error. Your saved work is
            safe — try again or reload the page.
          </p>
          <div className="mt-6 flex flex-col items-center justify-center gap-2 sm:flex-row">
            <button
              type="button"
              onClick={handleRetry}
              className="inline-flex min-h-10 items-center justify-center gap-2 rounded-full bg-primary px-5 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <RotateCcwIcon className="size-4" aria-hidden="true" />
              Try again
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex min-h-10 items-center justify-center rounded-full border border-border bg-background px-5 py-2 text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              Reload page
            </button>
          </div>
          {error?.digest ? (
            <p className="mt-4 font-mono text-[11px] text-muted-foreground">
              Error ref: {error.digest}
            </p>
          ) : null}
        </div>
      </body>
    </html>
  )
}
