/**
 * Notes on the voice a live Bot call speaks with, for every supported locale. The call speaks through
 * the computer running the Bot, so a voice saved only on this device, or one the computer cannot
 * speak live, is replaced by the computer's own voice and the person is told so.
 */
export const botsLiveVoiceResources = {
  en: {
    progress: {
      running: "Running {{tool}}",
      writing: "Writing the reply",
      thinking: "Thinking through the next step",
      lastActivity: "Last activity: {{activity}}",
    },
    deviceOnly:
      "This bot's voice is installed on this device only, so the call uses the computer's voice.",
    hostDefault:
      "This computer cannot speak this bot's voice live, so the call uses its default voice.",
  },
  ar: {
    progress: {
      running: "Running {{tool}}",
      writing: "Writing the reply",
      thinking: "Thinking through the next step",
      lastActivity: "Last activity: {{activity}}",
    },
    deviceOnly: "صوت هذا الروبوت مثبّت على هذا الجهاز فقط، لذلك تستخدم المكالمة صوت الكمبيوتر.",
    hostDefault:
      "لا يستطيع هذا الكمبيوتر نطق صوت هذا الروبوت مباشرة، لذلك تستخدم المكالمة صوته الافتراضي.",
  },
  es: {
    progress: {
      running: "Running {{tool}}",
      writing: "Writing the reply",
      thinking: "Thinking through the next step",
      lastActivity: "Last activity: {{activity}}",
    },
    deviceOnly:
      "La voz de este bot está instalada solo en este dispositivo, así que la llamada usa la voz del ordenador.",
    hostDefault:
      "Este ordenador no puede hablar con la voz de este bot en directo, así que la llamada usa su voz predeterminada.",
  },
  fr: {
    progress: {
      running: "Running {{tool}}",
      writing: "Writing the reply",
      thinking: "Thinking through the next step",
      lastActivity: "Last activity: {{activity}}",
    },
    deviceOnly:
      "La voix de ce bot est installée uniquement sur cet appareil ; l'appel utilise donc la voix de l'ordinateur.",
    hostDefault:
      "Cet ordinateur ne peut pas parler en direct avec la voix de ce bot ; l'appel utilise donc sa voix par défaut.",
  },
  ja: {
    progress: {
      running: "Running {{tool}}",
      writing: "Writing the reply",
      thinking: "Thinking through the next step",
      lastActivity: "Last activity: {{activity}}",
    },
    deviceOnly:
      "このボットの音声はこの端末にのみインストールされているため、通話ではコンピューターの音声を使います。",
    hostDefault:
      "このコンピューターはこのボットの音声でライブ通話できないため、既定の音声を使います。",
  },
  ko: {
    progress: {
      running: "Running {{tool}}",
      writing: "Writing the reply",
      thinking: "Thinking through the next step",
      lastActivity: "Last activity: {{activity}}",
    },
    deviceOnly: "이 봇의 음성은 이 기기에만 설치되어 있어 통화에서는 컴퓨터의 음성을 사용합니다.",
    hostDefault: "이 컴퓨터는 이 봇의 음성으로 실시간 통화를 할 수 없어 기본 음성을 사용합니다.",
  },
  "pt-BR": {
    progress: {
      running: "Running {{tool}}",
      writing: "Writing the reply",
      thinking: "Thinking through the next step",
      lastActivity: "Last activity: {{activity}}",
    },
    deviceOnly:
      "A voz deste bot está instalada apenas neste dispositivo, então a chamada usa a voz do computador.",
    hostDefault:
      "Este computador não consegue falar ao vivo com a voz deste bot, então a chamada usa a voz padrão dele.",
  },
  ru: {
    progress: {
      running: "Running {{tool}}",
      writing: "Writing the reply",
      thinking: "Thinking through the next step",
      lastActivity: "Last activity: {{activity}}",
    },
    deviceOnly:
      "Голос этого бота установлен только на этом устройстве, поэтому в звонке используется голос компьютера.",
    hostDefault:
      "Этот компьютер не может озвучивать этого бота выбранным голосом в реальном времени, поэтому в звонке используется его голос по умолчанию.",
  },
  uk: {
    progress: {
      running: "Running {{tool}}",
      writing: "Writing the reply",
      thinking: "Thinking through the next step",
      lastActivity: "Last activity: {{activity}}",
    },
    deviceOnly:
      "Голос цього бота встановлено лише на цьому пристрої, тому під час дзвінка використовується голос комп'ютера.",
    hostDefault:
      "Цей комп'ютер не може озвучувати цього бота вибраним голосом наживо, тому під час дзвінка використовується його голос за замовчуванням.",
  },
  "zh-CN": {
    progress: {
      running: "Running {{tool}}",
      writing: "Writing the reply",
      thinking: "Thinking through the next step",
      lastActivity: "Last activity: {{activity}}",
    },
    deviceOnly: "此机器人的语音仅安装在本设备上，因此通话使用电脑的语音。",
    hostDefault: "这台电脑无法实时使用此机器人的语音，因此通话使用其默认语音。",
  },
} as const;
