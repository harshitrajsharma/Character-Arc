// @ts-expect-error Bun supplies this module in test runs.
import { describe, expect, mock, test } from "bun:test"
import * as React from "react"
import { renderToStaticMarkup } from "react-dom/server"

let currentPathname = "/workspace/demo-ws"

mock.module("server-only", () => ({}))
mock.module("next/link", () => ({
  useLinkStatus: () => ({ pending: false }),
  default: ({
    href,
    children,
    prefetch: _prefetch,
    onNavigate: _onNavigate,
    ...props
  }: {
    href: string
    children?: React.ReactNode
    prefetch?: boolean
    onNavigate?: () => void
  } & Record<string, unknown>) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}))
mock.module("next/navigation", () => ({
  usePathname: () => currentPathname,
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
  redirect: () => {
    throw new Error("REDIRECT")
  },
  notFound: () => {
    throw new Error("NOT_FOUND")
  },
}))
mock.module("next-themes", () => ({
  useTheme: () => ({ theme: "dark", resolvedTheme: "dark", setTheme: () => {} }),
}))
mock.module("@/components/settings/settings-provider", () => ({
  useSettings: () => ({ openSettings: () => {} }),
}))
mock.module("@/components/navigation/breadcrumb-context", () => ({
  useBreadcrumb: () => null,
  useBreadcrumbIntent: () => ({ begin: () => 1, finish: () => {} }),
}))
mock.module("@/lib/auth/actions", () => ({
  signOut: async () => {},
}))

const { MobileBottomBar, isFocusedMobileEditorRoute } = await import(
  "@/components/navigation/mobile-bottom-bar"
)
const { Navbar } = await import("@/components/navigation/navbar")
const { OverlayBody } = await import("@/components/ui/overlay-viewport")

const memberships = [
  {
    id: "ws-1",
    slug: "demo-ws",
    name: "Demo Workspace",
    kind: "PERSONAL" as const,
    role: "OWNER" as const,
    installations: [
      {
        id: "inst-1",
        toolDefinition: {
          key: "core.exam-prep",
          name: "Exam Prep",
          icon: "book",
        },
      },
      {
        id: "inst-2",
        toolDefinition: {
          key: "core.mock-tests",
          name: "Assessments",
          icon: "file-check",
        },
      },
    ],
  },
] as unknown as React.ComponentProps<typeof MobileBottomBar>["memberships"]

const user = {
  name: "Ada Lovelace",
  email: "ada@example.com",
  initials: "AL",
}

describe("MobileBottomBar Option B, Navbar bell hiding, and OverlayBody overflow", () => {
  test("isFocusedMobileEditorRoute matches new and edit assessment routes only", () => {
    expect(isFocusedMobileEditorRoute("/workspace/demo-ws/assessments/new")).toBe(
      true
    )
    expect(
      isFocusedMobileEditorRoute("/workspace/demo-ws/assessments/new/")
    ).toBe(true)
    expect(
      isFocusedMobileEditorRoute("/workspace/demo-ws/assessments/abc-123/edit")
    ).toBe(true)
    expect(
      isFocusedMobileEditorRoute("/workspace/demo-ws/assessments/abc-123/edit/")
    ).toBe(true)

    expect(isFocusedMobileEditorRoute("/workspace/demo-ws/assessments")).toBe(
      false
    )
    expect(
      isFocusedMobileEditorRoute("/workspace/demo-ws/assessments/questions/new")
    ).toBe(false)
    expect(
      isFocusedMobileEditorRoute("/workspace/demo-ws/assessments/abc-123")
    ).toBe(false)
    expect(isFocusedMobileEditorRoute("/workspace/demo-ws/exam-prep")).toBe(
      false
    )
  })

  test("renders split dock pill with concise labels, sliding indicator, and detached Search FAB", () => {
    currentPathname = "/workspace/demo-ws/exam-prep"
    const html = renderToStaticMarkup(
      <MobileBottomBar user={user} memberships={memberships} />
    )

    expect(html).toContain("data-mobile-nav-root")
    expect(html).toContain('aria-label="Mobile Navigation"')
    expect(html).toContain('aria-label="Open quick search"')
    expect(html).toContain("size-14 shrink-0 cursor-pointer items-center justify-center rounded-full")
    expect(html).toContain(">Home</span>")
    expect(html).toContain(">Exams</span>")
    expect(html).toContain(">Tests</span>")
    expect(html).toContain(">Menu</span>")
    expect(html).toContain("overflow-hidden")
    expect(html).toContain("truncate text-[11px] leading-none whitespace-nowrap")
    expect(html).toContain("data-mobile-nav-indicator")
    expect(html).toContain("width:25%")
    expect(html).toContain("translateX(100%)")
    expect(html).toContain("motion-reduce:transition-none")

    // On /tools, activeTabIndex is -1 so indicator is omitted.
    currentPathname = "/tools"
    const toolsHtml = renderToStaticMarkup(
      <MobileBottomBar user={user} memberships={memberships} />
    )
    expect(toolsHtml).not.toContain("data-mobile-nav-indicator")

    // On focused editor routes, MobileBottomBar hides completely so :has(.mobile-nav-glass) is false.
    currentPathname = "/workspace/demo-ws/assessments/new"
    expect(
      renderToStaticMarkup(
        <MobileBottomBar user={user} memberships={memberships} />
      )
    ).toBe("")
    currentPathname = "/workspace/demo-ws/assessments/paper-1/edit"
    expect(
      renderToStaticMarkup(
        <MobileBottomBar user={user} memberships={memberships} />
      )
    ).toBe("")
  })

  test("Navbar hides notification bell while preserving search, clock, account menu, and DayPulse", () => {
    currentPathname = "/workspace/demo-ws"
    const html = renderToStaticMarkup(
      <Navbar user={user} memberships={memberships} />
    )
    expect(html).toContain('aria-label="Search Character Arc (Cmd+K)"')
    expect(html).toContain('aria-label="Current day progress"')
    expect(html).not.toContain('aria-label="Notifications"')
  })

  test("OverlayBody prevents horizontal overflow while keeping vertical scroll", () => {
    const html = renderToStaticMarkup(<OverlayBody>Content</OverlayBody>)
    expect(html).toContain("overflow-x-hidden")
    expect(html).toContain("overflow-y-auto")
    expect(html).toContain("min-w-0")
  })
})
