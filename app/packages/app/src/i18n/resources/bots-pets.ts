/**
 * Pets roster and Bot look strings for every supported locale. `{{name}}` is a Bot's name and
 * `{{status}}` its status line ("Waiting for your approval"): shown as they are, never translated.
 * Bot stays "Bot" in every language. Stage 3 Phase B2 (ADR-0164).
 */
export const botsPetsResources = {
  en: {
    look: {
      title: "How Bots look",
      hint: "One look for every Bot on this device. A Bot keeps its own pet and picks it back up when the look is Pet.",
      pet: "Pet",
      petHint: "Each Bot shows its pet or character.",
      orb: "Orb",
      orbHint: "Each Bot shows a coloured orb that stays the same for that Bot.",
      unknown:
        "A look saved by another version of Amble is not available here. Bots show as Pet until you choose one.",
      pickerNote:
        "Bots show as orbs on this device. This pet appears when the look is set to Pet in Bots settings.",
    },
    roster: {
      show: "Show {{name}}. {{status}}",
      showPlain: "Show {{name}}",
      current: "Current bot",
      teamChats: "Team chats",
      yourBots: "Your Bots",
    },
  },
  ar: {
    look: {
      title: "مظهر Bots",
      hint: "مظهر واحد لكل Bot على هذا الجهاز. يحتفظ كل Bot بحيوانه الخاص ويعود إليه عندما يكون المظهر حيوانًا.",
      pet: "حيوان",
      petHint: "يعرض كل Bot حيوانه أو شخصيته.",
      orb: "كرة",
      orbHint: "يعرض كل Bot كرة ملونة تبقى كما هي لذلك الـ Bot.",
      unknown:
        "مظهر محفوظ من إصدار آخر من Amble غير متاح هنا. تظهر Bots بمظهر الحيوان إلى أن تختار مظهرًا.",
      pickerNote:
        "تظهر Bots ككرات على هذا الجهاز. يظهر هذا الحيوان عندما يكون المظهر حيوانًا في إعدادات Bots.",
    },
    roster: {
      show: "عرض {{name}}. {{status}}",
      showPlain: "عرض {{name}}",
      current: "الـ Bot الحالي",
      teamChats: "محادثات الفريق",
      yourBots: "Bots الخاصة بك",
    },
  },
  es: {
    look: {
      title: "Aspecto de los Bots",
      hint: "Un solo aspecto para todos los Bots de este dispositivo. Cada Bot conserva su mascota y la recupera cuando el aspecto es Mascota.",
      pet: "Mascota",
      petHint: "Cada Bot muestra su mascota o personaje.",
      orb: "Esfera",
      orbHint: "Cada Bot muestra una esfera de color que siempre es la misma para ese Bot.",
      unknown:
        "Un aspecto guardado por otra versión de Amble no está disponible aquí. Los Bots se muestran como Mascota hasta que elijas uno.",
      pickerNote:
        "Los Bots se muestran como esferas en este dispositivo. Esta mascota aparece cuando el aspecto es Mascota en los ajustes de Bots.",
    },
    roster: {
      show: "Mostrar {{name}}. {{status}}",
      showPlain: "Mostrar {{name}}",
      current: "Bot actual",
      teamChats: "Chats de equipo",
      yourBots: "Tus Bots",
    },
  },
  fr: {
    look: {
      title: "Apparence des Bots",
      hint: "Une seule apparence pour tous les Bots de cet appareil. Chaque Bot garde sa mascotte et la retrouve quand l’apparence est Mascotte.",
      pet: "Mascotte",
      petHint: "Chaque Bot affiche sa mascotte ou son personnage.",
      orb: "Orbe",
      orbHint: "Chaque Bot affiche une orbe colorée qui reste la même pour ce Bot.",
      unknown:
        "Une apparence enregistrée par une autre version d’Amble n’est pas disponible ici. Les Bots s’affichent en Mascotte tant que vous n’en choisissez pas une.",
      pickerNote:
        "Les Bots s’affichent en orbes sur cet appareil. Cette mascotte apparaît quand l’apparence est Mascotte dans les réglages des Bots.",
    },
    roster: {
      show: "Afficher {{name}}. {{status}}",
      showPlain: "Afficher {{name}}",
      current: "Bot actuel",
      teamChats: "Discussions d’équipe",
      yourBots: "Vos Bots",
    },
  },
  ja: {
    look: {
      title: "Bot の見た目",
      hint: "この端末のすべての Bot に共通の見た目です。各 Bot は自分のペットを保持し、見た目がペットのときに再び表示されます。",
      pet: "ペット",
      petHint: "各 Bot がペットまたはキャラクターで表示されます。",
      orb: "オーブ",
      orbHint: "各 Bot が、その Bot ごとに変わらない色のオーブで表示されます。",
      unknown:
        "別のバージョンの Amble で保存された見た目はここでは利用できません。選択するまで Bot はペットで表示されます。",
      pickerNote:
        "この端末では Bot がオーブで表示されています。Bot 設定で見た目をペットにすると、このペットが表示されます。",
    },
    roster: {
      show: "{{name}} を表示。{{status}}",
      showPlain: "{{name}} を表示",
      current: "現在の Bot",
      teamChats: "チームチャット",
      yourBots: "あなたの Bot",
    },
  },
  ko: {
    look: {
      title: "Bot 모양",
      hint: "이 기기의 모든 Bot에 하나의 모양을 적용합니다. 각 Bot은 자신의 펫을 유지하며 모양이 펫일 때 다시 표시됩니다.",
      pet: "펫",
      petHint: "각 Bot이 펫 또는 캐릭터로 표시됩니다.",
      orb: "오브",
      orbHint: "각 Bot이 그 Bot마다 항상 같은 색 오브로 표시됩니다.",
      unknown:
        "다른 버전의 Amble에서 저장한 모양은 여기서 사용할 수 없습니다. 선택하기 전까지 Bot은 펫으로 표시됩니다.",
      pickerNote:
        "이 기기에서 Bot이 오브로 표시됩니다. Bot 설정에서 모양을 펫으로 바꾸면 이 펫이 표시됩니다.",
    },
    roster: {
      show: "{{name}} 보기. {{status}}",
      showPlain: "{{name}} 보기",
      current: "현재 Bot",
      teamChats: "팀 채팅",
      yourBots: "내 Bot",
    },
  },
  "pt-BR": {
    look: {
      title: "Aparência dos Bots",
      hint: "Uma só aparência para todos os Bots neste dispositivo. Cada Bot mantém seu mascote e o recupera quando a aparência é Mascote.",
      pet: "Mascote",
      petHint: "Cada Bot mostra seu mascote ou personagem.",
      orb: "Esfera",
      orbHint: "Cada Bot mostra uma esfera colorida que continua a mesma para esse Bot.",
      unknown:
        "Uma aparência salva por outra versão do Amble não está disponível aqui. Os Bots aparecem como Mascote até você escolher uma.",
      pickerNote:
        "Os Bots aparecem como esferas neste dispositivo. Este mascote aparece quando a aparência é Mascote nas configurações dos Bots.",
    },
    roster: {
      show: "Mostrar {{name}}. {{status}}",
      showPlain: "Mostrar {{name}}",
      current: "Bot atual",
      teamChats: "Chats da equipe",
      yourBots: "Seus Bots",
    },
  },
  ru: {
    look: {
      title: "Внешний вид Bot",
      hint: "Один внешний вид для всех Bot на этом устройстве. Каждый Bot сохраняет своего питомца и снова показывает его, когда выбран вид «Питомец».",
      pet: "Питомец",
      petHint: "Каждый Bot показывается как питомец или персонаж.",
      orb: "Шар",
      orbHint: "Каждый Bot показывается цветным шаром, который для этого Bot всегда один и тот же.",
      unknown:
        "Вид, сохранённый другой версией Amble, здесь недоступен. Bot показываются как питомцы, пока вы не выберете вид.",
      pickerNote:
        "На этом устройстве Bot показываются шарами. Этот питомец появится, когда в настройках Bot выбран вид «Питомец».",
    },
    roster: {
      show: "Показать {{name}}. {{status}}",
      showPlain: "Показать {{name}}",
      current: "Текущий Bot",
      teamChats: "Командные чаты",
      yourBots: "Ваши Bots",
    },
  },
  uk: {
    look: {
      title: "Вигляд Bot",
      hint: "Один вигляд для всіх Bot на цьому пристрої. Кожен Bot зберігає свого улюбленця і знову показує його, коли вибрано вигляд «Улюбленець».",
      pet: "Улюбленець",
      petHint: "Кожен Bot показується як улюбленець або персонаж.",
      orb: "Куля",
      orbHint: "Кожен Bot показується кольоровою кулею, яка для цього Bot завжди та сама.",
      unknown:
        "Вигляд, збережений іншою версією Amble, тут недоступний. Bot показуються як улюбленці, доки ви не виберете вигляд.",
      pickerNote:
        "На цьому пристрої Bot показуються кулями. Цей улюбленець з’явиться, коли в налаштуваннях Bot вибрано вигляд «Улюбленець».",
    },
    roster: {
      show: "Показати {{name}}. {{status}}",
      showPlain: "Показати {{name}}",
      current: "Поточний Bot",
      teamChats: "Командні чати",
      yourBots: "Ваші Bots",
    },
  },
  "zh-CN": {
    look: {
      title: "Bot 外观",
      hint: "此设备上所有 Bot 使用同一种外观。每个 Bot 保留自己的宠物，外观为宠物时会重新显示。",
      pet: "宠物",
      petHint: "每个 Bot 显示自己的宠物或角色。",
      orb: "球体",
      orbHint: "每个 Bot 显示一个彩色球体，同一个 Bot 的球体始终不变。",
      unknown: "其他版本的 Amble 保存的外观在此不可用。在你选择之前，Bot 会显示为宠物。",
      pickerNote: "此设备上的 Bot 显示为球体。在 Bots 设置中将外观设为宠物后，将显示此宠物。",
    },
    roster: {
      show: "显示 {{name}}。{{status}}",
      showPlain: "显示 {{name}}",
      current: "当前 Bot",
      teamChats: "团队聊天",
      yourBots: "你的 Bot",
    },
  },
} as const;
