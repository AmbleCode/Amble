import {
  writeFileSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  existsSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createAgUiConfigService, createAgUiConfigStore } from "./config.js";
import { createAgUiCredentialStore } from "./credential-store.js";

const TOKEN = "sk-test-SECRET-token-123";
let home: string;
let service: ReturnType<typeof createAgUiConfigService>;

function everyFile(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? everyFile(path.join(dir, entry.name)) : [path.join(dir, entry.name)],
  );
}

beforeEach(() => {
  home = mkdtempSync(path.join(tmpdir(), "agui-config-"));
  service = createAgUiConfigService({
    store: createAgUiConfigStore(home),
    credentials: createAgUiCredentialStore(home),
  });
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

const input = { id: "ag-ui-demo", label: "Demo", url: "https://agents.example.com/run" };

describe("AG-UI provider configuration is Owner only", () => {
  it.each(["viewer", "agent"] as const)("denies a %s before touching storage", (actor) => {
    expect(() => service.list(actor)).toThrow(/AGUI_CONFIG_DENIED/);
    expect(() => service.save(actor, input)).toThrow(/AGUI_CONFIG_DENIED/);
    expect(() => service.setCredential(actor, "ag-ui-demo", TOKEN)).toThrow(/AGUI_CONFIG_DENIED/);
    expect(() => service.remove(actor, "ag-ui-demo")).toThrow(/AGUI_CONFIG_DENIED/);
    expect(everyFile(home)).toEqual([]);
  });

  it("does not let a Viewer or agent remove or overwrite an Owner's provider", () => {
    service.save("owner", input);
    service.setCredential("owner", "ag-ui-demo", TOKEN);
    expect(() => service.remove("viewer", "ag-ui-demo")).toThrow(/AGUI_CONFIG_DENIED/);
    expect(() => service.save("agent", { ...input, url: "https://evil.example.net/x" })).toThrow(
      /AGUI_CONFIG_DENIED/,
    );
    const [view] = service.list("owner");
    expect(view?.host).toBe("agents.example.com:443");
    expect(view?.hasCredential).toBe(true);
  });

  it("rejects ids that could collide with built-in providers", () => {
    expect(() => service.save("owner", { ...input, id: "claude" })).toThrow(/AGUI_CONFIG_INVALID/);
    expect(() => service.save("owner", { ...input, id: "ag-ui-../x" })).toThrow(
      /AGUI_CONFIG_INVALID/,
    );
  });

  it("validates the endpoint when saving", () => {
    expect(() => service.save("owner", { ...input, url: "http://agents.example.com/x" })).toThrow(
      /AGUI_ENDPOINT_BLOCKED/,
    );
  });
});

describe("AG-UI credential custody", () => {
  it("keeps the token only in an owner-only file and out of every view", () => {
    service.save("owner", input);
    service.setCredential("owner", "ag-ui-demo", TOKEN);
    const files = everyFile(home);
    const holders = files.filter((file) => readFileSync(file, "utf8").includes(TOKEN));
    expect(holders).toEqual([path.join(home, "ag-ui", "credentials", "ag-ui-demo.token")]);
    if (process.platform !== "win32") {
      expect(statSync(holders[0]!).mode & 0o077).toBe(0);
    }
    expect(JSON.stringify(service.list("owner"))).not.toContain(TOKEN);
    expect(readFileSync(path.join(home, "ag-ui", "providers.json"), "utf8")).not.toContain(TOKEN);
  });

  it("refuses odd tokens and unknown providers, and deletes the secret with the provider", () => {
    service.save("owner", input);
    expect(() => service.setCredential("owner", "ag-ui-demo", "has space")).toThrow(
      /AGUI_CONFIG_INVALID/,
    );
    expect(() => service.setCredential("owner", "ag-ui-none", TOKEN)).toThrow(
      /AGUI_CONFIG_INVALID/,
    );
    service.setCredential("owner", "ag-ui-demo", TOKEN);
    service.remove("owner", "ag-ui-demo");
    expect(everyFile(path.join(home, "ag-ui", "credentials"))).toEqual([]);
    expect(service.list("owner")).toEqual([]);
  });

  it("binds the disclosure confirmation to the normalized URL and clears it on change", () => {
    const confirmed = service.save("owner", {
      ...input,
      confirmUrl: "https://agents.example.com/run",
    });
    expect(confirmed.disclosureConfirmed).toBe(true);
    // Key or label changes keep it; a URL change clears it.
    expect(service.save("owner", { ...input, label: "Renamed" }).disclosureConfirmed).toBe(true);
    expect(
      service.save("owner", { ...input, url: "https://other.example.com/run" }).disclosureConfirmed,
    ).toBe(false);
    expect(() =>
      service.save("owner", { ...input, confirmUrl: "https://elsewhere.example.com/run" }),
    ).toThrow(/AGUI_DISCLOSURE_UNCONFIRMED/);
  });

  it("treats a corrupt providers file as empty rather than throwing", () => {
    service.save("owner", input);
    writeFileSync(path.join(home, "ag-ui", "providers.json"), "{not json");
    expect(service.list("owner")).toEqual([]);
  });
});

describe("AG-UI private-network confirmation and edits (ADR-0183)", () => {
  const lan = { id: "ag-ui-lan", label: "LAN", url: "https://192.168.1.20:8443/run" };

  it("refuses a private-network address unless the Owner confirms that host:port", () => {
    expect(() => service.save("owner", lan)).toThrow(/AGUI_ENDPOINT_BLOCKED/);
    expect(() => service.save("owner", { ...lan, confirmPrivateNetwork: false })).toThrow(
      /AGUI_ENDPOINT_BLOCKED/,
    );
    const view = service.save("owner", { ...lan, confirmPrivateNetwork: true });
    expect(view.privateNetworkConfirmed).toBe(true);
    expect(view.host).toBe("192.168.1.20:8443");
    expect(
      JSON.parse(readFileSync(path.join(home, "ag-ui", "providers.json"), "utf8")),
    ).toMatchObject({
      providers: { "ag-ui-lan": { privateNetworkHost: "192.168.1.20:8443" } },
    });
  });

  it("keeps the confirmation on a label edit, clears it when the host or port changes", () => {
    service.save("owner", { ...lan, confirmPrivateNetwork: true });
    expect(service.save("owner", { id: lan.id, label: "Renamed" }).privateNetworkConfirmed).toBe(
      true,
    );
    expect(() => service.save("owner", { ...lan, url: "https://192.168.1.20:9000/run" })).toThrow(
      /AGUI_ENDPOINT_BLOCKED/,
    );
    expect(() => service.save("owner", { ...lan, url: "https://192.168.1.21:8443/run" })).toThrow(
      /AGUI_ENDPOINT_BLOCKED/,
    );
  });

  it("takes the confirmation back with an explicit false; the endpoint stays listed, unconfirmed", () => {
    service.save("owner", { ...lan, confirmPrivateNetwork: true });
    const revoked = service.save("owner", {
      id: lan.id,
      label: "LAN",
      confirmPrivateNetwork: false,
    });
    expect(revoked.privateNetworkConfirmed).toBe(false);
    expect(
      JSON.parse(readFileSync(path.join(home, "ag-ui", "providers.json"), "utf8")).providers[
        "ag-ui-lan"
      ],
    ).not.toHaveProperty("privateNetworkHost");
  });

  it("edits an existing endpoint without resending its address, and never returns the address", () => {
    service.save("owner", { ...input, confirmDisclosure: true });
    const edited = service.save("owner", { id: input.id, label: "New name", header: "X-Api-Key" });
    expect(edited).toMatchObject({
      label: "New name",
      host: "agents.example.com:443",
      header: "X-Api-Key",
      disclosureConfirmed: true,
    });
    expect(JSON.stringify(edited)).not.toContain("/run");
    expect(() => service.save("owner", { id: "ag-ui-none", label: "No address" })).toThrow(
      /AGUI_CONFIG_INVALID/,
    );
  });

  it("a plain disclosure confirmation of the saved address is dropped by an explicit false", () => {
    service.save("owner", { ...input, confirmDisclosure: true });
    expect(
      service.save("owner", { id: input.id, label: "Demo", confirmDisclosure: false })
        .disclosureConfirmed,
    ).toBe(false);
  });

  it.each(["viewer", "agent"] as const)(
    "denies %s the key removal before touching storage",
    (actor) => {
      service.save("owner", input);
      service.setCredential("owner", input.id, TOKEN);
      expect(() => service.clearCredential(actor, input.id)).toThrow(/AGUI_CONFIG_DENIED/);
      expect(service.list("owner")[0]?.hasCredential).toBe(true);
      service.clearCredential("owner", input.id);
      expect(service.list("owner")[0]?.hasCredential).toBe(false);
    },
  );
});
