<!-- Modified by Amble Contributors. See app/MODIFICATIONS.md. -->

# Amble product

> Modified by Amble on 2026-09-19: describe this fork's product and scope.
> Upstream license and attribution remain in [LICENSE](../LICENSE).

Amble combines agent development tools with interactive app previews on paired
computers and phones. The desktop application is Amble. Projects and agent
processes run on the selected host; each host authorizes access to its own projects.

## Agent and Studio composition

Agent controls and app previews can be used together with independent lifecycles.
An app preview does not require a coding agent. Stopping an agent must not stop an
unrelated preview. Optional desktop-video is a separate extension, not the delivery
mechanism for core interactive client previews.

Preserve provider choice and local development without a cloud account. Pairing
alone does not grant more than the paired kind (Owner or Viewer). App-only viewers can interact with explicitly
shared apps; source, terminals, agents and host settings require their own authority.

Plans (owner decision 2026-11-17): Amble Free, Premium, Pro, Business and Enterprise.
Amble AI (hosted inference) is removed; people bring their own provider keys or CLI
agents. Free costs Amble nothing, so remote relay, hosted Cloud and relayed remote
desktop/preview are paid; Free people set up remote access themselves. Pro includes
Amble Cloud. See [Design.md](../../Design.md) and
[the removal record](../../docs/implementation/amble-ai-removal-complete-20261117.md).

The repository [Design.md](../../Design.md), [product requirements](../../docs/prds/amble-studio-local-app-runtime-v1.0-prd.md)
and [current status](../../docs/plan/current-status.md) own product direction and
verification status. Design intent does not establish installed-device or deployed
service acceptance.

## Extensibility and user control

Use the existing host orchestration, workspace and script workflows through their
public entry points. Keep Marketplace and Extensions navigation, and preserve user
data and implemented capabilities during migration. The [architecture guide](architecture.md)
describes the imported runtime; Amble's [migration record](../../docs/architecture/modular-migration.md)
records its adaptations and current ownership.

Host plugins are trusted, unsandboxed code, not permission boundaries. Read
[plugin guidance](plugins.md) before using their APIs. Public customer guides live
in [Amble documentation](https://lyrestudio.net/docs/index.html).

## Origin and licensing

Parts of the application come from Apache-2.0 software,
with its Apache-2.0 license, copyright and component-specific notices preserved.
That attribution describes the origin of the code; the product is Amble. See the
[legal notice policy](../../legal/README.md) for the distinction between imported
material and Amble's original code. Upstream release services, author policies and
historical documentation do not describe Amble's release status or hosted services.
