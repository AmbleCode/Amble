import { useCallback, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { Button } from "@/components/ui/button";
import { ExternalLink } from "@/components/ui/external-link";

const information = {
  opencode: {
    title: "About OpenCode",
    description:
      "OpenCode is an independent, open-source coding agent that connects to AI models from multiple providers. Amble can install it on your selected computer.",
    independence: "Amble is not affiliated with, sponsored by, or endorsed by OpenCode or Anomaly.",
    links: [
      { label: "Terms", href: "https://opencode.ai/legal/terms-of-service" },
      { label: "Privacy policy", href: "https://opencode.ai/legal/privacy-policy" },
      {
        label: "License",
        href: "https://github.com/anomalyco/opencode/blob/a517687fde98a7329ada3ae644a01a9fc6c4e99e/LICENSE",
      },
    ],
  },
} as const;

export function OpenCodeDataNotice({ showAbout = true }: { showAbout?: boolean }) {
  return (
    <View style={styles.notice} testID="opencode-data-notice">
      <Text style={styles.muted}>
        Hosted models receive your prompts and relevant project context. Some free models may use
        submitted data to improve their models. Availability, limits and data policies vary by
        model.
      </Text>
      <View style={styles.noticeLinks}>
        {showAbout ? <ProviderInformation provider="opencode" inline /> : null}
        <ExternalLink
          label="Data Policies"
          href="https://opencode.ai/v2/docs/console/models/#privacy"
        />
      </View>
    </View>
  );
}

export function ProviderInformation({
  provider,
  inline = false,
}: {
  provider: keyof typeof information;
  inline?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  const open = useCallback(() => setVisible(true), []);
  const close = useCallback(() => setVisible(false), []);
  const details = information[provider];
  return (
    <View style={styles.information}>
      <Button
        variant="ghost"
        size={"sm"}
        style={inline ? styles.inlineAction : undefined}
        hitSlop={inline ? 8 : undefined}
        onPress={open}
        testID={`${provider}-about`}
      >
        {details.title}
      </Button>
      <AdaptiveModalSheet
        visible={visible}
        onClose={close}
        header={details}
        testID={`${provider}-information`}
      >
        <View style={styles.content}>
          <Text selectable style={styles.body}>
            {details.description}
          </Text>
          <Text selectable style={styles.muted}>
            {details.independence}
          </Text>
          {provider === "opencode" ? (
            <OpenCodeDataNotice showAbout={false} />
          ) : (
            <Text selectable style={styles.muted}>
              Hosted providers receive routed requests. A local gateway does not mean all processing
              stays on your computer. The gateway may keep request or audit logs; retention depends
              on gateway settings and provider policies. Review each provider’s terms, prices and
              privacy policy before connecting.
            </Text>
          )}
          <View style={styles.links}>
            {details.links.map((link) => (
              <ExternalLink key={link.href} label={link.label} href={link.href} />
            ))}
          </View>
        </View>
      </AdaptiveModalSheet>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  information: { alignItems: "flex-start" },
  inlineAction: { paddingHorizontal: 0, borderWidth: 0 },
  content: { padding: theme.spacing[6], gap: theme.spacing[4] },
  notice: { gap: theme.spacing[2], alignItems: "flex-start", minWidth: 0 },
  noticeLinks: {
    alignSelf: "stretch",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: theme.spacing[2],
  },
  body: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    lineHeight: theme.fontSize.base * 1.5,
  },
  muted: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    lineHeight: theme.fontSize.sm * 1.5,
  },
  links: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[4] },
}));
