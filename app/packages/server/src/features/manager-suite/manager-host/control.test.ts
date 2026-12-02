import { describe, expect, it, vi } from "vitest";
import { prepareManagerPrompt, type ManagerHostControl } from "./control.js";

describe("Manager semantic prompt admission", () => {
  const input = { agentId: "chat", messageId: "message", hasManagerRole: false };
  const context = { localOwner: true, assertCurrent: () => {} };
  it("requires an actual supported host for semantic Manager intent", async () => {
    await expect(
      prepareManagerPrompt(undefined, { ...input, taskMode: "manager" }, context),
    ).rejects.toThrow("MANAGER_UNAVAILABLE");
    expect(await prepareManagerPrompt(undefined, input, context)).toBeUndefined();
  });
  it("keeps current role for untyped human input and admits explicit mode exit", async () => {
    const guard = vi.fn();
    const prepareTurn = vi.fn().mockResolvedValue({ assertCurrent: guard });
    const host = { prepareTurn } as unknown as ManagerHostControl;
    await prepareManagerPrompt(host, { ...input, hasManagerRole: true }, context);
    expect(prepareTurn).toHaveBeenLastCalledWith("chat", "message", true, context);
    await prepareManagerPrompt(
      host,
      { ...input, hasManagerRole: true, taskMode: "agent" },
      context,
    );
    expect(prepareTurn).toHaveBeenLastCalledWith("chat", "message", false, context);
    expect(guard).toHaveBeenCalledTimes(2);
  });
  it("does not infer permission or role from ordinary input and rechecks admission", async () => {
    const prepareTurn = vi.fn().mockResolvedValue({
      assertCurrent: () => {
        throw new Error("revoked");
      },
    });
    const host = { prepareTurn } as unknown as ManagerHostControl;
    expect(
      await prepareManagerPrompt(host, { ...input, taskMode: "plan" }, context),
    ).toBeUndefined();
    expect(prepareTurn).not.toHaveBeenCalled();
    await expect(
      prepareManagerPrompt(host, { ...input, taskMode: "manager" }, context),
    ).rejects.toThrow("revoked");
  });
});
