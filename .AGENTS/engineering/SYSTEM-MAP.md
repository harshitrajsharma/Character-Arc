# System map

- Next.js App Router. The authenticated layout owns the shared header, sidebar, settings provider, and mobile navigation. The workspace home reads bounded member-scoped tool data.
- Supabase Auth verifies users. Prisma repositories and server actions enforce workspace membership and installation access. The proxy refreshes browser credentials.
- `/api/mcp` uses bearer authentication and an existing canonical tool execution layer. The tool registry defines permissions and schemas.
- The [Cloud fixture](../../scripts/cloud-fixture/README.md) runs locally on ports 3200, 55421, and 55432. Hosted PostgreSQL has no native route from this runtime.
