import type { Prisma } from "@/generated/prisma/client"

export const sharedPaperWhere = {
  status: "PUBLISHED",
  block: { status: "ACTIVE", archivedAt: null },
  workspace: { archivedAt: null },
  OR: [
    { blueprint: { path: ["visibility"], equals: "public" } },
    { blueprint: { path: ["visibility"], equals: "unlisted" } },
  ],
} satisfies Prisma.AssessmentWhereInput

export const sharedPaperAgentBlockWhere = {
  allowAgentAccess: true,
  status: "ACTIVE",
  archivedAt: null,
  originToolInstallation: {
    status: "ACTIVE",
    toolDefinition: { key: "core.mock-tests", enabled: true },
  },
} satisfies Prisma.BlockWhereInput
