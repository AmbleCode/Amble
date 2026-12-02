import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { useRetainedPanelActive } from "@/components/retained-panel";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { StatusBadge, type StatusBadgeVariant } from "@/components/ui/status-badge";
import { NativeStatusIcon } from "./native-status";
import type {
  NativeProjectSetup,
  NativeProjectPreparation,
  NativePreviewControlRequest,
  NativePreviewControlResponse,
} from "@getpaseo/protocol/native-preview-control";

type Result = NativePreviewControlResponse["payload"]["result"];
function PreparePlatformButton({
  platform,
  disabled,
  prepare,
}: {
  platform: "ios" | "android";
  disabled: boolean;
  prepare(platform: "ios" | "android"): Promise<void>;
}) {
  const onPress = useCallback(() => void prepare(platform), [prepare, platform]);
  const label = `Prepare ${platform === "ios" ? "iOS" : "Android"} project`;
  return (
    <Button accessibilityLabel={label} disabled={disabled} onPress={onPress}>
      {label}
    </Button>
  );
}
export function NativeProjectSetupPanel({
  project,
  request,
  recheck,
  disabled,
}: {
  project: NativeProjectSetup;
  request(action: NativePreviewControlRequest["action"]): Promise<Result | undefined>;
  recheck(): void;
  disabled: boolean;
}) {
  const visible = useRetainedPanelActive();
  const [state, setState] = useState<NativeProjectPreparation>();
  const [failed, setFailed] = useState(false);
  const [statusUnknown, setStatusUnknown] = useState(false);
  const active = useRef(true);
  const busyRef = useRef(false);
  const busy = state?.phase === "preparing";
  busyRef.current = busy;
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      if (busyRef.current) void request({ kind: "project-cancel" }).catch(() => undefined);
    };
  }, [request]);
  useEffect(() => {
    if (!busy || !visible) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const result = await request({ kind: "project-status" });
        if (cancelled || !active.current) return;
        if (!result?.ok || !result.projectPreparation) {
          setStatusUnknown(true);
          timer = setTimeout(() => void poll(), 1000);
          return;
        }
        setStatusUnknown(false);
        const next = result.projectPreparation;
        setState(next);
        if (next.phase === "completed") recheck();
        if (next.phase === "preparing") timer = setTimeout(() => void poll(), 1000);
      } catch {
        if (!cancelled && active.current) {
          setStatusUnknown(true);
          timer = setTimeout(() => void poll(), 1000);
        }
      }
    };
    timer = setTimeout(() => void poll(), 1000);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [busy, request, recheck, visible]);
  const prepare = useCallback(
    async (platform: "ios" | "android") => {
      if (busy || disabled) return;
      setFailed(false);
      setStatusUnknown(false);
      setState({ platform, phase: "preparing" });
      try {
        const result = await request({ kind: "project-prepare", platform });
        if (!active.current) return;
        if (!result) {
          setStatusUnknown(true);
          return;
        }
        if (!result.ok || !result.projectPreparation) {
          setFailed(true);
          setState(undefined);
          return;
        }
        setState(result.projectPreparation);
      } catch {
        if (active.current) {
          setStatusUnknown(true);
        }
      }
    },
    [busy, disabled, request],
  );
  const cancel = useCallback(async () => {
    try {
      const result = await request({ kind: "project-cancel" });
      if (!active.current) return;
      if (!result?.ok) setFailed(true);
      else setState(result.projectPreparation);
    } catch {
      if (active.current) setFailed(true);
    }
  }, [request]);
  const platformName = state?.platform === "ios" ? "iOS" : "Android";
  return (
    <View style={styles.section}>
      <Text style={styles.sectionLabel}>Expo native preview</Text>
      <View style={styles.card}>
        <View style={styles.body}>
          <Text style={styles.text}>Prepare the native project</Text>
          <Text style={styles.note}>
            Prepare a missing native project using this project’s Expo configuration and plugins.
            This creates the selected native folder and installs its dependencies.
          </Text>
          {project.platforms.map((item) => (
            <View key={item.platform} style={styles.platform}>
              <Text style={styles.platformLabel}>
                {item.platform === "ios" ? "iOS" : "Android"} native folder
              </Text>
              <StatusBadge
                label={FOLDER_BADGE[item.status].label}
                variant={FOLDER_BADGE[item.status].variant}
              />
            </View>
          ))}
          {!project.cliReady ? (
            <Text style={styles.note}>
              Install this project’s dependencies first, then refresh setup.
            </Text>
          ) : null}
          <View style={styles.actions}>
            {project.platforms
              .filter((item) => item.status === "missing")
              .map((item) => (
                <PreparePlatformButton
                  key={item.platform}
                  platform={item.platform}
                  disabled={disabled || busy || !project.cliReady}
                  prepare={prepare}
                />
              ))}
            {busy ? (
              <Button
                variant="outline"
                accessibilityLabel="Cancel native project setup"
                onPress={cancel}
              >
                Cancel setup
              </Button>
            ) : null}
          </View>
          {busy && !statusUnknown ? (
            <View style={styles.progress}>
              <NativeStatusIcon tone="busy" />
              <Text accessibilityLiveRegion="polite" style={styles.note}>
                Preparing {platformName} project...
              </Text>
            </View>
          ) : null}
          {state?.phase === "completed" ? (
            <View style={styles.progress}>
              <NativeStatusIcon tone="success" />
              <Text style={styles.note}>
                Native project prepared. Choose a simulator to try it.
              </Text>
            </View>
          ) : null}
        </View>
      </View>
      <ProjectSetupAlert statusUnknown={statusUnknown} failed={failed} state={state} />
      <Text style={styles.note}>
        Previews bundle the JavaScript. Restart the preview after JavaScript changes. Existing
        native folders stay under your control; iOS requires a Mac with Xcode.
      </Text>
    </View>
  );
}
const FOLDER_BADGE: Record<
  NativeProjectSetup["platforms"][number]["status"],
  { label: string; variant: StatusBadgeVariant }
> = {
  present: { label: "Present", variant: "success" },
  missing: { label: "Missing", variant: "warning" },
  unsupported: { label: "Not supported", variant: "muted" },
};

function ProjectSetupAlert({
  statusUnknown,
  failed,
  state,
}: {
  statusUnknown: boolean;
  failed: boolean;
  state: NativeProjectPreparation | undefined;
}) {
  const cancelled = state?.phase === "cancelled";
  return (
    <>
      {statusUnknown ? (
        <Alert
          variant="warning"
          title="Setup status unavailable"
          description="Setup status is unavailable. Reconnecting to check progress. You can still cancel setup."
        />
      ) : null}
      {failed || state?.phase === "failed" || cancelled ? (
        <Alert
          variant={cancelled ? "warning" : "error"}
          title={cancelled ? "Setup cancelled" : "Setup did not finish"}
          description={`${state?.code ?? "EXPO_SETUP_FAILED"} · Setup did not finish. Review the project’s dependencies and any partially generated native folder, then refresh. Existing native folders are preserved.`}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  section: { gap: theme.spacing[2] },
  sectionLabel: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
    marginLeft: theme.spacing[1],
  },
  card: {
    backgroundColor: theme.colors.surface1,
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  body: { gap: theme.spacing[3], padding: theme.spacing[4] },
  platform: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  platformLabel: { color: theme.colors.foreground, fontSize: theme.fontSize.base },
  progress: { flexDirection: "row", alignItems: "center", gap: theme.spacing[2] },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: theme.spacing[2] },
  text: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    fontWeight: theme.fontWeight.medium,
  },
  note: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm, flexShrink: 1 },
}));
