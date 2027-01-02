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
      expect(parseClientPreviewInvitation(`lyre://preview#${params["#"]}`)).toEqual(invitation);
    },
  );

  it.each(["amble://", "amble-foundation://"])(
    "handles the %s scheme registered natively like the previous schemes",
    (scheme) => {
      const alternate = link.replace("lyre://", scheme);
      expect(redirectSystemPath({ path: alternate, initial: true })).toBe(
        `/preview${link.slice(link.indexOf("#"))}`,
      );
    },
  );

  it("also handles the registered compatibility scheme without consuming the link", () => {
    const alternate = link.replace("lyre://", "lyre-foundation://");
    expect(redirectSystemPath({ path: alternate, initial: true })).toBe(
      `/preview${link.slice(link.indexOf("#"))}`,
    );
    expect(redirectSystemPath({ path: alternate, initial: false })).toBe(
      redirectSystemPath({ path: alternate, initial: true }),
    );
  });

  it.each([
    "lyre://host#offer=synthetic",
    "lyre://h/host/workspace/id",
    "/viewer",
    "/preview#invite=synthetic",
    "https://example.com/preview#invite=synthetic",
    "other://preview#invite=synthetic",
    "lyre://preview-other#invite=synthetic",
  ])("leaves unrelated routing unchanged: %s", (path) => {
    expect(redirectSystemPath({ path, initial: true })).toBe(path);
  });

  it.each([
    "lyre://preview",
    "lyre://preview?invite=synthetic",
    "lyre://preview/another#invite=synthetic",
    "lyre://preview#offer=synthetic",
    "lyre://preview#invite=synthetic\n",
    `lyre://preview#invite=${"x".repeat(8192)}`,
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
          path: `lyre://account/callback?state=${state}&code=${code}`,
          initial,
        }),
      ).toBe(routed);
      expect(
        redirectSystemPath({
          path: `lyre-foundation://account/callback?state=${state}&code=${code}`,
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
        path: `lyre://account/callback?next=evil&state=${state}&code=${code}#fragment`,
        initial: true,
      }),
    ).toBe(routed);
    expect(
      redirectSystemPath({
        path: `lyre-foundation://account/callback/?state=${state}&code=${code}`,
        initial: false,
      }),
    ).toBe(routed);
  });

  it.each([
    "lyre://account/callback",
    "lyre-foundation://account/callback",
    "lyre://account/callback/",
    "lyre://account/callback#state=synthetic",
    `lyre://account/callback?state=${state}`,
    `lyre://account/callback?code=${code}`,
    `lyre://account/callback?state=short&code=${code}`,
    `lyre://account/callback?state=${state}&code=not-a-uuid`,
    `lyre://account/callback?state=${state}&state=${state}&code=${code}`,
    `lyre://account/callback?state=${state}&code=${code}&code=${code}`,
    `lyre://account/callback?state=${state}&code=%zz`,
    `lyre://account/callback?${"x".repeat(8192)}`,
    "lyre://account/callback?state=a\nb",
  ])("fails safe for malformed or incomplete account callbacks: %s", (path) => {
    expect(redirectSystemPath({ path, initial: true })).toBe("/settings/account");
    expect(redirectSystemPath({ path, initial: false })).toBe("/settings/account");
  });

  it.each([
    "lyre://other",
    "lyre://account",
    "lyre://account/other",
    "lyre://account/callback-other",
    "https://example.com/account/callback?state=synthetic&code=synthetic",
    "other://account/callback?state=synthetic&code=synthetic",
  ])("leaves non-callback routing unchanged: %s", (path) => {
    expect(redirectSystemPath({ path, initial: true })).toBe(path);
  });
});

it("lands a pairing link on the start route instead of a missing screen", () => {
  for (const path of ["amble://pair#offer=abc", "lyre://pair/#offer=abc"])
    expect(redirectSystemPath({ path, initial: true })).toBe("/");
});
