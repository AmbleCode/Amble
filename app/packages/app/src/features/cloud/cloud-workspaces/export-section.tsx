import { useCallback, useEffect, useState } from "react";
import { Text, View } from "react-native";
import { randomUUID } from "expo-crypto";
import type { CloudComputer, CloudExportStatus } from "@getpaseo/protocol/cloud-workspaces";
import { Button } from "@/components/ui/button";
import { settingsStyles } from "@/styles/settings";
import { openExternalUrl } from "@/utils/open-external-url";
import { cloudErrorCode } from "./errors";
import type { CloudWorkspacesClient } from "./client";

const POLL_MS = 3000;
const IN_PROGRESS: ReadonlySet<string> = new Set([
  "preparing",
  "ready",
  "downloading",
  "finishing",
]);

const date = (value: string) =>
  new Date(value).toLocaleDateString(undefined, { dateStyle: "long" });

/** What the card says, or null when there is nothing about a download to show. */
export function cloudExportText(status: CloudExportStatus): string | null {
  switch (status.state) {
    case "preparing":
      return "Preparing your files. This can take a few minutes.";
    case "ready":
      return "Your files are ready. The download opens in your browser.";
    case "downloading":
      return "Your browser is downloading the files. Keep it open until it finishes.";
    case "finishing":
      return "Closing the download...";
  }
  if (status.reason === "limit_reached")
    return "The download limit for this computer has been reached. Contact support.";
  if (status.reason === "service_busy")
    return "Other downloads are running. Reopen this page in a few minutes.";
  if (!status.eligible) return null;
  if (status.state === "failed")
    return "The download did not finish, so the saved file is incomplete. Try again.";
  if (status.state === "done")
    return status.warnings
      ? `Download finished. ${status.warnings} items could not be read and are not in the file.`
      : "Download finished. Check that the file opens before the computer is deleted.";
  const until = status.deletionAt ? ` until ${date(status.deletionAt)}` : " while it is kept";
  return `Your plan has ended. You can download this computer's files without renewing${until}.`;
}

/**
 * Download of a stopped computer's files after the plan ended (ADR-0340). Renders nothing unless the
 * control service offers it, so an active plan and an older service look as before.
 */
export function CloudExportSection({
  client,
  computer,
  visible,
}: {
  client: CloudWorkspacesClient | null;
  computer: CloudComputer;
  visible: boolean;
}) {
  const [status, setStatus] = useState<CloudExportStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const stopped = computer.status === "stopped";
  const load = useCallback(async () => {
    if (!client) return;
    try {
      setStatus(await client.request({ action: "export-status", id: computer.id }));
    } catch {
      // Not offered, or not readable right now. The last known state stays.
    }
  }, [client, computer.id]);
  useEffect(() => {
    if (visible && stopped) void load();
  }, [visible, stopped, load]);
  const polling = !!status && IN_PROGRESS.has(status.state);
  useEffect(() => {
    if (!visible || !polling) return;
    const timer = setInterval(() => void load(), POLL_MS);
    return () => clearInterval(timer);
  }, [visible, polling, load]);
  const act = useCallback(
    async (action: "export" | "export-cancel") => {
      if (!client) return;
      setBusy(true);
      setError(null);
      try {
        setStatus(await client.request({ action, id: computer.id, requestId: randomUUID() }));
      } catch (caught) {
        setError(cloudErrorCode(caught));
      } finally {
        setBusy(false);
      }
    },
    [client, computer.id],
  );
  const begin = useCallback(() => void act("export"), [act]);
  const cancel = useCallback(() => void act("export-cancel"), [act]);
  const url = status?.downloadUrl;
  const save = useCallback(() => {
    if (url) void openExternalUrl(url);
  }, [url]);
  const text = status ? cloudExportText(status) : null;
  if (!client || !stopped || !status || !text) return null;
  return (
    <View testID={`cloud-export-${computer.id}`}>
      <Text style={settingsStyles.rowHint}>{text}</Text>
      {status.eligible ? (
        <Button size="sm" variant="secondary" disabled={busy} onPress={begin}>
          {status.state === "none" ? "Download files" : "Download again"}
        </Button>
      ) : null}
      {url ? (
        <Button size="sm" disabled={busy} onPress={save}>
          Save download
        </Button>
      ) : null}
      {polling && status.state !== "finishing" ? (
        <Button size="sm" variant="ghost" disabled={busy} onPress={cancel}>
          Cancel download
        </Button>
      ) : null}
      {error ? <Text style={settingsStyles.diagnosticCode}>{error}</Text> : null}
    </View>
  );
}
