<!-- Modified by Amble Contributors. See app/MODIFICATIONS.md. -->

# Daemon permissions

The daemon authorizes principals with semantic permissions. RPC names and protocol namespaces are not authority.

## Model

```text
principal -> grants
    |
    +-- authenticated by a device or service credential
    `-- opens a session with equal or narrower authority
```

A principal is the durable identity the daemon authorizes. A credential proves that a device or service represents it. Keep them separate so you can rotate credentials, attach more than one device, and revoke a Hub user without inventing daemon user accounts.

A pairing invitation is neither. It is an expiring, single-use exchange that creates a principal and credential with the permissions selected by its issuer.

## Permissions

| Permission          | Authority                                                                  |
| ------------------- | -------------------------------------------------------------------------- |
| `daemon.read`       | Daemon status, diagnostics, configuration, and provider information        |
| `daemon.manage`     | Restart, update, configuration changes, providers, skills, and plugins     |
| `tunnel.manage`     | Relay, Hub, service tunnel, and public endpoint relationships              |
| `access.manage`     | Pairing invitations, principals, credentials, grants, and revocation       |
| `workspace.read`    | Projects, workspaces, agents, timelines, files, diffs, and terminal output |
| `workspace.write`   | Prompts, agent control, files, terminals, git operations, and scripts      |
| `workspace.manage`  | Create, rename, archive, and remove projects and workspaces                |
| `automation.manage` | Schedules, heartbeats, and loops                                           |
| `hub.execute`       | Agent lifecycle, workspace titling, observation, and recovery              |

Agents and terminals use workspace authority. Both can execute code and mutate the workspace, so separate write permissions would claim an isolation boundary the daemon cannot enforce.

Connected-host management uses `tunnel.manage`; source-owned connection and metadata replacement
requires the producer or `access.manage`. Routed operations retain both caller and link authority,
see [Connected hosts](connected-hosts.md#ownership-and-authority).

Owner, operator, and viewer are UI presets expanded into explicit permissions. Do not persist them as roles. Adding a permission must not silently widen an existing principal. [MCP Server](mcp-server.md) tokens, sign-in approvals, and approval codes follow the same rule with their own presets.

Permissions are additive allows. Missing authority denies the operation. Do not add deny precedence.

## External control profile

`external-control` is a named caller scope over the existing tool catalog for external MCP clients and CLI callers (Claude Desktop, Cursor and similar). It is not a permission, a principal, a credential or a role. It adds no tool, and a session may carry it only as a narrowing of a full-access owner session that already holds the grants for each allowlisted operation.

Its ceiling is `daemon.read` for host and provider metadata, `workspace.read` and `workspace.write`. It never holds `workspace.manage`, `daemon.manage`, `tunnel.manage`, `access.manage`, `automation.manage` or `hub.execute`.

The profile can discover hosts, workspaces, agents, providers, workspace scripts and Bots metadata, and can create an agent in an existing workspace, send a prompt and cancel a run. It cannot approve or answer a permission request, prepare or apply an owner grant, publish, archive, remove or delete anything, create a workspace, start a terminal or script, manage a computer, or read or write a credential. Approvals stay direct owner actions under ADR-0108 and ADR-0143.

An app-only viewer is already narrower and never receives this profile. A client's local hiding of a tool is not enforcement; the host enforces the profile by not registering the tool for that session. See [ADR-0144](../../docs/adr/0144-external-control-profile.md) for the exact allowlist and its limits.

## Daemon password and pairing

A client on another computer reaches the daemon directly only when a daemon password is set, or through Amble pairing. With no password the daemon refuses every network WebSocket and every password-protected HTTP route. Pairing does not use the password, and changing or removing it leaves paired devices connected.

A password session holds every daemon permission, as the single owner. Because it is not a paired device, the daemon also treats it as remote: it cannot manage paired devices or invitations, use saved password managers or site logins, define Publish scripts, or use personal code-plan accounts. These limits are not a sandbox. A session that can run terminals can change anything the daemon's operating-system user can.

A password is sent to the daemon as typed. Over an untrusted network use TLS or a VPN such as Tailscale; pairing is encrypted end to end on its own. Passwords are stored as bcrypt hashes, limited to 72 bytes, and repeated failures are slowed for everyone.

## Resources

Permissions are daemon-wide today. Future grants may select workspaces or agents, but operation classification remains inside the authorization module:

```ts
type Grant = {
  permission: Permission;
  resource: { kind: "daemon" } | { kind: "workspace"; ids: string[] };
};
```

A delegating principal can grant only authority it already possesses. A session may attenuate its principal's grants but cannot widen them.

Workspace-scoped grants require every resource-bearing operation and outbound observation to enforce the same workspace boundary. File preview currently accepts any daemon-readable regular file outside daemon state (see [SECURITY.md](../SECURITY.md#local-daemon-trust-boundary)), so it must gain resource enforcement before workspace-specific access ships.

## Hub

The Hub authenticates as a service principal. Its locally selected grants decide whether it may execute agents, manage the daemon, manage tunnels, or manage access.

Hub user and role identifiers remain opaque external subjects. The Hub may create and revoke linked daemon principals when granted `access.manage`; the daemon does not interpret accounts, organizations, or roles.

Hub enrollment and permission updates exchange these semantic permissions directly. Legacy persisted Hub relationships that contain `hub.execution.*` migrate once to `hub.execute` when the daemon loads them; new relationships never persist or emit transport scopes as authority.
