import type { Metadata } from "next"
import { Link2Icon } from "lucide-react"

import { AuthFormSurface } from "@/components/auth/auth-form-surface"
import { SignupFlow } from "@/components/auth/signup-flow"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { safeNextPath } from "@/lib/auth/urls"

export const metadata: Metadata = { title: "Create account" }

type SignUpPageProps = {
  searchParams: Promise<{ error?: string; notice?: string; next?: string }>
}

export default async function SignUpPage({ searchParams }: SignUpPageProps) {
  const params = await searchParams
  const next = safeNextPath(params.next)
  const isOAuthConsentNext = next.startsWith("/integrations/consent")

  return (
    <AuthFormSurface
      eyebrow="New chapter"
      title="Start your Character Arc."
      description="Begin with an email or use Google."
    >
      {isOAuthConsentNext && !params.error && !params.notice ? (
        <Alert className="mb-5 border-brand-cyan-line bg-brand-cyan-soft text-foreground">
          <Link2Icon className="text-brand-cyan-ink" aria-hidden="true" />
          <AlertTitle className="text-brand-cyan-ink">
            AI assistant connection waiting
          </AlertTitle>
          <AlertDescription>
            Create your account to return to the authorization prompt.
          </AlertDescription>
        </Alert>
      ) : null}
      <SignupFlow
        next={next}
        initialError={params.error}
        initialNotice={params.notice}
      />
    </AuthFormSurface>
  )
}
