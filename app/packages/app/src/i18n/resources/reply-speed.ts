// Reply speed (tokens per second under a reply), in every supported locale.
export const replySpeedResources = {
  en: {
    setting: "Show reply speed",
    hint: "Shows tokens per second under a reply when the agent software reports it (Pi, OMP and OpenCode 2). Kept on this device.",
    value: "~{{rate}} tok/s",
    spoken: "Written at about {{rate}} tokens per second",
  },
  ar: {
    setting: "إظهار سرعة الرد",
    hint: "يعرض عدد الرموز في الثانية أسفل الرد عندما يبلّغ عنه برنامج الوكيل (Pi وOMP وOpenCode 2). يُحفظ على هذا الجهاز.",
    value: "~{{rate}} رمز/ث",
    spoken: "كُتب بنحو {{rate}} رمزًا في الثانية",
  },
  es: {
    setting: "Mostrar la velocidad de respuesta",
    hint: "Muestra los tokens por segundo bajo una respuesta cuando el software del agente los informa (Pi, OMP y OpenCode 2). Se guarda en este dispositivo.",
    value: "~{{rate}} tok/s",
    spoken: "Escrita a unos {{rate}} tokens por segundo",
  },
  fr: {
    setting: "Afficher la vitesse de réponse",
    hint: "Affiche les jetons par seconde sous une réponse quand le logiciel de l’agent les communique (Pi, OMP et OpenCode 2). Réglage conservé sur cet appareil.",
    value: "~{{rate}} tok/s",
    spoken: "Rédigée à environ {{rate}} jetons par seconde",
  },
  ja: {
    setting: "返信速度を表示",
    hint: "エージェントのソフトウェアが報告する場合（Pi、OMP、OpenCode 2）、返信の下に1秒あたりのトークン数を表示します。この端末に保存されます。",
    value: "約{{rate}} tok/s",
    spoken: "毎秒約{{rate}}トークンで書かれました",
  },
  ko: {
    setting: "답변 속도 표시",
    hint: "에이전트 소프트웨어가 보고하는 경우(Pi, OMP, OpenCode 2) 답변 아래에 초당 토큰 수를 표시합니다. 이 기기에 저장됩니다.",
    value: "~{{rate}} tok/s",
    spoken: "초당 약 {{rate}}토큰으로 작성됨",
  },
  "pt-BR": {
    setting: "Mostrar a velocidade da resposta",
    hint: "Mostra os tokens por segundo abaixo de uma resposta quando o software do agente informa esse valor (Pi, OMP e OpenCode 2). Fica salvo neste dispositivo.",
    value: "~{{rate}} tok/s",
    spoken: "Escrita a cerca de {{rate}} tokens por segundo",
  },
  ru: {
    setting: "Показывать скорость ответа",
    hint: "Показывает число токенов в секунду под ответом, когда его сообщает программа агента (Pi, OMP и OpenCode 2). Хранится на этом устройстве.",
    value: "~{{rate}} ток/с",
    spoken: "Скорость написания: около {{rate}} токенов в секунду",
  },
  uk: {
    setting: "Показувати швидкість відповіді",
    hint: "Показує кількість токенів за секунду під відповіддю, коли її повідомляє програма агента (Pi, OMP та OpenCode 2). Зберігається на цьому пристрої.",
    value: "~{{rate}} ток/с",
    spoken: "Швидкість написання: близько {{rate}} токенів за секунду",
  },
  "zh-CN": {
    setting: "显示回复速度",
    hint: "当智能体软件提供该数据时（Pi、OMP 和 OpenCode 2），在回复下方显示每秒令牌数。仅保存在本设备上。",
    value: "约 {{rate}} tok/s",
    spoken: "生成速度约为每秒 {{rate}} 个令牌",
  },
} as const;
