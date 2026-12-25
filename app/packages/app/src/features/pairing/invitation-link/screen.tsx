import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Platform, ScrollView, Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import {
  getClientPreviewBridge,
  parseClientPreviewInvitation,
  previewEnrollmentDiagnostic,
  type ClientPreviewBridge,
  type ClientPreviewInvitation,
  type PreviewEnrollmentCode,
  type PreviewEnrollmentStage,
  phonePreviewV1Unavailable,
  PHONE_SHARED_APP_V1_MESSAGE,
} from "@/features/mobile-viewer/client-preview";
import {
  isTeamInvitationLink,
  parseTeamInvitation,
  type ParsedTeamInvitation,
} from "@/features/mobile-viewer/client-preview/team-invitation";
import { isLocalPreviewHost } from "@/utils/local-preview-origin";

type Phase = "review" | "unavailable" | "pending" | "uncertain" | "saved";

type ParsedInvitation =
  | { kind: "single"; value: ClientPreviewInvitation }
  | { kind: "team"; value: ParsedTeamInvitation };

/** Preserve legacy web link handling without competing with the explicit route. */
export async function handleBackgroundPreviewInvitation({
  url,
  native,
  bridge,
}: {
  url: string;
  native: boolean;
  bridge:
    | { enroll: ClientPreviewBridge["enroll"]; enrollTeam?: ClientPreviewBridge["enrollTeam"] }
    | undefined;
}): Promise<boolean> {
  if (native) return false;
  try {
    const path = new URL(url, "https://amble.invalid").pathname.replace(/\/+$/, "");
    // `/preview` owns single/tracked acceptance; `/join` is the relay landing
    // page, which must not enroll before the person picks browser or desktop.
    if (path === "/preview" || path === "/join") return false;
  } catch {
    return false;
  }
  if (!bridge) throw new Error("PREVIEW_CLIENT_UNAVAILABLE");
  if (isTeamInvitationLink(url)) {
    if (!bridge.enrollTeam) throw new Error("PREVIEW_CLIENT_UNAVAILABLE");
    const team = parseTeamInvitation(url);
    await bridge.enrollTeam({ code: team.code, offer: team.offer });
  } else {
    await bridge.enroll(parseClientPreviewInvitation(url));
  }
  return true;
}

export function PreviewInvitationScreen({
  fragment,
  onSaved,
  onCheckApps,
  onLeave,
}: {
  fragment: string | string[] | undefined;
  onSaved(): void;
  onCheckApps(): void;
  onLeave(): void;
}) {
  const { t } = useTranslation();
  const invitation = useMemo<ParsedInvitation | null>(() => {
    if (typeof fragment !== "string") return null;
    try {
      if (fragment.startsWith("teaminvite="))
        return { kind: "team", value: parseTeamInvitation(`amble://preview#${fragment}`) };
      if (fragment.startsWith("invite="))
        return {
          kind: "single",
          value: parseClientPreviewInvitation(`amble://preview#${fragment}`),
        };
    } catch {
      return null;
    }
    return null;
  }, [fragment]);
  const [phase, setPhase] = useState<Phase>("review");
  const [failure, setFailure] = useState<{
    stage: PreviewEnrollmentStage;
    code: PreviewEnrollmentCode;
  } | null>(null);
  const owner = useRef({ generation: 0, active: false, attempted: false });
  const phoneUnavailable = phonePreviewV1Unavailable(Platform.OS, "shared-app");
  useLayoutEffect(() => {
    const currentOwner = owner.current;
    currentOwner.generation++;
    currentOwner.active = true;
    currentOwner.attempted = false;
    setPhase("review");
    setFailure(null);
    return () => {
      currentOwner.active = false;
      currentOwner.generation++;
    };
  }, [fragment]);

  const accept = useCallback(async () => {
    if (phoneUnavailable || !invitation || !owner.current.active || owner.current.attempted) return;
    // A browser on the host's own machine redeems through the loopback gateway.
    // Anywhere else it redeems over the encrypted channel instead, because that
    // gateway does not exist off the computer running the app.
    const remote =
      Platform.OS === "web" && typeof window !== "undefined" && !isLocalPreviewHost(window.location)
        ? await import("@/utils/app-stream-client.web")
            .then((module) => module.getAppStreamClient(window.localStorage))
            .catch(() => null)
        : null;
    if (remote) {
      owner.current.attempted = true;
      const generation = owner.current.generation;
      setPhase("pending");
      try {
        // A team code and a single code are both redeemed through the same
        // authenticated exchange; only the reply shape differs.
        if (invitation.kind === "team") {
          await remote.enrollTeam({ code: invitation.value.code, offer: invitation.value.offer });
        } else {
          await remote.enroll({ code: invitation.value.code, offer: invitation.value.offer });
        }
        if (!owner.current.active || owner.current.generation !== generation) return;
        setPhase("saved");
        onSaved();
      } catch {
        if (!owner.current.active || owner.current.generation !== generation) return;
        setFailure({ stage: "unknown", code: "PREVIEW_PAIRING_FAILED" });
        setPhase("uncertain");
      }
      return;
    }
    let bridge: ReturnType<typeof getClientPreviewBridge>;
    try {
      bridge = getClientPreviewBridge();
    } catch {
      setPhase("unavailable");
      return;
    }
    if (!bridge) {
      setPhase("unavailable");
      return;
    }
    owner.current.attempted = true;
    const generation = owner.current.generation;
    const current = () => owner.current.active && owner.current.generation === generation;
    setPhase("pending");
    try {
      if (invitation.kind === "team") {
        if (!bridge.enrollTeam) {
          setPhase("unavailable");
          return;
        }
        await bridge.enrollTeam({ code: invitation.value.code, offer: invitation.value.offer });
      } else {
        await bridge.enroll(invitation.value);
      }
      if (!current()) return;
      setPhase("saved");
      onSaved();
    } catch (error) {
      // A transport/storage rejection can follow host-side consumption. Keep the
      // outcome honest and require a fresh link rather than replaying this code.
      if (current()) {
        const diagnostic = previewEnrollmentDiagnostic(error);
        setFailure({ stage: diagnostic.stage, code: diagnostic.code });
        setPhase("uncertain");
      }
    }
  }, [phoneUnavailable, invitation, onSaved]);

  const leave = useCallback(() => {
    if (!owner.current.active || phase === "pending") return;
    owner.current.active = false;
    owner.current.generation++;
    onLeave();
  }, [onLeave, phase]);

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content}>
      <View style={styles.card}>
        <Text style={styles.heading} accessibilityRole="header">
          {invitation?.kind === "team"
            ? t("phoneAudit.invite.teamHeading")
            : t("phoneAudit.invite.appHeading")}
        </Text>
        <Text style={styles.text}>
          {invitation?.kind === "team"
            ? t("phoneAudit.invite.acceptTeamBody")
            : t("phoneAudit.invite.acceptAppBody")}
        </Text>
        {!invitation && (
          <Text style={styles.text} accessibilityRole="alert">
            {t("phoneAudit.invite.missing")}
          </Text>
        )}
        {phoneUnavailable && invitation ? (
          <Text style={styles.text} accessibilityRole="alert">
            {PHONE_SHARED_APP_V1_MESSAGE} This invitation was not accepted or consumed.
          </Text>
        ) : null}
        {invitation && phase === "unavailable" && (
          <Text style={styles.text} accessibilityRole="alert">
            {t("phoneAudit.invite.clientUnavailable")}
          </Text>
        )}
        {invitation && phase === "uncertain" && (
          <Text style={styles.text} accessibilityRole="alert">
            {t("phoneAudit.invite.uncertain")}
            {failure
              ? ` ${t("phoneAudit.invite.diagnostic", {
                  code: failure.code,
                  stage: failure.stage,
                })}`
              : ""}
          </Text>
        )}
        {invitation && phase === "pending" && (
          <Text style={styles.text} accessibilityLiveRegion="polite">
            {t("phoneAudit.invite.accepting")}
          </Text>
        )}
        {invitation && phase === "saved" && (
          <Text style={styles.text} accessibilityLiveRegion="polite">
            {t("phoneAudit.invite.saved")}
          </Text>
        )}
        {invitation && !phoneUnavailable && ["review", "unavailable", "pending"].includes(phase) ? (
          <Button onPress={accept} disabled={phase === "pending"} loading={phase === "pending"}>
            {phase === "unavailable"
              ? t("phoneAudit.common.tryAgain")
              : t("phoneAudit.invite.accept")}
          </Button>
        ) : null}
        {phoneUnavailable || phase === "uncertain" || phase === "saved" ? (
          <Button onPress={onCheckApps} variant="outline">
            {t("phoneAudit.invite.checkSaved")}
          </Button>
        ) : null}
        <Button onPress={leave} disabled={phase === "pending"} variant="ghost">
          {t("phoneAudit.common.leaveInvitation")}
        </Button>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create((theme) => ({
  root: { flex: 1, backgroundColor: theme.colors.surface1 },
  content: { flexGrow: 1, padding: theme.spacing[4], justifyContent: "center" },
  card: { width: "100%", maxWidth: 560, alignSelf: "center", gap: theme.spacing[4] },
  heading: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  text: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
}));
