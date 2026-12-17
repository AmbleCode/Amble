// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { expect, test } from "vitest";
import {
  isPublicIpAddress,
  validateCallbackUrl,
  validateSigningSecret,
} from "./webhooks.js";

test.each([
  "127.0.0.1",
  "10.0.0.1",
  "172.16.0.1",
  "192.168.1.1",
  "169.254.169.254",
  "100.64.0.1",
  "::1",
  "::",
  "fe80::1",
  "fc00::1",
  "::ffff:127.0.0.1",
  "2001:db8::1",
])("private/non-global callback address is refused: %s", (address) => {
  expect(isPublicIpAddress(address)).toBe(false);
});

test.each(["8.8.8.8", "1.1.1.1", "2606:4700:4700::1111"])(
  "public callback address is allowed: %s",
  (address) => {
    expect(isPublicIpAddress(address)).toBe(true);
  },
);

test.each([
  "http://hooks.example/callback",
  "https://127.0.0.1/callback",
  "https://[::1]/callback",
  "https://localhost/callback",
  "https://hooks.internal/callback",
  "https://hooks.example:8443/callback",
  "https://user:pass@hooks.example/callback",
  "https://hooks.example/callback#fragment",
  "https://hooks.example/callback\n",
])("non-public or non-HTTPS callback URL is refused: %s", (value) => {
  expect(() => validateCallbackUrl(value)).toThrow();
});

test("HTTPS callback and Standard Webhooks secret validation", () => {
  expect(validateCallbackUrl("https://hooks.example/hook?x=1").href).toBe(
    "https://hooks.example/hook?x=1",
  );
  expect(() => validateSigningSecret("whsec_short")).toThrow();
  expect(() => validateSigningSecret("not-a-secret")).toThrow();
  const valid = `whsec_${Buffer.alloc(32, 7).toString("base64")}`;
  expect(validateSigningSecret(valid)).toBe(valid);
});
