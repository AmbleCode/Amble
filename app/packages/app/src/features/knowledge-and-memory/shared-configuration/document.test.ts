import { expect, test, vi } from "vitest";
import { utf8ByteLength } from "./utf8";
import { exportDocument, MAX_CONFIGURATION_BYTES, parseDocument } from "./document";

const profile = {
  id: "a",
  name: "Review",
  provider: "claude",
  notes: "Human instructions",
  featureValues: { command: "unsafe" },
  credential: "hidden",
};
test("round trip exports only reviewed portable fields with immutable base", () => {
  const raw = exportDocument([profile]);
  expect(raw).not.toMatch(/featureValues|command|credential|hidden/);
  const document = parseDocument(raw);
  expect(document.base).toEqual(document.profiles);
  expect(document.profiles[0].notes).toBe("Human instructions");
});
test.each([
  "{",
  JSON.stringify({ format: "amble-agent-profiles", version: 2, base: [], profiles: [] }),
  JSON.stringify({
    format: "amble-agent-profiles",
    version: 1,
    base: [],
    profiles: [{ ...profile }],
  }),
  JSON.stringify({
    format: "amble-agent-profiles",
    version: 1,
    base: [],
    profiles: [
      { id: "a", name: "a", provider: "x" },
      { id: "a", name: "b", provider: "x" },
    ],
  }),
])("rejects malformed, future, unsafe and duplicate imports %s", (raw) =>
  expect(() => parseDocument(raw)).toThrow("SHARED_CONFIGURATION_INVALID"),
);
test("bounds bytes before parsing including unicode", () => {
  expect(() => parseDocument(" ".repeat(MAX_CONFIGURATION_BYTES + 1))).toThrow("TOO_LARGE");
  expect(() => parseDocument("é".repeat(MAX_CONFIGURATION_BYTES))).toThrow("TOO_LARGE");
});
test("portable bounds and round trip work without TextEncoder on Hermes", () => {
  vi.stubGlobal("TextEncoder", undefined);
  try {
    expect(utf8ByteLength("aé中😀\ud800")).toBe(13);
    const raw = exportDocument([{ id: "a", name: "中😀", provider: "claude" }]);
    expect(parseDocument(raw).profiles[0].name).toBe("中😀");
    expect(() => parseDocument("é".repeat(MAX_CONFIGURATION_BYTES))).toThrow("TOO_LARGE");
  } finally {
    vi.unstubAllGlobals();
  }
});
test.each([
  "sk-abcdefghijklmnopqrstuvwxyz",
  "-----BEGIN RSA PRIVATE KEY-----\nfull-secret-body\n-----END RSA PRIVATE KEY-----",
  "api_key=credential-value",
  "password=secret-value",
  'api_key="quoted-credential"',
  '{"password":"embedded-credential"}',
])("rejects recognized credentials in portable notes %s", (notes) =>
  expect(() => exportDocument([{ id: "a", name: "a", provider: "claude", notes }])).toThrow(
    "CREDENTIAL",
  ),
);
