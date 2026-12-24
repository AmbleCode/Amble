import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { redirectSystemPath } from "@/app/+native-intent";
import {
  clientPreviewInvitationLink,
  parseClientPreviewInvitation,
} from "../../mobile-viewer/client-preview/invitation";

// Exercise the installed router's native extraction and actual hash-to-param
// parser, not an imitation that would miss its custom-scheme fragment loss.
const require = createRequire(import.meta.url);
const { extractExpoPathFromURL } = require("expo-router/build/fork/extractPathFromURL.js") as {
  extractExpoPathFromURL(prefixes: string[], url: string): string;
};
const { getUrlWithReactNavigationConcessions, parseQueryParams } =
  require("expo-router/build/fork/getStateFromPath-forks.js") as {
    getUrlWithReactNavigationConcessions(path: string): {
      path: string;
      hash: string;
      nonstandardPathname: string;
    };
    parseQueryParams(
      path: string,
      route: { name: string },
      parseConfig: undefined,
      hash: string,
    ): Record<string, unknown>;
  };
const invitation = {
  code: "synthetic-one-use-code",
  offer: {
    version: 2 as const,
    serverId: "synthetic-host",
    daemonPublicKeyB64: "synthetic-public-key",
    direct: { kind: "lan-e2ee-v1" as const, address: "192.168.1.2", port: 6791 },
  },
};
const link = clientPreviewInvitationLink(invitation);

describe("native app invitation routing", () => {
  it("reproduces the locked router's fragment loss before the native rewrite", () => {
    expect(extractExpoPathFromURL([], link)).toBe("preview");
  });

  it.each([true, false])(
    "preserves the complete invitation through Expo parsing, initial=%s",
    (initial) => {
      const rewritten = redirectSystemPath({ path: link, initial });
      const extracted = extractExpoPathFromURL([], rewritten);
      const parsed = getUrlWithReactNavigationConcessions(extracted);
      expect(parsed.nonstandardPathname).toBe("preview/");
      const params = parseQueryParams(parsed.path, { name: "preview" }, undefined, parsed.hash);
      expect(params["#"]).toBe(link.slice(link.indexOf("#") + 1));
      expect(parseClientPreviewInvitation(`amble://preview#${params["#"]}`)).toEqual(invitation);
    },
  );

  it.each(["amble://", "amble-foundation://"])(
    "handles the %s scheme registered natively like the previous schemes",
    (scheme) => {
      const alternate = link.replace("amble://", scheme);
      expect(redirectSystemPath({ path: alternate, initial: true })).toBe(
        `/preview${link.slice(link.indexOf("#"))}`,
      );
    },
  );

  it("also handles the registered compatibility scheme without consuming the link", () => {
    const alternate = link.replace("amble://", "amble-foundation://");
    expect(redirectSystemPath({ path: alternate, initial: true })).toBe(
      `/preview${link.slice(link.indexOf("#"))}`,
    );
    expect(redirectSystemPath({ path: alternate, initial: false })).toBe(
      redirectSystemPath({ path: alternate, initial: true }),
    );
  });

  it.each([
    "amble://host#offer=synthetic",
    "amble://h/host/workspace/id",
    "/viewer",
    "/preview#invite=synthetic",
    "https://example.com/preview#invite=synthetic",
    "other://preview#invite=synthetic",
    "amble://preview-other#invite=synthetic",
  ])("leaves unrelated routing unchanged: %s", (path) => {
    expect(redirectSystemPath({ path, initial: true })).toBe(path);
  });

  it.each([
    "amble://preview",
    "amble://preview?invite=synthetic",
    "amble://preview/another#invite=synthetic",
    "amble://preview#offer=synthetic",
    "amble://preview#invite=synthetic\n",
    `amble://preview#invite=${"x".repeat(8192)}`,
  ])("routes malformed preview input to the bounded invitation error screen", (path) => {
    expect(redirectSystemPath({ path, initial: false })).toBe("/preview");
  });
});

describe("native account OAuth callback routing", () => {
  const state = "synthetic-oauth-state-0123456789";
  const code = "66666666-6666-4666-8666-666666666666";
  const routed = `/account/callback?state=${state}&code=${code}`;

  it.each([true, false])(
    "preserves exactly state and code for the callback route, initial=%s",
    (initial) => {
      expect(
        redirectSystemPath({
          path: `amble://account/callback?state=${state}&code=${code}`,
          initial,
        }),
      ).toBe(routed);
      expect(
        redirectSystemPath({
          path: `amble-foundation://account/callback?state=${state}&code=${code}`,
          initial,
        }),
      ).toBe(routed);
    },
  );

  it.each(["amble", "amble-foundation"])(
    "routes an %s:// account callback like the previous schemes",
    (scheme) => {
      expect(
        redirectSystemPath({
          path: `${scheme}://account/callback?state=${state}&code=${code}`,
          initial: true,
        }),
      ).toBe(routed);
      expect(
        redirectSystemPath({ path: `${scheme}://account/callback?state=short`, initial: true }),
      ).toBe("/settings/account");
    },
  );

  it("forwards only the validated state and code, dropping other keys and fragments", () => {
    expect(
      redirectSystemPath({
        path: `amble://account/callback?next=evil&state=${state}&code=${code}#fragment`,
        initial: true,
      }),
    ).toBe(routed);
    expect(
      redirectSystemPath({
        path: `amble-foundation://account/callback/?state=${state}&code=${code}`,
        initial: false,
      }),
    ).toBe(routed);
  });

  it.each([
    "amble://account/callback",
    "amble-foundation://account/callback",
    "amble://account/callback/",
    "amble://account/callback#state=synthetic",
    `amble://account/callback?state=${state}`,
    `amble://account/callback?code=${code}`,
    `amble://account/callback?state=short&code=${code}`,
    `amble://account/callback?state=${state}&code=not-a-uuid`,
    `amble://account/callback?state=${state}&state=${state}&code=${code}`,
    `amble://account/callback?state=${state}&code=${code}&code=${code}`,
    `amble://account/callback?state=${state}&code=%zz`,
    `amble://account/callback?${"x".repeat(8192)}`,
    "amble://account/callback?state=a\nb",
  ])("fails safe for malformed or incomplete account callbacks: %s", (path) => {
    expect(redirectSystemPath({ path, initial: true })).toBe("/settings/account");
    expect(redirectSystemPath({ path, initial: false })).toBe("/settings/account");
  });

  it.each([
    "amble://other",
    "amble://account",
    "amble://account/other",
    "amble://account/callback-other",
    "https://example.com/account/callback?state=synthetic&code=synthetic",
    "other://account/callback?state=synthetic&code=synthetic",
  ])("leaves non-callback routing unchanged: %s", (path) => {
    expect(redirectSystemPath({ path, initial: true })).toBe(path);
  });
});
