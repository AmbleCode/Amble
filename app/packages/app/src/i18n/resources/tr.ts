// Machine-made translation of the English catalog. Native review is required before release.
// Some strings reuse translations from the MIT-licensed reference source recorded in
// legal/licenses/hermes-conduit-d5fb400c-MIT.txt and legal/third-party-notices.txt.
// Modified by Amble Contributors. See app/MODIFICATIONS.md.
export const tr = {
  dependencyAlerts: {
    title: "Bağımlılık uyarıları",
    subtitle:
      "GitHub Dependabot bu depo için uyarı verir. Proje etkisi araştırma gerektirir.",
    refresh: "Uyarıları yenile",
    reading: "Uyarılar okunuyor…",
    updateHost:
      "Bağımlılık uyarılarını okumak için bu bilgisayardaki Amble dosyasını güncelleyin.",
    connect: "Uyarıları okumak için bu bilgisayara bağlanın.",
    initial:
      "Bu bilgisayarın mevcut GitHub CLI oturum açma özelliğini kullanarak uyarıları okumak için yenileyin.",
    needsFullAccess:
      "Bağımlılık uyarıları bu bilgisayara ve projeye Tam Erişim gerektirir.",
    readAt: "{{repository}} · Okumak {{time}}",
    partial:
      "En son güncellenen uyarıların 50'si gösteriliyor. Bu kısmi bir listedir.",
    severityLabel: "Önem düzeyi",
    chooseSeverity: "Önem derecesini seçin",
    noSeverities: "Önem derecesi mevcut değil.",
    severity: {
      all: "Tüm önem dereceleri",
      critical: "Kritik",
      high: "Yüksek",
      medium: "Orta",
      low: "Düşük",
      unknown: "Bilinmiyor",
    },
    noMatch: "Bu filtreyle eşleşen uyarı yok.",
    noOpen:
      "GitHub bu okumada hiçbir açık uyarı bildirmedi. Bu bir güvenlik değerlendirmesi değildir.",
    rowLabel: "Uyarı {{number}}: {{package}}, {{severity}}",
    previousRead: "Önceki okuma; kullanmadan önce yenileyin.",
    scope: {
      runtime: "çalışma zamanı bağımlılığı",
      development: "kalkınma bağımlılığı",
      unknown: "bilinmeyen kapsamın bağımlılığı",
    },
    affected: "Etkilenen: {{range}}",
    firstPatched: "İlk yamalı sürüm: {{version}}",
    noPatched: "Yamalı sürüm bildirilmedi.",
    githubStatus: "GitHub durumu: {{state}}",
    prepare: "Onarım taslağını hazırlayın",
    draftField: "Taslağı onar",
    draftAccessibility: "Bağımlılık onarım taslağı",
    draftHint:
      "İnceleyin ve düzenleyin, ardından görüşmenize ekleyin. Gönderme açık olarak kalır.",
    add: "Konuşma taslağına ekle",
    clear: "Onarım taslağını temizle",
    notice: {
      added: "Gönderilmemiş bir görüşme taslağına eklendi.",
      draftLimit:
        "Daha fazla uyarı seçmeden önce mevcut onarım taslağınızı saklayın veya temizleyin.",
    },
    errors: {
      DEPENDENCY_ALERTS_BUSY:
        "Başka bir uyarı okuması yürütülüyor. Bittiğinde tekrar deneyin.",
      DEPENDENCY_ALERTS_DENIED:
        "Bağımlılık uyarıları bu projeye mevcut Tam Erişimi gerektirir.",
      DEPENDENCY_ALERTS_CLI_MISSING:
        "GitHub CLI (gh) bu bilgisayarda bulunamadı. Kurun, `gh auth login` çalıştırın, ardından yenileyin.",
      DEPENDENCY_ALERTS_SIGN_IN_REQUIRED:
        "Bu bilgisayardaki GitHub CLI oturum açmamış veya oturum açma süresi dolmuş. Orada `gh auth login` komutunu çalıştırın, ardından yenileyin.",
      DEPENDENCY_ALERTS_SCOPE_MISSING:
        "Bu bilgisayardaki GitHub CLI oturum açma işleminin uyarıları okuma izni yok. Orada `gh auth refresh -h github.com -s security_events` komutunu çalıştırın, ardından yenileyin.",
      DEPENDENCY_ALERTS_ACCESS_UNAVAILABLE:
        'Bu bilgisayarda oturum açan GitHub hesabı bu havuzun uyarılarını okuyamıyor. Hesabı `gh auth status` ile kontrol edin. Depoya veya güvenlik yöneticisi rolüne yazma erişimi gerekiyor; ince taneli bir tokenın aynı zamanda "Dependabot uyarıları: Oku"ya ihtiyacı vardır.',
      DEPENDENCY_ALERTS_DISABLED:
        "Bu depo için Dependabot uyarıları kapatıldı. Bir arşiv yöneticisi bunları GitHub üzerindeki arşivin güvenlik ayarlarından açabilir ve ardından yenileyebilir.",
      DEPENDENCY_ALERTS_ARCHIVED:
        "Bu depo arşivlenmiştir, dolayısıyla GitHub bunun için Dependabot uyarıları sağlamaz.",
      DEPENDENCY_ALERTS_RATE_LIMITED:
        "GitHub'un bu hesap için istek limiti doldu. Bir süre bekleyip yenileyin.",
      DEPENDENCY_ALERTS_NETWORK:
        "Bu bilgisayar GitHub'dan yanıt alamadı. İnternet bağlantısını kontrol edin ve ardından yenileyin.",
      DEPENDENCY_ALERTS_UNSUPPORTED_REPOSITORY:
        "Bu projenin başlangıç ​​uzaktan kumandası eksik veya github.com'da yok. Bağımlılık uyarılarının bir github.com deposuna ihtiyacı vardır; `git remote -v` ile kontrol edin.",
      DEPENDENCY_ALERTS_SCOPE_CHANGED:
        "Depo, uyarı veya görüşme değişti. Taslağınız saklanıyor. Tekrar denemeden önce kaynağı ve hedefi kontrol edin.",
      DEPENDENCY_ALERTS_INVALID_RESPONSE:
        "GitHub desteklenmeyen veya büyük boyutlu bir uyarı yanıtı döndürdü. Tekrar denemek için yenileyin.",
      DEPENDENCY_ALERTS_NO_REPLY:
        "Bu projeyi çalıştıran bilgisayar uyarı döndürmedi. Bağlantıyı kontrol edin, ardından yenileyin.",
      DEPENDENCY_ALERTS_UNAVAILABLE:
        "Uyarılar okunamadı. Bu bilgisayardaki bu projede, GitHub'ün cevabını görmek için `gh api repos/{owner}/{repo}/dependabot/alerts`'ı çalıştırın.",
    },
  },
  publicLinks: {
    sectionTitle: "Kamu hizmeti bağlantıları",
    notMountedTitle: "Bu bilgisayarda herkese açık bağlantılar mevcut değil",
    notMountedListener:
      "Özel bir serviceProxy.listen dinleyicisi ekleyin, ardından daemon dinleyicisini yalnızca geri döngülü veya parola korumalı tutun.",
    notMountedPassword:
      "Bir daemon parolası belirleyin veya daemon dinleyicisini yalnızca geri döngüde tutun, ardından bu paneli yeniden açın.",
    notMountedCode: "PUBLIC_LINK_NOT_MOUNTED",
  },
  pluginCombobox: {
    searching: "Arama…",
    empty: "Sonuç Yok",
    failed: "Arama başarısız oldu: {{message}}",
  },
  paneFind: {
    connectionFailure:
      "Bu sohbette arama yapılamadı. Ana bilgisayar bağlantısını kontrol edin ve yeniden deneyin.",
    historyChangedFailure: "Arama sırasında sohbet değişti. Tekrar arayın.",
    revealFailure: "Bu maç gösterilemedi. Tekrar dene.",
    searching: "Arama…",
    loading: "Yükleniyor…",
    failed: "başarısız",
    retry: "Yeniden Dene",
    title: "Bulmak",
    placeholder: "Bölmede bul",
    close: "Kapat Bul",
    matches: "Eşleşmeleri bul",
    previous: "Önceki maç",
    next: "Sonraki maç",
    toggleReplace: "Değiştirmeyi aç / kapat",
    replaceWith: "Şununla değiştir:",
    replace: "Değiştir",
    replaceAll: "Tümünü değiştir",
    noMatches: "Eşleşme yok",
    position: "{{current}} / {{total}}",
    total: "{{total}} eşleşme",
  },
  common: {
    bottomSheetBackdrop: "Bottom sayfası arka planı",
    back: "Geri",
    loading: "Yükleniyor...",
    actions: {
      save: "Kaydet",
      back: "Geri",
      cancel: "Vazgeç",
      close: "Kapat",
      copy: "Kopyala",
      copyLine: "Satırı kopyala",
      dismiss: "Kapat",
      reload: "Yeniden yükle",
      retry: "Yeniden Dene",
      search: "Ara",
      select: "Seçme",
      selectAll: "Tümünü seç",
      details: "Ayrıntılar",
    },
    placeholders: {
      search: "Aramak...",
    },
    empty: {
      noResults: "Sonuç bulunamadı",
      noOptionsMatchSearch: "Aramanızla eşleşen seçenek yok.",
    },
    states: {
      loading: "Yükleniyor...",
      starting: "Başlangıç...",
      copied: "Kopyalandı",
      copiedLabel: "Kopyalandı {{label}}",
      downloadComplete: "İndirme tamamlandı",
      downloadFailed: "İndirme başarısız oldu",
    },
    errors: {
      error: "Hata",
      unableToSave: "Kaydedilemiyor",
      unableToCopy: "Kopyalanamıyor",
      nameRequired: "Ad gerekli",
      daemonUnavailable: "Daemon kullanılamıyor",
      daemonClientUnavailable: "Daemon istemcisi kullanılamıyor",
      daemonClientDisconnected: "Daemon istemcisinin bağlantısı kesildi",
      noFileFound: "{{token}} için dosya bulunamadı",
      folderOutsideWorkspace: "{{path}} bu çalışma alanının dışında",
      unexpectedDictationError: "Dikte işlenirken beklenmeyen bir hata oluştu.",
      hostNotConnected: "Ana bilgisayar bağlı değil",
    },
    connectionStatus: {
      online: "Çevrimiçi",
      connecting: "Bağlanıyor",
      offline: "Çevrimdışı",
      error: "Hata",
      idle: "Boşta",
    },
  },
  shell: {
    menu: {
      toggleSidebar: "Kenar çubuğunu aç/kapat",
      open: "Menüyü aç",
      close: "Menüyü kapat",
    },
    commandCenter: {
      placeholder: "Çalışma alanlarını, dosyaları ve eylemleri arayın...",
      placeholderWithoutFiles: "Çalışma alanlarını ve eylemleri arayın...",
      filePlaceholder: "Dosyaları ara...",
      workspacePlaceholder: "Çalışma alanlarını arayın...",
      actionPlaceholder: "Arama işlemleri...",
      searchingFiles: "Dosyalar aranıyor...",
      noMatches: "Eşleşme yok",
      actions: "Eylemler",
      files: "Dosyalar",
      workspaces: "Çalışma alanları",
      recentWorkspaces: "Son çalışma alanları",
      tabs: {
        all: "Tümü",
        workspaces: "Çalışma alanları",
        files: "Dosyalar",
        actions: "Eylemler",
      },
      newAgent: "Yeni temsilci",
      open: "{{name}}'ı aç",
      openInSidePane: "Yan bölmede {{name}}'ı açın",
      openInFocusedPane: "Odaklanılan bölmede {{name}}'ı aç",
      addProject: "Proje ekle",
      home: "Ev",
      groupByProject: "Projeye göre gruplandır",
      groupByStatus: "Duruma göre grupla",
      copyBrowserHostName: "Tarayıcı ana bilgisayar adını kopyala",
      profileGroupLabel: "Profil",
      profileSearchKeywords: "profil profili uygula aracı profili ön ayarı",
      modelGroupLabel: "Model",
      modelSearchKeywords:
        "modeli değiştir modeli değiştir modeli ayarla modeli seç",
      thinkingGroupLabel: "Düşünüyor",
      thinkingSearchKeywords: "muhakeme çaba düşünme düşünmek",
      modeGroupLabel: "Mod",
      modeSearchKeywords: "erişim izni onay modu",
      planModeGroupLabel: "Plan modu",
      planModeSearchKeywords: "plan planlama plan modu",
      fastModeGroupLabel: "Hızlı",
      fastModeSearchKeywords: "hızlı hızlı düşük gecikme süresi",
      settingOn: "Açık",
      settingOff: "Kapalı",
    },
  },
  composer: {
    placeholders: {
      desktop:
        "Temsilciye mesaj gönderin, @files etiketleyin veya /commands ve /skills kullanın",
      mobile: "Mesaj, @files, /commands",
      fallback: "Mesaj...",
      terminal: "İstem",
    },
    input: {
      accessibilityLabel: "Mesaj aracısı...",
      terminalAccessibilityLabel: "Terminal istemi",
      fullscreen: "Tam ekran",
      exitFullscreen: "Tam ekrandan çık",
      focusHint: "Odaklanmak için {{shortcut}}",
      addAttachment: "Ek ekle",
      interruptAgent: "Kesinti aracısı",
      queueMessage: "Sıra mesajı",
      sendAndInterrupt: "Gönder ve kes",
      sendAndSteer: "Gönder ve yönlendir",
      sendMessage: "Mesaj gönder",
      longPressToQueue: "Sıraya girmek için uzun basın",
      longPressToSendNow: "Şimdi göndermek için uzun basın",
      queue: "Sıraya al",
      send: "Gönder",
    },
    cancel: {
      cancelingAgent: "İptal acentesi",
      stopAgent: "Ajanı durdur",
      interrupt: "Yarıda Kes",
    },
    voice: {
      enableVoiceMode: "Ses modunu etkinleştir",
      voiceMode: "Ses modu",
      unmuteVoiceMode: "Ses modunun sesini aç",
      muteVoiceMode: "Sesi kapat modu",
      stopDictation: "Dikteyi durdur",
      startDictation: "Dikteyi başlat",
      unmuteVoice: "Sesi aç",
      muteVoice: "Sesi kapat",
      dictation: "Dikte",
      interruptBeforeVoice:
        "Ses modunu başlatmadan önce temsilcinin sözünü kesin",
    },
    queue: {
      title: "Sıraya alınan iletiler",
      edit: "Sıradaki mesajı düzenle",
      sendNow: "Sıraya alınmış mesajı şimdi gönder",
      cancel: "Sıraya alınmış mesajı iptal et",
      paused: "Siz bir mesaj gönderene kadar sıra duraklatıldı",
      sentBy: "{{title}} tarafından gönderildi",
      agentFinished: "{{title}} bitti",
      agentErrored: "{{title}} hatalı",
      agentNeedsPermission: "{{title}} izne ihtiyaç duyuyor",
      agentClosed: "{{title}} kapalı",
      changeRequestUpdate: "PR güncelleme",
      changeRequestUpdate_mr: "MR güncelleme",
      switchesTo: "{{provider}}'a geçer",
      attachmentCount_one: "{{count}} ek",
      attachmentCount_other: "{{count}} ek",
      alreadySending: "Mesaj zaten gönderiliyor",
      loadFailed: "Sıra yüklenemedi",
      retry: "Yeniden Dene",
    },
    attachments: {
      addImage: "Resim ekle",
      pasteImage: "Resmi yapıştır",
      addFile: "Dosya yükle",
      addIssueOrPr: "Sorun ekle veya PR",
      addIssueOrPr_mr: "Sorun ekle veya MR",
      attachPluginSource: "{{source}} ekle",
      dropImagesHere: "Resimleri buraya bırakın",
      dropFilesHere: "Dosyaları buraya bırakın",
      openImage: "Resim ekini aç",
      removeAttachment: "Eki kaldır",
      removeImage: "Resim ekini kaldır",
      removeFile: "Dosya ekini kaldır",
      openGithub: "{{kind}} {{number}}'i aç",
      removeGithub: "{{kind}} {{number}}'i kaldır",
      element: "Öğe",
      openBrowserElement: "Tarayıcı öğesi ekini aç",
      removeBrowserElement: "Tarayıcı öğesi ekini kaldır",
      openReview: "İnceleme ekini aç",
      removeReview: "İnceleme ekini kaldır",
      recentPrompts: "Son istemler",
      addMedia: "Fotoğraf veya video ekleyin",
    },
    errors: {
      removePluginCommandAttachments:
        "/{{command}} komutunu çalıştırmak için ekleri kaldırın.",
      failedToSend: "Mesaj gönderilemedi",
      failedToCreateAgent: "Temsilci oluşturulamadı",
      noHostSelected: "Ana makine seçilmedi",
      initialPromptRequired: "İlk istem gerekli",
      alreadyLoading: "Zaten yükleniyor",
      uploadFailed: "Dosya yüklenemedi",
      noClipboardImage:
        "Geçerli panoda resim yok. Klavyenizden yapıştırmayı deneyin.",
      pasteImageFailed: "Resim yapıştırılamadı",
      fileTooLarge: "{{fileName}} çok büyük (maks. {{size}})",
    },
    providerSwitch: {
      switchingNextMessage: "Sonraki mesajda {{provider}}'a geçiliyor",
      switchingAfterTurn: "Bu dönüşten sonra {{provider}}'a geçilecek",
    },
    clientCommands: {
      archiveAgent: "Mevcut temsilciyi arşivle",
      freshDraft: "Bu temsilciyi arşivleyin ve yeni bir taslak başlatın",
      sendLater:
        "Bu mesajı bir süreliğine veya kullanım sıfırlanıncaya kadar sıraya koy",
      togglePet: "Yüzen evcil hayvanı göster veya gizle",
      hatchPet: "Açıklamadan yeni bir evcil hayvan elde edin",
      orchestration:
        "Bu ana bilgisayarın modellerinde ve diğer cihazlarınızda bir görevi çalıştırın",
    },
    github: {
      searching: "Arama...",
      noResults: "Sonuç bulunamadı.",
      searchPlaceholder: "Arama sorunları ve PR'ler...",
      searchPlaceholder_mr: "Arama sorunları ve MR'ler...",
      title: "Sorunu ekleyin veya PR",
      title_mr: "Sorunu ekleyin veya MR",
    },
    recentPrompts: {
      title: "Son istemler",
      searchPlaceholder: "Arama istemleri...",
      empty: "Bu görüşmede herhangi bir istem yüklenmedi",
      noMatch: "Eşleşen istem yok",
      hint: "Taslağınıza metin ekler. Ekler dahil değildir.",
    },
  },
  agentControls: {
    provider: {
      fallback: "Sağlayıcı",
      select: "Temsilci sağlayıcıyı seçin",
    },
    thinking: {
      title: "Düşünüyor",
      unknown: "Bilinmiyor",
      extraHigh: "Çok Yüksek",
      select: "Düşünme seçeneğini seçin",
      selectWithValue: "Düşünme seçeneğini seçin ({{value}})",
    },
    model: {
      unknown: "Bilinmeyen model",
    },
    features: {
      title: "Özellikler",
      open: "Açık temsilci özellikleri",
      on: "Açık",
      off: "Kapalı",
    },
    mode: {
      title: "Mod",
      searchPlaceholder: "Arama modları...",
      selectWithValue: "Temsilci modunu seçin ({{value}})",
      projectGroup: "Bu projeden",
    },
    sheet: {
      title: "Temsilci ayarları",
    },
    hints: {
      thinking: "Düşünme modu",
      model: "Modeli değiştir",
      mode: "Modu değiştir",
    },
  },
  agentStream: {
    empty: "Bu temsilciyle sohbet etmeye başlayın...",
    scrollToBottom: "Aşağıya doğru kaydır",
    historyLoadFailed: "Temsilci geçmişi yüklenemedi",
    messageCapped: "Bu ileti sınırlandı ({{bytes}} bayt).",
    permission: {
      rejectedPlan: "Reddedilen plan",
      approvedPlan: "Onaylanmış plan",
      canceledPlan: "İptal edilen plan",
      plan: "Plan",
      required: "İzin Gerekli",
      deny: "Reddetmek",
      accept: "Kabul etmek",
      implement: "Uygulamak",
      question: "Nasıl ilerlemek istersiniz?",
      proposedPlan: "Önerilen plan",
    },
  },
  agentPanel: {
    states: {
      notFound: "Temsilci bulunamadı",
      failedToLoad: "Aracı yüklenemedi",
      reconnecting: "Yeniden bağlanılıyor",
      updating: "Mesajlar güncelleniyor",
      loadingAgent: "Yükleme aracısı",
      loadingHistory: "Temsilci geçmişi yükleniyor",
      timelineSyncFailed: "Temsilci geçmişi yenilenemedi.",
      timelineSyncRetrying: "Yeniden deneniyor…",
      archivingTitle: "Arşivleme aracısı...",
      archivingSubtitle: "Bu temsilci arşivlenirken lütfen bekleyin.",
    },
    unavailable: {
      selectedHost: "Seçilen ana bilgisayar",
      unknownHost:
        "Bu aracı, bu cihazda {{serverLabel}} yapılandırılmadığından açılamıyor.",
      addHost:
        "Devam etmek için Ayarlar'da ana makineyi ekleyin veya yapılandırılmış bir sunucuda bir aracı açın.",
      preparingSession: "{{serverLabel}} oturumu hazırlanıyor...",
      connecting: "{{serverLabel}}'a bağlanılıyor...",
      showSoon: "Birazdan bu ajana göstereceğiz.",
      showWhenOnline:
        "Toplantı sahibi çevrimiçi olduğunda bu temsilciye göstereceğiz.",
      reconnectingTo: "{{serverLabel}} cihazına yeniden bağlanılıyor...",
      showAgainWhenReachable:
        "Toplantı sahibine ulaşılabilir olur olmaz bu temsilciyi tekrar göstereceğiz.",
    },
    archived: {
      callout: "Bu temsilci arşivlendi",
      unarchive: "Arşivden kaldır",
      unarchiving: "Arşivden kaldırılıyor...",
    },
  },
  sessions: {
    title: "Tarih",
    empty: "Henüz oturum yok",
    noMatches: "Eşleşen oturum yok",
    tooManyMatches: "Çok fazla eşleşme — aramanızı daraltın",
    hostLoadFailed: "{{host}}: Geçmiş yüklenemedi",
    searchPlaceholder: "Arama geçmişi",
    actions: {
      loadMore: "Daha fazlasını yükle",
      clearSearch: "Aramayı temizle",
    },
    matchUser: "Kullanıcı mesajı",
    matchAssistant: "Asistan yanıtı",
    contentSearchPartial:
      "{{host}}: Kaydedilmiş mesaj anlık görüntülerini arar. Bazı geçmişler eksik olabilir.",
    contentSearchUnavailable:
      "{{host}}: Yalnızca adları, unvanları ve dalları arar.",
    contentSearchLimited:
      "{{host}}: Mesaj arama sınırına ulaştı. Daha dar bir arama yapmayı deneyin.",
  },
  waiting: {
    title: "bekliyor",
    subtitle:
      "Bir süre bekleyen veya kullanımın geri dönmesini bekleyen sohbetler",
  },
  sendLater: {
    title: "Daha sonra gönder",
    cancel: "Vazgeç",
    submit: "Zamanlama",
    scheduling: "Planlama...",
    whenLabel: "Ne Zaman",
    whenHint:
      "Bir gecikme (2 saat, 45 dakika), bir saat (21:30), bir tarih (2026-12-10) veya sıfırlama.",
    whenPlaceholder: "2h, 21:30, 2026-12-10 veya sıfırla",
    whenInvalid: "2026-12-10, 21:30'u kullanın veya sıfırlayın.",
    open: "Daha sonra gönder",
  },
  agentList: {
    fallbackTitle: "Yeni oturum",
    dateSections: {
      recent: "Son Kullanılanlar",
      today: "Bugün",
      yesterday: "Dün",
      thisWeek: "Bu hafta",
      thisMonth: "Bu ay",
      older: "daha yaşlı",
    },
    status: {
      initializing: "Başlatılıyor",
      idle: "Boşta",
      running: "Çalışıyor",
      error: "Hata",
      closed: "Kapalı",
    },
    badges: {
      archived: "Arşivlendi",
      pending: "{{count}} beklemede",
      attention: "Dikkat",
    },
    archiveSheet: {
      hostOffline: "Çevrimdışı barındırın",
      runningAgent:
        "Bu temsilci hâlâ çalışıyor. Arşivlenmesi aracıyı durduracaktır.",
      archive: "Arşivle",
      title: "Arşiv ajanı mı?",
      message:
        "Arşivleme bu aracıyı durdurur ve bağlı tüm cihazlardaki etkin listelerden kaldırır. Yönetilen alt aracılar da arşivlenebilir. Konuşma, arşivden çıkarabileceğiniz Arşivlenmiş sohbetlerde kayıtlı kalır.",
      failed:
        "Temsilci arşivlenemedi. Bilgisayar bağlantısını kontrol edip tekrar deneyin.",
    },
  },
  message: {
    diagram: {
      diagram: "Diyagram",
      zoomIn: "Yakınlaştır",
      zoomOut: "Uzaklaştır",
      resetZoom: "Görünümü sıfırla",
      fullscreen: "Tam ekran",
      viewSource: "Kaynağı görüntüle",
      viewDiagram: "Diyagramı görüntüle",
    },
    actions: {
      copyQuote: "Alıntıyı kopyala",
      copyCode: "Kodu kopyala",
      copyTurn: "Dönüşü kopyala",
      copyMessage: "Mesajı kopyala",
      forkMenu: "Buradan sohbeti çatallayın",
      turnStats: "İstatistikleri çevirin",
      forkInNewTab: "Yeni bir sekmede çatallayın",
      forkInNewWorkspace: "Yeni bir çalışma alanında çatal",
      forkUnavailable: "Bunu kullanmak için ana bilgisayarı güncelleyin.",
      forkMissingWorkspace: "Bu temsilci bir çalışma alanında değil.",
      forkFailed: "Sohbet çatallanamadı",
      openFile: "Dosyayı aç",
      copied: "Kopyalandı",
      forkInNewChat: "Yeni bir sohbete katılın",
    },
    attachments: {
      dismissImage: "Resmi kapat",
      closeImage: "Resmi kapat",
      imageLoadFailed: "Resim yüklenemedi",
      imageUnavailable: "Resim kullanılamıyor",
      imagePreviewUnavailable: "Resim önizlemesi kullanılamıyor.",
      imagePreviewLoadFailed: "Resim önizlemesi yüklenemiyor.",
      review: "İnceleme",
      commentsOne: "1 yorum",
      commentsMany: "{{count}} yorum",
      textAttachment: "Metin eki",
      text: "Metin",
      file: "Dosya",
      openInTab: "Sekmede aç",
      openChatHistory: "Sohbet geçmişini aç",
      chatHistoryTitle: "Sohbet geçmişi",
      chatHistorySnapshot:
        "Orijinal görüşme artık mevcut değil. Bu mesajla kaydedilen kopya gösteriliyor.",
      chatHistoryUnavailable: "Bu sohbet geçmişi artık kullanılamıyor.",
    },
    speak: {
      header: "konuştu",
    },
    activity: {
      details: "Ayrıntılar",
    },
    dictation: {
      insecureContext:
        "Mikrofonu kullanmak için HTTPS veya localhost üzerinden Amble'yi açın.",
      unsupported: "Dikte bu tarayıcıda kullanılamıyor.",
      noMicrophone: "Bir mikrofon bağlayın ve tekrar deneyin.",
      permissionDenied: "Mikrofon erişimine izin verin ve tekrar deneyin.",
      startFailed: "Dikte başlatılamadı. Tekrar deneyin.",
      paused: "Mikrofon kesildi. Devam edilmesi bekleniyor…",
      start: "Sesli dikteyi başlat",
      cancel: "Dikteyi iptal et",
      retry: "Dikteyi yeniden dene",
      insert: "Transkripsiyon ekle",
      insertAndSend: "Transkripsiyonu ekleyin ve gönderin",
      failed: "Dikte başarısız oldu: {{error}}",
      failedRetry: "Dikte başarısız oldu. Yeniden dene'ye dokunun.",
      liveStarted:
        "Dikte ediyorum. Kelimeler tanındıkları şekliyle mesajda görünür.",
      liveDone: "Dikte, {{count}} kelime ekledi.",
      liveDone_one: "Dikteye {{count}} kelime eklendi.",
      liveDone_other: "Dikte, {{count}} kelime ekledi.",
      liveFailedKept:
        "Dikte başarısız oldu. Şu ana kadar tanınan kelimeler mesajda saklanır.",
    },
    question: {
      responseFailed: "Yanıtınız gönderilemedi. Tekrar deneyin.",
      submit: "Göndermek",
      next: "Sonraki",
      answerPlaceholder: "Cevabınızı yazın...",
      otherPlaceholder: "Diğer...",
    },
    backgroundWork: {
      heartbeat: "Kalp atışı",
      pillOne: "1 arka plan görevi",
      pillMany: "{{count}} arka plan görevi",
      notRunning: "Artık çalışmıyor",
      dismiss: "Kapat",
      stop: "Durdur",
      stopping: "Durduruluyor...",
      stopError: "Durdurma onaylanamadı.",
      label: "Arka planda",
      title: "Arka plan çalışması",
      waiting: "Arka plan çalışmasının ayrıntılarını bekliyorum",
      error: "Arka plan çalışması yüklenemedi",
      retry: "Yeniden Dene",
      running: "Arka plan çalışması çalışıyor",
      shell: "Kabuk",
      monitor: "Monitör",
      other: "Diğer işler",
    },
    todo: {
      title: "Görevler",
      empty: "Henüz görev yok.",
      tasksProgress: "{{completed}}/{{total}} görevler",
      activity: {
        created: "{{count}} görev oluşturuldu",
        added: "Eklendi",
        started: "Başlatıldı",
        completed: "Tamamlandı",
      },
      currentTask: "Mevcut görev: {{task}}",
    },
    turnFooter: {
      workedFor: "{{duration}} için çalıştı",
    },
    providerSwitch: {
      switched: "{{from}}'dan {{to}}'e geçildi",
      contextSummary:
        "{{count}} öğe aktarıldı ({{chars}} / {{budget}} karakter)",
      trimmed: "Kırpıldı: {{reasons}}",
      reasonTailWindow: "pencerenin ötesindeki eski tarih",
      reasonCharBudget: "karakter bütçesi",
    },
    compaction: {
      loading: "Sıkıştırılıyor...",
      auto: "Bağlam otomatik olarak sıkıştırıldı",
      manual: "Bağlam manuel olarak sıkıştırıldı",
      withTokens: "Bağlam sıkıştırılmış ({{tokens}}K belirteç)",
      completed: "Bağlam sıkıştırılmış",
    },
    video: {
      play: "Oynat",
      pause: "Duraklat",
      mute: "Sessiz",
      unmute: "Sesi Aç",
      volume: "Hacim",
    },
  },
  importSession: {
    title: "Oturumu içe aktar",
    chooseHostTitle: "Ana makineden içe aktar",
    searchPlaceholder: "Oturumları ara...",
    scope: {
      host: "{{host}} tarihindeki oturumlar",
      workspace: "Bu çalışma alanı",
    },
    filters: {
      all: "Tümü",
    },
    status: {
      connectHost:
        "Oturumları içe aktarmak için bir toplantı sahibine bağlanın",
      updateHost: "Oturumları içe aktarmak için ana bilgisayarı güncelleyin.",
      noProviders: "Hiçbir içe aktarılabilir sağlayıcı etkin değil.",
      loading: "Son oturumlar yükleniyor...",
      failedProvider: "{{provider}} oturum yüklenemedi",
      failedImport: "Seçilen oturum içe aktarılamadı.",
    },
    actions: {
      refresh: "Oturumları yenile",
      showAll: "Tümünü göster",
      loadMore: "Daha fazlasını yükle",
    },
    preview: {
      untitledSession: "Başlıksız oturum",
      noPrompt: "Hızlı önizleme yok",
    },
    empty: {
      noRecent: "İçe aktarılacak yeni oturum yok.",
      noMatches: "Aramanızla eşleşen oturum yok.",
      alreadyImported: "Son oturumların tümü zaten içe aktarılmıştır.",
      noProviderSessions: "{{provider}} oturum bulunamadı.",
    },
    row: {
      importing: "İçe aktarılıyor...",
    },
    providerSessions: "Temsilci oturumları",
    handoff: {
      openExport: "Dışa aktarma dosyasını aç",
      searchConversations: "Konuşma başlıklarını arayın",
      exportLoaded_one: "{{name}} · {{count}} görüşme incelenmeye hazır",
      exportLoaded_other: "{{name}} · {{count}} görüşme incelenmeye hazır",
      ignoredFiles_one: "{{count}} ilgisiz dosya atlandı.",
      ignoredFiles_other: "{{count}} ilgisiz dosya atlandı.",
      exportLoaded: "{{name}} · {{count}} görüşme incelenmeye hazır",
      ignoredFiles: "{{count}} ilgisiz dosya atlandı.",
      title: "Dosya veya metin",
      hint: "ChatGPT, Claude veya başka bir uygulamadan bir görüşme getirin. Sohbet metnini veya dışa aktarılan konuşmayı JSON yapıştırın, ardından devam etmeden önce gözden geçirin.",
      source: "Orijinal sohbet uygulaması",
      input: "Konuşma metni veya JSON",
      inputPlaceholder:
        "Bir konuşmayı veya veri aktarımınızdaki JSON öğesini yapıştırın",
      review: "Görüşmeyi inceleyin",
      conversation: "Bir görüşme seçin",
      showMessage: "Mesajın tamamını görüntüle",
      hideMessage: "Mesajın tamamını gizle",
      contextSource: "{{source}} kaynağından içerik",
      textOnly:
        "Yalnızca konuşma metni dahildir. Resimler, dosyalar, araç çıktısı ve alternatif dallar aktarılmaz.",
      truncated:
        "Bu önizleme yalnızca en son {{limit}} karakterleri içerir. Devam etmeden önce aşağıdaki bağlamı tam olarak inceleyin veya düzenleyin.",
      omittedConversations:
        "{{count}} konuşmanın desteklenen metni yoktu ve atlandı.",
      context: "Gönderilecek bağlam",
      contextRequired: "Devam etmeden önce konuşma içeriğini ekleyin.",
      requestRequired: "Devam etmeden önce bir sonraki adımı açıklayın.",
      project: "Proje",
      chooseProject: "Bir proje seçin",
      noProjects:
        "Bu bağlama devam etmek için bu bilgisayara bir proje ekleyin veya açın.",
      provider: "Kullanmaya devam et",
      chooseProvider: "Temsilci yazılımını seçin",
      noProviders:
        "Devam etmek için AI ve Agent'lardaki ajan yazılımını bağlayın.",
      loadingProviders: "Mevcut aracı yazılımı kontrol ediliyor…",
      providerUnavailable:
        "Seçilen aracı yazılımı kullanılamıyor. Yeniden bağlanın veya başka birini seçin.",
      projectUnavailable:
        "Seçilen proje kullanılamıyor. Yeniden bağlanın veya başka birini seçin.",
      nextRequest: "Bundan sonra ne yapmak istersiniz?",
      requestPlaceholder: "Bu projenin bir sonraki adımını açıklayın",
      newSession:
        "Bu, seçilen temsilcinin yapılandırılmış hesabını ve onaylarını kullanarak yeni bir oturum oluşturur. Orijinal web sohbetinize devam etmez.",
      continue: "Bu bağlamda devam edin",
      creating: "Oturum oluşturuluyor…",
      sources: {
        chatgpt: "SohbetGPT",
        claude: "Claude",
        other: "Başka bir uygulama",
      },
      errors: {
        empty: "İncelemek için bir görüşmeyi yapıştırın.",
        fileTooLarge:
          "Bu dosya 20 MB'ı aşıyor. Daha küçük bir dışa aktarma seçin veya bir ileti dizisini yapıştırın.",
        invalidArchive:
          "Bu ZIP okunamadı. Expotekrar yayınlayın veya konuşma JSON dosyasını seçin.",
        unsafeArchive:
          "Bu ZIP desteklenmeyen yollar veya girişler içeriyor. Bunun yerine konuşma JSON dosyasını seçin.",
        archiveTooLarge:
          "Bu ZIP içe aktarma sınırlarını aşıyor. Daha küçük bir dışa aktarma veya bir konuşma dosyası seçin.",
        unsupportedFile: "Bir JSON, metin veya ZIP konuşma aktarımını seçin.",
        readFailed: "Dosya açılamadı. Tekrar seçin veya konuşmayı yapıştırın.",
        tooLarge:
          "Daha küçük bir dışa aktarma kullanın veya bir ileti dizisini yapıştırın (en fazla 2 milyon karakter ve 500 ileti dizisi).",
        invalidJson:
          "Bu JSON eksik veya geçersiz. Konuşmanın tamamını JSON veya sohbet metnini yapıştırın.",
        unsupported:
          "Desteklenen bir konuşma metni bulunamadı. Sohbet metnini, ChatGPT görüşmesini JSON veya Claude görüşmeyi JSON yapıştırın.",
        ambiguousBranch:
          "ChatGPT konuşma dalı belirlenemedi. Bunun yerine konuşma metnini yapıştırın.",
        createFailed:
          "Oturum oluşturulamadı. Bağlantıyı kontrol edin ve tekrar deneyin; bağlamın değiştirilmeden yeniden denenmesi aynı isteğin yeniden kullanılmasına neden olur.",
        contextTooLarge:
          "Devam etmeden önce bağlamı 24.000 karaktere kısaltın.",
        requestTooLarge:
          "Devam etmeden önce bir sonraki isteği 8.000 karaktere kısaltın.",
      },
    },
    archived: {
      title: "Amble geçmişi",
      open: "{{title}}'ı aç",
      hint: "Arşivlediğiniz sohbetler. Birini açmak onu olduğu gibi gösterir; hiçbir şey gönderilmez.",
      loading: "Arşivlenmiş sohbetler yükleniyor…",
      failed: "Arşivlenmiş sohbetler yüklenemedi.",
      empty: "Arşivlenmiş sohbet yok.",
      noMatches: "Arşivlenmiş sohbet eşleşmesi yok.",
    },
    hidden: {
      title: "Gizli ajanlar",
      hint: "Çalışma alanı listesinde gizlenen aracılar. Birini açmak onu olduğu gibi gösterir; hiçbir şey gönderilmez.",
      loading: "Gizli ajanlar yükleniyor…",
      failed: "Gizli aracılar yüklenemedi.",
      empty: "Gizli ajan yok.",
      noMatches: "Hiçbir gizli ajan eşleşmiyor.",
    },
    historyFilters: {
      archived: "Arşivlenmiş sohbetler",
    },
    addAll: {
      action: "Tüm {{provider}} sohbeti ekle",
      hint: "Bu bilgisayara kaydedilen her {{provider}} sohbeti proje klasörüyle birlikte ekler. Hiçbir şey gönderilmedi.",
      added_one: "{{count}} konuşma Amble'e eklendi.",
      added_other: "{{count}} konuşma Amble'e eklendi.",
      failed_one: "{{count}} görüşme eklenemedi.",
      failed_other: "{{count}} görüşme eklenemedi.",
      stop: "İçe aktarmayı durdur",
      resume: "İçe aktarmayı yeniden dene",
      states: {
        discovering: "Kaydedilen görüşmeler bulunuyor…",
        adding: "Görüşmeler ekleniyor…",
        complete: "Mevcut geçmiş eklendi",
        stopped: "İçe aktarma durduruldu",
        failed: "Bazı tarihin hâlâ ilgiye ihtiyacı var",
      },
      errors: {
        unsupported:
          "Bu uygulama, bu bilgisayarda kayıtlı geçmişin keşfedilmesini desteklemiyor. Mevcut Amble konuşmaları Amble geçmişinde mevcut olmaya devam ediyor.",
        discovery:
          "Tarih okunamadı. Bu bilgisayarın bağlantısını ve uygulamanın kurulumunu kontrol edip yeniden deneyin.",
        import:
          "Bazı görüşmeler eklenemedi. Başarılı içe aktarmalarınız kaydedilir; kalanlarla devam etmeyi yeniden deneyin.",
        incomplete:
          "Toplantı sahibi zaten işlenmiş olan konuşmaları geri verdi. Discovery tamamlandığını doğrulayamadı. Ana bilgisayar bağlantısını yenileyin ve yeniden deneyin.",
      },
    },
    webApps: {
      chatgptUnavailable:
        "ChatGPT'de oturum açmak, web veya uygulama sohbet geçmişinize ve projelerinize Amble erişim sağlamaz. Bu bilgisayardaki Codex oturumlar Codex seçilerek eklenebilir.",
      claudeUnavailable:
        "Amble, desteklenen bir kişisel geçmiş bağlantısı üzerinden Claude web veya uygulama sohbetlerini ve projelerini otomatik olarak okuyamaz. Bu bilgisayardaki Claude Kod oturumları, Claude Kodu seçilerek eklenebilir.",
    },
    bulk: {
      done: "Bitti",
      selected_one: "{{count}} seçildi",
      selected_other: "{{count}} seçildi",
      selectAllShown: "Gösterilenlerin tümünü seç",
      clear: "Net",
      import_one: "{{count}} oturumu içe aktar",
      import_other: "{{count}} oturumu içe aktar",
      importing: "{{total}}'den {{completed}} içe aktarılıyor...",
      stop: "Durdur",
      retryFailed_one: "{{count}} yeniden deneme başarısız oldu",
      retryFailed_other: "{{count}} yeniden deneme başarısız oldu",
      finished: "İçe aktarılan {{imported}} / {{total}}",
      failed_one: "{{count}} başarısız oldu",
      failed_other: "{{count}} başarısız oldu",
      stopped: "Durduruldu",
    },
    continuationHint:
      "Bu bilgisayarda kayıtlı bir oturumu seçin. Continueing, orijinal temsilci yazılımını ve mevcut hesabını kullanır.",
    fromLink: "Bağlantıdan",
    recoveryHint:
      "Konuşmayı geri yüklemek için arşivlenmiş bir oturumu tekrar içe aktarın.",
  },
  workspace: {
    route: {
      loading: "Çalışma alanı yükleniyor",
      connecting: "Bağlanıyor",
      hostOffline: "{{hostName}} çevrimdışı",
      cannotReachHost: "{{hostName}}'a ulaşılamıyor",
      hostStatus: "Ana makine durumu: {{status}}",
      needsHostUpgrade:
        "Bu çalışma alanını geri yüklemek için ana makinenizi güncelleyin",
      manageHost: "Ana makineyi yönet",
      recovery: {
        archivedTitle: "Çalışma alanı arşivlendi",
        restoreDescription:
          "Temsilcilerine geri dönmek için {{workspaceName}}'ı geri yükleyin. Çalışma ağacı {{branch}} dalını kullanacak.",
        restoreWithoutBranchDescription:
          "Temsilcilerine geri dönmek için {{workspaceName}}'ı geri yükleyin.",
        unarchiveDescription:
          "{{workspaceName}} arşivlendi. Tekrar açmak için arşivden çıkarın.",
        restoreAction: "Eski haline getirmek",
        unarchiveAction: "Arşivden kaldır",
        restoringTitle: "Çalışma alanı geri yükleniyor",
        restoringAction: "Geri yükleniyor...",
        unavailableTitle: "Çalışma alanı kullanılamıyor",
        checkFailedTitle: "Çalışma alanı kontrol edilemedi",
      },
    },
    hoverCard: {
      scriptsAccessibility: "Çalışma alanı komut dosyaları",
      copyPath: "Yolu Kopyala",
      copyBranchName: "Şube adını kopyala",
      copied: "Kopyalandı",
    },
    linkActions: {
      openInPaseo: "Amble'de aç",
      openInDefaultBrowser: "Varsayılan tarayıcıda aç",
      copyLink: "Bağlantıyı Kopyala",
      linkCopiedLabel: "Bağlantı",
    },
    fileActions: {
      revealInFiles: "Dosyalarda Göster",
      openInDefaultApp: "Varsayılan uygulamada aç",
      pathCopiedLabel: "Yol",
      relativePathCopiedLabel: "Göreli yol",
      openInDefaultAppFailed: "Dosya varsayılan uygulamasında açılamadı",
      outsideWorkspace: "Bu dosya çalışma alanının dışında",
      notFoundInFiles: "Dosyalar'da dosya bulunamadı",
      openFile: "Dosyayı aç",
      openIn: "{{target}}'da aç",
      openToSide: "Yan tarafa açık",
      copyPath: "Yolu Kopyala",
      copyRelativePath: "Göreli yolu kopyala",
      revealIn: "{{target}}'da açığa çıkar",
      download: "İndirmek",
      addToChat: "Sohbete ekle",
      moreActions: "Daha fazla işlem",
      newFile: "Yeni dosya",
      newFolder: "Yeni klasör",
      collapseFolder: "Klasörü daralt",
      rename: "Yeniden Adlandır",
      duplicate: "Çoğalt",
      revert: "Değişiklikleri sil",
      delete: "Sil",
      confirmDelete: {
        fileTitle: "Dosya silinsin mi?",
        folderTitle: "Klasör silinsin mi?",
        message: '"{{name}}" kalıcı olarak silinecek.',
        confirm: "Sil",
        cancel: "Vazgeç",
      },
      confirmRevert: {
        title: "Değişiklikler silinsin mi?",
        message:
          '"{{name}}" üzerinde yapılan değişiklikler kalıcı olarak silinecek.',
        confirm: "At",
        cancel: "Vazgeç",
        failed: "Değişiklikler silinemedi",
      },
      openWithDefault: "Varsayılan uygulamayla aç",
    },
    fileExplorer: {
      selection: {
        select: "Dosyaları seç",
        open: "Seçileni aç ({{count}})",
        cancel: "Vazgeç",
        hint: "Birlikte açılacak dosyaları seçin.",
      },
      search: {
        modes: {
          files: "Dosyalar",
          text: "Metin ara",
        },
        placeholders: {
          all: "Ara",
          files: "Bir dosya bulun…",
          text: "Dosyalardaki metni bulun…",
        },
        accessibility: {
          searchAll: "Dosya adlarını ve kayıtlı içerikleri arayın",
          matchCase: "Maç durumu",
          matchWholeWord: "Kelimenin tamamını eşleştir",
          regex: "Normal ifade kullan",
          searchFilenames: "Dosya adlarını arayın",
          searchText: "Dosyalarda metin arayın",
          clearQuery: "Aramayı temizle",
          clearScope: "Arama kapsamını temizle",
        },
        scope: {
          label: "Bir dosya veya klasöre yönelik arama kapsamı",
          wholeWorkspace: "Tüm çalışma alanı",
          chip: "Kapsam: {{path}}",
        },
        states: {
          namesUnavailable:
            "Dosya adı araması kullanılamıyor. İçerik araması tamamlandı.",
          contentsUnavailable:
            "İçerik arama kullanılamıyor. Dosya adı araması tamamlandı.",
          searching: "Arama...",
          empty: "Sonuç Yok",
          hostUpdate: "Dosyaları aramak için ana bilgisayarı güncelleyin",
          error: "Arama kullanılamıyor. Yenileyin ve tekrar deneyin.",
        },
        status: {
          results: "{{count}} sonuç",
          truncated: "sınıra ulaşıldı; aramanızı daraltın",
          skipped: "Aramalarda {{count}} giriş atlandı",
        },
      },
      filter: {
        placeholder: "Dosyaları arayın",
        clear: "Aramayı temizle",
        loading: "Dosyalar aranıyor...",
        empty: "Eşleşen dosya yok",
      },
      sort: {
        name: "Ad",
        modified: "Değiştirildi",
        size: "Boyut",
      },
      context: {
        size: "Boyut",
        modified: "Değiştirildi",
      },
      actions: {
        back: "Geri",
        retry: "Yeniden Dene",
        refresh: "Dosyaları yenile",
        refreshing: "Dosyalar yenileniyor",
        hideHiddenFiles: "Gizli dosyaları gizle",
        showHiddenFiles: "Gizli dosyaları göster",
      },
      empty: {
        noFiles: "Dosya yok",
        noVisibleFiles: "Görünür dosya yok",
      },
      states: {
        unavailable: "Çalışma alanı kullanılamıyor",
        loading: "Dosyalar yükleniyor...",
      },
      errors: {
        failedToListDirectory: "Dizin listelenemedi",
        createFailed: "Giriş oluşturulamadı",
        renameFailed: "Giriş yeniden adlandırılamadı",
        duplicateFailed: "Giriş kopyalanamadı",
        revealFailed: "Giriş ortaya çıkarılamadı",
        deleteFailed: "Giriş silinemedi",
      },
      draft: {
        filePlaceholder: "Dosya adı",
        folderPlaceholder: "Klasör adı",
      },
    },
    setup: {
      updateHost:
        "Çalışma alanı kurulum ayrıntılarını görüntülemek için ana bilgisayarı güncelleyin",
      descriptor: {
        label: "Kurulum",
        completed: "Kurulum tamamlandı",
        failed: "Kurulum başarısız oldu",
        workspace: "Çalışma alanı kurulumu",
        blocked: "Kurulum engellendi",
      },
      status: {
        running: "Çalışıyor",
        completed: "Tamamlandı",
        failed: "başarısız",
        waiting: "Kurulum çıktısı bekleniyor",
        blocked: "Engellendi",
      },
      waiting: "Çalışma alanı ayarlanıyor...",
      blocked: {
        title: "Kurulum çalıştırılmadı",
        description:
          "Bu PR farklı bir depo olan {{repository}}'dan geliyor. Kurulumu ve komut dosyaları incelemediğiniz kodu çalıştırabilir.",
        run: "Kurulumu çalıştır",
        runFailed: "Çalışma alanı kurulumu çalıştırılamadı",
      },
      empty: {
        noCommands:
          "Bu çalışma alanı için hiçbir kurulum komutu çalıştırılmadı.",
      },
      accessibility: {
        noCommands:
          "Bu çalışma alanı için hiçbir kurulum komutu çalıştırılmadı",
        log: "Çalışma alanı kurulum günlüğü",
      },
      log: {
        noOutput: "Çıkış yok",
      },
    },
    browser: {
      unavailable: {
        title: "Tarayıcı yalnızca masaüstü içindir",
        subtitle:
          "Yerleşik tarayıcıyı kullanmak için bu çalışma alanını Electron'da açın.",
      },
      session: "Tarayıcı oturumu {{browserId}}",
      profiles: {
        default: "varsayılan",
        label: "Tarayıcı profili: {{profile}}",
        newProfile: "Yeni profil",
        createProfile: "Profil oluştur",
        namePlaceholder: "Profil adı",
        creating: "Oluşturuluyor...",
        create: "Oluştur",
        duplicateName: "Bu ada sahip bir profil zaten mevcut",
        reservedName: "Bu isim saklıdır",
        invalidName: "En fazla 80 karakter kullanın",
        notFound: "Profil bulunamadı",
        saveFailed: "Profil kaydedilemiyor",
        attachFailed: "Tarayıcı profili açılamıyor",
      },
      controls: {
        back: "Geri",
        forward: "İleri",
        stopLoading: "Yüklemeyi durdur",
        refresh: "Yenile",
        browserUrl: "Tarayıcı URL",
        enterUrl: "URL girin",
        openDevTools: "Tarayıcı geliştirme araçlarını açın",
        cancelSelector: "Öğe seçiciyi iptal et",
        annotateElement: "Açıklama öğesi",
        screenshotElement: "Ekran görüntüsü öğesi",
        screenshotCopied: "Ekran görüntüsü panoya kopyalandı",
        elementCopied: "Öğe panoya kopyalandı",
        screenshotFailed: "Ekran görüntüsü kopyalanamadı",
        selectorLoading: "Sayfanın yüklenmesinin bitmesini bekleyin",
        selectorFailed: "Öğe seçici başlatılamadı",
        visualControls: "Görsel kontroller",
        visualControlsSurface: "Tarayıcı önizlemesi",
        visualControlsCopied: "Görsel değişiklik seti kopyalandı",
        visualControlsElementUnavailable:
          "Canlı önizleme burada seçilen öğeye ulaşamıyor; değişiklik kümesi yalnızca dışa aktarmaya yönelik olarak kalır.",
      },
      annotate: {
        title: "Açıklama öğesi",
        placeholder: "Bu unsurla ilgili temsilciye mesaj…",
        submit: "Ekle",
        cancel: "Vazgeç",
      },
      devices: {
        label: "Cihaz boyutu",
        responsive: "duyarlı",
      },
      errors: {
        failedToLoad: "Sayfa yüklenemedi",
        invalidUrl: "Geçersiz tarayıcı URL",
        unsupportedProtocol:
          "Desteklenmeyen tarayıcı engellendi URL: {{protocol}}",
      },
      routing: {
        tooltipHost:
          "{{hostName}} üzerinden göz atılıyor. Yerel olarak göz atmak için tıklayın.",
        tooltipLocal:
          "Yerel olarak göz atılıyor. {{hostName}}'a göz atmak için tıklayın.",
        switchToLocal:
          "Tarayıcı yönlendirmesini {{hostName}} yerine Yerel olarak değiştir",
        switchToHost:
          "Tarayıcı yönlendirmesini Yerel'den {{hostName}}'a değiştir",
      },
      proxy: {
        connecting: "{{hostName}}'a bağlanılıyor...",
        reconnecting: "{{hostName}} cihazına yeniden bağlanılıyor...",
        updateTitle:
          "Bu ana makineye göz atmak için {{hostName}}'ı güncelleyin",
        updateDescription:
          "Bu ana bilgisayar henüz tarayıcı proxy'sini desteklemiyor.",
        offlineTitle: "{{hostName}} çevrimdışı",
        offlineDescription:
          "Ana bilgisayarın yeniden bağlanmasını veya yerel olarak göz atmasını bekleyin.",
        errorTitle: "Tarayıcı proxy'sine bağlanılamadı",
        browseLocally: "Yerel olarak göz atın",
      },
    },
    terminal: {
      hostDisconnected: "Ana bilgisayar bağlı değil",
      updateHost:
        "Yerel terminal oluşturucuyu kullanmak için ana bilgisayarı güncelleyin.",
      restoreRequiresUpdate:
        "Terminalleri görüntülemek için ana bilgisayarı güncelleyin.",
      unableToSubscribe: "Terminale abone olunamıyor",
      fileUploaded: "Dosya yüklendi",
      pasteFileFailed: "Dosya yapıştırılamadı: {{reason}}",
      uploadingFile: "Dosya yükleniyor…",
      connected: "Bağlandı",
      connecting: "Bağlanıyor...",
      connectionError: "Bağlantı hatası",
    },
    sheet: {
      openAsTab: "Sekme olarak aç",
    },
    tabs: {
      loading: "Yükleniyor...",
      modified: "Kaydedilmemiş değişiklikler",
      loadingAgentTitle: "Temsilci başlığı yükleniyor",
      fallback: {
        newAgent: "Yeni temsilci",
        setup: "Kurulum",
        workspaceSetup: "Çalışma alanı kurulumu",
        terminal: "Terminal",
        browser: "Tarayıcı",
        agent: "Ajan",
        workspace: "Çalışma Alanı",
        tasks: "Görevler",
        remoteDesktop: "Uzak Masaüstü",
        preview: "Önizleme",
        localApps: "Uzak Masaüstü",
      },
      switcher: {
        trigger: "Sekmeleri değiştir ({{count}} açık)",
        title: "Çalışma alanı sekmeleri",
        searchPlaceholder: "Arama sekmeleri",
      },
      menu: {
        openFor: "{{label}} için menüyü aç",
        copyResumeCommand: "Özgeçmiş komutunu kopyala",
        copyAgentId: "Temsilci kimliğini kopyala",
        copyTerminalId: "Terminal kimliğini kopyala",
        copyFilePath: "Dosya yolunu kopyala",
        rename: "Yeniden Adlandır",
        closeAbove: "Yukarıdaki sekmeleri kapat",
        closeBelow: "Aşağıdaki sekmeleri kapatın",
        closeLeft: "Sola yakın",
        closeRight: "Sağa yakın",
        closeOthers: "Diğer sekmeleri kapat",
        moveToMain: "Ana panele taşı",
        reloadAgent: "Temsilciyi yeniden yükle",
        reloadAgentTooltip:
          "Becerileri, MCP'leri veya oturum açma durumunu güncellemek için temsilciyi yeniden yükleyin.",
        close: "Kapat",
        renameTerminal: "Terminali yeniden adlandır",
        renameAgent: "Temsilciyi yeniden adlandır",
        archiveAgent: "Arşiv aracısı",
        closeFinishedAgents: "Tamamlanan aracıları arşivleyin",
        reattachPanels: "Yeniden ekle",
        moveToNewWindow: "Yeni pencereye taşı",
        muteTab: "Sekmeyi sessize al",
        unmuteTab: "Sekmenin sesini aç",
        stopTerminal: "Terminali durdurun ve kapatın",
      },
      actions: {
        newTab: "Yeni sekme",
        newAgent: "Yeni temsilci",
        newTerminal: "Yeni terminal",
        preparingTerminal: "Terminal sekmesi hazırlanıyor",
        preparingTerminalTooltip: "Terminal hazırlanıyor...",
        newBrowser: "Yeni tarayıcı",
        maximizePane: "Bölmeyi büyüt",
        restorePane: "Bölmeyi geri yükle",
        closePane: "Bölmeyi kapat",
        exitFocusMode: "Odak modundan çık",
        splitRight: "Bölmeyi sağa böl",
        splitDown: "Bölmeyi aşağı böl",
        changes: "Değişiklikler",
        files: "Dosyalar",
        pullRequest: "Çekme isteği",
        terminalProfilesMenu: "Terminal profilleri",
        editTerminalProfiles: "Profilleri düzenle",
        preview: "Önizleme",
      },
      explorerSidebar: {
        open: "Explorer kenar çubuğunu aç",
        close: "Explorer kenar çubuğunu kapat",
        toggle: "Explorer kenar çubuğunu aç/kapat",
        changes: "Değişiklikler",
        files: "Dosyalar",
        agents: "Temsilciler",
        moveLeft: "Explorer'ı sola taşı",
        moveRight: "Explorer'ı sağa taşı",
        automaticPlacement: "Otomatik yerleşimi kullan",
      },
      toasts: {
        copyFailed: "Kopyalama başarısız oldu",
        agentIdCopiedLabel: "Temsilci Kimliği",
        terminalIdCopiedLabel: "Terminal Kimliği",
        resumeCommandCopiedLabel: "devam komutu",
        resumeIdUnavailable: "Özgeçmiş kimliği mevcut değil",
        resumeCommandUnavailable: "Devam komutu kullanılamıyor",
        reloadingAgent: "Temsilci yeniden yükleniyor...",
        reloadedAgent: "Temsilci yeniden yüklendi",
        reloadedAgentHistoryDiverged:
          "Temsilci yeniden yüklendi, ancak sağlayıcının geçmişi bu sohbetle eşleşmiyor, bu nedenle senkronize edilmedi",
        failedToReloadAgent: "Temsilci yeniden yüklenemedi",
        failedToCloseAgent: "Temsilci kapatılamadı",
        failedToReattach:
          "Paneller yeniden eklenemedi. Orijinal pencereyi açık tutun ve tekrar deneyin.",
        cannotReattach:
          "Kaydedilmemiş panelleri kaydedin ve yeniden eklemeden önce yerel önizlemeleri kapatın.",
        failedToMove: "Sekme taşınamadı. Orijinal pencerede kalır.",
      },
      confirmations: {
        close: "Kapat",
        cancel: "Vazgeç",
        archive: "Arşivle",
        unsavedTitle: "Kaydedilmemiş değişiklikler",
        unsavedMessage:
          "Bu sekmede kaydedilmemiş değişiklikler var. Kapatılması taslağın silinmesine neden olacaktır.",
        closeWithoutSaving: "Kaydetmeden kapat",
        closePaneTitle: "Bölme kapatılsın mı?",
        bulkUnsaved:
          "{{count}} sekmede kaydedilmemiş değişiklikler var. Kapatma işlemi bu taslakları silecektir.",
        closeTerminalTitle: "Terminal kapatılsın mı?",
        closeTerminalMessage:
          "Bu terminalde çalışan herhangi bir işlem derhal durdurulacaktır.",
        archiveRunningAgentTitle: "Arşiv çalıştıran aracı?",
        archiveRunningAgentMessage:
          "Bu temsilci hâlâ çalışıyor. Arşivlenmesi aracıyı durduracak ve sekmeyi kapatacaktır.",
        closeTabsLeftTitle: "Soldaki sekmeler kapatılsın mı?",
        closeTabsRightTitle: "Sağdaki sekmeler kapatılsın mı?",
        closeOtherTabsTitle: "Diğer sekmeler kapatılsın mı?",
        bulk: {
          all: "Bu, {{agents}} aracıyı/acenteleri arşivleyecek, {{terminals}} terminali/terminalleri kapatacak ve {{tabs}} sekmeyi/sekmeleri kapatacaktır. Kapalı bir terminalde çalışan herhangi bir işlem derhal durdurulacaktır.",
          agentsAndTerminals:
            "Bu, {{agents}} aracıyı/acenteleri arşivleyecek ve {{terminals}} terminali/terminalleri kapatacaktır. Kapalı bir terminalde çalışan herhangi bir işlem derhal durdurulacaktır.",
          terminalsAndTabs:
            "Bu, {{terminals}} terminali/terminalleri kapatacak ve {{tabs}} sekmeyi/sekmeleri kapatacaktır. Kapalı bir terminalde çalışan herhangi bir işlem derhal durdurulacaktır.",
          agentsAndTabs:
            "Bu, {{agents}} aracıyı arşivleyecek ve {{tabs}} sekmeyi kapatacaktır.",
          terminals:
            "Bu {{terminals}} terminali/terminalleri kapatacaktır. Kapalı bir terminalde çalışan herhangi bir işlem derhal durdurulacaktır.",
          tabs: "Bu, {{tabs}} sekmeyi/sekmeleri kapatacaktır.",
          agents: "Bu, {{agents}} temsilciyi arşivleyecektir.",
        },
        stopTerminalConfirm: "Durdur ve kapat",
        closeFinishedAgentsTitle: "Tamamlanan aracılar arşivlensin mi?",
      },
    },
    header: {
      actions: {
        workspaceActions: "Çalışma alanı eylemleri",
        workspaceActionsUnhealthy:
          "Çalışma alanı işlemleri; bir hizmet sağlıksız",
        newAgent: "Yeni temsilci",
        newTerminal: "Yeni terminal",
        newBrowser: "Yeni tarayıcı sekmesi",
        importSession: "Oturumu içe aktar",
        copyPath: "Çalışma alanı yolunu kopyala",
        copyBranchName: "Şube adını kopyala",
        showSetup: "Kurulumu göster",
        publish: "Yayınla",
        shareApp: "Uygulamayı paylaş",
        dependencyAlerts: "Bağımlılık uyarıları",
        changes: "Değişiklikler",
        openInEditor: "Düzenleyicide aç",
        publishDeploy: "Yayınla ve dağıt",
        deploy: "Dağıt",
      },
      toasts: {
        workspacePathUnavailable: "Çalışma alanı yolu henüz kullanılamıyor",
        branchNameUnavailable: "Şube adı mevcut değil",
        terminalQueued:
          "Çalışma alanının hazırlanması, hazır olduğunda terminalin açılması...",
        workspacePathCopiedLabel: "Çalışma alanı yolu",
        branchNameCopiedLabel: "Şube adı",
      },
    },
    scripts: {
      title: "Komut dosyaları",
      actions: {
        copyUrl: "Kopyala URL",
        openService: "Hizmeti görüntüle",
        restart: "Tekrar başlat",
        run: "Çalıştır",
        stop: "Durdur",
        view: "Terminalde Görüntüle",
      },
      accessibility: {
        trigger: "Çalışma alanı komut dosyaları",
        openService: "{{scriptName}} hizmetini görüntüle",
        viewTerminal: "{{scriptName}} terminalini görüntüle",
        runScript: "{{scriptName}} betiğini çalıştır",
        stopScript: "Durdur {{scriptName}}",
        restartScript: "{{scriptName}}'ı yeniden başlat",
        copyUrl: "Kopyala {{scriptName}} URL",
        openTunnelUrl: "{{scriptName}} tünelini aç URL",
        copyTunnelUrl: "{{scriptName}} tüneli kopyala URL",
        stopTunnel: "{{scriptName}} tünelini durdur",
        tunnel: "{{scriptName}} tünel",
        script: "{{scriptName}} komut dosyası",
      },
      tunnel: {
        title: "Tünel",
        connecting: "Bağlanıyor...",
        reconnecting: "Yeniden bağlanılıyor...",
        ephemeralNote: "Geçici URL",
        openUrl: "Açık tünel URL",
        copyUrl: "Tüneli kopyala URL",
        stop: "Tüneli durdur",
        loadingProviders: "Tünel sağlayıcıları kontrol ediliyor...",
        noProviders: "Tünel sağlayıcısı yok.",
        providersLoadFailed: "Tünel sağlayıcıları yüklenemedi.",
        retry: "Yeniden Dene",
        openFailed: "{{scriptName}} için tünel açılamadı",
        stopFailed: "{{scriptName}} için tünel durdurulamadı",
        errorFallback: "Tünel başarısız oldu.",
        unavailable: "Kullanılamıyor",
      },
      states: {
        exitCode: "çıkış {{code}}",
        startFailed: "{{scriptName}} başlatılamadı",
        stopFailed: "{{scriptName}} durdurulamadı",
        running: "Çalışıyor",
        runningCount: "{{count}} çalışıyor",
      },
    },
    tree: {
      showFolderTree: "Klasör ağacını göster",
      hideFolderTree: "Klasör ağacını gizle",
    },
    git: {
      actions: {
        moreOptions: "Daha fazla seçenek",
        moreActions: "Daha fazla işlem",
        commit: {
          label: "İşlemek",
          pending: "Taahhüt ediliyor...",
          success: "Bağlılık",
          tooltip: "Tüm Değişikliklerin Aşamaları",
        },
        pull: {
          label: "Çekmek",
          pending: "Çekiliyor...",
          success: "Çekildi",
        },
        push: {
          label: "İtmek",
          pending: "İtiyorum...",
          success: "İtildi",
        },
        pullAndPush: {
          label: "Çek ve it",
          pending: "Çekmek ve itmek...",
          success: "Çekildi ve itildi",
        },
        viewPr: "PR görüntüle",
        viewPr_mr: "MR görüntüle",
        createPr: {
          label: "PR oluştur",
          pending: "PR oluşturuluyor...",
          success: "PR Oluşturuldu",
          label_mr: "MR oluştur",
          pending_mr: "MR oluşturuluyor...",
          success_mr: "MR Oluşturuldu",
        },
        mergeBranch: {
          label: "Yerel olarak birleştir",
          pending: "Birleştiriliyor...",
          success: "Birleştirilmiş",
        },
        mergeFromBase: {
          label: "{{baseRef}} tarihinden itibaren güncelleme",
          pending: "Güncelleniyor...",
          success: "Güncellendi",
        },
        archive: {
          label: "Arşiv çalışma alanı",
          pending: "Arşivleniyor...",
          success: "Arşivlendi",
        },
        mergePr: {
          squash: "Birleştir PR (kabak)",
          merge: "Birleştir PR (birleştir)",
          rebase: "PR Birleştir (yeniden oluştur)",
          pending: "PR birleştiriliyor...",
          success: "PR birleştirildi",
          squash_mr: "Birleştir MR (kabak)",
          merge_mr: "Birleştir MR (birleştir)",
          rebase_mr: "MR Birleştir (yeniden oluştur)",
          pending_mr: "MR Birleştiriliyor...",
          success_mr: "MR birleştirildi",
        },
        autoMerge: {
          enableSquash: "Otomatik birleştirme (kabak)",
          enableMerge: "Otomatik birleştirme (birleştirme)",
          enableRebase: "Otomatik birleştirme (yeniden oluşturma)",
          enabled: "Otomatik birleştirme etkin",
          enabling: "Otomatik birleştirme etkinleştiriliyor...",
          disabling: "Otomatik birleştirme devre dışı bırakılıyor...",
          disabled: "Otomatik birleştirme devre dışı bırakıldı",
        },
        unavailable: {
          viewPrNoForge:
            "{{noun}} görünümü şu anda kullanılamıyor çünkü {{brand}} bağlı değil",
          pullNoRemote:
            "Bu dal henüz bir uzaktan kumandaya bağlı olmadığından çekme burada kullanılamıyor",
          pullDirty:
            "Yerel değişiklikleriniz varken çekme kullanılamaz, bu nedenle önce bunları kaydedin veya saklayın",
          pullUpToDate: "Bu dal zaten güncel olduğundan çekme kullanılamıyor",
          pushNoRemote:
            "Bu şube henüz bir uzaktan kumandaya bağlı olmadığından Push burada kullanılamıyor",
          pushBehind:
            "İlk olarak getirilecek daha yeni değişiklikler olduğundan Push henüz kullanılamıyor",
          pushNothing:
            "Gönderilecek yeni bir şey olmadığından anında iletme kullanılamıyor",
          pushUpstreamGone:
            "Bu kişinin izlediği şube artık mevcut olmadığından aktarma kullanılamıyor",
          pullAndPushNoRemote:
            "Bu dal henüz bir uzaktan kumandaya bağlı olmadığından çekme ve itme burada kullanılamıyor",
          pullAndPushDirty:
            "Yerel değişiklikleriniz varken çekme ve itme kullanılamaz, bu nedenle önce bunları kaydedin veya saklayın",
          pullAndPushNoIncoming:
            "Önce çekilecek gelen değişiklik olmadığından çekme ve itme kullanılamıyor",
          pullAndPushInSync:
            "Bu dal zaten senkronize olduğundan çekme ve aktarma kullanılamıyor",
          pullAndPushNothingToPush:
            "Çekme işleminden sonra gönderilecek yeni bir şey olmadığından, çekme ve itme kullanılamıyor",
          createPrNoForge:
            "{{brand}} bağlı olmadığı için {{noun}} oluştur şu anda kullanılamıyor",
          createPrNoCommits:
            "Bu dalda henüz yeni bir taahhüt bulunmadığından Create PR kullanılamıyor",
          mergeNoBase:
            "Temel dalı belirleyemediğimiz için birleştirme kullanılamıyor",
          mergeDirty:
            "Yerel değişiklikleriniz varken birleştirme kullanılamaz, bu nedenle önce bunları kaydedin veya saklayın",
          mergeNothing:
            "Bu dalda henüz birleştirilecek yeni bir şey olmadığından birleştirme kullanılamıyor",
          updateNoBase:
            "Temel dalı belirleyemediğimiz için güncelleme kullanılamıyor",
          updateDirty:
            "Yerel değişiklikleriniz varken güncelleme kullanılamaz, bu nedenle önce bunları kaydedin veya saklayın",
          updateCurrent:
            "Bu şube zaten {{baseRef}} ile güncel olduğundan güncelleme mevcut değil",
          mergePrNoGithub:
            "GitHub bağlı olmadığı için PR birleştirme şu anda kullanılamıyor",
          archiveNotWorktree:
            "Bu çalışma alanı Amble çalışma ağacı olarak oluşturulmadığından arşiv burada kullanılamıyor",
          mergePrNoForge:
            "{{brand}} bağlı olmadığı için {{noun}} birleştirme şu anda kullanılamıyor",
          mergePrMissing:
            "Henüz bir çekme isteği olmadığından Birleştirme PR kullanılamıyor",
          mergePrDraft:
            "Çekme isteği hâlâ taslak olduğundan Birleştirme PR kullanılamıyor",
          mergePrMerged:
            "Çekme isteği zaten birleştirilmiş olduğundan Birleştirme PR kullanılamıyor",
          mergePrClosed:
            "Çekme isteği kapalı olduğundan birleştirme PR kullanılamıyor",
          mergePrConflicts:
            "Çekme isteğinde çakışmalar olduğundan birleştirme PR kullanılamıyor",
          mergePrQueue:
            "Bu depo bir birleştirme kuyruğu kullandığından Birleştirme PR burada mevcut değil",
          mergePrNotReady:
            "{{noun}} birleştirme, {{brand}}, {{noun}} cihazının birleşmeye hazır olduğunu bildirene kadar kullanılamaz",
          autoMergeCannotDisable:
            "Otomatik birleştirme etkin ancak bu hesap bunu devre dışı bırakamaz",
        },
        toasts: {
          failedCommit: "Taahhüt edilemedi",
          failedPull: "Çekilemedi",
          failedPush: "İtme başarısız oldu",
          failedPullAndPush: "Çekme ve itme başarısız oldu",
          failedCreatePr: "PR oluşturulamadı",
          failedMergePr: "PR birleştirilemedi",
          failedEnableAutoMerge: "Otomatik birleştirme etkinleştirilemedi",
          failedDisableAutoMerge:
            "Otomatik birleştirme devre dışı bırakılamadı",
          baseRefUnavailable: "Temel ref kullanılamıyor",
          failedMerge: "Birleştirme başarısız oldu",
          failedMergeFromBase: "Temelden birleştirilemedi",
        },
        archiveWarning: {
          title: '"{{workspaceName}}" arşivlensin mi?',
          bulkTitle: "{{count}} çalışma alanı arşivlensin mi?",
          bulkWorkspaceReason: "{{workspaceName}}: {{reason}}",
          confirm: "Arşivle",
          cancel: "Vazgeç",
          uncommittedChanges: "Taahhüt edilmemiş değişiklikler",
          uncommittedChangesWithDiff:
            "Taahhüt edilmemiş değişiklikler ({{diffStat}})",
          addedLine: "{{count}} satır eklendi",
          addedLines: "{{count}} satır ekledi",
          deletedLine: "{{count}} satır silindi",
          deletedLines: "{{count}} silinmiş satırlar",
          unpushedCommit: "{{count}} itilmemiş taahhüt",
          unpushedCommits: "{{count}} itilmemiş taahhütler",
          message:
            "Bu, sohbetin tamamını ve bu çalışma alanındaki diğer tüm sohbetleri arşivler. Çalışan acenteler ve terminaller durdurulacak.",
        },
      },
      diff: {
        baseBranch: {
          title: "Tabanı değiştir",
        },
        openChangesTab: "Değişiklikler sekmesini aç",
        openDiffTab: "Fark sekmesini aç",
        closeChangesTab: "Değişiklikler sekmesini kapat",
        jumpToFile: {
          title: "Dosyaya atla",
        },
        binaryFile: "İkili dosya",
        tooLarge: "Fark görüntülenemeyecek kadar büyük",
        previewTooLargeTitle: "Bu fark önizlenemeyecek kadar büyük",
        previewTooLargeDescription:
          "Burada önizlemek için karşılaştırmayı daraltın",
        unified: "Birleşik fark",
        split: "Yan yana fark",
        switchToUnified: "Birleşik farka geç",
        switchToSplit: "Yan yana farka geç",
        options: "Fark seçenekleri",
        inlineDiff: "Satır içi fark",
        hideWhitespace: "Boşlukları gizle",
        showWhitespace: "Boşluk göster",
        scrollLongLines: "Uzun satırları kaydır",
        wrapLongLines: "Uzun çizgileri sar",
        collapseAllFolders: "Tüm klasörleri daralt",
        expandAllFolders: "Tüm klasörleri genişlet",
        collapseAllFiles: "Tüm dosyaları daralt",
        expandAllFiles: "Tüm dosyaları genişlet",
        refreshing: "Canlandırıcı",
        refresh: "Yenile",
        refreshState: "Git ve {{brand}} durumunu yenile",
        failedRefresh: "Git durumu yenilenemedi.",
        seeUncommittedChanges: "Taahhüt edilmemiş değişiklikleri görün",
        seeCommittedChanges: "Taahhüt edilen değişiklikleri görün",
        checkingRepository: "Depo kontrol ediliyor...",
        notRepository: "Git deposu değil",
        diffMode: "Fark modu",
        all: "Tüm değişiklikler",
        uncommitted: "taahhüt edilmemiş",
        committed: "Bağlılık",
        branchUnknown: "Bilinmiyor",
        base: "temel",
        newFile: "Yeni",
        deletedFile: "Silindi",
        modifiedFile: "Değiştirildi",
        commits: {
          title: "Taahhütler",
          countLabel: "{{count}} çalışma alanı taahhütü",
          noneAhead: "Henüz {{baseRef}} öncesinde taahhüt yok",
          fileDiffEmpty: "Görüntülenecek değişiklik yok",
          fileDiffError: "Fark dosyası yüklenemedi",
          loading: "Taahhütler yükleniyor…",
          loadError: "Taahhütler yüklenemedi",
          empty: "Henüz taahhüt yok",
        },
      },
      openInEditor: {
        open: "Aç",
        chooseEditor: "Editör seçin",
        openIn: "{{target}}'da çalışma alanını aç",
        openFileIn: "{{target}}'de {{fileName}}'ı açın",
        failedOpen: "Çalışma alanı açılamadı",
      },
      pr: {
        actions: {
          viewPullRequest: "Görüş",
          openOn: "{{brand}} tarihinde aç",
          addToChat: "Sohbete ekle",
          addAllToChat: "Tümünü sohbete ekle",
          addingToChat: "Ekleniyor...",
        },
        checksOverview: {
          headline: {
            actionRequired: "Bazı kontrollerle ilgilenmeniz gerekiyor",
            failure: "Bazı kontroller başarılı olmadı",
            pending: "Bazı kontroller henüz tamamlanmadı",
            success: "Tüm kontroller geçti",
            none: "Kontrol yok",
          },
          count: {
            actionRequired: "{{count}} eyleme ihtiyaç duyuyor",
            warning: "{{count}} uyarı",
            failure: "{{count}} başarısız",
            pending: "{{count}} devam ediyor",
            manual: "{{count}} kılavuz",
            success: "{{count}} başarılı",
            ignored: "{{count}} atlandı",
          },
          detailOne: "{{parts}} kontrol et",
          detailMany: "{{parts}} kontrol eder",
          groupOne: {
            actionRequired: "{{count}} eylem kontrolüne ihtiyaç duyuyor",
            warning: "{{count}} uyarı kontrolü",
            failure: "{{count}} başarısız kontrol",
            pending: "{{count}} kontrol devam ediyor",
            manual: "{{count}} manuel kontrol",
            success: "{{count}} başarılı kontrol",
            ignored: "{{count}} kontrolü atladı",
          },
          groupMany: {
            actionRequired: "{{count}} eylem kontrollerine ihtiyaç duyuyor",
            warning: "{{count}} uyarı kontrolleri",
            failure: "{{count}} başarısız kontroller",
            pending: "{{count}} kontroller sürüyor",
            manual: "{{count}} manuel kontroller",
            success: "{{count}} başarılı kontroller",
            ignored: "{{count}} kontrolleri atladı",
          },
        },
        checksSummary: {
          passedLabel: "başarılı",
          failedLabel: "başarısız",
          runningLabel: "Çalışıyor",
          passedAccessible: "Geçilen kontroller",
          failedAccessible: "Kontroller başarısız oldu",
          runningAccessible: "Çalışan kontroller",
        },
        sections: {
          checks: "Çekler",
          pipeline: "Boru hattı",
          reviews: "Yorumlar",
          activity: "Etkinlik",
        },
        empty: {
          noJobs: "İş yok",
          loadingPipeline: "İşlem hattı yükleniyor…",
          pipelineJobsLoadFailed: "İşlem hattı işleri yüklenemedi",
          allowedToFail: "başarısız olmasına izin verildi",
          noActivity: "Henüz etkinlik yok",
        },
        approvals: "{{given}} / {{required}} onay",
        accessibility: {
          pullRequest: "Çekme isteği #{{number}}",
          pullRequest_mr: "Birleştirme isteği !{{number}}",
          commentActions: "Yorum işlemleri",
          threadActions: "Konu eylemleri",
          checkStatus: {
            passed: "başarılı",
            failed: "başarısız",
            warning: "Uyarı",
            actionRequired: "İşlem gerekli",
            manual: "Elle",
            pending: "Askıda olması",
            skipped: "Atlandı",
            cancelled: "İptal edildi",
          },
        },
        states: {
          draft: "Taslak",
          merged: "Birleştirilmiş",
          closed: "Kapalı",
          open: "Aç",
        },
        activity: {
          commented: "Yorum yapıldı",
          approved: "Onaylı",
          requestedChanges: "İstenen değişiklikler",
          reviewed: "İncelendi",
        },
        time: {
          justNow: "Şu anda",
        },
        thread: {
          discussion: "Tartışma başlığı",
          resolved: "Çözülenler",
          outdated: "Modası geçmiş",
        },
        errors: {
          statusLoadFailed: "Çekme isteği durumu yüklenemiyor",
          activityLoadFailed: "Çekme isteği etkinliği yüklenemiyor",
        },
      },
      forgeSetup: {
        installCli:
          "{{brand}} özelliklerini kullanmak için {{cli}} CLI'i yükleyin.",
        signIn:
          "{{brand}} özelliklerini kullanmak için {{command}} komutunu çalıştırın.",
        generic:
          "Özelliklerini kullanmak için bu ana bilgisayarda {{brand}} kurun.",
      },
    },
  },
  workspaceLabels: {
    title: "Etiketler",
    unlabelled: "Etiketsiz",
    create: "Etiket oluştur",
    createConfirm: "Oluştur",
    creating: "Oluşturuluyor…",
    name: "Etiket adı",
    updateHostUse: "Etiketleri kullanmak için bu ana bilgisayarı güncelleyin.",
    errors: {
      update: "Etiket güncellenemiyor",
      load: "Etiketler yüklenemiyor",
    },
    colors: {
      violet: "Menekşe",
      sky: "Gökyüzü",
      emerald: "Zümrüt",
      orange: "Turuncu",
      pink: "Pembe",
      indigo: "Çivit mavisi",
      teal: "turkuaz",
      red: "Kırmızı",
      amber: "kehribar",
      blue: "Mavi",
    },
    filter: {
      clear: "Filtreyi temizle",
    },
    manage: {
      open: "Etiketleri yönet…",
      title: "Etiketleri yönet",
      search: "Etiketlerde ara",
      empty: "Bu ana makinede etiket yok.",
      edit: "Etiketi düzenle",
      editLabel: "{{name}} düzenle",
      name: "Ad",
      color: "Renk",
      save: "Kaydet",
      delete: "Sil",
      deleteTitle: "{{name}} silinsin mi?",
      deleteMessage_one:
        "Bu, etiketi bu ana bilgisayardaki {{count}} çalışma alanından kaldırır.",
      deleteMessage_other:
        "Bu, etiketi bu ana bilgisayardaki {{count}} çalışma alanından kaldırır.",
      offline: "Bu ana bilgisayar çevrimdışı.",
      updateHost: "Etiketleri yönetmek için bu ana bilgisayarı güncelleyin.",
    },
  },
  changelog: {
    title: "Ne var ne yok",
    installed: "Yüklü",
    showMore: "Daha fazla göster",
    showAllChanges: "Tüm değişiklikleri göster",
    hideAllChanges: "Tüm değişiklikleri gizle",
    openWebsite: "Tam değişiklik günlüğü",
    error: {
      title: "Değişiklik günlüğü yüklenemiyor",
      description: "Bağlantınızı kontrol edip tekrar deneyin.",
    },
  },
  sidebar: {
    view: {
      failed: "Kenar çubuğu görünümü yüklenemedi.",
      useDefault: "Varsayılan görünümü kullan",
      readFailed: "Kenar çubuğu görünümü tercihiniz yüklenemedi.",
      agentUnavailable: "Temsilci artık mevcut değil",
      terminalUnavailable: "Terminal artık kullanılamıyor",
      projectUnavailable: "Proje artık mevcut değil",
    },
    statusGroupAccessibility: "{{label}} grubu",
    statusBucket: {
      needsInput: "Girdi gerekiyor",
      failed: "başarısız",
      readyToReview: "İncelemeye hazır",
      working: "Çalışıyor",
      done: "Bitti",
    },
    display: {
      showBackground: "Arka planı göster",
      trigger: "Görüntüleme tercihleri",
      heading: "Görüntülemek",
      sort: {
        label: "Sırala",
        created: "Oluşturuldu",
        manual: "Elle",
        lastPrompt: "Son istem",
        updateHost:
          "Çalışma alanlarını sıralamak için ana bilgisayarları güncelleyin",
        byLabel: "Etiket",
      },
      grouping: {
        label: "Gruplandırma",
        project: "Proje",
        status: "Durum",
        labels: "Etiketler",
        byLabel: "Etiket",
        none: "Gruplandırma yok",
        projectLabel: "Etikete göre projeler içinde",
      },
      titleSource: {
        label: "Başlık",
        title: "Başlık",
        branch: "Şube adı",
      },
      show: {
        label: "Göstermek",
        branch: "Dal",
        project: "Proje",
        host: "Ev sahibi",
        changeRequest: "Çekme isteği",
        checks: "Çekler",
        services: "Hizmetler",
        labels: "Etiketler",
        diff: "Fark istatistikleri",
        timestamp: "Son etkinlik",
      },
      checks: {
        iconAndText: "Simge ve metin",
        icon: "Yalnızca simge",
        none: "Gizli",
      },
      hostFilter: {
        label: "Ev sahibi",
        all: "Tüm ana bilgisayarlar",
      },
      projectFilter: {
        label: "Proje",
        all: "Tüm projeler",
      },
      workspaceSort: {
        heading: "Çalışma alanlarını sıralama",
        manual: "Elle",
        label: "Etiket",
      },
    },
    filterEmpty: {
      title: "Eşleşen çalışma alanı yok",
      description:
        "Çalışma alanlarını görmek için kenar çubuğu filtrelerini değiştirin veya temizleyin.",
      clear: "Filtreleri temizle",
    },
    pinned: {
      title: "Sabitlenmiş",
    },
    host: {
      noHost: "Ana bilgisayar yok",
      switchTitle: "Ana makineyi değiştir",
      searchPlaceholder: "Ana bilgisayarları arayın...",
      scope: {
        hint: "Bu ayarlar bu bilgisayar için geçerlidir. Bağlıyken yeniden adlandırmak aynı zamanda diğer cihazların gördüğü adı da günceller; renk ve kenar çubuğu rozeti bu cihazda ayarlanmıştır.",
      },
    },
    actions: {
      addProject: "Proje ekle",
      newWorkspace: "Yeni",
      hosts: "Toplantı sahipleri",
      settings: "Ayarlar",
      closeSidebar: "Kenar çubuğunu kapat",
      moreActions: "Daha fazla işlem",
      library: "Projeler",
      customize: "Kenar çubuğunu özelleştirin",
      collapseSidebar: "Kenar çubuğunu daralt",
      expandSidebar: "Kenar çubuğunu genişlet",
      more: "Daha fazla seçenek",
      navigation: "Ana gezinme",
    },
    footer: {
      usage: "Kullanım",
    },
    help: {
      trigger: "Yardım ve destek",
      sectionHelp: "Yardım",
      diagnostics: "Tanılamayı çalıştır",
      shortcuts: "Klavye kısayolları",
      reportIssue: "Bir sorunu bildirin",
      discord: "Discord",
      github: "GitHub sorunu oluştur",
      whatsNew: "Ne var ne yok",
      appName: "Amble",
    },
    sections: {
      sessions: "Tarih",
      search: "Ara",
      schedules: "Programlar",
      bots: "Botlar",
      activity: "Etkinlik",
      sharedApps: "Paylaşılan uygulamalar",
      yourProjects: "Projeleriniz",
      backToProjects: "Projelerinize geri dönün",
    },
    worktreeSetup: {
      title: "Çalışma ağacı komut dosyalarını ayarlama",
      description:
        "Yeni çalışma ağaçlarının bağımlılıkları yükleyebilmesi ve kendilerini otomatik olarak hazırlayabilmesi için kurulum komutları ekleyin.",
      openProjectSettings: "Proje ayarlarını aç",
    },
    project: {
      actions: {
        menu: "Proje eylemleri",
        openSettings: "Proje ayarlarını aç",
        openNewWindow: "Yeni pencerede aç",
        openNewWindowFailed: "Yeni bir pencere açılamadı",
        openFolder: "Dosya yöneticisinde aç",
        openFolderFailed: "Klasör açılamadı",
        remove: "Projeyi kaldır",
        removing: "Kaldırılıyor...",
        groupByLabel: "Etikete göre gruplandır",
      },
      confirmations: {
        removeTitle: "Proje kaldırılsın mı?",
        removeMessage:
          '"{{projectName}}" kenar çubuğundan kaldırılsın mı?\n\nDiskteki dosyalar değiştirilmeyecektir.',
        removeConfirm: "Kaldır",
        cancel: "Vazgeç",
      },
      toasts: {
        hostDisconnected: "Ana bilgisayar bağlı değil",
        removeFailed: "Bazı çalışma alanları kaldırılamadı",
        updateHostToRemove:
          "Projeleri kaldırmak için ana bilgisayarı güncelleyin.",
      },
      empty: {
        title: "Henüz proje yok",
        description: "Başlamak için bir proje ekleyin",
      },
      attentionCount_one: "{{count}} çalışma alanıyla ilgilenilmesi gerekiyor",
      attentionCount_other:
        "{{count}} çalışma alanına dikkat edilmesi gerekiyor",
    },
    workspace: {
      status: {
        serviceRunning: "Hizmet {{name}} çalışıyor",
        serviceUnhealthy: "Hizmet {{name}} sağlıksız",
        creating: "Oluşturuluyor...",
      },
      checks: {
        passed: "Geçildi: {{count}}",
        failed: "Başarısız: {{count}}",
        warning: "Uyarılar: {{count}}",
        actionRequired: "İşlem gerekli: {{count}}",
        manual: "Kılavuz: {{count}}",
        pending: "Beklemede: {{count}}",
      },
      actions: {
        menu: "Çalışma alanı eylemleri",
        newWorkspace: "Yeni",
        showMore: "Daha fazla göster",
        showLess: "Daha az göster",
        createWorkspaceFor:
          "{{projectName}} için yeni bir çalışma alanı oluşturun",
        copyPath: "Yolu Kopyala",
        copyBranchName: "Şube adını kopyala",
        rename: "Çalışma alanını yeniden adlandırın",
        pin: "En üste sabitle",
        unpin: "Sabitlemeyi Kaldır",
        select: "Seçme",
        archive: "Arşivle",
        archiveWorkspace: "Arşiv çalışma alanı",
        markAsRead: "Okundu olarak işaretle",
        markAsUnread: "Okunmadı olarak işaretle",
        hideFromSidebar: "Kenar çubuğundan gizle",
        archiving: "Arşivleniyor...",
        hiding: "Saklanıyor...",
        agentsNeedingAttention: "Dikkat edilmesi gereken aracılar",
        openAllRunningChats: "Çalışan tüm sohbetleri aç",
        closeFinishedChats_one: "Biten sohbeti kapat ({{count}})",
        closeFinishedChats_other: "Biten sohbetleri kapat ({{count}})",
        closingFinishedChats: "Biten sohbetler kapatılıyor...",
      },
      confirmations: {
        hideTitle: "Çalışma alanı gizlensin mi?",
        hideMessage:
          '"{{workspaceName}}" kenar çubuğunda gizlensin mi?\n\nDiskteki dosyalar değiştirilmeyecektir.',
        hideConfirm: "Saklamak",
        cancel: "Vazgeç",
      },
      rename: {
        title: "Çalışma alanını yeniden adlandırın",
        submit: "Yeniden Adlandır",
        invalidBranchName: "Geçersiz şube adı",
      },
      selection: {
        count: "{{count}} seçildi",
        exit: "Seçimden çık",
      },
      toasts: {
        workspacePathUnavailable: "Çalışma alanı yolu mevcut değil",
        pathCopied: "Yol kopyalandı",
        branchNameCopied: "Şube adı kopyalandı",
        hostDisconnected: "Ana bilgisayar bağlı değil",
        hideFailed: "Çalışma alanı gizlenemedi",
        archiveFailed: "Çalışma alanı arşivlenemedi",
        archiveMultipleFailed: "{{count}} çalışma alanı arşivlenemedi",
        archived: "Çalışma alanı arşivlendi",
        archivedCount: "{{count}} çalışma alanı arşivlendi",
        undoArchive: "Geri al",
        undoArchiveFailed: "Arşiv geri alınamadı",
        closeFinishedChatsDone: "Biten sohbetler kapatıldı ({{count}})",
        closeFinishedChatsFailed: "Biten sohbetler kapatılamadı ({{count}})",
      },
    },
    tooltips: {
      search: "Projeleri, sohbetleri, ayarları ve komutları bulun.",
      library: "Projelere göz atın ve işinize geri dönün.",
      activity:
        "Girişinize ihtiyaç duyan veya incelemeye hazır çalışmaları görün.",
      artifacts:
        "Sohbetlerinizdeki kayıtlı dosyalara ve diğer yapılara göz atın.",
      "shared-apps": "Bu cihazla paylaşılan uygulamaları açın.",
      history: "Önceki sohbetleri bulun ve yeniden açın.",
      schedules: "Görevleri zamanlayın ve yinelenen işleri yönetin.",
      "new-workspace":
        "Çalışma alanında bir sohbet, uygulama önizlemesi veya terminal başlatın.",
      dots: "Bots: Amble'nin her zaman açık temsilcileri. Bir temsilciye bir görev verirseniz, o da işi böler ve arka planda otomatik olarak halleder.",
      customize:
        "Becerileri, eklentileri, entegrasyonları ve uzantıları yönetin.",
      sidebarLayout:
        "Hangi kenar çubuğu öğelerinin görüneceğini ve bunların sırasını seçin.",
      settings: "Tercihleri, hesapları ve bağlı bilgisayarları yönetin.",
      usage: "Hesap ödeneklerini ve sağlayıcı kullanımını kontrol edin.",
      help: "Yardım, klavye kısayolları ve sorun giderme araçlarını bulun.",
      more: "Çalışma alanı, hesap, pazar yeri ve sohbet içe aktarma işlemlerini açın.",
      addProject: "Bir proje oluşturun veya mevcut bir projeyi ekleyin.",
      toggle:
        "Çalışmanıza yer açmak için kenar çubuğunu gösterin veya gizleyin.",
      importSession: "Önceki bir temsilci sohbetini Amble'ye getirin.",
      plugin: "{{name}} tarafından sağlanan eylemler ve görünümler.",
    },
    search: {
      placeholder: "Herhangi bir şeyi arayın…",
      clear: "Aramayı temizle",
      noResults: "“{{query}}” için eşleşme yok",
      sections: {
        goTo: "Git",
        projects: "Projeler",
        chats: "Sohbetler",
        settings: "Ayarlar",
        computers: "Bilgisayarlar",
      },
    },
    projectGroups: {
      moveToGroup: "Gruba taşı",
      removeFromGroup: "Gruptan kaldır",
      newGroup: "Yeni grup",
      rename: "Grubu yeniden adlandır",
      ungroup: "Grubu çöz",
      actions: {
        menu: "{{name}} için grup işlemleri",
      },
    },
  },
  newWorkspace: {
    title: "Yeni",
    create: "Oluştur",
    isolation: {
      local: "Proje dizini",
      worktree: "Yeni çalışma ağacı",
      existing: "Mevcut çalışma ağacı",
      label: "İzolasyon",
    },
    fields: {
      project: "Proje",
      branch: "Dal",
      baseNotApplicable: "Uygulanamaz",
      host: "Ev sahibi",
      base: "Temel",
    },
    titlePlaceholder: "Başlık (isteğe bağlı)",
    errors: {
      hostDisconnected: "Ana bilgisayar bağlı değil",
      createWorktreeFailed: "Çalışma ağacı oluşturulamadı",
      composerStateRequired: "Oluşturucu durumu gerekli",
      selectModel: "Bir model seçin",
      branchInProjectDirectory:
        "{{branch}} proje dizininde teslim alındı. Üzerinde çalışmak için Proje dizinini seçin veya dallara ayırın.",
      branchInWorktree:
        "{{branch}}, {{path}}'de teslim alındı. Mevcut çalışma ağacı altında söz konusu çalışma ağacını seçin veya dallara ayırın.",
      requestKeyConflict:
        "Bu sohbet isteği daha önceki bir girişimle çakıştı çünkü istek anahtarı zaten farklı içerik için kullanılmıştı. Mesajınız güvende; Yeni bir sohbet başlatmak için tekrar gönderin.",
    },
    tooltips: {
      project: "Projeyi seçin",
      host: "Ev sahibini seçin",
      isolation: "Yalıtım düzeyini seçin",
      startingRef: "Nereden başlayacağınızı seçin",
      worktree: "Çalışılacak çalışma ağacını seçin",
      launch: "Neyin başlatılacağını seçin",
    },
    refPicker: {
      startingRef: "Referans başlangıç",
      intoBase: "{{baseRef}} içine",
      searching: "Arama...",
      noMatchingRefs: "Eşleşen referans yok.",
      searchBranches: "Şube ara",
      searchPullRequests: "Çekme isteklerini ara",
      searchPullRequests_mr: "Birleştirme isteklerini ara",
      branches: "Şubeler",
      pullRequests: "Çekme istekleri",
      pullRequests_mr: "İstekleri birleştir",
      pullRequestsShort: "PRs",
      pullRequestsShort_mr: "MRs",
      branchOff: "Şube kapalı",
      checkout: "Çıkış yapmak",
      branchOffHint: "Ondan yeni bir şube başlat",
      checkoutHint: "Doğrudan üzerinde çalışın",
      base: "Temel",
      from: "Kimden",
      branch: "Dal",
      pullRequest: "Çekme isteği",
      pullRequest_mr: "İsteği birleştir",
      inProjectDirectory: "Proje dizininde",
      inWorktree: "Bir çalışma ağacında",
      title: "Şundan başla:",
    },
    worktreePicker: {
      title: "Çalışma Ağacı",
      searchPlaceholder: "Çalışma ağaçlarını arayın",
      empty: "Eşleşen çalışma ağacı yok.",
    },
    launch: {
      title: "Ne başlatılacak?",
      chat: "Sohbet",
      terminal: "Terminal",
      manageProfiles: "Profilleri yönet",
      submit: "Öğle yemeği",
      promptPlaceholder: "İstem {{name}}",
      commandPlaceholder:
        "Bir komutu çalıştırın veya boş bir terminal için boş bırakın",
      profileLabel: "Terminal profili",
      defaultShell: "Varsayılan kabuk",
    },
    intents: {
      label: "Nasıl başlanır",
      change: "Sohbet",
      changeDescription:
        "Bir fikri açıklayın, bir sorunu çözün veya bir soru sorun.",
      try: "Önizleme",
      tryDescription: "Bir aracı başlatmadan uygulama önizlemesini açın.",
      terminal: "Terminal",
      terminalDescription: "Bir komut çalıştırın veya boş bir kabuk başlatın.",
    },
    emptyWorkspace: "Boş bir çalışma alanı oluşturun",
    together:
      "Uygulamanız, konuşmalarınız ve terminalleriniz birlikte açık kalabilir.",
  },
  desktop: {
    windowControls: {
      minimize: "Pencereyi simge durumuna küçült",
      maximize: "Pencereyi büyüt",
      restore: "Pencereyi geri yükle",
      close: "Pencereyi kapat",
    },
    quitting: {
      title: "Amble'den çıkılıyor...",
      detail: "Yerel arka plan programının durdurulması.",
    },
    daemon: {
      title: "Şeytan",
      lifecycle: {
        owned: "Bu Masaüstü oturumu tarafından başlatıldı",
        attached: "Mevcut bir arka plan programına bağlı",
        ownedMessage:
          "Bu arka plan programı bu Masaüstü oturumu tarafından başlatıldı.",
        attachedMessage:
          "Bu arka plan programı bu Masaüstü oturumu tarafından başlatılmadı.",
        stopTitle: "Yerel arka plan programı durdurulsun mu?",
        stopMessage:
          "{{ownership}}\nAna Sayfa: {{home}}\nDenetleyici PID'si: {{pid}}\nÇalışan temsilcinin işi kesintiye uğrayacak.",
        stop: "Arka plan programını durdur",
        stopping: "Durduruluyor...",
        stopFailed: "Daemon durdurulamıyor",
        pauseAttached:
          "Otomatik arka plan programı yönetimi duraklatılsın mı? Ekteki daemon çalışmaya devam edecektir.",
        pause: "Yönetimi duraklat",
        workerUpdated: "Çalışan {{version}} olarak güncellendi",
        supervisorRefresh:
          "Çalışan yönetici orijinal kodunu korur. Başlatıcısı, denetleyiciyi yenilemek için onu durdurmalı ve başlatmalıdır.",
      },
      status: {
        title: "Durum",
        builtInOnly:
          "Burada yalnızca yerleşik masaüstü arka plan programı gösterilir",
        running: "Çalışıyor",
        notRunning: "koşmuyor",
        pid: "PID'si {{pid}}",
      },
      management: {
        title: "Yerleşik arka plan programını yönet",
        hint: "Amble'in yerleşik arka plan programını başlatıp durdurmasına izin ver",
        pauseTitle: "Yerleşik arka plan programını duraklat",
        pauseMessage:
          "Bu, yerleşik arka plan programını hemen durduracaktır. Yerleşik arka plan programına bağlı çalışan aracılar ve terminaller durdurulacaktır.",
        pauseAndStop: "Duraklat ve durdur",
        registrationFailed:
          "Yerleşik arka plan programı başlatıldı, ancak Amble localhost bağlantısını kaydedemedi. Daemon yönetimini kapatıp tekrar açın veya localhost'u manuel olarak ekleyin.",
        pausedStopFailed:
          "Yerleşik arka plan programı yönetimi duraklatıldı, ancak Amble arka plan programını durduramadı.",
        updateFailed: "Yerleşik arka plan programı yönetimi güncellenemiyor.",
      },
      keepRunning: {
        title: "Çıktıktan sonra daemon'u çalışır durumda tut",
        hint: "Daemon, çıktığınızda çalışmaya devam ediyor Amble",
      },
      logs: {
        title: "Günlük dosyası",
        modalTitle: "Daemon günlükleri",
        unavailable: "Günlük yolu kullanılamıyor",
        empty: "(günlük dosyası boş)",
        copied: "Günlük yolu kopyalandı.",
        copyFailed: "Günlük yolu kopyalanamıyor.",
        open: "Günlükleri aç",
        copyPath: "Yolu Kopyala",
      },
      fullStatus: {
        title: "Tam durum",
        modalTitle: "Daemon durumu",
        hint: "`amble daemon status` komutunu çalıştırır ve çıktıyı gösterir",
        view: "Durumu görüntüle",
        copied: "Durum panoya kopyalandı.",
        fetchFailed: "Daemon durumu getirilemedi: {{message}}",
      },
      advancedSettings: "Gelişmiş ayarlar",
      openAdvancedSettings: "Gelişmiş arka plan programı ayarlarını aç",
      versionMismatch:
        "Uygulama ve arka plan programı sürümleri eşleşmiyor. En iyi deneyim için ikisini de aynı sürüme güncelleyin.",
      loadFailed: "Masaüstü arka plan programı durumu yüklenemiyor.",
    },
    updates: {
      status: {
        checking: "Uygulama güncellemeleri kontrol ediliyor...",
        installing: "Uygulama güncellemesi yükleniyor...",
        downloadingVersionProgress: "İndiriliyor {{version}}... %{{percent}}",
        downloadingProgress:
          "Uygulama güncellemesi indiriliyor... {{percent}}%",
        upToDate: "Uygulama güncel.",
        upToDateWithLastChecked:
          "Güncel. En son {{time}} tarihinde kontrol edildi.",
        pending: "Güncelleme hazır olduğunda size haber vereceğiz.",
        pendingWithLastChecked:
          "Güncelleme hazır olduğunda size haber vereceğiz. En son {{time}} tarihinde kontrol edildi.",
        pendingWithVersion: "Güncelleme bulundu: {{version}}. İndiriliyor...",
        pendingWithVersionAndLastChecked:
          "Güncelleme bulundu: {{version}}. İndiriliyor... En son {{time}} tarihinde kontrol edildi.",
        pendingWithVersionProgress:
          "Güncelleme bulundu: {{version}}. İndiriliyor... {{percent}}%",
        pendingWithVersionProgressAndLastChecked:
          "Güncelleme bulundu: {{version}}. İndiriliyor... % {{percent}} Son kontrol tarihi: {{time}}.",
        downloadAvailableWithVersion: "Güncelleme mevcut: {{version}}",
        downloadAvailableWithVersionAndLastChecked:
          "Güncelleme mevcut: {{version}}. En son {{time}} tarihinde kontrol edildi.",
        downloadAvailable: "Bir uygulama güncellemesi mevcut.",
        downloadAvailableWithLastChecked:
          "Bir uygulama güncellemesi mevcut. En son {{time}} tarihinde kontrol edildi.",
        availableWithVersion: "Güncelleme hazır: {{version}}",
        availableWithVersionAndLastChecked:
          "Güncelleme hazır: {{version}}. En son {{time}} tarihinde kontrol edildi.",
        available: "Bir uygulama güncellemesi yüklenmeye hazır.",
        availableWithLastChecked:
          "Bir uygulama güncellemesi yüklenmeye hazır. En son {{time}} tarihinde kontrol edildi.",
        installed: "Uygulama güncellemesi yüklendi. Yeniden başlatma gerekli.",
        failed: "Uygulama güncellenemedi.",
        idle: "Güncelleme durumu henüz kontrol edilmedi.",
        downloadingWithPercent: "Güncelleme indiriliyor... {{percent}}%",
      },
      installError: "Masaüstü uygulaması güncellemesi yüklenemiyor.",
      callout: {
        downloadingTitle: "Güncelleme indiriliyor",
        installingTitle: "Güncelleme yükleniyor",
        failedTitle: "Güncelleme başarısız oldu",
        availableTitle: "Güncelleme mevcut",
        genericError: "Bir şeyler ters gitti.",
        whatsNew: "Ne var ne yok",
        downloadingAction: "İndiriliyor...",
        installingAction: "Yükleniyor...",
        downloadAndRestart: "İndirmek",
        installAndRestart: "Yükle ve yeniden başlat",
        downloadingVersionDescription:
          "İndiriliyor {{version}}... %{{percent}}",
        downloadingDescription: "Güncelleme indiriliyor... {{percent}}%",
        installingDescription: "Yükleniyor ve yeniden başlatılıyor...",
        versionAvailable: "{{version}} indirilebilir.",
        newVersionAvailable: "İndirilebilecek yeni bir sürüm mevcut.",
        versionReady: "{{version}} kurulmaya hazır.",
        newVersionReady: "Yeni bir sürüm kurulmaya hazır.",
        restartWarning:
          "Uygulamanın yükseltilmesi aracıların çalıştırılmasını durduracak ve terminal oturumlarını kapatacaktır.",
      },
    },
    settings: {
      loadFailed: "Masaüstü ayarları yüklenemiyor.",
      saveFailed: "Masaüstü ayarları kaydedilemiyor.",
    },
    rosetta: {
      title: "Apple Silicon yapısını indirin",
      runningIntel:
        "Apple Silicon'da Rosetta altında Amble Intel yapısını çalıştırıyorsunuz.",
      highCpu:
        "Bu, yüksek CPU kullanımına neden olur. Sorunu düzeltmek için Apple Silicon yapısını indirin.",
      download: "İndirmek",
    },
    permissions: {
      notifications: {
        allowed: "Bildirimlere işletim sistemi tarafından izin verilir.",
        denied: "Bildirimler sistem ayarlarında reddedilir.",
        notGranted: "Henüz bildirimler verilmedi.",
        webOnly:
          "Masaüstü bildirim durumu yalnızca web çalışma zamanında kullanılabilir.",
        supported: "Masaüstü bildirimleri desteklenir.",
        unsupported: "Masaüstü bildirimleri bu platformda desteklenmemektedir.",
        apiUnavailable: "Web Bildirimi API bu ortamda kullanılamıyor.",
        requestsWebOnly:
          "Masaüstü bildirim istekleri yalnızca web çalışma zamanında kullanılabilir.",
        requestUnavailable:
          "Web Bildirimi API requestPermission() kullanılamıyor.",
        requestFailed: "Bildirim izni istenemedi: {{message}}",
        unexpectedState: "Beklenmeyen bildirim izin durumu: {{state}}",
      },
      microphone: {
        webOnly:
          "Masaüstü mikrofon durumu yalnızca web çalışma zamanında kullanılabilir.",
        navigatorUnavailable: "Navigatör bu ortamda kullanılamıyor.",
        granted: "Mikrofon erişimi verildi.",
        denied: "Sistem ayarlarında mikrofon erişimi reddedildi.",
        notGranted: "Mikrofon izni henüz verilmedi.",
        unexpectedState: "Beklenmeyen mikrofon izin durumu: {{state}}",
        statusApiUnavailable:
          "Mikrofon durumu API bu çalışma zamanında kullanılamıyor. Erişimi kontrol etmek için İstek'i kullanın.",
        queryFailed: "Mikrofon durumu sorgulanamadı: {{message}}",
        captureUnavailable:
          "Bu ortamda mikrofon yakalama özelliği kullanılamıyor.",
        permissionApiUnavailable:
          "İzin durumu API mevcut değil. Erişimi kontrol etmek için İstek'i kullanın.",
        requestsWebOnly:
          "Masaüstü mikrofon istekleri yalnızca web çalışma zamanında kullanılabilir.",
        captureApiUnavailable: "Mikrofon yakalama API bu ortamda kullanılamaz.",
        requestDenied:
          "Mikrofon izni kullanıcı veya sistem tarafından reddedildi.",
        noDevice: "Mikrofon cihazı bulunamadı.",
        requestFailed: "Mikrofon izni istenemedi: {{message}}",
      },
      empty: {
        notifications: "Bildirim durumu henüz kontrol edilmedi.",
        microphone: "Mikrofon durumu henüz kontrol edilmedi.",
      },
      testNotification: {
        title: "Amble bildirim testi",
        body: "Bunu görebiliyorsanız masaüstü bildirimleri çalışıyor demektir.",
        notDelivered:
          "Bildirim teslim edilmedi. Sistem Ayarları > Bildirimler'i kontrol edin.",
        failed: "Bildirim gönderilemedi.",
      },
    },
    integrations: {
      cli: {
        statusFailed: "CLI yükleme durumu kontrol edilemiyor.",
        installFailed: "Amble CLI yüklenemiyor.",
        uninstallFailed: "Amble CLI kaldırılamıyor.",
        keptForeign:
          "Amble'nin yüklemediği bir komutu tuttum. Kaldırmak için kendiniz kaldırın.",
      },
    },
  },
  rootError: {
    title: "Amble bir sorunla karşılaştı.",
    body: "Uygulamayı yeniden yüklemeyi tekrar deneyin. Bu durum devam ederse, bunu bildirirken aşağıdaki ayrıntıları ekleyin.",
    details: "Ayrıntılar",
  },
  startup: {
    errorTitle: "Bir şeyler ters gitti",
    errorDescription:
      "Yerel sunucu başlatılamadı. Bu durum devam ederse lütfen sorunu GitHub adresine bildirin ve günlükleri aşağıya ekleyin.",
    logs: {
      loading: "Daemon günlükleri yükleniyor...",
      unavailable: "Daemon günlüğü yok.",
      loadFailed: "Daemon günlükleri yüklenemiyor: {{message}}",
    },
    repair: {
      action: "Başlangıç ​​dosyalarını onar",
      actionBusy: "Başlangıç ​​dosyaları onarılıyor...",
      busyDetail:
        "Başlangıç ​​dosyaları kontrol ediliyor ve hiçbir Amble ana bilgisayarın çalışmadığı doğrulanıyor.",
      backupKept: "Orijinal dosya {{path}} konumunda tutuldu.",
      results: {
        unavailable:
          "Bu Amble sürüm, bağlı ana bilgisayardaki başlangıç ​​dosyalarını onaramaz.",
        started: {
          repaired:
            "Başlangıç ​​dosyasını onardım ve yerel ana bilgisayarı başlattım.",
          filesValid:
            "Başlangıç ​​dosyaları zaten geçerliydi. Yerel sunucu başladı.",
        },
        notStarted: {
          repaired:
            "Başlangıç ​​dosyası onarıldı ancak yerel ana bilgisayar başlamadı.",
          filesValid:
            "Başlangıç ​​dosyaları zaten geçerliydi ve yerel ana bilgisayar başlamadı.",
        },
        blocked: {
          startInFlight:
            "Amble zaten yerel ana bilgisayarı başlatıyor. Bitmesini bekleyin, ardından tekrar deneyin.",
          ownerRunning:
            "Bu bilgisayar için bir Amble ana bilgisayar hala çalışıyor, dolayısıyla başlangıç ​​dosyasına dokunulmadı.",
          ownerUnverified:
            "Amble bu bilgisayar için bir ana bilgisayarın çalışıp çalışmadığını doğrulayamadı, bu nedenle başlangıç ​​dosyasına dokunulmadı.",
          fileChanged:
            "Başlangıç ​​dosyası kontrol edilirken değişti, dolayısıyla hiçbir şey değiştirilmedi.",
          unsupportedFile: "Amble bu dosyanın yerini almayacak.",
          readFailed:
            "Amble başlangıç ​​dosyasını okuyamadı, dolayısıyla hiçbir şey değiştirilmedi.",
          replaceFailed:
            "Amble başlangıç ​​dosyasını değiştiremediği için hiçbir şey taşınmadı.",
        },
      },
      prerequisites: {
        stopHost:
          "Bu bilgisayarın Amble ana bilgisayarını durdurun ve tekrar deneyin.",
        confirmNoHost:
          "Bu bilgisayarda hiçbir Amble ana bilgisayarın çalışmadığını doğrulayın ve tekrar deneyin.",
        retryRepair: "Yeniden Başlangıç ​​dosyalarını onar'ı seçin.",
        inspectFile:
          "Aşağıdaki dosyayı inceleyin ve kendiniz kaldırın veya yeniden adlandırın.",
        permissions:
          "Amble'nin bu klasöre yazabildiğini kontrol edin ve tekrar deneyin.",
      },
    },
  },
  openProject: {
    tiles: {
      addProject: {
        title: "Proje ekle",
        description: "Makinenizde bir klasör açın",
      },
      importSession: {
        title: "Oturumu içe aktar",
        description:
          "Bir terminalde başlattığınız Claude Kodunu, Codex veya başka bir oturumu açın",
      },
      setupProviders: {
        title: "Kurulum sağlayıcıları",
        description: "Claude Kodunu, Codex ve daha fazlasını yapılandırın",
      },
      pairDevice: {
        title: "Cihazı eşleştir",
        description: "Telefonunuzu bu arka plan programına bağlayın",
      },
    },
  },
  projectPicker: {
    placeholder: "Aramak için yazın...",
    browse: "Göz at…",
    opening: "Proje açılıyor...",
    searching: "Arama...",
    empty: "Bir yol yazmaya başlayın",
    errors: {
      directory_not_found: "Directory not found.",
      open_failed: "Proje açılamadı.",
    },
    openPath: "Yolu aç",
  },
  branchSwitcher: {
    triggerTooltip: "Çalışma alanı dalını değiştir",
    currentBranch:
      "Current branch: {{branchName}}. Şubeyi değiştirmek için basın.",
    placeholder: "Şube değiştir...",
    searchPlaceholder: "Dalları filtrele...",
    empty: "Şube bulunamadı.",
    failedToLoad:
      "Dallar yüklenemedi. Tekrar denemek için seçiciyi yeniden açın.",
    title: "Şubeyi değiştir",
    uncommittedTitle: "Taahhüt edilmemiş değişiklikler",
    uncommittedMessage:
      "Taahhüt edilmemiş değişiklikleriniz var. Şube değiştirmeden önce bunları saklamak mı istiyorsunuz?",
    stashAndSwitch: "Sakla ve Değiştir",
    failedToStash: "Değişiklikler saklanamadı",
    failedToSwitch: "Şube değiştirilemedi",
    restoreStashTitle: "Saklanan değişiklikler geri yüklensin mi?",
    restoreStashMessage:
      "Bu dal önceki oturumdaki değişiklikleri sakladı. Bunları geri yüklemek ister misiniz?",
    restore: "Eski haline getirmek",
    later: "Daha sonra",
    stashRestored: "Saklanan değişiklikler geri yüklendi",
  },
  agentAutocomplete: {
    searchingWorkspace: "Çalışma alanı aranıyor...",
    loadingCommands: "Komutlar yükleniyor...",
    noFiles: "Hiçbir dosya veya dizin bulunamadı",
    noCommands: "Hiçbir komut bulunamadı",
    loadingProviderCommands: "{{provider}} komutları yükleniyor...",
    commandsFailed: "Komutlar yüklenemedi",
    providerCommandsFailed: "{{provider}} komutları yüklenemedi",
    filesFailed: "Dosyalar aranamadı",
    skillTag: "Yetenek",
    chooseProjectForCommands: "Komutları görmek için bir proje seçin",
    chooseModelForCommands: "Komutları görmek için bir model seçin",
    failedToLoad: "Yüklenemedi",
  },
  loadOlderHistory: {
    failed: "Daha eski geçmiş yüklenemedi",
  },
  imageAttachmentPicker: {
    permissionTitle: "İzin gerekli",
    permissionMessage:
      "Resim eklemek için lütfen fotoğraf kitaplığınıza erişime izin verin.",
    errorTitle: "Hata",
    failedToSelect: "Resim seçilemedi",
    dialogTitle: "Resim ekleyin",
    dialogFilterName: "Görseller",
  },
  workspaceSetup: {
    title: "Çalışma alanı oluştur",
    errors: {
      failedCreateWorktree: "Çalışma ağacı oluşturulamadı",
      failedOpenProject: "Proje açılamadı",
      selectModel: "Bir model seçin",
      hostDisconnected: "Ana bilgisayar bağlı değil",
      pendingRequired: "Beklemede çalışma alanı kurulumu yok",
      composerStateRequired: "Çalışma alanı kurulum oluşturucu durumu gerekli",
    },
  },
  onboarding: {
    setup: {
      title: "Amble",
      stepCounter: "{{total}} Adımı {{current}}",
      skip: "Kurulumu atla",
      continue: "Devam",
      finish: "Sona ermek",
      steps: {
        appearance: {
          label: "Görünüm",
          title: "Amble'a hoş geldiniz",
          description: "Bir görünüm seçerek başlayalım",
        },
        providers: {
          label: "Sağlayıcılar",
          title: "Temsilcileriniz",
          description:
            "Amble, aracı CLI'leri zaten bu bilgisayarda çalıştırıyor. Ayarlar'da birden fazla anahtarı ve hesabı bağlayın.",
        },
        projects: {
          label: "Projeler",
          title: "Projelerinizi ekleyin",
          description: "Temsilcilerinizin nerede çalışmasını istiyorsunuz?",
          addProject: "Proje ekle",
          added: "Eklendi",
          suggestions: {
            loading: "Çalıştığınız klasörleri arıyorsunuz",
            empty: "Yeni proje bulunamadı",
            lastUsed: "Son kullanılan {{time}}",
            addSelected_one: "{{count}} proje ekle",
            addSelected_other: "{{count}} proje ekle",
            adding: "Ekleniyor…",
            addFailed: "Bu klasör eklenemedi",
          },
        },
        orchestration: {
          label: "Orkestrasyon",
          title: "Temsilcilerin Amble kullanmasına izin ver",
          description:
            "Temsilcilerinizin çalışma alanları oluşturmasına ve diğer temsilcilerle konuşmasına izin verin",
        },
        phone: {
          label: "Mobil",
          title: "Temsilcilerinizi yanınızda götürün",
          description:
            "Tam özellikli yerel mobil uygulama, herhangi bir Amble bilgisayarı telefonunuzdan kontrol etmenize olanak tanır",
          appStore: "App Store",
          googlePlay: "Google Play",
          connectTitle: "Nasıl bağlanacağınızı seçin",
          connectDocs: "Dokümanlar",
          openConnectDocs: "Bağlantı belgelerini açın",
          recommended: "Önerilen",
          relay: {
            title: "Röle",
            hint: "Uçtan uca şifrelenmiş, QR kodunu tarayın",
          },
          tailscale: {
            hint: "Biraz kurulum gerektirir",
          },
        },
        plugins: {
          label: "Eklentiler",
          title: "Eklentiler",
          description:
            "İndirilecek eklentileri seçin. Bunları daha sonra Ayarlar > Eklentiler'den ekleyebilir veya kaldırabilirsiniz.",
          designHint:
            "Temsilcilerinizle birlikte arayüzler tasarlayın ve modelleyin.",
          videoHint:
            "Amble aracının yardımıyla ana paneldeki videoyu düzenleyin.",
          none: "Şu anda indirilebilecek eklenti yok. Bunları daha sonra Ayarlar > Eklentiler bölümünde bulabilirsiniz.",
          failed:
            "Bazı eklentiler yüklenmedi. Tekrar deneyin veya atlamak için bunları kapatın.",
          installed: "Zaten bu bilgisayarda",
          installing: "İndiriliyor ve yükleniyor…",
          done: "Yüklü",
          skipped:
            "Atlandı. Daha sonra Ayarlar > Eklentiler bölümünden yükleyebilirsiniz.",
          retry: "Yeniden Dene",
          later:
            "Bu bilgisayar eklentileri buradan indiremez. Bunları daha sonra Ayarlar > Eklentiler'den yükleyin.",
        },
      },
    },
    title: "Amble'a hoş geldiniz",
    subtitle: "Başlamak için bilgisayarınızı bağlayın",
    actions: {
      settings: "Ayarlar",
    },
  },
  modelSelector: {
    title: "Sağlayıcı seçin",
    selectModel: "Modeli seçin",
    selectedModel: "Modeli seçin ({{model}})",
    loading: "Yükleniyor...",
    loadingShort: "Yükleniyor",
    loadingSelector: "Model seçici yükleniyor...",
    error: "Hata",
    defaultModel: "varsayılan",
    profiles: "Profiller",
    providers: "Sağlayıcılar",
    models: "Modeller",
    model: "Model",
    editProfiles: "Düzenle",
    editProfilesLabel: "Temsilci profillerini düzenle",
    createProfile: "Profil oluştur",
    createProfileFromModel: "Bu modelden profil oluştur",
    profileSaved: '"{{name}}" kaydedildi',
    undo: "Geri al",
    undoProfileSave: "Profili kaydetmeyi geri al",
    editProfileLabel: "{{name}} düzenle",
    editProfilesCount: "Profilleri düzenle ({{count}})",
    modelCount: "{{count}} modeli",
    modelCountPlural: "{{count}} modeller",
    retry: "Yeniden Dene",
    retrying: "Yeniden deneniyor...",
    noMatches: "Aramanızla eşleşen model yok",
    noMatchesForQuery: '"{{query}}" ile eşleşen model yok',
    searchAllPlaceholder: "Tüm modelleri arayın...",
    searchPlaceholder: "Modelleri ara...",
    openProviderSettings: "{{provider}} ayarlarını aç",
    searchModelsAndProfilesPlaceholder: "Modelleri ve profilleri arayın...",
    olderModels: "Daha eski modeller ({{count}})",
    allModels: "Tüm modeller ({{count}})",
    olderTag: "daha yaşlı",
    allModelsTag: "Tüm modeller",
    connectedSwitchingKeys: "Kayıtlı anahtarlar",
    addSwitchingConnection: "Ekle",
    editSwitchingList: "Listeyi düzenle",
    addSwitchingKey: "Anahtar ekle",
    addSwitchingAccount: "Hesap ekle",
    addToSwitching: "Otomatik geçişe {{key}} ekleyin",
    removeFromSwitching: "{{key}}'ı otomatik geçişten kaldır",
    switchingAdded: "Otomatik geçişe {{key}} eklendi",
    switchingRemoved: "{{key}} otomatik geçişten kaldırıldı",
    switchingEmpty: "Hiçbir bağlantı seçilmedi",
    noMoreSwitchingConnections:
      "Bu sağlayıcı için mevcut tüm bağlantılar zaten listede.",
    createSwitchingConnection: "Yeni bir bağlantı oluştur",
    addConnection: "Bağlantı ekle",
    switchingConnectionOwnerOnly:
      "Tam Erişime sahip kişiler Ayarlar → Bağlantılar bölümünden yeni bir bağlantı oluşturabilir.",
    switchingLimit:
      "Bu liste en fazla 100 bağlantı içerebilir. Başka bir tane eklemek için birini kaldırın.",
    keySelectionUnavailable:
      "Otomatik geçişten bağlantı eklemek veya kaldırmak için bu bilgisayardaki Amble'yi güncelleyin.",
    keySelectionSaveFailed:
      "Liste kaydedilemedi. Önceki seçim hâlâ kullanılıyor.",
    keyOrder: "Anahtar sırası",
    editKeyOrder: "Siparişi düzenle",
    hideKeyOrder: "Bitti",
    moveKeyUp: "{{key}}'u yukarı taşı",
    moveKeyDown: "{{key}} aşağı taşı",
    keyMoved: "{{key}}, {{position}} konumuna taşındı",
    keyOrderSaveFailed:
      "Anahtar sırası kaydedilemedi. Önceki sipariş hala kullanılıyor.",
    keyOrderUnavailable:
      "Anahtar sırasını değiştirmek için bu bilgisayardaki Amble dosyasını güncelleyin",
    keyOrderDraftScope: "Bu cihazdaki yeni görüşmeler için kullanılır",
    keyOrderAgentScope: "Bu görüşme için kullanıldı",
    keyCount: "{{count}} tuşu",
    keyCountPlural: "{{count}} tuşları",
    connectionCount: "{{count}} bağlantı",
    connectionCountPlural: "{{count}} bağlantı",
    searchKeysPlaceholder: "Arama anahtarları...",
    noKeysMatch: "Aramanızla eşleşen anahtar yok",
    searchConnectionsPlaceholder: "Bağlantıları ara...",
    noConnectionsMatch: "Aramanızla eşleşen bağlantı yok",
    automaticKeySwitching: "Otomatik anahtar değiştirme",
    automaticAccountSwitching: "Otomatik hesap değiştirme",
    automaticAccountSwitchingHint:
      "Kullanım sınırından veya oturum açma hatasından sonra oturum açılan bir sonraki hesabı kullanın",
    automaticConnectionSwitching: "Otomatik geçiş",
    automaticConnectionSwitchingHint:
      "Kullanım sınırı veya kimlik doğrulama hatasından sonra sonraki hesabı veya API anahtarını kullanın",
    automaticConnectionScope:
      "Bu sağlayıcı için oturum açma hesapları ve API anahtarları",
    automaticAccountScope:
      "Yalnızca bu sağlayıcıya ait oturum açma hesapları. API tuşları dahil değildir.",
    noSharedAccountModels:
      "Bu hesapların ortak modelleri yoktur. Modellerini kullanmak için bir hesap seçin.",
    switchingEmptyModels:
      "Otomatik geçiş için bir model seçmek üzere bir bağlantı ekleyin.",
    switchingRemovalHint: "Bu listeden kaldırıldığında bağlantı kaydedilir.",
    automaticKeySwitchingHint:
      "Hız sınırı veya anahtar arızasından sonra bir sonraki kayıtlı anahtarı kullanın",
    automaticKeysShort: "otomatik",
    searchSharedModelsPlaceholder: "Paylaşılan modelleri arayın...",
    turnOffAutomaticKeys: "Yalnızca {{key}} kullanın",
    sharedModels: "Paylaşılan modeller",
    noSharedModels:
      "Bu anahtarların hiçbir ortak modeli yoktur. Tek bir anahtardan bir model seçin veya Connections'da kayıtlı anahtarlarınızı değiştirin.",
    automaticKeyScope:
      "Yalnızca kayıtlı anahtarlar. Oturum açma bağlantıları dahil değildir.",
  },
  providerCatalog: {
    title: "Sağlayıcı ekle",
    search: "Arama sağlayıcıları",
    noProviders: "Sağlayıcı bulunamadı",
    clearSearch: "Aramayı temizle",
    actions: {
      add: "Ekle",
      addProvider: "{{provider}} ekle",
      adding: "Ekleme",
      installed: "Yüklü",
      cancel: "Vazgeç",
      installInstructions: "Talimatları yükleyin",
      installInstructionsFor: "{{provider}} yükleme talimatları",
    },
    types: {
      acp: "ACP",
    },
    errors: {
      unableToInstall: "Sağlayıcı yüklenemiyor",
    },
  },
  providerSelection: {
    defaultModel: "varsayılan",
    selectModel: "Modeli seçin",
    loading: "Yükleniyor...",
    error: "Hata",
    unavailable: "Kullanılamıyor",
    unknownError: "Bilinmeyen hata",
    readiness: {
      initialPromptRequired: "İlk istem gerekli",
      noProviders: "Seçilen ana makinede kullanılabilir sağlayıcı yok",
      modelDefaultsLoading: "Model varsayılanları hâlâ yükleniyor",
      noModelAvailable: "Seçilen sağlayıcı için model mevcut değil",
      workspaceDirectoryNotFound: "Çalışma alanı dizini bulunamadı",
      hostDisconnected: "Ana bilgisayar bağlı değil",
    },
    notCheckedYet: "Henüz denetlenmedi",
    checkingModels: "Modeller kontrol ediliyor…",
    failed: "başarısız",
    notCheckedReason: "Henüz hiçbir model bildirilmedi.",
  },
  devices: {
    title: "Cihazlar",
    waysToConnect: "Bağlanma yolları",
    docs: "Dokümanlar",
    docsAccessibility: "Bağlantı belgelerini açın",
    relay: {
      title: "Röle",
      hint: "Kurulum yok, uçtan uca şifrelenmiş, QR kodunu tarayın",
    },
    tailscale: {
      hint: "Doğrudan kuyruk ağınız üzerinden bir adres girin",
      unavailable: "Tailscale bu ana bilgisayarda çalışmıyor",
      install: "Tailscale al",
      refresh: "Yenile",
      refreshing: "Yenileniyor...",
      waiting:
        "Bu ana bilgisayarda Tailscale işleminin başlatılması bekleniyor",
      alwaysOn:
        "Her zaman açık, çünkü bu ana bilgisayar zaten Tailscale bağlantıyı kabul ediyor",
      socket: "Kapalı, çünkü bu ana makine yerel bir soketi dinliyor",
      launch: "Bu ana bilgisayarı başlatan komut tarafından kontrol edilir",
      update: "Bu ana bilgisayarı Tailscale kullanacak şekilde güncelleyin",
      updateDocs: "Nasıl güncellenir?",
      address:
        "Tailscale içeren bir telefonda bu adrese bir ana bilgisayar ekleyin",
      statusError: "Tailscale kontrol edilemedi",
      turnOnError: "Tailscale açılamadı",
      turnOffError: "Tailscale kapatılamadı",
      confirmTitle: "Tailscale kapatılsın mı?",
      confirmMessage:
        "Bu cihaz Tailscale üzerinden bağlı ve ana bilgisayarla olan bağlantısı kesilecek.",
      confirmAction: "Kapat",
    },
    connected: {
      title: "Bağlı istemciler",
      thisDevice: "Bu cihaz",
      loading: "Bağlı istemciler yükleniyor...",
      empty: "Bağlı istemci yok",
      unavailable: "Bağlı istemciler yüklenemiyor",
      updateTitle:
        "Bağlı istemcileri görüntülemek için bu ana bilgisayarı güncelleyin",
      updateHint: "Bu ana bilgisayar henüz bağlı istemcileri raporlamıyor",
      permissionTitle: "Erişim yönetimi gerekli",
      permissionHint: "Oturumunuzun bağlı istemcileri görüntüleme izni yok",
      errorTitle: "Bağlı istemciler yüklenemedi",
    },
    hosts: {
      title: "Bağlı ana bilgisayarlar",
      inbound: "Gelen",
      outbound: "Giden",
      unnamed: "Bağlı ana bilgisayar",
      routedCount: "{{count}} yönlendirildi",
      routedSession: "Yönlendirilmiş oturum",
    },
    scopes: {
      fullAccess: "Tam erişim",
      readOnly: "Salt okunur",
      countOne: "1 kapsam",
      countOther: "{{count}} kapsamlar",
      none: "Yok",
    },
    transport: {
      local: "Yerel",
      tailscale: "Tailscale",
      relay: "Röle",
      hub: "Merkez",
      via: "{{host}} aracılığıyla",
      viaHost: "Ana bilgisayar aracılığıyla",
      direct: "Doğrudan",
    },
    kind: {
      desktop: "Masaüstü",
      web: "ağ",
      mobile: "Mobil",
      hub: "Merkez",
      plugin: "Eklenti",
      client: "Müşteri",
    },
    details: {
      permissions: "İzinler",
      connected: "Bağlandı",
      lastSeen: "Son çevrimiçi",
      status: "Durum",
      version: "Sürüm",
      error: "Hata",
    },
    status: {
      connecting: "Bağlanıyor",
      reconnecting: "Yeniden bağlanılıyor",
      offline: "Çevrimdışı",
      disabled: "Engelli",
      error: "Hata",
    },
    time: {
      justNow: "Şu anda",
      minutesAgo: "{{count}}dk önce",
      hoursAgo: "{{count}}saat önce",
      daysAgo: "{{count}}d önce",
    },
    relayPaidHint:
      "Premium ve üzeri. Yerel ağınız veya Tailscale üzerinden ücretsiz bağlantılar.",
  },
  pairing: {
    hostPassword: {
      title: "{{host}} için şifre",
      label: "Ana bilgisayar şifresi",
    },
    hostConfirmation: {
      title: "Bu ana bilgisayara bağlanılsın mı?",
      description:
        "Bu ana bilgisayar, bu uygulamada kod çalıştırabilecek ve bağlı diğer ana bilgisayarlarınıza ulaşabilecek. Yalnızca tanıyorsanız bağlanın.",
      descriptionChanged:
        "Bu bağlantı, bu ana bilgisayara bağlanma şeklinizi değiştirir. Toplantı sahibi bu uygulamada kod çalıştırabilecek ve diğer bağlı ana bilgisayarlarınıza ulaşabilecek. Yalnızca tanıyorsanız bağlanın.",
      hostLabel: "Ev sahibi",
      fingerprintLabel: "Anahtar parmak izi",
      relayLabel: "Röle",
      connect: "Bağlamak",
      savedHostLabel: "Ana makine kaydedildi",
      keyChanged: {
        title: "Ana makine kimliği değiştirildi",
        description:
          "Bu bağlantı “{{label}}” ile aynı ana bilgisayar kimliğini kullanıyor ancak farklı bir şifreleme anahtarı kullanıyor. Bu, o makinede Amble'i sıfırlarsanız veya birisi ana makinenizin kimliğine bürünmeye çalışırsa meydana gelir.",
        passwordNote:
          "Kimliğin değiştirilmesi, bu ana bilgisayar için kayıtlı tüm şifreleri temizler. Yalnızca bu ana bilgisayarı kendiniz sıfırlarsanız devam edin.",
        savedKeyLabel: "Kayıtlı anahtar",
        newKeyLabel: "Yeni anahtar",
        replace: "Ana makine kimliğini değiştirin",
      },
    },
    connectionMethods: {
      title: "Bağlantı ekle",
      direct: {
        title: "Doğrudan bağlantı",
        description: "Yerel ağ veya VPN.",
      },
      remoteSsh: {
        title: "Uzak SSH",
        description: "Masaüstü SSH istemcisi aracılığıyla bağlanın.",
      },
      scanQr: {
        title: "QR kodunu tara",
        description: "Şifreli röle bağlantısı.",
      },
      pasteLink: {
        title: "Eşleştirme bağlantısını yapıştırın",
        description: "Şifreli röle bağlantısı.",
      },
      methodsLabel: "Bağlantı yöntemleri",
      intentPrompt:
        "Başka bir bilgisayardaki Amble'ye bağlanarak çalışmanıza devam edin.",
    },
    direct: {
      title: "Doğrudan bağlantı",
      fields: {
        host: "Ev sahibi",
        port: "Liman",
        password: "Parola",
        optional: "İsteğe bağlı",
        useSsl: "SSL kullan",
        connectionUri: "Bağlantı URI",
      },
      modes: {
        form: "Biçim",
        uri: "URI",
        uriOnlyLink: "Bağlantıları eşleştirme yalnızca URI olarak çalışır",
      },
      passwordVisibility: {
        show: "Şifreyi göster",
        hide: "Şifreyi gizle",
      },
      actions: {
        cancel: "Vazgeç",
        connect: "Bağlamak",
        connecting: "Bağlanıyor...",
      },
      errors: {
        hostRequired: "Ana makine gerekli",
        invalidPort: "Bağlantı noktası 1 ile 65535 arasında olmalıdır",
        invalidConnection: "Geçersiz bağlantı",
        failedTitle: "Bağlantı başarısız oldu",
        failedToConnect: "{{endpoint}}'a bağlanamadık.",
        noAdditionalDetails: "{{detail}} (ek ayrıntı sağlanmadı)",
        timedOut:
          "Bağlantı zaman aşımına uğradı. Ana bilgisayarı/bağlantı noktasını ve ağınızı kontrol edin.",
        refused: "Bağlantı reddedildi. Sunucu bu adreste çalışıyor mu?",
        hostNotFound:
          "Ana makine bulunamadı. Ana bilgisayar adını kontrol edin ve tekrar deneyin.",
        hostUnreachable:
          "Ana bilgisayara ulaşılamıyor. Ağınızı ve güvenlik duvarınızı kontrol edin.",
        tlsError:
          "TLS hatası. Doğrudan bağlantılar SSL'yi yalnızca bir TLS sonlandırıcı arka plan programının önünde olduğunda kullanır.",
        unableToConnect:
          "Bağlantı kurulamıyor. Ana bilgisayarı/bağlantı noktasını ve arka plan programının erişilebilir olup olmadığını kontrol edin.",
        details: "Ayrıntılar: {{detail}}",
      },
      helper: "Amble sunucusunun adresini girin.",
    },
    remoteSsh: {
      title: "Uzak SSH",
      helper:
        "Uzak ana bilgisayarda çalışan bir Amble arka plan programına bağlanın.",
      fields: {
        target: "SSH ana bilgisayar",
        password: "Daemon şifresi",
        optional: "İsteğe bağlı",
      },
      passwordVisibility: {
        show: "Şifreyi göster",
        hide: "Şifreyi gizle",
      },
      actions: {
        cancel: "Vazgeç",
        connect: "Bağlamak",
        connecting: "Bağlanıyor...",
      },
      errors: {
        targetRequired: "SSH ana makine gerekli",
        invalidTarget: "Geçerli bir ssh:// ana bilgisayarı girin",
        failedToConnect: "SSH üzerinden bağlantı kurulamıyor. {{detail}}",
      },
    },
    link: {
      title: "Eşleştirme bağlantısını yapıştırın",
      helper: "Eşleştirme bağlantısını sunucunuzdan yapıştırın.",
      label: "Eşleştirme bağlantısı",
      errors: {
        required: "Eşleştirme bağlantısını yapıştırın (.../#offer=...)",
        missingOffer: "Bağlantı #offer=... içermelidir.",
        emptyOffer: "Teklif yükü boş",
        invalid: "Geçersiz eşleştirme bağlantısı",
        unableToPair: "Ana bilgisayar eşleştirilemiyor",
      },
      alert: {
        failedTitle: "Eşleştirme başarısız oldu",
      },
      actions: {
        cancel: "Vazgeç",
        pair: "Çift",
        pairing: "Eşleştiriliyor...",
      },
    },
    scan: {
      title: "Tara QR",
      webUnavailableTitle: "Web'de mevcut değil",
      webUnavailableBody:
        'QR tarama web yapısında desteklenmiyor. Bunun yerine "Bağlantıyı yapıştır"ı kullanın.',
      backToSettings: "Ayarlara Geri Dön",
      cameraPermissionTitle: "Kamera izni",
      cameraPermissionBody:
        "Sunucunuzdan eşleştirme QR kodunu taramak için kamera erişimine izin verin.",
      grantPermission: "İzin ver",
      pairing: "Eşleştiriliyor...",
      unableToPair: "Ana bilgisayar eşleştirilemiyor",
      errorTitle: "Hata",
      notAmbleCode: "Bu QR kodu bir Amble eşleştirme kodu değil.",
      invitationFailed:
        "Bu daveti kabul edemedim. Güncel olup olmadığını kontrol edin ve tekrar deneyin.",
    },
    device: {
      loadingOffer: "Eşleştirme teklifi yükleniyor...",
      failedToLoadOffer: "Eşleştirme teklifi yüklenemedi.",
      relayDisabled:
        "Röle etkin değil. Bir cihazı eşleştirmek için röleyi etkinleştirin.",
      enableTitle: "Geçiş etkinleştirilsin mi?",
      enableDescription:
        "Röle bu cihazın her yerden bağlanmasını sağlar. Eşleştirme trafiği uçtan uca şifrelenir.",
      relayDocs: "Röle nasıl çalışır?",
      relayDocsAccessibility: "Amble rölesinin nasıl çalıştığını okuyun",
      enableRelay: "Geçişi etkinleştir",
      enablingRelay: "Etkinleştiriliyor...",
      notNow: "Şimdi değil",
      directConnectionHint:
        "Aktarma olmadan doğrudan TCP, Tailscale veya başka bir VPN üzerinden bağlanın. Hiçbir QR kodu oluşturulmadı.",
      tailscaleDocs: "Tailscale kurulumu",
      tailscaleDocsAccessibility:
        "Tailscale üzerinden nasıl bağlanılacağını okuyun",
      updateRequired:
        "Amble Masaüstünden geçişi etkinleştirmek için ana bilgisayarı güncelleyin.",
      unavailable: "Eşleştirme teklifi kullanılamıyor.",
      hint: "Bu QR kodunu telefonunuzda Amble ile tarayın veya aşağıdaki bağlantıyı kopyalayın.",
      securityWarning:
        "Bu eşleştirme bağlantısını bir şifre gibi kullanın. Ona sahip olan herkes bu arka plan programına erişebilir.",
      qrUnavailable: "QR kodu mevcut değil.",
      qrAccessibility: "QR kodu eşleniyor",
      retry: "Yeniden Dene",
      copy: "Kopyala",
      copied: "Kopyalandı",
    },
  },
  realtimeVoice: {
    actions: {
      mute: "Gerçek zamanlı sesi kapat",
      unmute: "Gerçek zamanlı sesin sesini aç",
      stop: "Gerçek zamanlı sesi durdurun ve dönüşü kesin",
    },
  },
  rewind: {
    tooltip: "Bu mesaja geri sar",
    warning: "Bu işlem geri alınamaz",
    actions: {
      conversation: "Konuşmayı geri sar",
      files: "Dosyaları geri sar",
      both: "Konuşmayı ve dosyaları geri sar",
    },
    errors: {
      failed: "Temsilci geri alınamadı",
    },
    scopeWarning:
      "Yalnızca bu aracı tarafından kaydedilen düzenlemeler geri yüklenebilir. Komutlar ve diğer düzenlemeler kalabilir.",
    descriptions: {
      conversation: "Bu mesaja geri dönün. Mevcut dosyalar olduğu gibi kalır.",
      files:
        "İzlenen dosya düzenlemelerini bu noktaya geri yükleyin. Sohbet olduğu gibi kalır.",
      both: "Bu mesaja dönün ve izlenen dosya düzenlemelerini geri yükleyin.",
    },
    review: "Değişiklikleri inceleyin",
    reviewHint:
      "Neyi saklayacağınıza karar vermeden önce düzenlenen dosyaları görün",
  },
  diffViewer: {
    empty: "Görüntülenecek değişiklik yok",
  },
  serviceUrl: {
    title: "Bağlantıyı aç",
    message: "{{url}} açılsın mı?",
    inPaseo: "Amble içinde",
    externalBrowser: "Harici tarayıcı",
    dontAskAgain: "Bir daha sorma",
  },
  downloads: {
    requestTokenFailed: "İndirme jetonu isteğinde bulunulamadı.",
    hostUnavailable: "İndirme ana bilgisayarı kullanılamıyor.",
    cancelled: "İndirme iptal edildi.",
    failed: "Dosya indirilemedi.",
    httpFailed:
      "Bilgisayar dosyayı (HTTP {{status}}) gönderemedi. Tekrar İndirmeyi deneyin. (FILE_DOWNLOAD_HTTP_FAILED)",
    shareFile: "Dosyayı paylaş",
    shareFileNamed: "{{fileName}} paylaş",
    saveOrShare: "Kaydet veya paylaş",
    readyToShare: "Kaydetmeye veya paylaşmaya hazır",
    shareFailed:
      "Dosya paylaşılamadı. Tekrar deneyin veya tekrar indirin. (DOWNLOAD_SHARE_FAILED)",
    open: "Aç",
    showInFolder: "Klasörde göster",
    openFailed:
      "Kaydedilen dosya açılamadı. Tekrar deneyin veya klasöründe gösterin. (DOWNLOAD_OPEN_FAILED)",
    revealFailed:
      "Kaydedilen dosya gösterilemedi. Tekrar deneyin. (DOWNLOAD_REVEAL_FAILED)",
    relayWarningTitle: "Geçiş indirmeleri henüz ayarlanmadı",
    relayWarningMessage:
      "Doğrudan bu bilgisayara bağlanın ve ardından İndirmeyi tekrar deneyin. Hiçbir dosya indirilmedi.",
    directRequired:
      "Doğrudan bu bilgisayara bağlanın ve ardından İndirmeyi tekrar deneyin. Aktarma indirmeleri henüz kullanılamıyor. (FILE_DOWNLOAD_DIRECT_REQUIRED)",
    connectionChanged:
      "Bilgisayar bağlantısı değişti. Tekrar İndirmeyi deneyin. (FILE_DOWNLOAD_CONNECTION_CHANGED)",
    saveUnavailable:
      "Bu cihaz kaydetme veya paylaşma sayfasını açamıyor. (FILE_DOWNLOAD_SAVE_UNAVAILABLE)",
    browserStarted: "Tarayıcınıza gönderilen indirme",
  },
  menu: {
    backdrop: "Menü arka planı",
  },
  subagents: {
    parent: {
      backToParent: "Ebeveyne geri dön",
      backTo: "{{label}}'a geri dön",
      parentAgent: "Ana temsilci",
      openParent: "Ebeveyni aç",
      parent: "Ebeveyn",
    },
    title: "Alt temsilciler",
    pillLabelOne: "1 alt temsilci",
    pillLabelMany: "{{count}} alt aracı",
    pillLabelWorking: "{{count}} çalışıyor",
    pillLabelFailed: "{{count}} başarısız oldu",
    pillLabelNeedsInputOne: "1 girdiye ihtiyaç var",
    pillLabelNeedsInputMany: "{{count}} girişe ihtiyaç duyuyor",
    pillLabelReadyToReview: "{{count}} incelemeye hazır",
    detachAction: "{{label}}'ı ayır",
    detachTooltip: "Alt aracıyı ayır",
    archiveAction: "Arşivle {{label}}",
    archiveTooltip: "Arşiv alt aracısı",
    archiveFinishedAction: "Biten alt aracıları arşivle",
    archiveFinishedRetry: "Yeniden dene ({{failed}}/{{total}})",
    pillLabelWorkingOne: "1 alt temsilci çalışıyor",
    pillLabelCompactRunning: "{{count}} çalışıyor",
    pillLabelCompactDone: "{{count}} tamamlandı",
    rowStateRunning: "Çalışıyor",
    rowStateNeedsInput: "girdiye ihtiyaç var",
    rowStateReadyToReview: "incelemeye hazır",
    rowStateFailed: "başarısız",
    modelNotReported: "Model bildirilmedi",
    modelNotReportedExplanation: "Sağlayıcı bu dönüş için modeli bildirmedi.",
    rowModelAccessibility: "modeli {{model}}",
    parentSubagentAction: "Ana alt temsilciye geri dön",
    parentAgentAction: "Ebeveyn görüşmesine geri dön",
  },
  panels: {
    renderError: {
      title: "Bu panel gösterilemiyor",
    },
    draft: {
      newAgent: "Yeni Temsilci",
      creatingAgent: "Temsilci oluşturuluyor",
    },
    file: {
      filePanels: {
        pickerTitleExtension: ".{{extension}} dosyalarını şununla açın:",
        pickerTitleFilename: "{{filename}}'ı şununla açın:",
        dontAskAgain: "Bana bir daha sorma",
        use: "Kullan",
        openWith: "Şununla aç:",
        alwaysUseExtension: "Her zaman .{{extension}} için kullanın",
        alwaysUseFilename: "Her zaman {{filename}} için kullan",
        option: "{{title}} — {{owner}}",
        builtin: {
          owner: "Amble",
          markdown: "Markdown",
          html: "HTML",
          image: "Görüntü",
          source: "Kaynak",
          pdf: "PDF",
          office: "Ofis belgesi",
          apple: "Apple belgesi",
          spreadsheet: "E-tablo",
          ebook: "E-kitap",
          archive: "Arşivle",
        },
      },
      directoryMissing: "Çalışma alanı dizini bulunamadı.",
      loading: "Dosya yükleniyor...",
      noPreview: "Önizleme mevcut değil",
      binaryPreviewUnavailable: "İkili önizleme kullanılamıyor",
      tooLargeToDisplay: "Bu dosya görüntülenemeyecek kadar büyük",
      documentUnsupported: "{{type}} dosya bu cihazda gösterilemiyor",
      failedToLoad: "Dosya yüklenemedi",
      notFound: "Dosya bulunamadı",
      failedToLoadPreview: "Dosya önizlemesi yüklenemedi",
      editor: {
        preview: "Önizleme",
        source: "Kaynak",
        fileSize: "Dosya boyutu {{size}}",
        lines: "{{count}} satır",
        editorStatus: "Düzenleyici durumu {{status}}",
        unsavedChanges: "Kaydedilmemiş değişiklikler",
        saving: "Kaydediliyor...",
        saveFailed: "Kaydetme başarısız oldu",
        changedOnDisk: "Diskte değiştirildi",
        vimMode: "Vim modu {{mode}}",
        cursor: "Satır {{line}}, sütun {{column}}",
        deletedTitle: "Diskteki dosya silindi",
        preservedDescription: "Açık kopya korunur.",
        conflictDescription:
          "Yerel tampon korundu. Hangi sürümün tutulacağını seçin.",
        overwrite: "Üzerine yaz",
        reload: "Yeniden yükle",
        reloadTitle: "Diskten yeniden yüklensin mi?",
        reloadMessage: "Yerel değişiklikleriniz kaybolacak.",
        saved: "Kaydedildi",
        checkFailedTitle: "Diskteki dosya kontrol edilemedi",
        compareVersions: "Sürümleri karşılaştır",
        hideComparison: "Karşılaştırmayı gizle",
        versionOriginal: "Orijinal (son yüklenen)",
        versionOnComputer: "Bu bilgisayarda",
        versionYourDraft: "Kaydedilmemiş taslağınız",
      },
      videoLocalOnly:
        "Uzak bağlantılarda video oynatılamaz. Ana bilgisayarda açın veya LAN üzerinden bağlanın.",
      pdf: {
        download: "İndirmek",
        options: "Seçenekler",
        continuous: "Sürekli kaydırma",
        single: "Tek sayfa",
        print: "Yazdır",
        preparingPrint: "PDF yazdırmaya hazırlanıyor…",
        printFailed:
          "Bu PDF yazdırılamadı. İndirin ve bir PDF uygulamasında yazdırın.",
        zoom: "Yakınlaştır",
        title: "PDF okuyucu",
        previous: "Önceki sayfa",
        next: "Sonraki sayfa",
        page: "Sayfa",
        zoomIn: "Yakınlaştır",
        zoomOut: "Uzaklaştır",
        fit: "Genişliğe sığdır",
        failed:
          "Bu PDF görüntülenemedi. İndirip bir PDF uygulamasında açmayı deneyin.",
        password: "PDF şifresi",
        unlock: "PDF'yi aç",
        wrongPassword: "Yanlış şifre. Tekrar deneyin.",
        unavailable:
          "Bu bilgisayar PDF içeriğini göndermedi. Dosyayı indirin veya bu bilgisayara Amble güncelleyin.",
      },
      videoPlayerLabel: "{{filename}} için video oynatıcı",
    },
    files: {
      label: "Dosyalar",
      subtitle: "Çalışma alanı dosyaları",
      tooltip: "Çalışma alanı dosyalarına göz atın",
      chooseFile: "Bir dosya seçin",
    },
    pullRequest: {
      label: "Çekme isteği",
      subtitle: "İstek ayrıntılarını çekin",
      emptyTitle: "Henüz çekme isteği yok",
      emptyDescription:
        "Bu ödemenin ayrıntılarını burada görmek için bir çekme isteği oluşturun.",
    },
    diff: {
      changesLabel: "Değişiklikler",
      diffLabel: "Fark",
      changesSubtitle: "Çalışan ağaç farkı",
      commitSubtitle: "Farkı kaydet",
      uncommittedSubtitle: "Taahhüt edilmemiş değişiklikler",
      baseSubtitle: "{{baseRef}} ile karşılaştırıldığında",
      directoryMissing: "Çalışma alanı dizini bulunamadı.",
      empty: "Değişiklik yok",
      loadError: "Fark yüklenemedi",
      capabilityMissing:
        "Taahhüt farklarını görüntülemek için ana bilgisayarı güncelleyin.",
    },
    repository: {
      currentRepository: "Mevcut depo",
      repositoryViews: "Kod deposu görünümleri",
      fetchRemote: "{{remote}}'ı getir",
      openRepositoryIn: "Depoyu {{target}} içinde aç",
      openIn: "{{target}}'da aç",
      noLocalChanges: "Yerel değişiklik yok",
      selectChangedFile: "Değiştirilmiş bir dosyayı seçin",
      cleanWorktreeHint:
        "Bu çalışma ağacında kaydedilmemiş değişiklik yok. Bundan sonra ne yapacağınızı seçin.",
      reviewFilesHint:
        "Çalışmasını ve aşamalı değişikliklerini incelemek için soldan bir dosya seçin.",
      reviewBranch: "Bu şubeyi inceleyin",
      viewRepositoryFiles: "Deponuzdaki dosyaları görüntüleyin",
      openRepositoryOnGitHub: "GitHub adresindeki depo sayfasını açın",
      viewOnGitHub: "GitHub tarihinde görüntüle",
      gitToolsLabel: "Git araçlar",
      gitTools: {
        "500": "/500",
        desktopFilter: "Filtre",
        desktopFilterLabel: "Değiştirilen dosyaları filtrele",
        desktopFilesCount: "{{count}} dosyaları değiştirdi",
        desktopFilterEmpty: "Bu filtreyle eşleşen dosya yok.",
        desktopSummary: "Özet (gerekli)",
        desktopCommitOptions: "Kaydetme seçenekleri",
        desktopCommitBranch: "{{branch}}'a taahhüt et",
        desktopNoChanges: "Yerel değişiklik yok",
        metadataScanLimit:
          "Git meta verileri güvenli bir şekilde taranamayacak kadar büyük. Seçilen bilgisayarda, bu depoda `git maintenance run` komutunu çalıştırın (veya büyük takım verilerini .git klasöründen taşıyın), ardından yeniden deneyin.",
        maintenanceOptimize: "Depoyu optimize edin",
        maintenanceOrTerminal:
          "Veya bunu seçilen bilgisayardaki bir terminalde çalıştırın:",
        maintenanceCopyCommand: "Komutu kopyala",
        maintenanceReviewTitle: "Bu depo optimize edilsin mi?",
        maintenanceReviewBody:
          "Dallar, etiketler, saklamalar, geçmiş ve çalışma ağacı dosyaları silinmez. İstediğiniz zaman durdurabilirsiniz.",
        maintenanceConfirm: "Bakımı çalıştır",
        maintenanceNotNow: "Şimdi değil",
        maintenancePlanning: "Depo kontrol ediliyor…",
        maintenanceRunning: "Optimize ediliyor… adım {{current}} / {{total}}",
        maintenanceStop: "Durdur",
        maintenanceDone:
          "Optimize edildi. Girişler {{before}} → {{after}}. Yeniden yükleniyor…",
        maintenanceFailed:
          "Bakım bitmedi. Hiçbir şey silinmedi. Tekrar deneyin veya komutu bir terminalde çalıştırın.",
        maintenanceCancelled: "Bakım durduruldu. Hiçbir şey silinmedi.",
        maintenanceUnavailable:
          "Optimize etme bu depo veya bilgisayar için kullanılamıyor.",
        maintenancePruneNote:
          "git worktree prune, klasörü eksik olan bağlantılı çalışma ağaçlarının kaydını kaldırır. Hiçbir çalışma ağacı dosyası silinmez ve dallar kalır.",
        maintenancePruneCount:
          "Eksik klasöre sahip bağlantılı çalışma ağaçları: {{count}}. git worktree prune yalnızca kayıtlarını kaldırır; hiçbir çalışma ağacı dosyası silinmez ve dallar kalır.",
        maintenanceSkippedNote:
          "Bu depo için geçerli olmayan bir adım atlandı.",
        localProtectionProtectedReason:
          "Bu yerel şube korunmaktadır. Tam Erişimi olan birinden silmeden veya yeniden adlandırmadan önce korumasını incelemesini isteyin.",
        localProtectionUnknownReason:
          "Bu yerel şubenin, silme veya yeniden adlandırma öncesinde Tam Erişimi olan birinden açık ve korumasız bir karar alması gerekiyor.",
        localProtectionStale:
          "Yerel şube koruması değişti. Başka bir değişiklik yapmadan önce tekrar inceleyin.",
        localProtectionUnavailable:
          "Yerel şube koruması mevcut değil. Seçilen bilgisayarı ve projeyi doğrulayın, ardından tekrar inceleyin.",
        localProtectionOwner:
          "Yerel şube korumasını yalnızca Tam Erişime sahip kişiler yönetebilir.",
        localProtectionUnknownResult:
          "Koruma değişikliği sonucu bilinmiyor. Başka bir değişiklik yapmadan önce yerel korumayı inceleyin.",
        localProtectionBranchUnknownResult:
          "Şube değişikliği sonucu bilinmiyor. Başka bir değişiklik yapmadan önce yerel şubeleri yenileyin ve inceleyin.",
        localProtectionTitle: "Yerel şube koruması",
        localProtectionHelp:
          "Tam Erişim kararları bu projedeki yerel silme ve yeniden adlandırma işlemleri için geçerlidir. Uzaktan koruma ayrı olarak yönetilir.",
        localProtectionRef: "Tam yerel şube referansı",
        localProtectionInspect: "Yerel korumayı inceleyin",
        localProtectionRetry:
          "Başka bir değişiklik yapmadan önce yerel korumayı tekrar inceleyin.",
        localProtectionSave: "Yerel şube korumasını kaydet",
        localProtectionEffect:
          "{{project}} projesinde {{ref}}'ı {{status}} olarak işaretleyin. Korumalı veya bilinmeyen kararlar, bu adın yeniden adlandırılması da dahil olmak üzere yerel silme ve yeniden adlandırma işlemlerini engeller.",
        remoteCleanupTitle: "Birleştirilmiş uzak şube temizliği",
        remoteCleanupDelete: "Birleştirilmiş uzak şubeyi temizle",
        remoteCleanupHelp:
          "Aynı uzaktan kumandada bir şube ve bir baz seçin. Temizleme, açık bir korumasız karar ve şubenin bu tabana birleştirildiğini kanıtlayan yerel olarak mevcut taahhütler gerektirir.",
        remoteCleanupBase: "Tam uzak taban şube referansı",
        remoteCleanupExample: "Örneğin, referanslar/kafalar/ana",
        remoteCleanupInspect: "Birleştirilmiş uzak şubeyi inceleyin",
        remoteCleanupReview: "Uzak şube temizliğini inceleyin",
        remoteCleanupRetry:
          "Başka bir temizlikten önce dalı ve üssü tekrar inceleyin.",
        remoteCleanupEffect:
          "Korumasız politika {{revision}} kapsamında uzak {{remote}}, hedef {{destination}}'ten {{baseRef}} ({{baseOid}} ile birleştirilmiş {{ref}} ({{oid}}) öğesini silin. Temel şube, yerel şubeler ve dosyalar korunur.",
        remoteCleanupReady: "Bu şube seçilen uzak tabanla birleştirildi.",
        remoteCleanupNotMerged:
          "Bu dalın seçilen uzak tabanla birleştiği kanıtlanmadı.",
        remoteCleanupObjects:
          "Taahhüt nesneleri yerel olarak kullanılamaz. Mevcut Fetch iş akışı aracılığıyla gerekli taahhütleri aldıktan sonra tekrar inceleyin.",
        remoteCleanupBaseAbsent: "Uzak baz dalı mevcut değil.",
        remoteCleanupSameBase: "Aday şube kendi üssü olamaz.",
        remoteDeletionTitle: "Uzaktan şube silme",
        remoteDeletionDelete: "Uzak şubeyi sil",
        remoteDeletionHelp:
          "Yalnızca bu uzak hedefteki açıkça korunmayan bir dal silinebilir.",
        remoteDeletionInspect: "Uzak şube silme işlemini inceleyin",
        remoteDeletionReview: "Uzaktan şube silme işlemini inceleyin",
        remoteDeletionRetry:
          "Başka bir silme işleminden önce bu uzak şubeyi tekrar inceleyin.",
        remoteDeletionAbsent: "Uzak şube mevcut değil.",
        remoteDeletionEffect:
          "Korumasız politika {{revision}} kapsamında uzak {{remote}}, hedef {{destination}}'den {{ref}} ({{oid}})'ı silin. Bu yalnızca uzak dalı kaldırır. Yerel şubeler ve dosyalar korunur.",
        remoteTagProtectionTitle: "Uzaktan etiket koruması",
        remoteTagProtectionHelp:
          "Etiket kararları bu uzak hedef ve tam etiket referansı için geçerlidir. Şube kararları etiket yetkisi vermez.",
        remoteTagProtectionSave: "Uzak etiket korumasını kaydet",
        remoteTagProtectionRetry:
          "Başka bir koruma değişikliğinden önce bu uzak etiketi tekrar inceleyin.",
        remoteTagProtectionEffect:
          "Uzaktaki {{remote}}, hedef {{destination}} üzerindeki {{ref}} ({{oid}})'i {{status}} olarak işaretleyin. Bu, yalnızca bu hedef için etiket korumasını değiştirir ve uzak etiketi korur.",
        remoteTagDeletionTitle: "Uzaktan etiket silme",
        remoteTagDeletionDelete: "Uzak etiketi sil",
        remoteTagDeletionHelp:
          "Yalnızca bu uzak hedefteki açıkça korunmayan bir etiket silinebilir.",
        remoteTagDeletionInspect: "Uzaktan etiket silme işlemini inceleyin",
        remoteTagDeletionReview: "Uzaktan etiket silme işlemini inceleyin",
        remoteTagDeletionRetry:
          "Başka bir silme işleminden önce bu uzak etiketi tekrar inceleyin.",
        remoteTagDeletionAbsent: "Uzak etiket yok.",
        remoteTagDeletionEffect:
          "Korumasız politika {{revision}} kapsamında uzak {{remote}}, hedef {{destination}}'den {{ref}} ({{oid}})'ı silin. Bu yalnızca seçilen uzak etiketi kaldırır. Yerel etiketler ve dosyalar korunur.",
        remoteTagDeletionAcknowledge:
          "Bunun seçilen uzak etiketi sildiğini anlıyorum.",
        remoteProtectionTitle: "Uzaktan şube koruması",
        remoteProtectionHelp:
          "Kararlar bu uzak hedef ve tam şube referansı için geçerlidir. Yerel şube kararları uzaktan yetki vermez.",
        remoteProtectionRef: "Tam uzak şube referansı",
        remoteProtectionExample: "Örneğin, referanslar/başlıklar/konu",
        remoteProtectionDecision: "Koruma kararı",
        remoteProtectionUnknown: "Bilinmeyen koruma",
        remoteProtectionProtected: "Korumalı",
        remoteProtectionUnprotected: "Korumasız",
        remoteProtectionObserved: "Gözlemlenen koruma: {{status}}",
        remoteProtectionInspect: "Uzaktan korumayı inceleyin",
        remoteProtectionReview: "Koruma değişikliğini inceleyin",
        remoteProtectionRetry:
          "Başka bir koruma değişikliği yapmadan önce bu uzaktan kumandayı tekrar inceleyin.",
        remoteProtectionSave: "Uzaktan korumayı kaydet",
        remoteProtectionEffect:
          "Uzaktaki {{remote}}, hedef {{destination}} üzerindeki {{ref}} ({{oid}})'i {{status}} olarak işaretleyin. Bu, yalnızca bu hedefin korumasını değiştirir ve uzak şubeyi korur.",
        tagPublishTitle: "Etiketi yayınla",
        tagPublishHelp:
          "Yayını incelemeden önce seçilen uzaktan kumandayı inceleyin. Mevcut uzak etiketler korunur.",
        tagPublishRemote: "Uzak ad",
        tagPublishRef: "Tam etiket referansı",
        tagPublishExample: "Örneğin, refs/etiketler/v1.0.0",
        tagPublishInspect: "Uzak etiketi inceleyin",
        tagPublishReview: "Yayını inceleyin",
        tagPublishScope: "Uzaktan etiket yayınlama",
        tagPublishRetry:
          "Başka bir yayınlama denemesinden önce tekrar inceleyin.",
        tagPublishEffect:
          "{{ref}} ({{oid}}) öğesini uzak {{remote}} cihazına yayınlayın. Bu, uzaktan kumandayla iletişim kurar ve orada bu etiketi oluşturur.",
        readHistory: "Geçmişi oku",
        showBlame: "Suçu göster",
        compareChanges: "Değişiklikleri karşılaştır",
        baseReference: "Temel referans",
        headReference: "Kafa referansı",
        optionalReference: "Referans (isteğe bağlı)",
        filePath: "Dosya yolu",
        optionalFilePath: "Dosya yolu (isteğe bağlı)",
        firstLine: "İlk satır",
        lineCountBound: "Satır sayısı (200'e kadar)",
        followFileRenames: "Dosya yeniden adlarını takip edin",
        followRenames: "Yeniden adlandırmaları takip edin",
        followingRenames: "Yeniden adlandırmaların ardından",
        renamesNotFollowed: "Yeniden adlar takip edilmiyor",
        compareReadOnlyExplanation:
          "Ortak atadan Başa olan değişiklikleri karşılaştırın. Bu, şubenizi veya dosyalarınızı değiştirmeden depoyu okur.",
        readConnectRequired:
          "Depo ayrıntılarını okumak için bu çalışma alanına erişimi olan destekleyici bir bilgisayara bağlanın.",
        readOffline:
          "Çevrimdışı. Daha önce yüklenen depo ayrıntıları gösteriliyor.",
        readDenied: "Bu depo ayrıntıları erişiminizde mevcut değil.",
        readUnsupported: "Bu bilgisayar bu depo ayrıntılarını desteklemiyor.",
        readFailed: "Depo ayrıntıları yüklenemedi.",
        readLoading: "Depo ayrıntıları yükleniyor…",
        rootComparison: "Boş bir ağaçla karşılaştırıldığında",
        firstParentComparison:
          "Ebeveyn 1 (birinci ebeveyn) ile karşılaştırıldığında",
        selectedParentComparison: "Üst öğe {{parent}} ile karşılaştırıldığında",
        compareParent: "Ebeveynle karşılaştır",
        chooseParent: "Ebeveyn seç",
        binary: "İkili",
        historyOfFile: "Bu dosyanın geçmişi",
        blameAtCommit: "Bu taahhütte suçla",
        noCommitComparisonChanges: "Bu karşılaştırmada dosya değişikliği yok.",
        backToBranches: "‹ Şubeler",
        mergeBaseComparison:
          "Birleştirme tabanından bu yana {{head}} yapılan değişiklikler {{base}}",
        showingChangedFiles: "{{count}} değiştirilmiş dosya gösteriliyor",
        noComparisonChanges:
          "Bu karşılaştırma için herhangi bir değişiklik döndürülmedi.",
        continueOlderResults: "Daha eski sonuçlara devam et",
        loadMore: "Daha fazlasını yükle",
        noMoreResults: "Başka sonuç döndürülmedi.",
        retainedWindowFull:
          "Bu tutulan pencere dolu. Açıkça sonraki sonuçlara geçin; seçtiğiniz çalışma seçili kalır.",
        perPathComparison:
          "Yol başına karşılaştırma; birleşik yeniden adlandırma yaması gösterilmemiştir.",
        structuredDiffUnavailable:
          "Bu dosyanın yapılandırılmış farkı bu bilgisayarda kullanılamıyor.",
        backToCommit: "Taahhüde geri dön",
        backToBlame: "Suçlamaya geri dön",
        blameProvenance: "Suçlama · {{path}} @ {{oid}}",
        noLinesInRange: "Bu aralıkta satır yok.",
        previousLines: "Önceki satırlar",
        loadNextLines: "Sonraki satırları yükle",
        searchLoadedCommits: "Yüklenen taahhütleri ara",
        searchHistory: "Arama geçmişi",
        clearSearch: "Aramayı temizle",
        showingLoadedCommits:
          "{{count}} taahhütleri gösteriliyor. Arama yalnızca yüklenen taahhütleri kapsar.",
        noMatchingLoadedCommits: "Eşleşen yüklü taahhüt yok.",
        continueOlderCommits: "Daha eski taahhütlere devam et",
        nativeDetailsUpdateRequired:
          "Bu bilgisayarın yerel işleme ayrıntılarını göstermesi için bir güncelleme yapılması gerekiyor.",
        compareWithCurrentBranch: "Mevcut şubeyle karşılaştırın…",
        followNeedsPath:
          "Yeniden adlandırma işlemlerini yapmadan önce bir dosya yolu seçin.",
        invalidBlameRange:
          "Bir yol ve en fazla 200 satırlık bir tam sayı satır aralığı girin.",
        invalidCompareRefs: "İki geçerli Git referans girin.",
        invalidHistoryRefPath:
          "Geçerli bir Git referansı ve depoya bağlı yol girin.",
        continueHistoryWindow: "Bir sonraki saklanan geçmiş penceresine geçin.",
        continueComparisonWindow:
          "Bir sonraki tutulan karşılaştırma penceresine geçin.",
        selectLines: "Hatları seç",
        lineSelectionLimit:
          "İşlem başına en fazla 1.000 değiştirilmiş satır seçin.",
        selectedPatchTooLarge:
          "Bu seçim uygulanamayacak kadar büyük. Daha az sayıda değiştirilmiş satır seçin.",
        finishSelecting: "Seçimi bitir",
        selectChangedLine: "{{kind}} satırını seçin {{line}}",
        stageSelectedLines: "Seçilen satırları aşamalandır",
        unstageSelectedLines: "Seçili satırların aşamasını kaldır",
        discardFile: "Dosyayı sil…",
        discardSelectedLinesLabel: "Seçilen satırları sil…",
        discardSelectedLines: "Seçili satırları sil",
        discardWorkingFileChanges: "Çalışma dosyası değişikliklerini at",
        deleteUntrackedFile: "İzlenmeyen dosyayı sil",
        permanentDeleteUntrackedFile:
          "İzlenmeyen dosyayı {{path}} kalıcı olarak silin. Git kurtarılacak kayıtlı bir sürüme sahip değil. Hiçbir dizin yinelemeli olarak kaldırılmaz.",
        restoreWorkingFromIndex:
          "{{path}} öğesini geçerli dizinden geri yükleyin. Aşamalı değişiklikler bozulmadan kalır; Bu dosyadaki kaydedilmemiş çalışma düzenlemeleri kaybolacak.",
        untrackedDeleteAcknowledgement:
          "Bu izlenmeyen dosyanın kalıcı olarak silineceğini ve Git adresinden kurtarılamayacağını anlıyorum.",
        untrackedLinesAcknowledgement:
          "Bu izlenmeyen dosyadaki seçilen metnin kalıcı olarak kaldırılacağını ve Git dosyasından kurtarılamayacağını anlıyorum.",
        discardSelectedLinesMessage:
          "Dosya: {{path}}. Seçilen satırlar: {{count}}. Bu çalışma değişikliklerini atın. Seçilmemiş çalışma metni ve aşamalı değişiklikler bozulmadan kalır. Bu işlem burada geri alınamaz.",
        selectedLinesCount: "Seçilen satırlar: {{count}}",
        selectChangedLinesHint:
          "Bir eylem seçmek için değiştirilen satırları seçin. Bağlam satırları salt okunurdur.",
        clearLineSelection: "Seçimi temizle",
        conflictDiscardUnavailable:
          "Çakışan dosyalar için sil seçeneği kullanılamaz.",
        lineSelectionUnavailable:
          "Bu fark için hat seçimi mevcut değildir. Desteklenen dosyayı veya parça eylemlerini kullanın.",
        nativeOperationUnsupported:
          "Bu bilgisayarın Amble bu Git işlemini desteklemiyor. Güncelleyin ve yenileyin.",
        staleDiffRecovery:
          "Bu fark değişti. Satırları tekrar seçmeden önce yenileyin ve inceleyin.",
        invalidLineRecovery:
          "Seçilen çizgiler artık bu farkla eşleşmiyor. Yenileyin ve tekrar seçin.",
        unsupportedLineRecovery:
          "Bu fark için hat işlemleri kullanılamaz. Desteklenen dosya düzeyinde bir eylem kullanın.",
        unmergedPathRecovery:
          "Çakışan dosyalar için satır seçimi ve atma kullanılamaz. Sorunu çözmek için dosyayı açın.",
        destructiveConfirmationRequired:
          "Yeniden denemeden önce bu yıkıcı işlemi gözden geçirin ve onaylayın.",
        branchActionsAccessibility: "Şube {{name}} için işlemler",
        stashActionsAccessibility: "Saklama işlemleri {{index}}",
        remoteActionsAccessibility: "Uzak {{name}} için eylemler",
        operationMerge: "Birleştir",
        operationRebase: "Yeniden temellendir",
        operationCherryPick: "Kiraz toplama",
        operationRevert: "Geri al",
        networkOwnerRequired:
          "Yalnızca Tam Erişime sahip kişiler uzaktan kumandaları yönetebilir veya yerel Git araçlarla getirebilir.",
        accessDenied:
          "Bu depoya erişim reddedildi. Seçilen bilgisayarın proje erişimini kontrol edin.",
        repositoryChangedRetry:
          "Depo değişti. Yeniden denemeden önce yenileyin ve mevcut durumu gözden geçirin.",
        repositoryReadChanged:
          "Okuma sırasında depo değişti. Tutarlı bir anlık görüntü yüklemek için yenileyin.",
        workspaceChangedRetry:
          "Bu çalışma alanı değişti. Yeniden denemeden önce seçilen çalışma alanını yenileyin ve doğrulayın.",
        cleanTreeRequired:
          "Bu işleme başlamadan önce tamamlanmamış değişiklikleri kaydedin veya saklayın.",
        unresolvedConflictsRecovery:
          "Devam etmeden önce her anlaşmazlığı çözün ve hazırlayın.",
        continueRequired:
          "Sıradan bir taahhüt oluşturmak yerine mevcut Git işlemi için Devam'ı kullanın.",
        repositoryOutputLimit:
          "Depo çıktısı bu görünüm için çok büyük. Daha küçük bir dosya seçimi veya mevcut Değişiklikler görünümünü kullanın.",
        noMatchingOperation:
          "Git işlemi değişti veya zaten bitti. Devam etmeden önce yenileyin.",
        repositoryRootRequired:
          "Bu çalışma alanı, yerel Git araçları çalıştırmak için onaylanmış depo kökünü kullanmalıdır.",
        hostUpdateRequired:
          "Bu bilgisayarın Amble yerel Git araçlarını kullanabilmesi için bir güncellemeye ihtiyacı var.",
        mainlineRequired:
          "Bu birleştirme işlemini yeniden yürütmeden önce bir ana hat üst öğesi seçin.",
        invalidMainline:
          "Bu birleştirme taahhüdünün gerçek ebeveynlerinden birini seçin.",
        fileAccessDenied:
          "Bu dosya, bu projenin mevcut erişimiyle görüntülenemez veya düzenlenemez. Başka bir dosya seçin veya bilgisayarın proje erişimini kontrol edin.",
        commitStagedFiles: "{{count}} aşamalı dosyayı gönder",
        discardFilesAndReset:
          "Değiştirilen {{count}} dosyayı atın ve sıfırlayın",
        amendCommitWarning:
          "Değişiklik, {{sha}} “{{subject}}” yerine geçer. Zaten itilmişse, başkaları da buna sahip olabilir ve sizin zorla itmeniz gerekecektir, bu burada mevcut değildir.",
        replaceCommitConfirmation:
          "{{sha}}'ı hazırlanmış içerikle ve bu mesajla değiştirin. Zaten paylaşılmışsa, diğer kişiler hâlâ önceki taahhüde sahip olabilir.",
        operationInProgress: "{{operation}} devam ediyor",
        operationConflictCount: "{{operation}} · {{count}} çakışmalar",
        continueOperation: "Devam et {{operation}}",
        abortOperation: "{{operation}} işlemini iptal et",
        stagedFilesCount: "Aşamalı ({{count}})",
        workingFilesCount: "Değişiklikler ({{count}})",
        conflictFilesCount: "Çatışmalar ({{count}})",
        remoteBranchesCount: "Uzak dallar ({{count}})",
        uncommittedChangesCount:
          "Taahhüt edilmemiş {{count}} değişikliğiniz var.",
        applyStashConfirmation:
          "Stash@{ {{index}} } uygulayın ve başarılı bir uygulamadan sonra girişini kaldırın. Çatışmaların sizin katkınıza ihtiyacı olabilir.",
        removeStashConfirmation:
          "Zulayı kaldır@{ {{index}} } ({{subject}}). Kaydedilen düzenlemeler kalıcı olarak kaybolabilir.",
        optional: "(isteğe bağlı)",
        inProgress: "Sürüyor",
        aRepositoryOperationIsRunning: "Bir depo işlemi yürütülüyor.",
        abort: "İptal et",
        acknowledgeDestructiveOperation: "Yıkıcı işlemi onaylayın",
        addDescription: "Açıklama ekle",
        addRemote: "Uzaktan kumanda ekle",
        added: "Eklendi",
        amendLastCommit: "Son işlemi değiştir",
        amendingReplaces: "Değişiklik yerine geçer",
        annotation: "Dipnot",
        apply: "Uygula",
        applyThisCommitAsANewCommit:
          "Bu taahhüdü mevcut dalda yeni bir taahhüt olarak uygulayın. Çatışmaların sizin katkınıza ihtiyacı olabilir.",
        branches: "Şubeler",
        cancel: "Vazgeç",
        cancelTheCurrentGitOperationAndRestore:
          "Mevcut Git işlemini iptal edin ve başlangıç ​​durumuna geri dönün. İşlem sırasında yapılan kaydedilmemiş düzenlemeler kaybolabilir.",
        changed: "Değiştirildi",
        changes: "Değişiklikler",
        changes2: "Değişiklikler (",
        cherryPickCommit: "Kiraz toplama taahhüdü",
        cherryPick: "Kiraz toplama…",
        commitSha: "SHA'yı taahhüt et",
        commitActions: "Eylemleri taahhüt et",
        commitOrBranch: "Taahhüt veya şube",
        conflict: "Anlaşmazlık",
        conflicts: "Çatışmalar (",
        conflictsNeedYourInputResolveTheFiles:
          "Çatışmaların sizin katkınıza ihtiyacı var. Dosyaları çözümleyin, hazırlayın, ardından devam edin veya iptal edin.",
        connectAndRefreshTheRepositoryBeforeContinuing:
          "Devam etmeden önce depoyu bağlayın ve yenileyin.",
        connectToAComputerThatSupportsNative:
          "Yerel Git araçları destekleyen bir bilgisayara bağlanın.",
        connectToLoadRepositoryData: "Depo verilerini yüklemek için bağlanın.",
        continue: "Devam",
        copied: "Kopyalandı",
        createABranchAtThisReflogCommit:
          "Geçerli dalı veya çalışma dosyalarını sıfırlamadan bu reflog kaydında bir dal oluşturun.",
        createANewCommitThatReversesThe:
          "Seçilen işlemi tersine çeviren yeni bir işlem oluşturun. Ana hat gerektiren birleştirme taahhütleri burada desteklenmez.",
        createBranch: "Şube oluştur",
        createBranchFromHere: "Buradan şube oluştur…",
        createBranchHere: "Burada şube oluştur…",
        createRecoveryBranch: "Kurtarma şubesi oluştur",
        createTag: "Etiket oluştur",
        createTagHere: "Burada etiket oluşturun…",
        current: "Akım ·",
        deleteBranch: "Şubeyi sil",
        deleteTag: "Etiketi sil",
        deleteTheLocalBranchReferenceCommitsMay:
          "Yerel şube referansını silin. Taahhütlere ulaşılamaz hale gelebilir. Geçerli dal ve çalışma ağacı tarafından kullanılan dallar silinemez.",
        deleted: "Silindi",
        delete: "Sil…",
        description: "Açıklama",
        downloadRemoteHistoryWithoutMergingLeaveRemote:
          "Uzak geçmişi birleştirmeden indirin. Ana bilgisayarın varsayılan uzaktan kumandasını kullanmak için Remote'u boş bırakın. Prune, eski uzaktan izleme referanslarını kaldırır.",
        dropStash: "Zulayı bırak",
        drop: "Düşürmek…",
        editUrl: "Düzenle URL…",
        enterACommitSummary: "Bir taahhüt özeti girin.",
        enterValidValuesForEachRequiredField:
          "Gerekli her alan için geçerli değerleri girin. İsimler ve referanslar boşluk veya Git özel karakter içeremez; uzak URL'lar kimlik bilgisi gerektirmeyen HTTPS veya SSH kullanmalıdır.",
        fetch: "Gidip getirmek",
        fetchRemote: "Uzaktan kumandayı getir",
        fetch2: "Gidip getirmek:",
        fetch3: "Gidip getirmek…",
        findACommitYouLostAndPut:
          "Kaybettiğiniz bir taahhüt bulun ve üzerine bir dal koyun. Bu, mevcut şubenizi veya dosyalarınızı değiştirmez. Ana bilgisayar 100'e kadar yerel yeniden günlük girişi döndürür.",
        finishOrAbortTheCurrentGitOperation:
          "Önce mevcut Git işlemini bitirin veya iptal edin.",
        forceDeleteUnmergedBranch: "Birleştirilmemiş şubeyi silmeye zorla",
        gitToolsDiffFailedThisDiffCould:
          "GIT_TOOLS_DIFF_FAILED: Bu fark yüklenemedi. Dosyayı yenileyin ve tekrar seçin.",
        gitToolsOperationFailedTheOperationFailed:
          "GIT_TOOLS_OPERATION_FAILED: İşlem başarısız oldu veya sonucu bilinmiyor. Yeniden denemeden önce depoyu yenileyin ve inceleyin.",
        gitToolsReadFailedRepositoryDataCould:
          "GIT_TOOLS_READ_FAILED: Depo verileri yenilenemedi. Bağlandığınızda yeniden deneyin.",
        gitActionsCommitStagesEverythingAndWrites:
          "Git eylemler ▸ Commit her şeyi aşamalandırır ve sizin için bir mesaj yazar.",
        stagingFiles: "{{count}} dosya hazırlanıyor…",
        unstagingFiles: "{{count}} dosyanın aşamaları kaldırılıyor…",
        filesStaged: "Aşamalı {{count}} dosyalar.",
        filesUnstaged: "Düzenlenmemiş {{count}} dosyalar.",
        partialFilesProcessed:
          "{{total}} dosyadan yalnızca {{completed}} tanesi işlendi. Yeniden denemeden önce dizini yenileyin ve inceleyin.",
        refreshBeforeCommit: "İşlemden önce depo verilerini yenileyin.",
        mainlineParent: "Ana hat üst öğesi (yalnızca birleştirme işlemleri)",
        mergeRevertCaution:
          "Seçilen işlemi tersine çeviren yeni bir işlem oluşturun. Birleştirme taahhüdü için geçmişi kalması gereken üst öğeyi seçin.",
        branchInOtherWorktree:
          "Bu dal başka bir çalışma ağacında kullanıma alındı.",
        gitTools: "Git araçlar",
        gitToolsView: "Git araç görünümü",
        httpsOrSshUrl: "HTTPS veya SSH URL",
        hideDescription: "Açıklamayı gizle",
        hunkStagingIsNotAvailableForThis:
          "Bu dosya için iri parça hazırlama mevcut değil; Stage dosyasını veya Unstage dosyasını kullanın.",
        iUnderstandTheRebaseAndEditsMade:
          "Yeniden düzenleme ve bu sırada yapılan düzenlemelerin iptal edileceğini anlıyorum",
        iUnderstandTrackedEditsWillBeOverwritten:
          "İzlenen düzenlemelerin üzerine yazılacağını ve yeniden günlükten kurtarılamayacağını anlıyorum",
        iUnderstandUnmergedCommitsMayBecomeUnreachable:
          "Birleştirilmemiş taahhütlerin ulaşılamaz hale gelebileceğini anlıyorum",
        includeUntrackedFiles: "İzlenmeyen dosyaları dahil et",
        loadingChanges: "Değişiklikler yükleniyor…",
        loadingDiff: "Fark yükleniyor…",
        local: "Yerel",
        markResolved: "Çözüldü olarak işaretle",
        mergeIntoCurrentBranch: "Mevcut şubeyle birleştir",
        mergeIntoCurrentBranch2: "Mevcut şubeyle birleştir…",
        messageOnlyNoStagedChangesIncluded:
          "Yalnızca mesaj; aşamalı değişiklik dahil değildir.",
        modified: "Değiştirildi",
        more: "Daha Fazla",
        name: "Ad",
        newBranch: "Yeni şube",
        newName: "Yeni isim",
        newTag: "Yeni etiket",
        noChangesOnThisSideOfThe: "Dosyanın bu tarafında değişiklik yok.",
        noLocalBranches: "Yerel şube yok.",
        noReflogEntries: "Reflog girişi yok.",
        noRemotesConfigured: "Hiçbir uzaktan kumanda yapılandırılmadı.",
        noStashesStashSavesUncommittedWorkSo:
          "Saklama yok. Stash, taahhüt edilmemiş çalışmaları kaydeder, böylece görevleri değiştirebilirsiniz.",
        noTags: "Etiket yok.",
        noUncommittedChanges: "Taahhüt edilmemiş değişiklik yok.",
        offline: "Çevrimdışı.",
        openToResolve: "Çözüme açık",
        operationCompleted: "Operasyon tamamlandı.",
        popStash: "Pop zulası",
        pop: "Pop…",
        pruneStaleRemoteBranches: "Bayat uzak dalları budayın",
        push: "İtmek:",
        rebaseCurrentBranch: "Mevcut dalı yeniden temellendir",
        rebaseCurrentBranchOntoThis:
          "Mevcut şubeyi bunun üzerine yeniden temellendirin…",
        recoverCommit: "Taahhüdü kurtar",
        recovery: "İyileşmek",
        recoveryBranch: "Kurtarma şubesi",
        refresh: "Yenile",
        refreshingRepositoryData: "Depo verileri yenileniyor…",
        remote: "Uzak",
        remoteBranches: "Uzak şubeler (",
        remotes: "Uzaktan kumandalar",
        removeRemote: "Uzaktan kumandayı kaldır",
        removeThisLocalTagRemoteTagsAre:
          "Bu yerel etiketi kaldırın. Uzak etiketler değişmedi.",
        removeThisRemoteConfigurationAndItsRemote:
          "Bu uzaktan yapılandırmayı ve uzaktan izleme referanslarını kaldırın. Uzak depo değişmedi.",
        remove: "Kaldırmak…",
        renameBranch: "Şubeyi yeniden adlandır",
        renamed: "Yeniden adlandırıldı",
        rename: "Yeniden Adlandır…",
        replayTheCurrentBranchOntoThisReference:
          "Geçerli dalı bu referansa göre yeniden oynatın. Taahhüt kimlikleri değişir. Paylaşılan çalışmayı yeniden yazmadan önce koordinasyon sağlayın.",
        repositoryDataCouldNotBeLoadedLast:
          "Depo verileri yüklenemedi. Son yüklenen veriler eski olabilir.",
        repositoryOperationsAreUnavailable: "Depo işlemleri kullanılamıyor.",
        resetBranch: "Şubeyi sıfırla",
        resetCurrentBranch: "Mevcut şubeyi sıfırla",
        resetCurrentBranchToHere: "Mevcut şubeyi buraya sıfırla…",
        resetMode: "Modu sıfırla",
        resolveAndStageAllConflictsBeforeCommitting:
          "Taahhüt etmeden önce tüm çatışmaları çözün ve aşamalandırın.",
        resolveFilesAndStageEveryResolutionBefore:
          "Devam etmeden önce dosyaları çözümleyin ve her çözünürlüğü aşamalandırın.",
        retry: "Yeniden Dene",
        revertCommit: "Taahhüdü geri al",
        revert: "Geri al…",
        saveUrl: "Kaydet URL",
        saveStash: "Zulayı kaydet",
        saveTrackedStagedAndWorkingChangesAnd:
          "İzlenen aşamalı ve çalışan değişiklikleri kaydedin ve bunları bu ödemeden kaldırın. İzlenmeyenleri dahil et seçili olmadığı sürece izlenmeyen dosyalar kalır.",
        selectAFileToReviewItsWorking:
          "Çalışan veya aşamalı değişikliklerini gözden geçirmek için bir dosya seçin.",
        selectView: "Görünümü seç",
        showingLastLoadedRepositoryData:
          "Son yüklenen depo verileri gösteriliyor.",
        softMovesHeadAndKeepsStagedAnd:
          "Soft, HEAD'i hareket ettirir ve aşamalı ve çalışan düzenlemeleri korur. Karışık ayrıca düzenlemeleri de kaldırır. Sabit, izlenen aşamalı ve çalışan dosyaların yerini alır; bu düzenlemeler kalıcı olarak kaybolabilir.",
        someFilesMayHaveChangedRefreshAnd:
          "Bazı dosyalar değişmiş olabilir. Yeniden denemeden önce dizini yenileyin ve inceleyin.",
        stage: "Sahne",
        stageAll: "Tümünü sahnele",
        stageAtLeastOneFileBeforeCommitting:
          "İşlemden önce en az bir dosyayı hazırlayın.",
        stageFile: "Aşama dosyası",
        stageHunk: "Sahne iri parça",
        staged: "Aşamalı",
        staged2: "Aşamalı (",
        startFrom: "Şundan başla:",
        stashChanges: "Saklama değişiklikleri",
        stashes: "Zulalar",
        summary: "Özet",
        tags: "Etiketler",
        tagsAreLocalToThisComputerS:
          "Etiketler bu bilgisayarın deposunda yereldir; Etiketleri itmek burada mevcut değildir.",
        theCommitMessageIsTooLongOr:
          "Taahhüt mesajı çok uzun veya boş karakterler içeriyor.",
        theCurrentBranchCannotBeDeleted: "Geçerli dal silinemez.",
        theCurrentBranchReceivesTheSelectedHistory:
          "Geçerli şube seçilen geçmişi alır. Önce tamamlanmamış değişiklikleri kaydedin veya saklayın. Çatışmaların sizin katkınıza ihtiyacı olabilir.",
        theSummaryMustBeOneLineWithout:
          "Özet, boş karakterler içermeyen bir satır olmalıdır.",
        thereIsNoCommitToAmend: "Değiştirme taahhüdü yok.",
        thisComputerSAmbleNeedsAnUpdate:
          "Bu bilgisayarın Amble yerel Git araçlarını kullanabilmesi için bir güncellemeye ihtiyacı var. Geçmiş, Çalışma Ağaçları ve Çekme isteği kullanılabilir durumda kalır.",
        typeChanged: "Tür değiştirildi",
        unresolvedConflicts: "Çözülmemiş çatışmalar",
        unstage: "Sahneyi kaldır",
        unstageAll: "Tümünü sahneden kaldır",
        unstageFile: "Dosyanın aşamasını kaldır",
        unstageHunk: "sahneye çıkma iri parça",
        untracked: "Takip edilmiyor",
        updateRemoteUrl: "Uzaktan güncelleme URL",
        working: "Çalışıyor",
        youHave: "Var",
        conflicts2: "çatışmalar",
        stash: "saklamak@",
        uncommittedChanges: "taahhüt edilmemiş değişiklikler.",
        ifAlreadyPushedOthersMayHaveIt:
          "Zaten itilmişse, başkaları buna sahip olabilir ve sizin zorla itmeniz gerekecektir, bu burada mevcut değildir.",
        allFiles: "‹ Tüm dosyalar",
        replayAbortReplay: "Tekrar oynatmayı iptal et…",
        replayAnEmptyCommitNeedsYourChoice:
          "Boş bir işlemin sizin seçiminize ihtiyacı var",
        replayApplyTheReviewedVersionToPathThrough:
          "İncelenen sürümü dosya sahibi aracılığıyla {{path}}'a uygulayın. Bulunmayan taraf dosyayı siler. Bu, işlemi aşamaz veya devam ettirmez.",
        replayBinaryVersion: "İkili versiyon",
        replayBinaryVersionsCannotBeAppliedByThis:
          "İkili sürümler bu görünüm tarafından uygulanamaz.",
        replayChooseTheUpstreamBoundaryBeforeReviewingCommits:
          "Taahhütleri incelemeden önce yukarı akış sınırını seçin.",
        replayCommitChanges: "Değişiklikleri kaydet",
        replayCommitChanges2: "Değişiklikleri uygula…",
        replayCommitReplayEdits: "Tekrar düzenlemelerini kaydet",
        replayConflictVersion: "Çatışma sürümü",
        replayDiscardSavedPlan: "Kaydedilen planı sil…",
        replayDrop: "Düşürmek",
        replayEdit: "Düzenle",
        replayEmptyTextVersion: "Boş metin sürümü",
        replayEnterANonblankSingleLineSummaryOf:
          "En fazla 500 karakterden oluşan, boş olmayan, tek satırlık bir özet ve en fazla 20.000 karakterden oluşan bir gövde girin.",
        replayEnterValidGitReferencesBeforeReviewingCommits:
          "Taahhütleri incelemeden önce geçerli Git referansları girin.",
        replayEveryPreviewedCommitMustAppearExactlyOnce:
          "Önizlenen her yürütme, bırakılan yürütmeler de dahil olmak üzere tam olarak bir kez görünmelidir.",
        replayFixup: "Düzeltme",
        replayInspectState: "Durumu denetle",
        replayInspectTheReplayStateBeforeChoosingThis:
          "Bu eylemi seçmeden önce tekrar oynatma durumunu inceleyin.",
        replayInspectTheReplayStateToObtainFresh:
          "Yeni çalışma korumaları elde etmek için tekrar durumunu inceleyin.",
        replayKeepEmptyCommit: "Boş taahhütte bulunun…",
        replayMoveDown: "Aşağı taşı",
        replayMoveUp: "Yukarı taşı",
        replayNoReplayInProgress: "Tekrar oynatma işlemi yok",
        replayNothingResumesUntilYouChooseInspectThe:
          "Siz seçim yapana kadar hiçbir şey devam etmez. Devam etmeden önce mevcut durumu inceleyin.",
        replayOnlyTheCurrentIndexIsCommittedThis:
          "Yalnızca geçerli dizin taahhüt edilir. Bu, başka değişikliklere yol açmaz.",
        replayOntoReferenceOptional: "Referans üzerine (isteğe bağlı)",
        replayPausedToEditACommit: "Bir işlemi düzenlemek için duraklatıldı",
        replayPick: "Seçmek",
        replayPlanSavedNotStarted: "Plan kaydedildi, başlatılmadı",
        replayReadyToContinue: "Devam etmeye hazır",
        replayReplayAbort: "Tekrar oynatmayı iptal et",
        replayReplayAction: "Tekrar oynatma eylemi",
        replayReplayDiscard: "Tekrar oynatmayı iptal et",
        replayReplayKeepEmpty: "Boş tutmayı tekrar oynat",
        replayReplayOrderOldestAtTheTopDropped:
          "Tekrar oynatma sırası: en eskisi en üstte. Bırakılan taahhütler görünür kalır. Bir kurtarma dalı başlangıç ​​ucunu tutar.",
        replayReplaySkip: "Tekrar oynatmayı atla",
        replayResolveReplayConflicts: "Tekrar oynatma çakışmalarını çözme",
        replayReviewStart: "İnceleme Başlangıcı",
        replayReviewACompleteLinearRangePreviewDoes:
          "Tam bir doğrusal aralığı inceleyin. Önizleme, taahhütleri veya dosyaları yeniden yazmaz.",
        replayReviewCommitRewrite: "Taahhüt yeniden yazımını gözden geçirin",
        replayReviewCommits: "Taahhütleri inceleyin",
        replayReviewSavedRewrite: "Kaydedilen yeniden yazmayı inceleyin",
        replayReviewTheActualSavedStepsBeforeConfirming:
          "Başlat'ı onaylamadan önce kaydedilen gerçek adımları gözden geçirin. Git taahhütleri ve dosyalar Başlat'a kadar değiştirilmez.",
        replayReviewThisSavedReplayActionSkippingMay:
          "Bu kaydedilen tekrar oynatma eylemini inceleyin. Atlama tekrar duraklatılabilir; iptal yalnızca ana bilgisayarın doğrulayabileceği şeyleri geri yükler. Kurtarma şubesi tutulur.",
        replayReword: "Yeniden Kelime",
        replayRewriteAborted: "Yeniden yazma iptal edildi",
        replayRewriteCommitsOnto: "Yeniden yazma taahhütleri…",
        replayRewriteFinished: "Yeniden yazma tamamlandı",
        replayRewriteCountCommits: "{{count}} taahhütlerini yeniden yaz",
        replayRewritingCommits: "Taahhütlerin yeniden yazılması…",
        replaySavePersistsThePlanOnThisComputer:
          "Kaydet, bu bilgisayardaki planı sürdürür. Git taahhütler ve dosyalar yalnızca Başlattığınızda değişir.",
        replaySavePlan: "Planı kaydet",
        replaySavedPlanUnavailable: "Kayıtlı plan kullanılamıyor",
        replaySkipCommit: "Taahhüdü atla…",
        replaySquash: "Kabak",
        replaySquashAndFixupNeedAPrecedingKept:
          "Squash ve Fixup'ın önceden tutulan bir işleme ihtiyacı vardır ve Düzenleme duraklamasını geçemez.",
        replayStageTheFileToMarkItResolved:
          "Çözüldü olarak işaretlemek için dosyayı hazırlayın. Bir versiyonun seçilmesi onu aşamaz.",
        replayStartTheReviewedSavedPlanOnBranch:
          "İncelenen kayıtlı planı {{branch}}'da {{head}}'den başlatın. Taahhüt kimlikleri değişebilir; ana bilgisayar bir kurtarma şubesine sahiptir.",
        replayTheCompletePlanIsTooLargeShorten:
          "Planın tamamı çok büyük. Kaydetmeden önce mesajlarını kısaltın.",
        replayTheLastActionMayOrMayNot:
          "Son eylem tamamlanmış veya tamamlanmamış olabilir",
        replayTheQualifiedReplayRuntimeIsUnavailableOn:
          "Nitelikli tekrar yürütme zamanı bu bilgisayarda kullanılamıyor.",
        replayTheRecoveryBranchIsKeptWhenThe:
          "Yeniden yazma işlemi tamamlandığında kurtarma dalı korunur.",
        replayTheRepositoryChangedOutsideThisRewrite:
          "Depo bu yeniden yazmanın dışında değişti",
        replayTheSavedPlanIsUnavailableInspectThe:
          "Kaydedilen plan kullanılamıyor. Yeniden oynatma durumunu inceleyin.",
        replayTheStoppedCommitIsUnavailableInspectThe:
          "Durdurulan taahhüt kullanılamıyor. Yeniden oynatma durumunu inceleyin.",
        replayThisComputerDoesNotSupportSavedReplay:
          "Bu bilgisayar kayıtlı yeniden oynatma planlarını desteklemiyor.",
        replayThisRewriteWasInterrupted:
          "Bu yeniden yazma işlemi kesintiye uğradı",
        replayThisSideDeletesTheFile: "Bu taraf dosyayı siler.",
        replayThisVersionIsUnavailable: "Bu sürüm mevcut değil.",
        replayUpstreamBoundary: "Yukarı akış sınırı",
        replayUseLabelVersion: "{{label}} sürümünü kullan",
        replayStartAcknowledgement:
          "Taahhüt kimliklerinin veya düzenlemelerinin değiştirilebileceğini veya terk edilebileceğini anlıyorum.",
        replayStepsRemain: "{{count}} adım kaldı",
        replayPlanSummary:
          "{{rewritten}} taahhütler yeniden yazılacak, {{dropped}} bırakılacak, {{edited}} düzenlenecek.",
        operationConflictCount_zero: "{{operation}} · {{count}} çakışmalar",
        operationConflictCount_one: "{{operation}} · {{count}} çakışması",
        operationConflictCount_two: "{{operation}} · {{count}} çakışmalar",
        operationConflictCount_few: "{{operation}} · {{count}} çakışmalar",
        operationConflictCount_many: "{{operation}} · {{count}} çakışmalar",
        operationConflictCount_other: "{{operation}} · {{count}} çakışmalar",
        commitStagedFiles_one: "{{count}} aşamalı dosyayı gönder",
        commitStagedFiles_other: "{{count}} aşamalı dosyayı gönder",
        commitStagedFiles_zero: "{{count}} aşamalı dosyayı gönder",
        commitStagedFiles_two: "{{count}} aşamalı dosyayı gönder",
        commitStagedFiles_few: "{{count}} aşamalı dosyayı gönder",
        commitStagedFiles_many: "{{count}} aşamalı dosyayı gönder",
        showingChangedFiles_zero: "{{count}} değiştirilmiş dosya gösteriliyor",
        showingChangedFiles_one: "{{count}} değiştirilmiş dosya gösteriliyor",
        showingChangedFiles_two: "{{count}} değiştirilmiş dosya gösteriliyor",
        showingChangedFiles_few: "{{count}} değiştirilmiş dosya gösteriliyor",
        showingChangedFiles_many: "{{count}} değiştirilmiş dosya gösteriliyor",
        showingChangedFiles_other: "{{count}} değiştirilmiş dosya gösteriliyor",
        showingLoadedCommits_zero:
          "{{count}} taahhütleri gösteriliyor. Arama yalnızca yüklenen taahhütleri kapsar.",
        showingLoadedCommits_one:
          "{{count}} işlemi gösteriliyor. Arama yalnızca yüklenen taahhütleri kapsar.",
        showingLoadedCommits_two:
          "{{count}} taahhütleri gösteriliyor. Arama yalnızca yüklenen taahhütleri kapsar.",
        showingLoadedCommits_few:
          "{{count}} taahhütleri gösteriliyor. Arama yalnızca yüklenen taahhütleri kapsar.",
        showingLoadedCommits_many:
          "{{count}} taahhütleri gösteriliyor. Arama yalnızca yüklenen taahhütleri kapsar.",
        showingLoadedCommits_other:
          "{{count}} taahhütleri gösteriliyor. Arama yalnızca yüklenen taahhütleri kapsar.",
        replayRewriteCountCommits_zero: "{{count}} taahhütlerini yeniden yaz",
        replayRewriteCountCommits_one: "{{count}} işlemini yeniden yaz",
        replayRewriteCountCommits_two: "{{count}} taahhütlerini yeniden yaz",
        replayRewriteCountCommits_few: "{{count}} taahhütlerini yeniden yaz",
        replayRewriteCountCommits_many: "{{count}} taahhütlerini yeniden yaz",
        replayRewriteCountCommits_other: "{{count}} taahhütlerini yeniden yaz",
        replayStepsRemain_zero: "{{count}} adım kaldı",
        replayStepsRemain_one: "{{count}} adım kaldı",
        replayStepsRemain_two: "{{count}} adım kaldı",
        replayStepsRemain_few: "{{count}} adım kaldı",
        replayStepsRemain_many: "{{count}} adım kaldı",
        replayStepsRemain_other: "{{count}} adım kaldı",
        replaySubjectUnavailable: "Konu kullanılamıyor",
        replaySavedOntoContext: "{{branch}} · {{head}} → {{onto}} üzerine",
        replaySavedCommitCount:
          "{{count}} bu kayıtlı planda taahhütte bulunuyor",
        replayRecoveryStartingTip:
          "Bir kurtarma dalı, yeniden yazma başladığında başlangıç ​​ipucunu tutar.",
        replayRecoveryBranchLabel: "Kurtarma şubesi",
        replayCurrentCommit: "Mevcut taahhüt: {{oid}} · {{subject}}",
        replaySavedCommitCount_one: "Bu kayıtlı planda {{count}} taahhüt",
        replaySavedCommitCount_other:
          "{{count}} bu kayıtlı planda taahhütte bulunuyor",
        replaySavedCommitCount_zero:
          "{{count}} bu kayıtlı planda taahhütte bulunuyor",
        replaySavedCommitCount_two:
          "{{count}} bu kayıtlı planda taahhütte bulunuyor",
        replaySavedCommitCount_few:
          "{{count}} bu kayıtlı planda taahhütte bulunuyor",
        replaySavedCommitCount_many:
          "{{count}} bu kayıtlı planda taahhütte bulunuyor",
        stashReview: "Zulayı incele",
        stashFindLost: "Kayıp zulaları bulun",
        stashBackToList: "‹ Zulalar",
        stashIndexComponent: "Zulada sahnelendi",
        stashWorkingComponent: "Saklamada çalışmak",
        stashUntrackedComponent: "Zulada izlenmiyor",
        stashComponentLabel: "Saklama bileşeni",
        stashDateUnavailable: "Tarih mevcut değil",
        stashListedIndex: "Şu anda zula olarak listeleniyor {{index}}",
        stashNotListed:
          "Bu nesne şu anda bir saklama alanı olarak listelenmiyor.",
        stashAmbiguousMembership:
          "Bu nesnenin birden fazla saklama girişi var. Saklama eylemleri için açık bir liste girişi seçin.",
        stashAbsentUntracked: "Bu zulanın izlenmeyen dosya bileşeni yok.",
        stashComponentEmpty: "Bu saklama bileşeninde dosya değişikliği yok.",
        stashRecoverReference: "Saklama referansını kurtar",
        stashRecoveryConfirmation:
          "{{oid}}'ı bir saklama referansı olarak saklayın. Bu, onu uygulamaz, dizini geri yüklemez veya kaynak nesneyi silmez.",
        stashRecoveryIntro:
          "Tutulan saklama nesnelerini bulun ve bir referansı kurtarın. Kurtarma, değişikliklerini uygulamaz.",
        stashScanAgain: "Tekrar tarayın",
        stashCandidatesOnPage: "Bu sayfada {{count}} kurtarma adayı",
        stashScanComplete: "Tarama tamamlandı.",
        stashScanPartial:
          "Bu tarama kısmidir. Daha fazla tutulan nesne mevcut olabilir.",
        stashScanInspectedCount: "{{count}} nesne incelendi.",
        stashScanExpired:
          "Bu kurtarma taramasının süresi doldu. Kurtarmadan önce yeni bir taramayı inceleyin.",
        stashScanCandidateMissing: "Bu aday mevcut kurtarma taramasında yok.",
        stashRecoveryUnsupported:
          "Bu bilgisayar adayları inceleyebilir ancak zula kurtarmayı desteklemez.",
        stashRecoveryEmpty:
          "Bu taramada kurtarılabilir hiçbir saklama nesnesi bulunamadı.",
        stashRecoveryPartialEmpty:
          "Bu kısmi sayfada aday yok. Tarama tamamlanmadı.",
        stashPagePrevious: "Önceki sayfa",
        stashPageNext: "Sonraki sayfa",
        stashRecoveryStored:
          "Saklama referansı kurtarıldı. Dizininiz ve çalışma dosyalarınız değiştirilmedi.",
        stashRecoveryAlreadyListed:
          "Bu zula zaten listelenmiş. Dizininiz ve çalışma dosyalarınız değiştirilmedi.",
        stashObjectUnavailable:
          "Bu saklama nesnesi artık mevcut değil. Saklama listesini yenileyin veya yeni bir kurtarma taramasını inceleyin.",
        stashInvalidTopology:
          "Bu nesne desteklenen bir saklama alanı değil. Başka bir nesne seçin.",
        stashComponentUnavailable: "Bu zula o bileşeni içermiyor.",
        stashScanStale:
          "Bu kurtarma taraması değişti veya süresi doldu. Kurtarmadan önce yeni bir taramayı inceleyin.",
        stashCursorInvalid:
          "Bu sayfa imleci artık geçerli değil. Yeni bir tarama başlatın.",
        stashCandidateIneligible:
          "Bu aday mevcut taramaya uygun değil. Yeni bir taramayı inceleyin.",
        stashRecoveryUnknown:
          "Kurtarma sonucu bilinmiyor. Tekrar denemeden önce zula üyeliğini yenileyin ve inceleyin.",
        stashProjectionUnavailable:
          "Mevcut saklama girişleri güvenli bir şekilde temsil edilemiyor. Devam etmeden önce açık girişleri yenileyin ve inceleyin.",
        stashCandidatesOnPage_zero: "Bu sayfada {{count}} kurtarma adayı",
        stashCandidatesOnPage_one: "Bu sayfada {{count}} kurtarma adayı",
        stashCandidatesOnPage_two: "Bu sayfada {{count}} kurtarma adayı",
        stashCandidatesOnPage_few: "Bu sayfada {{count}} kurtarma adayı",
        stashCandidatesOnPage_many: "Bu sayfada {{count}} kurtarma adayı",
        stashCandidatesOnPage_other: "Bu sayfada {{count}} kurtarma adayı",
        stashScanInspectedCount_zero: "{{count}} nesne incelendi.",
        stashScanInspectedCount_one: "{{count}} nesne incelendi.",
        stashScanInspectedCount_two: "{{count}} nesne incelendi.",
        stashScanInspectedCount_few: "{{count}} nesne incelendi.",
        stashScanInspectedCount_many: "{{count}} nesne incelendi.",
        stashScanInspectedCount_other: "{{count}} nesne incelendi.",
        refsObject: "Referans nesnesi: {{oid}} ({{type}})",
        refsCommit: "Taahhüt: {{oid}}",
        refsNonCommit: "Bu referans bir taahhüt tanımlamaz.",
        refsSymbolic: "{{ref}}'a sembolik referans",
        refsUpstream: "Yukarı akış: {{ref}}",
        refsUpstreamMissing: "Yukarı akış eksik: {{ref}}",
        refsNoUpstream: "Yukarı akış yapılandırılmamış.",
        refsUpstreamDivergence: "{{ahead}} önde, {{behind}} nehrin yukarısında",
        refsBaseDivergence:
          "Seçilen üssün {{ahead}} ilerisinde, {{behind}} gerisinde",
        refsNoCommonAncestor: "Ortak ata yok",
        refsProtected: "Depo politikasıyla korunuyor",
        refsUnprotected: "Depo politikası tarafından korunmuyor",
        refsProtectionUnknown: "Şube koruması bilinmiyor.",
        refsPageCount: "Bu sayfadaki {{count}} referans; {{total}} bu gözlemde",
        refsComparedBase: "{{oid}}'de {{ref}} ile karşılaştırıldığında",
        refsNoTagsOnPage: "Bu referans sayfasında etiket yok.",
        refsNoBranchesOnPage: "Bu referans sayfasında şube yok.",
        trackingInspectAgain:
          "Bu izleme değişikliğini tekrar denemeden önce yeni referans ayrıntılarını inceleyin.",
        trackingRemove: "Yukarı akışı kaldır",
        trackingSet: "Yukarı akışı ayarla",
        trackingConfigure: "Yukarı akışı yapılandır",
        trackingConfigureMenu: "Yukarı akışı yapılandırın…",
        trackingEffect:
          "Bu yerel şubenin yukarı akış yapılandırmasını değiştirin. Bu, çalışan dosyaları getirmez, göndermez veya değiştirmez.",
        trackingUpstream: "Yukarı akış şubesi",
        trackingSelect: "Bu sayfadan bir yukarı akış seçin",
        trackingNoEligible: "Bu sayfada uygun yukarı akış yok.",
        trackingPaging:
          "Mevcut referans sayfasından seçim yapın. Çağrı, seçtiğiniz yukarı akışı korur.",
        trackingStale:
          "Referans ayrıntıları değişti. Bu izleme değişikliğini yenileyin ve tekrar inceleyin.",
        trackingLocalRequired:
          "İzlemeyi yapılandırmak için yerel bir şube seçin.",
        trackingUpstreamRequired:
          "Referans listesinden bir yukarı akış şubesi seçin.",
        trackingInvalidUpstream:
          "Taahhüt değeri farklı bir yerel veya uzak şube seçin.",
        trackingNoUpstream: "Bu dalın kaldırılacak yukarı akışı yok.",
        refsInvalidQuery: "HEAD veya geçerli bir tam referans adı girin.",
        refsBaseLabel: "Karşılaştırma tabanı",
        reflogRefLabel: "Yeniden kayıt referansı",
        refsCompare: "Referansları karşılaştır",
        reflogRead: "Yeniden günlüğü oku",
        reflogContext: "{{ref}} için {{oid}}'de yeniden kayıt yapın",
        refsUnavailable: "Kullanılamıyor",
        reflogObservedCount: "{{count}} yeniden günlük girişi gözlemlendi",
        reflogBounded:
          "Bu reflog gözlemi sınırlıdır. Daha eski girişler mevcut olabilir.",
        reflogNoEntriesPage: "Bu reflog sayfasında giriş yok.",
        refsPageCount_zero:
          "Bu sayfadaki {{count}} referans; {{total}} bu gözlemde",
        refsPageCount_one:
          "Bu sayfada {{count}} referans; {{total}} bu gözlemde",
        refsPageCount_two:
          "Bu sayfadaki {{count}} referans; {{total}} bu gözlemde",
        refsPageCount_few:
          "Bu sayfadaki {{count}} referans; {{total}} bu gözlemde",
        refsPageCount_many:
          "Bu sayfadaki {{count}} referans; {{total}} bu gözlemde",
        refsPageCount_other:
          "Bu sayfadaki {{count}} referans; {{total}} bu gözlemde",
        reflogObservedCount_zero: "{{count}} yeniden günlük girişi gözlemlendi",
        reflogObservedCount_one: "{{count}} yeniden günlük girişi gözlemlendi",
        reflogObservedCount_two: "{{count}} yeniden günlük girişi gözlemlendi",
        reflogObservedCount_few: "{{count}} yeniden günlük girişi gözlemlendi",
        reflogObservedCount_many: "{{count}} yeniden günlük girişi gözlemlendi",
        reflogObservedCount_other:
          "{{count}} yeniden günlük girişi gözlemlendi",
        refsNameUnsupported:
          "Bu referans adı için ada dayalı işlemler kullanılamaz.",
        worktreesManagedOnly:
          "Burada yalnızca kayıtlı bağlantılı çalışma ağaçları kilit değişikliklerini destekler.",
        worktreesInspectionRequired:
          "Bu çalışma ağacının, kilidi değiştirilmeden önce incelenmesi gerekiyor.",
        worktreesStale:
          "Çalışma ağacı ayrıntıları değişti. Bu kilit değişikliğini yenileyin ve tekrar gözden geçirin.",
        worktreesInspectAgain:
          "Bu kilit değişikliğini tekrar denemeden önce yeni çalışma ağacı ayrıntılarını inceleyin.",
        worktreesLockUnsupported:
          "Bu bilgisayar çalışma ağacı kilidi değişikliklerini desteklemiyor.",
        worktreesUnlockEffect:
          "Git kilidini {{name}}'dan kaldırın. Bu, daha sonra budamaya veya çıkarmaya izin verir; çalışma ağacını kaldırmaz veya dosyalarını değiştirmez.",
        worktreesLockEffect:
          "{{name}}'ı Git budamasından veya kaldırılmasından koruyun. Bu, dalını, dizinini veya çalışma dosyalarını değiştirmez.",
        worktreesUnlock: "Çalışma ağacının kilidini aç",
        worktreesLock: "Çalışma ağacını kilitle",
        worktreesUnlockMenu: "Çalışma ağacının kilidi açılsın mı?",
        worktreesLockMenu: "Çalışma ağacı kilitlensin mi?",
        worktreesDirtyUnknown: "Çalışma durumu mevcut değil",
        worktreesDirty: "Taahhüt edilmemiş değişiklikler",
        worktreesClean: "Ağaç temiz çalışıyor",
        worktreesDetached: "Müstakil BAŞLIK",
        worktreesMain: "Ana ödeme",
        worktreesLinked: "Bağlantılı çalışma ağacı",
        worktreesLocked: "Kilitli",
        worktreesUnlocked: "Kilitli değil",
        worktreesMissing: "Bu kayıtlı çalışma ağacı diskte eksik.",
        worktreesPrunable:
          "Git bu çalışma ağacını budanabilir olarak rapor ediyor. Çalışma alanı yönetimi aracılığıyla inceleyin.",
        worktreesScope:
          "Yalnızca bu bilgisayar tarafından kabul edilen kayıtlı çalışma alanları gösterilir.",
        worktreesOmitted:
          "Diğer Git çalışma ağaçları ihmal edildi. Bunları burada kullanmadan önce mevcut proje iş akışı aracılığıyla kaydedin.",
        worktreesEmpty: "Bu sayfada kayıtlı çalışma ağacı yok.",
        worktreesPageCount:
          "bu sayfadaki {{count}} çalışma alanı; {{total}} bu gözlemde kabul edildi",
        worktreesInvalidMetadata:
          "Worktree kaydı meta verileri kullanılamıyor veya tutarsız. Çalışma alanı yönetimi aracılığıyla inceleyin.",
        worktreesPageCount_zero:
          "bu sayfadaki {{count}} çalışma alanı; {{total}} bu gözlemde kabul edildi",
        worktreesPageCount_one:
          "bu sayfadaki {{count}} çalışma alanı; {{total}} bu gözlemde kabul edildi",
        worktreesPageCount_two:
          "bu sayfadaki {{count}} çalışma alanı; {{total}} bu gözlemde kabul edildi",
        worktreesPageCount_few:
          "bu sayfadaki {{count}} çalışma alanı; {{total}} bu gözlemde kabul edildi",
        worktreesPageCount_many:
          "bu sayfadaki {{count}} çalışma alanı; {{total}} bu gözlemde kabul edildi",
        worktreesPageCount_other:
          "bu sayfadaki {{count}} çalışma alanı; {{total}} bu gözlemde kabul edildi",
        worktreesAmbiguous:
          "Bu çalışma ağacında birden fazla kayıt var. Kilidi değiştirmeden önce kayıtlarını inceleyin.",
        worktreesCommitUnavailable: "Kaydetme kullanılamıyor",
        submodules: "Alt modüller",
        submodulesScope:
          "Bu ana depo tarafından kaydedilen alt modüller. Yerel ödeme, bu bilgisayarda zaten mevcut olan nesneleri kullanır.",
        submodulesEmpty:
          "Bu sayfada ebeveyn tarafından kaydedilen alt modül yok.",
        submodulesPageCount:
          "Bu sayfadaki {{count}} alt modüller; {{total}} bu gözlemde kaydedildi",
        submoduleNotInitialized: "Başlatılmadı",
        submoduleCheckoutUnavailable: "Ödeme kullanılamıyor",
        submoduleDefinitionUnavailable: "Alt modül tanımı mevcut değil",
        submoduleCurrentCommit: "Mevcut taahhüt: {{oid}}",
        submoduleRecordedCommit: "Ebeveyn tarafından kaydedilen kayıt: {{oid}}",
        submoduleIndexCommit: "Dizin gitlink taahhüdü: {{oid}}",
        submoduleIndexConflict:
          "Ana dizin bu alt modül için çözülmemiş aşamalara sahiptir.",
        submoduleConfiguredBranch: "Yapılandırılmış şube: {{ref}}",
        submoduleReviewRecorded: "Kaydedilen taahhüdü inceleyin",
        submoduleReviewIndex: "Dizin kaydetmeyi gözden geçirin",
        submoduleReviewRecordedPath:
          "{{path}} için kaydedilen işlemi inceleyin",
        submoduleReviewIndexPath: "{{path}} için dizin işlemeyi inceleyin",
        submoduleCheckoutRecorded: "Kayıtlı işleme göz atın",
        submoduleCheckoutIndex: "Dizin taahhüdüne göz atın",
        submoduleCheckoutEffect:
          "{{oid}} adresinde {{path}}'a göz atın. Bu, alt modülün çalışma dosyalarını değiştirir ve HEAD'ini ayırır. Ana havuzun HEAD ve dizini korunur. Yalnızca yerel nesneler kullanılır.",
        submoduleResolveIndex:
          "Bu alt modülü incelemeden önce ana dizin çakışmasını çözün.",
        submoduleInitializationUnavailable:
          "Bu alt modül başlatılmadı. Yerel ödeme bunu başlatamıyor.",
        submoduleCheckoutDenied:
          "Bu alt modül ödemesi bu proje için kullanılamıyor.",
        submodulePreserveChanges:
          "Bir taahhüdü kontrol etmeden önce alt modülün kaydedilmemiş değişikliklerini koruyun.",
        submoduleCurrentUnavailable:
          "Alt modülün geçerli taahhüdü kullanılamıyor.",
        submoduleNoTarget:
          "Bu gözlemin söz konusu hedef için uygun bir taahhüdü yok.",
        submoduleStale:
          "Alt modül ayrıntıları değiştirildi. Bu ödemeyi yenileyin ve tekrar inceleyin.",
        submoduleInspectAgain:
          "Bu ödemeyi tekrar denemeden önce yeni alt modül ayrıntılarını inceleyin.",
        submoduleUnknown:
          "Ödeme sonucu bilinmiyor. Tekrar denemeden önce alt modülü inceleyin.",
        submoduleUnsupported:
          "Bu bilgisayar yerel alt modül kontrolünü desteklemiyor.",
        submoduleDirty:
          "Bir taahhüdü kontrol etmeden önce alt modülün kaydedilmemiş değişikliklerini koruyun ve dizin çakışmalarını çözün.",
        submoduleTargetUnavailable:
          "Seçilen taahhüt bu alt modülde yerel olarak mevcut değil.",
        submoduleRecursionUnavailable:
          "Özyinelemeli alt modül kontrolü burada mevcut değildir.",
        submoduleMetadataDenied:
          "Alt modül meta verileri bu projenin mevcut erişimiyle kullanılamıyor.",
        submoduleInvalidObservation:
          "Alt modül ayrıntıları tutarsız. Bir ödemeyi incelemeden önce yenileyin.",
        submoduleInvalidConfig:
          "Alt modül konfigürasyonu güvenli bir şekilde okunamıyor. Devam etmeden önce inceleyin.",
        submodulesPageCount_zero:
          "Bu sayfadaki {{count}} alt modüller; {{total}} bu gözlemde kaydedildi",
        submodulesPageCount_one:
          "Bu sayfadaki {{count}} alt modülü; {{total}} bu gözlemde kaydedildi",
        submodulesPageCount_two:
          "Bu sayfadaki {{count}} alt modüller; {{total}} bu gözlemde kaydedildi",
        submodulesPageCount_few:
          "Bu sayfadaki {{count}} alt modüller; {{total}} bu gözlemde kaydedildi",
        submodulesPageCount_many:
          "Bu sayfadaki {{count}} alt modüller; {{total}} bu gözlemde kaydedildi",
        submodulesPageCount_other:
          "Bu sayfadaki {{count}} alt modüller; {{total}} bu gözlemde kaydedildi",
        lfsFileDetails: "LFS dosya ayrıntıları",
        lfsClose: "Kapat",
        lfsScope:
          "Ağla iletişime geçilmedi. LFS aracının kullanılabilirliği kontrol edilmedi.",
        lfsOrdinary: "Sıradan içerik",
        lfsPointerLike: "Dizin LFS özelliği olmayan işaretçi benzeri içerik",
        lfsPointerContent: "LFS işaretçi içeriği",
        lfsHydrated: "İçerik, LFS dizini nesnesine göre doğrulandı",
        lfsModified: "İçerik, indeks LFS nesnesinden farklıdır",
        lfsMissing: "LFS çalışma içeriği eksik",
        lfsUnverified: "LFS içerik kimliği doğrulanmadı",
        lfsAttributes: "Raporlanan veri havuzu-yerel filtre özellikleri",
        lfsAttribute: "LFS filtresi",
        lfsAttributeSet: "Özellik seti",
        lfsAttributeUnset: "Özellik ayarlanmadı",
        lfsAttributeUnspecified: "Özellik belirtilmemiş",
        lfsAttributeOther: "Diğer filtre",
        lfsIndex: "Dizin anlık görüntüsü",
        lfsWorking: "Çalışma dosyası",
        lfsEmpty: "Boş içerik",
        lfsNotPointer: "LFS işaretçisi değil",
        lfsIncomplete: "Eksik işaretçi",
        lfsOversized: "İşaretçi okuma sınırını aşıyor",
        lfsEncoding: "Desteklenmeyen işaretçi kodlaması",
        lfsSyntax: "Geçersiz işaretçi sözdizimi",
        lfsVersion: "Desteklenmeyen işaretçi sürümü",
        lfsHash: "Geçersiz işaretçi nesnesi karması",
        lfsSize: "Geçersiz işaretçi içerik boyutu",
        lfsExtension: "Desteklenmeyen işaretçi uzantısı",
        lfsObject: "LFS nesnesi SHA-256: {{oid}}",
        lfsExpectedSize: "Beklenen içerik boyutu: {{bytes}} bayt",
        lfsCanonical: "Kanonik işaretçi",
        lfsNoncanonical: "Kurallı olmayan işaretçi",
        lfsExtensionObject: "İşaretçi uzantısı {{name}}: {{oid}}",
        lfsIndexAbsent: "Dizin girişi yok",
        lfsIndexConflicted: "Birleştirilmemiş dizin girişleri",
        lfsIndexObject: "Dizin nesnesi: {{oid}}",
        lfsMode: "Git modu: {{mode}}",
        lfsBytes: "{{bytes}} bayt",
        lfsNonregular: "Normal bir dosya değil",
        lfsWorkingAbsent: "Eksik çalışma dosyası",
        lfsCompleteHash: "Tam içerik SHA-256: {{hash}}",
        lfsBoundedHash: "Hashing sınırlıydı. Tam içerik kimliği doğrulanmadı.",
        settings: "Depo ayarları",
        settingsAuthorName: "Yazar adını kaydet",
        settingsAuthorEmail: "Yazar e-postasını kaydet",
        settingsAutoCrlf: "Satır sonu dönüşümü",
        settingsSafeCrlf: "Hat bitiş güvenliği",
        settingsDefaultBranch: "Yeni depolar için varsayılan dal",
        settingsInspectAgain:
          "Başka bir değişiklik yapmadan önce yeni depo ayarlarını inceleyin.",
        settingsStale:
          "Depo ayarları değiştirildi. Bu değişikliği yenileyip tekrar gözden geçirin.",
        settingsExpired:
          "Bu ayar gözleminin süresi doldu. Bir değişikliği incelemeden önce yenileyin.",
        settingsUnavailable:
          "Bu depo-yerel değeri belirsiz veya geçersizdir ve burada değiştirilemez.",
        settingsWorktreeUnavailable:
          "Worktree ayarları güvenli bir şekilde gözlemlenemedi. Düzenleme kullanılamıyor.",
        settingsInvalid:
          "Bu ayar için geçerli bir değer girin veya depo-yerel değerini açıkça kaldırın.",
        settingsUnchanged:
          "Farklı bir değer seçin veya depo yerel ayarını kaldırın.",
        settingsUnsupported:
          "Bu bilgisayar depo-yerel ayar değişikliklerini desteklemiyor.",
        settingsRemove: "Depo-yerel değerini kaldır",
        settingsSave: "Depo-yerel değerini kaydet",
        settingsRemoveEffect:
          "Bu havuzun yerel yapılandırmasından {{key}} öğesini kaldırın. Çalışma ağacı geçersiz kılmaları ve genel yapılandırma değişmeden kalır; çalışma dosyaları ve dizin korunur.",
        settingsSaveEffect:
          "Bu havuzun yerel yapılandırmasında {{key}}'ı {{value}} olarak ayarlayın. Çalışma ağacı geçersiz kılmaları ve genel yapılandırma değişmeden kalır; çalışma dosyaları ve dizin korunur.",
        settingsConfiguration: "Depo-yerel yapılandırma",
        settingsEditor: "Depo-yerel ayarını düzenleyin",
        settingsReview: "Ayar değişikliğini inceleyin",
        settingsEditScope:
          "Yalnızca bu havuzun yerel yapılandırması değişecek. Çalışma ağacı geçersiz kılmaları, dahil edilen dosyalar ve genel yapılandırma korunur.",
        settingsLocalValue: "Depo-yerel değer",
        settingsChoose: "Bir ayar değeri seçin",
        settingsRemoveScope:
          "Bu yerel değerin kaldırılması başka bir yapılandırılmış değerin ortaya çıkmasına neden olabilir. Global ve dahil edilen değerler incelenmemiştir.",
        settingsUnset: "Bu dosyada ayarlanmadı",
        settingsDuplicate: "Kullanılamıyor: birden fazla değer",
        settingsInvalidValue: "Kullanılamıyor: geçersiz değer",
        settingsWorktreeValue: "Çalışma ağacı değeri",
        settingsEdit: "Depo-yerel değerini düzenleyin",
        settingsWorktreeDisabled:
          "Çalışma ağacı yapılandırması devre dışı bırakıldı.",
        settingsWorktreeOverride:
          "Worktree değerleri depo yerel değerlerini geçersiz kılabilir. Burada düzenlenmiyorlar.",
        settingsObservedScope:
          "Bunlar, etkin genel ayarlar değil, depodaki ve ilgili çalışma ağacı yapılandırma dosyalarındaki değerlerdir.",
        settingsIncludes:
          "Dahil edilen yapılandırma dosyaları algılandı ancak değerleri okunmadı.",
        settingsPending: "Bir depo işlemi sürüyor.",
        settingsDenied:
          "Depo ayarları bu projenin mevcut erişimiyle kullanılamıyor.",
        settingsUnknown:
          "Ayar değişikliği sonucu bilinmiyor. Başka bir değişiklik yapmadan önce yeni depo ayarlarını inceleyin.",
      },
      label: "GitHub",
      subtitle:
        "Değişiklikler, geçmiş, şubeler, çalışma ağaçları ve çekme istekleri",
      section: "GitHub görünüm",
      notGit:
        "GitHub kontrolleri bir Git deposuna ihtiyaç duyar. Dosyalar Explorer'da kullanılabilir durumda kalır.",
      history: "Tarih",
      branches: "Şubeler",
      worktrees: "Çalışma ağaçları",
      pullRequest: "Çekme isteği",
      pullRequest_mr: "İsteği birleştir",
      changes: "Değişiklikler",
      currentWorktree: "Geçerli çalışma ağacı",
      switchWorktree: "Çalışma ağacını değiştir: {{name}}",
      openChanges: "Değişiklikleri Explorer'da Aç",
      changesNeedUpdate:
        "Dosyaları burada incelemek ve hazırlamak için bu bilgisayardaki Amble dosyasını güncelleyin. Değişiklikler Explorer'da kullanılabilir durumda kalır.",
      repositoryName: "Depo",
      currentBranch: "Mevcut şube",
      upToDate: "{{upstream}} ile güncel",
      selectCommit: "Bir taahhüt seçin",
      selectCommitHint:
        "Değişikliklerini gözden geçirmek için geçmişten bir taahhüt seçin.",
      loading: "Depo yükleniyor…",
      retry: "Yeniden Dene",
      refresh: "Yenile",
      gitActions: "Git eylemler",
      help: {
        action: "Yardım",
        title: "Git yardım",
        back: "Depoya geri dön",
        allTopics: "Tüm konular",
        search: "Git yardımını arayın",
        noResults:
          "Hiçbir konu eşleşmiyor. Bir Git komutunu veya daha kısa bir cümleyi deneyin.",
        language:
          "Git kılavuzlar şu anda İngilizcedir. Örnekler terminal komutlarını açıklamaktadır; onları çalıştırmazlar.",
        inAmble: "Amble içinde",
        howTo: "Nasıl kullanılır?",
        examples: "Terminal örnekleri",
        exampleHint:
          "Örnek yolları, dalları ve taahhüt adlarını değiştirin. Bir komutu kullanmadan önce adımları okuyun.",
        caution: "Devam etmeden önce",
        manual: "Git kılavuzunu aç",
        related: "İlgili konular",
        loading: "Git yardım yükleniyor…",
      },
      offline:
        "Bilgisayar bağlantısı kesildi. Bilinen son depo verileri gösteriliyor.",
      statusError:
        "Depo durumu yüklenemedi. Yeniden denemek için Yenile'yi kullanın.",
      detachedHead: "Müstakil BAŞLIK",
      uncommitted: "Taahhüt edilmemiş değişiklikler",
      syncStatus: "{{ahead}} önde · {{behind}} geride {{upstream}}",
      current: "Geçerli",
      historyTitle: "Kaydetme geçmişi",
      searchHistory: "Taahhütleri mesaja, yazara veya SHA'ya göre arayın",
      searchCommits: "Arama taahhütleri",
      clearSearch: "Aramayı temizle",
      recent: "Yakın tarih",
      ahead: "Üssün ilerisinde",
      onBase: "Üssünde",
      onBaseBranch: "{{branch}} tarihinde",
      openCommit: "Taahhüdü aç",
      changedFiles: "{{count}} dosyaları değiştirdi",
      unpushed: "Gönderilmedi",
      local: "Yerel",
      remote: "Uzak",
      branchSync: "{{ahead}} önde · {{behind}} uzaktan kumandanın arkasında",
      noCommits: "Bu görünümle eşleşen taahhüt yok.",
      historyLimit:
        "Temelden ve en son 10 temel taahhütten önce yapılan taahhütler.",
      historyUnsupported:
        "Taahhüt geçmişini görüntülemek için bilgisayarı güncelleyin.",
      historyError: "Taahhüt geçmişi yüklenemedi.",
      switchBranch: "Şubeyi değiştir",
      searchBranches: "Yerel ve uzak şubeleri arayın",
      searchBranchesShort: "Şube ara",
      noBranches: "Eşleşen şube yok.",
      branchesError: "Dallar yüklenemedi.",
      branchLimit: "200'e kadar maç. Başka bir şube bulmak için arama yapın.",
      archivesShow: "Arşivlenmiş çalışma alanları",
      archivesBack: "Aktif çalışma alanları",
      archivesRecovery:
        "Kurtarmayı incelemek için arşivlenmiş bir çalışma alanını açın. Geri yükleme ayrı bir açık eylemdir; Silinen kaydedilmemiş değişiklikler kurtarılamaz.",
      archivesEmpty: "Bu sayfada arşivlenmiş çalışma alanı yok.",
      archivesOpen: "Kurtarmayı inceleyin",
      archivesOpenNamed: "{{name}} için kurtarmayı inceleyin",
      archivesPrevious: "Önceki sayfa",
      archivesNext: "Sonraki sayfa",
      archivesArchive: "Arşiv çalışma alanı…",
      archivesArchiveNamed: "Arşivle {{name}}",
      archivesArchiveUnavailable:
        "Mevcut, yönetilen, kilidi açılmış bağlantılı bir çalışma ağacı incelenene kadar arşivleme kullanılamaz.",
      worktreesTitle: "Amble çalışma ağaçları",
      worktreesScope:
        "Bu proje için çalışma alanları bu bilgisayarda Amble'de kayıtlı.",
      worktree: "Çalışma Ağacı",
      localCheckout: "Yerel çalışma alanı",
      newWorkspace: "Yeni",
      open: "Aç",
    },
  },
  toolCallDetails: {
    error: "Hata",
    empty: "Ek ayrıntı mevcut değil",
    input: "Girdi",
    output: "Çıktı",
    subAgentActivity: "Alt temsilci etkinliği",
  },
  turnSummary: {
    details: "Dönüş ayrıntılarını görüntüle",
    sentBy: "{{name}} tarafından gönderildi",
    showMore: "Daha fazla göster",
    showLess: "Daha az göster",
  },
  toolCallGroup: {
    thought: "Düşünce",
    editedFiles: {
      one: "{{count}} dosyası düzenlendi",
      other: "{{count}} dosya düzenlendi",
    },
    commands: {
      one: "{{count}} komutunu çalıştırdım",
      other: "{{count}} komutlarını çalıştırdım",
    },
    readFiles: {
      one: "{{count}} dosyasını oku",
      other: "{{count}} dosyayı oku",
    },
    searches: {
      one: "{{count}} kez arandı",
      other: "{{count}} kez arandı",
    },
    otherTools: {
      one: "{{count}} başka araç kullanıldı",
      other: "{{count}} başka araç kullanıldı",
    },
    paseoCalls: {
      one: "Amble {{count}} kez çağrıldı",
      other: "Amble {{count}} kez arandı",
    },
    and: "Ve",
  },
  renameModal: {
    rename: "Yeniden Adlandır",
    saving: "Kaydediliyor...",
  },
  sidebarCallout: {
    dismiss: "Kapat",
    olderRelayDevice: {
      title: "Cihazın güncellenmesi gerekiyor",
      description:
        "Daha eski bir Amble cihaza sahip bir cihaz röle üzerinden bağlanmaya çalıştı. Bu cihazdaki Amble güncellemesini yapın.",
    },
  },
  contextWindow: {
    noData: "Bağlam verisi yok",
    accessibilityNoData: "Bağlam penceresi: Bağlam verisi yok",
    title: "Bağlam penceresi",
    used: "Kullanılan %{{percentage}}",
    tokens: "{{used}} / {{max}} jetonları",
    sessionCost: "Oturum maliyeti {{cost}}",
    accessibility: "Bağlam penceresi %{{percentage}} kullanıldı",
  },
  review: {
    feedback: {
      send: "Geri bildirim gönder ({{count}})",
      sending: "Geri bildirim gönderiliyor ({{count}})",
      chooseAgent: "Bir temsilci seçin",
      sent: "Geri bildirim {{recipient}} adresine gönderildi",
      "no-agents":
        "Geri bildirim göndermek için bu çalışma alanında bir temsilci sekmesi açın.",
      disconnected: "Geri bildirim göndermek için toplantı sahibine bağlanın.",
      "no-context": "Kaydedilen yorumlar artık bu farkla eşleşmiyor.",
      failed: "Geri bildirim gönderilemedi. Tekrar deneyin.",
      prompt: "Lütfen bu kod incelemesini ele alın.",
    },
    comment: {
      add: "İnceleme yorumu ekle",
      edit: "İnceleme yorumunu düzenle",
      delete: "İnceleme yorumunu sil",
      label: "Yorumu incele",
      placeholder: "Yorum bırakın",
      cancel: "Vazgeç",
      cancelAccessibility: "İnceleme yorumunu iptal et",
      save: "Yorum",
      saveAccessibility: "İnceleme yorumunu kaydet",
    },
  },
  providerUsage: {
    checkUsage: "Kullanımı kontrol et",
    checkUsageHint: "Her cihazdaki {{host}} için geçerlidir",
    off: "Kullanım {{host}} tarihinde kapalı.",
    turnOn: "Aç",
    options: "Ayarlar",
    host: "Ev sahibi",
    refreshFailed: "Kullanım yenilenemiyor",
    notFetched:
      "Henüz kontrol edilmedi. {{source}} kullanımı yalnızca yenilediğinizde güncellenir.",
    noHosts: "Bağlı ana makine yok",
    agentError: "Kullanım yüklenemiyor: {{reason}}",
    pin: "Sabitle",
    unpin: "Sabitlemeyi Kaldır",
    displayAs: "Yüzdeler",
    displayUsed: "Kullanılmış",
    displayRemaining: "Geriye kalan",
    showInSidebar: "Kenar çubuğunda özet",
    showInSidebarHint:
      "Sabitlenmiş pencereler kenar çubuğu altbilgisinde gösterilir",
    runToRefresh: "Yenilemek için {{command}} komutunu çalıştırın.",
    signInAgain: "Tekrar oturum açın.",
    loginRejected: "Giriş reddedildi (HTTP {{status}}). {{remedy}}",
    loginExpired: "Oturum açma süresi doldu {{relativeTime}}. {{remedy}}",
    title: "Kullanım planı",
    refresh: "Yenile",
    reorderCard: "{{source}}'ı yeniden sırala",
    sources: "Kaynaklar",
    sourcesCount: "{{shown}} / {{total}}",
    providerInactive: "Sağlayıcı etkin değil",
    allSourcesHidden: "Hiçbir kullanım kaynağı gösterilmiyor",
    chooseSources: "Kaynakları seçin",
    refreshAll: "Tümünü yenile",
    refreshing: "Yenileniyor...",
    loading: "Kullanım yükleniyor...",
    empty: "Kullanım verisi yok",
    errorTitle: "Kullanım yüklenemiyor",
    hostUnavailable: "Kullanımı görmek için {{host}}'a bağlanın",
    hostUpgradeRequired: "Kullanımı görmek için {{host}}'ı güncelleyin",
    clientUnavailable: "Ana bilgisayar bağlantısı hazır değil",
    retry: "Yeniden Dene",
    tooltipLoading: "Plan kullanımı yükleniyor...",
    status: {
      error: "Hata",
      unavailable: "Kullanılamıyor",
    },
    values: {
      used: "{{percentage}} kullanıldı",
      remaining: "{{amount}} kaldı",
    },
    labels: {
      session: "Oturum",
      weekly: "Haftalık",
      monthly: "Aylık",
      codeReview: "Kod incelemesi",
      credits: "Kredi",
      monthlyCredits: "Aylık krediler",
    },
    duration: {
      days: "{{value}}d",
      hours: "{{value}}sa",
      minutes: "{{value}}dk",
      pair: "{{first}} {{second}}",
    },
    timing: {
      lastUpdated: "Son güncelleme {{relativeTime}}",
      noSuccessfulUpdate: "Başarılı güncelleme yok",
      resetTimePassed: "Geçen süreyi sıfırla",
      resettingNow: "şimdi sıfırlanıyor",
      resetsIn: "{{duration}} içinde sıfırlanır",
      retryingIn: "{{duration}} içinde yeniden deneniyor",
      resetsAtWeekday: "{{weekday}} {{time}}",
      resetsAtDate: "{{date}}, {{time}}",
      limitReached: "Sınıra ulaşıldı",
      mayHaveRunOut: "Bitmiş olabilir",
      runsOutAt: "tükeniyor {{time}}",
      justNow: "Şu anda",
      daysAgo: "{{value}}d önce",
      hoursAgo: "{{value}}saat önce",
      minutesAgo: "{{value}}dk önce",
      updated: "Güncellendi {{relativeTime}}",
      runsOutNow: "şimdi tükeniyor",
      runsOutIn: "{{duration}} içinde bitiyor",
    },
    account: {
      weeklyRemaining: "Haftalık %{{percent}} kalan",
      monthlyRemaining: "Aylık %{{percent}} kaldı",
      usageFailed: "Kullanım başarısız oldu",
      weeklyUnavailable: "Haftalık kullanım mevcut değil",
      drawerLabel: "{{account}}, {{summary}}",
    },
  },
  settings: {
    title: "Ayarlar",
    loading: "Ayarlar yükleniyor...",
    groups: {
      app: "Bu cihaz",
      host: "Ev sahibi",
      thisDevice: "Bu cihaz",
      computer: "Bilgisayarlar",
      interface: "Arayüz",
      behavior: "Davranış",
      notifications: "Bildirimler",
      access: "Erişim",
      extensions: "Uzantılar",
      support: "Destek",
    },
    hostPicker: {
      switchHost: "Ana makineyi değiştir",
      local: "Yerel",
    },
    backToWorkspace: "Geri",
    addHost: "Toplantı sahibi ekle",
    enableBuiltInDaemon: "Yerleşik arka plan programını etkinleştir",
    projects: "Projeler",
    projectList: {
      hostLoadFailed:
        "{{hostName}} ana bilgisayarından projeler yüklenemedi: {{message}}",
      editProject: "{{projectName}} düzenle",
    },
    groupInfo: "{{title}} Hakkında",
    sections: {
      general: "Genel",
      hosts: "Toplantı sahipleri",
      chat: "Sohbet",
      chatAndPanes: "Sohbet ve bölmeler",
      appearance: "Görünüm",
      sidebar: "Kenar çubuğu",
      editor: "Editör",
      files: "Dosyalar",
      terminal: "Terminal",
      browser: "Tarayıcı",
      shortcuts: "Kısayollar",
      integrations: "Entegrasyonlar",
      notifications: "Bildirimler",
      permissions: "İzinler",
      diagnostics: "Teşhis",
      about: "Hakkında",
      marketplace: "Pazar yeri",
      account: "Hesap",
      billing: "Ücretlendirme",
      watch: "Apple Watch",
      pairDevice: "Bir cihazı eşleştirme",
      layout: "Düzen",
      voice: "Ses",
      validate: "Doğrula",
    },
    clientHosts: {
      title: "Kaydedilen ana bilgisayarlar",
      info: "Bu cihazın bağlandığı ana bilgisayarlar. Buradaki adlar, simgeler, rozetler ve rotalar yalnızca bu cihazı etkiler.",
      backToHosts: "Ana makinelere dön",
      routesTitle: "Bu cihaz nasıl bağlanır?",
      routesInfo:
        "Bu cihazın bu ana makineye ulaşmak için kullandığı kayıtlı rotalar. Amble mevcut en hızlı rotayı seçer.",
      addRoute: "Rota ekle",
      activeRoute: "Etkin",
    },
    layout: {
      openInSidePane: {
        title: "Konumu aç",
        destinations: {
          main: "Ana panel",
          side: "yanda",
          explorer: "Gezgin kenar çubuğu",
        },
        sources: {
          explorerFiles: {
            label: "Explorer kenar çubuğunda bir dosyaya tıklamak",
            description:
              "Explorer kenar çubuğunda çalışmanızın yanında seçilen dosyaları açın",
          },
          diffs: {
            label:
              "Explorer kenar çubuğundaki veya bir sohbetteki bir değişikliği tıklamak",
            description:
              "Explorer'daki farkları ve işinizin yanındaki temsilci konuşmalarını açın",
          },
          chatFiles: {
            label: "Temsilci sohbetinde bir dosyaya tıklamak",
            description:
              "Konuşmanın yanında dosya bağlantılarını ve araç çağrısı dosyalarını açın",
          },
          diffFiles: {
            label: "Bir farktaki bir dosyaya tıklamak",
            description: "Yanındaki farktan seçilen kaynak dosyaları açın",
          },
          subagents: {
            label: "Temsilci sohbetinde bir alt temsilciye tıklamak",
            description: "Alt aracıları üst aracılarının yanında açın",
          },
          pullRequests: {
            label: "Explorer kenar çubuğunda bir çekme isteğine tıklamak",
            description:
              "Değişikliklerin yanında çekme isteği ayrıntılarını açın",
          },
          serviceUrls: {
            label: "Bir betiğin hizmetine tıklamak URL",
          },
        },
      },
    },
    editor: {
      title: "Editör",
      vimKeybindings: "Vim tuş bağlantıları",
      vimHint: "Web ve masaüstündeki kaynak dosyalar için geçerlidir.",
    },
    files: {
      title: "Dosyalar",
      askEveryTime: "Her zaman sor",
      askAgain: "Tekrar sor",
      askAgainFor: "{{label}} için tekrar sor",
      unavailable: "Bağlı bir ana bilgisayarda değil",
      empty: "Bir eklenti bir tane eklediğinde dosya panelleri burada görünür",
    },
    notifications: {
      title: "Bildirimler",
      enabled: {
        label: "Bildirimleri etkinleştir",
        description:
          "Bu cihazdaki aracılardan, terminallerden ve eklentilerden bildirim alın",
        pausedDescription:
          "Bu cihazda eklentiler dahil tüm bildirimler duraklatıldı",
      },
      events: {
        title: "Olaylar",
        agentPermission: {
          label: "Temsilcinin izne ihtiyacı var",
          description: "Onaylar, planlar ve sorular",
        },
        agentError: {
          label: "Aracı hata yaptı",
          description: "Bir aracı bir hatayla durduğunda",
        },
        agentFinished: {
          label: "Temsilci bitti",
          description: "Bir temsilci bir dönüşü tamamladığında",
        },
        terminalNeedsInput: {
          label: "Terminalin girişe ihtiyacı var",
          description: "Bir terminal komutu girişi beklerken",
        },
        terminalFinished: {
          label: "Terminal bitti",
          description: "Bir terminal komutu bittiğinde",
        },
      },
      plugins: {
        title: "Eklentiler",
        enabled: {
          label: "Eklenti bildirimleri",
          description: "Yüklü eklentilerin bildirim göndermesine izin ver",
        },
        empty:
          "Yüklü eklentiler burada görünür, böylece bunları tek tek sessize alabilirsiniz",
      },
      legacyHostTitle: "Aktarma tercihleri ​​için ana bilgisayarı güncelleyin",
      legacyHostHint:
        "Bu cihazdaki özel anında bildirim tercihlerini senkronize etmek için bağlı ana bilgisayarları güncelleyin",
      desktop: {
        title: "Sistem",
      },
      permission: "Bildirim izni",
      refreshAccessibility: "Bildirim iznini yenile",
      playSound: "Ses çal",
      playSoundHint: "Masaüstü bildirimi geldiğinde ses çal",
      test: "Test bildirimi",
      testHint: "Bu ayarları kullanarak bir bildirim gönderin",
      permissionRequired: "Testten önce bildirim erişimine izin ver",
      send: "Gönder",
      sending: "Gönderiliyor...",
      sentTitle: "Test bildirimi gönderildi",
      sentDescription: "Amble bildirimi işletim sistemine iletti.",
      sendFailedTitle: "Test bildirimi gönderilemiyor",
      scopeHint:
        "Bu cihazda sizi neyin rahatsız edeceğini seçin. Diğer cihazlarınız kendi ayarlarını korur.",
      info: "Bir konuşmanın uyarıları, görünür ve odaklanmış durumdayken sessiz kalır. Sistem bildirim izinleri hâlâ geçerlidir.",
      permissionsLink: "İzinleri Aç",
      mode: {
        title: "Beni bilgilendir",
        mine: {
          label: "Yalnızca istemlerim",
          description:
            "Sıraya alınmış istemler dahil, yalnızca bu cihazdan gönderilen istemler sizi uyarır. Aşağıdan hangi etkinlikleri seçin.",
        },
        all: {
          label: "Tüm aktivite",
          description:
            "Tüm istemlerin yanı sıra dikkat edilmesi gereken terminaller ve başlatılamayan uygulamalar da sizi uyarır. Aşağıdan hangi etkinlikleri seçin.",
        },
        off: {
          label: "Kapalı",
          description:
            "Bu cihazdaki etkinlik uyarılarını kapatır. Güncellemeler, hatalar ve izin istekleri Amble'de görünür kalır.",
        },
      },
      sound: {
        title: "Ses ve test",
      },
      delivery: {
        title: "Teslimat durumu",
        disconnected:
          "Bildirim değişikliklerini uygulamak için bu bilgisayarı yeniden bağlayın.",
        oldHost:
          "Bildirim ayarlarını kullanmak için bu bilgisayarın Amble ana bilgisayarını güncelleyin.",
      },
      digest: {
        title: "Özetleri bitir",
        scopeHint:
          "Rutin olarak bitirilen işler bu cihazda gruplanır. Diğer cihazlarınız kendi ayarlarını korur.",
        enabled: {
          label: "Grubun işi bitti",
          hint: "Bitmiş temsilci uyarılarını tek bir özette birleştirir. İzin talepleri, arızalar ve terminalin dikkati her zaman anında ulaşır.",
        },
        interval: {
          label: "Özeti her defasında gönder",
          option: "Her {{minutes}} dakikada bir",
        },
        summary: {
          title: "{{count}} tamamlama",
          more: "+{{count}} tane daha",
          truncated: "Daha önceki bildirimler bu özete dahil edilmedi.",
        },
      },
    },
    hostSections: {
      projects: "Projeler",
      connections: "Bağlantılar",
      agents: "Temsilciler",
      tools: "Araçlar ve istemler",
      agentProfiles: "Temsilci profilleri",
      metadata: "Meta veriler",
      voice: "Ses",
      workspaces: "Çalışma alanları",
      providers: "Sağlayıcılar",
      usage: "Kullanım",
      terminals: "Terminaller",
      plugins: "Eklentiler",
      host: "Genel Bakış",
      daemon: "Şeytan",
      startup: {
        label: "Başlangıçta Amble'yi açın",
        hint: "Bu bilgisayarda oturum açtığınızda Amble dosyasını açın",
        loading: "Başlangıç ​​ayarı yükleniyor...",
        saving: "Kaydediliyor...",
        development: "Yüklü masaüstü uygulamasında kullanılabilir",
        approval:
          "macOS Sistem Ayarları > Genel > Giriş Öğeleri'nde Amble'ye izin ver",
        blocked:
          "Windows Ayarlar > Uygulamalar > Başlangıç'ta Amble'yi etkinleştirin",
        loadFailed:
          "Başlangıç ​​ayarı yüklenemedi. Tekrar deneyin. (DESKTOP_STARTUP_READ_FAILED)",
        saveFailed:
          "Başlangıç ​​ayarı değiştirilemedi. Tekrar deneyin. (DESKTOP_STARTUP_SAVE_FAILED)",
        retry: "Yeniden Dene",
      },
      providerUpdates: {
        title: "Sağlayıcı CLI güncellemeleri",
        label: "Sağlayıcı CLI'ları otomatik olarak güncelle",
        hint: "Her 5 saatte bir kontrol edin ve bu bilgisayara Amble-desteklenen güncellemeleri yükleyin. Çalışan oturumlar ve özel CLI komutlar değişmeden kalır.",
        loading: "Bu bilgisayarın güncelleme ayarı yükleniyor…",
        saving: "Kaydediliyor…",
        offline:
          "Otomatik güncellemeleri değiştirmek için bu bilgisayara bağlanın.",
        unavailable:
          "Bu bilgisayarın güncelleme ayarı yüklenemedi. Tekrar denemek için yeniden bağlanın.",
        failed:
          "Otomatik güncellemeler kaydedilemedi. Tekrar deneyin. (PROVIDER_AUTO_UPDATE_SAVE_FAILED)",
        lastChecked: "Son kontrol edilen {{time}}.",
        status: {
          updated: "{{providers}} güncellendi.",
          upToDate: "Desteklenen tüm CLI'ler günceldir.",
          noneChecked: "Kurulu hiçbir CLI güncelleme bildiremez.",
          failed:
            "{{provider}} güncellenemedi. Ayarlar > AI ve aracılar'ı açın ve orada güncelleyin. ({{reason}})",
          failedUnknown:
            "Bir sağlayıcı CLI güncellenemedi. Ayarlar > Yapay Zeka ve aracılar'ı açın ve güncellemeyi burada deneyin.",
        },
      },
      extensions: "Uzantılar",
      webAccess: {
        connectionDisabled:
          "Web bağlantıları devre dışı. Eşleştirme bağlantılarını ve hesap bulmayı kullanmak için Web Erişimi'ni açın.",
        activationFailed:
          "Web bağlantıları etkinleştirilemedi. Bu bilgisayarın geçiş başlatma ayarlarını kontrol edin ve yeniden deneyin.",
        on: "Web Erişimine izin verilir. Aktarıcının kullanılabilirliği bu bilgisayarın ayarlarına ve bağlantısına bağlıdır.",
        off: "Web Erişimi engellendi. Bu bilgisayara Amble geçiş bağlantıları devre dışı bırakıldı.",
        loading: "Web erişimi yükleniyor…",
        failed: "Ana makineye ulaşılamıyor.",
        title: "Web Erişimi",
        label: "Web Erişimi",
        readOnlyOn: "Web Erişimine izin verildi",
        readOnlyOff: "Web Erişimi engellendi",
        confirmTitle: "Web bağlantısı kesilsin mi?",
        confirmMessage:
          "Bu, röleyi durdurur ve bu bilgisayara ağ dışı erişimi kaldırır. Eşleştirilen cihazların aynı yerel ağda olması gerekir. Web erişimini buradan tekrar açabilirsiniz.",
        confirmAction: "Bağlantıyı kes",
      },
      lockedHost: {
        title: "Bu bilgisayar kilitlendiğinde",
        label: "Uzak aracının kilitliyken çalışmasına izin ver",
        desktopLabel: "Kilitliyken uzak masaüstüne izin ver",
        desktopHint:
          "macOS izin verdiğinde masaüstü erişimi olan cihazların kilit ekranını görüntülemesine ve kontrol etmesine izin verin. Mac şifreniz hâlâ gerekli. Amble'yi çalışır durumda tutun ve Mac'inizi uyanık tutun.",
        locked: "Bilgisayar şu anda kilitli",
        unlocked: "Bilgisayarın kilidi şu anda açık",
        loading: "Ana makine durumu yükleniyor…",
        enabled: "Etkinleştirilmiş",
        disabled: "Engelli",
        failed: "Ana makineye ulaşılamıyor.",
      },
      mcp: "Araçlar",
      skills: "Beceriler",
      integrations: "Bağlantılar",
      addons: "Eklentiler",
      performance: "Performans",
      network: "Ağ",
      containers: "Konteynerler",
      remoteDesktop: "Uzak Masaüstü",
      pairDevice: "Eşleştirilen Cihazlar",
    },
    plugins: {
      gallery: {
        tabs: {
          installed: "Yüklü",
          installedCount: "Yüklendi · {{count}}",
          browse: "Göz at",
        },
        search: {
          installed: "Arama yüklendi",
          browse: "Eklentilerde ara",
          clear: "Aramayı temizle",
        },
        filters: {
          category: "Kategori",
          allCategories: "Tüm kategoriler",
          sort: "Sırala",
          popular: "En çok yüklü",
          recent: "Yakın zamanda güncellendi",
          name: "Ad",
        },
        sections: {
          updates: "Güncellemeler",
          installed: "Yüklü",
          featured: "Öne Çıkanlar",
          all: "Tüm eklentiler",
          overview: "Genel Bakış",
          details: "Ayrıntılar",
        },
        installs: "{{installs}} yükleme",
        installs_one: "{{installs}} yükleme",
        menu: "Daha fazla eklenti eylemi",
        actions: {
          install: "Yükle",
          installing: "Yükleniyor…",
          installed: "Yüklü",
          retry: "Yeniden Dene",
          update: "Güncelle",
          updating: "Güncelleniyor…",
          autoUpdate: "Otomatik olarak güncelle",
          updateAll: "Tümünü güncelle",
          turnOn: "Aç",
          turnOnAll: "Eklentileri etkinleştir",
          turnOff: "Eklentileri kapat",
          installFromSource: "Kaynaktan yükle",
          submit: "Bir eklenti gönderin",
          repository: "Depo",
          showMore: "Daha fazla göster",
          browse: "Eklentilere göz atın",
          reportBug: "Hata bildir",
          viewOnNpm: "npm tarihinde görüntüle",
          sponsor: "Sponsor",
          sponsorPlatforms: {
            github: "GitHub tarihinde sponsor olun",
            kofi: "Ko-fi desteği",
            buymeacoffee: "Bana Bir Kahve Al",
            opencollective: "Open Collective'e sponsor olun",
            patreon: "Patreon'da destek",
            polar: "Polar'da sponsor",
            liberapay: "Liberapay'de bağış yapın",
            paypal: "PayPal aracılığıyla bağış yapın",
          },
        },
        off: {
          title: "Eklentiler {{host}} tarihinde kapalı",
        },
        empty: {
          noMatches: "Hiçbir eklenti eşleşmiyor",
        },
        directory: {
          errorTitle: "Eklenti dizini yüklenemiyor",
          update: "Eklentilere göz atmak için bu ana bilgisayarı güncelleyin",
        },
        install: {
          title: "{{name}} yüklensin mi?",
          sourceTitle: "Kaynaktan yükle",
          author: "Yazar",
          source: "Kaynak",
          version: "Sürüm",
          warningTitle: "{{host}} üzerinde erişiminizle çalışır",
          warningDescription:
            "Eklentiler korumalı alana alınmamıştır. Yalnızca güvendiğiniz kodu yükleyin.",
          turnsOn:
            "Eklentiler korumalı alana alınmamıştır. Yükleme aynı zamanda eklentileri de açar.",
          reviewNotesWarning:
            "Bu sürümde {{count}} inceleme notu var. Kurulumdan önce Puan Kartını kontrol edin.",
        },
        update: {
          updated: "{{name}} güncellendi",
          updatedMany: "{{count}} eklenti güncellendi",
        },
        details: {
          license: "Lisans",
          updated: "Güncellendi",
          published: "Yayınlandı",
          compatibility: "Uyumluluk",
          platforms: "Platformlar",
          platformNames: {
            desktop: "Masaüstü",
            web: "ağ",
            mobile: "Mobil",
            ios: "iOS",
            android: "Android",
          },
          openImage: "Resmi aç",
          author: "Yazar",
          morePlugins: "{{count}} eklenti",
        },
        page: {
          tabs: {
            settings: "Ayarlar",
            overview: "Genel Bakış",
            scorecard: "Puan kartı",
            updates: "Güncellemeler",
            updatesCount: "Güncellemeler · {{count}}",
            details: "Ayrıntılar",
          },
          updateHostRequired:
            "Eklenti puan kartlarını ve revizyon geçmişini görüntülemek için Amble ana makinenizi güncelleyin.",
          scorecard: {
            notice:
              "{{version}} sürümünün otomatik ve yapay zeka destekli incelemesi. Başarılı bir inceleme bir güvenlik garantisi değildir.",
            reviewPolicy: "Politikayı inceleyin",
            health: "Sağlık",
            review: "İnceleme",
            healthGrades: {
              excellent: "Harika",
              good: "İyi",
              fair: "Adil",
              low: "Düşük",
            },
            reviewStatuses: {
              passed: "başarılı",
              passed_with_notes: "Notlarla geçti",
              unreviewed: "İncelenmedi",
            },
            signals: {
              hygiene: "Hijyen",
              maintenance: "Bakım",
              responsiveness: "Duyarlılık",
              adoption: "Evlat edinme",
            },
            groups: {
              notes: "Notları inceleyin",
              passed: "başarılı",
              capabilities: "Yetenekler ve Erişim",
            },
            noIssues: "{{version}} sürümünün incelenmesinde sorun bulunamadı.",
            notesCount:
              "{{count}} sürüm {{version}} için inceleme notları bulundu.",
            unreviewedSummary:
              "Bu sürüm henüz tam yapılandırılmış incelemeyi tamamlamadı.",
            reviewPr: "PR'u İncele",
            baselineTitle: "{{date}} tarihinde incelendi",
            baselineBody:
              "Bu liste, yapılandırılmış puan kartları etkinleştirilmeden önce kayıt defteri incelemesinden geçti.",
          },
          updates: {
            currentPin: "Geçerli pin",
            githubRelease: "GitHub yayın",
            commitSnapshot: "Anlık görüntüyü kaydet",
            npmPackage: "npm paket",
            viewAllReleases: "GitHub tarihindeki tüm yayınları görüntüle",
            viewRepository: "Depoyu görüntüle",
          },
          related: {
            title: "İlgili eklentiler",
          },
        },
        missing: "Bu eklenti yüklü değil veya listelenmemiş",
      },
      title: "Eklentiler",
      screens: {
        open: "Aç",
        offline: "Eklenti ayarlarını açmak için bu ana bilgisayara bağlanın.",
        update:
          "Eklenti ayarlarını kullanmak için bu ana bilgisayarı güncelleyin.",
        unavailable: "Bu eklenti ayarları ekranı kullanılamıyor.",
        backToPlugins: "Eklentilere geri dön",
      },
      clientExecution: {
        promptTitle: "Bu uygulamada eklentiye izin verilsin mi?",
        promptDescription:
          "Bu eklenti Amble'de korumalı alanda olmayan kodu çalıştırır ve bağlı ana bilgisayarlarınıza ulaşabilir. Yalnızca güvendiğiniz eklentilere izin verin.",
        pluginLabel: "Eklenti",
        hostLabel: "Ev sahibi",
        queueProgress: "{{step}} / {{total}}",
        allow: "İzin Ver",
        decline: "İzin verme",
        blockedBadge: "engellendi",
        blockedTitle: "Bu cihazda engellendi",
        blockedDescription:
          "Bu eklenti ana bilgisayarda çalışır ancak uygulama kodu burada engellenmiştir.",
        surfaceBlocked: "Bu eklentinin uygulama kodu bu cihazda engellendi.",
        allowAction: "Bu cihazda izin ver",
        blockAction: "Bu cihazda engelle",
        allowedToast: "Bu cihazda {{name}} izin verildi",
        blockedToast: "Bu cihazda {{name}} engellendi",
      },
      trustedTitle: "Eklentiler güvenilir kodlardır",
      trustedDescription:
        "Bu ana bilgisayarda ve uygulamanın içinde korumalı alan oluşturmadan çalışırlar. Yalnızca güvendiğiniz kodu yükleyin.",
      globalTitle: "Eklentiler",
      globalHint: "Yapılandırılmış her eklenti için genel anahtar",
      sourceLabel: "Eklenti kaynağı",
      sourcePlaceholder: "sahip/bilgi, dizin, Git URL veya npm paketi",
      docs: "Dokümanlar",
      install: "Eklentiyi yükle",
      installing: "Yükleniyor…",
      logs: {
        action: "Günlükler",
        title: "Günlükler: {{name}}",
        loading: "Günlükler yükleniyor…",
        refresh: "Yenile",
        refreshing: "Yenileniyor…",
        errorTitle: "Eklenti günlükleri yüklenemiyor",
        empty: "Henüz eklenti çıktısı yok",
      },
      status: {
        running: "Çalışıyor",
        disabled: "engelli",
        failed: "başarısız",
      },
      actions: {
        menu: "{{name}} için eylemler",
        settings: "Ayarlar",
        reload: "Yeniden yükle",
        reloading: "Yeniden yükleniyor…",
        enable: "Olanak vermek",
        enabling: "Etkinleştiriliyor…",
        disable: "Devre dışı bırakmak",
        disabling: "Devre dışı bırakılıyor…",
        remove: "Kaldır",
        removing: "Kaldırılıyor…",
      },
      feedback: {
        installed: "{{name}} Yüklendi",
        reload: "Yeniden yüklendi {{name}}",
        enable: "Etkinleştirildi {{name}}",
        disable: "Devre dışı bırakıldı {{name}}",
        remove: "Kaldırıldı {{name}}",
        kept: "{{name}} tutuldu",
        globalEnabled: "Eklentiler etkin",
        globalDisabled: "Eklentiler devre dışı bırakıldı",
      },
      removeConfirmTitle: "{{name}} kaldırılsın mı?",
      removeConfirmMessage: "Bu ana makinedeki indirme ve ayarlar silinir.",
      removeConfirmLocalMessage: "Ayarları silinir. Klasörü diskte kalır.",
      states: {
        offlineTitle: "Eklenti ana bilgisayarı çevrimdışı",
        offlineDescription:
          "Eklentilerini yönetmek için bu ana bilgisayara yeniden bağlanın.",
        updateTitle: "Eklentileri yönetmek için bu ana bilgisayarı güncelleyin",
        sourceUpdateTitle:
          "Eklentileri yüklemek için bu ana bilgisayarı güncelleyin",
        loading: "Eklentiler yükleniyor…",
        errorTitle: "Eklentiler yüklenemiyor",
        retry: "Yeniden Dene",
        empty: "Hiçbir eklenti yapılandırılmadı",
        emptyTool: "Hiçbir araç uzantısı yüklü değil",
        emptyInterface: "Arayüz eklentisi yüklü değil",
      },
      types: {
        all: "Tümü",
        tool: "Araç uzantıları",
        interface: "Arayüz eklentileri",
        unknown: "Eklenti",
      },
      typeHint:
        "Araç uzantıları aracı eylemleri ekler. Arayüz eklentileri ekranlar ve kontroller ekler. Both güvenilir koddur.",
      filterLabel: "Tür",
      discover: {
        title: "Keşfetmek",
        hint: "Uzantılara ve topluluk eklentilerine göz atın. Listeleme kodu yüklemez veya etkinleştirmez.",
      },
      details: {
        action: "Ayrıntılar",
        title: "Eklenti ayrıntıları: {{id}}",
        status: "Durum: {{status}}",
        agentTools: "{{count}} aracı eylemi",
        ownerOnly:
          "Aracı eylemleri Tam Erişim yetkisini kullanır. Geliştirici ve yalnızca uygulama oturumları reddedilmiş olarak kalır.",
        trust: "Yüklenen eklentiler bu bilgisayarda güvenilir kod çalıştırır.",
      },
      sourceHint: "Yüklenecek kaynağı girin.",
    },
    metadataGeneration: {
      title: "Meta veri oluşturma",
      description:
        "Amble'nin çalışma alanı başlıkları, dal adları, taahhüt mesajları ve çekme isteği taslakları için kullandığı modeli ve talimatları seçin",
      selection: "Model seçimi",
      automatic: "Otomatik",
      preferred: "Elle",
      automaticHint: "Amble hızlı bulunabilen bir modeli seçer",
      preferredHint: "Amble'nin kullandığı modeli seçin",
      model: "Model",
      modelHint:
        "Sadece bu model kullanılmaktadır. Başarısız olursa, Amble başka bir modeli denemez",
      instructions: "Talimatlar",
      instructionsHint:
        "Bu ana makinede oluşturulan tüm meta verilere uygulandı",
      instructionsPlaceholder:
        "Örnek: Basitleştirilmiş Çince yazın. Başlıklar ve taahhütler arasında ifadelerin tutarlı olmasını sağlayın. Uzun tire kullanmayın.",
      docs: "Dokümanlar",
      saveError: "Meta veri oluşturma güncellenemiyor",
    },
    voice: {
      offline: "Sesi yapılandırmak için bu ana bilgisayara bağlanın.",
      updateHost: "Sesi yapılandırmak için ana bilgisayarı güncelleyin.",
      saveError: "Ses ayarları güncellenemiyor",
      provider: "Sağlayıcı",
      providers: {
        local: "Yerel",
        openai: "OpenAI",
      },
      voice: "Ses",
      save: "Kaydet",
      retry: "Yeniden Dene",
      cancel: "Vazgeç",
      model: "Model",
      language: "Dil",
      languagePlaceholder: "Otomatik algılama",
      setBy: "Bu bilgisayardaki bir ortam değişkeni tarafından ayarlandı",
      unknownProvider: "{{provider}} yapılandırmak için uygulamayı güncelleyin",
      sites: {
        dictationStt: "Konuşmayı metne dönüştürme",
        voiceModeStt: "Dinliyor",
        voiceModeTts: "Konuşuyor",
      },
      dictation: {
        title: "Dikte",
        enabled: "Dikte",
        enabledHint: "Yazmak yerine mesaj kutusuna konuşun",
      },
      voiceMode: {
        title: "Ses modu",
        info: "Ses modu söylediklerinizi yazıya döker ve temsilci yanıtlarını yüksek sesle okur.",
        enabled: "Ses modu",
        enabledHint: "Temsilcilerinizle eller serbest konuşun",
      },
      openai: {
        apiKey: "API anahtarı",
        apiKeyHint: "Ana makineye kaydedildi ve bir daha asla gösterilmedi.",
        keyPlaceholder: "sk-...",
        savedKeyPlaceholder: "Kaydedildi",
        missingKey: "API anahtarı eksik",
        baseUrl: "Baz URL",
        baseUrlHint:
          "OpenAI uyumlu sunucular için. OpenAI kullanmak için boş bırakın.",
      },
      models: {
        loading: "Ses modelleri yükleniyor...",
        loadError: "Yerel modeller yüklenemedi",
        none: "Mevcut model yok",
        downloaded: "İndirildi",
        inUse: "Kullanımda",
        recommended: "Önerilen",
        download: "İndirmek",
        downloadAction: "{{label}} İndir",
        downloading: "İndiriliyor...",
        downloadingPercent: "İndiriliyor: %{{percent}}",
        extracting: "Çıkarılıyor...",
        delete: "Sil",
        deleteAction: "{{label}}'ı sil",
        deleteTitle: "{{label}} silinsin mi?",
        deleteMessage:
          "Bu {{size}}'ı serbest bırakır. Daha sonra tekrar indirebilirsiniz.",
        languages: "{{label}} dil",
        moreLanguages: "{{languages}} ve {{count}} tane daha",
      },
      speed: "Hız",
      localVoice: {
        option: "{{name}} · {{language}}, {{gender}}",
        languages: {
          american: "Amerikan İngilizcesi",
          british: "İngiliz İngilizcesi",
          spanish: "İspanyol",
          french: "Fransızca",
          hindi: "Hintçe",
          italian: "İtalyan",
          japanese: "Japonca",
          portuguese: "Portekizce",
          chinese: "Çince",
        },
        addonHint:
          "Telaffuz eklentisi sayesinde kulağa doğal geliyor. Bu olmadan, Amble İngilizce telaffuzlu Latin alfabesiyle yazılan metinleri okur ve Hintçe alfabeyi okuyamaz.",
        unsupportedHint:
          "Japonca ve Çince henüz desteklenmiyor. Amble İngilizce telaffuzlu Latin harfli metni okuyor ve bu alfabeyi okuyamıyor.",
        genders: {
          female: "dişi",
          male: "erkek",
        },
      },
      hostedSection: "Barındırılan ses",
      hostedNoComputer:
        "Barındırılan ses iznini görmek için bir bilgisayar bağlayın.",
      hostedUnknown: "Bu bilgisayar, barındırılan ses iznini bildirmiyor.",
      hostedUnlimited: "{{computerName}} planınıza dahil.",
      hostedRemaining: "{{computerName}} için {{minutes}} dakika kaldı.",
      hostedExhausted: "{{computerName}} için barındırılan ses süresi kalmadı.",
      permissionRequired:
        "Ses ayarları, bu bilgisayarda bilgisayar yönetimi erişimine ihtiyaç duyuyor.",
      loadError: "Ses ayarları yüklenemedi",
      modeSection: "Ses modu",
      dictationSection: "Dikte",
      thisDeviceSection: "Bu cihaz",
      computerSection: "Bilgisayar: {{computerName}}",
      computerSectionNone: "Bilgisayar",
      needsUpdate: "Bu bilgisayarın güncellenmesi gerekiyor",
      ownerRequired: "Ses ayarları bu bilgisayarda Tam Erişim gerektirir.",
      offlineLastKnown:
        "Bilgisayar çevrimdışı. Bilinen son ses ayarları gösteriliyor; bunları değiştirmek için yeniden bağlanın.",
      audioSection: "Ses",
      audioReady: "Bu cihazda ses çıkışı mevcuttur.",
      audioUnavailable: "Bu pencerede ses çıkışı mevcut değildir.",
      dictationRow: "Dikte",
      dictationRowHint: "Mikrofon düğmesiyle besteciye dikte edin.",
      modeLabel: "Ses modu",
      modeHint: "Besteciden boşta kalan bir ajanla konuşun.",
      active: "Kullanımda",
      available: "Mevcut",
      unavailable: "Kullanılamıyor",
      deviceNote:
        "Dikteyi veya Ses modunu ilk başlattığınızda sisteminiz tarafından mikrofon erişimi istenir. Hiçbir şey otomatik olarak etkinleştirilmez.",
      testAudio: "Sesi test et",
      testAudioHint: "Bu cihazın hoparlörlerinden kısa bir ses tonu çalın.",
    },
    general: {
      title: "Genel",
      sending: "GÖNDERİLİYOR",
      setup: {
        label: "İlk çalıştırma kurulumu",
        description:
          "Görünüm, sağlayıcılar, projeler ve telefon eşleştirmeyi tekrar gözden geçirin",
        action: "Kurulumu tekrar göster",
      },
      botsLayout: {
        label: "Bots düzeni",
        description:
          "Yeni olan, tahtalar, döşemeler, alanlar ve araçlarla yeniden tasarlanan Bots'dir. Eski, önceki düzendir. Bu cihazda hemen geçerlidir.",
        new: "Yeni",
        legacy: "Miras",
      },
      pluginExecutionBypass: {
        label: "Eklentileri sormadan çalıştırın",
        description:
          "Bağlı herhangi bir ana bilgisayar Amble içinde eklenti kodunu çalıştırabilir ve diğer ana bilgisayarlarınıza erişebilir",
        confirmTitle: "Eklentileri sormadan mı çalıştırıyorsunuz?",
        confirmMessage:
          "Bağlı herhangi bir ana bilgisayar, Amble içinde eklenti kodunu çalıştırabilir ve diğer bağlı ana bilgisayarlarınıza erişebilir. Bunu yalnızca bağlandığınız her ana bilgisayara güveniyorsanız açın.",
        confirmAction: "Aç",
      },
      browserData: {
        title: "Tarayıcı verileri",
        profilesTitle: "Tarayıcı profilleri",
        siteData: "Çerezler ve site verileri",
        description:
          "Aynı profili kullanan sekmeler, oturum açma işlemlerini ve site verilerini paylaşır",
        defaultHint: "Yeni tarayıcı sekmeleri tarafından kullanılıyor",
        defaultWithTabsHint:
          "Yeni tarayıcı sekmeleri tarafından kullanılıyor · {{count}} açık",
        openTabs: "{{count}} açık",
        clear: "Tarayıcı verilerini temizle",
        clearData: "Verileri temizle",
        clearing: "Temizleniyor...",
        profileActions: "{{name}} için eylemler",
        edit: "Düzenle",
        remove: "Kaldır",
        editProfileTitle: "Profili düzenle",
        nameLabel: "Ad",
        colorLabel: "Renk",
        confirmTitle: "Tarayıcı verileri temizlensin mi?",
        confirmMessage:
          "Sitelerde oturum kapatılacak ve açık tarayıcı sekmeleri yeniden yüklenecek.",
        confirmProfileClearTitle: "{{name}} için veriler temizlensin mi?",
        confirmProfileClearMessage:
          "Sitelerde oturum kapatılacak ve {{name}} kullanılarak açılan sekmeler yeniden yüklenecek.",
        confirmRemoveTitle: "{{name}} profili kaldırılsın mı?",
        confirmRemoveMessage:
          "Bu, çerezleri, önbelleği ve site verilerini diskten kalıcı olarak siler.",
        confirmRemoveWithTabsMessage:
          "Bu, çerezleri, önbelleği ve site verilerini diskten kalıcı olarak siler. Bu profili kullanan {{count}} açık tarayıcı sekmeleri kapatılacak.",
        success: "Tarayıcı verileri temizlendi",
        error: "Tarayıcı verileri temizlenemiyor",
        removeSuccess: "{{name}} kaldırıldı",
        removeError: "Tarayıcı profili kaldırılamıyor",
      },
      defaultSend: {
        label: "Varsayılan gönderme",
        descriptions: {
          interrupt:
            "Aracı çalışırken Enter kesintiye uğrar. Command/Ctrl+Enter kuyrukları.",
          steer:
            "Temsilci çalışırken Enter aktif dönüşü yönlendirir. Command/Ctrl+Enter kuyrukları.",
          queue:
            "Aracı çalışırken kuyruklara girin. Command/Ctrl+Enter gönderilir.",
        },
        commandEnterDescriptions: {
          interrupt:
            "Aracı çalışırken, {{modifier}}+Enter kesintiye uğrar. Enter yeni bir satır ekler.",
          steer:
            "Temsilci çalışırken, {{modifier}}+Enter aktif dönüşü yönlendirir. Enter yeni bir satır ekler.",
          queue:
            "Aracı çalışırken, {{modifier}}+Kuyruklara girin. Enter yeni bir satır ekler.",
        },
        options: {
          interrupt: "Yarıda Kes",
          steer: "Yönlendir",
          queue: "Sıraya al",
        },
        nativeHint:
          "Aracı çalışırken Gönder'in ne yapacağını seçin. Göndermek için Gönder'e dokunun.",
      },
      sendShortcut: {
        label: "Kısayol gönder",
        options: {
          enter: "Girmek",
          "mod-enter": "{{modifier}}+Giriş",
        },
      },
      serviceUrls: {
        options: {
          ask: "Sormak",
          inApp: "Amble içinde",
          external: "Harici tarayıcı",
        },
        label: "Bağlantıları açma",
        description:
          "Komut dosyalarının URL çalıştırıldığı ve Amble tarayıcı sekmesinde yeni bir pencere açan bağlantıların bulunduğu yere gidin",
      },
      terminalScrollback: {
        label: "Terminal geri kaydırma",
        description: "Yerleşik terminal arabelleğinde tutulan hatlar",
        accessibilityLabel: "Terminal geri kaydırma çizgileri",
        error: "{{min}} ile {{max}} arasında tam sayıda satır girin.",
      },
      autoExpandReasoning: {
        label: "Her zaman akıl yürütmeyi genişletin",
        description:
          "Temsilci düşüncesini ve düşünce zinciri bloklarını varsayılan olarak tamamen genişletilmiş olarak göster",
      },
      chatDisplay: {
        label: "Sohbet ekranı",
        description:
          "Sohbette bir temsilcinin ne kadar işinin olduğu gösteriliyor",
        options: {
          full: "Tam dolu",
          collapseToolCalls: "Araç çağrılarını daralt",
          collapseTurns: "Dönüşleri daralt",
        },
        accessibilityLabel: "Sohbet ekranı: {{value}}",
      },
      language: {
        label: "Dil",
        description: "Uygulama dili",
        options: {
          system: "Sistem",
          ar: "Arapça",
          en: "İngilizce",
          es: "İspanyol",
          fr: "Fransızca",
          ja: "Japonca",
          ko: "Korece",
          ptBR: "Brezilya Portekizcesi",
          ru: "Rusça",
          zhCN: "Basitleştirilmiş Çince",
        },
      },
      showThinking: {
        label: "Düşünceyi göster",
        description:
          "Desteklendiğinde gerekçe özetlerini isteyin ve gösterin. İstekler yeni yanıtlar için geçerlidir.",
      },
      syncSection: "Senkronizasyon",
      preview: {
        title: "Önizleme",
        scope:
          "Boşta kalan önizlemeleri kapatın ve {{computerName}} üzerinde barındırılan uygulamaları durdurun. Hareketsizlik nedeniyle otomatik kapatmayı asla devre dışı bırakmaz.",
        local: "LAN boşta kalma süresi sınırı",
        localHint: "Bu bilgisayar ve doğrudan bağlantılar. Varsayılan: 2 saat.",
        relay: "Röle boşta kalma süresi sınırı",
        relayHint: "Röle aracılığıyla bağlantılar. Varsayılan: 30 dakika.",
        compatibility: "Görüntüleyici uyumluluğu",
        olderViewers:
          "Daha yaşlı izleyiciler kendi daha kısa izleme limitlerini koruyabilirler. Ana bilgisayar temizliği şu ayarları kullanır; mevcut eşleştirmeler korunur.",
        never: "Asla",
        minutes: "{{count}} dakika",
        hours_one: "{{count}} saat",
        hours_other: "{{count}} saat",
        disconnected:
          "Önizleme süresi sınırlarını değiştirmek için {{computerName}}'a bağlanın.",
        loading: "Önizleme süresi sınırları yükleniyor…",
        saving: "Önizleme süresi sınırları kaydediliyor…",
        updateRequired:
          "Önizleme süresi sınırlarını değiştirmek için {{computerName}}'da Amble'ü güncelleyin.",
        ownerRequired:
          "Yalnızca {{computerName}}'a Tam Erişimi olan kişiler Önizleme süresi sınırlarını değiştirebilir.",
        saveFailed:
          "Önizleme süresi sınırları kaydedilemedi. Bilgisayar bağlantısını kontrol edip tekrar deneyin. PREVIEW_IDLE_SAVE_FAILED",
      },
    },
    diagnostics: {
      title: "Teşhis",
      testAudio: "Sesi test et",
      playTest: "Testi oyna",
      playing: "Oynanıyor...",
      playbackFailed: "Oynatma başarısız oldu: {{message}}",
      app: {
        title: "Uygulama teşhisi",
        rowTitle: "Uygulama teşhisi",
        rowHint:
          "Bağlantı, arka plan programı, sağlayıcı, masaüstü ve günlük ayrıntılarını toplayın",
        run: "Çalıştır",
        running: "Tanılama çalıştırılıyor...",
        copyLabel: "teşhis",
        copyAccessibility: "Teşhisi kopyala",
        copyFailed: "Teşhis kopyalanamadı",
        refreshAccessibility: "Teşhisi yenile",
        refreshingAccessibility: "Teşhis yenileniyor",
        progress: {
          client: "Müşteri",
          desktop: "Masaüstü",
        },
      },
      errorHistory: {
        quickUnresolvedCount: "Çözümlenmemiş ({{count}})",
        quickAllCount: "Tüm sayılar ({{count}})",
        title: "Hata geçmişi",
        rowTitle: "Cihaz başına hata geçmişi",
        rowHint:
          "Eşleştirme, derlemeler, önizlemeler, izinler ve uygulamanın kendisinden kaynaklanan hatalar",
        emptyHint:
          "Henüz herhangi bir arıza kaydedilmedi. Burada zamanları ve kodlarıyla ilgili sorunlar ortaya çıkıyor.",
        open: "Görüş",
        summary: "{{count}}, {{devices}} cihazda kaydedildi",
        latest: "En yeni: {{code}}, {{time}}",
        deviceHint: "{{device}} · {{kind}} · {{count}} girişler",
        entryMeta: "{{severity}} · {{state}} · {{time}}",
        copied: "Hata ayrıntıları kopyalandı",
        copiedAll: "Hata geçmişi kopyalandı",
        copyFailed: "Hata geçmişi kopyalanamadı",
        copyAll: "Düzenlenen kopya",
        clearDeviceLabel: "Net",
        clearDevice: "{{device}} için hata geçmişini temizle",
        clearAll: "Hata geçmişini temizle",
        filterAll: "Tümü",
        filterDevice: "Cihaz",
        filterCode: "Kod",
        filterResolution: "Durum",
        filterDate: "Tarih",
        severity: {
          info: "Bilgi",
          warning: "Uyarı",
          error: "Hata",
          fatal: "Ölümcül",
        },
        resolution: {
          all: "Tümü",
          open: "Aç",
          retrying: "Yeniden deneniyor",
          resolved: "Çözülenler",
          dismissed: "Görevden alındı",
          superseded: "Değiştirildi",
        },
        range: {
          all: "Herhangi bir zamanda",
          "24h": "Son 24 saat",
          "7d": "Son 7 gün",
          "30d": "Son 30 gün",
        },
        action: {
          retry: "Yeniden Dene",
          regrant: "Yeniden bağışla",
          restart: "Tekrar başlat",
          copy: "Kopyala",
          resolve: "Çözüldü olarak işaretle",
          dismiss: "Kapat",
          reopen: "Yeniden aç",
        },
        followUpRetry: "Başarısız olan eylemi yeniden deneyin.",
        followUpRegrant: "Cihazlar ve Erişim'de tekrar erişim izni verin.",
        followUpRestart:
          "Başarısız olan uygulamayı veya hizmeti yeniden başlatın.",
        recentTitle: "Son sorunlar",
        recentSubtitle: "Bağlantı ve erişim sorunlarını görüntüleyin ve çözün.",
        quickAll: "Tüm sorunlar",
        quickUnresolved: "Çözülmemiş",
        localSource:
          "Bu cihaza kaydedildi. Amble diğer bilgisayarlardan günlük toplamaz.",
        scopedSource:
          "Yalnızca paylaşılan uygulamalarınızdaki sorunlar gösterilir.",
        whatToDoNext: "Bundan sonra ne yapmalı",
        technicalDetails: "Teknik detaylar",
        techCode: "Kod",
        techLocalTime: "Yerel saat",
        techReview: "Paylaşmadan önce bu ayrıntıları inceleyin.",
        copyDetails: "Düzenlenen ayrıntıları kopyala",
        filtersToggle: "Filtreler",
        showAll: "Tüm {{count}} sorunları göster",
        occurrences: "{{count}} kayıtlı olay",
        historyTitle: "Oluşum geçmişi",
        historyHint:
          "Kaydedilen olaylar, en yenisi önce gelecek şekilde. Eski kayıtlar artık saklanmayabilir.",
        moreOccurrences: "Daha fazla olay göster",
        techSession: "Oturum",
        techTransport: "Bağlantı",
        howRetry: "Nasıl yeniden denenir?",
        howRegrant: "Yeniden bağlanma",
        howRestart: "Nasıl yeniden başlatılır",
      },
    },
    about: {
      title: "Hakkında",
      appVersion: "Uygulama sürümü",
      whatsNewHint: "Her sürüm için sürüm notları",
      thisDevice: "Bu cihaz",
      connectedHosts: "Bağlı ana bilgisayarlar",
      offline: "Çevrimdışı",
      versionDiffers: "Sürüm bu cihazdan farklı",
      releaseChannel: {
        label: "Yayın kanalı",
        description:
          "Güncellemeleri daha erken almak ve onları şekillendirmeye yardımcı olmak için Beta'ya geçin",
        stable: "Stabil",
        beta: "Beta",
      },
      autoUpdate: {
        label: "Otomatik güncellemeler",
        options: {
          automatic: "otomatik",
          notify: "Bildir",
          off: "Kapalı",
        },
        descriptions: {
          automatic: "Arka planda güncellemeleri kontrol edin ve indirin",
          notify:
            "Güncellemeleri kontrol edin, ancak yalnızca seçtiğinizde indirin",
          off: "Asla otomatik olarak kontrol etmeyin. Yalnızca Kontrol Et'e tıkladığınızda kontrol edin",
        },
      },
      updates: {
        label: "Uygulama güncellemeleri",
        readyToInstall: "Kuruluma hazır: {{version}}",
        downloadTitle: "Masaüstü güncellemesini indir",
        downloadMessage:
          "Bu, bu bilgisayara Amble güncellemesini indirir ve yükler",
        downloadConfirm: "İndir ve yükle",
        download: "İndirmek",
        downloadTo: "{{version}} İndir",
        downloading: "İndiriliyor...",
        installTitle: "Masaüstü güncellemesini yükle",
        installMessage: "Bu, bu bilgisayardaki Amble dosyasını günceller",
        installConfirm: "Güncellemeyi yükle",
        update: "Güncelle",
        updateTo: "{{version}}'a güncelle",
        installing: "Yükleniyor...",
        check: "Kontrol etmek",
        checking: "Kontrol ediliyor...",
        alertTitle: "Hata",
        alertMessage: "Güncelleme onayı iletişim kutusu açılamıyor.",
        automaticDownload: "Güncellemeleri otomatik olarak indir",
        automaticDownloadDescription:
          "Güncellemeleri arka planda indirin ve yeniden başlattığınızda uygulayın Amble",
      },
    },
    appearance: {
      theme: {
        title: "Tema",
        accessibilityLabel: "Tema: {{value}}",
        options: {
          light: "Açık",
          dark: "Koyu",
          zinc: "Çinko",
          midnight: "Gece yarısı",
          claude: "Claude",
          ghostty: "Hayalet gibi",
          pureBlack: "Saf siyah",
          auto: "Sistem",
          forest: "Orman",
          teal: "turkuaz",
          plum: "Erik",
          rose: "Gül",
        },
      },
      detailLevel: {
        title: "Ayrıntı düzeyi",
      },
      chatOutline: {
        title: "Sohbet Gezintisi",
        description: "İstemlerinizi önizleyin ve önceki mesajlara geçin",
      },
      sidebar: {
        view: {
          title: "Kenar çubuğu görünümü",
          label: "Görüş",
          default: "Varsayılan görünüm",
          unavailable:
            "Seçilen görünüm kullanılamıyor veya devre dışı. Varsayılan görünüm gösteriliyor.",
        },
        header: {
          title: "Başlık",
          description:
            "Kenar çubuğunun üstünde hangi öğelerin hangi sırayla görüneceğini seçin",
        },
        footer: {
          title: "Altbilgi",
          description:
            "Kenar çubuğunun altında hangi satırların hangi sırayla görüneceğini seçin. Proje eklediğinizde simge satırı her zaman gösterilir",
        },
        moveUp: "Yukarı taşı",
        moveDown: "Aşağı taşı",
        description:
          "Bu cihazdaki kenar çubuğunu özelleştirin. Gezinme öğelerini göstermek veya gizlemek için anahtarları, sıralarını değiştirmek için ise okları kullanın.",
      },
      fonts: {
        title: "Yazı tipleri",
        systemDefault: "Sistem varsayılanı",
        interfaceFont: "Arayüz yazı tipi",
        interfaceFontHint:
          "Uygulama genelinde kullanılır. Sistem varsayılanı için boş bırakın",
        interfaceFontAccessibility: "Arayüz yazı tipi ailesi",
        interfaceSize: "Arayüz boyutu",
        interfaceSizeHint: "Gezinme, kontroller ve etiketler için kullanılır",
        interfaceSizeAccessibility: "Arayüz yazı tipi boyutu",
        contentSize: "İçerik boyutu",
        contentSizeHint: "Sohbet metni için kullanılır ve oluşturulur Markdown",
        contentSizeAccessibility: "İçerik yazı tipi boyutu",
        codeFont: "Kod yazı tipi",
        codeFontHint:
          "Kodda, farklarda ve terminal çıkışında kullanılır. Sistem varsayılanı için boş bırakın",
        codeFontAccessibility: "Kod yazı tipi ailesi",
        codeSize: "Kod boyutu",
        codeSizeHint: "Kod, farklar ve terminal çıkışı için kullanılır",
        codeSizeAccessibility: "Kod yazı tipi boyutu",
        searchPlaceholder: "Yazı tiplerini arayın",
        useCustomFont: "Kullan",
        searchSizePlaceholder: "Arama boyutları",
      },
      layout: {
        title: "Düzen",
        contentWidth: "İçerik genişliği",
        contentWidthHint:
          "Sohbetin, bestecinin ve Markdown önizlemenin genişliği",
        contentWidthDefault: "varsayılan",
        contentWidthWide: "Geniş",
        contentWidthFull: "Tam dolu",
        contentWidthCustom: "Özel genişlik · {{width}} piksel",
        pillsPosition: "Hap konumu",
        pillsPositionHint:
          "Görevler, alt aracılar ve değişiklikler nerede bulunur: oluşturucunun üstünde veya sohbetin üstünde",
        pillsPositionBottom: "Besteci üstü",
        pillsPositionTop: "Sohbetin zirvesi",
        contentWidthAccessibility: "Piksel cinsinden içerik genişliği",
        reset: "Sıfırla",
        resetAccessibility: "İçerik genişliğini varsayılana sıfırla",
        contentWidthError:
          "{{min}} ila {{max}} piksel arasında sayısal bir içerik genişliği girin.",
      },
      syntax: {
        title: "Sözdizimi",
        highlightTheme: "Temayı vurgula",
        highlightThemeHint: "Uygulama temasından bağımsız olarak kod renkleri",
        highlightThemeAccessibility: "Temayı vurgula: {{value}}",
        previewAccessibility:
          "İçerik tipografisinin, sözdizimi temasının ve kod yazı tipinin canlı önizlemesi",
        previewContent: "Okunabilir içerik ve kod önizlemesi",
      },
      composerIndicator: {
        title: "Besteci göstergesi",
        label: "Parçalar",
        options: {
          "context-and-usage": "Bağlam ve kullanım",
          context: "Bağlam",
          usage: "Kullanım",
        },
        descriptions: {
          "context-and-usage":
            "Halka: kullanılan bağlam. Sayı: seçilen hesap kullanımı.",
          context: "Zil ve numara: kullanılan bağlam.",
          usage: "Zil sesi ve numara: seçilen hesap kullanımı.",
        },
      },
      terminal: {
        title: "Terminal",
        scope: "Bu cihazdaki görünüm.",
        followCodeFont: "Kod yazı tipini takip edin",
        followCodeSize: "Kod boyutunu takip edin",
        inherit:
          "Temayı veya kod yazı tipini takip etmek için bir alanı boş bırakın. Yazı tipi boyutu: {{minFontSize}}–{{maxFontSize}}. Renkler: #RGB veya #RRGGBB.",
        colors: "Terminal renkleri",
        save: "Terminal görünümünü kaydet",
        reset: "Terminal görünümünü sıfırla",
        importTitle: "Ghostty görünümünü içe aktar",
        chooseFile: "Yapılandırma dosyasını seçin",
        pasteOnDevice:
          "Bu cihaza içe aktarmak için aşağıya yapılandırma metnini yapıştırın.",
        configText: "Hayalet yapılandırma metni",
        review: "İçe aktarmayı inceleyin",
        changes: "Uygulanacak değişiklikler",
        noChanges: "Desteklenen görünüm ayarı bulunamadı.",
        unsupported: "Satır {{line}}: {{key}} desteklenmiyor ve atlanacak.",
        applyImport: "İncelenen görünümü uygula",
        preview: "Terminal görünüm önizlemesi",
        invalidField:
          "Bir yazı tipi ailesi adı, {{minFontSize}} ile {{maxFontSize}} arasında bir boyut veya onaltılık bir renk kullanın.",
        errors: {
          invalidValue:
            "Satır {{line}}: geçersiz görünüm değeri. Uygulamadan önce düzeltin.",
          invalidLine: "Satır {{line}}: beklenen anahtar = değer.",
          tooLarge: "Yapılandırma metni 64 KiB veya daha küçük olmalıdır.",
        },
        status: {
          saved: "Terminal görünümü kaydedildi.",
          saveFailed:
            "Terminal görünümü kaydedilemedi. Düzenlemeleriniz korunur; tekrar deneyin.",
          reviewChanged:
            "Yapılandırma metni değişti. Başvuru yapmadan önce tekrar inceleyin.",
          invalidFields:
            "Kaydetmeden önce işaretli görünüm alanlarını düzeltin.",
          fileFailed:
            "Seçilen dosya okunamadı. Tekrar seçin veya metni yapıştırın.",
          tooLarge: "Yapılandırma metni 64 KiB veya daha küçük olmalıdır.",
        },
        fields: {
          fontFamily: "Terminal yazı tipi",
          fontSize: "Terminal yazı tipi boyutu",
          background: "Arka planda",
          foreground: "Metin",
          cursor: "İmleç",
          cursorAccent: "İmleç metni",
          selectionBackground: "Seçim arka planı",
          selectionForeground: "Seçim metni",
          black: "ANSI 0 - Siyah",
          red: "ANSI 1 - Kırmızı",
          green: "ANSI 2 - Yeşil",
          yellow: "ANSI 3 - Sarı",
          blue: "ANSI 4 - Mavi",
          magenta: "ANSI 5 - Macenta",
          cyan: "ANSI 6 - Camgöbeği",
          white: "ANSI 7 - Beyaz",
          brightBlack: "ANSI 8 - Parlak siyah",
          brightRed: "ANSI 9 - Parlak kırmızı",
          brightGreen: "ANSI 10 - Parlak yeşil",
          brightYellow: "ANSI 11 - Parlak sarı",
          brightBlue: "ANSI 12 - Parlak mavi",
          brightMagenta: "ANSI 13 - Parlak macenta",
          brightCyan: "ANSI 14 - Parlak camgöbeği",
          brightWhite: "ANSI 15 - Parlak beyaz",
        },
      },
    },
    shortcuts: {
      dialogTitle: "Kısayollar",
      searchPlaceholder: "Kısayolları ara",
      unavailableOnMobile:
        "Klavye kısayolları yalnızca masaüstünde kullanılabilir",
      capturePrompt: "Kısayol tuşuna basın...",
      captureIndexPrompt: "1'den 9'a kadar bir sayı ile bitirin.",
      unassigned: "Ayarlanmadı",
      actions: {
        menu: "{{name}} için eylemler",
        done: "Bitti",
        cancel: "Vazgeç",
        bind: "Bağla",
        rebind: "Yeniden bağla",
        clear: "Net",
        reset: "Varsayılana sıfırla",
        resetAll: "Tümünü sıfırla",
        clearSearch: "Aramayı temizle",
      },
      sections: {
        general: "Genel",
        workspaces: "Projeler ve Çalışma Alanları",
        tabsPanes: "Sekmeler ve Bölmeler",
        layout: "Düzen",
        agentInput: "Temsilci Girişi",
        remoteDesktop: "Uzak Masaüstü",
      },
      help: {
        openProject: "Projeyi aç",
        newWorkspace: "Yeni",
        newWorktree: "Yeni çalışma ağacı",
        archiveWorkspace: "Arşiv çalışma alanı",
        newTab: "Yeni sekme",
        closeCurrentTab: "Geçerli sekmeyi kapat",
        jumpToWorkspace: "Çalışma alanına atla",
        switchRecentWorkspace: "Son çalışma alanını değiştir",
        switchRecentWorkspaceReverse: "Son çalışma alanını değiştir (tersine)",
        jumpToTab: "Sekmeye atla",
        previousWorkspace: "Önceki çalışma alanı",
        nextWorkspace: "Sonraki çalışma alanı",
        previousTab: "Önceki sekme",
        nextTab: "Sonraki sekme",
        splitPaneRight: "Bölmeyi sağa böl",
        splitPaneDown: "Bölmeyi aşağı böl",
        focusPaneLeft: "Odak bölmesi sol",
        focusPaneRight: "Odak bölmesi sağa",
        focusPaneUp: "Bölmeyi yukarı odakla",
        focusPaneDown: "Odak bölmesi aşağı",
        moveTabLeft: "Sekmeyi sola taşı",
        moveTabRight: "Sekmeyi sağa taşı",
        moveTabUp: "Sekmeyi yukarı taşı",
        moveTabDown: "Sekmeyi aşağı taşı",
        closePane: "Bölmeyi kapat",
        newTerminal: "Yeni terminal",
        searchFiles: "Dosyaları arayın",
        toggleCommandCenter: "Komuta merkezini değiştir",
        showKeyboardShortcuts: "Klavye kısayollarını göster",
        toggleLeftSidebar: "Sol kenar çubuğunu değiştir",
        toggleRightSidebar: "Explorer kenar çubuğunu aç/kapat",
        toggleBothSidebars: "Her iki kenar çubuğunu da değiştir",
        toggleSettings: "Ayarları değiştir",
        toggleFocusMode: "Odak modunu değiştir",
        cycleTheme: "Döngü teması",
        focusMessageInput: "Mesaj girişine odaklan",
        toggleModelPicker: "Model seçiciyi aç/kapat",
        cycleEffort: "Döngü çabası",
        cycleAgentMode: "Döngü aracısı modu",
        toggleVoiceMode: "Ses modunu değiştir",
        startStopDictation: "Dikteyi başlat/durdur",
        interruptAgent: "Kesinti aracısı",
        sendMessage: "Mesaj gönder",
        queueMessage: "Sıra mesajı",
        muteUnmuteVoiceMode: "Ses modunu kapat/aç",
        switchProject: "Projeyi değiştir",
        closeRemoteDesktop: "Uzak Masaüstünü Kapat",
        exitRemoteDesktopFullscreen: "Tam ekrandan çık",
      },
      helpNotes: {
        showKeyboardShortcuts:
          "Odaklanma bir metin alanında veya terminalde olmadığında kullanılabilir.",
        closeRemoteDesktop:
          "Odaklanmış uzak masaüstü oturumunun bağlantısını keser.",
        exitRemoteDesktopFullscreen: "Uzak masaüstü oturumunu bağlı bırakır.",
      },
    },
    integrations: {
      title: "Entegrasyonlar",
      docs: {
        cli: "CLI doküman",
        openCli: "CLI dokümantasyonunu açın",
      },
      commandLine: {
        title: "Komut satırı",
        description:
          "Ajanları terminalinizden kontrol edin ve komut dosyası yazın",
        accessibilityLabel: "Amble CLI'yi yükleyin",
      },
      beta: "Beta",
      slack: {
        description: "Bağlantı verdiğiniz Slack konuyu okuyun",
      },
      teams: {
        description: "Bağlantı verdiğiniz Microsoft Teams konularını okuyun",
      },
      discord: {
        description:
          "Bir bağlantıdan Discord sunucu mesajını ve yakındaki tartışmayı okuyun",
        tokenLabel: "Bot belirteci",
        tokenHint:
          "Bir Discord bot oluşturun, Mesaj İçeriği amacını etkinleştirin ve bunu Kanalı Görüntüle ve Mesaj Geçmişini Oku ile yükleyin. Bot jetonunu yapıştırın. Kaydetme jetonu saklar; Bir bağlantı okunurken erişim kontrol edilir.",
      },
      linear: {
        description:
          "Temsilcilerin bağlantılı bir Linear sayıyı ve yorumlarını okumasına izin verin. Görevler bağlantısından ayırın.",
        tokenLabel: "Kişisel API tuşu",
        tokenHint:
          "İhtiyacınız olan ekipler için Linear Ayarlar → Güvenlik ve Erişim'de Okuma izniyle kişisel bir API anahtarı oluşturun. Kaydetme anahtarı saklar; Bir bağlantı okunurken erişim kontrol edilir.",
      },
      github: {
        description:
          "GitHub sayısını okuyun ve paylaştığınız bağlantılardan tartışmaları çekin.",
        tokenLabel: "Kişisel erişim belirteci",
        tokenHint:
          "İhtiyaç duyduğunuz depolar için Sorunlar ve Çekme istekleri salt okunur olarak ayarlanmış, ayrıntılı bir belirteç kullanın. Kuruluş onayı gerekebilir. Bu bağlantı GitHub CLI oturum açma işleminden ayrıdır.",
      },
      notion: {
        description:
          "Paylaştığınız bağlantılardan Notion proje özetlerini ve referans sayfalarını okuyun.",
        tokenLabel: "Dahili bağlantı jetonu",
        tokenHint:
          "Okuma içeriği etkin durumdayken dahili bir Notion bağlantısı oluşturun, ardından bunu sayfanın Bağlantılar menüsü aracılığıyla her sayfaya ekleyin. Jetonunu buraya yapıştırın; yalnızca paylaşılan sayfalar okunabilir.",
      },
      connection: {
        setupGuide: "Kurulum kılavuzu",
        openSetupGuide: "{{provider}} kurulum kılavuzunu açın",
        tokenLabel: "Erişim jetonu",
        tokenPlaceholder: "Erişim belirtecinizi yapıştırın",
        showToken: "Jetonu göster",
        hideToken: "Jetonu gizle",
        tokenHint:
          "Toplantı sahibinin mesajları okumak için kullanabileceği bir jeton yapıştırın.",
        save: "Kaydet",
        saving: "Kaydediliyor...",
        saveFailed: "Jeton kaydedilemedi.",
        updateHost:
          "Entegrasyonları yönetmek için ana bilgisayarı güncelleyin.",
        saved: "Kimlik bilgisi kaydedildi",
        connected: "Bağlandı",
        notConnected: "Bağlı değil",
        connect: "Bağlamak",
        replace: "Jetonu değiştir",
        disconnect: "Bağlantıyı kes",
        removeFailed: "Bağlantı kesilemedi.",
      },
      talkToAmble: "Amble ile konuş",
      connectedServices: "Bağlantılı hizmetler",
      workInProgress: "Çalışma devam ediyor",
    },
    permissions: {
      title: "İzinler",
      microphone: "Mikrofon",
      refresh: "Yenile",
      refreshing: "Yenileniyor...",
      refreshAccessibility: "Masaüstü izinlerini yenile",
      actions: {
        granted: "İmtiyazlı",
        request: "Rica etmek",
        requesting: "Talep ediliyor...",
      },
    },
    host: {
      password: {
        guidance:
          "Bu ana bilgisayarı kaldırın ve bu arka plan programının istediği parolayla tekrar ekleyin.",
      },
      appearance: {
        title: "Görünüm",
        name: {
          label: "Ad",
        },
        icon: {
          label: "Simge",
          accessibilityLabel: "Simge, {{value}}",
          auto: "otomatik",
          autoDetected: "Otomatik ({{icon}})",
          options: {
            server: "Sunucu",
            laptop: "Dizüstü bilgisayar",
            desktop: "Masaüstü",
            mini: "Mini",
            workstation: "İş istasyonu",
            cloud: "Bulut",
            container: "Konteyner",
            board: "Tek kartlı bilgisayar",
            terminal: "Terminal",
            automatic: "Otomatik (İşletim Sistemi)",
            macos: "macOS",
            windows: "Windows",
            linux: "Linux",
            monitor: "Masaüstü",
          },
          autoSystem: "Otomatik (bu bilgisayarın sistemiyle eşleşir)",
          upload: "Kendinizinkini yükleyin…",
          uploadHint: "1 MB'a kadar bir .ico dosyası",
          replace: "Resmi değiştir…",
          remove: "Resmi kaldır",
          uploaded: "Yüklenen simge",
          uploading: "Yükleniyor…",
          errors: {
            HOST_ICON_INVALID:
              "Geçerli bir .ico dosyası seçin. (HOST_ICON_INVALID)",
            HOST_ICON_TOO_LARGE:
              "1 MB'tan küçük bir .ico dosyası seçin. (HOST_ICON_TOO_LARGE)",
            HOST_ICON_UPLOAD_FAILED:
              "Simge yüklenemedi. Tekrar deneyin. (HOST_ICON_UPLOAD_FAILED)",
          },
        },
        color: {
          label: "Renk",
          accessibilityLabel: "Renk, {{value}}",
          options: {
            none: "varsayılan",
            violet: "Menekşe",
            sky: "Gökyüzü",
            emerald: "Zümrüt",
            orange: "Turuncu",
            pink: "Pembe",
            indigo: "Çivit mavisi",
            teal: "turkuaz",
            red: "Kırmızı",
            amber: "kehribar",
            blue: "Mavi",
          },
        },
        badge: {
          label: "Kenar çubuğu rozeti",
          accessibilityLabel: "Kenar çubuğu rozeti, {{value}}",
          options: {
            name: "Ad",
            icon: "Yalnızca simge",
            hidden: "Gizli",
          },
        },
        preview: {
          workspaceName: "çalışma alanım",
          hidden: "Gizli: Kenar çubuğunda rozet yok.",
          rowOff: "Kenar çubuğu satırları için bilgisayar etiketleri kapalı.",
          singleHost:
            "Kenar çubuğunda ikinci bir bilgisayar olduğunda gösterilir.",
          label: "Önizleme",
        },
      },
      notFound: "Ana makine bulunamadı",
      badges: {
        relay: "Röle",
        local: "Yerel",
        remoteSsh: "Uzak SSH",
      },
      connectionKinds: {
        local: "Yerel",
        relay: "Röle",
        tailscale: "Tailscale",
        ssh: "SSH",
        direct: "Doğrudan",
        routed: "Aracılığıyla",
      },
      connections: {
        title: "Bağlantılar",
        removeTitle: "Bağlantıyı kaldır",
        removeMessage: "{{name}} kaldırılsın mı? Bu geri alınamaz.",
        removeAction: "Kaldır",
        removeErrorTitle: "Hata",
        removeErrorMessage: "Bağlantı kaldırılamıyor",
        timeout: "Zaman aşımı",
        actions: "{{name}} eylem",
      },
      pairDevices: {
        rowTitle: "Bir cihazı eşleştirme",
        title: "Cihazları eşleştir",
        rowHint:
          "Telefonunuzu bu ana bilgisayara bağlamak için bir QR kodunu tarayın veya bir bağlantıyı kopyalayın",
      },
      skills: {
        sectionTitle: "Beceriler",
        title: "Amble beceriler",
        description:
          "Birlikte verilen yardım, eklenti ve düzenleme becerilerini yükleyin",
        docs: "Beceriler",
        openDocs: "Beceri belgelerini açın",
        unavailable:
          "Düzenleme becerilerini yönetmek için bu ana bilgisayara bağlanın",
        unsupported:
          "Düzenleme becerilerini yönetmek için bu ana bilgisayarı güncelleyin",
        statusFailed: "Düzenleme becerileri durumu kontrol edilemiyor.",
        updateFailed: "Düzenleme becerileri güncellenemiyor.",
        uninstallFailed: "Düzenleme becerileri kaldırılamıyor.",
        saveSelectionFailed: "Düzenleme becerileri seçimi kaydedilemiyor.",
        updateAvailable: "Güncelleme mevcut",
        updateTitle: "Amble becerileri güncellensin mi?",
        uninstallTitle: "Amble becerileri kaldırılsın mı?",
        uninstallMessage:
          "Bu ana bilgisayardaki ~/.agents, ~/.claude, ~/.codex'in tüm Amble düzenleme becerilerini kaldırır.",
        choose: "Becerileri seçin",
        chooseAll: "Tüm beceriler",
        chooseAllHint:
          "Daha sonra eklenenler de dahil olmak üzere, paket halindeki tüm becerileri kurulu tutun.",
        chooseList: "Bundled becerileri",
        chooseEmpty: "Bu sunucu hiçbir beceriyi bir araya getirmiyor.",
        removeTitle: "Seçimi kaldırılan beceriler kaldırılsın mı?",
        removeMessage:
          "{{skills}} bu ana bilgisayardaki ~/.agents, ~/.claude, ~/.codex ve ~/.gemini/config'den silinecek. Bu beceri klasörlerine eklediğiniz her şey de silinir.",
        saveFailed: "Beceri seçiminiz kaydedilemedi.",
        actions: {
          update: "Güncelle",
          working: "Çalışma...",
          remove: "Kaldır",
          uninstall: "Kaldır",
          save: "Kaydet",
          saving: "Kaydediliyor...",
          cancel: "Vazgeç",
          install: "Yükle",
          installing: "Yükleniyor...",
          installed: "Yüklü",
        },
        operations: {
          add: "Beceri ekle",
          update: "Beceriyi güncelle",
          delete: "Beceriyi sil",
        },
        catalog: {
          title: "Beceriler",
          scope:
            "{{computer}} üzerinde yüklü ve paketlenmiş beceriler. Proje beceri klasörleri bu bilgisayar çapındaki görünümün dışındadır.",
          scopeProjects:
            "{{computer}} ve kayıtlı projelerindeki beceriler. Proje becerileri o projede çalışan temsilciler için geçerlidir.",
          projectLabel: "Proje: {{project}}",
          computerLabel: "Bilgisayar: {{computer}}",
          unsupported:
            "Becerilere göz atmak ve düzenlemek için bu bilgisayarı güncelleyin.",
          offline: "Becerilerini görüntülemek için bu bilgisayara bağlanın.",
          offlineDraft:
            "Bu bilgisayar çevrimdışı. Kaydedilmemiş beceri taslağınız yeniden bağlandığında geri dönecektir.",
          ownerOnly:
            "Yalnızca Tam Erişime sahip kişiler ana bilgisayar genelindeki becerilere göz atabilir.",
          search: "Becerilerde ara",
          refresh: "Yenile",
          clearSearch: "Beceri aramasını temizle",
          allProviders: "Tüm temsilciler",
          providerFilter: "Becerileri temsilciye göre filtrele: {{provider}}",
          resultCount: "{{shown}} / {{total}} beceri",
          resetFilters: "Filtreleri temizle",
          noResults: "Bu filtrelerle eşleşen beceri yok.",
          loading: "Beceriler yükleniyor…",
          loadFailed: "Bu bilgisayardan beceriler yüklenemedi.",
          missing:
            "Bu beceri artık bu bilgisayarda kullanılamıyor. Listeyi yenileyin.",
          empty: "Bu bilgisayarda eşleştirme becerisi yok.",
          choose: "Talimatlarını okumak için bir beceri seçin.",
          bundled: "Amble paketlendi",
          userOwned: "Kullanıcıya ait",
          projectOwned: "Sahip olunan proje",
          installed: "Yüklü",
          available: "Mevcut",
          detailMeta: "{{source}} · {{providers}}",
          instructions: "Beceri talimatları",
          files: "İlgili dosyalar: {{files}}",
          none: "Yok",
          readOnlyAccess:
            "Bağlantınız becerileri okuyabilir ancak değiştiremez.",
          managedHint:
            "Bunled talimatları Amble tarafından yönetilir. Bu beceriyi temsilcilerden kaldırın veya kendi beceri kopyanızı düzenleyin.",
          edit: "Talimatları düzenle",
          reload: "En sonuncuyu yeniden yükle",
          unsavedDraft:
            "Başka bir beceri seçmeden önce taslağınızı kaydedin veya iptal edin.",
          saveFailed:
            "Beceri talimatları kaydedilemedi. Taslağınız hâlâ burada.",
          conflict:
            "Bu beceri bilgisayarda değişti. Taslağınız hâlâ burada; En sonuncuyu yeniden yükle seçeneği onu atar ve geçerli sürümü açar.",
          removeConflict:
            "Bu beceri bilgisayarda değişti. Çıkarmadan önce yenileyin.",
          removeTitle: "{{name}} kaldırılsın mı?",
          removeManagedEffect:
            "{{name}}'ı, {{computer}} üzerindeki Amble tarafından yönetilen ajan beceri klasörlerinden kaldırın. Paketlenmiş katalog kopyası kalır. Toplantı sahibi, sileceği her klasörü onaylayacaktır.",
          removeUserEffect:
            "{{name}}'ın SKILL.md'sini {{computer}}'den kaldırın. Eşlik eden dosyaları beceri klasöründe kalır.",
          removeProjectEffect:
            "{{name}}'ın SKILL.md'sini {{computer}}'deki {{project}} projesinden kaldırın. Eşlik eden dosyaları beceri klasöründe kalır.",
          removeFailed: "Beceri kaldırılamadı. Yenileyin ve tekrar deneyin.",
        },
        updateFallback:
          "Paketlenmiş becerileri bu ana makineyle senkronize edin.",
      },
      tools: {
        instructionsTitle: "Talimatlar",
        toolsTitle: "Aracı araçları",
        pluginNote:
          "Eklentiler tarafından eklenen araçlar aynı zamanda Etkinleştirme araçlarını da takip eder",
        updateHostForGroups:
          "Bireysel araç gruplarını yapılandırmak için bu ana bilgisayarı güncelleyin",
        groups: {
          orchestration: {
            title: "Orkestrasyon",
            hint: "Çalışma alanlarını, aracıları, terminalleri ve komut dosyalarını yönetin",
          },
          schedules: {
            title: "Programlar",
            hint: "Programları ve kalp atışlarını oluşturun ve yönetin",
          },
          changeRequests: {
            title: "PR izliyor",
            hint: "Güncellemeler için çekme isteklerini ve birleştirme isteklerini izleyin",
          },
          browser: {
            title: "Tarayıcı",
            hint: "Oturum açma durumu da dahil olmak üzere Amble tarayıcı sekmelerini kontrol edin. Yalnızca güvendiğiniz aracılar için etkinleştirin.",
          },
        },
      },
      orchestration: {
        title: "Orkestrasyon",
        unavailable: "Düzenlemeyi yönetmek için bu ana bilgisayara bağlanın",
        enableTools: {
          title: "Amble araçlarını etkinleştir",
          hint: "Temsilciler çalışma ağaçlarını, aracıları ve programları yönetebilecek",
          accessibilityLabel: "Amble araçlarını enjekte et",
          updateFailed: "Araçlar güncellenemiyor.",
        },
        systemPrompt: {
          title: "Sistem İstemi",
          hint: "Tüm aracılara bir sistem istemi ekler",
          sheetTitle: "Sistem istemini ekle",
          accessibilityLabel: "Sistem istemini ekle",
          placeholder: "Yanıtlarınızı her zaman kısa tutun.",
          edit: "Düzenle",
          reset: "Sıfırla",
          save: "Kaydet",
          saving: "Kaydediliyor...",
        },
      },
      agents: {
        unavailable: "Temsilcileri yönetmek için bu ana bilgisayara bağlanın",
        resumeOnStartup: {
          title: "Temsilcileri yeniden başlattıktan sonra devam ettir",
          info: "Ana bilgisayar durduğunda çalışan aracıları yeniden açın ve devam etme istemini gönderin. Sorunsuz yeniden başlatmalardan ve çökmelerden sonra uygulanır.",
          hint: "Kesintiye uğrayan çalışmaya otomatik olarak devam edin.",
          prompt: "İstemi devam ettir",
          edit: "Düzenle",
          editAccessibilityLabel: "İstemi düzenle",
        },
        idleRuntimeCleanup: {
          title: "Boş ajanları serbest bırakın",
          hint: "Bir saatlik işlem yapılmaması durumunda hafızayı boşaltın.",
          info: "Temsilcinin görüşmesini sürdürürken sürecini durdurur. Devam etmek için bir mesaj gönderin.\n\nAktif çalışma, bekleyen bildirimler ve sağlayıcı güvenlik kontrolleri temizliği engeller.",
        },
      },
      workspaces: {
        unavailable:
          "Çalışma alanlarını yönetmek için bu ana bilgisayara bağlanın",
      },
      terminalProfiles: {
        unavailable:
          "Terminal profillerini yönetmek için bu ana bilgisayara bağlanın",
        sectionTitle: "Terminal profilleri",
        editProfile: "Profili düzenle",
        addProfileTitle: "Terminal profili ekle",
        editProfileTitle: "Terminal profilini düzenle",
        namePlaceholder: "Claude Kod",
        commandPlaceholder: "Claude",
        argsPlaceholder: "--tehlikeli-izinleri-atla",
        nameLabel: "Ad",
        commandLabel: "Komut",
        argsLabel: "Argümanlar",
        nameRequired: "Ad gerekli",
        commandRequired: "Komut gerekli",
        argsHint: "komuta iletilen Space-ayrılmış argümanlar",
        saving: "Kaydediliyor...",
        remove: "Kaldır",
        removeConfirmTitle: "Profil kaldırılsın mı?",
        removeConfirmMessage: '"{{name}}" kaldırılsın mı?',
        moveUp: "Yukarı taşı",
        moveDown: "Aşağı taşı",
        save: "Kaydet",
        emptyState:
          "Henüz profil yok. Belirli bir komutla terminalleri başlatmak için bir tane ekleyin.",
      },
      agentProfiles: {
        sectionTitle: "Temsilci profilleri",
        sectionDescription:
          "Hızlıca seçebileceğiniz ve temsilcilerin işi devretmek için kullanabileceği temsilci ayarlarını kaydedin",
        unavailable:
          "Temsilci profillerini yönetmek için bu ana bilgisayara bağlanın",
        unsupported:
          "Bu ana bilgisayar henüz aracı profillerini desteklemeyen bir arka plan programı çalıştırıyor",
        emptyState:
          "Henüz profil yok. Kaydedilmiş bir sağlayıcı ve modelden aracıları başlatmak için bir tane ekleyin.",
        addProfileTitle: "Temsilci profili ekle",
        newProfile: "Yeni profil",
        editProfile: "Profili düzenle",
        editProfileTitle: "Temsilci profilini düzenle",
        nameLabel: "Ad",
        namePlaceholder: "kullanıcı arayüzü çalışması",
        iconLabel: "Simge",
        noIcon: "Yok",
        providerLabel: "Sağlayıcı",
        providerPlaceholder: "Bir sağlayıcı seçin",
        noProviders: "Bu ana makinede hiçbir sağlayıcı mevcut değil",
        modelLabel: "Model",
        noModels: "Bu sağlayıcının seçebileceği model yok",
        modeLabel: "Mod",
        noModes: "Bu sağlayıcının seçebileceği mod yok",
        thinkingLabel: "Düşünüyor",
        noThinkingOptions: "Bu modelin düşünme düzeyi yoktur",
        featuresLabel: "Özellikler",
        featureCount: "{{count}} özellikler",
        featureCountOne: "{{count}} özelliği",
        systemPromptLabel: "Sistem istemi",
        systemPromptPlaceholder:
          "Düzen, erişilebilirlik ve tasarım belirteçlerine odaklanın.",
        systemPromptHint: "Yalnızca yeni temsilciler için geçerlidir",
        notesLabel: "Ne zaman kullanılmalı",
        notesPlaceholder:
          "Kullanıcı arayüzü çalışması için kullanın - bileşenler, düzen ve tasarım belirteçleri.",
        notesHint: "Temsilcilere bu profili ne zaman seçeceklerini söyler",
        save: "Kaydet",
        saving: "Kaydediliyor...",
        remove: "Kaldır",
        removeConfirmTitle: "Profil kaldırılsın mı?",
        removeConfirmMessage: '"{{name}}" kaldırılsın mı?',
        moveUp: "Yukarı taşı",
        moveDown: "Aşağı taşı",
        searchPlaceholder: "Profilleri arayın",
        clearSearch: "Aramayı temizle",
        noSearchMatches: '"{{query}}" ile eşleşen profil yok',
        noRoutingNote: "Not yok",
        duplicate: "Çoğalt",
        copyName: "{{name}} (kopyala)",
        moveToTop: "Yukarıya taşı",
        profileActions: "{{name}} için eylemler",
        reorderProfile: "{{name}}'ı yeniden sırala",
        previousProfile: "Önceki profil",
        nextProfile: "Sonraki profil",
        chooseModelPlaceholder: "Bir model seçin",
        searchModelsPlaceholder: "Modelleri ara",
        chooseModelSubtitle: "Bir model seçin",
        customizeSettings: "Ayarları özelleştirin",
        addRoutingNoteShort: "Not ekle",
        providerOptionsLabel: "{{provider}} seçenekler",
        discardTitle: "Değişiklikler silinsin mi?",
        discardMessage: "Bu profilde kaydedilmemiş değişiklikleriniz var.",
        discardConfirm: "At",
        columns: {
          profile: "Profil",
          runtime: "Model ve çalışma zamanı",
          whenToUse: "Ne zaman kullanılmalı",
        },
      },
      daemon: {
        runtimeTitle: "Aracı çalışma zamanı",
        rename: {
          editLabel: "Etiketi düzenle",
          title: "Ana makineyi yeniden adlandır",
          placeholder: "Sunucum",
          submit: "Yeniden Adlandır",
          unsupported:
            "Bu bilgisayarın Amble sürümü onu ağ üzerinde yeniden adlandıramaz. Bu bilgisayarda Amble dosyasını güncelleyin, ardından tekrar deneyin.",
          offlineNote:
            "Burada yeniden adlandırıldı. Bu bilgisayar çevrimdışı olduğundan ağdaki adı değiştirilmedi.",
        },
        restart: {
          title: "Daemon'u yeniden başlat",
          hint: "Daemon sürecini yeniden başlatır. Uygulama otomatik olarak yeniden bağlanacak",
          confirm: "Tekrar başlat",
          confirmTitle: "{{name}}'ı yeniden başlat",
          confirmMessage:
            "Bu arka plan programını yeniden başlatacaktır. Üzerinde çalışan aracılar çalışmaya devam edecek; uygulama otomatik olarak yeniden bağlanacaktır.",
          restarting: "Yeniden başlatılıyor...",
          unableToReconnectTitle: "Yeniden bağlanılamıyor",
          unableToReconnectMessage:
            "{{name}} tekrar çevrimiçi olmadı. Lütfen yeniden başlatıldığını doğrulayın.",
          unavailableTitle: "Ana makine kullanılamıyor",
          unavailableMessage:
            "Bu ana bilgisayar bağlı değil. Yeniden başlatmadan önce çevrimiçi olmasını bekleyin.",
          offlineTitle: "Çevrimdışı barındırın",
          offlineMessage:
            "Bu ana bilgisayar çevrimdışı. Amble otomatik olarak yeniden bağlanıyor; yeniden başlatmadan önce tekrar çevrimiçi olmasını bekleyin.",
          requestFailedTitle: "Hata",
          requestFailedMessage:
            "Yeniden başlatma isteği gönderilemedi. Amble otomatik olarak yeniden bağlanıyor; ana bilgisayar çevrimiçi olarak göründüğünde tekrar deneyin.",
          closeTerminals: "Terminalleri yeniden başlatın ve kapatın",
          closeTerminalsHint:
            "Bu ana bilgisayarda çalışan her terminali yeniden başlatın ve kapatın.",
          closeTerminalsConfirmMessage:
            "Bu, arka plan programını yeniden başlatacak ve üzerindeki tüm terminalleri kapatarak, içinde çalışan programları sonlandıracaktır. Uygulama otomatik olarak yeniden bağlanacaktır.",
          dialogFailedMessage:
            "Yeniden başlatma onayı iletişim kutusu açılamıyor.",
        },
        update: {
          desktopManagedHint:
            "Bu arka plan programı Amble Masaüstü tarafından yönetilmektedir. Ana makinedeki Amble Masaüstünü güncelleyin.",
          title: "Arka plan programını güncelle",
          hint: "Daemon'u en son sürüme güncelleyin ve yeniden başlatın",
          confirm: "Güncelle",
          confirmTitle: "{{name}} güncelle",
          confirmMessage:
            "Bu, arka plan programını en son sürüme güncelleyecek ve yeniden başlatacaktır. Çalışan temsilciler kısa süreliğine kesintiye uğrayacak.",
          updating: "Güncelleniyor...",
          phaseStarting: "Güncelleme hazırlanıyor...",
          phaseDownloading: "Paketler indiriliyor...",
          phaseInstalling: "Yükleniyor...",
          phaseComplete: "Güncelleme tamamlandı, yeniden başlatılıyor...",
          unableToReconnectTitle: "Yeniden bağlanılamıyor",
          unableToReconnectMessage:
            "{{name}} güncellemeden sonra tekrar çevrimiçi olmadı. Lütfen arka plan programının yeniden başlatıldığını doğrulayın.",
          unavailableTitle: "Ana makine kullanılamıyor",
          unavailableMessage:
            "Bu ana bilgisayar bağlı değil. Güncellemeden önce çevrimiçi olmasını bekleyin.",
          offlineTitle: "Çevrimdışı barındırın",
          offlineMessage:
            "Bu ana bilgisayar çevrimdışı. Güncellemeden önce tekrar çevrimiçi olmasını bekleyin.",
          requestFailedTitle: "Güncelleme başarısız oldu",
          requestFailedMessage: "Arka plan programı güncellenemedi: {{error}}",
          dialogFailedMessage: "Güncelleme onayı iletişim kutusu açılamıyor.",
        },
        dangerZone: "Tehlike bölgesi",
        remove: {
          title: "Ana makineyi kaldır",
          localTitle: "Localhost bağlantısını kaldır",
          hint: "Bu ana makineyi ve kayıtlı bağlantılarını bu cihazdan kaldırır",
          localHint:
            "Localhost'u bu cihazdan kaldırır ve yerleşik arka plan programını durdurur",
          localConfirmTitle:
            "Localhost bağlantısı kaldırılsın ve arka plan programı durdurulsun mu?",
          confirmMessage:
            "{{name}} kaldırılsın mı? Bu, kayıtlı bağlantılarını silecektir.",
          localConfirmMessage:
            "Bu, localhost bağlantısını kaldıracak, yerleşik arka plan programı yönetimini kapatacak ve yönetilen arka plan programını durduracaktır. Uzak ana bilgisayarlar bağlı kalır.",
          errorTitle: "Hata",
          errorMessage: "Ana makine kaldırılamıyor",
          localErrorMessage: "Localhost bağlantısı kaldırılamıyor",
        },
        repair: {
          title: "Tamirat",
          hint: "Amble kendi başına yeniden denemeye devam ediyor. Kontrolleri şimdi onar: bu bilgisayarın kayıtlı adreslerini yeniden kontrol eder ve hesapla eşleştirilmiş bilgisayarlar için ona nasıl ulaşılacağını yeniler.",
          action: "Tamirat",
          repairing: "Tamir ediliyor...",
          retryIn: "{{seconds}} saniye içinde yeniden deneyin",
          connected: "{{route}} aracılığıyla bağlanıldı.",
          connectedLatency: "{{route}} ({{latency}}) aracılığıyla bağlanıldı.",
          unknownRoute: "kayıtlı adres",
          passwordRequired:
            "Bu bilgisayarın bağlanmak için parolaya ihtiyacı var.",
          incorrectPassword: "Kaydedilen şifre kabul edilmedi.",
          stillOffline:
            "Hâlâ çevrimdışı. Bilgisayarın açık ve Amble'nin çalıştığını kontrol edin.",
          error: "Onarım başarısız oldu: {{message}}",
        },
      },
      peerConsent: {
        sectionTitle: "Akran koordinasyonu",
        sectionHint:
          "Varsayılan olarak kapalıdır. Bağlı bilgisayarlar aracıları bu ana bilgisayarla koordine edebilir. Potansiyel olarak tehlikeli: Temsilcileri burada denetimsiz olarak hareket edebilir, bu nedenle yalnızca sizin kontrol ettiğiniz bilgisayarları bağlayın.",
        enableTitle: "Akran koordinasyonuna izin ver",
        enableHint:
          "Diğer bilgisayarlar siz onları kabul ettikten sonra bu ana bilgisayarla koordinasyon kurabilir",
        devicesTitle: "Cihazlar",
        devicesEmpty: "Bu uygulamaya henüz başka bilgisayar bağlı değil.",
        statusConnected: "Bağlandı",
        statusPending: "Kabulünüzü bekliyorum",
        connect: "Bağlamak",
        accept: "Kabul etmek",
        decline: "Reddet",
        remove: "Bağlantıyı kes",
        warning:
          "Potansiyel olarak tehlikeli: Bağlı bilgisayarlar, birbirlerinin aracılarının denetimsiz olarak etkileşime girmesine izin verir. Both bilgisayarların bağlantıyı kabul etmesi gerekir.",
        requestToastTitle: "{{host}} bağlanmak istiyor",
        acceptedTitle: "Bağlantı kabul edildi",
        acceptedBody:
          "Bağlantıyı bitirmek için {{host}} üzerindeki isteği kabul edin.",
        removedTitle: "Bağlantı kaldırıldı",
        declined: "Bağlantı isteği reddedildi.",
        acceptFailed:
          "Talep artık mevcut değil. Diğer bilgisayardan tekrar bağlanmasını isteyin.",
        connectFailed:
          "{{host}}'a ulaşılamadı. İsteğin kabul edilebilmesi için çevrimiçi olması gerekir.",
        saveFailed: "Akran koordinasyonu ayarları güncellenemiyor.",
        auditTitle: "Akran etkinliği",
        auditRefresh: "Yenile",
        auditEmpty: "Henüz akran etkinliği yok.",
        offline: "Bu bilgisayar çevrimdışı.",
        failed: "Ev sahibi isteği reddetti.",
      },
      modelOrchestration: {
        crossHost: {
          statusOnline: "Bağlandı",
          statusOffline: "Çevrimdışı",
          sectionTitle: "Bağlı cihazlar",
          empty:
            "Cihazlar arasında iş ataması yapmak için başka bir bilgisayarı eşleştirin",
          approvalRequired: "Erişim gerekiyor",
          coordinatorBadge: "koordinatör",
          enable: "{{host}}'a yetki ver",
          noProviders:
            "Modelleri seçmek için {{host}} üzerinden bir sağlayıcıya bağlanın",
          offlineHint: "{{host}} şu anda bağlı değil",
          addModel: "Alt aracı modeli ekle",
          removeModel: "{{host}} üzerindeki alt aracıyı {{model}} kaldır",
          unavailable: "{{model}}, {{host}} sağlayıcı kataloğunda değil",
          workspaceOn: "{{host}} üzerindeki çalışma alanı",
          sectionHint: "Bağlı diğer bilgisayarlardaki aracılara işi devredin",
        },
        saveError: "Düzenleme ayarları kaydedilemiyor",
        crossHostTask: {
          open: "Bir görevi çalıştır",
          openHint: "Seçilen her cihazda bir aracı başlatın",
          title: "Cihazlar arasında çalıştırın",
          run: "Çalıştır",
          running: "Başlangıç...",
          failed: "Başarısız: {{message}}",
          plannedWork: "Planlanan çalışma",
          workerLimit:
            "Çalıştırma sınırı dahilinde kalmak için alt aracı modellerini kaldırın",
          resultsTitle: "Sonuçlar",
          resultRefresh: "Sonuçları yenile",
          resultStatus: "Durum: {{status}}",
          resultChanges: "Değiştirilen dosyalar",
          resultNoChanges: "Dosya değişikliği yok",
          resultOpen: "Sohbeti aç",
          resultOffline: "Çevrimdışı barındırın — yalnızca durum",
          conflictTitle: "Burada başka bir cihaz çalışıyor",
          conflictRow:
            "{{host}}, bu repo ve şubede {{claims}} aktif hak talebinde bulunuyor",
          conflictHint:
            "Devam edilmesi düzenlemelerin çakışmasına neden olabilir. Amble hiçbir zaman otomatik olarak birleşmez.",
          conflictConfirm: "Yine de devam et",
          problem: {
            "host-not-selected": "cihaz seçilmedi",
            "host-disconnected": "cihaz bağlı değil",
            "empty-prompt": "boş görev",
            "missing-model": "alt aracı modeli yok",
            "missing-workspace": "çalışma alanı seçilmedi",
          },
          taskLabel: "Görev",
          taskPlaceholder: "Bilgisayarların ne yapması gerektiğini açıklayın",
          workspaceLabel: "Çalışma Alanı",
          chooseWorkspace: "Çalışma alanını seçin",
          noWorkspace: "Bu cihazda çalışma alanı bulunamadı",
          noTargets: "Aşağıdaki en az bir bilgisayarı açın.",
          taskRequired: "Bilgisayarların ne yapması gerektiğini açıklayın",
          targetsUnavailable:
            "Açtığınız her bilgisayarı bağlayın veya onaylayın",
          startOnComputers_one: "1 bilgisayarda başlayın",
          startOnComputers_other: "{{count}} bilgisayarda başlat",
          dispatched: "Aracı başlatıldı",
          coordinatorGroupTitle: "Koordinatör",
          computersGroupTitle: "İşi yapan bilgisayarlar",
          computersGroupHint:
            "Açtığınız her bilgisayar kendi modelleri ve çalışma alanıyla üzerine düşeni yapar",
          planningTitle: "Nasıl bölünür",
          planningHint:
            "Koordinatör görevinizi okur ve aşağıdaki bilgisayarlar arasında bölüştürür",
          splitOrchestrate: "Koordinatör planları",
          splitBroadcast: "Her yerde aynı görev",
          broadcastHint: "Aşağıdaki her bilgisayar aynı görevi alır",
          planningUnavailable:
            "Düzenlemeyi etkinleştirin ve işi otomatik olarak bölmek için bir orkestratör modeli seçin",
          planningWorkspace: "{{host}} üzerinde Koordinatör çalışma alanı",
          planning: "Planlama...",
          plan: "Plan",
          runPlan: "Planı çalıştır",
          retryFailed: "Tamamlanmamış alt aracıları yeniden deneyin",
          runComplete: "Çalıştırma tamamlandı",
          runCompleteHint:
            "Tekrar göndermek için başka bir çalıştırma başlatın",
          newRun: "Başka bir çalıştırma başlat",
          clearPlan: "Planı temizle",
          orchestratorUnavailable: "Koordinatör bilgisayarı bağlı değil",
          orchestratorWorkspaceRequired: "Bir koordinatör çalışma alanı seçin",
          planInvalid: "Koordinatörün planı kullanılamadı",
          planUnavailable: "Planlama başarısız oldu: {{message}}",
          orchestratorHostLabel: "Koordinatör bilgisayarı",
          orchestratorHostHint: "Hangi bağlı bilgisayar işi planlar",
          mainModelLabel: "Koordinatör modeli",
          chooseMainModel: "Bu bilgisayarda bir model seçin",
          mainModelUnavailable: "Bu model seçilen bilgisayarda kullanılamıyor",
          workerCount_one:
            "{{computers}} bilgisayarda {{count}} yardımcı · sınır {{limit}}",
          workerCount_other:
            "{{computers}} bilgisayardaki {{count}} yardımcılar · sınır {{limit}}",
          saveToSettings: "Varsayılan olarak kaydet",
          workerDropped:
            "Bir işçi başlayamadı; diğer cihazlar çalışmaya devam ediyor.",
        },
        sectionTitle: "Model orkestrasyonu",
        description:
          "Bir model planlar ve işin bir kısmını seçtiğiniz diğer modellere verir.",
        loading: "Düzenleme ayarları yükleniyor...",
        enableTitle: "Model düzenlemeyi kullanma",
        enableHint:
          "Orkestratör delegeleri seçilen alt aracı modellerinde çalışır",
        autoSelectModelsTitle: "Görev başına model seçin",
        autoSelectModelsHint:
          "Ekstra planlama için orkestratörün kullanımını biraz daha fazla kullanabiliriz.",
        orchestratorTitle: "Orkestratör modeli",
        orchestratorHint: "İşi planlar ve neyin devredileceğine karar verir.",
        subAgentsTitle: "Alt temsilci modelleri",
        subAgentsHint: "İşin bir kısmını alabilecek modeller.",
        noProviders: "Modelleri seçmek için bir sağlayıcıya bağlanın",
        modelUnavailable: "{{model}} sağlayıcı kataloğunda değil",
        clear: "Net",
        clearOrchestrator: "Orkestratör modelini temizle",
        removeSubAgent: "Alt aracıyı kaldır {{model}}",
      },
      remoteDesktop: {
        apps: {
          browseTitle: "Uygulamalara Göz At",
          browseSearch: "Uygulamaları ara...",
          browseLoading: "Bu ana makinede uygulamalar aranıyor...",
          browseEmpty: "Bu ana bilgisayarda yüklü uygulama bulunamadı.",
          browseNoMatches: "Aramanızla eşleşen uygulama yok.",
          browseUnsupported:
            "Uygulamaya göz atma bu ana makinede kullanılamıyor.",
          browseError: "Bu ana makinedeki uygulamalar listelenemedi.",
          browseRetry: "Yeniden Dene",
          title: "Yayınlanabilir uygulamalar",
          projectsLabel: "Projeler",
          projectsHint:
            "Bu uygulamanın proje önizlemelerinde göründüğü yer. Akış erişimi aynı kalır.",
          allProjects: "Tüm projeler",
          selectedProjects: "Seçilen projeler",
          searchProjects: "Proje ara",
          noProjects: "Bu bilgisayarda eşleşen proje yok.",
          chooseProject: "En az bir proje seçin veya Tüm projeler'i seçin.",
          unavailableProjectName: "Kullanılamayan proje",
          unavailableProjectHint:
            "Kimlik {{id}} kaydedildi. Kaldırmak için işareti kaldırın.",
          clearProjectSearch: "Proje aramasını temizle",
          selectedCount_one: "{{count}} seçildi",
          selectedCount_other: "{{count}} seçildi",
          scopeLabel: "Projeler: {{scope}}",
          scopeOtherProjects: "Yalnızca diğer projeler",
          scopeMore_one: "+{{count}} tane daha",
          scopeMore_other: "+{{count}} tane daha",
          scopeUnavailable_one: "{{count}} kullanılamayan proje",
          scopeUnavailable_other: "{{count}} kullanılamayan proje",
          empty:
            "Henüz yayınlanabilir uygulama yok. Yayınlamak için bir uygulama ekleyin.",
          edit: "Düzenle",
          addTitle: "Yayınlanabilir uygulama ekle",
          editTitle: "Yayınlanabilir uygulamayı düzenleyin",
          kindLabel: "Tür",
          targetLabel: "Hedef",
          targetHintUnity:
            "Ana makinede uygulama paketi, başlatıcı veya yürütülebilir dosya",
          targetHintFile: "Ana bilgisayardaki dosya veya komut hedefi",
          browseAction: "Uygulamalara Göz At",
          labelLabel: "Etiket",
          save: "Kaydet",
          removeTitle: "Yayınlanabilir uygulama kaldırılsın mı?",
          removeMessage: '"{{name}}" kaldırılsın mı?',
          removeConfirm: "Kaldır",
          unavailableProject: "Kullanılamayan proje ({{id}})",
        },
        liveStatus: {
          checking: "Ekran kullanılabilirliği kontrol ediliyor…",
          connect: "Ekran paylaşımını kontrol etmek için bağlanın",
          failed: "Ekran kontrolü başarısız oldu",
          busy: "Kullanılan ekran",
          ready: "Ekran paylaşımı hazır",
          permission: "Ekran izni gerekli",
          disconnected: "Ekran paylaşımı bağlantısı kesildi",
          noScreens: "Kullanılabilir ekran yok",
          unsupported: "Ekran paylaşımı desteklenmiyor",
          denied: "Masaüstü erişimi reddedildi",
          unavailable: "Ekran kullanılamıyor",
          connected: "Bağlandı",
          offline: "Çevrimdışı",
        },
        unavailableOffline:
          "Uzak masaüstünü yönetmek için bu ana bilgisayara bağlanın",
        unavailableNotInstalled:
          "Bu ana makinede uzak uygulamalar kullanılamıyor",
        errors: {
          saveTitle: "Uzak masaüstü ayarları kaydedilemiyor",
          connectionBusy:
            "Değişiklik kaydedilmeden önce bu bilgisayarla bağlantı sıfırlandı. Hiçbir şey değişmedi. Bir süre bekleyip tekrar deneyin. Destek kodu: {{code}}",
        },
      },
      cliAgents: {
        title: "Proje CLI",
        intro:
          "Bir CLI'yi ada ve komuta göre kaydedin, bu bilgisayardaki araçları bulun veya bir projedeki çalışmayı bağlayın. Bağımsız değişkenler ve gelişmiş seçenekler Terminal profillerinde mevcuttur.",
        configuredTools: "CLI saniye kaydedildi",
        searchTools: "Projeyi ara CLI",
        noToolMatches: "Bu aramayla eşleşen kayıtlı CLI yok.",
        noConfiguredTools:
          "Ada ve komuta göre bir CLI ekleyin veya bu bilgisayarda bir tane bulun.",
        addProjectCli: "CLI ekle",
        toolName: "Ad",
        commandPrefix: "Komut öneki veya yürütülebilir yol",
        nameRequired: "Bunun için bir ad girin CLI (80 karaktere kadar).",
        commandRequired:
          "Kodeksi veya mutlak bir yürütülebilir yol gibi bir komut girin. Terminal profillerine bağımsız değişkenler ekleyin.",
        saveFailed:
          "Bu CLI kaydedilemedi. Girişleriniz saklanır; tekrar deneyin.",
        saving: "Kaydediliyor…",
        saveCli: "Kaydet CLI",
        findTools: "CLI'leri bul",
        finding: "Bulunuyor…",
        foundTools: "Bu bilgisayarda bulundu · eklenmedi",
        findScope:
          "Yaygın CLI komutları ve kayıtlı profillerinizi kontrol eder. Bulundu, yürütülebilir dosyanın mevcut olduğu anlamına gelir; oturum açma ve hazırlık durumu kontrol edilmez.",
        findCommand: "Başka bir komut veya yürütülebilir yol bulun",
        checkCommand: "Komut bul",
        addFound: "Ekle",
        addNamedCli: "{{name}} ekle",
        noneFound:
          "Başka CLI bulunamadı. Başka bir komuta bakabilir veya manuel olarak bir tane ekleyebilirsiniz.",
        findFailed:
          "CLI araması başarısız oldu. Tekrar denemek için CLI Bul'u seçin veya manuel olarak bir CLI ekleyin.",
        findPartial: "Bazı komutlar kontrol edilemedi.",
        findUnsupported:
          "CLI'leri bulmak için bu bilgisayarda Amble'yi güncelleyin. Yine de manuel olarak bir komut ekleyebilirsiniz.",
        lastConnected: "Son bağlantı {{time}}",
        otherConnections: "Diğer CLI bağlantılar",
        otherConnectionsHint:
          "Amble terminallerini açın ve önceden desteklenen AI oturumları burada kullanılabilir durumda kalır.",
        allProfiles: "Tüm terminal profilleri",
        browseTools: "Proje CLI",
        offline: "Bu bilgisayar çevrimdışı.",
        unsupported: "Bu bilgisayar henüz CLI iş bağlantısını desteklemiyor.",
        ownerOnly:
          "Yalnızca Tam Erişime sahip kişiler CLI çalışmaya bağlanabilir.",
        connectExisting: "Mevcut temsilciyi bağlayın",
        attachTerminal: "Açık terminali takın",
        refresh: "Yenile",
        workspace: "Bu eylem için proje ve çalışma alanı seçin",
        noWorkspace:
          "Bir aracıya bağlanmadan önce bir çalışma alanı oluşturun.",
        scope:
          "Bu özeti yalnızca {{project}} / {{workspace}} içindeki temsilciler okuyabilir.",
        detected: "Algılanan sağlayıcı oturumları",
        discoveryHint:
          "Claude, Codex, OpenCode ve Pi oturumları, sağlayıcıları yerel oturum meta verilerini açığa çıkardığında görünür. Tespit edilen bir oturum, CLI'nin çalıştığının kanıtı değildir.",
        noneDetected: "Bu çalışma alanında bağlantısız oturum algılanmadı.",
        openTerminals: "Çalışma alanı terminallerini aç",
        terminalHint:
          "Bu çalışma alanında zaten açık olan bir terminal seçin. Amble özetinizi paylaşıyor; terminal çıkışını okumaz veya kontrolü ele almaz.",
        noOpenTerminals:
          "Bu çalışma alanında bağlantısız terminaller açık değil.",
        discoveryPartial:
          "Bazı sağlayıcılar aranamadı. Yerel kurulumlarını kontrol ettikten sonra yenileyin.",
        profile: "Terminal profili",
        profileHint:
          "Seçilen kayıtlı profil bu çalışma alanında başlatılır. Oturum açma, seçenekler ve izinler araçta kalır; bir terminal süreci işin başarılı olduğunu kanıtlamaz.",
        noProfile: "Hiçbir terminal profili yapılandırılmamış.",
        setupProvider: "Bu sağlayıcıyı yükleyin veya oturum açın",
        installRequiredLocal:
          "Bu CLI seçilen bilgisayarda eksik. Amble kurulumunu bitirin, ardından tekrar Başlat'ı seçin.",
        installRequiredRemote:
          "Bu CLI seçilen bilgisayarda eksik. Yönetilen kurulumu etkinleştirmek için Amble'yi güncelleyin, ardından tekrar Başlat'ı seçin.",
        toolMissing:
          "Bu araç seçilen bilgisayarda eksik. Kaydedilen terminal profilini ve kurulumunu kontrol edin ve ardından tekrar Başlat seçeneğini seçin.",
        summary: "Bu çalışma alanıyla paylaşılan iş özeti",
        summaryInputLabel: "Çalışma özeti",
        summaryPlaceholder: "Bu araç ne üzerinde çalışıyor?",
        submitConnect: "Bağlan ve işi paylaş",
        submitAttach: "Çalışmayı ekleyin ve paylaşın",
        submitStart: "Çalışmayı başlatın ve paylaşın",
        connected: "Bağlantılı çalışma",
        noneConnected: "Bu bilgisayara hiçbir CLI iş bağlı değil.",
        offlineUnavailable:
          "Bu bilgisayar çevrimdışıyken bağlantılı çalışma kullanılamaz.",
        offlineKnown:
          "Bilgisayar çevrimdışı. Bilinen son eser gösteriliyor; durumu değişmiş olabilir.",
        offlineStatus: "Çevrimdışı barındırın · bilinen son durum",
        terminalOpen: "Terminal açık; görev sonucu bilinmiyor",
        terminalExited: "Terminalden çıkıldı; görev sonucu bilinmiyor",
        terminalMissing: "Terminal kullanılamıyor; görev sonucu bilinmiyor",
        recent: "Son zamanlarda aktif",
        stale: "Bayat",
        providerUnavailable: "Sağlayıcı kullanılamıyor",
        sessionMissing: "Oturum eksik",
        openTerminal: "Terminali aç",
        disconnect: "Bağlantıyı kes",
        disconnectTitle: "CLI işinin bağlantısı kesilsin mi?",
        disconnectEffect:
          "“{{task}}” paylaşılan çalışma bağlamından kaldırılsın mı? Bu, {{provider}} oturumunu veya terminalini durdurmaz veya kontrol etmez.",
        discoveryFailed:
          "CLI oturum keşfi başarısız oldu. Tekrar denemek için yenileyin.",
        listFailed: "Bağlı CLI çalışma yüklenemedi.",
        refreshFailed: "CLI çalışma yenilenemedi.",
        connectFailed: "CLI aracı bağlantısı başarısız oldu.",
        connectSessionMissing:
          "Bu oturum artık seçilen çalışma alanında değil. Listeyi yenileyin.",
        terminalMissingError:
          "Bu terminal artık seçilen çalışma alanında açık değil. Listeyi yenileyin.",
        connectAlreadyConnected: "Bu oturum zaten bağlı. Listeyi yenileyin.",
        connectAlreadyManaged:
          "Bu oturum zaten bir Amble aracıdır ve ayrı bir bağlantıya ihtiyaç duymaz.",
        connectWorkspaceUnavailable:
          "Seçilen çalışma alanı kullanılamıyor. Aktif bir çalışma alanı seçin.",
        launchSummaryRequired: "Aracıyı başlatmadan önce bir iş özeti ekleyin.",
        launchProfileMissing:
          "Bu terminal profili artık mevcut değil. Başka bir profil seçin.",
        launchProfileUnsupported: "Adlandırılmış bir terminal profili seçin.",
        launchUncertain:
          "Lansman sonucu belirsiz. Tekrar denemeden önce bağlı işi ve çalışma alanı terminalini kontrol edin.",
        disconnectFailed: "CLI işin bağlantısı kesilemedi.",
        lookupStatus: {
          found: "Kurmak",
          "not-found": "Bulunamadı",
          unknown: "Kontrol edilemedi",
        },
        configuredUnverified:
          "Yapılandırılmış profil · kurulum kontrol edilmedi · bağlantı tarihi yok",
        startTerminal: "Projeyi başlat CLI",
        untitled: "Başlıksız oturum",
        lastActivity: "Son etkinlik {{time}}",
        projectUnavailable: "Proje kullanılamıyor",
        workspaceUnavailable: "Çalışma alanı kullanılamıyor",
      },
      wake: {
        title: "Bu bilgisayarı uyandır",
        allow: "Uzaktan uyandırmaya izin ver",
        sameNetwork: "Aynı yerel ağda olmalı",
        legacy:
          "Hiçbir erişim düzeyi kuralı kaydedilmedi. Cihaz başına mevcut uyandırma izinleri hâlâ geçerlidir. Denetimlerden herhangi birinin değiştirilmesi, bunların yerini bilgisayar çapındaki bu kuralla değiştirir.",
        loading: "Uyandırma ayarları yükleniyor…",
        unavailable:
          "Uyandırma ayarları kullanılamıyor. Yeniden bağlanın ve tekrar deneyin.",
        offline:
          "Bu bilgisayar çevrimdışı. Uyandırma ayarlarını değiştirmek için yeniden bağlanın.",
        ownerOnly:
          "Uyandırma ayarlarını yalnızca Tam Erişime sahip kişiler değiştirebilir.",
        saveFailed:
          "Uyandırma ayarları kaydedilemedi. Yeniden bağlanın ve tekrar deneyin. ({{code}})",
        description: "Aynı yerel ağdaki başka bir cihazı kullanın.",
        setup: "Uyandırma kurulumu",
        setupRequired: "Bu cihazın {{computer}} uyanmasına izin verin.",
        setupConnect:
          "1. Her cihazda oturum açın. Bilgisayar uyanıkken bağlanın.",
        setupPermission:
          "2. Ayarlar → Genel Bakış'ta, Tam Erişimi olan biri Uzaktan uyandırmaya izin ver seçeneğini açar.",
        setupLegacyPermission:
          "2. Bilgisayarda Amble'yi güncelleyin, ardından Tam Erişime sahip biri Ayarlar → Genel Bakış bölümünde Uzaktan uyandırmaya izin ver seçeneğini açar.",
        setupHardware:
          "3. Bilgisayarın ürün yazılımı ve ağ bağdaştırıcısı ayarlarında Yerel Ağda Uyandırma'yı etkinleştirin.",
        setupRemembered:
          "Kurulum, uygulamanın yeniden başlatılmasından sonra hayatta kalır. Oturumu kapatmak veya hesabı kaldırmak, hesabı temizler.",
        setupSleeping:
          "Uyuyan bilgisayarın oturum açmayı kontrol etmesine gerek yoktur.",
      },
      containersUnavailable:
        "Bu bilgisayarın Amble sürümünde geçici kapsayıcı hizmeti yoktur. Kapsayıcıları kullanmak için o bilgisayardaki Amble dosyasını güncelleyin.",
    },
    providers: {
      title: "Sağlayıcılar",
      addProvider: "Sağlayıcı ekle",
      list: {
        add: "Sağlayıcı",
        updatingTo: "{{version}} sürümüne güncelleniyor...",
      },
      detail: {
        backToProviders: "Sağlayıcılara geri dön",
        notOnHost: "Bu sağlayıcı bu ana bilgisayarda değil",
        enabled: "Etkinleştirilmiş",
        unavailableTitle: "{{name}} mevcut değil",
        troubleshooting: "Sorun giderme",
        status: "Sağlayıcı durumu",
        checked: "{{time}} kontrol edildi",
        diagnosticReport: "Teşhis raporu",
        docs: "Dokümanlar",
        dangerZone: "Tehlike bölgesi",
        removeHint: "Bu sağlayıcıyı config.json'dan siler",
      },
      providerDetails: "{{name}} sağlayıcı ayrıntıları",
      enableProvider: "{{name}}'ı etkinleştir",
      unavailable: "Sağlayıcıları görmek için bu ana bilgisayara bağlanın",
      loading: "Yükleniyor...",
      addErrorTitle: "Sağlayıcı eklenemiyor",
      updateErrorTitle: "Sağlayıcı güncellenemiyor",
      actions: {
        menu: "{{name}} eylem",
        remove: "Sağlayıcıyı kaldır",
        removing: "Kaldırılıyor...",
        setUp: "Kur",
        setUpNamed: "{{name}}'ı kur",
      },
      remove: {
        confirmTitle: "{{name}} kaldırılsın mı?",
        confirmMessage:
          "Bu, sağlayıcı girişini config.json'dan siler. Bu işlem geri alınamaz.",
        confirm: "Kaldır",
        errorTitle: "Sağlayıcı kaldırılamıyor",
      },
      statuses: {
        disabled: "Engelli",
        loading: "Yükleniyor",
        error: "Hata",
        available: "Mevcut",
        notInstalled: "Yüklü değil",
        notCheckedWhileDisabled: "Devre dışıyken işaretlenmez",
        unavailable: "Kullanılamıyor",
        activated: "Etkinleştirildi",
      },
      models: {
        one: "1 model",
        many: "{{count}} modeller",
        addModel: "Model ekle",
        addCustomTitle: "Özel model ekle",
        modelId: "Model Kimliği",
        modelIdPlaceholder: "örneğin openai/gpt-5",
        add: "Ekle",
        adding: "Ekleniyor...",
        failedToSave: "Model kaydedilemedi",
        removeModel: "{{id}}'ı kaldır",
        searchPlaceholder: "Modelleri ara",
        loading: "Modeller yükleniyor...",
        retry: "Yeniden Dene",
        retrying: "Yeniden deneniyor...",
        noSearchMatches: "Aramanızla eşleşen model yok",
        noneDetected: "Hiçbir model algılanmadı",
        shownInfo:
          "İşaretli modeller seçicilerde ilk sırada gösterilir. Arama hala gerisini buluyor.",
        shownCount: "Gösterilen ({{count}})",
        allShown: "Gösterilen tüm modeller",
        resetShown: "Sıfırla",
        resetShownLabel: "Seçicilerdeki tüm modelleri göster",
        shownReset: "Tüm modeller gösteriliyor",
        failedToSaveShown: "Gösterilen modeller kaydedilemedi",
        noCustom: "Özel model yok",
        title: "Modeller",
        custom: "Özel modeller",
        updated: "Güncellendi {{time}}",
        discovered: "Bulunanlar",
        hide: "Saklamak",
        show: "Göstermek",
        hideAccessibility: "Model seçiciden {{name}} gizle",
        showAccessibility: "Model seçicide {{name}}'ı göster",
      },
      installation: {
        title: "Kurulum",
        version: "Sürüm",
        installed: "Yüklü",
        notInstalled: "Yüklü değil",
        install: "Yükle",
        checking: "Kontrol ediliyor...",
        failed: "Bu kurulum kontrol edilemedi",
        updates: "Güncellemeler",
        upToDate: "Güncel",
        updateAvailable: "Güncelleme mevcut",
        updateInstructions: "Talimatları güncelle",
        update: "Güncelle",
        updating: "Güncelleniyor...",
        updated: "Güncellendi",
        updateFailed: "Güncelleme başarısız oldu",
        outputTruncated: "Daha önceki çıktı düşürüldü.",
        updatesFailed: "Güncellemeler kontrol edilemedi",
        installInstructions: "Talimatları yükleyin",
      },
      diagnostic: {
        title: "Teşhis",
        button: "Teşhis",
        refresh: "Yenile",
        refreshing: "Yenileniyor...",
        copyLabel: "teşhis",
        copyAccessibility: "Teşhisi kopyala",
        copyFailed: "Teşhis kopyalanamadı",
        refreshAccessibility: "Teşhisi yenile",
        refreshingAccessibility: "Teşhis yenileniyor",
        running: "Tanılama çalıştırılıyor...",
        none: "Teşhis mevcut değil",
        failedToFetch: "Teşhis getirilemedi",
        unknownError: "Bilinmeyen hata",
      },
    },
    project: {
      noEditableTarget: "Bu proje bu ana makinede düzenlenemez.",
      backToProjects: "Projelere geri dön",
      edit: {
        title: "Projeyi düzenle",
        name: "Ad",
        nameLabel: "Proje adı",
        icon: "Simge",
        chooseImage: "Resim seç",
        useAutomatic: "Otomatik kullan",
        imageUrl: "Resim veya web sitesi URL",
        save: "Değişiklikleri kaydet",
        savedToast: "Proje güncellendi",
      },
      readFailures: {
        invalidTitle: "paseo.json ayrıştırılamadı",
        invalidDescription: "Dosyayı diskte düzeltin ve yeniden yükleyin.",
        missingTitle: "Bu ana makinenin bu projesi yok",
        missingSingleHost:
          "Seçilen toplantı sahibinin bu projeye ilişkin kaydı yok.",
        transportTitle: "paseo.json yüklenemedi",
        transportFallback: "Ev sahibi yanıt vermedi.",
        failedTitle: "paseo.json yüklenemedi",
        failedDescription: "Tekrar denemek için yeniden yükleyin.",
      },
      worktree: {
        title: "Worktree yaşam döngüsü kancaları",
        info: "Bu proje için bir çalışma ağacı oluşturulduğunda veya kapatıldığında çalıştırılan komutlar",
        docs: "Dokümanlar",
        docsTooltip:
          "Daha fazla ayrıntı ve bu komutlarda kullanılabilen ortam değişkenleri için dokümanlara bakın",
        setup: "Kurulum",
        setupAccessibility: "Worktree kurulum komutları",
        uncommittedTitle: "Paseo.json değişikliklerini uygula",
        uncommittedDescription:
          "Yeni çalışma ağaçları, seçtiğiniz temel daldaki kurulum komut dosyasını kullanır.",
        teardown: "Sökmek",
        teardownAccessibility: "Worktree sökme komutları",
      },
      scripts: {
        title: "Komut dosyaları",
        info: "Bu projedeki herhangi bir aracıdan başlatabileceğiniz uzun süreli hizmetler ve tek seferlik komutlar",
        empty: "Henüz senaryo yok.",
        untitled: "Başlıksız komut dosyası",
        port: "bağlantı noktası {{port}}",
        menuAccessibility: "Komut dosyası menüsünü aç",
        removeTitle: "Komut dosyası kaldırılsın mı?",
        removeMessage: "{{name}} kaldırılsın mı?",
        removeFallbackName: "bu senaryo",
        name: "Ad",
        command: "Komut",
        nameAccessibility: "Komut dosyası adı",
        commandAccessibility: "Komut dosyası komutu",
        nameRequired: "Ad gerekli",
        commandRequired: "Komut gerekli",
        newScript: "Yeni komut dosyası",
        editScript: "{{name}} düzenle",
        runAsService: "Hizmet olarak çalıştır",
        serviceHint:
          "Amble süreci denetler ve kullanılabilir bir bağlantı noktası atar",
        actions: {
          add: "Komut dosyası ekle",
          edit: "Düzenle",
          remove: "Kaldır",
        },
        nameDuplicate: "Bu ada sahip bir komut dosyası zaten mevcut.",
      },
      metadata: {
        title: "Meta veri oluşturma",
        info: "Yapay zeka istemlerine eklenen projeye özel talimatlar Amble meta veri oluşturmak için kullanır - bunları ekibinizin dal adlandırma, taahhüt stili veya PR formatı gibi kurallarını uygulamak için kullanın",
        branchName: "Şube adları",
        branchNamePlaceholder:
          "Kişisel dallar için dalların önüne feat/ veya fix/, mb/ ekleyin",
        commitMessage: "Mesajları tamamla",
        commitMessagePlaceholder:
          "Geleneksel Taahhütleri bir kapsamda kullanın",
        pullRequest: "Çekme istekleri",
        pullRequestPlaceholder:
          "Tek paragraflık bir özet ile başlayın, bir Test planı bölümü ekleyin",
      },
      writeFailures: {
        staleTitle: "Diskteki yapılandırma değiştirildi",
        staleDescription:
          "Kaydetmeden önce en son paseo.json dosyasını almak için yeniden yükleyin.",
        failedTitle: "Paseo.json kaydedilemedi",
        failedDescription:
          "Tekrar deneyin veya en son sürümü diskten yeniden yükleyin.",
      },
      actions: {
        reload: "Yeniden yükle",
        tryAgain: "Yeniden Dene",
        save: "Kaydet",
        saved: "Proje kaydedildi",
        saving: "Kaydediliyor...",
        cancel: "Vazgeç",
      },
    },
    aiAgents: {
      choosePage: "Sayfayı seçin: {{page}}",
      subtitle:
        "Bir model hesabı bağlayın. Projenizde çalışan temsilciyi seçin.",
      tabs: {
        connections: "Bağlantılar",
        agentSoftware: "Sağlayıcılar",
        routing: "Yönlendirme",
        usage: "Kullanım",
        experiments: "Deneyler",
        tools: "Araçlar",
        toolsAndPrompts: "Araçlar ve İstemler",
      },
      agentSoftware: {
        yourAgents: "Temsilcileriniz",
        yourAgentsHint:
          "Aracılar, kodunuz ve dosyalarınızla çalışan komut satırı araçlarıdır.",
        browseCatalog: "Temsilci kataloğuna göz atın",
        modelsNote: "Modeller her konuşmanın içinde seçilir.",
        tools: {
          title: "Araçlar ve izinler",
          description: "Tarayıcı erişimi",
        },
        instructions: {
          title: "Talimatlar",
          description: "Özel talimatlar ve bağlam",
        },
        orchestration: {
          title: "Düzenleme ve bağlı bilgisayarlar",
          description: "Temsilcileri cihazlarınız arasında koordine edin",
        },
        metadata: {
          title: "Meta Veri Oluşturma",
          description: "Yapay zeka ile proje meta verileri oluşturun",
        },
      },
      openToolsAndPrompts: "Araçlar ve istemleri açın",
      readOnlyToolSetup: "Salt okunur araç kurulumu",
      title: "Yapay Zeka ve Aracılar",
      groupLabel: "Yapay Zeka ve Aracılar",
      guidedAdvancedHint:
        "Tüm AI ayarlarını görmek için Görünümde Tam'a geçin.",
      orchestration: {
        navigation: {
          heading: "Bir bölüm seçin",
          local: "Modelleri, çalışanları, araçları ve talimatları seçin.",
          "cross-host":
            "Görevleri koordine edin ve bilgisayarlar arasındaki erişimi kontrol edin.",
          "remote-agent":
            "Diğer bilgisayarların modellerini kullanın; bu bilgisayarın modellerini paylaşın.",
        },
        agentSettings: "Temsilci araçları ve talimatları",
        saveFailed:
          "Bu ayar kaydedilemedi. Düzenlemeleriniz saklanır; tekrar deneyin.",
      },
      connections: {
        actions: "{{name}} eylem",
        title: "Bağlantılar",
        description: "Temsilcilerin kullanabileceği model hesapları bağlayın",
      },
      tools: {
        search: "Arama araçları",
        savedCount: "Kaydedilen MCP sunucu · {{count}}",
        custom: "Özel araç...",
        noMatches: "Eşleşen araç yok",
        clearSearch: "Aramayı temizle",
        resumeDraft: "Taslağı devam ettir",
        figmaEligibility: "Figma uygunluk...",
        title: "Araçlar",
        subtitle:
          "{{computer}} üzerindeki aracıların MCP sunucuları aracılığıyla diğer uygulamaları ve hizmetleri kullanmasına izin verin.",
        appliesAfterSave:
          "Kaydettikten sonra başlatılan aracılar için geçerlidir.",
        count: "Araçlar · {{count}}",
        add: "Araç ekle",
        addAria: "Araç ekle",
        pasteAConfig: "Bir yapılandırma yapıştırın",
        loading: "Araçlar yükleniyor…",
        offline: "Çevrimdışı — değişiklik yapmak için yeniden bağlanın.",
        readOnly: "Yalnızca Tam Erişime sahip kişiler araçları değiştirebilir.",
        olderHost: "Araç eklemek için {{computer}}'ı güncelleyin.",
        empty: {
          title: "Henüz hiçbir araç bağlanmadı",
          body: "Temsilcilerin veritabanı, sorun izleyici veya tasarım aracı gibi başka bir uygulamayı kullanmasına izin vermek için bir MCP sunucusu bağlayın.",
        },
        loadError: "Araçlar yüklenemedi. {{diagnostic}}",
        saveError: "Bu araç kaydedilemedi. {{diagnostic}}",
        retry: "Yeniden Dene",
        row: {
          localSubtitle: "Yerel komut · {{command}}",
          remoteSubtitle: "Uzak · {{host}}",
          oauthSignIn: "Oturum açın…",
          oauthSignInAgain: "Tekrar oturum açın…",
          oauthDisconnect: "oturumu Kapat",
          oauthConnected: "Giriş yapıldı",
          oauthPending:
            "Tarayıcıda oturum açmayı {{computer}} tarihinde tamamlayın…",
          oauthNeedsSignIn:
            "Oturum açma süresi doldu. Tekrar Oturum aç'ı seçin.",
          oauthFailed: "Oturum açma işlemi tamamlanmadı ({{code}}).",
          oauthConfirmTitle: "{{name}}'da oturum açılsın mı?",
          oauthConfirmBody:
            "Amble, {{host}}'da oturum açmak için ana bilgisayardaki tarayıcıyı açacaktır. Oturum açmadan önce tarayıcıdaki adresi kontrol edin.",
          local: "Yerel komut",
          remote: "Uzak sunucu",
          actions: "{{name}} eylem",
          edit: "Düzenle",
          duplicate: "Çoğalt",
          remove: "Kaldır",
          removeTitle: "{{name}} kaldırılsın mı?",
          removeBody:
            "Daha sonra başlatılan acenteler buna sahip olmayacak. Çalışan temsilciler mevcut araçlarını korur.",
        },
        support: {
          worksWith: "{{agents}} ile çalışır.",
          exceptions: "{{agents}} henüz araçları kullanamıyor.",
          none: "{{agents}} henüz araçları kullanamıyor.",
          rowAlwaysLoad:
            "Her zaman yükleme yalnızca Claude tarafından kullanılır.",
        },
        type: {
          localTitle: "Yerel komut",
          localBody: "{{computer}} (stdio) üzerinde bir program çalıştırır.",
          remoteTitle: "Uzak sunucu",
          remoteBody: "Bir URL (HTTP veya SSE'ye bağlanır.",
        },
        field: {
          name: "Ad",
          nameHint: "Temsilciler bu adı görür.",
          namePlaceholder: "github",
          command: "Komut",
          commandPlaceholder: "npx",
          arguments: "Argümanlar",
          argumentsHint: "Satır başına bir argüman.",
          argumentsPlaceholder: "-y\n@modelcontextprotocol/sunucu-github",
          url: "URL",
          urlHint: "HTTPS, localhost hariç.",
          urlPlaceholder: "https://mcp.example.com/mcp",
          transport: "Taşıma",
          http: "HTTP",
          sse: "SSE",
          env: "Ortam değişkenleri",
          addVariable: "+ Değişken ekle",
          headers: "Başlıklar",
          addHeader: "+ Başlık ekle",
          secretName: "Ad",
          secretValue: "Değer",
          newSecretValue: "Yeni değer",
          replace: "Değiştir",
          savedSecret: "Kaydedildi",
          revealSecret: "Değeri göster",
          hideSecret: "Değeri gizle",
        },
        advanced: {
          title: "Gelişmiş",
          alwaysLoadLabel: "Bu aracın işlevlerini her zaman yükle",
          alwaysLoadHint:
            "yalnızca Claude. Araç aramayı atlar; daha fazla bağlam kullanır.",
        },
        trust: {
          local:
            "Bu komut, bir aracı başlatıldığında kullanıcı hesabınızla {{computer}} üzerinde çalışır. Yalnızca güvendiğiniz araçları ekleyin.",
        },
        validation: {
          nameRequired: "Bir ad girin.",
          nameInvalid: "Yalnızca harf, rakam ve - ve _ kullanın.",
          nameReserved: "“{{name}}”, Amble'in kendi araçlarına ayrılmıştır.",
          nameDuplicate: "“{{name}}” adında bir araç zaten mevcut.",
          commandRequired: "Çalıştırılacak komutu girin.",
          urlRequired: "Bir URL girin.",
          urlInvalid: "https://. dahil tam bir URL girin",
          urlInsecure:
            "HTTPS kullanın. Düz HTTP yalnızca localhost için izin verilir.",
          secretKeyInvalid: "Bu giriş için geçerli bir ad girin.",
          secretValueRequired: "Bir değer girin veya satırı kaldırın.",
        },
        actions: {
          add: "Araç ekle",
          save: "Değişiklikleri kaydet",
          cancel: "Vazgeç",
          discardTitle: "Değişiklikler silinsin mi?",
          discardBody: "Bu araçta yaptığınız düzenlemeler kaybolacak.",
          discard: "At",
          keepEditing: "Düzenlemeye devam et",
          saving: "Kaydediliyor…",
          duplicateName: "{{name}}-kopyala",
        },
        paste: {
          title: "Bir yapılandırma yapıştırın",
          body: "Bir aracın dokümanlarından JSON yapıştırın.",
          placeholder:
            '{\n  "mcpServer\'lar": {\n    "github": { "command": "npx", "args": ["-y", "server-github"] }\n  }\n}',
          detected_one: "{{count}} sunucu bulundu",
          detected_other: "{{count}} sunucu bulundu",
          addValid_one: "1 araç ekle",
          addValid_other: "{{count}} araç ekle",
          transport: {
            local: "Yerel komut",
            http: "Uzak (HTTP)",
            sse: "Uzaktan (SSE)",
          },
          noneValid: "Eklenecek araç yok",
          issue: {
            invalidJson: "Bu geçerli değil JSON.",
            notAnObject: "Bir JSON araç nesnesi bekleniyordu.",
            noServers: "Bunda JSON hiçbir araç bulunamadı.",
            unknownShape: "Bu sürümün anlayabileceği bir araç değil.",
            nameReserved: "Ayrılmış adı kullanıyor {{name}}",
            missingCommand: "Eksik komut",
            missingUrl: "Eksik URL",
            conflictsExisting: "Mevcut “{{name}}” numaranızın yerini alacak",
          },
        },
      },
    },
    containers: {
      refresh: "Yenile",
      temporaryBadge: "Geçici",
      actions: "{{name}} için eylemler",
      tabs: {
        running: "Konteynerler",
        temporary: "Geçici",
        runningInfo:
          "Çalışma zamanının her kapsayıcısı bu bilgisayarda raporlanır. Daha yeni ana bilgisayarlar ayrıca durdurulmuş kapsayıcıları ve yaşam döngüsü kontrollerini de içerir.",
        temporaryInfo:
          "Bu bilgisayarda oluşturulan tek kullanımlık kaplar Amble. Durdurulurlar ve otomatik olarak kaldırılırlar.",
      },
      runtime: {
        available: "{{runtime}} mevcut",
        checking: "Denetleniyor…",
        unavailable: "Kapsayıcı çalışma zamanı yok",
        unavailableMessage:
          "Bu bilgisayarda Docker veya Podman eksik veya durduruldu.",
        code: "Kod: {{code}}",
        checkAgain: "Yeniden denetle",
        setupDocker: "Docker kur",
        unavailableHint: "Bu bilgisayara Docker veya Podman'ı yükleyin.",
      },
      search: {
        placeholder: "Bir konteyner bulun…",
        clear: "Aramayı temizle",
        empty: "Bu aramayla eşleşen kapsayıcı yok.",
      },
      state: {
        running: "Çalışıyor",
      },
      health: {
        healthy: "Sağlıklı",
        unhealthy: "Sağlıksız",
        starting: "Sağlık kontrolü başlıyor",
      },
      details: {
        toggle: "{{name}} için ayrıntıları göster",
        id: "Konteyner Kimliği",
        image: "Görüntü",
        command: "Komut",
        size: "Boyut",
        cpu: "CPU",
        memory: "Bellek",
        created: "Oluşturuldu",
        expires: "Süresi doluyor",
        ports: "Limanlar",
        status: "Durum",
      },
      remaining: {
        expiresIn: "Süresi {{duration}} içinde doluyor",
        expired: "Günü geçmiş",
      },
      remove: {
        menu: "Konteyneri kaldır…",
        confirmTitle: "Kap kaldırılsın mı?",
        confirmMessage:
          "Bu durdurulur ve {{name}} bu bilgisayardan kaldırılır.",
        action: "Kaldır",
      },
      tools: {
        title: "{{name}} araçlar",
        logs: "Günlükler",
        inspect: "İncelemek",
        exec: "Komutu çalıştır",
        files: "Dosyalara göz atın",
        refresh: "Yenile",
        run: "Çalıştır",
        list: "Liste",
        read: "Dosyayı oku",
        command: "Komut",
        commandPlaceholder: "Bir kabuk komutu girin",
        path: "Konteyner yolu",
        loading: "Yükleniyor…",
        empty: "Çıkış yok.",
        error:
          "Kapsayıcı aracı başarısız oldu. Kapsayıcı durumunu kontrol edip tekrar deneyin.",
        truncated: "Bu görünümün duyarlı kalması için çıktı kısaltıldı.",
      },
      manage: {
        start: "Başlat",
        stop: "Durdur",
        restart: "Tekrar başlat",
        pause: "Duraklat",
        unpause: "Sürdür",
        error:
          "Kapsayıcı değiştirilemedi. Mevcut durumunu kontrol edip tekrar deneyin.",
      },
      running: {
        empty: "Çalışan konteyner yok.",
        loading: "Çalışan konteynerler yükleniyor…",
        offline: "Çalışan kapsayıcılarını görmek için bu bilgisayara bağlanın.",
        errorLoad:
          "Bu bilgisayardan kapsayıcı listesi okunamadı. Tekrar deneyin.",
        errorDenied:
          "Bu cihazın bu bilgisayardaki kapsayıcıları görüntülemesine izin verilmiyor.",
        errorUnavailable:
          "Docker veya Podman bu bilgisayarda yüklü değil veya erişilebilir değil.",
      },
      temporary: {
        empty: "Geçici konteyner yok.",
        offline: "Geçici kapsayıcıları yönetmek için bu bilgisayara bağlanın.",
        errorLoad:
          "Geçici kapsayıcılar yüklenemedi. Bu bilgisayara yeniden bağlanın ve tekrar deneyin.",
        errorCreate:
          "Kapsayıcı oluşturulamadı. Görüntüyü ve bilgisayarın çalışma süresini kontrol edin.",
        errorRemove: "Kapsayıcı kaldırılamadı. Tekrar deneyin.",
        errorUnavailable: "Bu bilgisayarda kapsayıcı çalışma zamanı yok.",
      },
      list: {
        loading: "Konteynerler yükleniyor…",
      },
      create: {
        title: "Geçici kapsayıcı oluştur",
        info: "Bu bilgisayarda test yapmak için tek kullanımlık bir ortam.",
        imageHint: "Herhangi bir Docker veya Podman uyumlu görüntüyü kullanın.",
        action: "Kapsayıcı oluştur",
        creating: "Oluşturuluyor…",
      },
      form: {
        image: "Görüntü",
        imageRequired: "Bir resim adı girin.",
        imageInvalid: "Geçerli bir kapsayıcı görsel referansı kullanın.",
        name: "Ad (isteğe bağlı)",
        namePlaceholder: "amble-tmp-…",
        nameInvalid: "Harf, rakam, nokta, tire veya alt çizgi kullanın.",
        ttl: "Şundan sonra kaldır:",
        ttlHint: "Kap durur ve kendiliğinden çıkarılır.",
        ttlOptions: {
          minutes15: "15 dakika",
          minutes60: "1 saat",
          minutes240: "4 saat",
          minutes1440: "24 saat",
        },
      },
      subtitle:
        "Bu bilgisayarda kapları inceleyin ve kontrol edin veya geçici ortamlar oluşturun.",
      scope: "{{name}} — buradaki değişiklikler bu bilgisayarda geçerli olur",
    },
    addons: {
      title: "Eklentiler",
      trustedTitle: "Güvenilir kod",
      trustedDescription:
        "Bu ana bilgisayarda ve uygulamanın içinde korumalı alan oluşturmadan çalışırlar. Yalnızca güvendiğiniz kodu yükleyin.",
      empty: "Hiçbir eklenti yapılandırılmadı",
      discoverHint:
        "Çalışma alanı yüzeyi veya düzenleyici ekleyen eklentilere göz atın. Listeleme kodu yüklemez veya etkinleştirmez.",
      sourceLabel: "Eklenti kaynağı",
      sourcePlaceholder: "dizin, Git URL veya npm paketi",
      sourceHint: "Yüklenecek kaynağı girin.",
      install: "Eklentiyi yükle",
      installing: "Kurulum.",
    },
    ambleTools: {
      computerUse: {
        label: "Bilgisayar kullanımı",
        hint: "Aracılar bu bilgisayardaki izin verilen masaüstü uygulamalarını okuyabilir ve çalıştırabilir. Amble'in kendisi ve onay istemleri her zaman reddedilir.",
        on: "Açık",
        off: "Kapalı",
        loading: "Kontrol ediliyor...",
        failed: "Ayar okunamadı. Bu bilgisayardan yeniden deneyin.",
        unsupportedOs:
          "Bilgisayar kullanımı için macOS {{version}} veya üstü gerekir. Kullanmak için bu bilgisayarı güncelleyin.",
        helperMissing:
          "Birlikte verilen Açık Bilgisayar Kullanımı yardımcısı bu kurulumda eksik. Amble'yi yeniden yükleyin veya güncelleyin, ardından tekrar deneyin.",
        confirmTitle: "Bilgisayar kullanımı açılsın mı?",
        confirmMessage:
          "Temsilciler bu bilgisayara eklediğiniz uygulamalara tıklayıp yazabilecekler. Yalnızca rahat ettiğiniz uygulamaları ekleyin. Amble'in kendisi ve onay istemleri asla kontrol edilemez. Durdurma, bu bilgisayardaki her aracının kontrolünü geri alır.",
        confirmAction: "Aç",
        allowlistLabel: "İzin verilen uygulamalar",
        allowlistHint:
          "Uygulama listesinin bildirdiği gibi, satır başına bir uygulama adı. Bir ad çalışan bir uygulamayla eşleşir, asla bir pencere başlığıyla eşleşmez.",
        allowlistPlaceholder: "MetinDüzenle\nGoogle Chrome",
        allowlistPlaceholderWindows: "Not Defteri\nGoogle Chrome",
        allowlistPlaceholderOther: "Google Chrome",
        saveAllowlist: "Kaydet",
        browse: "Uygulamalara Göz At",
        browseTitle: "Uygulamaları seçin",
        browseSearch: "Uygulamaları arayın",
        browseLoading: "Yüklü uygulamalar aranıyor...",
        browseFailed:
          "Yüklü uygulamalar listelenemedi. Bunun yerine kutuya adları yazın.",
        browseEmpty: "Bu aramayla eşleşen uygulama yok.",
        browseOther: "Ayrıca listenizde",
        browseDone: "Bitti",
        readOnlyOn: "Bu bilgisayar için açık",
        readOnlyOff: "Bu bilgisayarda kapalı",
      },
      title: "Amble Araçlar",
      description:
        "Bu bilgisayardaki aracılara yönelik yerleşik araçlar, talimatlar ve beceriler.",
      browserAccess: "Tarayıcı araçları",
      relatedSettings: "İlgili takımlar",
      externalTools: "Harici araçlar (MCP)",
      open: "Aç",
    },
    hostGroups: {
      devices: "Bilgisayar",
      apps: "is",
      extensions: "Uzatmak",
    },
    search: {
      placeholder: "Arama ayarları",
      noResults: "Hiçbir ayar bulunamadı",
      paths: {
        typography: "Tipografi",
        advancedTypography: "Gelişmiş tipografi",
      },
    },
  },
  workspaceSwitcher: {
    title: "Son çalışma alanları",
    empty: "Yeni çalışma alanı yok",
    hints: {
      cycleKey: "Sekme",
      cycle: "döngü",
      jump: "zıplamak",
      releaseKey: "{{modifier}}'ı serbest bırak",
      switch: "Geçiş Yap",
      cancel: "Vazgeç",
    },
  },
  watchCompanion: {
    title: "Apple Watch",
    status: {
      paired: "Eşleştirilmiş",
      installed: "Yüklenen uygulamayı izle",
      reachable: "Şimdi ulaşılabilir",
      lastSnapshot: "Son anlık görüntü",
      never: "Henüz anlık görüntü yok",
      yes: "Evet",
      no: "HAYIR",
      unavailable: "Saat arkadaşı bu yapıya dahil değildir.",
    },
    background: {
      title: "Arka planda çalıştır",
      hint: "Saatte bunu seçin. Varsayılan olarak kapalıdır. Saat açıkken uygulama kapalıyken durumu yenileyebilir, aramaları yanıtlayabilir ve günlüğünü iletebilir. Gönderme ve onaylama işlemlerinin bu iPhone'da hâlâ Amble açık olması gerekiyor.",
    },
    capabilities: {
      title: "Saatin yapabilecekleri",
      voiceNotes: "Sesli notlar",
      approvals: "Bir bekleme isteğini onayla",
      fullCommand: "Komutun tamamını göster",
      queuedSend: "Yoğun bir sohbeti bekleyin",
      liveCalls: "Canlı aramalar",
      hints: {
        voiceNotes:
          "Saatte kayıt yapar ve telefonda yazıya döker. İncelenmeden hiçbir şey gönderilmez.",
        approvals:
          "Bir kez izin ver veya Reddet; yanıtladığınızda istek yeniden kontrol edilir.",
        fullCommand:
          "Düzenlenmiş komutun tamamı kaydırılabilir. İzin ver kesildiğinde devre dışı bırakılır.",
        queuedSend:
          "Bir not, İptal ve 10 dakikalık süre sonu ile yoğun bir sohbeti bekleyebilir.",
        liveCalls:
          "Etkinleştirildiğinde, kendi sağlayıcınız aracılığıyla ön plandaki iki yönlü ses.",
      },
    },
    ring: {
      title: "Saatinizi çaldırın",
      agent: "Arayın",
      hint: "Bu temsilcinin eşleştirilmiş saati çalıyor. Arama yalnızca saat üzerinden cevap verdiğinizde başlar.",
      action: "Yüzük izle",
      none: "Saati çalmak için bağlı bilgisayarla bir sohbet açın.",
      sent: "Saat {{title}} için çalıyor.",
      failed: "Saat çalınamadı. Saat bağlantısını kontrol edin.",
    },
    runtime: {
      title: "Ana bilgisayar sesi çalışma zamanı",
      host: "Bilgisayar",
      status: "Durum",
      action: "İsteğe bağlı bileşen",
      hint: "SHA-256 tarafından sabitlendi. Yalnızca siz onayladıktan sonra yüklenir ve istediğiniz zaman kaldırılabilir.",
      install: "Yükle",
      remove: "Kaldır",
      installTitle: "Saat sesi çalışma zamanı yüklensin mi?",
      installMessage:
        "İsteğe bağlı çalışma zamanını sabitlenmiş sürümünden {{host}} üzerine yükler. Daha sonra kaldırılabilir.",
      removeTitle: "Saat sesi çalışma zamanı kaldırılsın mı?",
      removeMessage:
        "İzleme çağrıları, tekrar yüklenene kadar kullanılamaz duruma geri döner.",
      installed: "Sesli çalışma zamanının yüklü olduğunu izleyin.",
      removed: "İzleme sesi çalışma zamanı kaldırıldı.",
      failed: "İzleme sesi çalışma zamanı isteği başarısız oldu.",
      unavailable:
        "Çalışma zamanını kontrol etmek için bu bilgisayara bağlanın.",
      loading: "Denetleniyor…",
      statusInstalled: "Yüklendi ({{version}})",
      statusAbsent: "Yüklü değil",
    },
    log: {
      title: "Sorun günlüğünü izle",
      hint: "Yalnızca olaylar ve zamanlamalar. Not, başlık, yol veya ses yok.",
      empty: "Hiçbir izleme sorunu kaydedilmedi.",
      summary: "{{events}} olaylar, {{size}}",
      share: "Günlüğü paylaş",
      clear: "Günlüğü Temizle",
      clearTitle: "Saat sorun günlüğü temizlensin mi?",
      clearMessage: "Bu, kaydedilen etkinlikleri bu telefondan kaldırır.",
      shared: "Paylaşılan sorun günlüğünü izleyin.",
      shareFailed: "Saat sorun günlüğü paylaşılamadı.",
      cleared: "Sorun günlüğünün temizlenmesini izleyin.",
    },
  },
  voicePreview: {
    label: "Ses önizlemesi",
    hint: "Seçilen ses ve hızda kısa bir İngilizce örneği dinleyin.",
    openAiHint:
      "Seçilen sesin kısa bir örneğini dinleyin. O bilgisayarda kayıtlı OpenAI anahtarını kullanır.",
    play: "Oynat",
    stop: "Durdur",
    loading: "Numune hazırlanıyor…",
    playing: "Örnek çalınıyor…",
    testMessage: {
      label: "Test mesajı",
      change: "Test Mesajını Değiştir",
      title: "Test mesajını değiştir",
      field: "Test mesajı",
      reset: "Varsayılana sıfırla",
      counter: "{{length}} / {{max}}",
      tooLong: "Bunu {{max}} karakter veya daha az olacak şekilde tutun.",
      usesDefault: "Varsayılan mesaj kullanılacaktır.",
    },
    blocked: {
      offline:
        "Bu bilgisayar çevrimdışı. Bir örnek dinlemek için yeniden bağlayın.",
      saveModel: "Seçtiğiniz modelin seslerini duymak için kaydedin.",
      saveOpenAi: "Bu sesi duymak için bu OpenAI değişiklikleri kaydedin.",
      modelChecking: "Ses modeli kontrol ediliyor…",
      modelDownloading: "Ses modeli hâlâ indiriliyor.",
      modelMissing: "Ses modeli henüz indirilmedi. Aşağıdan indirin.",
    },
    failed: {
      offline: "Bilgisayar çevrimdışı oldu. Tekrar bağlayın ve tekrar deneyin.",
      outdated: "Sesleri duymak için o bilgisayarda Amble'yi güncelleyin.",
      localNotSetUp: "Bu bilgisayarda yerel ses kurulmamış.",
      openAiNotSetUp:
        "OpenAI sesi bu bilgisayarda hazır değil. Bir tuşun kayıtlı olduğundan ve ses modunun açık olduğundan emin olun.",
      openAiFailed:
        "OpenAI örneği oluşturamadı. Anahtarı, adresi ve modeli kontrol edin.",
      addon:
        "Telaffuz eklentisi bu sesi konuşamadı. Bu bilgisayara yeniden yükleyin.",
      playback: "Bu cihaz örneği oynatamadı.",
      host: "Bilgisayar numuneyi oluşturamadı. Tekrar deneyin.",
    },
    replyFailed: {
      message: "Bu yanıt yüksek sesle okunamadı. {{reason}} ({{code}})",
      offline: "Bilgisayar çevrimdışı. Tekrar bağlayın ve tekrar deneyin.",
      outdated:
        "Yanıtları yüksek sesle okumak için o bilgisayarda Amble güncellemesini yapın.",
      localNotSetUp: "Bu bilgisayarda yerel ses kurulmamış.",
      openAiNotSetUp:
        "OpenAI sesi bu bilgisayarda hazır değil. Bir tuşun kayıtlı olduğundan ve ses modunun açık olduğundan emin olun.",
      openAiFailed:
        "OpenAI bu cevabı söyleyemedi. Anahtarı, adresi ve modeli kontrol edin.",
      addon:
        "Telaffuz eklentisi bu sesi konuşamadı. Bu bilgisayara yeniden yükleyin.",
      playback: "Bu cihaz sesi çalamadı.",
      host: "Bilgisayarın sesi bu cevabı söyleyemedi.",
    },
  },
  botsHeadings: {
    other: "Diğer botlar",
    expand: "{{name}}, {{total}} botları göster",
    collapse: "{{name}}, {{total}} botları gizle",
    teamChat: "Ekip sohbetini aç",
    moveUp: "Yukarı taşı",
    moveDown: "Aşağı taşı",
    settings: "Yeniden adlandırın veya silin",
    inProject: "{{name}} projesinde",
    newProject: "Yeni proje",
    add: "Ekle",
    limit:
      "64 projeniz var, en çok Amble tutulur. Başka bir tane eklemek için birini silin.",
    none: "hiçbir projede",
    hint: "Bot, her bir projesinin altında listelenir. Bir proje botları gruplandırır ve onlara erişim vermez.",
  },
  replySpeed: {
    setting: "Yanıt hızını göster",
    hint: "Aracı yazılımı bunu bildirdiğinde yanıtın altında saniye başına belirteçleri gösterir (Pi, OMP ve OpenCode 2). Bu cihazda tutuldu.",
    value: "~{{rate}} tok/sn",
    spoken: "Saniyede yaklaşık {{rate}} jetonla yazıldı",
  },
  connectionUsage: {
    backAt: "{{time}} konumuna geri dön",
    used: "Kullanılan %{{percentage}}",
  },
  quickAccess: {
    bar: "Hızlı Erişim Çubuğu",
    home: "Ev",
    computers: "Bilgisayarlar",
    manageComputers: "Bilgisayarları yönet",
    account: "Hesap",
    signedIn: "Giriş yapıldı",
    signedOut: "Oturum açılmadı",
    signIn: "Giriş yap",
    accountSettings: "Hesap ayarları",
    moreDestinations: "Daha Fazla",
    newChat: "Yeni",
    projects: "Projeler",
  },
  cloudUsage: {
    title: "Amble Cloud kullanım",
    runningTime: "Koşu süresi",
    storage: "Depolamak",
    storageHint:
      "Bilgisayarlar durdurulduğunda da dahil olmak üzere disk artık tutuluyor.",
    hours: "{{used}} saat",
    hoursOfIncluded: "{{used}} / {{included}} saat dahil",
    gib: "{{used}} GiB",
    gibOfIncluded: "{{used}} / {{included}} GiB",
    percentUsed: "Kullanılan %{{percent}}",
    lastDays: "Son {{days}} gün",
    rollingWindow:
      "Devam eden {{days}} günlük bir pencere üzerinden sayıldığından sabit bir sıfırlama tarihi yoktur. Yaşlandıkça çalışma süresi azalır.",
    unconfirmed:
      "Şu anda çalışan bir bilgisayar gibi, henüz onaylanmış bir durağı olmayan zamanı içerir.",
    exhausted: "Dahil edilen çalışma saatleri tükendi.",
    updated: "Güncellendi {{time}}",
    noUsage: "Son {{days}} günde bulut kullanımı yok.",
    notIncluded: "Amble Cloud mevcut planınıza dahil değil.",
    loading: "Bulut kullanımı yükleniyor…",
    unavailable: "Bulut kullanımı şu anda kullanılamıyor.",
    stale: "Yenileme başarısız oldu. Bilinen son kullanım gösteriliyor.",
    signedOut: "Bulut kullanımını görmek için Amble hesabınızda oturum açın.",
    signInAgain: "Bulut kullanımını görüntülemek için tekrar oturum açın.",
    refresh: "Yenile",
    refreshLabel: "Bulut kullanımını yenile",
    openCloud: "Amble Cloud'u aç",
  },
  modelCatalogue: {
    costLow: "Daha düşük maliyet",
    costHigh: "Daha yüksek maliyet",
    retiresOn: "Emekli oluyor {{date}}",
    retired: "Emekli",
    remapped:
      "{{from}} kullanımdan kaldırıldı, dolayısıyla Amble, {{to}} kullanıyor.",
  },
  reactions: {
    react: "Bir tepki ekleyin",
    remove: "Tepkinizi ortadan kaldırır",
    yours: "Tepkiniz: {{emoji}}",
    agents: "Temsilcinin tepkisi: {{emoji}}",
    failed: "Tepkiniz kaydedilemedi. Tekrar deneyin.",
    names: {
      thumbsUp: "Başparmak havaya",
      thumbsDown: "Beğenmedim",
      heart: "Kalp",
      laugh: "Gülmek",
      surprised: "Şaşırmış",
      sad: "Üzgün",
    },
  },
  computerControl: {
    line: "Bu temsilci {{computer}} üzerinde {{app}}'ı kontrol ediyor",
    lineNoComputer: "Bu temsilci {{app}}'ı kontrol ediyor",
    pill: "{{app}} kontrol ediliyor",
    stopAction: "{{computer}} üzerinde {{app}} kontrolünü durdur",
    stopActionNoComputer: "{{app}}'ı kontrol etmeyi bırak",
    stop: "Durdur",
    hint: "Bu bilgisayardaki bilgisayar kontrolünü durdurur. Her temsilcinin bir sonraki masaüstü eylemi size tekrar sorar.",
    failed: "Durdurulamadı. Tekrar deneyin.",
  },
  appBadge: {
    title: "Uygulama simgesi rozeti",
    mode: {
      unread: "Okunmamış sohbetler",
      needsYou: "Sadece sana ihtiyacı var",
      off: "Kapalı",
    },
    caption: {
      unread:
        "Görmediğiniz bir yanıtın veya sizi bekleyen bir onayın veya sorunun olduğu sohbetleri sayar.",
      needsYou:
        "Girişinize ihtiyaç duyan sohbetleri sayar: onaylar, sorular ve görünmeyen hatalar.",
      off: "Amble'nin simgesi hiçbir sayı göstermiyor.",
    },
    closed: {
      title: "Amble kapalıyken",
      ios: "Bir bilgisayarın uyarıları numarayı günceller. Diğer değişiklikler ve uyarıların kapalı olduğu her şey Amble'i açtığınızda gösterilir.",
      android:
        "Android bir uyarı beklerken simgeyi işaretler. Amble'i açtığınızda numara güncellenir.",
    },
    blocked: {
      title: "Numara gösterilemiyor",
      ios: "iOS Ayarlarında Amble için bildirimlere ve rozetlere izin verin.",
      android:
        "Bu başlatıcı, uygulama simgelerinde sayılar göstermiyor veya Amble'nin bildirimleri kapalı.",
    },
    oldHost:
      "Uyarıların numarayı güncelleyebilmesi için bu bilgisayardaki Amble adresini güncelleyin.",
  },
  desktopKeyBar: {
    name: "Klavye çubuğu",
    escape: "Kaçmak",
    tab: "Sekme",
    enter: "Girmek",
    up: "Yukarı ok",
    down: "Aşağı ok",
    left: "Sol ok",
    right: "Sağ ok",
    ctrl: "Ctrl",
    alt: "Alternatif",
    shift: "Vardiya",
    meta: "Meta",
    modifierHint: "Yalnızca sonraki tuşa uygulanır.",
    metaHint:
      "Windows üzerinde Windows tuşu, Mac'te Komut. Yalnızca sonraki tuşa uygulanır.",
    pending: "Sonraki anahtar: {{keys}}",
    paste: "Yapıştır",
    pasteLabel: "Bilgisayara yapıştır",
    pasteHint:
      "Bilgisayarın yapıştırma kısayolunu gönderir. Bu cihazın değil bilgisayarın panosunu yapıştırır.",
    more: "Daha Fazla",
    tools: "Klavye araçları",
    toolsHint: "İşlev tuşları, Ana Sayfa, Son, Sil ve kısayollar.",
    showKeyboard: "Klavyeyi göster",
    hideKeyboard: "Klavyeyi gizle",
    needsControl: "Klavye çubuğunu kullanmak için kontrolü elinize alın.",
    needsConnection:
      "Masaüstü bağlandığında ve hazır olduğunda klavye çubuğu kullanılabilir.",
    sendFailed:
      "Klavye girişi gönderilemedi. Tekrar denemek için yeniden bağlanın.",
    sendDenied:
      "Klavye çubuğu kullanılamıyor. Bağlantıyı ve kontrol iznini kontrol edin.",
  },
  recoveredDatabase: {
    title: "Amble kayıtlı verilerini kurtardı",
    partial:
      "Amble veritabanını okuyamadı, bu yüzden yeni bir tane başlattı. Geri yüklendi: {{restored}}. Okunamadı: {{unreadable}}.",
    nothing:
      "Amble veritabanını okuyamadı, bu yüzden yeni bir tane başlattı. Eski dosyadaki hiçbir şey okunamadı.",
    copy: "El değmemiş bir kopya {{path}} konumundadır. Amble onu asla silmez.",
  },
  helpCenter: {
    browseTopics: "Konulara göz atın",
    allTopics: "Tüm konular",
    expandAll: "Yanıtları genişlet",
    collapseAll: "Yanıtları daralt",
    articleCount: "Makaleler: {{count}}",
    results: "Sonuçlar: {{count}}",
    noResultsHint:
      "Bağlanma, önizleme, modelleme veya yayınlama gibi bir özelliği veya eylemi deneyin.",
    recovery: "Yardıma ihtiyacınız varsa",
    englishDetails:
      "Ayrıntılı kılavuzlar şu anda İngilizcedir. Mevcut çevrilmiş yanıtlar mevcut olmaya devam edecektir.",
    categories: {
      start: "Başlarken",
      connections: "Bilgisayarlar ve erişim",
      projects: "Projeler ve çalışma alanları",
      agents: "Yapay Zeka ve Aracılar",
      bot: "Bots ve Spaces",
      apps: "Önizlemeler, paylaşım ve yayınlama",
      files: "Dosyalar, Git ve terminaller",
      activity: "Etkinlik ve programlar",
      settings: "Ayarlar ve eklentiler",
      recovery: "Sorun giderme ve destek",
    },
    articles: {
      bot: {
        title: "Bir Bot uzman görüşmesi başlatın",
        text: "Bots, Amble'nin her zaman açık olan temsilcileridir: bir temsilciye bir görev verin, o da işi böler ve arka planda otomatik olarak halleder. Bots sayfası aynı zamanda Amble'nin uzman ve belge görünümüdür. Uzman kimliğini, talimatlarını ve yetkili referanslarını yazdığınız görevden ayrı tutar.",
        steps: [
          "Ana gezinme menüsünden Bots'yi açın, ardından BOTS konusunda bir uzman seçin. Açılış oluşturucusu seçilen bilgisayarı ve mevcut model/profil seçeneklerini kullanır.",
          "Uzman satırının artı veya satır içi Yeni sohbetini kullanarak o uzmanın bir sonraki konuşma taslağını başlatın. BOTS başlığının yanındaki artı yeni bir uzman yaratır ve onun yerine onun ayarlarını açar.",
          "Sohbete başlamadan önce ayarlarında yeni veya isimsiz bir uzmana bir ad verin. Mevcut taslağı atmadan talimatlarını, modelini ve referans seçeneklerini gözden geçirin.",
          "İsteği yazın ve açıkça gönderin. Önerilen istemler ve hazırlanan sayfa istekleri, siz gönderene kadar taslak halindedir. Son sohbetler mevcut görüşmelere geri döner.",
        ],
        recovery:
          "Seçilen model, bilgisayar veya hibe mevcut değilse kurulum veya erişim kılavuzunu izleyin. Uzmanların değiştirilmesi taslakları korur ve ana makinede halihazırda çalışmakta olan işleri durdurmaz.",
      },
      "bot-settings": {
        title: "Bir uzmanı ve araçlarını yapılandırma",
        text: "Uzman ayarları, yönlendirmeyi ve tercih edilen varış noktalarını tanımlar. Cihaz tercihleri ​​ana bilgisayar izinleri değildir ve bir modelin seçilmesi onu çalıştırmaz.",
        steps: [
          "Adını, talimatlarını, yetkili Spaces ve varsayılan hedefini düzenlemek için uzmanın ayarlarını açın. Kaydetmeden önce seçilen uzmanı kontrol edin.",
          "Söz konusu uzman için uygun bir doğrudan model/profil seçin. Kurallı konuşmasını oluştururken ilk istem verme isteğini gözden geçirin.",
          "Bots' Araçlar kontrollerinde, kayıtlı araçları ve bunların ayrı Etkin ve İlk Sor kararlarını inceleyin. Kayıtlı araçları yönet, seçilen bilgisayarın mevcut Araçlar ayarlarını açar.",
        ],
        recovery:
          "Yönetilen araç desteği, sağlayıcıya ve mevcut ana bilgisayar oturumuna bağlıdır. Kaydedilmiş bir anahtar veya keşfedilen bir araç, yaptırımı kanıtlamaz veya bir etkinlik aboneliği oluşturmaz. Sıradan sağlayıcı kabuğu, ağ ve masaüstü izinleri kendi kontrollerini korur.",
      },
      spaces: {
        title: "Spaces ve sayfaları düzenle",
        text: "Spaces, Bots sayfaları ve hiyerarşilerini düzenler. Yerel notlar cihaz verileridir ve bulutta oturum açmadan bağımsız kalır; otomatik olarak bir bilgisayarla paylaşılmazlar.",
        steps: [
          "Bots'de Spaces'yi açın ve bir Space seçin. Bir sayfayı bulmak veya amaçlanan hiyerarşide bir sayfa oluşturmak için mevcut arama, sıralama ve ızgara/liste kontrollerini kullanın.",
          "Odaklanılan düzenleyicide bir sayfa açın. Mevcut kontrolleri kullanarak zengin içeriğini veya kaynağını düzenleyin ve ayrılmadan önce tüm kaydetme veya çakışma uyarılarını koruyun.",
          "Bir aracının o sayfayla çalışmasını istediğinizde sayfa konuşmasını kullanın. Seçilen referansları ve hazırlanan talebi göndermeden önce inceleyin.",
          "Bir kopyaya ihtiyaç duyduğunuzda sayfanın Markdown dışa aktarma veya Bots ayarlarının incelenen cihaz kopyalama yedeklemesini/içe aktarmasını kullanın. İçe aktarılan cihaz verileri ana bilgisayar erişimini iletmiyor.",
        ],
        recovery:
          "Kaydetme başarısız olursa düzenleyiciyi açık tutun ve yeniden denemeyi, dışa aktarmayı veya çakışma kurtarmayı kullanın. Görünür bir yerel sayfa, bilgisayarın bu sayfayı aldığının kanıtı değildir.",
      },
      "bot-pages": {
        title: "Bir Space bağlayın ve bir sayfayı paylaşın",
        text: "Bir Space'in bağlanması, seçilen bilgisayarda boş Space meta veri oluşturur. Yalnızca açık bir Paylaşım bir sayfayı aktarır; yerel taslaklar ve bilgisayar versiyonları bu durumda farklılık gösterebilir.",
        steps: [
          "Space'ın bilgisayar bağlama eylemini kullanın ve amaçlanan bilgisayarı ve Space'ü doğrulayın. Ana bilgisayar eylemleri için bağlantı ve mevcut erişim gereklidir.",
          "Sayfanın aktarılmasını istediğinizde sayfanın Paylaş eylemini açıkça seçin. Sayfayı ve mevcut sahibi aracılığıyla verilen okuma/yazma izinlerini inceleyin.",
          "Cihaz ve bilgisayar sürümleri çakıştığında karşılaştırmayı açın, her iki taslağı da inceleyin ve amaçlanan sürümü onaylayın. İncelemede gösterilen tam revizyonu ve Space ilişkilendirmeyi koruyun.",
          "Değişiklikleri onaylamadan önce temsilci sayfası tekliflerini inceleyin. Kayıp veya zaman aşımına uğramış bir inceleme yanıtı, yeni bir düzenleme olarak yeniden oynatılmak yerine, tutulan kurtarma kimliği aracılığıyla incelenmelidir.",
        ],
        recovery:
          "Yenile, kirli yerel taslakları korur. Çevrimdışı veya reddedilen bir okuma, paylaşılan bir sayfanın silindiğine dair kanıt değildir. Yeniden bağlanın veya sahibine sorun, ardından üzerine yazmadan önce mevcut sürümleri inceleyin.",
      },
      "bot-knowledge": {
        title: "Anıları ve öğrenme önerilerini gözden geçirin",
        text: "Bots' Anılar ve araştırma yardımcı programı, seçilen görüşmeye ilişkin yetkili bilgileri gösterir. Anılar ve öğrenme tercihleri ​​tavandır; ana bilgisayar gerçek erişime ve yürütmeye sahiptir.",
        steps: [
          "Anılar ve araştırmayı açın ve istediğiniz bilgisayarı, konuşmayı ve uzmanı seçin. Bir anıyı okumadan veya düzenlemeden önce tam bağlamı kontrol edin.",
          "Açık hafıza düzenleme, kaydetme veya geri çağırma eylemlerini kullanın. Geri çağırma gönderilmemiş bir istek hazırlar; sessizce bir istem göndermez.",
          "Bir anıyı veya beceriyi onaylamadan önce, elde edilen öğrenme kanıtlarını ve değişmez öneriyi gözden geçirin. Bir proje özetini veya beceri içe aktarma incelemesini açmak, onu kaydetmez veya yüklemez.",
          "Hedef sahibindeki mevcut Kaydet, Önizleme ve Uygula kontrollerini kullanın. Onaylanmış bir beceriyi yayınlamak, kanıt toplamaktan ayrı bir gözden geçirilmiş eylemdir.",
        ],
        recovery:
          "Eski revizyonlar, erişim kaybı veya belirsiz yazma durumları için taslağı koruyun ve yeniden denemeden önce mevcut ana bilgisayar durumunu inceleyin. Daha sonra öğrenmeyi etkinleştirmek, daha önceki konuşma geçmişini geriye dönük olarak kaydetmez.",
      },
      "bot-research": {
        title: "Bots araştırmayı yürütün veya hazırlayın",
        text: "Araştırma, seçilen görüşmeyle ilgili soruyu, alıntı yapılan kaynak kayıtlarını, sınırlamaları ve gerçek sonucu tutar. Açılış Araştırması hiçbir model, arama hizmeti veya izleme başlatmaz.",
        steps: [
          "Anılar ve araştırma > Araştırma'yı açın. Soruyu girin ve tüm genel sorguları, kaynak URL'ları ve bellek katılımlarını inceleyin.",
          "Özel koşucunun desteklendiği durumlarda uygun araştırma modelini ve mevcut kayıtlı arama hizmetini seçin. Bu seçim uzmanın sıradan sohbet modelinden bağımsızdır.",
          "Gönderilmemiş bir isteği mevcut konuşma üzerinden hazırlamak için Açıkça Çalıştır'ı veya Sohbette hazırlan'ı kullanın. Aramayı yönet hizmeti, ana bilgisayarın normal Araçlar yapılandırma sahibini açar.",
          "Yakalanan özeti, kaynak başlıklarını/URLs/alıntıları, sınırlamaları ve kısmi, başarısız veya iptal edilen sonucu okuyun. Kaynak referansları, her iddianın doğru olduğuna dair bağımsız bir garanti değil, bildirilen kanıtlardır.",
        ],
        recovery:
          "Yerel arama kullanılamıyorsa, sunulan açık genel URL'leri veya kurulum kılavuzunu kullanın. Araç keşfi tek başına devam eden bir olay aboneliği veya izleme hizmeti oluşturmaz. Bilinmeyen sonuçlar incelenir, başka bir modelde otomatik olarak yeniden çalıştırılmaz.",
      },
      tools: {
        title: "Araçlar veya Çalışma Alanı Araçlarını seçin",
        text: "Araçlar ve istemler, bilgisayar kapsamlı MCP araçları, Amble Araçları ve aracı talimatlarını içerir. Yerel Çalışma Alanı Araçları ayrı bir çalışma alanı ekranıdır.",
        steps: [
          "Ayarlar > seçili bilgisayar > Araçlar ve istemler'i açın. Kaydedilmiş araçları ekleyin veya düzenleyin, bir yapılandırma yapıştırın veya kayıtlı bir araç bağlantısını test edin.",
          "Kaydedilen araçların altındaki Amble Araçlar, bilgisayarlar arası erişimi, aracı talimatlarını, tarayıcı araçlarını, bilgisayar kullanımını, meta veri istemlerini ve becerileri içerir. GitHub veya Linear salt okunur kurulum ve kayıtlı araç kullanıcı arayüzleri için, bilgisayarın Bağlantılar sayfasını açın ve kaydetmeden önce yapılandırmayı, sağlayıcı desteğini ve güveni inceleyin.",
          "Ana bilgisayarın desteklediği yerel Görevler, Pano, Ortamlar ve Temizleme için Çalışma Alanı Araçlarını kullanın. İzin verilen bir çalışma alanını açıkça seçin; bu seçim aktif çalışma alanınızı değiştirmez.",
          "Çalışma Alanı Araçları Ekle mevcut bağlantıyı, durumu veya tarif formunu açar; kaydetmez, komut çalıştırmaz veya erişim izni vermez.",
        ],
        recovery:
          "Aracı MCP yapılandırması yerel bir Jira/Linear bağlantı kurmaz. Çevrimdışı, reddedilen ve desteklenmeyen ana bilgisayarların kurtarma işlemleri farklıdır; gerçek özelliğin gösterdiği durumu kullanın.",
      },
      tasks: {
        title: "Jira veya Linear Görevleri Kullan",
        text: "Yerel Görevler, seçilen bilgisayarın kayıtlı Jira veya Linear bağlantılarını kullanır. Bir aracının salt okunur MCP kurulumundan ayrıdır ve sağlayıcı proje/ekip seçimi Görevler içinde kalır.",
        steps: [
          "Sunulan yerlerde Çalışma Alanı Araçları > Görevler'i açın. Mevcut yerel bağlantı formunu açmak için Ekle'yi kullanın, ardından açık yapılandırmasını tamamlayın ve akışı kaydedin.",
          "Çevrimiçi ana bilgisayar ve yönetim/yazma erişiminiz uygun olduğunda ve yerel bir Jira veya Linear kaynak yapılandırıldığında, Arayüz modundan birinde çalışma alanı + menüsünden veya Yeni sekme panelinden Görevler'i açın.",
          "Görevler'de kaynağı ve sağlayıcı projesini/ekibini seçin. Sorun listesini ve ayrıntılarını okuyun, ardından göndermeden önce tüm oluşturma, düzenleme, geçiş veya sorunla bağlantılı çalışma alanı eylemlerini inceleyin.",
          "Bekleyen veya belirsiz bir sağlayıcı işlemi için tutulan işlem günlüğünü ve kurtarmayı inceleyin. Bilinmeyen bir sonucu değiştirmek için yinelenen sorunlar veya bağlantılar oluşturmayın.",
        ],
        recovery:
          "Kaynaklar şu anda bilgisayar kapsamına alınmıştır; Amble mevcut çalışma alanından proje-izleyici bağlantısı sonucunu çıkarmaz. Görevler yoksa yerel kaynak meta verilerini, ana bilgisayar kapasitesini, bağlantıyı ve izinleri kontrol edin.",
      },
      board: {
        title: "Çalışma alanı panosuyla çalışmayı planlayın",
        text: "Yönetim kurulu manuel proje planlama durumunu izler. Bir kartın durumu veya ilerleme notu, bir aracının, komut dosyasının, testin veya bağlantılı görevin tamamlandığını kanıtlamaz.",
        steps: [
          "Amaçlanan çalışma alanı/proje için Çalışma Alanı Araçları > Çalışma Alanı panosunu açın. Yeni bir sütun istediğinizde mevcut Ekleme durumu formuna odaklanmak için Ekle'yi kullanın.",
          "Kartın durumunu, Yukarı taşı/Aşağı taşı, ilerleme notu ve Aç kontrollerini kullanın. Atanmamış, bir kartın durum sütunu olmadığında kayıtlı ilerleme notunu tutar.",
          "Açık Yeniden Adlandır, Sola/sağa taşı veya Sütunu sil eylemlerini kullanın. Boş olmayan bir durumun silinmesi, bir değiştirme durumunun seçilmesini gerektirir.",
          "Destekleniyorsa Görev güncellemelerini bağla'yı etkinleştirin ve ardından Bağlı görevleri kontrol edin. Bağlantılı görevi güncellemeden önce bir geçiş seçin ve incelemesini onaylayın; Bir pano sütununu değiştirmek tek başına bu sağlayıcı geçişini gerçekleştirmez.",
        ],
        recovery:
          "Bir revizyon çakışması durumunda yerel notunuzu saklayın ve tekrar kaydetmeden önce yenilenen ana bilgisayar anlık görüntüsünü inceleyin. Başarısız bir bağlantılı görev güncellemesi, pano durumunu değiştirmeden bırakır.",
      },
      environments: {
        title: "Bir çalışma alanı ortamı tarifini gözden geçirin ve çalıştırın",
        text: "Ortamlar, açık bir çalışma alanı tarifini ve çalışma süresini yönetir. Mevcut ana makine yeteneği ve yönetim/yazma yetkisini gerektirir; yalnızca panelin açılması hiçbir şey sağlamaz.",
        steps: [
          "Hedeflenen bilgisayar, proje ve çalışma alanı için Çalışma Alanı Araçları > Geliştirme ortamı'nı açın. Ekle, mevcut tarif düzenleyiciyi ortaya çıkarır.",
          "Gerçek JSON tarifini düzenleyin ve doğrulayın, sahibi aracılığıyla kaydedin ve bir komut incelemesi isteyin. Düzenleme eski incelemeyi geçersiz kılar; geçersiz JSON daha önceki geçerli bir tarif gönderemez.",
          "İncelenen komutun tamamını okuyun ve İncelenen komutu çalıştır komutunu yalnızca etkisini istediğinizde kullanın. İncelemenin kendisi hiçbir şey çalıştırmaz.",
          "Onaylanmış bir çalışma zamanı sonucundan sonra açık Bağlan veya Ortamı Aç çalışma alanı eylemlerini kullanın. Kaydedilen Amble bağlantı ve SSH kimlik doğrulama/ana bilgisayar anahtarı incelemesi mevcut sahiplerini korur.",
        ],
        recovery:
          "Kayıp bir yanıt için çalışma zamanını yenileyin ve inceleyin. Gözden geçirilen komut dağıtımını yeniden dene, teklif edildiğinde orijinal inceleme/işlem kimliğini yeniden kullanır; Destroy, yıkıcı onayını koruyor. Otomatik olarak yeni bir Oluşturma işlemi başlatmayın.",
      },
      cleanup: {
        title: "Çalışma alanı temizliğini inceleyin",
        text: "Çalışma alanı temizleme, adayları mevcut ana bilgisayar sahibi aracılığıyla tarar ve inceler. Aday listelemenin aktif çalışmayı arşivleme veya kaldırma izni yoktur.",
        steps: [
          "Amaçlanan proje için Çalışma Alanı Araçları > Çalışma Alanı temizliği'ni açın. Mevcut bilgisayar, proje ve koruma nedenlerini kontrol edin.",
          "Sunulan taramayı çalıştırın, aday ayrıntılarını inceleyin ve yalnızca temizlemeyi düşündüğünüz işi seçin.",
          "Önerilen efektlerin tamamını inceleyin ve mevcut arşiv onayını tamamlayın. Aktif çalışmayı, taslakları ve korunan kaynakları mevcut sahipleriyle birlikte tutun.",
        ],
        recovery:
          "Kapsam, erişim veya aday durumu değişirse yenileyin ve tekrar inceleyin. Temizleme, Ekle formu yerine Aç eylemi içerir ve otomatik birleştirme veya dal silme iş akışı değildir.",
      },
      overview: {
        title: "Amble nasıl çalışır?",
        text: "Amble proje çalışmasını, yapay zeka konuşmalarını ve canlı uygulamaları birbirine bağlar. Bir bilgisayar dosyaları ve işlemleri barındırır; bağlı bir cihaz, sahibinin kullanmanıza izin verdiği çalışmayı gösterir.",
        steps: [
          "Projeler'de başlayın. Bir bilgisayar, ardından bir proje veya paylaşılan bir uygulama seçin. Çalışmayı açmadan veya değiştirmeden önce bilgisayar adını kontrol edin.",
          "Bir konuşmayı ve onu destekleyen görüşleri bir arada tutmak için bir çalışma alanı açın. Masaüstünde uygulama ve konuşma yan yana görünebilir; kompakt düzenler aralarında geçiş yapmanın bir yolunu sağlar.",
          "Bir temsilciden değişiklik yapmasını isteyin, bir terminal kullanın veya bir uygulama önizlemesi başlatın. Bunlar ayrı eylemlerdir: Bir projeyi açmak veya Yardım'ı okumak, bir aracıyı veya uygulamayı başlatmaz.",
          "Bir daveti paylaşmadan veya bir yayın yayınlamadan önce sonucu inceleyin. Çalışan bir süreç tek başına bir uygulamanın çalıştığını göstermez.",
        ],
        recovery:
          "Amble'de yeni misiniz? Aşağıdaki isteğe bağlı izlenecek yolu açın. Kapatıp işinize dönebilirsiniz; açık kurulum seçenekleri mevcut ayarlarıyla gerçekleştirilir.",
      },
      navigation: {
        title: "Amble etrafında yolunuzu bulun",
        text: "Projeler, projeleri ve paylaşılan uygulamaları bulabileceğiniz yerdir. Etkinlik, dikkat edilmesi gereken işe geri dönmenize yardımcı olur. Ayarlar bu cihazı seçilen bir bilgisayardan ayırır.",
        steps: [
          "İş bulmak için Projeler aramasını ve bilgisayar veya proje filtrelerini kullanın. Kaydedilmiş bir öğe eksikse, başka bir proje oluşturmadan önce filtreleri ve arşivlenmiş çalışma görünümünü kontrol edin.",
          "Bir çalışma alanının görüşmesini, uygulamasını veya destek sekmesini açın. Gelişmiş çalışma alanı kontrolleri için Basitleştirilmiş'te Geliştirici Araçları'nı açın; Tam, daha fazla kontrolün görünür olmasını sağlar.",
          "Telefonda, Projeler'e ve çalışma alanının Dosyalar veya destekleyici görünümler için araçlar eylemlerine dönmek için ana menüyü kullanın. Uygulama önizlemesinin Agent'a kendi dönüşü vardır.",
          "? Yardım, sürüm notları, tanılama ve sorun raporlama menüsü. Klavye kısayolları, onları destekleyen cihazlarda görünür.",
        ],
        recovery:
          "Bir görünümü değiştirmek, çalışmasını durdurmak anlamına gelmez. Sonlandırmak istediğinizde uygulamanın, aracının veya terminalin kendi durdurma eylemini kullanın.",
      },
      interface: {
        title: "Basitleştirilmiş veya Tam'ı seçin",
        text: "Ayarlar > Görünüm > Arayüz, bu cihazda ne kadar çalışma alanı ayrıntısının gösterileceğini değiştirir. Geliştirme erişimi vermez veya bağlı bilgisayarın izinlerini değiştirmez.",
        steps: [
          "Açıklama aracılığıyla kullanılabilen geliştirici araçlarıyla konuşma, önizleme ve paylaşım yoluyla Projelerden geçiş yapmak için Basitleştirilmiş'i seçin.",
          "Daha yoğun çalışma alanı ve görünür destekleyici araçları için Tam'ı seçin. Both sunumlar aynı ana makine tarafından desteklenen yayınlama hedeflerini kullanır.",
          "Arayüzü, içerik genişliğini ve bölme tercihlerini ayarlamak için Görünüm ve Düzen'i kullanın. Kaydedilen seçimler mevcut ayar kontrollerine aittir.",
        ],
        recovery:
          "Eksik bir eylem, bağlı bir bilgisayar, geçerli bir yetenek veya izin gerektirebilir. Değişen Arayüz bu gereksinimleri sağlayamaz.",
      },
      account: {
        title: "Bir Amble hesabına ihtiyacım var mı?",
        text: "Yerel çalışma ve mevcut doğrudan bilgisayar bağlantıları, Amble hesabı olmadan kullanılabilir. Bir Amble hesabı ve bir AI sağlayıcı hesabı farklı amaçlara hizmet eder.",
        steps: [
          "Yeni bir kurulumda mevcut oturum açma seçeneklerini kullanın veya Hesap olmadan Devam Et'i seçin. Daha sonra hesap ayarlarına dönebilirsiniz.",
          "Amble hesabınızı Ayarlar > Hesap'ta yönetin. E-postayla oturum açtıktan sonra eşleştirmeyi ve kullanmayı düşündüğünüz bilgisayarları seçin Eşleştir ve devam et veya Yeni eşleştirme olmadan devam et.",
          "Bir kodlama sağlayıcısının oturum açmasını ayarlayın veya seçilen bilgisayarın AI ve Aracılar ayarlarını girin. Amble'de oturum açmak her AI sağlayıcısında oturum açmaz.",
        ],
        recovery:
          "Hesap destekli hizmetlerin kendi oturum açma ve plan gereksinimleri olabilir. Hesap hizmeti kullanılamıyorsa desteklenen yerel çalışmayı ve bu hizmet tarafından gösterilen kurtarmayı kullanın.",
      },
      walkthrough: {
        title: "İsteğe bağlı izlenecek yolu açın veya bırakın",
        text: "İzlenecek yol, isteğe bağlı bir giriş ve kurulum kılavuzudur. Yardım'dan ve Ayarlar > Destek > Hakkında > Kılavuzu aç seçeneğinden ulaşabilirsiniz.",
        steps: [
          "Rehberlik istediğinizde aşağıdan İsteğe bağlı izlenecek yolu seçin. İlk Projeler oturumunda ayrıca bir kılavuza mı ihtiyacınız var? Bu teklifin gösterilmesi kılavuzun açılmasını sağlamaz.",
          "Dersleri kendi hızınızda okuyun. Bağlantı, izinler, bilgisayar adlandırma ve aracı kurulumu, uygun olduğunda mevcut kontrolleri kullanır.",
          "Sunulursa son derse ulaşmak için Videoya atla'yı seçin. Video oynatımı açıktır ve yazılı talimatlar mevcuttur.",
          "Ayrılmak için Kılavuzu kapat'ı seçin veya normal Projelere veya seçili çalışma başlangıcına geri dönmek için sondaki Amble'yi Aç'ı seçin.",
        ],
        recovery:
          "Kılavuz yüklenemezse Yeniden Dene veya Kılavuzu Kapat eylemini kullanın. Kapatma, açıkça kaydettiğiniz kurulum seçeneklerini geri almaz.",
      },
      connect: {
        title: "Bir bilgisayar bağlayın",
        text: "Kullanmak istediğiniz projeye veya uygulamaya sahip olan bilgisayarı bağlayın. Kaydedilmiş bir bilgisayar girişi, o anda çalışan bir bağlantıdan ayrıdır.",
        steps: [
          "Projeler'de Bağlan'ı veya Bilgisayar ekle'yi seçin. Bu cihazda mevcut olan bağlantı yöntemlerinden birini seçin.",
          "Bu yöntemin eşleştirme, adres veya davet akışını takip edin. Bir eşleştirme veya erişim isteğini kabul etmeden önce amaçlanan bilgisayarı doğrulayın.",
          "Bağlandıktan sonra izin verilen bir projeyi veya paylaşılan uygulamayı seçin. Tek başına eşleştirme, proje düzenleme, terminaller veya tüm masaüstü kontrolü sağlamaz.",
        ],
        recovery:
          "Bilgisayar çevrimdışıysa, orada Amble'yi açın ve bağlantı ayarlarını ve ağını kontrol edin. Araştırma sırasında kayıtlı bağlantıyı koruyun; geçici bir bağlantının kesilmesi onu silmeyi gerektirmez.",
      },
      "connection-methods": {
        title: "Bir bağlantı yöntemi seçin",
        text: "Connect akışı, cihazınız ve seçilen bilgisayar tarafından desteklenen yöntemleri sunar. Kullanılabilirlik masaüstü bilgisayar, telefon ve tarayıcı arasında farklılık gösterebilir.",
        steps: [
          "Yakındaki bir bilgisayar için sunulan yerel ağ bulmayı veya doğrudan adres akışını kullanın. Her iki cihazı da birbirlerine ulaşmalarına olanak tanıyan bir ağ üzerinde tutun.",
          "Davet için verilen bağlantıyı açın veya QR kodunu tarayın ve görüntülenen onayı tamamlayın. Davetiyeler yalnızca sahipleri tarafından tanımlanan erişime izin verir.",
          "Hesap bilgisayarı için, amaçlanan hesapta oturum açın ve eşleştirilecek bilgisayarları seçin. Eşleştirme hatası yeniden deneme için kullanılabilir durumda kalır.",
          "Gelişmiş soket, boru veya SSH seçeneğini yalnızca mevcut cihaz sunduğunda ve doğru hedefe sahip olduğunuzda kullanın. Bunlar bağlantı yöntemleridir, izin vermeler değil.",
        ],
        recovery:
          "Desteklenmeyen bir bulma yöntemi, bilgisayar bulamayan bir aramadan farklıdır. Görüntülenen sınırlamayı takip edin ve desteklenen başka bir yöntem seçin.",
      },
      reconnect: {
        title: "Çevrimdışı bir bilgisayarı yeniden bağlama",
        text: "Çevrimdışı bir bilgisayar yeni proje verileri, uygulama videosu veya temsilci yanıtları sağlayamaz. Kaydedilen girişler yine de bilinen son bilgilerini gösterebilir.",
        steps: [
          "Projeler'de veya seçilen bilgisayarın Ayarlar > Bağlantılar'da bilgisayar adını ve bağlantı durumunu kontrol edin.",
          "Bilgisayarda Amble'nin çalıştığından, uyanık olduğundan ve her iki ucun da ağ erişimine sahip olduğundan emin olun. Kaydedilen bağlantının kullanılabilir eylemini kullanarak yeniden bağlanın.",
          "Bir ağ, adres veya geçiş yolu değiştiyse kaydedilen bağlantı ayrıntılarını inceleyin. Başka bir eşleştirme oluşturmadan önce hatanın yeniden denemesini veya bağlantı kılavuzunu kullanın.",
          "Yeniden bağlandığınızda etkilenen görünümü yenileyin ve durumunu onaylayın. Kurtarılan bir bağlantı tek başına durdurulmuş bir önizlemenin veya başarısız bir görevin yeniden başlatıldığını kanıtlamaz.",
        ],
        recovery:
          "Erişim iptal edildiyse yeniden bağlanmak onu geri yükleyemez. Bilgisayardan veya uygulama sahibinden uygun yeni erişimi isteyin.",
      },
      viewer: {
        title: "Yalnızca Uygulama görüntüleyicisi ne yapabilir?",
        text: "Yalnızca uygulama erişimi, açıkça paylaşılan uygulamaları kullanmanıza olanak tanır. Kaynak dosyalara, aracılara, terminallere, ana bilgisayar ayarlarına veya tüm masaüstüne erişim sağlamaz.",
        steps: [
          "Projelerden paylaşılan bir uygulamayı açın veya sahibinin Uygulamayı Paylaş davetini kullanın.",
          "Uygulamanın mevcut giriş ve gezinme kontrollerini kullanın. Yalnızca uygulama erişimi, kaynak dosyaları, aracıları, terminalleri, ana bilgisayar ayarlarını veya tüm masaüstü erişimini içermez.",
          "Bir projeyi düzenlemeniz veya temsilci sohbetini kullanmanız gerekiyorsa bilgisayar sahibinden o projeye geliştirme erişimi isteyin.",
        ],
        recovery:
          "Uygulama kaybolursa veya erişim reddedilirse, sahibinden paylaşımı kontrol etmesini ve kullanılabilirliğini önizlemesini isteyin. Arayüz değişiklikleri ve başka bir eşleştirme, yalnızca uygulamaya yönelik iznin kapsamını genişletmez.",
      },
      access: {
        title: "Sahip, geliştirici ve uygulama erişimini anlayın",
        text: "Bağlantı, eşleştirme ve yetkilendirme ayrıdır. Bir cihazın hangi projeleri ve paylaşılan uygulamaları kullanabileceği de dahil olmak üzere erişim kararları bilgisayara aittir.",
        steps: [
          "Amaçlanan bilgisayara bağlı olduğunuzdan ve amaçlanan projeyi veya paylaşılan uygulamayı kullandığınızdan emin olun.",
          "Geliştirme çalışması için, sahibin açık projeye gerekli erişimi vermesini sağlayın. İzin verilen bir proje, bilgisayardaki her klasöre yetki vermez.",
          "Davetleri ve cihaz erişimini mevcut paylaşım ve güvenilir cihaz kontrollerinde yönetin. Daveti oluşturmadan veya kabul etmeden önce kapsamı onaylayın.",
          "Erişimi kaldırırken izin sahibinin iptal etme işlemini kullanın. İptal, etkilenen oturumları sonlandırır; cihazınızdaki bir görünümü kapatmaktan farklıdır.",
        ],
        recovery:
          "Reddedilen bir eylem için, sahibinden gerekli hibeyi incelemesini isteyin. Halka açık bir konuya asla belirteçleri veya özel davetiye ayrıntılarını yapıştırmayın.",
      },
      project: {
        title: "Bir proje seçin veya ekleyin",
        text: "Bir proje, belirli bir bilgisayardaki kaynağı ve uygulamayı tanımlar. Çalışma alanı, o proje içinde çalışılacak yerdir.",
        steps: [
          "Projeler'de, kullanmanıza izin verilen bilgisayarı ve projeyi seçin. Düzenlemeden önce her iki adı da kontrol edin.",
          "Söz konusu bilgisayarın sunduğu klasör, klonlama veya içe aktarma yöntemlerini kullanmak için Proje ekle'yi seçin. Amaçlanan hedefi seçin ve onaylamadan önce doğrulamayı takip edin.",
          "Projeyi açın ve mevcut bir çalışma alanını seçin veya yeni bir çalışma alanı başlatın. Mevcut projeler, klasörler ve çalışma alanları ayrı seçeneklerdir.",
        ],
        recovery:
          "Eksik bir proje için bilgisayar ve Proje filtrelerini, arşivlenmiş çalışmayı ve bağlantı durumunu kontrol edin. Eksik izin için, dosyaları onaylanmış projenin dışına taşımak yerine bilgisayar sahibine sorun.",
      },
      workspace: {
        title:
          "Konuşmaları ve destekleyici çalışma alanı görünümlerini kullanın",
        text: "Bir çalışma alanı, konuşmasını ve destekleyici görüşlerini bir arada tutar. Proje, bilgisayar ve çalışma ağacı, eylemlerin hangi dosyaları ve süreçleri etkileyeceğini belirler.",
        steps: [
          "Çalışma alanını Projeler'den açın. Değişiklik istemeden önce bilgisayarını, projesini ve şubesini veya çalışma ağacı içeriğini kontrol edin.",
          "Dosyaları, Değişiklikleri, bir terminali, önizlemeyi veya kullanılabilir bir eklenti panelini açmak için çalışma alanının mevcut sekmesini veya araçlar menüsünü kullanın.",
          "Geniş ekranda görüşmenin yanında destekleyici görünümler düzenleyin. Kompakt ekranlarda görünümleri değiştirin ve geri dönmek için geri dönüş kontrollerini kullanın.",
          "Herhangi bir şeyi kapatmadan veya durdurmadan önce, bir konuşma bölmesini çalışan aracısından ve bir terminal sekmesini sürecinden ayırın. İş etkinken görüntülenen onayı izleyin.",
        ],
        recovery:
          "Görünüm başka bir bilgisayara veya çalışma alanına aitse devam etmeden önce amaçlanan çalışma alanına dönün. Görünür bir eski görünümü yeni yüklenmiş veriler olarak yorumlamayın.",
      },
      "workspace-start": {
        title: "Sohbet, Önizleme veya Terminal ile başlayın",
        text: "Yeni ekran, bir başlangıç ​​modunun seçilmesini başlatılmasından ayırır. Bir modun veya terminal profilinin seçilmesi bir mesaj göndermez veya bir işlem başlatmaz.",
        steps: [
          "Yeni ekranda amaçlanan bilgisayarı ve projeyi seçin, ardından başlangıç ​​seçiciyi açın.",
          "Oluşturucuyu kullanmak için Sohbet'i, önizleme başlatma eylemini kullanmak için Önizleme'yi veya varsayılan terminali veya yapılandırılmış bir CLI profilini kullanmak için bir Terminal girişini seçin.",
          "Terminal profili değişiklikleri için Terminal bölümünün alt kısmındaki Profilleri yönet seçeneğini seçin. Profiller seçilen bilgisayara aittir.",
          "Seçilen hedefi inceleyin ve modun açık birincil eylemini kullanın. Kurulum ve izin hataları, söz konusu eylemin mevcut sahibinde kalır.",
        ],
        recovery:
          "Bir mod kullanılamıyorsa seçilen ana bilgisayarın yeteneklerini ve gerekli kurulumu kontrol edin. Yapılandırmayı çözerken tamamlanmamış bir besteci taslağını saklayın.",
      },
      archive: {
        title: "Çalışmayı kapatın veya arşivleyin",
        text: "Bir bölmeyi kapatmanın, çalışmayı arşivlemenin ve proje dosyalarını silmenin farklı etkileri vardır. Durdurmak veya kaldırmak istediğiniz eylemle eşleşen eylemi kullanın.",
        steps: [
          "Düzeni değiştirmek istediğinizde açık bir konuşma bölmesini kaldırmak için Kapat'ı kullanın. Devam eden temsilcilik çalışmaları ve taslakları mevcut sahibini koruyor.",
          "Etkin listenin dışına taşımak için çalışma alanından veya yönetilen alt menüden Arşiv'i kullanın. Kabul etmeden önce herhangi bir çalışan temsilci onayını izleyin.",
          "Saklanan çalışmayı bulmak için Arşivlenmiş çalışmayı Projeler'den açın. Hemen görülemiyorsa doğru bilgisayarı ve filtreleri kontrol edin.",
        ],
        recovery:
          "Yıkıcı onayları dikkatlice okuyun. Arşivleme bir Git birleştirme, bir dosya sistemi yedeklemesi veya bir şubeyi veya proje dizinini silme izni değildir.",
      },
      chat: {
        title: "Bir temsilciden değişiklik isteyin",
        text: "Seçilen bilgisayar kodlama aracısını çalıştırır ve mevcut sağlayıcıları ve modelleri sağlar. Bir bilgi istemi seçilen proje içeriğini bu sağlayıcıyla paylaşabilir.",
        steps: [
          "Amaçlanan projenin görüşmesini açın. İstediğiniz sonucu, ilgili bağlamı ve kısıtlamaları açıklayın.",
          "Kullanılabilir bir aracı, model ve görev modunu seçin. Eksik sağlayıcıları seçilen bilgisayarın Ayarlar > Yapay Zeka ve Aracılar bölümünde yapılandırın.",
          "Ekleri ve proje içeriğini inceleyin, ardından açıkça gönderin. Görüntülenen kontroller aracılığıyla herhangi bir izin veya onay isteğine yanıt verin.",
          "Son yanıtı okuyun, değiştirilen dosyaları inceleyin ve etkilenen uygulama davranışını deneyin. Tamamlanan bir temsilci sırası, geçen bir test veya yayınlanmış bir sürüm değildir.",
        ],
        recovery:
          "Başarısız bir istek için görüşmeyi ve teşhis ayrıntılarını saklayın. Yeniden denemeden önce sağlayıcının hazır olup olmadığını, model kullanılabilirliğini, bağlantıyı ve kotayı kontrol edin.",
      },
      ai: {
        title: "Yapay zeka yazılımını ve model bağlantılarını seçin",
        text: "Kodlama yazılımı, model bağlantıları ve yönlendirme birbiriyle ilişkili ancak farklı ayarlardır. Yüklü bir aracının hâlâ kullanılabilir bir model bağlantısına ihtiyacı vardır.",
        steps: [
          "Seçilen bilgisayarın Ayarlar > Yapay Zeka ve Aracılar'ı açın. Desteklenen araçları ve profilleri incelemek için Agent yazılımını kullanın.",
          "Sağlayıcı hesapları veya anahtarları için Bağlantılar'ı kullanın. Sağlayıcının oturum açma veya anahtar kurulumunu izleyin; Kimlik bilgilerini sohbetten, ekran görüntülerinden ve kamuya açık raporlardan uzak tutun.",
          "Besteciye dönün ve uygun bir aracı ve model seçin. Sağlayıcının gerçekte sağladığı raporları incelemek için Kullanım'ı kullanın.",
        ],
        recovery:
          "Bir katalog listesi veya kaydedilmiş bir kimlik bilgisi, çıkarımın hazır olduğunu kanıtlamaz. Bildirilen kimlik doğrulama, kurulum, yetenek veya hizmet hatasını takip edin.",
      },
      models: {
        title: "Modelleri ve yönlendirme ayarlarını bulun",
        text: "Besteci, seçilen bilgisayar ve sağlayıcı tarafından kullanıma sunulan modelleri gösterir. Gelişmiş Yönlendirme kontrolleri mevcut Yapay Zeka ve Aracılar ayarlarına aittir.",
        steps: [
          "Model seçiciyi açın ve mevcut listede arama yapın. Göndermeden önce seçilen sağlayıcıyı, modeli ve desteklenen tüm gerekçeleri veya mod seçeneklerini kontrol edin.",
          "Eksik bir model için sağlayıcı bağlantısını ve etkin model seçimini kontrol edin. Katalogda görünen bir ad, hesabınız altında erişim sağlamaz.",
          "Tam olarak, Sağlayıcılar ve anahtarlar, Modeller ve rotalar, Etkinlik ve Ayarlar için Yönlendirme'yi kullanın. Ek modelleri etkinleştirirken açık seçimleri koruyun.",
        ],
        recovery:
          "Bir rota veya model başarısız olursa gerçek hatasını ve kurulum kontrollerini kullanın. Kaydedilmiş anahtarların kopyalarını ekleyerek veya saklanan kimlik bilgilerini göndererek yeniden denemeyin.",
      },
      permissions: {
        title: "Temsilci onaylarına ve izinlerine yanıt verme",
        text: "Bir temsilci, korumalı bir eylemden önce onay isteyebilir. Bir isteğin okunması, sunumun değiştirilmesi veya bir cihazın eşleştirilmesi bu işlemin onaylanması anlamına gelmez.",
        steps: [
          "İstenen eylemi, projeyi ve bilgisayar kapsamını okuyun. Onay yüzeyi tarafından sağlanan komutları veya etkilenen dosyaları inceleyin.",
          "Yalnızca açıklanan işlemin amacınızla eşleştiğinde onaylayın veya reddedin ve konuşmada gerekli değişikliği açıklayın.",
          "Kalıcı izin değişiklikleri için mevcut ayarların sahibini kullanın. Tek seferlik onay ve kayıtlı politikanın kapsamı farklı olabilir.",
        ],
        recovery:
          "Cihazınız için bir izin mevcut değilse bilgisayar sahibine sorun. Gizli bir kontrol veya çalışan bir aracı, yetkilendirmenin kanıtı değildir.",
      },
      "task-modes": {
        title: "Bir görev modu seçin",
        text: "Görev modları, Amble'nin bir aracı isteğini nasıl organize ettiğini değiştirir. Model kullanılabilirliği, onaylar, yapılandırılmış sınırlar ve ana bilgisayar izinleri hâlâ geçerlidir.",
        steps: [
          "Oluşturucunun yanındaki görev modu menüsünü açın ve mevcut bilgisayar ve aracı tarafından desteklenen bir mod seçin.",
          "Yararlı alt görevlerin alt aracılara devredilmesini istediğinizde Çoklu Görev'i kullanın. Daha sonraki talepler üzerine de yetki verme girişiminde bulunur, açık bir çalışan sayısına saygı gösterir ve takipler için mevcut atamaları yeniden kullanır.",
          "Yetki vermenin engellenmesi durumunda raporlanan aracı, izni veya kapasite sınırını ve onaylanan işçi sayısını inceleyin. Talep edilen işçiler ve çalışan işçiler farklıdır.",
          "Yönetici uygulamanın bir parçasıdır ve kendi sayfası ve konuşmaları vardır. Yürütme veya sağlayıcı izinleri vermez.",
        ],
        recovery:
          "Kaydedilen seçimler ve mevcut görüşmeler korunur. Ana bilgisayar hala yetenek, izin ve onaya karar veriyor.",
      },
      subagents: {
        title: "Alt temsilci çalışmalarını takip edin",
        text: "Alt aracılar, bilgisayarlar arası çocuklar da dahil olmak üzere mevcut sohbet tarafından oluşturulan çocukları gösterir. Her bilgisayardaki her aracının bir dizini değildir.",
        steps: [
          "Geçerli görüşmede Alt Aracıları açın ve çalışmasını okumak için bir alt öğe seçin. Çevrimdışı bilgisayarlar bu listeden çıkarılır.",
          "İlgisiz bir yinelenen atama oluşturmak yerine, mevcut atama sahibi aracılığıyla takip çalışması göndermek için ana görüşmeyi kullanın.",
          "Yalnızca düzeni değiştirmek istediğinizde çocuğun açık konuşma bölmesi için Kapat'ı seçin. Yönetilen bir alt öğeyi arşivlemek istediğinizde Arşivle'yi seçin ve çalışan çalışma onayını izleyin.",
        ],
        recovery:
          "Çevrimdışı bir bilgisayar için kayıtlı bağlantı ve kurtarma kontrollerini kullanın. Bir alt konuşma bölmesinin kapatılması, çocuğun devam eden çalışmasını iptal etmez.",
      },
      usage: {
        title: "Kullanımı ve kotaları anlama",
        text: "Kullanım raporları bağlı sağlayıcıya ve hesap hizmetine bağlıdır. Eksik raporlar, bakiyeler ve kalan istek sayıları farklı şeyleri tanımlar.",
        steps: [
          "Kenar çubuğundan veya seçilen bilgisayarın Yapay Zeka ve Aracılar ayarlarından Kullanım'ı açın. Görüntülenen değerin hangi hesabı, sağlayıcıyı ve raporlama dönemini tanımladığını kontrol edin.",
          "Sağlayıcıları veya modelleri değiştirmeden önce, Ayarlar'da gösterilen bir planı veya ödeneği aynı hesap ve dönem için bildirilen kullanımla karşılaştırın.",
          "Kota veya kimlik doğrulama hatası için mevcut hesap veya sağlayıcı kurtarma işlemini izleyin. Başarısız bir talebin kabul sonucu, tamamlanmış olandan farklı olabilir.",
        ],
        recovery:
          "Kullanılamayan raporlar için yeniden bağlanın veya sağlayıcının desteklenen hesap kontrollerini kullanın. Kalan ödeneği asla eski bir görüşmeden veya yapılandırılmamış bir hizmetten çıkarmayın.",
      },
      preview: {
        title: "Uygulama önizlemesini başlatın ve kullanın",
        text: "Önizleme, projenin yapılandırılmış uygulamasını bilgisayarında çalıştırır ve yetkili bir cihazın onunla etkileşim kurmasına olanak tanır. Aracı ve uygulama yaşam döngüleri bağımsızdır.",
        steps: [
          "Amaçlanan projeyi veya çalışma alanını açın, Uygulama veya önizleme eylemini seçin ve teklif edildiğinde Önizlemeyi başlat'ı kullanın.",
          "Uygulamanın başlatma komutlarını ve hedefini incelemek için eksik kurulum kılavuzunu izleyin. Bir işlemin başlatılması uygulamanın hazır hale geldiğini garanti etmez.",
          "Önizleme kullanılabilir olduğunu bildirdiğinde uygulamayı kullanın. Masaüstünde önizleme başlangıcı, uygulamayı ve başlangıç ​​terminallerini görüşmenin yanına yerleştirebilir.",
          "Hangi işi bitirmek istediğinize bağlı olarak uygulamayı önizleme kontrolleriyle durdurun veya konuşma kontrolleriyle aracıyı durdurun.",
        ],
        recovery:
          "Başarısız bir başlatma durumunda, başlatma terminalini ve hatanın yeniden deneme veya kurulum kılavuzunu inceleyin. Yalnızca uygulamayı görüntüleyenler, uygulama sahibinden paylaşılan uygulamayı başlatmasını veya onarmasını istemelidir.",
      },
      "preview-controls": {
        title: "Uygulamada gezinme ve kontrolleri önizleme",
        text: "Önizleme sunumu, uygulamada gezinme ve süreç kontrollerinin ayrı etkileri vardır. Sunumu değiştirirken çalışma alanınıza dönüş yolunu görünür tutun.",
        steps: [
          "Uygulama ve konuşma arasında geçiş yapmak için Uygulama ve Temsilci kontrollerini kullanın. Projelerden veya başlatıcıdan mobil cihazlarda uygulamaları seçin.",
          "Mevcut uygulamanın mevcut işlemleri için İngiliz anahtarı simgesi aracılığıyla önizleme yönetimini açın. Mevcut başlatma, durdurma veya hedef kontrollerini yalnızca bu efektleri istediğinizde kullanın.",
          "Tarayıcının Geri ve İleri kontrolleri mevcutsa önizleme seçeneklerini kullanarak bunları etkinleştirin. Gezinme kontrollerinin gösterilmesi uygulamanın yeniden başlatılmasını gerektirmez.",
          "Yerel uygulama önizlemelerinde mevcut Çalışma Alanı araçlarını, ekran görüntüsünü ve etkinlik kontrollerini kullanın. Yalnızca uygulama erişimi, kısıtlı kontrollerini korur.",
        ],
        recovery:
          "Giriş veya içeriğin güncellenmesi durursa yeniden yüklemeden önce önizleme bağlantısını ve erişim durumunu kontrol edin. Araştırma sırasında uygulamada kaydedilmemiş girişi atmaktan kaçının.",
      },
      sharing: {
        title: "Uygulama davetiyesini paylaşma",
        text: "Uygulamayı paylaş, çözümlenen uygulamaya yalnızca Uygulama erişimi oluşturur. Bir yayın yayınlamaktan veya Amble web sitesini paylaşmaktan farklıdır.",
        steps: [
          "Projede Uygulamayı paylaş'ı seçin. Davet oluşturmadan önce bilgisayar, uygulama ve Yalnızca Uygulama kapsamını kontrol edin.",
          "Daveti açıkça oluşturun, ardından bağlantısını veya QR kodunu gönderin. Alıcının bu parayı kullanması için beş dakikası vardır; bu pencere verilen erişimin ömrü değildir.",
          "Ana makineyi ve uygulamayı alıcının kullanımına açık tutun. Paylaşılan cihazları inceleyin ve gerektiğinde mevcut paylaşım kontrolleri aracılığıyla erişimi kaldırın.",
        ],
        recovery:
          "Kullanılamayan bir Uygulamayı Paylaş işlemi için önizleme hazırlığını, bilgisayar bağlantısını ve paylaşım iznini kontrol edin. Süresi dolmuş bir davetiye için açıkça yeni bir davetiye oluşturun.",
      },
      publish: {
        title: "Bir uygulamayı yayınlayın veya yerel bir yapı oluşturun",
        text: "Yayımlama, desteklenen bir hedef için bir sürüm hazırlar. Önizleme bağlantısı, paylaşılan uygulama daveti ve yayınlanan mağaza veya web sürümü farklı sonuçlardır.",
        steps: [
          "Explorer kenar çubuğunu çalışma alanı başlığından açın ve Yayınla sekmesini seçin. Basitleştirilmiş ve Tam, ana bilgisayar tarafından desteklenen aynı hedefleri sunar.",
          "Projeyi, bilgisayarı, seçilen kaynağı ve hedefi kontrol edin. Kullanılabilir bir yerel derleme iş akışı için Yerel'i kullanın veya desteklenen mağazayı, masaüstünü, web'i veya istediğiniz özel hedefi seçin.",
          "Hedefin eksik kurulumunu tamamlayın, yayın efektini inceleyin ve açık yayınlama veya oluşturma eylemini onaylayın. Kaydedilen taslaklar ve hedef yapılandırması bu iş akışında kalır.",
          "Tamamlandıktan sonra ortaya çıkan eseri veya hedefi inceleyin. Bir URL'yı bitiren veya döndüren bir komut, tek başına genel kullanılabilirliği doğrulamaz.",
        ],
        recovery:
          "Sonuç bilinmiyorsa yeniden denemeden önce mevcut sürüm durumunu ve kurtarmayı inceleyin. Onayları ve yayınlama izni gerekliliklerini koruyun.",
      },
      "remote-desktop": {
        title: "Uzak masaüstünü görüntüleme veya kontrol etme",
        text: "Uzak Masaüstü, uygulama önizlemesinden ayrıdır. Bilgisayarın mevcut erişimini ve işletim sistemi izinlerini kullanır; yalnızca uygulama paylaşımı masaüstüne yetki vermez.",
        steps: [
          "Önerilen bilgisayarın uzak masaüstü girişini açın, istediğiniz ekranı seçin ve erişim ve izin kılavuzunu izleyin.",
          "Bilgisayar izin verdiğinde izleyici kontrolü ele alır. Giriş göndermeden izlemek için Yalnızca görüntüle'yi seçin. Kontrol, kalite, ses ve ekran seçimi ayrı kontrollerini korur.",
          "Daha büyük bir görünüm için Tam ekranı kullanın. Telefonda, gizli kontrolleri geri yüklemek için her iki kenardan içeri doğru kaydırın; bir tarayıcıda tam ekran çıkışını veya yapılandırılmış kısayolunuzu kullanın.",
          "Bittiğinde Bağlantıyı Kes seçeneğini kullanın. Sabit bir tuş kombinasyonunu varsaymak yerine mevcut yakın/tam ekran bağlamaları için Klavye kısayollarını gözden geçirin.",
        ],
        recovery:
          "Reddedilen veya boş bir yakalama için ana bilgisayar ekran yakalama/giriş iznini ve oturum durumunu kontrol edin. Tüm masaüstü kontrolü diğer proje veya aracı izinlerini genişletmez.",
      },
      "remote-allowance": {
        title: "Uzaktan izleme sınırlarını anlayın",
        text: "Uzaktan görüntüleme hesaba, trafiğe ve zaman sınırlamalarına tabi olabilir. Bağlı ana bilgisayar ve hizmet tarafından bildirilen ödenek ve kurtarmayı okuyun.",
        steps: [
          "Oturumun yerel/IPC, doğrudan LAN veya uzak yol kullanıp kullanmadığını kontrol edin. Mevcut Ücretsiz politikası, yerel/IPC ve doğrudan LAN görüntüleme için sınırsız süre ayırır.",
          "Güncellenen uzaktan izin etkin olduğunda Ücretsiz, uzaktan uygulama önizlemeleri için UTC ayı başına hesap başına 30 dakika içerir. Eşzamanlı oturumlar zamanlarını ekler ve ana bilgisayarın oturum açması gerekir. Yerel ağdan uzaktaki uzak masaüstü Premium veya üzeri gerektirir, yerel ve doğrudan LAN masaüstü ise sınırsız kalır.",
          "Ücretli katmanlar, diğer kotalarını korurken bu Serbest zaman sınırını kaldırır. Mevcut üyelik kontrollerinde gerçek hesap planını ve hizmet kullanılabilirliğini kontrol edin.",
        ],
        recovery:
          "Tükenmiş bir görüntüleme izni eşleştirmeyi, mesajlaşmayı veya temsilci çalışmasını çalıştırmayı değil, görüntülemeyi sona erdirir. Daha eski bir ana bilgisayar veya etkinleştirilmemiş bir hizmet, farklı kullanılabilirlik bildirebilir; gerçek durumunu takip edin.",
      },
      files: {
        title: "Proje dosyalarına göz atın ve düzenleyin",
        text: "Dosyalar ve Gezgin, seçilen projenin yetkili kapsamı içindeki içeriği gösterir. Düzenlemeden önce çalışma alanını ve çalışma ağacını kontrol edin.",
        steps: [
          "Çalışma alanının araçları veya sekme kontrolleri aracılığıyla Dosyaları veya Gezgini açın. Görüntülemek veya mevcut düzenleyicisini kullanmak için desteklenen bir dosyayı seçin.",
          "Düzenleyicinin mevcut eylemi aracılığıyla kaydedin. Destekleyici görünümleri değiştirirken veya düzeni değiştirirken kaydedilmemiş taslakları koruyun.",
          "Bir dosya editörünüzün dışında değiştiyse, sürümleri karşılaştırın ve bilinçli olarak Yeniden Yükle veya Üzerine Yaz'ı seçin. Üzerine yazma harici değişikliğin yerini alabilir.",
        ],
        recovery:
          "Kullanılamayan bir dosya için bağlantıyı, yetkilendirmeyi ve seçilen kaynağı kontrol edin. Bir özellik klasörü veya görünür bir dosya adı, onaylanmış projenin dışındaki yollara erişim izni vermez.",
      },
      changes: {
        title: "Değişiklikleri ve çakışmaları inceleyin",
        text: "Değişiklikler, seçilen çalışma alanının çalışan veya aşamalı değişikliklerini gösterir. Bir çakışmayı çözmeden önce tam sürümlerin incelenmesini gerektirir.",
        steps: [
          "Explorer'dan veya GitHub yüzeyinden Değişiklikleri açın ve ilgili dosyayı ve çalışma/hazırlanan tarafı seçin.",
          "Bir çözümü hazırlamadan, atmadan veya uygulamadan önce farkı okuyun. Satır veya parça eylemlerini yalnızca mevcut ana bilgisayar desteklediğinde ve sunduğunda kullanın.",
          "Bir çakışma durumunda, çakışma düzenleyicisindeki mevcut sürümleri inceleyin ve amaçlanan çözümü kaydedin. Mevcut üzerine yazma ve yıkıcı onayları koruyun.",
        ],
        recovery:
          "Bir fark eskiyse seçilen depo görünümünü yenileyin ve kaynağını kontrol edin. Yenilemenin mutlaka Git uzaktan kumandadan getirilmesi gerekmez.",
      },
      github: {
        title: "GitHub, dalları ve çalışma ağaçlarını kullanın",
        text: "GitHub yüzeyi, geçerli çalışma ağacındaki düzenlenmiş dosyalara öncülük eder. Mevcut depoyu, hazırlamayı ve ana makine izin sahiplerini kullanır.",
        steps: [
          "GitHub'u açın ve mevcut bilgisayarı, projeyi, çalışma ağacını ve şubeyi kontrol edin. Çalışan/aşamalı dosyalar için Değişiklikler'i kullanın, ardından dahil etmeyi düşündüğünüz dosyaları hazırlayın.",
          "El ile gerçekleştirme eylemini kullanmadan önce aşamalı seti gözden geçirin ve iletiyi kesinleştirin. Bu iş akışı aşamalı dizini işler; oluşturulan diğer taahhüt eylemlerinin farklı bir kapsamı olabilir.",
          "Bu projedeki kayıtlı çalışma alanları için çalışma ağacı seçiciyi ve korunan dal değiştirme için Geçerli dalı kullanın. Değişikliklere geçmeden önce herhangi bir saklama veya geri yükleme istemini izleyin.",
          "İlgili görünümler için Geçmiş, Çalışma Ağaçları ve PR/MR'i kullanın. Gelişmiş şube, saklama, uzak ve desteklenen diğer işlemler için Git araçlarını açın.",
        ],
        recovery:
          "Yerel Git araç özelliği olmayan eski bir ana bilgisayarda, güncelleme kılavuzunu veya Değişiklikleri Explorer'da Aç'ı izleyin. Yalnızca görüntüleme sorununu çözmek için bir çalışma ağacını veya dalını silmeyin.",
      },
      terminal: {
        title: "Bir terminal veya CLI profili açın",
        text: "Bir terminal, seçilen bilgisayarda onaylanmış çalışma alanı bağlamında çalışır. Görüşünü kapatmak ve sürecini sonlandırmak ayrı kararlardır.",
        steps: [
          "Yeni ekrandan veya çalışma alanının araçlar/sekme menüsünden Terminal'i açın. Varsayılan terminali veya yapılandırılmış bir profili seçin, ardından açık başlatma eylemini kullanın.",
          "Seçilen bilgisayarın Ayarlar > Terminaller bölümündeki profilleri yönetin. Komutları çalıştırmadan önce profili ve hedefi inceleyin.",
          "Hem terminal bağlantı durumunu hem de işlem durumunu kontrol edin. Bir terminal görünümünün yeniden bağlanması, bir komutun başarılı olduğunu kanıtlamaz.",
          "Bittiğinde mevcut durdurma veya kapatma kontrollerini kullanın ve aktif süreç onayını takip edin.",
        ],
        recovery:
          "Başlatma hataları için terminalin gerçek hatasını ve profil yapılandırmasını inceleyin. Terminal görünümü isteğe bağlı bir uzantıdır; terminal ve profiller yerleşik olarak kalır.",
      },
      activity: {
        title: "Dikkat edilmesi gereken işleri bulun",
        text: "Etkinlik grupları, dikkat ve ilerlemeye göre gerçek çalışmayı, örneğin Girişinize ihtiyaç var, İncelemeye hazır ve Çalışma gibi. Uygulama süreçleri ve temsilcinin dikkati farklı sinyallerdir.",
        steps: [
          "Activity'yi açın ve bilgisayar/proje kapsamını ve filtreleri kontrol edin.",
          "Okumak veya yanıtlamak için ilgili konuşmayı seçin. Yalnızca Etkinliği açmak her öğeyi onaylamaz.",
          "Sonucu inceleyin veya bu görüşmedeki gerçek onay/girdi talebini yanıtlayın. Çalıştırılıyor durumu, uygulamanın sağlıklı olduğunu veya doğrulamayı geçtiğini garanti etmez.",
        ],
        recovery:
          "Bir durum eski görünüyorsa toplantı sahibi bağlantısını ve görüşmenin en son verilerini kontrol edin. Eksik bir güncellemeyi teşhis ederken çalışan çalışmayı koruyun.",
      },
      schedules: {
        title: "Bir program oluşturun veya yönetin",
        text: "Zamanlamalar, bilgisayardaki bir proje için yapılandırılmış görevleri çalıştırır. Bunlar mevcut ana makineye, sağlayıcıya ve izin gereksinimlerine bağlıdır.",
        steps: [
          "Programlar'ı açın ve bir giriş oluşturun veya düzenleyin. Bilgisayar seçimi gerektiğinde Projeden önce Ana Bilgisayar'ı seçin ve ardından görevi tanımlayın.",
          "Tekrarı, saati ve saat dilimini inceleyin. Özel cron için tam ifadeyi ve saklanan saat dilimini koruyun; gün ışığından yararlanma geçişleri yerel yürütme sürelerini etkileyebilir.",
          "Mevcut aracıyı, modeli ve gelişmiş seçenekleri seçin ve ardından açıkça kaydedin. Kaydedilmiş bir program için mevcut Çalıştır, Duraklat, Düzenle veya Sil eylemini kullanın.",
        ],
        recovery:
          "Kaçırılan veya başarısız olan bir çalıştırma için programın durumunu, bilgisayar bağlantısını ve sağlayıcının hazır olup olmadığını inceleyin. Sorun giderme sırasında yedek bir ritim icat etmeyin.",
      },
      notifications: {
        title: "Bu cihazda bildirimleri ayarlayın",
        text: "Bildirim tercihleri ​​bu cihazın sizi nasıl uyarması gerektiğini açıklar. İşletim sistemi izni ve bilgisayar tesliminin kullanılabilirliği, harici bir uyarının gelip gelmeyeceğini belirlemeye devam eder.",
        steps: [
          "Alıcı cihazda Ayarlar > Bildirimler'i açın ve desteklenen bir bildirim modunu seçin.",
          "İşletim sistemi iznini veya dağıtım sınırlamalarını seçtiğiniz tercihten ayrı olarak inceleyin. Etkinlik, harici uyarılar mevcut olmadığında bile Amble içinde görünür durumda kalabilir.",
          "Bu cihazın desteklenen yolunu kontrol etmek için mevcut ses ve test kontrollerini kullanın. Teslimat buna bağlıysa, seçilen bilgisayarın bağlantısını yeniden kontrol edin.",
        ],
        recovery:
          "Seçilen mod veya başarılı bir yerel test, çevrimdışı bir bilgisayarın daha sonra bir uyarı verebileceğini kanıtlamaz. Bildirilen izin ve bağlantı kılavuzunu izleyin.",
      },
      "settings-search": {
        title: "Bir ayar bulun ve kapsamını kontrol edin",
        text: "Ayarlar bu cihazı, hesabınızı, seçilen bir bilgisayarı ve proje yapılandırmasını ayırır. Benzer görünen adlar farklı kapsamları etkileyebilir.",
        steps: [
          "Ayarlar'ı açın ve ihtiyacınız olan özelliği veya kontrolü arayın. Geçerli olduğunda daraltılmış bir gelişmiş grup da dahil olmak üzere gerçek hedefini ortaya çıkarmak için sonucu seçin.",
          "Düzenlemeden önce cihazı veya bilgisayar adını kontrol edin. Aygıtın yerel takma adı ve bilgisayar çapındaki ad farklı ayarlardır.",
          "Söz konusu sahip tarafından gösterilen mevcut Kaydet, Uygula veya anında kaydetme davranışını kullanın. Geçersiz giriş gönderimden önce düzeltilmelidir; Açıklamaları açarken taslakları saklayın.",
        ],
        recovery:
          "Eksik bir ayar için platform desteğini, bağlantıyı, erişimi ve Arayüz açıklamasını kontrol edin. Hesap hizmetinin kullanılabilirliği, yerel tercihlerin kullanılıp kullanılamayacağını belirlemez.",
      },
      plugins: {
        title: "Eklentileri ve uzantıları yönetin",
        text: "Yürütülebilir Eklentiler ve yalnızca katalog Uzantıları farklıdır. Bir liste, ön izleme veya çizim, kodun bu platformda kurulu olduğunu veya bu platformda çalışabileceğini göstermez.",
        steps: [
          "Yönetmeyi düşündüğünüz yetenek için seçilen bilgisayarın Eklentiler veya Uzantılar ayarlarını açın.",
          "Desteklenen bir yükleme veya etkinleştirme eylemini kullanmadan önce kaynak, güven, uyumluluk ve platform gereksinimlerini inceleyin.",
          "Yüklü bir eklentinin ayarlarını mevcut girişi aracılığıyla açın. Bu özellik tarafından açıklanan tutulan tercihleri ​​koruyarak, onu devre dışı bırakmak veya kaldırmak için sahip denetimlerini kullanın.",
        ],
        recovery:
          "Yerel mağaza istemcileri, indirilen yürütülebilir uzantıları kısıtlayabilir. Katalog kartını kurulum yolu olarak görmek yerine gerçek platform sınırlamasını takip edin.",
      },
      marketplace: {
        title: "Marketplace uygulamalarına ve şablonlarına göz atın",
        text: "Marketplace, katalog meta verilerini, önizlemeleri ve mevcut platform tarafından desteklenen kurulum veya kaynak eylemlerini sağlar. Önizleme kendi projenizden ayrıdır.",
        steps: [
          "Bir uygulamayı veya şablonu bulmak için Marketplace'i açın ve arama ve katalog kontrollerini kullanın. Kaynak ve platform bilgilerini okuyun.",
          "Örneği incelemek için mevcut önizlemeyi kullanın. Kendi kopyanızı oluşturmak istediğinizde desteklenen bir ekleme, indirme veya kaynak eylemini kullanın.",
          "Proje oluşturmak için amaçlanan bilgisayarı ve hedefi seçin ve mevcut doğrulamayı tamamlayın. Daha sonra bu projenin önizlemesini normal sahibi aracılığıyla yapılandırın ve başlatın.",
        ],
        recovery:
          "Katalog verileri veya görseller yüklenemiyorsa bağlantıyı ve bildirilen durumu kontrol edin. Görünür bir çevrimdışı liste, uzaktan önizlemenin veya indirmenin şu anda mevcut olduğunu kanıtlamaz.",
      },
      "terminal-appearance": {
        title: "Terminal görünümünü özelleştirin",
        text: "Terminal Görünümü, yazı tipleri, renkler, önizleme ve gözden geçirilmiş Ghostty içe aktarımı için isteğe bağlı bir uzantıdır. Terminal çalışma alanları, profiller ve süreç kontrolü yerleşik olarak kalır.",
        steps: [
          "Desteklenen uzantı yüklüyse Ayarlar > seçilen bilgisayar > Eklentiler > Terminal Görünümü'nü veya Komut Merkezi eylemini açın.",
          "Uzantının kontrolleri aracılığıyla yazı tiplerini ve renkleri düzenleyin, önizlemeyi inceleyin ve kaydedin. Ghostty içe aktarımı için bir dosya seçin ve uygulamadan önce önerilen değerleri inceleyin.",
          "Görünüm geçersiz kılmalarını temizlemek istediğinizde bilinçli olarak Sıfırla seçeneğini kullanın. Uzantının kaldırılması kayıtlı cihaz yerel geçersiz kılmalarını korur.",
        ],
        recovery:
          "Uzantı yoksa veya desteklenmiyorsa sıradan terminaller çalışmaya devam eder. Kurulum sorunları için eklenti güvenini, uyumluluğunu ve platform rehberliğini kullanın.",
      },
      website: {
        title: "Amble paylaşın veya uygulamayı derecelendirin",
        text: "Paylaş Amble herkese açık Amble web sitesini paylaşır. Projenizi, dosyalarınızı veya uygulama davetinizi paylaşmaz.",
        steps: [
          "Ayarlar > Destek > Hakkında'yı açın ve Paylaş'ı seçin Amble.",
          "Cihazın paylaşım servisini açmak için Bağlantıyı paylaş'ı veya hazırlanan mesaj ve web sitesi bağlantısı için Bağlantıyı kopyala'yı seçin. Menünün açılması hiçbir eylemi gerçekleştirmez.",
          "Desteklenen Android veya iOS cihazlarda, belirtilen mağazayı açmak için Hızı Amble kullanın. Derecelendirme isteğe bağlı kalır.",
        ],
        recovery:
          "Paylaşım kullanılamıyorsa Bağlantıyı kopyala'yı seçin. Paylaşım sayfasını açmak teslimatı onaylamaz; Bunun yerine birisini bir uygulamaya davet etmek için projedeki Paylaş uygulamasını kullanın.",
      },
      unavailable: {
        title: "Önizleme veya Paylaşım uygulaması neden kullanılamıyor?",
        text: "Önizleme ve paylaşım, bilgisayar bağlantısına, uygulamanın hazır olmasına, desteklenen özelliğe ve uygun erişime bağlıdır. Her gereksinimin kendi iyileşmesi vardır.",
        steps: [
          "Seçilen bilgisayarın bağlı olduğunu ve amaçlanan uygulamayı veya projeyi açtığınızı kontrol edin.",
          "Sahipler veya geliştiriciler için önizleme kurulumunu açın ve başlangıç ​​hatalarını veya eksik uygulama komutlarını inceleyin. Yalnızca Uygulama erişimi için uygulama sahibinden uygulamayı başlatmasını isteyin.",
          "Paylaş uygulaması için paylaşım iznini ve çözümlenen uygulamayı kontrol edin. Yeni bir davetiye oluşturmak, başarısız bir uygulama başlatma işlemini onarmaz.",
        ],
        recovery:
          "Belirli hatanın kurulum veya yeniden deneme eylemini kullanın. Reddedilen veya iptal edilen erişim için sahibiyle iletişime geçin; çevrimdışı bir bilgisayar için önce bilgisayarı yeniden bağlayın.",
      },
      "provider-recovery": {
        title: "Kullanılamayan bir aracıyı veya modeli düzeltme",
        text: "Aracı yazılımı, hesap kimlik doğrulaması, model kullanılabilirliği ve ana bilgisayar bağlantısı bağımsız olarak başarısız olabilir. Bir sonraki adımı seçmek için bildirilen hatayı kullanın.",
        steps: [
          "Başarısız olan konuşmayı saklayın ve hatasını okuyun. Hedeflenen bilgisayarın bağlı olduğunu doğrulayın.",
          "Söz konusu bilgisayarın AI ve Aracılar ayarlarında, aracı yazılımının hazır olup olmadığını ve seçilen sağlayıcı bağlantısını kontrol edin. Sunulan oturum açma veya anahtar kurtarma işlemini açık bir şekilde tamamlayın.",
          "Model erişimini ve kullanım sınırlarını kontrol edin. Yalnızca amacınıza uygun olması durumunda halihazırda mevcut olan başka bir modeli seçin ve ardından isteği açıkça yeniden deneyin.",
        ],
        recovery:
          "Sağlayıcı bir kesinti veya kota sınırı bildirirse, tekrarlanan aynı yeniden denemeler işe yaramayabilir. Düzeltilen hatayı ve destek süresini kaydedin; anahtarları veya oturum açma jetonlarını asla ifşa etmeyin.",
      },
      diagnostics: {
        title: "Teşhisleri güvenli bir şekilde toplayın",
        text: "Tanılama, sorun giderme için geçerli uygulamayı ve bağlantı durumunu açıklar. Yardımın açılması tanılamayı otomatik olarak çalıştırmaz.",
        steps: [
          "Aşağıdan veya ? menü. Ayarlar ayrıca teşhis kontrollerini de korur.",
          "Raporu, uygulama/bilgisayar sürümünü ve bağlantı içeriğini okuyun. Paylaşmayı düşünüyorsanız açık Kopyalama tanılama denetimini kullanın.",
          "Kopyalanan metni ve ekran görüntülerini yayınlamadan önce inceleyin. Özel proje içeriğini, kimlik bilgilerini ve davet ayrıntılarını raporunuzdan kaldırın.",
        ],
        recovery:
          "Teşhis raporu bir kanıttır, otomatik bir onarım değildir. Gerçek yönergeyi izleyin veya incelenen raporu net bir sorun açıklamasına ekleyin.",
      },
      "issue-report": {
        title: "Bir sorunu bildirin veya yardım isteyin",
        text: "? menünün GitHub sorun eylemi, Amble'nin sorun raporlama hedefini açar. Kamuya açık konular, sırlar veya özel proje dosyaları için değil, tekrarlanabilir ürün sorunları için uygundur.",
        steps: [
          "Öncelikle ilgili kılavuzu ve hatanın kendi kurtarmasını arayın. Mevcut çalışmayı saklayın ve ne beklediğinizi ve gerçekte ne olduğunu kaydedin.",
          "Amble uygulama sürümünü, etkilenen bilgisayar sürümünü, cihazı/platformu ve sorunu yeniden oluşturan kısa bir diziyi toplayın. Gösterildiğinde bir teşhis kodu ekleyin.",
          "Aşağıdan veya ? menü. Hedefin mevcut raporlarını inceleyin ve ardından uygun sorun formunu kullanın.",
          "Yalnızca incelenen teşhisleri ve ekran görüntülerini paylaşın. Sorunun yerel çalışmayla mı, uzak bilgisayarla mı, paylaşılan bir uygulamayla mı yoksa yayınlanmış bir sürümle mi ilgili olduğunu belirtin.",
        ],
        recovery:
          "GitHub sizden oturum açmanızı isteyebilir. Bir sorunu bildirmek, desteğin bilgisayarınıza veya projenize erişmesine izin vermez ve bu Yardım merkezi, bir AI desteği görüşmesi başlatmaz.",
      },
      updates: {
        title: "Sürümleri, güncellemeleri ve sürüm notlarını kontrol edin",
        text: "Cihazınızdaki uygulamanın ve bağlı bilgisayardaki ana bilgisayarın farklı sürümleri olabilir. Daha yeni bir özellik, mevcut kayıtlı bağlantıları değiştirmeden daha yeni bir ana bilgisayar gerektirebilir.",
        steps: [
          "Kullanmak ? > Sürüm notlarını okumak için yenilikler. Bu uygulamanın sürümünü Ayarlar > Destek > Hakkında'dan kontrol edin.",
          "? Menünün bağlı bilgisayar sürümü ipuçlarını veya ana bilgisayar sürümünü tanımlamak için o bilgisayarın ayarlarını kullanın. Çevrimdışı durumu, bilinmeyen yüklü bir sürümden farklı.",
          "Etkilenen platform için mevcut güncelleme bildirimini veya güncelleme kontrollerini takip edin. Bir güncellemeyi uygulamadan önce çalışmayı kaydedin ve yeniden başlatma veya kurulum talimatlarını izleyin.",
        ],
        recovery:
          "Daha eski bir ana bilgisayarda kullanılamıyor olarak işaretlenen bir özellik için desteklenen geri dönüşü kullanın veya o ana bilgisayarı güncelleyin. Açık bir geçiş gerektirmediği sürece, güncelleme adımı olarak eşleştirmeleri veya kayıtlı bağlantıları silmeyin.",
      },
    },
  },
  providerRestrictions: {
    title: "Sağlayıcı kısıtlamaları geçerlidir",
    body: "Bazı sağlayıcılar erişimi paylaşmayı veya ödünç vermeyi kısıtlar. Kısıtlamaları olan sağlayıcıların modellerini paylaşmayın: hesabınızın yasaklanmasına neden olabilir. Her sağlayıcının şartlarını kontrol edin.",
    restricted: "Sınırlı",
    restrictedHint:
      "{{provider}} paylaşımı veya erişimi ödünç vermeyi kısıtlar.",
    termsLink: "Sağlayıcı şartları",
    termsLabel: "{{provider}} hizmet şartları",
  },
  mobileSubscriptionRead: {
    checking: "Abonelik durumu kontrol ediliyor…",
    unreachable:
      "Abonelik hizmetine erişilemiyor. Planınızı kontrol etmeyi tekrar deneyin.",
    appleUnavailable:
      "App Store şu anda abonelik durumunu doğrulayamıyor. Daha sonra tekrar deneyin.",
    storeUnavailable:
      "Cihazınızın mağazası kullanılamıyor. Mağaza bağlantısını yeniden deneyin.",
    retry: "Yeniden Dene",
    unavailable:
      "Abonelik durumu kullanılamıyor. Planınızı kontrol etmeyi tekrar deneyin.",
  },
  purchaseHostNote: {
    mobileNote:
      "Aboneliğiniz hesabınız için geçerlidir. Abone olmak için bilgisayar bağlantısına gerek yoktur.",
    note: "Amble Sunucunuzun oturum açtığı hesapla abone olun. Yükseltme, ana bilgisayarı günceller.",
  },
  projectRemovalSchedules: {
    title: "Aktif programlar bu projeyi kullanıyor",
    message:
      "Bu programların bir sonraki çalıştırmasında “{{projectName}}” geri eklenebilir. Diskteki dosyalar değiştirilmeyecektir.",
    moveTo: "Şuraya Taşı",
    chooseProject: "Bir proje seçin",
    noDestination:
      "Bu bilgisayardaki başka hiçbir proje bu zamanlamaları çalıştıramaz.",
    moveHint:
      "Taşınan planlar seçilen projenin klasöründe çalışır. Dosyalar taşınmaz.",
    checkFailed:
      "Amble bu projeyi kullanan programlar için her bilgisayarı kontrol edemedi.",
    failed: "Güncellenemedi: {{names}}. Proje kaldırılmadı.",
    pause: "Duraklat ve kaldır",
    move: "Taşı ve kaldır",
    keep: "Yalnızca kaldır",
  },
  retiredHostedModel: {
    label: "Model mevcut değil",
    reason:
      "Amble artık bu modeli veya sağlayıcıyı (barındırılan modeller ve OmniRoute) sunmuyor. Devam etmek için başka bir sağlayıcı veya model seçin.",
  },
  remoteViewingAllowance: {
    desktopOffNetwork:
      "Yerel ağınızdan uzaktaki uzak masaüstü, Amble Premium ve üzeri sürümlerde mevcuttur. Aynı ağdan bağlanın veya bilgisayarın planını yükseltin.",
    desktopOffNetworkWithoutPurchases:
      "Yerel ağınızdan uzaktaki uzak masaüstü bu bilgisayarın planında mevcut değil. Hala yerel ağ üzerinden bağlanabilirsiniz.",
    localOnlyTitle: "Uzaktan izleme Premium ve üzeri sürümlerdedir",
    localOnlyBody:
      "Yerel ağınızdan uzakta uzaktan görüntüleme, Amble Premium ve üzeri sürümlerde mevcuttur. Yerel ağ hala çalışıyor. Aynı ağdan bağlanın veya bilgisayarın planını yükseltin.",
    localOnlyBodyWithoutPurchases:
      "Yerel ağınızdan uzakta uzaktan görüntüleme bu bilgisayarın planında mevcut değildir. Yerel ağ hala çalışıyor.",
    unavailableWithoutPurchases:
      "Uzaktan görüntüleme kullanılamıyor. Bilgisayarın oturum açma ve kalan izinlerini kontrol edin veya yerel ağ üzerinden bağlanın.",
    exhaustedWithoutPurchases:
      "Bu ay boyunca bu bilgisayarın hesabının uzaktan görüntüleme süresi doldu. Hala yerel ağ üzerinden bağlanabilirsiniz.",
    exhaustedWithoutPurchasesReset:
      "Bu ay boyunca bu bilgisayarın hesabının uzaktan görüntüleme süresi doldu. {{date}}'ı sıfırlar. Hala yerel ağ üzerinden bağlanabilirsiniz.",
    exhaustedTitle: "Uzaktan izleme süresi doldu",
    exhaustedBody:
      "Bu ay için 30 dakikalık uzaktan izleme hakkınızı kullandınız. Devam etmek için Premium'a yükseltin.",
    exhaustedBodyReset:
      "Bu ay için 30 dakikalık uzaktan izleme hakkınızı kullandınız. {{date}} sıfırlanır veya devam etmek için Premium'a yükseltilir.",
    ownerBody:
      "Bu ay boyunca bu bilgisayarın hesabının uzaktan görüntüleme süresi doldu. Hesap sahibi devam etmek için Premium'a yükseltebilir.",
    hoursUsedTitle: "Aylık uzaktan görüntüleme kullanıldı",
    hoursUsedBody:
      "Planınızda bu ayın uzaktan izleme saatlerini kullandınız. Yerel ağ hala çalışıyor.",
    hoursUsedBodyReset:
      "Planınızda bu ayın uzaktan izleme saatlerini kullandınız. {{date}}'ı sıfırladılar. Yerel ağ hala çalışıyor.",
    probableTitle: "Uzaktan görüntüleme kullanılamıyor",
    probableBody:
      "Bu bilgisayarın hesabının bu ayki 30 ücretsiz dakikalık uzaktan görüntüleme süresi dolmuş veya Amble oturumu kapatılmış olabilir. Hesap sahibi devam etmek için Premium'a yükseltebilir.",
    upgrade: "Premium'a Yükselt",
    dismiss: "Kapat",
    code: "Kod: {{code}}",
    selfConnect: "Kendi bağlantınızı kurun",
    selfConnectAccessibility:
      "Amble rölesi olmadan nasıl bağlanacağınızı okuyun",
  },
  multiAccountNotice: {
    notice:
      "Amble birden fazla hesabın bağlanmasını destekler. Birden fazla hesap bulundurmak her zaman sağlayıcının kurallarına aykırı değildir, ancak bunları kullanım sınırlarını aşmak için kullanmak aykırı olabilir ve sağlayıcınız bunları işaretleyebilir veya askıya alabilir. Yalnızca kendi hesaplarınızı kullanın ve asla paylaşmayın.",
    noticeStrict:
      "Amble birden fazla hesabın bağlanmasını destekler, ancak birden fazla hesabın kullanım sınırlarını aşmak için kullanılması bu sağlayıcı tarafından açıkça yasaklanmıştır ve hesaplarınız askıya alınabilir. Yalnızca kendi hesaplarınızı kullanın ve asla paylaşmayın.",
    switching:
      "Kullanım sınırlarını aşmak için hesap değiştirmek, sağlayıcınızın kurallarını ihlal edebilir.",
    termsLink: "Sağlayıcı şartları",
    termsLabel: "{{provider}} hizmet şartları",
  },
  ambleRouting: {
    tab: "Amble Yönlendirme",
    loading: "Yönlendirme yükleniyor…",
    emptyTitle: "İlk modelinizi ekleyin",
    emptyBody:
      "Kaydedilmiş bir anahtar veya oturum açma adı ve bir model seçin, ardından daha fazlasını ekleyin, böylece Amble'nin devam edecek bir yeri olur.",
    add: {
      open: "Model ekle",
      title: "Model ekle",
      connection: "Anahtar veya giriş yapın",
      connectionPlaceholder: "Bir anahtar seçin veya giriş yapın",
      model: "Model",
      modelPlaceholder: "Bir model seçin",
      noConnections:
        "Bu bilgisayarda kayıtlı anahtar veya oturum açma bilgileri hazır değil.",
      openConnections: "Bağlantıları Aç",
      noModels: "Listelenen model yok",
      submit: "Listeye ekle",
      cancel: "Vazgeç",
      allowNewService: "{{service}}'a geçişe izin ver",
      notNow: "Şimdi değil",
      validation: {
        missing_connection: "Bir anahtar seçin veya giriş yapın.",
        missing_model: "Bir model seçin.",
        duplicate: "Bu model, bu anahtar veya giriş için zaten listelenmiş.",
        unknown: "Bu seçenek artık mevcut değil.",
        full: "Liste dolu.",
      },
    },
    returnToTop: {
      label: "Sıfırlandığında başa dön",
      hint: "Limiti temizlendiğinde ilk girişe geri dönün.",
    },
    row: {
      position: "Konum {{index}}",
      moveUp: "{{model}}'u yukarı taşı",
      moveDown: "{{model}} aşağı taşı",
      remove: "{{model}}'ı kaldır",
      use: "{{model}} kullan",
      reorder: "{{model}}'ı yeniden sırala",
      subscription: "Abonelik girişi",
      manualOnly: "Yalnızca manuel",
      defaultModel: "Varsayılan model",
      missingConnection: "Müsait değil",
    },
    health: {
      running: "Amble Yönlendirme çalışıyor",
      runningOn: "Amble Yönlendirme çalışıyor · {{name}}",
      movedTo: "Amble Yönlendirme {{name}}'a taşındı · {{reason}}",
      moved: "Amble Yönlendirme sonraki hesaba taşındı · {{reason}}",
      exhausted: "Amble Yönlendirme: her hesabın sınırı vardır",
      paused: "Amble Yönlendirme kapalı",
      reason: {
        usage: "oturum sınırına ulaşıldı",
        rate: "oran sınırına ulaşıldı",
        authentication: "oturum açmanız gerekiyor",
        error: "sağlayıcı hatası",
      },
      unavailable: {
        unsupported: "Amble Bu bilgisayarda yönlendirme durumu mevcut değil",
        stale: "Amble Yönlendirme durumu güncel değil",
        unreachable: "Amble Yönlendirme durumu mevcut değil",
        error: "Amble Yönlendirmeye dikkat edilmesi gerekiyor",
      },
    },
    mode: {
      short: "Başlıyor",
      label: "{{model}} için başlangıç ​​modu",
      providerDefault: "Sağlayıcı varsayılanı",
      unknown: "{{mode}} (teklif edilmiyor)",
      acceptDefault: "Kendi onaylarına izin ver",
      acceptDefaultLabel:
        "Amble burada bir sohbeti değiştirdiğinde, {{model}} adlı kişinin kendi onaylarını kullanmasına izin ver",
      acceptDefaultHint:
        "Bu sağlayıcının izin modu yok. Kapalıysa, Amble sohbeti buna değiştirmez. Açık olduğunda sohbet, sağlayıcının kendi varsayılan onaylarıyla çalışır.",
    },
    status: {
      ready: "Hazır",
      active: "Etkin",
      cooling: "{{time}}'a kadar soğuyor",
      coolingUnknown: "Soğutma",
      attention: "İlgilenmeniz gerekiyor",
      attentionSignIn: "Dikkat edilmesi gerekiyor: Tekrar oturum açın",
      attentionMissing:
        "Dikkat edilmesi gerekiyor: anahtar veya oturum açma bilgisi mevcut değil",
      off: "Kapalı",
      stale: "Durum güncel olmayabilir.",
    },
    saving: "Kaydediliyor…",
    saveError: {
      failed: "Kaydedilemedi. Liste eski haline döndü.",
      denied:
        "Kaydedilmedi. Yalnızca Tam Erişime sahip kişiler yönlendirmeyi değiştirebilir.",
      offline: "Kaydedilmedi. Bu bilgisayar çevrimdışı.",
      conflict:
        "Liste başka bir yerde değişti. Yeniden yüklendi; tekrar deneyin.",
      dismiss: "Kapat",
      unknown:
        "Kaydetme onaylanamadı. Bu bilgisayarın şu anda sahip olduğu şey gösteriliyor.",
      consent:
        "Eklendi ancak hizmetine geçişe henüz izin verilmiyor. Kaldırıp tekrar ekleyin.",
    },
    state: {
      retry: "Yeniden Dene",
      offlineTitle: "Bu bilgisayara erişilemiyor",
      offlineBody: "Yönlendirmeyi görmek ve düzenlemek için yeniden bağlanın.",
      deniedTitle:
        "Yönlendirme, Tam Erişime sahip kişiler tarafından yönetilir",
      deniedBody:
        "Tam Erişimi olan birinden bu listeyi değiştirmesini isteyin.",
      unsupportedTitle:
        "Bu bilgisayarı Amble Yönlendirmeyi kullanacak şekilde güncelleyin",
      unsupportedBody:
        "Bu bilgisayarın Amble'si henüz Amble Yönlendirmeyi içermiyor.",
      failedTitle: "Yönlendirme yüklenemedi",
      failedBody: "Hiçbir şey değişmedi. Tekrar deneyin.",
      detail: "Ayrıntılar: {{detail}}",
    },
    picker: {
      unavailable: "Amble Yönlendirme henüz çalıştırılamıyor.",
      openSettings: "Yönlendirme ayarlarını aç",
      listLabel: "Amble Hesapları öncelik sırasına göre yönlendirme",
      serving: "Şu anda hizmet veriyor",
      standby: "Sıradaki",
      off: "Kapalı",
      atLimit: "Sınırında",
      atLimitUntil: "Sınırda: {{reason}}, {{time}}'e geri dön",
    },
    diagnostic: {
      title: "Kaydedilen yönlendirme listesi okunamadı",
      body: "Amble boş bir listeyle başladı ve hasarlı dosyaya dokunulmadı. Sorun düzeltilene kadar kaydetme kullanılamayabilir.",
    },
    disclosure: {
      notice:
        "Yalnızca sahip olduğunuz ve ödemesini yaptığınız hesapları kullanın. Biri hata döndürdüğünde, Amble bir sonrakine devam eder. Bu, birden fazla ücretli hesaba sahip kişiler içindir; ücretsiz hesaplar veya ücretsiz katmanlar arasında geçiş yapmak için değildir. Bazı sağlayıcılar, bir kişinin sahip olabileceği hesap sayısını sınırlar veya ekstra hesapların veya projelerin kullanım sınırlarını aşmasına izin vermez. Her sağlayıcının şartlarına uymak sizin sorumluluğunuzdadır.",
      header:
        "Amble bunları sırayla dener. Biri başarısız olursa, bir sonraki sohbetinize devam eder. Her hizmetin kendi şartları ve sınırları hâlâ geçerlidir.",
      newServiceNote:
        "{{service}}'a geçmek, dosya içerikleri ve araç sonuçları da dahil olmak üzere bu sohbetin geçmişini {{service}}'e gönderir.",
      separateAccounts:
        "Bu hesap bana ait ve sağlayıcısının şartları hesabı bu şekilde kullanmama izin veriyor.",
      multipleLogins:
        "Birden fazla {{service}} abonelik girişi listeleniyor. Amble bunlar arasında otomatik olarak geçiş yapmayacak.",
      freeTier:
        "{{service}}, ürünlerini geliştirmek için ücretsiz katmanlı sohbetleri kullanabilir.",
    },
  },
  credentialPool: {
    title: "Hesaplar ve anahtarlar",
    info: "Hesaplar ve API anahtarlar Amble her sağlayıcı için gösterilen sırayla kullanılabilir. Bu bilgisayara kaydedildi.",
    add: "Hesap ekle",
    addShort: "Ekle",
    loading: "Hesaplar ve anahtarlar yükleniyor…",
    retry: "Yeniden Dene",
    loadError: "Hesaplar ve anahtarlar yüklenemedi.",
    offlineTitle: "Bu bilgisayar çevrimdışı",
    offlineBody:
      "Hesaplarını ve anahtarlarını yönetmek için bu bilgisayara bağlanın.",
    emptyTitle: "Henüz hesap veya anahtar yok",
    emptyBody:
      "Bir hesap veya API anahtarı ekleyin veya Amble'nin bu bilgisayarda zaten oturum açmış olduğunuz oturum açma bilgilerini kullanmasına izin verin.",
    kind: {
      apiKey: "API anahtarı",
      signedIn: "Giriş yapıldı",
      account: "Oturum açma hesabı",
    },
    source: {
      environment: "Çevrenizden",
      claudeCode: "Claude Koduyla Paylaşıldı",
      codexCli: "Codex CLI kaynağından kopyalandı",
    },
    status: {
      ready: "Hazır",
      cooling: "{{time}}'a kadar soğuyor",
      coolingNoTime: "Soğutma",
      needsSignIn: "Oturum açma gerekli",
      needsSignInReason: "Oturum açılması gerekiyor ({{reason}})",
      paused: "Bazı modeller duraklatıldı",
    },
    reason: {
      rate: "oran sınırı",
      billing: "Ücretlendirme",
      signIn: "oturum açma süresi doldu",
    },
    duplicate: "{{label}} ile aynı hesap; bu ekstra bir sınır eklemez.",
    menu: {
      turnOn: "Aç",
      checkAndTurnOn: "Anahtarı kontrol edin ve açın",
      turnOff: "Kapat",
      edit: "Düzenle",
      rename: "Yeniden Adlandır",
      signIn: "Giriş yap",
      label: "{{label}} için eylemler",
      moveUp: "Yukarı taşı",
      moveDown: "Aşağı taşı",
      refresh: "Oturum açmayı yenile",
      reset: "Durumu sıfırla",
      remove: "Kaldır",
    },
    remove: {
      cliMessage:
        "Bu bağlantıyı Amble'den kaldırın. Oturum açma ve konuşma dosyaları bu bilgisayarda kalır.",
      title: "{{label}} kaldırılsın mı?",
      message:
        "Bu, {{label}} için kayıtlı oturum açma bilgilerini veya anahtarı bu bilgisayardan siler. {{provider}} oturumunuzu kapatmaz.",
      confirm: "Kaldır",
    },
    rotation: {
      label: "{{provider}} için döndürme",
      title: "Döndürme",
      cacheNote:
        "Bir görüşmenin ortasında hesap değiştirmek, önbellekler tek bir hesaba ait olduğundan, sağlayıcının tüm görüşmeyi tam ücret karşılığında yeniden okumasını sağlar.",
      fillFirst: "Sırayla kullanın",
      fillFirstHint: "İlk hesabı bitene kadar, ardından sonrakini kullanın.",
      roundRobin: "Sırayla",
      roundRobinHint: "Her kullanıldığında bir sonraki hesaba geçin.",
      leastUsed: "En az kullanılan",
      leastUsedHint: "Şu ana kadar en az istek alan hesabı kullanın.",
      random: "Rastgele",
      randomHint: "Herhangi bir hazır hesabı seçin.",
    },
    adopt: {
      title: "Zaten oturum açtığım oturum açma bilgilerini kullan",
      body: "Amble, bu bilgisayarda zaten bulunan Claude Kodunu ve Codex oturum açma bilgilerini ve ortamdaki herhangi bir API anahtarı kullanacak. Claude Kodun oturum açma bilgileri yerinde veya siz izin verdikten sonra Anahtar Zincirinden kopyalanan bir Mac'te paylaşılır ve yenilenir; Codex'lar kopyalandı. Bunu kapatmak bu girişleri kaldırır. Claude Kodu veya Codex oturumunuzu kapatmaz.",
      confirmTitle: "Mevcut oturum açma bilgileri kullanılsın mı?",
      confirmMessage:
        "Amble, bu bilgisayardaki Claude Kodunu ve Codex oturum açma bilgilerini ve ortamdaki herhangi bir API anahtarı kullanacak.",
      confirm: "Aç",
    },
    keychain: {
      title: "Claude Anahtar Zincirinde kodla oturum açma",
      body: "Kopyalanmadı. Amble yalnızca siz kopyaya izin verdikten sonra bu bilgisayarda Anahtar Zinciri ile oturum açmayı kullanabilir.",
      allow: "İncele ve izin ver",
      allowed:
        "Amble bu bilgisayarın Anahtar Zinciri erişim belirtecinin bir kopyasını özel bir dosyada tutabilir. Yukarıdaki ayarın kapatılması, söz konusu hesapta saklanan sohbet geçmişiyle birlikte bu ayarı da kaldırır.",
      confirmTitle: "Anahtar Zinciri oturum açma bilgileriniz kopyalansın mı?",
      confirmMessage:
        "Bu bilgisayar, Claude Kodunun oturum açma işlemini Anahtar Zincirinde tuttuğu bir Mac'tir. Bunu kullanmak için, Amble kısa ömürlü erişim belirtecini o bilgisayardaki Amble'nin hesap klasöründeki, yalnızca sizin kullanıcı hesabınız tarafından okunabilen özel bir dosyaya kopyalar. Yenileme jetonu kopyalanmaz ve Anahtarlık öğesi değiştirilmez. macOS o bilgisayarda izin isteyebilir. Mevcut oturum açma bilgilerinin kullanımının kapatılması veya Claude Kodundan çıkış yapılması, hesabı, kopyayı ve o hesapta saklanan sohbet geçmişini kaldırır.",
      confirm: "Jetonu kopyala",
      decline: "Kopyalama",
    },
    connection: {
      off: "Kapalı",
      unverified:
        "Anahtar kontrol edilmedi: Bu sağlayıcının desteklenen bir kontrolü yok",
      copiedLogin:
        "Başka bir bilgisayardan kopyalandı ve burada düz bir dosya olarak saklandı. Kaldırın ve bunun yerine bu bilgisayarda oturum açın.",
    },
    sheet: {
      chooseCli: "{{agent}} oturum açma",
      chooseCliHint:
        "Hesaba bir ad verin, ardından {{agent}} CLI ile oturum açın.",
      title: "Hesap ekle",
      chooseClaude: "Claude oturum açma",
      chooseClaudeHint:
        "Tarayıcınızda erişimi onaylayın, ardından kodu yapıştırın.",
      chooseCodex: "Codex oturum aç",
      chooseCodexHint: "Oturum açma sayfasına tek kullanımlık bir kod girin.",
      chooseKey: "API anahtarı",
      chooseKeyHint:
        "Sağlayıcının anahtarını yapıştırın. Bu bilgisayarda kayıtlı.",
      back: "Geri",
      close: "Kapat",
      cancel: "Vazgeç",
      done: "Bitti",
    },
    key: {
      provider: "Sağlayıcı",
      providerPlaceholder: "Sağlayıcı seç",
      name: "Ad",
      namePlaceholder: "Örneğin, İş",
      apiKey: "API anahtarı",
      apiKeyPlaceholder: "Bir anahtar yapıştırın",
      endpoint: "Uç nokta (isteğe bağlı)",
      endpointPlaceholder: "https://",
      note: "Bu bilgisayara kaydedildi. Anahtar bir daha burada görünmeyecek.",
      save: "Anahtarı kaydet",
      saved: "Anahtar kaydedildi.",
      errorProvider: "Bir sağlayıcı seçin.",
      errorKey: "Bir anahtar yapıştırın.",
    },
    login: {
      starting: "Oturum açma başlatılıyor…",
      openLink: "Oturum açma sayfasını aç",
      copyLink: "Bağlantıyı Kopyala",
      copied: "Kopyalandı",
      claudeSteps:
        "Oturum açma sayfasını açın, erişimi onaylayın ve gösterilen kodu yapıştırın.",
      codeLabel: "Oturum açma sayfasındaki kod",
      codePlaceholder: "Kodu yapıştırın",
      finish: "Oturum açmayı bitir",
      codexSteps:
        "Giriş sayfasını açın ve bu kodu girin. Amble kendi kendine bitiyor.",
      userCode: "Kodunuz",
      copyCode: "Kodu kopyala",
      waiting: "Onay bekleniyor…",
      added: "Oturum açıldı. Hesap eklendi.",
      failed: "Oturum açma işlemi tamamlanmadı.",
      expired: "Bu oturum açmanın süresi doldu. Tekrar başla.",
      retry: "Tekrar başla",
      errorCode: "Önce kodu yapıştırın.",
    },
    missingAgent: {
      status: "{{agent}} bu bilgisayarda yüklü değil",
      body: "Bu hesapta oturum açıldı, ancak {{agent}} yüklenene kadar hiçbir şey hesapta çalıştırılamaz.",
      setUp: "{{agent}}'ı kur",
      beforeSignIn:
        "{{agent}} bu bilgisayarda yüklü değil. Şimdi oturum açabilirsiniz; hesap {{agent}} yüklendikten sonra kullanılabilir.",
    },
    naming: {
      name: "Ad (isteğe bağlı)",
      placeholder: "Hesap e-postasını kullanmak için boş bırakın",
    },
  },
  heartbeatTiming: {
    nextIn: "sonraki {{time}}",
    due: "şimdi vadesi geldi",
    running: "şimdi koşuyorum",
  },
  documentTools: {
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
  ambleCloud: {
    executionLocation: "Amble Cloud: {{name}}",
    title: "Amble Cloud",
    upgradeRequired: "Amble Cloud kullanmak için yükseltin",
    upgradeRequiredHint:
      "Barındırılan Amble Cloud bilgisayarlar, Amble Pro ve üzeri sürümlere dahildir. Yine de aşağıda kendi bulutunuzu kurabilirsiniz.",
    webAccessRequired: "Amble Cloud için Web Erişimi gereklidir",
    webAccessHint:
      "Bu bilgisayarda Ayarlar > Bilgisayar > İzinler'i açın ve Web Erişimi'ni açın, ardından tekrar kontrol edin.",
    checkWebAccess: "Web Erişimini Kontrol Edin",
    byoc: {
      title: "Kendi bulutunuzu getirin",
      notRequired: "Amble Cloud gerekli değil",
      intro:
        "Kontrol ettiğiniz bir Linux sunucuda Amble çalıştırın. Depolarınız ve aracı oturum açma işlemleriniz bu sunucuda kalır ve siz de geçiş aracılığıyla diğer cihazlarınızdan bu sunucuya ulaşırsınız.",
      stepInstall: "1. Sunucuya Amble yükleyin",
      stepInstallHint: "Node.js 20 veya daha yenisine ihtiyaç var.",
      stepStart: "2. Ana bilgisayarı başlatın",
      stepStartHint:
        "Ana bilgisayarı başlatır ve röleye bağlar. Hiçbir gelen bağlantı noktası açılmadı.",
      stepApprove: "3. Bu bilgisayarı onaylayın",
      stepApproveHint:
        "Sunucuda çalıştırın. Onaylamadan önce istediği tam ana bilgisayar erişimini inceleyin.",
      stepConnect: "4. Buraya bağlayın",
      stepConnectHint:
        "Sunucunun yazdırdığı eşleştirme bağlantısını yapıştırın.",
      connect: "Bir sunucuya bağlanın",
      copy: "Kopyala",
    },
    instances: "Bulut örnekleri",
    subscription: "Bulut aboneliği",
    allowance:
      "Giden veriler adil bir şekilde ölçülerek, ücretli dönem başına 100 çalışma saati ve 10 GiB depolama alanı (gemiler ölçülürken duyurulur).",
    includedInPro: "Amble Pro ve üzeri sürümlere dahildir.",
    planName: "Amble Cloud",
    upgradeToPro: "Amble Pro'ya yükseltin",
    opening: "Açılıyor…",
    manage: "Aboneliği yönet",
    subscriptionLoading: "Amble Cloud kontrol ediliyor…",
    signInRequired:
      "Barındırılan Amble Cloud'ı kullanmak için Amble hesabınızda oturum açın. Bu bilgisayara değil, hesaba ait.",
    purchaseUnavailable: "Amble Cloud şu anda eklenemiyor",
    purchaseUnavailableHint:
      "Faturalandırmaya ulaşılamadı. Hiçbir şey tahsil edilmedi. Daha sonra tekrar deneyin.",
    awaitingPayment:
      "Ödeme penceresinde ödemeyi tamamlayın. Ödeme onaylandıktan sonra Amble Cloud burada açılır.",
    includedLabel: "Amble Pro'ya dahil",
    includedHint:
      "Planınız Amble Cloud içeriyor, dolayısıyla satın alınacak hiçbir şey yok.",
    includedOverlap:
      "Ayrı Bulut eklentiniz yenilenmeyi durdurur ve {{date}} tarihine kadar etkin kalır.",
    activeLabel: "Amble Cloud aktif",
    activeHint:
      "{{date}} yenilenir. İptal etmeniz durumunda bulut bilgisayarlar ve verileri saklanır.",
    activeHintNoDate:
      "İptal etmeniz durumunda bulut bilgisayarlar ve verileri saklanır.",
    endingLabel: "Amble Cloud biter {{date}}",
    endingHint:
      "O zamana kadar erişiminiz devam eder. Daha sonra bulut bilgisayarlarınız ve verileriniz tutulur, ancak bir tane oluşturmak veya başlatmak için Amble Cloud gerekir.",
    botsLabel: "Bots Bulutta",
    botsHint:
      "Bots bu bilgisayar çalışırken burada çalıştırılan bir sohbetten başladı. Durdurulan bir bilgisayar zamanlanmış çalışmayı çalıştırmaz.",
  },
  executionLocation: {
    runningOn: "{{where}} üzerinde çalışıyor",
    thisComputer: "bu bilgisayar",
  },
  scheduleRunOn: {
    runOn: "Devam et",
    thisComputer: "Bu bilgisayar",
    cloud: "Amble Cloud",
    none: "Çalıştırma hedefi bulunamadı",
    cloudHint:
      "Amble Cloud çalıştırma Bulut bilgisayarınızı başlatır ve Bulut süresini kullanır. Bu bilgisayarda Amble Cloud ve Web Erişimi gerekir. Başlamazsa koşu atlanır ve size bildirilir.",
  },
  botsActions: {
    approve: "Onayla",
    decline: "Reddet",
    approved: "Onaylı",
    apps: "Uygulamalar",
    setUpInTools: "Connections'da kurulum",
    tryAgain: "Yeniden Dene",
    turnOff: "Kapat",
    turningOff: "Kapatılıyor…",
    allow: "İzin Ver",
    allowedWithoutAsking: "Sormadan izin verildi",
    deleteSpecialistTitle: "Uzman silinsin mi?",
    deleteSpecialistMessage:
      "Bu, bu uzmanı, yerel görev taslağını ve zamanlamalarını kaldırır. Mevcut Amble görüşme Geçmiş'te kalır.",
    deleteSpecialistConfirm: "Uzmanı sil",
    deleteSpecialistFailed:
      "Mevcut sohbet erişimi iptal edilemedi veya bu uzmanın programları silinemedi. Bağlı bilgisayarları yeniden bağlayın ve tekrar deneyin. DOTS_GRANT_FAILED",
    spaceNotLinked:
      "Bir bilgisayara bağlı değil, dolayısıyla bu Bot'in sohbetleri henüz sayfalarını açamıyor. Bu Space'in ayarlarını açın ve Bağlantı Space'u seçin. ({{code}})",
    spaceWaiting: "Onayınızı bekliyor",
    spaceRequested: "Bot ayarlarında istendi. Onaylamak bir kez uygulanır.",
  },
  extensionDemo: {
    title: "Demo",
    unavailable: "Henüz demo mevcut değil",
    staticNotice:
      "Gerçek uzantıdan görüntüler. Görüntülemek hiçbir şey yüklemez.",
    imageUnavailable: "Bu demo görüntüsü kullanılamıyor.",
    step: "{{total}} Adımı {{number}}",
    stepButton: "Adım {{number}}: {{caption}}",
    previous: "Önceki adım",
    next: "Sonraki adım",
    play: "Animasyonu oynat",
    pause: "Animasyonu duraklat",
    agentUses: "Temsilciler neler yapabilir?",
    walkthrough:
      "{{name}} demo izlenecek yol. Adımı değiştirmek için sol ve sağ ok tuşlarını kullanın.",
    recorded:
      "{{name}} {{version}} tarihinden kaydedildi. Bunu görüntülemek hiçbir şey yüklemez.",
    versionMismatch:
      "{{name}} {{version}}'den kaydedildi; listelenen sürüm {{current}}'dir. Bunu görüntülemek hiçbir şey yüklemez.",
  },
  chatShare: {
    menu: "Sohbeti paylaş",
    shareEntry: "Paylaş",
    snapshotTitle: "Anlık görüntü paylaşın",
    snapshotHint: "Kod olarak gönderdiğiniz salt okunur kopya",
    inviteTitle: "Bu sohbete davet et",
    inviteHint: "Canlı: insanlar Amble'e katılıyor ve katılıyor",
    chooserUnavailable:
      "Burada mevcut değil: Bu sohbet bu şekilde paylaşılamaz veya bu bilgisayarın güncellenmesi gerekiyor.",
    title: "Bu sohbeti paylaş",
    intro:
      "Bu bilgisayardaki başka bir sohbetin bunu okumasına izin verin. Araç çıktısını, dosyaları veya ekleri değil, yalnızca mesajları ve yanıtları görür. Salt okunurdur ve kendi kendine sona erer.",
    lasts: "sürer",
    minutes15: "15 dakika",
    hour1: "1 saat",
    hours4: "4 saat",
    create: "Sohbet kodu oluştur",
    creating: "Kod oluşturuluyor...",
    codeLabel: "Sohbet kodu",
    copyPrompt: "İstemi Kopyala",
    copied: "İstem kopyalandı",
    how: "İstemi diğer sohbete yapıştırın. Bu kod bir kez gösterilir.",
    active: "Aktif kodlar",
    none: "Aktif kod yok.",
    detail: "Kullanılan {{time}} · {{reads}} / {{max}} okumanın sonu",
    revoke: "Paylaşımı durdur",
    done: "Bitti",
    unavailable:
      "Bu bilgisayarda sohbet paylaşımının daha yeni bir sürüme ihtiyacı var. Sohbetleri paylaşmak için güncelleyin. (CHAT_SHARE_UNAVAILABLE)",
    limit:
      "Bu sohbet zaten en aktif kodlara sahip. Önce bir tanesini paylaşmayı bırakın. (CHAT_SHARE_LIMIT)",
    failed:
      "Paylaşım güncellenemedi. Sohbetiniz değişmedi. (CHAT_SHARE_FAILED)",
    hostedLabel: "Ayrıca diğer bilgisayarlarımın da okumasına izin ver",
    hostedDetail:
      "Hesabınızın hizmetine şifrelenmiş bir kopya yükler, böylece buna bağlı olmayan bir bilgisayar bunu okuyabilir. Yalnızca kod onu açar. Kopya bir anlık görüntüdür ve kod sona erdiğinde silinir.",
    hostedBadge: "Diğer bilgisayarlar",
    signIn:
      "Diğer bilgisayarlarla paylaşmak için hesabınızda oturum açın. (CHAT_SHARE_SIGN_IN_REQUIRED)",
  },
  shareIn: {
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
  sharedChat: {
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
  dangerousCommands: {
    title: "Tehlikeli komut kontrolü",
    hint: "Bu bilgisayar, bir sürücüyü veya ana klasörünüzü silmek, bir diski biçimlendirmek, bir aygıtı silmek veya kapatmak gibi geri dönüşü olmayan bir komuttan önce sorar. Claude komut çalıştırılmadan önce sorar; diğer ajanlar yalnızca izin istediklerinde. Bu bir korumalı alan değil.",
    status: {
      loading: "Bu bilgisayarın ayarı yükleniyor…",
      on: "Açık. Bu komutlar her etmen modunda tek seferlik onay bekler.",
      off: "Kapalı. Bu komutlar bir uyarı verir ve temsilcinizin onay moduna karar verir.",
      environmentOff:
        "Kapalı, bu bilgisayarda AMBLE_DANGEROUS_COMMAND_FLOOR=kapalı olarak ayarlandı. Bu anahtarı kullanmak için söz konusu değişkeni kaldırın.",
      unreadable:
        "Amble bu bilgisayarda tehlikeli-commands.json dosyasını okuyamadı, dolayısıyla kontrol açık kalıyor ve dosya değiştirilmiyor.",
      failed:
        "Bu bilgisayarın ayarı okunamadı. Yeniden bağlanın ve tekrar deneyin.",
      saveFailed: "Kaydedilemedi. Önceki ayar hâlâ geçerlidir.",
    },
    confirm: {
      title: "Tehlikeli komut kontrolü kapatılsın mı?",
      message:
        "Geri dönüşü olmayan komutlar artık onayınızı beklemeyecek. Bir uyarı gösterecekler ve temsilcinizin kendi onay modu karar verecek.",
      action: "Kontrolü kapat",
    },
    retry: "Yeniden Dene",
  },
  agentProtections: {
    title: "Güvenlik",
    info: "Bu bilgisayardaki aracıların diğer aracılara ve ayarlarına yapabilecekleri. Siz kapatmadığınız sürece hepsi açıktır.",
    items: {
      limitHelperFreedom: {
        title:
          "Yardımcılar yaratıcılarından daha fazla özgürlüğe sahip değiller",
        hint: "Bir aracı, burada veya başka bir bilgisayarda bir yardımcıyı başlatamaz veya değiştiremez; dolayısıyla, aracının istediğinden daha az onay ister.",
        warning:
          "Aracılar, bağlı bilgisayarlarda veya kendilerinden daha az onayla hareket eden diğer sağlayıcılarda yardımcıları başlatabilecektir. Amble'nin diğer onay kontrolleri devam ediyor.",
      },
      manageOwnAgentsOnly: {
        title: "Temsilciler yalnızca kendi yardımcılarını değiştirir",
        hint: "Bir temsilci, diğer sohbetlerinizin değil, kendisinin ve başlattığı temsilcilerin ayarlarını değiştirebilir.",
        warning:
          "Herhangi bir temsilci diğer sohbetlerinizi yeniden adlandırabilir, yeniden yapılandırabilir ve bunları başka bir hesaba veya sağlayıcıya taşıyabilir.",
      },
      approveOwnAgentsOnly: {
        title:
          "Temsilciler yalnızca kendi yardımcılarının isteklerine yanıt verir",
        hint: "Bir temsilci yalnızca kendi başlattığı aracılardan gelen izin isteklerine yanıt verebilir ve sahip olduğundan daha fazla özgürlüğü onaylayamaz.",
        warning:
          "Herhangi bir temsilci, kalıcı planlar ve izinler dahil olmak üzere diğer temsilcilerin isteklerini onaylayabilecektir.",
      },
      protectOwnerSchedules: {
        title: "Programlarınızı koruyun",
        hint: "Bir temsilci, aracının yaptığından daha az onayla hareket edecek bir zamanlamayı düzenleyemez, devam ettiremez veya çalıştıramaz.",
        warning:
          "Temsilciler, sormadan çalıştırılanlar da dahil olmak üzere programlarınızı değiştirebilir, devam ettirebilir ve çalıştırabilir.",
      },
      protectInternalLabels: {
        title: "Amble'nin kendi etiketlerini koruyun",
        hint: "Temsilciler Amble'in programları, hesap değiştirmeyi ve kimin kimi başlattığını takip etmek için kullandığı etiketleri yazamaz.",
        warning:
          "Temsilciler, Amble'in dahili etiketlerini yazabilecek ve bu da sohbetlerin nasıl gruplandırılacağını, sınırlandırılacağını veya değiştirileceğini değiştirebilecek. Yukarıdaki yardımcı ayar açıkken kimin başlattığını kimin korunacağını gösteren etiketler.",
      },
    },
    confirm: {
      title: "Bu koruma kapatılsın mı?",
      action: "Kapat",
    },
    status: {
      loading: "Bu bilgisayarın ayarları yükleniyor…",
      failed:
        "Bu bilgisayarın ayarları okunamadı. Yeniden bağlanın ve tekrar deneyin.",
      saveFailed: "Kaydedilemedi. Önceki ayar hâlâ geçerlidir.",
    },
    retry: "Yeniden Dene",
  },
  prRepair: {
    deliveryRejected:
      "Ödev reddedildi. Seçiminiz saklanıyor. Erişimi kontrol edin ve ardından açıkça yeniden deneyin.",
    issuesNeedRefresh:
      "Sorunları önceliklendirmeden önce tekrar yükleyin. Önceki sayfa artık güncel değil.",
    checkAssignment: "Ödevi kontrol et",
    title: "Onarım geri bildirimi",
    agent: "Çalışma alanı temsilcisi",
    chooseAgent: "Bu çalışma ağacında boşta olan bir aracı seçin.",
    noAgents:
      "Bu çalışma alanında bir sohbet başlatın ve ardından buraya geri dönün.",
    fix: "Seçili geri bildirimi düzeltin",
    open: "Aç",
    assigned: "Atandı",
    fixProposed: "Önerilen düzeltme",
    verified: "Doğrulanmış",
    failed: "başarısız",
    assigning: "Atanıyor…",
    deliveryUnknown:
      "Atama onaylanmadı. Daha fazla işlem yapmadan önce aracıyı açın.",
    turn: "Atama mesajı: {{id}}",
    openAgent: "Temsilciyi aç",
    source: "Kaynağı görüntüle",
    markProposed: "Düzeltme önerildi olarak işaretle",
    linkRun: "Test çalıştırmasını kontrol edin ve bağlayın",
    reopen: "Geri bildirimi yeniden aç",
    runHelp:
      "Testleri çalıştırın ve İnceleme sonucunda test edilen içeriği kontrol edin, ardından daha sonraki çalıştırmayı buraya bağlayın.",
    recordedOutcome:
      "Yalnızca kaydedilen test sonucu. İnceleme yorumları ve uzak CI'nın ayrı olarak incelenmesi gerekir; daha sonraki düzenlemeler bu kanıtı geçersiz kılabilir.",
    openRun: "Test terminalini aç",
    optional: "Triyajı inceleyin ve sorun",
    draftsOnly:
      "Sonuçlar temsilci sohbetindeki taslaklardır. Bunları manuel olarak inceleyin ve yayınlayın.",
    draftReady: "Taslak görevi atandı. Sonucu için aracıyı açın.",
    anotherDraft: "Başka bir taslak hazırla",
    review: "Bunu inceleyin PR",
    loadIssues: "Yükleme sorunları",
    loading: "Geri bildirim yükleniyor…",
    denied: "Erişim engellendi.",
    failedLoad:
      "PR_REPAIR_UNAVAILABLE: Geri bildirim yüklenemedi. Yeniden denemek için GitHub öğesini yenileyin.",
    emptyIssues: "Yüklenen sayfada açık sorun bulunamadı.",
    triage: "Triyaj sorunları",
    revision: "Yerel revizyon: {{revision}} · Uzak kafa yeniliği doğrulanmadı",
    empty: "Uygulanabilir geri bildirim yok.",
    offline:
      "Çevrimdışı — bilinen son geri bildirimi gösterir. İş atamak için bağlanın.",
    branchMismatch:
      "PR'in çalışma ağacını açın ve işi atamadan önce GitHub'ü yenileyin.",
    updateHost:
      "Geri bildirimi güvenli bir şekilde atamak için bu bilgisayarda Amble güncellemesini yapın.",
  },
  contextControls: {
    restoreStopped:
      "Restorasyon durduruldu. Aşağıdaki sürümler önceki incelemeden alınmıştır; mevcut dosyalar değişmiş olabilir. Her iki sürümü de saklayın, mevcut dosyaları inceleyin ve yeni bir inceleme için Geri dönün. (REWIND_REVIEW_REQUIRED)",
    coverage: "Ne korunuyor?",
    messageCoverage:
      "Mesaj Geri Al: gözlemlenen ön plan Claude Değişiklikleri yalnızca mevcut izlenen kaynağa yazın/düzenleyin. İzlenen diğer dosyalardaki önceden mevcut manuel değişiklikler hariç tutulur ve değiştirilmeden kalmalıdır.",
    notCovered:
      "Diğer sağlayıcılar, kabuk komutları, yardımcılar, izlenmeyen/yeni/silinmiş/bağlantılı/hariç tutulan dosyalar, harici eylemler ve gözlemlenen kanıtların bulunmadığı geçmiş, korumalı Geri Al mesajı kapsamında değildir.",
    editorCoverage:
      "Dosya kontrol noktaları: herhangi bir sağlayıcıyla uygun düzenleyici kayıtları, manuel kilometre taşları ve ön geri yükleme içerikleri. Sürümleri incelemek için kaynak bölmesinde Dosya denetim noktalarını açın.",
    protection:
      "Daha yeni manuel çalışma bloklarının restorasyonu. Her iki sürümü de saklayın ve bir düzenleme seçmeden önce bunları karşılaştırın; zorla üzerine yazma yok.",
    limits:
      "Yerel ana makine ve projeye bağlı. Mesaj kanıtı: mevcut oturum, 32 bağlantı, 64 düzenleme/dosya, 128 KiB/dosya, 256 KiB önizleme; Tek kullanımlık incelemenin süresi 2 dakika içinde dolar. Düzenleyici geçmişi: 20 anlık görüntü veya 4 MiB/dosya.",
  },
  repositoryMemory: {
    initialSave: "İlk kaydetme",
    scopeLabel: "Bellek kapsamı",
    worktree: "Bu çalışma ağacı",
    repository: "Bu depo",
    off: "Kapalı",
    scopeHint:
      "Depo kapsamı, bu bilgisayardaki bağlantılı çalışma ağaçları arasında kararlı kararları paylaşır. Mevcut çalışma ağacı girişleri yerel kalır.",
    offHint:
      "Karar kaydetme ve geri çağırma kapalı. Kaydedilen girişler ve taslaklar korunur.",
    stableHint:
      "Bu depo için yalnızca kararlı kararları veya kuralları kaydedin. Sırları, taslakları veya transkriptleri saklamayın.",
    unavailable:
      "Depo belleği kullanılamıyor. Ana ödemeye erişimi kontrol edin veya Bu çalışma ağacını seçin.",
    sourceWorktree: "Kaynak çalışma ağacı",
    author: "Yazar temsilcisi",
    basedOnRevision: "Revizyona dayalı",
    repositoryRevision: "Depo okuma revizyonu",
    superseded:
      "Daha eski veya yerel olarak geçersiz kılınan kararlar kayıtlı kalır: {{total}}.",
  },
  clientErrors: {
    sendToAgent: "Temsilciye gönder",
    sending: "Gönderiliyor...",
    copyDetails: "Ayrıntıları kopyala",
    copied: "Hata ayrıntıları kopyalandı",
    sent: "Temsilciye gönderilen hata raporu",
    draftOpened: "Bir model seçin ve hata raporunu gönderin",
    unavailable: "Bu hatayı alacak geliştirici aracısı yok.",
    fallbackCopied:
      "Temsilci kullanılamıyor. Bunun yerine hata ayrıntıları kopyalandı.",
    recovery: {
      interruptedTitle: "Bağlantı kesildi",
      revokedTitle: "Bu uygulama artık sizinle paylaşılmıyor",
      expiredTitle: "Bu görüntüleme oturumunun süresi doldu",
      accessTitle: "Erişim mevcut değil",
      unsupportedTitle: "Bu cihaz uygulamayı desteklemiyor",
      unavailableTitle: "Uygulama kullanılamıyor",
      launchFailedTitle: "Uygulama başlatılamadı",
      unknownTitle: "Uygulama bağlantısı başarısız oldu",
      updateRequiredTitle:
        "Devam etmek için ana bilgisayarı ve uygulamayı güncelleyin",
      interruptedBody:
        "Bağlantınız kesildi. Devam etmek için yeniden bağlanın.",
      revokedBody:
        "Bu uygulama artık sizinle paylaşılmıyor. Uygulama sahibinden yeni bir davetiye isteyin.",
      expiredBody:
        "Bu görüntüleme oturumunun süresi doldu. Devam etmek için uygulama sahibinden yeni bir davetiye isteyin.",
      accessBody:
        "Erişim mevcut değil. Uygulama sahibinden yeni bir davetiye isteyin.",
      unsupportedBody:
        "Bu cihazdaki Amble bu uygulamayı gösteremiyor. Devam etmek için burayı Amble güncelleyin.",
      unavailableBody:
        "Uygulama şu anda kullanılamıyor. Bağlantıyı kontrol edip tekrar deneyin.",
      launchFailedBody:
        "Uygulama başlatılamadı. Ana bilgisayarı kontrol edip tekrar deneyin.",
      updateRequiredBody:
        "Bu cihazda ve ana bilgisayarda Amble güncellemesini yapıp tekrar deneyin.",
      unknownBody:
        "Uygulamayı açarken bir şeyler ters gitti. Bağlantıyı kontrol edip tekrar deneyin.",
      footerTitle: "Yalnızca uygulama erişimi",
      footerBody:
        "Yalnızca Amble içindeki paylaşılan uygulamaları kullanabilirsiniz.",
      reconnect: "Yeniden bağlanmayı deneyin",
      reconnecting: "Yeniden bağlanıyor…",
      backToApps: "Uygulamalarınıza geri dönün",
      useInvitation: "Davetiye kullanma",
    },
  },
  phoneAudit: {
    legal: {
      licenses: "Üçüncü taraf lisansları",
      scope:
        "Tanımlanan bileşenlere ilişkin bildirimler. Bu, paketlenmiş bağımlılıkların tam bir envanteri değildir.",
      loading: "Paketlenmiş bildirimler yükleniyor…",
      unavailable:
        "LEGAL_NOTICES_UNAVAILABLE: Paketlenmiş bildirimler okunamadı.",
      privacy: "Gizlilik politikası",
    },
  },
  installSteps: {
    title: "{{provider}} kurulumu",
    retry: "Kurulumu yeniden dene",
    copy: "Ayrıntıları kopyala",
    copied: "Kopyalandı",
    cancel: "Kurulumu iptal et",
    keptProgress: "Biten adımlar saklanır. Devam etmek için yeniden deneyin.",
    continues: "Amble bittiğinde kuruluma devam edecek.",
    found:
      "npm {{npm}}, {{path}}'de (Node.js {{node}}) bulundu. Zaten yüklü olduğundan Amble onu kullanıyor.",
    step: {
      computer: "Bu bilgisayar kontrol ediliyor",
      runtime: "Node.js ve npm kurulumu",
      provider: "{{provider}} Yükleniyor",
      verify: "Kurulumun kontrol edilmesi",
      connect: "{{provider}}'ı Amble'e bağlama",
      signin: "{{provider}}'da oturum açın",
      npm: "npm'un kurulu olup olmadığı kontrol ediliyor",
      consent: "Node.js ve npm yüklemeniz onaylandı",
    },
    state: {
      pending: "bekliyor",
      active: "Sürüyor",
      done: "Bitti",
      failed: "başarısız",
      cancelled: "İptal edildi",
      waiting: "Onayınıza ihtiyacı var",
      declined: "Yüklü değil",
    },
    detail: {
      computer: "Zaten kurulu olup olmadığı kontrol ediliyor.",
      runtime:
        "Amble, Node.js ve npm'un kendi kopyasını kullanır. Seninki değişmedi.",
      provider: "İndirip kuruyoruz. Bu bir dakika sürebilir.",
      verify: "Başladığından emin olmak.",
      connect: "Amble'ye ekleniyor.",
      signin: "Daha sonra oturum açacaksınız.",
      npm: "Bu bilgisayarda Node.js ve npm aranıyor.",
      consent: "Amble aşağıda cevabınızı bekliyor.",
    },
    npmResult: {
      missing: "Bu bilgisayarda bulunamadı.",
      tooOld: "Bu bilgisayardaki Node.js ({{version}}) çok eski.",
      unusable: "Bulundu, ancak Amble çalıştırılamadı.",
    },
    consent: {
      title: "{{provider}} için Node.js ve npm kurulsun mu?",
      missing: "Node.js ve npm bu bilgisayarda yüklü değil.",
      tooOld:
        "Bu bilgisayardaki Node.js ({{version}}), {{provider}}'nin ihtiyaç duyduğu {{minimum}}'den daha eski.",
      unusable: "Amble bu bilgisayarda Node.js'u çalıştıramadı.",
      what: "İzin ver, Amble'nin depolama alanına özel bir kopya yükler. Bu bilgisayarda başka hiçbir şey değişmiyor.",
      expires:
        "Yanıt vermezseniz hiçbir şey yüklenmez ve kurulum birkaç dakika sonra durur.",
      allow: "İzin Ver",
      deny: "Şimdi değil",
    },
    declined: {
      title: "Hiçbir şey yüklenmedi",
      body: "Node.js ve npm'i yüklememeyi seçtiniz, dolayısıyla {{provider}} kurulmadı. Kendiniz devam etmek için Node.js {{minimum}} veya daha yenisini yükleyin, ardından Kurulumu yeniden dene seçeneğini seçin.",
      expiredBody:
        "Cevap verilmedi, dolayısıyla hiçbir şey kurulmadı. Yeniden başlamak için Kurulumu yeniden dene'yi seçin.",
      commands:
        "Node.js'u kendiniz yüklemek için aşağıdakilerden birini çalıştırın:",
      copyCommands: "Komutları kopyala",
      linux: "Linux üzerinde paket yöneticinizi veya nodejs.org'u kullanın.",
    },
  },
  productHelp: {
    searchHelp: "Amble yardımını arayın",
    helpTopics: "Amble Kullanılıyor",
    title: "Yardım ve destek",
    faq: "Yardım / SSS",
    faqHint: "Hesaplar, erişim ve önizlemeler.",
    openFaq: "SSS'yi aç",
    closeFaq: "SSS'yi kapat",
    accountQuestion: "Bir Amble hesabına ihtiyacım var mı?",
    accountAnswer:
      "Yerel olarak çalışın ve Amble hesabı olmayan bilgisayarlara bağlanın. Bilgisayarın Ayarlar bölümünde AI ve Aracılar'da sağlayıcı oturum açma veya anahtarları ayarlayın.",
    viewerQuestion: "Yalnızca Uygulama görüntüleyicisi ne yapabilir?",
    viewerAnswer:
      "Sizinle paylaşılan uygulamaları kullanın. Proje düzenlemeleri veya sohbet için Tam Erişimi olan birinden geliştirme erişimi isteyin.",
    previewQuestion: "Önizleme veya Paylaşım uygulaması neden kullanılamıyor?",
    previewAnswer:
      "Bilgisayarı bağlayın ve önizleme kurulumunu izleyin veya yönlendirmeyi yeniden deneyin. Eksik erişim için uygulama sahibine sorun.",
    shareQuestion: "Paylaş Amble projemi paylaşıyor mu?",
    shareAnswer:
      "Web sitemizi paylaşıyor. Birini uygulamanızı denemeye davet etmek için projede Uygulamayı Paylaş'ı kullanın.",
    walkthrough: "İsteğe bağlı izlenecek yol",
    walkthroughHint:
      "Çalışma tarzınızı seçin, bir bilgisayar bağlayın ve kodlama aracılarını ayarlayın. İstediğiniz zaman kapatın.",
    walkthroughLoadFailed:
      "İzlenecek yol yüklenemedi. Kayıtlı bağlantılarınız değişmedi.",
    openGuide: "Kılavuzu aç",
    offer: "Bir özete mi ihtiyacınız var?",
    rate: "Değerlendir Amble",
    rateHint: "{{store}}'ı açar.",
    ratingOpened: "İstendi {{store}}. Oraya Amble puan verin.",
    ratingFailed:
      "{{store}} (LYRE_PRODUCT_RATE_FAILED) açılamadı. Mağaza müsait olduğunda tekrar deneyin.",
    developerNoteTitle: "Geliştiriciden bir not",
    developerNote:
      "Amble, hareket halindeyken web sitesi ve uygulama geliştirmeyi biraz daha kolaylaştırmak için çalışan bir geliştirici tarafından geliştirildi. Bir derecelendirme ve görmek istediğiniz iyileştirmeler hakkında yorumlarınızı memnuniyetle karşılarım.",
    sendComments: "Yorum gönder",
    feedbackFailed:
      "Discord (LYRE_PRODUCT_FEEDBACK_FAILED) açılamadı. Bağlantınızı kontrol edip tekrar deneyin.",
    share: "Paylaş Amble",
    shareHint: "Web sitemizi paylaşın veya bir mesaj ve bağlantıyı kopyalayın.",
    shareLink: "Bağlantıyı paylaş",
    copyLink: "Bağlantıyı Kopyala",
    copySearch: "Amble bağlantısını kopyala",
    shareMessage:
      "Yapay zeka aracılarıyla uygulamalar üzerinde çalışmak ve bunları cihazlarınızda önizlemek için Amble'yi deneyin.",
    copied: "Amble mesaj ve bağlantı kopyalandı.",
    copyFailed:
      "(LYRE_PRODUCT_COPY_FAILED) kopyalanamadı. Tekrar deneyin veya Paylaş'ı Amble kullanın.",
    sharingCancelled: "Paylaşım iptal edildi. Hiçbir şey kopyalanmadı.",
    sharingUnavailable:
      "Burada paylaşım yapılamıyor. Paylaş Amble bölümünde Bağlantıyı kopyala'yı seçin.",
    sharingOpened: "Paylaşım sayfası açıldı. Amble teslimatı onaylayamıyor.",
    sharingFailed:
      "Paylaşılamadı (LYRE_PRODUCT_SHARE_FAILED). Tekrar deneyin veya Paylaş'tan Bağlantıyı kopyala'yı seçin Amble.",
    overviewTitle: "Amble nasıl çalışır?",
    overviewText:
      "Bilgisayarınız uygulamayı çalıştırır. Değişiklik yapmak ve denemek için cihazlarınızı bağlayın.",
    connectTitle: "Bir bilgisayar bağlayın",
    connectDefault:
      "Projeler'de Bağlan'ı (Bilgisayar ekle) seçin. Yerel kullanım bir Amble hesabı gerektirmez.",
    selectedComputer: "Seçtiğiniz bilgisayar",
    connectDeveloper:
      "{{computer}} bağlı. Daha sonra Projeler'de bir proje seçin.",
    connectViewer:
      "{{computer}} bağlı. Ardından Projeler'de paylaşılan bir uygulama seçin.",
    connectOffline:
      "{{computer}} bağlı değil. Projelerde veya bilgisayarın bağlantı ayarlarında Connect'i kullanın.",
    projectTitle: "Projeler'de bir proje seçin",
    projectDeveloper:
      "Projeler'de bilgisayarınızı seçin ve erişiminiz olan bir projeyi açın veya Proje ekle'yi seçin.",
    projectViewer:
      "Projeler'de paylaşılan bir uygulamayı açın. Düzenlemeler için Tam Erişime sahip birinden proje erişimi isteyin.",
    projectOffline:
      "Proje düzenleme kullanılamıyor. Bilgisayarı bağlayın ve ardından Projeler'de bir proje seçin.",
    chatTitle: "Sohbette değişiklik isteyin",
    chatDeveloper:
      "Proje sohbetinde değişikliğinizi açıklayın. Bir temsilci ve model seçin, ardından gönderin. Aracıları bilgisayarın Ayarlar > Yapay Zeka ve Aracılar bölümünde ayarlayın.",
    chatViewer:
      "Yalnızca Uygulama erişiminde sohbet değişiklikleri yapılamaz. Tam Erişimi olan birinden değişiklik veya proje erişimi isteyin.",
    chatOffline: "Sohbette değişiklik istemeden önce bilgisayarı bağlayın.",
    previewTitle: "Uygulamayı önizlemede deneyin",
    previewDeveloper:
      "Uygulama'yı seçin / Bu uygulamayı deneyin ve ardından teklif edilirse Önizlemeyi başlat'ı seçin. Gerekirse kurulumu izleyin veya kılavuzu yeniden deneyin. Uygulamayı ve aracıyı ayrı ayrı durdurabilirsiniz.",
    previewViewer:
      "Projeler'de paylaşılan bir uygulamayı açın. Bu kullanılamıyorsa, Tam Erişimi olan birinden bunu başlatmasını veya erişiminizi geri yüklemesini isteyin.",
    previewOffline:
      "Önizleme kullanılamıyor. Bilgisayarı bağlayın, ardından uygulamayı Projeler'den açın.",
    shareAppTitle: "Uygulamanızı paylaşın",
    shareAppDeveloper:
      "Projede Uygulamayı paylaş'ı seçin, uygulamayı ve Yalnızca uygulama erişimini kontrol edin, ardından bir davetiye oluşturun. Bağlantısını veya QR kodunu gönderin. Alıcıların parayı kullanmak için beş dakikaları vardır; erişim daha sonra devam eder. Paylaşım kontrollerinde erişimi kaldırın. Mevcut değilse önizleme kurulumunu ve paylaşım iznini kontrol edin.",
    shareAppViewer:
      "Tam Erişimi olan birinden Paylaşım uygulaması daveti isteyin. Yalnızca uygulama erişimi davetiye oluşturamaz.",
    shareAppOffline:
      "Bilgisayarı bağlayın ve varsa projede Uygulamayı paylaş'ı seçin.",
    computerRowTitle: "Bilgisayarınız uygulamayı barındırıyor",
    computerRowDetail:
      "Proje dosyalarınız ve uygulamanız bağlı bilgisayarda kalır.",
    phoneRowTitle: "Telefonunuz sonucu dener",
    phoneRowDetail: "Onaylanmış bir uygulama önizlemesini açın ve kullanın.",
    aiRowTitle: "Yapay Zeka sizin seçiminiz",
    aiRowDetail:
      "Kodlama sağlayıcınızı seçin. İstemleri ve seçilen proje içeriğini alabilir.",
    pace: "Kendi hızınızda takip edin.",
    back: "Geri",
    closeGuide: "Kılavuzu kapat",
    guideSuffix: "İzlenecek yol",
    progress: "{{total}} Adımı {{step}}",
    progressAccessibility: "{{total}} Adımı {{step}}: {{label}}",
    finish: "İzlenecek yolu bitir",
    next: "Sonraki adım",
    exitTitle: "Amble çıkılsın mı?",
    exitMessage: "Amble yeniden açtığınızda işinize dönebilirsiniz.",
    exit: "Çıkış",
  },
  workspaceNotifications: {
    title: "Bildirimler",
    muted: "Sessiz",
    loading: "Bildirim tercihleri ​​yükleniyor...",
    scope:
      "Bu cihazdaki bu çalışma alanı. Etkinlik Amble içinde görünür durumda kalır.",
    off: "Bildirimler kapalı.",
    until: "{{time}} tarihine kadar sessize alındı",
    offline:
      "Anlık bildirim değişikliklerini uygulamak için bu bilgisayarı yeniden bağlayın. Kaydedilen seçiminiz zaten yerel uyarılar için geçerli.",
    olderHost:
      "Anlık bildirimleri çalışma alanına göre sessize almak için bu bilgisayardaki Amble güncellemesini yapın. Kaydedilen seçiminiz yalnızca yerel uyarılar için geçerlidir.",
    globalOff:
      "Ayarlar'da tüm etkinlik uyarıları kapalı. Bu çalışma alanının sürdürülmesi bu ayarı korur.",
    resume: "Bildirimleri devam ettir",
    turnOff: "Bildirimleri kapat",
    duration15: "15 dakika boyunca sessize alın",
    duration60: "1 saat boyunca sessize alın",
    duration120: "2 saat boyunca sessize alın",
    duration480: "8 saat boyunca sessize alın",
    duration1440: "1 gün süreyle sessize alın",
  },
  projectContext: {
    compatibility: {
      title: "Proje uyumluluğu",
      scope: "Bu çalışma alanında {{project}} öğesini kontrol eder.",
      explanation:
        "Başka bir temsilciyle devam etmeden önce mevcut talimatlara, kurallara, becerilere ve konfigürasyona bakın.",
      scan: "Proje uyumluluğunu kontrol edin",
      scanning: "Proje dosyaları kontrol ediliyor…",
      refresh: "Yeniden denetle",
      unavailable:
        "Proje dosyalarını kontrol etmek için bu bilgisayara bağlanın.",
      missingWorkspace:
        "Proje dosyalarını kontrol etmek için bir çalışma alanı seçin.",
      selectedProvider: "Seçilen temsilci yazılımı",
      providerUnknown: "Sağlayıcı bildirilmedi",
      providerReady: "Yeni oturumlara hazırız",
      providerNotInstalled: "Bu bilgisayarda yüklü değil",
      providerDisabled: "Bu bilgisayarda devre dışı",
      providerUnavailable: "Şu anda kullanılamıyor",
      providerUnreported: "Hazırlık durumu bildirilmedi",
      toolsSupported:
        "Desteklenen harici araçlar; bağlantı ve yükleme burada raporlanmaz.",
      toolsUnsupported:
        "Bu sağlayıcı harici MCP araç desteği olmadığını bildiriyor.",
      toolsUnknown: "Harici araç desteği bildirilmedi.",
      model: "Oturum modeli: {{model}}",
      mode: "Oturum modu: {{mode}}",
      version: "Yüklü sürüm bildirilmedi.",
      filesTitle: "Bu çalışma alanında bulundu",
      found: "Bulundu · Çalışma alanı kapsamı",
      instructions: "Talimatlar",
      rules: "Tüzük",
      skills: "Yetenek",
      commands: "Komut",
      agents: "Aracı tanımı",
      configuration: "Yapılandırma",
      shared: "Paylaşılan temsilci dosyaları",
      claude: "Claude dosya",
      codex: "Codex dosya",
      opencode: "OpenCode dosyalar",
      rowDetail: "{{kind}} · {{origin}} · {{scope}}",
      workspace: "Çalışma Alanı",
      open: "Dosyayı aç",
      openNamed: "{{path}}'ı aç",
      empty:
        "İşaretlenen konumlarda desteklenen yapılandırma dosyası bulunamadı.",
      notChecked:
        "İşaretlenmemiş: {{path}}. Erişim reddedildi veya dizin kullanılamıyor. (COMPATIBILITY_DIRECTORY_UNAVAILABLE)",
      incomplete:
        "Bu kontrol limitine ulaştı. Başka dosyalar da mevcut olabilir; Daha fazlasını incelemek için Dosyalar'ı kullanın.",
      stale:
        "Önceki kontrol. Yeniden bağlandıktan veya bu çalışma alanına döndükten sonra tekrar kontrol edin.",
      loaded: "Çalışma zamanı yüklemesi bildirilmedi",
      loadedHint:
        "Bir dosyanın bulunması, bu oturumun dosyayı yüklediğini doğrulamaz. Sağlayıcı sürümleri, talimat içe aktarmaları, hariç tutmalar ve hesap ayarları, kullanılanları değiştirebilir.",
      boundary:
        "Yalnızca bu çalışma alanındaki ve bilinen aracı klasörlerindeki dosya adlarını kontrol eder. Kullanıcı, bilgisayar ve ana klasör ayarları incelenmez. Hiçbir şey kopyalanmaz, etkinleştirilmez veya çalıştırılmaz.",
      tools: "Araçları yönet",
      software: "Temsilci yazılımı",
    },
    title: "Proje bağlamı",
    references: "Referanslar",
    connections: "Bağlantılar",
    compatibilityTab: "Uyumluluk",
    applied: "Konuşma taslağınıza referanslar eklendi.",
    applyFailed:
      "Referans eklenemedi. Kaydedilen referanslarınız kullanılabilir durumda kalır.",
    close: "Kapat",
    tabHelp: {
      references:
        "Tasarım notlarını, bağlantıları ve proje dosyası referanslarını bu cihaza kaydedin, ardından isteğe ne ekleyeceğinizi seçin.",
      connections:
        "Bu bilgisayar için harici araçları yapılandırın. Tam listeyi Ayarlar > Yapay Zeka ve aracılar > Araçlar bölümünden yönetin.",
      compatibility:
        "Başka bir aracıyı kullanmadan önce aracı talimatları, kuralları ve yapılandırması için bu çalışma alanını kontrol edin. Bulunan dosyalar yüklendiklerini kanıtlamaz.",
      memory:
        "Bir proje özetini ve gözden geçirilen kararları kaydedin, ardından isteğe ne ekleyeceğinizi seçin.",
      knowledge:
        "Proje belgelerini seçin, metinlerini arayın ve alıntı yapılan pasajları bir talebe ekleyin.",
      semantic:
        "Dizine alınmış proje kaynağını anlama veya tam metne göre arayın. Yerel yerleştirme kurulumu ve açık indeksleme gereklidir.",
      inspect:
        "Seçilen konuşmanın rapor edilen bağlamını ve çalışma zamanı ayrıntılarını inceleyin. Ayrıca bağlam ölçerden de ulaşılabilir.",
      automation:
        "Düzenlenebilir istek tarifleri ve kaydedilmiş inceleme ön ayarları hazırlayın. Bir isteğe bir tane eklemek onu çalıştırmaz.",
    },
  },
  designContext: {
    applying: "Taslağınıza referanslar ekleniyor…",
    title: "Tasarım referansları",
    scope: "Bu cihaza {{project}} süreyle kaydedildi",
    loading: "Referanslar yükleniyor…",
    loadFailed:
      "Kaydedilen referanslar okunamadı. Değiştirmeden tekrar deneyin.",
    saveFailed:
      "Referanslar kaydedilemedi. Düzenlemeleriniz burada kalır; Kaydet'i tekrar deneyin.",
    retry: "Yeniden Dene",
    emptyTitle: "Henüz referans yok",
    empty:
      "Onaylanmış tasarım notlarını, bağlantıları ve proje varlıklarını bir arada tutun. İsteklerinizde yeniden kullanmak üzere bir referans ekleyin.",
    selectionHint:
      "Bir sonraki isteğinize eklemek için kayıtlı referansları seçin.",
    useAction: "İsteğe ekle",
    name: "Ad",
    fileHint:
      "design/logo.png gibi projeye bağlı bir yol kullanın. Temsilciniz dosyayı okuduğunda dosya kullanılabilirliği ve erişim kontrol edilir.",
    approvalHint:
      "Kaydetmeden önce bu içeriği inceleyin. Kaydedilen referanslar yalnızca siz onları seçtiğinizde eklenir; temsilci talimatlarını değiştirmezler.",
    approve: "Bu referansı onayla",
    approved: "Referans onaylandı",
    select: "{{title}}'ı seçin",
    deselect: "{{title}} seçimini kaldır",
    selected: "Seçildi",
    selectAction: "Seçme",
    edit: "Düzenle",
    remove: "Kaldır",
    removeTitle: "Tasarım referansı kaldırılsın mı?",
    removeBody:
      "Bu, kaydedilen referansı bu cihazdan kaldırır. Proje dosyaları ve mevcut konuşma taslakları saklanır.",
    save: "Referansı kaydet",
    cancel: "Vazgeç",
    use_one: "İsteğe {{count}} referans ekle",
    use_other: "İsteğe {{count}} referans ekle",
    add: {
      note: "Not Ekle",
      link: "Bağlantı ekle",
      file: "Proje varlığı ekle",
    },
    kinds: {
      note: "Tasarım notu",
      link: "Referans bağlantısı",
      file: "Proje dosyası veya varlığı",
    },
    values: {
      note: "Tasarım notları",
      link: "HTTPS referans bağlantısı",
      file: "Bu projedeki yol",
    },
    errors: {
      titleRequired: "Bir ad girin.",
      valueRequired: "Referans içeriğini girin.",
      invalidLink:
        "Gömülü kullanıcı adı veya şifre olmadan bir HTTPS bağlantısı girin.",
      invalidPath:
        "Üst klasör bölümleri olmadan göreceli bir proje yolu girin.",
      tooLong: "Bu referansı kısaltın.",
      approvalRequired: "Kaydetmeden önce bu referansı inceleyin ve onaylayın.",
      limitReached:
        "Proje başına 40'a kadar referans tutun. Mevcut olanı düzenleyin veya kaldırın.",
    },
  },
  activity: {
    sectionNeedsInput: "Girişinize ihtiyacı var",
    clearNotifications: "Bildirimleri temizle",
    clearNotificationsFailed: "Bildirimler temizlenemedi. Tekrar deneyin.",
    sectionReady: "İncelemeye hazır",
    title: "Etkinlik",
    subtitle: "Seçtiğiniz bilgisayarlarda",
    headline: {
      needs_one: "{{count}}'un sana ihtiyacı var",
      needs_other: "{{count}} sana ihtiyacım var",
      clear: "Şu anda hiçbir şeyin sana ihtiyacı yok",
      review_one: "{{count}} incelemeye hazır",
      review_other: "{{count}} incelemeye hazır",
      working_one: "{{count}} çalışıyor",
      working_other: "{{count}} çalışıyor",
      scope: "seçtiğiniz bilgisayarlarda",
    },
    sectionWorking: "Çalışıyor",
    loading: "Bilgisayarlarınız kontrol ediliyor…",
    offline:
      "Seçtiğiniz bilgisayar çevrimdışı. En son gördüğünüz şey gösteriliyor.",
    noHosts: "Etkinliği görmek için bir bilgisayar bağlayın.",
    stale: "Bu bilgisayar çevrimdışı. Bilinen son etkinlik gösteriliyor.",
    pending_one: "{{count}} istek bekleniyor",
    pending_other: "{{count}} istek bekleniyor",
    tasks: "{{completed}}/{{total}} görevler",
    liveWire: {
      title: "Canlı Tel",
      cacheNotice:
        "Mevcut atamalar ve görevlerin yanı sıra bu cihazda önbelleğe alınan koordinasyon etkinlikleri. Tüm geçmişi için bir görüşme açın.",
      empty:
        "Bu kapsamda herhangi bir koordinasyon etkinliği veya atanmış görev bulunmamaktadır.",
      open: "Konuşmayı aç: {{title}}",
      kind: {
        task: "Görev",
        message: "Temsilci mesajı",
        handoff: "Dokunma",
        assignment: "Atama",
      },
      status: {
        in_progress: "Sürüyor",
        pending: "Askıda olması",
        completed: "Tamamlandı",
        running: "Çalışıyor",
        idle: "Boşta",
        initializing: "Başlatılıyor",
        error: "başarısız",
        failed: "başarısız",
        canceled: "İptal edildi",
        closed: "Kapalı",
        executing: "Sürüyor",
      },
    },
    filter: {
      workspace: "Çalışma alanı: {{name}}",
      allWorkspaces: "Tüm çalışma alanları",
      selectedWorkspace: "Seçilen çalışma alanı",
      project: "Proje",
      allComputers: "Tüm bilgisayarlar",
      noMatch: "Eşleşen etkinlik yok",
      noMatchScope: "{{project}}'de {{computer}} üzerinde etkinlik yok",
      showAllComputers: "Tüm bilgisayarları göster",
      noMatchBody:
        "Burada bu bilgisayar veya proje için hiçbir şey yok. Tüm etkinlikleri görmek için filtreleri temizleyin.",
      allProjects: "Tüm projeler",
      clear: "Filtreleri temizle",
      overview: "Genel Bakış",
      needsAttention: "İlgilenmeniz gerekiyor",
      working: "Çalışıyor",
    },
    state: {
      needsInput: "Girişinize ihtiyacı var",
      failed: "başarısız",
      ready: "Hazır",
      running: "Çalışıyor",
    },
    action: {
      respond: "Yanıtlamak",
      review: "İnceleme",
      open: "Aç",
    },
    upcoming: {
      title: "Yaklaşan",
      manage: "Programları yönet",
      empty: "Yaklaşan program yok",
    },
    empty: {
      title: "Hepiniz yakalandınız",
      overview:
        "Hiçbir şeyin ilgiye ihtiyacı yok ve hiçbir şey çalışmıyor. Etkinlik listesi açıktır.",
      needsAttention: "Şu anda hiçbir şeyin sizin girdinize ihtiyacı yok.",
      working: "Şu anda hiçbir temsilci çalışmıyor.",
    },
  },
  modelDiscovery: {
    title: "Bu ağdaki sunucuları bulun",
    description:
      "Zaten çalıştırdığınız model sunucuları bulmak için bu bilgisayarda ve yerel ağında arama yapın. Hiçbir şey otomatik olarak kaydedilmez.",
    search: "Bu ağı arayın",
    searchingAction: "Arama…",
    scanAgain: "Tekrar tarayın",
    searching: "Bu ağ aranıyor...",
    searchingHint: "Ollama, LM Studio ve diğer yerel model sunucular aranıyor.",
    resultsTitle: "{{count}} sunucu bulundu",
    modelCount: "{{count}} modeller",
    scannedHosts: "{{count}} adresi kontrol edildi",
    emptyTitle: "Hiçbir model sunucu bulunamadı",
    emptyDescription:
      "Model sunucunuzun çalıştığından ve bu cihazın aynı ağda olduğundan emin olun.",
    errorTitle: "Bu ağda arama yapamadık",
    errorDescription: "Ana bilgisayara yeniden bağlanın ve tekrar deneyin.",
    localScanFailed:
      "Yerel model yenileme başarısız oldu. Ağ sonuçları hâlâ mevcut.",
    timeoutTitle: "Arama çalışmaları erken durduruldu",
    timeoutDescription:
      "Bazı ev sahipleri zamanında yanıt vermedi. Tekrar deneyin.",
    truncated: "Listeyi sınırlı tutmak için bazı sonuçlar gizlendi.",
    use: "Bağlamak",
    useAccessibility: "{{address}}'a bağlan",
    location: {
      computer: "Bu bilgisayar",
      network: "ağda",
    },
    source: {
      loopback: "bu bilgisayar",
      lan: "ağ taraması",
      "local-hostname": "yerel ad",
      mdns: "mDNS",
    },
    status: {
      reachable: "Ulaşılabilir",
      "authentication-required": "Oturum açmanız gerekiyor",
      "discovery-unavailable": "Katalog yok",
    },
  },
  sessionLinks: {
    visibleMessages: "Seçilen görünür mesajlar",
    browserLink: "Tarayıcı bağlantısı",
    chooseHint:
      "Bir tarayıcı bağlantısı oluşturmadan önce seçilen görünür mesajları önizleyin. Önizleme sırasında hiçbir şey yüklenmez.",
    accessTitle: "Bağlantı erişimi",
    accessEffect:
      "Bağlantıya sahip olan herkes, süresi dolana veya siz iptal edene kadar bu seçilen anlık görüntüyü okuyabilir ve kopyalayabilir. Amble hesabınızda saklanır ve bu bilgisayar çevrimdışı olduğunda kullanılabilir durumda kalır. Bağlantıyı oluşturmadan önce diğer hassas bilgileri inceleyin.",
    excluded:
      "Yalnızca seçilen görünür mesajlar paylaşılır. Araçlar, muhakeme, dosyalar, resimler ve bilgisayar erişimi hariçtir.",
    oneHour: "1 saat",
    oneDay: "1 gün",
    sevenDays: "7 gün",
    expires: "Süresi doluyor {{time}}",
    open: "Bağlantıyı aç",
    manage: "Bağlantılarınızı yönetin",
    refresh: "Bağlantıları yenile",
    notLoaded: "Bağlantılar yüklenmedi.",
    empty: "Aktif bağlantı yok.",
    revoke: "Bağlantıyı iptal et",
    viewerTitle: "Paylaşılan görüşme",
    viewerScope:
      "Salt okunur seçili anlık görüntü. Hiçbir bilgisayara veya projeye erişim izni verilmez.",
    loading: "Görüşme yükleniyor…",
    unavailable:
      "Bu bağlantı geçersiz, süresi dolmuş, iptal edilmiş veya kullanılamıyor. Gönderenden yeni bir bağlantı isteyin veya bağlantıyı kontrol etmek için sayfayı yenileyin.",
    refreshViewer: "Konuşmayı yenile",
    partial:
      "Bu kısmi bir konuşma. Yalnızca gönderen tarafından seçilen mesajlar dahil edilir.",
    user: "Kullanıcı",
    assistant: "Asistan",
    copy: "Bağlantıyı Kopyala",
    create: "Bağlantı oluştur",
    copied: "Bağlantı kopyalandı.",
    selectedPreview: "Seçilen anlık görüntü",
  },
  taskConnections: {
    title: "Çalışmanızı bağlayın",
    scope:
      "{{computer}}'daki yeni temsilciler için araçlar. Çalışan temsilciler mevcut araçlarını korur.",
    allTools: "Tüm araçlar",
    configured:
      "Bu bilgisayarda yapılandırılmış. Bir aracı bağlandığında kimlik doğrulama ve kullanılabilirlik kontrol edilir.",
    review: "Kurulumu inceleyin",
    setUp: "Salt okunur olarak ayarlama",
    useConnections: "Bağlantıları Kullan",
    eligibility: "Uygunluğu kontrol edin",
    guide: "Kurulum kılavuzu",
    states: {
      loading: "Bu bilgisayarın araçları yükleniyor…",
      offline: "Kaydedilen araçları görmek için bu bilgisayarı bağlayın.",
      olderHost: "Araçları yönetmek için bu bilgisayarı güncelleyin.",
      denied: "Araçları yönetmek, bilgisayar ayarlarına erişim gerektirir.",
      error: "Araçlar yüklenemedi. Yeniden denemek için Tüm araçlar'ı açın.",
    },
    descriptions: {
      github: "Depolar, sorunlar, çekme istekleri ve kontroller.",
      linear: "Sorun ve proje bağlamı.",
      figma: "Onaylanmış Figma dosyalardan içerik tasarlayın.",
    },
    requirements: {
      github:
        "GitHub belirteci veya sağlayıcı tarafından desteklenen bir OAuth akışı gerektirir.",
      linear:
        "Linear API anahtarı veya sağlayıcı tarafından desteklenen bir OAuth akışı gerektirir.",
      figma:
        "Figma, katalog onaylı bir MCP istemci, uygun hesap erişimi ve kimlik doğrulama gerektirir. Amble istemcinin uygunluğu doğrulanmadı.",
    },
  },
  botsComputerPane: {
    title: "Bilgisayar",
    close: "Bilgisayar görünümünü kapat",
    tabs: {
      screen: "Ekran",
      terminal: "Terminal",
    },
    noBrowser: "Bu Bot'un henüz açık bir tarayıcısı yok.",
    chip: "Bot: {{name}}",
    reconnecting: "Yeniden bağlanılıyor",
    status: {
      noChat: "Henüz sohbet yok",
      offline: "Bilgisayar çevrimdışı",
      unsupported: "Canlı ekran kullanılamıyor",
      loading: "Ekran yükleniyor…",
      denied: "Ekran erişimi reddedildi",
      noGrant: "Tarayıcı erişimi kapalı",
      failed: "Ekran yüklenmedi",
      botHasControl: "Bot kontrole sahiptir.",
      help: "Bot'un sana ihtiyacı var.",
      transitioning: "Geçerli eylem tamamlanıyor…",
      handingBack: "Geri vermek…",
      youHaveControl: "Kontrol sende.",
      otherHasControl: "Başka bir cihazın kontrolü var.",
      recovery: "Bot devam etmeden önce sayfayı kontrol edin.",
      interrupted: "Kontrol sona erdi.",
    },
    detail: {
      noChat: "Bu Bot ile sohbet başlatın ve ekranı burada görünecektir.",
      offline:
        "{{name}} çevrimdışı. Yeniden bağlandığında Bot ekranı geri döner.",
      unsupported:
        "Bu bilgisayar canlı ekran sunmuyor. İzlemek ve kontrolü ele almak için Amble'yi güncelleyin.",
      unsupportedLocal:
        "Bu bilgisayar henüz tarayıcısını bildirmedi. Canlı ekranı geri getirmek için Amble öğesini kapatıp yeniden açın. Burada hala Bot'un tarayıcı sekmesini kullanabilirsiniz.",
      denied:
        "Yalnızca bu bilgisayarın sahibi Bot'un ekranını izleyebilir veya kontrol edebilir.",
      noGrant:
        "Bot'un bu bilgisayarda tarayıcı erişimi yok. Bot'un bilgisayar ayarlarından buna izin verin.",
      failed:
        "Hiçbir şey değişmedi. Bilgisayarın bağlantısını kontrol edip tekrar deneyin.",
      screenshots:
        "Ekran görüntülerini görüntülüyorsunuz. Kontrolü ele geçirmek, tarayıcı sekmesinde çalışırken Bot'u duraklatır.",
      helpDefault:
        "Yardım etmek için kontrolü elinize alın ve ardından geri verin.",
      youPaused: "Siz geri verene kadar Bot duraklatılır.",
      youTab:
        "Tarayıcı sekmesinde çalışın ve ardından geri verin. Bot duraklatıldı.",
      otherPaused:
        "Bot duraklatıldı. Herhangi bir sahip kontrolü geri verebilir.",
      recovery:
        "Bir kişi sayfayı kullandı, dolayısıyla Bot sayfanın güvenli durumda olduğunu onaylamanızı istiyor.",
      interrupted: "Bot'un isteği sen kontrolü ele almadan sona erdi.",
    },
    action: {
      take: "Kontrolü ele alın",
      release: "Elini geri ver",
      check: "Sayfayı kontrol ettim",
      retry: "Yeniden Dene",
      settings: "Bot bilgisayar ayarlarını aç",
    },
    activity: {
      title: "Etkinlik",
      empty:
        "Henüz hiçbir şey yok. Bot komutunu çalıştırır ve okuduğu dosyalar burada görünür.",
      emptyNoChat:
        "Henüz hiçbir şey yok. Bir sohbet başlattığınızda Bot'un eylemleri burada görünür.",
      showAll: "Tümünü göster {{count}}",
      showFewer: "Daha az göster",
      exit: "{{code}}'dan çık",
      state: {
        running: "Çalışıyor",
        done: "Bitti",
        failed: "başarısız",
        stopped: "Durduruldu",
      },
      label: {
        openPage: "Sayfayı aç",
        readPage: "Sayfayı oku",
        screenshot: "Ekran görüntüsü al",
        click: "Sayfaya tıklayın",
        type: "Sayfayı yazın",
        scroll: "Sayfayı kaydır",
        otherBrowser: "Tarayıcıyı kullan",
        askHelp: "Yardımınızı isteyin",
        command: "Komutu çalıştır",
        file: "Dosyayı oku",
      },
    },
    terminal: {
      status: {
        loading: "Terminal yükleniyor…",
        none: "Henüz terminal yok",
        listFailed: "Terminal yüklenmedi",
        checking: "Kontrolün kimin elinde olduğu kontrol ediliyor…",
        controlFailed: "Denetim kimin elindeyse yüklenmedi",
        noControl: "Kontrolü ele almak mümkün değil",
        denied: "Terminal erişimi reddedildi",
        recovery: "Bot devam etmeden önce terminali kontrol edin.",
      },
      detail: {
        noChat:
          "Bu Bot ile bir sohbet başlattığınızda terminali burada görünür.",
        offline:
          "{{name}} çevrimdışı. Bot’in terminali yeniden bağlandığında geri döner.",
        none: "Bot bir terminal açmadı. Çalıştırdığı komutlar hala Etkinlik altında görünüyor.",
        noControl:
          "Bu bilgisayar kontrol sunmuyor. Terminali izleyebilirsiniz; Kontrolü ele geçirmek için Amble'yi güncelleyin.",
        noGrant:
          "Kontrolün alınması için Bot'un kapalı olan tarayıcı erişimi gerekiyor. Bot'un bilgisayar ayarlarından buna izin verin.",
        denied:
          "Yalnızca bu bilgisayarın sahibi Bot terminalini izleyebilir veya kontrol edebilir.",
        botHas:
          "Sen izliyorsun. Yazmak için kontrolü elinize alın; Bot siz geri verene kadar bekler.",
        youHave:
          "Terminale tıklayın ve yazın. Siz geri verene kadar Bot yazı yazamaz veya tarayıcısını kullanamaz.",
        recovery:
          "Bir kişi bilgisayarı kullandı, bu nedenle Bot terminalin güvenli durumda olduğunu doğrulamanızı istiyor.",
      },
      action: {
        check: "Terminali kontrol ettim",
      },
      label: "Bot’un terminali",
    },
    liveBrowser: {
      keys: "Sayfa tuşları",
      backspace: "Geri tuşu",
      enter: "Girmek",
      tab: "Sekme",
      escape: "Kaçmak",
      arrowLeft: "Sol ok",
      arrowUp: "Yukarı ok",
      arrowRight: "Sağ ok",
      arrowDown: "Aşağı ok",
    },
    desktopStop: {
      stop: "Masaüstünü durdur",
      stopping: "Durduruluyor...",
      failed: "Bulut masaüstü durdurulamadı.",
      stopped: "Bulut masaüstü durduruldu.",
    },
    desktop: {
      title: "Bulut masaüstü",
      preview: "Canlı masaüstü önizlemesi",
      open: "Masaüstünü aç",
      unsupported:
        "Bu bilgisayar henüz Bots'ye bir bulut masaüstü sağlayamıyor. Amble'i güncelleyin.",
      offline:
        "Bilgisayar çevrimdışı. Bot'un masaüstünü başlatmak veya görüntülemek için yeniden bağlanın.",
      starting: "Bot bulut masaüstü başlatılıyor…",
      unreachable:
        "Bot'un bulut masaüstüne ulaşılamadı. Amble kontrol etmeye devam ediyor.",
      running: "Bot’un bulut masaüstü çalışıyor.",
      notRunning: "Bulut masaüstü henüz çalışmıyor.",
      reason: {
        NO_ENTITLEMENT:
          "Planınız Amble Cloud bilgisayarı içermiyor. Bot bu bilgisayarda çalışmaya devam ediyor.",
        WEB_ACCESS_OFF:
          "Bot cihazına bir bulut masaüstü kazandırmak için bu bilgisayarda Web Erişimini açın. Bot burada çalışmaya devam ediyor.",
        NO_CAPACITY:
          "Şu anda bulut kapasitesi mevcut değil. Bot bu bilgisayarda çalışmaya devam ediyor.",
        NO_RUNTIME:
          "Henüz bulut masaüstü çalışma zamanı mevcut değil. Bot bu bilgisayarda çalışmaya devam ediyor.",
        REVOKED:
          "Bulut erişimi iptal edildi, dolayısıyla masaüstü durduruldu. Bot burada çalışmaya devam ediyor.",
        BACKEND_ERROR:
          "Bulut masaüstü başlatılamadı. Tekrar deneyin; Bot burada çalışmaya devam ediyor.",
      },
    },
    settings: {
      selectBot: "Önce bir Bot seçin.",
      runningOn: "{{name}} üzerinde çalışıyor",
      startChat: "Bilgisayarını seçmek için bu Bot ile sohbet başlatın",
      useThisMac: "Bunun yerine bu Mac'i kullanın",
      useThisMacNote: "Uzak Masaüstü'nü açar ve önce erişim ister.",
      staleBinding:
        "Kaydedilen çalışma alanı başka bir bilgisayarda. Buradan birini seçin.",
      connected: "Bilgisayar bağlı",
      unavailable:
        "Seçilen bilgisayar kullanılamıyor. Kaydedilen seçimi korunur.",
      refresh: "Kaynakları ve çalışma alanlarını yenileyin",
      workspace: "Çalışma alanı: {{name}}",
      workspaceAuto: "Bu Bot'un sohbetinden otomatik olarak seçildi",
      browser: "Tarayıcı: {{name}}",
      sourceMissing:
        "Kayıtlı tarayıcı kullanılamıyor. Tekrar kontrol etmek için yenileyin.",
      chromiumDesktop: "Bots, Amble'nin yerleşik tarayıcısını kullanır.",
      chromiumOther:
        "Bots bu bilgisayarda Amble masaüstü uygulamasına ihtiyaç duyuyor.",
      hostBrowser: "Bu tarayıcı bilgisayarda çalışır.",
      openBrowser: "Bu cihazda Amble tarayıcıyı aç",
      filesTitle: "Dosyalar ve terminaller",
      chooseWorkspace: "Önce bir çalışma alanı seçin.",
      openFiles: "Seçilen çalışma alanı dosyalarını aç",
      listTerminals: "Seçilen çalışma alanı terminallerini listele",
      noTerminals: "Açık terminal yok.",
      history: "Konuşma geçmişini aç",
      savedComputerUnavailable: "Kayıtlı bilgisayar kullanılamıyor",
      savedWorkspace: "Kaydedilen çalışma alanı — doğrulamak için yenileyin",
      noWorkspace: "Çalışma alanı seçilmedi",
      savedSource: "Kaydedilen kaynak — doğrulamak için yenileyin",
      noSource: "Kaynak seçilmedi",
      saveRequired:
        "Bots değişiklikleriniz henüz kaydedilemediğinden bilgisayar araçları açılamıyor. Birazdan tekrar deneyin.",
      actionFailed:
        "Bilgisayar işlemi tamamlanamadı. Yeniden denemeden önce seçilen bilgisayarı ve kaynağı yenileyin. {{code}}",
      grantsUnsupported:
        "Bu bilgisayar Bot tarayıcı yetkilerini desteklemiyor. Tarayıcı otomasyonunu kullanmak için güncelleyin.",
    },
  },
  computerUseBots: {
    title: "Bots bu bilgisayarda",
    hint: "Bağlı hesaplara sahip Bots, siz onları açmadığınız sürece bu bilgisayarın bilgisayar kullanım araçlarını kullanamaz. Diğer Bots yukarıdaki anahtarı takip eder. Açılan Bot yalnızca izin verilen uygulamaları kullanabilir; Amble'in kendisi ve onay kartları her zaman reddedilir.",
    computerOff:
      "Bilgisayar kullanımı kapalı olduğundan bu anahtarların henüz bir etkisi yoktur.",
    empty: "Bu bilgisayarda bağlı hesap olan Bot yok.",
    loading: "Bots yükleniyor...",
    failed:
      "Bots yüklenemedi. Bu bilgisayarda Amble dosyasını yeniden deneyin veya güncelleyin.",
    saveFailed: "Kaydedilemedi. Anahtarlar neyin kaydedildiğini gösterir.",
    retry: "Yeniden Dene",
    unnamed: "İsimsiz Bot {{id}}",
    confirmTitle: "{{name}} bu bilgisayarı kullansın mı?",
    confirmMessage:
      "Bu Bot, bağlı hesaplarındaki içeriği okur ve yalnızca izin verilen uygulamalarda sizin adınıza tıklayıp yazabilir. Amble'nin kendisi ve onay istemleri asla kontrol edilemez ve Bot'un kapatılması, halihazırda açık olan bir isteği geri çeker. İzin verilen bir tarayıcı herhangi bir siteye erişebilir. Henüz Devralma butonu yok. Kapatılması, daha sonraki bilgisayar kullanım çağrılarının reddedilmesini sağlar; zaten çalışan biri bitiyor.",
    confirmAction: "Açma",
  },
  botsApprovalCard: {
    eyebrow: "Onay talebi",
    title: "Bot, {{server}} üzerinde {{tool}} kullanmak istiyor",
    expires: "Süresi doluyor {{time}}",
    details: "Kesin ayrıntılar",
    kind: {
      pay: "Para öder veya taşır",
      delete: "Bir şeyi siler",
      send: "Başkalarına gönderir",
      share: "Diğer kişilerle paylaşımlar",
      post: "Gönderiler veya yayınlar",
      credential_change: "Oturum açma veya güvenlik ayarını değiştirir",
    },
    answer: {
      once: "Bir kez izin ver",
      conversation: "Bu konuşmaya izin ver",
      conversationHint:
        "Bot bunu şimdi yapıyor ve aynı eylemi bu konuşmada sormadan tekrar yapıyor.",
      always: "Buraya her zaman izin ver",
      alwaysHint:
        "Bot bunu şimdi yapıyor ve bundan sonra aynı eylemi sormadan yapıyor. Bunu durdurmak için bu aracı Bots ayarlarında değiştirin.",
      deny: "Reddetmek",
      more: "Daha fazla seçenek",
    },
    state: {
      checking: "Bu isteği kontrol ediyorum",
      offline:
        "Bilgisayar çevrimdışı olduğundan bu isteğe burada yanıt verilemez. Bots ayarlarında sizi bekliyor.",
      failed: "Bu istek gösterilemedi ({{code}}).",
      allowedOnce: "Bir kez izin verildi",
      allowedConversation: "Bu görüşmeye izin verildi",
      allowedAlways: "Her zaman izin verilir",
      denied: "Reddedildi",
      expired: "Bu isteğin süresi yanıtlanmadan sona erdi.",
      settled: "Bu isteğinize artık yanıt beklenmiyor.",
      done: "Koştu.",
      unknown:
        "Başladı, ancak Amble bitip bitmediğini söyleyemiyor. Bir daha çalıştırılmadı.",
      notDone: "Uygulama bir hata bildirdi.",
    },
    askAgain: "Temsilciye tekrar sorun",
    askedAgain: "Temsilciye sordu",
  },
  botsHandoffCard: {
    eyebrow: "Kimlik bilgisi değişikliği",
    title: "Bot, {{host}} üzerinde oturum açmayı değiştiremez",
    titleNoHost: "Bot bu web sitesindeki oturum açma işlemini değiştiremez",
    body: "Bunu tarayıcıda kendin yap, sonra da Bot'a ne olduğunu anlat. Bot asla şifre veya güvenlik kodu yazmaz.",
    did: "kendim yaptım",
    decline: "yapma",
    sent: "Bot'a söyledim",
    failed: "Bot söylenemedi ({{code}}). Sohbetten tekrar deneyin.",
  },
  botsStanding: {
    autoReview: {
      title: "Otomatik inceleme",
      hint: "Akıllı inceleme, seçtiğiniz bir modelin, aksi halde size sorulacak bir Bot eylemi yanıtlamasına olanak tanır. Bu bilgisayardaki her Bot için geçerlidir. Yalnızca o eylem için düşük riskli bir eylemi onaylayabilir, tehlikeli bir eylemi reddedebilir veya size belirsiz bir eylemi gönderebilir. Parolaları, çerezleri, belirteçleri, dosyaları veya yazılı sırları asla görmez. Bu bir güvenlik sınırı değil, kolaylıktır ve bu bilgisayarın hesabını kontrol eden biri onun günlüğünü yeniden yazabilir.",
      manual: "Elle",
      manualHint: "Her eylem sana sorar. Bu varsayılandır.",
      smart: "Akıllı",
      warningGeneral:
        "Onay bir eylemi yanıtlar. Bir model yanlış olabilir ve otomatik karar bir güvenlik sınırı değildir. Her otomatik karar, yürürlüğe girmeden önce bu bilgisayardaki bir günlüğe yazılır; Bu bilgisayarın hesabını kontrol eden biri o günlüğü yeniden yazabilir.",
      warningSmart:
        "Akıllı inceleme, riski değerlendirmek için bir model kullanır. Düşük riskli eylemler yalnızca o eylem için otomatik olarak onaylanır. Gerçekten tehlikeli eylemler otomatik olarak reddedilir. Belirsiz vakalar manuel yönlendirmeye dönüşür. Para, kimlik bilgileri, silme, gönderme, paylaşma ve gönderme her zaman sizden ister ve asla modele ulaşmaz. Herhangi bir hata, zaman aşımı veya belirsiz yanıt bunun yerine size soru sorar.",
      chainBad:
        "Karar günlüğü kontrol edilmedi, dolayısıyla otomatik inceleme devreye girmeyecek ve Bot size her seferinde soruyor. ({{code}})",
      modelHint:
        "Kendi yapılandırılmış modellerinizden birini seçin. Ayarlamadığınız bir sağlayıcıya hiçbir şey gönderilmez.",
      noModels:
        "Hiçbir yapılandırılmış sağlayıcı hazır değil. Önce Ayarlar → Yapay Zeka ve aracılar bölümünden bir tane ayarlayın.",
      guidanceLabel: "İncelemeci için rehberlik",
      guidanceHint:
        "Kuruluşunuzun bir kişiye ne için ihtiyaç duyduğunu veya rutinin ne olduğunu söyleyin. Yerleşik güvenlik hâlâ ilk sırada yer alıyor. Kaydetmeden önce kontrol edin.",
      checkGuidance: "Kılavuzu kontrol edin",
      saveGuidance: "Kılavuzu kaydet",
      guidanceSaved: "Rehberlik kaydedildi.",
      guidanceOk:
        "Rehberlik olarak okur. Yerleşik güvenlik hâlâ ilk sırada yer alıyor.",
      guidanceRefused: "Bu kaydedilmeyecek. {{reason}}",
      ackHint:
        "Açmak şu cümleyi kaydeder: Seçtiğiniz bir model sıradan eylemlere izin verebilir, tehlikeli bir eylemi reddedebilir, her karar kayıt altına alınır ve herhangi bir hata, zaman aşımı veya belirsiz yanıt size sorulur.",
      turnOn: "Akıllı incelemeyi aç",
      turnedOn:
        "Açıldı. Yalnızca incelemeyi yapan kişi cevap verdiğinde ve karar kaydedildiğinde harekete geçer; aksi takdirde size sorar.",
      on: "Açık: {{provider}} · {{model}}",
      turnOff: "Akıllı incelemeyi kapat",
      turnedOff: "Kapatıldı. Tekrar soruyor.",
      killAll: "Her yeri kapat",
      killed: "Bu bilgisayardaki her Bot için kapatıldı.",
      failed: "Bu değiştirilemedi ({{code}}).",
      replayTitle: "Son kararları test edin",
      replayHint:
        "Yanıtladığınız son 25 karar üzerinden incelemeyi yapan kişiyi mevcut rehberliğinizle çalıştırır. Bu, her biri için bir tane olmak üzere 25'e kadar model çağrısı anlamına gelir. Hiçbir şey kaydedilmedi.",
      replayRun: "Son kararları test edin",
      replayDone: "Test bitti.",
      replaySummary:
        "Seninle {{agreed}} / {{reviewed}} konusunda anlaştık. Reddettiğiniz {{letThrough}}'in geçmesine izin verirdi, izin verdiğiniz {{denied}}'ü inkar ederdi ve izin verdiğiniz {{asked}}'ü sorardı. {{unreviewed}}'in işe yarar bir cevabı yoktu.",
      replayNone: "Henüz test edilecek yanıtlanmış karar yok.",
      replayRow:
        "{{summary}} — siz: {{owner}}; inceleyen: {{would}}. {{reason}}",
      replayOwnerAllow: "izin verilmiş",
      replayOwnerDeny: "reddedildi",
      replayWouldProceed: "koşardım",
      replayWouldDeny: "inkar ederdim",
      replayWouldAsk: "sorardım",
      recentTitle: "Son kararlar",
      recentNone: "Henüz yok.",
      recent: {
        allow: "{{time}}: sormadan koştu. {{reason}}",
        deny: "{{time}}: sorulmadan reddedildi. {{reason}}",
        ask: "{{time}}: sana sordum. {{reason}}",
        error: "{{time}}: gözden geçiren başarısız oldu. {{reason}}",
        control: "{{time}}: {{event}}",
      },
      event: {
        enabled: "Açık",
        disabled: "kapalı",
        killed: "her yer kapalı",
        guidance: "kılavuz değişti",
      },
    },
    list: {
      title: "Sormadan izin verildi",
      hint: "Bu eylemler önce size sorulmadan gerçekleştirilir. Birini kapatın ve bir dahaki sefere Bot tekrar sorar.",
      empty: "Bunu istemeden hiçbir şeye izin verilmezBot.",
      scope: {
        conversation: "Bu konuşma için",
        always: "Her zaman burada",
      },
      kind: {
        delete: "Silme",
        send: "Başkalarına gönderme",
        post: "Gönderme veya yayınlama",
      },
      lastUsed: "Son kullanılan {{time}}",
      neverUsed: "Henüz kullanılmadı",
      reference: "Denetim referansını çalıştır {{ref}}",
      turnOff: "Kapat",
      turnOffFor: "{{tool}} için {{scope}}'ı kapatın",
      turningOff: "Kapatılıyor",
      turnedOff: "Kapatıldı. Bir dahaki sefere ilk önce Bot sorar.",
      unavailable:
        "İzin verilen eylemlerin listesi okunamadı. Yapabilene kadar her eylem önce sorar. ({{code}})",
      failed: "Bu kapatılamadı ({{code}}). Hala izin veriliyor.",
      denied: "İzin verilenleri yalnızca sahibi sormadan değiştirebilir.",
      otherTools: "Diğer araçlar",
    },
    whatIf: {
      title: "Farzedelim",
      hint: "Karşılaşacağı her kontrolü görmek için bir eylem tanımlayın. Hiçbir şey açılmadı.",
      address: "Sayfa adresi",
      label: "Düğme veya alan metni (isteğe bağlı)",
      stepLabel: "Adım",
      step: {
        navigate: "Sayfayı aç",
        click: "Tıklamak",
        type: "Tür",
      },
      run: "Cevabı göster",
      checking: "Denetleniyor…",
      failed: "Kontrol edilemedi. {{code}}",
      unsupported: "Henüz bu bilgisayarda kullanılamıyor. Güncelleyin.",
      verdict: {
        runs: "Sormadan koşuyordu.",
        asks: "İlk önce sana soracaktı.",
        blocked: "Kurallarınız bunu engeller.",
        owner_does_it: "Bunu yapmak size kalacaktı.",
        never: "Buna asla izin verilmez.",
      },
      control: {
        never_allowed: "Sabit limitler",
        sign_in: "Oturum açma bilgileri ve şifreler",
        rules: "Sitenizin kuralları",
        always_ask: "Her zaman soru soran eylemler",
        ask_first: "Her işlemden önce sor",
      },
      result: {
        passes: "Geçişler",
        asks: "sana sorar",
        stops: "Durdurur",
        not_reached: "Ulaşılmadı",
      },
      rule: "Kural {{n}}",
      limit:
        "Kaydedilmiş Her zaman izin ver yanıtı veya otomatik inceleme, soran bir adımı yanıtlayabilir.",
    },
    rulesCheck: {
      covers:
        "Bu Bot'un bilgisayar işlemlerinin hangi siteleri açabileceğini ve kullanabileceğini seçin. Blok kuralları kazanır. Sıradan tarayıcı araçları, indirmeler, yüklemeler, komutlar ve dosyalar kapsam dışındadır.",
      notSetUp:
        "Bu bilgisayarda, bu Bot'inki gibi bu sohbetin kayıtlı bir kaydı yok, bu nedenle bunun için henüz kurallar belirlenemiyor. Bu bilgisayarda bu Bot ile yeni bir sohbet başlatın ve tekrar deneyin. ({{code}})",
      title: "Bir siteyi deneyin",
      hint: "Bot denemeden önce bu kuralların bir sayfada ne yapacağını görün. Hiçbir şey açılmadı.",
      address: "Site adresi",
      kindLabel: "Bot ne yapardı?",
      kind: {
        navigate: "Sayfayı aç",
        interact: "Sayfaya tıklayın veya yazın",
      },
      run: "Kontrol etmek",
      checking: "Kontrol ediliyor",
      usingDraft: "Kaydedilmemiş düzenlemelerinizi kullanma.",
      usingSaved: "Kaydedilen kuralları kullanma.",
      fixRules: "Kontrol etmek için yukarıdaki kuralları düzeltin.",
      allowed: "İzin verilmiş",
      blocked: "Engellendi",
      byRule: "Kural {{n}} şuna karar verir: {{pattern}}",
      byDefault:
        "Bu siteyle eşleşen hiçbir kural olmadığından eşleşmeyen sitelere ilişkin ayar geçerli olur.",
      notAddress:
        "Bu Bot'in açabileceği bir web adresi değil. http:// veya https://, ile başlamalıdır ve herhangi bir kural mevcut olduğunda engellenir.",
      previewNote:
        "Ayrıca her işlemden önce soruyorsunuz, bu nedenle onayınız bekleniyor.",
      failed: "Kontrol çalıştırılamadı ({{code}}).",
      unavailable:
        "Bilgisayar kuralları henüz bu bilgisayarda düzenlenemiyor. Bunları kullanmak için Amble dosyasını güncelleyin.",
    },
  },
  workspaceCleanup: {
    reasonBotRun: "Bot koş",
    reasonAutomationRun: "Çalıştırmayı planla",
  },
  botsPets: {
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
  chatHistory: {
    open: "Sohbet geçmişi ekini aç",
    title: "Sohbet geçmişi",
    snapshot:
      "Orijinal görüşme artık mevcut değil. Bu mesajla kaydedilen kopya gösteriliyor.",
    unavailable: "Bu sohbet geçmişi artık kullanılamıyor.",
  },
  botsPersonMemory: {
    title: "Tüm Bots üyelerinizle paylaşıldı",
    hint: "Eklediğiniz bilgiler bu bilgisayardaki tüm Bots kullanıcılarınızla paylaşılır. Gerçekler bir Bot'un, o Bot ile birlikte çalışırken telefonu açtığıdır.",
    computer: "{{name}} tarihinde",
    add: "Bir gerçeği hatırla",
    fieldLabel: "Hakikat",
    fieldHint:
      "Yeni bir konuşmanın başlangıcında herkese Bot verilir. Daha eski konuşmalar sahip oldukları şeyleri korur.",
    save: "Kaydet",
    cancel: "Vazgeç",
    edit: "Düzenle",
    forget: "Unut",
    use: "Bu gerçeği kullanın: {{fact}}",
    sourceOwner: "Sizin tarafınızdan eklendi",
    sourceBot: "Bir Bot tarafından alındı",
    shared: "Paylaşıldı",
    paused: "Duraklatıldı",
    count: "{{count}} / {{limit}} olgu",
    loading: "Paylaşılan gerçekler yükleniyor…",
    empty:
      "Henüz paylaşılan bir gerçek yok. Bir gerçeği hatırla ile bir tane ekleyin.",
    unavailable:
      "Bu bilgisayar bağlanana ve güncellenene kadar paylaşılan bilgiler kullanılamaz.",
    denied:
      "Paylaşılan gerçekleri yalnızca bu bilgisayarın sahibi görebilir veya değiştirebilir.",
    loadError: "Paylaşılan bilgiler yüklenemedi.",
    retry: "Yeniden Dene",
    conflict:
      "Bu gerçek başka bir yerde değişti. Liste yenilendi. Tekrar deneyin.",
    limit:
      "En fazla {{limit}} paylaşılan bilgiyi saklayabilirsiniz. Birini unutup diğerini ekleyin.",
    invalid: "Bu gerçek kurtarılamaz. Metni kontrol edip tekrar deneyin.",
    forbidden: "Paylaşılan gerçekleri yalnızca sahibi değiştirebilir.",
    failed: "Değişiklik kaydedilemedi. Tekrar deneyin.",
    botOnly: "Yalnızca bu Bot",
    botSourceOwner: "Sizin tarafınızdan eklendi",
    botSourceBot: "Bot tarafından alındı",
  },
  botsCheckIns: {
    title: "Girişler",
    hint: "Check-in işlemi sizin için bir şeye bakar ve kısa bir not bırakır. Yalnızca bakar ve rapor verir ve siz ne zaman olacağını seçene kadar hiçbir şey başlamaz.",
    loading: "Check-in'ler okunuyor…",
    unavailable:
      "Bu bilgisayar bağlanana ve güncellenene kadar check-in yapılamaz.",
    denied: "Yalnızca bu bilgisayarın sahibi check-in'leri yönetebilir.",
    loadError: "Check-in'ler okunamadı.",
    retry: "Yeniden Dene",
    empty:
      "Henüz giriş yapılmadı. Bunun Bot bir şeye bakması ve rapor vermesi için bir tane ekleyin.",
    add: "Yeni giriş",
    subject: "Ne kontrol edilmeli",
    subjectHint:
      "Birkaç kelime, örneğin Notion'daki Başlatma özeti veya Gelen kutunuz.",
    focus: "Ne aranmalı?",
    focusHint: "İsteğe bağlı. Size anlatmaya değer olanı söyleyin.",
    trigger: "Ne zaman check-in yapılmalı",
    triggerPlaceholder: "Ne zaman olacağını seçin",
    trigger_schedule: "bir programa göre",
    trigger_source: "Bir şey değiştiğinde",
    trigger_manual: "Sadece sorduğumda",
    cadence: "Ne sıklıkta",
    cadencePlaceholder: "Ne sıklıkta olacağını seçin",
    cadenceFloor: "Hiçbir zaman 15 dakikadan daha sık değil.",
    manualNote:
      "Hiçbir şey kendi başına yürümez. İstediğiniz zaman Şimdi Giriş Yap'ı kullanın.",
    sourceNote:
      "Bağlı bir kaynağa tepki veren bir check-in, önce tam kaynağı inceleyeceğiniz Görevler altında ayarlanır.",
    sourceOpen: "Görevler'de kurulum",
    safety:
      "Check-in, hiçbir şeyi değiştirmek için değil, bakmak ve raporlamak için istenir. Onayınıza ihtiyacı varsa sizi bekler.",
    save: "Girişi kaydet",
    cancel: "Vazgeç",
    working: "Çalışıyor…",
    statusOn: "Açık",
    statusPaused: "Duraklatıldı",
    statusManual: "Sadece sen sorduğunda",
    customSchedule: "Özel program",
    next: "Sonraki: {{when}}",
    noRun: "Henüz hiçbir şey çalışmadı.",
    resultUnknown: "Çalıştırma geçmişi okunamadı.",
    resultRunning: "{{when}} tarihinden beri çalışıyor",
    resultFinished: "Son tamamlanan {{when}}",
    resultFailed: "Son çalıştırma başarısız oldu {{when}}",
    now: "Şimdi giriş yapın",
    pause: "Duraklat",
    resume: "Sürdür",
    remove: "Kaldır",
    removeAsk: "Bu check-in kaldırılsın mı?",
    removeYes: "Evet, kaldır",
    keep: "Kale",
    more: "Planlanmış ve etkinlikte {{count}} tane daha var",
    errSubject: "Neyi kontrol edeceğinizi söyleyin.",
    errTooLong: "Bu metin çok uzun.",
    errSecret:
      "Metinden şifreleri, anahtarları ve belirteçleri kaldırın. Bir check-in'in asla bunlara ihtiyacı yoktur.",
    errTrigger: "Ne zaman check-in yapacağınızı seçin.",
    errCadence: "Ne sıklıkta olacağını seçin.",
    errBusy: "Bu sohbet meşgul. Boştayken tekrar deneyin.",
    errPaused: "Bots bu bilgisayarda duraklatıldı. Önce onları devam ettirin.",
    errFloor: "Bu, minimum 15 dakikalık süreden daha sıktır.",
    errCap: "Planlanan çalıştırma sınırına ulaştınız. Önce birini duraklatın.",
    errFailed: "Bunu tamamlayamadım. Hiçbir şey değişmedi. ({{code}})",
    offerTitle: "{{subject}}'a göz kulak olmak ister misiniz?",
    offerBody:
      "Bu Bot ona bakar ve bir şeyin sana ihtiyacı olduğunda sana söylerdi. Yalnızca bakar ve rapor verir ve siz onu açana kadar hiçbir şey planlanmaz.",
    offerFocus: "Şunu arayın: {{focus}}",
    offerAccept: "Aç",
    offerDecline: "Şimdi değil",
    offerDeclined:
      "{{subject}} tarihinde giriş yok. Check-in'lerde bir tane ekleyebilirsiniz.",
    offerOn:
      "{{subject}} üzerinde bir check-in ayarlandı. Bunu Check-in'lerde değiştirin.",
    errDuplicate:
      "Zaten “{{name}}” var. Başka bir tane eklemek yerine değiştirin veya kaldırın.",
    itemsTitle: "Seni bekliyor",
    itemFrom: "{{subject}} tarihindeki check-in işleminden",
    itemWork: "Üzerinde çalış",
    itemHide: "Saklamak",
    itemStaged:
      "Mesaj kutunuza eklendi. İnceleyin ve hazır olduğunuzda gönderin.",
    itemStagedAlready: "Bu zaten mesaj kutunuzda.",
    errStage:
      "Mesaj kutunuza eklenemedi. Bu sohbeti açın ve tekrar deneyin. ({{code}})",
    itemFromBot: "{{bot}}'ın {{subject}} tarihindeki girişinden",
  },
  activityAnswer: {
    answer: "Buraya cevap ver",
    hide: "Yanıtları gizle",
  },
  botsAppMemory: {
    title: "Bir uygulamadan hafıza",
    intro:
      "Siz seçim yapana kadar kapalı. Bu bilgisayar yaklaşık saatte bir bir işlemi okur ve Bot'unuz kopyaya bakabilir. Uygulamalardan gelen metinlere güvenilmez: bunu başkaları yazmış olabilir.",
    loading: "Yükleniyor…",
    loadFailed: "Bu Bot'un uygulama belleği yüklenemedi.",
    retry: "Yeniden Dene",
    none: "Uygulama belleği yok",
    chooseApp: "Hatırlanacak şeyleri seçmek için yukarıdan bir uygulama seçin.",
    noEligible:
      "Bu uygulamadaki hiçbir şey bu şekilde okunamaz. Bir kaynağı açın veya yalnızca okuyan bir araç için Önce Sor seçeneğini kapatın.",
    operation: "Ne okunmalı",
    operationPlaceholder: "Ne okuyacağınızı seçin",
    resource: "Kaynak: {{name}}",
    tool: "Araç: {{name}}",
    arguments: "Araç ayarları (JSON)",
    argumentsInvalid: "{} gibi bir JSON nesnesi girin",
    duration: "için okumaya devam edin",
    days: "{{count}} gün",
    save: "Şimdi kaydet ve oku",
    saving: "Okuma…",
    saveFailed: "Bu kaynak kaydedilemedi. Tekrar deneyin.",
    notEligible:
      "Bu bilgisayar bunu okumayacak. Yalnızca okumalı ve Önce sor kapalı olmalıdır.",
    limit: "Bu bilgisayarda çok fazla Bots uygulama belleği tutuluyor.",
    reads: "{{app}}'den {{operation}} okur",
    statusOk: "{{when}} oku",
    statusWaiting: "Henüz okunmadı",
    statusFailed: "Son okuma başarısız oldu",
    statusNeedsReview:
      "Erişim değiştiği için kopya silindi. Kaynağı tekrar seçin.",
    statusMemoryOff:
      "Bellek kapalı veya Bot duraklatıldı. Hiçbir şey okunmuyor.",
    staleNote: "Kopya bir günden daha eski olduğundan Bot'a verilmiyor.",
    cutNote: "Kopya 4.096 bayta kesildi.",
    until: "{{when}}'da durur",
    copy: "Kopyalanan metin (dışarıdan, güvenilmeyen)",
    readNow: "Şimdi oku",
    change: "Değiştir",
    remove: "Kaldır",
    removeTitle: "Uygulama belleği kaldırılsın mı?",
    removeMessage:
      "Kopya silinir ve bu bilgisayar bunun için uygulamayı okumayı durdurur Bot.",
    cancel: "Vazgeç",
    actionFailed: "Bu işe yaramadı. Tekrar deneyin.",
  },
  botsAskLog: {
    open: "Bir soru sor",
    close: "Kapat",
    question: "Sorunuz",
    placeholder: "Dün ne başarısız oldu?",
    model: "Sorulacak model",
    modelPlaceholder: "Bir model seçin",
    noModels:
      "Bu bilgisayarda herhangi bir model sorulamaz. Ayarlar > AI ve aracılar bölümünden bir tane ayarlayın.",
    modelsFailed: "Modeller yüklenemedi.",
    sends:
      "Sorunuz ve Bots' adlarınız bu modele gönderiliyor. Hiçbir günlük satırı gönderilmez.",
    ask: "Sormak",
    asking: "Soruluyor…",
    failed:
      "Bu soruyu filtrelere dönüştüremedim. Tekrar deneyin veya başka bir şekilde sorun.",
    showing: "Sorunuz için satırlar gösteriliyor: {{filters}}",
    showingAll: "Sorunuz her satırı seçiyor.",
    partly: "Satırlar bunun yalnızca bir kısmına cevap veriyor.",
    cannot: "Günlük buna cevap veremez.",
    clear: "Tüm satırları göster",
    bot: "Bot: {{name}}",
    startedBy: "Başlatan: {{kind}}",
    automated: "Otomatik çalıştırmalar",
    yours: "Başlattığınız koşular",
    failedRows: "başarısız",
    startedRows: "Başlatıldı",
    since: "{{time}}'dan itibaren",
    until: "{{time}} tarihine kadar",
  },
  botsGenerative: {
    basisRead: "Şu kaynaktan okuyun: {{sources}}",
    basisGiven: "Verdiğiniz rakamlardan",
    basisRecalled: "İşaretlenmemiş: Bot bu rakamları geri çağırdı",
    asOf: "{{when}} itibarıyla",
    total: "Toplam: {{value}}",
    target: "{{value}} / {{target}}",
    overTarget: "Hedefin üzerinde",
    sortBy: "{{column}}'a göre sırala",
    doneCount: "{{done}} / {{total}} yapıldı",
    done: "Bitti",
    notDone: "Bitmedi",
    toneGood: "İyi haber",
    toneCaution: "Dikkat et",
    toneProblem: "Sorun",
    sent: "Gönderildi",
    answered: "Bundan sonra cevap verdin.",
    readOnly: "Bot'un konuşmasında cevap verin.",
    sendFailed: "Cevabınız gönderilemedi. Tekrar deneyin.",
    submit: "Yanıtları gönder",
    optional: "İsteğe bağlı",
    select: "Seç",
    required: "Bu alanı doldurun.",
    tooLong: "2.000 veya daha az karakter kullanın.",
    email: "Geçerli bir e-posta adresi girin.",
    option: "Listelenen seçeneklerden birini seçin.",
    number: "Bir sayı girin.",
    min: "{{min}} veya daha fazlasını girin.",
    max: "{{max}} veya daha azını girin.",
    reportTitle: "Bot aktivite",
    reportPeriod: "Son {{days}} gün",
    reportLoading: "Okuma etkinliği…",
    reportDenied: "Bu raporu yalnızca bu bilgisayarın sahibi görebilir.",
    reportUnavailable:
      "Bu raporun etkinlik kaydını tutan bir bilgisayara bağlanması gerekiyor.",
    reportEmpty: "Bu dönemde Bot çalışma yok.",
    reportRow:
      "Çalıştırmalar: {{started}} · Katılımsız: {{unattended}} · Başarısız: {{failed}}",
    reportPartial: "Sayımlar yalnızca en yeni {{count}} kayıtları kapsar.",
    retry: "Yeniden Dene",
  },
  botsRoomTranscript: {
    viewLabel: "Oda görünümü",
    viewChat: "Koordinatör sohbeti",
    viewTranscript: "Oda transkripti",
    title: "Oda transkripti",
    hint: "Bu odadaki Bots'den gelen yanıtlar tek bir yerde. Her Bot hâlâ kendi görüşmesinde çalışır ve yalnızca kendi erişimine sahiptir.",
    loading: "Odayı okuyorum…",
    empty:
      "Burada henüz bir şey yok. Bu odanın Bots yanıtları ve aktarımları burada görünür.",
    unavailable:
      "Oda transkriptinde bu bilgisayarın bağlı ve güncel olması gerekiyor.",
    denied: "Oda transkriptini yalnızca bu bilgisayarın sahibi okuyabilir.",
    notFound: "Bu oda henüz bu bilgisayarda değil.",
    loadError: "Oda transkripti okunamadı.",
    retry: "Yeniden Dene",
    refresh: "Yenile",
    older: "Daha eski olanı göster",
    olderLoading: "Yükleniyor…",
    windowNote:
      "Burada her Bot kişinin yalnızca en son mesajları okunur. Daha yaşlı olanlar o Bot'un kendi konuşmasında.",
    membersNote: "Bu odada burada okunanlardan daha fazlası Bots var.",
    unreadable: "Henüz okunacak konuşma yok: {{names}}.",
    youTo: "Sizden {{bot}}",
    handoff: "{{from}} işi {{to}}'e devretti",
    notice: "{{bot}} için not",
    shortened:
      "Burada kısaltıldı. Mesajın tamamı {{bot}}'ın kendi konuşmasındadır.",
    unknownBot: "Bot",
  },
  botsLiveVoice: {
    deviceOnly:
      "Bu botun sesi yalnızca bu cihaza yüklendiğinden aramada bilgisayarın sesi kullanılır.",
    hostDefault:
      "Bu bilgisayar, bu botun sesini canlı olarak konuşamadığından çağrı, varsayılan sesini kullanır.",
  },
  botsTracking: {
    title: "Sayfa Takipleri",
    hint: "İzleme, seçtiğiniz bir programdaki bir web sayfasına bakar ve bu sohbette koşulunuzun ne zaman karşılandığını size bildirir. Sadece sayfayı okuyor. Siz devam ettirene kadar hiçbir şey çalışmaz.",
    loading: "İzlemeler Okunuyor…",
    unavailable:
      "Bu bilgisayar bağlanana ve güncellenene kadar izlemeler kullanılamaz.",
    denied: "Takipleri yalnızca bu bilgisayarın sahibi yönetebilir.",
    loadError: "İzlemeler okunamadı.",
    retry: "Yeniden Dene",
    empty:
      "Henüz Takip Yok. Bunun için bir sayfayı izlemek için bir tane ekleyin Bot.",
    add: "Yeni Takip",
    safety:
      "Yalnızca okur. Parolalar, çerezler ve belirteçler hiçbir zaman saklanmaz. Bir sayfada oturum açmanız gerekiyorsa kendiniz oturum açarsınız.",
    fieldTitle: "Ad",
    fieldUrl: "Sayfa adresi",
    fieldUrlHint: "https://. ile başlayan bir web adresi",
    fieldCondition: "Söyle bana ne zaman",
    condPlaceholder: "Bir koşul seçin",
    cond_change: "Sayfa değişir",
    cond_contains: "Sayfada bazı metinler var",
    cond_price: "Fiyat belirli bir tutarın altına düşer",
    fieldContains: "Aranacak metin",
    fieldPrice: "Aşağıdaki fiyat",
    fieldInterval: "Ne sıklıkla kontrol edilmeli",
    intervalPlaceholder: "Ne sıklıkta olacağını seçin",
    intervalFloor: "Hiçbir zaman 15 dakikadan daha sık değil.",
    int_15: "Her 15 dakikada bir",
    int_30: "Her 30 dakikada bir",
    int_60: "Her saat",
    int_360: "Her 6 saatte bir",
    int_1440: "Her gün",
    int_10080: "Her hafta",
    everyMinutes: "Her {{minutes}} dakikada bir",
    save: "İzleme Oluştur",
    cancel: "Vazgeç",
    working: "Çalışıyor…",
    now: "Şimdi kontrol et",
    pause: "Duraklat",
    resume: "Sürdür",
    remove: "Sil",
    removeAsk: "Bu İzleme silinsin mi?",
    removeYes: "Sil",
    keep: "Kale",
    statePaused: "Duraklatıldı",
    stateActive: "Etkin",
    stateChecking: "Şimdi kontrol ediliyor",
    next: "Sonraki kontrol {{when}}",
    never: "Henüz denetlenmedi",
    last: "Son kontrol {{when}}",
    condSummary_change: "Sayfa değiştiğinde",
    condSummary_contains: "Sayfa “{{text}}” içerdiğinde",
    condSummary_price: "Bir fiyat {{amount}} değerinin altında olduğunda",
    out_baseline:
      "İlk görünüm kaydedildi. Değişiklikler bundan sonra bildirilecektir.",
    out_unchanged: "Değişiklik yok",
    out_quiet: "Yalnızca küçük değişiklikler, bildirilmedi",
    out_matched: "Koşul karşılandı",
    out_still_matched: "Hâlâ görüşüldü, zaten rapor edildi",
    out_not_matched: "Koşul karşılanmadı",
    out_needs_sign_in: "Oturum açma gerekli",
    out_failed: "Sayfa okunamadı",
    reason: "Sebep: {{reason}}",
    needsSignIn: "Oturum açma gerekli",
    needsSignInHint:
      "Bu sayfada oturum açmanız gerekiyor. Siz oturum açana kadar kontroller durdurulur. Bu Bot'un tarayıcısında kendiniz oturum açın, ardından Şimdi kontrol et'i seçin.",
    signIn: "Giriş yap",
    signInSent:
      "Bot cihazınızın tarayıcısı sizi bekliyor. Orada oturum açın ve Şimdi kontrol et'i seçin.",
    signInNone: "Bu Bot'un oturum açmak için tarayıcı erişimi yok.",
    errTitle: "Bir ad girin.",
    errUrl: "https://. ile başlayan bir web adresi girin",
    errContains: "Aranacak metni girin.",
    errPrice: "Sıfırın üzerinde bir tutar girin.",
    errInterval: "Ne sıklıkta kontrol edileceğini seçin.",
    errCondition: "Bir koşul seçin.",
    errLimit: "Bu Bot veya bilgisayar İzleme sınırına ulaştı.",
    errBusy: "Bu Takip meşgul. Birazdan tekrar deneyin.",
    errFailed: "Bu işe yaramadı. Hiçbir şey değişmedi.",
    errDenied: "Bunu yalnızca bu bilgisayarın sahibi yapabilir.",
    errNotFound: "Bu İzleme artık mevcut değil.",
  },
  botCheckpoints: {
    title: "Çalışma dosyası kontrol noktaları",
    hint: "Anlık görüntüler, Bot dönüşün başlangıcında, değişiklikten önce alınır. Korumalı alanı değil, yalnızca rahatlığı geri alın.",
    enable: "Kontrol noktalarını kaydet",
    enableHint:
      "Varsayılan olarak kapalıdır. Ayrı bir gölge kopya tutulur; projenin kendi .git'i asla yazılmaz.",
    take: "Şimdi bir kontrol noktası kaydedin",
    saved: "Kontrol noktası kaydedildi",
    unchanged: "Son kontrol noktasından bu yana hiçbir şey değişmedi",
    empty: "Henüz kontrol noktası yok",
    show: "Değişiklikleri göster",
    wouldChange: "{{count}} dosya çalışma ağacından farklı",
    truncated: "Yalnızca ilk 500 değişiklik listelenir.",
    confirmRestore:
      "Geri yükleme bu çalışan dosyaların üzerine yazar. Önce güvenlik kontrol noktası alınır.",
    restore: "Eski haline getirmek",
    restoreConfirm: "Çalışan dosyaları geri yükle",
    restored:
      "Çalışan dosyalar geri yüklendi. Güvenlik kontrol noktası tutuldu.",
    cancel: "Vazgeç",
    off: "Kontrol noktaları kapalı. Bunları kaydetmek için birini açın.",
    bot: "Bot",
    noBots: "Henüz ana bilgisayar çalışma alanına sahip Bot yok",
    files: "{{files}} dosya",
    triggerTurnStart: "Dönüş başlangıcında çekildi",
    triggerManual: "Manuel olarak alındı",
    triggerDaily: "Günlük kopya",
    restoring: "Çalışan dosyalar geri yükleniyor…",
    dailyHint:
      "Kontrol noktaları açıkken günde bir kopya da kaydedilir. Günlük son 7 nüsha saklanır.",
    triggerBeforeRestore: "Geri yüklemeden önce güvenlik kopyası",
    unavailable: "Kontrol noktaları şu anda kullanılamıyor.",
  },
  botCurator: {
    title: "Beceri bakımı",
    hint: "Değişmeyen 14 gün sonra bayatlar, 30 gün sonra arşiv incelemesi yapılır. Asla silinmez; arşivlenen beceriler geri yüklenebilir.",
    enable: "Eski becerileri gözden geçirin",
    enableHint:
      "Varsayılan olarak kapalıdır. Yalnızca aracı tarafından oluşturulan, hiçbir zamanlamanın kullanmadığı sabitlenmemiş beceriler dikkate alınır.",
    preview: "Önizleme",
    run: "Arşiv önerileri gönder",
    empty: "Şu anda uygun beceri yok",
    archiveAfter: "{{days}} gün değişmedi · arşiv incelemesi",
    staleAfter: "{{days}} gün değişmedi · eski",
    pin: "Sabitle",
    unpin: "Sabitlemeyi Kaldır",
    skipped:
      "{{count}} beceri atlandı (sabitlendi, planlandı, sahibi tarafından oluşturuldu veya zaten önerildi).",
    archived: "Küratör tarafından arşivlendi",
    restore: "Geri yükleme iste",
    restoreQueued:
      "Teklifi geri yükle, sahibinin incelemesi için sıraya alındı.",
    proposed:
      "{{count}} arşiv teklifi, sahibinin incelemesi için sıraya alındı.",
    unavailable: "Küratör şu anda kullanılamıyor.",
  },
  botImport: {
    title: "Bot paketini içe aktar",
    hint: "Önizleme hiçbir şey yaratmaz. Bot oluşturma, programları etkinleştirme, becerileri yükleme ve bağlantı verme, sahiplerinde kalır.",
    preview: "Önizleme",
    empty: "Önce bir Bot paketini JSON yapıştırın.",
    invalid: "Bu geçerli bir Bot paket değil.",
    placeholder: "amble.bot-package/1 JSON yapıştırın",
    paused: "{{count}} program, tümü devre dışı",
    disabled: "engelli",
    pendingReview: "inceleme bekleniyor",
    connectionNeedsOwner: "bağlantının Sahibine ihtiyacı var",
    excluded: "{{count}} kimlik bilgisi görünümlü dosyalar hariç tutuldu",
    nothingCreated: "Önizleme hiçbir şey yaratmadı.",
  },
  agUiSettings: {
    title: "Uzak aracılar",
    hint: "Başka bir yerde çalışan ve AG-UI konuşan bir aracıya Bot bağlayın. Adresini ve gerekiyorsa bir anahtar eklersiniz. Anahtar bu bilgisayarda kayıtlı ve bir daha asla gösterilmiyor.",
    noTools:
      "Amble uzak bir aracıya kendi araçlarını sunmaz. Aracının kendi çalıştırdığı araçlar kendi tarafında çalışır ve istediği herhangi bir onay, olağan izin istemi olarak görünür.",
    loading: "Uzak temsilciler okunuyor…",
    unavailable:
      "Bu bilgisayar bağlanana ve güncellenene kadar uzak aracılar kullanılamaz.",
    denied: "Yalnızca bu bilgisayarın sahibi uzak aracıları yönetebilir.",
    loadError: "Uzaktaki aracılar okunamadı.",
    retry: "Yeniden Dene",
    empty: "Henüz uzak temsilci yok. Onunla bir Bot arkasına bir tane ekleyin.",
    add: "Uzak aracı ekle",
    noHost: "Adres kullanılamıyor",
    state_untested: "Henüz test edilmedi",
    state_available: "Mevcut",
    state_unavailable: "Kullanılamıyor",
    keySaved: "Anahtar bu bilgisayara kaydedildi",
    noKey: "Anahtar kaydedilmedi",
    sentIn: "{{header}} içinde gönderildi",
    privateConfirmed: "Bu adresin kendi ağınızda olduğunu onayladınız.",
    testedOk: "Bağlantı testi geçildi.",
    disclosure:
      "Bu Bot, {{host}} adresindeki bir aracı üzerinde çalışır. Amble, araç sonuçları da dahil olmak üzere görüşmenizi ona gönderir. Amble temsilcinin kendi başına yaptıklarını göremez veya sınırlayamaz.",
    thisAddress: "girdiğiniz adres",
    fieldName: "Ad",
    fieldUrl: "Temsilci adresi",
    fieldUrlHint:
      "https://. ile başlayan bir adres Bu bilgisayarda çalışan bir aracı http://localhost. kullanabilir",
    fieldUrlHintEdit: "Kaydedildi: {{host}}. Saklamak için boş bırakın.",
    fieldFramework: "Çerçeve (isteğe bağlı)",
    fieldKey: "Anahtar (isteğe bağlı)",
    fieldKeyHint: "Bu bilgisayara kaydedildi. Bir daha asla gösterilmiyor.",
    fieldKeyHintEdit:
      "Kaydedilen anahtarı saklamak için boş bırakın. Onun yerine yeni bir anahtar geliyor.",
    fieldHeader: "Anahtarı taşıyan başlık (isteğe bağlı)",
    fieldHeaderHint: "Yetki: Taşıyıcı olarak göndermek için boş bırakın.",
    confirmDisclosure:
      "Bu temsilcinin Amble dışında olduğunu ve konuşmamı aldığını anlıyorum",
    confirmPrivate: "Bunun benim ağımda olduğunu biliyorum",
    privateHint:
      "Burada tam olarak bu ana makineyi ve bağlantı noktasını onaylamadığınız sürece, ev veya ofis ağındaki adresler reddedilir. Hala https kullanmaları gerekiyor. Amble her bağlandığında adres tekrar kontrol edilir.",
    save: "Kaydet",
    cancel: "Vazgeç",
    working: "Çalışıyor…",
    test: "Bağlantıyı test et",
    edit: "Düzenle",
    remove: "Kaldır",
    removeKey: "Anahtarı kaldır",
    removeAsk: "Bu uzak aracı ve anahtarı kaldırılsın mı?",
    removeYes: "Kaldır",
    keep: "Kale",
    errName: "Bir ad girin.",
    errUrl: "https://. ile başlayan bir adres girin",
    errDisclosure: "Bu temsilcinin görüşmenizi aldığını doğrulayın.",
    errHeader:
      "Harflerden, rakamlardan ve kısa çizgilerden oluşan bir başlık adı kullanın.",
    errKey: "Anahtar yalnızca boşluk içermeyen görünür karakterler içerebilir.",
    code_AGUI_UNAUTHORIZED: "Temsilci anahtarı reddetti.",
    code_AGUI_UNREACHABLE: "Temsilciye ulaşılamadı.",
    code_AGUI_TIMEOUT: "Temsilci zamanında cevap vermedi.",
    code_AGUI_PROTOCOL_ERROR:
      "Adres yanıt verdi, ancak bir AG-UI temsilcisi olarak değil.",
    code_AGUI_REDIRECT_REFUSED:
      "Adres başka bir yere yönlendiriyor. Amble yönlendirmeleri takip etmiyor; son adresi kullanın.",
    code_AGUI_ENDPOINT_BLOCKED:
      "Bu adres reddedildi. Genel bir adrese veya bu bilgisayara https olmalıdır; ev veya ofis ağındaki bir adresin yukarıdaki onaya ihtiyacı vardır.",
    code_AGUI_ENDPOINT_INVALID: "Kullanılabilir bir adres değil.",
    code_AGUI_DISCLOSURE_UNCONFIRMED:
      "Bu temsilcinin görüşmenizi aldığını doğrulayın ve ardından tekrar kaydedin.",
    code_AGUI_CREDENTIAL_MISSING: "Kaydedilen anahtar okunamadı. Tekrar girin.",
    code_AGUI_RESPONSE_TOO_LARGE:
      "Amble'den fazla gönderilen temsilci kabul edecektir.",
    code_AGUI_CONFIG_INVALID: "Ayarlar kabul edilmedi.",
    code_unknown: "Bir şeyler ters gitti. Tekrar deneyin.",
  },
  eventTriggers: {
    title: "Etkinlik tetikleyicileri",
    hint: "Başka bir yerde bir şey olduğunda bir olay tetikleyicisi bunu Bot uyandırır: bir web kancası, bir GitHub çekme isteği, bir Linear sorunu veya bir Sentry hatası. Asla bir zamanlayıcıyla çalışmaz. Bot bir şey için onayınıza ihtiyaç duyarsa sizi bekler.",
    loading: "Etkinlik tetikleyicileri okunuyor…",
    unavailable:
      "Bu bilgisayar bağlanana ve güncellenene kadar olay tetikleyicileri kullanılamaz.",
    denied:
      "Olay tetikleyicilerini yalnızca bu bilgisayarın sahibi yönetebilir.",
    loadError: "Etkinlik tetikleyicileri okunamadı.",
    retry: "Yeniden Dene",
    empty:
      "Bu Bot üzerinde henüz hiçbir olay tetiklenmedi. Bir şey eklemek için Bir şey değiştiğinde'yi seçin.",
    listTitle: "Bu konuda olay tetikleyicileri Bot",
    add: "Yeni etkinlik tetikleyicisi",
    fieldName: "Ad",
    fieldNameHint: "Birkaç kelime, örneğin Dağıtım bitti.",
    fieldInstruction: "Bot ne yapmalı",
    fieldInstructionHint:
      "Her uyandığında Bot'a söylenir. Bir webhook'un verileri hiçbir zaman Bot'a aktarılmaz. GitHub, Linear ve Sentry etkinlikleri güvenilmez olarak işaretlenmiş, temizlenmiş kısa bir özet ekler.",
    fieldMode: "Uyandığında",
    modePlaceholder: "Ne olacağını seçin",
    mode_ask: "Sadece bak ve bana söyle",
    mode_act:
      "Harekete geç ama onay gerektiren herhangi bir şeyden önce bana sor",
    fieldSource: "Olayların nereden geldiği",
    sourcePlaceholder: "Bir kaynak seçin",
    source_webhook: "Herhangi bir web kancası",
    source_github: "GitHub",
    source_linear: "Linear",
    source_sentry: "Nöbetçi",
    fieldSecret: "Gizli imza",
    fieldSecretHint:
      "{{vendor}} ile ayarladığınız sır. Bu bilgisayara kaydedilir ve bir daha asla gösterilmez.",
    fieldEvents: "Olaylar",
    fieldEventsHint: "En az birini seçin. Hiçbiri sizin için seçilmedi.",
    filtersHint:
      "İsteğe bağlı. Yalnızca her filtreyle eşleşen olaylar Bot'u uyandırır.",
    filter_repo: "Depo (sahip/ad)",
    filter_label: "Etiket",
    filter_project: "Proje",
    filter_conclusion: "Sonuç, örneğin başarısızlık",
    fieldExpiry: "Şunun için açık tut:",
    fieldExpiryRenew: "Şu süre için yenile (isteğe bağlı)",
    expiryPlaceholder: "Ne kadar süreceğini seçin",
    expiryOne: "1 gün",
    expiryMany: "{{count}} gün",
    expiryHint:
      "Bu süre bittiğinde tetikleyici kendini kapatır. Buradan yenileyebilirsiniz. En uzunu 31 gündür.",
    safety:
      "Adresler ve sırlar, onları oluşturduğunuzda veya değiştirdiğinizde bir kez gösterilir ve tekrar okunamaz. Her uyanış Bot'un çalışma geçmişine yazılır ve kimsenin izlemediği bir uyanış, kendisi için hiçbir şeyi onaylayamaz.",
    save: "Etkinlik tetikleyicisini kaydet",
    saveChanges: "Değişiklikleri kaydet",
    cancel: "Vazgeç",
    working: "Çalışıyor…",
    stateOn: "Açık",
    statePaused: "Duraklatıldı",
    stateExpired: "Günü geçmiş",
    stateReview: "İncelemenize ihtiyaç var",
    stateGone: "Görev kaldırıldı",
    sourceWebhook: "Webhook",
    sourceVendor: "{{vendor}}: {{events}}",
    expiresOn: "{{when}}'ı kapatır",
    expiredOn: "Süresi dolmuş {{when}}",
    noDeliveries: "Henüz hiçbir şey gelmedi.",
    deliveries: "Alınan teslimatlar: {{count}}",
    lastSettled: "Son teslimat Bot'a teslim edildi.",
    lastAccepted: "Son teslimat Bot'un ücretsiz olmasını bekliyor.",
    lastUnknown:
      "Son teslimat onaylanamadı. Bot'un çalıştırma geçmişini kontrol edin.",
    lastExpired: "Son teslimat çok uzun süre bekledi ve gerçekleşmedi.",
    reviewNote:
      "Bu tetikleyicinin arkasındaki görev bu düzenleyicinin dışında değişti. Okuyun, ardından İncele'yi seçin ve tekrar kullanmaya devam edin.",
    goneNote:
      "Bu tetikleyicinin arkasındaki görev sona erdi. Tetikleyiciyi silin.",
    turnOn: "Aç",
    pause: "Duraklat",
    edit: "Düzenle",
    rotate: "Yeni kimlik bilgileri",
    replaceSecret: "Sırrı değiştir",
    review: "İnceleyin ve saklayın",
    remove: "Sil",
    removeAsk: "Bu etkinlik tetikleyicisi silinsin mi?",
    removeYes: "Evet sil",
    keep: "Kale",
    secretNew: "Yeni sır",
    secretSave: "Sırrı kaydet",
    issuedTitle: "Bunu şimdi kaydet. Yalnızca bir kez gösterilir.",
    issuedPath: "Teslimat yolu",
    issuedPathHint:
      "Bu bilgisayara ulaşmak için kullandığınız rotanın adresine ekleyin.",
    issuedToken: "Hamiline ait jeton",
    issuedSigning: "Gizli imza",
    issuedVendorNote:
      "Göndereni bu yola yönlendirin. Girdiğiniz sır bu bilgisayarda kalır.",
    issuedPaused: "Tetik duraklatıldı. Gönderen hazır olduğunda açın.",
    issuedDone: "onu sakladım",
    errName: "Ona bir isim verin.",
    errInstruction: "Bot'un ne yapması gerektiğini söyleyin.",
    errTooLong: "Bu metin çok uzun.",
    errSecretText:
      "Metinden şifreleri, anahtarları ve belirteçleri kaldırın. Bir tetikleyicinin asla bunlara ihtiyacı yoktur.",
    errMode: "Uyandığında ne olacağını seçin.",
    errSource: "Olayların nereden geleceğini seçin.",
    errSecret: "İmza sırrını 8 ila 256 karakter arasında girin.",
    errEvents: "En az bir etkinlik seçin.",
    errExpiry: "Ne kadar süre açık kalacağını seçin.",
    failDenied:
      "Olay tetikleyicilerini yalnızca bu bilgisayarın sahibi yönetebilir.",
    failLimit:
      "Bu bilgisayar, etkinlik tetikleyicileri veya zamanlama sınırına ulaştı.",
    failReview:
      "Görev bu düzenleyicinin dışında değişti. Açmadan önce Gözden Geçir'i seçin ve saklayın.",
    failExpired:
      "Bu tetikleyicinin süresi doldu. Düzenleyin ve önce yeni bir uzunluk seçin.",
    failNotFound: "Bu olay tetikleyicisi artık mevcut değil.",
    failInvalid: "Bilgisayar bu ayarları kabul edemedi.",
    failFailed: "Bir şeyler ters gitti. Kod: {{code}}",
  },
  botsPresets: {
    title: "Ön ayardan uygulama ekleme",
    hint: "Bir ön ayar, bir uygulamanın kendi sunucusunun adresini sizin için doldurur. Siz inceleyip Kaydet'e basana kadar hiçbir şey kaydedilmez, oturum açılmaz veya açılmaz.",
    search: "Ön ayarları arayın",
    empty: "Aramanızla eşleşen ön ayar yok.",
    state_offline: "Bu bilgisayar bağlanana kadar ön ayarlar kullanılamaz.",
    state_olderHost:
      "Ön ayarlardan uygulama eklemek için bu bilgisayardaki Amble uygulamasını güncelleyin.",
    state_denied: "Yalnızca bu bilgisayarın sahibi uygulama ekleyebilir.",
    state_loading: "Kayıtlı sunucularınız okunuyor…",
    state_error: "Kayıtlı sunucularınız okunamadı.",
    retry: "Yeniden Dene",
    available: "Mevcut",
    unavailable: "Kullanılamıyor",
    added:
      "{{server}} olarak eklendi. Eklenmesi oturum açmanın işe yaradığını kanıtlamaz.",
    server: "Sunucu: {{host}}",
    auth_oauth: "{{name}} hesabınızla oturum açıyorsunuz.",
    "auth_bearer-token":
      "{{name}} içinde oluşturduğunuz bir erişim belirtecine ihtiyaç var.",
    "auth_api-key":
      "{{name}}'dan alacağınız bir API anahtarına ihtiyacınız var.",
    auth_none: "Oturum açmaya gerek yok.",
    "auth_optional-key":
      "Sağlayıcının sınırları dahilinde, oturum açmadan çalışır. Daha yüksek limitler için, sayfaya API anahtarını ekleyin.",
    reads: "Okunabilir: {{list}}.",
    writes: "Değiştirilebilir: {{list}}.",
    writesOff:
      "Değişiklikler siz onları açana kadar kapalı kalır ve her biri önce sorar.",
    readOnly: "Salt okunur. Bu ön ayar hiçbir değişiklik eylemi sunmaz.",
    add: "Ekle",
    addLabel: "Bir ön ayardan {{name}} ekleyin",
    cap_search: "Ara",
    cap_readWeb: "herkese açık web sayfaları",
    cap_readPages: "sayfalar ve veritabanları",
    cap_readRepositories: "depolar",
    cap_readIssues: "sorunlar ve projeler",
    cap_changePages: "sayfa oluşturma ve düzenleme",
  },
  connectors: {
    title: "Uygulama bağlantıları",
    hint: "Bir uygulamanın kendi sunucusunu bu bilgisayardaki aracılara bağlayın. Oturum açın veya bir anahtar ekleyin. Her araç önce sorar ve değişiklik eylemleri siz izin verene kadar kapalı kalır.",
    search: "Uygulamaları arayın",
    empty: "Aramanızla eşleşen uygulama yok.",
    offline:
      "Bu bilgisayar bağlanana kadar uygulama bağlantıları kullanılamaz.",
    olderHost:
      "Bu listedeki uygulamalara bağlanmak için bu bilgisayardaki Amble uygulamasını güncelleyin.",
    denied: "Yalnızca bu bilgisayarın sahibi uygulamalara bağlanabilir.",
    loading: "Uygulama kataloğu okunuyor…",
    loadError: "Uygulama kataloğu okunamadı. ({{code}})",
    retry: "Yeniden Dene",
    refresh: "Yenile",
    preview:
      "{{name}} satıcının önizlemesinde. Sunucusu değişebilir veya çalışmayı durdurabilir.",
    appRegistration:
      "{{name}}, oturum açmanın çalışabilmesi için satıcıya kaydettiğiniz bir uygulamayı gerektirir.",
    keyAt: "{{host}} konumunda bir anahtar oluşturun.",
    oauthOn: "Tarayıcıda oturum açmayı {{computer}} tarihinde tamamlıyorsunuz.",
    endpoint: "Sunucu: {{host}}",
    "state_not-connected": "Bağlı değil",
    state_pending: "Oturum açma bekleniyor",
    state_connected: "Bağlandı",
    state_unverified: "Bağlandı, test edilmedi",
    "state_needs-sign-in": "Oturum açma gerekli",
    state_failed: "başarısız",
    connect: "Bağlamak",
    connectOAuth: "{{name}} ile oturum aç",
    keyLabel: "{{name}} tuşu",
    keyHint: "Anahtar bu bilgisayarda saklanır ve bir daha asla gösterilmez.",
    clientId: "OAuth istemci kimliği",
    clientSecret: "OAuth istemci sırrı",
    test: "Test",
    refreshSignIn: "Oturum açmayı yenile",
    disconnect: "Bağlantıyı kes",
    remove: "Kaldır",
    removeConfirmTitle: "{{name}} kaldırılsın mı?",
    removeConfirmBody:
      "Bu, kaydedilen anahtarı veya jetonu siler ve bu ekranda eklenen sunucuyu kaldırır. Elle kayıt olduğunuz bir sunucuda tutulur.",
    actionDone: "{{name}}: {{state}}",
    errorWithCode: "Bir şeyler ters gitti ({{code}}).",
    testUnsupported:
      "Bu uygulamanın belgelenmiş bir test adresi yok. Kaydedilmiş bir anahtar doğrulanmadı.",
    testFailed: "Test başarılı olmadı.",
    openAccount: "Hesap ve paylaşılan bağlantılar",
    openAgentTools: "Aracı araçları",
    showAll: "Tümünü göster {{count}}",
    docs: "Satıcı kurulum kılavuzu",
    appCommandTag: "Uygulama",
    appCommandHint: "<ne yapmalı>",
    appCommandReady: "Bu sohbette {{name}} kullanın",
    appCommandReload: "{{name}} kullanmak için bu aracıyı yeniden yükleyin",
    appCommandNotRunning: "{{name}} kullanmak için bu sohbeti başlatın",
    appCommandReloadError:
      "Bu sohbet {{name}} bağlanmadan önce başladı. Temsilciyi sekme menüsünden yeniden yükleyin ve ardından tekrar gönderin. Mesajınız saklanmaktadır. ({{code}})",
    appCommandNotRunningError:
      "Bu sohbet çalışmıyor, dolayısıyla Amble, {{name}} olup olmadığını anlayamıyor. Başlatmak için herhangi bir mesaj gönderin, ardından tekrar /{{command}} tuşunu kullanın. Mesajınız saklanmaktadır. ({{code}})",
    toolsHeading: "Araçlar",
    toolsListOnly:
      "{{name}} sunucusunun temsilcileri neler sunuyor? Bu liste hiçbir şeyi çalıştırmaz ve hiçbir onayı değiştirmez.",
    toolsSearch: "Arama araçları",
    toolsSearchClear: "Araç aramasını temizle",
    toolsLoading: "{{name}} kaynağından araçlar okunuyor…",
    toolsEmpty: "{{name}} sunucusu hiçbir araç bildirmiyor.",
    toolsNoMatch: "Aramanızla eşleşen araç yok.",
    toolsPartial:
      "{{count}} araç gösteriliyor. Sunucuda daha fazlası var veya bazıları gösterilemedi.",
    toolsOffline: "Takım listesi {{computer}} bağlandığında kullanılabilir.",
    toolsOlderHost:
      "Bu uygulamanın araçlarını görmek için {{computer}}'da Amble'ü güncelleyin.",
    toolsError: "Araçlar listelenemedi. ({{code}})",
    modeOauth: "Giriş yap",
    modeKey: "Bir anahtar kullanın",
    modeLabel: "Nasıl bağlanılır",
    waitingHint:
      "Tarayıcıda oturum açmayı {{computer}} tarihinde tamamlayın. Bu sayfa kendi kendine güncellenmektedir.",
    reconnectOauth:
      "{{name}}'da oturum açma işleminiz sona erdi veya başarısız oldu. Kullanmaya devam etmek için tekrar oturum açın.",
    reconnectKey:
      "{{name}} kaydedilen anahtarı kabul etmedi. Bu uygulamayı kullanmaya devam etmek için değiştirin.",
    connectedHint:
      "Bağlı. {{computer}} üzerindeki temsilciler {{name}} kullanabilir ve Amble her eylemden önce sorar.",
    checkSignIn: "Oturum açmayı kontrol edin",
    signInAgain: "Tekrar Giriş Yap",
    replaceKey: "Anahtarı değiştir",
    testConnection: "Bağlantıyı test et",
    startOver: "Baştan başla",
    cancelSignIn: "Oturum açmayı iptal et",
    moreActions: "Daha fazla işlem",
    disconnectConfirmTitle: "{{name}} bağlantısı kesilsin mi?",
    disconnectConfirmBody:
      "Bu işlem, bu bilgisayardaki kayıtlı anahtarı veya oturum açma bilgilerini siler. Temsilciler siz tekrar bağlanana kadar {{name}} kullanamaz.",
    stepVendorTitle: "Satıcının ne istediğini kontrol edin",
    stepClientTitle: "OAuth istemcisi oluşturma",
    stepClientGoogle:
      "Google Cloud Console'da Masaüstü uygulaması türünde bir OAuth istemcisi oluşturun. Amble yerel bir adres aracılığıyla oturum açtığından Web uygulaması istemcisi çalışmaz.",
    stepClientGeneric:
      "Satıcıya bir OAuth uygulaması kaydedin. Sorulursa bir masaüstü veya yerel adres türü seçin ve aşağıdaki yönlendirme adresine izin verin.",
    redirectLabel: "Adresi yönlendir",
    redirectNote:
      "Amble oturum açtığınızda ücretsiz bir yerel bağlantı noktası seçer. Yerel adresleri kabul eden satıcılar bağlantı noktasını dikkate almaz.",
    copy: "Kopyala",
    copied: "Kopyalandı",
    stepCredentialsTitle: "İstemci kimliğini yapıştırın",
    clientSecretHint: "Yalnızca satıcı bir sır verdiyse sırrı ekleyin.",
    stepSignInTitle: "Giriş yap",
    stepKeyCreateTitle: "Bir anahtar oluşturun",
    stepKeyPasteTitle: "Anahtarı yapıştırın",
    openConsole: "{{host}}'ı aç",
    permissionsHeading: "Temsilciler neler yapabilir?",
    permissionsAsk:
      "Amble her eylemden önce sorar. Bir şeyleri değiştiren eylemler, siz izin verene kadar devre dışı kalır.",
    perm_read: "Okuyun ve arayın",
    perm_write: "Oluşturun ve değiştirin",
    perm_delete: "Sil",
    perm_send: "Senin için gönder",
    perm_share: "Başkalarıyla paylaşın",
    perm_pay: "Parayı taşı",
    perm_credential_change: "Kimlik bilgilerini değiştir",
    perm_miscellaneous: "Diğer eylemler",
    detailsShow: "Ayrıntıları göster",
    detailsHide: "Ayrıntıları gizle",
    scopesHeading: "Oturum açma sırasında erişim istendi",
    scopeOther: "Diğer erişim: {{scope}}",
    scope_gmail_readonly: "Postanızı okuyun",
    scope_gmail_compose: "Taslaklar oluşturun ve posta gönderin",
    scope_gmail_modify: "Etiketleri değiştirin ve postaları taşıyın",
    scope_drive_readonly: "Drive dosyalarınızı görün",
    scope_drive_file: "Bu uygulamanın oluşturduğu veya açtığı dosyalar",
    scope_calendar_calendarlist_readonly: "Takvim listenizi görün",
    scope_calendar_events_freebusy: "Ne zaman boş veya meşgul olduğunuzu görün",
    scope_calendar_events_readonly: "Etkinliklerinizi okuyun",
    scope_calendar_events: "Etkinlik oluşturma ve değiştirme",
    cardConnect: "Bağlamak",
    popular: "Popüler",
    stepClientGoogleFixed:
      "Google Cloud Console'da Web uygulaması veya Masaüstü uygulaması türünde bir OAuth istemcisi oluşturun. Bir Web uygulaması için aşağıdaki adresi yetkili yönlendirme URI olarak ekleyin.",
    redirectFixedNote:
      "Bu tam adresi satıcıya kaydedin. Oturum açtığınızda bağlantı noktasının {{computer}} üzerinde boş olması gerekir.",
    callbackPortLabel: "Sabit dönüş portu (isteğe bağlı)",
    callbackPortHint:
      "Boş bırakın ve Amble boş bir bağlantı noktası seçer. Satıcının tam bir iade adresine ihtiyacı olduğunda bir tane ayarlayın.",
    callbackPortInvalid: "1024'ten 65535'e kadar bir tam sayı kullanın.",
    keptClient: "Daha önce girdiğiniz istemciyi {{clientId}} kullanarak.",
    useDifferentClient: "Farklı bir istemci kullan",
    errors_MCP_OAUTH_PORT_BUSY:
      "Bu dönüş portu zaten kullanımda. Onu kullananı kapatın veya başka bir bağlantı noktası seçin ve adresi satıcıyla güncelleyin.",
    errors_MCP_OAUTH_PORT_INVALID:
      "Dönüş portu 1024 ila 65535 arasında bir tam sayı olmalıdır.",
  },
  botsLearning: {
    switch: "Sohbetlerimden öğrenin",
    hint: "Varsayılan olarak kapalıdır. Açıldığında, aşağıdaki programa göre ayrı bir öğrenme görüşmesi yürütülür ve Gözden Geçirilen öğrenim altında gözden geçirmeniz için anılar ve beceriler önerilir. Hiçbir zaman hiçbir şeyi kendisi onaylamaz.",
    needsSetup:
      "Bunu açmak için aşağıdan bir öğrenme görüşmesi ve program seçin, ardından kurulumu kaydedin.",
    confirmTitle: "Sohbetlerimden mi öğreneceksin?",
    confirmMessage:
      "Programına göre, ayrı bir öğrenme sohbeti bunun için arşivlediğiniz araştırma notlarını okur Bot ve anılar ve beceriler önerir. Her birini onaylıyor veya reddediyorsunuz. Onayınız olmadan hiçbir şey değişmez.",
    confirmOn: "Aç",
    failed: "Öğrenme planı değiştirilemedi. Hiçbir şey değişmedi.",
  },
  botsTeach: {
    title: "Bunu öğret Bot",
    hint: "Bir görevi tanımlayın veya gerçekleştirdiğiniz adımları yapıştırın. Bot bunu aşağıda inceleyeceğiniz tekliflere dönüştürür. Siz birini onaylayana kadar hiçbir şey değişmez ve Bot kendisininkini onaylayamaz.",
    modeDescribe: "Açıkla",
    modeSteps: "Adımlarımı yapıştır",
    wantLabel: "Ne olmalı?",
    wantAny: "Bırakın Bot karar versin",
    wantFact: "Bir gerçek",
    wantSkill: "Bir beceri",
    wantInstruction: "Bir talimat",
    titleLabel: "Ad (isteğe bağlı)",
    textLabel: "Ne öğrenmeli?",
    stepsLabel: "Attığınız adımlar",
    counter: "{{count}} / {{max}} karakter",
    secret:
      "Bu bir şifre, anahtar veya jeton içeriyor gibi görünüyor. Onu kaldırın ve bunun yerine Bot'un sizden bunu nerede isteyeceğini söyleyin. (BOT_TEACH_SECRET)",
    tooLong: "Öğretmeyi {{max}} karakterle sürdürün. (BOT_TEACH_TEXT_TOO_LONG)",
    titleTooLong:
      "Adı {{max}} karakterden oluşacak şekilde tutun. (BOT_TEACH_TITLE_TOO_LONG)",
    needResearch:
      "Öğretmeden önce Erişim ve izinler altında Araştırma kayıtlarına izin verin.",
    needLearning:
      "Öğretmeden önce Erişim ve izinler altında İncelenen öğrenim tekliflerine izin ver.",
    needEnrollment:
      "Bu konuşma öğrenmeye kayıtlı değil. Öğrenmeye izin verilen yeni, boş bir konuşmadan öğretin.",
    needMemory:
      "Açık uzman hafızaları kapalı olduğundan gerçekleri inceleyebilir ancak izin verene kadar kaydedemezsiniz.",
    limits: "En fazla {{count}} teklif bir öğretiden gelir.",
    prepare: "Öğretme talebini hazırlayın",
    prepared:
      "Gönderilmemiş Amble bestecide hazırlanan öğretim isteği. İnceleyip oraya gönderin. Teklifler aşağıda Gözden geçirilen öğrenim altında görünür ve siz bir teklifi onaylayana kadar hiçbir şey değişmez.",
    failed:
      "Öğretim talebi hazırlanamadı. Metniniz hâlâ burada. (BOT_KNOWLEDGE_UNAVAILABLE)",
    recStart: "Adımlarımı kaydet",
    recHint:
      "Siz duruncaya kadar bu sekmeye tıkladığınız ve yazdıklarınızı kaydeder. Şifreler, kart numaraları, jetonlar ve diğer hassas alanlar asla kaydedilmez. Bunu öğret Bot bölümündeki adımları gözden geçirip bunları kendiniz gönderene kadar hiçbir şey gönderilmez veya öğrenilmez. İnceleme metninde yazdıklarınız veya seçtiğiniz şey, değer olarak değil, yalnızca alanın adını taşıyan bir yer tutucu olarak gösterilir.",
    recIndicator: "Kayıt",
    recCount: "şu ana kadar {{count}} adım",
    recStop: "Kaydı durdur",
    recFailed: "Bu işe yaramadı. Hiçbir şey kaydedilmedi. ({{code}})",
    recDone:
      "{{count}} adım kaydedildi. Bunları gözden geçirmek ve Bot cihazınıza göndermek için Bunu Öğret Bot'i (Bilgi, Öğrenme sekmesi) açın.",
    recDoneCut:
      "{{count}} adım kaydedildi. Kayıt sınırına kadar kesildi. İncelemek için Bunu Öğret Bot (Bilgi, Öğrenme sekmesi) öğesini açın.",
    recDiscard: "Kaydı sil",
    recReady:
      "{{count}} adımlarını Bot tarayıcısına kaydettiniz. Bunları inceleyip düzenleyin ve ardından isteği hazırlayın.",
    recUse: "Kaydedilen adımlarımı kullan",
    recUsed:
      "Kaydedilen adımlar eklendi. Talebi hazırlamadan önce bunları inceleyin. İçlerindeki sayfa metni güvenilir değil ve çalıştırılmadı.",
  },
  agentBrowserPreview: {
    title: "Tarayıcıyı kullanıyor",
    open: "Sekmeyi aç",
    enlarge: "Önizlemeyi büyüt",
    shrink: "Önizlemeyi küçült",
    hide: "Tarayıcı önizlemesini gizle",
    secret: "Bir parola alanına odaklanıldığında gizlenir",
    noPicture: "Bu tarayıcıdan resim yok",
  },
  browserAgentAccess: {
    label: "Yalnızca izin verdiğim aracılar tarayıcıyı kullanabilir",
    hintAll:
      "Tarayıcı araçları açıkken her temsilci Amble tarayıcısını kullanabilir.",
    hintListed:
      "Yalnızca aşağıda listelenen aracılar ve çalışma alanları Amble tarayıcısını kullanabilir.",
    listLabel: "İzin verilen aracılar ve çalışma alanları",
    listHelp:
      "Her satıra bir tane, aracı:ID veya çalışma alanı:ID olarak. Başka bir aracının oluşturduğu bir aracıya, kendisi veya çalışma alanı listelenmediği sürece izin verilmez.",
    placeholder: "çalışma alanı:çalışma alanı kimliğim",
    confirmTitle: "Her temsilcinin tarayıcıyı kullanmasına izin verilsin mi?",
    confirmMessage:
      "Bu bilgisayardaki her aracı, diğer aracıların oluşturduğu aracılar dahil, Amble tarayıcısını kullanabilecektir.",
    confirmAction: "Tüm aracılara izin ver",
    invalid: "Okunamadı: {{lines}}. Aracı:ID veya çalışma alanı:ID kullanın.",
    status: {
      loading: "Yükleniyor…",
      saved: "Kaydedildi.",
      failed: "Ev sahibine ulaşılamadı.",
    },
  },
  botsKnowledge: {
    researchSourcesNote:
      "Kaynaklar acente tarafından rapor edilir. Bunları bağımsız olarak doğrulanmış kanıt olarak değil, referans veri olarak değerlendirin.",
    researchStartTitle: "Bir araştırma görevi başlatın",
    researchStartHint:
      "Bir soru sorun. En fazla üç konu sorgusu ve en fazla beş genel kaynak URL ekleyebilirsiniz. Amble gönderilmemiş sohbetinizde isteği hazırlar; inceleyip gönderiyorsunuz.",
    researchSavedTitle: "Kaydedilen araştırma",
    researchEmpty:
      "Henüz kayıtlı araştırma yok. Yukarıda bir görevi başlatın; Bir temsilcinin kayıtlarını araştırın burada görünür.",
    researchShowDetails: "Ayrıntıları göster",
    researchHideDetails: "Ayrıntıları gizle",
    researchSourceCount: "Kaynaklar: {{count}}",
    researchSourcesHeading:
      "Kaynaklar (temsilci tarafından bildirilen referans verileri)",
    outcomeComplete: "Tamamlamak",
    outcomePartial: "Kısmi",
    outcomeFailed: "başarısız",
    outcomeCancelled: "İptal edildi",
    stateLoading: "Kayıtlar yükleniyor…",
    stateDeniedHeadline: "Bu kayıtlara erişim reddedildi",
    stateDeniedNext:
      "Bu konuşmanın hala Space'e Bots erişimi olup olmadığını kontrol edin, ardından yenileyin.",
    stateUnavailableHeadline: "Kayıtlar kullanılamıyor",
    stateUnavailableNext:
      "Bu bilgisayar yanıt vermedi. Çevrimiçi olduğunu ve çalıştığını kontrol edin Amble, ardından yenileyin.",
    stateStaleHeadline: "Daha önceki kayıtlar gösteriliyor",
    stateStaleNext:
      "En son yenileme başarısız olduğundan gördükleriniz güncel olmayabilir. Tekrar denemek için yenileyin.",
    stateFailedHeadline: "Kayıtlar yüklenemedi",
    stateFailedNext: "Hiçbir şey değişmedi. Tekrar denemek için yenileyin.",
    memoryOffTitle: "Bellek kapalı",
    memoryOffDetail:
      "Bellek varsayılan olarak kapalıdır. Kapalıyken yeni oturumların başlangıcında hiçbir şey kaydedilmez veya uygulanmaz. Bunu açmak anılar eklemenizi sağlar; yine de her birini onaylıyorsunuz.",
    memoryOnTitle: "Bellek açık",
    memoryOnDetail:
      "Kaydedilen anılar yeni oturumların başlangıcında uygulanır. Erişim ve izinler altında belleği kapatabilirsiniz.",
    memoryTurnOn: "Belleği aç",
    memoryWhat:
      "Bir anı, yeni oturumların başlangıcında uygulanan kalıcı bir olgudur. Bunun için bu bilgisayara kaydedildi Bot. Birinin kaldırılması geçmiş konuşmaların gönderilmesini geri alamaz.",
    memoryEmpty:
      "Henüz anı yok. Bir anı, yeni oturumların başlangıcında uygulanan kalıcı bir olgudur. Her birini onaylıyorsunuz; acenteler yalnızca teklifte bulunabilir.",
    memoryLoading: "Anılar yükleniyor…",
    memoryNoMatch: "Hiçbir anı eşleşmiyor.",
    memorySearch: "Anıları ara",
    memoryAddTitle: "Bir anı ekleyin",
    memoryEditTitle: "Belleği düzenle",
    memoryEditHint:
      "{{revision}} revizyonunu düzenliyorsunuz. İlk önce kaydetme, siz açtığınızdan beri kimsenin değiştirmediğini kontrol ediyor.",
    memoryAdd: "Bellek ekle",
    memorySaveChanges: "Değişiklikleri kaydet",
    memoryCancelEdit: "Düzenlemeyi iptal et",
    memoryEdit: "Düzenle",
    memoryRemove: "Kaldır",
    memoryAdded: "Bellek eklendi.",
    memorySaved: "Bellek kaydedildi.",
    memorySavedTitle: "Kaydedilen anılar ({{count}})",
    memoryScope: "Kapsam: {{bot}}, bu bilgisayarda",
    removeConfirmTitle: "Bellek kaldırılsın mı?",
    removeConfirmMessage:
      "Bu, bunun Bot gelecekte geri çağrılmasını durdurur. Daha önce gönderilen istekler konuşmalarında kalır.",
    conflictTitle: "Bu anı siz düzenleme yaparken değişti",
    conflictChecking: "Şimdi nelerin kaydedildiği kontrol ediliyor…",
    conflictBody:
      "Önce başka bir değişiklik kaydedildi ve artık {{revision}} revizyonudur. Metniniz hâlâ aşağıdaki formdadır ve üzerine hiçbir şey yazılmamıştır.",
    conflictGone:
      "Bu hafıza, kaydetmenizden önce kaldırıldı. Metniniz hâlâ aşağıdaki formdadır ve hiçbir şey kaybolmamıştır.",
    conflictSavedNow: "Şimdi kaydedildi:",
    conflictKeepMine: "Metnimi sakla",
    conflictKeepNotice:
      "Metniniz tutulur ve artık en son sürüme göre oluşturulur. Gözden geçirin ve ardından Değişiklikleri kaydet'i seçin.",
    conflictSaveAsNew: "Benimkini yeni bir anı olarak kaydet",
    conflictSaveAsNewNotice:
      "Metniniz yeni bir anı taslağı olarak saklanır. Kaydetmek için Bellek ekle'yi seçin.",
    conflictDismiss: "Kapat",
    conflictRemoveTitle: "Bu hafıza kaldırılmadan önce değişti",
    conflictRemoveBody:
      "Artık {{revision}} revizyonu olduğundan kaldırılmadı. Geçerli sürümü inceleyin ve hâlâ istiyorsanız tekrar kaldırın.",
    conflictRemoveGone:
      "Bu bellek zaten kaldırılmıştı. Yapacak başka bir şey yok.",
    conflictReview: "Kaydedilen anıları gözden geçirin",
    learningLoading: "Öğrenim durumu yükleniyor…",
    learningUnavailableHeadline: "Öğrenim durumu kullanılamıyor",
    learningUnavailableDetail:
      "Bu görüşmenin kayıtları yüklenemedi. Tekrar denemek için yenileyin.",
    learningHostHeadline: "Öğrenme bu bilgisayarda kullanılamıyor",
    learningHostDetail:
      "Bu bilgisayar bir konuşmanın yeni olduğunu doğrulayamadı, dolayısıyla öğrenmedeki konuşmaları kaydedemiyor. Bu bilgisayarda Amble'yi güncelleyin veya yeniden bağlayın, ardından yeni bir öğrenme görüşmesi başlatın.",
    learningOffHeadline: "Öğrenme kapalı",
    learningOffEnrolledDetail:
      "Erişim ve izinler altında İncelenen öğrenim tekliflerinin kullanılmasına izin verin.",
    learningOffLateDetail:
      "Bu konuşma öğrenmeden başladı ve kayıt daha sonra değiştirilemez. Kanıt toplamak ve teklifler almak için yeni bir öğrenme görüşmesi başlatın.",
    learningNotEnrolledHeadline: "Kayıtlı değil",
    learningNotEnrolledDetail:
      "Bu görüşme başladığında kaydedilmedi ve kayıt daha sonra değiştirilemez. Kanıt toplamak ve teklifler almak için yeni bir öğrenme görüşmesi başlatın.",
    learningEnrolledHeadline: "Kayıtlı",
    learningEvidence: "Kanıt ele geçirildi",
    learningNoEvidence: "Henüz kanıt yok",
    learningWaiting: "İncelemenizi bekliyorum: {{count}}",
    learningNoneWaiting: "Bekleyen teklif yok",
    startLearning: "Yeni bir öğrenme görüşmesi başlatın",
    startLearningHint:
      "Öğrenmenin açık olduğu bu Bot ile boş bir görüşme açar. Hiçbir şey gönderilmedi ve bu görüşme değişmedi.",
    startLearningOpened:
      "Yeni bir boş konuşma hazır. Öğrenmeye başlamak için ilk mesajınızı oraya gönderin.",
    startLearningPolicyOff:
      "Bunun için öğrenme kapalıdır Bot. Bot ayarlarında İncelenen öğrenim önerileri'ni açın ve tekrar deneyin.",
    startLearningFailed: "Yeni bir görüşme açılamadı.",
    proposalsWaitingTitle: "İncelemenizi bekliyorum",
    proposalsHistoryTitle: "Tarih",
    proposalsEmpty:
      "Henüz öğrenme teklifi yok. Bir temsilcinin incelemeniz için burada beklediği teklifler.",
    proposalApprove: "Onayla",
    proposalReject: "Reddet",
    decisionPending: "bekliyor",
    decisionApproved: "Onaylı",
    decisionRejected: "Reddedilmiş",
    kindMemory: "Bellek",
    kindSkill: "Beceri taslağı",
    approveMemoryConsequence:
      "Onaylamak, tam olarak bu metni bu bilgisayarda bir bellek olarak kaydeder. Reddetmek hiçbir şeyi kurtarmaz.",
    approveSkillConsequence:
      "Onaylamak yalnızca bu taslağı kabul eder. Bunu uygulamak beceri gözden geçiriciyi açar. Reddetmek hiçbir şeyi kurtarmaz.",
  },
  botsSettings: {
    title: "Botlar",
    scope: "Bu ayarlar {{host}} üzerindeki Bot görüşmeye uygulanır",
    activity: "Bu bilgisayardaki tümü Bots",
    connections: "Bağlantılar",
    botConnections: "Bot bağlantı",
    modeOff: "Asla",
    modeAsk: "Her zaman sor",
    modeAllowed: "Her zaman izin ver",
    hostOffHint: "Bots, Bot araçları aracılığıyla bağlantıları kullanamıyor",
    hostAskHint:
      "Daha önce izin verdiğiniz kullanımlar da dahil olmak üzere her kullanım onayınızı bekler",
    hostAllowedHint:
      "Her Bot yalnızca kendisi için etkinleştirdiğiniz şeyi kullanır. Hassas eylemler hala soruyor",
    scopeNote:
      "Yeni Bot sohbetler, saatler ve bağlantılı Slack ileti dizileri de dahil olmak üzere, Amble'nin Bot araçları aracılığıyla Bots kullandığı bağlantıları kapsar. Bir Bot sohbet, o sohbetin izin modu altında kendi aracı yazılımının kendi araçlarını da kullanabilir. Bu ayarlar bunu değiştirmez.",
    available: "Bots'de mevcut",
    blocked: "Hiçbir zaman, her Bot",
    unsupported: "Bots henüz bu tür bir bağlantıyı kullanamıyor",
    noConnections: "Bu bilgisayarda bağlantı yok",
    manageConnections: "Bağlantıları yönet",
    open: "Aç",
    computer: "Bilgisayar",
    browser: "Tarayıcı erişimi",
    browserOn:
      "Her temsilci için açık. Bots yalnızca Amble'nin yerleşik tarayıcısında göz atın",
    browserOff: "Her temsilci için kapalı",
    eachBot: "Her biri Bot",
    noBots: "Henüz Bots yok",
    openBots: "Bots'yi aç",
    unnamed: "Yeni Bot",
    unknownBot: "Bot bu bilgisayarda kayıtlı",
    summary: "Bağlantılar: {{mode}}. Açık: {{count}}",
    botOffHint: "Bu Bot, Bot araçları aracılığıyla bağlantıları kullanamaz",
    botAskHint: "Bunun Bot tarafından her kullanımı onayınızı bekliyor",
    botAllowedHint:
      "Bu Bot, onun için açtığınız şeyi kullanır. Hassas eylemler hala soruyor",
    computerOff:
      "Bu bilgisayar Hiçbir zaman olarak ayarlı olduğundan bu Bot onları kullanamaz",
    computerAsk: "Bu bilgisayar her zaman, Bot neye izin veriyorsa onu soruyor",
    botServerOn: "Bunun için açık Bot",
    botServerOff: "Bunun için kapalı Bot",
    botServerNotSetUp:
      "Bunun için ayarlanmadı Bot. Bunu Bot'un Bağlantılar sayfasından ekleyin",
    openBotSettings: "Bot ayarlarını aç",
    openBotSettingsHint:
      "Bilgisayar kuralları, programlar, Spaces, hafıza ve daha fazlası",
    defaults: "Bu cihazdaki varsayılanlar",
    newChats: "Bu cihazdan yeni sohbetler",
    loading: "Yükleniyor…",
    saving: "Kaydediliyor…",
    offline: "Bot ayarlarını değiştirmek için bu bilgisayara bağlanın",
    update:
      "Burada Bot bağlantı kurmak için bu bilgisayardaki Amble'yi güncelleyin",
    failed: "Bot bağlantı ayarları okunamadı ({{code}})",
    retry: "Yeniden Dene",
    conflict:
      "Bu ayarlar başka yerde değişti. Bunları inceleyin ve tekrar deneyin ({{code}})",
    saveFailed:
      "Kaydedilemedi. Bilgisayarın mevcut ayarları gösterilir ({{code}})",
  },
  idleChatUnload: {
    title: "Boş sohbetleri kaldır",
    hint: "Boşta kalan sohbetlerin aracı yazılımını kapatarak bu bilgisayardaki belleği boşaltın. Kaydedilen sohbetler bir sonraki mesajınızda devam eder.",
    off: "Kapalı",
    minutes: "{{count}} dakika",
    unloaded: "Sohbet bellekten kaldırıldı.",
    retained:
      "Boşaltılmadı. Sohbet meşgul, giriş bekleniyor veya devam eden bir çalışma var.",
    failed: "Bu sohbet kaldırılamadı. Tekrar deneyin.",
    action: "Bellekten kaldır",
  },
  scheduleForm: {
    makeChanges: "Bu programı kaydetmek için görevi veya tempoyu değiştirin.",
    chooseHost: "Bu programı oluşturmak için bir bilgisayar seçin.",
    chooseProject: "Bu zamanlamayı oluşturmak için bir proje seçin.",
    chooseAgent: "Bu programı oluşturacak bir temsilci seçin.",
    describeTask: "Zamanlanacak görevi açıklayın.",
    chooseWorkspace: "Kullanılabilir bir çalışma alanı seçin.",
    chooseModel: "Mevcut bir model seçin.",
    checkCadence: "Program temposunu kontrol edin.",
    availability:
      "Görev çalıştırıldığında bilgisayarınız kullanılabilir durumda olmalıdır.",
  },
  "Add a task": "Görev ekle",
  "Needs attention": "İlgilenmeniz gerekiyor",
  Completed: "Tamamlandı",
  "Remove bot from project": "Botu projeden kaldır",
  clientPreview: {
    savedApp: {
      forgetRefreshFailed:
        "Kaydedilen uygulama kaldırıldı. Bu görünümü güncellemek için uygulama listesini yenileyin.",
      forgetAction: "Bu cihazdaki uygulamayı unut",
      forgetTitle: "Bu cihazda {{appName}} unutulsun mu?",
      forgetMessage:
        "Bu kayıtlı uygulamayı bu cihazdan kaldırın. Ana bilgisayar erişimi, diğer uygulamalar ve bilgisayar eşleştirmeleri değişmeden kalır. Davetiye ile tekrar ekleyebilirsiniz.",
      forgetConfirm: "Uygulamayı unut",
      cancel: "Vazgeç",
      forgetDenied:
        "Bu kaydedilen uygulama burada unutulamaz. Uygulama listesini yenileyin ve tekrar deneyin.",
      forgetUnavailable:
        "Bu cihazdaki kayıtlı uygulamayı unutmak için Amble uygulamasını güncelleyin.",
      forgetStorageFailed:
        "Kaydedilen uygulama kaldırılamadı. Bu cihazın kilidini açın ve tekrar deneyin.",
      forgetFailed:
        "Kaydedilen uygulama kaldırılamadı. Uygulama listesini yenileyin ve tekrar deneyin.",
    },
  },
  orchestrate: {
    title: "Orkestre etmek",
    renderError:
      "Orkestra açılamadı. Bu iletişim kutusunu kapatın ve tekrar deneyin. Sohbetiniz hâlâ mevcut.",
    cancel: "Vazgeç",
    saveAsDefault: "Varsayılan olarak kaydet",
    modeHeading: "Bu nasıl yürümeli?",
    changeMode: "Değiştir",
    taskLabel: "Görev",
    attachmentsTravel_one:
      "Bu sohbetin {{count}} eki çalıştırmayla birlikte seyahat eder.",
    attachmentsTravel_other:
      "Bu sohbetin {{count}} eki çalıştırmayla birlikte seyahat eder.",
    attachmentsStayInChat_one:
      "Bu mod görev metnini kullanır. Bu sohbetin {{count}} eki sohbette kalır.",
    attachmentsStayInChat_other:
      "Bu mod görev metnini kullanır. Bu sohbetin {{count}} eki sohbette kalır.",
    attachmentsUnsupported_one:
      "Bu mod, bu sohbetin {{count}} ekini taşıyamaz. Kaldırın veya Bu bilgisayarda kullanın.",
    attachmentsUnsupported_other:
      "Bu mod, bu sohbetin {{count}} eklerini taşıyamaz. Bunları kaldırın veya Bu bilgisayarda kullanın.",
    section: {
      whereItRuns: "Nerede çalışıyor",
      models: "Modeller",
      project: "Proje",
    },
    mode: {
      local: {
        title: "Bu bilgisayarda",
        description: "Bu sohbetin temsilcisi burada yardımcılara başlıyor.",
        unavailableNoChat: "Yardımcıları başlatmak için bir sohbet açın.",
      },
      crossHost: {
        title: "Bilgisayarlar arasında",
        description: "Tek bilgisayar planları; diğerleri parça yapar.",
        unavailableNoComputer:
          "Bunu kullanmak için başka bir bilgisayarı eşleştirin.",
      },
      remoteAgent: {
        title: "Uzak temsilci burada",
        description: "Bu projede başka bir bilgisayardaki model çalışıyor.",
      },
    },
    task: {
      local: "Bu sohbetin temsilcisi yardımcılarla ne üzerinde çalışmalı?",
      crossHost: "Koordinatör bilgisayarlar arasında neyi bölüştürmelidir?",
      remoteAgent: "Bu projede uzak model ne üzerinde çalışmalı?",
    },
    local: {
      mainAgentLabel: "Ana temsilci",
      mainAgentHint: "Mevcut sohbetiniz işi planlar ve yardımcıları başlatır.",
      noModel: "Bu sohbetin kullandığı model.",
      noChatAgent: "Yardımcıları başlatmak için bir sohbet açın.",
      taskRequired: "Önce görevi tanımlayın.",
      agentBusy:
        "Bu temsilci meşgul. Dönüşün bitmesini bekleyin veya durdurun.",
      nativeCommandHelpers:
        "Yerel komutlar kayıtlı yardımcı modelleri kullanır. Bu modelleri geri yükleyin, bu seçeneği varsayılan olarak kaydedin veya bunun yerine bir görevi tanımlayın.",
      helperModelsHint: "Yardımcılar bu bilgisayarda bu modellerle başlar.",
      noHelperModels:
        "Hiçbir yardımcı model kaydedilmedi. Ana temsilci yardımcıları kendi sağlayıcısından seçecektir.",
      noProviders: "Bu bilgisayardaki hiçbir sağlayıcı henüz hazır değil.",
      removeHelper: "Yardımcı modeli kaldır {{model}}",
      startHelpers: "Yardımcıları başlat",
    },
  },
  remoteAgent: {
    modelFromLabel: "Modeli:",
    modelFromHint:
      "Model diğer bilgisayarda çalışır; dosya araçları burada çalışır.",
    chooseComputer: "Bir bilgisayar seçin",
    chooseModelHint: "Bir model seçin",
    noOtherComputer: "Buna başka hiçbir bilgisayar bağlı değil.",
    noUsableComputer:
      "Modellerini kullanmak için başka bir bilgisayarda model paylaşımını açın.",
    noProject: "Önce bu bilgisayarda bir proje açın.",
    selectionLimit: "Bu bilgisayarda zaten maksimum 32 uzak model var.",
    selectionSaveFailed: "Bu model bu bilgisayara kaydedilemedi.",
    savingSelection: "Model bu bilgisayara kaydediliyor…",
    capabilityNote:
      "Bu projedeki dosyaları okuyabilir, düzenleyebilir ve oluşturabilir. Terminal komutları henüz uzak modellerde mevcut değildir.",
    start: "Uzak aracıyı başlat",
    state: {
      ready: "Modelleri paylaşma",
      loading: "Modelleri kontrol ediliyor…",
      offline:
        "Çevrimdışı · modellerini kullanmak için bu bilgisayarı yeniden bağlayın",
      unsupported: "Modelleri paylaşmak için güncelleme gerekiyor",
      denied: "Bu bilgisayarda model paylaşımı kapalı",
      noRunnableModel: "Henüz hiçbir model burada bir temsilci başlatamaz.",
    },
    stateSuffix: {
      ready: "Modelleri paylaşma",
      loading: "Denetleniyor…",
      offline: "Çevrimdışı",
      unsupported: "Güncelleme gerekiyor",
      denied: "Paylaşım kapalı",
    },
    blocked: {
      hostUnsupported:
        "Başka bir bilgisayardaki modeli çalıştırmak için bu bilgisayarı güncelleyin.",
      hostDisconnected: "Uzak aracıyı başlatmak için bu bilgisayara bağlanın.",
      noComputer:
        "Orada çalışan bir modeli kullanmak için başka bir bilgisayarı eşleştirin.",
      noSharing: "Diğer bilgisayarda model paylaşımını açın.",
      noTask: "Önce görevi tanımlayın.",
      chooseComputer: "Modeli sağlayan bilgisayarı seçin.",
      chooseModel: "O bilgisayardan bir model seçin.",
      modelNotSaved:
        "Bu model bu bilgisayara kaydediliyor. Birazdan tekrar deneyin.",
    },
    runsOnLabel: "Devam ediyor",
    chooseProject: "Bir proje seçin",
    searchProjects: "Proje ara",
    noMatchingProjects: "Eşleşen proje yok.",
    noSharingDetail: "Henüz hiçbir bilgisayar bununla model paylaşmıyor.",
  },
  localApps: {
    open: "Uygulamayı aç",
    start: "Uygulamayı başlat",
    actionFor: "{{action}}: {{name}}",
    openInStudio: "Studio'da aç",
    unavailableProject: "Bu proje şu anda bu bilgisayarda kullanılamıyor.",
    empty: "Bu projenin henüz önizlenecek uygulaması yok.",
    setUp: "Başlatma komutlarını ayarlama",
    nativeNote:
      "Masaüstü uygulamaları kendi pencerelerinde açılır. Amble halihazırda çalışan birini öne getiremez.",
    showDesktop: "Masaüstünü ve kayıtlı uygulamaları göster",
    backToApps: "Uzak Masaüstüne Geri Dön",
    status: {
      unavailable: "Kullanılamıyor",
      stopped: "Durduruldu",
      running: "Kendi penceresinde çalışıyor",
      ready: "Hazır",
      checking: "Hazır olup olmadığı kontrol ediliyor",
      notReady: "Koşuyor, hazır değil",
      private: "Özel bir görünüm açar",
    },
    chooseHost: {
      message: "Görüntülemek için bir bilgisayar seçin.",
      action: "Bir bilgisayar seçin",
    },
    title: "Uzak Masaüstü",
  },
  manager: {
    plannedOutput: "Planlanan çıktı",
    journey: {
      approval: "Onay",
      work: "is",
      approved: "Onaylı",
      notStarted: "Başlamadı",
      unknown: "Durum kullanılamıyor",
      workFinished: "İş bitti",
    },
    newProject: "Proje oluştur",
    newProjectApproval:
      "Görevi başlat, bu projeyi ve çalışma alanını oluşturmayı onaylar.",
    computer: "Bilgisayar",
    plannedWorkspace: "Planlanan çalışma alanı",
    title: "Müdür",
    delegatedTask: "Başka bir bilgisayardan görev",
    hostScope: "Projeler arasında",
    projectScope: "Bu proje",
    tasksTeams: "Görevler ve ekipler",
    tasks: "Görevler",
    teams: "Takımlar",
    noTasks: "Henüz görev yok",
    noTeams: "Henüz takım yok",
    loading: "Yükleme Yöneticisi",
    offline: "Bilgisayar çevrimdışı",
    unavailable: "Yönetici müsait değil",
    unsupported: "Bu sağlayıcı Yöneticiyi desteklemiyor",
    denied: "Yönetici erişimi kullanılamıyor",
    retry: "Yeniden Dene",
    chooseComputer: "Bir bilgisayar seçin",
    connect: "Bağlamak",
    editProposal: "Teklifi düzenle",
    startTask: "Görevi başlat",
    stopTask: "Görevi durdur",
    saveProposal: "Teklifi kaydet",
    cancelConfirmTitle: "Bu görev durdurulsun mu?",
    cancelConfirmMessage:
      "Bu görevin kalan çalışmasını durdurun. Diğer görevler ve konuşmalar devam ediyor.",
    cancelConfirmAction: "Görevi durdur",
    review: "İnceleme",
    reviewer: "İnceleyen",
    openReviewer: "İnceleyen sohbetini aç",
    openOutput: "Çıkışı aç",
    output: "Çıktı",
    sources: "Kaynaklar",
    team: "Takım",
    details: "Takım ve model detayları",
    sourceUnavailable: "Seçilen kaynak kullanılamıyor",
    loadMore: "Daha fazlasını yükle",
    back: "Geri",
    close: "Kapat",
    save: "Kaydet",
    titleLabel: "Başlık",
    outcome: "Beklenen sonuç",
    purpose: "Amaç",
    role: "Rol",
    provider: "Sağlayıcı",
    model: "Model",
    outputPath: "Çıkış yolu",
    maxWorkers: "Eşzamanlı işçiler",
    runningSeconds: "Çalışma süresi (saniye)",
    costLimit: "Bildirilen maliyet sınırı (USD)",
    limitsHint:
      "Yalnızca seçilen sağlayıcının desteklediği sınırlar uygulanabilir",
    projectContext: "Proje açıklaması ve kaynaklar",
    description: "Proje açıklaması",
    noSources: "Seçili kaynak yok",
    addSource: "Kaynak ekle",
    removeSource: "Kaynağı kaldır",
    sourceTitle: "Kaynak adı",
    sourcePath: "Projeye bağlı yol",
    sourceFormat: "Biçim",
    sourceProvider: "Bağlayıcı sağlayıcı",
    sourceUrl: "HTTPS bağlantısı seçildi",
    sourceLocal: "Yerel dosya",
    sourceConnector: "Bağlayıcı bağlantısı",
    saveContext: "Açıklamayı ve kaynakları kaydet",
    saveTeam: "Ekibi kaydet",
    teamName: "Takım adı",
    teamPurpose: "Takım amacı",
    addSpecialist: "Uzman ekle",
    specialists: "Uzmanlar",
    revisionConflict: "Bu kayıt değişti. Kaydetmeden önce yenileyin.",
    uncertain: "Sonuç belirsizdir. Tekrar denemeden önce yenileyin.",
    invalid: "Girilen değerleri gözden geçirin",
    saveFailed: "Kaydedilemedi. Bağlantıyı gözden geçirip tekrar deneyin.",
    scopeChanged: "Seçilen bilgisayar veya proje değişti",
    reviewUnavailable: "İnceleme kanıtı mevcut değil",
    unknownCost: "Maliyet raporlaması kullanılamıyor",
    noProjectContext: "Proje yapılandırması kullanılamıyor",
    state: {
      proposed: "Önerilen",
      awaiting_approval: "Onay bekleniyor",
      queued: "Sırada",
      working: "Çalışıyor",
      needs_input: "Girişinize ihtiyacı var",
      in_review: "İnceleniyor",
      ready: "İncelemeye hazır",
      complete: "Tamamlamak",
      failed: "başarısız",
      cancelled: "İptal edildi",
      uncertain: "Belirsiz",
      waiting_remote: "Bilgisayarı bekliyorum",
    },
    reviewState: {
      pending: "İnceleme bekleniyor",
      working: "İnceleniyor",
      passed: "İnceleme başarılı oldu",
      needs_rework: "Yeniden çalışma gerekiyor",
      unavailable: "İnceleme kullanılamıyor",
      stale: "Güncelliğini yitirmiş olanı incele",
      failed: "İnceleme başarısız oldu",
    },
  },
  library: {
    projectsHeading: "Projeler",
    allComputers: "Tüm bilgisayarlar",
    connected: "{{n}} bağlandı",
    connection: {
      noticeTitle: "{{host}} ile ilgilenilmesi gerekiyor",
      offlineDescription:
        "Bu bilgisayardaki projeler, yeniden bağlanana kadar kullanılamaz.",
      needsAttentionOne: "{{n}} ile ilgilenilmesi gerekiyor",
      needsAttentionMany: "{{n}} ilgilenilmeli",
      retry: "Bağlantıyı yeniden dene",
      retrying: "Yeniden deneniyor…",
      review: "Bağlantıyı inceleyin",
      details: "Bağlantı ayrıntıları",
    },
    title: "Projeleriniz",
    subtitle: "Kaldığınız yerden devam edin veya yeni bir şeye başlayın.",
    searchPlaceholder: "Bir proje bulun…",
    searchPlaceholderCompact: "Bir proje bulun…",
    searchClear: "Aramayı temizle",
    actions: {
      newProject: "Yeni proje",
      addProject: "Proje ekle",
      addComputer: "Bilgisayar ekle",
      connectHost: "Bir ana bilgisayara bağlanın",
      justChat: "Sadece sohbet et",
    },
    filters: {
      all: "Tümü",
      recent: "Son Kullanılanlar",
      running: "Çalışıyor",
    },
    states: {
      openFolderFailed: "Bu klasör açılamıyor.",
      noHostsTitle: "Henüz bilgisayar yok",
      noHostsDescription:
        "Projelerini burada görmek için bir bilgisayar bağlayın.",
      browserHostTitle: "Tarayıcınızın Amble ana bilgisayara ihtiyacı var",
      browserHostDescription:
        "Projeler ve aracılarla çalışmak için bilgisayarda çalışan Amble'ye bağlanın. Bu bilgisayarda Amble'yi açın, ardından eşleştirme bağlantısını veya QR kodunu kullanarak buraya bağlanın. Bir ev sahibine mi ihtiyacınız var? Aşağıdaki Amble dosyasını indirin.",
      noProjectsTitle: "Henüz proje yok",
      noProjectsDescription:
        "Başlamak için bir proje ekleyin veya bir klasör açın.",
      noMatchTitle: "Eşleşen proje yok",
      noMatchDescription: "Farklı bir arama veya filtre deneyin.",
      noRunningTitle: "Hiçbir şey çalışmıyor",
      noRunningDescription:
        "Bir uygulama veya aracı etkin olduğunda projeler burada görünür.",
      offline:
        "Bazı bilgisayarlar çevrimdışıdır. Önbelleğe alınan projeler kullanılabilir durumda kalır.",
    },
    status: {
      scripts: "Çalıştırılan komut dosyaları",
      appRunning: "Uygulama çalışıyor",
      working: "Çalışıyor",
      needsInput: "Girdi gerekiyor",
      ready: "İncelemeye hazır",
      failed: "başarısız",
      idle: "Boşta",
      unknown: "Kullanılamıyor",
      compact: {
        ready: "Hazır",
        needsInput: "Girdi",
        working: "Çalışıyor",
        scripts: "Komut dosyaları",
        unknown: "Kullanılamıyor",
        unknownOffline: "Çevrimdışı",
      },
    },
    card: {
      openAction: "Aç",
      open: "{{name}}'ı aç",
      detailsAction: "Ayrıntılar",
      details: "{{name}} için ayrıntılar",
      noWorkspaces: "Çalışma alanı yok",
      workspaceCountOne: "{{n}} çalışma alanı",
      workspaceCountMany: "{{n}} çalışma alanı",
      hostCountMany: "{{n}} bilgisayar",
      offlineHosts: "{{n}} çevrimdışı",
      mostRecent: "En son konuşma",
      noRecentTask: "Yakın zamanda sohbet yok",
    },
    setup: {
      heading: "Yeni bir şeye başla",
      addProject: {
        title: "Proje ekle",
        description:
          "Bir proje klasörü arayın, göz atın, kopyalayın veya oluşturun",
      },
      importSession: {
        title: "Bir görüşmeyi içe aktar",
        description:
          "Bir temsilci oturumuna devam edin veya ChatGPT, Claude ve diğer sohbetlerden içerik getirin",
      },
      setupProviders: {
        title: "Yapay zeka modellerini bağlayın",
        description: "Claude Kodu, Codex ve daha fazlası",
      },
      pairDevice: {
        title: "Cihazı eşleştir",
        description: "Telefonunuzu bu bilgisayara bağlayın",
      },
    },
  },
  productNavigation: {
    allProjects: "Tüm projeler",
    connection: {
      checking: "{{host}} ile bağlantı kontrol ediliyor…",
      connecting: "{{host}}'a bağlanılıyor…",
      reconnecting: "{{host}}'a yeniden bağlanılıyor…",
      failed: "{{host}}'a bağlanılamıyor",
      retry: "Yeniden Dene",
      retryLabel: "{{host}} ile bağlantıyı yeniden deneyin",
      connections: "Bağlantılar",
      connectionsLabel: "{{host}} için bağlantı ayarları",
    },
    hostCard: {
      openSettingsLabel: "{{host}} ayarlarını aç",
      addDevice: "Cihaz ekle",
      chooseComputer: "Bir bilgisayar seçin",
      refreshComputers: "Bilgisayarları yenile",
      refreshError: {
        discovery:
          "Yakınlarda arama kullanılamıyor. Kaydedilen bağlantılar kontrol edildi. (NET_DISCOVERY_BLOCKED)",
        connection:
          "Bazı bilgisayarlar bağlanamadı. Bağlantı ayarlarını kontrol edip tekrar deneyin.",
      },
    },
    workspaceTools: {
      back: "Önizlemelere ve araçlara geri dön",
      previewErrorsTitle: "Hataları önizleyin",
      previewErrorsSubtitle: "Çalışan uygulamadan gelen uyarılar ve hatalar",
    },
  },
  backgroundProcesses: {
    title: "Arka planda",
    scope: "Bu konuşmadaki yerel kabuk komutları.",
    unavailable:
      "Arka plan işlem durumu kullanılamıyor. Bağlantıyı kontrol edin ve ardından yenileyin.",
    unsupported: "Bu sağlayıcı arka plan süreç kontrollerini desteklemiyor.",
    stopUnsupported:
      "Bu sağlayıcı için bireysel süreçlerin durdurulması mümkün değildir.",
    refresh: "Yenile",
    stateRunning: "Çalışıyor",
    stateUnavailable: "Durum kullanılamıyor",
    shell: "Kabuk komutu {{number}}",
    stop: "Durdur",
    stopping: "Durduruluyor...",
  },
  uiRecovery: {
    openProjects: "Açık Projeler",
    workspaceMissing:
      "Bu çalışma alanı artık listelenmiyor. Arşivlenmiş, kaldırılmış veya yüklenmemiş olabilir.",
    noMatchingAddons: "Bu filtrelerle eşleşen eklenti yok.",
    interfaceSavesImmediately:
      "Bir arayüz seçtiğinizde arayüz hemen bu cihaza kaydedilir.",
    saveAndContinue: "Kaydet ve devam et",
    accessSaveHint:
      "Kaydet ve devam et, değişiklikleri bu bilgisayarın adına ve erişim ayarlarına uygular.",
    overwriteTitle: "Bu bilgisayardaki sürümün üzerine yazılsın mı?",
    overwriteMessage:
      "Bu bilgisayardaki sürüm kaydedilmemiş taslağınızla değiştirilecek.",
    addFolderTitle: "Proje ekle",
    addFolderMessage: "Bu klasör Projelere eklensin mi? {{path}}",
  },
  bots: {
    newBot: "Yeni bot",
    deleteBot: "Botu sil",
    hostBrowserUnavailable:
      "Bu bilgisayardaki tarayıcı başlatılamadı. Yeniden deneyin veya bilgisayarın çalışıp çalışmadığını ve tarayıcısının yüklü olup olmadığını kontrol edin.",
    hostBrowserAllow: "Bu bilgisayarın tarayıcısının otomasyonuna izin ver",
    hostBrowserHint:
      "Bu uzman tarayıcıyı kendi bilgisayarında kullanır. Buna izin verildiğinde orada bir tarayıcı sekmesi açılır.",
  },
  "Give this bot a task": "Bu bota bir görev verin",
  "Choose an outcome and when to check in.":
    "Bir sonucu ve ne zaman check-in yapacağınızı seçin.",
  "Refreshing tasks…": "Görevler yenileniyor…",
  "{{count}} more tasks": "{{count}} görev daha",
  "Active tasks": "Aktif görevler",
  Scheduled: "Zamanlanmış",
  "Task options": "Görev seçenekleri",
  "Task actions: {{name}}": "Görev eylemleri: {{name}}",
  "Task details": "Görev ayrıntıları",
  "Hide task details": "Görev ayrıntılarını gizle",
  "Bot actions: {{name}}": "Bot eylemler: {{name}}",
  "Hide task form": "Görev formunu gizle",
  compareImplementations: {
    title: "Uygulamaları karşılaştırın",
    experimental: "Deneysel",
    hint: "Aynı görevi ayrı çalışma ağaçlarındaki iki aracıyla deneyin. Kaydedilen karşılaştırmalar kapatıldığında kullanılabilir durumda kalır.",
    startEntry: "İki yolu deneyin",
    savedEntry: "Kaydedilen karşılaştırmalar",
    back: "Çalışma alanına geri dön",
    readOnly:
      "Bu deneme kapalı. Kaydedilen karşılaştırmalar salt okunurdur; çalıştırmalar çalışma alanlarında kalır.",
    unavailable:
      "Karşılaştırmaları kullanmak için sahip olduğunuz bağlı bir bilgisayarda bir proje açın.",
    loading: "Kaydedilen karşılaştırmalar yükleniyor…",
    task: "Görev",
    taskPlaceholder:
      "Her iki temsilcinin de denemesi gereken görevi tanımlayın",
    profile: "{{side}} profiline yaklaş",
    profilePlaceholder: "Bir temsilci profili seçin",
    noProfiles:
      "Ayarlar > AI ve aracılar > Temsilci yazılımı bölümünde bir temsilci profili yapılandırın.",
    cost: "İki çalıştırma, sağlayıcı kullanımının kabaca iki katı kadarını kullanır. Her biri kendi çalışma ağacında çalışır.",
    cleanBase:
      "Taahhütlü değişikliklerle temiz bir daldan başlayın. Kaydedilmemiş dosyalar kopyalanmaz.",
    start: "İki çalıştırma başlat",
    refresh: "Çalıştırmaları yenile",
    empty: "Bu çalışma alanı için kayıtlı karşılaştırma yok.",
    approach: "{{side}}'a yaklaş",
    base: "Taban {{head}} · hedef {{branch}}",
    openRun: "Çalıştırmayı aç",
    changes: "Değişiklikler",
    stop: "Bu koşuyu durdur",
    use: "Bunu kullan",
    useTitle: "Yaklaşım {{side}} entegre edilsin mi?",
    useMessage:
      "Bu yaklaşımın taahhüt edilen değişikliklerini {{branch}} ile birleştirin. Both çalıştırmalar durdurulmalı ve her iki ödeme de temizlenmelidir. Diğer çalışma ağacı tutulur.",
    cancel: "Vazgeç",
    archive: "Diğer çalıştırmayı arşivle",
    archiveTitle: "Diğer çalıştırma arşivlensin mi?",
    archiveMessage:
      "Aracısını ve çalışma alanını arşivleyin. Amble bu yönetilen çalışma ağacını kaldırabilir. Taahhüt edilmemiş değişiklikler öncelikle çalışma alanında kurtarma gerektirir.",
    recovery:
      "Bilinmeyen sonuçları kontrol etmek veya Git çakışmaları çözmek için çalıştırmaları açın. Hiçbir eylem otomatik olarak yeniden denenmez.",
    refreshFirst:
      "Her iki çalıştırmayı da durdurun, Değişiklikleri ve test sonuçlarını inceleyin, ardından seçmeden önce çalıştırmaları yenileyin.",
    historicalTests:
      "Testler: {{status}} · kaydedildi {{time}} · mevcut içerik doğrulanmadı",
    noTests:
      "Testler: mevcut değil. Testleri bu çalıştırmanın çalışma alanında çalıştırın.",
    needsInput: "Girişinize ihtiyacı var",
    testStatuses: {
      running: "Çalışıyor",
      passed: "başarılı",
      failed: "başarısız",
      cancelled: "İptal edildi",
      unknown: "Bilinmiyor",
    },
    diffLoading: "Değişiklikler yükleniyor…",
    diffUnavailable:
      "Değişiklikler kullanılamıyor. Erişimi ve sınırları kontrol etmek için bu çalıştırmanın Değişiklikler görünümünü açın.",
    diffEmpty:
      "Ele geçirilen üsle ilgili herhangi bir değişiklik bildirilmedi.",
    operationError:
      "Karşılaştırma işlemi tamamlanamadı ({{code}}). Devam etmeden önce bu bilgisayarı ve her iki çalışma alanını kontrol edin.",
    phases: {
      preparing: "Çalışma ağaçlarının hazırlanması",
      running: "Çalıştırmalar başladı",
      review: "Karşılaştırmaya hazır",
      integrating: "Entegrasyon sonucu bekleniyor",
      integrated: "Seçilen yaklaşım entegre",
      unknown: "Sonuç bilinmiyor",
    },
    statuses: {
      pending: "Tahsis bekleniyor",
      prepared: "Çalışma ağacı hazır",
      starting: "Başlatılıyor",
      initializing: "Başlatılıyor",
      running: "Çalışıyor",
      idle: "Durduruldu",
      error: "Çalıştırma hatası",
      closed: "Kapalı",
      unknown: "Bilinmiyor",
      archived: "Arşivlendi",
    },
  },
  verificationRuns: {
    refresh: "Geçmişi yenile",
    linkConversation: "Mevcut konuşmayı bağla",
    offline:
      "Kaydedilen test çalıştırmalarını incelemek için bu bilgisayara bağlanın.",
    denied:
      "Bu çalışma alanı için kayıtlı çalıştırmalara erişim artık mevcut değil.",
    artifactCaptured: "Yakalandı {{time}}",
    referenceSaved: "Başvurulan {{time}}",
    title: "Kaydedilen test çalıştırmaları",
    localOnly:
      "Bu cihaza kaydedildi. Sonuçlar tarihseldir; mevcut içerik doğrulanmadı.",
    empty: "Bu çalışma alanı için kayıtlı test çalıştırması yok.",
    checking: "Erişim kontrol ediliyor mu?",
    unavailable:
      "VERIFICATION_RUNS_UNAVAILABLE ? Kaydedilen çalışmalara bu bağlantıyla erişilemez.",
    saveFailed:
      "VERIFICATION_RUNS_SAVE_FAILED ? Tarih kurtarılamadı. Makbuz yeniden denemek üzere saklanır.",
    latest: "Son çalıştırma",
    select: "Bu çalıştırmayı inceleyin",
    selected: "İnceleme için seçildi",
    forget: "Unut",
    forgetTitle: "Bu kayıtlı çalışmayı unuttunuz mu?",
    forgetMessage:
      "Bu cihazın kayıtlı meta verilerini kaldırır. Testler, konuşmalar ve dosyalar tutulur.",
    cancel: "Vazgeç",
    openConversation: "Konuşmayı aç",
    openArtifact: "Kaydedilen yapıyı önizleyin",
    refsUnavailable:
      "Kaydedilen referanslar kullanılamıyor veya artık yetkili değil.",
    link: "Seçili ekran görüntülerini bağla",
    linked: "Seçilen kayıtlı referanslara bağlantı verildi.",
    missing:
      "Gönderilmemiş veya eksik ekran görüntüleri geçmiş referansları olarak kaydedilemez.",
    pending: "Sonuç bildirilmedi",
    captured: "Kaydedildi {{time}}",
    finished: "Bitirildi {{time}}",
    started: "{{time}} başlatıldı",
  },
  artifactsLibrary: {
    published: "Yayınlandı",
    timeFrame: "Zaman aralığı",
    timeFrames: {
      last30: "Son 30 gün",
      last60: "Son 60 gün",
      last90: "Son 90 gün",
      all: "Tüm zamanlar",
    },
    emptyTimeFrame: "Bu zaman diliminde eser yok",
    filters: "Filtreler ve sipariş",
    title: "Yapıtlar",
    thumbnailLoading: "Küçük resim yükleniyor...",
    thumbnailUnavailable: "Küçük resim kullanılamıyor",
    search: "Ada, projeye, çalışma alanına veya dosya yoluna göre arayın",
    searchMore: "Daha fazlasını bul",
    moreAvailable:
      "Kayıtlı konuşmaları aramaya devam etmek için daha fazlasını bulun.",
    clearSearch: "Artefakt aramasını temizle",
    clearFilters: "Filtreleri temizle",
    computer: "Bilgisayar",
    project: "Proje",
    workspace: "Çalışma Alanı",
    type: "Tür",
    sort: "Emir",
    allComputers: "Tüm bilgisayarlar",
    allProjects: "Tüm projeler",
    allWorkspaces: "Tüm çalışma alanları",
    allTypes: "Tüm türler",
    all: "Tüm eserler",
    favorites: "Favoriler",
    favorite: "Favori {{name}}",
    unfavorite: "{{name}} adlı kişiyi favorilerden kaldır",
    preview: "Önizleme {{name}}",
    conversation: "{{name}} için görüşmeyi aç",
    refresh: "Yenile",
    retry: "Yeniden Dene",
    opening: "Yapı açılıyor…",
    unavailable:
      "Bu eser mevcut değil. Bilgisayar bağlantısını ve proje erişimini kontrol edip tekrar deneyin. [ARTIFACT_UNAVAILABLE]",
    empty: "Kaydedilen görüşmelerde henüz yapı yok",
    noMatches: "Bu filtrelerle eşleşen yapı yok",
    loading: "Kayıtlı görüşmelere bakılıyor…",
    incomplete:
      "Bazı bilgisayarlar aranamadı. Tekrar denemek için yeniden bağlanın ve yenileyin.",
    connect: "Yapılarına göz atmak için Projects'ten bir bilgisayar bağlayın",
    openLibrary: "Açık Projeler",
    results_one:
      "{{count}} eser · tarihler en son kaydedilen referansı gösterir",
    results_other:
      "{{count}} eser · tarihler en son kaydedilen referansı gösterir",
    resultsSoFar_one: "Şu ana kadar {{count}} eser · arama tamamlanmadı",
    resultsSoFar_other: "Şu ana kadar {{count}} eser · arama tamamlanmadı",
    sortOrder: {
      latest: "Önce en yeni",
      oldest: "Önce en eski",
      name: "A'dan Z'ye Ad",
    },
    archive: "Arşivle",
    archived: "Arşivlendi",
    restore: "Eski haline getirmek",
    delete: "Sil",
    cancel: "Vazgeç",
    deleteConfirm: "Bu yapı ve tüm sürümleri silinsin mi? Bu geri alınamaz.",
    kind: {
      generated: "Temsilci tarafından oluşturuldu",
      working: "Çalışma dosyaları",
      screenshot: "Ekran görüntüleri",
      recording: "Kayıtlar",
      file: "Paylaşılan dosyalar",
    },
    subtitle:
      "Kaydedilen görüşmelerdeki dosyalar ve aracıların yayınladığı öğeler",
    previewPublished: "Önizleme yayınlandı {{name}}",
    publishedAll: "Tümü yayınlandı",
    publishedType: "Yayınlanma Tarihi: {{kind}}",
    publishedKind: {
      markdown: "Markdown",
      html: "HTML",
      image: "Görüntü",
      diagram: "Diyagram",
    },
    showArchived: "Arşivlenenleri göster yayınlandı",
    publishedLoadFailed:
      "{{computer}} tarihinde yayınlanan öğeler yüklenemedi.",
    publishedRetry: "{{computer}} tarihinde yayınlanan öğeleri yeniden deneyin",
    publishedUnlinked:
      "Yayınlanan gizli öğeler: {{count}}. Yayınlanan öğeler bir projeye veya çalışma alanına bağlı değildir.",
    publishedOutsideTimeFrame:
      "Bu zaman diliminin dışında yayınlanan daha eski öğeler: {{count}}. Bunları görmek için Tüm zamanlar'ı seçin.",
    publishedOpenFailed: "Yayınlanan bu öğe açılamadı.",
    publishedNoReply:
      "Bilgisayar cevap vermedi. Tekrar denemeden önce bu öğeyi kontrol edin.",
  },
  spreadsheet: {
    editable: "Düzenlenebilir",
    unsaved: "Kaydedilmemiş değişiklikler",
    saveChanges: "Değişiklikleri kaydet",
    cellValue: "Hücre {{address}} değeri veya formülü",
    conflict:
      "Dosya bilgisayarda değişti. Kaydetmeden önce incelemek için yeniden yükleyin.",
    editFailed:
      "Bu düzenlemeler kaydedilemedi. Korumalı, birleştirilmiş, dizi veya paylaşılan formül hücreleri Excel gerektirebilir. Düzenlemeleriniz korunur.",
    editNote:
      "Hücre değerlerini veya formüllerini düzenleyin. Excel açıldığında formülleri yeniden hesaplar. Metin olarak kalması için metnin önüne kesme işareti ekleyin.",
    viewOnly: "Salt okunur",
    zoom: "Yakınlaştır",
    download: "İndirmek",
    downloadFile: "{{filename}} İndir",
    saveFailed:
      "Bu e-tablo kaydedilemedi. Tekrar İndirmeyi deneyin. (SPREADSHEET_SAVE_FAILED)",
    shareOpened: "Kaydet veya paylaş sayfası açıldı.",
    open: "E-tabloyu aç",
    readOnly: "Salt okunur · Formüller kayıtlı sonuçları gösterir",
    rows: "{{count}} arasındaki {{start}}–{{end}} satırları",
    previous: "Önceki satırlar",
    next: "Sonraki satırlar",
    limited:
      "Önizleme ilk 10.000 satır ve 200 sütunla sınırlıdır. Gerisini görmek için bir e-tablo uygulamasında açın.",
    selectCell: "Tam değerini ve formülünü okumak için bir hücreyi seçin.",
    empty: "Bu çalışma sayfası boş.",
    failed:
      "Bu e-tablo okunamadı. Hasar görmüş veya şifre korumalı olabilir. Bir e-tablo uygulamasında açın.",
    tooLarge:
      "Bu e-tablo önizleme sınırını aşıyor. Boyutu 8 MB'ın altında olan bir dosya seçin veya dosyayı bir e-tablo uygulamasında açın.",
    unavailable:
      "Ana bilgisayar elektronik tablo baytlarını döndürmedi. Dosyalar menüsünden İndirmeyi deneyin.",
    unsupported:
      "Bir Excel (.xlsx, .xls, .xlsm), OpenDocument (.ods), CSV veya TSV dosyası seçin.",
  },
  reviewPacket: {
    checksUnavailable: "Önizleme kontrolleri yakalanamadı.",
    filesUnavailable: "Değiştirilen dosyalar yakalanamadı.",
    omittedChecks: "{{count}} kontrolleri paket sınırı nedeniyle atlandı.",
    omittedFiles: "{{count}} dosya paket sınırı nedeniyle atlandı.",
    imageLimit: "En fazla 8 PNG/JPEG resmi · Her biri 8 MB · Toplam 24 MB.",
    listLimit: "40'a kadar yakalama gösteriliyor.",
    imageName: "{{name}} ({{number}})",
    viewImage: "{{name}}'ı görüntüle",
    previewUnavailable:
      "Ekran görüntüsü önizlemesi kullanılamıyor. Yeni bir PNG veya JPEG çekimi seçin.",
    title: "Sonucu inceleyin",
    reviewResult: "Sonucu inceleyin",
    changes: "Değişiklikler",
    scope: "{{project}} üzerinde {{computer}}",
    explanation:
      "Önizleme kontrollerini ve değiştirilen dosya özetlerini yakalayın, ardından inceleme arşivi için ekran görüntülerini seçin.",
    prepare: "Sonuçları yakalayın",
    captureHint:
      "Değiştirilen dosya özetlerini, önizleme HTTP kontrollerini ve incelenmek veya dışa aktarılmak üzere mevcut konsol gözlemlerini toplar. Proje testlerini ayrı ayrı çalıştırın.",
    refresh: "Tekrar yakala",
    checking: "Sonuçlar alınıyor…",
    checkLimit:
      "Önizleme kontrolleri HTTP yanıtı doğrular. Proje testleri ve tarayıcı tarafı hataları kontrol edilmez.",
    noChecks: "Hiçbir kayıtlı önizleme kontrolü döndürülmedi.",
    noFiles: "Değiştirilen hiçbir dosya döndürülmedi.",
    unavailable:
      "İnceleme sonuçlarını yakalamak için bu çalışma alanını bağlayın.",
    captured: "Yakalandı {{time}}",
    screenshots: "Ekran görüntüleri ve ek açıklamalar",
    noScreenshots:
      "Burada kullanılabilir hale getirmek için bir konuşmaya ekran görüntüsü ekleyin veya önizlemeye açıklama ekleyin.",
    select: "{{name}}'u dahil et",
    selected: "Dahil",
    include: "Katmak",
    notes: "Notları inceleyin",
    notesPlaceholder:
      "İncelemeyi yapan kişi neye çalışmalı veya nelere dikkat etmelidir?",
    export: "Export ZIP",
    exporting: "Arşiv hazırlanıyor…",
    exported: "İnceleme arşivi hazırlandı.",
    failed:
      "İnceleme arşivi hazırlanamadı. Daha az ekran görüntüsüyle tekrar deneyin.",
    share: "Uygulamayı paylaş",
    shareHint:
      "Paylaşım, mevcut uygulama erişimini ve davet kontrollerini kullanır.",
    files: "Değiştirilen dosyalar (kaydedilmemiş)",
    checks: "Önizleme kontrolleri",
    partial:
      "Bazı sonuçlar kullanılamıyor. Durumları arşivde görünmeye devam edecek.",
    close: "Kapat",
  },
  linkActions: {
    openInApp: "Amble'de aç",
    openInDefaultBrowser: "Varsayılan tarayıcıda aç",
    openLink: "Bağlantıyı aç",
    copyLink: "Bağlantıyı Kopyala",
  },
};
