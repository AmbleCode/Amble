// Added by Amble Contributors. Adapted from Paseo's custom-command-form. See app/MODIFICATIONS.md.
import { useCallback, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { SettingsCard, SettingsInput, SettingsRow } from "@/components/settings";
import { FormTextInput } from "@/components/ui/form-field";
import { submitCommand, typeCommand } from "./command-line";
import { FormFooter } from "./form-footer";
import { useProviderConfigActions } from "./provider-config";

/** Adding a provider from a launch command: the body and footer of that step of Add provider. */
export function useCustomCommandForm({
  serverId,
  onCancel,
  onCreated,
}: {
  serverId: string;
  onCancel: () => void;
  onCreated: (providerId: string) => void;
}) {
  const { t } = useTranslation();
  const { addCustomCommand, addingProviderId } = useProviderConfigActions(serverId);
  const [visit, setVisit] = useState(0);
  const [name, setName] = useState("");
  const [command, setCommand] = useState(() => typeCommand(""));
  const creating = addingProviderId !== null;
  const canCreate = name.trim() !== "" && command.text.trim() !== "" && !creating;
  // Enter and the button can both land before the disabled state renders.
  const busy = useRef(false);

  const reset = useCallback(() => {
    setVisit((current) => current + 1);
    setName("");
    setCommand(typeCommand(""));
  }, []);
  const changeCommand = useCallback((text: string) => setCommand(typeCommand(text)), []);
  const handleCreate = useCallback(() => {
    if (!canCreate || busy.current) return;
    const { field, argv } = submitCommand(command);
    if (!argv) {
      setCommand(field);
      return;
    }
    busy.current = true;
    void addCustomCommand(name, argv).then((providerId) => {
      busy.current = false;
      if (providerId !== null) onCreated(providerId);
      return providerId;
    });
  }, [addCustomCommand, canCreate, command, name, onCreated]);

  const commandLabel = t("settings.providers.instance.launchCommand");
  const { problem } = command;
  const body = (
    <SettingsCard key={visit} testID="custom-command-form">
      <SettingsInput
        label={t("settings.providers.instance.name")}
        placeholder={t("settings.providers.customCommand.namePlaceholder")}
        initialValue=""
        onChangeText={setName}
        onSubmitEditing={handleCreate}
      />
      {/* The error takes the hint's line, so nothing moves when it shows. */}
      <SettingsRow
        label={commandLabel}
        controlLayout="stacked"
        hint={problem ? undefined : t("settings.providers.customCommand.commandHint")}
        error={problem ? t(`settings.providers.customCommand.problems.${problem}`) : undefined}
      >
        <FormTextInput
          accessibilityLabel={commandLabel}
          placeholder="my-agent --acp"
          initialValue=""
          onChangeText={changeCommand}
          onSubmitEditing={handleCreate}
          autoCapitalize="none"
          autoCorrect={false}
        />
      </SettingsRow>
    </SettingsCard>
  );
  const footer = (
    <FormFooter
      submitLabel={t("settings.providers.instance.create")}
      onCancel={onCancel}
      onSubmit={handleCreate}
      canSubmit={canCreate}
      submitting={creating}
      submitTestID="custom-command-create"
    />
  );
  return { body, footer, reset };
}
