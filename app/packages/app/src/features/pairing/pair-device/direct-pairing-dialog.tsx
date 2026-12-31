import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { KeyboardAvoidingView, Modal, Platform, ScrollView, Text, View } from "react-native";
import { PressHighlight as Pressable } from "@/components/ui/press-highlight";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import X from "lucide-react-native/icons/x";
import { ActionScope } from "@/actions";
import { AdaptiveTextInput } from "@/components/adaptive-text-input";
import { Button } from "@/components/ui/button";
import { isWeb } from "@/constants/platform";
import { useGlobalOverlayLayer } from "@/lib/overlay-root";
import { useOverlayRegistration, type KeyboardInputEvent } from "@/keyboard";
import { useHosts, useHostMutations } from "@/runtime/host-runtime";
import {
  getOwnerEnrollmentClient,
  verifyNearbyOwner,
} from "@/features/remote-routes/remote-access/client";
import type { HostProfile } from "@/types/host-connection";
import type { NearbyHost } from "./host-discovery";
import { requestDirectPairing } from "./direct-pairing";
import { pairingFailure } from "./pairing-failure";

const CloseIcon = withUnistyles(X, (theme) => ({ color: theme.colors.foregroundMuted }));

interface Saved {
  profile: HostProfile;
  serverId: string;
  hostname: string | null;
  isNewHost: boolean;
}
/** A fresh mount owns one host's request, proof and completion lifetime. */
export function DirectPairingDialog({
  host,
  onClose,
  onSaved,
  embedded = false,
}: {
  host: NearbyHost;
  onClose(): void;
  onSaved(result: Saved): void;
  embedded?: boolean;
}) {
  const hosts = useHosts();
  const insets = useSafeAreaInsets();
  const safeOverlay = useMemo(
    () => ({ paddingTop: insets.top + 24, paddingBottom: insets.bottom + 24 }),
    [insets.top, insets.bottom],
  );
  const { enrollHost } = useHostMutations();
  const [code, setCode] = useState("");
  const [phase, setPhase] = useState<"requesting" | "code" | "connecting">("requesting");
  const [error, setError] = useState("");
  const [retryRequest, setRetryRequest] = useState(0);
  const alive = useRef(true);
  const active = useRef<AbortController | null>(null);
  const inFlight = useRef(false);
  const retire = useCallback(() => {
    alive.current = false;
    active.current?.abort();
  }, []);
  const close = useCallback(() => {
    retire();
    onClose();
  }, [retire, onClose]);
  // The react-native-web Modal paints outside the app's overlay stack. Without
  // registering, the discovery sheet's focus trap and the Modal's own trap
  // refocus each other in a microtask loop that freezes the page.
  const overlayLayer = useGlobalOverlayLayer("modal", isWeb);
  const handleWebOverlayKeyDown = useCallback(
    (event: KeyboardInputEvent) => {
      if (event.key !== "Escape") return false;
      event.preventDefault();
      event.stopPropagation();
      close();
      return true;
    },
    [close],
  );
  const overlayHandle = useOverlayRegistration({
    keys: ["Escape"],
    active: isWeb,
    layer: overlayLayer,
    onKeyDown: handleWebOverlayKeyDown,
  });
  useEffect(() => {
    alive.current = true;
    const controller = new AbortController();
    active.current = controller;
    setPhase("requesting");
    setError("");
    void requestDirectPairing(host.baseUrl, controller.signal)
      .then(() => {
        if (alive.current && !controller.signal.aborted) setPhase("code");
        return undefined;
      })
      .catch((failure) => {
        if (!alive.current || controller.signal.aborted) return;
        setError(requestFailure(failure));
      });
    return retire;
  }, [host.baseUrl, retryRequest, retire]);
  const connect = useCallback(
    async (value: string) => {
      if (!alive.current || inFlight.current || phase === "requesting" || !/^\d{6}$/.test(value))
        return;
      inFlight.current = true;
      const controller = new AbortController();
      active.current?.abort();
      active.current = controller;
      const current = () => alive.current && !controller.signal.aborted;
      setPhase("connecting");
      setError("");
      try {
        const invitation = await verifyNearbyOwner(
          { baseUrl: host.baseUrl, code: value },
          controller.signal,
        );
        if (!current()) return;
        const client = getOwnerEnrollmentClient();
        if (!client) throw new Error("OWNER_NATIVE_CLIENT_REQUIRED");
        const profile = await enrollHost({
          invitation,
          enroll: () => {
            if (!current()) throw new Error("OWNER_INVITATION_DENIED");
            return client.enroll(invitation);
          },
        });
        if (current()) {
          onSaved({
            profile,
            serverId: profile.serverId,
            hostname: host.name,
            isNewHost: !hosts.some((item) => item.serverId === profile.serverId),
          });
        }
      } catch (failure) {
        if (current()) setError(pairingFailure(failure));
      } finally {
        if (current()) {
          inFlight.current = false;
          setPhase("code");
        }
      }
    },
    [enrollHost, host, hosts, onSaved, phase],
  );
  const changeCode = useCallback(
    (value: string) => {
      const digits = value.replace(/\D/g, "").slice(0, 6);
      setCode(digits);
      if (digits.length === 6) void connect(digits);
    },
    [connect],
  );
  const submit = useCallback(() => {
    void connect(code);
  }, [connect, code]);
  const requestAgain = useCallback(() => setRetryRequest((value) => value + 1), []);
  const body = (
    <ScrollView style={styles.scroll} keyboardShouldPersistTaps="handled">
      <View style={styles.body}>
        <Text style={styles.text} accessibilityLiveRegion="polite">
          {phase === "requesting"
            ? "Asking your computer for a pairing code…"
            : "Enter the six-digit code shown on your computer."}
        </Text>
        {phase !== "requesting" ? (
          <AdaptiveTextInput
            testID="direct-pairing-code"
            accessibilityLabel="Six-digit pairing code"
            initialValue=""
            onChangeText={changeCode}
            keyboardType="number-pad"
            inputMode="numeric"
            textContentType="oneTimeCode"
            autoComplete="one-time-code"
            autoCorrect={false}
            autoFocus
            maxLength={6}
            editable={phase === "code"}
            style={styles.input}
            onSubmitEditing={submit}
          />
        ) : null}
        {error ? (
          <Text style={styles.error} accessibilityRole="alert">
            {error}
          </Text>
        ) : null}
        {phase === "requesting" && error ? <Button onPress={requestAgain}>Try again</Button> : null}
        {phase !== "requesting" ? (
          <Button onPress={submit} disabled={phase === "connecting" || code.length !== 6}>
            {phase === "connecting" ? "Connecting…" : "Connect"}
          </Button>
        ) : null}
        <Button variant="ghost" onPress={close}>
          Cancel
        </Button>
      </View>
    </ScrollView>
  );
  if (embedded) {
    return <View testID="direct-pairing-dialog">{body}</View>;
  }
  return (
    <Modal transparent visible animationType="fade" onRequestClose={close} statusBarTranslucent>
      <ActionScope activation={overlayHandle.actionScope}>
        <KeyboardAvoidingView
          style={[styles.overlay, safeOverlay]}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <Pressable
            style={styles.backdrop}
            onPress={close}
            accessibilityRole="button"
            accessibilityLabel="Dismiss pairing code"
            testID="direct-pairing-backdrop"
          />
          <View
            ref={overlayHandle.ref}
            style={styles.card}
            accessibilityViewIsModal
            accessibilityLabel="Pair with computer"
            testID="direct-pairing-dialog"
          >
            <View style={styles.header}>
              <Text style={styles.title}>Pair with {host.name}</Text>
              <Pressable
                onPress={close}
                accessibilityRole="button"
                accessibilityLabel="Close pairing code"
                style={styles.close}
              >
                <CloseIcon size={20} />
              </Pressable>
            </View>
            {body}
          </View>
        </KeyboardAvoidingView>
      </ActionScope>
    </Modal>
  );
}
const styles = StyleSheet.create((theme) => ({
  overlay: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: theme.spacing[6],
  },
  backdrop: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: "rgba(0,0,0,0.65)",
  },
  card: {
    width: "100%",
    maxWidth: 400,
    maxHeight: "100%",
    flexShrink: 1,
    padding: theme.spacing[6],
    gap: theme.spacing[4],
    backgroundColor: theme.colors.surface1,
    borderRadius: theme.borderRadius.xl,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  scroll: { flexShrink: 1 },
  body: { gap: theme.spacing[4] },
  header: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  title: {
    flex: 1,
    color: theme.colors.foreground,
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.semibold,
  },
  close: {
    padding: theme.spacing[2],
    minWidth: 44,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  text: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.base },
  input: {
    backgroundColor: theme.colors.surface2,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.lg,
    padding: theme.spacing[3],
    color: theme.colors.foreground,
    fontSize: 28,
    textAlign: "center",
    letterSpacing: 8,
  },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.base },
}));

function requestFailure(failure: unknown): string {
  if (failure instanceof Error && failure.message === "OWNER_NATIVE_CLIENT_REQUIRED")
    return pairingFailure(failure);
  if (failure instanceof Error && failure.message === "OWNER_PAIRING_RATE_LIMITED")
    return "Too many requests. Wait a minute and try again. (OWNER_PAIRING_RATE_LIMITED)";
  return "Couldn't reach this computer. Check that Amble is open there and its firewall allows Amble. (PAIRING_REQUEST_FAILED)";
}
