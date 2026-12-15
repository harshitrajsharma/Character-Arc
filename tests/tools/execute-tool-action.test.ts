// @ts-expect-error Bun supplies this module at test runtime
import { describe, expect, test, mock } from "bun:test"

mock.module("server-only", () => ({}))

import type { ExecuteToolActionInput } from "@/lib/tools/execute-tool-action"
import type { ToolExecutionPrincipal } from "@/lib/tools/contracts"

// Mock the DB
mock.module("@/lib/prisma", () => ({
  prisma: {
    toolInstallation: { findUnique: mock(async () => null) },
    mcpConnection: { findFirst: mock(async () => null) },
    mcpToken: { findFirst: mock(async () => null) },
    workspaceMember: {
      findUnique: mock(() => Promise.resolve(null)),
    },
  },
}))

describe("executeToolActionForPrincipal", () => {
  test("rejects execution if input workspaceId does not match principal workspaceId", async () => {
    const { executeToolActionForPrincipal, ToolActionExecutionError } =
      await import("@/lib/tools/execute-tool-action")
    const input: ExecuteToolActionInput = {
      workspaceId: "58a0111e-43d0-4464-83c0-a5132c6bd4f5",
      installationId: "58a0111e-43d0-4464-83c0-a5132c6bd4f5",
      toolKey: "core.goals-paths",
      actionKey: "arc.create",
      idempotencyKey: "test",
      input: {},
    }

    const principal: ToolExecutionPrincipal = {
      actorId: "user-123",
      workspaceId: "58a0111e-43d0-4464-83c0-a5132c6bd4f6", // different
      invocationSource: "web",
    }

    try {
      await executeToolActionForPrincipal(input, principal)
      expect(true).toBe(false) // Should not reach here
    } catch (error: unknown) {
      expect(error).toBeInstanceOf(ToolActionExecutionError)
      if (error instanceof ToolActionExecutionError) {
        expect(error.code).toBe("FORBIDDEN")
        expect(error.message).toBe(
          "The principal workspace does not match the action workspace."
        )
      }
    }
  })

  test("rejects execution if the user is not a member of the workspace", async () => {
    const { executeToolActionForPrincipal, ToolActionExecutionError } =
      await import("@/lib/tools/execute-tool-action")

    const input: ExecuteToolActionInput = {
      workspaceId: "58a0111e-43d0-4464-83c0-a5132c6bd4f5",
      installationId: "58a0111e-43d0-4464-83c0-a5132c6bd4f5",
      toolKey: "core.goals-paths",
      actionKey: "arc.create",
      idempotencyKey: "test",
      input: {},
    }

    const principal: ToolExecutionPrincipal = {
      actorId: "user-123",
      workspaceId: "58a0111e-43d0-4464-83c0-a5132c6bd4f5",
      invocationSource: "web",
    }

    try {
      await executeToolActionForPrincipal(input, principal)
      expect(true).toBe(false)
    } catch (error: unknown) {
      expect(error).toBeInstanceOf(ToolActionExecutionError)
      if (error instanceof ToolActionExecutionError) {
        expect(error.code).toBe("FORBIDDEN")
        expect(error.message).toBe("Workspace access is required.")
      }
    }
  })

  test("rechecks the live membership and OAuth grant even when discovery previously allowed a write", async () => {
    const { prisma } = await import("@/lib/prisma")
    const { getFirstPartyToolManifest } = await import("@/lib/tools/registry")
    const { executeToolActionForPrincipal } =
      await import("@/lib/tools/execute-tool-action")
    const manifest = getFirstPartyToolManifest("core.mock-tests")!
    const workspaceId = "58a0111e-43d0-4464-83c0-a5132c6bd4f5"
    const lookup = mock(async () => ({
      id: workspaceId,
      status: "ACTIVE",
      toolDefinitionId: workspaceId,
      toolReleaseId: workspaceId,
      toolDefinition: { key: manifest.tool.key, enabled: true },
      toolRelease: {
        toolDefinitionId: workspaceId,
        version: manifest.release.version,
        status: "PUBLISHED",
        manifest,
      },
      grants: manifest.defaultGrants,
    }))
    prisma.toolInstallation.findUnique =
      lookup as unknown as typeof prisma.toolInstallation.findUnique
    const input = {
      workspaceId,
      installationId: workspaceId,
      toolKey: manifest.tool.key,
      actionKey: "assessment.create",
      idempotencyKey: "test-write",
      input: {},
    }
    const principal: ToolExecutionPrincipal = {
      workspaceId,
      actorId: workspaceId,
      invocationSource: "mcp",
      credential: { id: workspaceId, source: "oauth" },
      oauthGrantVersion: workspaceId,
    }
    prisma.workspaceMember.findUnique = mock(async () => ({
      role: "VIEWER",
    })) as unknown as typeof prisma.workspaceMember.findUnique
    prisma.mcpConnection.findFirst = mock(async () => ({
      canWrite: true,
    })) as unknown as typeof prisma.mcpConnection.findFirst
    await expect(
      executeToolActionForPrincipal(input, principal)
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
      message: "Workspace write access is required.",
    })

    prisma.workspaceMember.findUnique = mock(async () => ({
      role: "OWNER",
    })) as unknown as typeof prisma.workspaceMember.findUnique
    prisma.mcpConnection.findFirst = mock(async () => ({
      canWrite: false,
    })) as unknown as typeof prisma.mcpConnection.findFirst
    await expect(
      executeToolActionForPrincipal(input, principal)
    ).rejects.toMatchObject({ code: "FORBIDDEN" })
    const revoked = mock(async () => null)
    prisma.mcpConnection.findFirst =
      revoked as unknown as typeof prisma.mcpConnection.findFirst
    await expect(
      executeToolActionForPrincipal(input, principal)
    ).rejects.toMatchObject({ code: "FORBIDDEN" })
    expect(revoked).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          workspaceId,
          grantVersion: workspaceId,
          revokedAt: null,
        }),
      })
    )
  })
})
