export function localAuthCookieOptions(
  secure = process.env.NEXT_PUBLIC_SITE_URL?.startsWith("https:") ?? false
) {
  if (
    process.env.NODE_ENV !== "development" ||
    process.env.NEXT_PUBLIC_CHARACTER_ARC_LOCAL_AUTH !== "1"
  )
    return undefined
  return {
    name: "sb-127-auth-token",
    secure,
  }
}
