import { useMemo, type ComponentProps } from "react";
import { AdaptiveModalSheet, FULL_SHEET_SNAP_POINTS } from "@/components/adaptive-modal-sheet";
import { BotsKnowledgePanel } from "./panel";
import { useBotsKnowledgeText } from "./strings";

const PLACES = {
  research: "placeMemories",
  memories: "placeMemory",
  learning: "placeSkills",
} as const;

/**
 * Memories and research for one Bot, over the work: a centred card on desktop and web, a bottom
 * sheet on phones. A closed modal stays mounted, so the forms keep their drafts.
 */
export function BotsKnowledgeModal({
  visible = true,
  onClose,
  ...panel
}: Omit<ComponentProps<typeof BotsKnowledgePanel>, "active"> & {
  visible?: boolean;
  onClose(): void;
}) {
  const k = useBotsKnowledgeText();
  const name = panel.dot?.name.trim();
  const place = k(PLACES[panel.initialTab ?? "research"]);
  const header = useMemo(() => ({ title: name ? `${name} · ${place}` : place }), [name, place]);
  return (
    <AdaptiveModalSheet
      visible={visible}
      keepMounted
      onClose={onClose}
      header={header}
      desktopMaxWidth={720}
      snapPoints={FULL_SHEET_SNAP_POINTS}
      testID="bot-knowledge-modal"
    >
      <BotsKnowledgePanel {...panel} active={visible} />
    </AdaptiveModalSheet>
  );
}
