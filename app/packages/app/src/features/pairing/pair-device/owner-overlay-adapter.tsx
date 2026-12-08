import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import {
  OwnerOverlayAdapterStateSchema,
  type OwnerOverlayAdapterRequest,
  type OwnerOverlayAdapterState,
} from "@getpaseo/protocol/owner-overlay";
import { Button } from "@/components/ui/button";
import { getDesktopHost } from "@/desktop/host";
import { settingsStyles } from "@/styles/settings";
import { NetworkChoiceList, networkKey } from "./network-choice-list";
import { usePairDeviceServices } from "./services";

const AUTOMATIC = { interfaceName: "Automatic", address: "Tailscale or WireGuard" };

const MESSAGES: Record<string, string> = {
  OWNER_OVERLAY_ADAPTER_IN_NEARBY_USE:
    "Nearby host access or app viewing uses that adapter. Choose another network for it or turn it off, then try again.",
  OWNER_OVERLAY_NETWORK_OVERLAP:
    "Another adapter on this computer uses the same addresses, so this one cannot be used.",
  OWNER_OVERLAY_UNAVAILABLE:
    "That address is not available on this computer or is not a private VPN address.",
  OWNER_OVERLAY_ADAPTER_UNREADABLE: "The saved adapter choice could not be read. Choose it again.",
};

/** The selected computer's adapter request: remote Owner session, or this desktop's local door. */
function useAdapterRequest() {
  const services = usePairDeviceServices();
  return useMemo(() => {
    if (services) return services.owner.overlayAdapter;
    const bridge = getDesktopHost()?.remoteOwner;
    if (!bridge?.saveOverlay) return undefined;
    // The desktop passes this value to the host's local `/overlay` route unchanged, which
    // accepts the on/off consent and these adapter requests.
    const send = bridge.saveOverlay as unknown as (
      input: OwnerOverlayAdapterRequest,
    ) => Promise<unknown>;
    return (input: OwnerOverlayAdapterRequest) => send(input);
  }, [services]);
}

function useOverlayAdapters(onSaved: () => void) {
  const request = useAdapterRequest();
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<OwnerOverlayAdapterState | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const generation = useRef(0);
  useEffect(() => {
    const bumpGeneration = () => {
      generation.current += 1;
    };
    bumpGeneration();
    setOpen(false);
    setState(null);
    setBusy(false);
    setMessage("");
    return bumpGeneration;
  }, [request]);
  const run = useCallback(
    async (input: OwnerOverlayAdapterRequest) => {
      if (!request) return;
      const current = ++generation.current;
      setBusy(true);
      setMessage("");
      try {
        const next = OwnerOverlayAdapterStateSchema.parse(await request(input));
        if (generation.current !== current) return;
        setState(next);
        setDraft(networkKey(next.selected ?? AUTOMATIC));
        if (next.code)
          setMessage(`${MESSAGES[next.code] ?? "Adapter unavailable."} (${next.code})`);
        else if ("adapter" in input) {
          setMessage(
            next.restartRequired
              ? "Adapter saved. Restart the host to use it."
              : "Adapter saved. Overlay reconnect stays as you set it.",
          );
          onSaved();
        }
      } catch {
        if (generation.current === current)
          setMessage(
            "Could not read or save network adapters. Reconnect and try again. (OWNER_OVERLAY_DENIED)",
          );
      } finally {
        if (generation.current === current) setBusy(false);
      }
    },
    [request, onSaved],
  );
  const toggle = useCallback(() => {
    setOpen(!open);
    if (!open) void run({ list: true });
  }, [open, run]);
  const choices = useMemo(() => {
    if (!state) return [];
    const listed = state.adapters.map(({ interfaceName, address }) => ({ interfaceName, address }));
    const selected = state.selected;
    const missing =
      selected && !listed.some((item) => networkKey(item) === networkKey(selected))
        ? [selected]
        : [];
    return [AUTOMATIC, ...missing, ...listed];
  }, [state]);
  const save = useCallback(() => {
    const chosen = choices.find((item) => networkKey(item) === draft);
    if (!chosen) return;
    void run({ adapter: chosen === AUTOMATIC ? null : chosen });
  }, [choices, draft, run]);
  const peers = state?.adapters.find((item) => networkKey(item) === draft)?.peers;
  return {
    supported: !!request,
    open,
    toggle,
    choices,
    draft,
    setDraft,
    save,
    busy,
    message,
    peers,
  };
}

/**
 * Owner-only choice of which adapter is the VPN or overlay network (ADR-0323). Saving a choice
 * never turns overlay reconnect on.
 */
export function OwnerOverlayAdapterPicker({
  disabled,
  onSaved,
}: {
  disabled: boolean;
  onSaved: () => void;
}) {
  const model = useOverlayAdapters(onSaved);
  const expanded = useMemo(() => ({ expanded: model.open }), [model.open]);
  if (!model.supported) return null;
  return (
    <View style={[styles.section, settingsStyles.rowBorder]} testID="owner-overlay-adapter">
      <Button
        variant="ghost"
        size="sm"
        onPress={model.toggle}
        disabled={disabled}
        accessibilityState={expanded}
      >
        {model.open ? "Hide VPN adapters" : "Choose VPN adapter"}
      </Button>
      {model.open ? (
        <>
          <Text style={settingsStyles.rowHint}>
            Pick the adapter your own VPN or overlay network uses, such as Tailscale, ZeroTier,
            NetBird, WireGuard or OpenVPN. Only paired devices can connect, and nothing is
            discovered or paired over it.
          </Text>
          {model.choices.length ? (
            <NetworkChoiceList
              choices={model.choices}
              selected={model.draft}
              choose={model.setDraft}
              disabled={disabled || model.busy}
              label="VPN adapter"
            />
          ) : null}
          {model.peers ? (
            <Text style={settingsStyles.rowHint}>Accepts connections from {model.peers}.</Text>
          ) : null}
          <Button
            variant="outline"
            size="sm"
            onPress={model.save}
            disabled={disabled || model.busy || !model.choices.length}
          >
            Save adapter
          </Button>
        </>
      ) : null}
      {model.message ? (
        <Text style={settingsStyles.rowHint} accessibilityLiveRegion="polite">
          {model.message}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  section: { gap: theme.spacing[2], padding: theme.spacing[4], alignItems: "stretch" },
}));
