import { createHash, timingSafeEqual } from "node:crypto"

export function canInvokeAssessmentWorker(authorization: string | null, secret: string | undefined) {
  if (!secret || secret.length < 32 || !authorization?.startsWith("Bearer ")) return false
  const digest = (text: string) => createHash("sha256").update(text).digest()
  return timingSafeEqual(digest(authorization.slice(7)), digest(secret))
}
