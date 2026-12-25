// Isolated Electron storage probe. Never imports main.ts or starts a daemon/window.
const assert = require("node:assert/strict");
const path = require("node:path");
const { app, session } = require("electron");
const {
  configureDesktopStorage,
  resolveDesktopProductIdentity,
} = require("../dist/product-identity.js");

const temporaryRoot = process.argv[2];
assert(temporaryRoot && path.isAbsolute(temporaryRoot));
app.setPath("appData", temporaryRoot);
const identity = resolveDesktopProductIdentity({ appDataPath: temporaryRoot });
app.setName(identity.appName);
configureDesktopStorage(app, identity.userDataPath);

app
  .whenReady()
  .then(async () => {
    assert.equal(app.getPath("userData"), identity.userDataPath);
    assert.equal(app.getPath("sessionData"), identity.userDataPath);
    assert.equal(app.getPath("logs"), path.join(identity.userDataPath, "logs"));
    if (process.argv[3] === "write")
      await session.defaultSession.cookies.set({
        url: "https://amble-storage-test.invalid",
        name: "isolation-test",
        value: "temporary-only",
        expirationDate: Math.floor(Date.now() / 1000) + 3600,
      });
    await session.defaultSession.cookies.flushStore();
    const cookies = await session.defaultSession.cookies.get({ name: "isolation-test" });
    assert.equal(cookies.length, 1);
    assert.equal(cookies[0].value, "temporary-only");
    return process.stdout.write("AMBLE_STORAGE_PROBE_PASSED\n", () => app.quit());
  })
  .catch((error) => {
    console.error(error);
    app.exit(1);
  });
