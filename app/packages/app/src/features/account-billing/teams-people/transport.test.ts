import { afterEach, expect, test, vi } from "vitest";
import { exchangePeople } from "./transport";
const state = vi.hoisted(() => ({ desktop: true, current: true, bridge: vi.fn(), token: vi.fn() }));
vi.mock("@/desktop/host", () => ({ getDesktopHost: () => (state.desktop ? {} : undefined) }));
vi.mock("@/features/account-billing/account", () => ({
  getAccountBridge: () => ({ teamsPeople: state.bridge }),
  isAccountSessionCurrent: () => state.current,
  getAccountAccessToken: state.token,
  accountServiceConfiguration: () => ({ url: "https://fixture.supabase.co", key: "public" }),
}));
const userId = "11111111-1111-4111-8111-111111111111";
const identity = { userId, generation: 1 };
const command = { kind: "list" as const, teamId: null };
const reply = { userId, teams: [], board: null, invite: null };
afterEach(() => {
  vi.useRealTimers();
  vi.resetAllMocks();
  state.current = true;
  state.desktop = true;
});

test("Desktop uses the optional bounded bridge and never obtains a renderer token", async () => {
  state.bridge.mockResolvedValue(reply);
  expect(await exchangePeople(identity, command, new AbortController().signal)).toEqual(reply);
  expect(state.bridge).toHaveBeenCalledWith({ userId, command });
  expect(state.token).not.toHaveBeenCalled();
});
test("IPC timeout and account retirement stop waiting without replaying a mutation", async () => {
  vi.useFakeTimers();
  state.bridge.mockImplementation(() => new Promise(() => {}));
  const request = exchangePeople(identity, command, new AbortController().signal);
  const result = expect(request).rejects.toThrow("TEAMS_PEOPLE_UNAVAILABLE");
  await vi.advanceTimersByTimeAsync(15_000);
  await result;
  expect(state.bridge).toHaveBeenCalledTimes(1);
  const controller = new AbortController();
  const retired = exchangePeople(identity, command, controller.signal);
  const denied = expect(retired).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
  controller.abort();
  await denied;
  expect(vi.getTimerCount()).toBe(0);
});
test("rechecks identity on late bridge success and strips arbitrary IPC/backend detail", async () => {
  state.bridge.mockImplementation(async () => {
    state.current = false;
    return reply;
  });
  await expect(exchangePeople(identity, command, new AbortController().signal)).rejects.toThrow(
    "ACCOUNT_AUTH_REQUIRED",
  );
  state.current = true;
  state.bridge.mockRejectedValue(
    new Error(
      "Error invoking remote method 'amble:account:teamsPeople': Error: TEAMS_PEOPLE_STALE",
    ),
  );
  await expect(exchangePeople(identity, command, new AbortController().signal)).rejects.toThrow(
    "TEAMS_PEOPLE_STALE",
  );
  state.bridge.mockRejectedValue(new Error("private backend token details"));
  const failure = await exchangePeople(identity, command, new AbortController().signal).catch(
    (error: unknown) => error,
  );
  expect((failure as Error).message).toBe("TEAMS_PEOPLE_UNAVAILABLE");
  expect((failure as Error).cause).toBeUndefined();
});
