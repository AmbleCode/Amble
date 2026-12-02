import { describe, expect, it } from "vitest";
import type { TodoEntry } from "@/types/stream";
import {
  buildTaskProgressModel,
  countCompletedTasks,
  currentTaskLabel,
  isTaskComplete,
} from "./model";

const pending = (text: string): TodoEntry => ({ text, completed: false, status: "pending" });
const running = (text: string, activeForm?: string): TodoEntry => ({
  text,
  activeForm,
  completed: false,
  status: "in_progress",
});
const done = (text: string): TodoEntry => ({ text, completed: true, status: "completed" });

describe("task progress model", () => {
  it("counts both the completed flag and the completed status", () => {
    expect(isTaskComplete({ text: "a", completed: true })).toBe(true);
    expect(isTaskComplete({ text: "a", completed: false, status: "completed" })).toBe(true);
    expect(isTaskComplete(pending("a"))).toBe(false);
  });

  it("prefers the running task and its active form", () => {
    const tasks = [done("Setup"), running("Run checks", "Running checks"), pending("Ship")];
    expect(currentTaskLabel(tasks)).toBe("Running checks");
  });

  it("falls back to the first unfinished task when none is running", () => {
    const tasks = [done("Setup"), pending("Ship"), pending("Announce")];
    expect(currentTaskLabel(tasks)).toBe("Ship");
  });

  it("names no current task once every task is complete", () => {
    expect(currentTaskLabel([done("Setup"), done("Ship")])).toBeNull();
  });

  it("reports the counts and the current task without a working segment", () => {
    const model = buildTaskProgressModel({
      tasks: [done("Setup"), running("Run checks"), pending("Ship")],
    });
    expect(model.completed).toBe(1);
    expect(model.total).toBe(3);
    expect(model.currentTask).toBe("Run checks");
    expect(countCompletedTasks([done("Setup"), running("Run checks")])).toBe(1);
  });

  it("exposes the current task without putting it in the bar", () => {
    const model = buildTaskProgressModel({
      tasks: [running("Run checks", "Running checks")],
    });
    expect(model.currentTask).toBe("Running checks");
  });

  it("reports full progress when every task is complete", () => {
    const model = buildTaskProgressModel({ tasks: [done("Ship")] });
    expect(model.currentTask).toBeNull();
    expect(model.completed).toBe(1);
    expect(model.total).toBe(1);
  });
});
