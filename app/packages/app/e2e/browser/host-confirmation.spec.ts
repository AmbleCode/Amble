// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { test, expect } from "../support/fixtures";
import { expectAppRoute } from "../support/helpers/route-assertions";
import {
  cancelHostConfirmation,
  connectToConfirmedHost,
  continueInBrowser,
  expectHostConfirmationFor,
  expectHostIdentityChangedWarning,
  expectHostInHostPicker,
  expectReplaceAccessQuestion,
  hostConfirmation,
  keyFingerprint,
  openPairingLink,
  reopenWithSavedHosts,
  replaceHostIdentity,
  replaceSavedAccess,
  savedRelayKeys,
  saveHostBeforeOpening,
  startPairableHost,
  type LinkedHost,
  type PairableHost,
} from "../support/helpers/host-confirmation";

let pairable: PairableHost;

test.beforeAll(async () => {
  test.setTimeout(120_000);
  pairable = await startPairableHost();
});

test.afterAll(async () => {
  await pairable?.close();
});

test("a pairing link asks before saving a host and before replacing its saved access", async ({
  page,
}) => {
  // Six loads of the app from scratch, more than the default time allows on a busy runner.
  test.setTimeout(120_000);
  const { host } = pairable;
  const link = await pairable.issueLink();

  await test.step("Cancel saves nothing and stays on the page", async () => {
    await openPairingLink(page, link);
    await continueInBrowser(page);
    await expectHostConfirmationFor(page, host);
    await cancelHostConfirmation(page);
    await expectAppRoute(page, "/join");
    expect(await savedRelayKeys(page, host.serverId)).toEqual([]);
    await reopenWithSavedHosts(page, "/settings/general");
    await expectHostInHostPicker(page, host.serverId, "not listed");
  });

  await test.step("Connect saves the host and opens a project", async () => {
    await reopenWithSavedHosts(page, link);
    await continueInBrowser(page);
    await expectHostConfirmationFor(page, host);
    await connectToConfirmedHost(page);
    await expectAppRoute(page, "/open-project", { timeout: 30_000 });
    expect(await savedRelayKeys(page, host.serverId)).toEqual([host.daemonPublicKeyB64]);
    await reopenWithSavedHosts(page, "/settings/general");
    await expectHostInHostPicker(page, host.serverId, "listed");
  });

  await test.step("a new link for the saved host asks before replacing its access", async () => {
    await reopenWithSavedHosts(page, await pairable.issueLink());
    await continueInBrowser(page);
    await expectReplaceAccessQuestion(page, host);
    await replaceSavedAccess(page);
    await expectAppRoute(page, "/open-project", { timeout: 30_000 });
  });
});

test("a pairing link with a different key for a saved host warns before replacing its identity", async ({
  page,
}) => {
  const savedHost: LinkedHost = {
    ...pairable.host,
    daemonPublicKeyB64: "bGlua0NvbmZpcm1hdGlvbktleQ",
  };
  const { host } = pairable;
  const link = await pairable.issueLink();
  const warning = {
    savedHost: `Saved host (${host.serverId})`,
    savedKey: "bGlu a0Nv bmZp cm1h dGlv bktl eQ",
    newKey: keyFingerprint(host.daemonPublicKeyB64),
    relayEndpoint: host.relayEndpoint,
  };
  await saveHostBeforeOpening(page, savedHost, "Saved host");

  await test.step("Cancel keeps the saved identity", async () => {
    await page.goto(link);
    await continueInBrowser(page);
    await expectHostIdentityChangedWarning(page, warning);
    await cancelHostConfirmation(page);
    await expectAppRoute(page, "/join");
    expect(await savedRelayKeys(page, host.serverId)).toEqual([savedHost.daemonPublicKeyB64]);
  });

  await test.step("Replace host identity saves the new key", async () => {
    await continueInBrowser(page);
    await expectHostIdentityChangedWarning(page, warning);
    await replaceHostIdentity(page);
    await expectAppRoute(page, "/open-project", { timeout: 30_000 });
    expect(await savedRelayKeys(page, host.serverId)).toEqual([host.daemonPublicKeyB64]);
  });

  await test.step("the new key is now the saved identity", async () => {
    await reopenWithSavedHosts(page, await pairable.issueLink());
    await continueInBrowser(page);
    // No identity warning this time, only the question about the saved access.
    await expectReplaceAccessQuestion(page, host);
    await replaceSavedAccess(page);
    await expectAppRoute(page, "/open-project", { timeout: 30_000 });
  });
});
