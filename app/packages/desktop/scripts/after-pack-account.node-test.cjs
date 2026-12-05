const assert = require("node:assert/strict");
const test = require("node:test");
const { verifyEmbeddedMarketplaceConfig } = require("./after-pack.js");

const expected = {
  url: "https://abcdefghijklmnopqrst.supabase.co",
  publishableKey: "sb_publishable_" + "a".repeat(32),
};

function readerFor(value, { missing = false, oversize = false } = {}) {
  const bytes = Buffer.from(JSON.stringify(value));
  return {
    statFile(_archive, name, followLinks) {
      assert.equal(name, "dist/marketplace-public.json");
      assert.equal(followLinks, false);
      if (missing) throw new Error("raw-reader-error-with-private-fixture");
      return { size: oversize ? 65537 : bytes.length };
    },
    extractFile(_archive, name, followLinks) {
      assert.equal(name, "dist/marketplace-public.json");
      assert.equal(followLinks, false);
      return bytes;
    },
    listPackage() {
      return ["/dist/features/marketplace/assets/catalog.json"];
    },
  };
}

test("required packaged account config accepts exact public project and key", () => {
  assert.deepEqual(
    verifyEmbeddedMarketplaceConfig("fixture.asar", {
      required: true,
      expected,
      reader: readerFor(expected),
    }),
    { configured: true, assets: 1 },
  );
});

test("required mode denies null, missing, malformed, oversized and wrong project without leaking values", () => {
  const cases = [
    [readerFor(null), "PACKAGED_ACCOUNT_CONFIG_REQUIRED"],
    [readerFor(null, { missing: true }), "PACKAGED_ACCOUNT_CONFIG_INVALID"],
    [
      readerFor({ url: expected.url, publishableKey: "sb_secret_private-fixture" }),
      "PACKAGED_ACCOUNT_CONFIG_INVALID",
    ],
    [readerFor(expected, { oversize: true }), "PACKAGED_ACCOUNT_CONFIG_INVALID"],
    [
      readerFor({ ...expected, url: "https://zyxwvutsrqponmlkjihg.supabase.co" }),
      "PACKAGED_ACCOUNT_CONFIG_PROJECT_MISMATCH",
    ],
    [
      readerFor({ ...expected, publishableKey: "sb_publishable_" + "b".repeat(32) }),
      "PACKAGED_ACCOUNT_CONFIG_PROJECT_MISMATCH",
    ],
  ];
  for (const [reader, message] of cases) {
    assert.throws(
      () => verifyEmbeddedMarketplaceConfig("fixture.asar", { required: true, expected, reader }),
      (error) =>
        error.message === message &&
        !/private-fixture|supabase\.co|sb_publishable_/.test(String(error)),
    );
  }
});

test("deliberate offline mode keeps a confirmed null while malformed JSON remains denied", () => {
  assert.deepEqual(verifyEmbeddedMarketplaceConfig("fixture.asar", { reader: readerFor(null) }), {
    configured: false,
    assets: 1,
  });
  const badReader = readerFor(expected);
  badReader.extractFile = () => Buffer.from("<not-json>");
  assert.throws(() => verifyEmbeddedMarketplaceConfig("fixture.asar", { reader: badReader }), {
    message: "PACKAGED_ACCOUNT_CONFIG_INVALID",
  });
});
