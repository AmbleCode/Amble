import type { ElevatedHostMessage } from "@getpaseo/protocol/desktop-elevated-channel";
import { parseElevatedHostMessage } from "@getpaseo/protocol/desktop-elevated-channel";
import type { ElevatedScreenPicture } from "@getpaseo/protocol/desktop-elevated-screen";
import type { StreamInputEvent } from "@getpaseo/protocol/remote-desktop";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import React, { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { Button } from "@/components/ui/button";
import type { ElevatedInputStatus } from "../remote-app/elevated-input-controller";
import { createPhoneElevatedKeys } from "../remote-app/elevated-phone-keys";
import { encodeNativePeerElevated } from "../remote-app/native-peer";
import { createDesktopViewerElevated, type DesktopViewerElevated } from "./elevated-viewer";
import { useLockScreen } from "./use-lock-screen";

/**
 * The phone viewer's Windows lock screen. The page holds the direct channel, so
 * sealed messages pass through it; keys, and everything inside the messages,
 * stay on this side. A phone only uses the service for the lock screen: its
 * ordinary input never goes through here.
 */
export function useNativeLockScreen(input: {
  client: Pick<DaemonClient, "getDesktopStatus"> | null | undefined;
  serverId: string;
  /** A controlling view of a Windows computer that is on screen and connected. */
  enabled: boolean;
  live: boolean;
  /** Hands one message to the page's direct channel; false when it cannot. */
  inject(sessionId: string, script: string): boolean;
  /** True only for one display (the whole virtual screen). */
  screensRef: RefObject<readonly unknown[]>;
}) {
  const { client, serverId, enabled, live, screensRef } = input;
  const lockScreen = useLockScreen({ client, enabled });
  const lockMode = enabled && lockScreen.covered;
  const lockModeRef = useRef(lockMode);
  const injectRef = useRef(input.inject);
  injectRef.current = input.inject;
  const serviceRef = useRef(lockScreen.serviceReported);
  serviceRef.current = lockScreen.serviceReported;
  const elevatedRef = useRef<DesktopViewerElevated | null>(null);
  const receiveRef = useRef<((message: ElevatedHostMessage) => void) | null>(null);
  const [status, setStatus] = useState<ElevatedInputStatus | null>(null);
  const [picture, setPicture] = useState<ElevatedScreenPicture | null>(null);

  const close = useCallback(() => {
    elevatedRef.current?.dispose();
    elevatedRef.current = null;
    receiveRef.current = null;
    setStatus(null);
    setPicture(null);
  }, []);
  const open = useCallback(
    (sessionId: string, directInput: boolean) => {
      close();
      const elevated = createDesktopViewerElevated({
        keys: createPhoneElevatedKeys(),
        directInput,
        computerId: serverId,
        peer: {
          sendElevated: (text) => injectRef.current(sessionId, encodeNativePeerElevated(text)),
          setElevatedHandler: (handler) => {
            receiveRef.current = handler;
          },
        },
        pointerCoversScreen: () => screensRef.current?.length === 1,
        // What the lock screen took may be a password: it is never sent another way.
        redeliver: () => {},
        onScreen: setPicture,
        onServiceLock: (unlocked) => serviceRef.current(unlocked),
      });
      elevatedRef.current = elevated;
      elevated?.onChange(setStatus);
      elevated?.setLocked(lockModeRef.current);
    },
    [close, serverId, screensRef],
  );
  useEffect(() => close, [close]);
  useEffect(() => {
    lockModeRef.current = lockMode;
    elevatedRef.current?.setLocked(lockMode);
  }, [lockMode, live]);
  useEffect(() => {
    if (live && enabled) void elevatedRef.current?.probe();
  }, [live, enabled]);

  return {
    lockMode,
    lockModeRef,
    picture,
    status,
    canReturn: lockScreen.canReturn,
    returnToScreen: lockScreen.returnToScreen,
    open,
    close,
    receive: useCallback((data: string) => {
      const message = parseElevatedHostMessage(data);
      if (message) receiveRef.current?.(message);
    }, []),
    send: useCallback((event: StreamInputEvent, madeOn: number | undefined) => {
      elevatedRef.current?.take(event, madeOn);
    }, []),
    requestAccess: useCallback(() => elevatedRef.current?.requestAccess(), []),
    confirm: useCallback(() => void elevatedRef.current?.confirmEnrollment(), []),
    cancel: useCallback(() => elevatedRef.current?.cancelEnrollment(), []),
  };
}

/** The code to compare with the computer's, and the wait for its approval. */
export function NativeElevatedPrompt({
  status,
  onConfirm,
  onCancel,
  textStyle,
}: {
  status: ElevatedInputStatus | null;
  onConfirm(): void;
  onCancel(): void;
  textStyle: React.ComponentProps<typeof Text>["style"];
}) {
  const { t } = useTranslation();
  if (status?.phase === "waiting")
    return (
      <Text style={textStyle} accessibilityLiveRegion="polite">
        {t("elevatedInput.enrollWaiting")}
      </Text>
    );
  if (status?.phase !== "enrolling" || !status.code) return null;
  return (
    <View testID="elevated-enrollment-prompt" accessibilityLiveRegion="polite">
      <Text style={textStyle}>{t("elevatedInput.enrollTitle")}</Text>
      <Text style={textStyle} testID="elevated-enrollment-code">
        {t("elevatedInput.enrollCode", { code: status.code })}
      </Text>
      <Text style={textStyle}>{t("elevatedInput.enrollBody")}</Text>
      <View style={ROW}>
        <Button onPress={onConfirm}>{t("elevatedInput.enrollConfirm")}</Button>
        <Button variant="secondary" onPress={onCancel}>
          {t("elevatedInput.enrollCancel")}
        </Button>
      </View>
    </View>
  );
}

const ROW = { flexDirection: "row", justifyContent: "center", gap: 8 } as const;
