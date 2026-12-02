import path from "node:path";

function platformPath(platform: NodeJS.Platform): typeof path.posix {
  return platform === "win32" ? path.win32 : path.posix;
}

/** Native builds receive an explicit tool environment, never the daemon's credentials. */
export function nativeToolEnvironment(source: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const environment: NodeJS.ProcessEnv = {};
  for (const name of [
    "PATH",
    "Path",
    "HOME",
    "USERPROFILE",
    "SYSTEMROOT",
    "SystemRoot",
    "WINDIR",
    "COMSPEC",
    "TEMP",
    "TMP",
    "TMPDIR",
    "APPDATA",
    "LOCALAPPDATA",
    "ProgramFiles",
    "ProgramW6432",
    "JAVA_HOME",
    "ANDROID_HOME",
    "ANDROID_SDK_ROOT",
    "DEVELOPER_DIR",
    "LANG",
    "LC_ALL",
  ]) {
    const value = source[name];
    if (value && value.length <= 32768 && !value.includes("\0")) environment[name] = value;
  }
  return environment;
}

export function androidSdkCandidates(
  environment: NodeJS.ProcessEnv,
  platform: NodeJS.Platform,
): string[] {
  const paths = platformPath(platform);
  const home = environment.HOME ?? environment.USERPROFILE;
  return [
    ...new Set(
      [
        environment.ANDROID_HOME,
        environment.ANDROID_SDK_ROOT,
        platform === "win32" && environment.LOCALAPPDATA
          ? paths.join(environment.LOCALAPPDATA, "Android", "Sdk")
          : undefined,
        platform === "darwin" && home ? paths.join(home, "Library", "Android", "sdk") : undefined,
        platform === "linux" && home ? paths.join(home, "Android", "Sdk") : undefined,
      ].filter((value): value is string => !!value && paths.isAbsolute(value)),
    ),
  ];
}

type PathExists = (candidate: string) => Promise<boolean>;

function androidStudioJbrCandidates(
  environment: NodeJS.ProcessEnv,
  platform: NodeJS.Platform,
): string[] {
  const paths = platformPath(platform);
  const home = environment.HOME ?? environment.USERPROFILE;
  const candidates: Array<string | undefined> = [];
  if (environment.JAVA_HOME) candidates.push(environment.JAVA_HOME);
  if (platform === "win32") {
    candidates.push(
      environment.ProgramFiles
        ? paths.join(environment.ProgramFiles, "Android", "Android Studio", "jbr")
        : undefined,
      environment.ProgramW6432
        ? paths.join(environment.ProgramW6432, "Android", "Android Studio", "jbr")
        : undefined,
      environment.LOCALAPPDATA
        ? paths.join(environment.LOCALAPPDATA, "Programs", "Android Studio", "jbr")
        : undefined,
    );
  } else if (platform === "darwin") {
    candidates.push(
      "/Applications/Android Studio.app/Contents/jbr/Contents/Home",
      home
        ? paths.join(home, "Library", "Application Support", "Google", "AndroidStudio", "jbr")
        : undefined,
      home
        ? paths.join(
            home,
            "Library",
            "Application Support",
            "Google",
            "AndroidStudioPreview",
            "jbr",
          )
        : undefined,
    );
  } else if (platform === "linux") {
    candidates.push(
      "/opt/android-studio/jbr",
      "/usr/local/android-studio/jbr",
      home ? paths.join(home, ".local", "share", "Google", "AndroidStudio", "jbr") : undefined,
      home ? paths.join(home, "android-studio", "jbr") : undefined,
    );
  }
  return [
    ...new Set(
      candidates.filter(
        (candidate): candidate is string => !!candidate && paths.isAbsolute(candidate),
      ),
    ),
  ].slice(0, 16);
}

function javaExecutable(home: string, platform: NodeJS.Platform, name: "java" | "javac"): string {
  return platformPath(platform).join(home, "bin", platform === "win32" ? `${name}.exe` : name);
}

/** Finds a complete JDK, preferring JAVA_HOME before Android Studio's bundled JBR. */
export async function androidJavaHome(
  environment: NodeJS.ProcessEnv,
  platform: NodeJS.Platform,
  exists: PathExists,
): Promise<string | undefined> {
  for (const candidate of androidStudioJbrCandidates(environment, platform)) {
    if (
      (await exists(javaExecutable(candidate, platform, "java"))) &&
      (await exists(javaExecutable(candidate, platform, "javac")))
    )
      return candidate;
  }
  return undefined;
}

export function withAndroidJavaHome(
  environment: NodeJS.ProcessEnv,
  javaHome: string | undefined,
  platform: NodeJS.Platform,
): NodeJS.ProcessEnv {
  const result = { ...environment };
  if (!javaHome) {
    delete result.JAVA_HOME;
    return result;
  }
  result.JAVA_HOME = javaHome;
  const bin = platformPath(platform).join(javaHome, "bin");
  const separator = platform === "win32" ? ";" : ":";
  const currentPath = result.PATH ?? result.Path ?? "";
  result.PATH = [bin, currentPath].filter(Boolean).join(separator);
  if (platform === "win32" && result.Path !== undefined) result.Path = result.PATH;
  return result;
}
