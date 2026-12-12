import { describe, expect, it } from "vitest";
import { hostedHtmlPolicy, injectHostedRuntime } from "./hosted-html";

const encode = (value: string) => new TextEncoder().encode(value);
const decode = (value: Uint8Array) => new TextDecoder().decode(value);

describe("hosted document runtime", () => {
  it("inserts both external adapters before app scripts without leaking markup from cookie values", () => {
    const html = decode(
      injectHostedRuntime(
        encode('<html><head><script src="/app.js"></script></head></html>'),
        [],
        [{ name: "a", value: "</script><img src=x>", path: "/" }],
      ),
    );
    expect(html.indexOf("preview-runtime.js")).toBeLessThan(html.indexOf("/app.js"));
    expect(html.indexOf("preview-runtime-ws.js")).toBeLessThan(html.indexOf("/app.js"));
    expect(html).not.toContain("</script><img src=x>");
  });

  it("retains a nonce policy and refuses policy that cannot run the adapter", () => {
    const headers: [string, string][] = [
      ["content-security-policy", "script-src 'nonce-abc'; connect-src 'none'"],
    ];
    expect(
      decode(injectHostedRuntime(encode("<head><script src='/app.js'></script>"), headers, "")),
    ).toContain('nonce="abc"');
    expect(() =>
      hostedHtmlPolicy([["content-security-policy", "script-src 'none'"]], "<head></head>"),
    ).toThrow("PREVIEW_CLIENT_UNAVAILABLE");
    expect(() =>
      hostedHtmlPolicy(
        [],
        "<head><script></script><meta http-equiv='Content-Security-Policy' content=\"script-src 'self'\"></head>",
      ),
    ).toThrow("PREVIEW_CLIENT_UNAVAILABLE");
    expect(() => hostedHtmlPolicy([["x-frame-options", "SAMEORIGIN"]], "<head></head>")).toThrow(
      "PREVIEW_CLIENT_UNAVAILABLE",
    );
    expect(() =>
      hostedHtmlPolicy([["content-security-policy", "frame-ancestors 'self'"]], "<head></head>"),
    ).toThrow("PREVIEW_CLIENT_UNAVAILABLE");
    expect(() =>
      hostedHtmlPolicy(
        [["content-security-policy", "frame-ancestors 'self' https://app.amblecode.com"]],
        "<head></head>",
      ),
    ).not.toThrow();
    expect(() =>
      hostedHtmlPolicy(
        [
          [
            "content-security-policy",
            "frame-ancestors 'self' https://app.amblecode.com.attacker.example",
          ],
        ],
        "<head></head>",
      ),
    ).toThrow("PREVIEW_CLIENT_UNAVAILABLE");
  });
});
