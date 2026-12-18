import { isDevelopmentBuild } from "@/constants/build-profile";

/**
 * Project context is offered in development builds only. Its sheet, host code and agent tools
 * are unchanged. Review result does not depend on it.
 */
export const PROJECT_CONTEXT_SHOWN: boolean = isDevelopmentBuild;
