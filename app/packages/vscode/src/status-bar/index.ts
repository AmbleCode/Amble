import type { SharedConnectionInfo } from "../connection-api";

/** Context key set while a host is selected, for `when` clauses in package.json. */
export const HOST_SELECTED_CONTEXT = "amble.studio.hostSelected";

export interface StatusBarItemPort {
  text: string;
  tooltip: string;
  command: string;
  show(): void;
  dispose(): void;
}

export interface StatusBarPorts {
  createItem(): StatusBarItemPort;
  setContext(key: string, value: boolean): Thenable<unknown> | void;
  current(): SharedConnectionInfo;
  subscribe(listener: () => void): () => void;
}

export function statusBarPresentation(info: SharedConnectionInfo): {
  text: string;
  tooltip: string;
  command: string;
} {
  if (!info.selected)
    return {
      text: "$(plug) Amble: Connect",
      tooltip: "Choose an Amble host to connect to",
      command: "amble.connectStudio",
    };
  return {
    text: `$(check) Amble: ${(info.label || "Connected").replace(/[\r\n]+/g, " ")}`,
    tooltip:
      'Connected to an Amble host. Open Amble, or run "Amble: Open This Folder in Amble" to work on this folder',
    command: "amble.openStudio",
  };
}

/** Right-side status item that mirrors the selected host. Never reads credentials. */
export function createAmbleStatusBar(ports: StatusBarPorts): { dispose(): void } {
  const item = ports.createItem();
  const render = () => {
    const info = ports.current();
    const view = statusBarPresentation(info);
    item.text = view.text;
    item.tooltip = view.tooltip;
    item.command = view.command;
    void ports.setContext(HOST_SELECTED_CONTEXT, info.selected);
  };
  render();
  item.show();
  const stop = ports.subscribe(render);
  return {
    dispose() {
      stop();
      item.dispose();
    },
  };
}
