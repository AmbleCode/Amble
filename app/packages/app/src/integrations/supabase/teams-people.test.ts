import { afterEach, expect, test, vi } from "vitest";
import { createPeopleTransport } from "./teams-people";

type PeopleFetch = NonNullable<Parameters<typeof createPeopleTransport>[1]>;

const userId = "11111111-1111-4111-8111-111111111111";
const config = { projectUrl: "https://fixture.supabase.co", publishableKey: "fixture-public" };
const request = { userId, command: { kind: "list" as const, teamId: null } };
const reply = { userId, teams: [], board: null, invite: null };
const identity = { userId, accessToken: "fixture-private", signal: new AbortController().signal };
afterEach(() => vi.useRealTimers());

test("uses one fixed endpoint, private authorization and a command-only body", async () => {
  const fetcher = vi.fn<PeopleFetch>(async () => Response.json(reply));
  expect(await createPeopleTransport(config, fetcher)(request, identity)).toEqual(reply);
  const [url, init] = fetcher.mock.calls[0];
  expect(url).toBe(`${config.projectUrl}/rest/v1/rpc/amble_teams_exchange`);
  expect(init).toMatchObject({ method: "POST", redirect: "error", credentials: "omit" });
  expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer fixture-private");
  expect(JSON.parse(init!.body as string)).toEqual({ p_request: request.command });
});

test("rejects extra input, account mismatch and retirement before network access", async () => {
  const fetcher = vi.fn<PeopleFetch>();
  const exchange = createPeopleTransport(config, fetcher);
  await expect(exchange({ ...request, endpoint: "https://other.test" }, identity)).rejects.toThrow(
    "TEAMS_PEOPLE_INVALID",
  );
  await expect(
    exchange(request, { ...identity, userId: "22222222-2222-4222-8222-222222222222" }),
  ).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
  await expect(exchange(request, { ...identity, signal: AbortSignal.abort() })).rejects.toThrow(
    "ACCOUNT_AUTH_REQUIRED",
  );
  expect(fetcher).not.toHaveBeenCalled();
});

test("only exact public diagnostics survive HTTP failure", async () => {
  for (const message of ["TEAMS_PEOPLE_DENIED", "TEAMS_PEOPLE_STALE", "TEAMS_PEOPLE_LIMIT"]) {
    const exchange = createPeopleTransport(config, async () =>
      Response.json({ message }, { status: 400 }),
    );
    await expect(exchange(request, identity)).rejects.toThrow(message);
  }
  const exchange = createPeopleTransport(config, async () =>
    Response.json({ message: "private detail", hint: identity.accessToken }, { status: 500 }),
  );
  const error = await exchange(request, identity).catch((cause: unknown) => cause);
  expect((error as Error).message).toBe("TEAMS_PEOPLE_UNAVAILABLE");
  expect((error as Error).cause).toBeUndefined();
  expect(JSON.stringify(error)).not.toContain(identity.accessToken);
});

test("wrong account and malformed success replies are refused", async () => {
  await expect(
    createPeopleTransport(config, async () =>
      Response.json({ ...reply, userId: "22222222-2222-4222-8222-222222222222" }),
    )(request, identity),
  ).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
  await expect(
    createPeopleTransport(config, async () => Response.json({ ...reply, privateToken: "bad" }))(
      request,
      identity,
    ),
  ).rejects.toThrow("TEAMS_PEOPLE_UNAVAILABLE");
});

test("response streaming is bounded and oversized streams are canceled", async () => {
  const cancel = vi.fn();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array(2 * 1024 * 1024 + 1));
    },
    cancel,
  });
  await expect(
    createPeopleTransport(config, async () => new Response(stream))(request, identity),
  ).rejects.toThrow("TEAMS_PEOPLE_LIMIT");
  expect(cancel).toHaveBeenCalledOnce();
});

test("deadline bounds a stalled adapter and retires its signal", async () => {
  vi.useFakeTimers();
  const fetcher = vi.fn<PeopleFetch>(() => new Promise(() => {}));
  const pending = createPeopleTransport(config, fetcher)(request, identity);
  const assertion = expect(pending).rejects.toThrow("TEAMS_PEOPLE_UNAVAILABLE");
  await vi.advanceTimersByTimeAsync(15_000);
  await assertion;
  expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(true);
});

test("account retirement cancels a stalled request without a retry", async () => {
  const controller = new AbortController();
  const fetcher = vi.fn<PeopleFetch>(() => new Promise(() => {}));
  const pending = createPeopleTransport(config, fetcher)(request, {
    ...identity,
    signal: controller.signal,
  });
  const assertion = expect(pending).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
  controller.abort();
  await assertion;
  expect(fetcher).toHaveBeenCalledOnce();
});
