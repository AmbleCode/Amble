import { useMutation, useQueryClient } from "@tanstack/react-query";
import { GENERATIVE_UI_PLUGIN_ID } from "@/plugins/built-in-features";
import { pluginListQueryKey, usePluginList } from "@/plugins/plugin-list";
import { useHostRuntimeClient } from "@/runtime/host-runtime";

export function cardSwitchesQueryKey(serverId: string) {
  return ["generative-ui-cards", serverId];
}

/** The on/off switch for Generative UI on one computer. */
export function useGenerativeUiEnabled(serverId: string) {
  const client = useHostRuntimeClient(serverId);
  const queryClient = useQueryClient();
  const plugins = usePluginList(serverId);
  const plugin = plugins.data?.find((item) => item.id === GENERATIVE_UI_PLUGIN_ID);
  const toggle = useMutation({
    mutationFn: (enabled: boolean) =>
      enabled
        ? client!.enablePlugin(GENERATIVE_UI_PLUGIN_ID)
        : client!.disablePlugin(GENERATIVE_UI_PLUGIN_ID),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: pluginListQueryKey(serverId) }),
        queryClient.invalidateQueries({ queryKey: cardSwitchesQueryKey(serverId) }),
      ]),
  });
  return { plugin, toggle };
}
