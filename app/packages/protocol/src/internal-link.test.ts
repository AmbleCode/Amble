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
      expect(isPaseoInternalLinkTarget(entry.target)).toBe(true);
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
