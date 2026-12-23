import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { renderOpenNftRuleset } from "./egress-policy.js";

/**
 * Loads the real ruleset into a real kernel, in two throwaway network namespaces joined by a veth
 * pair, and opens TCP connections through it. Needs Linux, `ip`, `nft` and passwordless sudo, which
 * the hosted Ubuntu runners have; everywhere else it is skipped.
 */
function has(command: string, args: string[]): boolean {
  return spawnSync(command, args, { stdio: "ignore", timeout: 10_000 }).status === 0;
}
const runnable =
  process.platform === "linux" &&
  has("sudo", ["-n", "true"]) &&
  has("sudo", ["-n", "nft", "--version"]) &&
  has("sudo", ["-n", "ip", "netns", "list"]) &&
  has("which", ["python3", "setpriv"]);

const SCRIPT = String.raw`
set -eu
a=amble-egress-a-$$
b=amble-egress-b-$$
cleanup() {
  [ -n "${"$"}{server:-}" ] && kill "$server" 2>/dev/null || true
  ip netns del $a 2>/dev/null || true
  ip netns del $b 2>/dev/null || true
}
trap cleanup EXIT
ip netns add $a
ip netns add $b
ip link add va netns $a type veth peer name vb netns $b
for n in $a $b; do ip -n $n link set lo up; done
ip -n $a addr add 198.51.100.1/24 dev va
ip -n $a addr add 2001:db8:1::1/64 dev va nodad
ip -n $b addr add 198.51.100.2/24 dev vb
ip -n $b addr add 2001:db8:1::2/64 dev vb nodad
for t in 203.0.113.10 10.77.0.1 172.16.5.1 192.168.9.1 100.64.0.1 169.254.169.254; do
  ip -n $b addr add $t/32 dev vb
done
for t in 2001:db8:2::10 fdaa::3; do ip -n $b addr add $t/128 dev vb nodad; done
ip -n $a link set va up
ip -n $b link set vb up
ip -n $a route add default via 198.51.100.2
ip -n $a -6 route add default via 2001:db8:1::2
ip netns exec $b python3 -c '
import select, socket
socks = []
for port in (80, 443, 22, 23, 445, 25, 465, 587, 2465, 2525, 2587):
    s = socket.socket(socket.AF_INET6, socket.SOCK_STREAM)
    s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    s.setsockopt(socket.IPPROTO_IPV6, socket.IPV6_V6ONLY, 0)
    s.bind(("::", port)); s.listen(64); socks.append(s)
while True:
    for s in select.select(socks, [], [])[0]:
        c, _ = s.accept(); c.close()
' &
server=$!
sleep 1
probe() { # label uid host port
  if ip netns exec $a setpriv --reuid=$2 --regid=$2 --clear-groups python3 -c '
import socket, sys
socket.create_connection((sys.argv[1], int(sys.argv[2])), timeout=3).close()
' $3 $4 2>/dev/null; then echo "$1 open"; else echo "$1 blocked"; fi
}
probe before-smtp 1000 203.0.113.10 25
probe before-private 1000 10.77.0.1 80
ip netns exec $a nft -f - <<'RULES'
__RULES__
RULES
probe public-80 1000 203.0.113.10 80
probe public-443 1000 203.0.113.10 443
probe public6-443 1000 2001:db8:2::10 443
for p in 25 465 587 2465 2525 2587; do probe smtp-$p 1000 203.0.113.10 $p; done
probe smtp6-587 1000 2001:db8:2::10 587
probe scan-23 1000 203.0.113.10 23
probe scan-445 1000 203.0.113.10 445
probe private-10 1000 10.77.0.1 80
probe private-172 1000 172.16.5.1 80
probe private-192 1000 192.168.9.1 80
probe cgnat 1000 100.64.0.1 80
probe metadata 1000 169.254.169.254 80
probe fly-private6 1000 fdaa::3 80
probe root-private 0 10.77.0.1 80
probe root-smtp 0 203.0.113.10 25
ip netns exec $a setpriv --reuid=1000 --regid=1000 --clear-groups python3 -c '
import socket
opened = 0
for _ in range(60):
    try:
        socket.create_connection(("203.0.113.10", 22), timeout=1).close()
        opened += 1
    except OSError:
        pass
print("ssh-burst", "limited" if 15 <= opened <= 30 else "opened " + str(opened))
'
`;

describe.skipIf(!runnable)("open policy on a real kernel", () => {
  it("lets the public web through and stops mail, scan ports, private ranges, metadata and SSH bursts", () => {
    const script = SCRIPT.replace("__RULES__", renderOpenNftRuleset({ uid: 1000 }).trimEnd());
    const result = spawnSync("sudo", ["-n", "bash", "-s"], {
      input: script,
      encoding: "utf8",
      timeout: 110_000,
    });
    expect(result.stderr).toBe("");
    expect(result.stdout.trim().split("\n")).toEqual([
      // The same destinations are reachable before the rules load, so "blocked" below means the rules.
      "before-smtp open",
      "before-private open",
      "public-80 open",
      "public-443 open",
      "public6-443 open",
      "smtp-25 blocked",
      "smtp-465 blocked",
      "smtp-587 blocked",
      "smtp-2465 blocked",
      "smtp-2525 blocked",
      "smtp-2587 blocked",
      "smtp6-587 blocked",
      "scan-23 blocked",
      "scan-445 blocked",
      "private-10 blocked",
      "private-172 blocked",
      "private-192 blocked",
      "cgnat blocked",
      "metadata blocked",
      "fly-private6 blocked",
      "root-private open",
      "root-smtp open",
      "ssh-burst limited",
    ]);
  }, 120_000);
});
