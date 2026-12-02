import { describe, expect, it, vi } from "vitest";

vi.mock("@/desktop/host", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/desktop/host")>()),
  getDesktopHost: vi.fn(() => null),
}));

const { parseWindowTabDrag, supportsWindowTabDragging } = await import("./window-drag");
const { getDesktopHost } = await import("@/desktop/host");

const token = "0b8c5a1e-2f34-4d56-8a78-9b0c1d2e3f40";

describe("parseWindowTabDrag", () => {
  it("accepts a workspace route with a UUID token", () => {
    const route = "/h/server-1/workspace/ws%2Fone";
    expect(parseWindowTabDrag(JSON.stringify({ route, token }))).toEqual({ route, token });
  });

  it.each([
    ["a non-workspace route", { route: "/settings", token }],
    ["a route with a query", { route: "/h/s/workspace/w?open=x", token }],
    ["a route with extra segments", { route: "/h/s/workspace/w/extra", token }],
    ["a token that is not a UUID", { route: "/h/s/workspace/w", token: "abc" }],
    ["a missing token", { route: "/h/s/workspace/w" }],
  ])("rejects %s", (_name, value) => {
    expect(parseWindowTabDrag(JSON.stringify(value))).toBeNull();
  });

  it("rejects malformed and oversized payloads", () => {
    expect(parseWindowTabDrag("not json")).toBeNull();
    expect(parseWindowTabDrag("x".repeat(4097))).toBeNull();
  });
});

describe("supportsWindowTabDragging", () => {
  it("needs both bridge methods on the desktop window", () => {
    const host = vi.mocked(getDesktopHost);
    host.mockReturnValue(null);
    expect(supportsWindowTabDragging()).toBe(false);
    host.mockReturnValue({ window: { prepareTabDrag: vi.fn() } } as never);
    expect(supportsWindowTabDragging()).toBe(false);
    host.mockReturnValue({ window: { prepareTabDrag: vi.fn(), dropTab: vi.fn() } } as never);
    expect(supportsWindowTabDragging()).toBe(true);
  });
});
