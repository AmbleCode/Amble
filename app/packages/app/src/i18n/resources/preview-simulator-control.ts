// Whether Amble controls its preview Simulator (computer Performance settings and Preview), in
// every supported locale.
export const previewSimulatorControlResources = {
  en: {
    section: "Preview Simulator",
    label: "Let Amble control the preview Simulator",
    hint: "Needed for reliable touch and buttons. Device Hub can't control that Simulator while this is on.",
    limited: "Amble isn't controlling this Simulator, so touch and buttons may be limited.",
  },
  ar: {
    section: "محاكي المعاينة",
    label: "السماح لـ Amble بالتحكم في محاكي المعاينة",
    hint: "مطلوب ليعمل اللمس والأزرار بشكل موثوق. لا يمكن لـ Device Hub التحكم في ذلك المحاكي أثناء تفعيل هذا الخيار.",
    limited: "Amble لا يتحكم في هذا المحاكي، لذا قد يكون اللمس والأزرار محدودين.",
  },
  es: {
    section: "Simulador de vista previa",
    label: "Permitir que Amble controle el simulador de vista previa",
    hint: "Necesario para que el tacto y los botones funcionen bien. Device Hub no puede controlar ese simulador mientras esté activado.",
    limited:
      "Amble no controla este simulador, así que el tacto y los botones pueden estar limitados.",
  },
  fr: {
    section: "Simulateur d’aperçu",
    label: "Laisser Amble contrôler le simulateur d’aperçu",
    hint: "Nécessaire pour un toucher et des boutons fiables. Device Hub ne peut pas contrôler ce simulateur tant que l’option est activée.",
    limited:
      "Amble ne contrôle pas ce simulateur : le toucher et les boutons peuvent être limités.",
  },
  ja: {
    section: "プレビュー用シミュレーター",
    label: "Amble にプレビュー用シミュレーターの操作を許可",
    hint: "タッチとボタンを確実に動作させるために必要です。オンの間、Device Hub はそのシミュレーターを操作できません。",
    limited:
      "Amble はこのシミュレーターを操作していないため、タッチとボタンが制限される場合があります。",
  },
  ko: {
    section: "미리보기 시뮬레이터",
    label: "Amble이 미리보기 시뮬레이터를 제어하도록 허용",
    hint: "터치와 버튼이 안정적으로 작동하려면 필요합니다. 켜져 있는 동안 Device Hub는 해당 시뮬레이터를 제어할 수 없습니다.",
    limited: "Amble이 이 시뮬레이터를 제어하지 않아 터치와 버튼이 제한될 수 있습니다.",
  },
  "pt-BR": {
    section: "Simulador de prévia",
    label: "Permitir que o Amble controle o simulador de prévia",
    hint: "Necessário para toque e botões confiáveis. O Device Hub não pode controlar esse simulador enquanto estiver ativado.",
    limited:
      "O Amble não está controlando este simulador, então o toque e os botões podem ser limitados.",
  },
  ru: {
    section: "Симулятор предпросмотра",
    label: "Разрешить Amble управлять симулятором предпросмотра",
    hint: "Нужно для надёжной работы касаний и кнопок. Пока включено, Device Hub не может управлять этим симулятором.",
    limited:
      "Amble не управляет этим симулятором, поэтому касания и кнопки могут работать ограниченно.",
  },
  uk: {
    section: "Симулятор попереднього перегляду",
    label: "Дозволити Amble керувати симулятором попереднього перегляду",
    hint: "Потрібно для надійної роботи дотиків і кнопок. Поки ввімкнено, Device Hub не може керувати цим симулятором.",
    limited: "Amble не керує цим симулятором, тому дотики та кнопки можуть працювати обмежено.",
  },
  "zh-CN": {
    section: "预览模拟器",
    label: "允许 Amble 控制预览模拟器",
    hint: "要让触控和按钮可靠工作需要开启。开启期间，Device Hub 无法控制该模拟器。",
    limited: "Amble 未控制此模拟器，触控和按钮可能受限。",
  },
} as const;
