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
  de: {
    setting: "Antwortgeschwindigkeit anzeigen",
    hint: "Zeigt Token pro Sekunde unter einer Antwort an, wenn die Agent-Software diese meldet (Pi, OMP und OpenCode 2). Auf diesem Gerät gespeichert.",
    value: "~{{rate}} tok/s",
    spoken: "Geschrieben mit etwa {{rate}} Token pro Sekunde",
  },
  id: {
    setting: "Tampilkan kecepatan balasan",
    hint: "Menampilkan token per detik di bawah balasan ketika perangkat lunak agen melaporkannya (Pi, OMP dan OpenCode 2). Disimpan di perangkat ini.",
    value: "~{{rate}} tok/dtk",
    spoken: "Ditulis dengan kecepatan sekitar {{rate}} token per detik",
  },
  it: {
    setting: "Mostra la velocità di risposta",
    hint: "Mostra i token al secondo sotto una risposta quando il software dell'agente lo segnala (Pi, OMP e OpenCode 2). Conservato su questo dispositivo.",
    value: "~{{rate}} tok/s",
    spoken: "Scritto a circa {{rate}} token al secondo",
  },
  pl: {
    setting: "Pokaż szybkość odpowiedzi",
    hint: "Pokazuje tokeny na sekundę w ramach odpowiedzi, gdy oprogramowanie agenta zgłasza to (Pi, OMP i OpenCode 2). Przechowywane na tym urządzeniu.",
    value: "~{{rate}} tok/s",
    spoken: "Zapisywane z szybkością około {{rate}} tokenów na sekundę",
  },
  tr: {
    setting: "Yanıt hızını göster",
    hint: "Aracı yazılımı bunu bildirdiğinde yanıtın altında saniye başına belirteçleri gösterir (Pi, OMP ve OpenCode 2). Bu cihazda tutuldu.",
    value: "~{{rate}} tok/sn",
    spoken: "Saniyede yaklaşık {{rate}} jetonla yazıldı",
  },
  "zh-TW": {
    setting: "顯示回復速度",
    hint: "當代理軟體報告時，在回復下顯示每秒的令牌數（Pi、OMP 和 OpenCode 2）。保留在此設備上。",
    value: "~{{rate}} 托克/秒",
    spoken: "每秒寫入約 {{rate}} 個令牌",
  },
} as const;
