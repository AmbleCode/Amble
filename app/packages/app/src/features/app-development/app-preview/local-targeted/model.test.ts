import { describe, expect, it } from "vitest";
import type { WorkspaceScriptPayload } from "@getpaseo/protocol/messages";
import type { PreviewSet } from "../targets/model";
import { listLocalAppChoices } from "./model";

const phone = { mode: "fixed", width: 390, height: 844 } as const;

function set(id: string, targets: PreviewSet["targets"], name = id): PreviewSet {
  return { id, name, targets };
}

function script(overrides: Partial<WorkspaceScriptPayload>): WorkspaceScriptPayload {
  return {
    scriptName: "web",
    type: "service",
    lifecycle: "running",
    health: "healthy",
    ...overrides,
  } as WorkspaceScriptPayload;
}

const webTarget = { id: "phone", name: "Phone", scriptName: "web", viewport: phone };
const deskTarget = {
  id: "desk",
  name: "Desktop app",
  scriptName: "tauri",
  runtime: "desktop" as const,
  viewport: phone,
};

describe("listLocalAppChoices", () => {
  it("has no choice without configured targets, and chooses nothing for the person", () => {
    expect(
      listLocalAppChoices({
        sets: [],
        scripts: [],
        openTargetIds: new Set(),
        canLaunchDesktop: true,
      }),
    ).toEqual([]);
  });

  it("offers one running web app as Open, keyed to the preview owner's target id", () => {
    const [choice] = listLocalAppChoices({
      sets: [set("default", [webTarget])],
      scripts: [script({})],
      openTargetIds: new Set(),
      canLaunchDesktop: true,
    });
    expect(choice).toMatchObject({
      key: "default:phone",
      setId: "default",
      targetId: "phone",
      status: "ready",
      action: "open",
      open: false,
      setName: null,
    });
  });

  it("offers a stopped service only as an explicit Start", () => {
    const [choice] = listLocalAppChoices({
      sets: [set("default", [webTarget])],
      scripts: [script({ lifecycle: "stopped", health: null })],
      openTargetIds: new Set(),
      canLaunchDesktop: true,
    });
    expect(choice).toMatchObject({ status: "stopped", action: "start" });
  });

  it("marks a removed or revoked command unavailable with no action", () => {
    const [choice] = listLocalAppChoices({
      sets: [set("default", [webTarget])],
      scripts: [],
      openTargetIds: new Set(),
      canLaunchDesktop: true,
    });
    expect(choice).toMatchObject({ status: "unavailable", action: "none" });
  });

  it("keeps a per-client app on its private view rather than a shared service state", () => {
    const [choice] = listLocalAppChoices({
      sets: [set("default", [webTarget])],
      scripts: [script({ backendMode: "per-client", lifecycle: "stopped" })],
      openTargetIds: new Set(),
      canLaunchDesktop: true,
    });
    expect(choice).toMatchObject({ status: "private", action: "open" });
  });

  it("offers a stopped desktop command as Start and a running one no focus action", () => {
    const desktop = (lifecycle: "running" | "stopped") =>
      listLocalAppChoices({
        sets: [set("default", [deskTarget])],
        scripts: [script({ scriptName: "tauri", type: "script", lifecycle })],
        openTargetIds: new Set(),
        canLaunchDesktop: true,
      })[0];
    expect(desktop("stopped")).toMatchObject({ runtime: "desktop", action: "start" });
    // No generic native focus exists: a running desktop app is shown, not "focused".
    expect(desktop("running")).toMatchObject({ status: "running", action: "none" });
  });

  it("does not offer a desktop command where it cannot run", () => {
    const [choice] = listLocalAppChoices({
      sets: [set("default", [deskTarget])],
      scripts: [script({ scriptName: "tauri", type: "script" })],
      openTargetIds: new Set(),
      canLaunchDesktop: false,
    });
    expect(choice).toMatchObject({ status: "unavailable", action: "none" });
  });

  it("lists every target of several sets with their set names and marks open Studio views", () => {
    const choices = listLocalAppChoices({
      sets: [
        set("review", [webTarget, { ...webTarget, id: "wide", name: "Wide" }], "Review"),
        set("mobile", [webTarget], "Mobile"),
      ],
      scripts: [script({})],
      openTargetIds: new Set(["mobile:phone"]),
      canLaunchDesktop: true,
    });
    expect(choices.map((choice) => [choice.key, choice.setName, choice.open])).toEqual([
      ["review:phone", "Review", false],
      ["review:wide", "Review", false],
      ["mobile:phone", "Mobile", true],
    ]);
  });
});
