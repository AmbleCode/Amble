import type { ActionContext } from "@/actions";

interface CoreActionDefinition {
  id: string;
  title: string;
  context?: ActionContext;
}

/**
 * Every action Amble itself registers. A shortcut, a Command Center row or a
 * button dispatches one of these ids; a mounted surface attaches the handler,
 * and the app shell supplies the `run` for the ones no surface owns.
 */
export const CORE_ACTIONS: readonly CoreActionDefinition[] = [
  // App shell
  { id: "amble/project.open", title: "Open project" },
  { id: "amble/workspace.new", title: "New workspace" },
  { id: "amble/command-center.toggle", title: "Toggle command center" },
  { id: "amble/command-center.files", title: "Search files" },
  { id: "amble/command-center.archived", title: "Show archived" },
  { id: "amble/shortcuts-dialog.toggle", title: "Show keyboard shortcuts" },
  { id: "amble/settings.toggle", title: "Toggle settings" },
  { id: "amble/theme.cycle", title: "Cycle theme" },
  { id: "amble/sidebar.toggle.left", title: "Toggle left sidebar" },
  { id: "amble/sidebar.toggle.right", title: "Toggle right sidebar", context: "workspace" },
  { id: "amble/sidebar.toggle.both", title: "Toggle both sidebars" },
  { id: "amble/workspace.navigate.index", title: "Jump to workspace" },
  { id: "amble/workspace.previous", title: "Previous workspace" },
  { id: "amble/workspace.next", title: "Next workspace" },
  { id: "amble/workspace.switcher.next", title: "Switch to recent workspace" },
  { id: "amble/workspace.switcher.previous", title: "Switch to recent workspace (reverse)" },
  { id: "amble/workspace.project.pick", title: "Switch project" },

  // Workspace
  { id: "amble/workspace.archive", title: "Archive workspace", context: "workspace" },
  { id: "amble/workspace.archive.undo", title: "Undo archive workspace" },
  { id: "amble/workspace.pin", title: "Pin chat", context: "workspace" },
  { id: "amble/workspace.rename", title: "Rename workspace", context: "workspace" },
  { id: "amble/workspace.setup.show", title: "Show setup", context: "workspace" },
  { id: "amble/workspace.focus.toggle", title: "Toggle focus mode", context: "workspace" },

  // Tabs
  { id: "amble/workspace.tab.menu.open", title: "New tab", context: "workspace" },
  { id: "amble/workspace.tab.target.agent", title: "New agent", context: "workspace" },
  { id: "amble/workspace.tab.target.browser", title: "New browser", context: "workspace" },
  { id: "amble/workspace.tab.target.changes", title: "Changes", context: "workspace" },
  { id: "amble/workspace.tab.target.files", title: "Files", context: "workspace" },
  { id: "amble/workspace.tab.target.preview", title: "Preview", context: "workspace" },
  { id: "amble/workspace.tab.target.github", title: "GitHub", context: "workspace" },
  {
    id: "amble/workspace.tab.target.remote-desktop",
    title: "Remote Desktop",
    context: "workspace",
  },
  // Remote desktop viewer, which reads these keys itself while it holds the keyboard.
  { id: "amble/remote-desktop.disconnect", title: "Close Remote Desktop" },
  { id: "amble/remote-desktop.exit-fullscreen", title: "Exit full screen" },
  { id: "amble/workspace.terminal.new", title: "New terminal", context: "workspace" },
  { id: "amble/workspace.tab.close-current", title: "Close current tab", context: "workspace" },
  { id: "amble/workspace.tab.reopen-closed", title: "Reopen closed tab", context: "workspace" },
  { id: "amble/workspace.tab.navigate.index", title: "Jump to tab", context: "workspace" },
  { id: "amble/workspace.tab.previous", title: "Previous tab", context: "workspace" },
  { id: "amble/workspace.tab.next", title: "Next tab", context: "workspace" },
  { id: "amble/workspace.tab.open.changes", title: "Open changes", context: "workspace" },
  { id: "amble/workspace.tab.open.files", title: "Open files", context: "workspace" },
  { id: "amble/workspace.tab.open.pull-request", title: "Open pull request", context: "workspace" },
  {
    id: "amble/workspace.tab.open.pull-request.side-pane",
    title: "Open pull request in side pane",
    context: "workspace",
  },
  {
    id: "amble/workspace.tab.open.pull-request.focused-pane",
    title: "Open pull request in focused pane",
    context: "workspace",
  },
  { id: "amble/workspace.tab.rename-current", title: "Rename tab", context: "workspace" },
  { id: "amble/workspace.tab.reload-current", title: "Reload agent", context: "workspace" },
  {
    id: "amble/workspace.tab.copy-resume-command",
    title: "Copy resume command",
    context: "workspace",
  },
  { id: "amble/workspace.tab.copy-id", title: "Copy id", context: "workspace" },
  { id: "amble/workspace.tab.copy-file-path", title: "Copy file path", context: "workspace" },
  { id: "amble/workspace.tab.reveal-in-files", title: "Reveal in files", context: "workspace" },
  { id: "amble/workspace.tab.close-left", title: "Close tabs to the left", context: "workspace" },
  { id: "amble/workspace.tab.close-right", title: "Close tabs to the right", context: "workspace" },
  { id: "amble/workspace.tab.close-others", title: "Close other tabs", context: "workspace" },

  // Panes
  { id: "amble/workspace.pane.split.right", title: "Split pane right", context: "workspace" },
  { id: "amble/workspace.pane.split.down", title: "Split pane down", context: "workspace" },
  { id: "amble/workspace.pane.focus.left", title: "Focus pane left", context: "workspace" },
  { id: "amble/workspace.pane.focus.right", title: "Focus pane right", context: "workspace" },
  { id: "amble/workspace.pane.focus.up", title: "Focus pane up", context: "workspace" },
  { id: "amble/workspace.pane.focus.down", title: "Focus pane down", context: "workspace" },
  { id: "amble/workspace.pane.move-tab.left", title: "Move tab left", context: "workspace" },
  { id: "amble/workspace.pane.move-tab.right", title: "Move tab right", context: "workspace" },
  { id: "amble/workspace.pane.move-tab.up", title: "Move tab up", context: "workspace" },
  { id: "amble/workspace.pane.move-tab.down", title: "Move tab down", context: "workspace" },
  { id: "amble/workspace.pane.close", title: "Close pane", context: "workspace" },

  // Composer
  { id: "amble/agent.interrupt", title: "Interrupt agent", context: "agent" },
  { id: "amble/message-input.focus", title: "Focus message input", context: "agent" },
  { id: "amble/message-input.model-toggle", title: "Toggle model picker", context: "agent" },
  { id: "amble/message-input.effort-cycle", title: "Cycle effort", context: "agent" },
  { id: "amble/message-input.mode-cycle", title: "Cycle agent mode", context: "agent" },
  { id: "amble/message-input.voice-toggle", title: "Toggle voice mode", context: "agent" },
  { id: "amble/message-input.voice-mute-toggle", title: "Mute voice mode", context: "agent" },
  { id: "amble/message-input.dictation-toggle", title: "Start/stop dictation", context: "agent" },
  { id: "amble/message-input.dictation-confirm", title: "Confirm dictation", context: "agent" },
];
