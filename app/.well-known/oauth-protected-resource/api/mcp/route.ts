import { getMcpProtectedResourceMetadata } from "@/lib/mcp/oauth/config"

export const dynamic = "force-dynamic"

export function GET() {
  const metadata = getMcpProtectedResourceMetadata()
  return metadata
    ? Response.json(metadata, {
        headers: {
          "Cache-Control": "public, max-age=60",
          "Access-Control-Allow-Origin": "*",
        },
      })
    : new Response(null, {
        status: 404,
        headers: { "Cache-Control": "no-store" },
      })
}
