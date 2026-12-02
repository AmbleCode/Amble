export type { BrowserCommands as McpAppsBrowserCommandRegistry } from "vitest/browser";

/** Test-only signatures; Node fixture implementation stays outside production/tsconfig roots. */
declare module "vitest/browser" {
  interface BrowserCommands {
    startMcpAppsFixture(): Promise<string>;
    stopMcpAppsFixture(): Promise<void>;
    interactMcpApp(): Promise<number>;
    inspectMcpApp(title: string): Promise<Record<string, string | undefined>>;
    inspectMcpAppAppearance(title: string): Promise<{ color: string; scheme: string }>;
    runMcpNavigationAttack(): Promise<void>;
    startMcpNetworkProbe(label: string): Promise<void>;
    stopMcpNetworkProbe(): Promise<string[]>;
  }
}
