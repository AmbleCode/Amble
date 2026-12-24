/** @vitest-environment jsdom */
import React from "react";
import { afterEach, beforeEach, expect, test } from "vitest";
import { cleanup } from "@testing-library/react";
import { renderWithRegistries as render } from "@/core-actions/render-with-registries";
import { i18n } from "@/i18n/i18next";
import type { TodoEntry } from "@/types/stream";
import { AgentTaskList } from "./index";

beforeEach(async () => {
  await i18n.changeLanguage("en");
});
afterEach(cleanup);

/**
 * Five tasks in the shape the bar used to read: four complete, one in progress. The bar names the
 * count once; it must not grow a segment per task or repeat the count for the running task.
 */
const tasks: TodoEntry[] = [
  { id: "1", text: "Read the plan", completed: true, status: "completed" },
  { id: "2", text: "Wire the pill", completed: true, status: "completed" },
  { id: "3", text: "Run the checks", completed: true, status: "completed" },
  { id: "4", text: "Update the docs", completed: true, status: "completed" },
  {
    id: "5",
    text: "Run lint and typecheck on changed files",
    activeForm: "Run lint and typecheck on changed files",
    completed: false,
    status: "in_progress",
  },
];

test("names the task count once instead of rendering a segment per task", () => {
  const view = render(<AgentTaskList tasks={tasks} />);

  const segments = view.queryAllByTestId(/^agent-task-list-header-segment-/);
  expect(segments).toHaveLength(1);
  expect(segments[0]?.textContent).toBe("4/5 tasks");
});

test("keeps the current task in the accessible name while it stays out of the bar", () => {
  const view = render(<AgentTaskList tasks={tasks} />);

  expect(view.getByTestId("agent-task-list-header").getAttribute("aria-label")).toBe(
    "Current task: Run lint and typecheck on changed files. 4/5 tasks",
  );
});
