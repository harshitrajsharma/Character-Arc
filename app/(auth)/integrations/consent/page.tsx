import { notFound } from "next/navigation"
import { Button } from "@/components/ui/button"
import {
  decideMcpOAuthConsent,
  getMcpOAuthConsent,
} from "@/lib/mcp/oauth/connection-actions"

const scopeLabels = new Map([
  ["openid", "Confirm who is signing in"],
  ["profile", "Read the account profile"],
  ["email", "Read the account email address"],
  ["offline_access", "Keep access between sessions until you revoke it"],
])

export const dynamic = "force-dynamic"

export default async function ConsentPage({
  searchParams,
}: {
  searchParams: Promise<{ authorization_id?: string }>
}) {
  const { authorization_id: id } = await searchParams
  if (!id) notFound()
  const consent = await getMcpOAuthConsent(id)
  const canWrite = consent.memberships.some(({ role }) => role !== "VIEWER")
  return (
    <div className="min-w-0 space-y-5 rounded-2xl border border-border bg-card p-4 sm:p-6">
      <div className="space-y-2">
        <h1 className="font-heading text-2xl font-semibold">
          Connect an AI application
        </h1>
        <p className="text-sm wrap-anywhere text-muted-foreground">
          <strong className="text-foreground">{consent.clientName}</strong>{" "}
          requests access to Character Arc.
        </p>
        {consent.accountEmail && (
          <p className="text-sm wrap-anywhere text-muted-foreground">
            Signed in as <strong>{consent.accountEmail}</strong>
          </p>
        )}
        <p className="text-xs wrap-anywhere text-muted-foreground">
          Return address <span className="font-mono">{consent.origin}</span>
        </p>
      </div>
      {consent.requestedScopes.length > 0 && (
        <details className="rounded-xl border border-border p-3 text-sm">
          <summary className="cursor-pointer font-medium">
            Account permissions requested
          </summary>
          <ul className="mt-2 list-disc space-y-1 pl-4 text-muted-foreground">
            {consent.requestedScopes.map((scope) => (
              <li key={scope} className="wrap-anywhere">
                {scopeLabels.get(scope) ?? scope}
              </li>
            ))}
          </ul>
        </details>
      )}
      <form action={decideMcpOAuthConsent.bind(null, id)} className="space-y-4">
        <label className="block space-y-1 text-sm font-medium">
          <span>Workspace</span>
          <select
            className="block min-h-11 w-full rounded-md border border-input bg-background px-3 text-sm"
            name="workspace"
            required
            defaultValue={consent.memberships[0]?.workspace.id ?? ""}
          >
            {consent.memberships.map(({ workspace, role }) => (
              <option key={workspace.id} value={workspace.id}>
                {workspace.name}
                {role === "VIEWER" ? " (read only)" : ""}
              </option>
            ))}
          </select>
        </label>
        <fieldset className="space-y-2 text-sm">
          <legend className="mb-2 font-medium">Learning permissions</legend>
          <label className="flex items-start gap-2">
            <input type="radio" name="mode" value="read" defaultChecked /> Read
            visible Exam Prep and Assessment data
          </label>
          {canWrite ? (
            <label className="flex items-start gap-2">
              <input type="radio" name="mode" value="write" /> Read data, create
              plans, record progress and take assessments
            </label>
          ) : null}
        </fieldset>
        <p className="text-sm text-muted-foreground">
          You can revoke this connection from AI Connections in Settings.
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <Button
            type="submit"
            variant="outline"
            name="decision"
            value="deny"
            formNoValidate
          >
            Deny
          </Button>
          <Button
            type="submit"
            name="decision"
            value="approve"
            disabled={!consent.memberships.length}
          >
            Allow access
          </Button>
        </div>
      </form>
    </div>
  )
}
