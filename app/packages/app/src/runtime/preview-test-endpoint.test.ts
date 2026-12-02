import { afterEach, describe, expect, it, vi } from "vitest";
import {
  previewTestEndpoint,
  isPreviewTestEndpoint,
  previewTestWebSocketUrl,
} from "./preview-test-endpoint";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
describe("test sample endpoint", () => {
  const input = { enabled: true, metroPort: "8086", override: "localhost:6770" };
  it("preserves native, ordinary builds and direct Metro", () => {
    expect(previewTestEndpoint(input)).toBe(input.override);
    const location = new URL("http://localhost:8086/");
    expect(previewTestEndpoint({ ...input, location })).toBe(input.override);
    expect(
      previewTestEndpoint({
        ...input,
        enabled: false,
        location: new URL("http://127.0.0.1:4567/"),
      }),
    ).toBe(input.override);
  });
  it.each(["http://127.0.0.1:4567/", "http://mobile-test--project.localhost:6777/"])(
    "uses the viewer origin: %s",
    (url) => {
      const location = new URL(url);
      expect(previewTestEndpoint({ ...input, location })).toBe(location.host);
      vi.stubEnv("EXPO_PUBLIC_AMBLE_TEST_HOST_BRIDGE", "1");
      vi.stubEnv("EXPO_PUBLIC_AMBLE_TEST_METRO_PORT", "8086");
      vi.stubGlobal("window", { location });
      expect(isPreviewTestEndpoint(location.host)).toBe(true);
      expect(previewTestWebSocketUrl(location.host)).toBe(`ws://${location.host}/ws`);
      if (location.hostname === "127.0.0.1")
        expect(previewTestWebSocketUrl(`localhost:${location.port}`)).toBe(
          `ws://${location.host}/ws`,
        );
      expect(isPreviewTestEndpoint("unrelated.example:6770")).toBe(false);
      vi.stubEnv("EXPO_PUBLIC_AMBLE_TEST_HOST_BRIDGE", "");
      expect(isPreviewTestEndpoint(location.host)).toBe(false);
    },
  );
});
