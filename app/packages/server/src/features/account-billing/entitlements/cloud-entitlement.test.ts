import { describe, expect, it } from "vitest";
import { CLOUD_WORKSPACE_CODES as C, CloudWorkspaceError } from "./cloud-workspace-errors.js";
import { createSupabaseCloudEntitlementReader } from "./cloud-entitlement.js";

const projectUrl = "https://abcdefghijklmnopqrst.supabase.co";
const publishableKey = "sb_publishable_0123456789abcdef0123";
const token = "a".repeat(40);
const now = Date.UTC(2026, 10, 1);
const later = now + 20 * 86400000;

function reply(body: unknown, init: ResponseInit & { url?: string } = {}) {
  const response = new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
    ...init,
  });
  return response;
}
const reader = (fetcher: typeof fetch) =>
  createSupabaseCloudEntitlementReader({ projectUrl, publishableKey, fetcher });

async function code(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(CloudWorkspaceError);
    return (error as CloudWorkspaceError).code;
  }
  return "no-error";
}

describe("cloud subscription entitlement reader", () => {
  it("reads the caller's own entitlement with the caller's token and publishable key only", async () => {
    let seen: { url: string; headers: Record<string, string>; body: string } | undefined;
    const read = reader((async (url: string, init: RequestInit) => {
      seen = {
        url,
        headers: init.headers as Record<string, string>,
        body: String(init.body),
      };
      return reply({
        active: true,
        source: "addon",
        validUntil: new Date(later).toISOString(),
        addonActive: true,
      });
    }) as typeof fetch);
    expect(await read(token)).toEqual({ active: true, source: "addon", validUntil: later });
    expect(seen?.url).toBe(`${projectUrl}/rest/v1/rpc/lyre_cloud_entitlement`);
    expect(seen?.headers.authorization).toBe(`Bearer ${token}`);
    expect(seen?.headers.apikey).toBe(publishableKey);
    expect(seen?.body).toBe("{}");
  });

  it("reports Amble AI as an included source and an inactive account as inactive", async () => {
    const ai = await reader((async () =>
      reply({ active: true, source: "ai", validUntil: new Date(later).toISOString() })) as never)(
      token,
    );
    expect(ai).toMatchObject({ active: true, source: "ai" });
    const pro = await reader((async () =>
      reply({ active: true, source: "pro", validUntil: new Date(later).toISOString() })) as never)(
      token,
    );
    expect(pro).toMatchObject({ active: true, source: "ai" });
    const none = await reader((async () => reply({ active: false, source: null })) as never)(token);
    expect(none).toEqual({ active: false, source: null, validUntil: null });
  });

  it("treats an active reply with no valid end as inactive, never as unlimited", async () => {
    const result = await reader((async () => reply({ active: true, source: "addon" })) as never)(
      token,
    );
    expect(result.active).toBe(false);
  });

  it("denies a refused token and reports every other failure as unavailable", async () => {
    expect(
      await code(reader((async () => new Response("{}", { status: 401 })) as never)(token)),
    ).toBe(C.DENIED);
    for (const fetcher of [
      async () => new Response("{}", { status: 500 }),
      async () =>
        new Response("not json", { status: 200, headers: { "content-type": "application/json" } }),
      async () => reply({ active: "yes" }),
      async () => reply([]),
      async () => new Response("{}", { status: 200, headers: { "content-type": "text/html" } }),
      async () => {
        throw new Error("network");
      },
    ])
      expect(await code(reader(fetcher as never)(token))).toBe(C.ENTITLEMENT_UNAVAILABLE);
  });

  it("refuses a malformed token and a non-Supabase project before any request", async () => {
    let called = 0;
    const read = reader((async () => {
      called++;
      return reply({});
    }) as never);
    expect(await code(read("short"))).toBe(C.DENIED);
    expect(called).toBe(0);
    expect(() =>
      createSupabaseCloudEntitlementReader({
        projectUrl: "https://example.com",
        publishableKey,
      }),
    ).toThrow();
  });
});
