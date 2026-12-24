import { expect, test, vi } from "vitest";
import { createOrganizationTransport } from "./organizations";

const userId = "11111111-1111-4111-8111-111111111111";
const other = "22222222-2222-4222-8222-222222222222";
const config = { projectUrl: "https://account.invalid", publishableKey: "public" };
const request = { userId, command: { kind: "list", orgId: null } };
const reply = { userId, organizations: [], organization: null };
const identity = () => ({ userId, accessToken: "private", signal: new AbortController().signal });
const answer = (body: unknown, status = 200) =>
  vi.fn(async () => new Response(JSON.stringify(body), { status }));

test("sends only the command to the fixed service", async () => {
  const fetcher = vi.fn(
    async (_url: string, _init: RequestInit) => new Response(JSON.stringify(reply)),
  );
  await expect(createOrganizationTransport(config, fetcher)(request, identity())).resolves.toEqual(
    reply,
  );
  const [url, init] = fetcher.mock.calls[0]!;
  expect(url).toBe("https://account.invalid/rest/v1/rpc/amble_org_exchange");
  expect(init.redirect).toBe("error");
  expect(JSON.parse(String(init.body))).toEqual({ p_request: request.command });
});

test("keeps a refusal code and discards other service text", async () => {
  await expect(
    createOrganizationTransport(config, answer({ message: "ORG_SEATS_FULL" }, 400))(
      request,
      identity(),
    ),
  ).rejects.toThrow("ORG_SEATS_FULL");
  await expect(
    createOrganizationTransport(config, answer({ message: "relation missing" }, 404))(
      request,
      identity(),
    ),
  ).rejects.toThrow("ORG_UNAVAILABLE");
});

test("refuses another account's request and reply", async () => {
  const fetcher = answer({ ...reply, userId: other });
  const send = createOrganizationTransport(config, fetcher);
  await expect(send({ ...request, userId: other }, identity())).rejects.toThrow(
    "ACCOUNT_AUTH_REQUIRED",
  );
  expect(fetcher).not.toHaveBeenCalled();
  await expect(send(request, identity())).rejects.toThrow("ACCOUNT_AUTH_REQUIRED");
});
