# Security policy

## Reporting a vulnerability

**Do not open a public issue, pull request or discussion about a vulnerability.**

Use private vulnerability reporting: on this repository's **Security** tab, choose **Report a
vulnerability**
([direct link](https://github.com/AmbleCode/Amble/security/advisories/new)). If you cannot use it,
email [support@lyrestudio.net](mailto:support@lyrestudio.net).

Please include:

- what you can do that you should not be able to do;
- the steps to reproduce it, with the platform and version or commit;
- what an attacker needs first, such as network access, a paired device or an installed plugin.

Do not include other people's data or live credentials.

We aim to acknowledge a report within 3 working days and to send our assessment and a rough
timeline within 10. We credit reporters in the advisory unless they prefer otherwise. Please give
us a reasonable chance to ship a fix before you publish. We will not take legal action against
good-faith research that stays within this policy.

Test only against computers, accounts and data that are yours. Testing the hosted services operated
for Amble is limited to your own account, without disrupting them or reaching anyone else's data.

## Supported versions

Fixes are made on the default branch and ship in the next release. Older releases are not patched
separately.

## What the software does and does not protect

- The daemon listens on `127.0.0.1:6777` by default. A password is optional
  (`PASEO_PASSWORD`, or `auth.password` in the daemon configuration). Without one, assume that
  anything able to reach the daemon's socket can control it. If you expose it beyond your own
  computer, restricting that access is your responsibility.
- The password applies to TCP connections, including `localhost`. The desktop app, the command
  line and the VS Code extension on the same computer use a private endpoint instead, published as
  `ownerEndpoint` in the daemon's PID file. A connection over it has owner access with no password.
  There is no file token any more.
  - On macOS and Linux it is a socket with mode `0600` in a `0700` directory owned by the daemon's
    user. Other users cannot connect.
  - On Windows it is a named pipe with a new random name on each start, using the default pipe
    permissions. The password is not asked for over it, so treat accounts that can reach the
    pipe, including administrators of the computer, as able to control the daemon.
- A daemon the desktop app starts on a private pipe or socket also listens on `127.0.0.1:6777`,
  as Paseo's does on its own port. It behaves like any TCP daemon on loopback. **Without a daemon
  password, every program and every account on the computer can open that port, control Amble and
  run commands as you.** Set a daemon password to restrict it, or `AMBLE_DESKTOP_LOOPBACK=0` to
  close it. A tunnel or proxy that forwards to this port passes that access on, so set a password
  before using one. Another program that takes the port first would receive what you send to it,
  including the password.
- A client with full access to a daemon is a trusted operator of the user account the daemon runs
  as.
- Traffic that goes through a relay is encrypted between the client and the daemon. The daemon
  requires the protected mode, which has replay protection, so some older versions of Amble cannot
  connect through a relay until they are updated. Setting `daemon.relay.requireProtectedSecurity` to `false` admits them in a
  legacy mode without that protection. See
  [relay endpoint security](app/docs/relay-endpoint-security.md).
- **Amble permissions are off by default.** With them off, your own agents and Bots run without
  Amble's approval cards or limits, saved deny rules, its sandbox or your spend limit, and their
  browsers and tool servers can reach your computer and local network. Turn them on under
  Settings > Permissions. A report that depends on a check they control should say they were on.
- Agents, plugins, extensions and project scripts run code on your computer. Do not rely on Amble
  to sandbox them. Install and run only what you trust.
- Operating system permissions apply to the Amble applications as a whole. Do not rely on Amble to
  enforce device permissions separately for each project.
- Plan and feature limits that are checked only by code in this repository can be changed by anyone
  who builds it. They are not a security control.

## Scope

Reports we want include:

- controlling or reading from a daemon without being paired or authenticated;
- a paired client doing something its granted permissions should refuse, or keeping access after
  it was revoked;
- breaking the encryption or pairing used for relayed connections;
- code running on the host because someone opened or previewed content, without choosing to run it;
- credentials or private content leaking into logs, diagnostics or exported files.

Out of scope:

- actions of an agent, plugin or script that you chose to run, within your own user account;
- attacks that need an already unlocked computer or phone, or physical access to it;
- changing a local limit in your own build;
- vulnerabilities in third-party agents, services or dependencies that Amble does not introduce.
  Report those to their maintainers, and tell us if Amble needs an update.

For anything that is not a vulnerability, see [SUPPORT.md](SUPPORT.md). To work on Amble, see
[CONTRIBUTING.md](CONTRIBUTING.md).
