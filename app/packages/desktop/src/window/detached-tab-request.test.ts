import { describe, expect, it } from "vitest";
import { readDetachedTabWindowRequest } from "./detached-tab-request.js";

const request = {
  route: "/h/server-1/workspace/workspace-1",
  token: "123e4567-e89b-42d3-a456-426614174000",
};

describe("detached tab window request", () => {
  it("accepts an internal workspace and optional private browser handoff", () => {
    expect(readDetachedTabWindowRequest(request)).toEqual(request);
    expect(readDetachedTabWindowRequest({ ...request, privateBrowserId: "browser-1" })).toEqual({
      ...request,
      privateBrowserId: "browser-1",
    });
  });

  it.each([
    { ...request, route: "https://outside.example/" },
    { ...request, route: "/settings" },
    { ...request, route: "/h/server/workspace/ws?open=file:secret" },
    { ...request, route: `/h/${"x".repeat(2048)}/workspace/ws` },
    { ...request, token: "bad" },
    { ...request, privateBrowserId: 7 },
    { ...request, privateBrowserId: "" },
  ])("rejects malformed or out-of-scope input %#", (input) => {
    expect(readDetachedTabWindowRequest(input)).toBeNull();
  });
});
