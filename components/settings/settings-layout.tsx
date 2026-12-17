"use client"

import * as React from "react"
import type { ComponentProps, ComponentType, ReactNode } from "react"
import { ChevronLeftIcon, ChevronRightIcon, XIcon } from "lucide-react"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { DialogBody, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { Spinner } from "@/components/ui/spinner"
import { cn } from "@/lib/utils"
import type { SettingsDraft } from "./settings-destination"

export type SettingsNavigationGroup<K extends string> = {
  group: string
  items: {
    key: K
    label: string
    icon: ComponentType<{ className?: string }>
  }[]
}

export type SettingsBreadcrumbSegment = {
  label: string
  onClick?: () => void
}

export function SettingsDialogContent(
  props: ComponentProps<typeof DialogContent>
) {
  return (
    <DialogContent
      {...props}
      showCloseButton={false}
      data-unified-settings=""
      className="flex h-[min(740px,calc(100dvh-2rem))] w-full max-w-5xl flex-row gap-0 overflow-hidden rounded-4xl border border-border/60 bg-popover/90 p-0 shadow-2xl backdrop-blur-2xl dark:border-border/80"
    />
  )
}

export function SettingsHeader({
  title,
  desktopTitle,
  isRoot,
  hasNestedBack,
  trail,
  onBack,
  onClose,
}: {
  title: string
  desktopTitle?: string
  isRoot: boolean
  hasNestedBack: boolean
  trail?: SettingsBreadcrumbSegment[]
  onBack: () => void
  onClose: () => void
}) {
  return (
    <div className="unified-settings-header z-10 min-w-0 shrink-0">
      {/* Mobile / compact floating navigation header */}
      <div className="unified-settings-mobile-header grid min-w-0 items-center gap-2 px-4 py-2">
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={isRoot ? "Back to workspace" : "Back"}
          onClick={onBack}
          className="glass-material size-11 rounded-full bg-popover/75 backdrop-blur-xl"
        >
          <ChevronLeftIcon aria-hidden="true" />
        </Button>
        <DialogTitle
          data-settings-title=""
          tabIndex={-1}
          className="line-clamp-2 min-w-0 text-center font-heading text-base font-semibold wrap-anywhere outline-none"
        >
          {title}
        </DialogTitle>
        <div aria-hidden="true" className="size-11" />
      </div>

      {/* Desktop content-pane header */}
      <div
        className={cn(
          "unified-settings-desktop-header border-b border-border/60 px-7",
          hasNestedBack ? "pt-3.5 pb-4" : "py-4"
        )}
      >
        <div
          className={cn(
            "mx-auto flex w-full max-w-2xl min-w-0 justify-between gap-4",
            hasNestedBack ? "items-start" : "items-center"
          )}
        >
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            {hasNestedBack && trail && trail.length > 0 ? (
              <div className="flex min-w-0 items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="icon-xs"
                  aria-label="Back to parent settings"
                  onClick={onBack}
                  className="size-6 shrink-0 rounded-full border-border/70 bg-background/80 text-muted-foreground shadow-2xs transition-colors hover:bg-muted hover:text-foreground dark:bg-background/50"
                >
                  <ChevronLeftIcon aria-hidden="true" className="size-3.5" />
                </Button>

                <nav
                  aria-label="Settings location"
                  className="flex min-w-0 flex-wrap items-center gap-1 text-xs text-muted-foreground"
                >
                  {trail.map((segment, index) => (
                    <React.Fragment key={`${segment.label}-${index}`}>
                      {index > 0 ? (
                        <ChevronRightIcon
                          aria-hidden="true"
                          className="size-3 shrink-0 text-muted-foreground/45"
                        />
                      ) : null}
                      {segment.onClick ? (
                        <button
                          type="button"
                          onClick={segment.onClick}
                          className="max-w-52 truncate rounded-md px-1.5 py-0.5 font-medium text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                        >
                          {segment.label}
                        </button>
                      ) : (
                        <span className="max-w-52 truncate px-1.5 py-0.5 font-medium text-muted-foreground">
                          {segment.label}
                        </span>
                      )}
                    </React.Fragment>
                  ))}
                </nav>
              </div>
            ) : null}

            <h2
              data-settings-desktop-heading=""
              tabIndex={-1}
              className="truncate font-heading text-xl leading-snug font-semibold tracking-tight text-foreground outline-none"
            >
              {desktopTitle ?? title}
            </h2>
          </div>

          <Button
            type="button"
            size="icon"
            variant="ghost"
            aria-label="Close settings"
            onClick={onClose}
            className={cn(
              "size-8 shrink-0 rounded-full text-muted-foreground hover:bg-muted hover:text-foreground",
              hasNestedBack ? "-mt-0.5 -mr-1.5" : "-mr-1.5"
            )}
          >
            <XIcon aria-hidden="true" className="size-4" />
          </Button>
        </div>
      </div>
    </div>
  )
}

export function SettingsNavigation<K extends string>({
  groups,
  active,
  user,
  workspaceName,
  onChange,
}: {
  groups: SettingsNavigationGroup<K>[]
  active?: K
  user?: { name: string; email: string; avatarUrl?: string; initials: string }
  workspaceName: string
  onChange: (key: K) => void
}) {
  const primaryLabel = user?.name?.trim() || "Account"
  const secondaryLabel =
    user?.email && user.email !== primaryLabel
      ? user.email
      : workspaceName !== primaryLabel
        ? workspaceName
        : undefined

  return (
    <aside className="unified-settings-desktop-sidebar h-full min-h-0 w-60 shrink-0 flex-col border-r border-border/60 bg-muted/20 dark:bg-muted/15">
      <div className="shrink-0 space-y-3 border-b border-border/50 px-4 pt-5 pb-3.5">
        <h2 className="font-heading text-base font-semibold tracking-tight text-foreground">
          Settings
        </h2>
        <div className="flex min-w-0 items-center gap-2.5 rounded-2xl border border-border/60 bg-background/60 p-2 shadow-2xs dark:bg-background/40">
          <Avatar className="size-8 shrink-0 border border-border/60">
            {user?.avatarUrl ? (
              <AvatarImage src={user.avatarUrl} alt="" />
            ) : null}
            <AvatarFallback className="text-xs font-semibold">
              {user?.initials ?? "CA"}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-foreground">
              {primaryLabel}
            </p>
            {secondaryLabel ? (
              <p className="truncate text-[11px] text-muted-foreground">
                {secondaryLabel}
              </p>
            ) : null}
          </div>
        </div>
      </div>

      <nav
        aria-label="Settings sections"
        className="unified-settings-scroll min-h-0 flex-1 space-y-4 overflow-y-auto px-3 py-3.5"
      >
        {groups.map((group) => (
          <div key={group.group} className="space-y-1">
            <p className="px-2.5 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
              {group.group}
            </p>
            {group.items.map(({ key, label, icon: Icon }) => {
              const isSelected = active === key
              return (
                <button
                  key={key}
                  type="button"
                  aria-current={isSelected ? "page" : undefined}
                  onClick={() => onChange(key)}
                  className={cn(
                    "flex min-h-9 w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-left text-sm transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    isSelected
                      ? "bg-background font-semibold text-foreground shadow-xs ring-1 ring-border/70"
                      : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                  )}
                >
                  <Icon
                    aria-hidden="true"
                    className={cn(
                      "size-4 shrink-0",
                      isSelected ? "text-foreground" : "text-muted-foreground"
                    )}
                  />
                  <span className="truncate">{label}</span>
                </button>
              )
            })}
          </div>
        ))}
      </nav>
    </aside>
  )
}

export function SettingsPanel({
  children,
  hasDesktopFooter = false,
  ref,
}: {
  children: ReactNode
  hasDesktopFooter?: boolean
  ref?: React.Ref<HTMLDivElement>
}) {
  return (
    <DialogBody
      ref={ref}
      data-has-desktop-footer={hasDesktopFooter ? "true" : undefined}
      className="unified-settings-panel unified-settings-scroll px-4 sm:px-7"
    >
      <div className="mx-auto w-full max-w-2xl min-w-0">{children}</div>
    </DialogBody>
  )
}

export function SettingsFooter({
  draft,
  onClose,
}: {
  draft?: SettingsDraft
  onClose: () => void
}) {
  const dirty = Boolean(draft?.dirty)
  const pending = Boolean(draft?.pending)
  const showFooter = dirty || pending
  const [prevShowFooter, setPrevShowFooter] = React.useState(showFooter)
  const [desktopPhase, setDesktopPhase] = React.useState<
    "hidden" | "visible" | "exiting"
  >(showFooter ? "visible" : "hidden")

  if (prevShowFooter !== showFooter) {
    setPrevShowFooter(showFooter)
    setDesktopPhase(showFooter ? "visible" : "exiting")
  }

  React.useEffect(() => {
    if (desktopPhase !== "exiting") return
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    const timeout = window.setTimeout(
      () => setDesktopPhase("hidden"),
      reduced ? 0 : 160
    )
    return () => window.clearTimeout(timeout)
  }, [desktopPhase])

  return (
    <>
      {/* Mobile / compact persistent floating footer */}
      <div
        data-settings-mobile-footer=""
        className={cn(
          "glass-material unified-settings-mobile-footer z-10 grid items-center rounded-full border border-border/70 bg-popover/75 p-1.5 shadow-lg backdrop-blur-xl motion-safe:transition-[grid-template-columns] motion-safe:duration-200",
          showFooter
            ? "grid-cols-[minmax(0,1fr)_minmax(0,1fr)]"
            : "grid-cols-[minmax(0,1fr)_minmax(0,0fr)]"
        )}
      >
        <div
          className={cn(
            "min-w-0 motion-safe:transition-[padding] motion-safe:duration-200",
            showFooter ? "pr-1" : "pr-0"
          )}
        >
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={showFooter ? draft?.reset : onClose}
            className="min-h-11 w-full min-w-0 rounded-full whitespace-normal"
          >
            {showFooter ? "Cancel" : "Close"}
          </Button>
        </div>
        <div
          className={cn(
            "min-w-0 overflow-hidden motion-safe:transition-[opacity,padding] motion-safe:duration-200",
            showFooter
              ? "pl-1 opacity-100"
              : "pointer-events-none pl-0 opacity-0"
          )}
          aria-hidden={!showFooter}
        >
          <Button
            type="submit"
            form={draft?.formId}
            disabled={!dirty || !draft?.valid || pending}
            className="min-h-11 w-full min-w-0 rounded-full whitespace-normal"
          >
            {pending ? (
              <>
                <Spinner data-icon="inline-start" />
                Saving…
              </>
            ) : (
              "Save Changes"
            )}
          </Button>
        </div>
      </div>

      {/* Desktop dirty-only conditional floating glass action pill within content pane */}
      {desktopPhase !== "hidden" ? (
        <div
          data-settings-desktop-footer={desktopPhase}
          onAnimationEnd={() => {
            if (desktopPhase === "exiting") setDesktopPhase("hidden")
          }}
          className="glass-material unified-settings-desktop-footer z-10 grid w-[min(21rem,calc(100%-2.5rem))] grid-cols-2 items-center gap-2 rounded-full border border-border/70 bg-popover/80 p-1.5 shadow-xl backdrop-blur-xl"
        >
          <Button
            type="button"
            variant="outline"
            disabled={pending || !dirty}
            onClick={() => draft?.reset()}
            className="min-h-10 min-w-0 rounded-full whitespace-normal"
          >
            Cancel
          </Button>
          <Button
            type="submit"
            form={draft?.formId}
            disabled={!dirty || !draft?.valid || pending}
            className="min-h-10 min-w-0 rounded-full whitespace-normal"
          >
            {pending ? (
              <>
                <Spinner data-icon="inline-start" />
                Saving…
              </>
            ) : (
              "Save Changes"
            )}
          </Button>
        </div>
      ) : null}
    </>
  )
}
