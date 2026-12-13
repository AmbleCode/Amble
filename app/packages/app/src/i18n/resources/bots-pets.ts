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
      orbHint:
        "Each Bot shows a coloured orb that stays the same for that Bot.",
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
      orbHint:
        "Cada Bot muestra una esfera de color que siempre es la misma para ese Bot.",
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
      orbHint:
        "Chaque Bot affiche une orbe colorée qui reste la même pour ce Bot.",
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
      orbHint:
        "Cada Bot mostra uma esfera colorida que continua a mesma para esse Bot.",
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
      orbHint:
        "Каждый Bot показывается цветным шаром, который для этого Bot всегда один и тот же.",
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
      orbHint:
        "Кожен Bot показується кольоровою кулею, яка для цього Bot завжди та сама.",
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
      unknown:
        "其他版本的 Amble 保存的外观在此不可用。在你选择之前，Bot 会显示为宠物。",
      pickerNote:
        "此设备上的 Bot 显示为球体。在 Bots 设置中将外观设为宠物后，将显示此宠物。",
    },
    roster: {
      show: "显示 {{name}}。{{status}}",
      showPlain: "显示 {{name}}",
      current: "当前 Bot",
      teamChats: "团队聊天",
      yourBots: "你的 Bot",
    },
  },
  de: {
    look: {
      title: "Wie Bots aussieht",
      hint: "Ein Blick für jedes Bot auf diesem Gerät. Ein Bot behält sein eigenes Haustier und holt es wieder hoch, wenn der Look „Haustier“ ist.",
      pet: "Haustier",
      petHint: "Jedes Bot zeigt sein Haustier oder seinen Charakter.",
      orb: "Kugel",
      orbHint:
        "Jedes Bot zeigt eine farbige Kugel, die für dieses Bot gleich bleibt.",
      unknown:
        "Ein von einer anderen Version von Amble gespeicherter Look ist hier nicht verfügbar. Bots als Haustier anzeigen, bis Sie eines auswählen.",
      pickerNote:
        "Bots werden auf diesem Gerät als Kugeln angezeigt. Dieses Haustier erscheint, wenn das Aussehen in den Bots-Einstellungen auf „Haustier“ eingestellt ist.",
    },
    roster: {
      show: "{{name}} anzeigen. {{status}}",
      showPlain: "Zeige {{name}}",
      current: "Aktueller Bot",
      teamChats: "Team-Chats",
      yourBots: "Ihr Bots",
    },
  },
  id: {
    look: {
      title: "Bagaimana Bots terlihat",
      hint: "Satu pencarian untuk setiap Bot di perangkat ini. A Bot memelihara hewan peliharaannya sendiri dan mengambilnya kembali ketika tampilannya adalah Hewan Peliharaan.",
      pet: "Peliharaan",
      petHint: "Setiap Bot menunjukkan hewan peliharaan atau karakternya.",
      orb: "Bola",
      orbHint:
        "Setiap Bot menunjukkan bola berwarna yang tetap sama untuk Bot itu.",
      unknown:
        "Tampilan yang disimpan oleh versi lain Amble tidak tersedia di sini. Bots tampilkan sebagai Hewan Peliharaan hingga Anda memilih salah satu.",
      pickerNote:
        "Bots ditampilkan sebagai bola di perangkat ini. Hewan peliharaan ini muncul ketika tampilan diatur ke Hewan Peliharaan di pengaturan Bots.",
    },
    roster: {
      show: "Tampilkan {{name}}. {{status}}",
      showPlain: "Tampilkan {{name}}",
      current: "Bot saat ini",
      teamChats: "Obrolan tim",
      yourBots: "Bots Anda",
    },
  },
  it: {
    look: {
      title: "Come appaiono Bots.",
      hint: "Uno sguardo per ogni Bot su questo dispositivo. Un Bot tiene il proprio animale domestico e lo riprende quando l'aspetto è Animale domestico.",
      pet: "Animale domestico",
      petHint: "Ogni Bot mostra il suo animale domestico o personaggio.",
      orb: "Sfera",
      orbHint:
        "Ciascuna Bot mostra una sfera colorata che rimane la stessa per quella Bot.",
      unknown:
        "Un look salvato da un'altra versione di Amble non è disponibile qui. Bots viene visualizzato come Animale domestico finché non ne scegli uno.",
      pickerNote:
        "Bots vengono visualizzati come sfere su questo dispositivo. Questo animale domestico viene visualizzato quando l'aspetto è impostato su Animale domestico nelle impostazioni Bots.",
    },
    roster: {
      show: "Mostra {{name}}. {{status}}",
      showPlain: "Mostra {{name}}",
      current: "Bot attuale",
      teamChats: "Chat di squadra",
      yourBots: "Il tuo Bots",
    },
  },
  pl: {
    look: {
      title: "Jak Bots wygląda",
      hint: "Jedno spojrzenie na każde Bot na tym urządzeniu. Bot trzyma swojego zwierzaka i podnosi go, gdy jego wygląd to Pet.",
      pet: "Zwierzak domowy",
      petHint: "Każde Bot pokazuje swojego zwierzaka lub postać.",
      orb: "Kula",
      orbHint:
        "Każde Bot przedstawia kolorową kulę, która pozostaje taka sama dla tej Bot.",
      unknown:
        "Wygląd zapisany przez inną wersję Amble nie jest tutaj dostępny. Bots pokazuj jako zwierzak, dopóki go nie wybierzesz.",
      pickerNote:
        "Bots są wyświetlane jako kule na tym urządzeniu. Ten zwierzak pojawia się, gdy jego wygląd jest ustawiony na Zwierzę w ustawieniach Bots.",
    },
    roster: {
      show: "Pokaż {{name}}. {{status}}",
      showPlain: "Pokaż {{name}}",
      current: "Aktualny bot",
      teamChats: "Czaty zespołowe",
      yourBots: "Twoje Bots",
    },
  },
  tr: {
    look: {
      title: "Bots nasıl görünüyor?",
      hint: "Bu cihazdaki her Bot için bir arama. Bir Bot kendi evcil hayvanını tutar ve görünüm Pet olduğunda onu geri alır.",
      pet: "Evcil Hayvan",
      petHint: "Her Bot kendi evcil hayvanını veya karakterini gösterir.",
      orb: "Küre",
      orbHint: "Her Bot, o Bot için aynı kalan renkli bir küreyi gösterir.",
      unknown:
        "Amble'nin başka bir sürümü tarafından kaydedilen bir görünüm burada mevcut değil. Bots siz bir tanesini seçinceye kadar Evcil Hayvan olarak gösterilecektir.",
      pickerNote:
        "Bots bu cihazda küreler halinde gösteriliyor. Bu evcil hayvan, Bots ayarlarında görünüm Evcil Hayvan olarak ayarlandığında görünür.",
    },
    roster: {
      show: "{{name}}'ı göster. {{status}}",
      showPlain: "{{name}}'ı göster",
      current: "Mevcut bot",
      teamChats: "Takım sohbetleri",
      yourBots: "Senin Bots",
    },
  },
  "zh-TW": {
    look: {
      title: "Bots 看起來如何",
      hint: "在此裝置上查看每個 Bot。 Bot 擁有自己的寵物，並在外觀為寵物時將其撿起。",
      pet: "寵物",
      petHint: "每個 Bot 顯示其寵物或角色。",
      orb: "寶珠",
      orbHint: "每個 Bot 顯示一個彩色球體，該球體與 Bot 保持相同。",
      unknown:
        "A look saved by another version of Amble is not available here. Bots show as Pet until you choose one.",
      pickerNote:
        "Bots show as orbs on this device. This pet appears when the look is set to Pet in Bots settings.",
    },
    roster: {
      show: "顯示{{name}}。 {{status}}",
      showPlain: "顯示 {{name}}",
      current: "當前機器人",
      teamChats: "團隊聊天",
      yourBots: "你的Bots",
    },
  },
} as const;
