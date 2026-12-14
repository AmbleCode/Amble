/** Reading and asking about documents: image blocking, find, quotes and open documents. */
export const documentToolsResources = {
  en: {
    remoteImages: {
      notice: "Web images blocked: {{count}}",
      load: "Load images",
      loadLabel: "Load the blocked web images in this document",
      blockedLabel: "Remote image blocked",
    },
    quoteAsk: {
      action: "Quote and ask",
      actionLabel: "Ask about the selected passage in a new chat",
      busy: "Starting chat…",
      note: "Sends only the selected passage and this file's path to a new chat when you press the button. Nothing else from the document is shared.",
      noModel:
        "No model is available for a new chat. Open a chat in this workspace first.",
      disconnected: "Not connected to the host. Try again when it is back.",
      failed: "Could not start the chat. Try again.",
    },
    openDocuments: {
      all: "All {{count}}",
      label: "Open documents: {{count}}",
    },
  },
  ar: {
    remoteImages: {
      notice: "صور الويب المحظورة: {{count}}",
      load: "تحميل الصور",
      loadLabel: "تحميل صور الويب المحظورة في هذا المستند",
      blockedLabel: "صورة بعيدة محظورة",
    },
    quoteAsk: {
      action: "اقتباس وسؤال",
      actionLabel: "اسأل عن المقطع المحدد في دردشة جديدة",
      busy: "جارٍ بدء الدردشة…",
      note: "يرسل المقطع المحدد ومسار هذا الملف فقط إلى دردشة جديدة عند الضغط على الزر. لا تتم مشاركة أي شيء آخر من المستند.",
      noModel:
        "لا يتوفر نموذج لدردشة جديدة. افتح دردشة في مساحة العمل هذه أولاً.",
      disconnected: "غير متصل بالمضيف. حاول مرة أخرى عند عودته.",
      failed: "تعذر بدء الدردشة. حاول مرة أخرى.",
    },
    openDocuments: {
      all: "الكل {{count}}",
      label: "المستندات المفتوحة: {{count}}",
    },
  },
  es: {
    remoteImages: {
      notice: "Imágenes web bloqueadas: {{count}}",
      load: "Cargar imágenes",
      loadLabel: "Cargar las imágenes web bloqueadas de este documento",
      blockedLabel: "Imagen remota bloqueada",
    },
    quoteAsk: {
      action: "Citar y preguntar",
      actionLabel: "Preguntar sobre el pasaje seleccionado en un chat nuevo",
      busy: "Iniciando el chat…",
      note: "Al pulsar el botón, solo se envían el pasaje seleccionado y la ruta de este archivo a un chat nuevo. No se comparte nada más del documento.",
      noModel:
        "No hay ningún modelo disponible para un chat nuevo. Abre antes un chat en este espacio de trabajo.",
      disconnected:
        "Sin conexión con el host. Inténtalo de nuevo cuando vuelva.",
      failed: "No se pudo iniciar el chat. Inténtalo de nuevo.",
    },
    openDocuments: {
      all: "Todos {{count}}",
      label: "Documentos abiertos: {{count}}",
    },
  },
  fr: {
    remoteImages: {
      notice: "Images web bloquées : {{count}}",
      load: "Charger les images",
      loadLabel: "Charger les images web bloquées de ce document",
      blockedLabel: "Image distante bloquée",
    },
    quoteAsk: {
      action: "Citer et demander",
      actionLabel:
        "Poser une question sur le passage sélectionné dans une nouvelle discussion",
      busy: "Démarrage de la discussion…",
      note: "Seuls le passage sélectionné et le chemin de ce fichier sont envoyés à une nouvelle discussion quand vous appuyez sur le bouton. Rien d'autre du document n'est partagé.",
      noModel:
        "Aucun modèle n'est disponible pour une nouvelle discussion. Ouvrez d'abord une discussion dans cet espace de travail.",
      disconnected: "Non connecté à l'hôte. Réessayez à son retour.",
      failed: "Impossible de démarrer la discussion. Réessayez.",
    },
    openDocuments: {
      all: "Tous {{count}}",
      label: "Documents ouverts : {{count}}",
    },
  },
  ja: {
    remoteImages: {
      notice: "ブロックした Web 画像: {{count}}",
      load: "画像を読み込む",
      loadLabel: "このドキュメントでブロックした Web 画像を読み込む",
      blockedLabel: "リモート画像をブロックしました",
    },
    quoteAsk: {
      action: "引用して質問",
      actionLabel: "選択した箇所について新しいチャットで質問する",
      busy: "チャットを開始しています…",
      note: "ボタンを押すと、選択した箇所とこのファイルのパスだけが新しいチャットに送られます。ドキュメントのそれ以外の内容は共有されません。",
      noModel:
        "新しいチャットで使えるモデルがありません。先にこのワークスペースでチャットを開いてください。",
      disconnected:
        "ホストに接続されていません。復旧後にもう一度お試しください。",
      failed: "チャットを開始できませんでした。もう一度お試しください。",
    },
    openDocuments: {
      all: "すべて {{count}}",
      label: "開いているドキュメント: {{count}}",
    },
  },
  ko: {
    remoteImages: {
      notice: "차단된 웹 이미지: {{count}}",
      load: "이미지 불러오기",
      loadLabel: "이 문서에서 차단된 웹 이미지 불러오기",
      blockedLabel: "원격 이미지 차단됨",
    },
    quoteAsk: {
      action: "인용하고 질문하기",
      actionLabel: "선택한 구절에 대해 새 채팅에서 질문하기",
      busy: "채팅을 시작하는 중…",
      note: "버튼을 누르면 선택한 구절과 이 파일의 경로만 새 채팅으로 전송됩니다. 문서의 다른 내용은 공유되지 않습니다.",
      noModel:
        "새 채팅에 사용할 수 있는 모델이 없습니다. 먼저 이 작업 공간에서 채팅을 여세요.",
      disconnected:
        "호스트에 연결되어 있지 않습니다. 연결이 복구되면 다시 시도하세요.",
      failed: "채팅을 시작할 수 없습니다. 다시 시도하세요.",
    },
    openDocuments: {
      all: "전체 {{count}}",
      label: "열린 문서: {{count}}",
    },
  },
  "pt-BR": {
    remoteImages: {
      notice: "Imagens da web bloqueadas: {{count}}",
      load: "Carregar imagens",
      loadLabel: "Carregar as imagens da web bloqueadas neste documento",
      blockedLabel: "Imagem remota bloqueada",
    },
    quoteAsk: {
      action: "Citar e perguntar",
      actionLabel: "Perguntar sobre o trecho selecionado em um novo chat",
      busy: "Iniciando o chat…",
      note: "Ao pressionar o botão, apenas o trecho selecionado e o caminho deste arquivo são enviados a um novo chat. Nada mais do documento é compartilhado.",
      noModel:
        "Nenhum modelo está disponível para um novo chat. Abra antes um chat neste espaço de trabalho.",
      disconnected: "Sem conexão com o host. Tente de novo quando ele voltar.",
      failed: "Não foi possível iniciar o chat. Tente novamente.",
    },
    openDocuments: {
      all: "Todos {{count}}",
      label: "Documentos abertos: {{count}}",
    },
  },
  ru: {
    remoteImages: {
      notice: "Заблокировано веб-изображений: {{count}}",
      load: "Загрузить изображения",
      loadLabel: "Загрузить заблокированные веб-изображения этого документа",
      blockedLabel: "Внешнее изображение заблокировано",
    },
    quoteAsk: {
      action: "Процитировать и спросить",
      actionLabel: "Задать вопрос о выделенном фрагменте в новом чате",
      busy: "Запуск чата…",
      note: "При нажатии кнопки в новый чат отправляются только выделенный фрагмент и путь к этому файлу. Больше ничего из документа не передаётся.",
      noModel:
        "Для нового чата нет доступной модели. Сначала откройте чат в этом рабочем пространстве.",
      disconnected: "Нет связи с хостом. Повторите попытку, когда он вернётся.",
      failed: "Не удалось запустить чат. Повторите попытку.",
    },
    openDocuments: {
      all: "Все {{count}}",
      label: "Открытые документы: {{count}}",
    },
  },
  uk: {
    remoteImages: {
      notice: "Заблоковано вебзображень: {{count}}",
      load: "Завантажити зображення",
      loadLabel: "Завантажити заблоковані вебзображення цього документа",
      blockedLabel: "Віддалене зображення заблоковано",
    },
    quoteAsk: {
      action: "Цитувати й запитати",
      actionLabel: "Поставити запитання про виділений уривок у новому чаті",
      busy: "Запуск чату…",
      note: "Після натискання кнопки до нового чату надсилаються лише виділений уривок і шлях до цього файлу. Більше нічого з документа не передається.",
      noModel:
        "Для нового чату немає доступної моделі. Спершу відкрийте чат у цьому робочому просторі.",
      disconnected:
        "Немає зв'язку з хостом. Повторіть спробу, коли він повернеться.",
      failed: "Не вдалося запустити чат. Повторіть спробу.",
    },
    openDocuments: {
      all: "Усі {{count}}",
      label: "Відкриті документи: {{count}}",
    },
  },
  "zh-CN": {
    remoteImages: {
      notice: "已拦截的网络图片：{{count}}",
      load: "加载图片",
      loadLabel: "加载此文档中被拦截的网络图片",
      blockedLabel: "已拦截远程图片",
    },
    quoteAsk: {
      action: "引用并提问",
      actionLabel: "在新聊天中询问所选段落",
      busy: "正在开始聊天…",
      note: "按下按钮后，只有所选段落和此文件的路径会发送到新聊天。文档中的其他内容不会共享。",
      noModel: "没有可用于新聊天的模型。请先在此工作区打开一个聊天。",
      disconnected: "未连接到主机。恢复后请重试。",
      failed: "无法开始聊天。请重试。",
    },
    openDocuments: {
      all: "全部 {{count}}",
      label: "打开的文档：{{count}}",
    },
  },
  de: {
    remoteImages: {
      notice: "Webbilder blockiert: {{count}}",
      load: "Bilder laden",
      loadLabel: "Laden Sie die blockierten Webbilder in dieses Dokument",
      blockedLabel: "Remote-Bild blockiert",
    },
    quoteAsk: {
      action: "Zitieren und fragen",
      actionLabel:
        "Fragen Sie in einem neuen Chat nach der ausgewählten Passage",
      busy: "Chat wird gestartet…",
      note: "Sendet nur die ausgewählte Passage und den Pfad dieser Datei an einen neuen Chat, wenn Sie auf die Schaltfläche klicken. Nichts anderes aus dem Dokument wird geteilt.",
      noModel:
        "Für einen neuen Chat ist kein Model verfügbar. Öffnen Sie zunächst einen Chat in diesem Arbeitsbereich.",
      disconnected:
        "Keine Verbindung zum Host. Versuchen Sie es erneut, wenn es wieder da ist.",
      failed:
        "Der Chat konnte nicht gestartet werden. Versuchen Sie es erneut.",
    },
    openDocuments: {
      all: "Alle {{count}}",
      label: "Offene Dokumente: {{count}}",
    },
  },
  id: {
    remoteImages: {
      notice: "Gambar web diblokir: {{count}}",
      load: "Muat gambar",
      loadLabel: "Muat gambar web yang diblokir dalam dokumen ini",
      blockedLabel: "Gambar jarak jauh diblokir",
    },
    quoteAsk: {
      action: "Kutip dan tanyakan",
      actionLabel: "Tanyakan tentang bagian yang dipilih dalam obrolan baru",
      busy: "Memulai obrolan…",
      note: "Hanya mengirimkan bagian yang dipilih dan jalur file ini ke obrolan baru saat Anda menekan tombol. Tidak ada hal lain dari dokumen yang dibagikan.",
      noModel:
        "Tidak ada model yang tersedia untuk obrolan baru. Buka obrolan di ruang kerja ini terlebih dahulu.",
      disconnected: "Tidak terhubung ke host. Coba lagi ketika sudah kembali.",
      failed: "Tidak dapat memulai obrolan. Coba lagi.",
    },
    openDocuments: {
      all: "Semua {{count}}",
      label: "Buka dokumen: {{count}}",
    },
  },
  it: {
    remoteImages: {
      notice: "Immagini Web bloccate: {{count}}",
      load: "Carica immagini",
      loadLabel: "Carica le immagini web bloccate in questo documento",
      blockedLabel: "Immagine remota bloccata",
    },
    quoteAsk: {
      action: "Cita e chiedi",
      actionLabel:
        "Chiedi informazioni sul passaggio selezionato in una nuova chat",
      busy: "Avvio della chat…",
      note: "Invia solo il passaggio selezionato e il percorso di questo file a una nuova chat quando premi il pulsante. Nient'altro del documento viene condiviso.",
      noModel:
        "Nessun modello è disponibile per una nuova chat. Apri prima una chat in quest'area di lavoro.",
      disconnected: "Non connesso all'host. Riprova quando torna.",
      failed: "Impossibile avviare la chat. Riprova.",
    },
    openDocuments: {
      all: "Tutti {{count}}",
      label: "Documenti aperti: {{count}}",
    },
  },
  pl: {
    remoteImages: {
      notice: "Obrazy internetowe zablokowane: {{count}}",
      load: "Załaduj obrazy",
      loadLabel: "Załaduj zablokowane obrazy internetowe do tego dokumentu",
      blockedLabel: "Zdalny obraz zablokowany",
    },
    quoteAsk: {
      action: "Cytuj i pytaj",
      actionLabel: "Zapytaj o wybrany fragment na nowym czacie",
      busy: "Rozpoczynam czat…",
      note: "Po naciśnięciu przycisku wysyła tylko wybrany fragment i ścieżkę tego pliku do nowego czatu. Nic innego z dokumentu nie jest udostępniane.",
      noModel:
        "Żaden model nie jest dostępny dla nowego czatu. Najpierw otwórz czat w tym obszarze roboczym.",
      disconnected:
        "Brak połączenia z hostem. Spróbuj ponownie, gdy wszystko wróci.",
      failed: "Nie można rozpocząć czatu. Spróbuj ponownie.",
    },
    openDocuments: {
      all: "Wszystkie {{count}}",
      label: "Otwarte dokumenty: {{count}}",
    },
  },
  tr: {
    remoteImages: {
      notice: "Web resimleri engellendi: {{count}}",
      load: "Resimleri yükle",
      loadLabel: "Engellenen web görsellerini bu belgeye yükleyin",
      blockedLabel: "Uzak resim engellendi",
    },
    quoteAsk: {
      action: "Alıntı yapın ve sorun",
      actionLabel: "Yeni bir sohbette seçilen pasaj hakkında soru sorun",
      busy: "Sohbet başlatılıyor…",
      note: "Düğmeye bastığınızda yalnızca seçilen pasajı ve bu dosyanın yolunu yeni bir sohbete gönderir. Belgeden başka hiçbir şey paylaşılmaz.",
      noModel:
        "Yeni bir sohbet için herhangi bir model mevcut değil. Önce bu çalışma alanında bir sohbet açın.",
      disconnected:
        "Ana bilgisayara bağlı değil. Geri döndüğünde tekrar deneyin.",
      failed: "Sohbet başlatılamadı. Tekrar deneyin.",
    },
    openDocuments: {
      all: "Hepsi {{count}}",
      label: "Belgeleri aç: {{count}}",
    },
  },
  "zh-TW": {
    remoteImages: {
      notice: "被封鎖的網路影像：{{count}}",
      load: "載入圖片",
      loadLabel: "載入本文檔中被封鎖的網路圖像",
      blockedLabel: "遠端影像被屏蔽",
    },
    quoteAsk: {
      action: "報價並詢問",
      actionLabel: "在新聊天中詢問所選段落",
      busy: "開始聊天...",
      note: "當您按下按鈕時，僅將選定的段落和該檔案的路徑傳送至新聊天。該文檔中沒有其他內容被共用。",
      noModel: "沒有可用於新聊天的模型。首先在此工作區中開啟聊天。",
      disconnected: "未連接到主機。當它回來時再試一次。",
      failed: "無法開始聊天。再試一次。",
    },
    openDocuments: {
      all: "所有{{count}}",
      label: "開啟文件：{{count}}",
    },
  },
} as const;
