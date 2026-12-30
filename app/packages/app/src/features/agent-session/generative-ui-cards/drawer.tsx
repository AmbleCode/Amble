import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { AdaptiveModalSheet } from "@/components/adaptive-modal-sheet";
import { SettingsCard, SettingsSwitch } from "@/components/settings";
import { GENERATIVE_UI_PLUGIN_ID } from "@/plugins/built-in-features";
import { PluginSettingsContent } from "@/plugins/settings";
import { useGenerativeUiDrawerStore } from "./drawer-store";
import { useGenerativeUiEnabled } from "./enabled";

// The options themselves are drawn by the screen the bundled add-on registers
// (app/extensions/genui/client/settings.tsx), so there is one copy of each saved setting.
const OPTIONS_SCREEN_ID = "preferences";

function DrawerContent({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const { plugin, toggle } = useGenerativeUiEnabled(serverId);
  return (
    <>
      {plugin ? (
        <SettingsCard>
          <SettingsSwitch
            testID="generative-ui-drawer-enabled"
            label={t("generativeUiCards.enableLabel")}
            hint={
              toggle.isError ? t("generativeUiCards.saveFailed") : t("generativeUiCards.enableHint")
            }
            value={plugin.enabled}
            onValueChange={toggle.mutate}
            disabled={toggle.isPending}
          />
        </SettingsCard>
      ) : null}
      {plugin?.enabled === false ? null : (
        <PluginSettingsContent
          serverId={serverId}
          pluginId={GENERATIVE_UI_PLUGIN_ID}
          screenId={OPTIONS_SCREEN_ID}
        />
      )}
    </>
  );
}

/** Generative UI's options, opened over whatever the person is looking at. */
export function GenerativeUiDrawerHost() {
  const { t } = useTranslation();
  const serverId = useGenerativeUiDrawerStore((state) => state.serverId);
  const visible = useGenerativeUiDrawerStore((state) => state.visible);
  const close = useGenerativeUiDrawerStore((state) => state.close);
  const header = useMemo(() => ({ title: t("generativeUiCards.title") }), [t]);
  if (!serverId) return null;
  return (
    <AdaptiveModalSheet
      header={header}
      visible={visible}
      onClose={close}
      testID="generative-ui-drawer"
    >
      <DrawerContent key={serverId} serverId={serverId} />
    </AdaptiveModalSheet>
  );
}
