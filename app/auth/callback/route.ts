import { NextResponse, type NextRequest } from "next/server"

import { safeNextPath } from "@/lib/auth/urls"
import { createServerSupabaseClient } from "@/lib/supabase/server"

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code")
  const next = safeNextPath(request.nextUrl.searchParams.get("next"))

  const origin = request.nextUrl.origin

  if (code) {
    const supabase = await createServerSupabaseClient()
    const { error } = await supabase.auth.exchangeCodeForSession(code)

    if (!error) {
      return NextResponse.redirect(new URL(next, origin))
    }
  }

  const errorUrl = new URL("/login", origin)
  errorUrl.searchParams.set(
    "error",
    "The sign-in link is invalid or has expired."
  )
  if (next !== "/workspace") {
    errorUrl.searchParams.set("next", next)
  }
  return NextResponse.redirect(errorUrl)
}
