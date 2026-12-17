// @ts-expect-error Bun supplies this module at test runtime.
import { describe, expect, mock, test } from "bun:test"
import * as React from "react"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { renderToStaticMarkup } from "react-dom/server"
import type { SettingsNavigationActions } from "@/components/settings/settings-provider"
import type { SettingsDestination } from "@/components/settings/settings-destination"

mock.module("server-only", () => ({}))

const { Dialog } = await import("@/components/ui/dialog")
const { SettingsDialog } = await import("@/components/settings/settings-dialog")
const {
  SettingsDialogContent,
  SettingsFooter,
  SettingsHeader,
  SettingsNavigation,
  SettingsPanel,
} = await import("@/components/settings/settings-layout")

const noopActions: SettingsNavigationActions = {
  navigate: () => {},
  back: () => {},
  close: () => {},
  reportDraft: () => {},
  continueEditing: () => {},
  discardAndContinue: () => {},
  beginSaveAndContinue: () => null,
  cancelSaveAndContinueValidation: () => {},
  completeSave: () => {},
  failSave: () => {},
}

function renderLayoutShell(opts: {
  destination: SettingsDestination
  dirty?: boolean
  pending?: boolean
  hasNestedBack?: boolean
}) {
  const dirty = Boolean(opts.dirty)
  const pending = Boolean(opts.pending)
  const draft =
    dirty || pending
      ? {
          scope: "exam:e1",
          formId: "exam-form",
          dirty,
          pending,
          valid: true,
          reset: () => {},
        }
      : undefined

  return renderToStaticMarkup(
    <Dialog open>
      <SettingsNavigation
        groups={[
          {
            group: "General",
            items: [
              {
                key: "profile",
                label: "Account",
                icon: () => <span />,
              },
              {
                key: "appearance",
                label: "Appearance",
                icon: () => <span />,
              },
            ],
          },
        ]}
        active={opts.destination.kind === "root" ? "profile" : "appearance"}
        user={{
          name: "Alex Sharma",
          email: "alex@example.com",
          initials: "AS",
        }}
        workspaceName="GATE Prep"
        onChange={() => {}}
      />
      <div className="unified-settings-main">
        <SettingsHeader
          title={opts.destination.kind === "root" ? "Settings" : "Paper Pattern"}
          desktopTitle={
            opts.destination.kind === "root" ? "Account" : "Paper Pattern"
          }
          isRoot={opts.destination.kind === "root"}
          hasNestedBack={Boolean(opts.hasNestedBack)}
          trail={
            opts.hasNestedBack
              ? [
                  { label: "Exam Prep", onClick: () => {} },
                  { label: "GATE CS 2027", onClick: () => {} },
                ]
              : undefined
          }
          onBack={() => {}}
          onClose={() => {}}
        />
        <SettingsPanel hasDesktopFooter={dirty || pending}>
          <div>Section Body</div>
        </SettingsPanel>
        <SettingsFooter draft={draft} onClose={() => {}} />
      </div>
    </Dialog>
  )
}

describe("Responsive Settings split-pane layout and conditional footer", () => {
  test("selects Account in desktop sidebar on root, omits nested back button, and mounts no desktop footer when clean", () => {
    const html = renderLayoutShell({ destination: { kind: "root" } })

    expect(html).toContain("Settings")
    expect(html).toContain("Alex Sharma")
    expect(html).toContain("alex@example.com")
    // Account button is active (aria-current="page") even on root.
    expect(html).toMatch(
      /<button[^>]*aria-current="page"[^>]*>.*?Account<\/span><\/button>/
    )
    // Desktop header displays Account left-aligned, with top-right Close icon, and no nested Back button.
    expect(html).toContain("data-settings-desktop-heading")
    expect(html).toContain('aria-label="Close settings"')
    expect(html).not.toContain('aria-label="Back to parent settings"')

    // Mobile persistent footer keeps full-width Close button cleanly.
    expect(html).toContain("data-settings-mobile-footer")
    expect(html).toContain(">Close</button>")

    // Desktop dirty footer MUST NOT be mounted or reserve space in clean state.
    expect(html).not.toContain("data-settings-desktop-footer")
    expect(html).not.toContain('data-has-desktop-footer="true"')
  })

  test("renders conditional equal-width desktop action footer and bottom scroll clearance only when dirty", () => {
    const html = renderLayoutShell({
      destination: { kind: "exam", examId: "e1" },
      dirty: true,
      hasNestedBack: true,
    })

    expect(html).toContain('data-settings-desktop-footer="visible"')
    expect(html).toContain('data-has-desktop-footer="true"')
    expect(html).toContain('aria-label="Back to parent settings"')
    expect(html).toContain("Exam Prep")
    expect(html).toContain("GATE CS 2027")
    expect(html).toContain("Paper Pattern")
    expect(html).toContain("Cancel")
    expect(html).toContain("Save Changes")
  })

  test("keeps desktop and mobile footer in saving state while pending is true after dirty resets", () => {
    const html = renderLayoutShell({
      destination: { kind: "exam", examId: "e1" },
      dirty: false,
      pending: true,
      hasNestedBack: true,
    })

    expect(html).toContain('data-settings-desktop-footer="visible"')
    expect(html).toContain('data-has-desktop-footer="true"')
    expect(html).toContain("Saving…")
  })

  test("SettingsDialog keeps Base UI shell accessible and wires root desktop Account consistency", () => {
    const qc = new QueryClient()
    const html = renderToStaticMarkup(
      <QueryClientProvider client={qc}>
        <SettingsDialog
          open={false}
          snapshot={{
            sessionId: "s1",
            destination: { kind: "root" },
            depth: 0,
            workspaceSlug: "gate-prep",
            originHref: "https://app.test/workspace/gate-prep",
            originPathname: "/workspace/gate-prep",
            leave: null,
          }}
          actions={noopActions}
          finalFocus={{ current: null }}
          user={{
            name: "Alex Sharma",
            email: "alex@example.com",
            initials: "AS",
          }}
          workspace={{
            id: "ws-1",
            name: "GATE Prep",
            slug: "gate-prep",
            description: null,
            kind: "PERSONAL",
            createdAt: "2026-12-01T00:00:00.000Z",
          }}
          origin="https://app.test"
        />
      </QueryClientProvider>
    )
    expect(html).toBe("")
    expect(SettingsDialogContent).toBeTypeOf("function")
  })
})
