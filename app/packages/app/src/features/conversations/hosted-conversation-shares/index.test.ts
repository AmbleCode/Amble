import { beforeEach, expect, test, vi } from "vitest";
import type { SessionBundleClient } from "@/features/conversations/session-bundles";

const fixture = vi.hoisted(() => ({
  generation: 1,
  sourceCurrent: true,
  status: vi.fn(),
  token: vi.fn(),
  exchange: vi.fn(),
  copy: vi.fn(),
  listeners: new Set<() => void>(),
}));
vi.mock("expo-clipboard", () => ({ setStringAsync: fixture.copy }));
vi.mock("@/desktop/host", () => ({ getDesktopHost: () => null }));
vi.mock("@/utils/open-external-url", () => ({ openExternalUrl: vi.fn() }));
vi.mock("@getpaseo/client/conversation-shares", () => ({
  createConversationSharesTransport: () => ({ exchange: fixture.exchange }),
}));
vi.mock("@/features/account-billing/account", () => ({
  getAccountBridge: () => ({ request: fixture.status }),
  getAccountAccessToken: fixture.token,
  accountServiceConfiguration: () => ({
    url: "https://abcdefghijklmnopqrst.supabase.co",
    key: "sb_publishable_fixture",
  }),
  getAccountSessionGeneration: () => fixture.generation,
  isAccountSessionCurrent: (user: string, generation: number) =>
    user === "owner" && generation === fixture.generation,
  subscribeAccountSession: (listener: () => void) => {
    fixture.listeners.add(listener);
    return () => fixture.listeners.delete(listener);
  },
}));
import { createSessionLinkDependencies } from "./index";

beforeEach(() => {
  vi.clearAllMocks();
  fixture.generation = 1;
  fixture.sourceCurrent = true;
  fixture.listeners.clear();
  fixture.status.mockResolvedValue({ phase: "connected", userId: "owner" });
  fixture.token.mockResolvedValue("private-account-fixture");
  fixture.copy.mockResolvedValue(true);
  fixture.exchange.mockResolvedValue({ links: [] });
});
function dependencies() {
  const client = {
    fetchAgentTimeline: vi.fn(async () => ({ agent: { workspaceId: "workspace" }, error: null })),
  } as unknown as SessionBundleClient;
  return createSessionLinkDependencies(client, "workspace", () => fixture.sourceCurrent)!;
}
const create = {
  requestId: "11111111-1111-4111-8111-111111111111",
  bundle: "reviewed",
  expiresIn: 86400 as const,
};

test("construction performs no hosted work and false clipboard completion never reports success", async () => {
  const deps = dependencies();
  expect(fixture.exchange).not.toHaveBeenCalled();
  expect(fixture.status).not.toHaveBeenCalled();
  fixture.copy.mockResolvedValue(false);
  await expect(deps.copy("https://app.lyrestudio.net/share/fixture#secret")).rejects.toThrow(
    "SESSION_LINK_UNAVAILABLE",
  );
});

test("source retirement while account status awaits prevents any upload", async () => {
  const deps = dependencies();
  await deps.authorizeSource("agent");
  let release!: (status: { phase: string; userId: string }) => void;
  fixture.status.mockImplementation(
    () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  );
  const result = deps.create(create);
  fixture.sourceCurrent = false;
  release({ phase: "connected", userId: "owner" });
  await expect(result).rejects.toThrow("SESSION_LINK_UNAVAILABLE");
  expect(fixture.exchange).not.toHaveBeenCalled();
});

test("account changes during source authorization or account lookup cannot publish under the new account", async () => {
  const deps = dependencies();
  await deps.authorizeSource("agent");
  let release!: (status: { phase: string; userId: string }) => void;
  fixture.status.mockImplementation(
    () =>
      new Promise((resolve) => {
        release = resolve;
      }),
  );
  const result = deps.create(create);
  fixture.generation++;
  release({ phase: "connected", userId: "owner" });
  await expect(result).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
  expect(fixture.exchange).not.toHaveBeenCalled();
});

test("account link management remains available when the source host is offline", async () => {
  const deps = dependencies();
  fixture.sourceCurrent = false;
  expect(await deps.list()).toEqual([]);
  expect(fixture.exchange).toHaveBeenCalledOnce();
});
