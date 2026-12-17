"use client"

import * as React from "react"
import { useTheme } from "next-themes"
import { useQuery } from "@tanstack/react-query"
import {
  BotIcon,
  CheckIcon,
  CopyIcon,
  GraduationCapIcon,
  LaptopIcon,
  MoonIcon,
  Settings2Icon,
  SparklesIcon,
  SunIcon,
  UserIcon,
  UsersIcon,
  WrenchIcon,
} from "lucide-react"
import { toast } from "sonner"

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  createMcpToken,
  getDeveloperKeyCatalog,
  listMcpTokens,
  revokeMcpToken,
  rotateMcpToken,
} from "@/lib/mcp/token-actions"
import {
  countToolsForCapabilityGrants,
  formatCapabilityKey,
  listDeveloperKeyCapabilities,
  listDeveloperKeyProfiles,
  type DeveloperKeyProfileKey,
} from "@/lib/tools/capability-catalog"
import {
  getSettingsMembers,
  getSettingsToolInventory,
} from "@/lib/workspaces/settings-actions"
import { cn } from "@/lib/utils"

import { AiConnections } from "./ai-connections"
import { McpSettingsPanel, type McpTokenMetadata } from "./mcp-settings-panel"
import {
  settingsScope,
  type SettingsDraft,
  type SettingsSectionKey,
} from "./settings-destination"
import type { SettingsHistorySnapshot } from "./settings-history"
import {
  SettingsDialogContent,
  SettingsFooter,
  SettingsHeader,
  SettingsNavigation,
  SettingsPanel,
  type SettingsBreadcrumbSegment,
  type SettingsNavigationGroup,
} from "./settings-layout"
import { SettingsLearning, SettingsRow } from "./settings-learning"
import type { SettingsNavigationActions } from "./settings-provider"

type TokenItem = McpTokenMetadata
const noTokens: TokenItem[] = []

export type SettingsDialogProps = {
  open: boolean
  snapshot: SettingsHistorySnapshot
  actions: SettingsNavigationActions
  finalFocus: React.RefObject<HTMLElement | null>
  user?: { name: string; email: string; avatarUrl?: string; initials: string }
  workspace: {
    id: string
    name: string
    slug: string
    description: string | null
    kind: string
    createdAt: string
    canManageMcpKeys?: boolean
  }
  onReload?: () => void
  origin: string
  isLoading?: boolean
  settingsUnavailable?: boolean
}

type NavCategory = SettingsNavigationGroup<SettingsSectionKey | "exams">

export function SettingsDialog({
  open,
  snapshot,
  actions,
  finalFocus,
  user,
  workspace,
  onReload,
  origin,
  isLoading = false,
  settingsUnavailable = false,
}: SettingsDialogProps) {
  const destination = snapshot.destination
  const leave = snapshot.leave
  const [learningTitle, setLearningTitle] = React.useState("")
  const [learningMeta, setLearningMeta] = React.useState<{
    examTitle?: string
    subjectTitle?: string
  }>({})
  const [draft, setDraft] = React.useState<SettingsDraft>()
  const panelRef = React.useRef<HTMLDivElement>(null)
  const contentRef = React.useRef<HTMLDivElement>(null)
  const destinationKey = JSON.stringify(destination)
  const previousDestinationKey = React.useRef(destinationKey)

  const activeSection =
    destination.kind === "section" ? destination.section : undefined
  const isLearning =
    destination.kind !== "root" && destination.kind !== "section"
  const activeDraft =
    draft?.scope === settingsScope(destination) ? draft : undefined

  const handleDraft = React.useCallback(
    (next: SettingsDraft) => {
      setDraft(next)
      actions.reportDraft(next)
    },
    [actions]
  )

  const handleSaved = React.useCallback(() => {
    actions.completeSave()
  }, [actions])

  const handleSaveFailure = React.useCallback(() => {
    actions.failSave()
  }, [actions])

  const handleLearningNavigate = React.useCallback(
    (next: Parameters<typeof actions.navigate>[0]) => {
      actions.navigate(next)
    },
    [actions]
  )

  React.useEffect(() => {
    if (previousDestinationKey.current === destinationKey) return
    previousDestinationKey.current = destinationKey
    if (panelRef.current) panelRef.current.scrollTop = 0
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)")
    const animation =
      !motion.matches &&
      contentRef.current?.animate(
        [
          { opacity: 0.85, transform: "translateY(3px)" },
          { opacity: 1, transform: "translateY(0)" },
        ],
        { duration: 150, easing: "ease-out" }
      )
    const isDesktop = window.matchMedia(
      "(min-width: 56rem) and (min-height: 34rem)"
    ).matches
    const focusTarget = isDesktop
      ? document.querySelector<HTMLElement>("[data-settings-desktop-heading]")
      : document.querySelector<HTMLElement>("[data-settings-title]")
    focusTarget?.focus({ preventScroll: true })
    return () => {
      if (animation) animation.cancel()
    }
  }, [destinationKey])

  const sectionReady =
    Boolean(user?.email) && !isLoading && !settingsUnavailable
  const peopleQuery = useQuery({
    queryKey: ["settings-members", user?.email, workspace.slug],
    enabled: sectionReady && activeSection === "members",
    queryFn: () => getSettingsMembers(workspace.slug),
  })
  const keyQuery = useQuery({
    queryKey: ["settings-developer-keys", user?.email, workspace.id],
    enabled: sectionReady && activeSection === "developer",
    queryFn: () => listMcpTokens(workspace.id),
  })
  const keyCatalogQuery = useQuery({
    queryKey: ["settings-developer-key-catalog", user?.email, workspace.id],
    enabled: sectionReady && activeSection === "developer",
    queryFn: () => getDeveloperKeyCatalog(workspace.id),
  })
  const inventory = useQuery({
    queryKey: ["settings-tool-inventory", user?.email, workspace.slug],
    enabled: sectionReady && activeSection === "developer",
    queryFn: () => getSettingsToolInventory(workspace.slug),
  })

  const members = peopleQuery.data ?? []
  const initialTokens = keyQuery.data ?? noTokens
  const catalogItems = inventory.data ?? []
  const availableKeyProfiles =
    keyCatalogQuery.data?.profiles ?? listDeveloperKeyProfiles()
  const availableKeyCapabilities =
    keyCatalogQuery.data?.capabilities ?? listDeveloperKeyCapabilities()
  const keyIssuanceAllowed =
    keyCatalogQuery.data?.issuanceFloorAllowed !== false

  const [tokens, setTokens] = React.useState<TokenItem[]>(initialTokens)
  const [prevInitialTokens, setPrevInitialTokens] =
    React.useState(initialTokens)
  if (prevInitialTokens !== initialTokens) {
    setPrevInitialTokens(initialTokens)
    setTokens(initialTokens)
  }

  const [isCreateKeyOpen, setIsCreateKeyOpen] = React.useState(false)
  const confirmationTrigger = React.useRef<HTMLButtonElement>(null)
  const keyLabelInput = React.useRef<HTMLInputElement>(null)
  const [keyName, setKeyName] = React.useState("")
  const [keyPurpose, setKeyPurpose] = React.useState("")
  const [keyProfile, setKeyProfile] =
    React.useState<DeveloperKeyProfileKey>("oauth_workspace")
  const [keyCustomCaps, setKeyCustomCaps] = React.useState<string[]>(() =>
    availableKeyProfiles[1]?.grants.map(formatCapabilityKey) ?? []
  )
  const [keyExpiryDays, setKeyExpiryDays] = React.useState<string>("90")
  const [latestKey, setLatestKey] = React.useState<string | null>(null)
  const [copiedField, setCopiedField] = React.useState<string | null>(null)
  const [tokenToRotate, setTokenToRotate] = React.useState<TokenItem | null>(
    null
  )
  const [rotateExpiryDays, setRotateExpiryDays] = React.useState<string>("90")
  const [tokenToRevoke, setTokenToRevoke] = React.useState<TokenItem | null>(
    null
  )
  const [isPending, startTransition] = React.useTransition()
  const { theme, setTheme } = useTheme()

  const mcpEndpointUrl = `${origin}/api/mcp`
  const canManageKeys = workspace.canManageMcpKeys === true
  const navCategories: NavCategory[] = [
    {
      group: "General",
      items: [
        { key: "profile", label: "Account", icon: UserIcon },
        { key: "appearance", label: "Appearance", icon: SparklesIcon },
      ],
    },
    {
      group: "Workspace",
      items: [
        { key: "workspace", label: "Workspace Details", icon: Settings2Icon },
        { key: "members", label: "People & Access", icon: UsersIcon },
      ],
    },
    {
      group: "Learning",
      items: [{ key: "exams", label: "Exam Prep", icon: GraduationCapIcon }],
    },
    {
      group: "Integrations",
      items: [{ key: "mcp", label: "AI Connections", icon: BotIcon }],
    },
    {
      group: "Advanced",
      items: [{ key: "developer", label: "Developer", icon: WrenchIcon }],
    },
  ]

  function openCategory(section: SettingsSectionKey | "exams") {
    const isDesktop = window.matchMedia(
      "(min-width: 56rem) and (min-height: 34rem)"
    ).matches
    actions.navigate(
      section === "exams" ? { kind: "exams" } : { kind: "section", section },
      { isDesktopViewport: isDesktop }
    )
  }

  const sidebarActive: SettingsSectionKey | "exams" =
    destination.kind === "root"
      ? "profile"
      : isLearning
        ? "exams"
        : (activeSection ?? "profile")

  const sectionLabel =
    navCategories
      .flatMap((group) => group.items)
      .find((item) => item.key === activeSection)?.label ?? "Settings"

  const mobileTitle =
    destination.kind === "root"
      ? "Settings"
      : isLearning
        ? destination.kind === "exams"
          ? "Exam Prep"
          : learningTitle ||
            (destination.kind === "subjects"
              ? "Subjects"
              : destination.kind === "exam"
                ? "Examination"
                : "Subject")
        : sectionLabel

  const desktopTitle =
    destination.kind === "root" ? "Account" : mobileTitle

  const hasNestedBack =
    isLearning && destination.kind !== "exams"

  const trail: SettingsBreadcrumbSegment[] | undefined = React.useMemo(() => {
    if (!hasNestedBack) return undefined
    const items: SettingsBreadcrumbSegment[] = [
      { label: "Exam Prep", onClick: () => actions.navigate({ kind: "exams" }) },
    ]
    if (destination.kind === "exam") {
      const examLabel = learningMeta.examTitle ?? "Examination"
      if (destination.section) {
        items.push({
          label: examLabel,
          onClick: () =>
            actions.navigate({ kind: "exam", examId: destination.examId }),
        })
      }
      return items
    }
    if (destination.kind === "subjects") {
      items.push({
        label: learningMeta.examTitle ?? "Examination",
        onClick: () =>
          actions.navigate({ kind: "exam", examId: destination.examId }),
      })
      return items
    }
    if (destination.kind === "subject") {
      items.push({
        label: learningMeta.examTitle ?? "Examination",
        onClick: () =>
          actions.navigate({ kind: "exam", examId: destination.examId }),
      })
      items.push({
        label: "Subjects",
        onClick: () =>
          actions.navigate({ kind: "subjects", examId: destination.examId }),
      })
      if (destination.section) {
        items.push({
          label: learningMeta.subjectTitle ?? "Subject",
          onClick: () =>
            actions.navigate({
              kind: "subject",
              examId: destination.examId,
              subjectId: destination.subjectId,
            }),
        })
      }
      return items
    }
    return items
  }, [actions, destination, hasNestedBack, learningMeta])

  async function copyToClipboard(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value)
      setCopiedField(label)
      toast.success(`${label} copied to clipboard`)
      window.setTimeout(() => setCopiedField(null), 1600)
    } catch {
      toast.error(
        "Clipboard is unavailable. Select and copy the field manually."
      )
    }
  }

  const keyCapByKey = new Map(
    availableKeyCapabilities.map((cap) => [cap.key, cap])
  )
  const selectedKeyGrants =
    keyProfile === "custom"
      ? keyCustomCaps
          .map((key) => keyCapByKey.get(key))
          .filter((cap): cap is NonNullable<typeof cap> => Boolean(cap))
          .map((cap) => ({ id: cap.id, major: cap.major }))
      : [...(availableKeyProfiles.find((p) => p.key === keyProfile)?.grants ?? [])]
  const selectedKeyToolCount = countToolsForCapabilityGrants(
    selectedKeyGrants,
    { surface: "developer-key" }
  )

  function handleCreateToken() {
    const name = keyName.trim()
    if (!name) {
      toast.error("Name this key so you can recognize it later.")
      return
    }
    if (keyProfile === "custom" && keyCustomCaps.length === 0) {
      toast.error("Select at least one capability for a custom key.")
      return
    }
    const expiresInDays =
      keyExpiryDays === "never" ? null : Number(keyExpiryDays)

    startTransition(async () => {
      try {
        const token = await createMcpToken({
          workspaceId: workspace.id,
          name,
          purpose: keyPurpose.trim() || null,
          profileKey: keyProfile,
          ...(keyProfile === "custom" ? { capabilityKeys: keyCustomCaps } : {}),
          expiresInDays,
        })
        await keyQuery.refetch()
        setLatestKey(token.rawSecret)
        setKeyName("")
        setKeyPurpose("")
        setIsCreateKeyOpen(false)
        toast.success("Scoped agent key created. Store it somewhere safe now.")
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : "Could not generate a key."
        )
      }
    })
  }

  function handleRotateToken() {
    if (!tokenToRotate) return
    const expiresInDays =
      rotateExpiryDays === "never" ? null : Number(rotateExpiryDays)
    startTransition(async () => {
      try {
        const replacement = await rotateMcpToken({
          workspaceId: workspace.id,
          tokenId: tokenToRotate.id,
          expiresInDays,
        })
        await keyQuery.refetch()
        setLatestKey(replacement.rawSecret)
        setTokenToRotate(null)
        setRotateExpiryDays("90")
        toast.success("Key rotated. Update your client with the new secret.")
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : "Could not rotate the key."
        )
      }
    })
  }

  function handleRevokeToken() {
    if (!tokenToRevoke) return

    startTransition(async () => {
      try {
        await revokeMcpToken({
          workspaceId: workspace.id,
          tokenId: tokenToRevoke.id,
        })
        setTokens((current) =>
          current.filter((token) => token.id !== tokenToRevoke.id)
        )
        setTokenToRevoke(null)
        toast.success("Agent key revoked.")
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : "Could not revoke the key."
        )
      }
    })
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) actions.close()
      }}
    >
      <SettingsDialogContent finalFocus={finalFocus}>
        <SettingsNavigation
          groups={navCategories}
          active={sidebarActive}
          user={user}
          workspaceName={workspace.name}
          onChange={openCategory}
        />

        <div className="unified-settings-main relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <SettingsHeader
            title={mobileTitle}
            desktopTitle={desktopTitle}
            isRoot={destination.kind === "root"}
            hasNestedBack={hasNestedBack}
            trail={trail}
            onBack={actions.back}
            onClose={actions.close}
          />

          <SettingsPanel
            ref={panelRef}
            hasDesktopFooter={Boolean(activeDraft?.dirty || activeDraft?.pending)}
          >
            <div ref={contentRef}>
              {activeDraft?.dirty && activeDraft.problem ? (
                <p
                  role="status"
                  className="mb-4 rounded-xl border border-border bg-muted/50 px-3 py-2 text-sm"
                >
                  {activeDraft.problem}
                </p>
              ) : null}

              {destination.kind === "root" ? (
                <div className="unified-settings-index space-y-5">
                  <div className="flex min-w-0 items-center gap-3">
                    <Avatar className="size-12">
                      {user?.avatarUrl ? (
                        <AvatarImage src={user.avatarUrl} alt="" />
                      ) : null}
                      <AvatarFallback>{user?.initials ?? "CA"}</AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                      <p className="font-heading text-lg leading-tight font-semibold wrap-anywhere">
                        {user?.name ?? "Account"}
                      </p>
                      <p className="text-sm wrap-anywhere text-muted-foreground">
                        {user?.email}
                      </p>
                      <p className="text-xs wrap-anywhere text-muted-foreground">
                        {workspace.name}
                      </p>
                    </div>
                  </div>
                  {navCategories.map((group) => (
                    <section className="space-y-1.5" key={group.group}>
                      <h2 className="px-1 text-xs font-semibold text-muted-foreground">
                        {group.group}
                      </h2>
                      <div className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-muted/20">
                        {group.items.map((item) => (
                          <SettingsRow
                            key={item.key}
                            label={item.label}
                            icon={item.icon}
                            onClick={() => openCategory(item.key)}
                          />
                        ))}
                      </div>
                    </section>
                  ))}
                </div>
              ) : null}

              {isLearning && !isLoading && !settingsUnavailable ? (
                <SettingsLearning
                  destination={destination}
                  workspaceSlug={workspace.slug}
                  navigate={handleLearningNavigate}
                  onTitle={setLearningTitle}
                  onContextMeta={setLearningMeta}
                  onDraft={handleDraft}
                  onSaved={handleSaved}
                  onSaveFailure={handleSaveFailure}
                  viewerKey={user?.email ?? ""}
                />
              ) : null}

              {isLearning && isLoading ? (
                <p role="status">Loading workspace settings…</p>
              ) : null}

              {settingsUnavailable && activeSection !== "developer" ? (
                <Alert className="mb-5">
                  <AlertTitle>Could not load settings</AlertTitle>
                  <AlertDescription>
                    Your saved settings are unavailable right now. Try loading
                    them again.
                    <Button
                      variant="outline"
                      className="mt-3 min-h-11 self-start"
                      disabled={isLoading}
                      onClick={onReload}
                    >
                      Retry
                    </Button>
                  </AlertDescription>
                </Alert>
              ) : null}

              {activeSection === "profile" || destination.kind === "root" ? (
                <div
                  className={cn(
                    "space-y-5",
                    destination.kind === "root" && "unified-settings-desktop"
                  )}
                >
                  <p className="text-sm text-muted-foreground">
                    Your identity across Character Arc workspaces.
                  </p>

                  <div className="flex items-center gap-4 rounded-2xl border border-border/60 bg-muted/20 p-5">
                    <Avatar
                      size="lg"
                      className="size-14 border border-border/60"
                    >
                      {user?.avatarUrl ? (
                        <AvatarImage src={user.avatarUrl} alt="" />
                      ) : null}
                      <AvatarFallback className="bg-primary/10 text-base font-semibold text-primary">
                        {user?.initials || "CA"}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-foreground">
                        {user?.name || "Character Arc User"}
                      </p>
                      <p className="mt-0.5 truncate text-xs text-muted-foreground">
                        {user?.email || "No email"}
                      </p>
                      <span className="mt-2 inline-flex items-center rounded-full bg-primary/10 px-2.5 py-0.5 text-[10px] font-medium text-primary">
                        Verified Profile
                      </span>
                    </div>
                  </div>

                  <div className="divide-y divide-border/40 overflow-hidden rounded-2xl border border-border/60 bg-muted/20 text-sm">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 p-4">
                      <span className="font-medium text-foreground">
                        Display Name
                      </span>
                      <span className="font-mono text-xs text-muted-foreground">
                        {user?.name || "Not set"}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 p-4">
                      <span className="font-medium text-foreground">
                        Email Address
                      </span>
                      <span className="font-mono text-xs text-muted-foreground">
                        {user?.email || "Not set"}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 p-4">
                      <span className="font-medium text-foreground">
                        Workspace Role
                      </span>
                      <span className="rounded-full border border-border/50 bg-muted px-2.5 py-1 text-xs font-medium capitalize">
                        {workspace.kind.toLowerCase()} member
                      </span>
                    </div>
                  </div>
                </div>
              ) : null}

              {activeSection === "appearance" ? (
                <div className="space-y-5">
                  <p className="text-sm text-muted-foreground">
                    Choose how Character Arc looks on this device.
                  </p>

                  <div className="grid grid-cols-3 gap-3">
                    <button
                      type="button"
                      onClick={() => setTheme("light")}
                      className={cn(
                        "flex flex-col items-center gap-2.5 rounded-2xl border p-4 text-center transition-all",
                        theme === "light"
                          ? "border-primary bg-primary/5 shadow-xs ring-2 ring-primary/20"
                          : "border-border/60 bg-muted/20 text-muted-foreground hover:bg-muted/40"
                      )}
                    >
                      <div className="flex size-10 items-center justify-center rounded-xl bg-amber-500/10 text-amber-500">
                        <SunIcon className="size-5" />
                      </div>
                      <div>
                        <p className="text-xs font-semibold text-foreground">
                          Light
                        </p>
                        <p className="text-[10px] text-muted-foreground">
                          Clean &amp; crisp
                        </p>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setTheme("dark")}
                      className={cn(
                        "flex flex-col items-center gap-2.5 rounded-2xl border p-4 text-center transition-all",
                        theme === "dark"
                          ? "border-primary bg-primary/5 shadow-xs ring-2 ring-primary/20"
                          : "border-border/60 bg-muted/20 text-muted-foreground hover:bg-muted/40"
                      )}
                    >
                      <div className="flex size-10 items-center justify-center rounded-xl bg-purple-500/10 text-purple-400">
                        <MoonIcon className="size-5" />
                      </div>
                      <div>
                        <p className="text-xs font-semibold text-foreground">
                          Dark
                        </p>
                        <p className="text-[10px] text-muted-foreground">
                          Easy on eyes
                        </p>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setTheme("system")}
                      className={cn(
                        "flex flex-col items-center gap-2.5 rounded-2xl border p-4 text-center transition-all",
                        theme === "system"
                          ? "border-primary bg-primary/5 shadow-xs ring-2 ring-primary/20"
                          : "border-border/60 bg-muted/20 text-muted-foreground hover:bg-muted/40"
                      )}
                    >
                      <div className="flex size-10 items-center justify-center rounded-xl bg-blue-500/10 text-blue-400">
                        <LaptopIcon className="size-5" />
                      </div>
                      <div>
                        <p className="text-xs font-semibold text-foreground">
                          System
                        </p>
                        <p className="text-[10px] text-muted-foreground">
                          Match OS theme
                        </p>
                      </div>
                    </button>
                  </div>

                  <div className="rounded-2xl border border-border/60 bg-muted/20 p-4 text-xs text-muted-foreground">
                    Character Arc saves your appearance setting locally on this
                    browser.
                  </div>
                </div>
              ) : null}

              {activeSection === "workspace" ? (
                <div className="space-y-5">
                  <p className="text-sm text-muted-foreground">
                    Information identifying this workspace.
                  </p>

                  <div className="divide-y divide-border/40 overflow-hidden rounded-2xl border border-border/60 bg-muted/20 text-sm">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 p-4">
                      <span className="font-medium text-foreground">Name</span>
                      <span className="min-w-0 font-semibold wrap-anywhere text-foreground">
                        {workspace.name}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 p-4">
                      <span className="font-medium text-foreground">Slug</span>
                      <span className="min-w-0 font-mono text-xs wrap-anywhere text-muted-foreground">
                        {workspace.slug}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 p-4">
                      <span className="font-medium text-foreground">
                        Plan Type
                      </span>
                      <span className="rounded-full border border-border/50 bg-muted px-2.5 py-1 text-xs font-medium capitalize">
                        {workspace.kind.toLowerCase()}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 p-4">
                      <span className="font-medium text-foreground">
                        Created On
                      </span>
                      <span
                        className="text-xs text-muted-foreground"
                        suppressHydrationWarning
                      >
                        {workspace.createdAt
                          ? new Date(workspace.createdAt).toLocaleDateString(
                              "en-US",
                              {
                                month: "short",
                                day: "numeric",
                                year: "numeric",
                              }
                            )
                          : "—"}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 rounded-2xl border border-border/60 bg-muted/20 p-4">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-foreground">
                        Workspace ID
                      </p>
                      <p className="mt-0.5 truncate font-mono text-xs text-muted-foreground">
                        {workspace.id}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      className="shrink-0 gap-1.5 rounded-full"
                      onClick={() =>
                        copyToClipboard(workspace.id, "Workspace ID")
                      }
                    >
                      {copiedField === "Workspace ID" ? (
                        <CheckIcon className="size-3.5 text-emerald-500" />
                      ) : (
                        <CopyIcon className="size-3.5" />
                      )}
                      <span>Copy</span>
                    </Button>
                  </div>
                </div>
              ) : null}

              {activeSection === "members" ? (
                <div className="space-y-5">
                  <p className="text-sm text-muted-foreground">
                    Everyone who can collaborate in this workspace.
                  </p>

                  <div className="divide-y divide-border/40 overflow-hidden rounded-2xl border border-border/60 bg-muted/20 text-sm">
                    {peopleQuery.isError ? (
                      <div role="alert" className="space-y-2 p-4">
                        <p>Could not load workspace members.</p>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => void peopleQuery.refetch()}
                        >
                          Retry members
                        </Button>
                      </div>
                    ) : peopleQuery.isPending ? (
                      <p role="status" className="p-4 text-muted-foreground">
                        Loading workspace members…
                      </p>
                    ) : !members.length ? (
                      <p className="p-4 text-muted-foreground">
                        There are no workspace members to show.
                      </p>
                    ) : null}
                    {members.map((member) => (
                      <div
                        key={member.userId}
                        className="flex items-center justify-between gap-3 p-4"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <Avatar className="size-9">
                            {member.avatarUrl ? (
                              <AvatarImage src={member.avatarUrl} alt="" />
                            ) : null}
                            <AvatarFallback className="bg-primary/10 text-xs font-semibold text-primary">
                              {(member.displayName || "U")
                                .charAt(0)
                                .toUpperCase()}
                            </AvatarFallback>
                          </Avatar>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-foreground">
                              {member.displayName || "Workspace Member"}
                            </p>
                            <p
                              className="text-[11px] text-muted-foreground"
                              suppressHydrationWarning
                            >
                              Joined{" "}
                              {new Date(member.joinedAt).toLocaleDateString(
                                "en-US",
                                {
                                  month: "short",
                                  day: "numeric",
                                  year: "numeric",
                                }
                              )}
                            </p>
                          </div>
                        </div>
                        <Badge
                          variant="outline"
                          className="rounded-full font-mono text-xs capitalize"
                        >
                          {member.role.toLowerCase()}
                        </Badge>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              {activeSection === "mcp" ? (
                <AiConnections
                  workspaceId={workspace.id}
                  workspaceName={workspace.name}
                  viewerKey={user?.email ?? ""}
                  endpoint={mcpEndpointUrl}
                  onCopy={copyToClipboard}
                  copied={copiedField === "Connection URL"}
                  onDeveloper={() => openCategory("developer")}
                  active={!isLoading && !settingsUnavailable}
                />
              ) : null}

              {activeSection === "developer" ? (
                <McpSettingsPanel
                  endpoint={mcpEndpointUrl}
                  workspaceId={workspace.id}
                  viewerKey={user?.email ?? ""}
                  canManageKeys={canManageKeys}
                  tokens={tokens}
                  latestKey={latestKey}
                  pending={isPending}
                  loading={isLoading || (sectionReady && keyQuery.isPending)}
                  unavailable={keyQuery.isError || settingsUnavailable}
                  onReload={
                    settingsUnavailable
                      ? onReload
                      : () => void keyQuery.refetch()
                  }
                  onCreate={(trigger) => {
                    confirmationTrigger.current = trigger
                    setIsCreateKeyOpen(true)
                  }}
                  onRotate={(token, trigger) => {
                    confirmationTrigger.current = trigger
                    setRotateExpiryDays("90")
                    setTokenToRotate(token)
                  }}
                  onRevoke={(token, trigger) => {
                    confirmationTrigger.current = trigger
                    setTokenToRevoke(token)
                  }}
                  onCopy={copyToClipboard}
                  onDismissKey={() => setLatestKey(null)}
                />
              ) : null}

              {activeSection === "developer" && catalogItems.length > 0 ? (
                <details className="mt-6 rounded-2xl border border-border p-4">
                  <summary className="cursor-pointer font-medium">
                    Workspace tool inventory
                  </summary>
                  <ul className="mt-2 divide-y divide-border">
                    {catalogItems.map((item) => (
                      <li
                        key={item.key}
                        className="flex flex-wrap justify-between gap-1 py-2"
                      >
                        <span>{item.name}</span>
                        <span className="text-xs text-muted-foreground">
                          {item.actionCount} actions · {item.status}
                        </span>
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </div>
          </SettingsPanel>

          <SettingsFooter draft={activeDraft} onClose={actions.close} />
        </div>
      </SettingsDialogContent>

      <AlertDialog
        open={Boolean(leave)}
        onOpenChange={(next) => {
          if (!next) actions.continueEditing()
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Unsaved changes</AlertDialogTitle>
            <AlertDialogDescription>
              Save your changes or discard this draft before leaving these
              settings.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => actions.continueEditing()}>
              Continue editing
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => actions.discardAndContinue()}
            >
              Discard changes
            </AlertDialogAction>
            <Button
              type="button"
              disabled={!activeDraft?.valid || activeDraft?.pending}
              onClick={() => {
                if (!leave || !activeDraft) return
                const form = document.getElementById(activeDraft.formId)
                if (
                  !(form instanceof HTMLFormElement) ||
                  !form.reportValidity()
                ) {
                  actions.cancelSaveAndContinueValidation()
                  return
                }
                actions.beginSaveAndContinue()
                form.requestSubmit()
              }}
            >
              Save and continue
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Generate API Key Modal */}
      <Dialog open={isCreateKeyOpen} onOpenChange={setIsCreateKeyOpen}>
        <DialogContent
          initialFocus={keyLabelInput}
          finalFocus={confirmationTrigger}
          className="max-h-[90svh] overflow-y-auto rounded-3xl sm:max-w-lg"
        >
          <DialogHeader>
            <DialogTitle>Generate Scoped Agent Key</DialogTitle>
            <DialogDescription>
              Choose a least-privilege profile, purpose, and expiration window.
              New keys never auto-inherit future capabilities.
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={(e) => {
              e.preventDefault()
              handleCreateToken()
            }}
            className="space-y-4 py-2"
          >
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="agent-key-input">Key Label</FieldLabel>
                <Input
                  id="agent-key-input"
                  placeholder="e.g. Cursor Workstation, Question Bank Script"
                  value={keyName}
                  maxLength={80}
                  onChange={(e) => setKeyName(e.target.value)}
                  className="h-10 rounded-xl"
                  ref={keyLabelInput}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="agent-key-purpose">
                  Purpose (optional)
                </FieldLabel>
                <Input
                  id="agent-key-purpose"
                  placeholder={
                    availableKeyProfiles.find((p) => p.key === keyProfile)
                      ?.defaultPurposePlaceholder ??
                    "e.g. Daily syllabus planning and analytics review"
                  }
                  value={keyPurpose}
                  maxLength={200}
                  onChange={(e) => setKeyPurpose(e.target.value)}
                  className="h-10 rounded-xl"
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="agent-key-profile">
                  Capability Profile ({selectedKeyGrants.length} groups ·{" "}
                  {selectedKeyToolCount} tools)
                </FieldLabel>
                <div className="space-y-2">
                  {availableKeyProfiles.map((profile) => (
                    <label
                      key={profile.key}
                      className={cn(
                        "flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 text-xs transition-colors",
                        keyProfile === profile.key
                          ? "border-primary bg-primary/5"
                          : "border-border hover:bg-muted/40"
                      )}
                    >
                      <input
                        type="radio"
                        name="keyProfile"
                        value={profile.key}
                        checked={keyProfile === profile.key}
                        onChange={() => setKeyProfile(profile.key)}
                        className="mt-0.5 accent-primary"
                      />
                      <span className="min-w-0 flex-1 space-y-0.5">
                        <span className="flex flex-wrap items-center gap-2 font-semibold text-foreground">
                          <span>{profile.label}</span>
                          <Badge variant="outline" className="text-[10px]">
                            {profile.toolCount} tools
                          </Badge>
                        </span>
                        <span className="block text-muted-foreground">
                          {profile.summary}
                        </span>
                      </span>
                    </label>
                  ))}
                  <label
                    className={cn(
                      "flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 text-xs transition-colors",
                      keyProfile === "custom"
                        ? "border-primary bg-primary/5"
                        : "border-border hover:bg-muted/40"
                    )}
                  >
                    <input
                      type="radio"
                      name="keyProfile"
                      value="custom"
                      checked={keyProfile === "custom"}
                      onChange={() => setKeyProfile("custom")}
                      className="mt-0.5 accent-primary"
                    />
                    <span className="min-w-0 flex-1 space-y-0.5">
                      <span className="font-semibold text-foreground">
                        Custom Capabilities
                      </span>
                      <span className="block text-muted-foreground">
                        Pick individual Exam Prep and Mock Tests capabilities.
                      </span>
                    </span>
                  </label>
                </div>
              </Field>
              {keyProfile === "custom" ? (
                <div className="max-h-52 space-y-1.5 overflow-y-auto rounded-xl border border-border p-3 text-xs">
                  {availableKeyCapabilities.map((cap) => {
                    const checked = keyCustomCaps.includes(cap.key)
                    return (
                      <label
                        key={cap.key}
                        className="flex cursor-pointer items-start gap-2 rounded-lg p-1.5 hover:bg-muted/40"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setKeyCustomCaps((current) =>
                              current.includes(cap.key)
                                ? current.filter((item) => item !== cap.key)
                                : [...current, cap.key]
                            )
                          }
                          className="mt-0.5 size-4 rounded border-input accent-primary"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="font-medium text-foreground">
                            {cap.title}
                          </span>{" "}
                          <span className="font-mono text-[10px] text-muted-foreground">
                            ({cap.key} · {cap.toolCount} tools)
                          </span>
                        </span>
                      </label>
                    )
                  })}
                </div>
              ) : null}
              <Field>
                <FieldLabel htmlFor="agent-key-expiry">Expiration</FieldLabel>
                <select
                  id="agent-key-expiry"
                  value={keyExpiryDays}
                  onChange={(e) => setKeyExpiryDays(e.target.value)}
                  className="h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"
                >
                  <option value="30">30 days</option>
                  <option value="90">90 days (Recommended)</option>
                  <option value="180">180 days</option>
                  <option value="365">1 year</option>
                  <option value="never">No expiration</option>
                </select>
              </Field>
              {!keyIssuanceAllowed ? (
                <p role="alert" className="text-xs text-destructive">
                  Issuing scoped keys is paused by the deployment runtime floor.
                </p>
              ) : null}
            </FieldGroup>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsCreateKeyOpen(false)}
                className="rounded-full"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={
                  isPending ||
                  !canManageKeys ||
                  !keyIssuanceAllowed ||
                  (keyProfile === "custom" && keyCustomCaps.length === 0)
                }
                className="rounded-full"
              >
                {isPending ? "Generating..." : "Generate Key"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Rotate Key Confirmation */}
      <AlertDialog
        open={Boolean(tokenToRotate)}
        onOpenChange={(next) => {
          if (!next) {
            setTokenToRotate(null)
            setRotateExpiryDays("90")
          }
        }}
      >
        <AlertDialogContent
          finalFocus={confirmationTrigger}
          className="rounded-3xl"
        >
          <AlertDialogHeader>
            <AlertDialogTitle>Rotate Agent Key?</AlertDialogTitle>
            <AlertDialogDescription>
              Rotating &quot;{tokenToRotate?.name}&quot; immediately revokes the
              current secret and issues a replacement secret preserving its
              capabilities.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2 py-1">
            <label
              htmlFor="rotate-key-expiry"
              className="text-xs font-medium text-foreground"
            >
              Replacement expiration
            </label>
            <select
              id="rotate-key-expiry"
              value={rotateExpiryDays}
              onChange={(e) => setRotateExpiryDays(e.target.value)}
              className="h-10 w-full rounded-xl border border-input bg-background px-3 text-sm"
            >
              <option value="30">30 days</option>
              <option value="90">90 days (Recommended)</option>
              <option value="180">180 days</option>
              <option value="365">1 year</option>
              <option value="never">No expiration</option>
            </select>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isPending} className="rounded-full">
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleRotateToken}
              disabled={isPending || !keyIssuanceAllowed}
              className="rounded-full"
            >
              {isPending ? "Rotating..." : "Rotate Key"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Revoke Confirmation */}
      <AlertDialog
        open={Boolean(tokenToRevoke)}
        onOpenChange={(next) => !next && setTokenToRevoke(null)}
      >
        <AlertDialogContent
          finalFocus={confirmationTrigger}
          className="rounded-3xl"
        >
          <AlertDialogHeader>
            <AlertDialogTitle>Revoke Agent Key?</AlertDialogTitle>
            <AlertDialogDescription>
              &quot;{tokenToRevoke?.name}&quot; will be disconnected from
              Character Arc immediately.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isPending} className="rounded-full">
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={handleRevokeToken}
              disabled={isPending}
              className="rounded-full"
            >
              {isPending ? "Revoking..." : "Revoke Key"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Dialog>
  )
}
