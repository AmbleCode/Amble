// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { ComponentType } from "react";
import { i18n } from "@/i18n/i18next";
import type { PanelDescriptor, PanelIconProps } from "@/panels/panel-registry";
import { useShallow } from "zustand/shallow";
import SquarePen from "lucide-react-native/icons/square-pen";
import { isCreateFlowAwaitingDraftHandoff, useCreateFlowStore } from "@/stores/create-flow-store";
import { draftTabLabel } from "@/panels/tab-labels";

import type { WorkspaceDraftTabSetup } from "@/workspace-tabs/model";

export function useDraftPanelDescriptor(
  target: { kind: "draft"; draftId: string; setup?: WorkspaceDraftTabSetup },
  context: { serverId: string },
) {
  const createDescriptorState = useCreateFlowStore(
    useShallow((state) => {
      const pending = state.pendingByDraftId[target.draftId];
      if (
        !isCreateFlowAwaitingDraftHandoff({
          pending,
          serverId: context.serverId,
          draftId: target.draftId,
        })
      ) {
        return { isCreating: false, pendingPrompt: null };
      }
      return { isCreating: true, pendingPrompt: pending?.text };
    }),
  );
  return buildDraftPanelDescriptor({
    ...createDescriptorState,
    icon: SquarePen,
    isSideChat: Boolean(target.setup?.sideChat),
  });
}

export function buildDraftPanelDescriptor(input: {
  isCreating: boolean;
  pendingPrompt?: string | null;
  icon: ComponentType<PanelIconProps>;
  isSideChat?: boolean;
}): PanelDescriptor {
  const { icon, isCreating, pendingPrompt, isSideChat = false } = input;
  const newAgentLabel = isSideChat ? i18n.t("sideChat.tabTitle") : i18n.t("panels.draft.newAgent");
  const creatingLabel = draftTabLabel({ isCreating, pendingPrompt, newAgentLabel });
  if (isCreating) {
    return {
      label: creatingLabel,
      subtitle: i18n.t("panels.draft.creatingAgent"),
      tooltip: creatingLabel,
      titleState: "ready",
      icon,
      statusBucket: "running",
    };
  }

  return {
    label: newAgentLabel,
    subtitle: newAgentLabel,
    tooltip: newAgentLabel,
    titleState: "ready",
    icon,
    statusBucket: null,
  };
}
