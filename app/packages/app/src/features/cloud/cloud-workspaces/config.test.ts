import { describe, expect, it } from "vitest";
import { configuredCloudControlEndpoint, DEFAULT_CLOUD_CONTROL_ORIGIN } from "./config";

describe("configuredCloudControlEndpoint", () => {
  it("uses the public service when a phone or web build names none", () => {
    expect(configuredCloudControlEndpoint(undefined)).toBe(DEFAULT_CLOUD_CONTROL_ORIGIN);
  });

  it("uses the service a build names", () => {
    expect(configuredCloudControlEndpoint("https://cloud.example.test/")).toBe(
      "https://cloud.example.test",
    );
  });

  it.each(["", "http://cloud.example.test", "https://user@cloud.example.test", "not a url"])(
    "is unavailable, not the default, for %j",
    (value) => {
      expect(configuredCloudControlEndpoint(value)).toBeNull();
    },
  );
});
