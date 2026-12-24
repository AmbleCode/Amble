import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, onTestFinished } from "vitest";
import { ServiceConnectionSummarySchema } from "@amble/protocol/messages";
import { OAUTH_SERVICES, TOKEN_SERVICES } from "./catalog.js";
import { contentOperations } from "./oauth/adapters.js";
import { AMBLE_OAUTH_CLIENTS, shippedOAuthClients } from "./oauth/default-clients.js";
import { loadOAuthClients, saveOAuthClients } from "./oauth/clients.js";
import { createOAuthCredentialStore } from "./oauth/storage.js";
import { connectionFixture } from "./test-fixtures.js";

describe("Connections catalog and authority", () => {
  const fixture = connectionFixture();
  it("ships a registration only when the build or this computer supplies its client ID", () => {
    expect(shippedOAuthClients({}, {})).toEqual({});
    const built = { googleClientId: "built", googleClientSecret: "built-synthetic" };
    expect(shippedOAuthClients({}, built)).toEqual({
      google: { clientId: "built", clientSecret: "built-synthetic" },
    });
    // Google cannot finish a sign-in without the secret, so an ID alone offers nothing.
    expect(shippedOAuthClients({}, { googleClientId: "built" })).toEqual({});
    // A local ID is never paired with the build's secret.
    expect(shippedOAuthClients({ AMBLE_GOOGLE_OAUTH_CLIENT_ID: "local" }, built)).toEqual({});
    expect(
      shippedOAuthClients(
        {
          AMBLE_GOOGLE_OAUTH_CLIENT_ID: "local",
          AMBLE_GOOGLE_OAUTH_CLIENT_SECRET: "local-synthetic",
          AMBLE_MICROSOFT_OAUTH_CLIENT_ID: " ms ",
        },
        built,
      ),
    ).toEqual({
      google: { clientId: "local", clientSecret: "local-synthetic" },
      microsoft: { clientId: "ms" },
    });
  });
  it("lists configured and unavailable services, with existing token readers and no invented connection", async () => {
    const service = fixture.service({
      ambleHome: fixture.home(),
      isAuthorized: () => true,
      clients: { google: { clientId: "test" } },
    });
    const connections = service.list();
    expect(connections).toHaveLength(27);
    for (const connection of connections)
      expect(ServiceConnectionSummarySchema.safeParse(connection).success).toBe(true);
    for (const connection of connections)
      expect(connection.contentReadable).toBe(
        connection.authKind === "oauth"
          ? contentOperations(connection.providerId).length > 0
          : undefined,
      );
    expect(connections.find((connection) => connection.providerId === "gmail")).toMatchObject({
      status: "not_connected",
    });
    expect(connections.find((connection) => connection.providerId === "google-docs")).toMatchObject(
      {
        category: "files",
        authKind: "oauth",
        status: "not_connected",
      },
    );
    expect(connections.find((connection) => connection.providerId === "sharepoint")).toMatchObject({
      category: "files",
      status: "unavailable",
      unavailableReason: "oauth_not_configured",
    });
    expect(
      connections.find((connection) => connection.providerId === "microsoft-todo"),
    ).toMatchObject({
      category: "projects",
      status: "unavailable",
      unavailableReason: "oauth_not_configured",
    });
    expect(connections.find((connection) => connection.providerId === "outlook")).toMatchObject({
      status: "unavailable",
      unavailableReason: "oauth_not_configured",
    });
    expect(connections.find((connection) => connection.providerId === "slack")).toMatchObject({
      authKind: "token",
      status: "not_connected",
    });
    expect(await service.start("outlook")).toMatchObject({
      status: "error",
      code: "oauth_not_configured",
    });
    expect(await service.start("not-a-service")).toMatchObject({
      status: "error",
      code: "unknown_provider",
    });
    expect(await service.start("slack")).toMatchObject({ status: "error", code: "unsupported" });
  });
  it("does not offer Google sign-in in a build with no client secret", async () => {
    const builtWithoutSecret = shippedOAuthClients(
      {},
      { googleClientId: "built", microsoftClientId: "built" },
    );
    expect(builtWithoutSecret.google).toBeUndefined();
    const service = fixture.service({
      ambleHome: fixture.home(),
      isAuthorized: () => true,
      clients: builtWithoutSecret,
    });
    expect(service.list().find((connection) => connection.providerId === "gmail")).toMatchObject({
      status: "unavailable",
      unavailableReason: "oauth_not_configured",
    });
    expect(service.list().find((connection) => connection.providerId === "outlook")).toMatchObject({
      status: "not_connected",
    });
    expect(await service.start("gmail")).toMatchObject({ code: "oauth_not_configured" });
  });
  it("offers sign-in for both vendors in a build that has their registrations", () => {
    const service = fixture.service({
      ambleHome: fixture.home(),
      isAuthorized: () => true,
      clients: shippedOAuthClients(
        {},
        {
          googleClientId: "built",
          googleClientSecret: "built-synthetic",
          microsoftClientId: "built",
        },
      ),
    });
    for (const providerId of ["gmail", "outlook"])
      expect(
        service.list().find((connection) => connection.providerId === providerId),
      ).toMatchObject({ status: "not_connected" });
  });
  it("does not offer Reconnect for an expired sign-in this build cannot renew", () => {
    const home = fixture.home();
    createOAuthCredentialStore(home).write("gmail", {
      accessToken: "synthetic",
      expiresAt: 1,
      scopes: [],
      connectedAt: new Date(0).toISOString(),
    });
    const service = fixture.service({ ambleHome: home, isAuthorized: () => true, clients: {} });
    expect(service.list().find((connection) => connection.providerId === "gmail")).toMatchObject({
      status: "needs_reauth",
      unavailableReason: "oauth_not_configured",
    });
  });
  it("lets a host's own client file win over the shipped registration", () => {
    const home = fixture.home();
    saveOAuthClients(home, "google", { clientId: "host-client", clientSecret: "host-synthetic" });
    expect(loadOAuthClients(home).google).toEqual({
      clientId: "host-client",
      clientSecret: "host-synthetic",
    });
  });
  it("saves an OAuth client on this computer and makes that vendor connectable", () => {
    // An official build with a Google registration and none for Microsoft.
    const before = { ...AMBLE_OAUTH_CLIENTS };
    delete AMBLE_OAUTH_CLIENTS.microsoft;
    AMBLE_OAUTH_CLIENTS.google = { clientId: "shipped-google" };
    onTestFinished(() => {
      delete AMBLE_OAUTH_CLIENTS.google;
      Object.assign(AMBLE_OAUTH_CLIENTS, before);
    });
    const home = fixture.home();
    const service = fixture.service({ ambleHome: home, isAuthorized: () => true });
    const clientsFile = path.join(home, "service-connections", "oauth-clients.json");
    const readClients = () => JSON.parse(readFileSync(clientsFile, "utf8"));
    const find = (providerId: string) =>
      service.list().find((connection) => connection.providerId === providerId);

    // Google ships with the build, so it is connectable without a host file.
    expect(find("gmail")).toMatchObject({ status: "not_connected" });
    // Without a registration, a vendor stays unavailable until the host adds one.
    expect(find("outlook")).toMatchObject({
      status: "unavailable",
      unavailableReason: "oauth_not_configured",
    });

    expect(
      service.saveClient({
        providerId: "outlook",
        clientId: "ms-client",
        clientSecret: " s3cret ",
      }),
    ).toMatchObject({ status: "saved" });
    // The shipped registration is not copied into the host file.
    expect(readClients()).toEqual({
      microsoft: { clientId: "ms-client", clientSecret: "s3cret" },
    });
    // The memoized client config is replaced, so the whole vendor becomes connectable.
    expect(find("microsoft-calendar")).toMatchObject({ status: "not_connected" });

    expect(service.saveClient({ providerId: "gmail", clientId: "  client-123  " })).toMatchObject({
      status: "saved",
      connection: { providerId: "gmail", status: "not_connected" },
    });
    expect(readClients()).toEqual({
      microsoft: { clientId: "ms-client", clientSecret: "s3cret" },
      google: { clientId: "client-123" },
    });

    expect(service.saveClient({ providerId: "gmail", clientId: "   " })).toMatchObject({
      status: "error",
      code: "invalid_client",
    });
    expect(service.saveClient({ providerId: "slack", clientId: "x" })).toMatchObject({
      status: "error",
      code: "unsupported",
    });
    expect(service.saveClient({ providerId: "not-a-service", clientId: "x" })).toMatchObject({
      status: "error",
      code: "unknown_provider",
    });
  });
  it("stores an owner-pasted access token and expires it on the provider's hour", () => {
    const home = fixture.home();
    let clock = Date.parse("2026-11-01T00:00:00.000Z");
    const service = fixture.service({
      ambleHome: home,
      isAuthorized: () => true,
      now: () => clock,
    });

    expect(
      service.saveAccessToken({ providerId: "gmail", accessToken: " ya29.test-token " }),
    ).toMatchObject({
      status: "saved",
      connection: { providerId: "gmail", status: "connected" },
    });
    expect(createOAuthCredentialStore(home).read("gmail")).toMatchObject({
      accessToken: "ya29.test-token",
      scopes: [],
    });

    clock += 56 * 60 * 1000;
    expect(service.list().find((connection) => connection.providerId === "gmail")).toMatchObject({
      status: "needs_reauth",
    });

    expect(service.saveAccessToken({ providerId: "gmail", accessToken: "   " })).toMatchObject({
      status: "error",
      code: "invalid_token",
    });
    for (const pasted of [
      "00000000-1111-2222-3333-444444444444",
      "{00000000-1111-2222-3333-444444444444}",
      '"00000000-1111-2222-3333-444444444444"',
      "123456-abc.apps.googleusercontent.com",
      "GOCSPX-synthetic-secret",
      "1//synthetic-refresh-token",
      "4/synthetic-sign-in-code",
      "person@example.com",
      "https://login.example.com/callback?code=synthetic",
    ])
      expect(
        service.saveAccessToken({ providerId: "outlook", accessToken: pasted }),
        pasted,
      ).toMatchObject({ status: "error", code: "invalid_token" });
    expect(createOAuthCredentialStore(home).read("outlook")).toBeNull();
    for (const token of [
      "eyJ0eXAi.synthetic.signature",
      "EwBsynthetic!opaque*token$",
      "ya29.a/b+c=",
    ])
      expect(
        service.saveAccessToken({ providerId: "outlook", accessToken: token }),
        token,
      ).toMatchObject({ status: "saved" });

    expect(service.saveAccessToken({ providerId: "slack", accessToken: "x" })).toMatchObject({
      status: "error",
      code: "unsupported",
    });
  });
  it("reports expired/corrupt saved credentials as needs_reauth and disconnects without a configured OAuth client", () => {
    const home = fixture.home();
    const store = createOAuthCredentialStore(home);
    store.write("gmail", {
      accessToken: "secret",
      refreshToken: "refresh",
      expiresAt: 1,
      scopes: [],
      connectedAt: "2026-10-31T12:00:00.000Z",
    });
    const service = fixture.service({ ambleHome: home, isAuthorized: () => true, clients: {} });
    expect(service.list().find((connection) => connection.providerId === "gmail")?.status).toBe(
      "needs_reauth",
    );
    expect(service.disconnect("gmail").status).toBe("unavailable");
    expect(store.read("gmail")).toBeNull();
  });
  it("requests one read-only scope set per service so a new row cannot change another row's consent", () => {
    const providerIds = OAUTH_SERVICES.map((service) => service.providerId);
    expect(new Set(providerIds).size).toBe(providerIds.length);
    expect(providerIds).toEqual(expect.arrayContaining(["google-tasks", "google-contacts"]));
    expect(new Set(TOKEN_SERVICES.map((service) => service.providerId)).size).toBe(
      TOKEN_SERVICES.length,
    );
    const families = {
      google: "https://www.googleapis.com/auth/",
      microsoft: "https://graph.microsoft.com/",
    } as const;
    for (const service of OAUTH_SERVICES) {
      expect(service.scopes.length).toBeGreaterThan(0);
      for (const scope of service.scopes) {
        expect(scope.startsWith(families[service.family])).toBe(true);
        expect(scope.endsWith(".readonly") || /\.Read(\.All)?$/u.test(scope)).toBe(true);
      }
    }
    // Existing rows keep their exact scope so their previously granted consent stays valid.
    const scopes = (providerId: string) =>
      OAUTH_SERVICES.find((service) => service.providerId === providerId)?.scopes;
    expect(scopes("gmail")).toEqual(["https://www.googleapis.com/auth/gmail.readonly"]);
    expect(scopes("google-calendar")).toEqual([
      "https://www.googleapis.com/auth/calendar.readonly",
    ]);
    expect(scopes("google-drive")).toEqual(["https://www.googleapis.com/auth/drive.readonly"]);
    expect(scopes("outlook")).toEqual(["https://graph.microsoft.com/Mail.Read"]);
    expect(scopes("microsoft-calendar")).toEqual(["https://graph.microsoft.com/Calendars.Read"]);
    expect(scopes("onedrive")).toEqual(["https://graph.microsoft.com/Files.Read"]);
  });
  it("denies reads, starts, statuses and disconnects when caller authority is lost", async () => {
    let allowed = true;
    const service = fixture.service({
      ambleHome: fixture.home(),
      isAuthorized: () => allowed,
      clients: {},
    });
    allowed = false;
    expect(() => service.list()).toThrow("CONNECTIONS_ACCESS_DENIED");
    await expect(service.start("gmail")).rejects.toThrow("CONNECTIONS_ACCESS_DENIED");
    expect(() => service.status("unknown")).toThrow("CONNECTIONS_ACCESS_DENIED");
    expect(() => service.disconnect("gmail")).toThrow("CONNECTIONS_ACCESS_DENIED");
  });
});
