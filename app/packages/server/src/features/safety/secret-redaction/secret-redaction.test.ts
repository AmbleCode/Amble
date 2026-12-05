import { beforeEach, describe, expect, it } from "vitest";
import { SecretValueRegistry, redactForArchive, redactSecrets, appliedSecrets } from "./index.js";

// Token-shaped literals are built by concatenation so source scanners do not flag the fixtures.
const MFA =
  "mfa." +
  "VkO_2G4Qv3T--NO--lWetW_tjND-toY_XyGMTCsGrhkGRlEjJ1nHPvKIhQEB" +
  "Zq1rJ8mN0pQ2sT4uV6wX8yA0";
const SNOWFLAKE = Buffer.from("123456789012345678").toString("base64url");
const DISCORD = `${SNOWFLAKE}.GxAbCd.7Zq1rJ8mN0pQ2sT4uV6wX8yA0bC2dE4f`;
const BODY = [
  "MIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQC7VJTUt9Us8cKj",
  "MzEfYyjiWA4R4/M2bS1GB4t7NXp98C3SC6dVMvDuictGeurT8jNbvJZHtCSuYEvu",
];
const PEM = `-----BEGIN PRIVATE KEY-----\n${BODY.join("\n")}\n-----END PRIVATE KEY-----`;

describe("redactSecrets", () => {
  it("masks DB URL passwords, including ones holding a colon", () => {
    const out = redactSecrets("db postgres://app:s3cr:et!pw@db.internal:5432/app ok");
    expect(out).not.toContain("s3cr");
    expect(out).toContain("@db.internal:5432/app");
    expect(redactSecrets("postgres://app:${DB_PASSWORD}@host/db")).toBe(
      "postgres://app:${DB_PASSWORD}@host/db",
    );
  });

  it("masks DB URL query passwords and leaves other params", () => {
    const out = redactSecrets(
      "postgresql://db/app?user=app&password=hunter2hunter2&sslmode=require",
    );
    expect(out).toBe(`postgresql://db/app?user=app&password=[redacted]&sslmode=require`);
    expect(redactSecrets("jdbc:mysql://db/app?pwd=abc12345;x=1")).toContain("pwd=[redacted]");
    // Web URLs keep their query unless an archival sink asks.
    expect(redactSecrets("https://x.example/y?password=abcdef")).toContain("password=abcdef");
  });

  it("masks credential-named query params only for archival sinks", () => {
    const url = "https://x.example/y?api_key=AQ.Ab8RN6Jx2kq9Zs0VwT4yLm3PbQe7&page=2";
    expect(redactSecrets(url)).toContain("AQ.Ab8RN6Jx");
    const archived = redactForArchive(`GET ${url} failed`);
    expect(archived).not.toContain("AQ.Ab8RN6Jx");
    expect(archived).toContain("page=2");
  });

  it("masks Discord bot tokens by shape and bounds mfa tokens to 84 characters", () => {
    expect(redactSecrets(`connecting with ${DISCORD}`)).toBe("connecting with [redacted]");
    expect(redactSecrets(`{"value": "${DISCORD}"}`)).not.toContain(DISCORD);
    expect(redactSecrets(MFA)).toBe("[redacted]");
    for (const text of [
      "ok = mfa.verify_totp_code_for_user(user, code)",
      "mfa.require_totp_for_admin_users: true",
      "import mfa.authentication_backends_module",
    ])
      expect(redactSecrets(text)).toBe(text);
  });

  it("masks an mfa token glued to an escape spelling", () => {
    for (const left of ["\\n", "%0A", "\\u0020", "\\b", "\\f", "\\x0c"])
      expect(redactSecrets(`line${left}${MFA}`)).not.toContain(MFA);
  });

  it("does not treat a dotted identifier that is not a snowflake as a token", () => {
    const text = "Mabcdefghijklmnopqrstuvwxy.abcdef.ABCDEFGHIJKLMNOPQRSTUVWXYZ0123";
    expect(redactSecrets(text)).toBe(text);
    expect(redactSecrets(`${DISCORD}.foo`)).toBe(`${DISCORD}.foo`);
  });

  it("masks every netrc password on one line", () => {
    const out = redactSecrets(
      "machine a login u password pw-one-1 machine b login v password pw-two-2\n",
    );
    expect(out).not.toContain("pw-one-1");
    expect(out).not.toContain("pw-two-2");
    expect(out).toContain("machine b login v password");
  });

  it("leaves prose that mentions a password alone", () => {
    expect(redactSecrets("password reset emails are sent hourly")).toBe(
      "password reset emails are sent hourly",
    );
  });

  it("masks a PEM, bare or inside service-account JSON", () => {
    expect(redactSecrets(`key:\n${PEM}\nend`)).not.toContain(BODY[0]);
    const json = JSON.stringify({ type: "service_account", private_key: PEM + "\n", n: "x" });
    const out = redactSecrets(json);
    expect(out).not.toContain(BODY[1]);
    expect(out).toContain('"n":"x"');
  });

  it("masks token shapes, bearer values and key=value assignments", () => {
    const out = redactSecrets(
      `Authorization: Bearer abcdefghijklmnop token=${"ghp_" + "a".repeat(30)} api_key: "plainvalue123"`,
    );
    expect(out).not.toContain("abcdefghijklmnop");
    expect(out).not.toContain("plainvalue123");
    expect(out).not.toContain("ghp_");
  });

  it("keeps opt-in phone redaction off unless asked", () => {
    expect(redactSecrets("call +14155550123")).toBe("call +14155550123");
    expect(redactSecrets("call +14155550123", { phoneNumbers: true })).toBe("call [phone]");
  });
});

describe("SecretValueRegistry", () => {
  let registry: SecretValueRegistry;
  beforeEach(() => {
    registry = new SecretValueRegistry();
    appliedSecrets.clear();
  });

  it("masks a registered value and each body line of a multi-line secret", () => {
    registry.register(PEM);
    const split = PEM.split("\n")
      .filter((line) => !line.includes("PRIVATE"))
      .join("\n");
    const out = registry.redact(split);
    expect(out).not.toContain(BODY[0]);
    expect(out).not.toContain(BODY[1]);
  });

  it("registers PEM body lines held inside service-account JSON once decoded", () => {
    for (const indent of [undefined, 2]) {
      const sa = JSON.stringify(
        { project_id: "demo-project", private_key: PEM + "\n" },
        null,
        indent,
      );
      const reg = new SecretValueRegistry();
      reg.register(sa);
      const shown = (JSON.parse(sa) as { private_key: string }).private_key
        .split("\n")
        .filter((line) => !line.includes("PRIVATE"))
        .join("\n");
      expect(reg.redact(shown)).not.toContain(BODY[0]);
      expect(reg.redact("demo-project")).toBe("demo-project");
    }
  });

  it("does not register the joined form of a short multi-line value", () => {
    registry.register("us-east\neu-west");
    expect(registry.redact("deploy to us-easteu-west later")).toBe(
      "deploy to us-easteu-west later",
    );
  });

  it("ignores short values and feeds redactForArchive", () => {
    registry.register("abc");
    expect(registry.redact("abc")).toBe("abc");
    appliedSecrets.register("opaque-secret-value-123");
    expect(redactForArchive("failed with opaque-secret-value-123")).toBe("failed with [redacted]");
  });
});
