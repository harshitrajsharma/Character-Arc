import standardWebhooks from "standardwebhooks"
import { z } from "zod"

export const MAX_TOKEN_HOOK_BODY_BYTES = 32_768
const requestSchema = z.object({
  user_id: z.uuid(),
  claims: z.looseObject({
    sub: z.uuid(),
    client_id: z.union([z.uuid(), z.literal(""), z.null()]).optional(),
  }),
})

export function verifyTokenHookRequest(
  body: Uint8Array,
  headers: Headers,
  secret: string
) {
  try {
    const hook = new standardWebhooks.Webhook(secret.replace(/^v1,/, ""))
    const event = requestSchema.safeParse(
      hook.verify(body, Object.fromEntries(headers))
    )
    if (event.success && event.data.user_id === event.data.claims.sub)
      return event.data
  } catch {
    // Signature, timestamp and format errors never include the signed payload.
  }
  return null
}
