import { isDevelopmentBuild } from "@/constants/build-profile";

/**
 * Project context is offered in development builds only. Its sheet, host code and agent tools
 * are unchanged.
 */
export const PROJECT_CONTEXT_SHOWN: boolean = isDevelopmentBuild;
