// A saved connection's recorded usage in the model picker, in every supported locale.
export const connectionUsageResources = {
  en: {
    backAt: "Back at {{time}}",
    used: "{{percentage}}% used",
  },
  ar: {
    backAt: "يعود عند {{time}}",
    used: "استُخدم {{percentage}}%",
  },
  es: {
    backAt: "Disponible a las {{time}}",
    used: "{{percentage}} % usado",
  },
  fr: {
    backAt: "De retour à {{time}}",
    used: "{{percentage}} % utilisé",
  },
  ja: {
    backAt: "{{time}}に再開",
    used: "{{percentage}}% 使用済み",
  },
  ko: {
    backAt: "{{time}}에 다시 사용 가능",
    used: "{{percentage}}% 사용함",
  },
  "pt-BR": {
    backAt: "Volta às {{time}}",
    used: "{{percentage}}% usado",
  },
  ru: {
    backAt: "Снова доступно в {{time}}",
    used: "Использовано {{percentage}}%",
  },
  uk: {
    backAt: "Знову доступно о {{time}}",
    used: "Використано {{percentage}}%",
  },
  "zh-CN": {
    backAt: "{{time}} 恢复",
    used: "已用 {{percentage}}%",
  },
} as const;
