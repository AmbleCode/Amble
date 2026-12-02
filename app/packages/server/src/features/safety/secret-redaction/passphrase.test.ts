import { describe, expect, it } from "vitest";
import { containsPassphrase, redactSecrets } from "./redact.js";

/** Fixtures only; none of these is a real secret. */
const SECRET = "hunter2-fixture";

describe("passphrases", () => {
  it.each([
    `gpg --batch --passphrase ${SECRET} -c notes.txt`,
    `gpg --batch --passphrase "correct ${SECRET} staple" -c notes.txt`,
    `gpg --passphrase='correct ${SECRET}' -d notes.gpg`,
    `BORG_PASSPHRASE=${SECRET} borg create repo::a .`,
    `export BORG_NEW_PASSPHRASE="two ${SECRET} words"`,
    `openssl enc -aes-256-cbc -passin pass:${SECRET} -in a -out b`,
    `openssl rsa -in k.pem -passout pass:"two ${SECRET} words"`,
    `openssl pkcs12 -export -passout "pass:two ${SECRET} words"`,
    `openssl pkcs8 -pass pass:${SECRET}`,
    `ssh-keygen -t ed25519 -N ${SECRET} -f ./key`,
    `ssh-keygen -t ed25519 -f ./key -N "two ${SECRET} words"`,
    `ssh-keygen -p -f ./key -P ${SECRET} -N ${SECRET}-next`,
    `ssh-keygen -f "a;b" -N${SECRET}`,
    `{"passphrase":"${SECRET}"}`,
  ])("masks the secret in %s", (command) => {
    const out = redactSecrets(command);
    expect(out).not.toContain(SECRET);
    expect(out).toContain("[redacted]");
  });

  it.each([
    `gpg --passphrase "correct ${SECRET} staple" -c notes.txt`,
    `ssh-keygen -N "${SECRET}" -f ./key`,
    `openssl rsa -passin pass:"two ${SECRET} words" -in k.pem`,
    `openssl rsa -passout "pass:two ${SECRET} words" -in k.pem`,
  ])("masks a quoted secret inside JSON text: %s", (command) => {
    const out = redactSecrets(JSON.stringify({ command }));
    expect(out).not.toContain(SECRET);
    expect(out).toContain("[redacted]");
  });

  it("masks a passphrase query value in an archived address", () => {
    expect(
      redactSecrets(`https://mcp.example.test/mcp?passphrase=${SECRET}`, { urls: true }),
    ).not.toContain(SECRET);
  });

  it("keeps the rest of the command readable", () => {
    expect(redactSecrets(`ssh-keygen -t ed25519 -N ${SECRET} -f ./key`)).toBe(
      "ssh-keygen -t ed25519 -N [redacted] -f ./key",
    );
    expect(redactSecrets(`openssl rsa -passin pass:${SECRET} -in k.pem`)).toBe(
      "openssl rsa -passin pass:[redacted] -in k.pem",
    );
    expect(redactSecrets(`gpg --passphrase ${SECRET} -c notes.txt`)).toBe(
      "gpg --passphrase [redacted] -c notes.txt",
    );
  });

  it.each([
    "gpg --passphrase-fd 0 -c notes.txt",
    "gpg --passphrase-file /run/gpg-key -c notes.txt",
    "gpg --passphrase-fd=0 -c notes.txt",
    "gpg --passphrase-file=/run/gpg-key -c notes.txt",
    'gpg --passphrase "$GPG_PASS" -c notes.txt',
    "openssl rsa -passin env:KEY_PASS -in k.pem",
    "openssl rsa -passin file:/run/key-pass -in k.pem",
    'openssl rsa -passout pass:"${KEY_PASS}" -in k.pem',
    'ssh-keygen -t ed25519 -N "" -f ./key',
    "ssh-keygen -y -f ./key | head -N 5",
    "grep -N pattern notes.txt",
    "tests pass: 3, fail: 0",
  ])("leaves %s alone", (command) => {
    expect(redactSecrets(command)).toBe(command);
    expect(containsPassphrase(command)).toBe(false);
  });
});
