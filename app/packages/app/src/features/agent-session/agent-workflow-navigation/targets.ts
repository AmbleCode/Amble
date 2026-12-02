import { createWorkflowNavigationRegistry } from "./registry";

// Only presentation callbacks live here, never clients, credentials or execution services.
// Registrations have the same feature-owned disposal pattern as view-focus.
export const workflowNavigationRegistry = createWorkflowNavigationRegistry(
  `${Date.now()}-${Math.random().toString(36).slice(2)}`,
);
export const registerAgentWorkflowTarget = workflowNavigationRegistry.register;
export const registerAgentFileDownloadTarget = workflowNavigationRegistry.registerDownload;
