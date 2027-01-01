import { describe, expect, it } from "vitest";
import {
  buildInternalLink,
  buildInternalLinkRoute,
  isPaseoInternalLinkTarget,
  parseInternalLink,
  type PaseoInternalLinkTarget,
} from "./internal-link.js";

describe("internal app links", () => {
  it("round-trips agent, workspace, and static top-level targets", () => {
    const cases: Array<{ target: PaseoInternalLinkTarget; link: string; route: string }> = [
      {
        target: { kind: "agent", serverId: "server/main", agentId: "agent 123" },
        link: "amble://h/server%2Fmain/agent/agent%20123",
        route: "/h/server%2Fmain/agent/agent%20123",
      },
      {
        target: { kind: "workspace", serverId: "srv-1", workspaceId: "ws-42" },
        link: "amble://h/srv-1/workspace/ws-42",
        route: "/h/srv-1/workspace/ws-42",
      },
      {
        target: { kind: "route", route: "/settings" },
        link: "amble://settings",
        route: "/settings",
      },
      {
        target: { kind: "route", route: "/settings/general" },
        link: "amble://settings/general",
        route: "/settings/general",
      },
      {
        target: { kind: "route", route: "/settings/notifications" },
        link: "amble://settings/notifications",
        route: "/settings/notifications",
      },
      {
        target: { kind: "route", route: "/sessions" },
        link: "amble://sessions",
        route: "/sessions",
      },
      {
        target: { kind: "route", route: "/schedules" },
        link: "amble://schedules",
        route: "/schedules",
      },
      {
        target: { kind: "route", route: "/open-project" },
        link: "amble://open-project",
        route: "/open-project",
      },
      {
        target: { kind: "route", route: "/new" },
        link: "amble://new",
        route: "/new",
      },
    ];

    for (const entry of cases) {
      expect(buildInternalLink(entry.target)).toBe(entry.link);
      expect(buildInternalLinkRoute(entry.target)).toBe(entry.route);
      expect(parseInternalLink(entry.link)).toEqual(entry.target);
      expect(isPaseoInternalLinkTarget(entry.target)).toBe(true);
    }
  });

  it("accepts every scheme the app has used and builds amble links", () => {
    for (const scheme of ["lyre", "amble", "amble-foundation", "lyre-foundation", "paseo"]) {
      expect(parseInternalLink(`${scheme}://h/srv-1/agent/a-1`)).toEqual({
        kind: "agent",
        serverId: "srv-1",
        agentId: "a-1",
      });
    }
    expect(buildInternalLink({ kind: "route", route: "/settings/shared-chats" })).toBe(
      "amble://settings/shared-chats",
    );
  });

  it("leaves the pairing, invitation and account links to their own handlers", () => {
    for (const candidate of [
      "lyre://pair#offer=abc",
      "lyre://preview#invite=abc",
      "lyre://owner-lan#invite=abc",
      "lyre://account#signed-in",
      "lyre://account/callback?state=a&code=b",
      "lyre://new?text=hi",
    ]) {
      expect(parseInternalLink(candidate), `expected null for ${candidate}`).toBeNull();
    }
  });

  it("normalizes uppercase scheme, host, trailing slashes, and settings section casing", () => {
    expect(parseInternalLink("PASEO://SETTINGS/GENERAL/")).toEqual({
      kind: "route",
      route: "/settings/general",
    });
    expect(parseInternalLink("PASEO://SESSIONS/")).toEqual({
      kind: "route",
      route: "/sessions",
    });
    expect(parseInternalLink("PASEO://H/srv-1/agent/a-1")).toEqual({
      kind: "agent",
      serverId: "srv-1",
      agentId: "a-1",
    });
  });

  it("rejects Electron bundle origin, pairing links, query/hash mutations, and unknown routes", () => {
    const rejected = [
      "paseo://app/",
      "paseo://app/h/srv/agent/a1",
      "paseo://app/settings",
      "paseo://pair#offer=abc",
      "paseo://pair#connect=abc",
      "paseo://pair",
      "paseo://h/srv/agent/a1?message=hello",
      "paseo://h/srv/agent/a1#frag",
      "paseo://h/srv/agent/a1/extra",
      "paseo://h/srv/workspace/ws1?open=terminal:t1",
      "paseo://h/srv/unknown/id",
      "paseo://h/srv",
      "paseo://settings/unknown-section",
      "paseo://settings/general/extra",
      "paseo://new?dir=/tmp",
      "paseo://sessions/extra",
      "paseo://unknown",
      "paseo://user@settings",
      "paseo://settings:8080",
      "https://h/srv/agent/a1",
      "paseo://h/%E0%A4%A/agent/a1",
      "not-a-url",
    ];

    for (const candidate of rejected) {
      expect(parseInternalLink(candidate), `expected null for ${candidate}`).toBeNull();
    }
  });

  it("validates runtime target payloads with isPaseoInternalLinkTarget", () => {
    expect(isPaseoInternalLinkTarget(null)).toBe(false);
    expect(isPaseoInternalLinkTarget({})).toBe(false);
    expect(isPaseoInternalLinkTarget({ kind: "agent", serverId: "", agentId: "a" })).toBe(false);
    expect(isPaseoInternalLinkTarget({ kind: "workspace", serverId: "s", workspaceId: " " })).toBe(
      false,
    );
    expect(isPaseoInternalLinkTarget({ kind: "route", route: "/pair" })).toBe(false);
    expect(isPaseoInternalLinkTarget({ kind: "route", route: "/settings/evil" })).toBe(false);
  });
});

describe("remote desktop links", () => {
  it("round-trips a computer and an optional screen", () => {
    const withScreen: PaseoInternalLinkTarget = {
      kind: "remote-desktop",
      serverId: "srv-1",
      screenId: "screen:os:2",
    };
    expect(buildInternalLink(withScreen)).toBe("amble://h/srv-1/remote-desktop/screen%3Aos%3A2");
    expect(parseInternalLink("lyre://h/srv-1/remote-desktop/screen%3Aos%3A2")).toEqual(withScreen);
    expect(buildInternalLinkRoute(withScreen)).toBe(
      "/remote-desktop?serverId=srv-1&screenId=screen%3Aos%3A2",
    );
    const bare: PaseoInternalLinkTarget = { kind: "remote-desktop", serverId: "srv-1" };
    expect(buildInternalLink(bare)).toBe("amble://h/srv-1/remote-desktop");
    expect(parseInternalLink("lyre://h/srv-1/remote-desktop")).toEqual(bare);
    expect(buildInternalLinkRoute(bare)).toBe("/remote-desktop?serverId=srv-1");
  });

  it("accepts the amble scheme and never produces an open parameter", () => {
    expect(parseInternalLink("amble://h/srv-1/remote-desktop/desktop-screen-1")).toEqual({
      kind: "remote-desktop",
      serverId: "srv-1",
      screenId: "desktop-screen-1",
    });
    const route = buildInternalLinkRoute({
      kind: "remote-desktop",
      serverId: "srv-1",
      screenId: "s1",
    });
    expect(route).not.toContain("open=");
  });

  it.each([
    "lyre://h/srv-1/remote-desktop?open=desktop",
    "lyre://h/srv-1/remote-desktop/s1?control=1",
    "lyre://h/srv-1/remote-desktop#control",
    "lyre://h/srv-1/remote-desktop/s1/extra",
    "lyre://h/srv%2F1/remote-desktop",
    "lyre://h/srv-1/remote-desktop/a%2Fb",
    "lyre://h/srv-1/remote-desktop/%20",
    "lyre://h/srv-1/remote-desktop/%E0%A4%A",
    "lyre://h/srv%201/remote-desktop",
    `lyre://h/srv-1/remote-desktop/${"a".repeat(201)}`,
    "lyre://h/-bad/remote-desktop",
    "lyre://h//remote-desktop",
    "lyre://user@h/srv-1/remote-desktop",
  ])("rejects %s", (link) => {
    expect(parseInternalLink(link)).toBeNull();
  });

  it("refuses to build a link from an unsafe id", () => {
    expect(() => buildInternalLink({ kind: "remote-desktop", serverId: "a b" })).toThrow();
    expect(() =>
      buildInternalLink({ kind: "remote-desktop", serverId: "ok", screenId: "a/b" }),
    ).toThrow();
  });

  it("validates a desktop navigation payload", () => {
    expect(isPaseoInternalLinkTarget({ kind: "remote-desktop", serverId: "srv-1" })).toBe(true);
    expect(
      isPaseoInternalLinkTarget({ kind: "remote-desktop", serverId: "srv-1", screenId: "s1" }),
    ).toBe(true);
    expect(isPaseoInternalLinkTarget({ kind: "remote-desktop", serverId: "" })).toBe(false);
    expect(
      isPaseoInternalLinkTarget({ kind: "remote-desktop", serverId: "srv-1", screenId: 3 }),
    ).toBe(false);
    expect(
      isPaseoInternalLinkTarget({ kind: "remote-desktop", serverId: "srv 1", screenId: "s1" }),
    ).toBe(false);
  });
});
