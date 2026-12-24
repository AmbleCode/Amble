import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test } from "vitest";
import {
  readLegacyLocalCredentialForTarget,
  readLocalCredentialForTarget,
} from "./local-credential.js";
import { createTempDirSync } from "../test-utils/temp-dir.js";

const token = "A".repeat(43);

function removeFixture(home: string) {
  if (
    path.dirname(home) !== path.resolve(tmpdir()) ||
    !path.basename(home).startsWith("lyre credential test-")
  )
    throw new Error("Refusing unexpected credential fixture cleanup");
  // This synchronous fixture creates only ordinary files in its exact new directory.
  rmSync(home, { recursive: true });
}

function fixture(check: (home: string) => void) {
  const home = createTempDirSync("lyre credential test-", { cleanup: "manual" });
  try {
    writeFileSync(path.join(home, "local-credential"), `${token}\n`);
    check(home);
  } finally {
    removeFixture(home);
  }
}

function lock(home: string, filename: string, listen: string) {
  writeFileSync(
    path.join(home, filename),
    JSON.stringify({
      pid: process.pid,
      startedAt: new Date().toISOString(),
      listen,
      hostname: "test",
      uid: 0,
    }),
  );
}

test.each(["lyre.pid", "amble.pid"])(
  "%s selects only its endpoint's local credential and retains loopback aliases",
  (filename) => {
    fixture((home) => {
      lock(home, filename, "127.0.0.1:54321");
      for (const target of [
        "127.0.0.1:54321",
        "localhost:54321",
        "[::1]:54321",
        "tcp://127.0.0.1:54321",
        "54321",
      ])
        expect(readLocalCredentialForTarget(home, target)).toBe(token);
      for (const target of [
        "localhost:54322",
        "other-host:54321",
        "tcp://other-host:54321",
        "tcp://[",
      ])
        expect(readLocalCredentialForTarget(home, target)).toBeNull();
    });
  },
);

test("Amble lock takes precedence over conflicting legacy endpoints without rewriting either record", () => {
  fixture((home) => {
    lock(home, "lyre.pid", "127.0.0.1:54321");
    lock(home, "amble.pid", "127.0.0.1:54322");
    const before = ["lyre.pid", "amble.pid"].map((filename) =>
      readFileSync(path.join(home, filename)),
    );
    expect(readLocalCredentialForTarget(home, "localhost:54321")).toBe(token);
    expect(readLocalCredentialForTarget(home, "localhost:54322")).toBeNull();
    expect(
      ["lyre.pid", "amble.pid"].map((filename) => readFileSync(path.join(home, filename))),
    ).toEqual(before);
  });
});

test.each(["", "{", "null", "{}", '{"listen":null}', '{"listen":54321}'])(
  "invalid current record %j fails closed instead of falling back to a valid legacy lock",
  (record) => {
    fixture((home) => {
      lock(home, "amble.pid", "127.0.0.1:54321");
      writeFileSync(path.join(home, "lyre.pid"), record);
      expect(readLocalCredentialForTarget(home, "localhost:54321")).toBeNull();
    });
  },
);

test("missing lock and missing or malformed credential fail closed", () => {
  fixture((home) => {
    expect(readLocalCredentialForTarget(home, "localhost:54321")).toBeNull();
    lock(home, "lyre.pid", "127.0.0.1:54321");
    writeFileSync(path.join(home, "local-credential"), "invalid credential");
    expect(readLocalCredentialForTarget(home, "localhost:54321")).toBeNull();
    rmSync(path.join(home, "local-credential"));
    expect(readLocalCredentialForTarget(home, "localhost:54321")).toBeNull();
  });
});

test.each([
  ["unix:///tmp/amble-credential-test.sock", "/tmp/amble-credential-test.sock", "/tmp/other.sock"],
  [
    "pipe://\\\\.\\pipe\\amble-credential-test",
    "\\\\.\\pipe\\amble-credential-test",
    "\\\\.\\pipe\\other",
  ],
])("socket endpoint %s retains exact normalized matching", (listen, target, other) => {
  fixture((home) => {
    lock(home, "lyre.pid", listen);
    expect(readLocalCredentialForTarget(home, target)).toBe(token);
    expect(readLocalCredentialForTarget(home, other)).toBeNull();
  });
});

test("a daemon that publishes an owner endpoint gets no legacy credential at its address", () => {
  fixture((home) => {
    writeFileSync(
      path.join(home, "lyre.pid"),
      JSON.stringify({
        pid: process.pid,
        startedAt: new Date().toISOString(),
        listen: "127.0.0.1:54321",
        ownerEndpoint: "/tmp/amble-owner-test.sock",
        hostname: "test",
        uid: 0,
      }),
    );
    expect(readLegacyLocalCredentialForTarget(home, "127.0.0.1:54321")).toBeNull();
    expect(readLocalCredentialForTarget(home, "127.0.0.1:54321")).toBe(token);
    lock(home, "lyre.pid", "127.0.0.1:54321");
    expect(readLegacyLocalCredentialForTarget(home, "127.0.0.1:54321")).toBe(token);
  });
});
