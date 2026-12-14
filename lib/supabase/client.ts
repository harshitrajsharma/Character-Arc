import { createBrowserClient as createSupabaseBrowserClient } from "@supabase/ssr"
import { localAuthCookieOptions } from "./local-cookie"

export function createBrowserSupabaseClient() {
  if (
    process.env.NODE_ENV === "development" &&
    process.env.NEXT_PUBLIC_CHARACTER_ARC_LOCAL_AUTH === "1" &&
    typeof window !== "undefined"
  ) {
    return createSupabaseBrowserClient(
      `${window.location.origin}/api/local-supabase`,
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
      {
        cookieOptions: localAuthCookieOptions(
          window.location.protocol === "https:"
        ),
      }
    )
  }
  return createSupabaseBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!
  )
}
