import { OWNER_LAN_ENROLLMENT_EMIT } from "@getpaseo/protocol/lyre-wire-names";
import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import Check from "lucide-react-native/icons/check";
import Copy from "lucide-react-native/icons/copy";
import { StyleSheet } from "react-native-unistyles";
import * as Clipboard from "expo-clipboard";
import type { DaemonPermission } from "@getpaseo/protocol/messages";
import {
  OwnerLanInvitationSchema,
  OwnerLanOfferSchema,
  type OwnerLanState,
} from "@getpaseo/protocol/owner-lan";
import { getDesktopHost, type DesktopHostBridge } from "@/desktop/host";
import { restartDesktopDaemon } from "@/desktop/daemon/desktop-daemon";
import { useLocalDaemonServerId } from "@/hooks/use-is-local-daemon";
import { OwnerInvitationQr, ownerLanInvitationLink } from "@/features/remote-routes/remote-access";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { FormTextInput } from "@/components/ui/form-field";
import type { EditingTextInputHandle } from "@/components/ui/text-input";
import { phonePairingStyles as styles } from "./phone-pairing-styles";

interface OwnPhonePairingProps {
  serverId: string;
  onPaired?: () => Promise<void>;
}
interface PreparedPhoneInvitation {
  link: string;
  code: string;
  previousPrincipals: Set<string>;
  permissions: DaemonPermission[];
  expires: number;
}

export function OwnPhonePairing({ serverId, onPaired }: OwnPhonePairingProps) {
  const { t } = useTranslation();
  const localId = useLocalDaemonServerId();
  if (!localId || localId !== serverId)
    return (
      <Text style={styles.error}>
        {t("deviceList.connect.hostRequired")} (PAIR_DEVICE_HOST_REQUIRED)
      </Text>
    );
  return <LocalPhonePairing key={localId} serverId={localId} onPaired={onPaired} />;
}

function LocalPhonePairing({ serverId, onPaired }: OwnPhonePairingProps) {
  const { t } = useTranslation();
  const owner = getDesktopHost()?.remoteOwner;
  const [lan, setLan] = useState<OwnerLanState | null>(null);
  const [network, setNetwork] = useState("");
  const [invitation, setInvitation] = useState<PreparedPhoneInvitation | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const generation = useRef(0);
  const inFlight = useRef(false);
  const completed = useRef(false);
  const onPairedRef = useRef(onPaired);
  onPairedRef.current = onPaired;

  const prepare = useCallback(
    async (enableNetwork?: string) => {
      if (inFlight.current) return;
      const current = ++generation.current;
      const isCurrent = () => generation.current === current;
      inFlight.current = true;
      completed.current = false;
      setBusy(true);
      setError("");
      setMessage("");
      setInvitation(null);
      try {
        if (!owner?.lanState || !owner.lanPin || !owner.prepareNearby || !owner.nearbyState)
          throw new Error("OWNER_LAN_UNAVAILABLE");
        const state = await owner.hostState();
        if (!isCurrent()) return;
        if (state.serverId !== serverId) throw new Error("PAIR_DEVICE_HOST_REQUIRED");
        let currentLan = await owner.lanState();
        if (!isCurrent()) return;
        setLan(currentLan);
        if (!currentLan.active) {
          // Preparing a code cannot implicitly change the host's network configuration.
          if (enableNetwork === undefined) return;
          const enabled = await enablePhoneLan({
            owner,
            state: currentLan,
            network: enableNetwork,
            isCurrent,
          });
          if (!enabled) return;
          currentLan = enabled;
          setLan(currentLan);
          if (!currentLan.active) throw new Error("OWNER_LAN_UNAVAILABLE");
        }
        const pin = OwnerLanOfferSchema.parse(await owner.lanPin());
        if (!isCurrent()) return;
        if (pin.serverId !== serverId) throw new Error("OWNER_IDENTITY_DENIED");
        const issued = OwnerLanInvitationSchema.parse(await owner.prepareNearby());
        if (!isCurrent()) return;
        requireMatchingInvitation(issued, pin, state.permissions);
        setInvitation({
          link: ownerLanInvitationLink({
            kind: OWNER_LAN_ENROLLMENT_EMIT,
            offer: pin,
            code: issued.code,
            permissions: state.permissions,
          }),
          code: issued.code,
          previousPrincipals: new Set(state.principals.map((principal) => principal.id)),
          permissions: state.permissions,
          expires: Date.now() + 5 * 60_000,
        });
      } catch {
        if (isCurrent())
          setError(`${t("deviceList.connect.prepareFailed")} (OWNER_LAN_UNAVAILABLE)`);
      } finally {
        if (isCurrent()) {
          inFlight.current = false;
          setBusy(false);
        }
      }
    },
    [owner, serverId, t],
  );
  const retire = useCallback(() => {
    generation.current++;
    inFlight.current = false;
  }, []);
  useEffect(() => {
    void prepare();
    return retire;
  }, [prepare, retire]);
  useEffect(() => {
    if (!invitation || !owner) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const state = await owner.hostState();
        if (!active || completed.current) return;
        if (state.serverId !== serverId) throw new Error("OWNER_IDENTITY_DENIED");
        setError("");
        const addedOwner = state.principals.some(
          (principal) =>
            !invitation.previousPrincipals.has(principal.id) &&
            principal.permissions.length === invitation.permissions.length &&
            invitation.permissions.every((permission) =>
              principal.permissions.includes(permission),
            ),
        );
        if (addedOwner) {
          completed.current = true;
          setInvitation(null);
          setMessage(t("deviceList.connect.connected"));
          await onPairedRef.current?.();
          return;
        }
      } catch {
        if (active) setError(`${t("deviceList.connect.waiting")} (OWNER_LAN_UNAVAILABLE)`);
      }
      if (!active) return;
      if (Date.now() >= invitation.expires) {
        setInvitation(null);
        setMessage(t("deviceList.connect.expired"));
        return;
      }
      timer = setTimeout(() => void poll(), 750);
    };
    timer = setTimeout(() => void poll(), 750);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [invitation, owner, serverId, t]);
  const retry = useCallback(() => {
    void prepare();
  }, [prepare]);
  const enable = useCallback(() => {
    void prepare(network);
  }, [prepare, network]);
  const copy = useCallback(async () => {
    if (!invitation) return;
    const current = generation.current;
    try {
      await Clipboard.setStringAsync(invitation.link);
      if (generation.current === current) {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    } catch {
      if (generation.current === current)
        setError(`${t("deviceList.connect.copyFailed")} (ONBOARDING_LINK_FAILED)`);
    }
  }, [invitation, t]);
  const needsNetwork = lan !== null && !lan.active;
  const chooseNetwork = needsNetwork && lan.choices.length > 1;
  return (
    <View style={styles.body}>
      {invitation ? <PairingOffer invitation={invitation} copied={copied} onCopy={copy} /> : null}
      {busy ? (
        <Text style={styles.text} accessibilityLiveRegion="polite">
          {t("deviceList.connect.preparing")}
        </Text>
      ) : null}
      {!busy && needsNetwork ? (
        <>
          {chooseNetwork
            ? lan.choices.map((choice) => (
                <NetworkChoice
                  key={`${choice.interfaceName}:${choice.address}`}
                  choice={choice}
                  selected={network}
                  onSelect={setNetwork}
                />
              ))
            : null}
          <Text style={styles.text}>{t("deviceList.connect.restarts")}</Text>
          <Button
            style={styles.button}
            disabled={lan.locked || (chooseNetwork && !network)}
            onPress={enable}
          >
            {t("deviceList.connect.enable")}
          </Button>
        </>
      ) : null}
      {message ? (
        <Text style={styles.text} accessibilityLiveRegion="polite">
          {message}
        </Text>
      ) : null}
      {error ? (
        <Text style={styles.error} accessibilityRole="alert">
          {error}
        </Text>
      ) : null}
      {!busy && !invitation && !needsNetwork && !completed.current ? (
        <Button variant="ghost" onPress={retry}>
          {t("deviceList.connect.newCode")}
        </Button>
      ) : null}
    </View>
  );
}

/** The pairing layout: hint, QR tile, read-only link with Copy, then a password-style warning. */
function PairingOffer({
  invitation,
  copied,
  onCopy,
}: {
  invitation: PreparedPhoneInvitation;
  copied: boolean;
  onCopy: () => Promise<void>;
}) {
  const { t } = useTranslation();
  const inputRef = useRef<EditingTextInputHandle>(null);
  useEffect(() => inputRef.current?.replaceText(invitation.link), [invitation.link]);
  const handleCopy = useCallback(() => {
    void onCopy();
  }, [onCopy]);
  return (
    <View style={offerStyles.offer}>
      <Text style={offerStyles.hint}>{t("deviceList.connect.scanHint")}</Text>
      <View style={offerStyles.qrTile} accessibilityLabel={t("deviceList.connect.qrLabel")}>
        <OwnerInvitationQr invitation={invitation.link} />
      </View>
      <View style={offerStyles.linkRow}>
        <View style={offerStyles.inputWrapper}>
          <FormTextInput
            ref={inputRef}
            style={offerStyles.linkInput}
            initialValue={invitation.link}
            readOnly
            selectTextOnFocus
            accessibilityLabel={t("deviceList.connect.linkLabel")}
          />
        </View>
        <Button variant="outline" leftIcon={copied ? Check : Copy} onPress={handleCopy}>
          {copied ? t("deviceList.connect.copied") : t("deviceList.connect.copy")}
        </Button>
      </View>
      <Alert size="sm" variant="warning" description={t("deviceList.connect.warning")} />
    </View>
  );
}

const offerStyles = StyleSheet.create((theme) => ({
  offer: { gap: theme.spacing[4] },
  hint: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    textAlign: "center",
  },
  qrTile: {
    alignSelf: "center",
    alignItems: "center",
    justifyContent: "center",
    width: 304,
    maxWidth: "100%",
    aspectRatio: 1,
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.xl,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.palette.white,
  },
  linkRow: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  inputWrapper: {
    flex: 1,
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface2,
    overflow: "hidden",
  },
  linkInput: {
    color: theme.colors.foregroundMuted,
    fontFamily: theme.fontFamily.mono,
    fontSize: theme.fontSize.sm,
    paddingVertical: theme.spacing[2],
    paddingHorizontal: theme.spacing[3],
    outlineStyle: "none",
  } as object,
}));

async function enablePhoneLan({
  owner,
  state,
  network,
  isCurrent,
}: {
  owner: NonNullable<DesktopHostBridge["remoteOwner"]>;
  state: OwnerLanState;
  network: string;
  isCurrent: () => boolean;
}): Promise<OwnerLanState | null> {
  if (!owner.saveLan || !owner.lanState) throw new Error("OWNER_LAN_UNAVAILABLE");
  const selected =
    state.choices.find((choice) => `${choice.interfaceName}:${choice.address}` === network) ??
    (state.choices.length === 1 ? state.choices[0] : undefined);
  if (state.locked || !selected) throw new Error("OWNER_LAN_UNAVAILABLE");
  await owner.saveLan({
    enabled: true,
    ...selected,
    port: state.saved.enabled ? state.saved.port : 6792,
  });
  if (!isCurrent()) return null;
  await restartDesktopDaemon();
  if (!isCurrent()) return null;
  const next = await owner.lanState();
  return isCurrent() ? next : null;
}

function NetworkChoice({
  choice,
  selected,
  onSelect,
}: {
  choice: OwnerLanState["choices"][number];
  selected: string;
  onSelect: (value: string) => void;
}) {
  const key = `${choice.interfaceName}:${choice.address}`;
  const select = useCallback(() => onSelect(key), [key, onSelect]);
  return (
    <Button variant="outline" onPress={select}>
      {selected === key ? "✓ " : ""}
      {choice.interfaceName} · {choice.address}
    </Button>
  );
}

function requireMatchingInvitation(
  issued: { offer: unknown; permissions: DaemonPermission[] },
  pin: unknown,
  permissions: DaemonPermission[],
) {
  if (
    JSON.stringify(issued.offer) !== JSON.stringify(pin) ||
    issued.permissions.length !== permissions.length ||
    permissions.some((permission) => !issued.permissions.includes(permission))
  )
    throw new Error("OWNER_IDENTITY_DENIED");
}
