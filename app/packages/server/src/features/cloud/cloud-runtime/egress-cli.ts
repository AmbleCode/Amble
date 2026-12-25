import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import {
  parseEgressEnvironment,
  renderDnsmasqConfig,
  renderNftRuleset,
  renderOpenDnsmasqConfig,
  renderOpenNftRuleset,
  resolveEgress,
} from "./egress-policy.js";

/**
 * Applies `AMBLE_CLOUD_EGRESS` for the image entrypoint, as root, before the daemon starts.
 * With no policy, or `full`, it changes nothing. With `none`, `limited` or `open` any failed step exits
 * non-zero so the computer never runs with a policy it did not enforce.
 */

const COMPUTER_UID = 1000;
const DNSMASQ_CONFIG = "/etc/dnsmasq-egress.conf";
const RESOLV_CONF = "/etc/resolv.conf";

function run(command: string, args: string[], input?: string) {
  const result = spawnSync(command, args, { input, encoding: "utf8" });
  if (result.error || result.status !== 0) {
    const detail = (result.stderr || String(result.error ?? "")).trim().split("\n")[0];
    throw new Error(`${command} failed: ${detail}`);
  }
}

function upstreamResolver(): string {
  const text = readFileSync(RESOLV_CONF, "utf8");
  for (const line of text.split("\n")) {
    const match = /^nameserver\s+(\S+)/u.exec(line);
    if (match && match[1] !== "127.0.0.1" && match[1] !== "::1") return match[1]!;
  }
  throw new Error("No upstream resolver found in resolv.conf");
}

export function applyEgress(env: NodeJS.ProcessEnv): "none-configured" | "full" | "enforced" {
  const config = parseEgressEnvironment(env.AMBLE_CLOUD_EGRESS);
  if (!config) return "none-configured";
  if (config.level === "full") return "full";
  if (process.getuid?.() !== 0) throw new Error("Egress enforcement needs root");
  const upstream = upstreamResolver();
  let dnsmasq: string;
  let ruleset: string;
  if (config.level === "open") {
    dnsmasq = renderOpenDnsmasqConfig({ upstream });
    ruleset = renderOpenNftRuleset({ uid: COMPUTER_UID });
  } else {
    const policy = resolveEgress(config, {
      controlUrl: env.AMBLE_CLOUD_RUNTIME_URL ?? "",
      relayEndpoint: env.AMBLE_RELAY_ENDPOINT,
    });
    dnsmasq = renderDnsmasqConfig({ domains: policy.domains, upstream });
    ruleset = renderNftRuleset({ uid: COMPUTER_UID, addresses: policy.addresses });
  }
  writeFileSync(DNSMASQ_CONFIG, dnsmasq, { mode: 0o644 });
  // Remove any earlier table so a restart cannot stack rules, then load the new one.
  spawnSync("nft", ["delete", "table", "inet", "egress"], { encoding: "utf8" });
  run("nft", ["-f", "-"], ruleset);
  // The resolver drops to `nobody` and keeps only CAP_NET_ADMIN, which it needs to fill the set.
  // The computer user sends it DNS packets, so it must not run as root.
  run("dnsmasq", [`--conf-file=${DNSMASQ_CONFIG}`, "--user=nobody"]);
  writeFileSync(RESOLV_CONF, "nameserver 127.0.0.1\n");
  run("nft", ["list", "table", "inet", "egress"]);
  return "enforced";
}

function main(): void {
  try {
    const outcome = applyEgress(process.env);
    if (outcome === "enforced") {
      console.log("Cloud egress policy enforced.");
    }
  } catch (error) {
    console.error(`CLOUD_EGRESS_FAILED: ${error instanceof Error ? error.message : "unknown"}`);
    process.exit(1);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
