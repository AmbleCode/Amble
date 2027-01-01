// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { PressHighlight } from "@/components/ui/press-highlight";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import QrCode from "lucide-react-native/icons/qr-code";
import Link2 from "lucide-react-native/icons/link-2";
import ClipboardPaste from "lucide-react-native/icons/clipboard-paste";
import Terminal from "lucide-react-native/icons/terminal";
import Search from "lucide-react-native/icons/search";
import Monitor from "lucide-react-native/icons/monitor";
import {
  AdaptiveModalSheet,
  AdaptiveTextInput,
  type SheetHeader,
} from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { isNative } from "@/constants/platform";
import { canScanQr } from "./capabilities";
import { isElectronRuntime } from "@/desktop/host";
import { JoinSharedChatOption } from "@/features/conversations/workspace-share/add-computer/index";
import type { Theme } from "@/styles/theme";

const ThemedQrCode = withUnistyles(QrCode);
const ThemedLink2 = withUnistyles(Link2);
const ThemedClipboardPaste = withUnistyles(ClipboardPaste);
const ThemedTerminal = withUnistyles(Terminal);
const ThemedSearch = withUnistyles(Search);
const ThemedMonitor = withUnistyles(Monitor);
const foregroundIconMapping = (theme: Theme) => ({ color: theme.colors.foreground });

const styles = StyleSheet.create((theme) => ({
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[4],
    padding: theme.spacing[4],
    borderRadius: theme.borderRadius.xl,
    backgroundColor: theme.colors.surface2,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  optionText: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.normal,
  },
  optionSubtext: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.base,
    marginTop: theme.spacing[1],
  },
  optionBody: {
    flex: 1,
  },
  group: { gap: theme.spacing[3] },
  sectionTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  guidanceText: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
  codeSection: { gap: theme.spacing[2] },
  codeRow: { flexDirection: "row", alignItems: "center", gap: theme.spacing[3] },
  codeInput: {
    flex: 1,
    minWidth: 0,
    backgroundColor: theme.colors.surface2,
    borderRadius: theme.borderRadius.lg,
    paddingHorizontal: theme.spacing[4],
    paddingVertical: theme.spacing[3],
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  error: { color: theme.colors.destructive, fontSize: theme.fontSize.sm },
}));

export interface AddHostMethodModalProps {
  visible: boolean;
  onClose: () => void;
  onDirectConnection: () => void;
  onRemoteSsh: () => void;
  onScanQr: () => void;
  onPasteLink: () => void;
  onNearby?: () => void;
  /** Account computers on desktop and native; the browser already lists them under onNearby. */
  onYourComputers?: () => void;
  /** Receives the six digits typed here; the code step finishes pairing. */
  onPairCode?: (code: string) => void;
  /** Offered where the six-digit access code box was, which is hidden for now (ADR-0385). */
  onJoinSharedChat?: () => void;
}

export function AddHostMethodModal({
  visible,
  onClose,
  onDirectConnection,
  onRemoteSsh,
  onScanQr,
  onPasteLink,
  onNearby,
  onYourComputers,
  onPairCode,
  onJoinSharedChat,
}: AddHostMethodModalProps) {
  const { t } = useTranslation();
  const header = useMemo<SheetHeader>(() => ({ title: t("pairing.connectionMethods.title") }), [t]);

  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState("");
  const browserOnly = !isNative && !isElectronRuntime();
  const nearbyTitle = browserOnly ? "Your computers" : "Nearby Search";
  const updateCode = useCallback((value: string) => {
    setCode(value);
    setCodeError("");
  }, []);
  const enterCode = useCallback(() => {
    const normalized = code.replace(/[\s-]/g, "");
    if (!/^\d{6}$/.test(normalized)) {
      setCodeError("Enter a six-digit access code.");
      return;
    }
    setCodeError("");
    onPairCode?.(normalized);
  }, [code, onPairCode]);

  const handleDirect = useCallback(() => {
    onDirectConnection();
  }, [onDirectConnection]);

  const handleScan = useCallback(() => {
    onScanQr();
  }, [onScanQr]);

  const handleRemoteSsh = useCallback(() => {
    onRemoteSsh();
  }, [onRemoteSsh]);

  const handlePaste = useCallback(() => {
    onPasteLink();
  }, [onPasteLink]);

  const nearbyRow = onNearby ? (
    <PressHighlight
      style={styles.option}
      onPress={onNearby}
      accessibilityRole="button"
      accessibilityLabel={nearbyTitle}
      testID="add-host-method-nearby"
    >
      <ThemedSearch size={18} uniProps={foregroundIconMapping} />
      <View style={styles.optionBody}>
        <Text style={styles.optionText}>{nearbyTitle}</Text>
        <Text style={styles.optionSubtext}>
          {browserOnly
            ? "Find computers signed in to your account."
            : "Find computers on your local network."}
        </Text>
      </View>
    </PressHighlight>
  ) : null;
  const computersRow =
    onYourComputers && !browserOnly ? (
      <PressHighlight
        style={styles.option}
        onPress={onYourComputers}
        accessibilityRole="button"
        accessibilityLabel="Your computers"
        testID="add-host-method-your-computers"
      >
        <ThemedMonitor size={18} uniProps={foregroundIconMapping} />
        <View style={styles.optionBody}>
          <Text style={styles.optionText}>Your computers</Text>
          <Text style={styles.optionSubtext}>Find computers signed in to your account.</Text>
        </View>
      </PressHighlight>
    ) : null;
  const directRow = (
    <PressHighlight
      style={styles.option}
      onPress={handleDirect}
      accessibilityRole="button"
      accessibilityLabel={t("pairing.connectionMethods.direct.title")}
      testID="add-host-method-direct"
    >
      <ThemedLink2 size={18} uniProps={foregroundIconMapping} />
      <View style={styles.optionBody}>
        <Text style={styles.optionText}>{t("pairing.connectionMethods.direct.title")}</Text>
        <Text style={styles.optionSubtext}>{t("deviceList.connect.directRowHint")}</Text>
      </View>
    </PressHighlight>
  );
  const sshRow = isElectronRuntime() ? (
    <PressHighlight
      style={styles.option}
      onPress={handleRemoteSsh}
      accessibilityRole="button"
      accessibilityLabel={t("pairing.connectionMethods.remoteSsh.title")}
      testID="add-host-method-remote-ssh"
    >
      <ThemedTerminal size={18} uniProps={foregroundIconMapping} />
      <View style={styles.optionBody}>
        <Text style={styles.optionText}>{t("pairing.connectionMethods.remoteSsh.title")}</Text>
        <Text style={styles.optionSubtext}>
          {t("pairing.connectionMethods.remoteSsh.description")}
        </Text>
      </View>
    </PressHighlight>
  ) : null;
  const scanRow = canScanQr() ? (
    <PressHighlight
      style={styles.option}
      onPress={handleScan}
      accessibilityRole="button"
      accessibilityLabel={t("pairing.connectionMethods.scanQr.title")}
    >
      <ThemedQrCode size={18} uniProps={foregroundIconMapping} />
      <View style={styles.optionBody}>
        <Text style={styles.optionText}>{t("pairing.connectionMethods.scanQr.title")}</Text>
        <Text style={styles.optionSubtext}>{t("deviceList.connect.scanRowHint")}</Text>
      </View>
    </PressHighlight>
  ) : null;
  const pasteRow = (
    <PressHighlight
      style={styles.option}
      onPress={handlePaste}
      accessibilityRole="button"
      accessibilityLabel={t("pairing.connectionMethods.pasteLink.title")}
      testID="add-host-method-pair-link"
    >
      <ThemedClipboardPaste size={18} uniProps={foregroundIconMapping} />
      <View style={styles.optionBody}>
        <Text style={styles.optionText}>{t("pairing.connectionMethods.pasteLink.title")}</Text>
        <Text style={styles.optionSubtext}>{t("deviceList.connect.pasteRowHint")}</Text>
      </View>
    </PressHighlight>
  );
  const vpnRow = (
    <PressHighlight
      style={styles.option}
      onPress={handleDirect}
      accessibilityRole="button"
      accessibilityLabel={t("deviceList.connect.vpnTitle")}
      testID="add-host-method-vpn"
    >
      <ThemedLink2 size={18} uniProps={foregroundIconMapping} />
      <View style={styles.optionBody}>
        <Text style={styles.optionText}>{t("deviceList.connect.vpnTitle")}</Text>
        <Text style={styles.optionSubtext}>{t("deviceList.connect.vpnRowHint")}</Text>
      </View>
    </PressHighlight>
  );

  return (
    <AdaptiveModalSheet
      header={header}
      visible={visible}
      onClose={onClose}
      testID="add-host-method-modal"
    >
      <View style={styles.group} testID="add-host-local">
        <Text style={styles.sectionTitle}>{t("deviceList.connect.local")}</Text>
        {scanRow}
        {browserOnly ? null : nearbyRow}
        {directRow}
      </View>
      <View style={styles.group} testID="add-host-remote">
        <Text style={styles.sectionTitle}>{t("deviceList.connect.remote")}</Text>
        {pasteRow}
        {browserOnly ? nearbyRow : computersRow}
        {vpnRow}
        {sshRow}
      </View>

      {onJoinSharedChat ? <JoinSharedChatOption onPress={onJoinSharedChat} /> : null}

      {(isNative || isElectronRuntime()) && onPairCode ? (
        <View style={styles.codeSection}>
          <Text style={styles.sectionTitle}>Direct access code</Text>
          <Text style={styles.guidanceText}>
            For Full Access, enter the six-digit code shown on the computer.
          </Text>
          <View style={styles.codeRow}>
            <AdaptiveTextInput
              testID="add-host-access-code"
              accessibilityLabel="Direct access code"
              initialValue={code}
              onChangeText={updateCode}
              onSubmitEditing={enterCode}
              placeholder="000000"
              keyboardType="number-pad"
              inputMode="numeric"
              maxLength={6}
              autoCorrect={false}
              style={styles.codeInput}
            />
            <Button onPress={enterCode} testID="add-host-access-code-submit">
              Continue
            </Button>
          </View>
          {codeError ? (
            <Text style={styles.error} accessibilityRole="alert">
              {codeError}
            </Text>
          ) : null}
        </View>
      ) : null}
    </AdaptiveModalSheet>
  );
}
