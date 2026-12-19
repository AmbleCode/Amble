import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import type { OpenRouterRoutingFormState } from "./open-router-routing-model";

interface OpenRouterRoutingSectionProps {
  value: OpenRouterRoutingFormState;
  onChange(next: OpenRouterRoutingFormState): void;
  error: string | null;
  disabled?: boolean;
}

/** Connection-sheet fields for OpenRouter routing; the Connections owner saves them. */
export function OpenRouterRoutingSection({
  value,
  onChange,
  error,
  disabled = false,
}: OpenRouterRoutingSectionProps) {
  const { t } = useTranslation();
  const set = <K extends keyof OpenRouterRoutingFormState>(
    key: K,
    next: OpenRouterRoutingFormState[K],
  ) => {
    if (!disabled) onChange({ ...value, [key]: next });
  };
  const labels = {
    default: t("settings.connections.openRouterRouting.default", { defaultValue: "Default" }),
    price: t("settings.connections.openRouterRouting.price", { defaultValue: "Price" }),
    throughput: t("settings.connections.openRouterRouting.throughput", {
      defaultValue: "Throughput",
    }),
    latency: t("settings.connections.openRouterRouting.latency", { defaultValue: "Latency" }),
    model: t("settings.connections.openRouterRouting.model", { defaultValue: "Per model" }),
    none: t("settings.connections.openRouterRouting.none", { defaultValue: "No partition" }),
    allow: t("settings.connections.openRouterRouting.allow", { defaultValue: "Allow" }),
    deny: t("settings.connections.openRouterRouting.deny", { defaultValue: "Deny" }),
    require: t("settings.connections.openRouterRouting.require", { defaultValue: "Require" }),
    doNotRequire: t("settings.connections.openRouterRouting.doNotRequire", {
      defaultValue: "Don't require",
    }),
    doNotAllow: t("settings.connections.openRouterRouting.doNotAllow", {
      defaultValue: "Don't allow",
    }),
  };
  return (
    <View style={styles.section} testID="provider-key-openrouter-routing">
      <Text style={styles.title}>
        {t("settings.connections.openRouterRouting.title", {
          defaultValue: "OpenRouter routing",
        })}
      </Text>
      <Text style={styles.hint}>
        {t("settings.connections.openRouterRouting.hint", {
          defaultValue:
            "Optional provider preferences and per-model pins saved with this key. Applied only to OpenRouter requests.",
        })}
      </Text>
      <Field
        label={t("settings.connections.openRouterRouting.sortBy", { defaultValue: "Sort by" })}
      >
        <SegmentedControl
          size="sm"
          wrap
          value={value.sort}
          onValueChange={(sort) => set("sort", sort)}
          options={[
            { value: "", label: labels.default, testID: "openrouter-sort-default" },
            { value: "price", label: labels.price, testID: "openrouter-sort-price" },
            {
              value: "throughput",
              label: labels.throughput,
              testID: "openrouter-sort-throughput",
            },
            { value: "latency", label: labels.latency, testID: "openrouter-sort-latency" },
          ]}
          testID="openrouter-routing-sort"
        />
      </Field>
      {value.sort ? (
        <Field
          label={t("settings.connections.openRouterRouting.partition", {
            defaultValue: "Partition",
          })}
        >
          <SegmentedControl
            size="sm"
            value={value.sortPartition}
            onValueChange={(sortPartition) => set("sortPartition", sortPartition)}
            options={[
              {
                value: "",
                label: labels.default,
                testID: "openrouter-partition-default",
              },
              { value: "model", label: labels.model, testID: "openrouter-partition-model" },
              { value: "none", label: labels.none, testID: "openrouter-partition-none" },
            ]}
            testID="openrouter-routing-partition"
          />
        </Field>
      ) : null}
      <Field
        label={t("settings.connections.openRouterRouting.only", {
          defaultValue: "Only use providers",
        })}
        hint={t("settings.connections.openRouterRouting.listHint", {
          defaultValue: "One provider slug per line or comma separated.",
        })}
      >
        <FormTextInput
          initialValue={value.only}
          onChangeText={(only) => set("only", only)}
          multiline
          numberOfLines={2}
          autoCapitalize="none"
          autoCorrect={false}
          editable={!disabled}
          testID="openrouter-routing-only"
        />
      </Field>
      <Field
        label={t("settings.connections.openRouterRouting.ignore", {
          defaultValue: "Ignore providers",
        })}
      >
        <FormTextInput
          initialValue={value.ignore}
          onChangeText={(ignore) => set("ignore", ignore)}
          multiline
          numberOfLines={2}
          autoCapitalize="none"
          autoCorrect={false}
          editable={!disabled}
          testID="openrouter-routing-ignore"
        />
      </Field>
      <Field
        label={t("settings.connections.openRouterRouting.order", {
          defaultValue: "Provider order",
        })}
      >
        <FormTextInput
          initialValue={value.order}
          onChangeText={(order) => set("order", order)}
          multiline
          numberOfLines={2}
          autoCapitalize="none"
          autoCorrect={false}
          editable={!disabled}
          testID="openrouter-routing-order"
        />
      </Field>
      <Field
        label={t("settings.connections.openRouterRouting.requireParameters", {
          defaultValue: "Require provider parameters",
        })}
      >
        <SegmentedControl
          size="sm"
          wrap
          value={value.requireParameters}
          onValueChange={(requireParameters) => set("requireParameters", requireParameters)}
          options={[
            { value: "", label: labels.default, testID: "openrouter-require-default" },
            { value: "true", label: labels.require, testID: "openrouter-require-true" },
            {
              value: "false",
              label: labels.doNotRequire,
              testID: "openrouter-require-false",
            },
          ]}
          testID="openrouter-routing-require-parameters"
        />
      </Field>
      <Field
        label={t("settings.connections.openRouterRouting.dataCollection", {
          defaultValue: "Data collection",
        })}
      >
        <SegmentedControl
          size="sm"
          wrap
          value={value.dataCollection}
          onValueChange={(dataCollection) => set("dataCollection", dataCollection)}
          options={[
            { value: "", label: labels.default, testID: "openrouter-data-default" },
            { value: "allow", label: labels.allow, testID: "openrouter-data-allow" },
            { value: "deny", label: labels.deny, testID: "openrouter-data-deny" },
          ]}
          testID="openrouter-routing-data-collection"
        />
      </Field>
      <Field
        label={t("settings.connections.openRouterRouting.allowFallbacks", {
          defaultValue: "Allow fallbacks",
        })}
      >
        <SegmentedControl
          size="sm"
          wrap
          value={value.allowFallbacks}
          onValueChange={(allowFallbacks) => set("allowFallbacks", allowFallbacks)}
          options={[
            { value: "", label: labels.default, testID: "openrouter-fallbacks-default" },
            { value: "true", label: labels.allow, testID: "openrouter-fallbacks-allow" },
            {
              value: "false",
              label: labels.doNotAllow,
              testID: "openrouter-fallbacks-false",
            },
          ]}
          testID="openrouter-routing-allow-fallbacks"
        />
      </Field>
      <Field
        label={t("settings.connections.openRouterRouting.modelOverrides", {
          defaultValue: "Per-model overrides (optional)",
        })}
        hint={t("settings.connections.openRouterRouting.modelOverridesHint", {
          defaultValue:
            "One model per line: model-id: only=provider; sort=price; data_collection=deny.",
        })}
        error={error}
      >
        <FormTextInput
          initialValue={value.modelOverrides}
          onChangeText={(modelOverrides) => set("modelOverrides", modelOverrides)}
          multiline
          numberOfLines={3}
          autoCapitalize="none"
          autoCorrect={false}
          editable={!disabled}
          placeholder="anthropic/claude-sonnet-4.5: only=amazon-bedrock; sort=price"
          testID="openrouter-routing-model-overrides"
        />
      </Field>
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  section: {
    gap: theme.spacing[3],
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  title: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  hint: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
}));
