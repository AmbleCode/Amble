import { useState } from "react";
import { registerChordsContribution, useChordsHost } from "@getpaseo/plugin/client/chords";
import {
  SettingsCard,
  SettingsRow,
  SettingsSection,
  SettingsSwitch,
} from "@getpaseo/plugin/client/ui";

function ChordsSettings() {
  const host = useChordsHost();
  const [showTips, setShowTips] = useState(true);
  return (
    <SettingsSection title="Quick actions">
      <SettingsCard>
        <SettingsSwitch label="Show drafting tip" value={showTips} onValueChange={setShowTips} />
        {showTips && (
          <SettingsRow
            label="Review the filled draft before sending"
            hint={host.selection.bot?.name}
          />
        )}
      </SettingsCard>
    </SettingsSection>
  );
}

export default function contribute() {
  const removals = [
    registerChordsContribution({
      kind: "quick-action",
      id: "plan",
      label: "Plan next steps",
      icon: "List",
      order: 10,
      promptDraft: "Help me plan the next steps for this work. Ask about anything that is unclear.",
    }),
    registerChordsContribution({
      kind: "quick-action",
      id: "review",
      label: "Review a draft",
      icon: "FileText",
      order: 20,
      promptDraft: "Review this draft for clarity and missing details:\n\n",
    }),
    registerChordsContribution({
      kind: "settings-section",
      id: "drafting",
      label: "Quick actions",
      Component: ChordsSettings,
    }),
  ];
  return () => {
    for (const remove of removals) remove();
  };
}
