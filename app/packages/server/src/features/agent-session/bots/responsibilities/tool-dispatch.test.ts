import { expect, test, vi } from "vitest";
import { assertBotsResponsibilityToolDispatch } from "./tool-dispatch.js";
import type { BotsResponsibilitiesService } from "./service.js";
import type { BotsResponsibilityWakeContext } from "./contracts.js";

function fixture(active: boolean) {
  const context = {
    authorize: vi.fn(async () => true),
    assertCurrent: vi.fn(),
  } as unknown as BotsResponsibilityWakeContext;
  const monitorContext = vi.fn(async () => (active ? context : null));
  const service = { monitorContext } as Pick<BotsResponsibilitiesService, "monitorContext">;
  const handler = vi.fn();
  return {
    service,
    context,
    monitorContext,
    handler,
    async dispatch(name: string, input?: unknown) {
      await assertBotsResponsibilityToolDispatch(service, "canonical-agent", name, input);
      handler(input);
    },
  };
}
test.each([
  "create_heartbeat",
  "schedule_message",
  "create_schedule",
  "update_schedule",
  "resume_schedule",
  "run_schedule_once",
  "create_agent",
  "create_bot",
  "create_agents",
  "queue_agent_tasks",
  "cross_host_agent",
  "send_agent_prompt",
  "update_agent",
  "set_agent_mode",
  "respond_to_permission",
  "create_goal",
  "update_goal",
  "set_goal",
  "create_bot_responsibility",
  "delete_heartbeat",
  "cancel_agent",
  "create_workspace",
])("an active wake cannot dispatch %s outside its frozen budget", async (name) => {
  const f = fixture(true);
  await expect(f.dispatch(name, { agentId: "canonical-agent" })).rejects.toThrow(
    "SONG_RESPONSIBILITY_DENIED",
  );
  expect(f.handler).not.toHaveBeenCalled();
});
test("an ordinary user turn retains its existing self heartbeat owner", async () => {
  const f = fixture(false);
  await f.dispatch("create_heartbeat", { cron: "0 * * * *" });
  expect(f.handler).toHaveBeenCalledOnce();
});
test.each([
  "list_bot_responsibilities",
  "report_bot_responsibility",
  "schedule_bot_responsibility_wake",
  "list_bot_connections",
  "prepare_bot_connection_action",
  "run_bot_connection_action",
  "get_agent_status",
])("active wake retains %s through its existing owner", async (name) => {
  const f = fixture(true);
  await f.dispatch(name);
  expect(f.handler).toHaveBeenCalledOnce();
  expect(f.context.assertCurrent).toHaveBeenCalledOnce();
});
test("recognized revoked wake is never treated as an ordinary turn", async () => {
  const f = fixture(false);
  f.monitorContext.mockRejectedValue(new Error("SONG_RESPONSIBILITY_STALE"));
  await expect(f.dispatch("create_heartbeat")).rejects.toThrow("STALE");
  expect(f.handler).not.toHaveBeenCalled();
});
test("revocation after lookup denies an otherwise permitted read", async () => {
  const f = fixture(true);
  vi.mocked(f.context.authorize).mockResolvedValue(false);
  await expect(f.dispatch("get_agent_status")).rejects.toThrow("STALE");
  expect(f.handler).not.toHaveBeenCalled();
});
