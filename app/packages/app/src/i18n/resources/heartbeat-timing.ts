// The next-run part of a heartbeat's background-work row, in every supported locale.
// {{time}} is a short duration such as "4m 12s".
export const heartbeatTimingResources = {
  en: { nextIn: "next in {{time}}", due: "due now", running: "running now" },
  ar: { nextIn: "التالي بعد {{time}}", due: "مستحق الآن", running: "قيد التشغيل الآن" },
  es: { nextIn: "siguiente en {{time}}", due: "pendiente ahora", running: "en curso ahora" },
  fr: { nextIn: "prochain dans {{time}}", due: "prévu maintenant", running: "en cours" },
  ja: { nextIn: "次回まで {{time}}", due: "まもなく実行", running: "実行中" },
  ko: { nextIn: "다음 실행까지 {{time}}", due: "지금 실행 예정", running: "지금 실행 중" },
  "pt-BR": { nextIn: "próximo em {{time}}", due: "previsto agora", running: "em execução agora" },
  ru: { nextIn: "следующий через {{time}}", due: "запуск сейчас", running: "выполняется" },
  uk: { nextIn: "наступний через {{time}}", due: "запуск зараз", running: "виконується" },
  "zh-CN": { nextIn: "{{time}} 后下次运行", due: "现在到期", running: "正在运行" },
};
