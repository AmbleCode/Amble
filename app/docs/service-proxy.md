<!-- Modified by Amble Contributors. See app/MODIFICATIONS.md. -->

# Service Proxy

Amble proxies HTTP traffic to services running inside your workspaces. Localhost service URLs are always enabled; optional public aliases and a separate service-only listener can be layered on through config.

## How it works

When a `paseo.json` script of `"type": "service"` starts, Amble assigns it a local port and registers a route in the service proxy. Incoming requests whose `Host` header matches the script's generated hostname are forwarded to that port. HTTP requests, WebSocket upgrades, and service health checks select the reachable IPv4 or IPv6 loopback address. Services can bind to `127.0.0.1` or `::1` without changing their proxy URL.

The generated hostname is built from the script name, branch, and project:

```
<script>--<branch>--<project>.localhost
```

If the branch is `main` or `master`, the branch segment is omitted:

```
<script>--<project>.localhost
```

**Example:** a script named `dev` in the `miniweb` project on branch `feature/auth` would be reachable at:

```
dev--feature-auth--miniweb.localhost
```

Local and public routes use one combined leftmost label (`script--branch--project`). This keeps the hostname compatible with normal single-level wildcard DNS and TLS. If the combined label would exceed DNS's 63-character label limit, Amble truncates it with a deterministic hash suffix to avoid collisions.

## Managing workspace scripts

Configured `paseo.json` scripts can be managed without addressing their backing terminal directly:

```bash
paseo script ls [--cwd <path> | --workspace <workspace-id>]
paseo script start <name> [--cwd <path> | --workspace <workspace-id>]
paseo script stop <name> [--cwd <path> | --workspace <workspace-id>]
```

The commands return the same script metadata shown by the workspace: lifecycle, service port, proxy URLs, health, exit code, and supervised terminal ID. `stop` terminates the managed terminal rather than only removing the proxy route, so normal script lifecycle cleanup remains authoritative. MCP exposes matching `list_workspace_scripts`, `start_workspace_script`, and `stop_workspace_script` tools; those require an explicit workspace ID.

## Configuration

Add a `serviceProxy` block under `daemon` in `~/.paseo/config.json`:

```json
{
  "version": 1,
  "daemon": {
    "serviceProxy": {
      "listen": "0.0.0.0:8080",
      "publicBaseUrl": "https://paseoapps.my.domain.com"
    }
  }
}
```

| Field           | Required | Description                                                                                                                                                                                                                                                                                   |
| --------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `listen`        | No       | Starts the separate, public-only service listener. **Required for public links.** It never serves daemon routes and every `.localhost` alias needs a grant there. Without `publicBaseUrl` no grant can exist, so this listener refuses local aliases; local previews use the daemon listener. |
| `publicBaseUrl` | No       | Adds public service host aliases and public service links. Public links stay unmounted unless `listen` is set and the daemon listener is loopback-only or password-gated.                                                                                                                     |

`enabled` is accepted for old configs but no longer enables a mode. `enabled: false` suppresses optional `listen`/`publicBaseUrl` layers only; localhost service proxying remains always enabled.

## DNS and reverse proxy setup

For generated URLs to be reachable, you need wildcard DNS pointing to the machine running the Amble daemon.

**Example:** to expose services at `https://dev--miniweb.paseoapps.my.domain.com` where the daemon host is `10.1.1.1`:

1. Configure a wildcard DNS record:

   ```
   *.paseoapps.my.domain.com  →  10.1.1.1
   ```

2. Set `publicBaseUrl` to `https://paseoapps.my.domain.com` in your config.

3. Put a reverse proxy (nginx, Caddy, Traefik, etc.) in front of Amble and point it at the **service-only listener** (`serviceProxy.listen`, port 8080 in the examples), never at the daemon listener. The proxy forwards the `Host` header unchanged so the service proxy can route to the correct service; rewriting it breaks routing. The public listener has no daemon routes and treats every `.localhost` alias as public, so a same-host proxy cannot use a local alias without a grant.

Keep the daemon listener loopback-only (`127.0.0.1:6777`, the default) or password-gated. If `publicBaseUrl` is set without a dedicated `listen` listener, or the daemon listener is exposed without a password, Amble leaves public links unmounted and logs `PUBLIC_LINK_NOT_MOUNTED`; the desktop reports the host as unsupported. Local previews continue to use the daemon listener's `.localhost` aliases; on the public listener a `.localhost` alias needs a grant and is not a substitute for local preview.

Public service URLs expose the workspace service itself. Daemon password authentication protects daemon APIs; it does not protect proxied dev services.

If the same reverse proxy serves the daemon web UI over HTTPS, it must also set `X-Forwarded-Proto` so the web UI can auto-connect with `wss://`. The daemon trusts forwarded headers from loopback proxies by default. If your proxy reaches the daemon from another address, configure the proxy ranges explicitly:

```json
{
  "version": 1,
  "daemon": {
    "trustedProxies": ["loopback", "172.16.0.0/12"]
  }
}
```

`PASEO_TRUSTED_PROXIES` accepts the same comma-separated values, for example `loopback,172.16.0.0/12`. Use `true` only when the final trusted proxy overwrites client-supplied `X-Forwarded-*` headers.

Nginx example. The catch-all `default_server` must reject anything outside the public service namespace, so an unmatched or attacker-chosen `Host` is never forwarded to the service listener:

```nginx
# Reject every Host outside the public service namespace.
server {
    listen 443 ssl default_server;
    server_name _;
    ssl_certificate     /etc/letsencrypt/live/paseoapps.my.domain.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/paseoapps.my.domain.com/privkey.pem;
    return 444;
}

server {
    listen 443 ssl;
    server_name *.paseoapps.my.domain.com;

    location / {
        proxy_pass http://10.1.1.1:8080;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }
}
```

The service listener is the only proxy target. Do not point this block at the daemon listener (`6777`): the daemon listener serves the app and its APIs, not the public service namespace.

Nginx's `$host` drops the port. If you terminate on a non-default port, use `$http_host` instead so the port survives — that is what "forwards the `Host` header unchanged" means here.

## Local aliases and proxy headers

The daemon listener serves a `.localhost` alias only to this computer, so a peer that is not loopback is refused. The dedicated service-only listener treats every `.localhost` alias as public: it needs a grant there, and is refused when no grant can exist. On the daemon listener a local alias is also refused when the request carries `Forwarded`, `Via`, `X-Forwarded-*`, `X-Real-IP`, `X-Client-IP`, `X-Cluster-Client-IP`, `X-Original-Forwarded-For`, `Forwarded-For`, `Fastly-Client-IP`, `CF-Connecting-IP` or `True-Client-IP`, even from a loopback peer. A proxy whose headers Amble does not recognize is outside the supported public topology because its connection is indistinguishable from a local browser on the same machine.

Public-link attempt limits use the resolved client address. A proxy must overwrite or append the client address (the nginx example uses `$proxy_add_x_forwarded_for`); a proxy that forwards a client-supplied `X-Forwarded-For` unchanged lets clients rotate limiter buckets. `trustedProxies: true` trusts every direct client's forwarded header, so use it only behind a proxy that overwrites it. WebSocket upgrades still key the limiter on the socket peer, which is coarse but not bypassable.

## Forwarded headers

Amble sets these when it forwards a request to a workspace service:

| Header              | Value                                                                                                                                   |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `X-Forwarded-Host`  | The `Host` header verbatim, including the port when the client used one                                                                 |
| `X-Forwarded-Proto` | The request scheme (`http` on the WebSocket upgrade path)                                                                               |
| `X-Forwarded-For`   | The immediate peer address. Replaces any existing chain, so behind your own reverse proxy this is the proxy's address, not the client's |
| `X-Forwarded-Port`  | The port from the `Host` header when it has one, otherwise whatever your proxy already set                                              |

`X-Forwarded-Port` follows the same trust rule as `X-Forwarded-Host`: the authority Amble observed wins. When the `Host` header carries a port, that port is reported and replaces any inbound `X-Forwarded-Port`, so a client cannot forge one. When `Host` carries no port there is nothing to observe, so a value your reverse proxy set survives untouched — that is the case where nginx's `$host` drops the port and `X-Forwarded-Port` is the only source. Amble never derives the port from the scheme. Any other `X-Forwarded-*` header your proxy sends is passed through untouched.

Services that build absolute URLs should prefer `Host` or `X-Forwarded-Host`.

### The forwarded authority is not authenticated

Route lookup normalizes the port away before matching a service hostname, so a client can address the daemon with any port in `Host` and still reach the service. That port is what lands in `X-Forwarded-Host` and `X-Forwarded-Port`. Amble also does not check whether an inbound `X-Forwarded-Port` came from a proxy in `trustedProxies` — when `Host` carries no port, a client-supplied value is passed through.

Treat the forwarded authority as client-influenced input. A service that builds password reset links, absolute redirects, or cached URLs from it should pin its own public origin in configuration rather than deriving one from request headers. This is not specific to `X-Forwarded-Port`: the `Host` header has always carried a client-chosen port.

## Environment variables

The listen address and public base URL can also be set via environment variables, which take precedence over `config.json`:

| Variable                              | Description                                                               |
| ------------------------------------- | ------------------------------------------------------------------------- |
| `PASEO_SERVICE_PROXY_ENABLED`         | Compatibility shim; `false` suppresses optional public/listen layers only |
| `PASEO_SERVICE_PROXY_LISTEN`          | Starts the optional service-only listener, e.g. `0.0.0.0:8080`            |
| `PASEO_SERVICE_PROXY_PUBLIC_BASE_URL` | Adds public service aliases and links                                     |
