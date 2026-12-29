import { beforeEach, describe, expect, it, vi } from "vitest";
import { nativeApprovalOpen } from "../safety/native-approval/index.js";
import type { WorkApprovalPresenterInput } from "./index.js";
import { registerDesktopWorkOnThisComputer } from "./desktop.js";

const captured = vi.hoisted(() => ({
  showApproval: null as null | ((input: unknown) => Promise<number | null>),
  answer: null as null | ((response: number) => void),
}));

vi.mock("electron", () => ({
  app: { getPath: () => "unused" },
  BrowserWindow: { getAllWindows: () => [] },
  ipcMain: { handle: () => undefined },
  dialog: {
    showMessageBox: () =>
      new Promise((resolve) => {
        captured.answer = (response) => resolve({ response });
      }),
  },
}));
vi.mock("./index.js", () => ({
  WorkOnThisComputerService: vi.fn(function (options: {
    showApproval: (input: unknown) => Promise<number | null>;
  }) {
    captured.showApproval = options.showApproval;
  }),
}));
vi.mock("./store.js", () => ({ WorkOnThisComputerStore: vi.fn() }));

const request = {
  signal: new AbortController().signal,
  parentWindow: null,
  prompt: {
    title: "title",
    message: "message",
    detail: "detail",
    buttons: ["Deny", "Allow once"],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
  },
} as unknown as WorkApprovalPresenterInput;

describe("work on this computer approval dialog", () => {
  beforeEach(() => {
    registerDesktopWorkOnThisComputer({
      requireAppRequest: () => undefined,
      userDataPath: "unused",
    });
  });

  it("counts as a waiting approval until it is answered", async () => {
    const response = captured.showApproval!(request);
    expect(nativeApprovalOpen()).toBe(true);
    captured.answer!(1);
    await expect(response).resolves.toBe(1);
    expect(nativeApprovalOpen()).toBe(false);
  });
});
