import type { MutableDaemonConfig } from "@getpaseo/protocol/messages";

/** Old clients reject unknown remoteAccess keys. Never change persisted state. */
export function publicHostWakeConfig(
  config: MutableDaemonConfig,
  includeHostWakePolicy: boolean | undefined,
  includeAppActionPolicy?: boolean,
  includeDesktopControlPolicy?: boolean,
  includeFileTransferPolicy?: boolean,
  includeAgentDesktopControlPolicy?: boolean,
): MutableDaemonConfig {
  const policy = config.features?.remoteAccess;
  if (!policy) return config;
  if (
    (includeHostWakePolicy === true || !policy.wake) &&
    (includeAppActionPolicy === true || (!policy.shareApp && !policy.publish)) &&
    (includeDesktopControlPolicy === true || !policy.desktopControl) &&
    (includeFileTransferPolicy === true || !policy.files) &&
    (includeAgentDesktopControlPolicy === true || !policy.agentDesktopControl)
  )
    return config;
  const remoteAccess = { ...policy };
  if (includeDesktopControlPolicy !== true) delete remoteAccess.desktopControl;
  if (includeHostWakePolicy !== true) delete remoteAccess.wake;
  if (includeAgentDesktopControlPolicy !== true) delete remoteAccess.agentDesktopControl;
  if (includeFileTransferPolicy !== true) delete remoteAccess.files;
  if (includeAppActionPolicy !== true) {
    delete remoteAccess.shareApp;
    delete remoteAccess.publish;
  }
  const features = { ...config.features, remoteAccess } as NonNullable<
    MutableDaemonConfig["features"]
  >;
  return { ...config, features };
}

/**
 * COMPAT(speechSettingsConfig): the previous release parses `features` in host config
 * strictly (peerCoordination and remoteAccess only), so `dictation` and `voiceMode` make the
 * whole config reply or push fail validation there. Withhold them from clients that did not
 * advertise `speech_settings_config_v1`. Never changes persisted state.
 * Retain until at least 2027-06-01 and while that release is supported.
 */
export function publicSpeechConfig(
  config: MutableDaemonConfig,
  includeSpeechSettings: boolean,
): MutableDaemonConfig {
  const features = config.features;
  if (includeSpeechSettings || !features) return config;
  if (!("dictation" in features) && !("voiceMode" in features)) return config;
  const { dictation: _dictation, voiceMode: _voiceMode, ...rest } = features;
  return { ...config, features: rest };
}
