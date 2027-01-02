// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { expect, type Locator, type Page } from "@playwright/test";
import { startRelay } from "../../../../server/src/features/remote-routes/remote-access/relay-testing";
import { OWNER_PERMISSIONS } from "../../../../server/src/server/authorization/owner-permissions";
import { connectDaemonClient } from "./daemon-client-loader";
import { startIsolatedHostDaemon } from "./isolated-host-daemon";
import { ensureSettingsScopeOpen } from "./settings";

export interface LinkedHost {
  serverId: string;
  relayEndpoint: string;
  daemonPublicKeyB64: string;
}

/** A disposable host that pairing links can really enroll with, behind a local relay. */
export interface PairableHost {
  host: LinkedHost;
  /** A new single-use `/join` link, issued by the host itself. */
  issueLink(): Promise<string>;
  close(): Promise<void>;
}

interface PairingOfferClient {
  connect(): Promise<void>;
  close(): Promise<void>;
  getDaemonPairingOffer(options: {
    approval: { label: string; permissions: string[] };
  }): Promise<{ url: string }>;
}

export async function startPairableHost(): Promise<PairableHost> {
  const cleanups: (() => Promise<void> | void)[] = [];
  const close = async () => {
    for (const cleanup of cleanups.splice(0).toReversed()) await cleanup();
  };
  try {
    const relay = await startRelay(cleanups);
    const relayEndpoint = `127.0.0.1:${relay.port}`;
    const daemon = await startIsolatedHostDaemon("srv_link_confirmation", {
      mutableRelay: { enabled: true, endpoint: relayEndpoint },
    });
    cleanups.push(() => daemon.close());
    await relay.ready;
    const client = await connectDaemonClient<PairingOfferClient>({
      clientIdPrefix: "pairing-link",
      port: daemon.port,
    });
    cleanups.push(() => client.close());

    let issued = 0;
    const issueOffer = async () => {
      issued += 1;
      const { url } = await client.getDaemonPairingOffer({
        approval: { label: `Link ${issued}`, permissions: [...OWNER_PERMISSIONS] },
      });
      return url.slice(url.indexOf("#"));
    };
    const first = await issueOffer();
    const offer = JSON.parse(
      Buffer.from(first.slice("#offer=".length), "base64url").toString("utf8"),
    ) as { serverId: string; daemonPublicKeyB64: string };

    return {
      host: {
        serverId: offer.serverId,
        relayEndpoint,
        daemonPublicKeyB64: offer.daemonPublicKeyB64,
      },
      issueLink: async () => `/join${await issueOffer()}`,
      close,
    };
  } catch (error) {
    await close();
    throw error;
  }
}

/** The whole key in groups of four, the way the confirmation shows it. */
export function keyFingerprint(daemonPublicKeyB64: string): string {
  return daemonPublicKeyB64
    .replace(/[^A-Za-z0-9]/g, "")
    .replace(/(.{4})/g, "$1 ")
    .trim();
}

/** Loads the app from a pairing link, the way opening the link in a browser does. */
export async function openPairingLink(page: Page, link: string): Promise<void> {
  // Leave the link's page first so the link always loads the app from scratch.
  await page.goto("/");
  await page.goto(link);
}

/** Opens pages from a fresh document while retaining hosts saved through the UI. */
export async function reopenWithSavedHosts(page: Page, link: string): Promise<void> {
  for (const target of ["/", link]) {
    // The fixture otherwise replaces the registry on every document load.
    await page.evaluate(() => {
      const nonce = localStorage.getItem("@paseo:e2e-seed-nonce");
      if (!nonce) throw new Error("Expected the e2e seed nonce before reopening a pairing link.");
      localStorage.setItem("@paseo:e2e-disable-default-seed-once", nonce);
    });
    await page.goto(target);
  }
}

/** Adds a host to the saved list, as if it had been paired over this relay earlier. */
export async function saveHostBeforeOpening(
  page: Page,
  host: LinkedHost,
  label: string,
): Promise<void> {
  await page.goto("/");
  await page.evaluate(
    ({ saved, savedLabel }) => {
      const connection = {
        id: `relay:${saved.relayEndpoint}`,
        type: "relay",
        relayEndpoint: saved.relayEndpoint,
        useTls: false,
        daemonPublicKeyB64: saved.daemonPublicKeyB64,
      };
      const now = new Date().toISOString();
      localStorage.setItem(
        "@paseo:e2e-extra-hosts",
        JSON.stringify([
          {
            serverId: saved.serverId,
            label: savedLabel,
            connections: [connection],
            preferredConnectionId: connection.id,
            createdAt: now,
            updatedAt: now,
          },
        ]),
      );
    },
    { saved: host, savedLabel: label },
  );
}

/** The relay keys the browser has saved for a host; empty when the host is not saved. */
export async function savedRelayKeys(page: Page, serverId: string): Promise<string[]> {
  return page.evaluate((id) => {
    const hosts = JSON.parse(localStorage.getItem("@amble:daemon-registry") ?? "[]") as {
      serverId: string;
      connections: { type: string; daemonPublicKeyB64?: string }[];
    }[];
    return hosts
      .filter((host) => host.serverId === id)
      .flatMap((host) => host.connections)
      .flatMap((connection) =>
        connection.type === "relay" && connection.daemonPublicKeyB64
          ? [connection.daemonPublicKeyB64]
          : [],
      );
  }, serverId);
}

export async function continueInBrowser(page: Page): Promise<void> {
  await page.getByTestId("relay-link-continue-browser").click();
}

export function hostConfirmation(page: Page): Locator {
  return page.getByTestId("host-confirmation");
}

export async function expectHostConfirmationFor(page: Page, host: LinkedHost): Promise<void> {
  const sheet = hostConfirmation(page);
  await expect(sheet.getByText("Connect to this host?", { exact: true })).toBeVisible({
    timeout: 30_000,
  });
  await expect(sheet.getByTestId("host-confirmation-server-id")).toHaveText(host.serverId);
  await expect(sheet.getByTestId("host-confirmation-relay")).toHaveText(host.relayEndpoint);
}

/** The question an opened link asks when it would replace the access saved for a host. */
export async function expectReplaceAccessQuestion(page: Page, host: LinkedHost): Promise<void> {
  const sheet = hostConfirmation(page);
  await expect(sheet.getByText("Replace saved access?", { exact: true })).toBeVisible({
    timeout: 30_000,
  });
  await expect(sheet.getByTestId("host-confirmation-saved-host")).toContainText(host.serverId);
  await expect(sheet.getByTestId("host-confirmation-relay")).toHaveText(host.relayEndpoint);
}

export async function replaceSavedAccess(page: Page): Promise<void> {
  await hostConfirmation(page)
    .getByRole("button", { name: "Replace access", exact: true })
    .click();
  await expect(hostConfirmation(page)).toHaveCount(0);
}

/** The warning shown when a link names a saved host but carries a different daemon key. */
export async function expectHostIdentityChangedWarning(
  page: Page,
  expected: { savedHost: string; savedKey: string; newKey: string; relayEndpoint: string },
): Promise<void> {
  const sheet = hostConfirmation(page);
  await expect(sheet.getByText("Host identity changed", { exact: true })).toBeVisible({
    timeout: 30_000,
  });
  await expect(sheet.getByTestId("host-confirmation-saved-host")).toHaveText(expected.savedHost);
  await expect(sheet.getByTestId("host-confirmation-saved-fingerprint")).toHaveText(
    expected.savedKey,
  );
  await expect(sheet.getByTestId("host-confirmation-fingerprint")).toHaveText(expected.newKey);
  await expect(sheet.getByTestId("host-confirmation-relay")).toHaveText(expected.relayEndpoint);
  await expect(sheet.getByText(/clears any saved password for this host/)).toBeVisible();
}

export async function replaceHostIdentity(page: Page): Promise<void> {
  await hostConfirmation(page)
    .getByRole("button", { name: "Replace host identity", exact: true })
    .click();
  await expect(hostConfirmation(page)).toHaveCount(0);
}

export async function cancelHostConfirmation(page: Page): Promise<void> {
  await hostConfirmation(page).getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(hostConfirmation(page)).toHaveCount(0);
}

export async function connectToConfirmedHost(page: Page): Promise<void> {
  await hostConfirmation(page).getByRole("button", { name: "Connect", exact: true }).click();
  await expect(hostConfirmation(page)).toHaveCount(0);
}

/** Checks the host picker on the settings page the app is already showing. */
export async function expectHostInHostPicker(
  page: Page,
  serverId: string,
  expected: "listed" | "not listed",
): Promise<void> {
  // A device page opens with the computer scope, and its picker, collapsed. Wait for the page
  // to draw first, or a collapsed scope is mistaken for none.
  await expect(
    page
      .locator(
        '[data-testid="settings-scope-computer"]:visible, [data-testid="settings-host-picker"]:visible',
      )
      .first(),
  ).toBeVisible();
  await ensureSettingsScopeOpen(page, "computer");
  await page.getByTestId("settings-host-picker").click();
  await expect(page.getByTestId(`settings-host-picker-item-${serverId}`)).toHaveCount(
    expected === "listed" ? 1 : 0,
  );
  await page.keyboard.press("Escape");
}
