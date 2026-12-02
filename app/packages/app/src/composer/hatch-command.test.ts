import { expect, test } from "vitest";
import { expandHatchCommand } from "./hatch-command";

test("/hatch with a description becomes the skill instruction carrying that description", () => {
  const text = expandHatchCommand("/hatch a cyber fox with a scarf");
  expect(text).toContain("The pet to hatch: a cyber fox with a scarf");
  expect(text).toContain("`hatch` skill");
  expect(text).toContain("your own image generation tool");
  expect(text).toContain("add_pet");
  expect(text).toContain("~/.agents/skills/hatch/SKILL.md");
});

test("a bare /hatch asks what the pet should look like", () => {
  expect(expandHatchCommand("/hatch")).toContain("ask what the pet should look like");
  expect(expandHatchCommand("  /hatch   ")).toContain("ask what the pet should look like");
});

test("only a leading /hatch is the command", () => {
  expect(expandHatchCommand("please /hatch a fox")).toBeNull();
  expect(expandHatchCommand("/hatchery notes")).toBeNull();
  expect(expandHatchCommand("hello")).toBeNull();
});

test("the description may span lines", () => {
  expect(expandHatchCommand("/hatch a fox\nwith a red scarf")).toContain("a fox\nwith a red scarf");
});
