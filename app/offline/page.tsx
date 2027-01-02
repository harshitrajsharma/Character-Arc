import Link from "next/link"
import { WifiOffIcon } from "lucide-react"

import { CharacterArcLogo } from "@/components/brand/character-arc-logo"
import { OfflineRetryActions } from "@/components/pwa/offline-retry-actions"

export default function OfflinePage() {
  return (
    <main className="flex min-h-svh w-full flex-col items-center justify-center bg-background px-4 py-16 text-foreground">
      <Link href="/" className="mb-10 inline-flex items-center">
        <CharacterArcLogo className="h-7 w-auto sm:h-8" />
      </Link>
      <div className="w-full max-w-md rounded-3xl border border-border bg-card p-8 text-center shadow-xs">
        <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-brand-amber-soft text-brand-amber-ink">
          <WifiOffIcon className="size-6" aria-hidden="true" />
        </div>
        <h1 className="mt-5 font-heading text-xl font-semibold tracking-tight text-foreground">
          You&apos;re currently offline
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Character Arc couldn&apos;t connect to the network. Reconnect to load
          your workspace, assessments, and results — private study pages are not
          stored offline on this device.
        </p>
        <div className="mt-6">
          <OfflineRetryActions />
        </div>
      </div>
    </main>
  )
}
