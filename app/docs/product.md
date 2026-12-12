<!-- Modified by Amble Contributors. See app/MODIFICATIONS.md. -->

# Amble product

> Modified by Amble on 2026-09-19: describe this fork's product and scope.
> Upstream license and attribution remain in [LICENSE](../LICENSE).

Amble combines agent development tools with interactive app previews on paired
computers and phones. The desktop application is Amble. Projects and agent
processes run on the selected host; each host authorizes access to its own projects.

## Agent and preview composition

Agent controls and app previews can be used together with independent lifecycles.
An app preview does not require a coding agent. Stopping an agent must not stop an
unrelated preview. Video Editor is a separate add-on, not the delivery mechanism for
core interactive client previews.

Preserve provider choice and local development without a cloud account. Pairing
alone does not grant more than the paired kind (Owner or Viewer). App-only viewers can interact with explicitly
shared apps; source, terminals, agents and host settings require their own authority.

Plans: Amble Free, Premium, Pro, Business and Enterprise.
Amble AI (hosted inference) is removed; people bring their own provider keys or CLI
agents. Free includes no hosted service, so remote relay, hosted Cloud and relayed
remote desktop or preview are paid; on Free, people set up remote access themselves.
Pro includes Amble Cloud. Hosted services have their own terms.

This repository owns what the product does: the code, its tests and the release
notes describe current behaviour and what has been verified. Design intent does not
establish installed-device or deployed-service acceptance.

## Extensibility and user control

Use the existing host orchestration, workspace and script workflows through their
public entry points. Keep Plugins and Extensions navigation, and preserve user
data and implemented capabilities during migration. The [architecture guide](architecture.md)
describes the runtime Amble builds on and how Amble composes its own features on top
of it.

Host plugins are trusted, unsandboxed code, not permission boundaries. Read
[plugin guidance](plugins.md) before using their APIs. Public customer guides live
in [Amble documentation](https://lyrestudio.net/docs/index.html).

## Origin and licensing

Parts of the application come from Apache-2.0 software,
with its Apache-2.0 license, copyright and component-specific notices preserved.
That attribution describes the origin of the code; the product is Amble. See
[legal/third-party-notices.txt](../../legal/third-party-notices.txt) for the
distinction between imported material and Amble's original code. Upstream release services, author policies and
historical documentation do not describe Amble's release status or hosted services.
