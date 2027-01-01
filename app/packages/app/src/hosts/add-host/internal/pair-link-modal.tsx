// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useCallback, useMemo, useReducer, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import { useIsCompactFormFactor } from "@/constants/layout";
import Link from "lucide-react-native/icons/link";
import type { HostProfile } from "@/types/host-connection";
import { useHosts, useHostMutations, type PasswordRequiredPairing } from "@/runtime/host-runtime";
import { uriHostLabel } from "./direct-connection";
import { pairingErrorMessage } from "@/utils/pairing-error";
import { AdaptiveModalSheet, type SheetHeader } from "@/components/adaptive-modal-sheet";
import { getIsElectron, isWeb } from "@/constants/platform";
import {
  isPasswordRefusal,
  resolveHostRefusal,
  type HostRefusalPresentation,
} from "@/hosts/host-refusal";
import { HostRefusalInlineAlert } from "@/hosts/host-refusal-body";
import { getConnectionHelloRejection } from "@/utils/test-daemon-connection";
import { PairingTargetTracker } from "@/components/pair-link-credentials";
import { Button } from "@/components/ui/button";
import { usePairLinkIntake } from "@/features/mobile-viewer/client-preview";
import { isOwnerPairingLink } from "@/features/mobile-viewer/client-preview/pair-link-intake";
import { useSharedChatIntake } from "@/features/conversations/workspace-share/links/index";
import { Field, FormTextInput } from "@/components/ui/form-field";
import type { EditingTextInputHandle } from "@/components/ui/text-input";

const FLEX_ONE_STYLE = { flex: 1 } as const;

function parsedHostLabel(input: string): string {
  return uriHostLabel(input) ?? "host";
}

const styles = StyleSheet.create((theme) => ({
  helper: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
  },
  actions: {
    flexDirection: "row",
    gap: theme.spacing[3],
    marginTop: theme.spacing[2],
  },
}));

export interface PairLinkModalProps {
  visible: boolean;
  /** Continues a confirmed pairing whose host asked for a password. */
  passwordRequired?: PasswordRequiredPairing;
  /** Prefills the pairing link, for flows that already hold one (Cloud workspaces, failover). */
  initialUrl?: string;
  onClose: () => void;
  onCancel?: () => void;
  /** Shows the join dialog for a pasted shared-chat link; without it the link opens the Shared page. */
  onSharedChatLink?: (link: string) => void;
  onSaved?: (result: {
    profile: HostProfile;
    serverId: string;
    hostname: string | null;
    isNewHost: boolean;
  }) => void;
}

export function PairLinkModal({
  visible,
  passwordRequired,
  initialUrl: initialUrlProp,
  onClose,
  onCancel,
  onSharedChatLink,
  onSaved,
}: PairLinkModalProps) {
  return (
    <PairLinkModalContent
      key={`${visible}:${passwordRequired?.link ?? initialUrlProp ?? ""}`}
      visible={visible}
      passwordRequired={passwordRequired}
      initialUrl={initialUrlProp}
      onClose={onClose}
      onCancel={onCancel}
      onSharedChatLink={onSharedChatLink}
      onSaved={onSaved}
    />
  );
}

function PairLinkModalContent({
  visible,
  passwordRequired,
  initialUrl: initialUrlProp,
  onClose,
  onCancel,
  onSharedChatLink,
  onSaved,
}: PairLinkModalProps) {
  const { t } = useTranslation();
  const daemons = useHosts();
  const { beginLinkPairing } = useHostMutations();
  const [pairing] = useState(() => passwordRequired?.pairing ?? beginLinkPairing());
  const initialUrl = passwordRequired?.link ?? initialUrlProp;
  const isMobile = useIsCompactFormFactor();

  const offerUrlRef = useRef(initialUrl ?? "");
  const targetTracker = useRef(new PairingTargetTracker(initialUrl));
  const inputRef = useRef<EditingTextInputHandle>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [refusalPresentation, setRefusalPresentation] = useState<HostRefusalPresentation | null>(
    null,
  );
  const [password, setPassword] = useState("");
  const [needsPassword, setNeedsPassword] = useState(passwordRequired !== undefined);
  const [passwordResetKey, resetPasswordInput] = useReducer((key: number) => key + 1, 0);

  const clearInput = useCallback(() => {
    offerUrlRef.current = "";
    targetTracker.current = new PairingTargetTracker();
    inputRef.current?.replaceText("");
    setPassword("");
    setNeedsPassword(false);
    setRefusalPresentation(null);
    resetPasswordInput();
  }, []);

  const amble = usePairLinkIntake({ clearInput, onClose, setErrorMessage, setIsSaving });

  const openSharedChat = useSharedChatIntake(onSharedChatLink);
  const pairIcon = useMemo(() => <ThemedLink size={16} />, []);

  const handleClose = useCallback(() => {
    if (isSaving) return;
    clearInput();
    setErrorMessage("");
    onClose();
  }, [isSaving, clearInput, onClose]);

  const handleCancel = useCallback(() => {
    if (isSaving) return;
    clearInput();
    setErrorMessage("");
    (onCancel ?? onClose)();
  }, [isSaving, clearInput, onCancel, onClose]);

  const handleSave = useCallback(
    async (input?: string) => {
      if (isSaving) return;
      const raw = (input ?? offerUrlRef.current).trim();
      if (!raw) {
        setErrorMessage(t("pairing.link.errors.required"));
        return;
      }
      if (openSharedChat(raw)) {
        clearInput();
        // The join dialog replaces this one in the same flow; closing would end the flow.
        if (!onSharedChatLink) onClose();
        return;
      }
      if (amble.intercept(raw)) return;
      if (!isOwnerPairingLink(raw)) {
        setErrorMessage(t("pairing.link.errors.missingOffer"));
        return;
      }

      try {
        setIsSaving(true);
        setErrorMessage("");
        setRefusalPresentation(null);
        const result = await amble.submit(pairing, raw, password || undefined);
        if (result.status === "cancelled") return;
        const { profile, serverId, hostname } = result;
        const isNewHost = !daemons.some((daemon) => daemon.serverId === serverId);
        onSaved?.({ profile, serverId, hostname, isNewHost });
        handleClose();
      } catch (error) {
        const rejection = getConnectionHelloRejection(error);
        if (rejection) {
          const presentation = resolveHostRefusal({
            rejection,
            hostName: parsedHostLabel(raw),
            t,
            canUpdateApp: getIsElectron(),
            canScanQr: !isWeb,
          });
          setRefusalPresentation(presentation);
          setNeedsPassword(isPasswordRefusal(rejection));
          return;
        }
        const message = pairingErrorMessage(error, t("pairing.link.errors.unableToPair"));
        setErrorMessage(message);
        if (!isMobile) {
          Alert.alert(t("pairing.link.alert.failedTitle"), message);
        }
      } finally {
        setIsSaving(false);
      }
    },
    [
      amble,
      clearInput,
      daemons,
      handleClose,
      isMobile,
      isSaving,
      onClose,
      onSaved,
      onSharedChatLink,
      openSharedChat,
      password,
      t,
      pairing,
    ],
  );

  const handleChangeOfferUrl = useCallback((next: string) => {
    if (targetTracker.current.changeUrl(next)) {
      setPassword("");
      setNeedsPassword(false);
      resetPasswordInput();
      setErrorMessage("");
      setRefusalPresentation(null);
    }
    offerUrlRef.current = next;
  }, []);

  const handleSavePress = useCallback(() => {
    void handleSave();
  }, [handleSave]);

  const header = useMemo<SheetHeader>(() => ({ title: t("pairing.link.title") }), [t]);

  return (
    <AdaptiveModalSheet
      header={header}
      visible={visible}
      onClose={handleClose}
      testID="pair-link-modal"
    >
      <Text style={styles.helper}>{t("pairing.link.helper")}</Text>

      <Field label={t("pairing.link.label")} error={errorMessage || null}>
        <FormTextInput
          ref={inputRef}
          initialValue={initialUrl}
          testID="pair-link-input"
          nativeID="pair-link-input"
          accessibilityLabel={t("pairing.link.label")}
          onChangeText={handleChangeOfferUrl}
          placeholder="https://app.amblecode.com/#offer=..."
          autoFocus
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          invalid={errorMessage.length > 0}
        />
      </Field>
      {refusalPresentation ? (
        <HostRefusalInlineAlert presentation={refusalPresentation} testID="pair-link-refusal" />
      ) : null}

      {needsPassword ? (
        <Field
          label={t("pairing.hostPassword.title", { host: parsedHostLabel(offerUrlRef.current) })}
        >
          <FormTextInput
            testID="pair-link-password-input"
            resetKey={`pair-link-password-${passwordResetKey}`}
            accessibilityLabel={t("pairing.hostPassword.label")}
            placeholder={t("pairing.hostPassword.label")}
            onChangeText={setPassword}
            autoFocus
            secureTextEntry
            revealable
            revealAccessibilityLabel={t("pairing.direct.passwordVisibility.show")}
            hideAccessibilityLabel={t("pairing.direct.passwordVisibility.hide")}
          />
        </Field>
      ) : null}

      <View style={styles.actions}>
        <Button
          style={FLEX_ONE_STYLE}
          variant="secondary"
          onPress={handleCancel}
          disabled={isSaving}
          testID="pair-link-cancel"
          accessibilityRole="button"
          accessibilityLabel={t("pairing.link.actions.cancel")}
        >
          {t("pairing.link.actions.cancel")}
        </Button>
        <Button
          style={FLEX_ONE_STYLE}
          variant="default"
          onPress={handleSavePress}
          disabled={isSaving}
          testID="pair-link-submit"
          accessibilityRole="button"
          accessibilityLabel={t("pairing.link.actions.pair")}
          leftIcon={pairIcon}
        >
          {isSaving ? t("pairing.link.actions.pairing") : t("pairing.link.actions.pair")}
        </Button>
      </View>
    </AdaptiveModalSheet>
  );
}

const ThemedLink = withUnistyles(Link, (theme) => ({ color: theme.colors.accentForeground }));
