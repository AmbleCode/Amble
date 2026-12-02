import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Text, View } from "react-native";
import { StyleSheet } from "react-native-unistyles";
import { Button } from "@/components/ui/button";
import { saveFileToDevice } from "@/features/file-previews/device-file-save";
import type { ArchiveText } from "./strings";

export function SaveMember({
  bytes,
  path,
  isActive,
  text,
}: {
  bytes?: Uint8Array;
  path: string;
  isActive(): boolean;
  text: ArchiveText;
}) {
  const requestValue = useMemo(() => ({ bytes, path, isActive }), [bytes, path, isActive]);
  const live = useRef(requestValue);
  live.current = requestValue;
  const lifetime = useRef<object | null>(null);
  useEffect(() => {
    const owner = {};
    lifetime.current = owner;
    return () => {
      if (lifetime.current === owner) lifetime.current = null;
    };
  }, []);
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState("");
  const saving = useRef(false);
  useEffect(() => {
    saving.current = false;
    setPending(false);
    setStatus("");
  }, [requestValue]);
  const save = useCallback(async () => {
    const request = live.current;
    if (!request.bytes || saving.current) return;
    const owner = lifetime.current;
    const active = () =>
      owner !== null &&
      lifetime.current === owner &&
      request === live.current &&
      request.isActive();
    saving.current = true;
    setPending(true);
    setStatus("");
    try {
      const result = await saveFileToDevice(request.bytes, request.path, {
        isActive: active,
        maximumBytes: 16 * 1024 * 1024,
      });
      if (active() && result)
        setStatus(
          text(result === "browser" ? "archive.save.downloadStarted" : "archive.save.shareOpened"),
        );
    } catch {
      if (active()) setStatus(text("archive.save.failed"));
    } finally {
      if (active()) {
        saving.current = false;
        setPending(false);
      }
    }
  }, [text]);
  return (
    <View>
      <Button size="sm" variant="ghost" disabled={!bytes || pending} onPress={save}>
        {text(pending ? "archive.save.pending" : "archive.save.action")}
      </Button>
      {status ? (
        <Text accessibilityLiveRegion="polite" style={styles.status}>
          {status}
        </Text>
      ) : null}
    </View>
  );
}
const styles = StyleSheet.create((theme) => ({
  status: { color: theme.colors.foregroundMuted, fontSize: theme.fontSize.sm },
}));
