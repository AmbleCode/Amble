import { describe, expect, it } from "vitest";
import { DEFAULT_CLOUD_CONTROL_ORIGIN, resolveCloudControlOrigin } from "./cloud-control-origin.js";

describe("cloud control origin", () => {
  it("uses the built-in service when nothing is configured", () => {
    expect(resolveCloudControlOrigin({})).toBe(DEFAULT_CLOUD_CONTROL_ORIGIN);
  });

  it("lets the environment select another HTTPS origin", () => {
    expect(
      resolveCloudControlOrigin({ AMBLE_CLOUD_CONTROL_URL: "https://staging.example.com" }),
    ).toBe("https://staging.example.com");
    expect(
      resolveCloudControlOrigin({ AMBLE_CLOUD_CONTROL_URL: "https://staging.example.com/" }),
    ).toBe("https://staging.example.com");
  });

  it("treats an empty value as an explicit off switch", () => {
    expect(resolveCloudControlOrigin({ AMBLE_CLOUD_CONTROL_URL: "" })).toBeNull();
  });

  it.each([
    "http://staging.example.com",
    "https://user:secret@staging.example.com",
    "https://staging.example.com/v1",
    "https://staging.example.com/?a=1",
    "https://staging.example.com/#x",
    "not a url",
    `https://${"a".repeat(2100)}.example.com`,
  ])("does not fall back to the default for an invalid override: %s", (value) => {
    expect(resolveCloudControlOrigin({ AMBLE_CLOUD_CONTROL_URL: value })).toBeNull();
  });
});
