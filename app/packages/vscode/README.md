# Amble for VS Code

Amble in an editor tab. Run **Amble: Open Studio** from the Command Palette to open the Amble client inside VS Code, connected to an Amble host you choose: your Projects and Activity, workspaces with conversations, files, changes, terminals and scripts, Bots, schedules, Publish, app previews, Remote Desktop and Plugins. Your projects, agents and permissions stay on the host computer. Amble runs the coding agents you connect there, such as Claude Code, Codex, GitHub Copilot, OpenCode, Pi, Antigravity and Muse Code.

This is the same Amble web client you get at app.amblecode.com, so anything that needs the Amble desktop app's own shell, such as its built-in browser pane or detached windows, stays in the desktop app. **Amble: Open Conversations** retains the additional sidebar. Full guide: https://www.amblecode.com/docs/vscode-and-editor-extensions.html

Use **Amble: Open Agents in Explorer** for conversation controls alongside files, or **Amble: Open Agent Tab** to put those controls beside an editor. **Amble: Open Docked Controls** puts the full Studio client in the Panel. VS Code's **Move View** action can move it into a sidebar or another view container. **Amble: Open Studio Beside Editor** retains the editor workspace option.

**Amble: Open Remote Desktop**, also available in the agent view titles, opens the selected computer's existing remote-desktop controls in the docked view. It needs no project or coding agent. Opening the controls does not start capture or grant input access. A phone connects through the existing mobile client and host grants; moving the VS Code view does not change those permissions.

The views share the explicitly selected host, including saved paired hosts. Switching retires previous agent authority before reading a replacement credential. Each Studio renderer owns its transport, preview, downloads, route and checkpoint. Closing or moving one view leaves the others and host tasks running. Agent views share selection and history, but a send result can clear only its originating view's matching draft.

**Preview release.** Version 0.2.7 is an early public release. Connecting, drafts and downloads are covered by the extension's own tests, but expect rough edges while it matures. Report problems to support@lyrestudio.net.

## Connect and host scope

Choose **Connect to a host** in Studio or **Amble: Connect Studio to a Host**. The native picker offers saved connections, an existing local/password host, explicit owner pairing and removal of an editor-saved connection. Credentials and the installation identity stay in SecretStorage. No browser or other application's credentials are imported automatically.

- **Local host:** select the already-running host's Amble home on the extension machine. The extension connects to the private owner socket or pipe that host publishes, which needs no password, with no TCP fallback. The host and the extension must both be version 0.2.9 or later.
- **Password host:** enter its existing `ws://` or `wss://` `/ws` address and owner password. Use TLS for a network connection. Password access cannot borrow local IPC or paired preview authority.
- **Paired host:** paste the host-created owner invitation. Existing device signatures, encrypted pinned routes and granted permissions remain authoritative. Saved route selection uses Amble's standard routing.

Opening the editor, opening Studio and connecting never start a daemon or provider. The selected host owns projects, agents, terminals, publishing tools and authorization. A local folder grants no access to a remote project. Native preview/desktop capture requires the capable Amble desktop runtime; a CLI daemon does not gain Electron's capture engine.

## Open this folder in Amble

Run **Amble: Open This Folder in Amble** from the Command Palette, the Explorer folder menu or the Amble view title. Amble names the folder and the selected host (choosing a host first if none is selected) and asks you to confirm before anything is sent. It then asks that host to add the folder as a project and opens it in Amble. The workspace must be trusted and the folder must be a local `file:` folder; with several folders you choose one. Authorization stays with the host, and it reports its own error if the folder does not exist on its computer (a host on another machine needs the same folder). With a host connected, Amble offers this once per folder when you open it; turn that off with `lyre.workspace.offerToOpen` or choose **Don't ask again**.

## Drafts, downloads and lifecycle

Studio uses explicit versioned VS Code state for approved preferences, navigation and composer/file drafts. **Reload Studio After Saving Drafts** waits for the real draft owners. A failed checkpoint preserves the tab, connection and pending edits. Success retires old transport, preview and save authority before a fresh connection epoch.

Build and ordinary downloads reuse authorized host transfers and a native Save dialog. Completion follows verified atomic save acknowledgement. Unsupported destination URIs or missing host capabilities report recovery. Remote extension-host save placement requires separate acceptance.

Optional **Start a Local Host**, **Check Local Host Status** and **Stop a Local Host** compose an installed `@amblecode/cli`. They name the extension machine and selected home; stop requires explicit review. Closing VS Code never stops the daemon or its running work.
