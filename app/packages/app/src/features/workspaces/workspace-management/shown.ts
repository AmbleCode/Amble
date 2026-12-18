import { isDevelopmentBuild } from "@/constants/build-profile";

/**
 * Workspace tools (the workspace board, environments and cleanup screens) is offered in
 * development builds only. Its code, host support and agent tools are unchanged.
 */
export const WORKSPACE_TOOLS_SHOWN: boolean = isDevelopmentBuild;
