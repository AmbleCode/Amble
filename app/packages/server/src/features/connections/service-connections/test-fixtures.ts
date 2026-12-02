import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach } from "vitest";
import { createServiceConnectionsService, type ServiceConnectionsService } from "./service.js";

export function connectionFixture() {
  const homes: string[] = [];
  const services: ServiceConnectionsService[] = [];
  afterEach(async () => {
    await Promise.all(services.splice(0).map((service) => service.dispose()));
    for (const home of homes.splice(0)) rmSync(home, { recursive: true, force: true });
  });
  return {
    home() {
      const home = mkdtempSync(path.join(os.tmpdir(), "amble-connections-"));
      homes.push(home);
      return home;
    },
    service(options: Parameters<typeof createServiceConnectionsService>[0]) {
      const service = createServiceConnectionsService(options);
      services.push(service);
      return service;
    },
  };
}

export function tokenResponse(scope = "https://www.googleapis.com/auth/gmail.readonly") {
  return Response.json({
    access_token: "test-access-secret",
    refresh_token: "test-refresh-secret",
    expires_in: 3600,
    token_type: "Bearer",
    scope,
  });
}

export function callbackFrom(authorizationUrl: string, code = "synthetic-code") {
  const authorization = new URL(authorizationUrl);
  const callback = new URL(authorization.searchParams.get("redirect_uri")!);
  callback.searchParams.set("state", authorization.searchParams.get("state")!);
  callback.searchParams.set("code", code);
  return callback;
}
