import { useCallback, useMemo, useState } from "react";
import ChevronDown from "lucide-react-native/icons/chevron-down";
import ChevronUp from "lucide-react-native/icons/chevron-up";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { Button } from "@/components/ui/button";
import { SelectField, type SelectFieldOption } from "@/components/ui/select-field";
import type { ResponsibilityTextField } from "./draft";
import type { ResponsibilityModel, ResponsibilityState } from "./model";
import { styles } from "./styles";
import { SourceRuleFields } from "./source-rule-fields";

interface FormProps {
  model: ResponsibilityModel;
  state: ResponsibilityState;
  disabled: boolean;
  size: "sm" | "md";
}

export function ResponsibilityInput({
  model,
  state,
  field,
  label,
  hint,
  size,
  disabled,
  multiline = false,
}: FormProps & {
  field: ResponsibilityTextField;
  label: string;
  hint?: string;
  multiline?: boolean;
}) {
  const change = useCallback((value: string) => model.setText(field, value), [model, field]);
  const limits: Record<ResponsibilityTextField, number> = {
    name: 160,
    objective: 4000,
    updateCriteria: 2000,
    nextWakeAt: 80,
    maxWakes: 8,
    expiresAt: 80,
    sourceServer: 100,
    sourceOperation: 2200,
    sourceArguments: 16000,
    sourceRuleMode: 20,
    everyMinutes: 8,
    maxUnchangedMinutes: 8,
    maxCheckSeconds: 8,
  };
  return (
    <Field label={label} hint={hint}>
      <FormTextInput
        accessibilityLabel={label}
        initialValue={state.form[field]}
        onChangeText={change}
        size={size}
        editable={!disabled}
        multiline={multiline}
        maxLength={limits[field]}
      />
    </Field>
  );
}

export function ResponsibilityForm(
  props: FormProps & {
    sourcesSupported: boolean;
    sourceRulesSupported?: boolean;
    /** COMPAT(botRunTarget): the host actually offers a Cloud run placement. */
    runOnSupported?: boolean;
  },
) {
  const { t } = useTranslation();
  const { state, model, disabled, size, sourcesSupported, runOnSupported = false } = props;
  const review = useCallback(() => model.review(), [model]);
  const reload = useCallback(() => {
    void model.reloadSavedVersion();
  }, [model]);
  const [advanced, setAdvanced] = useState(false);
  const toggleAdvanced = useCallback(() => setAdvanced((value) => !value), []);
  const expanded = useMemo(() => ({ expanded: advanced }), [advanced]);
  const runOnOptions = useMemo<SelectFieldOption<"local" | "cloud">[]>(
    () => [
      { id: "local", value: "local", label: t("scheduleRunOn.thisComputer") },
      { id: "cloud", value: "cloud", label: t("scheduleRunOn.cloud") },
    ],
    [t],
  );
  const runOnDisplay = useMemo(
    () => ({
      label:
        state.form.runOn === "cloud" ? t("scheduleRunOn.cloud") : t("scheduleRunOn.thisComputer"),
    }),
    [state.form.runOn, t],
  );
  return (
    <View style={styles.editorCard} testID="bot-responsibility-form">
      <View style={styles.section}>
        <Text style={styles.heading}>
          {state.editor === "new" ? t("New responsibility") : t("Edit responsibility")}
        </Text>
        <Text style={styles.muted}>
          {t("Say what to keep on track and when to check in. You review it before it saves.")}
        </Text>
        {state.editor !== "new" && (
          <Button
            size={size}
            variant="ghost"
            style={styles.start}
            disabled={disabled}
            onPress={reload}
          >
            {t("Reload saved version")}
          </Button>
        )}
      </View>
      <View style={styles.step}>
        <ResponsibilityInput {...props} field="name" label={t("Responsibility name")} />
        <ResponsibilityInput
          {...props}
          field="objective"
          label={t("Outcome to keep on track")}
          multiline
        />
        <ResponsibilityInput
          {...props}
          field="updateCriteria"
          label={t("When to send an update")}
          multiline
        />
        <ResponsibilityInput
          {...props}
          field="nextWakeAt"
          label={t("Next check")}
          hint={t("Include the date, time and UTC offset, for example 2026-10-21T09:00:00-05:00")}
        />
        {runOnSupported ? (
          <>
            <Field label={t("scheduleRunOn.runOn")}>
              <SelectField
                label={t("scheduleRunOn.runOn")}
                value={state.form.runOn}
                selectedDisplay={runOnDisplay}
                options={runOnOptions}
                onChange={model.setRunOn}
                placeholder={t("scheduleRunOn.thisComputer")}
                emptyText={t("scheduleRunOn.none")}
                disabled={disabled}
                searchable={false}
                title={t("scheduleRunOn.runOn")}
                size={size}
              />
            </Field>
            {state.form.runOn === "cloud" ? (
              <Text style={styles.muted}>{t("scheduleRunOn.cloudHint")}</Text>
            ) : null}
          </>
        ) : null}
      </View>
      <Button
        size={size}
        variant="ghost"
        style={styles.start}
        accessibilityState={expanded}
        leftIcon={advanced ? ChevronUp : ChevronDown}
        onPress={toggleAdvanced}
      >
        {advanced ? t("Hide limits and sources") : t("Limits and sources")}
      </Button>
      <View style={[styles.step, !advanced && styles.hidden]}>
        <SourceRuleFields {...props} supported={props.sourceRulesSupported === true} />
        {state.form.sourceRuleMode === "manual" && (
          <Text style={styles.muted}>
            {t(
              "Cadence: one scheduled check. Further checks stay within the reviewed wake budget and expiry.",
            )}
          </Text>
        )}
        <ResponsibilityInput {...props} field="maxWakes" label={t("Maximum wakes")} />
        <ResponsibilityInput
          {...props}
          field="expiresAt"
          label={t("Budget expiry")}
          hint={t("Use the same date and time format, after the next check")}
        />
        <Text style={styles.muted}>
          {t(
            "The wake budget limits scheduled checks; it is not a spending cap. Existing model and provider limits still apply.",
          )}
        </Text>
        <ResponsibilitySources {...props} sourcesSupported={sourcesSupported} />
      </View>
      <Button
        size={size}
        variant="default"
        disabled={disabled || !!state.draftError || !state.nextRequestId}
        onPress={review}
      >
        {t("Review responsibility")}
      </Button>
    </View>
  );
}

export function ResponsibilitySources(props: FormProps & { sourcesSupported: boolean }) {
  const { t } = useTranslation();
  const { model, state, size, disabled, sourcesSupported } = props;
  const load = useCallback(() => {
    void model.loadSources();
  }, [model]);
  const inspect = useCallback(() => {
    void model.inspectSource();
  }, [model]);
  const capture = useCallback(() => {
    void model.captureSource();
  }, [model]);
  const describe = useCallback(() => {
    void model.describeSource();
  }, [model]);
  const chooseServer = useCallback(
    (value: string) => model.setText("sourceServer", value),
    [model],
  );
  const chooseOperation = useCallback(
    (value: string) => model.setText("sourceOperation", value),
    [model],
  );
  const server = state.connections?.servers.find((entry) => entry.name === state.form.sourceServer);
  const catalog = state.catalog;
  const operationOptions = sourceOperationOptions(server, catalog, t);
  const serverDisplay = useMemo(
    () => (state.form.sourceServer ? { label: state.form.sourceServer } : null),
    [state.form.sourceServer],
  );
  const operationDisplay = useMemo(
    () => (state.form.sourceOperation ? { label: state.form.sourceOperation } : null),
    [state.form.sourceOperation],
  );
  return (
    <View style={styles.section}>
      <Text style={styles.title}>{t("Reviewed sources")}</Text>
      {state.form.sources.length === 0 && (
        <Text style={styles.muted}>{t("No connected source operations selected")}</Text>
      )}
      {state.form.sources.map((source) => (
        <SourceReceipt
          key={source.seal}
          source={source}
          model={model}
          disabled={disabled}
          size={size}
        />
      ))}
      {!sourcesSupported ? (
        <Text style={styles.muted}>
          {t("This computer needs updated Bots source support. Saved source scopes are retained.")}
        </Text>
      ) : (
        <>
          <Button size={size} variant="outline" disabled={disabled} onPress={load}>
            {t("Review connected sources")}
          </Button>
          {state.connections && (
            <>
              <SelectField
                label={t("Registered source")}
                size={size}
                disabled={disabled}
                value={state.form.sourceServer}
                selectedDisplay={serverDisplay}
                placeholder={t("Choose a registered source")}
                emptyText={t("No registered sources")}
                options={state.connections.servers.map((entry) => ({
                  id: entry.name,
                  value: entry.name,
                  label: entry.name,
                  description: sourceServerDescription(entry, t),
                }))}
                onChange={chooseServer}
              />
              {server && (
                <SourceServerReview
                  server={server}
                  connections={state.connections}
                  size={size}
                  disabled={disabled}
                  inspect={inspect}
                  t={t}
                />
              )}
              {catalog && (
                <>
                  {catalog.partial && (
                    <Text accessibilityRole="alert" style={styles.error}>
                      {t(
                        "This source catalog is incomplete. Refresh it in Connections before selecting operations.",
                      )}
                    </Text>
                  )}
                  <SelectField
                    label={t("Exact source operation")}
                    size={size}
                    disabled={disabled || catalog.partial}
                    value={state.form.sourceOperation}
                    selectedDisplay={operationDisplay}
                    placeholder={t("Choose an enabled operation")}
                    emptyText={t("No enabled supported operations")}
                    options={operationOptions}
                    onChange={chooseOperation}
                  />
                  {state.form.sourceOperation.startsWith("tool:") && (
                    <ResponsibilityInput
                      {...props}
                      field="sourceArguments"
                      label={t("Exact arguments (JSON)")}
                      multiline
                    />
                  )}
                  {state.form.sourceOperation.startsWith("tool:") && (
                    <Button size={size} variant="ghost" disabled={disabled} onPress={describe}>
                      {t("Review exact input schema")}
                    </Button>
                  )}
                  {state.toolSchema && (
                    <Text selectable style={styles.muted}>
                      {state.toolSchema.inputSchema}
                    </Text>
                  )}
                  <Text style={styles.muted}>
                    {t(
                      "Scope is this exact operation and its arguments or resource URI. Account and device labels do not grant broader access. External changes retain their existing approval owner.",
                    )}
                  </Text>
                  <Button
                    size={size}
                    variant="outline"
                    disabled={disabled || catalog.partial || !state.form.sourceOperation}
                    onPress={capture}
                  >
                    {t("Add reviewed operation")}
                  </Button>
                </>
              )}
            </>
          )}
        </>
      )}
    </View>
  );
}

type SourceServer = NonNullable<ResponsibilityState["connections"]>["servers"][number];
function sourceOperationOptions(
  server: SourceServer | undefined,
  catalog: ResponsibilityState["catalog"],
  t: ReturnType<typeof useTranslation>["t"],
) {
  return [
    ...(server?.capabilities?.tools
      ? (catalog?.tools
          .filter((tool) => tool.enabled)
          .map((tool) => ({
            id: `tool:${tool.name}`,
            value: `tool:${tool.name}`,
            label: tool.name,
            description: tool.requiresApproval
              ? t("Ask first")
              : t("Owner-enabled operation; annotations do not prove read-only behavior"),
          })) ?? [])
      : []),
    ...(server?.capabilities?.resources
      ? (catalog?.resources
          ?.filter((resource) => resource.enabled)
          .map((resource) => ({
            id: `resource:${resource.uri}`,
            value: `resource:${resource.uri}`,
            label: resource.name || resource.uri,
            description: resource.uri,
          })) ?? [])
      : []),
  ];
}
function sourceServerDescription(entry: SourceServer, t: ReturnType<typeof useTranslation>["t"]) {
  if (entry.capabilities?.status !== "supported")
    return t("Unsupported or unqualified transport/authentication");
  if (entry.enabled && !entry.stale) return t("Supported exact operations");
  return t("Setup or refresh required");
}
function SourceServerReview({
  server,
  connections,
  size,
  disabled,
  inspect,
  t,
}: {
  server: SourceServer;
  connections: NonNullable<ResponsibilityState["connections"]>;
  size: FormProps["size"];
  disabled: boolean;
  inspect(): void;
  t: ReturnType<typeof useTranslation>["t"];
}) {
  return (
    <View style={styles.section}>
      <Text style={styles.muted}>
        {server.capabilities?.status === "supported"
          ? t(
              "Registered HTTP source: exact tools/resources only. OAuth, resource templates, subscriptions and device events are unavailable.",
            )
          : t(
              "This source is unsupported or its authentication is unqualified. Manage setup in Connections.",
            )}
      </Text>
      {(!server.enabled ||
        server.stale ||
        !connections.global.enabled ||
        !connections.specialist.enabled ||
        !connections.nativeMcpSuppressed) && (
        <Text style={styles.muted}>
          {t("Source setup or current managed-session authorization is required in Connections")}
        </Text>
      )}
      <Button
        size={size}
        variant="outline"
        disabled={disabled || server.capabilities?.status !== "supported"}
        onPress={inspect}
      >
        {t("Inspect source operations")}
      </Button>
    </View>
  );
}

function SourceReceipt({
  source,
  model,
  disabled,
  size,
}: {
  source: ResponsibilityState["form"]["sources"][number];
  model: ResponsibilityModel;
  disabled: boolean;
  size: "sm" | "md";
}) {
  const { t } = useTranslation();
  const remove = useCallback(() => model.removeSource(source.seal), [model, source.seal]);
  return (
    <View style={styles.record}>
      <Text style={styles.text}>
        {source.serverName} ·{" "}
        {source.operation.kind === "tool" ? source.operation.name : t("Resource")}
      </Text>
      <Text selectable style={styles.muted}>
        {source.operation.kind === "tool"
          ? JSON.stringify(source.operation.arguments)
          : source.operation.uri}
      </Text>
      <Text style={styles.muted}>
        {t("Exact operation scope")} · {t("Expires")}: {new Date(source.expiresAt).toISOString()}
      </Text>
      <Button size={size} variant="ghost" disabled={disabled} onPress={remove}>
        {t("Remove source operation")}
      </Button>
    </View>
  );
}
