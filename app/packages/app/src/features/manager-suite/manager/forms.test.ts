import { expect, test } from "vitest";
import { ManagerInputSchema, ManagerTaskSchema } from "@getpaseo/protocol/manager";
import { managerFixture, managerNewProjectFixture } from "./fixtures.test-support";
import { openManagerProposalForm } from "./proposal-form";
import { openManagerContextForm } from "./context-form";
import { canEditManagerProposal } from "./presentation";

test("delegated proposals remain source-owned even when a retained form has the same revision", () => {
  const task = managerFixture().tasks[0];
  const delegated = ManagerTaskSchema.parse({
    ...task,
    delegated: {
      sourceHostId: "source-host",
      sourceTaskId: "source-task",
      sourceManagerId: "source-manager",
      proposalRevision: task.proposal.revision,
      proposalDigest: task.proposal.digest,
    },
  });
  expect(canEditManagerProposal(task)).toBe(true);
  expect(canEditManagerProposal(delegated)).toBe(false);
  expect(canEditManagerProposal({ ...delegated, state: "queued" })).toBe(false);
  expect(openManagerProposalForm(task).submit(delegated)).toBeNull();
  expect(openManagerProposalForm(delegated).submit(task)).toBeNull();
});

test("proposal edits preserve exact placement, reject partial limits and require current revision", () => {
  const task = managerFixture().tasks[0];
  const form = openManagerProposalForm(task);
  form.set("outcome", "Changed expected outcome");
  form.setLimit("runningSeconds", "1e");
  expect(form.submit(task)).toBeNull();
  form.setLimit("runningSeconds", "300");
  const result = form.submit(task)!;
  expect(result.outcome).toBe("Changed expected outcome");
  expect(result.output).toEqual(task.proposal.output);
  expect("digest" in result).toBe(false);
  expect(form.submit({ ...task, revision: task.revision + 1 })).toBeNull();
  expect(form.getState().proposal.outcome).toBe("Changed expected outcome");
});
test("source selection uses context CAS and canonical path/link validation", () => {
  const context = managerFixture().projects![0];
  const form = openManagerContextForm(context, () => "selected-source");
  form.add();
  form.edit("selected-source", {
    title: "Selected annual report",
    path: "../../outside.pdf",
    format: "pdf",
  });
  expect(form.submit("manager", context)).toBeNull();
  form.edit("selected-source", { path: "reports/annual.pdf" });
  const command = form.submit("manager", context)!;
  expect(ManagerInputSchema.parse(command)).toMatchObject({
    action: "setProjectContext",
    expectedRevision: 0,
    sources: [{ path: "reports/annual.pdf" }],
  });
  expect(form.submit("manager", { ...context, revision: 1 })).toBeNull();
  form.edit("selected-source", {
    kind: "connector",
    provider: "configured",
    url: "https://user:secret@example.com/report",
  });
  expect(form.submit("manager", context)).toBeNull();
});

test("new-project edits retain the host reservation and creation effect while stale approval preserves the draft", () => {
  const task = managerNewProjectFixture().tasks[0];
  const form = openManagerProposalForm(task);
  form.setOutput("exports/reviewed-report.xlsx");
  const edit = form.submit(task)!;
  expect(edit.newProject).toEqual(task.proposal.newProject);
  expect(edit.projects).toEqual(task.proposal.projects);
  expect(edit.output).toEqual({ ...task.proposal.output, path: "exports/reviewed-report.xlsx" });
  expect(form.expectedRevision).toBe(task.revision);
  expect(form.proposalRevision).toBe(task.proposal.revision);
  expect(form.submit({ ...task, revision: task.revision + 1 })).toBeNull();
  expect(form.getState().proposal.output.path).toBe("exports/reviewed-report.xlsx");
  expect(form.getState().proposal.newProject).toEqual(task.proposal.newProject);
});
