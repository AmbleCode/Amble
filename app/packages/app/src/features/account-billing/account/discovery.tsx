import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import {
  HostDirectoryStatusSchema,
  type HostDirectoryStatus,
} from "@getpaseo/protocol/host-directory";
import type { AccountBridge } from "@/desktop/host";
import { Button } from "@/components/ui/button";
import { usePanelVisible } from "@/components/settings/panel-visibility";
import { useHosts } from "@/runtime/host-runtime";
import { useLocalDaemonServerId } from "@/hooks/use-is-local-daemon";
import type { ConnectionFailure } from "@/utils/connection-failure";
import {
  hostIdentityKey,
  reconcileDiscoveredHosts,
  reconcileRetainedSavedHosts,
  savedDirectoryEntries,
  type DiscoveredHostRelation,
} from "./discovery-model";
import type { HostDirectoryOffer } from "./pair-account-host";
import { describePairingFailure } from "./pair-failure";
import { AccountComputerPickerHeader, AccountComputerTile } from "./computer-picker";

/** Only a changed key needs its own line; the common states share the footer note. */
function rowDetail(relation: DiscoveredHostRelation): string | null {
  return relation === "key-changed"
    ? "Key changed. Review this computer in Devices before pairing again."
    : null;
}
const phaseText: Record<Exclude<HostDirectoryStatus["phase"], "available">, string> = {
  unconfigured: "Account discovery is not configured for this build.",
  "signed-out": "Sign in to discover your computers.",
  idle: "Check for computers signed in to this account.",
  loading: "Checking for your computers…",
  unavailable:
    "Account discovery is unavailable or turned off. Saved connections remain in Devices.",
};
type DirectoryRequest = NonNullable<AccountBridge["directory"]>;
interface Snapshot {
  status: HostDirectoryStatus;
  deadlines: Map<string, number>;
}
// Stable across lease renewals: a host that keeps checking in has a new expiry
// every poll, but the same serverId and pinned key. Identity must never include
// the expiry or any time-varying field, or every refresh looks like a new host
// and re-announces it (repeat pairing / double-pair). The expiry stays a
// separate freshness field: reconcileDiscoveredHosts drops expired entries and
// the deadlines map below tracks the lease deadline per identity. The key itself
// is owned by discovery-model so the join watcher and the section agree.
export { hostIdentityKey };

export interface AccountPairingContinuation {
  pairLabel: string;
  continueLabel: string;
  onContinue(): void;
}

function AccountPairingAction({
  canPair,
  selectedCount,
  pairing,
  continuation,
  onPress,
}: {
  canPair: boolean;
  selectedCount: number;
  pairing: boolean;
  continuation?: AccountPairingContinuation;
  onPress(): void;
}) {
  const { t } = useTranslation();
  if (!canPair || (!pairing && !selectedCount && !continuation)) return null;
  let label = continuation?.continueLabel;
  if (pairing) label = t("phoneAudit.connect.pairingComputers");
  else if (selectedCount) {
    const pairLabel = selectedCount === 1 ? "Pair" : `Pair ${selectedCount}`;
    label = continuation?.pairLabel ?? pairLabel;
  }
  return (
    <Button
      variant={pairing || selectedCount ? "default" : "outline"}
      loading={pairing}
      onPress={onPress}
      testID="account-host-pair"
    >
      {label}
    </Button>
  );
}

export function AccountDiscoverySection({
  bridge,
  accountIdentity,
  onDiscoveredHost,
  onPair,
  pairingContinuation,
  selectedHostIds,
  onToggleHost,
  onSelectedOffersChange,
  onSelectedSavedHostIdsChange,
}: {
  bridge?: AccountBridge;
  accountIdentity: string | null;
  /** Called once per host newly seen for this account, to admit it automatically. */
  onDiscoveredHost?(offer: HostDirectoryStatus["entries"][number]["offer"]): void;
  /** Pair the selected, not-yet-saved computers now, on explicit request. */
  onPair?(offers: HostDirectoryOffer[]): Promise<void>;
  pairingContinuation?: AccountPairingContinuation;
  /** Selected computers. When a toggle handler is given, tiles become multi-select. */
  selectedHostIds?: ReadonlySet<string>;
  onToggleHost?(serverId: string): void;
  onSelectedOffersChange?(offers: HostDirectoryOffer[]): void;
  onSelectedSavedHostIdsChange?(ids: string[]): void;
}) {
  if (!accountIdentity) return null;
  if (!bridge?.directory)
    return (
      <View style={styles.section}>
        <Text style={styles.description}>
          Account discovery is not available on this platform yet.
        </Text>
        {pairingContinuation ? (
          <Button variant="outline" onPress={pairingContinuation.onContinue}>
            {pairingContinuation.continueLabel}
          </Button>
        ) : null}
      </View>
    );
  return (
    <DiscoveryForAccount
      key={accountIdentity}
      request={bridge.directory}
      accountIdentity={accountIdentity}
      onDiscoveredHost={onDiscoveredHost}
      onPair={onPair}
      pairingContinuation={pairingContinuation}
      selectedHostIds={selectedHostIds}
      onToggleHost={onToggleHost}
      onSelectedOffersChange={onSelectedOffersChange}
      onSelectedSavedHostIdsChange={onSelectedSavedHostIdsChange}
    />
  );
}

function DiscoveryForAccount({
  request,
  accountIdentity,
  onDiscoveredHost,
  onPair,
  pairingContinuation,
  selectedHostIds,
  onToggleHost,
  onSelectedOffersChange,
  onSelectedSavedHostIdsChange,
}: {
  request: DirectoryRequest;
  accountIdentity: string;
  onDiscoveredHost?(offer: HostDirectoryStatus["entries"][number]["offer"]): void;
  onPair?(offers: HostDirectoryOffer[]): Promise<void>;
  pairingContinuation?: AccountPairingContinuation;
  selectedHostIds?: ReadonlySet<string>;
  onToggleHost?(serverId: string): void;
  onSelectedOffersChange?(offers: HostDirectoryOffer[]): void;
  onSelectedSavedHostIdsChange?(ids: string[]): void;
}) {
  const hosts = useHosts();
  const visible = usePanelVisible();
  const hostsRef = useRef(hosts);
  hostsRef.current = hosts;
  const localServerId = useLocalDaemonServerId();
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [lastKnownSavedEntries, setLastKnownSavedEntries] = useState<
    HostDirectoryStatus["entries"]
  >([]);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [clock, advanceClock] = useState(() => performance.now());
  const generation = useRef(0);
  const inFlight = useRef(false);
  const run = useCallback(
    async (action: "status" | "refresh", background = false) => {
      if (inFlight.current) return;
      const current = generation.current;
      inFlight.current = true;
      if (action === "refresh" && !background) setBusy(true);
      try {
        const next = HostDirectoryStatusSchema.parse(await request({ action }));
        if (current !== generation.current) return;
        if (next.userId !== null && next.userId !== accountIdentity) {
          setLastKnownSavedEntries([]);
          throw new Error("ACCOUNT_AUTH_REQUIRED");
        }
        if (next.userId === null) {
          setLastKnownSavedEntries([]);
        } else {
          setLastKnownSavedEntries((previous) => {
            const retained = new Map(
              savedDirectoryEntries(previous, hostsRef.current).map((entry) => [
                entry.offer.serverId,
                entry,
              ]),
            );
            for (const entry of savedDirectoryEntries(next.entries, hostsRef.current)) {
              retained.set(entry.offer.serverId, entry);
            }
            return [...retained.values()];
          });
        }
        const wall = Date.now(),
          mono = performance.now();
        setSnapshot(() => ({
          status: next,
          deadlines: new Map(
            next.entries.map((entry) => {
              // Freshness is recomputed per snapshot: a renewed lease legitimately
              // extends the deadline, so a previous deadline is never carried
              // forward under the now-stable identity key.
              const key = hostIdentityKey(entry);
              return [key, mono + Math.max(0, Date.parse(entry.expiresAt) - wall)];
            }),
          ),
        }));
        setFailed(false);
      } catch {
        if (current === generation.current) {
          setSnapshot(null);
          setFailed(true);
        }
      } finally {
        if (current === generation.current) {
          inFlight.current = false;
          setBusy(false);
        }
      }
    },
    [request, accountIdentity],
  );
  useEffect(() => {
    if (!visible) return;
    generation.current++;
    inFlight.current = false;
    setSnapshot(null);
    setFailed(false);
    setBusy(false);
    void run("refresh");
    const timer = setInterval(() => {
      // A status read is only a cache read on desktop. Keep the open picker
      // current even when the app-wide watcher has not polled yet.
      void run("refresh", true);
    }, 2000);
    const invalidate = () => {
      generation.current++;
    };
    return () => {
      invalidate();
      clearInterval(timer);
    };
  }, [run, visible]);
  useEffect(() => {
    if (!snapshot) return;
    const delay = Math.min(
      ...snapshot.status.entries
        .map((entry) =>
          Math.min(
            Date.parse(entry.expiresAt) - Date.now(),
            (snapshot.deadlines.get(hostIdentityKey(entry)) ?? 0) - performance.now(),
          ),
        )
        .filter((value) => value > 0),
    );
    if (!Number.isFinite(delay)) return;
    const timer = setTimeout(() => advanceClock(performance.now()), Math.max(1, delay));
    return () => clearTimeout(timer);
  }, [snapshot, clock]);
  const refresh = useCallback(() => void run("refresh"), [run]);
  const freshRows = useMemo(
    () =>
      reconcileDiscoveredHosts(
        snapshot?.status.entries.filter(
          (entry) =>
            (snapshot.deadlines.get(hostIdentityKey(entry)) ?? 0) >
              Math.max(clock, performance.now()) &&
            // The computer running this search is not a peer to offer or pair to.
            entry.offer.serverId !== localServerId,
        ) ?? [],
        hosts,
      ),
    [clock, hosts, localServerId, snapshot],
  );
  const { rows, offlineServerIds } = useMemo(() => {
    const freshServerIds = new Set(freshRows.map((row) => row.entry.offer.serverId));
    const retainedRows = reconcileRetainedSavedHosts(lastKnownSavedEntries, hosts).filter(
      (row) =>
        row.entry.offer.serverId !== localServerId && !freshServerIds.has(row.entry.offer.serverId),
    );
    return {
      rows: [...freshRows, ...retainedRows],
      offlineServerIds: new Set(retainedRows.map((row) => row.entry.offer.serverId)),
    };
  }, [freshRows, hosts, lastKnownSavedEntries, localServerId]);
  const [pairing, setPairing] = useState(false);
  const pairingInFlight = useRef(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const [pairFailure, setPairFailure] = useState<ConnectionFailure | null>(null);
  const selectedDiscovered = useMemo(
    () =>
      rows.filter(
        (row) =>
          row.relation === "discovered" &&
          (selectedHostIds?.has(row.entry.offer.serverId) ?? false),
      ),
    [rows, selectedHostIds],
  );
  useEffect(() => {
    if (!onSelectedOffersChange) return;
    onSelectedOffersChange(selectedDiscovered.map((row) => row.entry.offer));
    return () => onSelectedOffersChange([]);
  }, [onSelectedOffersChange, selectedDiscovered]);
  const selectedSavedHostIds = useMemo(
    () =>
      rows
        .filter(
          (row) =>
            row.relation === "saved" && (selectedHostIds?.has(row.entry.offer.serverId) ?? false),
        )
        .map((row) => row.entry.offer.serverId),
    [rows, selectedHostIds],
  );
  useEffect(() => {
    if (!onSelectedSavedHostIdsChange) return;
    onSelectedSavedHostIdsChange(selectedSavedHostIds);
    return () => onSelectedSavedHostIdsChange([]);
  }, [onSelectedSavedHostIdsChange, selectedSavedHostIds]);
  const pairSelected = useCallback(() => {
    if (pairingInFlight.current) return;
    if (!selectedDiscovered.length) {
      pairingContinuation?.onContinue();
      return;
    }
    if (!onPair) return;
    const current = generation.current;
    pairingInFlight.current = true;
    setPairing(true);
    setPairFailure(null);
    void onPair(selectedDiscovered.map((row) => row.entry.offer))
      .then(() => {
        if (!mounted.current || generation.current !== current) return null;
        setPairFailure(null);
        pairingContinuation?.onContinue();
        return null;
      })
      .catch((error) => {
        if (mounted.current && generation.current === current)
          setPairFailure(describePairingFailure(error));
      })
      .finally(() => {
        pairingInFlight.current = false;
        if (mounted.current) setPairing(false);
      });
  }, [onPair, selectedDiscovered, pairingContinuation]);
  const announced = useRef(new Set<string>());
  useEffect(() => {
    if (!onDiscoveredHost) return;
    for (const row of rows) {
      if (row.relation !== "discovered") continue;
      const key = hostIdentityKey(row.entry);
      if (announced.current.has(key)) continue;
      announced.current.add(key);
      onDiscoveredHost(row.entry.offer);
    }
  }, [rows, onDiscoveredHost]);
  const phase = failed ? "unavailable" : (snapshot?.status.phase ?? "loading");
  return (
    <View style={styles.section} testID="account-discovery">
      <AccountComputerPickerHeader
        onRefresh={refresh}
        refreshing={busy}
        disabled={phase === "unconfigured" || phase === "signed-out"}
      />
      {phase !== "available" ? (
        <Text style={styles.description} accessibilityLiveRegion="polite">
          {phaseText[phase]}
        </Text>
      ) : null}
      {rows.length ? (
        <View style={styles.grid}>
          {rows.map(({ entry, relation, displayName, platform, appearance }) => (
            <AccountComputerTile
              key={hostIdentityKey(entry)}
              serverId={entry.offer.serverId}
              displayName={displayName}
              platform={platform}
              appearance={appearance}
              description={
                offlineServerIds.has(entry.offer.serverId)
                  ? "Saved connection · Offline"
                  : rowDetail(relation)
              }
              selected={selectedHostIds?.has(entry.offer.serverId) ?? false}
              disabled={pairing}
              onToggle={onToggleHost}
            />
          ))}
        </View>
      ) : null}
      <AccountPairingAction
        canPair={Boolean(onPair)}
        selectedCount={selectedDiscovered.length}
        pairing={pairing}
        continuation={pairingContinuation}
        onPress={pairSelected}
      />
      {pairFailure ? (
        <Text style={styles.description} accessibilityRole="alert" testID="account-host-pair-error">
          {pairFailure.message} ({pairFailure.code})
        </Text>
      ) : null}
      {phase === "available" && rows.length === 0 ? (
        <Text style={styles.description}>No computers were recently seen.</Text>
      ) : null}
      {rows.some((row) => row.relation === "discovered") && !onToggleHost ? (
        <Text style={styles.description}>Pair a computer from Devices to use it.</Text>
      ) : null}
    </View>
  );
}
const styles = StyleSheet.create((theme) => ({
  section: {
    gap: theme.spacing[3],
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    paddingTop: theme.spacing[4],
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "stretch",
    gap: theme.spacing[2],
  },
  description: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
