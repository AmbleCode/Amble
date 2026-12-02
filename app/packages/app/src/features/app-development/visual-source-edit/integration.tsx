import { isLoopbackEndpoint } from "@/types/host-connection";
import type { VisualChangeSet, VisualTarget } from "@/features/app-development/visual-controls";
import type { SourceEditModel } from "./model";
import { SourceEditSheet } from "./sheet";

export function isSupportedSourceHost(
  snapshot: {
    connectionStatus: string;
    activeConnection: { type: string; endpoint: string } | null;
  } | null,
): boolean {
  const connection = snapshot?.activeConnection;
  if (snapshot?.connectionStatus !== "online" || !connection) return false;
  if (connection.type === "directSocket" || connection.type === "directPipe") return true;
  return connection.type === "directTcp" && isLoopbackEndpoint(connection.endpoint);
}
export function isSourcePreviewPrivate(
  localHost: boolean,
  browser: { profilePartition?: string } | null,
): boolean {
  return !localHost || Boolean(browser?.profilePartition);
}
export function canReviewSource(input: {
  localHost: boolean;
  editingHost: boolean;
  cwd: string | null;
  client: unknown;
  element: VisualTarget | null;
  browser: { profilePartition?: string } | null;
}): boolean {
  return Boolean(
    input.localHost &&
    input.editingHost &&
    input.cwd &&
    input.client &&
    input.element?.kind === "element" &&
    !input.browser?.profilePartition,
  );
}
export function sourceApplyAction(
  supported: boolean,
  review: (changeSet: VisualChangeSet) => void,
  copy: (changeSet: VisualChangeSet) => void,
) {
  return supported
    ? { onApply: review, label: "Review source edit" }
    : { onApply: copy, label: "Copy confirmed change set" };
}
export function SourceEditHost({
  model,
  onClose,
}: {
  model: SourceEditModel | null;
  onClose: () => void;
}) {
  return model ? <SourceEditSheet model={model} onClose={onClose} /> : null;
}
