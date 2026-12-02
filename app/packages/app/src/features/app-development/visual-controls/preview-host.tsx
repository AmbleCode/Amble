import { useMemo } from "react";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { VisualControlsPanel } from "./panel";
import type {
  PreviewStyleTransport,
  VisualChangeSet,
  VisualControlState,
  VisualTarget,
  VisualTokenSource,
} from "./types";

export interface VisualControlsSheetProps {
  visible: boolean;
  /** Sheet header title, supplied by the host so it follows host i18n. */
  title: string;
  onClose: () => void;
  target: VisualTarget;
  tokens: VisualTokenSource;
  transport: PreviewStyleTransport;
  onExport?: (changeSet: VisualChangeSet) => void;
  onApply?: (changeSet: VisualChangeSet) => void;
  applyLabel?: string;
  initialState?: VisualControlState;
  testID?: string;
}

/**
 * Composes the feature's panel inside the shared `AdaptiveModalSheet` host — the
 * same surface `ExpandedPreviewControls` uses and which sits above a resident
 * browser preview. The host owns the target, tokens and transport; this file
 * owns no change-set or transport logic itself.
 */
export function VisualControlsSheet({
  visible,
  title,
  onClose,
  target,
  tokens,
  transport,
  onExport,
  onApply,
  applyLabel,
  initialState,
  testID,
}: VisualControlsSheetProps) {
  const header = useMemo(() => ({ title }), [title]);
  return (
    <AdaptiveModalSheet
      webOverlay
      visible={visible}
      onClose={onClose}
      header={header}
      testID={testID}
    >
      <VisualControlsPanel
        target={target}
        tokens={tokens}
        transport={transport}
        onExport={onExport}
        onApply={onApply}
        applyLabel={applyLabel}
        initialState={initialState}
      />
    </AdaptiveModalSheet>
  );
}
