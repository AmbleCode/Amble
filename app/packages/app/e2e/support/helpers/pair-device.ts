// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { expect, type Dialog, type Locator, type Page } from "@playwright/test";
import type { IsolatedHostDaemon } from "./isolated-host-daemon";
import { openSettings, gotoAppShell } from "./app";
import {
  openSettingsHost,
  openSettingsHostSection,
  seedSavedSettingsHosts,
  selectSettingsHost,
} from "./settings";
import type { OutdatedDaemon } from "./daemon-update";
import { expectAppRoute } from "./route-assertions";
import { decodeWsTextFrame } from "./ws-frames";
import { buildSettingsHostSectionRoute } from "@/utils/host-routes";
import { z } from "zod";
import {
  RemoteOfferSchema,
  RemotePermissionsSchema,
  OwnerInvitationSchema,
  type OwnerInvitation,
} from "@getpaseo/protocol/remote-access";
import { requestLocalOwnerForCapturedDaemon } from "../../../../desktop/src/daemon/local-owner-http";
import { ownerInvitationLink } from "../../../src/features/remote-routes/remote-access/owner-invitation";
import {
  clientPreviewInvitationLink,
  parseClientPreviewInvitation,
  type ClientPreviewInvitation,
} from "../../../src/features/mobile-viewer/client-preview/invitation";

const developerStateSchema = z.object({
  serverId: z.string(),
  permissions: RemotePermissionsSchema,
  principals: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      permissions: z.array(z.string()),
      projectIds: z.array(z.string()).optional(),
    }),
  ),
});
const appStateSchema = z.object({
  devices: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      workspaceId: z.string(),
      scriptName: z.string(),
    }),
  ),
});
type DeveloperPrincipal = z.infer<typeof developerStateSchema>["principals"][number];
type AppPrincipal = z.infer<typeof appStateSchema>["devices"][number];

export interface AppOnlyApproval {
  workspaceId: string;
  scriptName: string;
  label: string;
  launchPolicy?: "attach-only" | "start-or-attach";
}

/** Real host issuance and browser acceptance. No saved record or session is seeded. */
export interface GenuineHostEnrollment {
  readonly serverId: string;
  readonly port: number;
  readonly relayEndpoint: string;
  developers(): Promise<DeveloperPrincipal[]>;
  apps(): Promise<AppPrincipal[]>;
  approveOwner(input: { label: string; confirmFullAccess: true }): Promise<OwnerInvitation>;
  approveAppOnly(input: AppOnlyApproval): Promise<ClientPreviewInvitation>;
  acceptOwner(page: Page, invitation: OwnerInvitation): Promise<DeveloperPrincipal>;
  acceptAppOnly(page: Page, invitation: ClientPreviewInvitation): Promise<AppPrincipal>;
  revokeDeveloper(principalId: string): Promise<void>;
  revokeOwner(principalId: string): Promise<void>;
  revokeAppOnly(deviceId: string): Promise<void>;
  restartHost(): Promise<void>;
  disconnect(): Promise<void>;
  reconnect(): Promise<void>;
}

export interface GenuineHostEnrollmentHandle {
  enrollment: GenuineHostEnrollment;
  close(): Promise<void>;
}

/**
 * The worker actually starts this captured home with DESKTOP_MANAGED=1, creating
 * its normal secondary owner pipe. This never discovers the installed daemon.
 * Returned principals contain host-authored public metadata, never credentials.
 */
export async function createGenuineHostEnrollment(
  daemon: IsolatedHostDaemon,
  relayEndpoint: string,
  connectivity: { disconnect(): Promise<void>; reconnect(): Promise<void> },
): Promise<GenuineHostEnrollmentHandle> {
  const target = {
    home: daemon.paseoHome,
    listen: `127.0.0.1:${daemon.port}`,
    desktopManaged: true,
  };
  let active = true;
  const appInvitations = new Map<
    string,
    AppOnlyApproval & { before: Set<string>; serialized: string }
  >();
  const ownerInvitations = new Map<
    string,
    { label: string; before: Set<string>; serialized: string }
  >();
  const developerIds = new Set<string>();
  const appIds = new Set<string>();
  let issuanceAttempted = false;
  const assertActive = () => {
    if (!active) throw new Error("E2E_ENROLLMENT_DISPOSED");
  };
  const request = async (
    feature: "remote-access" | "client-preview",
    route: string,
    body?: unknown,
  ) => {
    assertActive();
    const result = await requestLocalOwnerForCapturedDaemon(feature, route, target, body);
    assertActive();
    return result;
  };
  // TCP readiness precedes pipe readiness. Retry only the harmless identity read.
  let identity: z.infer<typeof RemoteOfferSchema> | undefined;
  await expect
    .poll(
      async () => {
        try {
          identity = RemoteOfferSchema.parse(await request("remote-access", "/offer"));
          return identity.serverId;
        } catch {
          return null;
        }
      },
      { timeout: 15_000, message: "Disposable host owner pipe must expose its real identity" },
    )
    .toBe(daemon.serverId);
  if (!identity || identity.relayEndpoint !== relayEndpoint || identity.relayUseTls)
    throw new Error("E2E_ENROLLMENT_HOST_IDENTITY_MISMATCH");
  const pinnedIdentity = identity;
  const checkOffer = (offer: ClientPreviewInvitation["offer"]) => {
    if (
      offer.serverId !== pinnedIdentity.serverId ||
      offer.daemonPublicKeyB64 !== pinnedIdentity.daemonPublicKeyB64
    )
      throw new Error("E2E_ENROLLMENT_HOST_IDENTITY_MISMATCH");
    if ("version" in offer) {
      if (offer.relay && (offer.relay.endpoint !== relayEndpoint || offer.relay.useTls))
        throw new Error("E2E_ENROLLMENT_HOST_IDENTITY_MISMATCH");
    } else if (offer.relayEndpoint !== relayEndpoint || offer.relayUseTls) {
      throw new Error("E2E_ENROLLMENT_HOST_IDENTITY_MISMATCH");
    }
  };
  const waitForIdentity = async () => {
    await expect
      .poll(
        async () => {
          try {
            const offer = RemoteOfferSchema.parse(
              await requestLocalOwnerForCapturedDaemon("remote-access", "/offer", target),
            );
            return JSON.stringify(offer);
          } catch {
            return null;
          }
        },
        { timeout: 15_000 },
      )
      .toBe(JSON.stringify(pinnedIdentity));
  };
  const developers = async () => {
    const state = developerStateSchema.parse(await request("remote-access", "/"));
    if (state.serverId !== daemon.serverId)
      throw new Error("E2E_ENROLLMENT_HOST_IDENTITY_MISMATCH");
    return state.principals;
  };
  const apps = async () => appStateSchema.parse(await request("client-preview", "/")).devices;
  const revokePrincipal = async (principalId: string) => {
    if (!developerIds.has(principalId)) throw new Error("E2E_ENROLLMENT_PRINCIPAL_NOT_OWNED");
    await request("remote-access", "/revoke", { principalId });
    developerIds.delete(principalId);
    expect((await developers()).some((principal) => principal.id === principalId)).toBe(false);
  };
  const enrollment: GenuineHostEnrollment = {
    serverId: daemon.serverId,
    port: daemon.port,
    relayEndpoint,
    developers,
    apps,
    async approveOwner(input) {
      if (input.confirmFullAccess !== true) throw new Error("E2E_ENROLLMENT_OWNER_REVIEW_REQUIRED");
      const state = developerStateSchema.parse(await request("remote-access", "/"));
      if (state.serverId !== daemon.serverId)
        throw new Error("E2E_ENROLLMENT_HOST_IDENTITY_MISMATCH");
      if (
        state.principals.some((principal) => principal.label === input.label) ||
        [...ownerInvitations.values()].some((entry) => entry.label === input.label)
      )
        throw new Error("E2E_ENROLLMENT_LABEL_ALREADY_USED");
      issuanceAttempted = true;
      // Use the current host's reviewed Owner permission set, not a Developer
      // capability expansion or a fixture-maintained permission list.
      const invitation = OwnerInvitationSchema.parse(
        await request("remote-access", "/approve", {
          label: input.label,
          permissions: state.permissions,
        }),
      );
      checkOffer(invitation.offer);
      ownerInvitations.set(invitation.code, {
        label: input.label,
        before: new Set(state.principals.map((principal) => principal.id)),
        serialized: JSON.stringify(invitation),
      });
      return invitation;
    },
    async approveAppOnly(input) {
      const current = await apps();
      if (
        current.some((principal) => principal.label === input.label) ||
        [...appInvitations.values()].some((entry) => entry.label === input.label)
      )
        throw new Error("E2E_ENROLLMENT_LABEL_ALREADY_USED");
      issuanceAttempted = true;
      const invitation = parseClientPreviewInvitation(
        JSON.stringify(await request("client-preview", "/approve", input)),
      );
      checkOffer(invitation.offer);
      appInvitations.set(invitation.code, {
        ...input,
        before: new Set(current.map((principal) => principal.id)),
        serialized: JSON.stringify(invitation),
      });
      return invitation;
    },
    async acceptOwner(page, invitation) {
      assertActive();
      const approved = ownerInvitations.get(invitation.code);
      if (!approved || approved.serialized !== JSON.stringify(invitation))
        throw new Error("E2E_ENROLLMENT_INVITATION_NOT_OWNED");
      checkOffer(invitation.offer);
      const link = ownerInvitationLink(JSON.stringify(invitation));
      await page.goto(`/join${link.slice(link.indexOf("#"))}`);
      // The real web confirmation backend is window.confirm. Accept only the
      // captured host's exact public-key/relay review, never an unrelated dialog.
      let confirmation: Promise<void> | undefined;
      let confirmationError: unknown;
      const review = (dialog: Dialog) => {
        confirmation = (async () => {
          const key = pinnedIdentity.daemonPublicKeyB64.match(/.{1,4}/gu)?.join(" ") ?? "";
          if (
            dialog.type() !== "confirm" ||
            !dialog.message().includes(key) ||
            !dialog.message().includes(`ws://${relayEndpoint}`)
          ) {
            confirmationError = new Error("E2E_ENROLLMENT_OWNER_REVIEW_MISMATCH");
            await dialog.dismiss();
          } else await dialog.accept();
        })().catch((error: unknown) => {
          confirmationError = error;
        });
      };
      page.on("dialog", review);
      try {
        await page.getByTestId("relay-link-continue-browser").click();
        await expect(page).toHaveURL(/\/open-project(?:[?#]|$)/u);
      } finally {
        page.off("dialog", review);
        await confirmation;
      }
      if (!confirmation) throw new Error("E2E_ENROLLMENT_OWNER_REVIEW_REQUIRED");
      if (confirmationError) throw confirmationError;
      let paired: DeveloperPrincipal | undefined;
      await expect
        .poll(async () => {
          paired = (await developers()).find(
            (principal) => !approved.before.has(principal.id) && principal.label === approved.label,
          );
          return Boolean(paired);
        })
        .toBe(true);
      if (!paired) throw new Error("E2E_ENROLLMENT_NOT_CONFIRMED");
      expect([...paired.permissions].sort()).toEqual([...invitation.permissions].sort());
      expect(paired.projectIds).toBeUndefined();
      developerIds.add(paired.id);
      return paired;
    },
    async acceptAppOnly(page, invitation) {
      assertActive();
      const approved = appInvitations.get(invitation.code);
      if (!approved || approved.serialized !== JSON.stringify(invitation))
        throw new Error("E2E_ENROLLMENT_INVITATION_NOT_OWNED");
      checkOffer(invitation.offer);
      const before = new Set((await apps()).map((principal) => principal.id));
      const link = clientPreviewInvitationLink(invitation);
      await page.goto(`/preview${link.slice(link.indexOf("#"))}`);
      await page.getByRole("button", { name: "Accept app invitation", exact: true }).click();
      await expect(page).toHaveURL(/\/viewer(?:[?#]|$)/u);
      let paired: AppPrincipal | undefined;
      await expect
        .poll(async () => {
          paired = (await apps()).find(
            (principal) => !before.has(principal.id) && principal.label === approved.label,
          );
          return Boolean(paired);
        })
        .toBe(true);
      if (!paired) throw new Error("E2E_ENROLLMENT_NOT_CONFIRMED");
      appIds.add(paired.id);
      expect(paired.workspaceId).toBe(approved.workspaceId);
      expect(paired.scriptName).toBe(approved.scriptName);
      return paired;
    },
    revokeDeveloper: revokePrincipal,
    revokeOwner: revokePrincipal,
    async revokeAppOnly(deviceId) {
      if (!appIds.has(deviceId)) throw new Error("E2E_ENROLLMENT_PRINCIPAL_NOT_OWNED");
      await request("client-preview", "/revoke", { deviceId });
      appIds.delete(deviceId);
      expect((await apps()).some((principal) => principal.id === deviceId)).toBe(false);
    },
    async restartHost() {
      assertActive();
      await daemon.restart();
      await waitForIdentity();
      assertActive();
    },
    async disconnect() {
      assertActive();
      await connectivity.disconnect();
      assertActive();
    },
    async reconnect() {
      assertActive();
      await connectivity.reconnect();
      assertActive();
    },
  };
  let closing: Promise<void> | undefined;
  return {
    enrollment,
    close() {
      active = false;
      closing ??= (async () => {
        if (!issuanceAttempted) {
          await connectivity.reconnect();
          return;
        }
        // The page closes before disposal. Reconcile a host-side redemption even
        // when browser persistence/navigation failed before accept* returned.
        // Retire old channels and in-memory invitation codes BEFORE the read:
        // a late redemption cannot commit an unseen principal after reconciliation.
        await connectivity.reconnect();
        await daemon.restart();
        await waitForIdentity();
        const developerState = developerStateSchema.parse(
          await requestLocalOwnerForCapturedDaemon("remote-access", "/", target),
        );
        if (developerState.serverId !== daemon.serverId)
          throw new Error("E2E_ENROLLMENT_HOST_IDENTITY_MISMATCH");
        for (const principal of developerState.principals) {
          if (
            [...ownerInvitations.values()].some(
              (issued) =>
                !issued.before.has(principal.id) &&
                issued.label === principal.label &&
                principal.projectIds === undefined,
            )
          )
            developerIds.add(principal.id);
        }
        const appState = appStateSchema.parse(
          await requestLocalOwnerForCapturedDaemon("client-preview", "/", target),
        );
        for (const principal of appState.devices) {
          if (
            [...appInvitations.values()].some(
              (issued) =>
                !issued.before.has(principal.id) &&
                issued.label === principal.label &&
                issued.workspaceId === principal.workspaceId &&
                issued.scriptName === principal.scriptName,
            )
          )
            appIds.add(principal.id);
        }
        const results = await Promise.allSettled([
          ...[...developerIds].map((principalId) =>
            requestLocalOwnerForCapturedDaemon("remote-access", "/revoke", target, { principalId }),
          ),
          ...[...appIds].map((deviceId) =>
            requestLocalOwnerForCapturedDaemon("client-preview", "/revoke", target, { deviceId }),
          ),
        ]);
        // Individual invitations have no public cancellation route. The real
        // restart above retires them; these revocations remain durable before
        // another case can use the same host identity and home.
        const failures = results.filter((result) => result.status === "rejected");
        if (failures.length)
          throw new AggregateError(
            failures.map((result) => result.reason),
            "E2E enrollment revocation failed",
          );
      })();
      return closing;
    },
  };
}

interface PairingHostInput {
  serverId: string;
  label: string;
  endpoint: string;
}

export async function prepareLocalPairingHost(
  page: Page,
  daemon: IsolatedHostDaemon,
  additionalHosts: PairingHostInput[] = [],
): Promise<void> {
  await page.addInitScript((localServerId) => {
    (window as unknown as { paseoDesktop: unknown }).paseoDesktop = {
      platform: "darwin",
      invoke: async (command: string) => {
        if (command === "desktop_daemon_status") {
          return {
            serverId: localServerId,
            status: "running",
            listen: null,
            hostname: null,
            pid: null,
            home: "",
            version: null,
            desktopManaged: true,
            error: null,
          };
        }
        if (command === "get_desktop_settings") {
          return {
            releaseChannel: "stable",
            daemon: { manageBuiltInDaemon: false, keepRunningAfterQuit: true },
          };
        }
        return null;
      },
      getPendingOpenProject: async () => null,
      events: { on: async () => () => undefined },
      opener: {
        openUrl: async (url: string) => {
          localStorage.setItem("@paseo:e2e-opened-url", url);
        },
      },
    };
  }, daemon.serverId);

  await preparePairingHost(page, daemon, additionalHosts);
}

type PairingHost =
  | Pick<IsolatedHostDaemon, "serverId" | "port">
  | Pick<OutdatedDaemon, "serverId" | "endpoint">;

export async function openDevicesPage(page: Page, daemon: PairingHost): Promise<void> {
  await openAppOnPairingHost(page, daemon);
  await expect(connectedClientList(page)).toBeVisible();
}

/** Connected clients share the pairing section's list; without one they have their own card. */
export function connectedClientList(page: Page): Locator {
  return page
    .getByTestId("pair-device-paired-list")
    .or(page.getByTestId("devices-connected-clients-card"));
}

export async function expectConnectedClientRow(
  page: Page,
  title: string | RegExp,
  scopeLabel: string,
): Promise<void> {
  const card = connectedClientList(page);
  const row = card.getByRole("button", { name: title, exact: typeof title === "string" });
  await expect(row).toBeVisible();
  await expect(card.getByText(scopeLabel, { exact: true }).first()).toBeVisible();
}

export async function expandConnectedClientRow(page: Page, title: string | RegExp): Promise<void> {
  const card = connectedClientList(page);
  const toggle = card.getByRole("button", { name: title, exact: typeof title === "string" });
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(card.getByText("Access", { exact: true }).first()).toBeVisible();
}

export async function returnFromRelayToWaysToConnect(page: Page): Promise<void> {
  await page
    .getByTestId("devices-relay-pairing")
    .getByRole("button", { name: "Back", exact: true })
    .click();
  await expect(page.getByTestId("devices-relay")).toBeVisible();
}

export async function openPairDeviceWaysSheet(page: Page): Promise<void> {
  await expect(page.getByTestId("devices-pair-button")).toBeVisible();
  await page.getByTestId("devices-pair-button").click();
  await expect(page.getByTestId("devices-relay")).toBeVisible();
}

async function ensurePairDeviceWaysSheetOpen(page: Page): Promise<void> {
  const relayRow = page.getByTestId("devices-relay");
  const pairButton = page.getByTestId("devices-pair-button");
  await relayRow.or(pairButton).first().waitFor({ state: "visible" });
  if (!(await relayRow.isVisible())) {
    await pairButton.click();
    await expect(relayRow).toBeVisible();
  }
}

export async function preparePairingHost(
  page: Page,
  daemon: PairingHost,
  additionalHosts: PairingHostInput[] = [],
): Promise<void> {
  await openAppOnPairingHost(page, daemon, additionalHosts);
  await openSettingsHost(page, daemon.serverId);
  await expect(page.getByTestId("devices-pair-button")).toHaveCount(0);
  await openSettingsHostSection(page, daemon.serverId, "devices");
  await openPairDeviceWaysSheet(page);
}

async function openAppOnPairingHost(
  page: Page,
  daemon: PairingHost,
  additionalHosts: PairingHostInput[] = [],
  options: { expectPairingSection?: boolean } = {},
): Promise<void> {
  await seedSavedSettingsHosts(page, [
    {
      serverId: daemon.serverId,
      label: "Local pairing host",
      endpoint: "endpoint" in daemon ? daemon.endpoint : `127.0.0.1:${daemon.port}`,
    },
    ...additionalHosts,
  ]);
  await gotoAppShell(page);
  await openSettings(page);
  // Selecting the host waits for the seeded store to hydrate; navigating
  // straight at the remembered route can briefly render "Host not found".
  await selectSettingsHost(page, daemon.serverId);
  await openSettingsHostSection(page, daemon.serverId, "devices");
  if (options.expectPairingSection !== false) {
    // The built-in computer shows its own pairing section; any other computer this device
    // fully manages shows the remote one.
    await expect(
      page
        .getByTestId("pair-device-access-section")
        .or(page.getByTestId("remote-paired-device-access")),
    ).toBeVisible();
  }
}

export async function expectPairingOffer(page: Page): Promise<void> {
  await expect(page.getByRole("img", { name: "Pairing QR code" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Pairing link" })).toHaveValue(/#offer=/);
  await expect(
    page.getByRole("alert").filter({
      hasText: "Treat this pairing link like a password. Anyone with it can access this daemon.",
    }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Copy", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Enable relay", exact: true })).toHaveCount(0);
}

export async function openPairDeviceModal(page: Page): Promise<void> {
  await ensurePairDeviceWaysSheetOpen(page);
  await page.getByRole("button", { name: "Relay", exact: true }).click();
  await expect(page.getByTestId("devices-relay-pairing")).toBeVisible();
}

export async function expectRelayConsent(page: Page): Promise<void> {
  const modal = page.getByTestId("devices-relay-pairing");
  await expect(modal.getByText("Enable relay?", { exact: true })).toBeVisible();
  await expect(modal.getByText(/end-to-end encrypted/)).toBeVisible();
  await expect(modal.getByRole("link", { name: "Read how Amble relay works" })).toBeVisible();
  await expect(modal.getByText(/TCP, Tailscale, or another VPN/)).toBeVisible();
  await expect(modal.getByRole("img", { name: "Pairing QR code" })).toHaveCount(0);
  await expect(modal.getByRole("textbox", { name: "Pairing link" })).toHaveCount(0);
  await expect(modal.getByRole("button", { name: "Copy", exact: true })).toHaveCount(0);
}

export async function declineRelay(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Not now", exact: true }).click();
  await expect(page.getByTestId("devices-relay-pairing")).toHaveCount(0);
}

export async function enableRelayAndExpectOffer(page: Page): Promise<void> {
  const enableButton = page.getByRole("button", { name: "Enable relay", exact: true });
  await enableButton.click();
  await expect(page.getByRole("img", { name: "Pairing QR code" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Pairing link" })).toHaveValue(/#offer=/);
  await expect(page.getByText("Enable relay?", { exact: true })).toHaveCount(0);
}

/** Relay activation is host configuration, never a user-facing pairing step. */
export async function expectNoRelayActivation(page: Page): Promise<void> {
  await expect(page.getByRole("button", { name: /Enable relay/i })).toHaveCount(0);
  await expect(page.getByText(/Enable relay/i)).toHaveCount(0);
  await expect(page.getByText(/Checking relay status/i)).toHaveCount(0);
}

export async function expectRelayUpdateRequired(page: Page): Promise<void> {
  const modal = page.getByTestId("devices-relay-pairing");
  await expect(
    modal.getByText("Update the host to enable relay from Amble Desktop."),
  ).toBeVisible();
  await expect(modal.getByRole("button", { name: "Enable relay", exact: true })).toHaveCount(0);
  await expect(modal.getByRole("textbox", { name: "Pairing link" })).toHaveCount(0);
}

export function observePairingOfferRequests(page: Page, daemon: OutdatedDaemon): () => void {
  let requestCount = 0;
  const port = daemon.endpoint.slice(daemon.endpoint.lastIndexOf(":") + 1);
  page.on("websocket", (socket) => {
    if (!socket.url().includes(`:${port}`)) return;
    socket.on("framesent", ({ payload }) => {
      const message = decodeWsTextFrame(payload);
      if (message?.includes('"type":"daemon.get_pairing_offer.request"')) requestCount += 1;
    });
  });
  return () => expect(requestCount).toBe(0);
}

export async function expectPairingDisconnected(page: Page): Promise<void> {
  const modal = page.getByTestId("devices-relay-pairing");
  await expect(modal.getByRole("alert")).toContainText("Host is not connected");
  await expect(modal.getByRole("button", { name: "Retry", exact: true })).toBeVisible();
}

export async function switchPairDeviceToHost(page: Page, serverId: string): Promise<void> {
  const sheet = page.getByTestId("devices-pair-sheet");
  if (await sheet.isVisible()) {
    await sheet.getByRole("button", { name: "Close", exact: true }).click();
    await expect(sheet).toHaveCount(0);
  }
  await selectSettingsHost(page, serverId);
  await expectAppRoute(page, buildSettingsHostSectionRoute(serverId, "devices"));
  await openPairDeviceWaysSheet(page);
}

export async function openRelaySecurityDocs(page: Page): Promise<void> {
  await page.getByRole("link", { name: "Read how Amble relay works" }).click();
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem("@paseo:e2e-opened-url")))
    .toBe("https://www.amblecode.com/docs/security.html");
}

export function expectDaemonPidUnchanged(
  before: number | undefined,
  after: number | undefined,
): void {
  expect(before).toBeDefined();
  expect(after).toBe(before);
}

export async function expectCompletePairingQr(page: Page): Promise<void> {
  const qr = page.getByRole("img", { name: "Pairing QR code" });
  await qr.scrollIntoViewIfNeeded();
  // IntersectionObserver rounds fractional sheet/scroll coordinates.
  await expect(qr).toBeInViewport({ ratio: 0.999 });
  const bounds = await qr.evaluate((element) => {
    const tile = element.parentElement;
    if (!tile) throw new Error("Pairing QR tile is missing");
    const qrRect = element.getBoundingClientRect();
    const tileRect = tile.getBoundingClientRect();
    return {
      qr: { x: qrRect.x, y: qrRect.y, right: qrRect.right, bottom: qrRect.bottom },
      tile: { x: tileRect.x, y: tileRect.y, right: tileRect.right, bottom: tileRect.bottom },
    };
  });
  expect(bounds.qr.x).toBeGreaterThanOrEqual(bounds.tile.x);
  expect(bounds.qr.y).toBeGreaterThanOrEqual(bounds.tile.y);
  expect(bounds.qr.right).toBeLessThanOrEqual(bounds.tile.right);
  expect(bounds.qr.bottom).toBeLessThanOrEqual(bounds.tile.bottom);
}
