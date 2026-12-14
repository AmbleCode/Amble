import type { SupportedLocale } from "../locales";

// Strings for the system share sheet's "Send to Amble" entry. Only English is written so far;
// the other locales carry the English copy until they are translated, so the catalog type
// holds in every language and nothing renders as a missing key.
const en = {
  title: "Send to Amble",
  intro:
    "Choose a project to start a chat with these {{count}} images. Nothing is sent until you send them.",
  intro_one:
    "Choose a project to start a chat with this image. Nothing is sent until you send it.",
  intro_other:
    "Choose a project to start a chat with these {{count}} images. Nothing is sent until you send them.",
  skipped: "{{count}} shared items were not images and were left out.",
  skipped_one: "{{count}} shared item was not an image and was left out.",
  skipped_other: "{{count}} shared items were not images and were left out.",
  noProjects:
    "No projects are available. Open Amble, connect a computer and add a project, then share again.",
  failed:
    "Could not prepare the images. Nothing was sent. Try again or cancel. (SHARE_IN_FAILED)",
  cancel: "Cancel",
  linkTitle: "New chat from a link",
  linkIntro:
    "Choose a project to start a chat with this text. Nothing is sent until you send it.",
  linkTooLong:
    "This link's text is too long to open. Nothing was sent. (SHARE_IN_LINK_TOO_LONG)",
  linkFailed:
    "Could not start the chat. Nothing was sent. Try again or cancel. (SHARE_IN_FAILED)",
  linkNoProjects:
    "No projects are available. Connect a computer and add a project, then open the link again.",
};

type Copy = typeof en;

export const shareInResources: Record<SupportedLocale, Copy> = {
  en,
  ar: en,
  es: en,
  fr: en,
  ja: en,
  ko: en,
  "pt-BR": en,
  ru: en,
  uk: en,
  "zh-CN": en,
  de: {
    title: "Senden an Amble",
    intro:
      "Wählen Sie ein Projekt aus, um einen Chat mit diesen {{count}} Bildern zu starten. Es wird nichts gesendet, bis Sie sie senden.",
    intro_one:
      "Wählen Sie ein Projekt aus, um einen Chat mit diesem Bild zu starten. Es wird nichts gesendet, bis Sie es senden.",
    intro_other:
      "Wählen Sie ein Projekt aus, um einen Chat mit diesen {{count}} Bildern zu starten. Es wird nichts gesendet, bis Sie sie senden.",
    skipped:
      "{{count}} geteilte Elemente waren keine Bilder und wurden weggelassen.",
    skipped_one:
      "{{count}} Das geteilte Element war kein Bild und wurde weggelassen.",
    skipped_other:
      "{{count}} geteilte Elemente waren keine Bilder und wurden weggelassen.",
    noProjects:
      "Es sind keine Projekte verfügbar. Öffnen Sie Amble, schließen Sie einen Computer an, fügen Sie ein Projekt hinzu und geben Sie es dann erneut frei.",
    failed:
      "Die Bilder konnten nicht vorbereitet werden. Es wurde nichts gesendet. Versuchen Sie es erneut oder brechen Sie ab. (SHARE_IN_FAILED)",
    cancel: "Abbrechen",
    linkTitle: "Neuer Chat über einen Link",
    linkIntro:
      "Wählen Sie ein Projekt aus, um einen Chat mit diesem Text zu starten. Es wird nichts gesendet, bis Sie es senden.",
    linkTooLong:
      "Der Text dieses Links ist zu lang zum Öffnen. Es wurde nichts gesendet. (SHARE_IN_LINK_TOO_LONG)",
    linkFailed:
      "Der Chat konnte nicht gestartet werden. Es wurde nichts gesendet. Versuchen Sie es erneut oder brechen Sie ab. (SHARE_IN_FAILED)",
    linkNoProjects:
      "Es sind keine Projekte verfügbar. Schließen Sie einen Computer an, fügen Sie ein Projekt hinzu und öffnen Sie dann den Link erneut.",
  },
  id: {
    title: "Kirim ke Amble",
    intro:
      "Pilih proyek untuk memulai obrolan dengan gambar {{count}} ini. Tidak ada yang dikirim sampai Anda mengirimkannya.",
    intro_one:
      "Pilih proyek untuk memulai obrolan dengan gambar ini. Tidak ada yang dikirim sampai Anda mengirimkannya.",
    intro_other:
      "Pilih proyek untuk memulai obrolan dengan gambar {{count}} ini. Tidak ada yang dikirim sampai Anda mengirimkannya.",
    skipped: "{{count}} item yang dibagikan bukanlah gambar dan diabaikan.",
    skipped_one: "{{count}} item yang dibagikan bukanlah gambar dan diabaikan.",
    skipped_other:
      "{{count}} item yang dibagikan bukanlah gambar dan diabaikan.",
    noProjects:
      "Tidak ada proyek yang tersedia. Buka Amble, sambungkan komputer dan tambahkan proyek, lalu bagikan lagi.",
    failed:
      "Tidak dapat menyiapkan gambar. Tidak ada yang dikirim. Coba lagi atau batalkan. (SHARE_IN_FAILED)",
    cancel: "Batalkan",
    linkTitle: "Obrolan baru dari tautan",
    linkIntro:
      "Pilih proyek untuk memulai obrolan dengan teks ini. Tidak ada yang dikirim sampai Anda mengirimkannya.",
    linkTooLong:
      "Teks tautan ini terlalu panjang untuk dibuka. Tidak ada yang dikirim. (SHARE_IN_LINK_TOO_LONG)",
    linkFailed:
      "Tidak dapat memulai obrolan. Tidak ada yang dikirim. Coba lagi atau batalkan. (SHARE_IN_FAILED)",
    linkNoProjects:
      "Tidak ada proyek yang tersedia. Hubungkan komputer dan tambahkan proyek, lalu buka kembali tautannya.",
  },
  it: {
    title: "Invia a Amble",
    intro:
      "Scegli un progetto per avviare una chat con queste {{count}} immagini. Non viene inviato nulla finché non li invii.",
    intro_one:
      "Scegli un progetto per avviare una chat con questa immagine. Non viene inviato nulla finché non lo invii.",
    intro_other:
      "Scegli un progetto per avviare una chat con queste {{count}} immagini. Non viene inviato nulla finché non li invii.",
    skipped:
      "{{count}} gli elementi condivisi non erano immagini e sono stati esclusi.",
    skipped_one:
      "{{count}} l'elemento condiviso non era un'immagine ed è stato omesso.",
    skipped_other:
      "{{count}} gli elementi condivisi non erano immagini e sono stati esclusi.",
    noProjects:
      "Nessun progetto disponibile. Apri Amble, collega un computer e aggiungi un progetto, quindi condividi di nuovo.",
    failed:
      "Impossibile preparare le immagini. Non è stato inviato nulla. Riprova o annulla. (SHARE_IN_FAILED)",
    cancel: "Annulla",
    linkTitle: "Nuova chat da un collegamento",
    linkIntro:
      "Scegli un progetto per avviare una chat con questo testo. Non viene inviato nulla finché non lo invii.",
    linkTooLong:
      "Il testo di questo collegamento è troppo lungo per essere aperto. Non è stato inviato nulla. (SHARE_IN_LINK_TOO_LONG)",
    linkFailed:
      "Impossibile avviare la chat. Non è stato inviato nulla. Riprova o annulla. (SHARE_IN_FAILED)",
    linkNoProjects:
      "Nessun progetto disponibile. Collega un computer e aggiungi un progetto, quindi apri nuovamente il collegamento.",
  },
  pl: {
    title: "Wyślij do Amble",
    intro:
      "Wybierz projekt, aby rozpocząć czat z tymi {{count}} obrazami. Nic nie zostanie wysłane, dopóki ich nie wyślesz.",
    intro_one:
      "Wybierz projekt, aby rozpocząć czat z tym obrazem. Nic nie zostanie wysłane, dopóki tego nie wyślesz.",
    intro_other:
      "Wybierz projekt, aby rozpocząć czat z tymi {{count}} obrazami. Nic nie zostanie wysłane, dopóki ich nie wyślesz.",
    skipped:
      "{{count}} udostępnione elementy nie były obrazami i zostały pominięte.",
    skipped_one:
      "{{count}} udostępniony element nie był obrazem i został pominięty.",
    skipped_other:
      "{{count}} udostępnione elementy nie były obrazami i zostały pominięte.",
    noProjects:
      "Brak dostępnych projektów. Otwórz Amble, podłącz komputer i dodaj projekt, a następnie udostępnij ponownie.",
    failed:
      "Nie można przygotować obrazów. Nic nie zostało wysłane. Spróbuj ponownie lub anuluj. (SHARE_IN_FAILED)",
    cancel: "Anuluj",
    linkTitle: "Nowy czat z linku",
    linkIntro:
      "Wybierz projekt, aby rozpocząć czat z tym tekstem. Nic nie zostanie wysłane, dopóki tego nie wyślesz.",
    linkTooLong:
      "Tekst tego linku jest za długi, aby go otworzyć. Nic nie zostało wysłane. (SHARE_IN_LINK_TOO_LONG)",
    linkFailed:
      "Nie można rozpocząć czatu. Nic nie zostało wysłane. Spróbuj ponownie lub anuluj. (SHARE_IN_FAILED)",
    linkNoProjects:
      "Brak dostępnych projektów. Podłącz komputer i dodaj projekt, a następnie otwórz link ponownie.",
  },
  tr: {
    title: "Amble'ye gönder",
    intro:
      "Bu {{count}} görselle sohbet başlatmak için bir proje seçin. Siz gönderene kadar hiçbir şey gönderilmez.",
    intro_one:
      "Bu görselle sohbet başlatmak için bir proje seçin. Siz gönderene kadar hiçbir şey gönderilmez.",
    intro_other:
      "Bu {{count}} görselle sohbet başlatmak için bir proje seçin. Siz gönderene kadar hiçbir şey gönderilmez.",
    skipped: "{{count}} paylaşılan öğe resim değildi ve dışarıda bırakıldı.",
    skipped_one:
      "{{count}} paylaşılan öğe bir resim değildi ve dışarıda bırakıldı.",
    skipped_other:
      "{{count}} paylaşılan öğe resim değildi ve dışarıda bırakıldı.",
    noProjects:
      "Hiçbir proje mevcut değil. Amble açın, bir bilgisayar bağlayın ve bir proje ekleyin, ardından tekrar paylaşın.",
    failed:
      "Resimler hazırlanamadı. Hiçbir şey gönderilmedi. Tekrar deneyin veya iptal edin. (SHARE_IN_FAILED)",
    cancel: "Vazgeç",
    linkTitle: "Bir bağlantıdan yeni sohbet",
    linkIntro:
      "Bu metinle sohbet başlatmak için bir proje seçin. Siz gönderene kadar hiçbir şey gönderilmez.",
    linkTooLong:
      "Bu bağlantının metni açılamayacak kadar uzun. Hiçbir şey gönderilmedi. (SHARE_IN_LINK_TOO_LONG)",
    linkFailed:
      "Sohbet başlatılamadı. Hiçbir şey gönderilmedi. Tekrar deneyin veya iptal edin. (SHARE_IN_FAILED)",
    linkNoProjects:
      "Hiçbir proje mevcut değil. Bir bilgisayar bağlayın ve bir proje ekleyin, ardından bağlantıyı tekrar açın.",
  },
  "zh-TW": {
    title: "發送至Amble",
    intro:
      "選擇一個項目以開始與這些 {{count}} 圖像聊天。在您發送之前，不會發送任何內容。",
    intro_one:
      "選擇一個項目以開始與此圖像聊天。在您發送之前，不會發送任何內容。",
    intro_other:
      "選擇一個項目以開始與這些 {{count}} 圖像聊天。在您發送之前，不會發送任何內容。",
    skipped: "{{count}} 共享項目不是圖像，因此被排除在外。",
    skipped_one: "{{count}} 共享項目不是圖像，因此被排除在外。",
    skipped_other: "{{count}} 共享項目不是圖像，因此被排除在外。",
    noProjects: "沒有可用的項目。開啟Amble，連接電腦並新增項目，然後再次共用。",
    failed:
      "無法準備圖像。沒有發送任何內容。再試一次或取消。 （分享失敗） (SHARE_IN_FAILED)",
    cancel: "取消",
    linkTitle: "來自連結的新聊天",
    linkIntro:
      "選擇一個項目以開始與此文字聊天。在您發送之前，不會發送任何內容。",
    linkTooLong:
      "該連結的文字太長，無法開啟。沒有發送任何內容。 (SHARE_IN_LINK_TOO_LONG)",
    linkFailed:
      "無法開始聊天。沒有發送任何內容。再試一次或取消。 （分享失敗） (SHARE_IN_FAILED)",
    linkNoProjects: "沒有可用的項目。連接電腦並新增項目，然後再次開啟連結。",
  },
};
