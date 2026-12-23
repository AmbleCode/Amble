// One Remote Desktop viewing option: ask for the AV1 video format when the computer offers it and
// this device can decode it. The choice applies from the next connection. Off by default.
export const desktopCodecResources = {
  en: {
    preferAv1: "Prefer AV1 when both sides support it",
    hint: "Applies next time you connect. AV1 may use more processor time on the computer.",
  },
  ar: {
    preferAv1: "تفضيل AV1 عندما يدعمه الطرفان",
    hint: "يسري عند الاتصال التالي. قد يستهلك AV1 مزيدًا من المعالج في الكمبيوتر.",
  },
  es: {
    preferAv1: "Preferir AV1 si ambos lados lo admiten",
    hint: "Se aplica en la próxima conexión. AV1 puede usar más procesador en el ordenador.",
  },
  fr: {
    preferAv1: "Préférer l’AV1 si les deux côtés le gèrent",
    hint: "S’applique à la prochaine connexion. L’AV1 peut solliciter davantage le processeur de l’ordinateur.",
  },
  ja: {
    preferAv1: "両方が対応している場合は AV1 を優先",
    hint: "次回の接続から有効です。AV1 はコンピュータの CPU を多く使うことがあります。",
  },
  ko: {
    preferAv1: "양쪽이 지원하면 AV1 우선 사용",
    hint: "다음 연결부터 적용됩니다. AV1은 컴퓨터의 프로세서를 더 많이 쓸 수 있습니다.",
  },
  "pt-BR": {
    preferAv1: "Preferir AV1 quando os dois lados oferecerem suporte",
    hint: "Vale na próxima conexão. O AV1 pode usar mais processador no computador.",
  },
  ru: {
    preferAv1: "Предпочитать AV1, если поддерживают обе стороны",
    hint: "Применяется при следующем подключении. AV1 может сильнее нагружать процессор компьютера.",
  },
  uk: {
    preferAv1: "Надавати перевагу AV1, якщо підтримують обидві сторони",
    hint: "Застосовується під час наступного підключення. AV1 може сильніше навантажувати процесор комп’ютера.",
  },
  "zh-CN": {
    preferAv1: "双方都支持时优先使用 AV1",
    hint: "下次连接时生效。AV1 可能占用电脑更多处理器资源。",
  },
} as const;
