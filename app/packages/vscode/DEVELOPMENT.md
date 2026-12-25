# Amble for VS Code — development

## Prepare and test

Reuse qualified foundation dependencies and compiled public SDK inputs. Prepare this isolated package once from the repository root:

```powershell
npm --prefix app/packages/vscode ci --ignore-scripts --workspaces=false
node app/packages/vscode/node_modules/playwright/cli.js install chromium
npm --prefix app/packages/vscode run check
npm --prefix app/packages/vscode run build
npm --prefix app/packages/vscode run test:extension
npm --prefix app/packages/vscode run package
npm --prefix app/packages/vscode run test:extension -- --vsix app/packages/vscode/artifacts/amble-studio-0.2.7.vsix
```

Build exports the actual foundation browser client with one Metro worker, bundles the editor bootstrap and Node adapters, inventories retained modules and includes notices. Export sees only reviewed public configuration and OS tools, with no automatic `.env` read. Explicitly provide both `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` to configure account services. Unconfigured accounts preserve local use.

Packaging refuses to overwrite candidates and audits exact inventory, assets/runtime, private data, notices, identity and bounded entries. It writes the adjacent `.audit.json` required by Actions. The real Extension Host test observes the packaged client's own bootstrap and checkpoint/reload responses. Offline checks do not establish connected parity. Linux runs the editor under Xvfb.

The separate opt-in conversation fixture requires `AMBLE_VSCODE_CONNECTED_HOME` containing an explicit `.amble-vscode-test` scratch-home marker and a fresh `AMBLE_VSCODE_TEST_RUN_ID`. It creates a real Codex conversation only when explicitly authorized. Historical evidence applies only to its recorded candidate.

The installed pair run installs both exact VSIX files into one isolated profile, Studio first, then activates Amble Agents:

```powershell
npm --prefix app/packages/vscode run test:extension -- --vsix app/packages/vscode/artifacts/amble-studio-<version>.vsix --agents-vsix app/packages/vscode-agents/artifacts/amble-agents-<version>.vsix
```

It records the installed identities and versions, that activating Agents activated Studio, that Agents accepted the installed Studio API (its commands registered) and the offline shared-connection state. Only after the run succeeds does it write `amble-agents-<version>.installed.json` beside the Agents VSIX; the distribution gate reads that file. It checks the schema and the VSIX hashes but cannot tell a hand-written file from this run's, so the receipt counts only when the same Actions job produced it. With `AMBLE_VSCODE_CONNECTED_HOME` and a fresh `AMBLE_VSCODE_TEST_RUN_ID` it also selects the scratch host through Agents and checks the selection and disconnect from a second subscriber and an Agents session, and records `hostBackedSharedConnection: true`. Actions does not run that part. Use a fresh run id for every local rerun: the run requires inactive extensions and refuses to overwrite a receipt.

No package command publishes. Marketplace delivery additionally requires shared release/security qualification, confirmed `lyrestudio` publisher control, `VSCE_PAT` in the protected environment and `AMBLE_VSCODE_RELEASE_READY=true`. Readiness stays disabled until required installed development, publish, preview, desktop, compatibility and platform checks pass.

## Previous status notes

Docking source checks and installed acceptance are tracked separately from candidate15. Its open window retains the previous package until a fresh audited package is installed. These controls are not yet qualified for Marketplace delivery.
Version 0.2.2 is the full-client integration candidate. The separately qualified 0.1.0 conversation package does not establish acceptance for this expanded surface. Marketplace publishing remains disabled while the exact artifact and required connected workflows are qualified.
