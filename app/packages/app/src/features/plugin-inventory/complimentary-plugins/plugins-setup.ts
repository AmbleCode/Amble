import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useToast } from "@/contexts/toast-context";
import { usePluginList } from "@/plugins/plugin-list";
import { useHostRuntimeClient } from "@/runtime/host-runtime";

/** The add-ons that ship with Amble (BUNDLED_ADDON_IDS on the server). */
export const COMPLIMENTARY_PLUGIN_IDS = ["amble-design", "video-editor"] as const;
export type ComplimentaryPluginId = (typeof COMPLIMENTARY_PLUGIN_IDS)[number];
type Choices = Record<ComplimentaryPluginId, boolean>;

export interface PluginsSetupController {
  choices: Choices;
  setChoice: (id: ComplimentaryPluginId, on: boolean) => void;
  /** Only the plugins this host actually lists; an installer may have left one out. */
  offered: Choices;
  isApplying: boolean;
  /** Disables each plugin left off, once. Resolves true only when every one took. */
  apply: () => Promise<boolean>;
}

/**
 * The Plugins step's choices. Both start on and nothing changes on the host until Continue. A
 * plugin left off is disabled, not removed, so it stays in the Plugins tab to turn on later.
 */
export function usePluginsSetup(serverId: string): PluginsSetupController {
  const { t } = useTranslation();
  const toast = useToast();
  const client = useHostRuntimeClient(serverId);
  const list = usePluginList(serverId);
  const [chosen, setChosen] = useState<Choices>({ "amble-design": true, "video-editor": true });
  const [isApplying, setIsApplying] = useState(false);
  const plugins = list.data;
  const offered = useMemo<Choices>(
    () => ({
      "amble-design": Boolean(plugins?.some((plugin) => plugin.id === "amble-design")),
      "video-editor": Boolean(plugins?.some((plugin) => plugin.id === "video-editor")),
    }),
    [plugins],
  );

  const setChoice = useCallback((id: ComplimentaryPluginId, on: boolean) => {
    setChosen((current) => ({ ...current, [id]: on }));
  }, []);

  const apply = useCallback(async () => {
    if (!client || !plugins) return true;
    setIsApplying(true);
    try {
      const results = await Promise.all(
        COMPLIMENTARY_PLUGIN_IDS.filter(
          (id) => !chosen[id] && plugins.some((plugin) => plugin.id === id && plugin.enabled),
        ).map((id) =>
          client.disablePlugin(id).then(
            () => true,
            () => false,
          ),
        ),
      );
      const done = results.every(Boolean);
      if (!done) toast.error(t("onboarding.setup.steps.plugins.failed"));
      void list.refetch();
      return done;
    } finally {
      setIsApplying(false);
    }
  }, [chosen, client, list, plugins, t, toast]);

  return { choices: chosen, setChoice, offered, isApplying, apply };
}
