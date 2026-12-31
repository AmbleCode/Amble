import { describe, expect, it, vi } from "vitest";
import { createFirewallGate, firewallAllows } from "./windows-firewall.js";
import { OwnerLanSettings } from "./owner-lan-settings.js";

const program = "C:\\Users\\Zoë\\AppData\\Local\\Programs\\Amble\\Amble.exe";
const escaped = program.replaceAll("\\", "\\\\");

function rule(action: "Allow" | "Block", extra = "", app = escaped, active = "TRUE") {
  return `"{id-${action}}"="v2.31|Action=${action}|Active=${active}|Dir=In|${extra}App=${app}|Name=amble|"`;
}

describe("firewallAllows", () => {
  it("needs an enabled inbound allow rule for this program", () => {
    expect(firewallAllows("", program)).toBe(false);
    expect(firewallAllows(rule("Allow", "Profile=Private|"), program.toUpperCase())).toBe(true);
    expect(firewallAllows(rule("Allow", "", escaped, "FALSE"), program)).toBe(false);
    expect(firewallAllows(rule("Allow", "", "C:\\\\other.exe"), program)).toBe(false);
    expect(firewallAllows(rule("Allow").replace("Dir=In", "Dir=Out"), program)).toBe(false);
  });

  it("is overruled by the block rule a dismissed prompt leaves", () => {
    expect(firewallAllows([rule("Allow"), rule("Block")].join("\r\n"), program)).toBe(false);
  });

  it("expands environment variables in the rule's path", () => {
    const text = rule("Allow", "", "%localappdata%\\\\Programs\\\\Amble\\\\Amble.exe");
    const env = { LOCALAPPDATA: "C:\\Users\\Zoë\\AppData\\Local" };
    expect(firewallAllows(text, program, env)).toBe(true);
  });
});

describe("createFirewallGate", () => {
  const gate = { desktopManaged: true, enabled: true, program };

  it("never reads when it does not apply, and stays open when rules cannot be read", async () => {
    const read = vi.fn(async () => "");
    const off = createFirewallGate({ ...gate, enabled: false, read });
    await off.refresh();
    expect(off.blocked()).toBe(false);
    expect(read).not.toHaveBeenCalled();
    const unreadable = createFirewallGate({
      ...gate,
      read: async () => {
        throw new Error("denied");
      },
    });
    await unreadable.refresh();
    expect(unreadable.blocked()).toBe(false);
  });

  it("notices a new rule after the recheck interval", async () => {
    let text = "";
    let at = 0;
    const firewall = createFirewallGate({ ...gate, read: async () => text, now: () => at });
    await firewall.refresh();
    expect(firewall.blocked()).toBe(true);
    text = rule("Allow");
    expect(firewall.blocked()).toBe(true);
    at = 5_000;
    firewall.blocked();
    await vi.waitFor(() => expect(firewall.blocked()).toBe(false));
  });
});

describe("OwnerLanSettings behind the firewall", () => {
  it("does not listen, reports why, and binds once the rule appears", async () => {
    let blocked = true;
    const settings = new OwnerLanSettings({
      read: () => ({ enabled: true, interfaceName: "lan", address: "192.168.1.2", port: 6792 }),
      save: () => {},
      withdraw: async () => {},
      available: () => false,
      blocked: () => blocked,
      environment: {},
      interfaces: () => ({
        lan: [
          {
            address: "192.168.1.2",
            family: "IPv4",
            internal: false,
            netmask: "255.255.255.0",
            mac: "00:00:00:00:00:01",
            cidr: "192.168.1.2/24",
          },
        ],
      }),
    });
    const bind = vi.fn(async () => ({ close: async () => {} }));
    await expect(settings.start(bind)).rejects.toThrow("OWNER_LAN_FIREWALL");
    expect(bind).not.toHaveBeenCalled();
    expect(settings.state()).toMatchObject({
      code: "OWNER_LAN_FIREWALL",
      restartRequired: false,
      saved: { enabled: true },
    });
    blocked = false;
    await settings.start(bind);
    expect(bind).toHaveBeenCalledTimes(1);
  });
});
