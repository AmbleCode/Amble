import { expect, test } from "vitest";
import {
  extensionFileUrl,
  extensionSourceUrl,
  filterExtensions,
  parseExtensionRegistry,
} from "./registry";
import { fixtureRegistry, listing } from "./fixtures.test-support";

test("accepts the actual empty feed and the complete registry contract", () => {
  expect(
    parseExtensionRegistry({ schemaVersion: 1, revision: 1, extensions: [] }).extensions,
  ).toEqual([]);
  expect(parseExtensionRegistry(fixtureRegistry())).toEqual(fixtureRegistry());
});

test.each([
  { repository: "https://github.com.evil.test/example/tools" },
  { repository: "https://user@github.com/example/tools" },
  { repository: "https://github.com/example/tools.git" },
  { repository: "https://github.com/example/tools?token=secret" },
  { directory: "../../private" },
  { directory: "C:/private" },
  { installation: "packages/../../private" },
  { security: "https://example.com" },
  { installation: "%2e%2e/secret" },
  { installation: "safe\\secret" },
  { commit: "main" },
  { commit: "0".repeat(40) },
  { commit: "A".repeat(40) },
  { execute: "node payload" },
  { summary: "<script>run()</script>" },
  { name: "A\u202Ename" },
  { name: " trim " },
  { author: "line\nline" },
  { id: "same" },
  { version: "1.2" },
  { license: { id: "Missing", path: "LICENSE" } },
  { license: { id: "MIT", path: "../../LICENSE" } },
  { screenshots: ["images/payload.svg"] },
  { screenshots: ["images/a.png", "images/a.png"] },
  { permissions: ["read", "read"] },
  { status: "installed" },
])("rejects unsafe or unsupported listing metadata: %j", (change) => {
  const catalog = fixtureRegistry();
  expect(() =>
    parseExtensionRegistry({ ...catalog, extensions: [{ ...listing, ...change }] }),
  ).toThrow();
});

test("rejects schema changes, unknown fields, duplicate IDs, ordering and bounds", () => {
  const catalog = fixtureRegistry();
  for (const invalid of [
    { ...catalog, schemaVersion: 2 },
    { ...catalog, revision: 0 },
    { ...catalog, revision: Number.MAX_SAFE_INTEGER + 1 },
    { ...catalog, execute: true },
    { ...catalog, extensions: [listing, listing] },
    { ...catalog, extensions: [{ ...listing, id: "z.last" }, listing] },
    {
      ...catalog,
      extensions: Array.from({ length: 201 }, (_, i) => ({
        ...listing,
        id: `example.x${String(i).padStart(3, "0")}`,
      })),
    },
    {
      ...catalog,
      extensions: [{ ...listing, compatibility: { ...listing.compatibility, platforms: ["web"] } }],
    },
    {
      ...catalog,
      extensions: [
        {
          ...listing,
          compatibility: { ...listing.compatibility, testedAmbleVersions: ["latest"] },
        },
      ],
    },
  ])
    expect(() => parseExtensionRegistry(invalid)).toThrow();
});

test("searches attribution and license, filters platform and omits withdrawn entries", () => {
  const catalog = fixtureRegistry();
  catalog.extensions.push({
    ...listing,
    id: "other.hidden",
    name: "Withdrawn",
    status: "withdrawn",
  });
  expect(filterExtensions(catalog, " MIT ", "linux")).toEqual([listing]);
  expect(filterExtensions(catalog, "EXAMPLE AUTHOR", "all")).toEqual([listing]);
  expect(filterExtensions(catalog, "", "ios")).toEqual([]);
  expect(filterExtensions(catalog, "Withdrawn", "all")).toEqual([]);
});

test("pins source directory and repository-root documents to the exact commit", () => {
  expect(extensionSourceUrl(listing)).toBe(
    `${listing.repository}/tree/${listing.commit}/packages/tools`,
  );
  expect(extensionSourceUrl({ ...listing, directory: "." })).toBe(
    `${listing.repository}/tree/${listing.commit}`,
  );
  expect(extensionFileUrl(listing, listing.license.path)).toBe(
    `${listing.repository}/blob/${listing.commit}/LICENSE`,
  );
});
