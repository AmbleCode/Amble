import { expect, test, vi } from "vitest";
import { probeRemoteAccessTimeDeployment } from "./remote-access-deployment.js";
import { createRemoteAccessTime } from "../../features/remote-routes/remote-access-time/index.js";

const account = {
  projectUrl: "https://abcdefghijklmnopqrst.supabase.co",
  publishableKey: "public",
};
const missing = {
  code: "PGRST202",
  message:
    "Could not find the function public.lyre_remote_access_policy without parameters in the schema cache",
};

test.each([401, 403])(
  "explicit policy HTTP %s denies Free access even if a reservation RPC could answer",
  async (status) => {
    const deployment = await probeRemoteAccessTimeDeployment({
      account,
      fetch: async () => Response.json({ code: "42501" }, { status }),
    });
    const request = vi.fn(async () => ({ validForMs: 10_000 }));
    const meter = createRemoteAccessTime(deployment, {
      client: { request },
      identity: () => "account:host",
    });
    await expect(meter!.open(new AbortController().signal, vi.fn())).rejects.toThrow(
      "PREVIEW_PAID_REQUIRED",
    );
    expect(request).not.toHaveBeenCalled();
    meter?.close();
  },
);

test("missing migration selects the legacy composition; configured policy needs no user token", async () => {
  const fetcher = vi.fn(async () => Response.json(missing, { status: 404 }));
  const deployment = await probeRemoteAccessTimeDeployment({ account, fetch: fetcher });
  expect(deployment).toBe("legacy");
  const request = vi.fn();
  expect(
    createRemoteAccessTime(deployment, {
      client: { request },
      identity: () => null,
    }),
  ).toBeUndefined();
  expect(request).not.toHaveBeenCalled();
  expect(fetcher).toHaveBeenCalledWith(
    account.projectUrl + "/rest/v1/rpc/lyre_remote_access_policy",
    expect.objectContaining({
      redirect: "error",
      body: "{}",
      headers: { apikey: "public", "Content-Type": "application/json" },
    }),
  );
});

test("unconfigured installations retain the existing composition without a network call", async () => {
  const fetcher = vi.fn();
  expect(await probeRemoteAccessTimeDeployment({ account: undefined, fetch: fetcher })).toBe(
    "legacy",
  );
  expect(fetcher).not.toHaveBeenCalled();
});

test.each([
  [200, { version: 1, freeMonthlySeconds: 1800 }, "ready"],
  [200, { version: 2, freeMonthlySeconds: 1800 }, "legacy"],
  [200, { version: 2, freeMonthlySeconds: 0 }, "legacy"],
  [
    200,
    {
      version: 3,
      freeMonthlySeconds: 0,
      monthlySeconds: { premium: 72000, ai: 162000, business: 162000 },
    },
    "ready",
  ],
  [
    200,
    {
      version: 3,
      freeMonthlySeconds: 0,
      freePreviewMonthlySeconds: 3600,
      monthlySeconds: { premium: 72000, ai: 162000, business: 162000 },
    },
    "ready",
  ],
  [
    200,
    {
      version: 3,
      freeMonthlySeconds: 0,
      freePreviewMonthlySeconds: 0,
      monthlySeconds: { premium: 72000, ai: 162000, business: 162000 },
    },
    "legacy",
  ],
  [200, { version: 3, freeMonthlySeconds: 0 }, "legacy"],
  [
    200,
    { version: 3, freeMonthlySeconds: 1800, monthlySeconds: { premium: 1, ai: 1, business: 1 } },
    "legacy",
  ],
  [
    200,
    { version: 3, freeMonthlySeconds: 0, monthlySeconds: { premium: 72000, ai: 0, business: 1 } },
    "legacy",
  ],
  [
    200,
    { version: 3, freeMonthlySeconds: 0, monthlySeconds: { premium: 72000, ai: 162000 } },
    "legacy",
  ],
  [200, { version: 1, freeMonthlySeconds: 9999 }, "legacy"],
  [200, missing, "legacy"],
  [503, missing, "legacy"],
  [429, missing, "legacy"],
  [404, { ...missing, code: "PGRST204" }, "legacy"],
  [
    404,
    {
      ...missing,
      message:
        "Could not find the function public.another_policy without parameters in the schema cache",
    },
    "legacy",
  ],
  [404, { ...missing, padding: "x".repeat(9000) }, "legacy"],
] as const)(
  "policy response %s selects %s without guessing a plan",
  async (status, body, expected) => {
    expect(
      await probeRemoteAccessTimeDeployment({
        account,
        fetch: async () => Response.json(body, { status }),
      }),
    ).toBe(expected);
  },
);

const unsupportedPolicies: Record<string, () => Response> = {
  empty: () => new Response(null, { headers: { "Content-Type": "application/json" } }),
  malformed: () => Response.json({}),
  null: () => Response.json(null),
  array: () => Response.json([]),
  "invalid JSON": () =>
    new Response("not JSON", { headers: { "Content-Type": "application/json" } }),
  "wrong content type": () =>
    new Response("unavailable", { headers: { "Content-Type": "text/plain" } }),
  "unsupported method": () => new Response(null, { status: 405 }),
  "partial response": () =>
    Response.json({ version: 1, freeMonthlySeconds: 1800 }, { status: 206 }),
  "unexpected creation": () =>
    Response.json({ version: 1, freeMonthlySeconds: 1800 }, { status: 201 }),
  oversized: () =>
    Response.json({ version: 1, freeMonthlySeconds: 1800, padding: "x".repeat(9000) }),
  redirected: () =>
    Object.defineProperty(Response.json({ version: 1, freeMonthlySeconds: 1800 }), "redirected", {
      value: true,
    }),
  "different response URL": () =>
    Object.defineProperty(Response.json({ version: 1, freeMonthlySeconds: 1800 }), "url", {
      value: "https://other.example/policy",
    }),
};

test.each(Object.keys(unsupportedPolicies))(
  "%s startup discovery preserves legacy without calling the reservation RPC",
  async (outcome) => {
    const deployment = await probeRemoteAccessTimeDeployment({
      account,
      fetch: async () => unsupportedPolicies[outcome](),
    });
    expect(deployment).toBe("legacy");
    const request = vi.fn();
    expect(
      createRemoteAccessTime(deployment, {
        client: { request },
        identity: () => null,
      }),
    ).toBeUndefined();
    expect(request).not.toHaveBeenCalled();
  },
);

test("unsupported discovery configuration never fetches or activates the gate", async () => {
  const fetcher = vi.fn();
  expect(
    await probeRemoteAccessTimeDeployment({
      account: { ...account, projectUrl: "http://untrusted.example" },
      fetch: fetcher,
    }),
  ).toBe("legacy");
  expect(fetcher).not.toHaveBeenCalled();
});

test("a malformed fetch result retains legacy before activation", async () => {
  expect(
    await probeRemoteAccessTimeDeployment({
      account,
      fetch: async () => null as unknown as Response,
    }),
  ).toBe("legacy");
});

test.each(
  [401, 403].flatMap((status) =>
    ["application/json", "text/plain", ""].map((contentType) => ({ status, contentType })),
  ),
)(
  "policy HTTP $status with $contentType denies before parsing a broken body",
  async ({ status, contentType }) => {
    const response = new Response("not JSON", { status, headers: { "Content-Type": contentType } });
    const read = vi.spyOn(response.body!, "getReader").mockImplementation(() => {
      throw new Error("Broken upstream body");
    });
    const deployment = await probeRemoteAccessTimeDeployment({
      account,
      fetch: async () => response,
    });
    expect(deployment).toBe("unavailable");
    expect(read).not.toHaveBeenCalled();
    const request = vi.fn(async () => ({ validForMs: 10_000 }));
    const meter = createRemoteAccessTime(deployment, {
      client: { request },
      identity: () => "account:host",
    });
    await expect(meter!.open(new AbortController().signal, vi.fn())).rejects.toThrow(
      "PREVIEW_PAID_REQUIRED",
    );
    expect(request).not.toHaveBeenCalled();
    meter?.close();
  },
);

test("before activation a network failure retains the existing preview composition", async () => {
  const deployment = await probeRemoteAccessTimeDeployment({
    account,
    fetch: async () => {
      throw new Error("private upstream details");
    },
  });
  expect(deployment).toBe("legacy");
  const service = createRemoteAccessTime(deployment, {
    client: {
      request: async () => {
        throw new Error("PREVIEW_PAID_REQUIRED");
      },
    },
    identity: () => "account:host",
  });
  expect(service).toBeUndefined();
});

test("capability discovery timeout retains legacy behavior without leaving a timer", async () => {
  vi.useFakeTimers();
  try {
    const pending = probeRemoteAccessTimeDeployment({
      account,
      fetch: async (_url, init) =>
        new Promise<Response>((_resolve, reject) => {
          init!.signal!.addEventListener(
            "abort",
            () => reject(new DOMException("aborted", "AbortError")),
            { once: true },
          );
        }),
    });
    await vi.advanceTimersByTimeAsync(3000);
    expect(await pending).toBe("legacy");
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});

test("active migration cannot fall back when the reservation RPC disappears", async () => {
  const deployment = await probeRemoteAccessTimeDeployment({
    account,
    fetch: async () => Response.json({ version: 1, freeMonthlySeconds: 1800 }),
  });
  const service = createRemoteAccessTime(deployment, {
    client: {
      request: async () => {
        throw new Error("PREVIEW_PAID_REQUIRED");
      },
    },
    identity: () => null,
  });
  await expect(service!.open(new AbortController().signal, vi.fn())).rejects.toThrow(
    "PREVIEW_PAID_REQUIRED",
  );
  service?.close();
});
