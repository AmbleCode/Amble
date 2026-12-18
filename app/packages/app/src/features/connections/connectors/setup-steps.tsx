import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useTranslation } from "react-i18next";
import type { ConnectorDefinition } from "@getpaseo/protocol/connectors";
import { Button } from "@/components/ui/button";
import { Field, FormTextInput } from "@/components/ui/form-field";
import { SegmentedControl, type SegmentedControlOption } from "@/components/ui/segmented-control";
import { copyToClipboard } from "@/utils/copy-to-clipboard";
import { openExternalUrl } from "@/utils/open-external-url";
import {
  connectorClientConsoleUrl,
  connectorRedirectAddress,
  connectorKeyHintHost,
  connectorLinkHost,
  connectorSetupSteps,
  connectorSignInIsOneClick,
  connectorText,
  isGoogleConnector,
  type ConnectorAuthMode,
  type ConnectorStep,
} from "./model";

type Translate = ReturnType<typeof useTranslation>["t"];
const tx = (t: Translate, key: string, values?: Record<string, unknown>) =>
  connectorText(t, key, values);

const COPIED_MS = 2000;

function Step({
  index,
  total,
  title,
  children,
}: {
  index: number;
  total: number;
  title: string;
  children?: ReactNode;
}) {
  return (
    <View style={styles.step} testID={`connector-step-${index + 1}`}>
      {total > 1 ? (
        <View style={styles.stepNumber} accessibilityElementsHidden>
          <Text style={styles.stepNumberText}>{index + 1}</Text>
        </View>
      ) : null}
      <View style={styles.stepBody}>
        <Text accessibilityRole="header" style={styles.stepTitle}>
          {title}
        </Text>
        {children}
      </View>
    </View>
  );
}

function LinkButton({ label, url, testID }: { label: string; url: string; testID?: string }) {
  const open = useCallback(() => void openExternalUrl(url), [url]);
  return (
    <View style={styles.linkRow}>
      <Button size="sm" variant="outline" onPress={open} testID={testID}>
        {label}
      </Button>
    </View>
  );
}

/** A value to paste into the vendor's console, with a Copy button that confirms. */
function CopyableValue({ label, value }: { label: string; value: string }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return undefined;
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);
  const copy = useCallback(() => {
    void copyToClipboard(value).then(() => {
      setCopied(true);
      return undefined;
    });
  }, [value]);
  return (
    <View style={styles.copyRow}>
      <View style={styles.copyText}>
        <Text style={styles.muted}>{label}</Text>
        <Text selectable style={styles.mono} testID="connector-redirect-address">
          {value}
        </Text>
      </View>
      <Button size="sm" variant="outline" onPress={copy} testID="connector-redirect-copy">
        {copied ? tx(t, "copied") : tx(t, "copy")}
      </Button>
    </View>
  );
}

export interface ConnectorSetupProps {
  definition: ConnectorDefinition;
  mode: ConnectorAuthMode;
  modes: readonly ConnectorAuthMode[];
  onMode(mode: ConnectorAuthMode): void;
  computerName: string;
  busy: boolean;
  clientId: string;
  /** Set while sign-in will reuse the client the host kept; the fields are hidden then. */
  keptClientId?: string;
  onUseDifferentClient?(): void;
  /** COMPAT(connectorOauthOptions): the host takes a fixed return port. */
  oauthOptions?: boolean;
  portText?: string;
  portInvalid?: boolean;
  /** A valid fixed port, so the exact return address can be shown. */
  fixedPort?: number;
  onPort?(value: string): void;
  onClientId(value: string): void;
  onClientSecret(value: string): void;
  onKey(value: string): void;
  /** Enter in a field submits the same action as the main button. */
  onSubmit(): void;
  /** The sign-in card above already is the sign-in; only the other way of connecting is left. */
  choiceOnly?: boolean;
}

function PortField({
  portText,
  portInvalid,
  busy,
  onPort,
  onSubmit,
}: Pick<ConnectorSetupProps, "portText" | "portInvalid" | "busy" | "onPort" | "onSubmit">) {
  const { t } = useTranslation();
  return (
    <Field
      label={tx(t, "callbackPortLabel")}
      hint={tx(t, "callbackPortHint")}
      error={portInvalid ? tx(t, "callbackPortInvalid") : null}
      testID="connector-port"
    >
      <FormTextInput
        size="sm"
        initialValue={portText ?? ""}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="off"
        keyboardType="number-pad"
        accessibilityLabel={tx(t, "callbackPortLabel")}
        onChangeText={onPort}
        onSubmitEditing={onSubmit}
        returnKeyType="done"
        editable={!busy}
        testID="connector-port-input"
      />
    </Field>
  );
}

function KeptClient({
  clientId,
  busy,
  onUseDifferentClient,
}: {
  clientId: string;
  busy: boolean;
  onUseDifferentClient?(): void;
}) {
  const { t } = useTranslation();
  return (
    <View style={styles.fields} testID="connector-kept-client">
      <Text style={styles.body}>{tx(t, "keptClient", { clientId })}</Text>
      <View style={styles.linkRow}>
        <Button
          size="sm"
          variant="outline"
          onPress={onUseDifferentClient}
          disabled={busy}
          testID="connector-different-client"
        >
          {tx(t, "useDifferentClient")}
        </Button>
      </View>
    </View>
  );
}

/** The client step's text: which client type to create, and whether to register an address. */
function clientStepTextKey(google: boolean, fixedPort: number | undefined): string {
  if (!google) return "stepClientGeneric";
  return fixedPort ? "stepClientGoogleFixed" : "stepClientGoogle";
}

function ClientFields({
  clientId,
  busy,
  onClientId,
  onClientSecret,
  onSubmit,
}: Pick<ConnectorSetupProps, "clientId" | "busy" | "onClientId" | "onClientSecret" | "onSubmit">) {
  const { t } = useTranslation();
  return (
    <View style={styles.fields}>
      <Field label={tx(t, "clientId")}>
        <FormTextInput
          size="sm"
          initialValue={clientId}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="off"
          secureTextEntry={false}
          accessibilityLabel={tx(t, "clientId")}
          onChangeText={onClientId}
          onSubmitEditing={onSubmit}
          returnKeyType="done"
          editable={!busy}
        />
      </Field>
      <Field label={tx(t, "clientSecret")} hint={tx(t, "clientSecretHint")}>
        <FormTextInput
          size="sm"
          initialValue=""
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="off"
          secureTextEntry
          accessibilityLabel={tx(t, "clientSecret")}
          onChangeText={onClientSecret}
          onSubmitEditing={onSubmit}
          returnKeyType="done"
          editable={!busy}
        />
      </Field>
    </View>
  );
}

function StepContent({
  step,
  props,
}: {
  step: ConnectorStep;
  props: ConnectorSetupProps;
}): ReactNode {
  const { t } = useTranslation();
  const { definition, computerName, busy, onKey, onSubmit } = props;
  const name = definition.name;
  const keyHost = connectorKeyHintHost(definition);
  switch (step.id) {
    case "vendor":
      return (
        <>
          <Text style={styles.body}>
            {tx(t, definition.availability === "preview" ? "preview" : "appRegistration", { name })}
          </Text>
          <LinkButton label={tx(t, "docs")} url={definition.docsUrl} testID="connector-guide" />
        </>
      );
    case "client": {
      const consoleUrl = connectorClientConsoleUrl(definition);
      const google = isGoogleConnector(definition);
      const fixedPort = props.oauthOptions ? props.fixedPort : undefined;
      // A Google Desktop app client needs no registered address; with a fixed port a Web
      // application client does, so the exact address is shown then.
      const showAddress = !google || fixedPort !== undefined;
      return (
        <>
          <Text style={styles.body}>{tx(t, clientStepTextKey(google, fixedPort))}</Text>
          {showAddress ? (
            <>
              <CopyableValue
                label={tx(t, "redirectLabel")}
                value={connectorRedirectAddress(fixedPort)}
              />
              <Text style={styles.muted}>
                {fixedPort
                  ? tx(t, "redirectFixedNote", { computer: computerName })
                  : tx(t, "redirectNote")}
              </Text>
            </>
          ) : null}
          {props.oauthOptions ? (
            <PortField
              portText={props.portText}
              portInvalid={props.portInvalid}
              busy={busy}
              onPort={props.onPort}
              onSubmit={onSubmit}
            />
          ) : null}
          <LinkButton
            label={tx(t, "openConsole", {
              host: connectorLinkHost(consoleUrl),
            })}
            url={consoleUrl}
            testID="connector-console"
          />
        </>
      );
    }
    case "credentials":
      return props.keptClientId ? (
        <KeptClient
          clientId={props.keptClientId}
          busy={busy}
          onUseDifferentClient={props.onUseDifferentClient}
        />
      ) : (
        <ClientFields
          clientId={props.clientId}
          busy={busy}
          onClientId={props.onClientId}
          onClientSecret={props.onClientSecret}
          onSubmit={onSubmit}
        />
      );
    case "sign-in":
      return <Text style={styles.body}>{tx(t, "oauthOn", { computer: computerName })}</Text>;
    case "device":
      return <Text style={styles.body}>{tx(t, "deviceStepBody", { name })}</Text>;
    case "key-create":
      return (
        <>
          <Text style={styles.body}>{tx(t, "keyAt", { host: keyHost })}</Text>
          {definition.apiKey ? (
            <LinkButton
              label={tx(t, "openConsole", { host: keyHost })}
              url={definition.apiKey.hintUrl}
              testID="connector-key-link"
            />
          ) : null}
        </>
      );
    case "key-paste":
      return (
        <View style={styles.fields}>
          <Field label={tx(t, "keyLabel", { name })}>
            <FormTextInput
              size="sm"
              initialValue=""
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="off"
              secureTextEntry
              accessibilityLabel={tx(t, "keyLabel", { name })}
              onChangeText={onKey}
              onSubmitEditing={onSubmit}
              returnKeyType="done"
              editable={!busy}
              placeholder={tx(t, "keyLabel", { name })}
            />
          </Field>
          <Text style={styles.muted}>{tx(t, "keyHint")}</Text>
        </View>
      );
  }
}

const STEP_TITLE_KEYS: Record<ConnectorStep["id"], string> = {
  vendor: "stepVendorTitle",
  client: "stepClientTitle",
  credentials: "stepCredentialsTitle",
  "sign-in": "stepSignInTitle",
  device: "stepSignInTitle",
  "key-create": "stepKeyCreateTitle",
  "key-paste": "stepKeyPasteTitle",
};

/**
 * How the other way of connecting is reached. An app with a one-click sign-in shows that alone,
 * with the key behind a secondary button; otherwise both ways are offered side by side.
 */
function ModeChoice({
  definition,
  mode,
  modes,
  onMode,
  busy,
}: Pick<ConnectorSetupProps, "definition" | "mode" | "modes" | "onMode" | "busy">) {
  const { t } = useTranslation();
  const options = useMemo<SegmentedControlOption<ConnectorAuthMode>[]>(
    () => [
      {
        value: "oauth2",
        label: tx(t, "modeOauth"),
        testID: "connector-mode-oauth",
      },
      { value: "device", label: tx(t, "modeOauth"), testID: "connector-mode-device" },
      { value: "key", label: tx(t, "modeKey"), testID: "connector-mode-key" },
    ],
    [t],
  );
  const available = useMemo(
    () => options.filter((option) => modes.includes(option.value)),
    [modes, options],
  );
  const other: ConnectorAuthMode = modes.find((m) => m !== mode) ?? mode;
  const switchMode = useCallback(() => onMode(other), [onMode, other]);
  if (modes.length < 2) return null;
  if (connectorSignInIsOneClick(definition)) {
    return (
      <View style={styles.linkRow}>
        <Button
          size="sm"
          variant="ghost"
          onPress={switchMode}
          disabled={busy}
          testID={other === "key" ? "connector-mode-key" : "connector-mode-oauth"}
        >
          {tx(t, other === "key" ? "modeKey" : "modeOauth")}
        </Button>
      </View>
    );
  }
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={tx(t, "modeLabel")}>
      <SegmentedControl
        options={available}
        value={mode}
        onValueChange={onMode}
        size="sm"
        fill
        testID="connector-mode"
      />
    </View>
  );
}

/**
 * The guided setup for one way of connecting: ordered steps, each with its vendor link or its
 * field. A plain sign-in is a single step and carries no numbers. Nothing here sends anything;
 * the main action in the sheet footer does.
 */
export function ConnectorSetup(props: ConnectorSetupProps) {
  const { t } = useTranslation();
  const { definition, mode, modes, onMode, busy } = props;
  const steps = useMemo(() => connectorSetupSteps(definition, mode), [definition, mode]);
  const oneClick = connectorSignInIsOneClick(definition);
  const choice = (
    <ModeChoice definition={definition} mode={mode} modes={modes} onMode={onMode} busy={busy} />
  );
  if (props.choiceOnly) return choice;
  return (
    <View style={styles.setup} testID="connector-setup">
      {oneClick ? null : choice}
      {steps.map((step, index) => (
        <Step
          key={step.id}
          index={index}
          total={steps.length}
          title={tx(t, STEP_TITLE_KEYS[step.id])}
        >
          <StepContent step={step} props={props} />
        </Step>
      ))}
      {oneClick ? choice : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  setup: { gap: theme.spacing[4] },
  step: {
    flexDirection: "row",
    gap: theme.spacing[3],
    alignItems: "flex-start",
  },
  stepNumber: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: theme.colors.surface2,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
  },
  stepNumberText: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  stepBody: { flex: 1, minWidth: 0, gap: theme.spacing[2] },
  stepTitle: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  body: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    lineHeight: 20,
  },
  muted: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    lineHeight: 18,
  },
  mono: {
    color: theme.colors.foreground,
    fontFamily: theme.fontFamily.mono,
    fontSize: theme.fontSize.sm,
  },
  linkRow: { alignItems: "flex-start" },
  copyRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[3],
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.md,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  copyText: { flex: 1, minWidth: 0, gap: theme.spacing[1] },
  fields: { gap: theme.spacing[3] },
}));
