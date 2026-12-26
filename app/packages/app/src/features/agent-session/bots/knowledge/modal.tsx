import { useCallback, useMemo, useState, type ComponentProps } from "react";
import { AdaptiveModalSheet, FULL_SHEET_SNAP_POINTS } from "@/components/adaptive-modal-sheet";
import { BotSkillsSection } from "./bot-skills-section";
import { BotsKnowledgePanel } from "./panel";
import { useBotsKnowledgeText } from "./strings";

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
  const place = k(panel.initialTab === "learning" ? "placeLearning" : "placeMemories");
  const header = useMemo(() => ({ title: name ? `${name} · ${place}` : place }), [name, place]);
  const [accessGiven, setAccessGiven] = useState(0);
  const onAccessChanged = useCallback(() => setAccessGiven((count) => count + 1), []);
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
      {panel.initialTab === "learning" && panel.dot && (
        <BotSkillsSection
          bot={panel.dot}
          chats={panel.data.chats}
          ports={panel.ports}
          active={visible}
          revision={accessGiven}
        />
      )}
      <BotsKnowledgePanel {...panel} active={visible} onAccessChanged={onAccessChanged} />
    </AdaptiveModalSheet>
  );
}
