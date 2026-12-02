import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native-unistyles";
import type { RuntimeEvidence } from "@/features/navigation/migration-compatibility";

export function NativeHookDiagnostics({ evidence }: { evidence: RuntimeEvidence | null }) {
  const { t } = useTranslation();
  const copy = (key: string, value: string) =>
    t(`automationRecipes.hooks.${key}`, { defaultValue: value });
  const components = evidence?.components;
  return (
    <View style={styles.container} testID="native-hook-diagnostics">
      <Text style={styles.title}>{copy("title", "Native hook diagnostics")}</Text>
      <Text style={styles.body}>
        {copy(
          "scope",
          "Provider observations from this conversation. Recipe drafts do not install or enable hooks.",
        )}
      </Text>
      {components?.hooks ? (
        <>
          <Text style={styles.body}>
            {copy(`status.${components.hooks.status}`, hookStatusCopy[components.hooks.status])} ·{" "}
            {components.hooks.observedAt}
          </Text>
          {components.hooks.status === "reported" && !components.hooks.entries.length ? (
            <Text style={styles.body}>
              {copy("emptyInventory", "The provider reported an empty hook inventory.")}
            </Text>
          ) : null}
          {uniqueHooks(components.hooks.entries).map((hook) => (
            <Text key={hookKey(hook)} selectable style={styles.text}>
              {hook.event} · {copy(...hookEnablement(hook.enabled))}
              {hook.source ? ` · ${hook.source.label}` : ""}
            </Text>
          ))}
        </>
      ) : null}
      {components?.configuredHookEvents ? (
        <Text style={styles.body}>
          {copy("configured", "Configured triggers")}:{" "}
          {components.configuredHookEvents.join(", ") || copy("none", "None reported")}
        </Text>
      ) : null}
      {!components?.configuredHookEvents && components?.hooks?.status !== "reported" ? (
        <Text style={styles.body}>
          {copy("unknown", "Configured native hook sources and triggers are unavailable.")}
        </Text>
      ) : null}
      {components?.hookEvents.length ? (
        components.hookEvents.map((hook) => (
          <View key={hook.event} style={styles.container}>
            <Text selectable style={styles.text}>
              {hook.event} · {hook.outcome} · {hook.observedAt}
            </Text>
            {hook.source ? (
              <Text selectable style={styles.body}>
                {copy("source", "Source")}: {hook.source.label}
              </Text>
            ) : null}
            {hook.diagnostic ? (
              <Text
                style={styles.body}
                accessibilityRole={hook.outcome === "failed" ? "alert" : undefined}
              >
                {hook.diagnostic} ·{" "}
                {copy(`diagnostic.${hook.diagnostic}`, diagnosticCopy[hook.diagnostic])}
              </Text>
            ) : null}
          </View>
        ))
      ) : (
        <Text style={styles.body}>
          {copy(
            "empty",
            "No native hook outcomes have been reported. This does not prove that no hooks exist.",
          )}
        </Text>
      )}
      <Text style={styles.body}>
        {copy(
          "details",
          "Raw hook commands and output are not exposed by this report. Use the provider's own diagnostics for additional failure details.",
        )}
      </Text>
    </View>
  );
}
const hookStatusCopy = {
  reported: "Native hook inventory reported",
  unsupported: "Native hook inventory is unsupported by this provider version",
  unknown: "Native hook inventory is unknown",
};
const diagnosticCopy = {
  HOOK_BLOCKED: "The hook blocked this operation.",
  HOOK_STOPPED: "The hook was stopped.",
  HOOK_FAILED: "The native hook reported a failure.",
};
type HookEntry = NonNullable<
  NonNullable<RuntimeEvidence["components"]>["hooks"]
>["entries"][number];
function hookKey(hook: HookEntry) {
  return `${hook.event}:${hook.source?.scope}:${hook.source?.label}:${hook.enabled}`;
}
function uniqueHooks(entries: readonly HookEntry[]) {
  return [...new Map(entries.map((entry) => [hookKey(entry), entry])).values()];
}
function hookEnablement(enabled: boolean | null): [string, string] {
  if (enabled === true) return ["enabled", "configured and enabled"];
  if (enabled === false) return ["disabled", "configured and disabled"];
  return ["enablementUnknown", "enablement unknown"];
}
const styles = StyleSheet.create((theme) => ({
  container: { gap: theme.spacing[2] },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  text: { color: theme.colors.foreground, fontSize: theme.fontSize.sm },
  body: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    lineHeight: theme.fontSize.sm * 1.5,
  },
}));
