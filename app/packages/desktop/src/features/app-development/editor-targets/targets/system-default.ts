import type { EditorTarget } from "../target.js";

// Opens the target with whatever the OS has registered for that file type. Unlike the
// editor targets this is not an application we detect — `shell.openPath` is the platform
// handler — so it is always available. Folders fall back to the file manager, which is
// exactly what the OS does with a folder path.
export const systemDefaultTarget: EditorTarget = {
  id: "system-default",
  async describe() {
    return {
      id: this.id,
      label: "Default application",
      kind: "editor",
      icon: { kind: "symbol", name: "application" },
    };
  },
  async isInstalled() {
    return true;
  },
  async launch(input, runtime) {
    await runtime.openPath(input.filePath ?? input.workspacePath);
  },
};
