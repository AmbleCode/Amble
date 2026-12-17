import { createElement, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import {
  useRpc,
  useSettings,
  useSubscription,
  type PluginWorkspacePanelProps,
} from "@getpaseo/plugin/client";
import type { PluginTheme } from "@getpaseo/plugin";
import {
  ScrollView,
  SettingsAction,
  SettingsCard,
  SettingsSection,
  SettingsSwitch,
} from "@getpaseo/plugin/client/ui";
import {
  craftInstall,
  craftPanelCommand,
  craftPanelEvents,
  craftRemove,
  craftStatus,
  type CraftStatus,
  type PanelInputEvent,
} from "../shared/actions";
import { craftSettings } from "../shared/settings";

const styles = StyleSheet.create({
  fill: { flex: 1, minHeight: 0, minWidth: 0 },
  stack: { gap: 8, paddingBottom: 24 },
  intro: { opacity: 0.7, lineHeight: 20, paddingHorizontal: 4 },
  notice: { padding: 16, gap: 6 },
  noticeTitle: { fontSize: 15, fontWeight: "600" },
  noticeBody: { fontSize: 13, lineHeight: 19, opacity: 0.75 },
  surface: { flex: 1, minHeight: 0, minWidth: 0, overflow: "hidden" },
  canvas: { flex: 1, width: "100%", height: "100%", outlineStyle: "none" },
  overlay: {
    position: "absolute",
    top: 10,
    left: 10,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
  },
  overlayText: { fontSize: 12 },
  disclosure: { paddingVertical: 8, paddingHorizontal: 4 },
  disclosureText: { fontWeight: "600", fontSize: 13 },
});

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** A message card matching the host panel's look when the real interface cannot be shown here. */
function Notice({
  theme,
  title,
  body,
}: {
  theme: PluginTheme;
  title: string;
  body: string;
}) {
  return (
    <View style={styles.notice}>
      <Text style={[styles.noticeTitle, { color: theme.colors.foreground }]}>{title}</Text>
      <Text style={[styles.noticeBody, { color: theme.colors.foregroundMuted }]}>{body}</Text>
    </View>
  );
}

function Install({
  status,
  onChange,
  theme,
}: {
  status: CraftStatus | null;
  onChange: (s: CraftStatus) => void;
  theme: PluginTheme;
}) {
  const install = useRpc(craftInstall);
  const remove = useRpc(craftRemove);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const act = useCallback(
    async (call: () => Promise<CraftStatus>) => {
      setBusy(true);
      setError(null);
      try {
        onChange(await call());
      } catch (e) {
        setError(errorText(e));
      } finally {
        setBusy(false);
      }
    },
    [onChange],
  );
  const doInstall = useCallback(() => void act(() => install({})), [act, install]);
  const doRemove = useCallback(() => void act(() => remove({})), [act, remove]);
  let hint = "Checking this computer…";
  if (status) {
    if (!status.supported && !status.installed)
      hint = "Amble's Craft Anything build has no package for this computer.";
    else if (status.installed)
      hint = `Version ${status.version ?? status.expectedVersion} (${status.source === "add-on" ? "installed by this add-on" : "found on your PATH"})`;
    else
      hint = `Not installed. Installs version ${status.expectedVersion} after verifying its checksum.`;
  }
  return (
    <SettingsCard>
      <SettingsAction
        label="Craft Anything panel"
        hint={busy ? "Working…" : hint}
        error={error}
        actionLabel={status?.installed ? "Reinstall" : "Download and install"}
        disabled={busy || !status || !status.supported}
        onPress={doInstall}
      />
      {status?.source === "add-on" ? (
        <SettingsAction
          label="Remove downloaded copy"
          actionLabel="Remove"
          disabled={busy}
          onPress={doRemove}
        />
      ) : null}
    </SettingsCard>
  );
}

function Options() {
  const settings = useSettings(craftSettings);
  if (settings.status !== "ready") return null;
  const { values, revision } = settings;
  const save = (patch: Partial<typeof values>) =>
    void settings.save({ ...values, ...patch }, revision);
  return (
    <SettingsCard>
      <SettingsSwitch
        label="Offer tools to every agent on this computer"
        hint="Otherwise every workspace agent that can see the add-on's tools can still call them."
        value={values.allAgents}
        disabled={settings.saving}
        onValueChange={(allAgents) => save({ allAgents })}
      />
    </SettingsCard>
  );
}

function useHostScale(): number {
  if (typeof window === "undefined") return 1;
  return Math.min(3, Math.max(0.5, window.devicePixelRatio || 1));
}

/** The real stripped Craft Anything egui workbench rendered by the native panel process. */
function Surface({
  workspaceId,
  theme,
  platform,
}: {
  workspaceId: string;
  theme: PluginTheme;
  platform: "ios" | "android" | "web";
}) {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const host = useRef<HTMLDivElement | null>(null);
  const command = useRpc(craftPanelCommand);
  const size = useRef({ width: 0, height: 0, scale: useHostScale() });
  const [focused, setFocused] = useState(false);
  const [message, setMessage] = useState<string | null>("Starting Craft Anything…");
  const commandRef = useRef(command);
  commandRef.current = command;
  const send = useCallback((event: PanelInputEvent) => {
    void commandRef.current({ workspaceId, event }).catch((error) => {
      setMessage(errorText(error));
    });
  }, [workspaceId]);

  // Size the remote egui viewport to the panel's CSS size at device pixel ratio.
  useEffect(() => {
    const element = host.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const resize = () => {
      const rect = element.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) return;
      const scale = useHostScale();
      size.current = { width: rect.width, height: rect.height, scale };
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        send({
          kind: "resize",
          width: Math.round(rect.width * scale),
          height: Math.round(rect.height * scale),
          scale,
        });
      }, 60);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    resize();
    return () => {
      observer.disconnect();
      if (timer) clearTimeout(timer);
    };
  }, [send]);

  // DOM pointer/keyboard/wheel events become egui events in the host-side panel process.
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const position = (event: { clientX: number; clientY: number }) => {
      const rect = element.getBoundingClientRect();
      const { scale } = size.current;
      return { x: (event.clientX - rect.left) * scale, y: (event.clientY - rect.top) * scale };
    };
    const onPointerDown = (event: PointerEvent) => {
      event.preventDefault();
      element.focus();
      const { x, y } = position(event);
      send({
        kind: "pointerDown",
        x,
        y,
        button: event.button === 2 ? "secondary" : event.button === 1 ? "middle" : "primary",
      });
    };
    const onPointerUp = (event: PointerEvent) => {
      event.preventDefault();
      const { x, y } = position(event);
      send({
        kind: "pointerUp",
        x,
        y,
        button: event.button === 2 ? "secondary" : event.button === 1 ? "middle" : "primary",
      });
    };
    const onPointerMove = (event: PointerEvent) => {
      const { x, y } = position(event);
      send({ kind: "pointerMove", x, y });
    };
    const onPointerLeave = () => send({ kind: "pointerLeave" });
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const { x, y } = position(event);
      send({ kind: "wheel", x, y, dx: event.deltaX, dy: event.deltaY });
    };
    const onKey = (event: KeyboardEvent, down: boolean) => {
      if (event.key === "Tab") event.preventDefault();
      const modifiers = {
        ctrl: event.ctrlKey,
        alt: event.altKey,
        shift: event.shiftKey,
        meta: event.metaKey,
      };
      if (event.key.length === 1 && !event.ctrlKey && !event.altKey && !event.metaKey) {
        if (down) send({ kind: "text", text: event.key });
      } else {
        send({ kind: down ? "keyDown" : "keyUp", key: event.key, ...modifiers });
      }
    };
    const onKeyDown = (event: KeyboardEvent) => onKey(event, true);
    const onKeyUp = (event: KeyboardEvent) => onKey(event, false);
    const onContextMenu = (event: MouseEvent) => event.preventDefault();
    element.addEventListener("pointerdown", onPointerDown);
    element.addEventListener("pointerup", onPointerUp);
    element.addEventListener("pointermove", onPointerMove);
    element.addEventListener("pointerleave", onPointerLeave);
    element.addEventListener("wheel", onWheel, { passive: false });
    element.addEventListener("keydown", onKeyDown);
    element.addEventListener("keyup", onKeyUp);
    element.addEventListener("contextmenu", onContextMenu);
    return () => {
      element.removeEventListener("pointerdown", onPointerDown);
      element.removeEventListener("pointerup", onPointerUp);
      element.removeEventListener("pointermove", onPointerMove);
      element.removeEventListener("pointerleave", onPointerLeave);
      element.removeEventListener("wheel", onWheel);
      element.removeEventListener("keydown", onKeyDown);
      element.removeEventListener("keyup", onKeyUp);
      element.removeEventListener("contextmenu", onContextMenu);
    };
  }, [send]);

  const drawFrame = useCallback((frame: { png: string; width: number; height: number }) => {
    void (async () => {
      const canvasElement = canvas.current;
      if (!canvasElement) return;
      const binary = atob(frame.png);
      const bytes = new Uint8Array(binary.length);
      for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
      const blob = new Blob([bytes], { type: "image/png" });
      const context = canvasElement.getContext("2d");
      if (!context) return;
      const createBitmap = (
        globalThis as unknown as {
          createImageBitmap?: (blob: Blob) => Promise<{ close(): void }>;
        }
      ).createImageBitmap;
      if (canvasElement.width !== frame.width) canvasElement.width = frame.width;
      if (canvasElement.height !== frame.height) canvasElement.height = frame.height;
      if (createBitmap) {
        const bitmap = await createBitmap(blob);
        context.drawImage(bitmap as unknown as CanvasImageSource, 0, 0);
        bitmap.close();
      } else {
        const url = URL.createObjectURL(blob);
        const image = new Image();
        image.onload = () => {
          context.drawImage(image, 0, 0);
          URL.revokeObjectURL(url);
        };
        image.src = url;
      }
      setMessage(null);
    })().catch((error) => setMessage(errorText(error)));
  }, []);

  const subscription = useSubscription(
    craftPanelEvents,
    useMemo(() => ({ workspaceId }), [workspaceId]),
    drawFrame,
  );

  useEffect(() => {
    if (subscription.status === "error") setMessage(errorText(subscription.error));
    else if (subscription.status === "closed") setMessage("The Craft Anything panel stopped.");
  }, [subscription]);

  if (platform !== "web" || Platform.OS !== "web") {
    return (
      <Notice
        theme={theme}
        title="Craft Anything runs in Amble desktop or a browser"
        body="The native workbench panel is not available in this mobile app yet. Use your workspace agent's Craft Anything tools or open this workspace on a computer."
      />
    );
  }

  return (
    <View style={styles.surface}>
      <View ref={host as never} style={styles.fill}>
        {createElement("canvas", {
          ref: canvas,
          tabIndex: 0,
          "aria-label": "Amble Craft Anything workbench. Use Tab to focus and arrow keys to move.",
          style: {
            width: "100%",
            height: "100%",
            display: "block",
            outline: "none",
            backgroundColor: theme.colors.surface0,
          },
          onFocus: () => setFocused(true),
          onBlur: () => setFocused(false),
        })}
      </View>
      {message ? (
        <View
          pointerEvents="none"
          style={[styles.overlay, { backgroundColor: theme.colors.surface2 }]}
        >
          <Text style={[styles.overlayText, { color: theme.colors.foregroundMuted }]}>
            {message}
          </Text>
        </View>
      ) : null}
      {!focused && !message ? (
        <View
          pointerEvents="none"
          style={[styles.overlay, { backgroundColor: theme.colors.surface2 }]}
        >
          <Text style={[styles.overlayText, { color: theme.colors.foregroundMuted }]}>
            Click the workbench to type or use shortcuts.
          </Text>
        </View>
      ) : null}
    </View>
  );
}

function LegacyStatus({
  workspaceId,
  status,
  theme,
}: {
  workspaceId: string;
  status: CraftStatus | null;
  theme: PluginTheme;
}) {
  return (
    <ScrollView>
      <View style={styles.stack}>
        <Text style={[styles.intro, { color: theme.colors.foregroundMuted }]}>
          Study how a website, app or game works with real inspection tools. Your Amble workspace
          agent drives the same project through its Craft Anything tools. Use it only on software you
          own or may examine.
        </Text>
        <SettingsSection title="Panel">
          <Install status={status} onChange={() => {}} theme={theme} />
        </SettingsSection>
        <SettingsSection title="Options">
          <Options />
        </SettingsSection>
        <Text style={[styles.intro, { color: theme.colors.foregroundMuted }]}>
          Workspace {workspaceId} keeps its project in craft-anything.cany beside its files.
        </Text>
      </View>
    </ScrollView>
  );
}

export function CraftPanel({ workspaceId, theme, layout }: PluginWorkspacePanelProps) {
  const read = useRpc(craftStatus);
  const [status, setStatus] = useState<CraftStatus | null>(null);
  const [showSetup, setShowSetup] = useState(false);
  const refresh = useCallback(async () => {
    try {
      setStatus(await read({}));
    } catch {
      // leave the checking state
    }
  }, [read]);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  const toggleSetup = useCallback(() => setShowSetup((value) => !value), []);
  const installed = Boolean(status?.installed);
  return (
    <View style={styles.fill}>
      {installed ? (
        <Surface workspaceId={workspaceId} theme={theme} platform={layout.platform} />
      ) : (
        <LegacyStatus workspaceId={workspaceId} status={status} theme={theme} />
      )}
      {installed ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={showSetup ? "Hide Craft Anything setup" : "Show Craft Anything setup"}
          aria-expanded={showSetup}
          onPress={toggleSetup}
          style={[styles.disclosure, { backgroundColor: theme.colors.surface1 }]}
        >
          <Text style={[styles.disclosureText, { color: theme.colors.foreground }]}>
            {showSetup ? "Hide panel setup" : "Panel setup"}
          </Text>
        </Pressable>
      ) : null}
      {installed && showSetup ? (
        <ScrollView style={{ maxHeight: 260 }}>
          <View style={styles.stack}>
            <SettingsSection title="Craft Anything panel">
              <Install status={status} onChange={setStatus} theme={theme} />
            </SettingsSection>
            <SettingsSection title="Options">
              <Options />
            </SettingsSection>
          </View>
        </ScrollView>
      ) : null}
    </View>
  );
}
