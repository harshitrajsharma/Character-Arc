"use server"

import { z } from "zod"
import { prisma } from "@/lib/prisma"
import { getWorkspaceIdentity } from "@/lib/workspaces/workspace-access"
import { getStudyTimelineData } from "../study-timeline"
import type { StudyTimelineMonthData } from "../study-timeline-model"

const monthSchema = z.object({
  workspaceSlug: z.string().trim().min(1).max(160),
  year: z.number().int().min(2020).max(2100),
  month: z.number().int().min(1).max(12),
})

export async function getStudyTimelineMonthAction(
  input: z.input<typeof monthSchema>
): Promise<StudyTimelineMonthData> {
  const parsed = monthSchema.parse(input)
  const workspace = await getWorkspaceIdentity(parsed.workspaceSlug)

  return getStudyTimelineData(prisma, {
    workspaceId: workspace.id,
    workspaceSlug: workspace.slug,
    userId: workspace.userId,
    timeZone: workspace.timezone,
    year: parsed.year,
    month: parsed.month,
  })
}
