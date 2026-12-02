import { describe, expect, it } from "vitest";
import { botsHomeViewKeys, isBotsHomeProject } from "./model";

const hash = "0123456789abcdef0123456789abcdef01234567";

describe("Bots storage project", () => {
  it("is recognised on Windows, macOS and Linux paths, earlier and per Bot folders", () => {
    expect(isBotsHomeProject("C:\\Users\\a\\.amble\\song\\Chords", [])).toBe(true);
    expect(isBotsHomeProject("/Users/a/.amble/song/Chords/", [])).toBe(true);
    expect(isBotsHomeProject(`/home/a/.amble/song/Chords/bot-${hash}`, [])).toBe(true);
    expect(
      isBotsHomeProject("C:\\Users\\a\\.amble\\Bots", [`C:\\Users\\a\\.amble\\Bots\\bot-${hash}`]),
    ).toBe(true);
    // One project covers the folders in both places.
    expect(
      isBotsHomeProject("/home/a/.amble/Bots", [
        `/home/a/.amble/Bots/bot-${hash}`,
        `/home/a/.amble/song/Chords/bot-${hash}`,
      ]),
    ).toBe(true);
  });

  it("never matches a person's own project, whatever it is called", () => {
    expect(isBotsHomeProject("/home/a/projects/Chords", [])).toBe(false);
    expect(isBotsHomeProject("/home/a/song/Chords2", [])).toBe(false);
    expect(isBotsHomeProject("/home/a/song/Chords/my-app", [])).toBe(false);
    expect(isBotsHomeProject("/home/a/projects/Bots", [])).toBe(false);
    expect(isBotsHomeProject("/home/a/projects/Bots", ["/home/a/projects/Bots"])).toBe(false);
    expect(
      isBotsHomeProject("/home/a/projects/Bots", [
        `/home/a/projects/Bots/bot-${hash}`,
        "/home/a/projects/Bots",
      ]),
    ).toBe(false);
    expect(isBotsHomeProject("", [])).toBe(false);
  });

  it("names the listed projects to leave out, reading each computer's workspaces", () => {
    const project = (viewKey: string, iconWorkingDir: string) => ({
      viewKey,
      iconWorkingDir,
      hosts: [{ serverId: "host", projectId: viewKey }],
    });
    const workspaces = [
      { projectId: "bots", workspaceDirectory: `/home/a/.amble/Bots/bot-${hash}` },
      { projectId: "mine", workspaceDirectory: "/home/a/work/Bots" },
    ];
    expect(
      botsHomeViewKeys(
        [
          project("bots", "/home/a/.amble/Bots"),
          project("mine", "/home/a/work/Bots"),
          project("site", "/home/a/work/site"),
        ],
        () => workspaces,
      ),
    ).toEqual(["bots"]);
  });
});
