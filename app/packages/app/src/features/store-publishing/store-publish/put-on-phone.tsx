import { useCallback, useEffect, useState, type ReactElement } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import type { PhoneAppOperation, PhoneAppState } from "@getpaseo/protocol/phone-app";
import type { WebProvider } from "@getpaseo/protocol/store-submission";
import { Button } from "@/components/ui/button";
import { FormTextInput } from "@/components/ui/form-field";
import { useHostRuntimeClient } from "@/runtime/host-runtime";
import { useSessionStore } from "@/stores/session-store";
import { PairingLinkQr } from "@/features/pairing/pair-device/invitation-qr";
import { putOnPhoneText as text } from "@/i18n/resources/put-on-phone";

type Run = (operation: PhoneAppOperation) => Promise<boolean>;

function ScanStep({
  state,
  publishedUrl,
  busy,
  run,
}: {
  state: PhoneAppState;
  publishedUrl: string | null;
  busy: boolean;
  run: Run;
}): ReactElement {
  const [address, setAddress] = useState(publishedUrl ?? state.address ?? "");
  useEffect(() => {
    if (publishedUrl) setAddress(publishedUrl);
  }, [publishedUrl]);
  const link = state.check === "open" ? (state.address ?? null) : null;
  const check = useCallback(
    () => void run({ action: "check_address", url: address }),
    [run, address],
  );
  return (
    <View style={styles.step}>
      <Text style={styles.title}>{text.scan}</Text>
      <FormTextInput
        key={publishedUrl ?? "manual"}
        initialValue={publishedUrl ?? state.address ?? ""}
        onChangeText={setAddress}
        placeholder={text.address}
        accessibilityLabel={text.address}
        autoCapitalize="none"
        testID="put-on-phone-address"
      />
      <Button variant="secondary" onPress={check} disabled={busy || !address.trim()}>
        {text.check}
      </Button>
      {link ? (
        <>
          <PairingLinkQr
            link={link}
            testID="put-on-phone-qr"
            caption={text.scanHint}
            accessibilityLabel={text.scanHint}
          />
          <Text style={styles.hint}>{text.iphone}</Text>
          <Text style={styles.hint}>{text.android}</Text>
        </>
      ) : null}
    </View>
  );
}

function PhoneRow({
  id,
  label,
  busy,
  run,
}: {
  id: string;
  label: string;
  busy: boolean;
  run: Run;
}): ReactElement {
  const remove = useCallback(() => void run({ action: "remove_phone", id }), [run, id]);
  return (
    <View style={styles.row}>
      <Text style={styles.rowText}>{label}</Text>
      <Button variant="secondary" size="sm" onPress={remove} disabled={busy}>
        {text.remove}
      </Button>
    </View>
  );
}

function NotifyStep({
  state,
  busy,
  run,
}: {
  state: PhoneAppState;
  busy: boolean;
  run: Run;
}): ReactElement {
  const [code, setCode] = useState("");
  const [added, setAdded] = useState(0);
  const [label, setLabel] = useState("");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const add = useCallback(async () => {
    if (!(await run({ action: "add_phone", code, label }))) return;
    setCode("");
    setAdded((count) => count + 1);
  }, [run, code, label]);
  const send = useCallback(
    () => void run({ action: "send", title: title.trim(), body }),
    [run, title, body],
  );
  return (
    <View style={styles.step}>
      <Text style={styles.title}>{text.notify}</Text>
      <Text style={styles.hint}>{text.notifyHint}</Text>
      <FormTextInput
        key={added}
        initialValue=""
        onChangeText={setCode}
        placeholder={text.code}
        accessibilityLabel={text.code}
        autoCapitalize="none"
        testID="put-on-phone-code"
      />
      <FormTextInput
        initialValue={label}
        onChangeText={setLabel}
        placeholder={text.phoneName}
        accessibilityLabel={text.phoneName}
      />
      <Button variant="secondary" onPress={add} disabled={busy || !code.trim()}>
        {text.addPhone}
      </Button>
      {state.phones.map((phone) => (
        <PhoneRow key={phone.id} id={phone.id} label={phone.label} busy={busy} run={run} />
      ))}
      {state.phones.length ? (
        <>
          <FormTextInput
            initialValue={title}
            onChangeText={setTitle}
            placeholder={text.messageTitle}
            accessibilityLabel={text.messageTitle}
          />
          <FormTextInput
            initialValue={body}
            onChangeText={setBody}
            placeholder={text.messageBody}
            accessibilityLabel={text.messageBody}
          />
          <Button onPress={send} disabled={busy || !title.trim()}>
            {text.send}
          </Button>
        </>
      ) : null}
    </View>
  );
}

/** The card above the web hosts. Publishing itself stays with the host's own review below. */
export function PutOnPhoneCard({
  serverId,
  cwd,
  provider,
  publishedUrl,
  onStart,
}: {
  serverId: string;
  cwd: string;
  provider: WebProvider;
  publishedUrl: string | null;
  onStart: () => void;
}): ReactElement {
  const client = useHostRuntimeClient(serverId);
  const supported = useSessionStore(
    (store) => store.sessions[serverId]?.serverInfo?.features?.storePublishPhoneApp === true,
  );
  const [state, setState] = useState<PhoneAppState | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const run = useCallback<Run>(
    async (operation) => {
      if (!client) return false;
      setBusy(true);
      setMessage("");
      try {
        // COMPAT(storePublishPhoneApp): the card is offered only to computers that support it.
        const response = await client.runPhoneApp({ cwd, operation });
        setMessage(response.message);
        if (response.state) setState(response.state);
        return response.ok;
      } catch {
        setMessage(text.failed);
        return false;
      } finally {
        setBusy(false);
      }
    },
    [client, cwd],
  );
  const inspect = useCallback(() => void run({ action: "inspect" }), [run]);
  const start = useCallback(() => {
    onStart();
    inspect();
  }, [onStart, inspect]);
  const planId = state?.planId;
  const apply = useCallback(() => {
    if (planId) void run({ action: "apply", planId, confirm: true });
  }, [run, planId]);

  return (
    <View style={styles.card} testID="put-on-phone">
      <Text accessibilityRole="header" style={styles.title}>
        {text.title}
      </Text>
      <Text style={styles.hint}>{supported ? text.intro : text.updateHost}</Text>
      {supported && !state ? (
        <Button onPress={start} disabled={busy || !client} testID="put-on-phone-open">
          {text.open}
        </Button>
      ) : null}
      {state && !state.ready ? (
        <View style={styles.step}>
          <Text style={styles.title}>{text.prepare}</Text>
          {state.problem ? (
            <Text style={styles.hint}>{state.problem}</Text>
          ) : (
            <>
              <Text style={styles.hint}>{text.prepareHint}</Text>
              {state.changes.map((change) => (
                <Text key={change} style={styles.hint}>
                  {`• ${change}`}
                </Text>
              ))}
              <Button onPress={apply} disabled={busy} testID="put-on-phone-apply">
                {text.confirm}
              </Button>
            </>
          )}
          <Button variant="secondary" onPress={inspect} disabled={busy}>
            {text.checkAgain}
          </Button>
        </View>
      ) : null}
      {state?.ready ? <Text style={styles.hint}>{text.prepared}</Text> : null}
      {state ? (
        <View style={styles.step}>
          <Text style={styles.title}>{text.publish}</Text>
          <Text style={styles.hint}>{text.publishHint}</Text>
          <Text style={styles.hint}>{text.cost[provider]}</Text>
        </View>
      ) : null}
      {state ? (
        <ScanStep state={state} publishedUrl={publishedUrl} busy={busy} run={run} />
      ) : null}
      {state?.ready ? <NotifyStep state={state} busy={busy} run={run} /> : null}
      {busy ? <Text style={styles.hint}>{text.working}</Text> : null}
      {message ? (
        <Text style={styles.hint} accessibilityLiveRegion="polite" testID="put-on-phone-message">
          {message}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  card: {
    gap: theme.spacing[3],
    padding: theme.spacing[3],
    borderRadius: theme.borderRadius.xl,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface1,
  },
  step: { gap: theme.spacing[2] },
  row: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  rowText: { flex: 1, fontSize: theme.fontSize.sm, color: theme.colors.foreground },
  title: { fontSize: theme.fontSize.base, color: theme.colors.foreground },
  hint: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.foregroundMuted,
    lineHeight: theme.fontSize.sm * 1.5,
  },
}));
