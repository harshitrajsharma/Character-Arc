"use client"

import type { ComponentProps, ComponentType, ReactNode } from "react"
import { ChevronLeftIcon, XIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { DialogBody, DialogContent, DialogTitle } from "@/components/ui/dialog"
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

export function SettingsDialogContent(
  props: ComponentProps<typeof DialogContent>
) {
  return (
    <DialogContent
      {...props}
      showCloseButton={false}
      data-unified-settings=""
      className="flex h-[min(740px,calc(100dvh-2rem))] w-full max-w-5xl flex-col gap-0 overflow-hidden rounded-4xl bg-popover/90 p-0 shadow-2xl backdrop-blur-2xl"
    />
  )
}

export function SettingsHeader({
  title,
  isRoot,
  onBack,
  onClose,
}: {
  title: string
  isRoot: boolean
  onBack: () => void
  onClose: () => void
}) {
  return (
    <div className="unified-settings-header z-10 grid min-w-0 shrink-0 items-center gap-2 px-4 py-2">
      <Button
        type="button"
        variant="outline"
        size="icon"
        aria-label={isRoot ? "Back to workspace" : "Back"}
        onClick={onBack}
        className="glass-material size-11 rounded-full bg-popover/65 backdrop-blur-xl"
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
      <Button
        type="button"
        size="icon"
        variant="ghost"
        aria-label="Close settings"
        onClick={onClose}
        className="unified-settings-desktop size-9 rounded-full"
      >
        <XIcon aria-hidden="true" />
      </Button>
    </div>
  )
}

export function SettingsNavigation<K extends string>({
  groups,
  active,
  onChange,
}: {
  groups: SettingsNavigationGroup<K>[]
  active?: K
  onChange: (key: K) => void
}) {
  return (
    <aside className="unified-settings-desktop min-h-0 w-52 shrink-0 overflow-y-auto border-r border-border/60 bg-muted/15 p-3">
      <nav aria-label="Settings sections" className="space-y-4">
        {groups.map((group) => (
          <div key={group.group} className="space-y-1">
            <p className="px-2 text-[11px] font-semibold text-muted-foreground uppercase">
              {group.group}
            </p>
            {group.items.map(({ key, label, icon: Icon }) => (
              <button
                key={key}
                type="button"
                aria-current={active === key ? "page" : undefined}
                onClick={() => onChange(key)}
                className={cn(
                  "flex min-h-10 w-full items-center gap-2 rounded-xl px-2 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active === key
                    ? "bg-background font-semibold shadow-xs"
                    : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                )}
              >
                <Icon className="size-4 shrink-0" />
                <span>{label}</span>
              </button>
            ))}
          </div>
        ))}
      </nav>
    </aside>
  )
}

export function SettingsPanel({
  children,
  ref,
}: {
  children: ReactNode
  ref?: React.Ref<HTMLDivElement>
}) {
  return (
    <DialogBody ref={ref} className="unified-settings-panel px-4 sm:px-6">
      {children}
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
  return (
    <div
      className={cn(
        "glass-material unified-settings-footer z-10 grid items-center rounded-full border border-border/70 bg-popover/75 p-1.5 backdrop-blur-xl motion-safe:transition-[grid-template-columns] motion-safe:duration-200",
        dirty
          ? "grid-cols-[minmax(0,1fr)_minmax(0,1fr)]"
          : "grid-cols-[minmax(0,1fr)_minmax(0,0fr)]"
      )}
    >
      <Button
        type="button"
        variant="outline"
        disabled={draft?.pending}
        onClick={dirty ? draft?.reset : onClose}
        className="min-h-11 min-w-0 rounded-full whitespace-normal"
      >
        {dirty ? "Cancel" : "Close"}
      </Button>
      <div
        className={cn(
          "min-w-0 overflow-hidden motion-safe:transition-opacity motion-safe:duration-200",
          dirty ? "pl-1.5 opacity-100" : "pointer-events-none opacity-0"
        )}
        aria-hidden={!dirty}
      >
        <Button
          type="submit"
          form={draft?.formId}
          disabled={!dirty || !draft?.valid || draft.pending}
          className="min-h-11 w-full min-w-0 rounded-full whitespace-normal"
        >
          {draft?.pending ? "Saving…" : "Save Changes"}
        </Button>
      </div>
    </div>
  )
}
