import { readRuntimeBudget } from "@/lib/config/runtime-budget"
import {
  getAssessmentWorkerMetrics,
  runBoundedAssessmentWorker,
} from "@/lib/tools/mock-tests/bounded-worker"
import { canInvokeAssessmentWorker } from "@/lib/tools/mock-tests/worker-auth"

export const runtime = "nodejs"
export const maxDuration = 60

async function handle(request: Request, operation: () => Promise<unknown>) {
  const headers = { "Cache-Control": "private, no-store" }
  if (!canInvokeAssessmentWorker(request.headers.get("authorization"), process.env.ASSESSMENT_WORKER_SECRET))
    return new Response(null, { status: 404, headers })
  try {
    return Response.json(await operation(), { headers })
  } catch (error) {
    console.error(JSON.stringify({ worker: "assessment", error: error instanceof Error ? error.name : "Error" }))
    return Response.json({ error: "Assessment worker failed." }, { status: 503, headers })
  }
}

export function GET(request: Request) {
  return handle(request, getAssessmentWorkerMetrics)
}

export function POST(request: Request) {
  return handle(request, async () => {
    const { gradingConcurrency } = readRuntimeBudget(process.env)
    const result = await runBoundedAssessmentWorker(gradingConcurrency)
    console.info(JSON.stringify({ worker: "assessment", ...result }))
    if (result.failedLanes) throw new Error("Failed assessment worker lanes")
    return result
  })
}
