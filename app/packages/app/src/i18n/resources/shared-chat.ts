import type { SupportedLocale } from "../locales";
import { ar, ja, ko, zhCN } from "./shared-chat-translations-asia";
import { es, fr, ptBR, ru, uk } from "./shared-chat-translations-europe";

// Sharing one chat through a link (ADR-0357, ADR-0385). The translations have not been reviewed
// by native speakers.
const en = {
  menu: "Share this chat",
  title: "Share this chat",
  can: "Anyone with the link can join in the Amble app, read this chat's whole history and send messages to this agent. The history includes thinking, commands, their output and file contents.",
  cannot:
    "In the app they can't answer permission requests, change the model, mode or settings, or open other chats. Through the agent they may reach whatever its tools allow.",
  warningTitle: "Check before you share",
  warning:
    "Anyone who gets this link can read this chat's history, including files and command output, which may contain secrets. They can make the agent run commands and read or change files on this computer until the link expires or you stop sharing. Depending on the agent and its mode, it may do this without asking you.",
  currentMode: "This chat's permission mode is now {{mode}}.",
  warningAfter:
    "Stopping sharing ends the current reply. It doesn't undo changes, or stop background programs, schedules or other agents already started.",
  approvals:
    "When the agent does ask, only a person using your Amble app can allow it. An agent that can run commands on this computer could get around that.",
  confirmTitle: "Create a link for this chat?",
  confirm: "I understand, create link",
  timing:
    "Up to 8 people can be connected at once. The link ends after 7 days unless you renew it. Closing or archiving this chat ends sharing.",
  create: "Create link",
  creating: "Creating...",
  link: "Link",
  linkHint:
    "Send it privately. It is shown once. To join, paste it into Amble under Add computer, Join a shared chat.",
  copy: "Copy link",
  copied: "Link copied",
  lanOnly:
    "People must be on your local network. Turn on remote access for them to connect from elsewhere.",
  nobody: "Nobody is connected. The link ends {{time}}.",
  here: "Connected: {{names}}. The link ends {{time}}.",
  renew: "Renew for 7 days",
  stop: "Stop sharing",
  done: "Done",
  ended: "Sharing ended.",
  bannerLink: "Anyone with the link can join this chat until {{time}}.",
  bannerShared: "Shared with {{names}}. The link ends {{time}}.",
  bannerEnding: "The share link ends soon, {{time}}. Renew to keep it.",
  bannerExpired: "The share link expired.",
  bannerClosed: "Sharing ended because this chat was closed.",
  bannerAttempts: "Sharing ended after too many wrong attempts to join.",
  bannerEnded: "Sharing ended.",
  manage: "Manage",
  closeTitle: "End sharing?",
  closeMessage:
    "This chat is shared. Closing it ends sharing and disconnects anyone who joined.",
  archiveMessage:
    "This chat is shared. Archiving it ends sharing and disconnects anyone who joined.",
  workspaceMessage:
    "A chat here is shared. Archiving the workspace ends sharing and disconnects anyone who joined.",
  manyMessage:
    "{{count}} of these chats are shared. Continuing ends sharing and disconnects anyone who joined.",
  confirmEnd: "End sharing and continue",
  cancel: "Cancel",
  closeFailed:
    "Sharing could not be ended, so nothing was closed. Check this computer's connection. (WORKSPACE_SHARE_UNAVAILABLE)",
  reasonParent: "This chat reports to another agent, so it can't be shared.",
  reasonManaged: "Bot and Manager chats can't be shared.",
  reasonShared: "This chat is already shared.",
  reasonWorkspace: "The workspace isn't available.",
  reasonNoRoute:
    "Turn on local network or remote access on this computer first.",
  reasonPlan: "Sharing a chat needs a paid plan on this computer.",
  reasonLimit: "Too many chats are shared. Stop sharing one first.",
  failed: "Sharing could not be updated. ({{code}})",
  guestTitle: "Shared chat",
  joinOption: "Join a shared chat",
  joinOptionHint: "Paste a link to one chat on someone's computer.",
  joinIntro: "Paste the link you were sent.",
  joinPlaceholder: "Shared chat link",
  yourName: "Your name (optional)",
  join: "Join",
  joining: "Connecting...",
  openBefore: "This link was set to end {{time}}.",
  saved: "Your shared chats",
  sectionTitle: "Shared chats",
  empty: "No shared chats yet. Join one with a link.",
  open: "Open",
  remove: "Remove",
  back: "Back",
  statusIdle: "Ready",
  statusWorking: "Working...",
  statusWaiting: "Waiting for the owner to answer a request",
  statusError: "The agent hit an error",
  statusUnavailable: "Unavailable",
  statusOffline: "Not connected. Retrying...",
  you: "You",
  owner: "Owner",
  agent: "Agent",
  thinking: "Thinking",
  todo: "To-do",
  toolRunning: "Running",
  toolCompleted: "Finished",
  toolFailed: "Failed",
  toolCanceled: "Canceled",
  showDetails: "Show details",
  hideDetails: "Hide details",
  showAll: "Show all {{count}} lines",
  truncated: "Cut here. The rest isn't sent.",
  people: "Here now: {{names}}",
  appearAs: "You appear as {{name}}",
  changeName: "Change name",
  saveName: "Save name",
  messagePlaceholder: "Message the agent",
  send: "Send",
  guestEnding: "This link ends soon, {{time}}.",
  endedTitle: "This shared chat has ended",
  endedMessage: "The owner stopped sharing, or closed or archived the chat.",
  expiredTitle: "This link has expired",
  expiredMessage: "Ask the owner for a new link.",
  invalidInvitation:
    "This link doesn't work. It may be incomplete or no longer exist. (WORKSPACE_SHARE_INVITATION_INVALID)",
  guestsFull:
    "This link already has 8 people connected. (WORKSPACE_SHARE_GUESTS_FULL)",
  sendWaiting:
    "The agent is waiting for the owner to answer a request. Send again afterwards.",
  sendLimited: "Too many messages. Wait a minute.",
  unreachable:
    "Could not reach the other computer. Check that it is on and online. (WORKSPACE_SHARE_UNAVAILABLE)",
  guestFailed: "Something went wrong. ({{code}})",
  accessLabel: "Access",
  viewOnly: "View only",
  viewOnlyHint: "They can read this chat live. They can't send messages.",
  canSend: "Can send messages",
  canSendHint:
    "They can message the agent. They can't approve requests or change settings.",
  durationLabel: "Link lasts",
  durationHour: "1 hour",
  durationDay: "1 day",
  durationWeek: "7 days",
  detailsTitle: "What they can see and do",
  seesHistory:
    "Read this chat's whole history, live, including commands, their output and file contents. These can contain secrets.",
  canRunCommands:
    "Send messages that can make the agent run commands and read or change files on this computer.",
  onlyYouApprove: "Only you, in your own Amble app, can allow a request.",
  cannotDo:
    "They can't answer permission requests, change the model, mode or settings, or open other chats, files or terminals.",
  limitsLine:
    "Up to 8 people at once. Closing or archiving this chat ends sharing.",
  modeBadge: "Permission mode: {{mode}}. The agent may act without asking.",
  viewOnlyNotice: "View only. You can read this chat but not send messages.",
  renewLink: "Renew link",
  viewOnlyUnsupported:
    "This computer's Amble is too old to make view-only links. Update it first. (WORKSPACE_SHARE_VIEW_ONLY_UNSUPPORTED)",
  viewOnlyOlder:
    "This computer's Amble is too old to make view-only links, so links here can send messages. Update it to get view only.",
  modeTagView: "View only",
  modeTagSend: "Can send",
  sidebarGroup: "Shared",
  leave: "Leave",
  draftEnding: "This chat ends {{time}}. Copy your unsent message if you want to keep it.",
  draftKept: "“{{title}}” ended before this message was sent:",
  copyDraft: "Copy message",
  draftCopied: "Message copied",
  endedToast: "“{{title}}” is no longer shared.",
};

export type SharedChatCopy = typeof en;
export type SharedChatKey = keyof SharedChatCopy;

export const sharedChatResources: Record<SupportedLocale, SharedChatCopy> = {
  en,
  ar,
  es,
  fr,
  ja,
  ko,
  "pt-BR": ptBR,
  ru,
  uk,
  "zh-CN": zhCN,
  de: {
    menu: "Teilen Sie diesen Chat",
    title: "Teilen Sie diesen Chat",
    can: "Jeder, der über den Link verfügt, kann der Amble-App beitreten, den gesamten Verlauf dieses Chats lesen und Nachrichten an diesen Agenten senden. Der Verlauf umfasst Gedanken, Befehle, deren Ausgabe und Dateiinhalte.",
    cannot:
      "In der App können sie keine Berechtigungsanfragen beantworten, das Modell, den Modus oder die Einstellungen nicht ändern oder andere Chats öffnen. Über den Agenten können sie alles erreichen, was seine Tools ermöglichen.",
    warningTitle: "Überprüfen Sie es, bevor Sie es teilen",
    warning:
      "Jeder, der diesen Link erhält, kann den Verlauf dieses Chats lesen, einschließlich Dateien und Befehlsausgaben, die möglicherweise Geheimnisse enthalten. Sie können den Agenten dazu veranlassen, Befehle auszuführen und Dateien auf diesem Computer zu lesen oder zu ändern, bis der Link abläuft oder Sie die Freigabe beenden. Abhängig vom Agenten und seinem Modus kann es sein, dass er dies tut, ohne Sie zu fragen.",
    currentMode: "Der Berechtigungsmodus dieses Chats ist jetzt {{mode}}.",
    warningAfter:
      "Wenn Sie das Teilen beenden, wird die aktuelle Antwort beendet. Änderungen werden nicht rückgängig gemacht und Hintergrundprogramme, Zeitpläne oder andere bereits gestartete Agenten werden nicht gestoppt.",
    approvals:
      "Wenn der Agent fragt, kann nur eine Person, die Ihre Amble-App verwendet, dies zulassen. Ein Agent, der Befehle auf diesem Computer ausführen kann, könnte das umgehen.",
    confirmTitle: "Einen Link für diesen Chat erstellen?",
    confirm: "Ich verstehe, Link erstellen",
    timing:
      "Bis zu 8 Personen können gleichzeitig verbunden werden. Der Link endet nach 7 Tagen, sofern Sie ihn nicht erneuern. Durch das Schließen oder Archivieren dieses Chats wird die Freigabe beendet.",
    create: "Verknüpfung erstellen",
    creating: "Erstellen...",
    link: "Link",
    linkHint:
      "Senden Sie es privat. Es wird einmal angezeigt. Um beizutreten, fügen Sie es in Amble unter „Computer hinzufügen“ und „An einem gemeinsamen Chat teilnehmen“ ein.",
    copy: "Link kopieren",
    copied: "Link kopiert",
    lanOnly:
      "Die Personen müssen sich in Ihrem lokalen Netzwerk befinden. Aktivieren Sie den Fernzugriff, damit sie von anderswo aus eine Verbindung herstellen können.",
    nobody: "Niemand ist verbunden. Der Link endet {{time}}.",
    here: "Verbunden: {{names}}. Der Link endet {{time}}.",
    renew: "Für 7 Tage verlängern",
    stop: "Hören Sie auf zu teilen",
    done: "Fertig",
    ended: "Die Freigabe wurde beendet.",
    bannerLink:
      "Jeder mit dem Link kann bis zum {{time}} diesem Chat beitreten.",
    bannerShared: "Geteilt mit {{names}}. Der Link endet {{time}}.",
    bannerEnding:
      "Der Freigabelink endet bald, {{time}}. Erneuern, um es zu behalten.",
    bannerExpired: "Der Freigabelink ist abgelaufen.",
    bannerClosed:
      "Die Freigabe wurde beendet, da dieser Chat geschlossen wurde.",
    bannerAttempts:
      "Die Freigabe wurde nach zu vielen falschen Beitrittsversuchen beendet.",
    bannerEnded: "Die Freigabe wurde beendet.",
    manage: "Verwalten",
    closeTitle: "Teilen beenden?",
    closeMessage:
      "Dieser Chat wird geteilt. Durch das Schließen wird die Freigabe beendet und alle Teilnehmer werden getrennt.",
    archiveMessage:
      "Dieser Chat wird geteilt. Durch die Archivierung wird die Freigabe beendet und die Verbindung aller Teilnehmer getrennt.",
    workspaceMessage:
      "Ein Chat hier wird geteilt. Durch die Archivierung des Arbeitsbereichs wird die Freigabe beendet und alle Beitrittsteilnehmer werden getrennt.",
    manyMessage:
      "{{count}} dieser Chats werden geteilt. Wenn Sie fortfahren, wird die Freigabe beendet und alle Teilnehmer werden getrennt.",
    confirmEnd: "Beenden Sie die Freigabe und fahren Sie fort",
    cancel: "Abbrechen",
    closeFailed:
      "Die Freigabe konnte nicht beendet werden, daher wurde nichts geschlossen. Überprüfen Sie die Verbindung dieses Computers. (WORKSPACE_SHARE_UNAVAILABLE)",
    reasonParent:
      "Dieser Chat ist einem anderen Agenten unterstellt und kann daher nicht geteilt werden.",
    reasonManaged: "Bot- und Manager-Chats können nicht geteilt werden.",
    reasonShared: "Dieser Chat ist bereits geteilt.",
    reasonWorkspace: "Der Arbeitsbereich ist nicht verfügbar.",
    reasonNoRoute:
      "Aktivieren Sie zuerst das lokale Netzwerk oder den Fernzugriff auf diesem Computer.",
    reasonPlan:
      "Für das Teilen eines Chats ist ein kostenpflichtiger Plan auf diesem Computer erforderlich.",
    reasonLimit:
      "Es werden zu viele Chats geteilt. Hören Sie zuerst auf, eines zu teilen.",
    failed: "Die Freigabe konnte nicht aktualisiert werden. ({{code}})",
    guestTitle: "Geteilter Chat",
    joinOption: "Nehmen Sie an einem gemeinsamen Chat teil",
    joinOptionHint:
      "Fügen Sie einen Link zu einem Chat auf dem Computer einer anderen Person ein.",
    joinIntro: "Fügen Sie den Link ein, den Sie erhalten haben.",
    joinPlaceholder: "Geteilter Chat-Link",
    yourName: "Ihr Name (optional)",
    join: "Verbinden",
    joining: "Verbinden...",
    openBefore: "Dieser Link wurde auf Ende {{time}} gesetzt.",
    saved: "Ihre geteilten Chats",
    sectionTitle: "Geteilte Chats",
    empty: "Noch keine geteilten Chats. Treten Sie einem mit einem Link bei.",
    open: "Öffnen",
    remove: "Entfernen",
    back: "Zurück",
    statusIdle: "Bereit",
    statusWorking: "Arbeiten...",
    statusWaiting: "Warten auf die Antwort des Eigentümers auf eine Anfrage",
    statusError: "Der Agent hat einen Fehler festgestellt",
    statusUnavailable: "Nicht verfügbar",
    statusOffline: "Nicht verbunden. Erneuter Versuch...",
    you: "Du",
    owner: "Eigentümer",
    agent: "Agent",
    thinking: "Denkt nach",
    todo: "Zu erledigen",
    toolRunning: "Läuft",
    toolCompleted: "Abgeschlossen",
    toolFailed: "fehlgeschlagen",
    toolCanceled: "Abgesagt",
    showDetails: "Details anzeigen",
    hideDetails: "Details ausblenden",
    showAll: "Alle {{count}} Zeilen anzeigen",
    truncated: "Hier schneiden. Der Rest wird nicht gesendet.",
    people: "Jetzt hier: {{names}}",
    appearAs: "Sie erscheinen als {{name}}",
    changeName: "Namen ändern",
    saveName: "Namen speichern",
    messagePlaceholder: "Schreiben Sie dem Agenten eine Nachricht",
    send: "Senden",
    guestEnding: "Dieser Link endet bald, {{time}}.",
    endedTitle: "Dieser gemeinsame Chat ist beendet",
    endedMessage:
      "Der Eigentümer hat die Freigabe beendet oder den Chat geschlossen oder archiviert.",
    expiredTitle: "Dieser Link ist abgelaufen",
    expiredMessage: "Bitten Sie den Eigentümer um einen neuen Link.",
    invalidInvitation:
      "Dieser Link funktioniert nicht. Möglicherweise ist es unvollständig oder existiert nicht mehr. (WORKSPACE_SHARE_INVITATION_INVALID)",
    guestsFull:
      "Mit diesem Link sind bereits 8 Personen verbunden. (WORKSPACE_SHARE_GUESTS_FULL)",
    sendWaiting:
      "Der Agent wartet darauf, dass der Eigentümer eine Anfrage beantwortet. Anschließend noch einmal senden.",
    sendLimited: "Zu viele Nachrichten. Warten Sie eine Minute.",
    unreachable:
      "Der andere Computer konnte nicht erreicht werden. Überprüfen Sie, ob es eingeschaltet und online ist. (WORKSPACE_SHARE_UNAVAILABLE)",
    guestFailed: "Etwas ist schief gelaufen. ({{code}})",
    accessLabel: "Zugang",
    viewOnly: "Nur ansehen",
    viewOnlyHint:
      "Sie können diesen Chat live lesen. Sie können keine Nachrichten senden.",
    canSend: "Kann Nachrichten senden",
    canSendHint:
      "Sie können dem Agenten eine Nachricht senden. Sie können keine Anfragen genehmigen oder Einstellungen ändern.",
    durationLabel: "Link dauert",
    durationHour: "1 Stunde",
    durationDay: "1 Tag",
    durationWeek: "7 Tage",
    detailsTitle: "Was sie sehen und tun können",
    seesHistory:
      "Lesen Sie den gesamten Verlauf dieses Chats live, einschließlich Befehlen, deren Ausgabe und Dateiinhalten. Diese können Geheimnisse enthalten.",
    canRunCommands:
      "Senden Sie Nachrichten, die den Agent dazu veranlassen können, Befehle auszuführen und Dateien auf diesem Computer zu lesen oder zu ändern.",
    onlyYouApprove:
      "Nur Sie können in Ihrer eigenen Amble-App eine Anfrage zulassen.",
    cannotDo:
      "Sie können keine Berechtigungsanfragen beantworten, das Modell, den Modus oder die Einstellungen nicht ändern oder andere Chats, Dateien oder Terminals öffnen.",
    limitsLine:
      "Bis zu 8 Personen gleichzeitig. Durch das Schließen oder Archivieren dieses Chats wird die Freigabe beendet.",
    modeBadge:
      "Berechtigungsmodus: {{mode}}. Der Agent kann ohne Aufforderung handeln.",
    viewOnlyNotice:
      "Nur ansehen. Sie können diesen Chat lesen, aber keine Nachrichten senden.",
    renewLink: "Link erneuern",
    viewOnlyUnsupported:
      "Amble dieses Computers ist zu alt, um schreibgeschützte Links zu erstellen. Aktualisieren Sie es zuerst. (WORKSPACE_SHARE_VIEW_ONLY_UNSUPPORTED)",
    viewOnlyOlder:
      "Der Amble dieses Computers ist zu alt, um schreibgeschützte Links zu erstellen, daher können Links hier Nachrichten senden. Aktualisieren Sie es, um nur Ansicht zu erhalten.",
    modeTagView: "Nur ansehen",
    modeTagSend: "Kann senden",
  },
  id: {
    menu: "Bagikan obrolan ini",
    title: "Bagikan obrolan ini",
    can: "Siapa pun yang memiliki tautan dapat bergabung dalam aplikasi Amble, membaca seluruh riwayat obrolan ini dan mengirim pesan ke agen ini. Sejarah mencakup pemikiran, perintah, keluarannya, dan isi file.",
    cannot:
      "Di dalam aplikasi mereka tidak dapat menjawab permintaan izin, mengubah model, mode atau pengaturan, atau membuka obrolan lainnya. Melalui agen mereka dapat menjangkau apa pun yang dimungkinkan oleh alatnya.",
    warningTitle: "Periksa sebelum Anda berbagi",
    warning:
      "Siapa pun yang mendapatkan tautan ini dapat membaca riwayat obrolan ini, termasuk file dan keluaran perintah, yang mungkin berisi rahasia. Mereka dapat membuat agen menjalankan perintah dan membaca atau mengubah file di komputer ini hingga tautannya kedaluwarsa atau Anda berhenti berbagi. Tergantung pada agen dan modusnya, ia mungkin melakukan ini tanpa bertanya kepada Anda.",
    currentMode: "Mode izin obrolan ini sekarang {{mode}}.",
    warningAfter:
      "Berhenti berbagi akan mengakhiri balasan saat ini. Itu tidak membatalkan perubahan, atau menghentikan program latar belakang, jadwal, atau agen lain yang sudah dimulai.",
    approvals:
      "Ketika agen memintanya, hanya orang yang menggunakan aplikasi Amble Anda yang dapat mengizinkannya. Agen yang dapat menjalankan perintah di komputer ini dapat menyiasatinya.",
    confirmTitle: "Buat tautan untuk obrolan ini?",
    confirm: "Saya mengerti, buat tautan",
    timing:
      "Hingga 8 orang dapat terhubung sekaligus. Tautan berakhir setelah 7 hari kecuali Anda memperbaruinya. Menutup atau mengarsipkan obrolan ini mengakhiri pembagian.",
    create: "Buat tautan",
    creating: "Membuat...",
    link: "Link",
    linkHint:
      "Kirimkan secara pribadi. Itu ditampilkan sekali. Untuk bergabung, tempelkan ke Amble di bawah Tambah komputer, Gabung ke obrolan bersama.",
    copy: "Salin Tautan",
    copied: "Tautan disalin",
    lanOnly:
      "Orang-orang harus berada di jaringan lokal Anda. Aktifkan akses jarak jauh agar mereka dapat terhubung dari tempat lain.",
    nobody: "Tidak ada yang terhubung. Tautan berakhir {{time}}.",
    here: "Terhubung: {{names}}. Tautan berakhir {{time}}.",
    renew: "Perpanjang selama 7 hari",
    stop: "Berhenti berbagi",
    done: "Selesai",
    ended: "Berbagi berakhir.",
    bannerLink:
      "Siapa pun yang memiliki tautan dapat bergabung dalam obrolan ini hingga {{time}}.",
    bannerShared: "Dibagikan dengan {{names}}. Tautan berakhir {{time}}.",
    bannerEnding:
      "Tautan berbagi akan segera berakhir, {{time}}. Perbarui untuk mempertahankannya.",
    bannerExpired: "Tautan berbagi telah kedaluwarsa.",
    bannerClosed: "Berbagi berakhir karena obrolan ini ditutup.",
    bannerAttempts:
      "Berbagi berakhir setelah terlalu banyak upaya yang salah untuk bergabung.",
    bannerEnded: "Berbagi berakhir.",
    manage: "Mengelola",
    closeTitle: "Akhiri berbagi?",
    closeMessage:
      "Obrolan ini dibagikan. Menutupnya berakhir dengan berbagi dan memutus siapa pun yang bergabung.",
    archiveMessage:
      "Obrolan ini dibagikan. Pengarsipan itu mengakhiri pembagian dan memutus siapa saja yang bergabung.",
    workspaceMessage:
      "Obrolan di sini dibagikan. Pengarsipan ruang kerja mengakhiri pembagian dan memutus siapa pun yang bergabung.",
    manyMessage:
      "{{count}} dari obrolan ini dibagikan. Melanjutkan berakhir dengan berbagi dan memutus siapa pun yang bergabung.",
    confirmEnd: "Akhiri berbagi dan lanjutkan",
    cancel: "Batalkan",
    closeFailed:
      "Berbagi tidak bisa diakhiri, jadi tidak ada yang ditutup. Periksa koneksi komputer ini. (WORKSPACE_SHARE_UNAVAILABLE)",
    reasonParent:
      "Obrolan ini melapor ke agen lain, jadi tidak bisa dibagikan.",
    reasonManaged: "Bot dan Obrolan Manajer tidak dapat dibagikan.",
    reasonShared: "Obrolan ini sudah dibagikan.",
    reasonWorkspace: "Ruang kerja tidak tersedia.",
    reasonNoRoute:
      "Nyalakan jaringan lokal atau akses jarak jauh di komputer ini terlebih dahulu.",
    reasonPlan: "Berbagi obrolan memerlukan paket berbayar di komputer ini.",
    reasonLimit:
      "Terlalu banyak obrolan yang dibagikan. Berhenti membagikannya dulu.",
    failed: "Berbagi tidak dapat diperbarui. ({{code}})",
    guestTitle: "Obrolan bersama",
    joinOption: "Bergabunglah dengan obrolan bersama",
    joinOptionHint: "Tempelkan tautan ke satu obrolan di komputer seseorang.",
    joinIntro: "Tempel tautan yang dikirimkan kepada Anda.",
    joinPlaceholder: "Tautan obrolan bersama",
    yourName: "Nama Anda (opsional)",
    join: "Bergabung",
    joining: "Menghubungkan...",
    openBefore: "Tautan ini disetel ke akhir {{time}}.",
    saved: "Obrolan bersama Anda",
    sectionTitle: "Obrolan bersama",
    empty:
      "Belum ada obrolan bersama. Bergabunglah dengan salah satu yang memiliki tautan.",
    open: "Buka",
    remove: "Hapus",
    back: "Kembali",
    statusIdle: "Siap",
    statusWorking: "Bekerja...",
    statusWaiting: "Menunggu pemilik menjawab permintaan",
    statusError: "Agen mengalami kesalahan",
    statusUnavailable: "Tidak tersedia",
    statusOffline: "Tidak terhubung. Mencoba lagi...",
    you: "Anda",
    owner: "Pemilik",
    agent: "Agen",
    thinking: "Berpikir",
    todo: "Agenda",
    toolRunning: "Berjalan",
    toolCompleted: "Selesai",
    toolFailed: "gagal",
    toolCanceled: "Dibatalkan",
    showDetails: "Tampilkan detailnya",
    hideDetails: "Sembunyikan detailnya",
    showAll: "Tampilkan semua baris {{count}}",
    truncated: "Potong di sini. Sisanya tidak dikirim.",
    people: "Di sini sekarang: {{names}}",
    appearAs: "Anda muncul sebagai {{name}}",
    changeName: "Ganti nama",
    saveName: "Simpan nama",
    messagePlaceholder: "Kirim pesan ke agen",
    send: "Kirim",
    guestEnding: "Tautan ini segera berakhir, {{time}}.",
    endedTitle: "Obrolan bersama ini telah berakhir",
    endedMessage:
      "Pemiliknya berhenti berbagi, atau menutup atau mengarsipkan obrolan.",
    expiredTitle: "Tautan ini telah kedaluwarsa",
    expiredMessage: "Mintalah tautan baru kepada pemiliknya.",
    invalidInvitation:
      "Tautan ini tidak berfungsi. Mungkin tidak lengkap atau sudah tidak ada lagi. (WORKSPACE_SHARE_INVITATION_INVALID)",
    guestsFull:
      "Tautan ini sudah menghubungkan 8 orang. (WORKSPACE_SHARE_GUESTS_FULL)",
    sendWaiting:
      "Agen sedang menunggu pemilik untuk menjawab permintaan. Kirim lagi setelahnya.",
    sendLimited: "Terlalu banyak pesan. Tunggu sebentar.",
    unreachable:
      "Tidak dapat menjangkau komputer lain. Periksa apakah itu aktif dan online. (WORKSPACE_SHARE_UNAVAILABLE)",
    guestFailed: "Ada yang tidak beres. ({{code}})",
    accessLabel: "Mengakses",
    viewOnly: "Lihat saja",
    viewOnlyHint:
      "Mereka dapat membaca obrolan ini secara langsung. Mereka tidak dapat mengirim pesan.",
    canSend: "Dapat mengirim pesan",
    canSendHint:
      "Mereka dapat mengirim pesan kepada agen. Mereka tidak dapat menyetujui permintaan atau mengubah pengaturan.",
    durationLabel: "Tautan bertahan",
    durationHour: "1 jam",
    durationDay: "1 hari",
    durationWeek: "7 hari",
    detailsTitle: "Apa yang bisa mereka lihat dan lakukan",
    seesHistory:
      "Baca seluruh riwayat obrolan ini, secara langsung, termasuk perintah, keluarannya, dan isi file. Ini bisa berisi rahasia.",
    canRunCommands:
      "Kirim pesan yang dapat membuat agen menjalankan perintah dan membaca atau mengubah file di komputer ini.",
    onlyYouApprove:
      "Hanya Anda, di aplikasi Amble Anda sendiri, yang dapat mengizinkan permintaan.",
    cannotDo:
      "Mereka tidak dapat menjawab permintaan izin, mengubah model, mode atau pengaturan, atau membuka obrolan, file, atau terminal lain.",
    limitsLine:
      "Maksimal 8 orang sekaligus. Menutup atau mengarsipkan obrolan ini mengakhiri pembagian.",
    modeBadge: "Mode izin: {{mode}}. Agen dapat bertindak tanpa diminta.",
    viewOnlyNotice:
      "Lihat saja. Anda dapat membaca obrolan ini tetapi tidak dapat mengirim pesan.",
    renewLink: "Perbarui tautan",
    viewOnlyUnsupported:
      "Amble komputer ini terlalu tua untuk membuat tautan hanya lihat. Perbarui terlebih dahulu. (WORKSPACE_SHARE_VIEW_ONLY_UNSUPPORTED)",
    viewOnlyOlder:
      "Amble komputer ini terlalu tua untuk membuat tautan hanya lihat, jadi tautan di sini dapat mengirimkan pesan. Perbarui untuk mendapatkan tampilan saja.",
    modeTagView: "Lihat saja",
    modeTagSend: "Dapat mengirim",
  },
  it: {
    menu: "Condividi questa chat",
    title: "Condividi questa chat",
    can: "Chiunque abbia il collegamento può unirsi all'app Amble, leggere l'intera cronologia di questa chat e inviare messaggi a questo agente. La cronologia include il pensiero, i comandi, il loro output e il contenuto del file.",
    cannot:
      "Nell'app non possono rispondere alle richieste di autorizzazione, modificare il modello, la modalità o le impostazioni o aprire altre chat. Attraverso l'agente possono raggiungere tutto ciò che i suoi strumenti consentono.",
    warningTitle: "Controlla prima di condividere",
    warning:
      "Chiunque ottenga questo collegamento può leggere la cronologia di questa chat, inclusi i file e l'output dei comandi, che potrebbero contenere segreti. Possono fare in modo che l'agente esegua comandi e legga o modifichi file su questo computer fino alla scadenza del collegamento o all'interruzione della condivisione. A seconda dell'agente e della sua modalità, potrebbe farlo senza chiedertelo.",
    currentMode: "La modalità di autorizzazione di questa chat ora è {{mode}}.",
    warningAfter:
      "L'interruzione della condivisione termina la risposta corrente. Non annulla le modifiche né interrompe i programmi in background, le pianificazioni o altri agenti già avviati.",
    approvals:
      "Quando l'agente lo chiede, solo una persona che utilizza la tua app Amble può consentirlo. Un agente in grado di eseguire comandi su questo computer potrebbe aggirare il problema.",
    confirmTitle: "Creare un collegamento per questa chat?",
    confirm: "Ho capito, crea il collegamento",
    timing:
      "Possono essere collegate fino a 8 persone contemporaneamente. Il collegamento termina dopo 7 giorni a meno che non lo rinnovi. La chiusura o l'archiviazione di questa chat termina la condivisione.",
    create: "Crea collegamento",
    creating: "Creazione...",
    link: "Collegamento",
    linkHint:
      "Inviamelo in privato. Viene mostrato una volta. Per partecipare, incollalo in Amble sotto Aggiungi computer, Partecipa a una chat condivisa.",
    copy: "Copia link",
    copied: "Collegamento copiato",
    lanOnly:
      "Le persone devono essere sulla tua rete locale. Attiva l'accesso remoto per consentire loro di connettersi da altrove.",
    nobody: "Nessuno è connesso. Il collegamento termina {{time}}.",
    here: "Connesso: {{names}}. Il collegamento termina {{time}}.",
    renew: "Rinnovare per 7 giorni",
    stop: "Smetti di condividere",
    done: "Fatto",
    ended: "La condivisione è terminata.",
    bannerLink:
      "Chiunque abbia il collegamento può partecipare a questa chat fino al giorno {{time}}.",
    bannerShared: "Condiviso con {{names}}. Il collegamento termina {{time}}.",
    bannerEnding:
      "Il collegamento di condivisione terminerà a breve, {{time}}. Rinnovare per mantenerlo.",
    bannerExpired: "Il collegamento di condivisione è scaduto.",
    bannerClosed:
      "La condivisione è terminata perché questa chat è stata chiusa.",
    bannerAttempts:
      "La condivisione è terminata dopo troppi tentativi errati di adesione.",
    bannerEnded: "La condivisione è terminata.",
    manage: "Maneggio",
    closeTitle: "Terminare la condivisione?",
    closeMessage:
      "Questa chat è condivisa. Chiudendolo si termina la condivisione e si disconnette chiunque abbia aderito.",
    archiveMessage:
      "Questa chat è condivisa. L'archiviazione termina la condivisione e disconnette chiunque abbia aderito.",
    workspaceMessage:
      "Una chat qui è condivisa. L'archiviazione dell'area di lavoro termina la condivisione e disconnette chiunque abbia aderito.",
    manyMessage:
      "{{count}} di queste chat sono condivise. Continuando si termina la condivisione e si disconnette chiunque abbia aderito.",
    confirmEnd: "Termina la condivisione e continua",
    cancel: "Annulla",
    closeFailed:
      "Non è stato possibile terminare la condivisione, quindi non è stato chiuso nulla. Controlla la connessione di questo computer. (WORKSPACE_SHARE_UNAVAILABLE DISPONIBILE)",
    reasonParent:
      "Questa chat fa capo a un altro agente, quindi non può essere condivisa.",
    reasonManaged: "Le chat Bot e Manager non possono essere condivise.",
    reasonShared: "Questa chat è già condivisa.",
    reasonWorkspace: "L'area di lavoro non è disponibile.",
    reasonNoRoute:
      "Attiva prima la rete locale o l'accesso remoto su questo computer.",
    reasonPlan:
      "La condivisione di una chat richiede un piano a pagamento su questo computer.",
    reasonLimit:
      "Sono condivise troppe chat. Prima smetti di condividerne uno.",
    failed: "Impossibile aggiornare la condivisione. ({{code}})",
    guestTitle: "Chiacchierata condivisa",
    joinOption: "Partecipa a una chat condivisa",
    joinOptionHint:
      "Incolla un collegamento a una chat sul computer di qualcuno.",
    joinIntro: "Incolla il link che ti è stato inviato.",
    joinPlaceholder: "Collegamento alla chat condivisa",
    yourName: "Il tuo nome (facoltativo)",
    join: "Giuntura",
    joining: "Connessione...",
    openBefore: "Questo collegamento è stato impostato per terminare {{time}}.",
    saved: "Le tue chat condivise",
    sectionTitle: "Chat condivise",
    empty:
      "Nessuna chat condivisa ancora. Partecipa a uno con un collegamento.",
    open: "Apri",
    remove: "Rimuovi",
    back: "Indietro",
    statusIdle: "Pronto",
    statusWorking: "Lavorando...",
    statusWaiting: "In attesa che il proprietario risponda ad una richiesta",
    statusError: "L'agente ha riscontrato un errore",
    statusUnavailable: "Non disponibile",
    statusOffline: "Non connesso. Nuovo tentativo...",
    you: "Tu",
    owner: "Proprietario",
    agent: "Agente",
    thinking: "Pensiero",
    todo: "Fare",
    toolRunning: "In esecuzione",
    toolCompleted: "Terminato",
    toolFailed: "non riuscito",
    toolCanceled: "Annullato",
    showDetails: "Mostra dettagli",
    hideDetails: "Nascondi dettagli",
    showAll: "Mostra tutte le {{count}} righe",
    truncated: "Taglia qui. Il resto non viene inviato.",
    people: "Qui ora: {{names}}",
    appearAs: "Appari come {{name}}",
    changeName: "Cambia nome",
    saveName: "Salva nome",
    messagePlaceholder: "Invia un messaggio all'agente",
    send: "Invia",
    guestEnding: "Questo collegamento terminerà presto, {{time}}.",
    endedTitle: "Questa chat condivisa è terminata",
    endedMessage:
      "Il proprietario ha interrotto la condivisione oppure ha chiuso o archiviato la chat.",
    expiredTitle: "Questo collegamento è scaduto",
    expiredMessage: "Chiedi al proprietario un nuovo collegamento.",
    invalidInvitation:
      "Questo collegamento non funziona. Potrebbe essere incompleto o non esistere più. (WORKSPACE_SHARE_INVITATION_INVALID)",
    guestsFull:
      "Questo collegamento ha già 8 persone collegate. (WORKSPACE_SHARE_GUESTS_FULL)",
    sendWaiting:
      "L'agente sta aspettando che il proprietario risponda a una richiesta. Invia di nuovo in seguito.",
    sendLimited: "Troppi messaggi. Apetta un minuto.",
    unreachable:
      "Impossibile raggiungere l'altro computer. Controlla che sia attivo e in linea. (WORKSPACE_SHARE_UNAVAILABLE DISPONIBILE)",
    guestFailed: "Qualcosa è andato storto. ({{code}})",
    accessLabel: "Accesso",
    viewOnly: "Visualizza solo",
    viewOnlyHint:
      "Possono leggere questa chat dal vivo. Non possono inviare messaggi.",
    canSend: "Può inviare messaggi",
    canSendHint:
      "Possono inviare un messaggio all'agente. Non possono approvare richieste o modificare impostazioni.",
    durationLabel: "Il collegamento dura",
    durationHour: "1 ora",
    durationDay: "1 giorno",
    durationWeek: "7 giorni",
    detailsTitle: "Cosa possono vedere e fare",
    seesHistory:
      "Leggi l'intera cronologia di questa chat, dal vivo, inclusi i comandi, il loro output e il contenuto dei file. Questi possono contenere segreti.",
    canRunCommands:
      "Invia messaggi che possono far sì che l'agente esegua comandi e legga o modifichi file su questo computer.",
    onlyYouApprove:
      "Solo tu, nella tua Amble app, puoi consentire una richiesta.",
    cannotDo:
      "Non possono rispondere alle richieste di autorizzazione, modificare il modello, la modalità o le impostazioni o aprire altre chat, file o terminali.",
    limitsLine:
      "Fino a 8 persone contemporaneamente. La chiusura o l'archiviazione di questa chat termina la condivisione.",
    modeBadge:
      "Modalità di autorizzazione: {{mode}}. L'agente può agire senza chiedere.",
    viewOnlyNotice:
      "Visualizza solo. Puoi leggere questa chat ma non inviare messaggi.",
    renewLink: "Rinnova collegamento",
    viewOnlyUnsupported:
      "Il Amble di questo computer è troppo vecchio per creare collegamenti di sola visualizzazione. Aggiornalo prima. (WORKSPACE_SHARE_VIEW_ONLY_UNSUPPORTED)",
    viewOnlyOlder:
      "Il Amble di questo computer è troppo vecchio per creare collegamenti di sola visualizzazione, quindi i collegamenti qui possono inviare messaggi. Aggiornalo per ottenere la sola visualizzazione.",
    modeTagView: "Visualizza solo",
    modeTagSend: "Può inviare",
  },
  pl: {
    menu: "Udostępnij ten czat",
    title: "Udostępnij ten czat",
    can: "Każdy, kto ma link, może dołączyć do aplikacji Amble, przeczytać całą historię tego czatu i wysyłać wiadomości do tego agenta. Historia obejmuje myślenie, polecenia, ich wyniki i zawartość plików.",
    cannot:
      "W aplikacji nie mogą odpowiadać na prośby o uprawnienia, zmieniać modelu, trybu i ustawień ani otwierać innych czatów. Za pośrednictwem agenta mogą dotrzeć do wszystkiego, na co pozwalają jego narzędzia.",
    warningTitle: "Sprawdź zanim udostępnisz",
    warning:
      "Każdy, kto otrzyma ten link, będzie mógł przeczytać historię tego czatu, w tym pliki i dane wyjściowe poleceń, które mogą zawierać sekrety. Mogą zmusić agenta do uruchamiania poleceń oraz odczytywania i zmieniania plików na tym komputerze do czasu wygaśnięcia łącza lub zatrzymania udostępniania. W zależności od agenta i jego trybu może to zrobić bez pytania.",
    currentMode: "Tryb uprawnień tego czatu to teraz {{mode}}.",
    warningAfter:
      "Zatrzymanie udostępniania kończy bieżącą odpowiedź. Nie cofa zmian ani nie zatrzymuje programów działających w tle, harmonogramów ani innych już uruchomionych agentów.",
    approvals:
      "Gdy agent o to poprosi, może na to pozwolić tylko osoba korzystająca z Twojej aplikacji Amble. Agent, który może uruchamiać polecenia na tym komputerze, mógłby obejść ten problem.",
    confirmTitle: "Utworzyć link do tego czatu?",
    confirm: "Rozumiem, utwórz link",
    timing:
      "Jednocześnie można podłączyć do 8 osób. Link wygasa po 7 dniach, chyba że go odnowisz. Zamknięcie lub zarchiwizowanie tego czatu kończy udostępnianie.",
    create: "Utwórz łącze",
    creating: "Tworzenie...",
    link: "Połączyć",
    linkHint:
      "Wyślij to prywatnie. Jest to pokazane raz. Aby dołączyć, wklej go w Amble w obszarze Dodaj komputer, Dołącz do udostępnionego czatu.",
    copy: "Kopiuj link",
    copied: "Link skopiowany",
    lanOnly:
      "Osoby muszą znajdować się w Twojej sieci lokalnej. Włącz zdalny dostęp, aby mogli połączyć się z innego miejsca.",
    nobody: "Nikt nie jest podłączony. Link kończy się {{time}}.",
    here: "Połączono: {{names}}. Link kończy się {{time}}.",
    renew: "Odnów na 7 dni",
    stop: "Przestań się dzielić",
    done: "Gotowe",
    ended: "Udostępnianie zakończone.",
    bannerLink:
      "Każda osoba mająca link może dołączyć do tego czatu do {{time}}.",
    bannerShared: "Udostępniono {{names}}. Link kończy się {{time}}.",
    bannerEnding:
      "Link do udostępniania wkrótce się zakończy, {{time}}. Odnów, aby zachować.",
    bannerExpired: "Link do udostępniania wygasł.",
    bannerClosed:
      "Udostępnianie zakończyło się, ponieważ ten czat został zamknięty.",
    bannerAttempts:
      "Udostępnianie zakończyło się po zbyt wielu błędnych próbach dołączenia.",
    bannerEnded: "Udostępnianie zakończone.",
    manage: "Zarządzać",
    closeTitle: "Zakończyć udostępnianie?",
    closeMessage:
      "Ten czat jest udostępniony. Zamknięcie kończy udostępnianie i rozłącza każdego, kto dołączył.",
    archiveMessage:
      "Ten czat jest udostępniony. Archiwizacja kończy udostępnianie i rozłącza każdego, kto dołączył.",
    workspaceMessage:
      "Czat tutaj jest udostępniony. Archiwizowanie obszaru roboczego kończy udostępnianie i rozłącza każdą osobę, która dołączyła.",
    manyMessage:
      "{{count}} z tych czatów jest udostępnionych. Kontynuowanie kończy udostępnianie i rozłącza każdego, kto dołączył.",
    confirmEnd: "Zakończ udostępnianie i kontynuuj",
    cancel: "Anuluj",
    closeFailed:
      "Nie można było zakończyć udostępniania, więc nic nie zostało zamknięte. Sprawdź połączenie tego komputera. (WORKSPACE_SHARE_UNAVAILABLE)",
    reasonParent:
      "Ten czat podlega innemu agentowi, więc nie można go udostępnić.",
    reasonManaged: "Bot i czaty menedżera nie mogą być udostępniane.",
    reasonShared: "Ten czat jest już udostępniony.",
    reasonWorkspace: "Obszar roboczy jest niedostępny.",
    reasonNoRoute:
      "Najpierw włącz sieć lokalną lub dostęp zdalny na tym komputerze.",
    reasonPlan: "Udostępnianie czatu wymaga płatnego planu na tym komputerze.",
    reasonLimit:
      "Udostępniono zbyt wiele czatów. Najpierw przestań udostępniać jeden.",
    failed: "Nie udało się zaktualizować udostępniania. ({{code}})",
    guestTitle: "Wspólny czat",
    joinOption: "Dołącz do udostępnionego czatu",
    joinOptionHint: "Wklej link do jednego czatu na czyimś komputerze.",
    joinIntro: "Wklej link, który otrzymałeś.",
    joinPlaceholder: "Udostępniony link do czatu",
    yourName: "Twoje imię i nazwisko (opcjonalnie)",
    join: "Dołączyć",
    joining: "Złączony...",
    openBefore: "To łącze miało się zakończyć {{time}}.",
    saved: "Twoje udostępnione czaty",
    sectionTitle: "Wspólne czaty",
    empty:
      "Nie ma jeszcze żadnych udostępnionych czatów. Dołącz do jednego za pomocą linku.",
    open: "Otwórz",
    remove: "Usuń",
    back: "Wstecz",
    statusIdle: "W gotowości",
    statusWorking: "Pracujący...",
    statusWaiting: "Czekam na odpowiedź właściciela na zapytanie",
    statusError: "Agent napotkał błąd",
    statusUnavailable: "Niedostępne",
    statusOffline: "Nie podłączony. Ponawiam próbę...",
    you: "Ty",
    owner: "Właściciel",
    agent: "Agent",
    thinking: "Myślenie",
    todo: "Do zrobienia",
    toolRunning: "W toku",
    toolCompleted: "Zakończone",
    toolFailed: "nie powiodło się",
    toolCanceled: "Odwołany",
    showDetails: "Pokaż szczegóły",
    hideDetails: "Ukryj szczegóły",
    showAll: "Pokaż wszystkie {{count}} linie",
    truncated: "Wytnij tutaj. Reszta nie jest wysyłana.",
    people: "Tutaj teraz: {{names}}",
    appearAs: "Pojawiasz się jako {{name}}",
    changeName: "Zmień nazwę",
    saveName: "Zapisz nazwę",
    messagePlaceholder: "Napisz do agenta",
    send: "Wyślij",
    guestEnding: "Ten link wkrótce się zakończy, {{time}}.",
    endedTitle: "Ten udostępniony czat dobiegł końca",
    endedMessage:
      "Właściciel przestał udostępniać lub zamknął lub zarchiwizował czat.",
    expiredTitle: "Ten link wygasł",
    expiredMessage: "Poproś właściciela o nowy link.",
    invalidInvitation:
      "Ten link nie działa. Może być niekompletny lub już nie istnieć. (WORKSPACE_SHARE_INVITATION_INVALID)",
    guestsFull:
      "Z tym linkiem połączonych jest już 8 osób. (WORKSPACE_SHARE_GUESTS_FULL)",
    sendWaiting:
      "Agent czeka na odpowiedź właściciela na zapytanie. Wyślij ponownie później.",
    sendLimited: "Za dużo wiadomości. Poczekaj chwilę.",
    unreachable:
      "Nie można połączyć się z drugim komputerem. Sprawdź, czy jest on włączony i online. (WORKSPACE_SHARE_UNAVAILABLE)",
    guestFailed: "Coś poszło nie tak. ({{code}})",
    accessLabel: "Dostęp",
    viewOnly: "Tylko przeglądaj",
    viewOnlyHint: "Mogą czytać ten czat na żywo. Nie mogą wysyłać wiadomości.",
    canSend: "Może wysyłać wiadomości",
    canSendHint:
      "Mogą wysłać wiadomość do agenta. Nie mogą zatwierdzać próśb ani zmieniać ustawień.",
    durationLabel: "Link trwa",
    durationHour: "1 godzina",
    durationDay: "1 dzień",
    durationWeek: "7 dni",
    detailsTitle: "Co mogą zobaczyć i zrobić",
    seesHistory:
      "Przeczytaj na żywo całą historię tego czatu, łącznie z poleceniami, ich wynikami i zawartością plików. Mogą one zawierać tajemnice.",
    canRunCommands:
      "Wysyłaj wiadomości, które mogą zmusić agenta do uruchamiania poleceń oraz odczytywania lub zmiany plików na tym komputerze.",
    onlyYouApprove:
      "Tylko Ty w swojej aplikacji Amble możesz zezwolić na żądanie.",
    cannotDo:
      "Nie mogą odpowiadać na prośby o uprawnienia, zmieniać modelu, trybu lub ustawień, ani otwierać innych czatów, plików ani terminali.",
    limitsLine:
      "Do 8 osób jednocześnie. Zamknięcie lub zarchiwizowanie tego czatu kończy udostępnianie.",
    modeBadge: "Tryb uprawnień: {{mode}}. Agent może działać bez pytania.",
    viewOnlyNotice:
      "Tylko przeglądaj. Możesz czytać ten czat, ale nie możesz wysyłać wiadomości.",
    renewLink: "Odnów łącze",
    viewOnlyUnsupported:
      "Amble tego komputera jest zbyt stary, aby tworzyć łącza tylko do przeglądania. Najpierw zaktualizuj. (WORKSPACE_SHARE_VIEW_ONLY_UNSUPPORTED)",
    viewOnlyOlder:
      "Komputer Amble tego komputera jest zbyt stary, aby tworzyć łącza tylko do przeglądania, więc łącza tutaj mogą wysyłać wiadomości. Zaktualizuj go, aby uzyskać tylko widok.",
    modeTagView: "Tylko przeglądaj",
    modeTagSend: "Mogę wysłać",
  },
  tr: {
    menu: "Bu sohbeti paylaş",
    title: "Bu sohbeti paylaş",
    can: "Bağlantıya sahip olan herkes Amble uygulamasına katılabilir, bu sohbetin tüm geçmişini okuyabilir ve bu temsilciye mesaj gönderebilir. Tarih, düşünmeyi, komutları, çıktılarını ve dosya içeriklerini içerir.",
    cannot:
      "Uygulamada izin isteklerine cevap veremez, modeli, modu veya ayarları değiştiremez veya başka sohbetleri açamazlar. Temsilci aracılığıyla araçlarının izin verdiği her şeye ulaşabilirler.",
    warningTitle: "Paylaşmadan önce kontrol edin",
    warning:
      "Bu bağlantıyı alan herkes, sırlar içerebilecek dosyalar ve komut çıktısı da dahil olmak üzere bu sohbetin geçmişini okuyabilir. Bağlantının süresi dolana veya siz paylaşımı durdurana kadar aracının komutları çalıştırmasını ve bu bilgisayardaki dosyaları okumasını veya değiştirmesini sağlayabilirler. Temsilciye ve moduna bağlı olarak bunu size sormadan yapabilir.",
    currentMode: "Bu sohbetin izin modu artık {{mode}}'dır.",
    warningAfter:
      "Paylaşımın durdurulması mevcut yanıtı sonlandırır. Değişiklikleri geri almaz veya önceden başlatılmış olan arka plan programlarını, programları veya diğer aracıları durdurmaz.",
    approvals:
      "Temsilci sorduğunda, yalnızca Amble uygulamanızı kullanan bir kişi buna izin verebilir. Bu bilgisayarda komut çalıştırabilen bir aracı bu sorunu çözebilir.",
    confirmTitle: "Bu sohbet için bir bağlantı oluşturulsun mu?",
    confirm: "Anladım, bağlantı oluştur",
    timing:
      "Aynı anda en fazla 8 kişi bağlanabilir. Bağlantıyı yenilemediğiniz sürece bağlantı 7 gün sonra sona erer. Bu sohbetin kapatılması veya arşivlenmesi paylaşımın sona ermesine neden olur.",
    create: "Bağlantı oluştur",
    creating: "Oluşturuluyor...",
    link: "Bağlantı",
    linkHint:
      "Özel olarak gönder. Bir kez gösterilir. Katılmak için bunu Bilgisayar ekle, Paylaşılan bir sohbete katıl altındaki Amble alanına yapıştırın.",
    copy: "Bağlantıyı Kopyala",
    copied: "Bağlantı kopyalandı",
    lanOnly:
      "Kişilerin yerel ağınızda olması gerekir. Başka bir yerden bağlanabilmeleri için uzaktan erişimi açın.",
    nobody: "Kimse bağlı değil. Bağlantı {{time}} ile biter.",
    here: "Bağlandı: {{names}}. Bağlantı {{time}} ile biter.",
    renew: "7 gün süreyle yenileyin",
    stop: "Paylaşımı durdur",
    done: "Bitti",
    ended: "Paylaşım sona erdi.",
    bannerLink:
      "Bağlantıya sahip olan herkes {{time}} tarihine kadar bu sohbete katılabilir.",
    bannerShared: "{{names}} ile paylaşıldı. Bağlantı {{time}} ile biter.",
    bannerEnding:
      "Paylaşım bağlantısı yakında sona erecek, {{time}}. Bunu korumak için yenileyin.",
    bannerExpired: "Paylaşım bağlantısının süresi doldu.",
    bannerClosed: "Bu sohbet kapatıldığı için paylaşım sona erdi.",
    bannerAttempts:
      "Çok sayıda yanlış katılma girişiminden sonra paylaşım sona erdi.",
    bannerEnded: "Paylaşım sona erdi.",
    manage: "Üstesinden gelmek",
    closeTitle: "Paylaşım sonlandırılsın mı?",
    closeMessage:
      "Bu sohbet paylaşılıyor. Kapatıldığında paylaşım sonlandırılır ve katılan herkesin bağlantısı kesilir.",
    archiveMessage:
      "Bu sohbet paylaşılıyor. Arşivleme, paylaşımı sona erdirir ve katılan herkesin bağlantısını keser.",
    workspaceMessage:
      "Burada bir sohbet paylaşılıyor. Çalışma alanının arşivlenmesi paylaşımı sonlandırır ve katılan herkesin bağlantısını keser.",
    manyMessage:
      "Bu sohbetlerin {{count}} tanesi paylaşılıyor. Devam etmek, paylaşımı sonlandırır ve katılan herkesin bağlantısını keser.",
    confirmEnd: "Paylaşımı sonlandırıp devam edin",
    cancel: "Vazgeç",
    closeFailed:
      "Paylaşım sonlandırılamadığı için hiçbir şey kapatılmadı. Bu bilgisayarın bağlantısını kontrol edin. (WORKSPACE_SHARE_UNAVAILABLE)",
    reasonParent:
      "Bu sohbet başka bir temsilciye rapor verdiğinden paylaşılamaz.",
    reasonManaged: "Bot ve Yönetici sohbetleri paylaşılamaz.",
    reasonShared: "Bu sohbet zaten paylaşılıyor.",
    reasonWorkspace: "Çalışma alanı kullanılamıyor.",
    reasonNoRoute:
      "Öncelikle bu bilgisayarda yerel ağı veya uzaktan erişimi açın.",
    reasonPlan:
      "Bu bilgisayarda sohbet paylaşmak için ücretli bir plan gerekiyor.",
    reasonLimit:
      "Çok fazla sohbet paylaşılıyor. Önce bir tanesini paylaşmayı bırakın.",
    failed: "Paylaşım güncellenemedi. ({{code}})",
    guestTitle: "Paylaşılan sohbet",
    joinOption: "Paylaşılan bir sohbete katılın",
    joinOptionHint:
      "Birinin bilgisayarındaki bir sohbetin bağlantısını yapıştırın.",
    joinIntro: "Size gönderilen bağlantıyı yapıştırın.",
    joinPlaceholder: "Paylaşılan sohbet bağlantısı",
    yourName: "Adınız (isteğe bağlı)",
    join: "Katılmak",
    joining: "Bağlanıyor...",
    openBefore: "Bu bağlantı {{time}} ile bitecek şekilde ayarlandı.",
    saved: "Paylaşılan sohbetleriniz",
    sectionTitle: "Paylaşılan sohbetler",
    empty: "Henüz paylaşılan sohbet yok. Bir bağlantıyla birine katılın.",
    open: "Aç",
    remove: "Kaldır",
    back: "Geri",
    statusIdle: "Hazır",
    statusWorking: "Çalışma...",
    statusWaiting: "Sahibin bir isteğe yanıt vermesi bekleniyor",
    statusError: "Temsilci hata yaptı",
    statusUnavailable: "Kullanılamıyor",
    statusOffline: "Bağlı değil. Yeniden deneniyor...",
    you: "Siz",
    owner: "Mal sahibi",
    agent: "Ajan",
    thinking: "Düşünüyor",
    todo: "Yapılacaklar",
    toolRunning: "Çalışıyor",
    toolCompleted: "Tamamlandı",
    toolFailed: "başarısız",
    toolCanceled: "İptal edildi",
    showDetails: "Ayrıntıları göster",
    hideDetails: "Ayrıntıları gizle",
    showAll: "Tüm {{count}} satırları göster",
    truncated: "Burayı kes. Gerisi gönderilmiyor.",
    people: "Şimdi burada: {{names}}",
    appearAs: "{{name}} olarak görünüyorsunuz",
    changeName: "Adı değiştir",
    saveName: "Adı kaydet",
    messagePlaceholder: "Temsilciye mesaj gönderin",
    send: "Gönder",
    guestEnding: "Bu bağlantı yakında sona erecek, {{time}}.",
    endedTitle: "Bu paylaşılan sohbet sona erdi",
    endedMessage:
      "Sahibi paylaşımı durdurdu veya sohbeti kapattı ya da arşivledi.",
    expiredTitle: "Bu bağlantının süresi doldu",
    expiredMessage: "Sahibinden yeni bir bağlantı isteyin.",
    invalidInvitation:
      "Bu bağlantı çalışmıyor. Eksik olabilir veya artık mevcut olmayabilir. (WORKSPACE_SHARE_INVITATION_INVALID)",
    guestsFull:
      "Bu bağlantıya zaten 8 kişi bağlı. (WORKSPACE_SHARE_GUESTS_FULL)",
    sendWaiting:
      "Temsilci, sahibinin bir isteğe yanıt vermesini bekliyor. Daha sonra tekrar gönderin.",
    sendLimited: "Çok fazla mesaj var. Bir dakika bekle.",
    unreachable:
      "Diğer bilgisayara ulaşılamadı. Açık ve çevrimiçi olup olmadığını kontrol edin. (WORKSPACE_SHARE_UNAVAILABLE)",
    guestFailed: "Bir şeyler ters gitti. ({{code}})",
    accessLabel: "Erişim",
    viewOnly: "Yalnızca görüntüle",
    viewOnlyHint: "Bu sohbeti canlı olarak okuyabilirler. Mesaj gönderemezler.",
    canSend: "Mesaj gönderebilir",
    canSendHint:
      "Temsilciye mesaj gönderebilirler. İstekleri onaylayamaz veya ayarları değiştiremezler.",
    durationLabel: "Bağlantı sürer",
    durationHour: "1 saat",
    durationDay: "1 gün",
    durationWeek: "7 gün",
    detailsTitle: "Görebilecekleri ve yapabilecekleri",
    seesHistory:
      "Komutlar, çıktıları ve dosya içerikleri de dahil olmak üzere bu sohbetin tüm geçmişini canlı olarak okuyun. Bunlar sırlar içerebilir.",
    canRunCommands:
      "Aracının komutları çalıştırmasını ve bu bilgisayardaki dosyaları okumasını veya değiştirmesini sağlayabilecek mesajlar gönderin.",
    onlyYouApprove:
      "Yalnızca siz, kendi Amble uygulamanızda bir isteğe izin verebilirsiniz.",
    cannotDo:
      "İzin isteklerine cevap veremez, modeli, modu veya ayarları değiştiremez veya diğer sohbetleri, dosyaları veya terminalleri açamazlar.",
    limitsLine:
      "Aynı anda 8 kişiye kadar. Bu sohbetin kapatılması veya arşivlenmesi paylaşımın sona ermesine neden olur.",
    modeBadge: "İzin modu: {{mode}}. Acente sormadan hareket edebilir.",
    viewOnlyNotice:
      "Yalnızca görüntüle. Bu sohbeti okuyabilir ancak mesaj gönderemezsiniz.",
    renewLink: "Bağlantıyı yenile",
    viewOnlyUnsupported:
      "Bu bilgisayarın Amble salt görüntüleme bağlantıları oluşturmak için çok eski. Önce onu güncelleyin. (WORKSPACE_SHARE_VIEW_ONLY_UNSUPPORTED)",
    viewOnlyOlder:
      "Bu bilgisayarın Amble'si salt görüntülenebilir bağlantılar oluşturmak için çok eski, dolayısıyla buradaki bağlantılar mesaj gönderebilir. Yalnızca görüntülemeyi elde etmek için güncelleyin.",
    modeTagView: "Yalnızca görüntüle",
    modeTagSend: "Gönderebilir",
  },
  "zh-TW": {
    menu: "分享此聊天記錄",
    title: "分享此聊天記錄",
    can: "知道該連結的任何人都可以加入 Amble 應用程序，閱讀此聊天的整個歷史記錄並向此代理發送訊息。歷史包括思維、命令、它們的輸出和文件內容。",
    cannot:
      "在應用程式中，他們無法回答權限請求，更改型號、模式或設置，或打開其他聊天。透過代理，他們可以到達其工具允許的任何地方。",
    warningTitle: "分享前請檢查",
    warning:
      "獲得此連結的任何人都可以讀取此聊天的歷史記錄，包括文件和命令輸出，其中可能包含機密。他們可以讓代理程式運行命令並讀取或更改此電腦上的文件，直到連結過期或您停止共用。根據代理及其模式，它可能會在不詢問您的情況下執行此操作。",
    currentMode: "此聊天的權限模式現在為 {{mode}}。",
    warningAfter:
      "停止共用會結束目前回應。它不會撤消更改，也不會停止後台程式、計劃或其他已啟動的代理程式。",
    approvals:
      "當代理確實提出要求時，只有使用您的 Amble 應用程式的人才能允許。可以在此計算機上運行命令的代理可以解決這個問題。",
    confirmTitle: "為此聊天創建連結嗎？",
    confirm: "我明白了，創建鏈接",
    timing:
      "一次最多可連接 8 人。除非您續訂，否則連結將在 7 天後終止。關閉或存檔此聊天即可結束共享。",
    create: "建立連結",
    creating: "創造...",
    link: "關聯",
    linkHint:
      "私發吧。顯示一次。要加入，請將其貼到「新增電腦」、「加入共享聊天」下的 Amble。",
    copy: "拷貝連結",
    copied: "連結已複製",
    lanOnly:
      "人們必須在您的本地網路上。打開遠端訪問，以便他們從其他地方進行連接。",
    nobody: "沒有人連接。連結結束{{time}}。",
    here: "已連接：{{names}}。連結結束{{time}}。",
    renew: "續訂7天",
    stop: "停止分享",
    done: "完成",
    ended: "分享結束。",
    bannerLink: "知道該連結的任何人都可以加入此聊天，直到 {{time}}。",
    bannerShared: "與 {{names}} 分享。連結結束{{time}}。",
    bannerEnding: "分享連結即將結束，{{time}}。更新以保留它。",
    bannerExpired: "分享連結已過期。",
    bannerClosed: "由於此聊天已關閉，所以共享結束。",
    bannerAttempts: "多次錯誤嘗試加入後，共享結束。",
    bannerEnded: "分享結束。",
    manage: "管理",
    closeTitle: "結束分享？",
    closeMessage: "此聊天是共享的。關閉它會結束共享並斷開所有加入的人的連接。",
    archiveMessage:
      "此聊天是共享的。將其存檔會結束共享並斷開所有加入者的連線。",
    workspaceMessage:
      "這裡的聊天內容是共享的。歸檔工作區會結束共享並中斷所有加入者的連線。",
    manyMessage:
      "其中 {{count}} 個聊天已被分享。繼續會結束分享並中斷所有加入者的連線。",
    confirmEnd: "結束分享並繼續",
    cancel: "取消",
    closeFailed:
      "共享無法結束，因此沒有任何內容被關閉。檢查這台電腦的連接。 （WORKSPACE_SHARE_UNAVAILABLE）",
    reasonParent: "此聊天向另一位客服人員報告，因此無法分享。",
    reasonManaged: "Bot 和經理聊天無法分享。",
    reasonShared: "該聊天記錄已被共用。",
    reasonWorkspace: "工作區不可用。",
    reasonNoRoute: "首先開啟此電腦上的本機網路或遠端存取。",
    reasonPlan: "共享聊天需要在此電腦上付費計劃。",
    reasonLimit: "共享的聊天內容太多。先別再分享了。",
    failed: "共享無法更新。 ({{code}})",
    guestTitle: "共享聊天",
    joinOption: "加入共享聊天",
    joinOptionHint: "將連結貼到某人電腦上的一次聊天。",
    joinIntro: "貼上您發送的連結。",
    joinPlaceholder: "共享聊天連結",
    yourName: "你的名字（可選）",
    join: "加入",
    joining: "正在連接...",
    openBefore: "此連結已設定為結束 {{time}}。",
    saved: "您的共享聊天記錄",
    sectionTitle: "共享聊天記錄",
    empty: "還沒有共享聊天記錄。透過連結加入其中。",
    open: "打開",
    remove: "移除",
    back: "返回",
    statusIdle: "就緒",
    statusWorking: "在職的...",
    statusWaiting: "等待業主回覆請求",
    statusError: "代理遇到錯誤",
    statusUnavailable: "無法使用",
    statusOffline: "未連接。正在重試...",
    you: "你",
    owner: "擁有者",
    agent: "代理人",
    thinking: "思考中",
    todo: "待辦事項",
    toolRunning: "執行中",
    toolCompleted: "已完成",
    toolFailed: "失敗",
    toolCanceled: "取消",
    showDetails: "顯示詳情",
    hideDetails: "隱藏詳細訊息",
    showAll: "顯示所有 {{count}} 行",
    truncated: "切到這裡。剩下的就不送了。",
    people: "現在在這裡：{{names}}",
    appearAs: "您顯示為 {{name}}",
    changeName: "更改姓名",
    saveName: "保存名稱",
    messagePlaceholder: "給代理留言",
    send: "傳送",
    guestEnding: "此連結即將結束，{{time}}。",
    endedTitle: "此共享聊天已結束",
    endedMessage: "所有者停止共享、關閉或存檔聊天。",
    expiredTitle: "該連結已過期",
    expiredMessage: "向樓主索取新連結。",
    invalidInvitation:
      "該連結不起作用。它可能不完整或不再存在。 (WORKSPACE_SHARE_INVITATION_INVALID)",
    guestsFull: "此連結已有 8 人連線。 (WORKSPACE_SHARE_GUESTS_FULL)",
    sendWaiting: "代理人正在等待業主答覆請求。之後再發送。",
    sendLimited: "訊息太多。等一下。",
    unreachable:
      "無法連接到另一台電腦。檢查它是否已打開並在線。 （WORKSPACE_SHARE_UNAVAILABLE）",
    guestFailed: "出了點問題。 ({{code}})",
    accessLabel: "使用權",
    viewOnly: "僅供查看",
    viewOnlyHint: "他們可以即時閱讀此聊天記錄。他們無法發送訊息。",
    canSend: "可以發送訊息",
    canSendHint: "他們可以向代理發送訊息。他們無法批准請求或更改設定。",
    durationLabel: "連結持續有效",
    durationHour: "1小時",
    durationDay: "1天",
    durationWeek: "7 天",
    detailsTitle: "他們能看到什麼和做什麼",
    seesHistory:
      "即時閱讀此聊天的整個歷史記錄，包括命令、其輸出和檔案內容。這些可能包含秘密。",
    canRunCommands:
      "發送可以使代理程式運行命令並讀取或更改此電腦上的檔案的訊息。",
    onlyYouApprove: "只有您在您自己的 Amble 應用程式中才能允許請求。",
    cannotDo:
      "他們無法回答權限請求，更改模型、模式或設置，或打開其他聊天、文件或終端。",
    limitsLine: "最多同時容納 8 人。關閉或存檔此聊天即可結束共享。",
    modeBadge: "權限模式：{{mode}}。代理人無需詢問即可採取行動。",
    viewOnlyNotice: "僅供查看。您可以閱讀此聊天內容，但不能傳送訊息。",
    renewLink: "更新連結",
    viewOnlyUnsupported:
      "此計算機的 Amble 太舊，無法建立僅供查看的連結。先更新一下（WORKSPACE_SHARE_VIEW_ONLY_UNSUPPORTED）",
    viewOnlyOlder:
      "這台計算機的 Amble 太舊，無法創建僅供查看的鏈接，因此此處的鏈接可以發送訊息。更新它以僅獲取視圖。",
    modeTagView: "僅供查看",
    modeTagSend: "可以發送",
  },
};
