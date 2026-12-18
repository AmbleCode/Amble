import { isDevelopmentBuild } from "@/constants/build-profile";

/**
 * Owner decision for 0.2.6: Manager, Tasks & teams and "Project description & sources" are
 * reachable in development builds only. The screens, routes, storage and saved values stay.
 * The daemon applies the same rule to its Manager host.
 */
export const MANAGER_ENABLED = isDevelopmentBuild;
