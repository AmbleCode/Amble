import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { servePaseoExport } from './lib/paseo-export-server.mjs';

// A fresh client opens Welcome. Connection setup is an
// explicit action; fresh clients must not automatically contact another service.
if (!process.argv[2]) throw new Error('Pass the browser export directory.');
const root = fileURLToPath(new URL('../', import.meta.url));
const requireFoundation = createRequire(resolve(root, 'app/package.json'));
const { chromium } = requireFoundation('@playwright/test');
const server = await servePaseoExport(resolve(process.argv[2]));
let browser;
try {
  browser = await chromium.launch({
    headless: true,
    ...((process.env.AMBLE_TEST_CHROMIUM_PATH ?? process.env.LYRE_TEST_CHROMIUM_PATH)
      ? {
          executablePath:
            process.env.AMBLE_TEST_CHROMIUM_PATH ?? process.env.LYRE_TEST_CHROMIUM_PATH,
        }
      : {}),
  });
  const page = await browser.newPage();
  const errors = [];
  const externalRequests = [];
  const socketAttempts = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.routeWebSocket('**/*', (socket) => {
    socketAttempts.push(new URL(socket.url()).origin);
    socket.close();
  });
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.origin === server.origin) return route.continue();
    externalRequests.push(url.origin);
    return route.abort();
  });
  for (const path of ['/', '/welcome']) {
    await page.goto(`${server.origin}${path}`, { waitUntil: 'load' });
    await page.getByTestId('welcome-screen').waitFor({ state: 'visible', timeout: 60000 });
    assert.equal(await page.getByTestId('onboarding').count(), 0, 'No first-run wizard');
  }
  await page.reload({ waitUntil: 'load' });
  await page.getByTestId('welcome-screen').waitFor({ state: 'visible', timeout: 60000 });
  for (const path of ['/open-project']) {
    await page.goto(`${server.origin}${path}`, { waitUntil: 'load' });
    await page.waitForURL('**/open-project');
    await page
      .getByText('Your projects', { exact: true })
      .waitFor({ state: 'visible', timeout: 60000 });
    await page.reload({ waitUntil: 'load' });
    await page
      .getByText('Your projects', { exact: true })
      .waitFor({ state: 'visible', timeout: 60000 });
  }
  // The bundle split restored the /library and /projects redirects; an unknown
  // path still shows the not-found screen without printing the address (a
  // fragment can hold a pairing secret).
  for (const path of ['/library', '/projects']) {
    await page.goto(`${server.origin}${path}`, { waitUntil: 'load' });
    await page.waitForURL('**/open-project');
  }
  await page.goto(`${server.origin}/not-a-real-route`, { waitUntil: 'load' });
  await page.getByTestId('not-found-screen').waitFor({ state: 'visible', timeout: 60000 });
  await page.goto(`${server.origin}/welcome`, { waitUntil: 'load' });
  await page.getByTestId('welcome-direct-connection').click();
  await page.getByTestId('add-host-modal').waitFor({ state: 'visible', timeout: 60000 });
  await page.goto(`${server.origin}/welcome?manage=1`, { waitUntil: 'load' });
  await page.getByTestId('welcome-screen').waitFor({ state: 'visible', timeout: 60000 });
  await page.getByTestId('welcome-direct-connection').click();
  await page.getByTestId('add-host-modal').waitFor({ state: 'visible', timeout: 60000 });
  // Invitation links are the one entry from outside the app. Check them in a
  // fresh context so a host accepted earlier in this run cannot auto-import the
  // offer and navigate away from the landing.
  const invitationContext = await browser.newContext();
  try {
    await verifyInvitationLinks(await invitationContext.newPage(), server.origin);
  } finally {
    await invitationContext.close();
  }
  assert.deepEqual(errors, [], 'Browser startup must not throw');
  assert.deepEqual(externalRequests, [], 'Fresh client must not contact external services');
  // The app probes the product's own local daemon (localhost:6777) on startup.
  // That probe is closed above; only a non-loopback attempt would enroll a host.
  assert.deepEqual(
    socketAttempts.filter((origin) => {
      const hostname = new URL(origin).hostname;
      return !['localhost', '127.0.0.1', '[::1]'].includes(hostname);
    }),
    [],
    'Opening invitation choices must not attempt enrollment',
  );
  console.log(
    'Amble browser export: Welcome, project entry, not-found paths, reload, Connect and invitation choices passed without external requests.',
  );
} finally {
  await browser?.close();
  await server.close();
}

/**
 * The invitation link is the one address a person can arrive from outside the
 * app — a scan in the camera app, a message, a printed QR. The canonical landing
 * path and an unknown path reach the chooser between the app and the browser.
 * The origin root the daemon and CLI QR use reaches Welcome, which asks for
 * explicit confirmation before it enrolls anything. The single-use secret must
 * not be echoed into the page on any of them.
 */
async function verifyInvitationLinks(page, origin) {
  const offer = Buffer.from(
    JSON.stringify({
      v: 2,
      serverId: 'verify-browser-host',
      daemonPublicKeyB64: 'verify-browser-public-key',
      relay: { endpoint: 'relay.lyrestudio.net:443', useTls: true },
      enrollment: {
        kind: 'amble-owner-v1',
        code: 'verify-only-code',
        permissions: ['workspace.read', 'workspace.write'],
      },
    }),
    'utf8',
  ).toString('base64url');

  for (const path of ['/join', '/', '/a-path-this-build-does-not-know']) {
    await page.goto(`${origin}${path}#offer=${offer}`, { waitUntil: 'load' });
    await Promise.race([
      page.getByTestId('relay-link-landing').waitFor({ state: 'visible', timeout: 60000 }),
      page.getByTestId('host-confirmation').waitFor({ state: 'visible', timeout: 60000 }),
    ]);
    const url = new URL(page.url());
    console.log(`Invitation ${path} -> ${url.pathname}${url.hash ? ' (fragment kept)' : ''}`);
    if (url.pathname === '/join') {
      assert.equal(url.hash, `#offer=${offer}`, 'Invitation fragment is preserved');
      await page.getByRole('heading', { name: 'Host invitation' }).waitFor({ state: 'visible' });
      await page.getByTestId('relay-link-open-app').waitFor({ state: 'visible' });
      await page.getByTestId('relay-link-continue-browser').waitFor({ state: 'visible' });
    } else {
      assert.ok(['/welcome', '/'].includes(url.pathname), 'The origin root asks before enrolling');
      await page.getByTestId('host-confirmation-connect').waitFor({ state: 'visible' });
    }
    const body = await page.locator('body').innerText();
    assert.ok(
      !body.includes(offer) && !body.includes('verify-only-code'),
      `The invitation secret must not render as page text at ${path}`,
    );
  }
}
