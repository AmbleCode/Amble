import { useCallback, useState } from "react";
import { Text, View } from "react-native";
import { randomUUID } from "expo-crypto";
import type { CloudComputer } from "@getpaseo/protocol/cloud-workspaces";
import { Button } from "@/components/ui/button";
import { settingsStyles } from "@/styles/settings";
import { confirmDialog } from "@/utils/confirm-dialog";
import { cloudErrorCode } from "./errors";
import type { CloudWorkspacesClient } from "./client";

interface Snapshot {
  id: string;
  status: string;
  createdAt?: string;
  restorable: boolean;
}

/** The restored computer keeps the source's project, region and size; the source is never changed (ADR-0155). */
export function restoreCreateInput(source: CloudComputer, snapshotId: string) {
  return {
    name: `${source.name} (restored)`.slice(0, 120),
    projectId: source.projectId,
    region: source.region,
    sizeId: source.sizeId,
    storageGiB: source.storageGiB,
    restoreFrom: { computerId: source.id, snapshotId },
    acknowledgeCloudExecution: true as const,
  };
}

function SnapshotRow({
  snapshot,
  busy,
  onRestore,
}: {
  snapshot: Snapshot;
  busy: boolean;
  onRestore(snapshot: Snapshot): Promise<void>;
}) {
  const press = useCallback(() => void onRestore(snapshot), [onRestore, snapshot]);
  return (
    <View>
      <Text style={settingsStyles.rowHint}>
        {snapshot.createdAt ?? snapshot.id} · {snapshot.status}
      </Text>
      <Button size="sm" variant="secondary" disabled={busy || !snapshot.restorable} onPress={press}>
        {snapshot.restorable ? "Restore into new computer" : "Not ready to restore"}
      </Button>
    </View>
  );
}

export function CloudRestoreSection({
  client,
  computer,
  onChanged,
}: {
  client: CloudWorkspacesClient | null;
  computer: CloudComputer;
  onChanged?(): void;
}) {
  const [snapshots, setSnapshots] = useState<Snapshot[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (!client) return;
    setBusy(true);
    setError(null);
    try {
      setSnapshots((await client.request({ action: "snapshots", id: computer.id })).snapshots);
    } catch (caught) {
      setError(cloudErrorCode(caught));
    } finally {
      setBusy(false);
    }
  }, [client, computer.id]);
  const restore = useCallback(
    async (snapshot: Snapshot) => {
      if (!client) return;
      const confirmed = await confirmDialog({
        title: `Restore ${computer.name} into a new computer?`,
        message:
          "Creates a new cloud computer from this snapshot. The original is not changed. The new computer's storage is billed like any other, and the snapshot is crash-consistent: unsaved work at that moment may be missing.",
        confirmLabel: "Create restored computer",
        cancelLabel: "Cancel",
      });
      if (!confirmed) return;
      setBusy(true);
      setError(null);
      try {
        await client.request({
          action: "create",
          requestId: randomUUID(),
          input: restoreCreateInput(computer, snapshot.id),
        });
        onChanged?.();
      } catch (caught) {
        setError(cloudErrorCode(caught));
      } finally {
        setBusy(false);
      }
    },
    [client, computer, onChanged],
  );
  if (!client || computer.status === "deleted") return null;
  return (
    <View testID={`cloud-restore-${computer.id}`}>
      <Button size="sm" variant="secondary" disabled={busy} onPress={load}>
        {snapshots ? "Refresh snapshots" : "Restore from a snapshot"}
      </Button>
      {snapshots?.length === 0 ? (
        <Text style={settingsStyles.rowHint}>No snapshots yet.</Text>
      ) : null}
      {snapshots?.map((snapshot) => (
        <SnapshotRow key={snapshot.id} snapshot={snapshot} busy={busy} onRestore={restore} />
      ))}
      {error ? <Text style={settingsStyles.diagnosticCode}>{error}</Text> : null}
    </View>
  );
}
