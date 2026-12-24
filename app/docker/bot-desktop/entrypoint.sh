#!/bin/sh
# Applies the bot's egress policy, then starts the display, window manager and desktop agent
# as the unprivileged `bot` user. AMBLE_BOT_EGRESS is the host-issued JSON policy.
set -eu

: "${AMBLE_DESKTOP_TOKEN:?missing}"
: "${AMBLE_DESKTOP_BOT_ID:?missing}"
POLICY="${AMBLE_BOT_EGRESS:-}"

# Default deny: only loopback and replies on connections the Fly proxy opened may leave.
iptables -P OUTPUT DROP
iptables -A OUTPUT -o lo -j ACCEPT
iptables -A OUTPUT -m state --state ESTABLISHED,RELATED -j ACCEPT
if command -v ip6tables >/dev/null 2>&1; then
  ip6tables -P OUTPUT DROP
  ip6tables -A OUTPUT -o lo -j ACCEPT
  ip6tables -A OUTPUT -m state --state ESTABLISHED,RELATED -j ACCEPT
fi

case "$POLICY" in
  '{"mode":"open"}')
    # Paid desktops: the public internet. Internal ranges, metadata addresses, mail-sending and
    # scan-prone ports stay closed. A rule that cannot be installed aborts the start (set -e), and the
    # default above is DROP, so a partial policy never opens more.
    for ns in $(awk '/^nameserver/ {print $2}' /etc/resolv.conf); do
      case "$ns" in
        *:*) tool=ip6tables ;;
        *) tool=iptables ;;
      esac
      "$tool" -A OUTPUT -p udp -d "$ns" --dport 53 -j ACCEPT
      "$tool" -A OUTPUT -p tcp -d "$ns" --dport 53 -j ACCEPT
    done
    for tool in iptables ip6tables; do
      command -v "$tool" >/dev/null 2>&1 || continue
      # Mail, then telnet and Windows file sharing.
      for port in 25 465 587 2465 2525 2587 23 135 137 139 445; do
        "$tool" -A OUTPUT -p tcp --dport "$port" -j DROP
      done
    done
    for range in 0.0.0.0/8 10.0.0.0/8 100.64.0.0/10 127.0.0.0/8 169.254.0.0/16 172.16.0.0/12 \
      192.0.0.0/24 192.0.2.0/24 192.88.99.0/24 192.168.0.0/16 198.18.0.0/15 198.51.100.0/24 \
      203.0.113.0/24 224.0.0.0/3; do
      iptables -A OUTPUT -d "$range" -j DROP
    done
    iptables -A OUTPUT -j ACCEPT
    if command -v ip6tables >/dev/null 2>&1; then
      # Only global unicast, minus the ranges that embed or tunnel to IPv4.
      for range in 2001::/32 2001:db8::/32 2002::/16; do
        ip6tables -A OUTPUT -d "$range" -j DROP
      done
      ip6tables -A OUTPUT -d 2000::/3 -j ACCEPT
    fi
    ;;
  *'"allow-list"'*)
    # Allow-listed hosts: resolve once at start, HTTPS only, plus DNS to the VM resolver.
    HOSTS=$(printf '%s' "$POLICY" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const p=JSON.parse(s);for(const h of p.hosts||[])if(/^[a-z0-9.-]{1,253}$/i.test(h))console.log(h)}catch{}})')
    for ns in $(awk '/^nameserver/ {print $2}' /etc/resolv.conf); do
      iptables -A OUTPUT -p udp -d "$ns" --dport 53 -j ACCEPT 2>/dev/null || true
    done
    for host in $HOSTS; do
      for ip in $(getent ahostsv4 "$host" | awk '{print $1}' | sort -u); do
        iptables -A OUTPUT -p tcp -d "$ip" --dport 443 -j ACCEPT
      done
    done
    ;;
esac

exec su bot -s /bin/sh -c '
  Xvfb "$DISPLAY" -screen 0 1280x800x24 -nolisten tcp &
  # Wait for the display before anything uses it.
  i=0; until xdotool getdisplaygeometry >/dev/null 2>&1; do i=$((i+1)); [ "$i" -gt 50 ] && exit 1; sleep 0.2; done
  # fluxbox runs fbsetbg for its default wallpaper, which needs a working `display` and otherwise
  # pops an error dialog over the desktop (seen on live Fly). A plain root is enough here.
  mkdir -p "$HOME/.fluxbox" && printf "background: none\n" > "$HOME/.fluxbox/overlay"
  fluxbox >/dev/null 2>&1 &
  exec node /opt/amble/agent.mjs
'
