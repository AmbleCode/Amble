import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isHostLinkCancelled } from "@/runtime/host-confirmation";
import { Text, View } from "react-native";
import { withUnistyles } from "react-native-unistyles";
import { getIsElectron, isNative } from "@/constants/platform";
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from "expo-camera";
import { Button } from "@/components/ui/button";
import { FormTextInput } from "@/components/ui/form-field";
import { useHostMutations } from "@/runtime/host-runtime";
import {
  getOwnerEnrollmentClient,
  verifyNearbyOwner,
} from "@/features/remote-routes/remote-access/client";
import {
  discoverNearbyHosts,
  stopNearbyDiscovery,
  subscribeNearbyHosts,
  type NearbyHost,
} from "./host-discovery";
import { requestDirectPairing } from "./direct-pairing";

import { prepareOwnerLanInvitation } from "./owner-lan-pairing";
import {
  availableConnectionMethods,
  ConnectionMethods,
  type ConnectionMethod,
} from "./connection-methods";
import { readOwnerPairingInput } from "./owner-pairing-input";
import { pairingFailure } from "./pairing-failure";
import { phonePairingStyles as styles } from "./phone-pairing-styles";
import { NearbyHostRow } from "./nearby-host-row";

const TextInput = withUnistyles(FormTextInput, (theme) => ({
  placeholderTextColor: theme.colors.foreground,
}));
const barcodeSettings = { barcodeTypes: ["qr"] as ["qr"] };
/** The daemon advertises "<label> (<hostname>)"; the label is the part to match. */
function nearbyLabel(name: string): string {
  return name.split(" (")[0]!.trim();
}
export function JoinHostPairing({
  onPaired,
  excludeNames,
  onboarding = false,
}: {
  onPaired: (id: string, isCurrent: () => boolean) => Promise<void>;
  /** Lowercased display names already chosen. Those nearby entries keep their
   * saved selection instead of offering a second pairing request. */
  excludeNames?: ReadonlySet<string>;
  onboarding?: boolean;
}) {
  const { enrollHost, upsertConnectionFromOfferUrl } = useHostMutations();
  // Electron has no scanner; browsers request camera access only inside the QR tab.
  // Only LAN-capable clients offer Nearby here.
  const methods = availableConnectionMethods("scan");
  const [method, setMethod] = useState<ConnectionMethod>(() => methods[0] ?? "link");
  const activeMethod = useRef<ConnectionMethod>(methods[0] ?? "link");
  const [hosts, setHosts] = useState<NearbyHost[]>([]);
  const [selectedNearby, setSelectedNearby] = useState<NearbyHost | null>(null);
  const [notified, setNotified] = useState(false);
  const [notifyRevision, setNotifyRevision] = useState(0);
  const [searching, setSearching] = useState(false);
  const [searchRevision, setSearchRevision] = useState(0);
  const [pin, setPin] = useState<Extract<
    ReturnType<typeof readOwnerPairingInput>,
    { kind: "pin" }
  > | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const link = useRef("");
  const code = useRef("");
  const expectedEndpoint = useRef<string | null>(null);
  const generation = useRef(0);
  const inFlight = useRef(false);
  const nearbyRequest = useRef<AbortController | null>(null);
  const finished = useRef(false);
  const linkTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      generation.current++;
      nearbyRequest.current?.abort();
      if (linkTimer.current) clearTimeout(linkTimer.current);
    },
    [],
  );
  useEffect(() => {
    if (method !== "nearby" || selectedNearby) return;
    let active = true;
    setSearching(true);
    setError("");
    // Show each computer as the search finds it; the request below still
    // resolves with the complete list at the deadline.
    const unsubscribe = subscribeNearbyHosts((found) => {
      if (active) setHosts(found);
    });
    void discoverNearbyHosts({ force: searchRevision > 0 })
      .then((found) => {
        if (active) setHosts(found);
        return undefined;
      })
      .catch(() => {
        if (active) setError("Nearby search unavailable. Try QR or Link. (NET_DISCOVERY_BLOCKED)");
      })
      .finally(() => {
        if (active) setSearching(false);
      });
    return () => {
      active = false;
      unsubscribe();
      void stopNearbyDiscovery().catch(() => undefined);
    };
  }, [method, searchRevision, selectedNearby]);
  const refresh = useCallback(() => setSearchRevision((value) => value + 1), []);
  useEffect(() => {
    if (!selectedNearby || method !== "nearby") return;
    const controller = new AbortController();
    nearbyRequest.current = controller;
    const operation = generation.current;
    const isCurrent = () => !controller.signal.aborted && generation.current === operation;
    setBusy(true);
    setError("");
    void requestDirectPairing(selectedNearby.baseUrl, controller.signal)
      .then(() => {
        if (isCurrent()) setNotified(true);
        return undefined;
      })
      .catch((failure) => {
        if (isCurrent())
          setError(
            failure instanceof Error && failure.message === "OWNER_REPAIR_REQUIRED"
              ? "Update Amble on your computer to pair with a code. (OWNER_REPAIR_REQUIRED)"
              : "Check that Amble is open on your computer and try again. (PAIRING_REQUEST_FAILED)",
          );
      })
      .finally(() => {
        if (isCurrent()) setBusy(false);
      });
    return () => controller.abort();
  }, [selectedNearby, method, notifyRevision]);
  const changeMethod = useCallback((next: ConnectionMethod) => {
    generation.current++;
    nearbyRequest.current?.abort();
    if (linkTimer.current) clearTimeout(linkTimer.current);
    inFlight.current = false;
    setBusy(false);
    setError("");
    setPin(null);
    setSelectedNearby(null);
    setNotified(false);
    finished.current = false;
    code.current = "";
    expectedEndpoint.current = null;
    activeMethod.current = next;
    setMethod(next);
  }, []);
  const selectNearby = useCallback(
    (host: NearbyHost) => {
      changeMethod("nearby");
      const url = new URL(host.baseUrl);
      expectedEndpoint.current = `${url.hostname}:${url.port || (url.protocol === "https:" ? "443" : "80")}`;
      setSelectedNearby(host);
    },
    [changeMethod],
  );
  const chooseAnother = useCallback(() => changeMethod("nearby"), [changeMethod]);
  const read = useCallback(
    async (raw: string, source: "external" | "typed" = "typed") => {
      if (inFlight.current || finished.current) return;
      const operation = ++generation.current;
      const isCurrent = () => generation.current === operation;
      inFlight.current = true;
      setBusy(true);
      setError("");
      try {
        const input = readOwnerPairingInput(raw, expectedEndpoint.current);
        if (!isNative && !getIsElectron() && input.kind !== "offer")
          throw new Error("BROWSER_LAN_PAIRING_UNSUPPORTED");
        if (input.kind === "pin") {
          setPin(input);
          return;
        }
        let profile;
        if (input.kind === "invitation") {
          const client = getOwnerEnrollmentClient();
          if (!client) throw new Error("OWNER_NATIVE_CLIENT_REQUIRED");
          profile = await enrollHost({
            invitation: input.invitation,
            enroll: () => client.enroll(input.invitation),
          });
        } else {
          profile = await upsertConnectionFromOfferUrl(input.value, undefined, undefined, source);
        }
        if (isCurrent()) {
          await onPaired(profile.serverId, isCurrent);
          if (isCurrent()) finished.current = true;
        }
      } catch (failure) {
        // Declining the host confirmation is an answer, so it shows no error.
        if (isHostLinkCancelled(failure)) return;
        // A pasted link takes the same admission path as the six-digit code, so its
        // failures read the same way. Collapsing a rate limit or a missing enrollment
        // client into "that code is wrong" sends the person to the wrong fix.
        if (isCurrent()) setError(pairingFailure(failure));
      } finally {
        if (isCurrent()) {
          inFlight.current = false;
          setBusy(false);
        }
      }
    },
    [onPaired, upsertConnectionFromOfferUrl, enrollHost],
  );
  const scan = useCallback(
    (result: BarcodeScanningResult) => {
      if (activeMethod.current === "qr") void read(result.data, "external");
    },
    [read],
  );
  const setLink = useCallback(
    (value: string) => {
      link.current = value;
      if (linkTimer.current) clearTimeout(linkTimer.current);
      if (value.trim()) linkTimer.current = setTimeout(() => void read(value), 350);
    },
    [read],
  );
  const connect = useCallback(
    async (value: string) => {
      if ((!pin && !selectedNearby) || inFlight.current || finished.current) return;
      inFlight.current = true;
      const operation = ++generation.current;
      const isCurrent = () => generation.current === operation;
      setBusy(true);
      setError("");
      const controller = new AbortController();
      nearbyRequest.current = controller;
      try {
        const invitation = selectedNearby
          ? await verifyNearbyOwner(
              { baseUrl: selectedNearby.baseUrl, code: value },
              controller.signal,
            )
          : prepareOwnerLanInvitation(pin!.endpoint, pin!.value, value);
        if (!isCurrent()) return;
        const client = getOwnerEnrollmentClient();
        if (!client) throw new Error("OWNER_NATIVE_CLIENT_REQUIRED");
        const profile = await enrollHost({ invitation, enroll: () => client.enroll(invitation) });
        if (isCurrent()) {
          await onPaired(profile.serverId, isCurrent);
          if (isCurrent()) finished.current = true;
        }
      } catch (failure) {
        if (isCurrent()) setError(pairingFailure(failure));
      } finally {
        if (isCurrent()) {
          inFlight.current = false;
          setBusy(false);
        }
      }
    },
    [pin, selectedNearby, enrollHost, onPaired],
  );
  const setCode = useCallback(
    (value: string) => {
      // A pairing code is exactly six digits. Partial input is held without any
      // network call; the sixth digit submits once.
      const digits = value.replace(/\D/g, "").slice(0, 6);
      code.current = digits;
      if (digits.length === 6) void connect(digits);
    },
    [connect],
  );
  const retry = useCallback(() => {
    if (selectedNearby && !notified) setNotifyRevision((value) => value + 1);
    else if (pin || selectedNearby) void connect(code.current);
    else void read(link.current);
  }, [pin, selectedNearby, notified, connect, read]);
  const codeKey = useMemo(
    () => pin?.value ?? (notified ? selectedNearby?.baseUrl : undefined),
    [pin, selectedNearby, notified],
  );
  // The advertised name is "<label> (<hostname>)"; a nearby entry whose label is
  // already a saved selection would only duplicate it.
  const visibleHosts = useMemo(
    () =>
      excludeNames?.size
        ? hosts.filter((host) => !excludeNames.has(nearbyLabel(host.name).toLowerCase()))
        : hosts,
    [hosts, excludeNames],
  );
  let searchText = "";
  if (!visibleHosts.length)
    searchText = onboarding ? "No computers found nearby" : "No computers found on this network.";
  if (searching && !visibleHosts.length) searchText = "Looking for your computer…";
  return (
    <View style={styles.body}>
      <ConnectionMethods value={method} onChange={changeMethod} methods={methods} />
      {method === "nearby" && !selectedNearby ? (
        <>
          {visibleHosts.map((host) => (
            <NearbyHostRow key={host.baseUrl} host={host} onSelect={selectNearby} />
          ))}
          <Text style={styles.text} accessibilityLiveRegion="polite">
            {searchText}
          </Text>
          {onboarding && !searching && !visibleHosts.length ? (
            <Text style={styles.text}>Open Amble on the computer you want to connect.</Text>
          ) : null}
          <Button variant="ghost" disabled={searching} onPress={refresh}>
            {onboarding ? "Scan again" : "Search again"}
          </Button>
        </>
      ) : null}
      {method === "qr" && !pin ? <QrReader onScan={scan} busy={busy} /> : null}
      {method === "link" && !pin ? (
        <TextInput
          accessibilityLabel="Pairing link"
          placeholder="Paste pairing link"
          initialValue={link.current}
          onChangeText={setLink}
          autoCapitalize="none"
          autoCorrect={false}
          editable={!busy}
          style={styles.input}
        />
      ) : null}
      {codeKey ? (
        <>
          <Text style={styles.text}>Enter the six-digit code from your computer.</Text>
          <TextInput
            key={codeKey}
            accessibilityLabel="Pairing code"
            accessibilityHint="Six digits shown on your computer"
            placeholder="000000"
            initialValue=""
            onChangeText={setCode}
            keyboardType="number-pad"
            inputMode="numeric"
            textContentType="oneTimeCode"
            autoComplete="one-time-code"
            autoCorrect={false}
            autoFocus
            maxLength={6}
            editable={!busy}
            style={[styles.input, styles.code]}
          />
        </>
      ) : null}
      {busy ? (
        <Text style={styles.text} accessibilityLiveRegion="polite">
          Connecting…
        </Text>
      ) : null}
      {selectedNearby ? (
        <Button variant="ghost" onPress={chooseAnother}>
          Choose another computer
        </Button>
      ) : null}
      {error ? (
        <Text style={styles.error} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      {error && (codeKey || selectedNearby || method === "link") ? (
        <Button variant="ghost" disabled={busy} onPress={retry}>
          Try again
        </Button>
      ) : null}
    </View>
  );
}

/** Camera permissions and scanning exist only inside the explicitly selected QR tab. */
function QrReader({
  onScan,
  busy,
}: {
  onScan: (result: BarcodeScanningResult) => void;
  busy: boolean;
}) {
  const [permission, requestPermission] = useCameraPermissions();
  const [error, setError] = useState("");
  const cameraSupported =
    Boolean(permission?.granted) ||
    typeof navigator === "undefined" ||
    Boolean(navigator.mediaDevices?.getUserMedia);
  const allowCamera = useCallback(() => {
    void requestPermission().catch(() =>
      setError("Camera access failed. Check browser permissions or paste the pairing link."),
    );
  }, [requestPermission]);
  const cameraFailed = useCallback(() => {
    setError("Camera could not start. Check browser permissions or paste the pairing link.");
  }, []);
  let camera = <Text style={styles.text}>Camera unavailable. Paste the pairing link instead.</Text>;
  if (cameraSupported) {
    camera = permission?.granted ? (
      <CameraView
        style={styles.camera}
        barcodeScannerSettings={barcodeSettings}
        onBarcodeScanned={onScan}
        onMountError={cameraFailed}
      />
    ) : (
      <Button style={styles.button} disabled={busy} onPress={allowCamera}>
        Allow camera
      </Button>
    );
  }
  return (
    <>
      <Text style={styles.text}>
        {isNative
          ? "Scan the QR code on your host"
          : "Scan a Full Access invitation QR from Pair Device on your computer."}
      </Text>
      {camera}
      {error ? (
        <Text style={styles.error} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
    </>
  );
}
