# Shared VS Code connection API

`lyrestudio.amble-studio` owns the existing native chooser, saved host metadata,
SecretStorage, pairing identity and admitted transport. `lyrestudio.amble-agents`
declares it as an extension dependency and obtains API version 1 from
`vscode.extensions.getExtension(...).activate()`. Activating that owner does not
open Studio, start a daemon or run a provider.

The public API exposes sanitized selected-host metadata, the existing native
connection chooser and independent projected Agent panel sessions. It exports no
password, local credential, pairing offer, raw SDK, URL or transport. Every
session follows selected-host changes through the existing selection bridge;
closing one releases only its listeners/client. It never disconnects another
surface or stops host tasks. Workspace trust is rechecked before API actions.

Agents can use their own panel, Explorer view and editor presentation. A panel
session supports the strictly parsed view actions and projected state; its
controller/host retain membership, grant, stale-selection and permission checks.
Studio and remote desktop feature opening is an explicit two-value allowlist.
There is no generic command or IPC dispatch.

This is new draft source in the WIP checkout. Existing Main acceptance and
candidate15 apply to their unchanged inputs. API/session tests, manifests,
types/architecture, browser and exact installed cross-extension acceptance need
fresh validation. Marketplace readiness remains disabled.
