import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import type { TrustedAccountAuthFlow } from "./controller.js";
import { AuthClientError } from "../../../integrations/supabase/index.js";

/** The bounded link the success page hands back to the running app. */
export const ACCOUNT_RETURN_LINK = "amble://account#signed-in";

/**
 * The loopback success page. It is a fixed document with no interpolated input,
 * and it exists only to hand the browser back to the running app: the script
 * attempts the account-return deep link (see `account-deep-link.ts`) and the
 * anchor is the manual fallback when the browser blocks that attempt.
 */
const ACCOUNT_RETURN_PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Return to Amble</title>
<style>
  :root { color-scheme: light dark; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center;
    font: 16px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
  main { max-width: 24rem; padding: 2rem; text-align: center; }
  h1 { font-size: 1.25rem; }
</style>
</head>
<body>
<main>
  <h1>Return to Amble</h1>
  <p>Amble is checking your sign-in. You will see the result in the app.</p>
  <p><a href="${ACCOUNT_RETURN_LINK}">Open Amble</a></p>
  <p>You can close this tab.</p>
</main>
<script>window.location.href = "${ACCOUNT_RETURN_LINK}";</script>
</body>
</html>`;

/** A temporary loopback receiver. Created only by an explicit OAuth sign-in action. */
export function createAccountBrowserFlow(
  projectUrl: string,
  openExternal: (url: string) => Promise<void>,
): TrustedAccountAuthFlow {
  return {
    async prepare(signal) {
      if (signal.aborted) throw new AuthClientError();
      const callbackPath = `/account/callback/${randomBytes(24).toString("hex")}`;
      let expected: URL | undefined;
      let settled = false;
      let resolve!: (url: string) => void;
      let reject!: (error: Error) => void;
      const result = new Promise<string>((yes, no) => {
        resolve = yes;
        reject = no;
      });
      // Abort may arrive before complete() starts awaiting this promise.
      void result.catch(() => undefined);
      const stop = () => {
        if (!settled) {
          settled = true;
          reject(new AuthClientError());
        }
        server.close();
        server.closeAllConnections();
      };
      const server = createServer((req, res) => {
        res.setHeader("Cache-Control", "no-store");
        res.setHeader(
          "Content-Security-Policy",
          "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-ancestors 'none'",
        );
        res.setHeader("Referrer-Policy", "no-referrer");
        res.setHeader("X-Content-Type-Options", "nosniff");
        let valid = false;
        let url: URL | undefined;
        try {
          if (
            !expected ||
            settled ||
            req.method !== "GET" ||
            req.headers.host !== expected.host ||
            !req.url ||
            req.url.length > 4096
          )
            throw new Error();
          url = new URL(req.url, expected.origin);
          valid =
            url.origin === expected.origin &&
            url.pathname === expected.pathname &&
            url.searchParams.getAll("state").length === 1 &&
            url.searchParams.get("state") === expected.searchParams.get("state") &&
            url.searchParams.getAll("code").length === 1 &&
            /^[a-f0-9-]{36}$/i.test(url.searchParams.get("code") ?? "") &&
            [...url.searchParams.keys()].every((key) => key === "state" || key === "code");
        } catch {
          /* Public denial only; never echo the callback or its code. */
        }
        if (!valid || !url) {
          res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
          res.end("Sign-in callback not accepted.");
          return;
        }
        settled = true;
        // Plain text told the user to switch back to the app on their own. Serve the
        // return page instead, so the browser hands focus back to Amble.
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(ACCOUNT_RETURN_PAGE);
        resolve(url.href);
      });
      server.requestTimeout = 5000;
      server.headersTimeout = 5000;
      server.maxConnections = 8;
      server.on("error", () => stop());
      signal.addEventListener("abort", stop, { once: true });
      try {
        await new Promise<void>((done, fail) => {
          const error = () => fail(new AuthClientError());
          server.once("error", error);
          server.listen(0, "127.0.0.1", () => {
            server.off("error", error);
            done();
          });
        });
        if (signal.aborted) throw new AuthClientError();
        const address = server.address();
        if (!address || typeof address === "string") throw new AuthClientError();
        const redirectUrl = `http://127.0.0.1:${address.port}${callbackPath}`;
        let started = false;
        return {
          redirectUrl,
          async complete(input) {
            if (started || input.signal.aborted || signal.aborted) throw new AuthClientError();
            started = true;
            const target = new URL(input.redirectUrl);
            const base = new URL(redirectUrl);
            if (
              target.origin !== base.origin ||
              target.pathname !== base.pathname ||
              !target.searchParams.get("state") ||
              target.hash
            )
              throw new AuthClientError();
            expected = target;
            if (!input.authorizationUrl) throw new AuthClientError();
            const authorization = new URL(input.authorizationUrl);
            if (
              authorization.origin !== projectUrl ||
              authorization.pathname !== "/auth/v1/authorize" ||
              authorization.username ||
              authorization.password ||
              authorization.searchParams.get("redirect_to") !== target.href
            )
              throw new AuthClientError();
            await openExternal(authorization.href);
            return result;
          },
          async dispose() {
            signal.removeEventListener("abort", stop);
            stop();
          },
        };
      } catch {
        signal.removeEventListener("abort", stop);
        stop();
        throw new AuthClientError();
      }
    },
  };
}
