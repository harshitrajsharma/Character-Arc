import type { Metadata } from "next"
import { ConsentErrorView } from "@/components/integrations/consent-error-view"
import { ConsentFlow } from "@/components/integrations/consent-flow"
import { ConsentShell } from "@/components/integrations/consent-shell"
import { getMcpOAuthConsent } from "@/lib/mcp/oauth/connection-actions"

export const metadata: Metadata = {
  title: "Authorize AI connection",
}

export const dynamic = "force-dynamic"

export default async function ConsentPage({
  searchParams,
}: {
  searchParams: Promise<{ authorization_id?: string | string[] }>
}) {
  const { authorization_id: authorizationId } = await searchParams
  const result = await getMcpOAuthConsent(authorizationId)

  return (
    <ConsentShell>
      {result.status === "ready" ? (
        <ConsentFlow consent={result.consent} />
      ) : (
        <ConsentErrorView
          error={result.error}
          authorizationId={authorizationId}
        />
      )}
    </ConsentShell>
  )
}
