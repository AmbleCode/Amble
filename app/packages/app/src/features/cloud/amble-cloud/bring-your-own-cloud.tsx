// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { Copy, Link2 } from "lucide-react-native";
import { useCallback, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import * as Clipboard from "expo-clipboard";
import { SettingsSection } from "@/components/settings";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useIsCompactFormFactor } from "@/constants/layout";
import { useAddHost } from "@/hosts/add-host";

const INSTALL_COMMAND = "npm install -g @amblecode/cli";
const START_COMMAND = "amble onboard --relay";
const APPROVE_COMMAND = 'amble daemon pair --full-host --relay --device-name "My computer"';

function SetupStep({
  number,
  label,
  hint,
  children,
  testID,
}: {
  number: number;
  label: string;
  hint: string;
  children: ReactNode;
  testID?: string;
}) {
  const last = number === 4;
  return (
    <View style={styles.step} testID={testID}>
      <View style={styles.rail} aria-hidden>
        {!last && <View style={styles.track} />}
        <View style={[styles.marker, last && styles.lastMarker]}>
          <Text style={[styles.markerText, last && styles.lastMarkerText]}>{number}</Text>
        </View>
      </View>
      <View style={[styles.stepBody, last && styles.lastStepBody]}>
        <View style={styles.stepHeading}>
          <Text
            accessibilityRole="header"
            accessibilityLabel={`${number}. ${label}`}
            style={styles.stepTitle}
          >
            {label}
          </Text>
          <Text style={styles.hint}>{hint}</Text>
        </View>
        {children}
      </View>
    </View>
  );
}

function CommandBlock({ command }: { command: string }) {
  const { t } = useTranslation();
  const compact = useIsCompactFormFactor();
  const copy = useCallback(() => {
    void Clipboard.setStringAsync(command);
  }, [command]);

  return (
    <View style={styles.command}>
      <Text style={styles.commandText} selectable>
        {command}
      </Text>
      <Button
        shape="round"
        size={compact ? "md" : "sm"}
        variant="outline"
        leftIcon={compact ? undefined : Copy}
        onPress={copy}
      >
        {t("ambleCloud.byoc.copy")}
      </Button>
    </View>
  );
}

function ReviewAccess() {
  const { t } = useTranslation();
  return (
    <Text style={styles.warning}>
      {t("ambleCloud.byoc.reviewBefore")}{" "}
      <Text style={styles.warningEmphasis}>{t("ambleCloud.byoc.fullHostAccess")}</Text>{" "}
      {t("ambleCloud.byoc.reviewAfter")}
    </Text>
  );
}

const REVIEW_ACCESS = <ReviewAccess />;

/**
 * Bring your own cloud: run the host on a server the person controls and reach it through
 * the relay. Never runs a command or approves a device; it names the steps and opens the
 * existing Add computer flow. Independent of Amble Cloud and its Web Access gate.
 */
export function BringYourOwnCloud() {
  const { t } = useTranslation();
  const addHost = useAddHost({ method: "link" });
  return (
    <SettingsSection title={t("ambleCloud.byoc.title")} heading={false}>
      <View style={styles.guide}>
        <Text accessibilityRole="header" style={styles.title}>
          {t("ambleCloud.byoc.title")}
        </Text>
        <Text style={styles.hint} testID="byoc-intro">
          {t("ambleCloud.byoc.intro")}{" "}
          <Text style={styles.emphasis}>{t("ambleCloud.byoc.notRequired")}</Text>
        </Text>
        <View>
          <SetupStep
            number={1}
            label={t("ambleCloud.byoc.stepInstall")}
            hint={t("ambleCloud.byoc.stepInstallHint")}
            testID="byoc-step-install"
          >
            <CommandBlock command={INSTALL_COMMAND} />
          </SetupStep>
          <SetupStep
            number={2}
            label={t("ambleCloud.byoc.stepStart")}
            hint={t("ambleCloud.byoc.stepStartHint")}
            testID="byoc-step-start"
          >
            <CommandBlock command={START_COMMAND} />
          </SetupStep>
          <SetupStep
            number={3}
            label={t("ambleCloud.byoc.stepApprove")}
            hint={t("ambleCloud.byoc.stepApproveHint")}
            testID="byoc-step-approve"
          >
            <Alert variant="warning" size="sm" description={REVIEW_ACCESS} />
            <CommandBlock command={APPROVE_COMMAND} />
          </SetupStep>
          <SetupStep
            number={4}
            label={t("ambleCloud.byoc.stepConnect")}
            hint={t("ambleCloud.byoc.stepConnectHint")}
            testID="byoc-step-connect"
          >
            <Button
              variant="default"
              shape="round"
              leftIcon={Link2}
              style={styles.connect}
              onPress={addHost}
            >
              {t("ambleCloud.byoc.connect")}
            </Button>
          </SetupStep>
        </View>
      </View>
    </SettingsSection>
  );
}

const styles = StyleSheet.create((theme) => ({
  guide: {
    gap: theme.spacing[6],
    marginHorizontal: theme.spacing[1],
    paddingTop: theme.spacing[6],
    borderTopWidth: theme.borderWidth[1],
    borderTopColor: theme.colors.border,
  },
  // Pulls the intro up to the title; the guide's own gap separates the blocks below it.
  title: {
    marginBottom: -theme.spacing[4],
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.lg,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.foreground,
  },
  warning: {
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
  },
  warningEmphasis: {
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.palette.amber[500],
  },
  step: {
    flexDirection: "row",
    alignItems: "stretch",
    gap: theme.spacing[3],
  },
  rail: {
    width: theme.spacing[6],
    alignItems: "center",
  },
  track: {
    position: "absolute",
    top: theme.spacing[3],
    bottom: 0,
    width: theme.borderWidth[1],
    backgroundColor: theme.colors.border,
  },
  marker: {
    width: theme.spacing[6],
    height: theme.spacing[6],
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.colors.surface0,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.borderAccent,
    borderRadius: theme.borderRadius.full,
  },
  markerText: {
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
    color: theme.colors.foregroundMuted,
  },
  lastMarker: {
    borderColor: theme.colors.accent,
  },
  lastMarkerText: {
    color: theme.colors.accentBright,
  },
  stepBody: {
    flex: 1,
    minWidth: 0,
    gap: theme.spacing[2],
    paddingBottom: theme.spacing[6],
  },
  lastStepBody: {
    paddingBottom: 0,
  },
  stepHeading: {
    gap: theme.spacing[1],
  },
  stepTitle: {
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.foreground,
  },
  hint: {
    fontFamily: theme.fontFamily.ui,
    fontSize: theme.fontSize.base,
    color: theme.colors.foregroundMuted,
  },
  emphasis: {
    fontWeight: theme.fontWeight.semibold,
    color: theme.colors.foreground,
  },
  command: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
    paddingVertical: theme.spacing[1],
    paddingLeft: theme.spacing[3],
    paddingRight: theme.spacing[1],
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.surface1,
  },
  commandText: {
    flex: 1,
    minWidth: 0,
    fontFamily: theme.fontFamily.mono,
    fontSize: theme.fontSize.sm,
    color: theme.colors.foreground,
  },
  connect: {
    alignSelf: "flex-start",
  },
}));
