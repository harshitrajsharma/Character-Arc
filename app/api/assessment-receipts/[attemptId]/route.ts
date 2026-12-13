import { getVerifiedClaims } from "@/lib/auth/session"
import { getCandidateSubmissionReceipt } from "@/lib/tools/mock-tests/submission-receipt"

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ attemptId: string }> }
) {
  const viewer = await getVerifiedClaims()
  if (!viewer) return new Response(null, { status: 401 })
  const { attemptId } = await params
  const receipt = await getCandidateSubmissionReceipt(attemptId, viewer.sub)
  if (!receipt) return new Response(null, { status: 404 })
  return Response.json(
    { processing: receipt.processing, releaseAt: receipt.releaseAt },
    { headers: { "Cache-Control": "private, no-store" } }
  )
}
