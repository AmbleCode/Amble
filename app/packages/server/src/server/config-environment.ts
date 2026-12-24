// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { stripLinuxDesktopRuntimeEnv } from "./amble-env.js";

// Daemon configuration inputs. General provider credentials and executable/runtime
// controls remain available to managed launches and their agent processes.
const DAEMON_SETTING_ENV_SUFFIXES = [
  "ALLOWED_HOSTS",
  "APP_BASE_URL",
  "CORS_ORIGINS",
  "DICTATION_ENABLED",
  "DICTATION_LANGUAGE",
  "DICTATION_LOCAL_STT_MODEL",
  "DICTATION_STT_PROVIDER",
  "GIT_CONCURRENCY",
  "GIT_MAX_PROCESSES_PER_SECOND",
  "GIT_MAX_PROCESS_CONCURRENCY",
  "HOSTNAMES",
  "LISTEN",
  "LOCAL_MODELS_DIR",
  "LOG",
  "LOG_CONSOLE_FORMAT",
  "LOG_CONSOLE_LEVEL",
  "LOG_FILE_LEVEL",
  "LOG_FILE_PATH",
  "LOG_FILE_ROTATE_COUNT",
  "LOG_FILE_ROTATE_SIZE",
  "LOG_FORMAT",
  "LOG_LEVEL",
  "LOG_ROTATE_COUNT",
  "LOG_ROTATE_SIZE",
  "PASSWORD",
  "PLUGIN_REGISTRY",
  "RELAY_ENABLED",
  "RELAY_ENDPOINT",
  "RELAY_PUBLIC_ENDPOINT",
  "RELAY_PUBLIC_USE_TLS",
  "RELAY_USE_TLS",
  "SERVICE_PROXY_ENABLED",
  "SERVICE_PROXY_LISTEN",
  "SERVICE_PROXY_PUBLIC_BASE_URL",
  "TERMINAL_SURVIVAL",
  "TRUSTED_PROXIES",
  "VOICE_LANGUAGE",
  "VOICE_LLM_PROVIDER",
  "VOICE_LOCAL_STT_MODEL",
  "VOICE_LOCAL_TTS_MODEL",
  "VOICE_LOCAL_TTS_SPEAKER_ID",
  "VOICE_LOCAL_TTS_SPEED",
  "VOICE_MODE_ENABLED",
  "VOICE_STT_PROVIDER",
  "VOICE_TTS_PROVIDER",
  "VOICE_TURN_DETECTION_PROVIDER",
  "WEB_UI_DIST_DIR",
  "WEB_UI_ENABLED",
] as const;

// Both names stay listed until the AMBLE_* fallback is removed; see utils/amble-env.ts.
export const DAEMON_SETTING_ENV_KEYS = [
  "MCP_DEBUG",
  "OPENAI_STT_BASE_URL",
  "OPENAI_TTS_BASE_URL",
  "AMBLE_ALLOWED_HOSTS",
  "AMBLE_APP_BASE_URL",
  "AMBLE_CORS_ORIGINS",
  "AMBLE_DICTATION_ENABLED",
  "AMBLE_DICTATION_LANGUAGE",
  "AMBLE_DICTATION_LOCAL_STT_MODEL",
  "AMBLE_DICTATION_STT_PROVIDER",
  "AMBLE_GIT_CONCURRENCY",
  "AMBLE_GIT_MAX_PROCESSES_PER_SECOND",
  "AMBLE_GIT_MAX_PROCESS_CONCURRENCY",
  "AMBLE_HOSTNAMES",
  "AMBLE_LISTEN",
  "AMBLE_LOCAL_MODELS_DIR",
  "AMBLE_LOG",
  "AMBLE_LOG_CONSOLE_FORMAT",
  "AMBLE_LOG_CONSOLE_LEVEL",
  "AMBLE_LOG_FILE_LEVEL",
  "AMBLE_LOG_FILE_PATH",
  "AMBLE_LOG_FILE_ROTATE_COUNT",
  "AMBLE_LOG_FILE_ROTATE_SIZE",
  "AMBLE_LOG_FORMAT",
  "AMBLE_LOG_LEVEL",
  "AMBLE_LOG_ROTATE_COUNT",
  "AMBLE_LOG_ROTATE_SIZE",
  "AMBLE_PASSWORD",
  "AMBLE_PLUGIN_REGISTRY",
  "AMBLE_RELAY_ENABLED",
  "AMBLE_RELAY_ENDPOINT",
  "AMBLE_RELAY_PUBLIC_ENDPOINT",
  "AMBLE_RELAY_PUBLIC_USE_TLS",
  "AMBLE_RELAY_USE_TLS",
  // COMPAT(serviceProxyRemoved): added in v0.19.0, remove after 2027-06-01.
  // Kept here so startup deprecation checks can detect and warn on legacy env vars.
  "AMBLE_SERVICE_PROXY_ENABLED",
  "AMBLE_SERVICE_PROXY_LISTEN",
  "AMBLE_SERVICE_PROXY_PUBLIC_BASE_URL",
  "AMBLE_TRUSTED_PROXIES",
  "AMBLE_VOICE_LANGUAGE",
  "AMBLE_VOICE_LLM_PROVIDER",
  "AMBLE_VOICE_LOCAL_STT_MODEL",
  "AMBLE_VOICE_LOCAL_TTS_MODEL",
  "AMBLE_VOICE_LOCAL_TTS_SPEAKER_ID",
  "AMBLE_VOICE_LOCAL_TTS_SPEED",
  "AMBLE_VOICE_MODE_ENABLED",
  "AMBLE_VOICE_STT_PROVIDER",
  "AMBLE_VOICE_TTS_PROVIDER",
  "AMBLE_VOICE_TURN_DETECTION_PROVIDER",
  "AMBLE_WEB_UI_DIST_DIR",
  "AMBLE_WEB_UI_ENABLED",
  "PORT",
  "STT_CONFIDENCE_THRESHOLD",
  "STT_MODEL",
  "TTS_MODEL",
  "TTS_VOICE",
  ...DAEMON_SETTING_ENV_SUFFIXES.flatMap((name) => [
    `AMBLE_${name}`,
    `LYRE_${name}`,
    `AMBLE_${name}`,
  ]),
];

const CONFIG_CONTEXT_ENV_KEYS = [
  // Marks an Amble Cloud computer (features/cloud/cloud-runtime). Speech defaults to off there so a small
  // VM does not spend its first minutes downloading and unpacking a local model.
  "LYRE_CLOUD_COMPUTER_ID",
  "LYRE_APP_VERSION",
  "LYRE_ACCOUNT_ACCESS_URL",
  "LYRE_ACCOUNT_ACCESS_PUBLISHABLE_KEY",
  "LYRE_HOST_ACCOUNT_EMAIL",
  "AMBLE_HOST_ACCOUNT_PASSWORD",
  "LYRE_HOST_ACCOUNT_PASSWORD",
  "AMBLE_NODE_ENV",
  "LYRE_NODE_ENV",
  "AMBLE_NODE_ENV",
  "AMBLE_DESKTOP_MANAGED",
  "LYRE_DESKTOP_MANAGED",
  "AMBLE_DESKTOP_MANAGED",
  "OPENAI_API_KEY",
  "OPENAI_BASE_URL",
  "OPENAI_STT_API_KEY",
  "OPENAI_TTS_API_KEY",
] as const;

export function configurationEnvironment(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return Object.fromEntries(
    [...DAEMON_SETTING_ENV_KEYS, ...CONFIG_CONTEXT_ENV_KEYS].map((key) => [key, env[key]]),
  );
}

export function daemonLaunchEnvironment(input: {
  env: NodeJS.ProcessEnv;
  home: string;
  mode: "managed" | "deployment";
  desktopManaged?: boolean;
  platform?: NodeJS.Platform;
}): NodeJS.ProcessEnv {
  const env = { ...input.env };
  if (input.mode === "managed") {
    for (const key of DAEMON_SETTING_ENV_KEYS) delete env[key];
  }
  delete env.LYRE_HOST;
  delete env.AMBLE_HOST;
  delete env.AMBLE_DESKTOP_MANAGED;
  delete env.LYRE_DESKTOP_MANAGED;
  delete env.AMBLE_DESKTOP_MANAGED;
  // AMBLE_HOME is primary. Keep the selected home mirrored for older subprocesses
  // until their compatibility has been verified; never inherit a stale override.
  stripLinuxDesktopRuntimeEnv(env, { platform: input.platform });
  delete env.LYRE_HOME;
  env.AMBLE_HOME = input.home;
  env.AMBLE_HOME = input.home;
  if (input.desktopManaged) {
    env.AMBLE_DESKTOP_MANAGED = "1";
    env.LYRE_DESKTOP_MANAGED = "1";
    env.AMBLE_DESKTOP_MANAGED = "1";
  }
  return env;
}
