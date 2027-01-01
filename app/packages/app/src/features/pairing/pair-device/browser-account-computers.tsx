import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import CircleAlert from "lucide-react-native/icons/circle-alert";
import Monitor from "lucide-react-native/icons/monitor";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import {
  HostDirectoryStatusSchema,
  type HostDirectoryStatus,
} from "@getpaseo/protocol/host-directory";
import {
  AccountComputerPickerHeader,
  AccountComputerTile,
  AccountSignInPanel,
  getAccountBridge,
  getAccountSessionGeneration,
  isAccountSessionCurrent,
  reconcileDiscoveredHosts,
} from "@/features/account-billing/account";
import { listSavedOwnerConnections } from "@/features/remote-routes/remote-access/client";
import { acceptsAccountKey } from "@/features/remote-routes/device-restore/saved-computer-key";
import { accountAdmissionToken } from "@/features/remote-routes/device-restore/saved-computer-pairing";
import { useHosts, useHostMutations } from "@/runtime/host-runtime";
import { Button } from "@/components/ui/button";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { ICON_SIZE, type Theme } from "@/styles/theme";
import type { HostProfile } from "@/types/host-connection";
import { describePairingFailure } from "@/features/account-billing/account/pair-failure";
import { pairingErrorMessage } from "@/utils/pairing-error";

const ThemedLoadingSpinner = withUnistyles(LoadingSpinner);
const ThemedCircleAlert = withUnistyles(CircleAlert);
const ThemedMonitor = withUnistyles(Monitor);
const mutedColorMapping = (theme: Theme) => ({ color: theme.colors.foregroundMuted });
const destructiveColorMapping = (theme: Theme) => ({ color: theme.colors.destructive });

type Entry = HostDirectoryStatus["entries"][number];

interface BoundAccountSelection {
  userId: string;
  accountGeneration: number;
  ids: ReadonlySet<string>;
}

function availableAccountEntries(status: HostDirectoryStatus | null) {
  if (status?.phase !== "available") return [];
  return status.entries.filter((entry) => Date.parse(entry.expiresAt) > Date.now());
}

function currentAccountSelectionIds(
  selection: BoundAccountSelection | null,
  userId: string | null | undefined,
) {
  if (
    selection &&
    selection.userId === userId &&
    isAccountSessionCurrent(selection.userId, selection.accountGeneration)
  )
    return selection.ids;
  return new Set<string>();
}

function isCurrentAccountAdmission(
  operation: number,
  current: number,
  userId: string,
  accountGeneration: number,
) {
  return operation === current && isAccountSessionCurrent(userId, accountGeneration);
}

/**
 * A computer can be saved here (SSH or direct) with no pairing on this
 * device, which app preview needs. Such a computer stays selectable.
 */
function needsPairing(
  entry: Entry,
  savedHosts: readonly HostProfile[],
  pairingIds: ReadonlySet<string> | null,
) {
  if (!pairingIds || pairingIds.has(entry.offer.serverId)) return false;
  return savedHosts.some(
    (host) =>
      host.serverId === entry.offer.serverId &&
      acceptsAccountKey(host, entry.offer.daemonPublicKeyB64),
  );
}

/**
 * The reason the computer or relay gave, when there is one to show. A computer already saved here
 * may well be connected, so that failure is about pairing it, never about connecting it.
 */
function accountPairingError(error: unknown, alreadySaved: boolean): string {
  const lead = alreadySaved
    ? "Could not pair this computer."
    : "Could not connect this computer.";
  const generic = `${lead} Check that Amble is running and try again.`;
  if (error instanceof Error && error.name === "ZodError")
    return pairingErrorMessage(error, generic);
  const { code } = describePairingFailure(error);
  return code === "PAIRING_REQUEST_FAILED"
    ? generic
    : `${lead} ${pairingErrorMessage(new Error(code), "")}`.trim();
}

const SIGNED_OUT_MESSAGE = "Sign in to see your computers, or scan a relay Full Access invitation.";
const NONE_LISTED_MESSAGE =
  "No computers are currently listed on your account. Use a relay Full Access invitation or link.";
const UNAVAILABLE_MESSAGE =
  "Account discovery is unavailable. Use a relay Full Access invitation or link.";
const CHECK_FAILED_MESSAGE =
  "Could not check your computers. Try again or use a relay Full Access invitation.";

/** What the middle of the picker shows: the computers, a loading spinner, or why there are none. */
type DiscoveryPanel =
  | { kind: "tiles" }
  | { kind: "loading" }
  | { kind: "message"; tone: "error" | "info"; text: string };

/**
 * Computers always win, so a refresh never hides the last list. With none, the spinner stands in
 * until the first attempt settles, then gives way to the reason in the same place.
 */
function discoveryPanel(input: {
  busy: boolean;
  attempted: boolean;
  status: HostDirectoryStatus | null;
  discoveryError: string;
  count: number;
}): DiscoveryPanel {
  const { busy, attempted, status, discoveryError, count } = input;
  if (count > 0) return { kind: "tiles" };
  if (busy || !attempted) return { kind: "loading" };
  if (discoveryError) return { kind: "message", tone: "error", text: discoveryError };
  if (!status || status.phase === "signed-out")
    return { kind: "message", tone: "info", text: SIGNED_OUT_MESSAGE };
  if (status.phase === "available")
    return { kind: "message", tone: "info", text: NONE_LISTED_MESSAGE };
  return { kind: "message", tone: "error", text: UNAVAILABLE_MESSAGE };
}

function DiscoveryState({ panel }: { panel: Exclude<DiscoveryPanel, { kind: "tiles" }> }) {
  if (panel.kind === "loading") {
    return (
      <View
        style={styles.state}
        testID="account-computers-loading"
        accessibilityLiveRegion="polite"
      >
        <ThemedLoadingSpinner
          size="large"
          accessibilityLabel="Checking your computers"
          uniProps={mutedColorMapping}
        />
      </View>
    );
  }
  const failed = panel.tone === "error";
  return (
    <View
      style={styles.state}
      testID="account-computers-message"
      accessibilityRole={failed ? "alert" : undefined}
      accessibilityLiveRegion="polite"
    >
      {failed ? (
        <ThemedCircleAlert size={ICON_SIZE.lg} uniProps={destructiveColorMapping} />
      ) : (
        <ThemedMonitor size={ICON_SIZE.lg} uniProps={mutedColorMapping} />
      )}
      <Text style={failed ? styles.stateError : styles.stateInfo}>{panel.text}</Text>
    </View>
  );
}

/** Account-bound discovery for a hosted browser, where mDNS sockets are unavailable. */
export function BrowserAccountComputers({
  onSaved,
  onContinue,
  active = true,
}: {
  active?: boolean;
  onContinue(): void;
  onSaved(result: {
    profile: HostProfile;
    serverId: string;
    hostname: string | null;
    isNewHost: boolean;
  }): void;
}) {
  const { t } = useTranslation();
  const savedHosts = useHosts();
  const { enrollAccountHost, repairAccountConnection } = useHostMutations();
  // Computers this device holds a pairing for; null until read, so nothing is offered early.
  const [pairingIds, setPairingIds] = useState<ReadonlySet<string> | null>(null);
  const [status, setStatus] = useState<HostDirectoryStatus | null>(null);
  const [refreshBusy, setRefreshBusy] = useState(false);
  const [isPairing, setIsPairing] = useState(false);
  const busy = refreshBusy || isPairing;
  // False until a directory read has settled, so the first paint is a spinner, not "none found".
  const [attempted, setAttempted] = useState(false);
  const [error, setError] = useState("");
  const [discoveryError, setDiscoveryError] = useState("");
  const [selection, setSelection] = useState<BoundAccountSelection | null>(null);
  const [paired, setPaired] = useState<BoundAccountSelection | null>(null);
  const generation = useRef(0);
  const admissionPending = useRef(false);
  const refreshing = useRef(false);
  const retire = useCallback(() => {
    generation.current++;
  }, []);
  const refresh = useCallback(async (background = false) => {
    if (refreshing.current || admissionPending.current) return;
    const operation = ++generation.current;
    const directory = getAccountBridge()?.directory;
    if (!directory) {
      setStatus(null);
      setAttempted(true);
      return setDiscoveryError(UNAVAILABLE_MESSAGE);
    }
    refreshing.current = true;
    if (!background) {
      setRefreshBusy(true);
      setError("");
    }
    const accountGeneration = getAccountSessionGeneration();
    try {
      const next = HostDirectoryStatusSchema.parse(await directory({ action: "refresh" }));
      const pairings = await listSavedOwnerConnections().catch(() => null);
      if (operation === generation.current) {
        setPairingIds(pairings ? new Set(pairings.map((pairing) => pairing.serverId)) : null);
        setDiscoveryError("");
        setStatus(
          next.userId && !isAccountSessionCurrent(next.userId, accountGeneration) ? null : next,
        );
      }
    } catch {
      if (operation === generation.current) {
        setStatus(null);
        setDiscoveryError(CHECK_FAILED_MESSAGE);
      }
    } finally {
      refreshing.current = false;
      if (operation === generation.current) {
        setRefreshBusy(false);
        setAttempted(true);
      }
    }
  }, []);
  useEffect(() => {
    if (!active) return;
    void refresh();
    const timer = setInterval(() => void refresh(true), 2000);
    return () => {
      clearInterval(timer);
      retire();
    };
  }, [active, refresh, retire]);
  const refreshNow = useCallback(() => void refresh(), [refresh]);
  const entries = availableAccountEntries(status);
  const selectedIds = currentAccountSelectionIds(selection, status?.userId);
  const pairedIds = currentAccountSelectionIds(paired, status?.userId);
  const selectedEntries = entries.filter(
    (entry) =>
      selectedIds.has(entry.offer.serverId) &&
      !pairedIds.has(entry.offer.serverId) &&
      (!savedHosts.some((host) => host.serverId === entry.offer.serverId) ||
        needsPairing(entry, savedHosts, pairingIds)),
  );
  const toggleHost = useCallback(
    (serverId: string) => {
      const userId = status?.userId;
      const accountGeneration = getAccountSessionGeneration();
      if (!active || busy || !userId || !isAccountSessionCurrent(userId, accountGeneration)) return;
      setSelection((previous) => {
        const ids = new Set(
          previous?.userId === userId && previous.accountGeneration === accountGeneration
            ? previous.ids
            : [],
        );
        if (ids.has(serverId)) ids.delete(serverId);
        else ids.add(serverId);
        return { userId, accountGeneration, ids };
      });
    },
    [active, busy, status?.userId],
  );
  const connect = useCallback(async () => {
    if (!active || busy || admissionPending.current) return;
    if (!selectedEntries.length) return onContinue();
    const operation = ++generation.current;
    const accountGeneration = getAccountSessionGeneration();
    const userId = status?.userId;
    if (!userId || !isAccountSessionCurrent(userId, accountGeneration)) return;
    admissionPending.current = true;
    setIsPairing(true);
    setError("");
    let alreadySaved = false;
    try {
      const accessToken = await accountAdmissionToken();
      if (!isAccountSessionCurrent(userId, accountGeneration))
        throw new Error("ACCOUNT_AUTH_REQUIRED");
      let lastSaved: { profile: HostProfile; entry: Entry } | null = null;
      for (const entry of selectedEntries) {
        if (!isCurrentAccountAdmission(operation, generation.current, userId, accountGeneration))
          return;
        const { serverId, daemonPublicKeyB64, relayEndpoint, relayUseTls } = entry.offer;
        alreadySaved = savedHosts.some((host) => host.serverId === serverId);
        const admit = alreadySaved
          ? repairAccountConnection
          : enrollAccountHost;
        const profile = await admit({
          offer: { serverId, daemonPublicKeyB64, relayEndpoint, relayUseTls },
          accessToken,
          hostname: entry.offer.hostname,
          platform: entry.offer.platform,
        });
        if (!isCurrentAccountAdmission(operation, generation.current, userId, accountGeneration))
          return;
        setPaired((previous) => ({
          userId,
          accountGeneration,
          ids: new Set([
            ...(previous?.userId === userId && previous.accountGeneration === accountGeneration
              ? previous.ids
              : []),
            serverId,
          ]),
        }));
        lastSaved = { profile, entry };
      }
      if (lastSaved) {
        const { profile, entry } = lastSaved;
        onSaved({
          profile,
          serverId: profile.serverId,
          hostname: entry.offer.hostname ?? null,
          isNewHost: true,
        });
      }
    } catch (failure) {
      if (operation === generation.current && isAccountSessionCurrent(userId, accountGeneration))
        setError(accountPairingError(failure, alreadySaved));
    } finally {
      admissionPending.current = false;
      setIsPairing(false);
    }
  }, [
    active,
    busy,
    onContinue,
    selectedEntries,
    status?.userId,
    savedHosts,
    enrollAccountHost,
    repairAccountConnection,
    onSaved,
  ]);
  const panel = discoveryPanel({
    busy,
    attempted,
    status,
    discoveryError,
    count: entries.length,
  });
  return (
    <View style={styles.section}>
      <AccountComputerPickerHeader
        onRefresh={refreshNow}
        refreshing={busy && refreshing.current}
        disabled={busy}
      />
      {panel.kind === "tiles" ? (
        <View style={styles.grid}>
          {reconcileDiscoveredHosts(entries, savedHosts).map((row) => {
            const { entry } = row;
            const unpaired =
              !pairedIds.has(entry.offer.serverId) && needsPairing(entry, savedHosts, pairingIds);
            const saved =
              !unpaired &&
              (pairedIds.has(entry.offer.serverId) ||
                savedHosts.some((host) => host.serverId === entry.offer.serverId));
            let description: string | null = saved ? "Already saved on this device" : null;
            if (unpaired) description = "Saved here, but not paired";
            return (
              <AccountComputerTile
                key={entry.offer.serverId}
                serverId={entry.offer.serverId}
                displayName={row.displayName}
                platform={row.platform}
                appearance={row.appearance}
                description={description}
                selected={selectedIds.has(entry.offer.serverId)}
                disabled={busy || saved}
                onToggle={toggleHost}
              />
            );
          })}
        </View>
      ) : (
        <DiscoveryState panel={panel} />
      )}
      {panel.kind === "message" && (!status || status.phase === "signed-out") ? (
        <AccountSignInPanel />
      ) : null}
      <Button
        variant={isPairing || selectedEntries.length ? "default" : "outline"}
        disabled={busy}
        loading={isPairing}
        onPress={connect}
      >
        {isPairing
          ? t("phoneAudit.connect.pairingComputers")
          : selectedEntries.length
            ? "Pair and continue"
            : "Continue"}
      </Button>
      {/* A failed pairing keeps the computers on screen for retry, so its alert stays by the action. */}
      {error ? (
        <Text style={styles.error} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  section: { gap: theme.spacing[3] },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  state: {
    minHeight: 112,
    alignItems: "center",
    justifyContent: "center",
    gap: theme.spacing[2],
    paddingVertical: theme.spacing[4],
    paddingHorizontal: theme.spacing[2],
  },
  stateInfo: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    textAlign: "center",
  },
  stateError: {
    color: theme.colors.destructive,
    fontSize: theme.fontSize.base,
    textAlign: "center",
  },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.base },
}));
