const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

// Synthetic fixtures already exercised by the image decoder's native tests.
const PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAGUlEQVR4nAXBAQEAAAjDIKI9ms0niOTQKg9AGAe6dfu8vgAAAABJRU5ErkJggg==";
const JPEG =
  "/9j/2wBDAAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/wAALCAABAAEBAREA/8QAJgABAAAAAAAAAAAAAAAAAAAAABABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQAAPwA//9k=";
const SUCCESS = {
  win32: "Packaged image smoke passed: win32/validated; text=usable; cleanup=complete",
  linux: "Packaged image smoke passed: linux/unavailable; text=usable; cleanup=complete",
};

async function runImageChecks(feature, rootDirectory, platform) {
  assert.ok(platform === "win32" || platform === "linux");
  assert.equal(fs.existsSync(rootDirectory), false);
  // The production constructors and their default worker/helper resolution are
  // intentional: an override would bypass the packaged boundary being checked.
  const validator = new feature.HostImageValidator();
  const owner = new feature.InputImageStaging({ rootDirectory });
  let lease;
  try {
    assert.equal(await validator.validate("ordinary synthetic text"), "ordinary synthetic text");
    const prompt = [
      { type: "image", data: PNG, mimeType: "image/png" },
      { type: "image", data: JPEG, mimeType: "image/jpeg" },
    ];
    if (platform === "linux") {
      await assert.rejects(validator.validate(prompt), {
        code: "IMAGE_ATTACHMENT_VALIDATION_UNSUPPORTED",
      });
      await owner.initialize();
      lease = owner.open(prompt);
      for (const image of prompt) {
        assert.throws(() => lease.materialize(image), {
          code: "IMAGE_ATTACHMENT_STAGING_UNAVAILABLE",
        });
      }
      assert.equal(fs.existsSync(rootDirectory), false);
    } else {
      const validated = await validator.validate(prompt);
      assert.deepEqual(validated, prompt);
      await owner.initialize();
      lease = owner.open(validated);
      for (const image of validated) {
        const { path: file } = lease.materialize(image);
        const relative = path.relative(rootDirectory, file);
        assert.ok(relative && !relative.startsWith("..") && !path.isAbsolute(relative));
        assert.deepEqual(fs.readFileSync(file), Buffer.from(image.data, "base64"));
      }
      lease.admit();
      lease.dispose();
      lease = null;
      await assert.rejects(
        validator.validate([{ type: "image", data: "AAAA", mimeType: "image/png" }]),
        { code: "IMAGE_ATTACHMENT_INVALID" },
      );
    }
  } finally {
    lease?.dispose();
    owner.dispose();
    validator.dispose();
  }
  if (platform === "win32") assert.deepEqual(fs.readdirSync(rootDirectory), []);
  return SUCCESS[platform];
}

async function main() {
  const [entry, root, platform] = process.argv.slice(2);
  assert.ok(process.versions.electron);
  assert.equal(platform, process.platform);
  assert.ok(platform === "linux" || (platform === "win32" && process.arch === "x64"));
  assert.ok(path.isAbsolute(entry) && path.isAbsolute(root));
  assert.ok(
    entry
      .replaceAll("\\", "/")
      .endsWith(
        "/app.asar/node_modules/@getpaseo/server/dist/server/features/file-previews/image-input/index.js",
      ),
  );
  const feature = await import(pathToFileURL(entry).href);
  process.stdout.write((await runImageChecks(feature, root, platform)) + "\n");
}

module.exports = { runImageChecks, SUCCESS };
// The packaged physical CJS runner imports this tool rather than making it
// require.main. Its node-script argv retains the actual entry at argv[1].
if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  main().catch(() => {
    process.stderr.write("PACKAGED_IMAGE_PROBE_FAILED\n");
    process.exitCode = 1;
  });
}
