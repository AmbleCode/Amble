import { expect, test } from "vitest";
import { StreamEngineOpenRequestSchema } from "./stream-engine.js";

test("owner secure desktop is an optional host-to-engine authority field", () => {
  const legacy = {
    type: "stream.engine.open.request",
    requestId: "one",
    sessionId: "one",
    sourceId: "screen-1",
    grant: "view",
  };
  expect(StreamEngineOpenRequestSchema.parse(legacy).allowSecureDesktop).toBeUndefined();
  expect(
    StreamEngineOpenRequestSchema.parse({ ...legacy, allowSecureDesktop: true }).allowSecureDesktop,
  ).toBe(true);
  expect(
    StreamEngineOpenRequestSchema.safeParse({ ...legacy, allowSecureDesktop: "owner" }).success,
  ).toBe(false);
});
