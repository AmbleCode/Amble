export type NativePreviewPlatform = "android" | "ios" | "watchos";

export type NativeProjectKind = "android-gradle" | "ios-xcode-project" | "ios-xcode-workspace";

export interface NativeProjectTarget {
  platform: NativePreviewPlatform;
  kind: NativeProjectKind;
  /** Project-root-relative path. Never an absolute host path. */
  projectPath: string;
  displayName: string;
}

export interface NativeProjectStructure {
  rootPath: string;
  targets: NativeProjectTarget[];
}

export type NativeRequirementStatus = "ready" | "missing" | "unsupported";

export type NativeRequirementId =
  | "host"
  | "gradle-wrapper"
  | "java"
  | "java-compiler"
  | "android-sdk"
  | "android-sdk-components"
  | "android-platform-tools"
  | "android-emulator"
  | "android-target"
  | "android-application-selection"
  | "xcode"
  | "xcode-first-launch"
  | "simctl"
  | "ios-simulator-runtime";

export interface NativeToolchainRequirement {
  id: NativeRequirementId;
  label: string;
  status: NativeRequirementStatus;
  detail: string;
  version?: string;
}

export type NativeSetupActionId =
  | "install-java"
  | "review-android-license"
  | "install-android-sdk"
  | "install-android-emulator"
  | "create-android-device"
  | "install-xcode"
  | "finish-xcode-setup"
  | "install-ios-runtime";

export interface NativeSetupAction {
  id: NativeSetupActionId;
  label: string;
  /** True when the action must remain an explicit vendor or OS-owned user decision. */
  requiresUserAction: boolean;
}

export interface NativeToolchainStatus {
  platform: NativePreviewPlatform;
  status: "ready" | "needs-setup" | "unsupported";
  requirements: NativeToolchainRequirement[];
  actions: NativeSetupAction[];
  availableTargets: string[];
}

export interface NativeAppPreviewStatus extends NativeProjectStructure {
  toolchains: NativeToolchainStatus[];
}

export interface NativeCommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

export interface NativeHostOperations {
  platform: NodeJS.Platform;
  toolchainPaths: {
    javaHome?: string;
    androidSdkRoot?: string;
    /** Amble-owned command-line tools, used when the selected SDK has none. */
    commandLineToolsRoot?: string;
  };
  exists(filePath: string): Promise<boolean>;
  /** Bounded directory inventory supplied by the trusted host, never project evaluation. */
  listDirectories?(directory: string): Promise<string[]>;
  run(
    executable: string,
    args: readonly string[],
    options?: { timeoutMs?: number },
  ): Promise<NativeCommandResult>;
}
