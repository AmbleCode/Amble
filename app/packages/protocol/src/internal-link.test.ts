import { describe, expect, it } from "vitest";
import {
  buildInternalLink,
  buildInternalLinkRoute,
  isAmbleInternalLinkTarget,
  parseInternalLink,
  type AmbleInternalLinkTarget,
} from "./internal-link.js";

describe("internal app links", () => {
  it("round-trips agent, workspace, and static top-level targets", () => {
    const cases: Array<{ target: AmbleInternalLinkTarget; link: string; route: string }> = [
      {
        target: { kind: "agent", serverId: "server/main", agentId: "agent 123" },
        link: "lyre://h/server%2Fmain/agent/agent%20123",
        route: "/h/server%2Fmain/agent/agent%20123",
      },
      {
        target: { kind: "workspace", serverId: "srv-1", workspaceId: "ws-42" },
        link: "lyre://h/srv-1/workspace/ws-42",
        route: "/h/srv-1/workspace/ws-42",
      },
      {
        target: { kind: "route", route: "/settings" },
        link: "lyre://settings",
        route: "/settings",
      },
      {
        target: { kind: "route", route: "/settings/general" },
        link: "lyre://settings/general",
        route: "/settings/general",
      },
      {
        target: { kind: "route", route: "/settings/notifications" },
        link: "lyre://settings/notifications",
        route: "/settings/notifications",
      },
      {
        target: { kind: "route", route: "/sessions" },
        link: "lyre://sessions",
        route: "/sessions",
      },
      {
        target: { kind: "route", route: "/schedules" },
        link: "lyre://schedules",
        route: "/schedules",
      },
      {
        target: { kind: "route", route: "/open-project" },
        link: "lyre://open-project",
        route: "/open-project",
      },
      {
        target: { kind: "route", route: "/new" },
        link: "lyre://new",
        route: "/new",
      },
    ];

    for (const entry of cases) {
      expect(buildInternalLink(entry.target)).toBe(entry.link);
      expect(buildInternalLinkRoute(entry.target)).toBe(entry.route);
      expect(parseInternalLink(entry.link)).toEqual(entry.target);
      expect(isAmbleInternalLinkTarget(entry.target)).toBe(true);
    }
  });

  it("accepts every scheme the app has used and builds lyre links", () => {
    for (const scheme of ["lyre", "amble", "amble-foundation", "lyre-foundation", "paseo"]) {
      expect(parseInternalLink(`${scheme}://h/srv-1/agent/a-1`)).toEqual({
        kind: "agent",
        serverId: "srv-1",
        agentId: "a-1",
      });
    }
    expect(buildInternalLink({ kind: "route", route: "/settings/shared-chats" })).toBe(
      "lyre://settings/shared-chats",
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
    expect(parseInternalLink("AMBLE://SETTINGS/GENERAL/")).toEqual({
      kind: "route",
      route: "/settings/general",
    });
    expect(parseInternalLink("AMBLE://SESSIONS/")).toEqual({
      kind: "route",
      route: "/sessions",
    });
    expect(parseInternalLink("AMBLE://H/srv-1/agent/a-1")).toEqual({
      kind: "agent",
      serverId: "srv-1",
      agentId: "a-1",
    });
  });

  it("rejects Electron bundle origin, pairing links, query/hash mutations, and unknown routes", () => {
    const rejected = [
      "amble://app/",
      "amble://app/h/srv/agent/a1",
      "amble://app/settings",
      "amble://pair#offer=abc",
      "amble://pair#connect=abc",
      "amble://pair",
      "amble://h/srv/agent/a1?message=hello",
      "amble://h/srv/agent/a1#frag",
      "amble://h/srv/agent/a1/extra",
      "amble://h/srv/workspace/ws1?open=terminal:t1",
      "amble://h/srv/unknown/id",
      "amble://h/srv",
      "amble://settings/unknown-section",
      "amble://settings/general/extra",
      "amble://new?dir=/tmp",
      "amble://sessions/extra",
      "amble://unknown",
      "amble://user@settings",
      "amble://settings:8080",
      "https://h/srv/agent/a1",
      "amble://h/%E0%A4%A/agent/a1",
      "not-a-url",
    ];

    for (const candidate of rejected) {
      expect(parseInternalLink(candidate), `expected null for ${candidate}`).toBeNull();
    }
  });

  it("validates runtime target payloads with isAmbleInternalLinkTarget", () => {
    expect(isAmbleInternalLinkTarget(null)).toBe(false);
    expect(isAmbleInternalLinkTarget({})).toBe(false);
    expect(isAmbleInternalLinkTarget({ kind: "agent", serverId: "", agentId: "a" })).toBe(false);
    expect(isAmbleInternalLinkTarget({ kind: "workspace", serverId: "s", workspaceId: " " })).toBe(
      false,
    );
    expect(isAmbleInternalLinkTarget({ kind: "route", route: "/pair" })).toBe(false);
    expect(isAmbleInternalLinkTarget({ kind: "route", route: "/settings/evil" })).toBe(false);
  });
});

describe("remote desktop links", () => {
  it("round-trips a computer and an optional screen", () => {
    const withScreen: AmbleInternalLinkTarget = {
      kind: "remote-desktop",
      serverId: "srv-1",
      screenId: "screen:os:2",
    };
    expect(buildInternalLink(withScreen)).toBe("lyre://h/srv-1/remote-desktop/screen%3Aos%3A2");
    expect(parseInternalLink("lyre://h/srv-1/remote-desktop/screen%3Aos%3A2")).toEqual(withScreen);
    expect(buildInternalLinkRoute(withScreen)).toBe(
      "/remote-desktop?serverId=srv-1&screenId=screen%3Aos%3A2",
    );
    const bare: AmbleInternalLinkTarget = { kind: "remote-desktop", serverId: "srv-1" };
    expect(buildInternalLink(bare)).toBe("lyre://h/srv-1/remote-desktop");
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
    expect(isAmbleInternalLinkTarget({ kind: "remote-desktop", serverId: "srv-1" })).toBe(true);
    expect(
      isAmbleInternalLinkTarget({ kind: "remote-desktop", serverId: "srv-1", screenId: "s1" }),
    ).toBe(true);
    expect(isAmbleInternalLinkTarget({ kind: "remote-desktop", serverId: "" })).toBe(false);
    expect(
      isAmbleInternalLinkTarget({ kind: "remote-desktop", serverId: "srv-1", screenId: 3 }),
    ).toBe(false);
    expect(
      isAmbleInternalLinkTarget({ kind: "remote-desktop", serverId: "srv 1", screenId: "s1" }),
    ).toBe(false);
  });
});
