import type { SupportedLocale } from "../locales";

/** The Reports inbox actions pass their English sentence to the translator as the key. */
export const reportReadSentenceResources: Record<SupportedLocale, Record<string, string>> = {
  en: {
    "Read aloud": "Read aloud",
    Stop: "Stop",
  },
  ar: {
    "Read aloud": "القراءة بصوت عالٍ",
    Stop: "إيقاف",
  },
  es: {
    "Read aloud": "Leer en voz alta",
    Stop: "Detener",
  },
  fr: {
    "Read aloud": "Lire à voix haute",
    Stop: "Arrêter",
  },
  ja: {
    "Read aloud": "読み上げる",
    Stop: "停止",
  },
  ko: {
    "Read aloud": "소리 내어 읽기",
    Stop: "중지",
  },
  "pt-BR": {
    "Read aloud": "Ler em voz alta",
    Stop: "Parar",
  },
  ru: {
    "Read aloud": "Прочитать вслух",
    Stop: "Остановить",
  },
  uk: {
    "Read aloud": "Прочитати вголос",
    Stop: "Зупинити",
  },
  "zh-CN": {
    "Read aloud": "朗读",
    Stop: "停止",
  },
};
