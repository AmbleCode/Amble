const ACTION_LABELS: Record<string, string> = {
  navigate: "Open website",
  read: "Read page",
  snapshot: "Inspect browser",
  screenshot: "View browser",
  click: "Click in browser",
  type: "Type in browser",
  key: "Use keyboard",
  scroll: "Scroll page",
  logs: "botsBrowserLog.action",
  files_read: "Read file",
  files_write: "Save file",
  files_list: "List files",
  shell: "Run terminal command",
  grant: "Allow browser automation",
  revoke: "Revoke browser automation",
};
const STATUS_LABELS: Record<string, string> = {
  working: "Working",
  succeeded: "Completed",
  failed: "Needs attention",
  interrupted: "Interrupted",
};
export const botsComputerActionLabel = (action: string) => ACTION_LABELS[action] ?? "Use computer";
export const botsComputerStatusLabel = (status: string) => STATUS_LABELS[status] ?? "Unavailable";
