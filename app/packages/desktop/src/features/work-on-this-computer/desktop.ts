// Electron registration for work on this computer (#16). Only the app page may call these
// IPC methods, and the approval dialog lives in this main process so page content can never
// answer a request on the other computer's behalf.
import { BrowserWindow, app, dialog, ipcMain } from "electron";
import path from "node:path";
import type { IpcMainInvokeEvent } from "electron";
import {
  CROSS_HOST_COMPUTER_CLASSES,
  type CrossHostComputerClass,
} from "@getpaseo/protocol/cross-host-computer";
import { withNativeApproval } from "../safety/native-approval/index.js";
import {
  WorkOnThisComputerService,
  type WorkApprovalPresenterInput,
  type WorkComputerStatus,
} from "./index.js";
import { WorkOnThisComputerStore } from "./store.js";

export const WORK_ON_THIS_COMPUTER_CHANNELS = {
  status: "amble:work-on-this-computer:status",
  setEnabled: "amble:work-on-this-computer:set-enabled",
  setClass: "amble:work-on-this-computer:set-class",
  setAgentMode: "amble:work-on-this-computer:set-agent-mode",
  stop: "amble:work-on-this-computer:stop",
  cancelHost: "amble:work-on-this-computer:cancel-host",
  cancelOperation: "amble:work-on-this-computer:cancel-operation",
  execute: "amble:work-on-this-computer:execute",
  forget: "amble:work-on-this-computer:forget",
  changed: "amble:work-on-this-computer:changed",
} as const;

export interface DesktopWorkOnThisComputerOptions {
  requireAppRequest: (event: IpcMainInvokeEvent) => void;
  userDataPath?: string;
}

const readId = (value: unknown, field: string): string => {
  if (typeof value !== "string" || value.length < 1 || value.length > 200) {
    throw new Error(`WORK_ON_THIS_COMPUTER_INVALID_${field.toUpperCase()}`);
  }
  return value;
};

const readServerId = (value: unknown): string => readId(value, "server");

export function registerDesktopWorkOnThisComputer(
  options: DesktopWorkOnThisComputerOptions,
): WorkOnThisComputerService {
  const file = path.join(
    options.userDataPath ?? app.getPath("userData"),
    "work-on-this-computer.json",
  );
  const store = new WorkOnThisComputerStore(file);
  const showApproval = async (input: WorkApprovalPresenterInput): Promise<number | null> => {
    if (input.signal.aborted) return null;
    const dialogOptions: Electron.MessageBoxOptions = {
      type: "question",
      title: input.prompt.title,
      message: input.prompt.message,
      detail: input.prompt.detail,
      buttons: input.prompt.buttons,
      defaultId: input.prompt.defaultId,
      cancelId: input.prompt.cancelId,
      noLink: input.prompt.noLink,
      signal: input.signal,
    };
    try {
      const parent = input.parentWindow;
      const result = await withNativeApproval(() =>
        parent && !parent.isDestroyed()
          ? dialog.showMessageBox(parent, dialogOptions)
          : dialog.showMessageBox(dialogOptions),
      );
      return result.response;
    } catch {
      return null;
    }
  };
  const service = new WorkOnThisComputerService({
    store,
    showApproval,
    notify: (status: WorkComputerStatus) => {
      for (const window of BrowserWindow.getAllWindows()) {
        if (window.isDestroyed()) continue;
        window.webContents.send(WORK_ON_THIS_COMPUTER_CHANNELS.changed, status);
      }
    },
  });
  const handle = (
    channel: string,
    handler: (event: IpcMainInvokeEvent, input: unknown) => unknown | Promise<unknown>,
  ) => {
    ipcMain.handle(channel, (event, input) => {
      options.requireAppRequest(event);
      return handler(event, input);
    });
  };
  const record = (input: unknown): Record<string, unknown> =>
    input && typeof input === "object" ? (input as Record<string, unknown>) : {};
  handle(WORK_ON_THIS_COMPUTER_CHANNELS.status, (_event, input) =>
    service.status(readServerId(record(input).serverId)),
  );
  handle(WORK_ON_THIS_COMPUTER_CHANNELS.setEnabled, (_event, input) => {
    const data = record(input);
    const label = typeof data.label === "string" ? data.label.slice(0, 120) : undefined;
    return service.setEnabled(readServerId(data.serverId), label, data.enabled === true);
  });
  handle(WORK_ON_THIS_COMPUTER_CHANNELS.setClass, (_event, input) => {
    const data = record(input);
    const klass = data.class;
    if (!(CROSS_HOST_COMPUTER_CLASSES as readonly string[]).includes(klass as string)) {
      throw new Error("WORK_ON_THIS_COMPUTER_INVALID_CLASS");
    }
    return service.setClass(
      readServerId(data.serverId),
      klass as CrossHostComputerClass,
      data.enabled === true,
    );
  });
  handle(WORK_ON_THIS_COMPUTER_CHANNELS.setAgentMode, (_event, input) => {
    const data = record(input);
    const mode = data.mode;
    if (mode !== "inherit" && mode !== "allow" && mode !== "deny") {
      throw new Error("WORK_ON_THIS_COMPUTER_INVALID_AGENT_MODE");
    }
    const agentId = readId(data.agentId, "agent");
    const label =
      typeof data.label === "string" && data.label.trim()
        ? data.label.trim().slice(0, 120)
        : undefined;
    return service.setAgentMode(readServerId(data.serverId), agentId, mode, label);
  });
  handle(WORK_ON_THIS_COMPUTER_CHANNELS.stop, (_event, input) =>
    service.stop(readServerId(record(input).serverId)),
  );
  handle(WORK_ON_THIS_COMPUTER_CHANNELS.cancelHost, (_event, input) => {
    service.cancelHost(readServerId(record(input).serverId));
    return { ok: true };
  });
  handle(WORK_ON_THIS_COMPUTER_CHANNELS.cancelOperation, (_event, input) => {
    service.cancelOperation(readId(record(input).operationId, "operation"));
    return { ok: true };
  });
  handle(WORK_ON_THIS_COMPUTER_CHANNELS.forget, (_event, input) => {
    const serverId = readServerId(record(input).serverId);
    service.forget(serverId);
    return { ok: true };
  });
  handle(WORK_ON_THIS_COMPUTER_CHANNELS.execute, (event, input) => {
    const data = record(input);
    return service.execute({
      serverId: readServerId(data.serverId),
      computerId: readId(data.computerId, "computer"),
      operationId: readId(data.operationId, "operation"),
      request: data.request,
      // Saved permissions need a host that says this is the owner's own agent.
      askEveryTime: data.ownerAgent !== true,
      ...(typeof data.agentId === "string" && data.agentId.length <= 200
        ? { agentId: data.agentId }
        : {}),
      ...(typeof data.agentLabel === "string" && data.agentLabel.trim()
        ? { agentLabel: data.agentLabel.trim().slice(0, 120) }
        : {}),
      parentWindow: BrowserWindow.fromWebContents(event.sender),
    });
  });
  return service;
}
