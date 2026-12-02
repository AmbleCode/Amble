// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { ComponentType } from "react";
import {
  CrossHostRunPanel as CrossHostRunPanelImpl,
  type CrossHostRunPanelProps,
} from "@/features/cross-host/cross-host-orchestration";
import { RemoteAgentPanel as RemoteAgentPanelImpl } from "@/features/models/remote-models";
import type { OrchestratePanelProps } from "./types";

/**
 * The two panels this feature does not own, reached only through their public
 * entry points. Keeping the imports in one file means the shell, the mode
 * picker, the local panel and the footer contract each typecheck on their own.
 *
 * Both follow `OrchestratePanelProps` and render their footer through
 * `renderFooter`; neither may build its own action row.
 */

export type { CrossHostRunPanelProps };

export const CrossHostRunPanel = CrossHostRunPanelImpl as ComponentType<CrossHostRunPanelProps>;
export const RemoteAgentPanel = RemoteAgentPanelImpl as ComponentType<OrchestratePanelProps>;
