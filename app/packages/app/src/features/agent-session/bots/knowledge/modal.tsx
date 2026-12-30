import { useCallback, useMemo, type ComponentProps } from "react";
import { View } from "react-native";
import { AdaptiveModalSheet, FULL_SHEET_SNAP_POINTS } from "@/components/adaptive-modal-sheet";
import { SettingsDisclosureRow } from "@/components/settings/settings-disclosure";
import { BotsCuratorSection } from "../hermes";
import { PublishedSkillEffectiveness } from "@/features/agent-learning/skill-effectiveness";
import type { BotSkill } from "./bot-skills";
import { BotSkillsSection } from "./bot-skills-section";
import { HostBotCorrections } from "./corrections-mount";
import { BotsKnowledgePanel, SkillProposalReview } from "./panel";
import { useBotsKnowledgeText } from "./strings";
import { styles } from "./styles";

/**
 * One Bot's skills, or its memories and research, over the work: a centred card on desktop and web,
 * a bottom sheet on phones. A closed modal stays mounted, so the forms keep their drafts.
 */
export function BotsKnowledgeModal({
  visible = true,
  onClose,
  ...panel
}: Omit<ComponentProps<typeof BotsKnowledgePanel>, "active" | "view"> & {
  visible?: boolean;
  onClose(): void;
}) {
  const k = useBotsKnowledgeText();
  const { dot, data, ports, initialTab } = panel;
  const name = dot?.name.trim();
  const skills = initialTab === "learning";
  // Skill upkeep belongs to the computer the Bot works on.
  const computer =
    dot?.computerBinding?.serverId ??
    data.chats.findLast((chat) => chat.dotId === dot?.id && chat.serverId)?.serverId;
  const place = k(skills ? "placeLearning" : "placeMemories");
  const header = useMemo(() => ({ title: name ? `${name} · ${place}` : place }), [name, place]);
  const renderDetails = useCallback(
    (skill: BotSkill, changed: () => void) => {
      if (skill.published)
        return (
          <PublishedSkillEffectiveness
            serverId={skill.target.serverId}
            workspaceId={skill.target.workspaceId}
            skill={skill.published}
            versions={[...(skill.versions ?? [])]}
            active
          />
        );
      return skill.proposalId ? (
        <SkillProposalReview
          target={skill.target}
          proposalId={skill.proposalId}
          data={data}
          ports={ports}
          onChanged={changed}
        />
      ) : null;
    },
    [data, ports],
  );
  // The list above offers access itself, so the settings below do not offer it a second time.
  const settingsPorts = useMemo(() => ({ ...ports, spaceAccess: undefined }), [ports]);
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
      {skills && dot ? (
        <View style={styles.root}>
          <HostBotCorrections dot={dot} chats={data.chats} active={visible} />
          <BotSkillsSection
            bot={dot}
            chats={data.chats}
            ports={ports}
            active={visible}
            renderDetails={renderDetails}
          />
          <SettingsDisclosureRow title={k("skillSettings")} testID="bot-skill-settings">
            <View style={styles.accessBody}>
              <BotsKnowledgePanel {...panel} ports={settingsPorts} active={visible} view="skills" />
              {!!computer && <BotsCuratorSection serverId={computer} />}
            </View>
          </SettingsDisclosureRow>
        </View>
      ) : (
        <BotsKnowledgePanel {...panel} active={visible} view="records" />
      )}
    </AdaptiveModalSheet>
  );
}
