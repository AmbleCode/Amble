import { expect, test } from "vitest";
import { automationRecipes, openAutomationRecipes } from "./model";
test("recipe edits survive selection and reset affects only the chosen recipe", () => {
  const model = openAutomationRecipes();
  model.edit("Run my selected checks, then prepare review.");
  model.select("prepare-pr");
  model.edit("Prepare the PR draft with the existing profile.");
  model.select("test-review");
  expect(model.getState().drafts["test-review"]).toBe(
    "Run my selected checks, then prepare review.",
  );
  model.reset();
  expect(model.getState().drafts["test-review"]).toBe(automationRecipes[0].text);
  expect(model.getState().drafts["prepare-pr"]).toBe(
    "Prepare the PR draft with the existing profile.",
  );
});

test("engineering packs retain edited requests and declared checks independently without executing", () => {
  const model = openAutomationRecipes();
  model.setChecks([
    {
      id: "unit",
      label: "Feature tests",
      owner: "project-review",
      definitionRevision: "v1",
      availability: "available",
      receipt: { id: "pass1", status: "passed", inputsMatch: true },
    },
    {
      id: "device",
      label: "Device test",
      owner: "workspace-script",
      definitionRevision: "v2",
      availability: "unsupported",
    },
  ]);
  model.select("fix-bug");
  model.edit("Reproduce the saved regression.");
  model.selectCheck("unit");
  expect(model.request()).toContain("receipt pass1: passed, inputs match");
  model.select("prepare-release");
  model.selectCheck("device");
  expect(model.request()).toContain("unsupported");
  expect(model.request()).not.toContain("pass1");
  model.select("fix-bug");
  expect(model.getState().drafts["fix-bug"]).toBe("Reproduce the saved regression.");
  model.setChecks([]);
  expect(model.request()).toContain("definition no longer supplied");
  expect(
    automationRecipes.filter((row) =>
      ["fix-bug", "build-feature", "review-changes", "prepare-release"].includes(row.id),
    ),
  ).toHaveLength(4);
});
