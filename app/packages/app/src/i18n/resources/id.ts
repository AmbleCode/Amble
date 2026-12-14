// Machine-made translation of the English catalog. Native review is required before release.
// Some strings reuse translations from the MIT-licensed reference source recorded in
// legal/licenses/hermes-conduit-d5fb400c-MIT.txt and legal/third-party-notices.txt.
// Modified by Amble Contributors. See app/MODIFICATIONS.md.
export const id = {
  dependencyAlerts: {
    title: "Peringatan ketergantungan",
    subtitle:
      "GitHub Peringatan Dependabot untuk repositori ini. Dampak proyek memerlukan penyelidikan.",
    refresh: "Segarkan peringatan",
    reading: "Membaca peringatan…",
    updateHost:
      "Perbarui Amble di komputer ini untuk membaca peringatan ketergantungan.",
    connect: "Hubungkan ke komputer ini untuk membaca peringatan.",
    initial:
      "Segarkan untuk membaca peringatan menggunakan login GitHub CLI yang ada di komputer ini.",
    needsFullAccess:
      "Peringatan ketergantungan memerlukan Akses Penuh ke komputer dan proyek ini.",
    readAt: "{{repository}} · Baca {{time}}",
    partial:
      "Menampilkan 50 lansiran terbaru yang diperbarui. Ini adalah sebagian daftar.",
    severityLabel: "Tingkat",
    chooseSeverity: "Pilih tingkat keparahan",
    noSeverities: "Tidak ada tingkat keparahan yang tersedia.",
    severity: {
      all: "Semua tingkat keparahan",
      critical: "Kritis",
      high: "Tinggi",
      medium: "Sedang",
      low: "Rendah",
      unknown: "Tidak diketahui",
    },
    noMatch: "Tidak ada peringatan yang cocok dengan filter ini.",
    noOpen:
      "GitHub melaporkan tidak ada peringatan terbuka pada pembacaan ini. Ini bukan penilaian keamanan.",
    rowLabel: "Peringatan {{number}}: {{package}}, {{severity}}",
    previousRead: "Bacaan sebelumnya; segarkan sebelum digunakan.",
    scope: {
      runtime: "ketergantungan waktu proses",
      development: "ketergantungan pembangunan",
      unknown: "ketergantungan lingkup yang tidak diketahui",
    },
    affected: "Terkena: {{range}}",
    firstPatched: "Versi patch pertama: {{version}}",
    noPatched: "Tidak ada versi patch yang dilaporkan.",
    githubStatus: "GitHub status: {{state}}",
    prepare: "Siapkan rancangan perbaikan",
    draftField: "Perbaiki draf",
    draftAccessibility: "Draf perbaikan ketergantungan",
    draftHint:
      "Tinjau dan edit, lalu tambahkan ke percakapan Anda. Pengiriman tetap eksplisit.",
    add: "Tambahkan ke draf percakapan",
    clear: "Hapus draf perbaikan",
    notice: {
      added: "Ditambahkan ke draf percakapan yang belum terkirim.",
      draftLimit:
        "Simpan atau hapus draf perbaikan Anda saat ini sebelum memilih peringatan lainnya.",
    },
    errors: {
      DEPENDENCY_ALERTS_BUSY:
        "Pembacaan peringatan lainnya sedang berjalan. Coba lagi setelah selesai.",
      DEPENDENCY_ALERTS_DENIED:
        "Peringatan ketergantungan memerlukan Akses Penuh saat ini ke proyek ini.",
      DEPENDENCY_ALERTS_CLI_MISSING:
        "GitHub CLI (gh) tidak ditemukan di komputer ini. Instal, jalankan `gh auth login`, lalu segarkan.",
      DEPENDENCY_ALERTS_SIGN_IN_REQUIRED:
        "GitHub CLI di komputer ini belum masuk, atau masa masuknya sudah habis. Jalankan `gh auth login` di sana, lalu segarkan.",
      DEPENDENCY_ALERTS_SCOPE_MISSING:
        "Proses masuk GitHub CLI di komputer ini tidak memiliki izin untuk membaca peringatan. Jalankan `gh auth refresh -h github.com -s security_events` di sana, lalu segarkan.",
      DEPENDENCY_ALERTS_ACCESS_UNAVAILABLE:
        'Akun GitHub yang masuk di komputer ini tidak dapat membaca peringatan repositori ini. Periksa akun dengan `gh auth status`. Perlu akses tulis ke repositori atau peran manajer keamanan; token yang terperinci juga memerlukan "Peringatan Dependabot: Baca".',
      DEPENDENCY_ALERTS_DISABLED:
        "Peringatan Dependabot dimatikan untuk repositori ini. Admin repositori dapat mengaktifkannya di pengaturan keamanan repositori di GitHub, lalu menyegarkannya.",
      DEPENDENCY_ALERTS_ARCHIVED:
        "Repositori ini diarsipkan, jadi GitHub tidak memberikan peringatan Dependabot untuknya.",
      DEPENDENCY_ALERTS_RATE_LIMITED:
        "Batas permintaan GitHub untuk akun ini telah habis. Tunggu beberapa saat, lalu segarkan.",
      DEPENDENCY_ALERTS_NETWORK:
        "Komputer ini tidak dapat memperoleh jawaban dari GitHub. Periksa koneksi internetnya, lalu segarkan.",
      DEPENDENCY_ALERTS_UNSUPPORTED_REPOSITORY:
        "Remote asal proyek ini tidak ada atau tidak ada di github.com. Peringatan ketergantungan memerlukan repositori github.com; periksa dengan `git remote -v`.",
      DEPENDENCY_ALERTS_SCOPE_CHANGED:
        "Repositori, peringatan, atau percakapan berubah. Draf Anda disimpan. Periksa sumber dan tujuan sebelum mencoba lagi.",
      DEPENDENCY_ALERTS_INVALID_RESPONSE:
        "GitHub mengembalikan respons peringatan yang tidak didukung atau terlalu besar. Segarkan untuk mencoba lagi.",
      DEPENDENCY_ALERTS_NO_REPLY:
        "Komputer yang menjalankan proyek ini tidak mengembalikan peringatan. Periksa koneksinya, lalu segarkan.",
      DEPENDENCY_ALERTS_UNAVAILABLE:
        "Peringatan tidak dapat dibaca. Dalam proyek di komputer itu, jalankan `gh api repos/{owner}/{repo}/dependabot/alerts` untuk melihat jawaban GitHub.",
    },
  },
  publicLinks: {
    sectionTitle: "Tautan layanan publik",
    notMountedTitle: "Tautan publik tidak tersedia di komputer ini",
    notMountedListener:
      "Tambahkan pendengar serviceProxy.listen khusus, lalu biarkan pendengar daemon hanya loopback atau dengan gerbang kata sandi.",
    notMountedPassword:
      "Tetapkan kata sandi daemon atau pertahankan loopback pendengar daemon saja, lalu buka kembali panel ini.",
    notMountedCode: "PUBLIC_LINK_NOT_MOUNTED",
  },
  pluginCombobox: {
    searching: "Mencari…",
    empty: "Tidak Ada Hasil",
    failed: "Pencarian gagal: {{message}}",
  },
  paneFind: {
    connectionFailure:
      "Tidak dapat menelusuri obrolan ini. Periksa koneksi host dan coba lagi.",
    historyChangedFailure: "Obrolan berubah saat mencari. Cari lagi.",
    revealFailure: "Tidak dapat menampilkan pertandingan ini. Mencoba kembali.",
    searching: "Mencari…",
    loading: "Memuat…",
    failed: "gagal",
    retry: "Coba Lagi",
    title: "Menemukan",
    placeholder: "Temukan di panel",
    close: "Tutup Temukan",
    matches: "Temukan kecocokan",
    previous: "Pertandingan sebelumnya",
    next: "Pertandingan berikutnya",
    toggleReplace: "Alihkan ganti",
    replaceWith: "Ganti dengan",
    replace: "Ganti",
    replaceAll: "Ganti semuanya",
    noMatches: "Tidak ada kecocokan",
    position: "{{current}} dari {{total}}",
    total: "{{total}} cocok",
  },
  common: {
    bottomSheetBackdrop: "Botlatar belakang lembar tom",
    back: "Kembali",
    loading: "Memuat...",
    actions: {
      save: "Simpan",
      back: "Kembali",
      cancel: "Batalkan",
      close: "Tutup",
      copy: "Salin",
      copyLine: "Salin baris",
      dismiss: "Tutup",
      reload: "Muat ulang",
      retry: "Coba Lagi",
      search: "Cari",
      select: "Memilih",
      selectAll: "Pilih semua",
      details: "Detail",
    },
    placeholders: {
      search: "Mencari...",
    },
    empty: {
      noResults: "Tidak ada hasil yang ditemukan",
      noOptionsMatchSearch: "Tidak ada opsi yang cocok dengan pencarian Anda.",
    },
    states: {
      loading: "Memuat...",
      starting: "Mulai...",
      copied: "Disalin",
      copiedLabel: "Disalin {{label}}",
      downloadComplete: "Pengunduhan selesai",
      downloadFailed: "Pengunduhan gagal",
    },
    errors: {
      error: "Galat",
      unableToSave: "Tidak dapat menyimpan",
      unableToCopy: "Tidak dapat menyalin",
      nameRequired: "Nama wajib diisi",
      daemonUnavailable: "Daemon tidak tersedia",
      daemonClientUnavailable: "Klien daemon tidak tersedia",
      daemonClientDisconnected: "Klien Daemon terputus",
      noFileFound: "Tidak ada file yang ditemukan untuk {{token}}",
      folderOutsideWorkspace: "{{path}} berada di luar ruang kerja ini",
      unexpectedDictationError:
        "Terjadi kesalahan tak terduga saat menangani dikte.",
      hostNotConnected: "Tuan rumah tidak terhubung",
    },
    connectionStatus: {
      online: "On line",
      connecting: "Menghubungkan",
      offline: "Luring",
      error: "Galat",
      idle: "Menganggur",
    },
  },
  shell: {
    menu: {
      toggleSidebar: "Alihkan bilah sisi",
      open: "Buka menunya",
      close: "Tutup menunya",
    },
    commandCenter: {
      placeholder: "Cari ruang kerja, file, dan tindakan...",
      placeholderWithoutFiles: "Cari ruang kerja dan tindakan...",
      filePlaceholder: "Cari file...",
      workspacePlaceholder: "Telusuri ruang kerja...",
      actionPlaceholder: "Tindakan pencarian...",
      searchingFiles: "Mencari file...",
      noMatches: "Tidak ada kecocokan",
      actions: "Tindakan",
      files: "File",
      workspaces: "Ruang kerja",
      recentWorkspaces: "Ruang kerja terkini",
      tabs: {
        all: "Semua",
        workspaces: "Ruang kerja",
        files: "File",
        actions: "Tindakan",
      },
      newAgent: "Agen baru",
      open: "Buka {{name}}",
      openInSidePane: "Buka {{name}} di panel samping",
      openInFocusedPane: "Buka {{name}} di panel fokus",
      addProject: "Tambahkan proyek",
      home: "Rumah",
      groupByProject: "Kelompokkan berdasarkan proyek",
      groupByStatus: "Kelompokkan berdasarkan status",
      copyBrowserHostName: "Salin nama host browser",
      profileGroupLabel: "Profil",
      profileSearchKeywords:
        "profil terapkan profil agen profil yang telah ditetapkan sebelumnya",
      modelGroupLabel: "Model",
      modelSearchKeywords: "ganti model ganti model set model pilih model",
      thinkingGroupLabel: "Berpikir",
      thinkingSearchKeywords: "penalaran usaha berpikir berpikir",
      modeGroupLabel: "Mode",
      modeSearchKeywords: "mode persetujuan izin akses",
      planModeGroupLabel: "Modus rencana",
      planModeSearchKeywords: "mode rencana perencanaan rencana",
      fastModeGroupLabel: "Cepat",
      fastModeSearchKeywords: "kecepatan cepat latensi rendah",
      settingOn: "Nyala",
      settingOff: "Mati",
    },
  },
  composer: {
    placeholders: {
      desktop:
        "Kirim pesan ke agen, tandai @files, atau gunakan /commands dan /skills",
      mobile: "Pesan, @files, /commands",
      fallback: "Pesan...",
      terminal: "Prompt",
    },
    input: {
      accessibilityLabel: "Agen pesan...",
      terminalAccessibilityLabel: "Perintah terminal",
      fullscreen: "Layar penuh",
      exitFullscreen: "Keluar dari layar penuh",
      focusHint: "{{shortcut}} untuk fokus",
      addAttachment: "Tambahkan lampiran",
      interruptAgent: "Agen interupsi",
      queueMessage: "Pesan antrian",
      sendAndInterrupt: "Kirim dan interupsi",
      sendAndSteer: "Kirim dan arahkan",
      sendMessage: "Kirim pesan",
      longPressToQueue: "Tekan lama untuk mengantri",
      longPressToSendNow: "Tekan lama untuk mengirim sekarang",
      queue: "Antrean",
      send: "Kirim",
    },
    cancel: {
      cancelingAgent: "Membatalkan agen",
      stopAgent: "Hentikan agen",
      interrupt: "Interupsi",
    },
    voice: {
      enableVoiceMode: "Aktifkan mode Suara",
      voiceMode: "Mode suara",
      unmuteVoiceMode: "Suarakan mode Suara",
      muteVoiceMode: "Mode Bisukan Suara",
      stopDictation: "Hentikan dikte",
      startDictation: "Mulai dikte",
      unmuteVoice: "Suarakan suara",
      muteVoice: "Bisukan suara",
      dictation: "Dikte",
      interruptBeforeVoice: "Interupsi agen sebelum memulai mode suara",
    },
    queue: {
      title: "Pesan dalam antrian",
      edit: "Edit pesan dalam antrean",
      sendNow: "Kirim pesan antri sekarang",
      cancel: "Batalkan pesan antrian",
      paused: "Antrian dijeda hingga Anda mengirim pesan",
      sentBy: "Dikirim oleh {{title}}",
      agentFinished: "{{title}} selesai",
      agentErrored: "{{title}} salah",
      agentNeedsPermission: "{{title}} memerlukan izin",
      agentClosed: "{{title}} ditutup",
      changeRequestUpdate: "PR pembaruan",
      changeRequestUpdate_mr: "MR pembaruan",
      switchesTo: "Beralih ke {{provider}}",
      attachmentCount_one: "{{count}} lampiran",
      attachmentCount_other: "{{count}} lampiran",
      alreadySending: "Pesan sudah terkirim",
      loadFailed: "Tidak dapat memuat antrean",
      retry: "Coba Lagi",
    },
    attachments: {
      addImage: "Tambahkan gambar",
      pasteImage: "Tempel gambar",
      addFile: "Unggah berkas",
      addIssueOrPr: "Tambahkan masalah atau PR",
      addIssueOrPr_mr: "Tambahkan masalah atau MR",
      attachPluginSource: "Lampirkan {{source}}",
      dropImagesHere: "Letakkan gambar di sini",
      dropFilesHere: "Letakkan file di sini",
      openImage: "Buka lampiran gambar",
      removeAttachment: "Hapus lampiran",
      removeImage: "Hapus lampiran gambar",
      removeFile: "Hapus lampiran file",
      openGithub: "Buka {{kind}} {{number}}",
      removeGithub: "Hapus {{kind}} {{number}}",
      element: "Elemen",
      openBrowserElement: "Buka lampiran elemen browser",
      removeBrowserElement: "Hapus lampiran elemen browser",
      openReview: "Buka lampiran ulasan",
      removeReview: "Hapus lampiran ulasan",
      recentPrompts: "Petunjuk terbaru",
      addMedia: "Tambahkan foto atau video",
    },
    errors: {
      removePluginCommandAttachments:
        "Hapus lampiran untuk menjalankan /{{command}}.",
      failedToSend: "Gagal mengirim pesan",
      failedToCreateAgent: "Gagal membuat agen",
      noHostSelected: "Tidak ada tuan rumah yang dipilih",
      initialPromptRequired: "Perintah awal diperlukan",
      alreadyLoading: "Sudah memuat",
      uploadFailed: "Gagal mengunggah file",
      noClipboardImage:
        "Tidak ada gambar di clipboard saat ini. Coba tempel dari keyboard Anda.",
      pasteImageFailed: "Gagal menempelkan gambar",
      fileTooLarge: "{{fileName}} terlalu besar (maks {{size}})",
    },
    providerSwitch: {
      switchingNextMessage: "Beralih ke {{provider}} pada pesan berikutnya",
      switchingAfterTurn: "Akan beralih ke {{provider}} setelah giliran ini",
    },
    clientCommands: {
      archiveAgent: "Arsipkan agen saat ini",
      freshDraft: "Arsipkan agen ini dan mulai draf baru",
      sendLater:
        "Antri pesan ini untuk sementara waktu atau saat penggunaan disetel ulang",
      togglePet:
        "Menampilkan atau menyembunyikan hewan peliharaan yang mengambang",
      hatchPet: "Tetaskan hewan peliharaan baru dari deskripsi",
      orchestration:
        "Jalankan satu tugas di model host ini dan perangkat Anda yang lain",
    },
    github: {
      searching: "Mencari...",
      noResults: "Tidak ada hasil yang ditemukan.",
      searchPlaceholder: "Masalah penelusuran dan PR...",
      searchPlaceholder_mr: "Masalah penelusuran dan MR...",
      title: "Lampirkan terbitan atau PR",
      title_mr: "Lampirkan terbitan atau MR",
    },
    recentPrompts: {
      title: "Petunjuk terbaru",
      searchPlaceholder: "Perintah pencarian...",
      empty: "Tidak ada perintah yang dimuat dalam percakapan ini",
      noMatch: "Tidak ada perintah yang cocok",
      hint: "Menambahkan teks ke draf Anda. Lampiran tidak termasuk.",
    },
  },
  agentControls: {
    provider: {
      fallback: "Penyedia",
      select: "Pilih penyedia agen",
    },
    thinking: {
      title: "Berpikir",
      unknown: "Tidak diketahui",
      extraHigh: "Sangat Tinggi",
      select: "Pilih opsi berpikir",
      selectWithValue: "Pilih opsi berpikir ({{value}})",
    },
    model: {
      unknown: "Model tidak dikenal",
    },
    features: {
      title: "Fitur",
      open: "Fitur agen terbuka",
      on: "Nyala",
      off: "Mati",
    },
    mode: {
      title: "Mode",
      searchPlaceholder: "Mode pencarian...",
      selectWithValue: "Pilih mode agen ({{value}})",
      projectGroup: "Dari proyek ini",
    },
    sheet: {
      title: "Pengaturan agen",
    },
    hints: {
      thinking: "Modus berpikir",
      model: "Ubah modelnya",
      mode: "Ubah modus",
    },
  },
  agentStream: {
    empty: "Mulailah mengobrol dengan agen ini...",
    scrollToBottom: "Gulir ke bawah",
    historyLoadFailed: "Tidak dapat memuat riwayat agen",
    messageCapped: "Pesan ini dibatasi ({{bytes}} byte).",
    permission: {
      rejectedPlan: "Rencana yang ditolak",
      approvedPlan: "Rencana yang disetujui",
      canceledPlan: "Rencana dibatalkan",
      plan: "Rencana",
      required: "Izin Diperlukan",
      deny: "Membantah",
      accept: "Menerima",
      implement: "Melaksanakan",
      question: "Bagaimana Anda ingin melanjutkan?",
      proposedPlan: "Rencana yang diusulkan",
    },
  },
  agentPanel: {
    states: {
      notFound: "Agen tidak ditemukan",
      failedToLoad: "Gagal memuat agen",
      reconnecting: "Menghubungkan kembali",
      updating: "Memperbarui pesan",
      loadingAgent: "Memuat agen",
      loadingHistory: "Memuat riwayat agen",
      timelineSyncFailed: "Tidak dapat menyegarkan riwayat agen.",
      timelineSyncRetrying: "Mencoba lagi…",
      archivingTitle: "Agen pengarsipan...",
      archivingSubtitle: "Harap tunggu sementara kami mengarsipkan agen ini.",
    },
    unavailable: {
      selectedHost: "Tuan rumah yang dipilih",
      unknownHost:
        "Tidak dapat membuka agen ini karena {{serverLabel}} tidak dikonfigurasi pada perangkat ini.",
      addHost:
        "Tambahkan host di Pengaturan atau buka agen di server yang dikonfigurasi untuk melanjutkan.",
      preparingSession: "Mempersiapkan sesi {{serverLabel}}...",
      connecting: "Menghubungkan ke {{serverLabel}}...",
      showSoon: "Kami akan menunjukkan agen ini sebentar lagi.",
      showWhenOnline:
        "Kami akan menunjukkan agen ini setelah tuan rumah online.",
      reconnectingTo: "Menyambungkan kembali ke {{serverLabel}}...",
      showAgainWhenReachable:
        "Kami akan menunjukkan agen ini lagi segera setelah tuan rumah dapat dihubungi.",
    },
    archived: {
      callout: "Agen ini diarsipkan",
      unarchive: "Batalkan pengarsipan",
      unarchiving: "Membatalkan pengarsipan...",
    },
  },
  sessions: {
    title: "Sejarah",
    empty: "Belum ada sesi",
    noMatches: "Tidak ada sesi yang cocok",
    tooManyMatches: "Terlalu banyak kecocokan — persempit pencarian Anda",
    hostLoadFailed: "{{host}}: Tidak dapat memuat riwayat",
    searchPlaceholder: "Riwayat pencarian",
    actions: {
      loadMore: "Muat lebih banyak",
      clearSearch: "Hapus pencarian",
    },
    matchUser: "Pesan pengguna",
    matchAssistant: "Balasan asisten",
    contentSearchPartial:
      "{{host}}: Mencari cuplikan pesan yang disimpan. Beberapa sejarah mungkin hilang.",
    contentSearchUnavailable: "{{host}}: Hanya mencari nama, judul dan cabang.",
    contentSearchLimited:
      "{{host}}: Pencarian pesan mencapai batasnya. Coba pencarian yang lebih sempit.",
  },
  waiting: {
    title: "menunggu",
    subtitle: "Obrolan menunggu waktu atau penggunaan kembali",
  },
  sendLater: {
    title: "Kirim nanti",
    cancel: "Batalkan",
    submit: "Jadwal",
    scheduling: "Penjadwalan...",
    whenLabel: "Kapan",
    whenHint:
      "Penundaan (2 jam, 45 menit), waktu (21:30), tanggal (10-12-2026) atau reset.",
    whenPlaceholder: "2 jam, 21:30, 10-12-2026 atau reset",
    whenInvalid: "Gunakan 2 jam, 21:30, 10-12-2026 atau setel ulang.",
    open: "Kirim nanti",
  },
  agentList: {
    fallbackTitle: "Sesi baru",
    dateSections: {
      recent: "Terbaru",
      today: "Hari ini",
      yesterday: "Kemarin",
      thisWeek: "Minggu ini",
      thisMonth: "Bulan ini",
      older: "Lebih tua",
    },
    status: {
      initializing: "Memulai",
      idle: "Menganggur",
      running: "Berjalan",
      error: "Galat",
      closed: "Tertutup",
    },
    badges: {
      archived: "Diarsipkan",
      pending: "{{count}} tertunda",
      attention: "Perhatian",
    },
    archiveSheet: {
      hostOffline: "Tuan rumah secara offline",
      runningAgent:
        "Agen ini masih berjalan. Mengarsipkannya akan menghentikan agen.",
      archive: "Arsipkan",
      title: "Agen arsip?",
      message:
        "Pengarsipan menghentikan agen ini dan menghapusnya dari daftar aktif di semua perangkat yang terhubung. Subagen yang dikelola juga dapat diarsipkan. Percakapan tetap disimpan di Obrolan yang diarsipkan, tempat Anda dapat membatalkan pengarsipannya.",
      failed:
        "Tidak dapat mengarsipkan agen. Periksa koneksi komputer dan coba lagi.",
    },
  },
  message: {
    diagram: {
      diagram: "Diagram",
      zoomIn: "Perbesar",
      zoomOut: "Perkecil",
      resetZoom: "Setel ulang tampilan",
      fullscreen: "Layar penuh",
      viewSource: "Lihat sumber",
      viewDiagram: "Lihat diagram",
    },
    actions: {
      copyQuote: "Salin kutipan",
      copyCode: "Salin kode",
      copyTurn: "Salin giliran",
      copyMessage: "Salin pesan",
      forkMenu: "Cabang obrolan dari sini",
      turnStats: "Ubah statistik",
      forkInNewTab: "Garpu di tab baru",
      forkInNewWorkspace: "Garpu di ruang kerja baru",
      forkUnavailable: "Perbarui host untuk menggunakan ini.",
      forkMissingWorkspace: "Agen ini tidak berada di ruang kerja.",
      forkFailed: "Gagal melakukan percabangan obrolan",
      openFile: "Buka berkas",
      copied: "Disalin",
      forkInNewChat: "Beralih ke obrolan baru",
    },
    attachments: {
      dismissImage: "Tutup gambar",
      closeImage: "Tutup gambar",
      imageLoadFailed: "Tidak dapat memuat gambar",
      imageUnavailable: "Gambar tidak tersedia",
      imagePreviewUnavailable: "Pratinjau gambar tidak tersedia.",
      imagePreviewLoadFailed: "Tidak dapat memuat pratinjau gambar.",
      review: "Tinjauan",
      commentsOne: "1 komentar",
      commentsMany: "{{count}} komentar",
      textAttachment: "Lampiran teks",
      text: "Teks",
      file: "Mengajukan",
      openInTab: "Buka di tab",
      openChatHistory: "Buka riwayat obrolan",
      chatHistoryTitle: "Riwayat obrolan",
      chatHistorySnapshot:
        "Percakapan asli tidak lagi tersedia. Menampilkan salinan yang disimpan dengan pesan ini.",
      chatHistoryUnavailable: "Riwayat obrolan ini tidak lagi tersedia.",
    },
    speak: {
      header: "Berbicara",
    },
    activity: {
      details: "Detail",
    },
    dictation: {
      insecureContext:
        "Buka Amble melalui HTTPS atau localhost untuk menggunakan mikrofon.",
      unsupported: "Dikte tidak tersedia di browser ini.",
      noMicrophone: "Hubungkan mikrofon dan coba lagi.",
      permissionDenied: "Izinkan akses mikrofon dan coba lagi.",
      startFailed: "Tidak dapat memulai dikte. Coba lagi.",
      paused: "Mikrofon terputus. Menunggu untuk melanjutkan…",
      start: "Mulai dikte suara",
      cancel: "Batalkan dikte",
      retry: "Coba lagi dikte",
      insert: "Sisipkan transkripsi",
      insertAndSend: "Masukkan transkripsi dan kirim",
      failed: "Dikte gagal: {{error}}",
      failedRetry: "Dikte gagal. Ketuk coba lagi.",
      liveStarted: "Mendikte. Kata-kata muncul dalam pesan saat dikenali.",
      liveDone: "Dikte menambahkan {{count}} kata.",
      liveDone_one: "Dikte menambahkan {{count}} kata.",
      liveDone_other: "Dikte menambahkan {{count}} kata.",
      liveFailedKept:
        "Dikte gagal. Kata-kata yang dikenali sejauh ini disimpan dalam pesan.",
    },
    question: {
      responseFailed: "Tidak dapat mengirimkan tanggapan Anda. Coba lagi.",
      submit: "Kirim",
      next: "Berikutnya",
      answerPlaceholder: "Ketikkan jawabanmu...",
      otherPlaceholder: "Lainnya...",
    },
    backgroundWork: {
      heartbeat: "Denyut jantung",
      pillOne: "1 tugas latar belakang",
      pillMany: "{{count}} tugas latar belakang",
      notRunning: "Tidak lagi berjalan",
      dismiss: "Tutup",
      stop: "Hentikan",
      stopping: "Henti…",
      stopError: "Tidak dapat mengonfirmasi penghentian.",
      label: "Latar belakang",
      title: "Pekerjaan latar belakang",
      waiting: "Menunggu detail pekerjaan latar belakang",
      error: "Tidak dapat memuat pekerjaan latar belakang",
      retry: "Coba Lagi",
      running: "Pekerjaan latar belakang berjalan",
      shell: "Kerang",
      monitor: "Memantau",
      other: "Pekerjaan lainnya",
    },
    todo: {
      title: "Tugas",
      empty: "Belum ada tugas.",
      tasksProgress: "{{completed}}/{{total}} tugas",
      activity: {
        created: "Membuat tugas {{count}}",
        added: "Ditambahkan",
        started: "Dimulai",
        completed: "Diselesaikan",
      },
      currentTask: "Tugas saat ini: {{task}}",
    },
    turnFooter: {
      workedFor: "Bekerja untuk {{duration}}",
    },
    providerSwitch: {
      switched: "Beralih dari {{from}} ke {{to}}",
      contextSummary:
        "{{count}} item yang ditransfer ({{chars}} / {{budget}} karakter)",
      trimmed: "Dipangkas: {{reasons}}",
      reasonTailWindow: "sejarah yang lebih tua di luar jendela",
      reasonCharBudget: "anggaran karakter",
    },
    compaction: {
      loading: "Memadatkan...",
      auto: "Konteks otomatis dipadatkan",
      manual: "Konteks dipadatkan secara manual",
      withTokens: "Konteks dipadatkan ({{tokens}}K token)",
      completed: "Konteksnya dipadatkan",
    },
    video: {
      play: "Putar",
      pause: "Jeda",
      mute: "Bisukan",
      unmute: "Bunyikan",
      volume: "Volume",
    },
  },
  importSession: {
    title: "Sesi impor",
    chooseHostTitle: "Impor dari tuan rumah",
    searchPlaceholder: "Sesi pencarian...",
    scope: {
      host: "Sesi pada {{host}}",
      workspace: "Ruang kerja ini",
    },
    filters: {
      all: "Semua",
    },
    status: {
      connectHost: "Hubungkan ke host untuk mengimpor sesi",
      updateHost: "Perbarui host untuk mengimpor sesi.",
      noProviders: "Tidak ada penyedia yang dapat diimpor yang diaktifkan.",
      loading: "Memuat sesi terkini...",
      failedProvider: "Tidak dapat memuat sesi {{provider}}",
      failedImport: "Tidak dapat mengimpor sesi yang dipilih.",
    },
    actions: {
      refresh: "Segarkan sesi",
      showAll: "Tampilkan semua",
      loadMore: "Muat lebih banyak",
    },
    preview: {
      untitledSession: "Sesi tanpa judul",
      noPrompt: "Tidak ada pratinjau cepat",
    },
    empty: {
      noRecent: "Tidak ada sesi terbaru untuk diimpor.",
      noMatches: "Tidak ada sesi yang cocok dengan penelusuran Anda.",
      alreadyImported: "Semua sesi terbaru sudah diimpor.",
      noProviderSessions: "Tidak ada sesi {{provider}} yang ditemukan.",
    },
    row: {
      importing: "Pengimporan...",
    },
    providerSessions: "Sesi agen",
    handoff: {
      openExport: "Buka file ekspor",
      searchConversations: "Cari judul percakapan",
      exportLoaded_one: "{{name}} · {{count}} percakapan siap ditinjau",
      exportLoaded_other: "{{name}} · {{count}} percakapan siap ditinjau",
      ignoredFiles_one: "{{count}} file yang tidak terkait dihilangkan.",
      ignoredFiles_other: "{{count}} file yang tidak terkait dihilangkan.",
      exportLoaded: "{{name}} · {{count}} percakapan siap ditinjau",
      ignoredFiles: "{{count}} file yang tidak terkait dihilangkan.",
      title: "File atau teks",
      hint: "Hadirkan percakapan dari ChatGPT, Claude atau aplikasi lain. Tempelkan teks obrolan atau percakapan yang diekspor JSON, lalu tinjau sebelum melanjutkan.",
      source: "Aplikasi obrolan asli",
      input: "Teks percakapan atau JSON",
      inputPlaceholder: "Tempelkan percakapan, atau JSON dari ekspor data Anda",
      review: "Tinjau percakapan",
      conversation: "Pilih percakapan",
      showMessage: "Lihat pesan lengkap",
      hideMessage: "Sembunyikan pesan lengkap",
      contextSource: "Konteks dari {{source}}",
      textOnly:
        "Hanya teks percakapan yang disertakan. Gambar, file, keluaran alat, dan cabang alternatif tidak ditransfer.",
      truncated:
        "Pratinjau ini hanya mencakup karakter {{limit}} terbaru. Tinjau atau edit konteks persisnya di bawah sebelum melanjutkan.",
      omittedConversations:
        "Percakapan {{count}} tidak memiliki teks yang didukung dan dilewati.",
      context: "Konteks untuk dikirim",
      contextRequired: "Tambahkan konteks percakapan sebelum melanjutkan.",
      requestRequired: "Jelaskan langkah selanjutnya sebelum melanjutkan.",
      project: "Proyek",
      chooseProject: "Pilih proyek",
      noProjects:
        "Tambahkan atau buka proyek di komputer ini untuk melanjutkan konteks ini.",
      provider: "Lanjutkan menggunakan",
      chooseProvider: "Pilih perangkat lunak agen",
      noProviders:
        "Hubungkan perangkat lunak agen di AI & Agen untuk melanjutkan.",
      loadingProviders: "Memeriksa perangkat lunak agen yang tersedia…",
      providerUnavailable:
        "Perangkat lunak agen yang dipilih tidak tersedia. Hubungkan kembali atau pilih yang lain.",
      projectUnavailable:
        "Proyek yang dipilih tidak tersedia. Hubungkan kembali atau pilih yang lain.",
      nextRequest: "Apa yang ingin Anda lakukan selanjutnya?",
      requestPlaceholder: "Jelaskan langkah selanjutnya untuk proyek ini",
      newSession:
        "Ini membuat sesi baru menggunakan akun dan persetujuan yang dikonfigurasi dari agen yang dipilih. Itu tidak melanjutkan obrolan web asli Anda.",
      continue: "Lanjutkan dengan konteks ini",
      creating: "Membuat sesi…",
      sources: {
        chatgpt: "ObrolanGPT",
        claude: "Claude",
        other: "Aplikasi lain",
      },
      errors: {
        empty: "Tempelkan percakapan untuk ditinjau.",
        fileTooLarge:
          "File ini melebihi 20 MB. Pilih ekspor yang lebih kecil atau tempel satu percakapan.",
        invalidArchive:
          "ZIP ini tidak dapat dibaca. Export lagi atau pilih file JSON percakapannya.",
        unsafeArchive:
          "ZIP ini berisi jalur atau entri yang tidak didukung. Pilih file percakapan JSON sebagai gantinya.",
        archiveTooLarge:
          "ZIP ini melebihi batas impor. Pilih ekspor yang lebih kecil atau satu file percakapan.",
        unsupportedFile: "Pilih satu JSON, ekspor percakapan teks atau ZIP.",
        readFailed:
          "File tidak dapat dibuka. Pilih lagi atau tempel percakapan.",
        tooLarge:
          "Gunakan ekspor yang lebih kecil atau tempel satu percakapan (hingga 2 juta karakter dan 500 percakapan).",
        invalidJson:
          "JSON ini tidak lengkap atau tidak valid. Tempelkan percakapan lengkap JSON atau teks obrolan.",
        unsupported:
          "Tidak ditemukan teks percakapan yang didukung. Tempelkan teks obrolan, percakapan ChatGPT JSON, atau Claude percakapan JSON.",
        ambiguousBranch:
          "Cabang percakapan ChatGPT tidak dapat ditentukan. Tempelkan teks percakapan sebagai gantinya.",
        createFailed:
          "Sesi tidak dapat dibuat. Periksa koneksi dan coba lagi; mencoba kembali konteks yang tidak diubah akan menggunakan kembali permintaan yang sama.",
        contextTooLarge:
          "Persingkat konteksnya menjadi 24.000 karakter sebelum melanjutkan.",
        requestTooLarge:
          "Persingkat permintaan berikutnya menjadi 8.000 karakter sebelum melanjutkan.",
      },
    },
    archived: {
      title: "Amble sejarah",
      open: "Buka {{title}}",
      hint: "Obrolan yang Anda arsipkan. Pembukaan satu menunjukkan apa adanya; tidak ada yang dikirim.",
      loading: "Memuat obrolan yang diarsipkan…",
      failed: "Tidak dapat memuat obrolan yang diarsipkan.",
      empty: "Tidak ada obrolan yang diarsipkan.",
      noMatches: "Tidak ada obrolan yang diarsipkan yang cocok.",
    },
    hidden: {
      title: "Agen tersembunyi",
      hint: "Agen disembunyikan dari daftar ruang kerja. Pembukaan satu menunjukkan apa adanya; tidak ada yang dikirim.",
      loading: "Memuat agen tersembunyi…",
      failed: "Tidak dapat memuat agen tersembunyi.",
      empty: "Tidak ada agen tersembunyi.",
      noMatches: "Tidak ada agen tersembunyi yang cocok.",
    },
    historyFilters: {
      archived: "Obrolan yang diarsipkan",
    },
    addAll: {
      action: "Tambahkan semua obrolan {{provider}}",
      hint: "Menambahkan setiap obrolan {{provider}} yang tersimpan di komputer ini, dengan folder proyeknya. Tidak ada yang dikirim.",
      added_one: "{{count}} percakapan ditambahkan ke Amble.",
      added_other: "{{count}} percakapan ditambahkan ke Amble.",
      failed_one: "{{count}} percakapan tidak dapat ditambahkan.",
      failed_other: "{{count}} percakapan tidak dapat ditambahkan.",
      stop: "Hentikan impor",
      resume: "Coba lagi impor",
      states: {
        discovering: "Menemukan percakapan yang disimpan…",
        adding: "Menambahkan percakapan…",
        complete: "Riwayat yang tersedia ditambahkan",
        stopped: "Impor dihentikan",
        failed: "Beberapa sejarah masih perlu mendapat perhatian",
      },
      errors: {
        unsupported:
          "Aplikasi ini tidak mendukung penemuan riwayat tersimpan di komputer ini. Percakapan Amble yang ada tetap tersedia di Amble riwayat.",
        discovery:
          "Sejarah tidak bisa dibaca. Periksa koneksi komputer ini dan pengaturan aplikasi, lalu coba lagi.",
        import:
          "Beberapa percakapan tidak dapat ditambahkan. Impor Anda yang berhasil disimpan; coba lagi untuk melanjutkan dengan apa yang tersisa.",
        incomplete:
          "Tuan rumah membalas percakapan yang sudah diproses. Discovery tidak dapat memastikan penyelesaiannya. Segarkan koneksi host dan coba lagi.",
      },
    },
    webApps: {
      chatgptUnavailable:
        "Masuk ChatGPT tidak memberikan Amble akses ke riwayat dan proyek obrolan web atau aplikasi Anda. Codex sesi di komputer ini dapat ditambahkan dengan memilih Codex.",
      claudeUnavailable:
        "Amble tidak dapat secara otomatis membaca Claude obrolan dan proyek web atau aplikasi melalui koneksi riwayat pribadi yang didukung. Claude Sesi kode di komputer ini dapat ditambahkan dengan memilih Claude Kode.",
    },
    bulk: {
      done: "Selesai",
      selected_one: "{{count}} dipilih",
      selected_other: "{{count}} dipilih",
      selectAllShown: "Pilih semua yang ditampilkan",
      clear: "Jernih",
      import_one: "Impor sesi {{count}}",
      import_other: "Impor sesi {{count}}",
      importing: "Mengimpor {{completed}} dari {{total}}...",
      stop: "Hentikan",
      retryFailed_one: "Coba lagi {{count}} gagal",
      retryFailed_other: "Coba lagi {{count}} gagal",
      finished: "Mengimpor {{imported}} dari {{total}}",
      failed_one: "{{count}} gagal",
      failed_other: "{{count}} gagal",
      stopped: "Dihentikan",
    },
    continuationHint:
      "Pilih sesi yang disimpan di komputer ini. Melanjutkan menggunakan perangkat lunak agen asli dan akun yang tersedia.",
    fromLink: "Dari tautan",
    recoveryHint:
      "Impor kembali sesi yang diarsipkan untuk memulihkan percakapannya.",
  },
  workspace: {
    route: {
      loading: "Memuat ruang kerja",
      connecting: "Menghubungkan",
      hostOffline: "{{hostName}} sedang offline",
      cannotReachHost: "Tidak dapat mencapai {{hostName}}",
      hostStatus: "Status tuan rumah: {{status}}",
      needsHostUpgrade: "Perbarui host Anda untuk memulihkan ruang kerja ini",
      manageHost: "Kelola tuan rumah",
      recovery: {
        archivedTitle: "Ruang kerja diarsipkan",
        restoreDescription:
          "Pulihkan {{workspaceName}} untuk kembali ke agennya. Pohon kerjanya akan menggunakan cabang {{branch}}.",
        restoreWithoutBranchDescription:
          "Pulihkan {{workspaceName}} untuk kembali ke agennya.",
        unarchiveDescription:
          "{{workspaceName}} diarsipkan. Batalkan pengarsipan untuk membukanya lagi.",
        restoreAction: "Memulihkan",
        unarchiveAction: "Batalkan pengarsipan",
        restoringTitle: "Memulihkan ruang kerja",
        restoringAction: "Memulihkan...",
        unavailableTitle: "Ruang kerja tidak tersedia",
        checkFailedTitle: "Tidak dapat memeriksa ruang kerja",
      },
    },
    hoverCard: {
      scriptsAccessibility: "Skrip ruang kerja",
      copyPath: "Salin Jalur",
      copyBranchName: "Salin nama cabang",
      copied: "Disalin",
    },
    linkActions: {
      openInPaseo: "Buka di Amble",
      openInDefaultBrowser: "Buka di browser bawaan",
      copyLink: "Salin Tautan",
      linkCopiedLabel: "Link",
    },
    fileActions: {
      revealInFiles: "Buka di File",
      openInDefaultApp: "Buka di aplikasi default",
      pathCopiedLabel: "Jalur",
      relativePathCopiedLabel: "Jalur relatif",
      openInDefaultAppFailed: "Tidak dapat membuka file di aplikasi defaultnya",
      outsideWorkspace: "File ini berada di luar ruang kerja",
      notFoundInFiles: "File tidak ditemukan di File",
      openFile: "Buka berkas",
      openIn: "Buka di {{target}}",
      openToSide: "Terbuka ke samping",
      copyPath: "Salin Jalur",
      copyRelativePath: "Salin jalur relatif",
      revealIn: "Terungkap di {{target}}",
      download: "Unduh",
      addToChat: "Tambahkan ke obrolan",
      moreActions: "Lebih banyak tindakan",
      newFile: "Berkas baru",
      newFolder: "Folder baru",
      collapseFolder: "Ciutkan folder",
      rename: "Ganti Nama",
      duplicate: "Duplikat",
      revert: "Buang perubahan",
      delete: "Hapus",
      confirmDelete: {
        fileTitle: "Hapus berkas?",
        folderTitle: "Hapus map?",
        message: '"{{name}}" akan dihapus secara permanen.',
        confirm: "Hapus",
        cancel: "Batalkan",
      },
      confirmRevert: {
        title: "Hapus perubahan?",
        message: 'Perubahan pada "{{name}}" akan dibuang secara permanen.',
        confirm: "Buang",
        cancel: "Batalkan",
        failed: "Gagal membuang perubahan",
      },
      openWithDefault: "Buka dengan aplikasi bawaan",
    },
    fileExplorer: {
      selection: {
        select: "Pilih file",
        open: "Buka yang dipilih ({{count}})",
        cancel: "Batalkan",
        hint: "Pilih file untuk dibuka bersama.",
      },
      search: {
        modes: {
          files: "File",
          text: "Cari teks",
        },
        placeholders: {
          all: "Cari",
          files: "Temukan file…",
          text: "Temukan teks dalam file…",
        },
        accessibility: {
          searchAll: "Cari nama file dan konten yang disimpan",
          matchCase: "Kasus pertandingan",
          matchWholeWord: "Cocokkan seluruh kata",
          regex: "Gunakan ekspresi reguler",
          searchFilenames: "Cari nama file",
          searchText: "Cari teks dalam file",
          clearQuery: "Hapus pencarian",
          clearScope: "Hapus cakupan pencarian",
        },
        scope: {
          label: "Lingkup pencarian ke file atau folder",
          wholeWorkspace: "Seluruh ruang kerja",
          chip: "Cakupan: {{path}}",
        },
        states: {
          namesUnavailable:
            "Pencarian nama file tidak tersedia. Pencarian konten selesai.",
          contentsUnavailable:
            "Pencarian konten tidak tersedia. Pencarian nama file selesai.",
          searching: "Mencari...",
          empty: "Tidak Ada Hasil",
          hostUpdate: "Perbarui host untuk mencari file",
          error: "Pencarian tidak tersedia. Segarkan dan coba lagi.",
        },
        status: {
          results: "{{count}} hasil",
          truncated: "batas tercapai; mempersempit pencarian Anda",
          skipped: "{{count}} entri dilewati dalam pencarian",
        },
      },
      filter: {
        placeholder: "Cari file",
        clear: "Hapus pencarian",
        loading: "Mencari file...",
        empty: "Tidak ada file yang cocok",
      },
      sort: {
        name: "Nama",
        modified: "Dimodifikasi",
        size: "Ukuran",
      },
      context: {
        size: "Ukuran",
        modified: "Dimodifikasi",
      },
      actions: {
        back: "Kembali",
        retry: "Coba Lagi",
        refresh: "Segarkan file",
        refreshing: "Menyegarkan file",
        hideHiddenFiles: "Sembunyikan file tersembunyi",
        showHiddenFiles: "Tampilkan file tersembunyi",
      },
      empty: {
        noFiles: "Tidak ada file",
        noVisibleFiles: "Tidak ada file yang terlihat",
      },
      states: {
        unavailable: "Ruang kerja tidak tersedia",
        loading: "Memuat file...",
      },
      errors: {
        failedToListDirectory: "Gagal mencantumkan direktori",
        createFailed: "Gagal membuat entri",
        renameFailed: "Gagal mengganti nama entri",
        duplicateFailed: "Gagal menggandakan entri",
        revealFailed: "Gagal menampilkan entri",
        deleteFailed: "Gagal menghapus entri",
      },
      draft: {
        filePlaceholder: "Nama berkas",
        folderPlaceholder: "Nama folder",
      },
    },
    setup: {
      updateHost: "Perbarui host untuk melihat detail pengaturan ruang kerja",
      descriptor: {
        label: "Penyiapan",
        completed: "Penyiapan selesai",
        failed: "Penyiapan gagal",
        workspace: "Pengaturan ruang kerja",
        blocked: "Penyiapan diblokir",
      },
      status: {
        running: "Berjalan",
        completed: "Diselesaikan",
        failed: "gagal",
        waiting: "Menunggu keluaran pengaturan",
        blocked: "Diblokir",
      },
      waiting: "Menyiapkan ruang kerja...",
      blocked: {
        title: "Penyiapan tidak dijalankan",
        description:
          "PR ini berasal dari {{repository}}, repositori yang berbeda. Penyiapan dan skripnya dapat menjalankan kode yang belum Anda tinjau.",
        run: "Jalankan pengaturan",
        runFailed: "Gagal menjalankan penyiapan ruang kerja",
      },
      empty: {
        noCommands:
          "Tidak ada perintah pengaturan yang dijalankan untuk ruang kerja ini.",
      },
      accessibility: {
        noCommands:
          "Tidak ada perintah pengaturan yang dijalankan untuk ruang kerja ini",
        log: "Log pengaturan ruang kerja",
      },
      log: {
        noOutput: "Tidak ada keluaran",
      },
    },
    browser: {
      unavailable: {
        title: "Browser hanya untuk desktop",
        subtitle:
          "Buka ruang kerja ini di Electron untuk menggunakan browser bawaan.",
      },
      session: "Sesi peramban {{browserId}}",
      profiles: {
        default: "default",
        label: "Profil peramban: {{profile}}",
        newProfile: "Profil baru",
        createProfile: "Buat profil",
        namePlaceholder: "Nama profil",
        creating: "Membuat...",
        create: "Buat",
        duplicateName: "Profil dengan nama ini sudah ada",
        reservedName: "Nama ini dicadangkan",
        invalidName: "Gunakan hingga 80 karakter",
        notFound: "Profil tidak ditemukan",
        saveFailed: "Tidak dapat menyimpan profil",
        attachFailed: "Tidak dapat membuka profil browser",
      },
      controls: {
        back: "Kembali",
        forward: "Maju",
        stopLoading: "Berhenti memuat",
        refresh: "Muat ulang",
        browserUrl: "Peramban URL",
        enterUrl: "Masukkan URL",
        openDevTools: "Buka alat pengembang browser",
        cancelSelector: "Batalkan pemilih elemen",
        annotateElement: "Elemen anotasi",
        screenshotElement: "Elemen tangkapan layar",
        screenshotCopied: "Tangkapan layar disalin ke papan klip",
        elementCopied: "Elemen disalin ke clipboard",
        screenshotFailed: "Tidak dapat menyalin tangkapan layar",
        selectorLoading: "Tunggu hingga halaman selesai dimuat",
        selectorFailed: "Tidak dapat memulai pemilih elemen",
        visualControls: "Kontrol visual",
        visualControlsSurface: "Pratinjau peramban",
        visualControlsCopied: "Kumpulan perubahan visual disalin",
        visualControlsElementUnavailable:
          "Pratinjau langsung tidak dapat menjangkau elemen yang dipilih di sini; kumpulan perubahan tetap hanya untuk ekspor.",
      },
      annotate: {
        title: "Elemen anotasi",
        placeholder: "Pesan kepada agen tentang elemen ini…",
        submit: "Lampirkan",
        cancel: "Batalkan",
      },
      devices: {
        label: "Ukuran perangkat",
        responsive: "Responsif",
      },
      errors: {
        failedToLoad: "Gagal memuat halaman",
        invalidUrl: "Peramban tidak valid URL",
        unsupportedProtocol:
          "Memblokir browser yang tidak didukung URL: {{protocol}}",
      },
      routing: {
        tooltipHost:
          "Menjelajah melalui {{hostName}}. Klik untuk menjelajah secara lokal.",
        tooltipLocal:
          "Menjelajah secara lokal. Klik untuk menelusuri {{hostName}}.",
        switchToLocal: "Alihkan perutean browser dari {{hostName}} ke Lokal",
        switchToHost: "Alihkan perutean browser dari Lokal ke {{hostName}}",
      },
      proxy: {
        connecting: "Menghubungkan ke {{hostName}}...",
        reconnecting: "Menyambungkan kembali ke {{hostName}}...",
        updateTitle: "Perbarui {{hostName}} untuk menelusuri host ini",
        updateDescription: "Host ini belum mendukung proksi browser.",
        offlineTitle: "{{hostName}} sedang offline",
        offlineDescription:
          "Tunggu hingga host terhubung kembali atau menjelajah secara lokal.",
        errorTitle: "Tidak dapat menghubungkan proksi browser",
        browseLocally: "Jelajahi secara lokal",
      },
    },
    terminal: {
      hostDisconnected: "Tuan rumah tidak terhubung",
      updateHost: "Perbarui host untuk menggunakan penyaji terminal asli.",
      restoreRequiresUpdate: "Perbarui host untuk melihat terminal.",
      unableToSubscribe: "Tidak dapat berlangganan terminal",
      fileUploaded: "Berkas diunggah",
      pasteFileFailed: "Gagal menempelkan file: {{reason}}",
      uploadingFile: "Mengunggah berkas…",
      connected: "Terhubung",
      connecting: "Menghubungkan...",
      connectionError: "Kesalahan koneksi",
    },
    sheet: {
      openAsTab: "Buka sebagai tab",
    },
    tabs: {
      loading: "Memuat...",
      modified: "Perubahan yang belum disimpan",
      loadingAgentTitle: "Memuat judul agen",
      fallback: {
        newAgent: "Agen baru",
        setup: "Penyiapan",
        workspaceSetup: "Pengaturan ruang kerja",
        terminal: "Terminal",
        browser: "Peramban",
        agent: "Agen",
        workspace: "Ruang kerja",
        tasks: "Tugas",
        remoteDesktop: "Desktop Jarak Jauh",
        preview: "Pratinjau",
        localApps: "Desktop Jarak Jauh",
      },
      switcher: {
        trigger: "Beralih tab ({{count}} terbuka)",
        title: "Tab ruang kerja",
        searchPlaceholder: "Tab pencarian",
      },
      menu: {
        openFor: "Buka menu untuk {{label}}",
        copyResumeCommand: "Salin perintah resume",
        copyAgentId: "Salin id agen",
        copyTerminalId: "Salin id terminal",
        copyFilePath: "Salin jalur file",
        rename: "Ganti Nama",
        closeAbove: "Tutup tab di atas",
        closeBelow: "Tutup tab di bawah",
        closeLeft: "Dekat ke kiri",
        closeRight: "Dekat ke kanan",
        closeOthers: "Tutup tab lainnya",
        moveToMain: "Pindah ke panel utama",
        reloadAgent: "Muat ulang agen",
        reloadAgentTooltip:
          "Muat ulang agen untuk memperbarui keterampilan, MCP, atau status login.",
        close: "Tutup",
        renameTerminal: "Ganti nama terminal",
        renameAgent: "Ganti nama agen",
        archiveAgent: "Agen arsip",
        closeFinishedAgents: "Arsipkan agen yang sudah jadi",
        reattachPanels: "Pasang kembali",
        moveToNewWindow: "Pindah ke jendela baru",
        muteTab: "Bisukan tab",
        unmuteTab: "Suarakan tab",
        stopTerminal: "Hentikan dan tutup terminal",
      },
      actions: {
        newTab: "Tab baru",
        newAgent: "Agen baru",
        newTerminal: "Terminal baru",
        preparingTerminal: "Mempersiapkan tab terminal",
        preparingTerminalTooltip: "Mempersiapkan terminal...",
        newBrowser: "Peramban baru",
        maximizePane: "Maksimalkan panel",
        restorePane: "Pulihkan panel",
        closePane: "Tutup panel",
        exitFocusMode: "Keluar dari mode fokus",
        splitRight: "Pisahkan panel ke kanan",
        splitDown: "Pisahkan panel ke bawah",
        changes: "Perubahan",
        files: "File",
        pullRequest: "Tarik permintaan",
        terminalProfilesMenu: "Profil terminal",
        editTerminalProfiles: "Sunting profil",
        preview: "Pratinjau",
      },
      explorerSidebar: {
        open: "Buka bilah sisi Explorer",
        close: "Tutup bilah sisi Explorer",
        toggle: "Alihkan bilah sisi Explorer",
        changes: "Perubahan",
        files: "File",
        agents: "Agen",
        moveLeft: "Pindahkan Penjelajah ke kiri",
        moveRight: "Pindahkan Explorer ke kanan",
        automaticPlacement: "Gunakan penempatan otomatis",
      },
      toasts: {
        copyFailed: "Penyalinan gagal",
        agentIdCopiedLabel: "ID Agen",
        terminalIdCopiedLabel: "ID Terminal",
        resumeCommandCopiedLabel: "melanjutkan perintah",
        resumeIdUnavailable: "ID Lanjutkan tidak tersedia",
        resumeCommandUnavailable: "Perintah lanjutkan tidak tersedia",
        reloadingAgent: "Memuat ulang agen...",
        reloadedAgent: "Agen yang diisi ulang",
        reloadedAgentHistoryDiverged:
          "Agen dimuat ulang, tetapi riwayat penyedia tidak cocok dengan obrolan ini, sehingga tidak disinkronkan",
        failedToReloadAgent: "Gagal memuat ulang agen",
        failedToCloseAgent: "Gagal menutup agen",
        failedToReattach:
          "Tidak dapat memasang kembali panel. Biarkan jendela asli tetap terbuka dan coba lagi.",
        cannotReattach:
          "Simpan panel yang belum disimpan dan tutup pratinjau asli sebelum memasangkannya kembali.",
        failedToMove:
          "Tidak dapat memindahkan tab. Itu tetap berada di jendela asli.",
      },
      confirmations: {
        close: "Tutup",
        cancel: "Batalkan",
        archive: "Arsipkan",
        unsavedTitle: "Perubahan yang belum disimpan",
        unsavedMessage:
          "Tab ini memiliki perubahan yang belum disimpan. Menutupnya akan membuang draf.",
        closeWithoutSaving: "Tutup tanpa menyimpan",
        closePaneTitle: "Tutup panel?",
        bulkUnsaved:
          "{{count}} tab memiliki perubahan yang belum disimpan. Penutupan akan membuang draf tersebut.",
        closeTerminalTitle: "Tutup terminalnya?",
        closeTerminalMessage:
          "Setiap proses yang berjalan di terminal ini akan segera dihentikan.",
        archiveRunningAgentTitle: "Agen pengelola arsip?",
        archiveRunningAgentMessage:
          "Agen ini masih berjalan. Mengarsipkannya akan menghentikan agen dan menutup tab.",
        closeTabsLeftTitle: "Tutup tab di sebelah kiri?",
        closeTabsRightTitle: "Tutup tab di sebelah kanan?",
        closeOtherTabsTitle: "Tutup tab lain?",
        bulk: {
          all: "Ini akan mengarsipkan {{agents}} agen, menutup {{terminals}} terminal, dan menutup {{tabs}} tab. Setiap proses yang berjalan di terminal tertutup akan segera dihentikan.",
          agentsAndTerminals:
            "Ini akan mengarsipkan {{agents}} agen dan menutup {{terminals}} terminal. Setiap proses yang berjalan di terminal tertutup akan segera dihentikan.",
          terminalsAndTabs:
            "Ini akan menutup {{terminals}} terminal dan menutup {{tabs}} tab. Setiap proses yang berjalan di terminal tertutup akan segera dihentikan.",
          agentsAndTabs:
            "Ini akan mengarsipkan {{agents}} agen dan menutup {{tabs}} tab.",
          terminals:
            "Ini akan menutup terminal {{terminals}}. Setiap proses yang berjalan di terminal tertutup akan segera dihentikan.",
          tabs: "Ini akan menutup tab {{tabs}}.",
          agents: "Ini akan mengarsipkan {{agents}} agen.",
        },
        stopTerminalConfirm: "Berhenti dan tutup",
        closeFinishedAgentsTitle: "Arsipkan agen yang sudah jadi?",
      },
    },
    header: {
      actions: {
        workspaceActions: "Tindakan ruang kerja",
        workspaceActionsUnhealthy: "Tindakan ruang kerja, layanan tidak sehat",
        newAgent: "Agen baru",
        newTerminal: "Terminal baru",
        newBrowser: "Tab peramban baru",
        importSession: "Sesi impor",
        copyPath: "Salin jalur ruang kerja",
        copyBranchName: "Salin nama cabang",
        showSetup: "Tampilkan pengaturan",
        publish: "Menerbitkan",
        shareApp: "Bagikan aplikasi",
        dependencyAlerts: "Peringatan ketergantungan",
        changes: "Perubahan",
        openInEditor: "Buka di editor",
        publishDeploy: "Publikasikan & terapkan",
        deploy: "Menyebarkan",
      },
      toasts: {
        workspacePathUnavailable: "Jalur ruang kerja belum tersedia",
        branchNameUnavailable: "Nama cabang tidak tersedia",
        terminalQueued:
          "Mempersiapkan ruang kerja, membuka terminal ketika siap...",
        workspacePathCopiedLabel: "Jalur ruang kerja",
        branchNameCopiedLabel: "Nama cabang",
      },
    },
    scripts: {
      title: "Skrip",
      actions: {
        copyUrl: "Salin URL",
        openService: "Lihat layanan",
        restart: "Mulai ulang",
        run: "Jalankan",
        stop: "Hentikan",
        view: "Lihat di Terminal",
      },
      accessibility: {
        trigger: "Skrip ruang kerja",
        openService: "Lihat layanan {{scriptName}}",
        viewTerminal: "Lihat terminal {{scriptName}}",
        runScript: "Jalankan skrip {{scriptName}}",
        stopScript: "Hentikan {{scriptName}}",
        restartScript: "Mulai ulang {{scriptName}}",
        copyUrl: "Salin {{scriptName}} URL",
        openTunnelUrl: "Buka {{scriptName}} terowongan URL",
        copyTunnelUrl: "Salin {{scriptName}} terowongan URL",
        stopTunnel: "Hentikan terowongan {{scriptName}}",
        tunnel: "{{scriptName}} terowongan",
        script: "{{scriptName}} skrip",
      },
      tunnel: {
        title: "Terowongan",
        connecting: "Menghubungkan...",
        reconnecting: "Menyambungkan kembali...",
        ephemeralNote: "Sementara URL",
        openUrl: "Terowongan terbuka URL",
        copyUrl: "Salin terowongan URL",
        stop: "Hentikan terowongan",
        loadingProviders: "Memeriksa penyedia terowongan...",
        noProviders: "Tidak ada penyedia terowongan yang tersedia.",
        providersLoadFailed: "Gagal memuat penyedia terowongan.",
        retry: "Coba Lagi",
        openFailed: "Gagal membuka terowongan untuk {{scriptName}}",
        stopFailed: "Gagal menghentikan terowongan untuk {{scriptName}}",
        errorFallback: "Terowongan gagal.",
        unavailable: "Tidak tersedia",
      },
      states: {
        exitCode: "keluar {{code}}",
        startFailed: "Gagal memulai {{scriptName}}",
        stopFailed: "Gagal menghentikan {{scriptName}}",
        running: "Berjalan",
        runningCount: "{{count}} berjalan",
      },
    },
    tree: {
      showFolderTree: "Tampilkan pohon folder",
      hideFolderTree: "Sembunyikan pohon folder",
    },
    git: {
      actions: {
        moreOptions: "Opsi lainnya",
        moreActions: "Lebih banyak tindakan",
        commit: {
          label: "Melakukan",
          pending: "Melakukan...",
          success: "Berkomitmen",
          tooltip: "Tahapan semua Perubahan",
        },
        pull: {
          label: "Menarik",
          pending: "Menarik...",
          success: "Ditarik",
        },
        push: {
          label: "Dorongan",
          pending: "Mendorong...",
          success: "Didorong",
        },
        pullAndPush: {
          label: "Tarik dan dorong",
          pending: "Menarik dan mendorong...",
          success: "Menarik dan mendorong",
        },
        viewPr: "Lihat PR",
        viewPr_mr: "Lihat MR",
        createPr: {
          label: "Buat PR",
          pending: "Membuat PR...",
          success: "PR Dibuat",
          label_mr: "Buat MR",
          pending_mr: "Membuat MR...",
          success_mr: "MR Dibuat",
        },
        mergeBranch: {
          label: "Gabungkan secara lokal",
          pending: "Penggabungan...",
          success: "Digabung",
        },
        mergeFromBase: {
          label: "Pembaruan dari {{baseRef}}",
          pending: "Memperbarui...",
          success: "Diperbarui",
        },
        archive: {
          label: "Ruang kerja arsip",
          pending: "Pengarsipan...",
          success: "Diarsipkan",
        },
        mergePr: {
          squash: "Gabungkan PR (labu)",
          merge: "Gabungkan PR (gabungkan)",
          rebase: "Gabungkan PR (rebase)",
          pending: "Menggabungkan PR...",
          success: "PR digabungkan",
          squash_mr: "Gabungkan MR (labu)",
          merge_mr: "Gabungkan MR (gabungkan)",
          rebase_mr: "Gabungkan MR (rebase)",
          pending_mr: "Menggabungkan MR...",
          success_mr: "MR digabungkan",
        },
        autoMerge: {
          enableSquash: "Penggabungan otomatis (squash)",
          enableMerge: "Penggabungan otomatis (gabungan)",
          enableRebase: "Penggabungan otomatis (rebase)",
          enabled: "Penggabungan otomatis diaktifkan",
          enabling: "Mengaktifkan penggabungan otomatis...",
          disabling: "Menonaktifkan penggabungan otomatis...",
          disabled: "Penggabungan otomatis dinonaktifkan",
        },
        unavailable: {
          viewPrNoForge:
            "Tampilan {{noun}} tidak tersedia saat ini karena {{brand}} tidak terhubung",
          pullNoRemote:
            "Pull tidak tersedia di sini karena cabang ini belum terhubung ke remote",
          pullDirty:
            "Pull tidak tersedia saat Anda memiliki perubahan lokal, jadi komit atau simpan terlebih dahulu",
          pullUpToDate: "Pull tidak tersedia karena cabang ini sudah terbaru",
          pushNoRemote:
            "Push tidak tersedia di sini karena cabang ini belum terhubung ke remote",
          pushBehind:
            "Push belum tersedia karena ada perubahan baru yang perlu dilakukan terlebih dahulu",
          pushNothing:
            "Push tidak tersedia karena tidak ada hal baru yang perlu dikirim",
          pushUpstreamGone:
            "Push tidak tersedia karena cabang yang dilacak ini sudah tidak ada lagi",
          pullAndPushNoRemote:
            "Tarik dan dorong tidak tersedia di sini karena cabang ini belum terhubung ke remote",
          pullAndPushDirty:
            "Tarik dan dorong tidak tersedia saat Anda memiliki perubahan lokal, jadi komit atau simpan terlebih dahulu",
          pullAndPushNoIncoming:
            "Tarik dan dorong tidak tersedia karena tidak ada perubahan masuk untuk ditarik terlebih dahulu",
          pullAndPushInSync:
            "Tarik dan dorong tidak tersedia karena cabang ini sudah sinkron",
          pullAndPushNothingToPush:
            "Tarik dan dorong tidak tersedia karena tidak ada hal baru yang dikirim setelah penarikan",
          createPrNoForge:
            "Buat {{noun}} tidak tersedia saat ini karena {{brand}} tidak terhubung",
          createPrNoCommits:
            "Buat PR tidak tersedia karena cabang ini belum memiliki komitmen baru",
          mergeNoBase:
            "Penggabungan tidak tersedia karena kami tidak dapat menentukan cabang dasar",
          mergeDirty:
            "Penggabungan tidak tersedia saat Anda memiliki perubahan lokal, jadi komit atau sembunyikan terlebih dahulu",
          mergeNothing:
            "Penggabungan tidak tersedia karena cabang ini belum memiliki sesuatu yang baru untuk digabungkan",
          updateNoBase:
            "Pembaruan tidak tersedia karena kami tidak dapat menentukan cabang dasar",
          updateDirty:
            "Pembaruan tidak tersedia saat Anda memiliki perubahan lokal, jadi komit atau sembunyikan terlebih dahulu",
          updateCurrent:
            "Pembaruan tidak tersedia karena cabang ini sudah diperbarui dengan {{baseRef}}",
          mergePrNoGithub:
            "Penggabungan PR tidak tersedia saat ini karena GitHub tidak terhubung",
          archiveNotWorktree:
            "Arsip tidak tersedia di sini karena ruang kerja ini tidak dibuat sebagai pohon kerja Amble.",
          mergePrNoForge:
            "Penggabungan {{noun}} tidak tersedia saat ini karena {{brand}} tidak terhubung",
          mergePrMissing:
            "Penggabungan PR tidak tersedia karena belum ada permintaan penarikan",
          mergePrDraft:
            "Penggabungan PR tidak tersedia karena permintaan penarikan masih berupa draf",
          mergePrMerged:
            "Penggabungan PR tidak tersedia karena permintaan penarikan sudah digabungkan",
          mergePrClosed:
            "Penggabungan PR tidak tersedia karena permintaan penarikan ditutup",
          mergePrConflicts:
            "Penggabungan PR tidak tersedia karena permintaan penarikan mengalami konflik",
          mergePrQueue:
            "Penggabungan PR tidak tersedia di sini karena repositori ini menggunakan antrian penggabungan",
          mergePrNotReady:
            "Penggabungan {{noun}} tidak tersedia hingga {{brand}} melaporkan bahwa {{noun}} siap untuk digabungkan",
          autoMergeCannotDisable:
            "Penggabungan otomatis diaktifkan, namun akun ini tidak dapat menonaktifkannya",
        },
        toasts: {
          failedCommit: "Gagal berkomitmen",
          failedPull: "Gagal menarik",
          failedPush: "Gagal mendorong",
          failedPullAndPush: "Gagal menarik dan mendorong",
          failedCreatePr: "Gagal membuat PR",
          failedMergePr: "Gagal menggabungkan PR",
          failedEnableAutoMerge: "Gagal mengaktifkan penggabungan otomatis",
          failedDisableAutoMerge: "Gagal menonaktifkan penggabungan otomatis",
          baseRefUnavailable: "Referensi dasar tidak tersedia",
          failedMerge: "Gagal menggabungkan",
          failedMergeFromBase: "Gagal menggabungkan dari basis",
        },
        archiveWarning: {
          title: 'Arsipkan "{{workspaceName}}"?',
          bulkTitle: "Arsipkan {{count}} ruang kerja?",
          bulkWorkspaceReason: "{{workspaceName}}: {{reason}}",
          confirm: "Arsipkan",
          cancel: "Batalkan",
          uncommittedChanges: "Perubahan yang tidak dikomit",
          uncommittedChangesWithDiff:
            "Perubahan yang tidak dikomit ({{diffStat}})",
          addedLine: "{{count}} menambahkan baris",
          addedLines: "{{count}} menambahkan baris",
          deletedLine: "{{count}} baris yang dihapus",
          deletedLines: "{{count}} baris yang dihapus",
          unpushedCommit: "{{count}} komit yang tidak didorong",
          unpushedCommits: "{{count}} komitmen yang tidak didorong",
          message:
            "Ini mengarsipkan seluruh obrolan dan semua obrolan lainnya di ruang kerja ini. Agen dan terminal yang berjalan akan dihentikan.",
        },
      },
      diff: {
        baseBranch: {
          title: "Ubah basis",
        },
        openChangesTab: "Buka tab Perubahan",
        openDiffTab: "Buka tab Diff",
        closeChangesTab: "Tutup tab Perubahan",
        jumpToFile: {
          title: "Lompat ke file",
        },
        binaryFile: "File biner",
        tooLarge: "Diff terlalu besar untuk ditampilkan",
        previewTooLargeTitle: "Perbedaan ini terlalu besar untuk dipratinjau",
        previewTooLargeDescription:
          "Persempit perbandingan untuk melihat pratinjaunya di sini",
        unified: "Perbedaan terpadu",
        split: "Perbedaan yang berdampingan",
        switchToUnified: "Beralih ke perbedaan terpadu",
        switchToSplit: "Beralih ke perbedaan berdampingan",
        options: "Pilihan berbeda",
        inlineDiff: "Perbedaan sebaris",
        hideWhitespace: "Sembunyikan spasi",
        showWhitespace: "Tampilkan spasi",
        scrollLongLines: "Gulir garis panjang",
        wrapLongLines: "Bungkus garis panjang",
        collapseAllFolders: "Tutup semua folder",
        expandAllFolders: "Perluas semua folder",
        collapseAllFiles: "Perkecil semua file",
        expandAllFiles: "Perluas semua file",
        refreshing: "Menyegarkan",
        refresh: "Muat ulang",
        refreshState: "Segarkan status git dan {{brand}}.",
        failedRefresh: "Gagal menyegarkan status git.",
        seeUncommittedChanges: "Lihat perubahan yang belum dikomit",
        seeCommittedChanges: "Lihat perubahan yang dilakukan",
        checkingRepository: "Memeriksa repositori...",
        notRepository: "Bukan repositori git",
        diffMode: "Modus berbeda",
        all: "Semua perubahan",
        uncommitted: "Tidak terikat",
        committed: "Berkomitmen",
        branchUnknown: "Tidak diketahui",
        base: "basis",
        newFile: "Baru",
        deletedFile: "Dihapus",
        modifiedFile: "Dimodifikasi",
        commits: {
          title: "Berkomitmen",
          countLabel: "{{count}} ruang kerja dikomit",
          noneAhead: "Belum ada komitmen sebelum {{baseRef}}",
          fileDiffEmpty: "Tidak ada perubahan untuk ditampilkan",
          fileDiffError: "Gagal memuat file diff",
          loading: "Memuat komitmen…",
          loadError: "Gagal memuat komitmen",
          empty: "Belum ada komitmen",
        },
      },
      openInEditor: {
        open: "Buka",
        chooseEditor: "Pilih editor",
        openIn: "Buka ruang kerja di {{target}}",
        openFileIn: "Buka {{fileName}} di {{target}}",
        failedOpen: "Gagal membuka ruang kerja",
      },
      pr: {
        actions: {
          viewPullRequest: "Melihat",
          openOn: "Buka pada {{brand}}",
          addToChat: "Tambahkan ke obrolan",
          addAllToChat: "Tambahkan semua ke obrolan",
          addingToChat: "Menambahkan...",
        },
        checksOverview: {
          headline: {
            actionRequired: "Beberapa pemeriksaan memerlukan perhatian Anda",
            failure: "Beberapa pemeriksaan tidak berhasil",
            pending: "Beberapa pemeriksaan belum selesai",
            success: "Semua pemeriksaan telah berlalu",
            none: "Tidak ada pemeriksaan",
          },
          count: {
            actionRequired: "{{count}} perlu tindakan",
            warning: "{{count}} peringatan",
            failure: "{{count}} gagal",
            pending: "{{count}} sedang berlangsung",
            manual: "{{count}} panduan",
            success: "{{count}} berhasil",
            ignored: "{{count}} dilewati",
          },
          detailOne: "{{parts}} periksa",
          detailMany: "{{parts}} memeriksa",
          groupOne: {
            actionRequired: "{{count}} memerlukan pemeriksaan tindakan",
            warning: "{{count}} pemeriksaan peringatan",
            failure: "{{count}} pemeriksaan gagal",
            pending: "{{count}} sedang dalam proses pemeriksaan",
            manual: "{{count}} pemeriksaan manual",
            success: "{{count}} pemeriksaan berhasil",
            ignored: "{{count}} melewatkan pemeriksaan",
          },
          groupMany: {
            actionRequired: "{{count}} memerlukan pemeriksaan tindakan",
            warning: "{{count}} pemeriksaan peringatan",
            failure: "{{count}} pemeriksaan gagal",
            pending: "{{count}} sedang dalam pemeriksaan",
            manual: "{{count}} pemeriksaan manual",
            success: "{{count}} pemeriksaan berhasil",
            ignored: "{{count}} melewatkan pemeriksaan",
          },
        },
        checksSummary: {
          passedLabel: "berhasil",
          failedLabel: "gagal",
          runningLabel: "Berjalan",
          passedAccessible: "Cek berhasil",
          failedAccessible: "Pemeriksaan gagal",
          runningAccessible: "Pemeriksaan berjalan",
        },
        sections: {
          checks: "Cek",
          pipeline: "Saluran pipa",
          reviews: "Ulasan",
          activity: "Aktivitas",
        },
        empty: {
          noJobs: "Tidak ada pekerjaan",
          loadingPipeline: "Memuat saluran pipa…",
          pipelineJobsLoadFailed: "Tidak dapat memuat tugas saluran pipa",
          allowedToFail: "dibiarkan gagal",
          noActivity: "Belum ada aktivitas",
        },
        approvals: "{{given}} dari {{required}} persetujuan",
        accessibility: {
          pullRequest: "Permintaan tarik #{{number}}",
          pullRequest_mr: "Permintaan penggabungan !{{number}}",
          commentActions: "Tindakan komentar",
          threadActions: "Tindakan utas",
          checkStatus: {
            passed: "berhasil",
            failed: "gagal",
            warning: "Peringatan",
            actionRequired: "Diperlukan tindakan",
            manual: "Manual",
            pending: "Tertunda",
            skipped: "Dilewati",
            cancelled: "Dibatalkan",
          },
        },
        states: {
          draft: "Draf",
          merged: "Digabung",
          closed: "Tertutup",
          open: "Buka",
        },
        activity: {
          commented: "Berkomentar",
          approved: "Disetujui",
          requestedChanges: "Perubahan yang diminta",
          reviewed: "Ditinjau",
        },
        time: {
          justNow: "baru saja",
        },
        thread: {
          discussion: "rangkaian diskusi",
          resolved: "Selesai",
          outdated: "Kedaluwarsa",
        },
        errors: {
          statusLoadFailed: "Tidak dapat memuat status permintaan penarikan",
          activityLoadFailed: "Tidak dapat memuat aktivitas permintaan tarik",
        },
      },
      forgeSetup: {
        installCli: "Instal {{cli}} CLI untuk menggunakan fitur {{brand}}.",
        signIn: "Jalankan {{command}} untuk menggunakan fitur {{brand}}.",
        generic:
          "Siapkan {{brand}} pada host ini untuk menggunakan fitur-fiturnya.",
      },
    },
  },
  workspaceLabels: {
    title: "Label",
    unlabelled: "Tidak berlabel",
    create: "Buat label",
    createConfirm: "Buat",
    creating: "Membuat…",
    name: "Nama label",
    updateHostUse: "Perbarui host ini untuk menggunakan label.",
    errors: {
      update: "Tidak dapat memperbarui label",
      load: "Tidak dapat memuat label",
    },
    colors: {
      violet: "Ungu",
      sky: "Langit",
      emerald: "Zamrud",
      orange: "Oranye",
      pink: "Merah Muda",
      indigo: "Nila",
      teal: "teal",
      red: "Merah",
      amber: "Amber",
      blue: "Biru",
    },
    filter: {
      clear: "Hapus penyaring",
    },
    manage: {
      open: "Kelola label…",
      title: "Kelola label",
      search: "Label pencarian",
      empty: "Tidak ada label pada host ini.",
      edit: "Edit label",
      editLabel: "Sunting {{name}}",
      name: "Nama",
      color: "Warna",
      save: "Simpan",
      delete: "Hapus",
      deleteTitle: "Hapus {{name}}?",
      deleteMessage_one:
        "Tindakan ini akan menghapus label dari ruang kerja {{count}} pada host ini.",
      deleteMessage_other:
        "Tindakan ini akan menghapus label dari ruang kerja {{count}} pada host ini.",
      offline: "Tuan rumah ini sedang offline.",
      updateHost: "Perbarui host ini untuk mengelola label.",
    },
  },
  changelog: {
    title: "Apa yang baru",
    installed: "Terpasang",
    showMore: "Tampilkan lebih banyak",
    showAllChanges: "Tampilkan semua perubahan",
    hideAllChanges: "Sembunyikan semua perubahan",
    openWebsite: "Log perubahan lengkap",
    error: {
      title: "Tidak dapat memuat log perubahan",
      description: "Periksa koneksi Anda dan coba lagi.",
    },
  },
  sidebar: {
    view: {
      failed: "Tampilan sidebar gagal dimuat.",
      useDefault: "Gunakan tampilan default",
      readFailed: "Tidak dapat memuat preferensi tampilan sidebar Anda.",
      agentUnavailable: "Agen tidak lagi tersedia",
      terminalUnavailable: "Terminal tidak lagi tersedia",
      projectUnavailable: "Proyek tidak lagi tersedia",
    },
    statusGroupAccessibility: "{{label}} grup",
    statusBucket: {
      needsInput: "Perlu masukan",
      failed: "gagal",
      readyToReview: "Siap untuk meninjau",
      working: "Sedang Diproses",
      done: "Selesai",
    },
    display: {
      showBackground: "Tampilkan latar belakang",
      trigger: "Preferensi tampilan",
      heading: "Menampilkan",
      sort: {
        label: "Urutkan",
        created: "Dibuat",
        manual: "Manual",
        lastPrompt: "Perintah terakhir",
        updateHost: "Perbarui host untuk mengurutkan ruang kerja",
        byLabel: "Label",
      },
      grouping: {
        label: "Pengelompokan",
        project: "Proyek",
        status: "Status",
        labels: "Label",
        byLabel: "Label",
        none: "Tidak ada pengelompokan",
        projectLabel: "Dalam proyek berdasarkan label",
      },
      titleSource: {
        label: "Judul",
        title: "Judul",
        branch: "Nama cabang",
      },
      show: {
        label: "Menunjukkan",
        branch: "Cabang",
        project: "Proyek",
        host: "Tuan rumah",
        changeRequest: "Tarik permintaan",
        checks: "Cek",
        services: "Layanan",
        labels: "Label",
        diff: "Statistik berbeda",
        timestamp: "Aktivitas terakhir",
      },
      checks: {
        iconAndText: "Ikon dan teks",
        icon: "Hanya ikon",
        none: "Disembunyikan",
      },
      hostFilter: {
        label: "Tuan rumah",
        all: "Semua tuan rumah",
      },
      projectFilter: {
        label: "Proyek",
        all: "Semua proyek",
      },
      workspaceSort: {
        heading: "Urutkan ruang kerja",
        manual: "Manual",
        label: "Label",
      },
    },
    filterEmpty: {
      title: "Tidak ada ruang kerja yang cocok",
      description: "Ubah atau hapus filter sidebar untuk melihat ruang kerja.",
      clear: "Hapus filter",
    },
    pinned: {
      title: "Disematkan",
    },
    host: {
      noHost: "Tidak ada tuan rumah",
      switchTitle: "Ganti tuan rumah",
      searchPlaceholder: "Cari host...",
      scope: {
        hint: "Pengaturan ini berlaku untuk komputer ini. Mengganti nama saat terhubung juga memperbarui nama yang dilihat perangkat lain; warna dan lencana sidebar disetel pada perangkat ini.",
      },
    },
    actions: {
      addProject: "Tambahkan proyek",
      newWorkspace: "Baru",
      hosts: "Tuan rumah",
      settings: "Pengaturan",
      closeSidebar: "Tutup bilah sisi",
      moreActions: "Lebih banyak tindakan",
      library: "Proyek",
      customize: "Sesuaikan bilah sisi",
      collapseSidebar: "Ciutkan bilah sisi",
      expandSidebar: "Luaskan bilah sisi",
      more: "Opsi lainnya",
      navigation: "Navigasi utama",
    },
    footer: {
      usage: "Penggunaan",
    },
    help: {
      trigger: "Bantuan dan dukungan",
      sectionHelp: "Membantu",
      diagnostics: "Jalankan diagnostik",
      shortcuts: "Pintasan keyboard",
      reportIssue: "Laporkan masalah",
      discord: "Discord",
      github: "Buat masalah GitHub",
      whatsNew: "Apa yang baru",
      appName: "Amble",
    },
    sections: {
      sessions: "Sejarah",
      search: "Cari",
      schedules: "Jadwal",
      bots: "Bot",
      activity: "Aktivitas",
      sharedApps: "Aplikasi bersama",
      yourProjects: "Proyek Anda",
      backToProjects: "Kembali ke proyek Anda",
    },
    worktreeSetup: {
      title: "Siapkan skrip pohon kerja",
      description:
        "Tambahkan perintah pengaturan sehingga pohon kerja baru dapat menginstal dependensi dan mempersiapkan diri secara otomatis.",
      openProjectSettings: "Buka pengaturan proyek",
    },
    project: {
      actions: {
        menu: "Tindakan proyek",
        openSettings: "Buka pengaturan proyek",
        openNewWindow: "Buka di jendela baru",
        openNewWindowFailed: "Tidak dapat membuka jendela baru",
        openFolder: "Buka di pengelola file",
        openFolderFailed: "Tidak dapat membuka folder",
        remove: "Hapus proyek",
        removing: "Menghapus...",
        groupByLabel: "Kelompokkan berdasarkan label",
      },
      confirmations: {
        removeTitle: "Hapus proyek?",
        removeMessage:
          'Hapus "{{projectName}}" dari sidebar?\n\nFile di disk tidak akan diubah.',
        removeConfirm: "Hapus",
        cancel: "Batalkan",
      },
      toasts: {
        hostDisconnected: "Tuan rumah tidak terhubung",
        removeFailed: "Gagal menghapus beberapa ruang kerja",
        updateHostToRemove: "Perbarui host untuk menghapus proyek.",
      },
      empty: {
        title: "Belum ada proyek",
        description: "Tambahkan proyek untuk memulai",
      },
      attentionCount_one: "{{count}} ruang kerja perlu perhatian",
      attentionCount_other: "{{count}} ruang kerja perlu diperhatikan",
    },
    workspace: {
      status: {
        serviceRunning: "Layanan {{name}} berjalan",
        serviceUnhealthy: "Pelayanan {{name}} tidak sehat",
        creating: "Membuat...",
      },
      checks: {
        passed: "Lulus: {{count}}",
        failed: "Gagal: {{count}}",
        warning: "Peringatan: {{count}}",
        actionRequired: "Tindakan yang diperlukan: {{count}}",
        manual: "Panduan: {{count}}",
        pending: "Tertunda: {{count}}",
      },
      actions: {
        menu: "Tindakan ruang kerja",
        newWorkspace: "Baru",
        showMore: "Tampilkan lebih banyak",
        showLess: "Tampilkan lebih sedikit",
        createWorkspaceFor: "Buat ruang kerja baru untuk {{projectName}}",
        copyPath: "Salin Jalur",
        copyBranchName: "Salin nama cabang",
        rename: "Ganti nama ruang kerja",
        pin: "Sematkan ke atas",
        unpin: "Lepas Sematan",
        select: "Memilih",
        archive: "Arsipkan",
        archiveWorkspace: "Ruang kerja arsip",
        markAsRead: "Tandai sudah dibaca",
        markAsUnread: "Tandai belum dibaca",
        hideFromSidebar: "Sembunyikan dari sidebar",
        archiving: "Pengarsipan...",
        hiding: "Persembunyian...",
        agentsNeedingAttention: "Agen membutuhkan perhatian",
        openAllRunningChats: "Buka semua obrolan yang sedang berjalan",
        closeFinishedChats_one: "Tutup obrolan yang sudah selesai ({{count}})",
        closeFinishedChats_other:
          "Tutup obrolan yang sudah selesai ({{count}})",
        closingFinishedChats: "Menutup obrolan yang sudah selesai...",
      },
      confirmations: {
        hideTitle: "Sembunyikan ruang kerja?",
        hideMessage:
          'Sembunyikan "{{workspaceName}}" dari sidebar?\n\nFile di disk tidak akan diubah.',
        hideConfirm: "Bersembunyi",
        cancel: "Batalkan",
      },
      rename: {
        title: "Ganti nama ruang kerja",
        submit: "Ganti Nama",
        invalidBranchName: "Nama cabang tidak valid",
      },
      selection: {
        count: "{{count}} dipilih",
        exit: "Keluar dari seleksi",
      },
      toasts: {
        workspacePathUnavailable: "Jalur ruang kerja tidak tersedia",
        pathCopied: "Jalur disalin",
        branchNameCopied: "Nama cabang disalin",
        hostDisconnected: "Tuan rumah tidak terhubung",
        hideFailed: "Gagal menyembunyikan ruang kerja",
        archiveFailed: "Gagal mengarsipkan ruang kerja",
        archiveMultipleFailed: "Gagal mengarsipkan {{count}} ruang kerja",
        archived: "Ruang kerja diarsipkan",
        archivedCount: "{{count}} ruang kerja diarsipkan",
        undoArchive: "Urungkan",
        undoArchiveFailed: "Tidak dapat mengurungkan arsip",
        closeFinishedChatsDone:
          "Obrolan yang sudah selesai ditutup ({{count}})",
        closeFinishedChatsFailed:
          "Tidak dapat menutup obrolan yang sudah selesai ({{count}})",
      },
    },
    tooltips: {
      search: "Temukan proyek, obrolan, pengaturan, dan perintah.",
      library: "Telusuri proyek dan kembali ke pekerjaan Anda.",
      activity: "Lihat karya yang memerlukan masukan Anda atau siap ditinjau.",
      artifacts: "Telusuri file tersimpan dan artefak lain dari obrolan Anda.",
      "shared-apps": "Buka aplikasi yang dibagikan dengan perangkat ini.",
      history: "Temukan dan buka kembali obrolan sebelumnya.",
      schedules: "Jadwalkan tugas dan kelola pekerjaan berulang.",
      "new-workspace":
        "Mulai obrolan, pratinjau aplikasi, atau terminal di ruang kerja.",
      dots: "Bots: Agen Amble yang selalu aktif. Berikan tugas kepada agen dan agen akan membagi pekerjaan dan menanganinya secara otomatis di latar belakang.",
      customize: "Kelola keterampilan, plugin, integrasi, dan ekstensi.",
      sidebarLayout: "Pilih item sidebar mana yang muncul dan urutannya.",
      settings: "Kelola preferensi, akun, dan komputer yang terhubung.",
      usage: "Periksa tunjangan akun dan penggunaan penyedia.",
      help: "Temukan bantuan, pintasan keyboard, dan alat pemecahan masalah.",
      more: "Buka tindakan impor ruang kerja, akun, pasar, dan obrolan.",
      addProject: "Buat proyek atau tambahkan yang sudah ada.",
      toggle:
        "Tampilkan atau sembunyikan bar samping untuk memberikan ruang bagi pekerjaan Anda.",
      importSession: "Bawa obrolan agen sebelumnya ke Amble.",
      plugin: "Tindakan dan pandangan disediakan oleh {{name}}.",
    },
    search: {
      placeholder: "Telusuri apa saja…",
      clear: "Hapus pencarian",
      noResults: "Tidak ada yang cocok untuk “{{query}}”",
      sections: {
        goTo: "Pergi ke",
        projects: "Proyek",
        chats: "Obrolan",
        settings: "Pengaturan",
        computers: "Komputer",
      },
    },
    projectGroups: {
      moveToGroup: "Pindah ke grup",
      removeFromGroup: "Hapus dari grup",
      newGroup: "Grup baru",
      rename: "Ganti nama grup",
      ungroup: "Pisahkan",
      actions: {
        menu: "Tindakan kelompok untuk {{name}}",
      },
    },
  },
  newWorkspace: {
    title: "Baru",
    create: "Buat",
    isolation: {
      local: "Direktori proyek",
      worktree: "Pohon kerja baru",
      existing: "Pohon kerja yang ada",
      label: "Isolasi",
    },
    fields: {
      project: "Proyek",
      branch: "Cabang",
      baseNotApplicable: "Tidak berlaku",
      host: "Tuan rumah",
      base: "Basis",
    },
    titlePlaceholder: "Judul (opsional)",
    errors: {
      hostDisconnected: "Tuan rumah tidak terhubung",
      createWorktreeFailed: "Gagal membuat pohon kerja",
      composerStateRequired: "Status komposer wajib diisi",
      selectModel: "Pilih model",
      branchInProjectDirectory:
        "{{branch}} diperiksa di direktori proyek. Pilih Direktori proyek untuk dikerjakan, atau cabangkan.",
      branchInWorktree:
        "{{branch}} diperiksa di {{path}}. Pilih pohon kerja tersebut di bawah Pohon kerja yang ada, atau cabangkan pohon tersebut.",
      requestKeyConflict:
        "Permintaan obrolan ini bertentangan dengan upaya sebelumnya karena kunci permintaannya sudah digunakan untuk konten berbeda. Pesan Anda aman; kirim lagi untuk memulai obrolan baru.",
    },
    tooltips: {
      project: "Pilih proyeknya",
      host: "Pilih tuan rumah",
      isolation: "Pilih tingkat isolasi",
      startingRef: "Pilih dari mana untuk memulai",
      worktree: "Pilih pohon kerja untuk bekerja",
      launch: "Pilih apa yang akan diluncurkan",
    },
    refPicker: {
      startingRef: "Mulai referensi",
      intoBase: "ke dalam {{baseRef}}",
      searching: "Mencari...",
      noMatchingRefs: "Tidak ada referensi yang cocok.",
      searchBranches: "Cari cabang",
      searchPullRequests: "Permintaan tarik pencarian",
      searchPullRequests_mr: "Permintaan penggabungan pencarian",
      branches: "Cabang",
      pullRequests: "Tarik permintaan",
      pullRequests_mr: "Gabungkan permintaan",
      pullRequestsShort: "PRdtk",
      pullRequestsShort_mr: "MRdtk",
      branchOff: "Bercabang",
      checkout: "Memeriksa",
      branchOffHint: "Mulai cabang baru dari sana",
      checkoutHint: "Kerjakan secara langsung",
      base: "Basis",
      from: "Dari",
      branch: "Cabang",
      pullRequest: "Tarik permintaan",
      pullRequest_mr: "Permintaan penggabungan",
      inProjectDirectory: "Di direktori proyek",
      inWorktree: "Di pohon kerja",
      title: "Mulai dari",
    },
    worktreePicker: {
      title: "pohon kerja",
      searchPlaceholder: "Cari pohon kerja",
      empty: "Tidak ada pohon kerja yang cocok.",
    },
    launch: {
      title: "Apa yang harus diluncurkan",
      chat: "Obrolan",
      terminal: "Terminal",
      manageProfiles: "Kelola profil",
      submit: "Meluncurkan",
      promptPlaceholder: "Perintah {{name}}",
      commandPlaceholder:
        "Jalankan perintah, atau biarkan kosong untuk terminal kosong",
      profileLabel: "Profil terminal",
      defaultShell: "Cangkang bawaan",
    },
    intents: {
      label: "Bagaimana memulainya",
      change: "Obrolan",
      changeDescription:
        "Jelaskan ide, perbaiki masalah, atau ajukan pertanyaan.",
      try: "Pratinjau",
      tryDescription: "Buka pratinjau aplikasi tanpa memulai agen.",
      terminal: "Terminal",
      terminalDescription: "Jalankan perintah atau mulai shell kosong.",
    },
    emptyWorkspace: "Buat ruang kerja kosong",
    together:
      "Aplikasi, percakapan, dan terminal Anda dapat tetap terbuka bersama-sama.",
  },
  desktop: {
    windowControls: {
      minimize: "Minimalkan jendela",
      maximize: "Maksimalkan jendela",
      restore: "Pulihkan jendela",
      close: "Tutup jendela",
    },
    quitting: {
      title: "Berhenti Amble...",
      detail: "Menghentikan daemon lokal.",
    },
    daemon: {
      title: "Daemon",
      lifecycle: {
        owned: "Diluncurkan pada sesi Desktop ini",
        attached: "Terlampir pada daemon yang ada",
        ownedMessage: "Daemon ini diluncurkan pada sesi Desktop ini.",
        attachedMessage: "Daemon ini tidak diluncurkan pada sesi Desktop ini.",
        stopTitle: "Hentikan daemon lokal?",
        stopMessage:
          "{{ownership}}\nBeranda: {{home}}\nPID Pengawas: {{pid}}\nPekerjaan agen yang berjalan akan terganggu.",
        stop: "Hentikan daemon",
        stopping: "Henti…",
        stopFailed: "Tidak dapat menghentikan daemon",
        pauseAttached:
          "Jeda manajemen daemon otomatis? Daemon yang terlampir akan terus berjalan.",
        pause: "Jeda manajemen",
        workerUpdated: "Pekerja diperbarui ke {{version}}",
        supervisorRefresh:
          "Supervisor yang berjalan mempertahankan kode aslinya. Peluncurnya harus berhenti dan memulainya untuk menyegarkan supervisor.",
      },
      status: {
        title: "Status",
        builtInOnly: "Hanya daemon desktop bawaan yang ditampilkan di sini",
        running: "Berjalan",
        notRunning: "tidak berjalan",
        pid: "PID {{pid}}",
      },
      management: {
        title: "Kelola daemon bawaan",
        hint: "Biarkan Amble memulai dan menghentikan daemon bawaan",
        pauseTitle: "Jeda daemon bawaan",
        pauseMessage:
          "Ini akan segera menghentikan daemon bawaan. Agen dan terminal yang berjalan yang terhubung ke daemon bawaan akan dihentikan.",
        pauseAndStop: "Jeda dan berhenti",
        registrationFailed:
          "Daemon bawaan dimulai, tetapi Amble tidak dapat menyimpan koneksi localhost. Nonaktifkan dan aktifkan lagi manajemen daemon, atau tambahkan localhost secara manual.",
        pausedStopFailed:
          "Manajemen daemon internal dihentikan sementara, namun Amble tidak dapat menghentikan daemon.",
        updateFailed: "Tidak dapat memperbarui manajemen daemon bawaan.",
      },
      keepRunning: {
        title: "Biarkan daemon tetap berjalan setelah berhenti",
        hint: "Daemon terus berjalan ketika Anda keluar Amble",
      },
      logs: {
        title: "Berkas catatan",
        modalTitle: "Log daemon",
        unavailable: "Jalur log tidak tersedia",
        empty: "(file log kosong)",
        copied: "Jalur log disalin.",
        copyFailed: "Tidak dapat menyalin jalur log.",
        open: "Buka log",
        copyPath: "Salin Jalur",
      },
      fullStatus: {
        title: "Status penuh",
        modalTitle: "Status daemon",
        hint: "Menjalankan `amble daemon status` dan menampilkan hasilnya",
        view: "Lihat status",
        copied: "Status disalin ke papan klip.",
        fetchFailed: "Gagal mengambil status daemon: {{message}}",
      },
      advancedSettings: "Pengaturan lanjutan",
      openAdvancedSettings: "Buka pengaturan daemon lanjutan",
      versionMismatch:
        "Versi aplikasi dan daemon tidak cocok. Perbarui keduanya ke versi yang sama untuk pengalaman terbaik.",
      loadFailed: "Tidak dapat memuat status daemon desktop.",
    },
    updates: {
      status: {
        checking: "Memeriksa pembaruan aplikasi...",
        installing: "Menginstal pembaruan aplikasi...",
        downloadingVersionProgress: "Mengunduh {{version}}... {{percent}}%",
        downloadingProgress: "Mengunduh pembaruan aplikasi... {{percent}}%",
        upToDate: "Aplikasi sudah diperbarui.",
        upToDateWithLastChecked: "Terkini. Terakhir diperiksa pada {{time}}.",
        pending: "Kami akan memberi tahu Anda jika pembaruan sudah siap.",
        pendingWithLastChecked:
          "Kami akan memberi tahu Anda jika pembaruan sudah siap. Terakhir diperiksa pada {{time}}.",
        pendingWithVersion: "Pembaruan ditemukan: {{version}}. Mengunduh...",
        pendingWithVersionAndLastChecked:
          "Pembaruan ditemukan: {{version}}. Mengunduh... Terakhir diperiksa di {{time}}.",
        pendingWithVersionProgress:
          "Pembaruan ditemukan: {{version}}. Mengunduh... {{percent}}%",
        pendingWithVersionProgressAndLastChecked:
          "Pembaruan ditemukan: {{version}}. Mengunduh... {{percent}}% Terakhir diperiksa pada {{time}}.",
        downloadAvailableWithVersion: "Pembaruan tersedia: {{version}}",
        downloadAvailableWithVersionAndLastChecked:
          "Pembaruan tersedia: {{version}}. Terakhir diperiksa pada {{time}}.",
        downloadAvailable: "Pembaruan aplikasi tersedia.",
        downloadAvailableWithLastChecked:
          "Pembaruan aplikasi tersedia. Terakhir diperiksa pada {{time}}.",
        availableWithVersion: "Pembaruan siap: {{version}}",
        availableWithVersionAndLastChecked:
          "Pembaruan siap: {{version}}. Terakhir diperiksa pada {{time}}.",
        available: "Pembaruan aplikasi siap dipasang.",
        availableWithLastChecked:
          "Pembaruan aplikasi siap dipasang. Terakhir diperiksa pada {{time}}.",
        installed: "Pembaruan aplikasi diinstal. Diperlukan mulai ulang.",
        failed: "Gagal memperbarui aplikasi.",
        idle: "Status pembaruan belum diperiksa.",
        downloadingWithPercent: "Mengunduh pembaruan... {{percent}}%",
      },
      installError: "Tidak dapat menginstal pembaruan aplikasi desktop.",
      callout: {
        downloadingTitle: "Mengunduh pembaruan",
        installingTitle: "Menginstal pembaruan",
        failedTitle: "Pembaruan gagal",
        availableTitle: "Pembaruan tersedia",
        genericError: "Ada yang tidak beres.",
        whatsNew: "Apa yang baru",
        downloadingAction: "Mengunduh...",
        installingAction: "Memasang...",
        downloadAndRestart: "Unduh",
        installAndRestart: "Instal & mulai ulang",
        downloadingVersionDescription: "Mengunduh {{version}}... {{percent}}%",
        downloadingDescription: "Mengunduh pembaruan... {{percent}}%",
        installingDescription: "Menginstal dan memulai ulang...",
        versionAvailable: "{{version}} tersedia untuk diunduh.",
        newVersionAvailable: "Versi baru tersedia untuk diunduh.",
        versionReady: "{{version}} siap dipasang.",
        newVersionReady: "Versi baru siap dipasang.",
        restartWarning:
          "Memutakhirkan aplikasi akan menghentikan agen yang berjalan dan menutup sesi terminal.",
      },
    },
    settings: {
      loadFailed: "Tidak dapat memuat pengaturan desktop.",
      saveFailed: "Tidak dapat menyimpan pengaturan desktop.",
    },
    rosetta: {
      title: "Unduh versi Apple Silicon",
      runningIntel:
        "Anda menjalankan Intel build Amble di bawah Rosetta di Apple Silicon.",
      highCpu:
        "Hal ini menyebabkan penggunaan CPU yang tinggi. Unduh versi Apple Silicon untuk memperbaikinya.",
      download: "Unduh",
    },
    permissions: {
      notifications: {
        allowed: "Pemberitahuan diizinkan oleh OS.",
        denied: "Pemberitahuan ditolak dalam pengaturan sistem.",
        notGranted: "Pemberitahuan belum diberikan.",
        webOnly:
          "Status pemberitahuan desktop hanya tersedia pada waktu proses web.",
        supported: "Notifikasi desktop didukung.",
        unsupported: "Notifikasi desktop tidak didukung pada platform ini.",
        apiUnavailable: "Notifikasi Web API tidak tersedia di lingkungan ini.",
        requestsWebOnly:
          "Permintaan pemberitahuan desktop hanya tersedia pada waktu proses web.",
        requestUnavailable:
          "Pemberitahuan Web API requestPermission() tidak tersedia.",
        requestFailed: "Gagal meminta izin notifikasi: {{message}}",
        unexpectedState: "Status izin notifikasi tak terduga: {{state}}",
      },
      microphone: {
        webOnly:
          "Status mikrofon desktop hanya tersedia pada waktu proses web.",
        navigatorUnavailable: "Navigator tidak tersedia di lingkungan ini.",
        granted: "Akses mikrofon diberikan.",
        denied: "Akses mikrofon ditolak dalam pengaturan sistem.",
        notGranted: "Izin mikrofon belum diberikan.",
        unexpectedState: "Status izin mikrofon tak terduga: {{state}}",
        statusApiUnavailable:
          "Status mikrofon API tidak tersedia pada waktu proses ini. Gunakan Permintaan untuk memeriksa akses.",
        queryFailed: "Gagal menanyakan status mikrofon: {{message}}",
        captureUnavailable:
          "Pengambilan mikrofon tidak tersedia di lingkungan ini.",
        permissionApiUnavailable:
          "Status izin API tidak tersedia. Gunakan Permintaan untuk memeriksa akses.",
        requestsWebOnly:
          "Permintaan mikrofon desktop hanya tersedia pada runtime web.",
        captureApiUnavailable:
          "Pengambilan mikrofon API tidak tersedia di lingkungan ini.",
        requestDenied: "Izin mikrofon ditolak oleh pengguna atau sistem.",
        noDevice: "Tidak ada perangkat mikrofon yang ditemukan.",
        requestFailed: "Gagal meminta izin mikrofon: {{message}}",
      },
      empty: {
        notifications: "Status notifikasi belum diperiksa.",
        microphone: "Status mikrofon belum diperiksa.",
      },
      testNotification: {
        title: "Amble tes pemberitahuan",
        body: "Jika Anda dapat melihatnya, notifikasi desktop berfungsi.",
        notDelivered:
          "Pemberitahuan tidak terkirim. Periksa Pengaturan Sistem> Pemberitahuan.",
        failed: "Gagal mengirim pemberitahuan.",
      },
    },
    integrations: {
      cli: {
        statusFailed: "Tidak dapat memeriksa status pemasangan CLI.",
        installFailed: "Tidak dapat menginstal Amble CLI.",
        uninstallFailed: "Tidak dapat menghapus instalan Amble CLI.",
        keptForeign:
          "Menyimpan perintah yang Amble tidak diinstal. Hapus sendiri untuk menghapus instalasinya.",
      },
    },
  },
  rootError: {
    title: "Amble mengalami masalah.",
    body: "Coba lagi untuk memuat ulang aplikasi. Jika hal ini terus terjadi, sertakan detail di bawah saat Anda melaporkannya.",
    details: "Detail",
  },
  startup: {
    errorTitle: "Ada yang tidak beres",
    errorDescription:
      "Server lokal gagal memulai. Jika hal ini terus terjadi, harap laporkan masalah ini ke GitHub dan sertakan log di bawah.",
    logs: {
      loading: "Memuat log daemon...",
      unavailable: "Tidak ada log daemon yang tersedia.",
      loadFailed: "Tidak dapat memuat log daemon: {{message}}",
    },
    repair: {
      action: "Perbaiki file startup",
      actionBusy: "Memperbaiki file startup...",
      busyDetail:
        "Memeriksa file startup dan memastikan tidak ada Amble host yang berjalan.",
      backupKept: "File asli disimpan di {{path}}.",
      results: {
        unavailable:
          "Versi Amble ini tidak dapat memperbaiki file startup pada host yang terhubung.",
        started: {
          repaired: "Memperbaiki file startup dan memulai host lokal.",
          filesValid: "File startup sudah valid. Tuan rumah lokal dimulai.",
        },
        notStarted: {
          repaired:
            "Memperbaiki file startup, tetapi host lokal tidak memulai.",
          filesValid: "File startup sudah valid, dan host lokal tidak memulai.",
        },
        blocked: {
          startInFlight:
            "Amble sudah memulai host lokal. Tunggu hingga selesai, lalu coba lagi.",
          ownerRunning:
            "Host Amble masih berjalan untuk komputer ini, sehingga file startup tidak tersentuh.",
          ownerUnverified:
            "Amble tidak dapat memastikan apakah suatu host sedang berjalan untuk komputer ini, sehingga file startup tidak tersentuh.",
          fileChanged:
            "File startup berubah saat sedang diperiksa, jadi tidak ada yang diganti.",
          unsupportedFile: "Amble tidak akan menggantikan file ini.",
          readFailed:
            "Amble tidak dapat membaca file startup, jadi tidak ada yang diganti.",
          replaceFailed:
            "Amble tidak dapat mengganti file startup, jadi tidak ada yang dipindahkan.",
        },
      },
      prerequisites: {
        stopHost: "Hentikan host Amble untuk komputer ini, lalu coba lagi.",
        confirmNoHost:
          "Konfirmasikan bahwa tidak ada Amble host yang berjalan untuk komputer ini, lalu coba lagi.",
        retryRepair: "Pilih Perbaiki file startup lagi.",
        inspectFile:
          "Periksa file di bawah ini dan hapus atau ganti namanya sendiri.",
        permissions:
          "Periksa apakah Amble dapat menulis ke folder itu, lalu coba lagi.",
      },
    },
  },
  openProject: {
    tiles: {
      addProject: {
        title: "Tambahkan proyek",
        description: "Buka folder di mesin Anda",
      },
      importSession: {
        title: "Sesi impor",
        description:
          "Buka Kode Claude, Codex atau sesi lain yang Anda mulai di terminal",
      },
      setupProviders: {
        title: "Penyedia pengaturan",
        description: "Konfigurasikan Claude Kode, Codex, dan lainnya",
      },
      pairDevice: {
        title: "Pasangkan perangkat",
        description: "Hubungkan ponsel Anda ke daemon ini",
      },
    },
  },
  projectPicker: {
    placeholder: "Ketik untuk mencari...",
    browse: "Jelajahi…",
    opening: "Proyek pembukaan...",
    searching: "Mencari...",
    empty: "Mulai mengetikkan jalur",
    errors: {
      directory_not_found: "Direktori tidak ditemukan.",
      open_failed: "Tidak dapat membuka proyek.",
    },
    openPath: "Jalan terbuka",
  },
  branchSwitcher: {
    triggerTooltip: "Ganti cabang ruang kerja",
    currentBranch:
      "Cabang saat ini: {{branchName}}. Tekan untuk berpindah cabang.",
    placeholder: "Beralih cabang...",
    searchPlaceholder: "Filter cabang...",
    empty: "Tidak ada cabang yang ditemukan.",
    failedToLoad:
      "Tidak dapat memuat cabang. Buka kembali alat pilih untuk mencoba lagi.",
    title: "Beralih cabang",
    uncommittedTitle: "Perubahan yang tidak dikomit",
    uncommittedMessage:
      "Anda memiliki perubahan yang belum dikomit. Simpan sebelum berpindah cabang?",
    stashAndSwitch: "Simpan & Ganti",
    failedToStash: "Gagal menyembunyikan perubahan",
    failedToSwitch: "Gagal berpindah cabang",
    restoreStashTitle: "Pulihkan perubahan yang disembunyikan?",
    restoreStashMessage:
      "Cabang ini telah menyembunyikan perubahan dari sesi sebelumnya. Apakah Anda ingin memulihkannya?",
    restore: "Memulihkan",
    later: "Nanti",
    stashRestored: "Perubahan yang disembunyikan dipulihkan",
  },
  agentAutocomplete: {
    searchingWorkspace: "Mencari ruang kerja...",
    loadingCommands: "Memuat perintah...",
    noFiles: "Tidak ada file atau direktori yang ditemukan",
    noCommands: "Tidak ada perintah yang ditemukan",
    loadingProviderCommands: "Memuat perintah {{provider}}...",
    commandsFailed: "Tidak dapat memuat perintah",
    providerCommandsFailed: "Tidak dapat memuat perintah {{provider}}",
    filesFailed: "Tidak dapat mencari file",
    skillTag: "Keahlian",
    chooseProjectForCommands: "Pilih proyek untuk melihat perintah",
    chooseModelForCommands: "Pilih model untuk melihat perintah",
    failedToLoad: "Gagal memuat",
  },
  loadOlderHistory: {
    failed: "Tidak dapat memuat riwayat lama",
  },
  imageAttachmentPicker: {
    permissionTitle: "Izin diperlukan",
    permissionMessage:
      "Harap izinkan akses ke perpustakaan foto Anda untuk melampirkan gambar.",
    errorTitle: "Galat",
    failedToSelect: "Gagal memilih gambar",
    dialogTitle: "Lampirkan gambar",
    dialogFilterName: "Gambar",
  },
  workspaceSetup: {
    title: "Buat ruang kerja",
    errors: {
      failedCreateWorktree: "Gagal membuat pohon kerja",
      failedOpenProject: "Gagal membuka proyek",
      selectModel: "Pilih model",
      hostDisconnected: "Tuan rumah tidak terhubung",
      pendingRequired: "Tidak ada penyiapan ruang kerja yang tertunda",
      composerStateRequired: "Status komposer penyiapan ruang kerja diperlukan",
    },
  },
  onboarding: {
    setup: {
      title: "Amble",
      stepCounter: "Langkah {{current}} dari {{total}}",
      skip: "Lewati penyiapan",
      continue: "Lanjutkan",
      finish: "Menyelesaikan",
      steps: {
        appearance: {
          label: "Tampilan",
          title: "Selamat datang di Amble",
          description: "Mari kita mulai dengan melihat-lihat",
        },
        providers: {
          label: "Penyedia",
          title: "Agen Anda",
          description:
            "Amble menjalankan agen CLI yang sudah ada di komputer ini. Hubungkan beberapa kunci dan akun di Pengaturan.",
        },
        projects: {
          label: "Proyek",
          title: "Tambahkan proyek Anda",
          description: "Di mana Anda ingin agen Anda bekerja",
          addProject: "Tambahkan proyek",
          added: "Ditambahkan",
          suggestions: {
            loading: "Mencari folder tempat Anda bekerja",
            empty: "Tidak ada proyek terbaru yang ditemukan",
            lastUsed: "Terakhir digunakan {{time}}",
            addSelected_one: "Tambahkan proyek {{count}}",
            addSelected_other: "Tambahkan {{count}} proyek",
            adding: "Menambahkan…",
            addFailed: "Tidak dapat menambahkan folder ini",
          },
        },
        orchestration: {
          label: "Orkestrasi",
          title: "Biarkan agen menggunakan Amble",
          description:
            "Biarkan agen Anda membuat ruang kerja dan berbicara dengan agen lain",
        },
        phone: {
          label: "Seluler",
          title: "Bawalah agen Anda bersama Anda",
          description:
            "Aplikasi seluler asli berfitur lengkap memungkinkan Anda mengontrol Amble komputer apa pun dari ponsel Anda",
          appStore: "App Store",
          googlePlay: "Google Play",
          connectTitle: "Pilih cara menghubungkan",
          connectDocs: "dokumen",
          openConnectDocs: "Buka dokumentasi konektivitas",
          recommended: "Disarankan",
          relay: {
            title: "Menyampaikan",
            hint: "Dienkripsi ujung ke ujung, pindai kode QR.",
          },
          tailscale: {
            hint: "Memerlukan beberapa pengaturan",
          },
        },
        plugins: {
          label: "Plugin",
          title: "Pengaya",
          description:
            "Pilih add-on untuk diunduh. Anda dapat menambah atau menghapusnya nanti di Pengaturan > Plugin.",
          designHint: "Rancang dan buat tiruan antarmuka bersama agen Anda.",
          videoHint: "Edit video di panel utama dengan bantuan agen Amble.",
          none: "Tidak ada add-on yang tersedia untuk diunduh saat ini. Anda dapat menemukannya nanti di Pengaturan > Plugin.",
          failed:
            "Beberapa add-on tidak diinstal. Coba lagi, atau matikan untuk melewatinya.",
          installed: "Sudah ada di komputer ini",
          installing: "Mengunduh dan menginstal…",
          done: "Terpasang",
          skipped:
            "Dilewati. Anda dapat menginstalnya nanti di Pengaturan > Plugin.",
          retry: "Coba lagi",
          later:
            "Komputer ini tidak dapat mengunduh add-on dari sini. Instal nanti dari Pengaturan> Plugin.",
        },
      },
    },
    title: "Selamat datang di Amble",
    subtitle: "Hubungkan komputer Anda untuk memulai",
    actions: {
      settings: "Pengaturan",
    },
  },
  modelSelector: {
    title: "Pilih penyedia",
    selectModel: "Pilih modelnya",
    selectedModel: "Pilih model ({{model}})",
    loading: "Memuat...",
    loadingShort: "Memuat",
    loadingSelector: "Memuat pemilih model...",
    error: "Galat",
    defaultModel: "default",
    profiles: "Profil",
    providers: "Penyedia",
    models: "Model",
    model: "Model",
    editProfiles: "Edit",
    editProfilesLabel: "Edit profil agen",
    createProfile: "Buat profil",
    createProfileFromModel: "Buat profil dari model ini",
    profileSaved: 'Disimpan "{{name}}"',
    undo: "Urungkan",
    undoProfileSave: "Batalkan penyimpanan profil",
    editProfileLabel: "Sunting {{name}}",
    editProfilesCount: "Edit profil ({{count}})",
    modelCount: "{{count}} modelnya",
    modelCountPlural: "{{count}} model",
    retry: "Coba Lagi",
    retrying: "Mencoba lagi...",
    noMatches: "Tidak ada model yang cocok dengan pencarian Anda",
    noMatchesForQuery: 'Tidak ada model yang cocok dengan "{{query}}"',
    searchAllPlaceholder: "Cari semua model...",
    searchPlaceholder: "Telusuri model...",
    openProviderSettings: "Buka pengaturan {{provider}}",
    searchModelsAndProfilesPlaceholder: "Cari model dan profil...",
    olderModels: "Model lama ({{count}})",
    allModels: "Semua model ({{count}})",
    olderTag: "Lebih tua",
    allModelsTag: "Semua model",
    connectedSwitchingKeys: "Kunci yang disimpan",
    addSwitchingConnection: "Tambah",
    editSwitchingList: "Sunting daftar",
    addSwitchingKey: "Tambahkan kunci",
    addSwitchingAccount: "Tambahkan akun",
    addToSwitching: "Tambahkan {{key}} ke peralihan otomatis",
    removeFromSwitching: "Hapus {{key}} dari peralihan otomatis",
    switchingAdded: "{{key}} ditambahkan ke peralihan otomatis",
    switchingRemoved: "{{key}} dihapus dari peralihan otomatis",
    switchingEmpty: "Tidak ada koneksi yang dipilih",
    noMoreSwitchingConnections:
      "Semua koneksi yang tersedia untuk penyedia ini sudah ada dalam daftar.",
    createSwitchingConnection: "Buat koneksi baru",
    addConnection: "Tambahkan koneksi",
    switchingConnectionOwnerOnly:
      "Orang dengan Akses Penuh dapat membuat koneksi baru di Pengaturan → Koneksi.",
    switchingLimit:
      "Daftar ini dapat berisi hingga 100 koneksi. Hapus satu untuk menambahkan yang lain.",
    keySelectionUnavailable:
      "Perbarui Amble di komputer ini untuk menambah atau menghapus koneksi dari peralihan otomatis.",
    keySelectionSaveFailed:
      "Tidak dapat menyimpan daftar. Pilihan sebelumnya masih digunakan.",
    keyOrder: "Urutan kunci",
    editKeyOrder: "Sunting pesanan",
    hideKeyOrder: "Selesai",
    moveKeyUp: "Pindahkan {{key}} ke atas",
    moveKeyDown: "Pindahkan {{key}} ke bawah",
    keyMoved: "{{key}} dipindahkan ke posisi {{position}}",
    keyOrderSaveFailed:
      "Tidak dapat menyimpan urutan kunci. Pesanan sebelumnya masih digunakan.",
    keyOrderUnavailable:
      "Perbarui Amble di komputer ini untuk mengubah urutan kunci",
    keyOrderDraftScope: "Digunakan untuk percakapan baru di perangkat ini",
    keyOrderAgentScope: "Digunakan untuk percakapan ini",
    keyCount: "tombol {{count}}",
    keyCountPlural: "tombol {{count}}",
    connectionCount: "koneksi {{count}}",
    connectionCountPlural: "{{count}} koneksi",
    searchKeysPlaceholder: "Kunci pencarian...",
    noKeysMatch: "Tidak ada kunci yang cocok dengan pencarian Anda",
    searchConnectionsPlaceholder: "Cari koneksi...",
    noConnectionsMatch: "Tidak ada koneksi yang cocok dengan pencarian Anda",
    automaticKeySwitching: "Peralihan kunci otomatis",
    automaticAccountSwitching: "Peralihan akun otomatis",
    automaticAccountSwitchingHint:
      "Gunakan akun masuk berikutnya setelah batas penggunaan atau kegagalan masuk",
    automaticConnectionSwitching: "Peralihan otomatis",
    automaticConnectionSwitchingHint:
      "Gunakan akun berikutnya atau kunci API setelah batas penggunaan atau kegagalan otentikasi",
    automaticConnectionScope: "Akun masuk dan kunci API untuk penyedia ini",
    automaticAccountScope:
      "Akun masuk hanya untuk penyedia ini. API kunci tidak disertakan.",
    noSharedAccountModels:
      "Akun-akun ini tidak memiliki model yang sama. Pilih akun untuk menggunakan modelnya.",
    switchingEmptyModels:
      "Tambahkan koneksi untuk memilih model peralihan otomatis.",
    switchingRemovalHint:
      "Menghapus dari daftar ini akan menjaga koneksi tetap tersimpan.",
    automaticKeySwitchingHint:
      "Gunakan kunci tersimpan berikutnya setelah batas kecepatan atau kegagalan kunci",
    automaticKeysShort: "otomatis",
    searchSharedModelsPlaceholder: "Telusuri model yang dibagikan...",
    turnOffAutomaticKeys: "Gunakan {{key}} saja",
    sharedModels: "Model bersama",
    noSharedModels:
      "Kunci-kunci ini tidak memiliki model yang sama. Pilih model dari kunci individual atau ubah kunci tersimpan Anda di Koneksi.",
    automaticKeyScope:
      "Hanya kunci yang disimpan. Koneksi masuk tidak disertakan.",
  },
  providerCatalog: {
    title: "Tambahkan penyedia",
    search: "Penyedia pencarian",
    noProviders: "Tidak ada penyedia yang ditemukan",
    clearSearch: "Hapus pencarian",
    actions: {
      add: "Tambah",
      addProvider: "Tambahkan {{provider}}",
      adding: "Menambahkan",
      installed: "Terpasang",
      cancel: "Batalkan",
      installInstructions: "Instal instruksi",
      installInstructionsFor: "{{provider}} petunjuk pemasangan",
    },
    types: {
      acp: "ACP",
    },
    errors: {
      unableToInstall: "Tidak dapat menginstal penyedia",
    },
  },
  providerSelection: {
    defaultModel: "default",
    selectModel: "Pilih modelnya",
    loading: "Memuat...",
    error: "Galat",
    unavailable: "Tidak tersedia",
    unknownError: "Kesalahan tidak diketahui",
    readiness: {
      initialPromptRequired: "Perintah awal diperlukan",
      noProviders: "Tidak ada penyedia yang tersedia pada host yang dipilih",
      modelDefaultsLoading: "Default model masih dimuat",
      noModelAvailable:
        "Tidak ada model yang tersedia untuk penyedia yang dipilih",
      workspaceDirectoryNotFound: "Direktori ruang kerja tidak ditemukan",
      hostDisconnected: "Tuan rumah tidak terhubung",
    },
    notCheckedYet: "Belum diperiksa",
    checkingModels: "Memeriksa model…",
    failed: "gagal",
    notCheckedReason: "Belum ada model yang dilaporkan.",
  },
  devices: {
    title: "Perangkat",
    waysToConnect: "Cara untuk terhubung",
    docs: "dokumen",
    docsAccessibility: "Buka dokumentasi konektivitas",
    relay: {
      title: "Menyampaikan",
      hint: "Tanpa pengaturan, terenkripsi ujung ke ujung, pindai kode QR.",
    },
    tailscale: {
      hint: "Langsung melalui tailnet Anda, masukkan alamat",
      unavailable: "Tailscale tidak berjalan di host ini",
      install: "Dapatkan Tailscale",
      refresh: "Muat ulang",
      refreshing: "Menyegarkan...",
      waiting: "Menunggu Tailscale untuk memulai di host ini",
      alwaysOn:
        "Selalu aktif, karena host ini sudah menerima koneksi Tailscale",
      socket: "Tidak aktif, karena host ini mendengarkan pada soket lokal",
      launch: "Dikendalikan oleh perintah yang memulai host ini",
      update: "Perbarui host ini untuk menggunakan Tailscale",
      updateDocs: "Bagaimana cara memperbarui",
      address: "Di ponsel dengan Tailscale, tambahkan host di alamat ini",
      statusError: "Tidak dapat memeriksa Tailscale",
      turnOnError: "Tidak dapat menghidupkan Tailscale",
      turnOffError: "Tidak dapat mematikan Tailscale",
      confirmTitle: "Matikan Tailscale?",
      confirmMessage:
        "Perangkat ini terhubung melalui Tailscale dan akan kehilangan koneksinya ke host.",
      confirmAction: "Matikan",
    },
    connected: {
      title: "Klien yang terhubung",
      thisDevice: "Perangkat ini",
      loading: "Memuat klien yang terhubung...",
      empty: "Tidak ada klien yang terhubung",
      unavailable: "Tidak dapat memuat klien yang terhubung",
      updateTitle: "Perbarui host ini untuk melihat klien yang terhubung",
      updateHint: "Host ini belum melaporkan klien yang terhubung",
      permissionTitle: "Manajemen akses diperlukan",
      permissionHint:
        "Sesi Anda tidak memiliki izin untuk melihat klien yang terhubung",
      errorTitle: "Tidak dapat memuat klien yang terhubung",
    },
    hosts: {
      title: "Host yang terhubung",
      inbound: "Masuk",
      outbound: "Keluar",
      unnamed: "Tuan rumah yang terhubung",
      routedCount: "{{count}} dialihkan",
      routedSession: "Sesi yang diarahkan",
    },
    scopes: {
      fullAccess: "Akses penuh",
      readOnly: "Hanya baca",
      countOne: "1 ruang lingkup",
      countOther: "{{count}} cakupan",
      none: "Tidak Ada",
    },
    transport: {
      local: "Lokal",
      tailscale: "Tailscale",
      relay: "Menyampaikan",
      hub: "Pusat",
      via: "Melalui {{host}}",
      viaHost: "Melalui tuan rumah",
      direct: "Langsung",
    },
    kind: {
      desktop: "Desktop",
      web: "jaring",
      mobile: "Seluler",
      hub: "Pusat",
      plugin: "Pengaya",
      client: "Klien",
    },
    details: {
      permissions: "Izin",
      connected: "Terhubung",
      lastSeen: "Terakhir daring",
      status: "Status",
      version: "Versi",
      error: "Galat",
    },
    status: {
      connecting: "Menghubungkan",
      reconnecting: "Menghubungkan kembali",
      offline: "Luring",
      disabled: "Dengan disabilitas",
      error: "Galat",
    },
    time: {
      justNow: "Baru saja",
      minutesAgo: "{{count}}m yang lalu",
      hoursAgo: "{{count}}jam yang lalu",
      daysAgo: "{{count}}hari yang lalu",
    },
    relayPaidHint:
      "Premium ke atas. Koneksi gratis melalui jaringan lokal Anda atau Tailscale.",
  },
  pairing: {
    hostPassword: {
      title: "Kata sandi untuk {{host}}",
      label: "Kata sandi tuan rumah",
    },
    hostConfirmation: {
      title: "Hubungkan ke host ini?",
      description:
        "Host ini akan dapat menjalankan kode di aplikasi ini dan menjangkau host lain yang terhubung. Hanya terhubung jika Anda mengenalinya.",
      descriptionChanged:
        "Tautan ini mengubah cara Anda terhubung ke host ini. Host akan dapat menjalankan kode di aplikasi ini dan menjangkau host lain yang terhubung. Hanya terhubung jika Anda mengenalinya.",
      hostLabel: "Tuan rumah",
      fingerprintLabel: "Sidik jari kunci",
      relayLabel: "Menyampaikan",
      connect: "Menghubungkan",
      savedHostLabel: "Tuan rumah yang disimpan",
      keyChanged: {
        title: "Identitas tuan rumah berubah",
        description:
          "Tautan ini menggunakan ID host yang sama dengan “{{label}}”, tetapi kunci enkripsi berbeda. Hal ini terjadi jika Anda menyetel ulang Amble pada mesin tersebut, atau jika seseorang mencoba menyamar sebagai host Anda.",
        passwordNote:
          "Mengganti identitas akan menghapus kata sandi yang tersimpan untuk host ini. Lanjutkan hanya jika Anda menyetel ulang host ini sendiri.",
        savedKeyLabel: "Kunci tersimpan",
        newKeyLabel: "Kunci baru",
        replace: "Ganti identitas host",
      },
    },
    connectionMethods: {
      title: "Tambahkan koneksi",
      direct: {
        title: "Koneksi langsung",
        description: "Jaringan lokal atau VPN.",
      },
      remoteSsh: {
        title: "Jarak Jauh SSH",
        description: "Hubungkan melalui klien desktop SSH.",
      },
      scanQr: {
        title: "Pindai kode QR",
        description: "Koneksi relai terenkripsi.",
      },
      pasteLink: {
        title: "Tempel tautan penyandingan",
        description: "Koneksi relai terenkripsi.",
      },
      methodsLabel: "Metode koneksi",
      intentPrompt:
        "Lanjutkan pekerjaan Anda dengan menghubungkan ke Amble di komputer lain.",
    },
    direct: {
      title: "Koneksi langsung",
      fields: {
        host: "Tuan rumah",
        port: "Pelabuhan",
        password: "Kata sandi",
        optional: "Opsional",
        useSsl: "Gunakan SSL",
        connectionUri: "Koneksi URI",
      },
      modes: {
        form: "Membentuk",
        uri: "URI",
        uriOnlyLink: "Memasangkan tautan hanya berfungsi sebagai URI",
      },
      passwordVisibility: {
        show: "Tampilkan kata sandi",
        hide: "Sembunyikan kata sandi",
      },
      actions: {
        cancel: "Batalkan",
        connect: "Menghubungkan",
        connecting: "Menghubungkan...",
      },
      errors: {
        hostRequired: "Tuan rumah diperlukan",
        invalidPort: "Port harus antara 1 dan 65535",
        invalidConnection: "Koneksi tidak valid",
        failedTitle: "Koneksi gagal",
        failedToConnect: "Kami gagal terhubung ke {{endpoint}}.",
        noAdditionalDetails:
          "{{detail}} (tidak ada detail tambahan yang diberikan)",
        timedOut: "Waktu koneksi habis. Periksa host/port dan jaringan Anda.",
        refused: "Koneksi ditolak. Apakah server berjalan di alamat ini?",
        hostNotFound:
          "Tuan rumah tidak ditemukan. Periksa nama host dan coba lagi.",
        hostUnreachable:
          "Tuan rumah tidak dapat dihubungi. Periksa jaringan dan firewall Anda.",
        tlsError:
          "kesalahan TLS. Koneksi langsung menggunakan SSL hanya ketika terminator TLS berada di depan daemon.",
        unableToConnect:
          "Tidak dapat terhubung. Periksa host/port dan apakah daemon dapat dijangkau.",
        details: "Detail: {{detail}}",
      },
      helper: "Masukkan alamat server Amble.",
    },
    remoteSsh: {
      title: "Jarak Jauh SSH",
      helper: "Hubungkan ke daemon Amble yang berjalan pada host jarak jauh.",
      fields: {
        target: "SSH tuan rumah",
        password: "Kata sandi daemon",
        optional: "Opsional",
      },
      passwordVisibility: {
        show: "Tampilkan kata sandi",
        hide: "Sembunyikan kata sandi",
      },
      actions: {
        cancel: "Batalkan",
        connect: "Menghubungkan",
        connecting: "Menghubungkan...",
      },
      errors: {
        targetRequired: "SSH host diperlukan",
        invalidTarget: "Masukkan host ssh:// yang valid",
        failedToConnect: "Tidak dapat terhubung melalui SSH. {{detail}}",
      },
    },
    link: {
      title: "Tempel tautan penyandingan",
      helper: "Tempelkan tautan penyandingan dari server Anda.",
      label: "Tautan berpasangan",
      errors: {
        required: "Tempel tautan penyandingan (.../#offer=...)",
        missingOffer: "Tautan harus menyertakan #offer=...",
        emptyOffer: "Muatan penawaran kosong",
        invalid: "Tautan penyandingan tidak valid",
        unableToPair: "Tidak dapat menyandingkan host",
      },
      alert: {
        failedTitle: "Penyandingan gagal",
      },
      actions: {
        cancel: "Batalkan",
        pair: "Pasangan",
        pairing: "Memasangkan...",
      },
    },
    scan: {
      title: "Pindai QR",
      webUnavailableTitle: "Tidak tersedia di web",
      webUnavailableBody:
        'QR pemindaian tidak didukung di versi web. Gunakan "Tempel tautan" sebagai gantinya.',
      backToSettings: "Kembali ke Pengaturan",
      cameraPermissionTitle: "Izin kamera",
      cameraPermissionBody:
        "Izinkan akses kamera untuk memindai kode pemasangan QR dari daemon Anda.",
      grantPermission: "Berikan izin",
      pairing: "Memasangkan...",
      unableToPair: "Tidak dapat menyandingkan host",
      errorTitle: "Galat",
      notAmbleCode: "Kode QR itu bukan kode penyandingan Amble.",
      invitationFailed:
        "Tidak dapat menerima undangan itu. Periksa apakah ini terkini dan coba lagi.",
    },
    device: {
      loadingOffer: "Memuat tawaran penyandingan...",
      failedToLoadOffer: "Gagal memuat penawaran penyandingan.",
      relayDisabled:
        "Relai tidak diaktifkan. Aktifkan relai untuk memasangkan perangkat.",
      enableTitle: "Aktifkan relai?",
      enableDescription:
        "Relay memungkinkan perangkat ini terhubung dari mana saja. Lalu lintas penyandingan dienkripsi ujung ke ujung.",
      relayDocs: "Cara kerja relai",
      relayDocsAccessibility: "Baca cara kerja relai Amble",
      enableRelay: "Aktifkan relai",
      enablingRelay: "Mengaktifkan...",
      notNow: "Jangan sekarang",
      directConnectionHint:
        "Tanpa relai, sambungkan langsung melalui TCP, Tailscale, atau VPN lain. Tidak ada kode QR yang dibuat.",
      tailscaleDocs: "Siapkan Tailscale",
      tailscaleDocsAccessibility: "Baca cara menghubungkan melalui Tailscale",
      updateRequired:
        "Perbarui host untuk mengaktifkan relai dari Amble Desktop.",
      unavailable: "Penawaran penyandingan tidak tersedia.",
      hint: "Pindai kode QR ini dengan Amble di ponsel Anda, atau salin tautan di bawah.",
      securityWarning:
        "Perlakukan tautan penyandingan ini seperti kata sandi. Siapa pun yang memilikinya dapat mengakses daemon ini.",
      qrUnavailable: "QR kode tidak tersedia.",
      qrAccessibility: "Memasangkan kode QR",
      retry: "Coba Lagi",
      copy: "Salin",
      copied: "Disalin",
    },
  },
  realtimeVoice: {
    actions: {
      mute: "Bisukan suara waktu nyata",
      unmute: "Suarakan suara secara real-time",
      stop: "Hentikan suara waktu nyata dan hentikan belokan",
    },
  },
  rewind: {
    tooltip: "Putar ulang ke pesan ini",
    warning: "Tindakan ini tidak dapat dibatalkan",
    actions: {
      conversation: "Putar ulang percakapan",
      files: "Putar ulang file",
      both: "Putar ulang percakapan dan file",
    },
    errors: {
      failed: "Gagal memundurkan agen",
    },
    scopeWarning:
      "Hanya hasil edit yang disimpan oleh agen ini yang dapat dipulihkan. Perintah dan pengeditan lainnya mungkin tetap ada.",
    descriptions: {
      conversation: "Kembali ke pesan ini. File saat ini tetap apa adanya.",
      files:
        "Kembalikan hasil edit file yang dilacak ke titik ini. Obrolan tetap apa adanya.",
      both: "Kembali ke pesan ini dan pulihkan hasil edit file yang dilacak.",
    },
    review: "Tinjau perubahan",
    reviewHint:
      "Lihat file yang diedit sebelum memutuskan apa yang akan disimpan",
  },
  diffViewer: {
    empty: "Tidak ada perubahan untuk ditampilkan",
  },
  serviceUrl: {
    title: "Buka tautan",
    message: "Buka {{url}}?",
    inPaseo: "Dalam Amble",
    externalBrowser: "Peramban eksternal",
    dontAskAgain: "Jangan bertanya lagi",
  },
  downloads: {
    requestTokenFailed: "Gagal meminta token unduhan.",
    hostUnavailable: "Host unduhan tidak tersedia.",
    cancelled: "Pengunduhan dibatalkan.",
    failed: "Gagal mengunduh file.",
    httpFailed:
      "Komputer tidak dapat mengirim file (HTTP {{status}}). Coba Unduh lagi. (FILE_DOWNLOAD_HTTP_GAGAL)",
    shareFile: "Bagikan berkas",
    shareFileNamed: "Bagikan {{fileName}}",
    saveOrShare: "Simpan atau bagikan",
    readyToShare: "Siap untuk disimpan atau dibagikan",
    shareFailed:
      "File tidak dapat dibagikan. Coba lagi, atau unduh lagi. (UNDUH_SHARE_FAILED)",
    open: "Buka",
    showInFolder: "Tampilkan di folder",
    openFailed:
      "File yang disimpan tidak dapat dibuka. Coba lagi atau tampilkan di foldernya. (UNDUH_OPEN_GAGAL)",
    revealFailed:
      "File yang disimpan tidak dapat ditampilkan. Coba lagi. (UNDUH_REVEAL_FAILED)",
    relayWarningTitle: "Pengunduhan relai belum disiapkan",
    relayWarningMessage:
      "Hubungkan langsung ke komputer ini, lalu coba Unduh lagi. Tidak ada file yang diunduh.",
    directRequired:
      "Hubungkan langsung ke komputer ini, lalu coba Unduh lagi. Unduhan relai belum tersedia. (FILE_DOWNLOAD_DIRECT_REQUIRED)",
    connectionChanged:
      "Koneksi komputer berubah. Coba Unduh lagi. (FILE_DOWNLOAD_CONNECTION_CHANGED)",
    saveUnavailable:
      "Perangkat ini tidak dapat membuka lembar simpan atau bagikan. (FILE_DOWNLOAD_SAVE_UNAVAILABLE)",
    browserStarted: "Unduhan dikirim ke browser Anda",
  },
  menu: {
    backdrop: "Latar belakang menu",
  },
  subagents: {
    parent: {
      backToParent: "Kembali ke orang tua",
      backTo: "Kembali ke {{label}}",
      parentAgent: "Agen orang tua",
      openParent: "Buka orang tua",
      parent: "Induk",
    },
    title: "Subagen",
    pillLabelOne: "1 subagen",
    pillLabelMany: "{{count}} subagen",
    pillLabelWorking: "{{count}} berfungsi",
    pillLabelFailed: "{{count}} gagal",
    pillLabelNeedsInputOne: "1 butuh masukan",
    pillLabelNeedsInputMany: "{{count}} butuh masukan",
    pillLabelReadyToReview: "{{count}} siap untuk ditinjau",
    detachAction: "Lepaskan {{label}}",
    detachTooltip: "Lepaskan subagen",
    archiveAction: "Arsip {{label}}",
    archiveTooltip: "Subagen arsip",
    archiveFinishedAction: "Arsipkan subagen yang sudah jadi",
    archiveFinishedRetry: "Coba lagi ({{failed}}/{{total}})",
    pillLabelWorkingOne: "1 subagen bekerja",
    pillLabelCompactRunning: "{{count}} berjalan",
    pillLabelCompactDone: "{{count}} selesai",
    rowStateRunning: "Sedang Diproses",
    rowStateNeedsInput: "membutuhkan masukan",
    rowStateReadyToReview: "siap untuk ditinjau",
    rowStateFailed: "gagal",
    modelNotReported: "Model tidak dilaporkan",
    modelNotReportedExplanation:
      "Penyedia tidak melaporkan model untuk giliran ini.",
    rowModelAccessibility: "model {{model}}",
    parentSubagentAction: "Kembali ke subagen induk",
    parentAgentAction: "Kembali ke percakapan orang tua",
  },
  panels: {
    renderError: {
      title: "Tidak dapat menampilkan panel ini",
    },
    draft: {
      newAgent: "Agen Baru",
      creatingAgent: "Membuat agen",
    },
    file: {
      filePanels: {
        pickerTitleExtension: "Buka file .{{extension}} dengan",
        pickerTitleFilename: "Buka {{filename}} dengan",
        dontAskAgain: "Jangan tanya aku lagi",
        use: "Pakai",
        openWith: "Buka dengan…",
        alwaysUseExtension: "Selalu gunakan untuk .{{extension}}",
        alwaysUseFilename: "Selalu gunakan untuk {{filename}}",
        option: "{{title}} — {{owner}}",
        builtin: {
          owner: "Amble",
          markdown: "Markdown",
          html: "HTML",
          image: "Gambar",
          source: "Sumber",
          pdf: "PDF",
          office: "Dokumen kantor",
          apple: "dokumen Apple",
          spreadsheet: "lembar bentang",
          ebook: "Buku elektronik",
          archive: "Arsipkan",
        },
      },
      directoryMissing: "Direktori ruang kerja tidak ditemukan.",
      loading: "Memuat berkas...",
      noPreview: "Tidak ada pratinjau yang tersedia",
      binaryPreviewUnavailable: "Pratinjau biner tidak tersedia",
      tooLargeToDisplay: "File ini terlalu besar untuk ditampilkan",
      documentUnsupported:
        "File {{type}} tidak dapat ditampilkan di perangkat ini",
      failedToLoad: "Gagal memuat file",
      notFound: "Berkas tidak ditemukan",
      failedToLoadPreview: "Gagal memuat pratinjau file",
      editor: {
        preview: "Pratinjau",
        source: "Sumber",
        fileSize: "Ukuran berkas {{size}}",
        lines: "{{count}} baris",
        editorStatus: "Status penyunting {{status}}",
        unsavedChanges: "Perubahan yang belum disimpan",
        saving: "Penghematan...",
        saveFailed: "Gagal menyimpan",
        changedOnDisk: "Diubah pada disk",
        vimMode: "Modus Vim {{mode}}",
        cursor: "Baris {{line}}, kolom {{column}}",
        deletedTitle: "File dihapus pada disk",
        preservedDescription: "Salinan terbukanya disimpan.",
        conflictDescription:
          "Buffer lokal dipertahankan. Pilih versi mana yang akan disimpan.",
        overwrite: "Timpa",
        reload: "Muat ulang",
        reloadTitle: "Muat ulang dari disk?",
        reloadMessage: "Perubahan lokal Anda akan hilang.",
        saved: "Disimpan",
        checkFailedTitle: "Tidak dapat memeriksa file pada disk",
        compareVersions: "Bandingkan versi",
        hideComparison: "Sembunyikan perbandingan",
        versionOriginal: "Asli (terakhir dimuat)",
        versionOnComputer: "Di komputer ini",
        versionYourDraft: "Draf Anda yang belum disimpan",
      },
      videoLocalOnly:
        "Pemutaran video tidak tersedia melalui koneksi jarak jauh. Buka di host atau sambungkan melalui LAN.",
      pdf: {
        download: "Unduh",
        options: "Pilihan",
        continuous: "Pengguliran terus menerus",
        single: "Satu halaman",
        print: "Mencetak",
        preparingPrint: "Mempersiapkan PDF untuk dicetak…",
        printFailed:
          "PDF ini tidak dapat dicetak. Unduh dan cetak dalam aplikasi PDF.",
        zoom: "Perbesar",
        title: "Pembaca PDF",
        previous: "Halaman sebelumnya",
        next: "Halaman selanjutnya",
        page: "Halaman",
        zoomIn: "Perbesar",
        zoomOut: "Perkecil",
        fit: "Lebar pas",
        failed:
          "PDF ini tidak dapat ditampilkan. Coba unduh dan buka di aplikasi PDF.",
        password: "kata sandi PDF",
        unlock: "Buka PDF",
        wrongPassword: "Kata sandi salah. Coba lagi.",
        unavailable:
          "Komputer ini tidak mengirimkan konten PDF. Unduh file atau perbarui Amble di komputer itu.",
      },
      videoPlayerLabel: "Pemutar video untuk {{filename}}",
    },
    files: {
      label: "File",
      subtitle: "File ruang kerja",
      tooltip: "Telusuri file ruang kerja",
      chooseFile: "Pilih file",
    },
    pullRequest: {
      label: "Tarik permintaan",
      subtitle: "Tarik detail permintaan",
      emptyTitle: "Belum ada permintaan penarikan",
      emptyDescription:
        "Buat permintaan tarik untuk pembayaran ini untuk melihat detailnya di sini.",
    },
    diff: {
      changesLabel: "Perubahan",
      diffLabel: "Beda",
      changesSubtitle: "Perbedaan pohon kerja",
      commitSubtitle: "Melakukan perbedaan",
      uncommittedSubtitle: "Perubahan yang tidak dikomit",
      baseSubtitle: "Dibandingkan dengan {{baseRef}}",
      directoryMissing: "Direktori ruang kerja tidak ditemukan.",
      empty: "Tidak ada perubahan",
      loadError: "Gagal memuat perbedaan",
      capabilityMissing: "Perbarui host untuk melihat perbedaan penerapan.",
    },
    repository: {
      currentRepository: "Repositori saat ini",
      repositoryViews: "Tampilan repositori",
      fetchRemote: "Ambil {{remote}}",
      openRepositoryIn: "Buka repositori di {{target}}",
      openIn: "Buka di {{target}}",
      noLocalChanges: "Tidak ada perubahan lokal",
      selectChangedFile: "Pilih file yang diubah",
      cleanWorktreeHint:
        "Tidak ada perubahan yang tidak dikomit pada pohon kerja ini. Pilih apa yang harus dilakukan selanjutnya.",
      reviewFilesHint:
        "Pilih file di sebelah kiri untuk meninjau perubahan yang berfungsi dan bertahap.",
      reviewBranch: "Tinjau cabang ini",
      viewRepositoryFiles: "Lihat file di repositori Anda",
      openRepositoryOnGitHub: "Buka halaman repositori di GitHub",
      viewOnGitHub: "Lihat pada GitHub",
      gitToolsLabel: "Git alat",
      gitTools: {
        "500": "/500",
        desktopFilter: "Menyaring",
        desktopFilterLabel: "Filter file yang diubah",
        desktopFilesCount: "{{count}} mengubah file",
        desktopFilterEmpty: "Tidak ada file yang cocok dengan filter ini.",
        desktopSummary: "Ringkasan (wajib)",
        desktopCommitOptions: "Opsi komit",
        desktopCommitBranch: "Berkomitmen pada {{branch}}",
        desktopNoChanges: "Tidak ada perubahan lokal",
        metadataScanLimit:
          "Metadata Git terlalu besar untuk dipindai dengan aman. Di komputer yang dipilih, jalankan `git maintenance run` di repositori ini (atau pindahkan data alat berukuran besar dari folder .git), lalu coba lagi.",
        maintenanceOptimize: "Optimalkan repositori",
        maintenanceOrTerminal:
          "Atau jalankan ini di terminal pada komputer yang dipilih:",
        maintenanceCopyCommand: "Salin perintah",
        maintenanceReviewTitle: "Optimalkan repositori ini?",
        maintenanceReviewBody:
          "File cabang, tag, simpanan, riwayat, dan pohon kerja tidak dihapus. Anda dapat menghentikannya kapan saja.",
        maintenanceConfirm: "Jalankan pemeliharaan",
        maintenanceNotNow: "Jangan sekarang",
        maintenancePlanning: "Memeriksa repositori…",
        maintenanceRunning:
          "Mengoptimalkan… langkah {{current}} dari {{total}}",
        maintenanceStop: "Hentikan",
        maintenanceDone:
          "Dioptimalkan. Entri {{before}} → {{after}}. Memuat ulang…",
        maintenanceFailed:
          "Pemeliharaan belum selesai. Tidak ada yang dihapus. Coba lagi atau jalankan perintah di terminal.",
        maintenanceCancelled:
          "Pemeliharaan dihentikan. Tidak ada yang dihapus.",
        maintenanceUnavailable:
          "Optimize tidak tersedia untuk repositori atau komputer ini.",
        maintenancePruneNote:
          "git worktree prune menghapus registrasi pohon kerja tertaut yang foldernya hilang. Tidak ada file pohon kerja yang dihapus dan cabangnya tetap ada.",
        maintenancePruneCount:
          "Pohon kerja tertaut dengan folder yang hilang: {{count}}. git worktree prune hanya menghapus registrasinya; tidak ada file pohon kerja yang dihapus dan cabangnya tetap ada.",
        maintenanceSkippedNote:
          "Sebuah langkah yang tidak berlaku untuk repositori ini telah dilewati.",
        localProtectionProtectedReason:
          "Cabang lokal ini dilindungi. Minta seseorang dengan Akses Penuh untuk meninjau perlindungannya sebelum menghapus atau mengganti namanya.",
        localProtectionUnknownReason:
          "Cabang lokal ini memerlukan keputusan eksplisit yang tidak dilindungi dari seseorang dengan Akses Penuh sebelum dihapus atau diganti namanya.",
        localProtectionStale:
          "Perlindungan cabang lokal berubah. Periksa lagi sebelum perubahan lainnya.",
        localProtectionUnavailable:
          "Perlindungan cabang lokal tidak tersedia. Verifikasi komputer dan proyek yang dipilih, lalu periksa lagi.",
        localProtectionOwner:
          "Hanya orang dengan Akses Penuh yang dapat mengelola perlindungan cabang lokal.",
        localProtectionUnknownResult:
          "Hasil perubahan perlindungan tidak diketahui. Periksa perlindungan lokal sebelum perubahan lainnya.",
        localProtectionBranchUnknownResult:
          "Hasil perubahan cabang tidak diketahui. Segarkan dan periksa cabang lokal sebelum perubahan lainnya.",
        localProtectionTitle: "Perlindungan cabang lokal",
        localProtectionHelp:
          "Keputusan Akses Penuh berlaku untuk penghapusan lokal dan penggantian nama dalam proyek ini. Perlindungan jarak jauh dikelola secara terpisah.",
        localProtectionRef: "Referensi cabang lokal lengkap",
        localProtectionInspect: "Periksa perlindungan lokal",
        localProtectionRetry:
          "Periksa kembali perlindungan lokal sebelum perubahan lainnya.",
        localProtectionSave: "Simpan perlindungan cabang lokal",
        localProtectionEffect:
          "Tandai {{ref}} dalam proyek {{project}} sebagai {{status}}. Keputusan yang dilindungi atau tidak diketahui memblokir penghapusan dan penggantian nama lokal, termasuk penggantian nama menjadi nama ini.",
        remoteCleanupTitle: "Penggabungan pembersihan cabang jarak jauh",
        remoteCleanupDelete: "Bersihkan cabang jarak jauh yang digabungkan",
        remoteCleanupHelp:
          "Pilih satu cabang dan basis pada remote yang sama. Pembersihan memerlukan keputusan eksplisit yang tidak dilindungi dan komitmen yang tersedia secara lokal membuktikan bahwa cabang bergabung ke dalam basis tersebut.",
        remoteCleanupBase: "Referensi cabang basis jarak jauh penuh",
        remoteCleanupExample: "Misalnya, refs/heads/main",
        remoteCleanupInspect: "Periksa cabang jarak jauh yang digabungkan",
        remoteCleanupReview: "Tinjau pembersihan cabang jarak jauh",
        remoteCleanupRetry:
          "Periksa kembali cabang dan pangkalan sebelum pembersihan lainnya.",
        remoteCleanupEffect:
          "Hapus {{ref}} ({{oid}}), digabungkan menjadi {{baseRef}} ({{baseOid}}), dari jarak jauh {{remote}}, tujuan {{destination}}, di bawah kebijakan yang tidak dilindungi {{revision}}. Cabang dasar, cabang lokal, dan file dipertahankan.",
        remoteCleanupReady:
          "Cabang ini digabungkan ke dalam basis jarak jauh yang dipilih.",
        remoteCleanupNotMerged:
          "Cabang ini tidak terbukti digabungkan ke dalam basis jarak jauh yang dipilih.",
        remoteCleanupObjects:
          "Objek komit tidak tersedia secara lokal. Periksa lagi setelah mendapatkan komitmen yang diperlukan melalui alur kerja Ambil yang ada.",
        remoteCleanupBaseAbsent: "Cabang basis jarak jauh tidak ada.",
        remoteCleanupSameBase:
          "Cabang kandidat tidak dapat menjadi basisnya sendiri.",
        remoteDeletionTitle: "Penghapusan cabang jarak jauh",
        remoteDeletionDelete: "Hapus cabang jarak jauh",
        remoteDeletionHelp:
          "Hanya cabang yang secara eksplisit tidak dilindungi pada tujuan jarak jauh ini yang dapat dihapus.",
        remoteDeletionInspect: "Periksa penghapusan cabang jarak jauh",
        remoteDeletionReview: "Tinjau penghapusan cabang jarak jauh",
        remoteDeletionRetry:
          "Periksa kembali cabang jarak jauh ini sebelum penghapusan lainnya.",
        remoteDeletionAbsent: "Cabang jarak jauh tidak ada.",
        remoteDeletionEffect:
          "Hapus {{ref}} ({{oid}}) dari jarak jauh {{remote}}, tujuan {{destination}}, berdasarkan kebijakan tidak terlindungi {{revision}}. Ini hanya menghapus cabang jarak jauh. Cabang dan file lokal dipertahankan.",
        remoteTagProtectionTitle: "Perlindungan tag jarak jauh",
        remoteTagProtectionHelp:
          "Keputusan tag berlaku untuk tujuan jarak jauh ini dan referensi tag lengkap. Keputusan cabang tidak memberikan otoritas tag.",
        remoteTagProtectionSave: "Simpan perlindungan tag jarak jauh",
        remoteTagProtectionRetry:
          "Periksa kembali tag jarak jauh ini sebelum perlindungan lainnya diubah.",
        remoteTagProtectionEffect:
          "Tandai {{ref}} ({{oid}}) pada jarak jauh {{remote}}, tujuan {{destination}}, sebagai {{status}}. Tindakan ini mengubah perlindungan tag hanya untuk tujuan ini dan mempertahankan tag jarak jauh.",
        remoteTagDeletionTitle: "Penghapusan tag jarak jauh",
        remoteTagDeletionDelete: "Hapus tag jarak jauh",
        remoteTagDeletionHelp:
          "Hanya tag yang secara eksplisit tidak dilindungi pada tujuan jarak jauh ini yang dapat dihapus.",
        remoteTagDeletionInspect: "Periksa penghapusan tag jarak jauh",
        remoteTagDeletionReview: "Tinjau penghapusan tag jarak jauh",
        remoteTagDeletionRetry:
          "Periksa kembali tag jarak jauh ini sebelum penghapusan lainnya.",
        remoteTagDeletionAbsent: "Tag jarak jauh tidak ada.",
        remoteTagDeletionEffect:
          "Hapus {{ref}} ({{oid}}) dari jarak jauh {{remote}}, tujuan {{destination}}, berdasarkan kebijakan tidak terlindungi {{revision}}. Ini hanya menghapus tag jarak jauh yang dipilih. Tag dan file lokal dipertahankan.",
        remoteTagDeletionAcknowledge:
          "Saya memahami ini akan menghapus tag jarak jauh yang dipilih.",
        remoteProtectionTitle: "Perlindungan cabang jarak jauh",
        remoteProtectionHelp:
          "Keputusan berlaku untuk tujuan jarak jauh ini dan referensi cabang lengkap. Keputusan cabang lokal tidak memberikan otoritas jarak jauh.",
        remoteProtectionRef: "Referensi cabang jarak jauh penuh",
        remoteProtectionExample: "Misalnya, referensi/kepala/topik",
        remoteProtectionDecision: "Keputusan perlindungan",
        remoteProtectionUnknown: "Perlindungan tidak diketahui",
        remoteProtectionProtected: "Terlindung",
        remoteProtectionUnprotected: "Tak terlindung",
        remoteProtectionObserved: "Perlindungan yang diamati: {{status}}",
        remoteProtectionInspect: "Periksa perlindungan jarak jauh",
        remoteProtectionReview: "Tinjau perubahan perlindungan",
        remoteProtectionRetry:
          "Periksa kembali remote ini sebelum perlindungan lainnya diubah.",
        remoteProtectionSave: "Simpan perlindungan jarak jauh",
        remoteProtectionEffect:
          "Tandai {{ref}} ({{oid}}) pada jarak jauh {{remote}}, tujuan {{destination}}, sebagai {{status}}. Ini mengubah perlindungan untuk tujuan ini saja dan mempertahankan cabang jarak jauh.",
        tagPublishTitle: "Publikasikan tag",
        tagPublishHelp:
          "Periksa remote yang dipilih sebelum meninjau publikasi. Tag jarak jauh yang ada dipertahankan.",
        tagPublishRemote: "Nama jarak jauh",
        tagPublishRef: "Referensi tag lengkap",
        tagPublishExample: "Misalnya, refs/tags/v1.0.0",
        tagPublishInspect: "Periksa tag jarak jauh",
        tagPublishReview: "Tinjau publikasi",
        tagPublishScope: "Publikasi tag jarak jauh",
        tagPublishRetry: "Periksa lagi sebelum upaya publikasi lainnya.",
        tagPublishEffect:
          "Publikasikan {{ref}} ({{oid}}) ke {{remote}} jarak jauh. Ini menghubungi remote dan membuat tag ini di sana.",
        readHistory: "Baca sejarah",
        showBlame: "Tunjukkan kesalahan",
        compareChanges: "Bandingkan perubahan",
        baseReference: "Referensi dasar",
        headReference: "Referensi kepala",
        optionalReference: "Referensi (opsional)",
        filePath: "Jalur berkas",
        optionalFilePath: "Jalur file (opsional)",
        firstLine: "Baris pertama",
        lineCountBound: "Jumlah baris (hingga 200)",
        followFileRenames: "Ikuti penggantian nama file",
        followRenames: "Ikuti ganti nama",
        followingRenames: "Berikut penggantian nama",
        renamesNotFollowed: "Penggantian nama tidak diikuti",
        compareReadOnlyExplanation:
          "Bandingkan perubahan dari nenek moyang yang sama ke Kepala. Ini membaca repositori tanpa mengubah cabang atau file Anda.",
        readConnectRequired:
          "Hubungkan ke komputer pendukung dengan akses ke ruang kerja ini untuk membaca detail repositori.",
        readOffline:
          "Luring. Menampilkan detail repositori yang dimuat sebelumnya.",
        readDenied: "Detail repositori ini tidak tersedia dengan akses Anda.",
        readUnsupported: "Komputer ini tidak mendukung rincian repositori ini.",
        readFailed: "Detail repositori tidak dapat dimuat.",
        readLoading: "Memuat detail repositori…",
        rootComparison: "Dibandingkan dengan pohon kosong",
        firstParentComparison:
          "Dibandingkan dengan orang tua 1 (orang tua pertama)",
        selectedParentComparison: "Dibandingkan dengan induk {{parent}}",
        compareParent: "Bandingkan dengan orang tua",
        chooseParent: "Pilih orang tua",
        binary: "Biner",
        historyOfFile: "Sejarah berkas ini",
        blameAtCommit: "Salahkan komitmen ini",
        noCommitComparisonChanges:
          "Tidak ada perubahan file dalam perbandingan ini.",
        backToBranches: "‹ Cabang",
        mergeBaseComparison:
          "Perubahan pada {{head}} sejak penggabungan basis {{base}}",
        showingChangedFiles: "Menampilkan {{count}} file yang diubah",
        noComparisonChanges:
          "Tidak ada perubahan yang dikembalikan untuk perbandingan ini.",
        continueOlderResults: "Lanjutkan ke hasil yang lebih lama",
        loadMore: "Muat lebih banyak",
        noMoreResults: "Tidak ada lagi hasil yang dikembalikan.",
        retainedWindowFull:
          "Jendela yang dipertahankan ini sudah penuh. Lanjutkan secara eksplisit ke hasil selanjutnya; karya pilihan Anda tetap dipilih.",
        perPathComparison:
          "Perbandingan per jalur; patch penggantian nama gabungan tidak ditampilkan.",
        structuredDiffUnavailable:
          "Perbedaan terstruktur file ini tidak tersedia dari komputer ini.",
        backToCommit: "Kembali untuk berkomitmen",
        backToBlame: "Kembali disalahkan",
        blameProvenance: "Menyalahkan · {{path}} @ {{oid}}",
        noLinesInRange: "Tidak ada garis dalam rentang ini.",
        previousLines: "Baris sebelumnya",
        loadNextLines: "Muat baris berikutnya",
        searchLoadedCommits: "Pencarian memuat komit",
        searchHistory: "Riwayat pencarian",
        clearSearch: "Hapus pencarian",
        showingLoadedCommits:
          "Menampilkan {{count}} komitmen. Pencarian hanya mencakup komitmen yang dimuat.",
        noMatchingLoadedCommits: "Tidak ada komitmen yang dimuat dan cocok.",
        continueOlderCommits: "Lanjutkan ke komitmen yang lebih lama",
        nativeDetailsUpdateRequired:
          "Komputer ini memerlukan pembaruan untuk menampilkan detail penerapan asli.",
        compareWithCurrentBranch: "Bandingkan dengan cabang saat ini…",
        followNeedsPath: "Pilih jalur file sebelum mengikuti penggantian nama.",
        invalidBlameRange:
          "Masukkan jalur dan rentang garis bilangan bulat hingga 200 baris.",
        invalidCompareRefs: "Masukkan dua referensi Git yang valid.",
        invalidHistoryRefPath:
          "Masukkan referensi Git dan jalur relatif repositori yang valid.",
        continueHistoryWindow:
          "Lanjutkan ke jendela riwayat yang disimpan berikutnya.",
        continueComparisonWindow:
          "Lanjutkan ke jendela perbandingan yang dipertahankan berikutnya.",
        selectLines: "Pilih garis",
        lineSelectionLimit:
          "Pilih paling banyak 1.000 baris yang diubah per operasi.",
        selectedPatchTooLarge:
          "Pilihan ini terlalu besar untuk diterapkan. Pilih lebih sedikit baris yang diubah.",
        finishSelecting: "Selesai memilih",
        selectChangedLine: "Pilih {{kind}} baris {{line}}",
        stageSelectedLines: "Panggung garis yang dipilih",
        unstageSelectedLines: "Hapus tahapan baris yang dipilih",
        discardFile: "Buang berkas…",
        discardSelectedLinesLabel: "Buang baris yang dipilih…",
        discardSelectedLines: "Buang baris yang dipilih",
        discardWorkingFileChanges: "Buang perubahan file yang berfungsi",
        deleteUntrackedFile: "Hapus file yang tidak terlacak",
        permanentDeleteUntrackedFile:
          "Hapus secara permanen file yang tidak terlacak {{path}}. Git tidak memiliki versi tersimpan untuk dipulihkan. Tidak ada direktori yang dihapus secara rekursif.",
        restoreWorkingFromIndex:
          "Pulihkan {{path}} dari indeks saat ini. Perubahan bertahap tetap utuh; suntingan kerja yang tidak dikomit pada file ini akan hilang.",
        untrackedDeleteAcknowledgement:
          "Saya memahami file yang tidak terlacak ini akan dihapus secara permanen dan tidak dapat dipulihkan dari Git.",
        untrackedLinesAcknowledgement:
          "Saya memahami teks yang dipilih dalam file yang tidak terlacak ini akan dihapus secara permanen dan tidak dapat dipulihkan dari Git.",
        discardSelectedLinesMessage:
          "Berkas: {{path}}. Baris yang dipilih: {{count}}. Buang perubahan yang berfungsi ini. Teks kerja yang tidak dipilih dan perubahan bertahap tetap utuh. Hal ini tidak dapat dibatalkan di sini.",
        selectedLinesCount: "Baris yang dipilih: {{count}}",
        selectChangedLinesHint:
          "Pilih garis yang diubah untuk memilih tindakan. Baris konteks bersifat hanya baca.",
        clearLineSelection: "Hapus pilihan",
        conflictDiscardUnavailable: "Buang tidak tersedia untuk file konflik.",
        lineSelectionUnavailable:
          "Pemilihan garis tidak tersedia untuk perbedaan ini. Gunakan tindakan file atau bongkahan yang didukung.",
        nativeOperationUnsupported:
          "Amble komputer ini tidak mendukung operasi Git ini. Perbarui dan segarkan.",
        staleDiffRecovery:
          "Perbedaan ini berubah. Segarkan dan tinjau sebelum memilih garis lagi.",
        invalidLineRecovery:
          "Garis yang dipilih tidak lagi cocok dengan perbedaan ini. Segarkan dan pilih lagi.",
        unsupportedLineRecovery:
          "Operasi jalur tidak tersedia untuk perbedaan ini. Gunakan tindakan tingkat file yang didukung.",
        unmergedPathRecovery:
          "Pemilihan dan pembuangan baris tidak tersedia untuk file konflik. Buka file untuk mengatasinya.",
        destructiveConfirmationRequired:
          "Tinjau dan konfirmasikan operasi destruktif ini sebelum mencoba lagi.",
        branchActionsAccessibility: "Tindakan untuk cabang {{name}}",
        stashActionsAccessibility: "Tindakan untuk simpanan {{index}}",
        remoteActionsAccessibility: "Tindakan untuk jarak jauh {{name}}",
        operationMerge: "Menggabungkan",
        operationRebase: "Rebase",
        operationCherryPick: "Pilih ceri",
        operationRevert: "Kembali",
        networkOwnerRequired:
          "Hanya orang dengan Akses Penuh yang dapat mengelola jarak jauh atau mengambil dengan alat asli Git.",
        accessDenied:
          "Akses ke repositori ini ditolak. Periksa akses proyek komputer yang dipilih.",
        repositoryChangedRetry:
          "Repositori berubah. Segarkan dan tinjau keadaan saat ini sebelum mencoba lagi.",
        repositoryReadChanged:
          "Repositori berubah selama pembacaan. Segarkan untuk memuat snapshot yang konsisten.",
        workspaceChangedRetry:
          "Ruang kerja ini berubah. Segarkan dan verifikasi ruang kerja yang dipilih sebelum mencoba lagi.",
        cleanTreeRequired:
          "Komit atau sembunyikan perubahan yang belum selesai sebelum memulai operasi ini.",
        unresolvedConflictsRecovery:
          "Selesaikan dan atur setiap konflik sebelum melanjutkan.",
        continueRequired:
          "Gunakan Lanjutkan untuk operasi Git saat ini daripada membuat penerapan biasa.",
        repositoryOutputLimit:
          "Output repositori terlalu besar untuk tampilan ini. Gunakan pilihan file yang lebih kecil atau tampilan Perubahan yang ada.",
        noMatchingOperation:
          "Operasi Git telah berubah atau telah selesai. Segarkan sebelum melanjutkan.",
        repositoryRootRequired:
          "Ruang kerja ini harus menggunakan root repositori yang disetujui untuk menjalankan alat asli Git.",
        hostUpdateRequired:
          "Amble komputer ini memerlukan pembaruan untuk menggunakan alat Git asli.",
        mainlineRequired:
          "Pilih induk jalur utama sebelum memutar ulang komit gabungan ini.",
        invalidMainline: "Pilih salah satu dari induk komit gabungan ini.",
        fileAccessDenied:
          "File ini tidak dapat dilihat atau dipentaskan dengan akses proyek saat ini. Pilih file lain atau periksa akses proyek komputer.",
        commitStagedFiles: "Komit {{count}} file yang dipentaskan",
        discardFilesAndReset:
          "Buang {{count}} file yang diubah dan setel ulang",
        amendCommitWarning:
          "Amandemen menggantikan {{sha}} “{{subject}}”. Jika sudah didorong, orang lain mungkin memilikinya dan Anda perlu menekannya secara paksa, yang tidak tersedia di sini.",
        replaceCommitConfirmation:
          "Ganti {{sha}} dengan konten yang dipentaskan dan pesan ini. Jika sudah dibagikan, orang lain mungkin masih memiliki komitmen sebelumnya.",
        operationInProgress: "{{operation}} sedang berlangsung",
        operationConflictCount: "{{operation}} · {{count}} konflik",
        continueOperation: "Lanjutkan {{operation}}",
        abortOperation: "Batalkan {{operation}}",
        stagedFilesCount: "Dipentaskan ({{count}})",
        workingFilesCount: "Perubahan ({{count}})",
        conflictFilesCount: "Konflik ({{count}})",
        remoteBranchesCount: "Cabang jarak jauh ({{count}})",
        uncommittedChangesCount:
          "Anda memiliki {{count}} perubahan yang belum dikomit.",
        applyStashConfirmation:
          "Terapkan stash@{ {{index}} } dan hapus entrinya setelah aplikasi berhasil. Konflik mungkin memerlukan masukan Anda.",
        removeStashConfirmation:
          "Hapus simpanan@{ {{index}} } ({{subject}}). Pengeditan yang disimpan mungkin hilang secara permanen.",
        optional: "(opsional)",
        inProgress: "Berlangsung",
        aRepositoryOperationIsRunning: "Operasi repositori sedang berjalan.",
        abort: "Menggugurkan",
        acknowledgeDestructiveOperation: "Akui operasi destruktif",
        addDescription: "Tambahkan deskripsi",
        addRemote: "Tambahkan jarak jauh",
        added: "Ditambahkan",
        amendLastCommit: "Ubah komit terakhir",
        amendingReplaces: "Mengubah menggantikan",
        annotation: "Anotasi",
        apply: "Menerapkan",
        applyThisCommitAsANewCommit:
          "Terapkan komit ini sebagai komit baru di cabang saat ini. Konflik mungkin memerlukan masukan Anda.",
        branches: "Cabang",
        cancel: "Batalkan",
        cancelTheCurrentGitOperationAndRestore:
          "Batalkan operasi Git saat ini dan pulihkan kondisi awalnya. Pengeditan tanpa komitmen yang dilakukan selama operasi mungkin hilang.",
        changed: "Berubah",
        changes: "Perubahan",
        changes2: "Perubahan (",
        cherryPickCommit: "Komitmen pilihan ceri",
        cherryPick: "Pilih ceri…",
        commitSha: "Komit SHA",
        commitActions: "Melakukan tindakan",
        commitOrBranch: "Komit atau cabang",
        conflict: "Konflik",
        conflicts: "Konflik (",
        conflictsNeedYourInputResolveTheFiles:
          "Konflik membutuhkan masukan Anda. Selesaikan file, atur tahapannya, lalu lanjutkan atau batalkan.",
        connectAndRefreshTheRepositoryBeforeContinuing:
          "Hubungkan dan segarkan repositori sebelum melanjutkan.",
        connectToAComputerThatSupportsNative:
          "Hubungkan ke komputer yang mendukung alat asli Git.",
        connectToLoadRepositoryData: "Hubungkan untuk memuat data repositori.",
        continue: "Lanjutkan",
        copied: "Disalin",
        createABranchAtThisReflogCommit:
          "Buat cabang di komit reflog ini tanpa mengatur ulang cabang saat ini atau file yang berfungsi.",
        createANewCommitThatReversesThe:
          "Buat komit baru yang membalikkan komit yang dipilih. Penggabungan komitmen yang memerlukan jalur utama tidak didukung di sini.",
        createBranch: "Buat cabang",
        createBranchFromHere: "Buat cabang dari sini…",
        createBranchHere: "Buat cabang di sini…",
        createRecoveryBranch: "Buat cabang pemulihan",
        createTag: "Buat tanda",
        createTagHere: "Buat tag di sini…",
        current: "Saat ini ·",
        deleteBranch: "Hapus cabang",
        deleteTag: "Hapus tanda",
        deleteTheLocalBranchReferenceCommitsMay:
          "Hapus referensi cabang lokal. Komit mungkin menjadi tidak dapat dijangkau. Cabang saat ini dan cabang yang digunakan oleh pohon kerja tidak dapat dihapus.",
        deleted: "Dihapus",
        delete: "Hapus…",
        description: "Deskripsi",
        downloadRemoteHistoryWithoutMergingLeaveRemote:
          "Unduh riwayat jarak jauh tanpa menggabungkan. Biarkan Remote kosong untuk menggunakan remote default host. Prune menghapus referensi pelacakan jarak jauh yang basi.",
        dropStash: "Jatuhkan simpanan",
        drop: "Menjatuhkan…",
        editUrl: "Sunting URL…",
        enterACommitSummary: "Masukkan ringkasan penerapan.",
        enterValidValuesForEachRequiredField:
          "Masukkan nilai yang valid untuk setiap bidang yang wajib diisi. Nama dan referensi tidak boleh mengandung spasi atau karakter khusus Git; URL jarak jauh harus menggunakan HTTPS atau SSH bebas kredensial.",
        fetch: "Mengambil",
        fetchRemote: "Ambil jarak jauh",
        fetch2: "Mengambil:",
        fetch3: "Mengambil…",
        findACommitYouLostAndPut:
          "Temukan komit yang hilang dan letakkan cabang di dalamnya. Ini tidak mengubah cabang atau file Anda saat ini. Tuan rumah mengembalikan hingga 100 entri reflog lokal.",
        finishOrAbortTheCurrentGitOperation:
          "Selesaikan atau batalkan operasi Git saat ini terlebih dahulu.",
        forceDeleteUnmergedBranch: "Hapus paksa cabang yang tidak digabungkan",
        gitToolsDiffFailedThisDiffCould:
          "GIT_TOOLS_DIFF_FAILED: Perbedaan ini tidak dapat dimuat. Refresh dan pilih file lagi.",
        gitToolsOperationFailedTheOperationFailed:
          "GIT_TOOLS_OPERATION_FAILED: Operasi gagal atau hasilnya tidak diketahui. Segarkan dan periksa repositori sebelum mencoba lagi.",
        gitToolsReadFailedRepositoryDataCould:
          "GIT_TOOLS_READ_FAILED: Data repositori tidak dapat disegarkan. Coba lagi saat terhubung.",
        gitActionsCommitStagesEverythingAndWrites:
          "Git tindakan ▸ Komit mementaskan segalanya dan menulis pesan untuk Anda.",
        stagingFiles: "Pementasan file {{count}}…",
        unstagingFiles: "Membatalkan pementasan file {{count}}…",
        filesStaged: "File {{count}} yang dipentaskan.",
        filesUnstaged: "File {{count}} yang tidak dipentaskan.",
        partialFilesProcessed:
          "Hanya {{completed}} dari {{total}} file yang diproses. Segarkan dan periksa indeks sebelum mencoba lagi.",
        refreshBeforeCommit: "Refresh data repositori sebelum melakukan.",
        mainlineParent: "Induk arus utama (hanya gabungan komit)",
        mergeRevertCaution:
          "Buat komit baru yang membalikkan komit yang dipilih. Untuk komit gabungan, pilih induk yang riwayatnya harus tetap ada.",
        branchInOtherWorktree: "Cabang ini diperiksa di pohon kerja lain.",
        gitTools: "Git alat",
        gitToolsView: "Git tampilan alat",
        httpsOrSshUrl: "HTTPS atau SSH URL",
        hideDescription: "Sembunyikan deskripsi",
        hunkStagingIsNotAvailableForThis:
          "Pementasan bongkahan tidak tersedia untuk file ini; gunakan file Tahap atau file Unstage.",
        iUnderstandTheRebaseAndEditsMade:
          "Saya memahami rebase dan pengeditan yang dilakukan selama ini akan ditinggalkan",
        iUnderstandTrackedEditsWillBeOverwritten:
          "Saya memahami hasil edit yang terlacak akan ditimpa dan tidak dapat dipulihkan dari reflog",
        iUnderstandUnmergedCommitsMayBecomeUnreachable:
          "Saya memahami komitmen yang tidak digabungkan mungkin menjadi tidak dapat dijangkau",
        includeUntrackedFiles: "Sertakan file yang tidak terlacak",
        loadingChanges: "Memuat perubahan…",
        loadingDiff: "Memuat perbedaan…",
        local: "Lokal",
        markResolved: "Mark terselesaikan",
        mergeIntoCurrentBranch: "Gabungkan ke cabang saat ini",
        mergeIntoCurrentBranch2: "Gabungkan ke cabang saat ini…",
        messageOnlyNoStagedChangesIncluded:
          "Hanya pesan — tidak termasuk perubahan bertahap.",
        modified: "Dimodifikasi",
        more: "Lainnya",
        name: "Nama",
        newBranch: "Cabang baru",
        newName: "Nama baru",
        newTag: "Label baru",
        noChangesOnThisSideOfThe: "Tidak ada perubahan pada sisi file ini.",
        noLocalBranches: "Tidak ada cabang lokal.",
        noReflogEntries: "Tidak ada entri reflog.",
        noRemotesConfigured: "Tidak ada remote yang dikonfigurasi.",
        noStashesStashSavesUncommittedWorkSo:
          "Tidak ada simpanan. Stash menyimpan pekerjaan yang belum terikat sehingga Anda dapat berganti tugas.",
        noTags: "Tidak ada tag.",
        noUncommittedChanges: "Tidak ada perubahan yang tidak dikomit.",
        offline: "Luring.",
        openToResolve: "Terbuka untuk menyelesaikan",
        operationCompleted: "Operasi selesai.",
        popStash: "Simpanan pop",
        pop: "muncul…",
        pruneStaleRemoteBranches:
          "Pangkas cabang-cabang terpencil yang sudah basi",
        push: "Dorongan:",
        rebaseCurrentBranch: "Rebase cabang saat ini",
        rebaseCurrentBranchOntoThis: "Rebase cabang saat ini ke ini…",
        recoverCommit: "Pulihkan komit",
        recovery: "Pemulihan",
        recoveryBranch: "Cabang pemulihan",
        refresh: "Muat ulang",
        refreshingRepositoryData: "Menyegarkan data repositori…",
        remote: "Terpencil",
        remoteBranches: "Cabang terpencil (",
        remotes: "Remote",
        removeRemote: "Hapus jarak jauh",
        removeThisLocalTagRemoteTagsAre:
          "Hapus tag lokal ini. Tag jarak jauh tidak berubah.",
        removeThisRemoteConfigurationAndItsRemote:
          "Hapus konfigurasi jarak jauh ini dan referensi pelacakan jarak jauhnya. Repositori jarak jauh tidak berubah.",
        remove: "Menghapus…",
        renameBranch: "Ganti nama cabang",
        renamed: "Berganti nama",
        rename: "Ganti Nama…",
        replayTheCurrentBranchOntoThisReference:
          "Putar ulang cabang saat ini ke referensi ini. Komit perubahan identitas. Koordinasikan sebelum menulis ulang pekerjaan bersama.",
        repositoryDataCouldNotBeLoadedLast:
          "Data repositori tidak dapat dimuat. Data yang terakhir dimuat mungkin sudah basi.",
        repositoryOperationsAreUnavailable:
          "Operasi repositori tidak tersedia.",
        resetBranch: "Setel ulang cabang",
        resetCurrentBranch: "Setel ulang cabang saat ini",
        resetCurrentBranchToHere: "Setel ulang cabang saat ini ke sini…",
        resetMode: "Atur ulang mode",
        resolveAndStageAllConflictsBeforeCommitting:
          "Selesaikan dan atur semua konflik sebelum melakukan.",
        resolveFilesAndStageEveryResolutionBefore:
          "Selesaikan file dan lakukan setiap resolusi sebelum melanjutkan.",
        retry: "Coba Lagi",
        revertCommit: "Kembalikan komit",
        revert: "Kembali…",
        saveUrl: "Simpan URL",
        saveStash: "Simpan simpanan",
        saveTrackedStagedAndWorkingChangesAnd:
          "Simpan perubahan bertahap dan perubahan yang berhasil dilacak dan hapus dari checkout ini. File yang tidak terlacak tetap ada kecuali Sertakan yang tidak terlacak dipilih.",
        selectAFileToReviewItsWorking:
          "Pilih file untuk meninjau perubahan yang berfungsi atau bertahap.",
        selectView: "Pilih tampilan",
        showingLastLoadedRepositoryData:
          "Menampilkan data repositori yang terakhir dimuat.",
        softMovesHeadAndKeepsStagedAnd:
          "Gerakan lembut KEPALA dan terus melakukan pengeditan bertahap dan berfungsi. Campuran juga membatalkan tahapan pengeditan. Hard menggantikan file yang dipentaskan dan berfungsi yang dilacak; hasil edit tersebut mungkin hilang secara permanen.",
        someFilesMayHaveChangedRefreshAnd:
          "Beberapa file mungkin telah berubah. Segarkan dan periksa indeks sebelum mencoba lagi.",
        stage: "Panggung",
        stageAll: "Panggung semua",
        stageAtLeastOneFileBeforeCommitting:
          "Tahapkan setidaknya satu file sebelum melakukan.",
        stageFile: "Berkas panggung",
        stageHunk: "Cowok panggung",
        staged: "Dipentaskan",
        staged2: "Dipentaskan (",
        startFrom: "Mulai dari",
        stashChanges: "Perubahan simpanan",
        stashes: "Simpanan",
        summary: "Ringkasan",
        tags: "Tag",
        tagsAreLocalToThisComputerS:
          "Tag bersifat lokal pada repositori komputer ini; mendorong tag tidak tersedia di sini.",
        theCommitMessageIsTooLongOr:
          "Pesan penerapan terlalu panjang atau berisi karakter nol.",
        theCurrentBranchCannotBeDeleted: "Cabang saat ini tidak dapat dihapus.",
        theCurrentBranchReceivesTheSelectedHistory:
          "Cabang saat ini menerima riwayat yang dipilih. Komit atau sembunyikan perubahan yang belum selesai terlebih dahulu. Konflik mungkin memerlukan masukan Anda.",
        theSummaryMustBeOneLineWithout:
          "Ringkasan harus berupa satu baris tanpa karakter nol.",
        thereIsNoCommitToAmend: "Tidak ada komitmen untuk melakukan perubahan.",
        thisComputerSAmbleNeedsAnUpdate:
          "Amble komputer ini memerlukan pembaruan untuk menggunakan alat Git asli. Riwayat, Pohon Kerja, dan permintaan Tarik tetap tersedia.",
        typeChanged: "Jenis diubah",
        unresolvedConflicts: "Konflik yang belum terselesaikan",
        unstage: "Tidak panggung",
        unstageAll: "Hapus semua panggung",
        unstageFile: "File tidak dipentaskan",
        unstageHunk: "Cowok yang tidak tampil di panggung",
        untracked: "Tidak terlacak",
        updateRemoteUrl: "Perbarui jarak jauh URL",
        working: "Sedang Diproses",
        youHave: "Anda punya",
        conflicts2: "konflik",
        stash: "menyimpan@",
        uncommittedChanges: "perubahan yang tidak dikomit.",
        ifAlreadyPushedOthersMayHaveIt:
          "”. Jika sudah terdorong, orang lain mungkin memilikinya dan Anda perlu mendorong secara paksa, yang tidak tersedia di sini.",
        allFiles: "‹ Semua file",
        replayAbortReplay: "Batalkan pemutaran ulang…",
        replayAnEmptyCommitNeedsYourChoice:
          "Komit kosong membutuhkan pilihan Anda",
        replayApplyTheReviewedVersionToPathThrough:
          "Terapkan versi yang telah ditinjau ke {{path}} melalui pemilik file. Sisi yang tidak ada akan menghapus file tersebut. Ini tidak memulai atau melanjutkan operasi.",
        replayBinaryVersion: "Versi biner",
        replayBinaryVersionsCannotBeAppliedByThis:
          "Versi biner tidak dapat diterapkan oleh tampilan ini.",
        replayChooseTheUpstreamBoundaryBeforeReviewingCommits:
          "Pilih batas hulu sebelum meninjau komitmen.",
        replayCommitChanges: "Lakukan perubahan",
        replayCommitChanges2: "Melakukan perubahan…",
        replayCommitReplayEdits: "Lakukan pengeditan ulangan",
        replayConflictVersion: "Versi konflik",
        replayDiscardSavedPlan: "Buang paket tersimpan…",
        replayDrop: "Menjatuhkan",
        replayEdit: "Edit",
        replayEmptyTextVersion: "Versi teks kosong",
        replayEnterANonblankSingleLineSummaryOf:
          "Masukkan ringkasan satu baris yang tidak kosong hingga 500 karakter dan isi hingga 20.000 karakter.",
        replayEnterValidGitReferencesBeforeReviewingCommits:
          "Masukkan referensi Git yang valid sebelum meninjau komitmen.",
        replayEveryPreviewedCommitMustAppearExactlyOnce:
          "Setiap penerapan yang dipratinjau harus muncul tepat satu kali, termasuk penerapan yang dibatalkan.",
        replayFixup: "Perbaikan",
        replayInspectState: "Periksa keadaan",
        replayInspectTheReplayStateBeforeChoosingThis:
          "Periksa status pemutaran ulang sebelum memilih tindakan ini.",
        replayInspectTheReplayStateToObtainFresh:
          "Periksa status pemutaran ulang untuk mendapatkan penjaga operasi baru.",
        replayKeepEmptyCommit: "Biarkan komit kosong…",
        replayMoveDown: "Pindah ke bawah",
        replayMoveUp: "Pindah ke atas",
        replayNoReplayInProgress:
          "Tidak ada pemutaran ulang yang sedang berlangsung",
        replayNothingResumesUntilYouChooseInspectThe:
          "Tidak ada yang dilanjutkan sampai Anda memilih. Periksa kondisi saat ini sebelum melanjutkan.",
        replayOnlyTheCurrentIndexIsCommittedThis:
          "Hanya indeks saat ini yang dikomit. Ini tidak menyebabkan perubahan lainnya.",
        replayOntoReferenceOptional: "Ke referensi (opsional)",
        replayPausedToEditACommit: "Dijeda untuk mengedit penerapan",
        replayPick: "Memilih",
        replayPlanSavedNotStarted: "Rencana disimpan, belum dimulai",
        replayReadyToContinue: "Siap untuk melanjutkan",
        replayReplayAbort: "Pemutaran ulang dibatalkan",
        replayReplayAction: "Putar ulang aksi",
        replayReplayDiscard: "Putar ulang buangan",
        replayReplayKeepEmpty: "Putar ulang tetap kosong",
        replayReplayOrderOldestAtTheTopDropped:
          "Urutan pemutaran ulang: terlama di atas. Komitmen yang dijatuhkan tetap terlihat. Cabang pemulihan menyimpan ujung awal.",
        replayReplaySkip: "Putar ulang lewati",
        replayResolveReplayConflicts: "Selesaikan konflik pemutaran ulang",
        replayReviewStart: "Tinjauan Mulai",
        replayReviewACompleteLinearRangePreviewDoes:
          "Tinjau rentang linier lengkap. Pratinjau tidak menulis ulang komit atau file.",
        replayReviewCommitRewrite: "Tinjau komit penulisan ulang",
        replayReviewCommits: "Tinjauan dilakukan",
        replayReviewSavedRewrite: "Tinjau penulisan ulang yang disimpan",
        replayReviewTheActualSavedStepsBeforeConfirming:
          "Tinjau langkah-langkah sebenarnya yang disimpan sebelum mengonfirmasi Mulai. Git komit dan file tidak berubah hingga Mulai.",
        replayReviewThisSavedReplayActionSkippingMay:
          "Tinjau tindakan pemutaran ulang yang disimpan ini. Melewatkan mungkin akan dijeda lagi; batalkan hanya memulihkan apa yang dapat diverifikasi oleh host. Cabang pemulihan dipertahankan.",
        replayReword: "Kata ulang",
        replayRewriteAborted: "Penulisan ulang dibatalkan",
        replayRewriteCommitsOnto: "Penulisan ulang komitmen ke…",
        replayRewriteFinished: "Penulisan ulang selesai",
        replayRewriteCountCommits: "Penulisan ulang {{count}} dilakukan",
        replayRewritingCommits: "Menulis ulang komitmen…",
        replaySavePersistsThePlanOnThisComputer:
          "Simpan tetap mempertahankan rencana di komputer ini. Git melakukan dan file berubah hanya ketika Anda Mulai.",
        replaySavePlan: "Simpan rencana",
        replaySavedPlanUnavailable: "Paket tersimpan tidak tersedia",
        replaySkipCommit: "Lewati komit…",
        replaySquash: "Labu",
        replaySquashAndFixupNeedAPrecedingKept:
          "Squash dan Fixup memerlukan komitmen berkelanjutan sebelumnya dan tidak dapat melewati jeda Edit.",
        replayStageTheFileToMarkItResolved:
          "Tahapkan file untuk menandainya terselesaikan. Memilih suatu versi tidak menentukannya.",
        replayStartTheReviewedSavedPlanOnBranch:
          "Mulai rencana tersimpan yang ditinjau pada {{branch}} dari {{head}}. Identitas komitmen dapat berubah; tuan rumah menyimpan cabang pemulihan.",
        replayTheCompletePlanIsTooLargeShorten:
          "Rencana lengkapnya terlalu besar. Persingkat pesannya sebelum disimpan.",
        replayTheLastActionMayOrMayNot:
          "Tindakan terakhir mungkin telah selesai atau belum",
        replayTheQualifiedReplayRuntimeIsUnavailableOn:
          "Runtime pemutaran ulang yang memenuhi syarat tidak tersedia di komputer ini.",
        replayTheRecoveryBranchIsKeptWhenThe:
          "Cabang pemulihan disimpan ketika penulisan ulang selesai.",
        replayTheRepositoryChangedOutsideThisRewrite:
          "Repositori berubah di luar penulisan ulang ini",
        replayTheSavedPlanIsUnavailableInspectThe:
          "Paket tersimpan tidak tersedia. Periksa status pemutaran ulang.",
        replayTheStoppedCommitIsUnavailableInspectThe:
          "Komit yang dihentikan tidak tersedia. Periksa status pemutaran ulang.",
        replayThisComputerDoesNotSupportSavedReplay:
          "Komputer ini tidak mendukung rencana pemutaran ulang yang disimpan.",
        replayThisRewriteWasInterrupted: "Penulisan ulang ini terhenti",
        replayThisSideDeletesTheFile: "Sisi ini menghapus file.",
        replayThisVersionIsUnavailable: "Versi ini tidak tersedia.",
        replayUpstreamBoundary: "Batas hulu",
        replayUseLabelVersion: "Gunakan versi {{label}}",
        replayStartAcknowledgement:
          "Saya memahami identitas komit atau pengeditan dapat diubah atau ditinggalkan.",
        replayStepsRemain: "{{count}} langkah tersisa",
        replayPlanSummary:
          "{{rewritten}} komit akan ditulis ulang, {{dropped}} dihapus, {{edited}} diedit.",
        operationConflictCount_zero: "{{operation}} · {{count}} konflik",
        operationConflictCount_one: "{{operation}} · {{count}} konflik",
        operationConflictCount_two: "{{operation}} · {{count}} konflik",
        operationConflictCount_few: "{{operation}} · {{count}} konflik",
        operationConflictCount_many: "{{operation}} · {{count}} konflik",
        operationConflictCount_other: "{{operation}} · {{count}} konflik",
        commitStagedFiles_one: "Komit {{count}} file yang dipentaskan",
        commitStagedFiles_other: "Komit {{count}} file yang dipentaskan",
        commitStagedFiles_zero: "Komit {{count}} file yang dipentaskan",
        commitStagedFiles_two: "Komit {{count}} file yang dipentaskan",
        commitStagedFiles_few: "Komit {{count}} file yang dipentaskan",
        commitStagedFiles_many: "Komit {{count}} file yang dipentaskan",
        showingChangedFiles_zero: "Menampilkan {{count}} file yang diubah",
        showingChangedFiles_one: "Menampilkan {{count}} file yang diubah",
        showingChangedFiles_two: "Menampilkan {{count}} file yang diubah",
        showingChangedFiles_few: "Menampilkan {{count}} file yang diubah",
        showingChangedFiles_many: "Menampilkan {{count}} file yang diubah",
        showingChangedFiles_other: "Menampilkan {{count}} file yang diubah",
        showingLoadedCommits_zero:
          "Menampilkan {{count}} komitmen. Pencarian hanya mencakup komitmen yang dimuat.",
        showingLoadedCommits_one:
          "Menampilkan {{count}} komit. Pencarian hanya mencakup komitmen yang dimuat.",
        showingLoadedCommits_two:
          "Menampilkan {{count}} komitmen. Pencarian hanya mencakup komitmen yang dimuat.",
        showingLoadedCommits_few:
          "Menampilkan {{count}} komitmen. Pencarian hanya mencakup komitmen yang dimuat.",
        showingLoadedCommits_many:
          "Menampilkan {{count}} komitmen. Pencarian hanya mencakup komitmen yang dimuat.",
        showingLoadedCommits_other:
          "Menampilkan {{count}} komitmen. Pencarian hanya mencakup komitmen yang dimuat.",
        replayRewriteCountCommits_zero: "Penulisan ulang {{count}} dilakukan",
        replayRewriteCountCommits_one: "Tulis ulang {{count}} komit",
        replayRewriteCountCommits_two: "Penulisan ulang {{count}} dilakukan",
        replayRewriteCountCommits_few: "Penulisan ulang {{count}} dilakukan",
        replayRewriteCountCommits_many: "Penulisan ulang {{count}} dilakukan",
        replayRewriteCountCommits_other: "Penulisan ulang {{count}} dilakukan",
        replayStepsRemain_zero: "{{count}} langkah tersisa",
        replayStepsRemain_one: "{{count}} langkah tersisa",
        replayStepsRemain_two: "{{count}} langkah tersisa",
        replayStepsRemain_few: "{{count}} langkah tersisa",
        replayStepsRemain_many: "{{count}} langkah tersisa",
        replayStepsRemain_other: "{{count}} langkah tersisa",
        replaySubjectUnavailable: "Subjek tidak tersedia",
        replaySavedOntoContext: "{{branch}} · {{head}} → ke {{onto}}",
        replaySavedCommitCount:
          "{{count}} berkomitmen pada rencana tersimpan ini",
        replayRecoveryStartingTip:
          "Cabang pemulihan menyimpan tip awal ketika penulisan ulang dimulai.",
        replayRecoveryBranchLabel: "Cabang pemulihan",
        replayCurrentCommit: "Komit saat ini: {{oid}} · {{subject}}",
        replaySavedCommitCount_one:
          "{{count}} berkomitmen pada rencana tersimpan ini",
        replaySavedCommitCount_other:
          "{{count}} berkomitmen pada rencana tersimpan ini",
        replaySavedCommitCount_zero:
          "{{count}} berkomitmen pada rencana tersimpan ini",
        replaySavedCommitCount_two:
          "{{count}} berkomitmen pada rencana tersimpan ini",
        replaySavedCommitCount_few:
          "{{count}} berkomitmen pada rencana tersimpan ini",
        replaySavedCommitCount_many:
          "{{count}} berkomitmen pada rencana tersimpan ini",
        stashReview: "Tinjau simpanan",
        stashFindLost: "Temukan simpanan yang hilang",
        stashBackToList: "‹ Simpanan",
        stashIndexComponent: "Dipentaskan di simpanan",
        stashWorkingComponent: "Bekerja di simpanan",
        stashUntrackedComponent: "Tidak terlacak di simpanan",
        stashComponentLabel: "Komponen simpanan",
        stashDateUnavailable: "Tanggal tidak tersedia",
        stashListedIndex: "Saat ini terdaftar sebagai simpanan {{index}}",
        stashNotListed: "Objek ini saat ini tidak terdaftar sebagai simpanan.",
        stashAmbiguousMembership:
          "Objek ini memiliki beberapa entri simpanan. Pilih entri daftar eksplisit untuk tindakan simpanan.",
        stashAbsentUntracked:
          "Simpanan ini tidak memiliki komponen file yang tidak terlacak.",
        stashComponentEmpty:
          "Tidak ada perubahan file pada komponen simpanan ini.",
        stashRecoverReference: "Pulihkan referensi simpanan",
        stashRecoveryConfirmation:
          "Simpan {{oid}} sebagai referensi simpanan. Ini tidak berlaku, memulihkan indeks, atau menghapus objek sumber.",
        stashRecoveryIntro:
          "Temukan objek simpanan yang disimpan dan pulihkan referensi. Pemulihan tidak menerapkan perubahannya.",
        stashScanAgain: "Pindai lagi",
        stashCandidatesOnPage: "{{count}} kandidat pemulihan di halaman ini",
        stashScanComplete: "Pemindaian selesai.",
        stashScanPartial:
          "Pemindaian ini bersifat parsial. Mungkin ada lebih banyak objek yang disimpan.",
        stashScanInspectedCount: "{{count}} objek diperiksa.",
        stashScanExpired:
          "Pemindaian pemulihan ini sudah habis masa berlakunya. Periksa pindaian baru sebelum memulihkan.",
        stashScanCandidateMissing:
          "Kandidat ini tidak ada dalam pemindaian pemulihan saat ini.",
        stashRecoveryUnsupported:
          "Komputer ini dapat memeriksa kandidat tetapi tidak mendukung pemulihan simpanan.",
        stashRecoveryEmpty:
          "Tidak ada objek simpanan yang dapat dipulihkan yang ditemukan dalam pemindaian ini.",
        stashRecoveryPartialEmpty:
          "Tidak ada kandidat di halaman parsial ini. Pemindaian belum selesai.",
        stashPagePrevious: "Halaman sebelumnya",
        stashPageNext: "Halaman selanjutnya",
        stashRecoveryStored:
          "Referensi simpanan telah dipulihkan. Indeks dan file kerja Anda tidak diubah.",
        stashRecoveryAlreadyListed:
          "Simpanan ini sudah terdaftar. Indeks dan file kerja Anda tidak diubah.",
        stashObjectUnavailable:
          "Objek simpanan ini tidak lagi tersedia. Segarkan daftar simpanan atau periksa pemindaian pemulihan baru.",
        stashInvalidTopology:
          "Objek ini bukan simpanan yang didukung. Pilih objek lain.",
        stashComponentUnavailable:
          "Simpanan ini tidak mengandung komponen itu.",
        stashScanStale:
          "Pemindaian pemulihan ini berubah atau kedaluwarsa. Periksa pindaian baru sebelum memulihkan.",
        stashCursorInvalid:
          "Kursor halaman ini tidak valid lagi. Mulai pemindaian baru.",
        stashCandidateIneligible:
          "Kandidat ini tidak memenuhi syarat dalam pemindaian saat ini. Periksa pindaian baru.",
        stashRecoveryUnknown:
          "Hasil pemulihannya tidak diketahui. Segarkan dan periksa keanggotaan simpanan sebelum mencoba lagi.",
        stashProjectionUnavailable:
          "Entri simpanan saat ini tidak dapat direpresentasikan dengan aman. Segarkan dan tinjau entri eksplisit sebelum melanjutkan.",
        stashCandidatesOnPage_zero:
          "{{count}} kandidat pemulihan di halaman ini",
        stashCandidatesOnPage_one:
          "{{count}} kandidat pemulihan di halaman ini",
        stashCandidatesOnPage_two:
          "{{count}} kandidat pemulihan di halaman ini",
        stashCandidatesOnPage_few:
          "{{count}} kandidat pemulihan di halaman ini",
        stashCandidatesOnPage_many:
          "{{count}} kandidat pemulihan di halaman ini",
        stashCandidatesOnPage_other:
          "{{count}} kandidat pemulihan di halaman ini",
        stashScanInspectedCount_zero: "{{count}} objek diperiksa.",
        stashScanInspectedCount_one: "{{count}} objek diperiksa.",
        stashScanInspectedCount_two: "{{count}} objek diperiksa.",
        stashScanInspectedCount_few: "{{count}} objek diperiksa.",
        stashScanInspectedCount_many: "{{count}} objek diperiksa.",
        stashScanInspectedCount_other: "{{count}} objek diperiksa.",
        refsObject: "Objek referensi: {{oid}} ({{type}})",
        refsCommit: "Berkomitmen: {{oid}}",
        refsNonCommit: "Referensi ini tidak mengidentifikasi penerapan.",
        refsSymbolic: "Referensi simbolis ke {{ref}}",
        refsUpstream: "Hulu: {{ref}}",
        refsUpstreamMissing: "Hulu hilang: {{ref}}",
        refsNoUpstream: "Tidak ada konfigurasi upstream.",
        refsUpstreamDivergence:
          "{{ahead}} di depan, {{behind}} di belakang hulu",
        refsBaseDivergence:
          "{{ahead}} di depan, {{behind}} di belakang base yang dipilih",
        refsNoCommonAncestor: "Tidak ada nenek moyang yang sama",
        refsProtected: "Dilindungi oleh kebijakan repositori",
        refsUnprotected: "Tidak dilindungi oleh kebijakan repositori",
        refsProtectionUnknown: "Perlindungan cabang tidak diketahui.",
        refsPageCount:
          "{{count}} referensi di halaman ini; {{total}} dalam pengamatan ini",
        refsComparedBase: "Dibandingkan dengan {{ref}} di {{oid}}",
        refsNoTagsOnPage: "Tidak ada tag di halaman referensi ini.",
        refsNoBranchesOnPage: "Tidak ada cabang di halaman referensi ini.",
        trackingInspectAgain:
          "Periksa detail referensi baru sebelum mencoba perubahan pelacakan ini lagi.",
        trackingRemove: "Hapus hulu",
        trackingSet: "Atur hulu",
        trackingConfigure: "Konfigurasikan hulu",
        trackingConfigureMenu: "Konfigurasikan hulu…",
        trackingEffect:
          "Ubah konfigurasi upstream cabang lokal ini. Ini tidak mengambil, mendorong, atau mengubah file yang berfungsi.",
        trackingUpstream: "Cabang hulu",
        trackingSelect: "Pilih upstream dari halaman ini",
        trackingNoEligible:
          "Tidak ada upstream yang memenuhi syarat di halaman ini.",
        trackingPaging:
          "Pilih dari halaman referensi saat ini. Paging mempertahankan upstream yang Anda pilih.",
        trackingStale:
          "Detail referensi diubah. Segarkan dan tinjau kembali perubahan pelacakan ini.",
        trackingLocalRequired:
          "Pilih cabang lokal untuk mengonfigurasi pelacakan.",
        trackingUpstreamRequired:
          "Pilih cabang upstream dari daftar referensi.",
        trackingInvalidUpstream:
          "Pilih cabang lokal atau jarak jauh dengan nilai commit yang berbeda.",
        trackingNoUpstream: "Cabang ini tidak memiliki hulu untuk dihapus.",
        refsInvalidQuery:
          "Masukkan HEAD atau nama referensi lengkap yang valid.",
        refsBaseLabel: "Basis perbandingan",
        reflogRefLabel: "Referensi reflog",
        refsCompare: "Bandingkan referensi",
        reflogRead: "Baca reflog",
        reflogContext: "Reflog untuk {{ref}} di {{oid}}",
        refsUnavailable: "Tidak tersedia",
        reflogObservedCount: "{{count}} entri reflog diamati",
        reflogBounded:
          "Pengamatan reflog ini terbatas. Entri lama mungkin ada.",
        reflogNoEntriesPage: "Tidak ada entri pada halaman reflog ini.",
        refsPageCount_zero:
          "{{count}} referensi di halaman ini; {{total}} dalam pengamatan ini",
        refsPageCount_one:
          "{{count}} referensi di halaman ini; {{total}} dalam pengamatan ini",
        refsPageCount_two:
          "{{count}} referensi di halaman ini; {{total}} dalam pengamatan ini",
        refsPageCount_few:
          "{{count}} referensi di halaman ini; {{total}} dalam pengamatan ini",
        refsPageCount_many:
          "{{count}} referensi di halaman ini; {{total}} dalam pengamatan ini",
        refsPageCount_other:
          "{{count}} referensi di halaman ini; {{total}} dalam pengamatan ini",
        reflogObservedCount_zero: "{{count}} entri reflog diamati",
        reflogObservedCount_one: "{{count}} entri reflog diamati",
        reflogObservedCount_two: "{{count}} entri reflog diamati",
        reflogObservedCount_few: "{{count}} entri reflog diamati",
        reflogObservedCount_many: "{{count}} entri reflog diamati",
        reflogObservedCount_other: "{{count}} entri reflog diamati",
        refsNameUnsupported:
          "Tindakan berbasis nama tidak tersedia untuk nama referensi ini.",
        worktreesManagedOnly:
          "Hanya pohon kerja tertaut terdaftar yang mendukung perubahan kunci di sini.",
        worktreesInspectionRequired:
          "Pohon kerja ini perlu diperiksa sebelum kuncinya dapat diubah.",
        worktreesStale:
          "Detail pohon kerja berubah. Segarkan dan tinjau perubahan kunci ini lagi.",
        worktreesInspectAgain:
          "Periksa detail pohon kerja baru sebelum mencoba perubahan kunci ini lagi.",
        worktreesLockUnsupported:
          "Komputer ini tidak mendukung perubahan kunci worktree.",
        worktreesUnlockEffect:
          "Hapus kunci Git dari {{name}}. Hal ini memungkinkan pemangkasan atau pemindahan di kemudian hari; itu tidak menghapus pohon kerja atau mengubah file-filenya.",
        worktreesLockEffect:
          "Lindungi {{name}} dari Git pemangkasan atau pemindahan. Ini tidak mengubah cabang, indeks, atau file kerjanya.",
        worktreesUnlock: "Buka kunci pohon kerja",
        worktreesLock: "Kunci pohon kerja",
        worktreesUnlockMenu: "Buka kunci pohon kerja?",
        worktreesLockMenu: "Kunci pohon kerja?",
        worktreesDirtyUnknown: "Status kerja tidak tersedia",
        worktreesDirty: "Perubahan yang tidak dikomit",
        worktreesClean: "Pohon yang berfungsi bersih",
        worktreesDetached: "KEPALA terpisah",
        worktreesMain: "Pembayaran utama",
        worktreesLinked: "Pohon kerja tertaut",
        worktreesLocked: "Terkunci",
        worktreesUnlocked: "Tidak terkunci",
        worktreesMissing: "Pohon kerja terdaftar ini hilang dari disk.",
        worktreesPrunable:
          "Git melaporkan pohon kerja ini dapat dipangkas. Periksa melalui manajemen ruang kerja.",
        worktreesScope:
          "Hanya ruang kerja terdaftar yang diterima oleh komputer ini yang ditampilkan.",
        worktreesOmitted:
          "Pohon kerja Git lainnya dihilangkan. Daftarkan mereka melalui alur kerja proyek yang ada sebelum menggunakannya di sini.",
        worktreesEmpty: "Tidak ada pohon kerja terdaftar di halaman ini.",
        worktreesPageCount:
          "{{count}} ruang kerja di halaman ini; {{total}} diakui dalam pengamatan ini",
        worktreesInvalidMetadata:
          "Metadata pendaftaran Worktree tidak tersedia atau tidak konsisten. Periksa melalui manajemen ruang kerja.",
        worktreesPageCount_zero:
          "{{count}} ruang kerja di halaman ini; {{total}} diakui dalam pengamatan ini",
        worktreesPageCount_one:
          "{{count}} ruang kerja di halaman ini; {{total}} diakui dalam pengamatan ini",
        worktreesPageCount_two:
          "{{count}} ruang kerja di halaman ini; {{total}} diakui dalam pengamatan ini",
        worktreesPageCount_few:
          "{{count}} ruang kerja di halaman ini; {{total}} diakui dalam pengamatan ini",
        worktreesPageCount_many:
          "{{count}} ruang kerja di halaman ini; {{total}} diakui dalam pengamatan ini",
        worktreesPageCount_other:
          "{{count}} ruang kerja di halaman ini; {{total}} diakui dalam pengamatan ini",
        worktreesAmbiguous:
          "Pohon kerja ini memiliki banyak registrasi. Periksa registrasinya sebelum mengganti kunci.",
        worktreesCommitUnavailable: "Komit tidak tersedia",
        submodules: "Submodul",
        submodulesScope:
          "Submodul direkam oleh repositori induk ini. Pembayaran lokal menggunakan objek yang sudah tersedia di komputer ini.",
        submodulesEmpty:
          "Tidak ada submodul yang direkam oleh orang tua di halaman ini.",
        submodulesPageCount:
          "{{count}} submodul di halaman ini; {{total}} tercatat dalam pengamatan ini",
        submoduleNotInitialized: "Tidak diinisialisasi",
        submoduleCheckoutUnavailable: "Pembayaran tidak tersedia",
        submoduleDefinitionUnavailable: "Definisi submodul tidak tersedia",
        submoduleCurrentCommit: "Komit saat ini: {{oid}}",
        submoduleRecordedCommit: "Komitmen yang direkam orang tua: {{oid}}",
        submoduleIndexCommit: "Indeks penerapan gitlink: {{oid}}",
        submoduleIndexConflict:
          "Indeks induk memiliki tahapan yang belum terselesaikan untuk submodul ini.",
        submoduleConfiguredBranch: "Cabang yang dikonfigurasi: {{ref}}",
        submoduleReviewRecorded: "Tinjau komitmen yang direkam",
        submoduleReviewIndex: "Tinjau penerapan indeks",
        submoduleReviewRecordedPath: "Tinjau rekaman komitmen untuk {{path}}",
        submoduleReviewIndexPath: "Tinjau penerapan indeks untuk {{path}}",
        submoduleCheckoutRecorded: "Lihat rekaman komit",
        submoduleCheckoutIndex: "Lihat penerapan indeks",
        submoduleCheckoutEffect:
          "Lihat {{path}} di {{oid}}. Ini mengubah file kerja submodul dan melepaskan HEAD-nya. HEAD dan indeks repositori induk dipertahankan. Hanya objek lokal yang digunakan.",
        submoduleResolveIndex:
          "Selesaikan konflik indeks induk sebelum memeriksa submodul ini.",
        submoduleInitializationUnavailable:
          "Submodul ini tidak diinisialisasi. Pembayaran lokal tidak dapat menginisialisasinya.",
        submoduleCheckoutDenied:
          "Pembayaran submodul ini tidak tersedia untuk proyek ini.",
        submodulePreserveChanges:
          "Pertahankan perubahan submodul yang belum dikomit sebelum memeriksa komit.",
        submoduleCurrentUnavailable: "Komit submodul saat ini tidak tersedia.",
        submoduleNoTarget:
          "Pengamatan ini tidak memiliki komitmen yang memenuhi syarat untuk target tersebut.",
        submoduleStale:
          "Detail submodul berubah. Segarkan dan tinjau pembayaran ini lagi.",
        submoduleInspectAgain:
          "Periksa detail submodul baru sebelum mencoba checkout ini lagi.",
        submoduleUnknown:
          "Hasil checkout tidak diketahui. Periksa submodul sebelum mencoba lagi.",
        submoduleUnsupported:
          "Komputer ini tidak mendukung checkout submodul lokal.",
        submoduleDirty:
          "Pertahankan perubahan submodul yang belum dikomit dan selesaikan konflik indeks sebelum memeriksa penerapan.",
        submoduleTargetUnavailable:
          "Komit yang dipilih tidak tersedia secara lokal di submodul ini.",
        submoduleRecursionUnavailable:
          "Pembayaran submodul rekursif tidak tersedia di sini.",
        submoduleMetadataDenied:
          "Metadata submodul tidak tersedia dengan akses proyek ini saat ini.",
        submoduleInvalidObservation:
          "Detail submodul tidak konsisten. Segarkan sebelum meninjau pembayaran.",
        submoduleInvalidConfig:
          "Konfigurasi submodul tidak dapat dibaca dengan aman. Periksa sebelum melanjutkan.",
        submodulesPageCount_zero:
          "{{count}} submodul di halaman ini; {{total}} tercatat dalam pengamatan ini",
        submodulesPageCount_one:
          "submodul {{count}} di halaman ini; {{total}} tercatat dalam pengamatan ini",
        submodulesPageCount_two:
          "{{count}} submodul di halaman ini; {{total}} tercatat dalam pengamatan ini",
        submodulesPageCount_few:
          "{{count}} submodul di halaman ini; {{total}} tercatat dalam pengamatan ini",
        submodulesPageCount_many:
          "{{count}} submodul di halaman ini; {{total}} tercatat dalam pengamatan ini",
        submodulesPageCount_other:
          "{{count}} submodul di halaman ini; {{total}} tercatat dalam pengamatan ini",
        lfsFileDetails: "Detail berkas LFS",
        lfsClose: "Tutup",
        lfsScope:
          "Jaringan tidak dihubungi. Ketersediaan alat LFS belum diperiksa.",
        lfsOrdinary: "Konten biasa",
        lfsPointerLike: "Konten seperti penunjuk tanpa atribut indeks LFS",
        lfsPointerContent: "Konten penunjuk LFS",
        lfsHydrated: "Konten diverifikasi berdasarkan objek indeks LFS",
        lfsModified: "Konten berbeda dari objek indeks LFS",
        lfsMissing: "Konten kerja LFS tidak ada",
        lfsUnverified: "Identitas konten LFS belum diverifikasi",
        lfsAttributes: "Atribut filter repositori-lokal yang dilaporkan",
        lfsAttribute: "penyaring LFS",
        lfsAttributeSet: "Kumpulan atribut",
        lfsAttributeUnset: "Atribut tidak disetel",
        lfsAttributeUnspecified: "Atribut tidak ditentukan",
        lfsAttributeOther: "penyaring lainnya",
        lfsIndex: "Cuplikan indeks",
        lfsWorking: "File kerja",
        lfsEmpty: "Konten kosong",
        lfsNotPointer: "Bukan penunjuk LFS",
        lfsIncomplete: "Penunjuk tidak lengkap",
        lfsOversized: "Penunjuk melebihi batas baca",
        lfsEncoding: "Pengodean penunjuk tidak didukung",
        lfsSyntax: "Sintaks penunjuk tidak valid",
        lfsVersion: "Versi penunjuk tidak didukung",
        lfsHash: "Hash objek penunjuk tidak valid",
        lfsSize: "Ukuran konten penunjuk tidak valid",
        lfsExtension: "Ekstensi penunjuk tidak didukung",
        lfsObject: "Objek LFS SHA-256: {{oid}}",
        lfsExpectedSize: "Ukuran konten yang diharapkan: {{bytes}} byte",
        lfsCanonical: "Penunjuk kanonik",
        lfsNoncanonical: "Penunjuk nonkanonik",
        lfsExtensionObject: "Ekstensi penunjuk {{name}}: {{oid}}",
        lfsIndexAbsent: "Tidak ada entri indeks",
        lfsIndexConflicted: "Entri indeks tidak digabungkan",
        lfsIndexObject: "Objek indeks: {{oid}}",
        lfsMode: "modus Git: {{mode}}",
        lfsBytes: "{{bytes}} byte",
        lfsNonregular: "Bukan file biasa",
        lfsWorkingAbsent: "File kerja tidak ada",
        lfsCompleteHash: "Konten lengkap SHA-256: {{hash}}",
        lfsBoundedHash:
          "Hashing dibatasi. Identitas konten lengkap belum diverifikasi.",
        settings: "Pengaturan repositori",
        settingsAuthorName: "Komit nama penulis",
        settingsAuthorEmail: "Komit email penulis",
        settingsAutoCrlf: "Konversi akhir baris",
        settingsSafeCrlf: "Keamanan akhir jalur",
        settingsDefaultBranch: "Cabang default untuk repositori baru",
        settingsInspectAgain:
          "Periksa pengaturan repositori baru sebelum perubahan lainnya.",
        settingsStale:
          "Pengaturan repositori berubah. Segarkan dan tinjau perubahan ini lagi.",
        settingsExpired:
          "Pengamatan pengaturan ini telah kedaluwarsa. Segarkan sebelum meninjau perubahan.",
        settingsUnavailable:
          "Nilai lokal repositori ini bersifat ambigu atau tidak valid dan tidak dapat diubah di sini.",
        settingsWorktreeUnavailable:
          "Pengaturan Worktree tidak dapat diamati dengan aman. Pengeditan tidak tersedia.",
        settingsInvalid:
          "Masukkan nilai yang valid untuk pengaturan ini, atau hapus nilai lokal repositori secara eksplisit.",
        settingsUnchanged:
          "Pilih nilai yang berbeda atau hapus pengaturan repositori-lokal.",
        settingsUnsupported:
          "Komputer ini tidak mendukung perubahan pengaturan repositori-lokal.",
        settingsRemove: "Hapus nilai repositori-lokal",
        settingsSave: "Simpan nilai repositori-lokal",
        settingsRemoveEffect:
          "Hapus {{key}} dari konfigurasi lokal repositori ini. Penggantian worktree dan konfigurasi global tetap tidak berubah; file dan indeks yang berfungsi dipertahankan.",
        settingsSaveEffect:
          "Setel {{key}} ke {{value}} dalam konfigurasi lokal repositori ini. Penggantian worktree dan konfigurasi global tetap tidak berubah; file dan indeks yang berfungsi dipertahankan.",
        settingsConfiguration: "Konfigurasi repositori-lokal",
        settingsEditor: "Edit pengaturan repositori-lokal",
        settingsReview: "Tinjau perubahan pengaturan",
        settingsEditScope:
          "Hanya konfigurasi lokal repositori ini yang akan berubah. Penggantian worktree, file yang disertakan, dan konfigurasi global dipertahankan.",
        settingsLocalValue: "Nilai repositori-lokal",
        settingsChoose: "Pilih nilai pengaturan",
        settingsRemoveScope:
          "Menghapus nilai lokal ini dapat mengekspos nilai lain yang dikonfigurasi. Nilai-nilai global dan nilai-nilai yang disertakan belum diperiksa.",
        settingsUnset: "Tidak diatur dalam file ini",
        settingsDuplicate: "Tidak tersedia: beberapa nilai",
        settingsInvalidValue: "Tidak tersedia: nilai tidak valid",
        settingsWorktreeValue: "Nilai pohon kerja",
        settingsEdit: "Edit nilai repositori-lokal",
        settingsWorktreeDisabled: "Konfigurasi Worktree dinonaktifkan.",
        settingsWorktreeOverride:
          "Nilai Worktree dapat menggantikan nilai lokal repositori. Mereka tidak diedit di sini.",
        settingsObservedScope:
          "Ini adalah nilai dalam repositori dan file konfigurasi pohon kerja yang berlaku, bukan pengaturan global yang efektif.",
        settingsIncludes:
          "File konfigurasi yang disertakan terdeteksi tetapi nilainya tidak terbaca.",
        settingsPending: "Operasi repositori sedang berlangsung.",
        settingsDenied:
          "Setelan repositori tidak tersedia dengan akses proyek ini saat ini.",
        settingsUnknown:
          "Hasil perubahan pengaturan tidak diketahui. Periksa pengaturan repositori baru sebelum perubahan lainnya.",
      },
      label: "GitHub",
      subtitle: "Perubahan, riwayat, cabang, pohon kerja, dan permintaan tarik",
      section: "GitHub tampilan",
      notGit:
        "Kontrol GitHub memerlukan repositori Git. File tetap tersedia di Explorer.",
      history: "Sejarah",
      branches: "Cabang",
      worktrees: "Pohon kerja",
      pullRequest: "Tarik permintaan",
      pullRequest_mr: "Permintaan penggabungan",
      changes: "Perubahan",
      currentWorktree: "Pohon kerja saat ini",
      switchWorktree: "Beralih pohon kerja: {{name}}",
      openChanges: "Buka Perubahan di Explorer",
      changesNeedUpdate:
        "Perbarui Amble di komputer ini untuk meninjau dan menampilkan file di sini. Perubahan tetap tersedia di Explorer.",
      repositoryName: "Gudang",
      currentBranch: "Cabang saat ini",
      upToDate: "Terkini dengan {{upstream}}",
      selectCommit: "Pilih komit",
      selectCommitHint:
        "Pilih penerapan dari riwayat untuk meninjau perubahannya.",
      loading: "Memuat repositori…",
      retry: "Coba Lagi",
      refresh: "Muat ulang",
      gitActions: "Git tindakan",
      help: {
        action: "Membantu",
        title: "Git bantuan",
        back: "Kembali ke repositori",
        allTopics: "Semua topik",
        search: "Cari bantuan Git",
        noResults:
          "Tidak ada topik yang cocok. Coba perintah Git atau frasa yang lebih pendek.",
        language:
          "Git panduan saat ini dalam bahasa Inggris. Contoh menjelaskan perintah terminal; mereka tidak menjalankannya.",
        inAmble: "Dalam Amble",
        howTo: "Bagaimana cara menggunakannya",
        examples: "Contoh terminal",
        exampleHint:
          "Ganti contoh jalur, cabang, dan nama komit. Baca langkah-langkahnya sebelum menggunakan perintah.",
        caution: "Sebelum Anda melanjutkan",
        manual: "Buka panduan Git.",
        related: "Topik terkait",
        loading: "Memuat bantuan Git…",
      },
      offline:
        "Komputer terputus. Menampilkan data repositori terakhir yang diketahui.",
      statusError:
        "Tidak dapat memuat status repositori. Gunakan Refresh untuk mencoba lagi.",
      detachedHead: "KEPALA terpisah",
      uncommitted: "Perubahan yang tidak dikomit",
      syncStatus: "{{ahead}} di depan · {{behind}} di belakang {{upstream}}",
      current: "Saat ini",
      historyTitle: "Komit sejarah",
      searchHistory: "Pencarian dilakukan berdasarkan pesan, penulis atau SHA",
      searchCommits: "Pencarian dilakukan",
      clearSearch: "Hapus pencarian",
      recent: "Sejarah terkini",
      ahead: "Di depan pangkalan",
      onBase: "Di pangkalan",
      onBaseBranch: "Pada {{branch}}",
      openCommit: "Buka komit",
      changedFiles: "{{count}} mengubah file",
      unpushed: "Tidak didorong",
      local: "Lokal",
      remote: "Terpencil",
      branchSync: "{{ahead}} di depan · {{behind}} di belakang jarak jauh",
      noCommits: "Tidak ada komitmen yang cocok dengan tampilan ini.",
      historyLimit: "Komit sebelum basis dan 10 komitmen basis terbaru.",
      historyUnsupported: "Perbarui komputer untuk melihat riwayat penerapan.",
      historyError: "Tidak dapat memuat riwayat penerapan.",
      switchBranch: "Beralih cabang",
      searchBranches: "Cari cabang lokal dan terpencil",
      searchBranchesShort: "Cari cabang",
      noBranches: "Tidak ada cabang yang cocok.",
      branchesError: "Tidak dapat memuat cabang.",
      branchLimit: "Hingga 200 pertandingan. Cari untuk menemukan cabang lain.",
      archivesShow: "Ruang kerja yang diarsipkan",
      archivesBack: "Ruang kerja aktif",
      archivesRecovery:
        "Buka ruang kerja yang diarsipkan untuk meninjau pemulihan. Pemulihan adalah tindakan eksplisit yang terpisah; perubahan yang dihapus dan belum dikomit tidak dapat dipulihkan.",
      archivesEmpty: "Tidak ada ruang kerja yang diarsipkan di halaman ini.",
      archivesOpen: "Tinjau pemulihan",
      archivesOpenNamed: "Tinjau pemulihan untuk {{name}}",
      archivesPrevious: "Halaman sebelumnya",
      archivesNext: "Halaman selanjutnya",
      archivesArchive: "Ruang kerja arsip…",
      archivesArchiveNamed: "Arsip {{name}}",
      archivesArchiveUnavailable:
        "Pengarsipan tidak tersedia hingga pohon kerja tertaut yang ada, terkelola, dan tidak terkunci ditinjau.",
      worktreesTitle: "Amble pohon kerja",
      worktreesScope:
        "Ruang kerja untuk proyek ini terdaftar di Amble di komputer ini.",
      worktree: "pohon kerja",
      localCheckout: "Ruang kerja lokal",
      newWorkspace: "Baru",
      open: "Buka",
    },
  },
  toolCallDetails: {
    error: "Galat",
    empty: "Tidak ada rincian tambahan yang tersedia",
    input: "Input",
    output: "Output",
    subAgentActivity: "Kegiatan sub-agen",
  },
  turnSummary: {
    details: "Lihat detail belokan",
    sentBy: "Dikirim oleh {{name}}",
    showMore: "Tampilkan lebih banyak",
    showLess: "Tampilkan lebih sedikit",
  },
  toolCallGroup: {
    thought: "Pikiran",
    editedFiles: {
      one: "file {{count}} yang diedit",
      other: "file {{count}} yang diedit",
    },
    commands: {
      one: "menjalankan perintah {{count}}",
      other: "menjalankan perintah {{count}}",
    },
    readFiles: {
      one: "membaca {{count}} berkas",
      other: "membaca {{count}} file",
    },
    searches: {
      one: "mencari {{count}} kali",
      other: "mencari {{count}} kali",
    },
    otherTools: {
      one: "menggunakan {{count}} alat lainnya",
      other: "menggunakan {{count}} alat lainnya",
    },
    paseoCalls: {
      one: "disebut Amble {{count}} waktu",
      other: "dipanggil Amble {{count}} kali",
    },
    and: "Dan",
  },
  renameModal: {
    rename: "Ganti Nama",
    saving: "Penghematan...",
  },
  sidebarCallout: {
    dismiss: "Tutup",
    olderRelayDevice: {
      title: "Perangkat memerlukan pembaruan",
      description:
        "Perangkat dengan Amble yang lebih lama mencoba menyambung melalui relai. Perbarui Amble pada perangkat itu.",
    },
  },
  contextWindow: {
    noData: "Tidak ada data konteks",
    accessibilityNoData: "Jendela konteks: Tidak ada data konteks",
    title: "Jendela konteks",
    used: "{{percentage}}% digunakan",
    tokens: "{{used}} / {{max}} token",
    sessionCost: "Biaya sesi {{cost}}",
    accessibility: "Jendela konteks {{percentage}}% digunakan",
  },
  review: {
    feedback: {
      send: "Kirim masukan ({{count}})",
      sending: "Mengirim masukan ({{count}})",
      chooseAgent: "Pilih agen",
      sent: "Masukan dikirim ke {{recipient}}",
      "no-agents": "Buka tab agen di ruang kerja ini untuk mengirim masukan.",
      disconnected: "Hubungkan ke host untuk mengirim masukan.",
      "no-context":
        "Komentar yang disimpan tidak lagi cocok dengan perbedaan ini.",
      failed: "Gagal mengirim masukan. Coba lagi.",
      prompt: "Harap atasi tinjauan kode ini.",
    },
    comment: {
      add: "Tambahkan komentar ulasan",
      edit: "Edit komentar ulasan",
      delete: "Hapus komentar ulasan",
      label: "Tinjau komentar",
      placeholder: "Tinggalkan komentar",
      cancel: "Batalkan",
      cancelAccessibility: "Batalkan komentar ulasan",
      save: "Komentar",
      saveAccessibility: "Simpan komentar ulasan",
    },
  },
  providerUsage: {
    checkUsage: "Periksa penggunaan",
    checkUsageHint: "Berlaku untuk {{host}} di setiap perangkat",
    off: "Penggunaan dinonaktifkan pada {{host}}.",
    turnOn: "Nyalakan",
    options: "Pengaturan",
    host: "Tuan rumah",
    refreshFailed: "Tidak dapat menyegarkan penggunaan",
    notFetched:
      "Belum diperiksa. {{source}} penggunaan diperbarui hanya ketika Anda menyegarkannya.",
    noHosts: "Tidak ada host yang terhubung",
    agentError: "Tidak dapat memuat penggunaan: {{reason}}",
    pin: "Sematkan",
    unpin: "Lepas Sematan",
    displayAs: "Persentase",
    displayUsed: "Digunakan",
    displayRemaining: "Tersisa",
    showInSidebar: "Ringkasan di sidebar",
    showInSidebarHint: "Jendela yang disematkan ditampilkan di footer sidebar",
    runToRefresh: "Jalankan {{command}} untuk menyegarkannya.",
    signInAgain: "Masuk lagi.",
    loginRejected: "Login ditolak (HTTP {{status}}). {{remedy}}",
    loginExpired: "Masa berlaku login telah habis {{relativeTime}}. {{remedy}}",
    title: "Rencanakan penggunaan",
    refresh: "Muat ulang",
    reorderCard: "Susun ulang {{source}}",
    sources: "Sumber",
    sourcesCount: "{{shown}} dari {{total}}",
    providerInactive: "Penyedia tidak aktif",
    allSourcesHidden: "Tidak ada sumber penggunaan yang ditampilkan",
    chooseSources: "Pilih sumber",
    refreshAll: "Segarkan semuanya",
    refreshing: "Menyegarkan...",
    loading: "Memuat penggunaan...",
    empty: "Tidak ada data penggunaan",
    errorTitle: "Tidak dapat memuat penggunaan",
    hostUnavailable: "Hubungkan ke {{host}} untuk melihat penggunaan",
    hostUpgradeRequired: "Perbarui {{host}} untuk melihat penggunaan",
    clientUnavailable: "Koneksi host belum siap",
    retry: "Coba lagi",
    tooltipLoading: "Memuat penggunaan paket...",
    status: {
      error: "Galat",
      unavailable: "Tidak tersedia",
    },
    values: {
      used: "{{percentage}} digunakan",
      remaining: "{{amount}} kiri",
    },
    labels: {
      session: "Sesi",
      weekly: "Mingguan",
      monthly: "Bulanan",
      codeReview: "Tinjauan kode",
      credits: "Kredit",
      monthlyCredits: "Kredit bulanan",
    },
    duration: {
      days: "{{value}}d",
      hours: "{{value}}h",
      minutes: "{{value}}m",
      pair: "{{first}} {{second}}",
    },
    timing: {
      lastUpdated: "Terakhir diperbarui {{relativeTime}}",
      noSuccessfulUpdate: "Tidak ada pembaruan yang berhasil",
      resetTimePassed: "Waktu reset telah berlalu",
      resettingNow: "mengatur ulang sekarang",
      resetsIn: "direset di {{duration}}",
      retryingIn: "Mencoba lagi di {{duration}}",
      resetsAtWeekday: "{{weekday}} {{time}}",
      resetsAtDate: "{{date}}, {{time}}",
      limitReached: "Batas tercapai",
      mayHaveRunOut: "Mungkin sudah habis",
      runsOutAt: "habis {{time}}",
      justNow: "baru saja",
      daysAgo: "{{value}}hari yang lalu",
      hoursAgo: "{{value}}jam yang lalu",
      minutesAgo: "{{value}}m yang lalu",
      updated: "Diperbarui {{relativeTime}}",
      runsOutNow: "habis sekarang",
      runsOutIn: "habis di {{duration}}",
    },
    account: {
      weeklyRemaining: "{{percent}}% sisa mingguan",
      monthlyRemaining: "{{percent}}% sisa bulanan",
      usageFailed: "Penggunaan gagal",
      weeklyUnavailable: "Penggunaan mingguan tidak tersedia",
      drawerLabel: "{{account}}, {{summary}}",
    },
  },
  settings: {
    title: "Pengaturan",
    loading: "Memuat setelan...",
    groups: {
      app: "Perangkat ini",
      host: "Tuan rumah",
      thisDevice: "Perangkat ini",
      computer: "Komputer",
      interface: "Antarmuka",
      behavior: "Perilaku",
      notifications: "Pemberitahuan",
      access: "Mengakses",
      extensions: "Ekstensi",
      support: "Dukungan",
    },
    hostPicker: {
      switchHost: "Ganti tuan rumah",
      local: "Lokal",
    },
    backToWorkspace: "Kembali",
    addHost: "Tambahkan tuan rumah",
    enableBuiltInDaemon: "Aktifkan daemon bawaan",
    projects: "Proyek",
    projectList: {
      hostLoadFailed:
        "Tidak dapat memuat proyek dari host {{hostName}}: {{message}}",
      editProject: "Sunting {{projectName}}",
    },
    groupInfo: "Tentang {{title}}",
    sections: {
      general: "Umum",
      hosts: "Tuan rumah",
      chat: "Obrolan",
      chatAndPanes: "Obrolan & panel",
      appearance: "Tampilan",
      sidebar: "Bilah samping",
      editor: "Editor",
      files: "File",
      terminal: "Terminal",
      browser: "Peramban",
      shortcuts: "Perintah Cepat",
      integrations: "Integrasi",
      notifications: "Pemberitahuan",
      permissions: "Izin",
      diagnostics: "Diagnostik",
      about: "Tentang",
      marketplace: "Pasar",
      account: "Akun",
      billing: "Penagihan",
      watch: "jam apel",
      pairDevice: "Pasangkan perangkat",
      layout: "Tata Letak",
      voice: "Suara",
      validate: "Mengesahkan",
    },
    clientHosts: {
      title: "Host yang disimpan",
      info: "Host yang terhubung dengan perangkat ini. Nama, ikon, lencana, dan rute di sini hanya memengaruhi perangkat ini.",
      backToHosts: "Kembali ke tuan rumah",
      routesTitle: "Bagaimana perangkat ini terhubung",
      routesInfo:
        "Rute tersimpan yang digunakan perangkat ini untuk menjangkau host ini. Amble memilih rute tercepat yang tersedia.",
      addRoute: "Tambahkan rute",
      activeRoute: "Aktif",
    },
    layout: {
      openInSidePane: {
        title: "Lokasi terbuka",
        destinations: {
          main: "Panel utama",
          side: "Di sisi",
          explorer: "Bilah samping penjelajah",
        },
        sources: {
          explorerFiles: {
            label: "Mengklik file di sidebar Explorer",
            description:
              "Buka file yang dipilih di sidebar Explorer di samping pekerjaan Anda",
          },
          diffs: {
            label: "Mengklik perubahan di sidebar Explorer atau obrolan",
            description:
              "Buka perbedaan dari percakapan Explorer dan agen di samping pekerjaan Anda",
          },
          chatFiles: {
            label: "Mengklik file di obrolan agen",
            description:
              "Buka tautan file dan file panggilan alat di samping percakapan",
          },
          diffFiles: {
            label: "Mengklik file dalam diff",
            description:
              "File sumber terbuka dipilih dari perbedaan di sampingnya",
          },
          subagents: {
            label: "Mengklik subagen di obrolan agen",
            description: "Buka subagen di samping agen induknya",
          },
          pullRequests: {
            label: "Mengklik permintaan tarik di sidebar Explorer",
            description:
              "Buka detail permintaan penarikan di samping Perubahan",
          },
          serviceUrls: {
            label: "Mengklik layanan skrip URL",
          },
        },
      },
    },
    editor: {
      title: "Editor",
      vimKeybindings: "Ikatan kunci Vim",
      vimHint: "Berlaku untuk file sumber di web dan desktop.",
    },
    files: {
      title: "File",
      askEveryTime: "Tanyakan setiap saat",
      askAgain: "Tanyakan lagi",
      askAgainFor: "Tanyakan lagi untuk {{label}}",
      unavailable: "Tidak pada host yang terhubung",
      empty: "Panel file muncul di sini ketika plugin menambahkannya",
    },
    notifications: {
      title: "Pemberitahuan",
      enabled: {
        label: "Aktifkan notifikasi",
        description:
          "Terima notifikasi dari agen, terminal, dan plugin di perangkat ini",
        pausedDescription:
          "Semua notifikasi, termasuk plugin, dijeda di perangkat ini",
      },
      events: {
        title: "Acara",
        agentPermission: {
          label: "Agen memerlukan izin",
          description: "Persetujuan, rencana, dan pertanyaan",
        },
        agentError: {
          label: "Agen melakukan kesalahan",
          description: "Ketika agen berhenti karena kesalahan",
        },
        agentFinished: {
          label: "Agen selesai",
          description: "Saat agen menyelesaikan giliran",
        },
        terminalNeedsInput: {
          label: "Terminal membutuhkan masukan",
          description: "Ketika perintah terminal sedang menunggu input",
        },
        terminalFinished: {
          label: "Terminal selesai",
          description: "Ketika perintah terminal selesai",
        },
      },
      plugins: {
        title: "Plugin",
        enabled: {
          label: "Pemberitahuan plugin",
          description:
            "Izinkan plugin yang terpasang untuk mengirim pemberitahuan",
        },
        empty:
          "Plugin yang terpasang muncul di sini sehingga Anda dapat menonaktifkannya satu per satu",
      },
      legacyHostTitle: "Perbarui host untuk preferensi push",
      legacyHostHint:
        "Perbarui host yang terhubung untuk menyinkronkan preferensi pemberitahuan push khusus dari perangkat ini",
      desktop: {
        title: "Sistem",
      },
      permission: "Izin pemberitahuan",
      refreshAccessibility: "Segarkan izin pemberitahuan",
      playSound: "Putar suara",
      playSoundHint: "Memutar suara saat notifikasi desktop tiba",
      test: "Pemberitahuan pengujian",
      testHint: "Kirim pemberitahuan menggunakan pengaturan ini",
      permissionRequired: "Izinkan akses notifikasi sebelum pengujian",
      send: "Kirim",
      sending: "Mengirim...",
      sentTitle: "Pemberitahuan pengujian terkirim",
      sentDescription: "Amble menyerahkan notifikasi ke sistem operasi.",
      sendFailedTitle: "Tidak dapat mengirim pemberitahuan pengujian",
      scopeHint:
        "Pilih apa yang mengganggu Anda di perangkat ini. Perangkat Anda yang lain menyimpan pengaturannya sendiri.",
      info: "Peringatan percakapan tetap senyap saat terlihat dan terfokus. Izin pemberitahuan sistem masih berlaku.",
      permissionsLink: "Buka Izin",
      mode: {
        title: "Beritahu saya tentang",
        mine: {
          label: "Hanya petunjukku saja",
          description:
            "Hanya perintah yang dikirim dari perangkat ini yang memberi tahu Anda, termasuk perintah dalam antrean. Pilih acara mana di bawah ini.",
        },
        all: {
          label: "Semua aktivitas",
          description:
            "Semua perintah mengingatkan Anda, ditambah terminal yang memerlukan perhatian dan aplikasi yang gagal untuk memulai. Pilih acara mana di bawah ini.",
        },
        off: {
          label: "Mati",
          description:
            "Menonaktifkan peringatan aktivitas di perangkat ini. Pembaruan, kesalahan, dan permintaan izin tetap terlihat di Amble.",
        },
      },
      sound: {
        title: "Suara & tes",
      },
      delivery: {
        title: "Status pengiriman",
        disconnected:
          "Hubungkan kembali komputer ini untuk menerapkan perubahan notifikasi.",
        oldHost:
          "Perbarui host Amble komputer ini untuk menggunakan pengaturan notifikasi.",
      },
      digest: {
        title: "Selesaikan ringkasan",
        scopeHint:
          "Pekerjaan rutin yang telah selesai dikelompokkan pada perangkat ini. Perangkat Anda yang lain menyimpan pengaturannya sendiri.",
        enabled: {
          label: "Kelompok selesai bekerja",
          hint: "Menggabungkan peringatan agen yang sudah selesai menjadi satu ringkasan. Permintaan izin, kegagalan, dan perhatian terminal selalu tiba dengan segera.",
        },
        interval: {
          label: "Kirim ringkasan setiap",
          option: "Setiap {{minutes}} menit",
        },
        summary: {
          title: "{{count}} selesai",
          more: "+{{count}} lagi",
          truncated: "Pemberitahuan sebelumnya dihilangkan dari ringkasan ini.",
        },
      },
    },
    hostSections: {
      projects: "Proyek",
      connections: "Koneksi",
      agents: "Agen",
      tools: "Alat & petunjuk",
      agentProfiles: "Profil agen",
      metadata: "Metadata",
      voice: "Suara",
      workspaces: "Ruang kerja",
      providers: "Penyedia",
      usage: "Penggunaan",
      terminals: "Terminal",
      plugins: "Plugin",
      host: "Ringkasan",
      daemon: "Daemon",
      startup: {
        label: "Buka Amble saat startup",
        hint: "Buka Amble saat Anda masuk ke komputer ini",
        loading: "Memuat pengaturan permulaan...",
        saving: "Penghematan...",
        development: "Tersedia di aplikasi desktop yang diinstal",
        approval:
          "Izinkan Amble di macOS Pengaturan Sistem > Umum > Item Masuk",
        blocked: "Aktifkan Amble di Windows Pengaturan > Aplikasi > Startup",
        loadFailed:
          "Tidak dapat memuat pengaturan startup. Coba lagi. (DESKTOP_STARTUP_READ_FAILED)",
        saveFailed:
          "Tidak dapat mengubah pengaturan startup. Coba lagi. (DESKTOP_STARTUP_SAVE_FAILED)",
        retry: "Coba lagi",
      },
      providerUpdates: {
        title: "Pembaruan penyedia CLI",
        label: "Secara otomatis memperbarui penyedia CLIs",
        hint: "Periksa setiap 5 jam dan instal pembaruan yang didukung Amble di komputer ini. Sesi berjalan dan perintah khusus CLI tetap tidak berubah.",
        loading: "Memuat pengaturan pembaruan komputer ini…",
        saving: "Menyimpan…",
        offline: "Hubungkan ke komputer ini untuk mengubah pembaruan otomatis.",
        unavailable:
          "Tidak dapat memuat setelan pembaruan komputer ini. Hubungkan kembali untuk mencoba lagi.",
        failed:
          "Tidak dapat menyimpan pembaruan otomatis. Coba lagi. (PROVIDER_AUTO_UPDATE_SAVE_FAILED)",
        lastChecked: "Terakhir diperiksa {{time}}.",
        status: {
          updated: "Diperbarui {{providers}}.",
          upToDate: "Semua CLI yang didukung adalah yang terbaru.",
          noneChecked:
            "Tidak ada CLI yang diinstal yang dapat melaporkan pembaruan.",
          failed:
            "{{provider}} tidak dapat memperbarui. Buka Pengaturan > AI & agen dan perbarui di sana. ({{reason}})",
          failedUnknown:
            "Penyedia CLI tidak dapat memperbarui. Buka Pengaturan > AI & agen dan coba pembaruannya di sana.",
        },
      },
      extensions: "Ekstensi",
      webAccess: {
        connectionDisabled:
          "Koneksi web dinonaktifkan. Aktifkan Akses Web untuk menggunakan tautan penyandingan dan penemuan akun.",
        activationFailed:
          "Tidak dapat mengaktifkan koneksi web. Periksa pengaturan pengaktifan relai komputer ini, lalu coba lagi.",
        on: "Akses Web diperbolehkan. Ketersediaan relai bergantung pada pengaturan dan koneksi komputer ini.",
        off: "Akses Web diblokir. Amble koneksi relai ke komputer ini dinonaktifkan.",
        loading: "Memuat akses web…",
        failed: "Tidak dapat menghubungi tuan rumah.",
        title: "Akses Web",
        label: "Akses Web",
        readOnlyOn: "Akses Web diperbolehkan",
        readOnlyOff: "Akses Web diblokir",
        confirmTitle: "Putuskan sambungan dari web?",
        confirmMessage:
          "Ini menghentikan relai dan menghapus akses di luar jaringan ke komputer ini. Perangkat yang dipasangkan harus berada di jaringan lokal yang sama. Anda dapat mengaktifkan kembali akses web di sini.",
        confirmAction: "Memutuskan",
      },
      lockedHost: {
        title: "Saat komputer ini terkunci",
        label: "Izinkan agen jarak jauh bekerja saat terkunci",
        desktopLabel: "Izinkan desktop jarak jauh saat terkunci",
        desktopHint:
          "Biarkan perangkat dengan akses desktop melihat dan mengontrol layar kunci ketika macOS mengizinkannya. Kata sandi Mac Anda masih diperlukan. Biarkan Amble berjalan dan Mac Anda tetap aktif.",
        locked: "Komputer saat ini terkunci",
        unlocked: "Komputer saat ini tidak terkunci",
        loading: "Memuat status host…",
        enabled: "Diaktifkan",
        disabled: "Dengan disabilitas",
        failed: "Tidak dapat menghubungi tuan rumah.",
      },
      mcp: "Alat",
      skills: "Skill",
      integrations: "Koneksi",
      addons: "Pengaya",
      performance: "Pertunjukan",
      network: "Jaringan",
      containers: "Kontainer",
      remoteDesktop: "Desktop Jarak Jauh",
      pairDevice: "Perangkat yang Dipasangkan",
    },
    plugins: {
      gallery: {
        tabs: {
          installed: "Terpasang",
          installedCount: "Terpasang · {{count}}",
          browse: "Jelajahi",
        },
        search: {
          installed: "Pencarian diinstal",
          browse: "Cari plugin",
          clear: "Hapus pencarian",
        },
        filters: {
          category: "Kategori",
          allCategories: "Semua kategori",
          sort: "Urutkan",
          popular: "Paling banyak diinstal",
          recent: "Baru-baru ini diperbarui",
          name: "Nama",
        },
        sections: {
          updates: "Pembaruan",
          installed: "Terpasang",
          featured: "Unggulan",
          all: "Semua plugin",
          overview: "Ringkasan",
          details: "Detail",
        },
        installs: "{{installs}} pemasangan",
        installs_one: "{{installs}} pasang",
        menu: "Tindakan plugin lainnya",
        actions: {
          install: "Pasang",
          installing: "Memasang…",
          installed: "Terpasang",
          retry: "Coba Lagi",
          update: "Perbarui",
          updating: "Memperbarui…",
          autoUpdate: "Perbarui secara otomatis",
          updateAll: "Perbarui semua",
          turnOn: "Nyalakan",
          turnOnAll: "Aktifkan plugin",
          turnOff: "Matikan plugin",
          installFromSource: "Instal dari sumber",
          submit: "Kirimkan plugin",
          repository: "Gudang",
          showMore: "Tampilkan lebih banyak",
          browse: "Jelajahi plugin",
          reportBug: "Laporkan bug",
          viewOnNpm: "Lihat pada npm",
          sponsor: "Sponsor",
          sponsorPlatforms: {
            github: "Mensponsori pada GitHub",
            kofi: "Dukungan pada Ko-fi",
            buymeacoffee: "Belikan Aku Kopi",
            opencollective: "Sponsor di Kolektif Terbuka",
            patreon: "Dukungan pada Patreon",
            polar: "Sponsor di Polar",
            liberapay: "Donasi di Liberapay",
            paypal: "Donasi melalui PayPal",
          },
        },
        off: {
          title: "Plugin tidak aktif pada {{host}}",
        },
        empty: {
          noMatches: "Tidak ada plugin yang cocok",
        },
        directory: {
          errorTitle: "Tidak dapat memuat direktori plugin",
          update: "Perbarui host ini untuk menjelajahi plugin",
        },
        install: {
          title: "Instal {{name}}?",
          sourceTitle: "Instal dari sumber",
          author: "Pengarang",
          source: "Sumber",
          version: "Versi",
          warningTitle: "Berjalan dengan akses Anda di {{host}}",
          warningDescription:
            "Plugin tidak di-sandbox. Instal hanya kode yang Anda percayai.",
          turnsOn:
            "Plugin tidak di-sandbox. Penginstalan juga mengaktifkan plugin.",
          reviewNotesWarning:
            "Versi ini memiliki {{count}} catatan ulasan. Periksa Scorecard sebelum menginstal.",
        },
        update: {
          updated: "{{name}} diperbarui",
          updatedMany: "{{count}} plugin diperbarui",
        },
        details: {
          license: "Lisensi",
          updated: "Diperbarui",
          published: "Diterbitkan",
          compatibility: "Kesesuaian",
          platforms: "Platform",
          platformNames: {
            desktop: "Desktop",
            web: "jaring",
            mobile: "Seluler",
            ios: "iOS",
            android: "Android",
          },
          openImage: "Buka gambar",
          author: "Pengarang",
          morePlugins: "{{count}} plugin",
        },
        page: {
          tabs: {
            settings: "Pengaturan",
            overview: "Ringkasan",
            scorecard: "Kartu catatan angka",
            updates: "Pembaruan",
            updatesCount: "Pembaruan · {{count}}",
            details: "Detail",
          },
          updateHostRequired:
            "Perbarui host Amble Anda untuk melihat kartu skor plugin dan riwayat revisi.",
          scorecard: {
            notice:
              "Peninjauan versi {{version}} secara otomatis dan dibantu AI. Tinjauan yang lewat bukanlah jaminan keamanan.",
            reviewPolicy: "Tinjau kebijakan",
            health: "Kesehatan",
            review: "Tinjauan",
            healthGrades: {
              excellent: "Bagus sekali",
              good: "Bagus",
              fair: "Adil",
              low: "Rendah",
            },
            reviewStatuses: {
              passed: "berhasil",
              passed_with_notes: "Lulus dengan catatan",
              unreviewed: "Belum ditinjau",
            },
            signals: {
              hygiene: "Kebersihan",
              maintenance: "Pemeliharaan",
              responsiveness: "Daya tanggap",
              adoption: "Adopsi",
            },
            groups: {
              notes: "Tinjau catatan",
              passed: "berhasil",
              capabilities: "Kemampuan & Akses",
            },
            noIssues:
              "Tidak ditemukan masalah dalam peninjauan versi {{version}}.",
            notesCount:
              "{{count}} catatan ulasan ditemukan untuk versi {{version}}.",
            unreviewedSummary:
              "Versi ini belum menyelesaikan tinjauan terstruktur penuh.",
            reviewPr: "Tinjau PR",
            baselineTitle: "Ditinjau pada {{date}}",
            baselineBody:
              "Listingan ini lolos tinjauan registri sebelum kartu skor terstruktur diaktifkan.",
          },
          updates: {
            currentPin: "Pin saat ini",
            githubRelease: "GitHub rilis",
            commitSnapshot: "Komit snapshot",
            npmPackage: "npm paket",
            viewAllReleases: "Lihat semua rilis di GitHub",
            viewRepository: "Lihat repositori",
          },
          related: {
            title: "Plugin terkait",
          },
        },
        missing: "Plugin ini tidak diinstal atau terdaftar",
      },
      title: "Plugin",
      screens: {
        open: "Buka",
        offline: "Hubungkan ke host ini untuk membuka pengaturan plugin.",
        update: "Perbarui host ini untuk menggunakan pengaturan plugin.",
        unavailable: "Layar pengaturan plugin ini tidak tersedia.",
        backToPlugins: "Kembali ke plugin",
      },
      clientExecution: {
        promptTitle: "Izinkan plugin di aplikasi ini?",
        promptDescription:
          "Plugin ini menjalankan kode yang tidak di-sandbox di Amble dan dapat menjangkau host Anda yang terhubung. Hanya izinkan plugin yang Anda percayai.",
        pluginLabel: "Pengaya",
        hostLabel: "Tuan rumah",
        queueProgress: "{{step}} dari {{total}}",
        allow: "Izinkan",
        decline: "Jangan izinkan",
        blockedBadge: "diblokir",
        blockedTitle: "Diblokir di perangkat ini",
        blockedDescription:
          "Plugin ini berjalan di host, tetapi kode aplikasinya diblokir di sini.",
        surfaceBlocked:
          "Kode aplikasi untuk plugin ini diblokir di perangkat ini.",
        allowAction: "Izinkan di perangkat ini",
        blockAction: "Blokir di perangkat ini",
        allowedToast: "Diizinkan {{name}} pada perangkat ini",
        blockedToast: "Memblokir {{name}} pada perangkat ini",
      },
      trustedTitle: "Plugin adalah kode tepercaya",
      trustedDescription:
        "Mereka berjalan di host ini dan di dalam aplikasi tanpa sandbox. Instal hanya kode yang Anda percayai.",
      globalTitle: "Plugin",
      globalHint: "Peralihan global untuk setiap plugin yang dikonfigurasi",
      sourceLabel: "Sumber plugin",
      sourcePlaceholder: "pemilik/siput, direktori, paket Git URL, atau npm",
      docs: "dokumen",
      install: "Instal plugin",
      installing: "Memasang…",
      logs: {
        action: "Log",
        title: "Log: {{name}}",
        loading: "Memuat log…",
        refresh: "Muat ulang",
        refreshing: "Menyegarkan…",
        errorTitle: "Tidak dapat memuat log plugin",
        empty: "Belum ada keluaran plugin",
      },
      status: {
        running: "Berjalan",
        disabled: "dengan disabilitas",
        failed: "gagal",
      },
      actions: {
        menu: "Tindakan untuk {{name}}",
        settings: "Pengaturan",
        reload: "Muat ulang",
        reloading: "Memuat ulang…",
        enable: "Memungkinkan",
        enabling: "Mengaktifkan…",
        disable: "Cacat",
        disabling: "Menonaktifkan…",
        remove: "Copot pemasangan",
        removing: "Mencopot pemasangan…",
      },
      feedback: {
        installed: "Dipasang {{name}}",
        reload: "Dimuat ulang {{name}}",
        enable: "Diaktifkan {{name}}",
        disable: "Dinonaktifkan {{name}}",
        remove: "Dicopot pemasangannya {{name}}",
        kept: "Disimpan {{name}}",
        globalEnabled: "Plugin diaktifkan",
        globalDisabled: "Plugin dinonaktifkan",
      },
      removeConfirmTitle: "Copot pemasangan {{name}}?",
      removeConfirmMessage:
        "Unduhan dan pengaturannya pada host ini telah dihapus.",
      removeConfirmLocalMessage:
        "Pengaturannya dihapus. Foldernya tetap ada di disk.",
      states: {
        offlineTitle: "Host plugin sedang offline",
        offlineDescription:
          "Hubungkan kembali ke host ini untuk mengelola pluginnya.",
        updateTitle: "Perbarui host ini untuk mengelola plugin",
        sourceUpdateTitle: "Perbarui host ini untuk memasang plugin",
        loading: "Memuat plugin…",
        errorTitle: "Tidak dapat memuat plugin",
        retry: "Coba Lagi",
        empty: "Tidak ada plugin yang dikonfigurasi",
        emptyTool: "Tidak ada ekstensi alat yang dipasang",
        emptyInterface: "Tidak ada plugin antarmuka yang terpasang",
      },
      types: {
        all: "Semua",
        tool: "Ekstensi alat",
        interface: "Plugin antarmuka",
        unknown: "Pengaya",
      },
      typeHint:
        "Ekstensi alat menambahkan tindakan agen. Plugin antarmuka menambahkan layar dan kontrol. Both adalah kode tepercaya.",
      filterLabel: "Jenis",
      discover: {
        title: "Menemukan",
        hint: "Jelajahi ekstensi dan plugin komunitas. Daftar tidak menginstal atau mengaktifkan kode.",
      },
      details: {
        action: "Detail",
        title: "Detail plugin: {{id}}",
        status: "Status: {{status}}",
        agentTools: "{{count}} tindakan agen",
        ownerOnly:
          "Tindakan agen menggunakan otoritas Akses Penuh. Sesi khusus pengembang dan aplikasi tetap ditolak.",
        trust:
          "Plugin yang diinstal menjalankan kode tepercaya di komputer ini.",
      },
      sourceHint: "Masukkan sumber untuk menginstal.",
    },
    metadataGeneration: {
      title: "Pembuatan metadata",
      description:
        "Pilih model dan instruksi yang Amble gunakan untuk judul ruang kerja, nama cabang, pesan penerapan, dan draf permintaan tarik",
      selection: "Pemilihan model",
      automatic: "Otomatis",
      preferred: "Manual",
      automaticHint: "Amble memilih model yang tersedia dengan cepat",
      preferredHint: "Pilih model yang Amble gunakan",
      model: "Model",
      modelHint:
        "Hanya model ini yang digunakan. Jika gagal, Amble tidak mencoba model lain",
      instructions: "instruksi",
      instructionsHint:
        "Berlaku untuk semua metadata yang dihasilkan pada host ini",
      instructionsPlaceholder:
        "Contoh: Tulis dalam bahasa Cina Sederhana. Jaga agar frasa tetap konsisten di seluruh judul dan komitmen. Jangan gunakan tanda hubung em.",
      docs: "dokumen",
      saveError: "Tidak dapat memperbarui pembuatan metadata",
    },
    voice: {
      offline: "Hubungkan ke host ini untuk mengonfigurasi suara.",
      updateHost: "Perbarui host untuk mengonfigurasi suara.",
      saveError: "Tidak dapat memperbarui setelan suara",
      provider: "Penyedia",
      providers: {
        local: "Lokal",
        openai: "OpenAI",
      },
      voice: "Suara",
      save: "Simpan",
      retry: "Coba Lagi",
      cancel: "Batalkan",
      model: "Model",
      language: "Bahasa",
      languagePlaceholder: "Deteksi otomatis",
      setBy: "Diatur oleh variabel lingkungan di komputer ini",
      unknownProvider: "Perbarui aplikasi untuk mengonfigurasi {{provider}}",
      sites: {
        dictationStt: "Ucapan-ke-teks",
        voiceModeStt: "Mendengarkan",
        voiceModeTts: "Berbicara",
      },
      dictation: {
        title: "Dikte",
        enabled: "Dikte",
        enabledHint: "Bicaralah ke dalam kotak pesan alih-alih mengetik",
      },
      voiceMode: {
        title: "Mode suara",
        info: "Mode suara menyalin apa yang Anda katakan dan membacakan balasan agen dengan lantang.",
        enabled: "Mode suara",
        enabledHint: "Bicaralah dengan agen Anda tanpa menggunakan tangan",
      },
      openai: {
        apiKey: "Kunci API",
        apiKeyHint: "Disimpan di host dan tidak pernah ditampilkan lagi.",
        keyPlaceholder: "sk-...",
        savedKeyPlaceholder: "Disimpan",
        missingKey: "API kunci hilang",
        baseUrl: "Pangkalan URL",
        baseUrlHint:
          "Untuk server yang kompatibel dengan OpenAI. Biarkan kosong untuk menggunakan OpenAI.",
      },
      models: {
        loading: "Memuat model suara...",
        loadError: "Tidak dapat memuat model lokal",
        none: "Tidak ada model yang tersedia",
        downloaded: "Diunduh",
        inUse: "Digunakan",
        recommended: "Disarankan",
        download: "Unduh",
        downloadAction: "Unduh {{label}}",
        downloading: "Mengunduh...",
        downloadingPercent: "Mengunduh {{percent}}%",
        extracting: "Mengekstraksi...",
        delete: "Hapus",
        deleteAction: "Hapus {{label}}",
        deleteTitle: "Hapus {{label}}?",
        deleteMessage:
          "Ini membebaskan {{size}}. Anda dapat mendownloadnya lagi nanti.",
        languages: "{{label}} bahasa",
        moreLanguages: "{{languages}} dan {{count}} lainnya",
      },
      speed: "Kecepatan",
      localVoice: {
        option: "{{name}} · {{language}}, {{gender}}",
        languages: {
          american: "Bahasa Inggris Amerika",
          british: "Inggris Britania",
          spanish: "Spanyol",
          french: "Perancis",
          hindi: "Hindi",
          italian: "Italia",
          japanese: "Jepang",
          portuguese: "Portugis",
          chinese: "Cina",
        },
        addonHint:
          "Kedengarannya asli dengan tambahan pengucapan. Tanpanya, Amble membaca teks aksara Latin dengan pengucapan bahasa Inggris dan tidak dapat membaca aksara Hindi.",
        unsupportedHint:
          "Jepang dan Cina belum didukung. Amble membaca teks aksara Latin dengan pengucapan bahasa Inggris dan tidak dapat membaca skrip ini.",
        genders: {
          female: "perempuan",
          male: "pria",
        },
      },
      hostedSection: "Suara yang dihosting",
      hostedNoComputer:
        "Hubungkan komputer untuk melihat tunjangan suara yang dihostingnya.",
      hostedUnknown:
        "Komputer ini tidak melaporkan tunjangan suara yang dihosting.",
      hostedUnlimited: "Termasuk dalam rencana Anda untuk {{computerName}}.",
      hostedRemaining: "{{minutes}} menit tersisa untuk {{computerName}}.",
      hostedExhausted:
        "Tidak ada sisa waktu suara yang dihosting untuk {{computerName}}.",
      permissionRequired:
        "Setelan suara memerlukan akses pengelolaan komputer di komputer ini.",
      loadError: "Tidak dapat memuat setelan suara",
      modeSection: "Mode suara",
      dictationSection: "Dikte",
      thisDeviceSection: "Perangkat ini",
      computerSection: "Komputer: {{computerName}}",
      computerSectionNone: "Komputer",
      needsUpdate: "Komputer ini memerlukan pembaruan",
      ownerRequired: "Pengaturan suara memerlukan Akses Penuh di komputer ini.",
      offlineLastKnown:
        "Komputer offline. Menampilkan pengaturan suara yang terakhir diketahui; sambungkan kembali untuk mengubahnya.",
      audioSection: "Audio",
      audioReady: "Output audio tersedia di perangkat ini.",
      audioUnavailable: "Output audio tidak tersedia di jendela ini.",
      dictationRow: "Dikte",
      dictationRowHint: "Diktekan ke komposer dengan tombol mikrofon.",
      modeLabel: "Mode suara",
      modeHint: "Bicaralah dengan agen menganggur dari komposer.",
      active: "Digunakan",
      available: "Tersedia",
      unavailable: "Tidak tersedia",
      deviceNote:
        "Akses mikrofon diminta oleh sistem Anda saat pertama kali Anda memulai dikte atau mode Suara. Tidak ada yang diaktifkan secara otomatis.",
      testAudio: "Uji audionya",
      testAudioHint: "Putar nada pendek melalui speaker perangkat ini.",
    },
    general: {
      title: "Umum",
      sending: "MENGIRIM",
      setup: {
        label: "Penyiapan yang dijalankan pertama kali",
        description:
          "Telusuri kembali tampilan, penyedia, proyek, dan pemasangan telepon",
        action: "Tampilkan pengaturan lagi",
      },
      botsLayout: {
        label: "Bots tata letak",
        description:
          "Yang baru adalah Bots yang didesain ulang dengan papan, ubin, ruang, dan peralatan. Warisan adalah tata letak sebelumnya. Berlaku langsung di perangkat ini.",
        new: "Baru",
        legacy: "Warisan",
      },
      pluginExecutionBypass: {
        label: "Jalankan plugin tanpa diminta",
        description:
          "Setiap host yang terhubung dapat menjalankan kode plugin di dalam Amble dan menjangkau host Anda yang lain",
        confirmTitle: "Jalankan plugin tanpa bertanya?",
        confirmMessage:
          "Setiap host yang terhubung dapat menjalankan kode plugin di dalam Amble dan menjangkau host Anda yang terhubung lainnya. Hanya aktifkan ini jika Anda memercayai setiap host yang Anda sambungkan.",
        confirmAction: "Nyalakan",
      },
      browserData: {
        title: "Data peramban",
        profilesTitle: "Profil peramban",
        siteData: "Cookie dan data situs",
        description:
          "Tab yang menggunakan profil berbagi info masuk dan data situs yang sama",
        defaultHint: "Digunakan oleh tab browser baru",
        defaultWithTabsHint:
          "Digunakan oleh tab browser baru · {{count}} terbuka",
        openTabs: "{{count}} terbuka",
        clear: "Hapus data peramban",
        clearData: "Hapus data",
        clearing: "Membersihkan...",
        profileActions: "Tindakan untuk {{name}}",
        edit: "Edit",
        remove: "Hapus",
        editProfileTitle: "Sunting profil",
        nameLabel: "Nama",
        colorLabel: "Warna",
        confirmTitle: "Hapus data peramban?",
        confirmMessage:
          "Situs akan keluar dan tab browser yang terbuka akan dimuat ulang.",
        confirmProfileClearTitle: "Hapus data untuk {{name}}?",
        confirmProfileClearMessage:
          "Situs akan keluar dan tab yang terbuka menggunakan {{name}} akan dimuat ulang.",
        confirmRemoveTitle: "Hapus profil {{name}}?",
        confirmRemoveMessage:
          "Tindakan ini akan menghapus cookie, cache, dan data situs secara permanen dari disk.",
        confirmRemoveWithTabsMessage:
          "Tindakan ini akan menghapus cookie, cache, dan data situs secara permanen dari disk. {{count}} tab browser yang terbuka menggunakan profil ini akan ditutup.",
        success: "Data peramban dihapus",
        error: "Tidak dapat menghapus data browser",
        removeSuccess: "Dihapus {{name}}",
        removeError: "Tidak dapat menghapus profil browser",
      },
      defaultSend: {
        label: "Pengiriman bawaan",
        descriptions: {
          interrupt:
            "Saat agen sedang berjalan, Enter menyela. Command/Ctrl+Masukkan antrian.",
          steer:
            "Saat agen sedang berjalan, Enter mengarahkan giliran aktif. Command/Ctrl+Masukkan antrian.",
          queue:
            "Saat agen sedang berjalan, Masukkan antrian. Perintah/Ctrl+Enter dikirimkan.",
        },
        commandEnterDescriptions: {
          interrupt:
            "Saat agen sedang berjalan, {{modifier}}+Enter menyela. Enter menyisipkan baris baru.",
          steer:
            "Saat agen berjalan, {{modifier}}+Enter mengarahkan giliran aktif. Enter menyisipkan baris baru.",
          queue:
            "Saat agen sedang berjalan, {{modifier}}+Masukkan antrian. Enter menyisipkan baris baru.",
        },
        options: {
          interrupt: "Interupsi",
          steer: "Arahkan",
          queue: "Antrean",
        },
        nativeHint:
          "Pilih apa yang dilakukan Send saat agen sedang berjalan. Ketuk Kirim untuk mengirimkan.",
      },
      sendShortcut: {
        label: "Kirim pintasan",
        options: {
          enter: "Memasuki",
          "mod-enter": "{{modifier}}+Masuk",
        },
      },
      serviceUrls: {
        options: {
          ask: "Bertanya",
          inApp: "Dalam Amble",
          external: "Peramban eksternal",
        },
        label: "Membuka tautan",
        description:
          "Tempat menjalankan skrip URL, dan tautan yang membuka jendela baru di tab browser Amble, buka",
      },
      terminalScrollback: {
        label: "Gulir balik terminal",
        description: "Jalur disimpan di buffer terminal bawaan",
        accessibilityLabel: "Garis gulir balik terminal",
        error: "Masukkan sejumlah baris dari {{min}} hingga {{max}}.",
      },
      autoExpandReasoning: {
        label: "Selalu perluas penalaran",
        description:
          "Tampilkan pemikiran agen dan blok rantai pemikiran diperluas sepenuhnya secara default",
      },
      chatDisplay: {
        label: "Tampilan obrolan",
        description:
          "Berapa banyak pekerjaan agen yang ditampilkan dalam obrolan",
        options: {
          full: "Penuh",
          collapseToolCalls: "Ciutkan panggilan alat",
          collapseTurns: "Runtuhnya belokan",
        },
        accessibilityLabel: "Tampilan obrolan: {{value}}",
      },
      language: {
        label: "Bahasa",
        description: "Bahasa app",
        options: {
          system: "Sistem",
          ar: "Arab",
          en: "Bahasa inggris",
          es: "Spanyol",
          fr: "Perancis",
          ja: "Jepang",
          ko: "Korea",
          ptBR: "Portugis Brasil",
          ru: "Rusia",
          zhCN: "Cina Sederhana",
        },
      },
      showThinking: {
        label: "Tunjukkan pemikiran",
        description:
          "Minta dan tampilkan ringkasan alasan jika didukung. Permintaan berlaku untuk tanggapan baru.",
      },
      syncSection: "Sinkronisasi",
      preview: {
        title: "Pratinjau",
        scope:
          "Tutup pratinjau yang tidak aktif dan hentikan aplikasi yang dihosting di {{computerName}}. Jangan pernah menonaktifkan penutupan otomatis jika tidak ada aktivitas.",
        local: "Batas waktu idle LAN",
        localHint: "Komputer ini dan koneksi langsung. Default: 2 jam.",
        relay: "Batas waktu idle relai",
        relayHint: "Koneksi melalui Relay. Standarnya: 30 menit.",
        compatibility: "Kompatibilitas pemirsa",
        olderViewers:
          "Pemirsa yang lebih tua dapat mempertahankan batas penayangan yang lebih pendek. Pembersihan host menggunakan pengaturan ini; pasangan yang ada dipertahankan.",
        never: "Tidak pernah",
        minutes: "{{count}} menit",
        hours_one: "{{count}} jam",
        hours_other: "{{count}} jam",
        disconnected:
          "Hubungkan ke {{computerName}} untuk mengubah batas waktu Pratinjaunya.",
        loading: "Memuat batas waktu Pratinjau…",
        saving: "Menyimpan batas waktu Pratinjau…",
        updateRequired:
          "Perbarui Amble pada {{computerName}} untuk mengubah batas waktu Pratinjaunya.",
        ownerRequired:
          "Hanya orang dengan Akses Penuh ke {{computerName}} yang dapat mengubah batas waktu Pratinjaunya.",
        saveFailed:
          "Tidak dapat menyimpan batas waktu Pratinjau. Periksa koneksi komputer dan coba lagi. PREVIEW_IDLE_SAVE_FAILED",
      },
    },
    diagnostics: {
      title: "Diagnostik",
      testAudio: "Uji audionya",
      playTest: "Tes bermain",
      playing: "Bermain...",
      playbackFailed: "Pemutaran gagal: {{message}}",
      app: {
        title: "Diagnostik aplikasi",
        rowTitle: "Diagnostik aplikasi",
        rowHint: "Kumpulkan detail koneksi, daemon, penyedia, desktop, dan log",
        run: "Jalankan",
        running: "Menjalankan diagnostik...",
        copyLabel: "diagnostik",
        copyAccessibility: "Salin diagnostik",
        copyFailed: "Gagal menyalin diagnostik",
        refreshAccessibility: "Segarkan diagnostik",
        refreshingAccessibility: "Diagnostik yang menyegarkan",
        progress: {
          client: "Klien",
          desktop: "Desktop",
        },
      },
      errorHistory: {
        quickUnresolvedCount: "Belum terselesaikan ({{count}})",
        quickAllCount: "Semua masalah ({{count}})",
        title: "Riwayat kesalahan",
        rowTitle: "Riwayat kesalahan per perangkat",
        rowHint:
          "Kegagalan dari pemasangan, pembuatan, pratinjau, izin, dan aplikasi itu sendiri",
        emptyHint:
          "Belum ada kegagalan yang dicatat. Masalah muncul di sini dengan waktu dan kodenya.",
        open: "Melihat",
        summary: "{{count}} direkam di {{devices}} perangkat",
        latest: "Terbaru: {{code}} di {{time}}",
        deviceHint: "{{device}} · {{kind}} · {{count}} entri",
        entryMeta: "{{severity}} · {{state}} · {{time}}",
        copied: "Detail kesalahan disalin",
        copiedAll: "Riwayat kesalahan disalin",
        copyFailed: "Tidak dapat menyalin riwayat kesalahan",
        copyAll: "Salinan disunting",
        clearDeviceLabel: "Jernih",
        clearDevice: "Hapus riwayat kesalahan untuk {{device}}",
        clearAll: "Hapus riwayat kesalahan",
        filterAll: "Semua",
        filterDevice: "Perangkat",
        filterCode: "Kode",
        filterResolution: "Status",
        filterDate: "Tanggal",
        severity: {
          info: "Info",
          warning: "Peringatan",
          error: "Galat",
          fatal: "Fatal",
        },
        resolution: {
          all: "Semua",
          open: "Buka",
          retrying: "Mencoba lagi",
          resolved: "Selesai",
          dismissed: "Diberhentikan",
          superseded: "Digantikan",
        },
        range: {
          all: "Kapan pun",
          "24h": "24 jam terakhir",
          "7d": "7 hari terakhir",
          "30d": "30 hari terakhir",
        },
        action: {
          retry: "Coba Lagi",
          regrant: "Hibah kembali",
          restart: "Mulai ulang",
          copy: "Salin",
          resolve: "Mark terselesaikan",
          dismiss: "Tutup",
          reopen: "Buka kembali",
        },
        followUpRetry: "Coba lagi tindakan yang gagal.",
        followUpRegrant: "Berikan akses lagi di Perangkat & Akses.",
        followUpRestart: "Mulai ulang aplikasi atau layanan yang gagal.",
        recentTitle: "Masalah terkini",
        recentSubtitle: "Melihat dan menyelesaikan masalah koneksi dan akses.",
        quickAll: "Semua masalah",
        quickUnresolved: "Belum terselesaikan",
        localSource:
          "Direkam di perangkat ini. Amble tidak mengumpulkan log dari komputer lain.",
        scopedSource:
          "Hanya masalah dari aplikasi bersama Anda yang ditampilkan.",
        whatToDoNext: "Apa yang harus dilakukan selanjutnya",
        technicalDetails: "Detail teknis",
        techCode: "Kode",
        techLocalTime: "Waktu setempat",
        techReview: "Tinjau detail ini sebelum membagikannya.",
        copyDetails: "Salin detail yang telah disunting",
        filtersToggle: "Filter",
        showAll: "Tampilkan semua masalah {{count}}",
        occurrences: "{{count}} kejadian yang disimpan",
        historyTitle: "Sejarah kejadian",
        historyHint:
          "Kejadian yang disimpan, yang terbaru terlebih dahulu. Catatan lama mungkin tidak lagi disimpan.",
        moreOccurrences: "Tampilkan lebih banyak kejadian",
        techSession: "Sesi",
        techTransport: "Koneksi",
        howRetry: "Bagaimana cara mencoba lagi",
        howRegrant: "Bagaimana cara menyambung kembali",
        howRestart: "Bagaimana memulai kembali",
      },
    },
    about: {
      title: "Tentang",
      appVersion: "Versi aplikasi",
      whatsNewHint: "Catatan rilis untuk setiap versi",
      thisDevice: "Perangkat ini",
      connectedHosts: "Host yang terhubung",
      offline: "Luring",
      versionDiffers: "Versi berbeda dari perangkat ini",
      releaseChannel: {
        label: "Saluran rilis",
        description:
          "Beralih ke Beta untuk mendapatkan pembaruan lebih cepat dan membantu membentuknya",
        stable: "Stabil",
        beta: "Beta",
      },
      autoUpdate: {
        label: "Pembaruan otomatis",
        options: {
          automatic: "otomatis",
          notify: "Beri notifikasi",
          off: "Mati",
        },
        descriptions: {
          automatic: "Periksa dan unduh pembaruan di latar belakang",
          notify: "Periksa pembaruan, tetapi unduh hanya jika Anda mau",
          off: "Jangan pernah memeriksa secara otomatis. Hanya periksa ketika Anda mengklik Periksa",
        },
      },
      updates: {
        label: "Pembaruan aplikasi",
        readyToInstall: "Siap dipasang: {{version}}",
        downloadTitle: "Unduh pembaruan desktop",
        downloadMessage:
          "Ini mengunduh dan menginstal pembaruan Amble di komputer ini",
        downloadConfirm: "Unduh & instal",
        download: "Unduh",
        downloadTo: "Unduh {{version}}",
        downloading: "Mengunduh...",
        installTitle: "Instal pembaruan desktop",
        installMessage: "Ini memperbarui Amble di komputer ini",
        installConfirm: "Instal pembaruan",
        update: "Perbarui",
        updateTo: "Perbarui ke {{version}}",
        installing: "Memasang...",
        check: "Memeriksa",
        checking: "Memeriksa...",
        alertTitle: "Galat",
        alertMessage: "Tidak dapat membuka dialog konfirmasi pembaruan.",
        automaticDownload: "Unduh pembaruan secara otomatis",
        automaticDownloadDescription:
          "Unduh pembaruan di latar belakang dan terapkan saat Anda memulai ulang Amble",
      },
    },
    appearance: {
      theme: {
        title: "Tema",
        accessibilityLabel: "Tema: {{value}}",
        options: {
          light: "Terang",
          dark: "Gelap",
          zinc: "Seng",
          midnight: "Tengah malam",
          claude: "Claude",
          ghostty: "Hantu",
          pureBlack: "Hitam murni",
          auto: "Sistem",
          forest: "Hutan",
          teal: "teal",
          plum: "Plum",
          rose: "Mawar",
        },
      },
      detailLevel: {
        title: "tingkat detail",
      },
      chatOutline: {
        title: "Navigasi Obrolan",
        description: "Pratinjau perintah Anda dan lompat ke pesan sebelumnya",
      },
      sidebar: {
        view: {
          title: "Tampilan bilah sisi",
          label: "Melihat",
          default: "Tampilan bawaan",
          unavailable:
            "Tampilan yang dipilih tidak tersedia atau dinonaktifkan. Menampilkan tampilan Default.",
        },
        header: {
          title: "Tajuk",
          description:
            "Pilih item mana yang muncul di bagian atas bar samping dan dalam urutan apa",
        },
        footer: {
          title: "catatan kaki",
          description:
            "Pilih baris mana yang muncul di bagian bawah bar samping dan dalam urutan apa. Tambahkan proyek dan baris ikon selalu ditampilkan",
        },
        moveUp: "Pindah ke atas",
        moveDown: "Pindah ke bawah",
        description:
          "Sesuaikan sidebar pada perangkat ini. Gunakan tombol untuk menampilkan atau menyembunyikan item navigasi dan panah untuk mengubah urutannya.",
      },
      fonts: {
        title: "font",
        systemDefault: "Bawaan sistem",
        interfaceFont: "Font antarmuka",
        interfaceFontHint:
          "Digunakan di seluruh aplikasi. Biarkan kosong untuk default sistem",
        interfaceFontAccessibility: "Keluarga font antarmuka",
        interfaceSize: "Ukuran antarmuka",
        interfaceSizeHint: "Digunakan untuk navigasi, kontrol, dan label",
        interfaceSizeAccessibility: "Ukuran font antarmuka",
        contentSize: "Ukuran konten",
        contentSizeHint: "Digunakan untuk teks obrolan dan dirender Markdown",
        contentSizeAccessibility: "Ukuran font konten",
        codeFont: "Font kode",
        codeFontHint:
          "Digunakan dalam kode, diffs, dan output terminal. Biarkan kosong untuk default sistem",
        codeFontAccessibility: "Keluarga font kode",
        codeSize: "Ukuran kode",
        codeSizeHint: "Digunakan untuk kode, perbedaan, dan keluaran terminal",
        codeSizeAccessibility: "Ukuran font kode",
        searchPlaceholder: "Cari font",
        useCustomFont: "Pakai",
        searchSizePlaceholder: "Ukuran pencarian",
      },
      layout: {
        title: "Tata Letak",
        contentWidth: "Lebar konten",
        contentWidthHint: "Lebar obrolan, komposer, dan Markdown pratinjau",
        contentWidthDefault: "default",
        contentWidthWide: "Lebar",
        contentWidthFull: "Penuh",
        contentWidthCustom: "Lebar khusus · {{width}} piksel",
        pillsPosition: "Posisi pil",
        pillsPositionHint:
          "Tempat tugas, subagen, dan perubahan berada: di atas komposer atau di atas obrolan",
        pillsPositionBottom: "Komposer di atas",
        pillsPositionTop: "Bagian atas obrolan",
        contentWidthAccessibility: "Lebar konten dalam piksel",
        reset: "Atur ulang",
        resetAccessibility: "Setel ulang lebar konten ke default",
        contentWidthError:
          "Masukkan lebar konten numerik dari {{min}} hingga {{max}} piksel.",
      },
      syntax: {
        title: "Sintaksis",
        highlightTheme: "Sorot tema",
        highlightThemeHint:
          "Warna untuk kode, tidak bergantung pada tema aplikasi",
        highlightThemeAccessibility: "Tema sorotan: {{value}}",
        previewAccessibility:
          "Pratinjau langsung tipografi konten, tema sintaksis, dan font kode",
        previewContent: "Konten yang dapat dibaca dan pratinjau kode",
      },
      composerIndicator: {
        title: "Indikator komposer",
        label: "Trek",
        options: {
          "context-and-usage": "Konteks & penggunaan",
          context: "Konteks",
          usage: "Penggunaan",
        },
        descriptions: {
          "context-and-usage":
            "Dering: konteks yang digunakan. Nomor: penggunaan akun yang dipilih.",
          context: "Dering dan nomor: konteks yang digunakan.",
          usage: "Dering dan nomor: penggunaan akun yang dipilih.",
        },
      },
      terminal: {
        title: "Terminal",
        scope: "Penampilan di perangkat ini.",
        followCodeFont: "Ikuti font kode",
        followCodeSize: "Ikuti ukuran kode",
        inherit:
          "Biarkan kolom kosong untuk mengikuti tema atau font kode. Ukuran font: {{minFontSize}}–{{maxFontSize}}. Warna: #RGB atau #RRGGBB.",
        colors: "Warna terminal",
        save: "Simpan tampilan terminal",
        reset: "Setel ulang tampilan terminal",
        importTitle: "Impor penampilan Ghostty",
        chooseFile: "Pilih file konfigurasi",
        pasteOnDevice:
          "Tempel teks konfigurasi di bawah untuk mengimpor ke perangkat ini.",
        configText: "Teks konfigurasi hantu",
        review: "Tinjau impor",
        changes: "Perubahan untuk diterapkan",
        noChanges: "Tidak ditemukan pengaturan tampilan yang didukung.",
        unsupported:
          "Baris {{line}}: {{key}} tidak didukung dan akan dilewati.",
        applyImport: "Terapkan tampilan yang ditinjau",
        preview: "Pratinjau tampilan terminal",
        invalidField:
          "Gunakan nama keluarga font, ukuran dari {{minFontSize}} hingga {{maxFontSize}}, atau warna hex.",
        errors: {
          invalidValue:
            "Baris {{line}}: nilai penampilan tidak valid. Perbaiki sebelum melamar.",
          invalidLine: "Baris {{line}}: kunci yang diharapkan = nilai.",
          tooLarge: "Teks konfigurasi harus berukuran 64 KiB atau lebih kecil.",
        },
        status: {
          saved: "Tampilan terminal disimpan.",
          saveFailed:
            "Tampilan terminal tidak dapat disimpan. Hasil edit Anda dipertahankan; coba lagi.",
          reviewChanged:
            "Teks konfigurasi berubah. Tinjau lagi sebelum melamar.",
          invalidFields:
            "Perbaiki bidang tampilan yang ditandai sebelum menyimpan.",
          fileFailed:
            "File yang dipilih tidak dapat dibaca. Pilih lagi atau tempel teksnya.",
          tooLarge: "Teks konfigurasi harus berukuran 64 KiB atau lebih kecil.",
        },
        fields: {
          fontFamily: "huruf terminal",
          fontSize: "Ukuran font terminal",
          background: "Latar belakang",
          foreground: "Teks",
          cursor: "Kursor",
          cursorAccent: "Teks kursor",
          selectionBackground: "Latar belakang seleksi",
          selectionForeground: "Teks pilihan",
          black: "ANSI 0 - Hitam",
          red: "ANSI 1 - Merah",
          green: "ANSI 2 - Hijau",
          yellow: "ANSI 3 - Kuning",
          blue: "ANSI 4 - Biru",
          magenta: "ANSI 5 - Magenta",
          cyan: "ANSI 6 - Sian",
          white: "ANSI 7 - Putih",
          brightBlack: "ANSI 8 - Hitam cerah",
          brightRed: "ANSI 9 - Merah cerah",
          brightGreen: "ANSI 10 - Hijau terang",
          brightYellow: "ANSI 11 - Kuning cerah",
          brightBlue: "ANSI 12 - Biru cerah",
          brightMagenta: "ANSI 13 - Magenta cerah",
          brightCyan: "ANSI 14 - Sian cerah",
          brightWhite: "ANSI 15 - Putih cerah",
        },
      },
    },
    shortcuts: {
      dialogTitle: "Perintah Cepat",
      searchPlaceholder: "Pintasan pencarian",
      unavailableOnMobile: "Pintasan keyboard hanya tersedia di desktop",
      capturePrompt: "Tekan pintasan...",
      captureIndexPrompt: "Akhiri dengan angka dari 1 hingga 9.",
      unassigned: "Belum diatur",
      actions: {
        menu: "Tindakan untuk {{name}}",
        done: "Selesai",
        cancel: "Batalkan",
        bind: "Mengikat",
        rebind: "Mengikat kembali",
        clear: "Jernih",
        reset: "Atur ulang ke default",
        resetAll: "Setel ulang semua",
        clearSearch: "Hapus pencarian",
      },
      sections: {
        general: "Umum",
        workspaces: "Proyek & Ruang Kerja",
        tabsPanes: "Tab & Panel",
        layout: "Tata Letak",
        agentInput: "Masukan Agen",
        remoteDesktop: "Desktop Jarak Jauh",
      },
      help: {
        openProject: "Buka proyek",
        newWorkspace: "Baru",
        newWorktree: "Pohon kerja baru",
        archiveWorkspace: "Ruang kerja arsip",
        newTab: "Tab baru",
        closeCurrentTab: "Tutup tab saat ini",
        jumpToWorkspace: "Lompat ke ruang kerja",
        switchRecentWorkspace: "Ganti ruang kerja terbaru",
        switchRecentWorkspaceReverse: "Beralih ruang kerja terkini (terbalik)",
        jumpToTab: "Lompat ke tab",
        previousWorkspace: "Ruang kerja sebelumnya",
        nextWorkspace: "Ruang kerja berikutnya",
        previousTab: "Tab sebelumnya",
        nextTab: "Tab berikutnya",
        splitPaneRight: "Pisahkan panel ke kanan",
        splitPaneDown: "Pisahkan panel ke bawah",
        focusPaneLeft: "Panel fokus ke kiri",
        focusPaneRight: "Panel fokus ke kanan",
        focusPaneUp: "Panel fokus ke atas",
        focusPaneDown: "Panel fokus ke bawah",
        moveTabLeft: "Pindahkan tab ke kiri",
        moveTabRight: "Pindahkan tab ke kanan",
        moveTabUp: "Pindahkan tab ke atas",
        moveTabDown: "Pindahkan tab ke bawah",
        closePane: "Tutup panel",
        newTerminal: "Terminal baru",
        searchFiles: "Cari file",
        toggleCommandCenter: "Alihkan pusat komando",
        showKeyboardShortcuts: "Tampilkan pintasan keyboard",
        toggleLeftSidebar: "Alihkan bilah sisi kiri",
        toggleRightSidebar: "Alihkan bilah sisi Explorer",
        toggleBothSidebars: "Alihkan kedua sidebar",
        toggleSettings: "Alihkan pengaturan",
        toggleFocusMode: "Alihkan mode fokus",
        cycleTheme: "Tema siklus",
        focusMessageInput: "Fokuskan masukan pesan",
        toggleModelPicker: "Alihkan pemilih model",
        cycleEffort: "Upaya siklus",
        cycleAgentMode: "Mode agen siklus",
        toggleVoiceMode: "Alihkan mode suara",
        startStopDictation: "Memulai/menghentikan dikte",
        interruptAgent: "Agen interupsi",
        sendMessage: "Kirim pesan",
        queueMessage: "Pesan antrian",
        muteUnmuteVoiceMode: "Mode suara bisu/suara",
        switchProject: "Ganti proyek",
        closeRemoteDesktop: "Tutup Desktop Jarak Jauh",
        exitRemoteDesktopFullscreen: "Keluar dari layar penuh",
      },
      helpNotes: {
        showKeyboardShortcuts:
          "Tersedia ketika fokus tidak berada pada bidang teks atau terminal.",
        closeRemoteDesktop:
          "Memutuskan sambungan sesi desktop jarak jauh yang terfokus.",
        exitRemoteDesktopFullscreen:
          "Membiarkan sesi desktop jarak jauh tetap terhubung.",
      },
    },
    integrations: {
      title: "Integrasi",
      docs: {
        cli: "CLI dokumen",
        openCli: "Buka CLI dokumentasi",
      },
      commandLine: {
        title: "Baris perintah",
        description: "Agen kontrol dan skrip dari terminal Anda",
        accessibilityLabel: "Pasang Amble CLI",
      },
      beta: "Beta",
      slack: {
        description: "Baca rangkaian pesan Slack yang Anda tautkan",
      },
      teams: {
        description: "Baca thread Microsoft Teams yang Anda tautkan",
      },
      discord: {
        description:
          "Baca pesan server Discord dan diskusi terdekat dari tautan",
        tokenLabel: "Bot tanda",
        tokenHint:
          "Buat bot Discord, aktifkan maksud Konten Pesan, dan instal dengan Lihat Saluran dan Baca Riwayat Pesan. Tempelkan token botnya. Menyimpan menyimpan token; akses diperiksa saat membaca tautan.",
      },
      linear: {
        description:
          "Izinkan agen membaca terbitan Linear tertaut dan komentarnya. Pisahkan dari koneksi Tasks.",
        tokenLabel: "Kunci pribadi API",
        tokenHint:
          "Buat kunci API pribadi di Linear Pengaturan → Keamanan & akses dengan izin Baca untuk tim yang Anda perlukan. Menyimpan menyimpan kuncinya; akses diperiksa saat membaca tautan.",
      },
      github: {
        description:
          "Baca GitHub diskusi isu dan permintaan tarik dari tautan yang Anda bagikan.",
        tokenLabel: "Token akses pribadi",
        tokenHint:
          "Gunakan token terperinci untuk repositori yang Anda perlukan, dengan permintaan Masalah dan Tarik disetel ke hanya-baca. Persetujuan organisasi mungkin diperlukan. Koneksi ini terpisah dari proses masuk GitHub CLI.",
      },
      notion: {
        description:
          "Baca ringkasan proyek Notion dan halaman referensi dari tautan yang Anda bagikan.",
        tokenLabel: "Token koneksi internal",
        tokenHint:
          "Buat koneksi Notion internal dengan konten Baca diaktifkan, lalu tambahkan ke setiap halaman melalui menu Koneksi halaman. Tempelkan tokennya di sini; hanya halaman bersama yang dapat dibaca.",
      },
      connection: {
        setupGuide: "Panduan pengaturan",
        openSetupGuide: "Buka panduan pengaturan {{provider}}",
        tokenLabel: "Token akses",
        tokenPlaceholder: "Tempelkan token akses Anda",
        showToken: "Tunjukkan tandanya",
        hideToken: "Sembunyikan token",
        tokenHint:
          "Tempelkan token yang dapat digunakan host untuk membaca pesan.",
        save: "Simpan",
        saving: "Penghematan...",
        saveFailed: "Tidak dapat menyimpan token.",
        updateHost: "Perbarui host untuk mengelola integrasi.",
        saved: "Kredensial disimpan",
        connected: "Terhubung",
        notConnected: "Tidak terhubung",
        connect: "Menghubungkan",
        replace: "Ganti token",
        disconnect: "Memutuskan",
        removeFailed: "Tidak dapat memutuskan sambungan.",
      },
      talkToAmble: "Bicaralah dengan Amble",
      connectedServices: "Layanan yang terhubung",
      workInProgress: "Pekerjaan sedang berlangsung",
    },
    permissions: {
      title: "Izin",
      microphone: "Mikropon",
      refresh: "Muat ulang",
      refreshing: "Menyegarkan...",
      refreshAccessibility: "Segarkan izin desktop",
      actions: {
        granted: "Diberikan",
        request: "Meminta",
        requesting: "Meminta...",
      },
    },
    host: {
      password: {
        guidance:
          "Hapus host ini dan tambahkan lagi dengan kata sandi yang diminta daemon ini.",
      },
      appearance: {
        title: "Tampilan",
        name: {
          label: "Nama",
        },
        icon: {
          label: "Ikon",
          accessibilityLabel: "Ikon, {{value}}",
          auto: "otomatis",
          autoDetected: "Otomatis ({{icon}})",
          options: {
            server: "pelayan",
            laptop: "laptop",
            desktop: "Desktop",
            mini: "Mini",
            workstation: "stasiun kerja",
            cloud: "Awan",
            container: "Wadah",
            board: "PC papan tunggal",
            terminal: "Terminal",
            automatic: "Otomatis (OS)",
            macos: "macOS",
            windows: "Windows",
            linux: "Linux",
            monitor: "Desktop",
          },
          autoSystem: "Otomatis (cocok dengan sistem komputer ini)",
          upload: "Unggah milik Anda sendiri…",
          uploadHint: "Satu file .ico, maksimal 1 MB",
          replace: "Ganti gambar…",
          remove: "Hapus gambar",
          uploaded: "Ikon yang diunggah",
          uploading: "Mengunggah…",
          errors: {
            HOST_ICON_INVALID:
              "Pilih satu file .ico yang valid. (HOST_ICON_INVALID)",
            HOST_ICON_TOO_LARGE:
              "Pilih file .ico yang lebih kecil dari 1 MB. (HOST_ICON_TOO_LARGE)",
            HOST_ICON_UPLOAD_FAILED:
              "Tidak dapat mengunggah ikon. Coba lagi. (HOST_ICON_UPLOAD_FAILED)",
          },
        },
        color: {
          label: "Warna",
          accessibilityLabel: "Warna, {{value}}",
          options: {
            none: "default",
            violet: "Ungu",
            sky: "Langit",
            emerald: "Zamrud",
            orange: "Oranye",
            pink: "Merah Muda",
            indigo: "Nila",
            teal: "teal",
            red: "Merah",
            amber: "Amber",
            blue: "Biru",
          },
        },
        badge: {
          label: "Lencana bilah sisi",
          accessibilityLabel: "Lencana bilah sisi, {{value}}",
          options: {
            name: "Nama",
            icon: "Hanya ikon",
            hidden: "Disembunyikan",
          },
        },
        preview: {
          workspaceName: "ruang kerja saya",
          hidden: "Tersembunyi: tidak ada lencana di sidebar.",
          rowOff: "Label komputer tidak aktif untuk baris sidebar.",
          singleHost: "Ditampilkan setelah sidebar memiliki komputer kedua.",
          label: "Pratinjau",
        },
      },
      notFound: "Tuan rumah tidak ditemukan",
      badges: {
        relay: "Menyampaikan",
        local: "Lokal",
        remoteSsh: "Jarak Jauh SSH",
      },
      connectionKinds: {
        local: "Lokal",
        relay: "Menyampaikan",
        tailscale: "Tailscale",
        ssh: "SSH",
        direct: "Langsung",
        routed: "Melalui",
      },
      connections: {
        title: "Koneksi",
        removeTitle: "Hapus koneksi",
        removeMessage: "Hapus {{name}}? Hal ini tidak dapat dibatalkan.",
        removeAction: "Hapus",
        removeErrorTitle: "Galat",
        removeErrorMessage: "Tidak dapat menghapus koneksi",
        timeout: "Batas waktu",
        actions: "{{name}} tindakan",
      },
      pairDevices: {
        rowTitle: "Pasangkan perangkat",
        title: "Pasangkan perangkat",
        rowHint:
          "Pindai kode QR atau salin tautan untuk menghubungkan ponsel Anda ke host ini",
      },
      skills: {
        sectionTitle: "Skill",
        title: "Amble keterampilan",
        description:
          "Instal paket bantuan, plugin, dan keterampilan orkestrasi",
        docs: "Skill",
        openDocs: "Buka dokumentasi keterampilan",
        unavailable:
          "Hubungkan ke host ini untuk mengelola keterampilan orkestrasi",
        unsupported:
          "Perbarui host ini untuk mengelola keterampilan orkestrasi",
        statusFailed: "Tidak dapat memeriksa status keterampilan orkestrasi.",
        updateFailed: "Tidak dapat memperbarui keterampilan orkestrasi.",
        uninstallFailed:
          "Tidak dapat menghapus instalasi keterampilan orkestrasi.",
        saveSelectionFailed:
          "Tidak dapat menyimpan pilihan keterampilan orkestrasi.",
        updateAvailable: "Pembaruan tersedia",
        updateTitle: "Perbarui keterampilan Amble?",
        uninstallTitle: "Copot skill Amble?",
        uninstallMessage:
          "Menghapus semua keterampilan orkestrasi Amble dari ~/.agents, ~/.claude, ~/.codex di host ini.",
        choose: "Pilih keterampilan",
        chooseAll: "Semua keterampilan",
        chooseAllHint:
          "Tetap pasang setiap keterampilan yang dibundel, termasuk yang ditambahkan nanti.",
        chooseList: "Bunketerampilan yang dikuasai",
        chooseEmpty: "Tuan rumah ini tidak memiliki keahlian apa pun.",
        removeTitle: "Hapus keterampilan yang tidak dipilih?",
        removeMessage:
          "{{skills}} akan dihapus dari ~/.agents, ~/.claude, ~/.codex, dan ~/.gemini/config di host ini. Apa pun yang Anda tambahkan ke dalam folder keterampilan itu juga akan dihapus.",
        saveFailed: "Tidak dapat menyimpan pilihan keahlian Anda.",
        actions: {
          update: "Perbarui",
          working: "Bekerja...",
          remove: "Hapus",
          uninstall: "Copot pemasangan",
          save: "Simpan",
          saving: "Penghematan...",
          cancel: "Batalkan",
          install: "Pasang",
          installing: "Memasang...",
          installed: "Terpasang",
        },
        operations: {
          add: "Tambahkan keterampilan",
          update: "Perbarui keterampilan",
          delete: "Hapus keterampilan",
        },
        catalog: {
          title: "Skill",
          scope:
            "Keterampilan yang dipasang dan digabungkan pada {{computer}}. Folder keterampilan proyek berada di luar tampilan seluruh komputer ini.",
          scopeProjects:
            "Keterampilan di {{computer}} dan dalam proyek terdaftarnya. Keterampilan proyek berlaku untuk agen yang bekerja di proyek itu.",
          projectLabel: "Proyek: {{project}}",
          computerLabel: "Komputer: {{computer}}",
          unsupported:
            "Perbarui komputer ini untuk menelusuri dan mengedit keterampilan.",
          offline: "Hubungkan ke komputer ini untuk melihat keahliannya.",
          offlineDraft:
            "Komputer ini sedang offline. Draf keterampilan Anda yang belum disimpan akan dikembalikan saat tersambung kembali.",
          ownerOnly:
            "Hanya orang-orang dengan Akses Penuh yang dapat menelusuri keterampilan di seluruh hostnya.",
          search: "Cari skill",
          refresh: "Muat ulang",
          clearSearch: "Hapus pencarian keterampilan",
          allProviders: "Semua agen",
          providerFilter: "Filter keterampilan berdasarkan agen: {{provider}}",
          resultCount: "{{shown}} dari {{total}} keterampilan",
          resetFilters: "Hapus filter",
          noResults: "Tidak ada keahlian yang cocok dengan filter ini.",
          loading: "Memuat keterampilan…",
          loadFailed: "Tidak dapat memuat keterampilan dari komputer ini.",
          missing:
            "Keterampilan ini tidak lagi tersedia di komputer ini. Segarkan daftarnya.",
          empty: "Tidak ada keterampilan yang cocok di komputer ini.",
          choose: "Pilih keterampilan untuk membaca instruksinya.",
          bundled: "Amble dibundel",
          userOwned: "Milik pengguna",
          projectOwned: "Milik proyek",
          installed: "Terpasang",
          available: "Tersedia",
          detailMeta: "{{source}} · {{providers}}",
          instructions: "Instruksi keterampilan",
          files: "File terkait: {{files}}",
          none: "Tidak Ada",
          readOnlyAccess:
            "Koneksi Anda dapat membaca keterampilan tetapi tidak dapat mengubahnya.",
          managedHint:
            "Buninstruksi yang dipimpin dikelola oleh Amble. Hapus keterampilan ini dari agen atau edit salinan keterampilan Anda sendiri.",
          edit: "Sunting instruksi",
          reload: "Muat ulang terbaru",
          unsavedDraft:
            "Simpan atau batalkan draf Anda sebelum memilih keahlian lain.",
          saveFailed:
            "Tidak dapat menyimpan instruksi keterampilan. Draf Anda masih ada di sini.",
          conflict:
            "Keterampilan ini diubah di komputer. Draf Anda masih ada di sini; Muat ulang yang terbaru akan membuangnya dan membuka versi saat ini.",
          removeConflict:
            "Keterampilan ini diubah di komputer. Segarkan sebelum menghapusnya.",
          removeTitle: "Hapus {{name}}?",
          removeManagedEffect:
            "Hapus {{name}} dari folder keterampilan agen yang dikelola Amble di {{computer}}. Salinan katalog yang dibundel masih ada. Tuan rumah akan mengonfirmasi setiap folder yang akan dihapusnya.",
          removeUserEffect:
            "Hapus SKILL.md {{name}} pada {{computer}}. File pendampingnya tetap berada di folder keterampilan.",
          removeProjectEffect:
            "Hapus SKILL.md {{name}} dari proyek {{project}} pada {{computer}}. File pendampingnya tetap berada di folder keterampilan.",
          removeFailed:
            "Tidak dapat menghapus keterampilan tersebut. Segarkan dan coba lagi.",
        },
        updateFallback: "Sinkronkan keahlian yang dibundel ke host ini.",
      },
      tools: {
        instructionsTitle: "instruksi",
        toolsTitle: "Alat agen",
        pluginNote:
          "Alat yang ditambahkan oleh plugin juga mengikuti alat Aktifkan",
        updateHostForGroups:
          "Perbarui host ini untuk mengonfigurasi grup alat individual",
        groups: {
          orchestration: {
            title: "Orkestrasi",
            hint: "Kelola ruang kerja, agen, terminal, dan skrip",
          },
          schedules: {
            title: "Jadwal",
            hint: "Buat dan kelola jadwal dan detak jantung",
          },
          changeRequests: {
            title: "PR menonton",
            hint: "Tonton permintaan tarik dan gabungkan permintaan pembaruan",
          },
          browser: {
            title: "Peramban",
            hint: "Kontrol Amble tab browser, termasuk status login. Aktifkan hanya untuk agen yang Anda percaya.",
          },
        },
      },
      orchestration: {
        title: "Orkestrasi",
        unavailable: "Hubungkan ke host ini untuk mengelola orkestrasi",
        enableTools: {
          title: "Aktifkan alat Amble",
          hint: "Agen akan dapat mengelola pohon kerja, agen, dan jadwal",
          accessibilityLabel: "Suntikkan alat Amble.",
          updateFailed: "Tidak dapat memperbarui alat.",
        },
        systemPrompt: {
          title: "Perintah Sistem",
          hint: "Menambahkan prompt sistem ke semua agen",
          sheetTitle: "Tambahkan perintah sistem",
          accessibilityLabel: "Tambahkan perintah sistem",
          placeholder: "Selalu buat balasan singkat.",
          edit: "Edit",
          reset: "Atur ulang",
          save: "Simpan",
          saving: "Penghematan...",
        },
      },
      agents: {
        unavailable: "Hubungkan ke host ini untuk mengelola agen",
        resumeOnStartup: {
          title: "Lanjutkan agen setelah restart",
          info: "Buka kembali agen yang bekerja ketika host berhenti dan kirimkan perintah resume. Berlaku setelah restart dan crash dengan baik.",
          hint: "Lanjutkan pekerjaan yang terputus secara otomatis.",
          prompt: "Lanjutkan perintah",
          edit: "Edit",
          editAccessibilityLabel: "Edit perintah",
        },
        idleRuntimeCleanup: {
          title: "Lepaskan agen yang menganggur",
          hint: "Kosongkan memori setelah satu jam tidak aktif.",
          info: "Menghentikan proses agen sambil mempertahankan percakapannya. Kirim pesan untuk melanjutkan.\n\nPekerjaan aktif, pemberitahuan yang tertunda, dan pemeriksaan keamanan penyedia mencegah pembersihan.",
        },
      },
      workspaces: {
        unavailable: "Hubungkan ke host ini untuk mengelola ruang kerja",
      },
      terminalProfiles: {
        unavailable: "Hubungkan ke host ini untuk mengelola profil terminal",
        sectionTitle: "Profil terminal",
        editProfile: "Sunting profil",
        addProfileTitle: "Tambahkan profil terminal",
        editProfileTitle: "Edit profil terminal",
        namePlaceholder: "Claude Kode",
        commandPlaceholder: "claude",
        argsPlaceholder: "--berbahaya-lewati-izin",
        nameLabel: "Nama",
        commandLabel: "Perintah",
        argsLabel: "Argumen",
        nameRequired: "Nama wajib diisi",
        commandRequired: "Diperlukan perintah",
        argsHint: "Spaceargumen yang dipisahkan diteruskan ke perintah",
        saving: "Penghematan...",
        remove: "Hapus",
        removeConfirmTitle: "Hapus profil?",
        removeConfirmMessage: 'Hapus "{{name}}"?',
        moveUp: "Pindah ke atas",
        moveDown: "Pindah ke bawah",
        save: "Simpan",
        emptyState:
          "Belum ada profil. Tambahkan satu untuk meluncurkan terminal dengan perintah tertentu.",
      },
      agentProfiles: {
        sectionTitle: "Profil agen",
        sectionDescription:
          "Simpan pengaturan agen yang dapat Anda pilih dengan cepat dan dapat digunakan agen untuk mendelegasikan pekerjaan",
        unavailable: "Hubungkan ke host ini untuk mengelola profil agen",
        unsupported:
          "Host ini menjalankan daemon yang belum mendukung profil agen",
        emptyState:
          "Belum ada profil. Tambahkan satu untuk memulai agen dari penyedia dan model yang disimpan.",
        addProfileTitle: "Tambahkan profil agen",
        newProfile: "Profil baru",
        editProfile: "Sunting profil",
        editProfileTitle: "Edit profil agen",
        nameLabel: "Nama",
        namePlaceholder: "UI berfungsi",
        iconLabel: "Ikon",
        noIcon: "Tidak Ada",
        providerLabel: "Penyedia",
        providerPlaceholder: "Pilih penyedia",
        noProviders: "Tidak ada penyedia yang tersedia di host ini",
        modelLabel: "Model",
        noModels: "Penyedia ini tidak memiliki model untuk dipilih",
        modeLabel: "Mode",
        noModes: "Penyedia ini tidak memiliki mode untuk dipilih",
        thinkingLabel: "Berpikir",
        noThinkingOptions: "Model ini tidak memiliki tingkat pemikiran",
        featuresLabel: "Fitur",
        featureCount: "{{count}} fitur",
        featureCountOne: "fitur {{count}}",
        systemPromptLabel: "Perintah sistem",
        systemPromptPlaceholder:
          "Fokus pada tata letak, aksesibilitas, dan token desain.",
        systemPromptHint: "Hanya berlaku untuk agen baru",
        notesLabel: "Kapan harus digunakan",
        notesPlaceholder:
          "Gunakan untuk pekerjaan UI — komponen, tata letak, dan token desain.",
        notesHint: "Memberi tahu agen kapan harus memilih profil ini",
        save: "Simpan",
        saving: "Penghematan...",
        remove: "Hapus",
        removeConfirmTitle: "Hapus profil?",
        removeConfirmMessage: 'Hapus "{{name}}"?',
        moveUp: "Pindah ke atas",
        moveDown: "Pindah ke bawah",
        searchPlaceholder: "Cari profil",
        clearSearch: "Hapus pencarian",
        noSearchMatches: 'Tidak ada profil yang cocok dengan "{{query}}"',
        noRoutingNote: "Tidak ada catatan",
        duplicate: "Duplikat",
        copyName: "{{name}} (salinan)",
        moveToTop: "Pindah ke atas",
        profileActions: "Tindakan untuk {{name}}",
        reorderProfile: "Susun ulang {{name}}",
        previousProfile: "Profil sebelumnya",
        nextProfile: "Profil berikutnya",
        chooseModelPlaceholder: "Pilih model",
        searchModelsPlaceholder: "Model pencarian",
        chooseModelSubtitle: "Pilih model",
        customizeSettings: "Sesuaikan pengaturan",
        addRoutingNoteShort: "Tambahkan catatan",
        providerOptionsLabel: "{{provider}} pilihan",
        discardTitle: "Hapus perubahan?",
        discardMessage: "Anda belum menyimpan perubahan pada profil ini.",
        discardConfirm: "Buang",
        columns: {
          profile: "Profil",
          runtime: "Model & waktu proses",
          whenToUse: "Kapan harus digunakan",
        },
      },
      daemon: {
        runtimeTitle: "Waktu proses agen",
        rename: {
          editLabel: "Edit label",
          title: "Ganti nama tuan rumah",
          placeholder: "Tuan rumah saya",
          submit: "Ganti Nama",
          unsupported:
            "Versi Amble komputer ini tidak dapat mengganti namanya di jaringan. Perbarui Amble di komputer itu, lalu coba lagi.",
          offlineNote:
            "Berganti nama di sini. Komputer ini offline, jadi namanya di jaringan tidak diubah.",
        },
        restart: {
          title: "Mulai ulang daemon",
          hint: "Mulai ulang proses daemon. Aplikasi akan terhubung kembali secara otomatis",
          confirm: "Mulai ulang",
          confirmTitle: "Mulai ulang {{name}}",
          confirmMessage:
            "Ini akan memulai ulang daemon. Agen yang menjalankannya akan terus berjalan; aplikasi akan terhubung kembali secara otomatis.",
          restarting: "Memulai ulang...",
          unableToReconnectTitle: "Tidak dapat menyambung kembali",
          unableToReconnectMessage:
            "{{name}} tidak kembali online. Harap verifikasi bahwa sudah dimulai ulang.",
          unavailableTitle: "Tuan rumah tidak tersedia",
          unavailableMessage:
            "Host ini tidak terhubung. Tunggu hingga online sebelum memulai ulang.",
          offlineTitle: "Tuan rumah secara offline",
          offlineMessage:
            "Tuan rumah ini sedang offline. Amble menyambung kembali secara otomatis-tunggu hingga kembali online sebelum memulai ulang.",
          requestFailedTitle: "Galat",
          requestFailedMessage:
            "Gagal mengirim permintaan mulai ulang. Amble menyambung kembali secara otomatis-coba lagi setelah host terlihat online.",
          closeTerminals: "Mulai ulang dan tutup terminal",
          closeTerminalsHint:
            "Mulai ulang dan tutup juga setiap terminal yang berjalan di host ini.",
          closeTerminalsConfirmMessage:
            "Ini akan memulai ulang daemon dan menutup semua terminal di dalamnya, mengakhiri program yang berjalan di dalamnya. Aplikasi akan terhubung kembali secara otomatis.",
          dialogFailedMessage:
            "Tidak dapat membuka dialog konfirmasi mulai ulang.",
        },
        update: {
          desktopManagedHint:
            "Daemon ini dikelola oleh Amble Desktop. Perbarui Amble Desktop pada host.",
          title: "Perbarui daemon",
          hint: "Perbarui daemon ke versi terbaru dan mulai ulang",
          confirm: "Perbarui",
          confirmTitle: "Perbarui {{name}}",
          confirmMessage:
            "Ini akan memperbarui daemon ke versi terbaru dan memulai ulang. Agen yang berjalan akan terganggu sebentar.",
          updating: "Memperbarui...",
          phaseStarting: "Mempersiapkan pembaruan...",
          phaseDownloading: "Mengunduh paket...",
          phaseInstalling: "Memasang...",
          phaseComplete: "Pembaruan selesai, memulai ulang...",
          unableToReconnectTitle: "Tidak dapat menyambung kembali",
          unableToReconnectMessage:
            "{{name}} tidak kembali online setelah memperbarui. Harap verifikasi daemon dimulai ulang.",
          unavailableTitle: "Tuan rumah tidak tersedia",
          unavailableMessage:
            "Host ini tidak terhubung. Tunggu hingga online sebelum memperbarui.",
          offlineTitle: "Tuan rumah secara offline",
          offlineMessage:
            "Tuan rumah ini sedang offline. Tunggu hingga kembali online sebelum memperbarui.",
          requestFailedTitle: "Pembaruan gagal",
          requestFailedMessage: "Gagal memperbarui daemon: {{error}}",
          dialogFailedMessage:
            "Tidak dapat membuka dialog konfirmasi pembaruan.",
        },
        dangerZone: "Zona bahaya",
        remove: {
          title: "Hapus tuan rumah",
          localTitle: "Hapus koneksi localhost",
          hint: "Menghapus host ini dan koneksi tersimpannya dari perangkat ini",
          localHint:
            "Menghapus localhost dari perangkat ini dan menghentikan daemon bawaan",
          localConfirmTitle: "Hapus koneksi localhost dan hentikan daemon?",
          confirmMessage:
            "Hapus {{name}}? Ini akan menghapus koneksi tersimpannya.",
          localConfirmMessage:
            "Tindakan ini akan menghapus koneksi localhost, mematikan manajemen daemon bawaan, dan menghentikan daemon terkelola. Host jarak jauh tetap terhubung.",
          errorTitle: "Galat",
          errorMessage: "Tidak dapat menghapus host",
          localErrorMessage: "Tidak dapat menghapus koneksi localhost",
        },
        repair: {
          title: "Memperbaiki",
          hint: "Amble terus mencoba ulang sendiri. Pemeriksaan perbaikan sekarang: ia memeriksa ulang alamat tersimpan komputer ini dan, untuk komputer yang dipasangkan dengan akun, menyegarkan cara mencapainya.",
          action: "Memperbaiki",
          repairing: "Memperbaiki...",
          retryIn: "Coba lagi dalam {{seconds}}dtk",
          connected: "Terhubung melalui {{route}}.",
          connectedLatency: "Terhubung melalui {{route}} ({{latency}}).",
          unknownRoute: "alamat yang disimpan",
          passwordRequired:
            "Komputer ini memerlukan kata sandi untuk terhubung.",
          incorrectPassword: "Kata sandi yang disimpan tidak diterima.",
          stillOffline:
            "Masih offline. Periksa apakah komputer dalam keadaan hidup dan Amble sedang berjalan.",
          error: "Perbaikan gagal: {{message}}",
        },
      },
      peerConsent: {
        sectionTitle: "Koordinasi rekan",
        sectionHint:
          "Mati secara default. Komputer yang terhubung dapat mengoordinasikan agen dengan host ini. Berpotensi berbahaya: agen mereka dapat bertindak di sini tanpa pengawasan, jadi hanya sambungkan komputer yang Anda kendalikan.",
        enableTitle: "Izinkan koordinasi rekan",
        enableHint:
          "Komputer lain dapat berkoordinasi dengan host ini setelah Anda menerimanya",
        devicesTitle: "Perangkat",
        devicesEmpty: "Belum ada komputer lain yang terhubung ke aplikasi ini.",
        statusConnected: "Terhubung",
        statusPending: "Menunggu penerimaan Anda",
        connect: "Menghubungkan",
        accept: "Menerima",
        decline: "Tolak",
        remove: "Memutuskan",
        warning:
          "Berpotensi berbahaya: komputer yang terhubung memungkinkan agen satu sama lain berinteraksi tanpa pengawasan. Botjam komputer harus menerima koneksi.",
        requestToastTitle: "{{host}} ingin terhubung",
        acceptedTitle: "Koneksi diterima",
        acceptedBody:
          "Terima permintaan pada {{host}} untuk menyelesaikan koneksi.",
        removedTitle: "Koneksi dihapus",
        declined: "Permintaan koneksi ditolak.",
        acceptFailed:
          "Permintaan tidak lagi tersedia. Minta komputer lain untuk terhubung kembali.",
        connectFailed:
          "Tidak dapat mencapai {{host}}. Itu harus online untuk menerima permintaan.",
        saveFailed: "Tidak dapat memperbarui pengaturan koordinasi rekan.",
        auditTitle: "Aktivitas teman sebaya",
        auditRefresh: "Muat ulang",
        auditEmpty: "Belum ada aktivitas rekan.",
        offline: "Komputer ini sedang offline.",
        failed: "Tuan rumah menolak permintaan tersebut.",
      },
      modelOrchestration: {
        crossHost: {
          statusOnline: "Terhubung",
          statusOffline: "Luring",
          sectionTitle: "Perangkat yang terhubung",
          empty:
            "Pasangkan komputer lain untuk mendelegasikan pekerjaan di seluruh perangkat",
          approvalRequired: "Membutuhkan akses",
          coordinatorBadge: "koordinator",
          enable: "Delegasikan ke {{host}}",
          noProviders: "Hubungkan penyedia di {{host}} untuk memilih model",
          offlineHint: "{{host}} tidak terhubung saat ini",
          addModel: "Tambahkan model sub-agen",
          removeModel: "Hapus sub-agen {{model}} pada {{host}}",
          unavailable: "{{model}} tidak ada dalam katalog penyedia {{host}}",
          workspaceOn: "Ruang kerja di {{host}}",
          sectionHint:
            "Delegasikan pekerjaan ke agen di komputer Anda yang lain yang terhubung",
        },
        saveError: "Tidak dapat menyimpan pengaturan orkestrasi",
        crossHostTask: {
          open: "Jalankan tugas",
          openHint: "Mulai agen di setiap perangkat yang dipilih",
          title: "Jalankan di seluruh perangkat",
          run: "Jalankan",
          running: "Mulai...",
          failed: "Gagal: {{message}}",
          plannedWork: "Pekerjaan yang direncanakan",
          workerLimit:
            "Hapus model subagen agar tetap berada dalam batas pengoperasian",
          resultsTitle: "Hasil",
          resultRefresh: "Segarkan hasil",
          resultStatus: "Status: {{status}}",
          resultChanges: "File yang diubah",
          resultNoChanges: "Tidak ada perubahan file",
          resultOpen: "Buka obrolan",
          resultOffline: "Host offline — hanya status",
          conflictTitle: "Perangkat lain berfungsi di sini",
          conflictRow:
            "{{host}} memegang {{claims}} klaim aktif pada repo dan cabang ini",
          conflictHint:
            "Melanjutkan dapat menyebabkan pengeditan yang tumpang tindih. Amble tidak pernah bergabung secara otomatis.",
          conflictConfirm: "Lanjutkan saja",
          problem: {
            "host-not-selected": "perangkat tidak dipilih",
            "host-disconnected": "perangkat tidak terhubung",
            "empty-prompt": "tugas kosong",
            "missing-model": "tidak ada model sub-agen",
            "missing-workspace": "tidak ada ruang kerja yang dipilih",
          },
          taskLabel: "Tugas",
          taskPlaceholder: "Jelaskan apa yang harus dilakukan komputer",
          workspaceLabel: "Ruang kerja",
          chooseWorkspace: "Pilih ruang kerja",
          noWorkspace: "Tidak ditemukan ruang kerja di perangkat ini",
          noTargets: "Nyalakan setidaknya satu komputer di bawah.",
          taskRequired: "Jelaskan apa yang harus dilakukan komputer",
          targetsUnavailable:
            "Hubungkan atau setujui setiap komputer yang Anda nyalakan",
          startOnComputers_one: "Mulai di 1 komputer",
          startOnComputers_other: "Mulai di {{count}} komputer",
          dispatched: "Agen dimulai",
          coordinatorGroupTitle: "Koordinator",
          computersGroupTitle: "Komputer melakukan pekerjaan",
          computersGroupHint:
            "Setiap komputer yang Anda nyalakan menjalankan bagiannya dengan model dan ruang kerjanya sendiri",
          planningTitle: "Bagaimana cara membaginya",
          planningHint:
            "Koordinator membaca tugas Anda dan membaginya ke komputer-komputer di bawah",
          splitOrchestrate: "Rencana koordinator",
          splitBroadcast: "Tugas yang sama di mana-mana",
          broadcastHint: "Setiap komputer di bawah mendapat tugas yang sama",
          planningUnavailable:
            "Aktifkan orkestrasi dan pilih model orkestrator untuk membagi pekerjaan secara otomatis",
          planningWorkspace: "Ruang kerja koordinator di {{host}}",
          planning: "Perencanaan...",
          plan: "Rencana",
          runPlan: "Jalankan rencana",
          retryFailed: "Coba lagi subagen yang belum selesai",
          runComplete: "Jalankan selesai",
          runCompleteHint: "Mulai proses lagi untuk mengirimkannya lagi",
          newRun: "Mulai lari lagi",
          clearPlan: "Rencana yang jelas",
          orchestratorUnavailable: "Komputer koordinator tidak terhubung",
          orchestratorWorkspaceRequired: "Pilih ruang kerja koordinator",
          planInvalid: "Rencana koordinator tidak dapat digunakan",
          planUnavailable: "Perencanaan gagal: {{message}}",
          orchestratorHostLabel: "Komputer koordinator",
          orchestratorHostHint:
            "Komputer yang terhubung mana yang merencanakan pekerjaan",
          mainModelLabel: "Model koordinator",
          chooseMainModel: "Pilih model di komputer ini",
          mainModelUnavailable:
            "Model ini tidak tersedia pada komputer yang dipilih",
          workerCount_one:
            "{{count}} pembantu di {{computers}} komputer · batas {{limit}}",
          workerCount_other:
            "{{count}} pembantu di {{computers}} komputer · batas {{limit}}",
          saveToSettings: "Simpan sebagai default",
          workerDropped:
            "Seorang pekerja tidak dapat memulai; perangkat lain tetap berjalan.",
        },
        sectionTitle: "Orkestrasi model",
        description:
          "Satu model merencanakan dan menyerahkan sebagian pekerjaannya ke model lain yang Anda pilih.",
        loading: "Memuat pengaturan orkestrasi...",
        enableTitle: "Gunakan orkestrasi model",
        enableHint:
          "Delegasi orkestrator bekerja pada model sub-agen yang dipilih",
        autoSelectModelsTitle: "Pilih model per tugas",
        autoSelectModelsHint:
          "Mungkin menggunakan lebih banyak penggunaan orkestra untuk perencanaan ekstra.",
        orchestratorTitle: "Model orkestrator",
        orchestratorHint:
          "Merencanakan pekerjaan dan memutuskan apa yang akan diserahkan.",
        subAgentsTitle: "Model sub-agen",
        subAgentsHint: "Model yang dapat mengambil bagian dari pekerjaan.",
        noProviders: "Hubungkan penyedia untuk memilih model",
        modelUnavailable: "{{model}} tidak ada dalam katalog penyedia",
        clear: "Jernih",
        clearOrchestrator: "Model orkestrator yang jelas",
        removeSubAgent: "Hapus sub-agen {{model}}",
      },
      remoteDesktop: {
        apps: {
          browseTitle: "Jelajahi Aplikasi",
          browseSearch: "Telusuri aplikasi...",
          browseLoading: "Mencari aplikasi di host ini...",
          browseEmpty:
            "Tidak ada aplikasi terpasang yang ditemukan di host ini.",
          browseNoMatches:
            "Tidak ada aplikasi yang cocok dengan penelusuran Anda.",
          browseUnsupported:
            "Penjelajahan aplikasi tidak tersedia di host ini.",
          browseError: "Tidak dapat mencantumkan aplikasi di host ini.",
          browseRetry: "Coba Lagi",
          title: "Aplikasi yang dapat dialirkan",
          projectsLabel: "Proyek",
          projectsHint:
            "Tempat aplikasi ini muncul di pratinjau proyek. Akses streaming tetap sama.",
          allProjects: "Semua proyek",
          selectedProjects: "Proyek terpilih",
          searchProjects: "Cari proyek",
          noProjects: "Tidak ada proyek yang cocok di komputer ini.",
          chooseProject:
            "Pilih setidaknya satu proyek, atau pilih Semua proyek.",
          unavailableProjectName: "Proyek tidak tersedia",
          unavailableProjectHint:
            "ID Tersimpan {{id}}. Hapus centang untuk menghapusnya.",
          clearProjectSearch: "Hapus pencarian proyek",
          selectedCount_one: "{{count}} dipilih",
          selectedCount_other: "{{count}} dipilih",
          scopeLabel: "Proyek: {{scope}}",
          scopeOtherProjects: "Hanya proyek lain saja",
          scopeMore_one: "+{{count}} lagi",
          scopeMore_other: "+{{count}} lagi",
          scopeUnavailable_one: "{{count}} proyek tidak tersedia",
          scopeUnavailable_other: "{{count}} proyek tidak tersedia",
          empty:
            "Belum ada aplikasi yang dapat dialirkan. Tambahkan aplikasi untuk mengalirkannya.",
          edit: "Edit",
          addTitle: "Tambahkan aplikasi yang dapat dialirkan",
          editTitle: "Edit aplikasi yang dapat dialirkan",
          kindLabel: "Jenis",
          targetLabel: "Target",
          targetHintUnity:
            "Paket aplikasi, peluncur, atau dapat dieksekusi di host",
          targetHintFile: "Target file atau perintah pada host",
          browseAction: "Jelajahi Aplikasi",
          labelLabel: "Label",
          save: "Simpan",
          removeTitle: "Hapus aplikasi yang dapat dialirkan?",
          removeMessage: 'Hapus "{{name}}"?',
          removeConfirm: "Hapus",
          unavailableProject: "Proyek tidak tersedia ({{id}})",
        },
        liveStatus: {
          checking: "Memeriksa ketersediaan layar…",
          connect: "Hubungkan untuk memeriksa berbagi layar",
          failed: "Pemeriksaan layar gagal",
          busy: "Layar sedang digunakan",
          ready: "Berbagi layar siap",
          permission: "Izin layar diperlukan",
          disconnected: "Berbagi layar terputus",
          noScreens: "Tidak ada layar yang tersedia",
          unsupported: "Berbagi layar tidak didukung",
          denied: "Akses desktop ditolak",
          unavailable: "Layar tidak tersedia",
          connected: "Terhubung",
          offline: "Luring",
        },
        unavailableOffline:
          "Hubungkan ke host ini untuk mengelola desktop jarak jauh",
        unavailableNotInstalled:
          "Aplikasi jarak jauh tidak tersedia di host ini",
        errors: {
          saveTitle: "Tidak dapat menyimpan pengaturan desktop jarak jauh",
          connectionBusy:
            "Sambungan ke komputer ini telah diatur ulang sebelum perubahan disimpan. Tidak ada yang berubah. Tunggu sebentar dan coba lagi. Kode dukungan: {{code}}",
        },
      },
      cliAgents: {
        title: "Proyek CLIs",
        intro:
          "Simpan CLI berdasarkan nama dan perintah, temukan alat di komputer ini, atau tautkan pekerjaan dalam sebuah proyek. Argumen dan opsi lanjutan tersedia di profil Terminal.",
        configuredTools: "Tersimpan CLIs",
        searchTools: "Proyek pencarian CLIs",
        noToolMatches:
          "Tidak ada CLI tersimpan yang cocok dengan penelusuran ini.",
        noConfiguredTools:
          "Tambahkan CLI berdasarkan nama dan perintah, atau temukan satu di komputer ini.",
        addProjectCli: "Tambahkan CLI",
        toolName: "Nama",
        commandPrefix: "Awalan perintah atau jalur yang dapat dieksekusi",
        nameRequired: "Masukkan nama untuk CLI ini (hingga 80 karakter).",
        commandRequired:
          "Masukkan satu perintah, seperti kodeks, atau jalur absolut yang dapat dieksekusi. Tambahkan argumen di profil Terminal.",
        saveFailed:
          "CLI ini tidak dapat disimpan. Entri Anda disimpan; coba lagi.",
        saving: "Menyimpan…",
        saveCli: "Simpan CLI",
        findTools: "Temukan CLIs",
        finding: "Temuan…",
        foundTools: "Ditemukan di komputer ini · tidak ditambahkan",
        findScope:
          "Memeriksa perintah umum CLI dan profil tersimpan Anda. Ditemukan berarti file yang dapat dieksekusi ada; masuk dan kesiapan tidak diperiksa.",
        findCommand: "Temukan perintah lain atau jalur yang dapat dieksekusi",
        checkCommand: "Temukan perintah",
        addFound: "Tambah",
        addNamedCli: "Tambahkan {{name}}",
        noneFound:
          "Tidak ditemukan CLI tambahan. Anda dapat mencari perintah lain atau menambahkannya secara manual.",
        findFailed:
          "CLI pencarian gagal. Pilih Temukan CLIs untuk mencoba lagi, atau tambahkan CLI secara manual.",
        findPartial: "Beberapa perintah tidak dapat diperiksa.",
        findUnsupported:
          "Perbarui Amble di komputer ini untuk menemukan CLIs. Anda masih dapat menambahkan perintah secara manual.",
        lastConnected: "Terakhir terhubung {{time}}",
        otherConnections: "Koneksi CLI lainnya",
        otherConnectionsHint:
          "Terminal terbuka Amble dan sesi AI yang didukung sebelumnya tetap tersedia di sini.",
        allProfiles: "Semua profil terminal",
        browseTools: "Proyek CLIs",
        offline: "Komputer ini sedang offline.",
        unsupported: "Komputer ini belum mendukung CLI koneksi kerja.",
        ownerOnly:
          "Hanya orang dengan Akses Penuh yang dapat menghubungkan CLI pekerjaan.",
        connectExisting: "Hubungkan agen yang ada",
        attachTerminal: "Lampirkan terminal terbuka",
        refresh: "Muat ulang",
        workspace: "Pilih proyek dan ruang kerja untuk tindakan ini",
        noWorkspace: "Buat ruang kerja sebelum menghubungkan agen.",
        scope:
          "Hanya agen di {{project}} / {{workspace}} yang dapat membaca ringkasan ini.",
        detected: "Sesi penyedia terdeteksi",
        discoveryHint:
          "Sesi Claude, Codex, OpenCode dan Pi muncul ketika penyedianya mengekspos metadata sesi lokal. Sesi yang terdeteksi bukan merupakan bukti bahwa CLI sedang berjalan.",
        noneDetected:
          "Tidak ada sesi tidak terhubung yang terdeteksi di ruang kerja ini.",
        openTerminals: "Buka terminal ruang kerja",
        terminalHint:
          "Pilih terminal yang sudah terbuka di ruang kerja ini. Amble membagikan ringkasan Anda; itu tidak membaca keluaran terminal atau mengambil kendali.",
        noOpenTerminals:
          "Tidak ada terminal yang tidak terhubung yang terbuka di ruang kerja ini.",
        discoveryPartial:
          "Beberapa penyedia tidak dapat dicari. Segarkan setelah memeriksa instalasi lokalnya.",
        profile: "Profil terminal",
        profileHint:
          "Profil tersimpan yang dipilih diluncurkan di ruang kerja ini. Proses masuk, opsi, dan izinnya tetap ada pada alat tersebut; proses terminal tidak membuktikan bahwa pekerjaan berhasil.",
        noProfile: "Tidak ada profil terminal yang dikonfigurasi.",
        setupProvider: "Instal atau masuk ke penyedia ini",
        installRequiredLocal:
          "CLI ini tidak ada di komputer yang dipilih. Selesaikan pengaturan Amble, lalu pilih Mulai lagi.",
        installRequiredRemote:
          "CLI ini tidak ada di komputer yang dipilih. Perbarui Amble di sana untuk mengaktifkan pengaturan terkelola, lalu pilih Mulai lagi.",
        toolMissing:
          "Alat ini tidak ada di komputer yang dipilih. Periksa profil terminal tersimpan dan instalasinya, lalu pilih Mulai lagi.",
        summary: "Ringkasan pekerjaan dibagikan dengan ruang kerja ini",
        summaryInputLabel: "Ringkasan pekerjaan",
        summaryPlaceholder: "Apa yang sedang dilakukan alat ini?",
        submitConnect: "Hubungkan dan bagikan pekerjaan",
        submitAttach: "Lampirkan dan bagikan pekerjaan",
        submitStart: "Mulai dan bagikan pekerjaan",
        connected: "Pekerjaan yang terhubung",
        noneConnected:
          "Tidak ada CLI pekerjaan yang terhubung ke komputer ini.",
        offlineUnavailable:
          "Pekerjaan yang terhubung tidak tersedia saat komputer ini offline.",
        offlineKnown:
          "Komputer offline. Menampilkan karya terakhir yang diketahui; statusnya mungkin telah berubah.",
        offlineStatus: "Tuan rumah offline · status terakhir yang diketahui",
        terminalOpen: "Terminal terbuka; hasil tugas tidak diketahui",
        terminalExited: "Terminal keluar; hasil tugas tidak diketahui",
        terminalMissing: "Terminal tidak tersedia; hasil tugas tidak diketahui",
        recent: "Baru-baru ini aktif",
        stale: "Basi",
        providerUnavailable: "Penyedia tidak tersedia",
        sessionMissing: "Sesi hilang",
        openTerminal: "Buka terminalnya",
        disconnect: "Memutuskan",
        disconnectTitle: "Putuskan sambungan CLI berfungsi?",
        disconnectEffect:
          "Hapus “{{task}}” dari konteks pekerjaan bersama? Ini tidak menghentikan atau mengontrol sesi atau terminal {{provider}}.",
        discoveryFailed:
          "CLI penemuan sesi gagal. Segarkan untuk mencoba lagi.",
        listFailed: "Pekerjaan CLI yang terhubung tidak dapat dimuat.",
        refreshFailed: "CLI pekerjaan tidak dapat disegarkan.",
        connectFailed: "CLI koneksi agen gagal.",
        connectSessionMissing:
          "Sesi ini tidak lagi berada di ruang kerja yang dipilih. Segarkan daftarnya.",
        terminalMissingError:
          "Terminal ini tidak lagi terbuka di ruang kerja yang dipilih. Segarkan daftarnya.",
        connectAlreadyConnected:
          "Sesi ini sudah terhubung. Segarkan daftarnya.",
        connectAlreadyManaged:
          "Sesi ini sudah menjadi agen Amble dan tidak memerlukan koneksi terpisah.",
        connectWorkspaceUnavailable:
          "Ruang kerja yang dipilih tidak tersedia. Pilih ruang kerja yang aktif.",
        launchSummaryRequired:
          "Tambahkan ringkasan pekerjaan sebelum memulai agen.",
        launchProfileMissing:
          "Profil terminal ini tidak lagi tersedia. Pilih profil lain.",
        launchProfileUnsupported: "Pilih profil terminal bernama.",
        launchUncertain:
          "Hasil peluncuran tidak pasti. Periksa kantor yang terhubung dan terminal ruang kerja sebelum mencoba lagi.",
        disconnectFailed: "CLI pekerjaan tidak dapat diputuskan.",
        lookupStatus: {
          found: "Ditemukan",
          "not-found": "Tidak ditemukan",
          unknown: "Tidak dapat memeriksa",
        },
        configuredUnverified:
          "Profil yang dikonfigurasi · instalasi tidak dicentang · tidak ada tanggal koneksi",
        startTerminal: "Mulai proyek CLI",
        untitled: "Sesi tanpa judul",
        lastActivity: "Aktivitas terakhir {{time}}",
        projectUnavailable: "Proyek tidak tersedia",
        workspaceUnavailable: "Ruang kerja tidak tersedia",
      },
      wake: {
        title: "Bangunkan komputer ini",
        allow: "Izinkan bangun jarak jauh",
        sameNetwork: "Harus berada di jaringan lokal yang sama",
        legacy:
          "Tidak ada aturan tingkat akses yang disimpan. Izin bangun per perangkat yang ada masih berlaku. Mengubah salah satu kontrol akan menggantikannya dengan aturan seluruh komputer ini.",
        loading: "Memuat pengaturan bangun…",
        unavailable:
          "Pengaturan bangun tidak tersedia. Hubungkan kembali dan coba lagi.",
        offline:
          "Komputer ini sedang offline. Sambungkan kembali untuk mengubah pengaturan bangunnya.",
        ownerOnly:
          "Hanya orang dengan Akses Penuh yang dapat mengubah pengaturan bangun.",
        saveFailed:
          "Tidak dapat menyimpan setelan bangun. Hubungkan kembali dan coba lagi. ({{code}})",
        description: "Gunakan perangkat lain di jaringan lokal yang sama.",
        setup: "Pengaturan bangun",
        setupRequired: "Izinkan perangkat ini untuk membangunkan {{computer}}.",
        setupConnect:
          "1. Masuk di setiap perangkat. Hubungkan saat komputer dalam keadaan aktif.",
        setupPermission:
          "2. Dalam Pengaturan → Ikhtisar, seseorang dengan Akses Penuh mengaktifkan Izinkan bangun jarak jauh.",
        setupLegacyPermission:
          "2. Perbarui Amble di komputer, lalu seseorang dengan Akses Penuh mengaktifkan Izinkan bangun jarak jauh di Pengaturan → Ikhtisar.",
        setupHardware:
          "3. Aktifkan Wake-on-LAN di pengaturan firmware dan adaptor jaringan komputer.",
        setupRemembered:
          "Penyiapan bertahan saat aplikasi dimulai ulang. Keluar atau menghapus akun akan menghapusnya.",
        setupSleeping:
          "Komputer yang sedang tidur tidak perlu memeriksa proses masuk.",
      },
      containersUnavailable:
        "Versi Amble komputer ini tidak memiliki layanan kontainer sementara. Perbarui Amble di komputer itu untuk menggunakan container.",
    },
    providers: {
      title: "Penyedia",
      addProvider: "Tambahkan penyedia",
      list: {
        add: "Penyedia",
        updatingTo: "Memperbarui ke {{version}}...",
      },
      detail: {
        backToProviders: "Kembali ke penyedia",
        notOnHost: "Penyedia ini tidak ada di host ini",
        enabled: "Diaktifkan",
        unavailableTitle: "{{name}} tidak tersedia",
        troubleshooting: "Pemecahan masalah",
        status: "Status penyedia",
        checked: "Diperiksa {{time}}",
        diagnosticReport: "Laporan diagnostik",
        docs: "dokumen",
        dangerZone: "Zona bahaya",
        removeHint: "Menghapus penyedia ini dari config.json",
      },
      providerDetails: "{{name}} detail penyedia",
      enableProvider: "Aktifkan {{name}}",
      unavailable: "Hubungkan ke host ini untuk melihat penyedia",
      loading: "Memuat...",
      addErrorTitle: "Tidak dapat menambahkan penyedia",
      updateErrorTitle: "Tidak dapat memperbarui penyedia",
      actions: {
        menu: "{{name}} tindakan",
        remove: "Hapus penyedia",
        removing: "Menghapus...",
        setUp: "Siapkan",
        setUpNamed: "Siapkan {{name}}",
      },
      remove: {
        confirmTitle: "Hapus {{name}}?",
        confirmMessage:
          "Ini menghapus entri penyedia dari config.json. Hal ini tidak dapat dibatalkan.",
        confirm: "Hapus",
        errorTitle: "Tidak dapat menghapus penyedia",
      },
      statuses: {
        disabled: "Dengan disabilitas",
        loading: "Memuat",
        error: "Galat",
        available: "Tersedia",
        notInstalled: "Belum terpasang",
        notCheckedWhileDisabled: "Tidak dicentang saat dinonaktifkan",
        unavailable: "Tidak tersedia",
        activated: "Diaktifkan",
      },
      models: {
        one: "1 model",
        many: "{{count}} model",
        addModel: "Tambahkan model",
        addCustomTitle: "Tambahkan model khusus",
        modelId: "ID Model",
        modelIdPlaceholder: "misalnya openai/gpt-5",
        add: "Tambah",
        adding: "Menambahkan...",
        failedToSave: "Gagal menyimpan model",
        removeModel: "Hapus {{id}}",
        searchPlaceholder: "Model pencarian",
        loading: "Memuat model...",
        retry: "Coba Lagi",
        retrying: "Mencoba lagi...",
        noSearchMatches: "Tidak ada model yang cocok dengan pencarian Anda",
        noneDetected: "Tidak ada model yang terdeteksi",
        shownInfo:
          "Model yang dicentang akan ditampilkan pertama kali di alat pilih. Pencarian masih menemukan sisanya.",
        shownCount: "Tampil ({{count}})",
        allShown: "Semua model ditampilkan",
        resetShown: "Atur ulang",
        resetShownLabel: "Tampilkan semua model di alat pilih",
        shownReset: "Menampilkan semua model",
        failedToSaveShown: "Tidak dapat menyimpan model yang ditampilkan",
        noCustom: "Tidak ada model khusus",
        title: "Model",
        custom: "Model khusus",
        updated: "Diperbarui {{time}}",
        discovered: "Ditemukan",
        hide: "Bersembunyi",
        show: "Menunjukkan",
        hideAccessibility: "Sembunyikan {{name}} dari pemilih model",
        showAccessibility: "Tampilkan {{name}} di pemilih model",
      },
      installation: {
        title: "Instalasi",
        version: "Versi",
        installed: "Terpasang",
        notInstalled: "Belum terpasang",
        install: "Pasang",
        checking: "Memeriksa...",
        failed: "Tidak dapat memeriksa instalasi ini",
        updates: "Pembaruan",
        upToDate: "Terkini",
        updateAvailable: "Pembaruan tersedia",
        updateInstructions: "Perbarui instruksi",
        update: "Perbarui",
        updating: "Memperbarui...",
        updated: "Diperbarui",
        updateFailed: "Pembaruan gagal",
        outputTruncated: "Output sebelumnya dibatalkan.",
        updatesFailed: "Tidak dapat memeriksa pembaruan",
        installInstructions: "Instal instruksi",
      },
      diagnostic: {
        title: "Diagnostik",
        button: "Diagnostik",
        refresh: "Muat ulang",
        refreshing: "Menyegarkan...",
        copyLabel: "diagnostik",
        copyAccessibility: "Salin diagnostik",
        copyFailed: "Gagal menyalin diagnostik",
        refreshAccessibility: "Segarkan diagnostik",
        refreshingAccessibility: "Diagnostik yang menyegarkan",
        running: "Menjalankan diagnostik...",
        none: "Tidak ada diagnostik yang tersedia",
        failedToFetch: "Gagal mengambil diagnostik",
        unknownError: "Kesalahan tidak diketahui",
      },
    },
    project: {
      noEditableTarget: "Proyek ini tidak dapat diedit di host ini.",
      backToProjects: "Kembali ke proyek",
      edit: {
        title: "Sunting proyek",
        name: "Nama",
        nameLabel: "Nama proyek",
        icon: "Ikon",
        chooseImage: "Pilih gambar",
        useAutomatic: "Gunakan otomatis",
        imageUrl: "Gambar atau situs web URL",
        save: "Simpan perubahan",
        savedToast: "Proyek diperbarui",
      },
      readFailures: {
        invalidTitle: "paseo.json tidak dapat diuraikan",
        invalidDescription: "Perbaiki file di disk, lalu muat ulang.",
        missingTitle: "Host ini tidak memiliki proyek ini",
        missingSingleHost:
          "Tuan rumah yang dipilih tidak memiliki catatan mengenai proyek ini.",
        transportTitle: "Tidak dapat memuat paseo.json",
        transportFallback: "Tuan rumah tidak merespons.",
        failedTitle: "Tidak dapat memuat paseo.json",
        failedDescription: "Muat ulang untuk mencoba lagi.",
      },
      worktree: {
        title: "Kait siklus hidup pohon kerja",
        info: "Perintah yang dijalankan ketika pohon kerja dibuat atau dirobohkan untuk proyek ini",
        docs: "dokumen",
        docsTooltip:
          "Lihat dokumen untuk detail lebih lanjut dan variabel lingkungan yang tersedia untuk perintah ini",
        setup: "Penyiapan",
        setupAccessibility: "Perintah pengaturan pohon kerja",
        uncommittedTitle: "Lakukan perubahan paseo.json",
        uncommittedDescription:
          "Pohon kerja baru menggunakan skrip pengaturan dari cabang dasar yang Anda pilih.",
        teardown: "Pembongkaran",
        teardownAccessibility: "Perintah pembongkaran pohon kerja",
      },
      scripts: {
        title: "Skrip",
        info: "Layanan yang berjalan lama dan perintah satu kali dapat Anda luncurkan dari agen mana pun dalam proyek ini",
        empty: "Belum ada skrip.",
        untitled: "Skrip tanpa judul",
        port: "pelabuhan {{port}}",
        menuAccessibility: "Buka menu skrip",
        removeTitle: "Hapus skrip?",
        removeMessage: "Hapus {{name}}?",
        removeFallbackName: "skrip ini",
        name: "Nama",
        command: "Perintah",
        nameAccessibility: "Nama skrip",
        commandAccessibility: "Perintah skrip",
        nameRequired: "Nama wajib diisi",
        commandRequired: "Diperlukan perintah",
        newScript: "Skrip baru",
        editScript: "Sunting {{name}}",
        runAsService: "Jalankan sebagai layanan",
        serviceHint: "Amble mengawasi proses dan menetapkan port yang tersedia",
        actions: {
          add: "Tambahkan skrip",
          edit: "Edit",
          remove: "Hapus",
        },
        nameDuplicate: "Skrip dengan nama ini sudah ada.",
      },
      metadata: {
        title: "Pembuatan metadata",
        info: "Instruksi spesifik proyek dimasukkan ke dalam perintah AI yang Amble gunakan untuk menghasilkan metadata - gunakan instruksi tersebut untuk menerapkan konvensi tim Anda seperti penamaan cabang, gaya penerapan, atau format PR",
        branchName: "Nama cabang",
        branchNamePlaceholder:
          "Awali cabang dengan feat/ atau fix/, mb/ untuk cabang pribadi",
        commitMessage: "Komit pesan",
        commitMessagePlaceholder:
          "Gunakan Komitmen Konvensional dengan cakupan",
        pullRequest: "Tarik permintaan",
        pullRequestPlaceholder:
          "Awali dengan ringkasan satu paragraf, sertakan bagian rencana Tes",
      },
      writeFailures: {
        staleTitle: "Konfigurasi diubah pada disk",
        staleDescription:
          "Muat ulang untuk mengambil paseo.json terbaru sebelum menyimpan.",
        failedTitle: "Tidak dapat menyimpan paseo.json",
        failedDescription:
          "Coba lagi, atau muat ulang versi terbaru dari disk.",
      },
      actions: {
        reload: "Muat ulang",
        tryAgain: "Coba lagi",
        save: "Simpan",
        saved: "Proyek disimpan",
        saving: "Penghematan...",
        cancel: "Batalkan",
      },
    },
    aiAgents: {
      choosePage: "Pilih halaman: {{page}}",
      subtitle:
        "Hubungkan akun model. Pilih agen yang mengerjakan proyek Anda.",
      tabs: {
        connections: "Koneksi",
        agentSoftware: "Penyedia",
        routing: "Rute",
        usage: "Penggunaan",
        experiments: "Eksperimen",
        tools: "Alat",
        toolsAndPrompts: "Alat & Anjuran",
      },
      agentSoftware: {
        yourAgents: "Agen Anda",
        yourAgentsHint:
          "Agen adalah alat baris perintah yang bekerja dengan kode dan file Anda.",
        browseCatalog: "Telusuri katalog agen",
        modelsNote: "Model dipilih dalam setiap percakapan.",
        tools: {
          title: "Alat & izin",
          description: "Akses peramban",
        },
        instructions: {
          title: "instruksi",
          description: "Instruksi dan konteks khusus",
        },
        orchestration: {
          title: "Orkestrasi & komputer yang terhubung",
          description: "Koordinasikan agen di seluruh perangkat Anda",
        },
        metadata: {
          title: "Pembuatan Metadata",
          description: "Hasilkan metadata proyek dengan AI",
        },
      },
      openToolsAndPrompts: "Buka Alat & petunjuknya",
      readOnlyToolSetup: "Pengaturan alat hanya-baca",
      title: "AI & Agen",
      groupLabel: "AI & Agen",
      guidedAdvancedHint:
        "Beralih ke Penampilan Penuh untuk melihat semua pengaturan AI.",
      orchestration: {
        navigation: {
          heading: "Pilih satu bagian",
          local: "Pilih model, pekerja, alat dan instruksi.",
          "cross-host":
            "Mengkoordinasikan tugas dan mengontrol akses antar komputer.",
          "remote-agent":
            "Gunakan model dari komputer lain; berbagi model komputer ini.",
        },
        agentSettings: "Alat & instruksi agen",
        saveFailed:
          "Tidak dapat menyimpan setelan ini. Hasil edit Anda disimpan; coba lagi.",
      },
      connections: {
        actions: "{{name}} tindakan",
        title: "Koneksi",
        description: "Hubungkan model akun yang dapat digunakan agen",
      },
      tools: {
        search: "Alat pencarian",
        savedCount: "Tersimpan MCP server · {{count}}",
        custom: "Alat khusus...",
        noMatches: "Tidak ada alat yang cocok",
        clearSearch: "Hapus pencarian",
        resumeDraft: "Lanjutkan draf",
        figmaEligibility: "Figma kelayakan...",
        title: "Alat",
        subtitle:
          "Izinkan agen di {{computer}} menggunakan aplikasi dan layanan lain melalui server MCP.",
        appliesAfterSave:
          "Berlaku untuk agen yang dimulai setelah Anda menyimpan.",
        count: "Alat · {{count}}",
        add: "Tambahkan alat",
        addAria: "Tambahkan alat",
        pasteAConfig: "Tempelkan konfigurasi",
        loading: "Memuat alat…",
        offline: "Offline — sambungkan kembali untuk membuat perubahan.",
        readOnly: "Hanya orang dengan Akses Penuh yang dapat mengubah alat.",
        olderHost: "Perbarui {{computer}} untuk menambahkan alat.",
        empty: {
          title: "Belum ada alat yang terhubung",
          body: "Hubungkan server MCP agar agen dapat menggunakan aplikasi lain — seperti database, pelacak masalah, atau alat desain.",
        },
        loadError: "Tidak dapat memuat alat. {{diagnostic}}",
        saveError: "Tidak dapat menyimpan alat ini. {{diagnostic}}",
        retry: "Coba Lagi",
        row: {
          localSubtitle: "Perintah lokal · {{command}}",
          remoteSubtitle: "Jarak Jauh · {{host}}",
          oauthSignIn: "Masuk…",
          oauthSignInAgain: "Masuk lagi…",
          oauthDisconnect: "Keluar",
          oauthConnected: "Sudah masuk",
          oauthPending: "Selesaikan masuk di browser pada {{computer}}…",
          oauthNeedsSignIn: "Masa masuk sudah habis. Pilih Masuk lagi.",
          oauthFailed: "Proses masuk tidak selesai ({{code}}).",
          oauthConfirmTitle: "Masuk ke {{name}}?",
          oauthConfirmBody:
            "Amble akan membuka browser di komputer host untuk masuk ke {{host}}. Periksa alamat di browser sebelum Anda masuk.",
          local: "Komando lokal",
          remote: "Server jarak jauh",
          actions: "{{name}} tindakan",
          edit: "Edit",
          duplicate: "Duplikat",
          remove: "Hapus",
          removeTitle: "Hapus {{name}}?",
          removeBody:
            "Agen yang memulainya nanti tidak akan memilikinya. Agen yang berjalan mempertahankan alat mereka saat ini.",
        },
        support: {
          worksWith: "Bekerja dengan {{agents}}.",
          exceptions: "{{agents}} belum bisa menggunakan alat.",
          none: "{{agents}} belum bisa menggunakan alat.",
          rowAlwaysLoad: "Selalu memuat digunakan oleh Claude saja.",
        },
        type: {
          localTitle: "Komando lokal",
          localBody: "Menjalankan program di {{computer}} (stdio).",
          remoteTitle: "Server jarak jauh",
          remoteBody: "Menyambungkan ke URL (HTTP atau SSE).",
        },
        field: {
          name: "Nama",
          nameHint: "Agen melihat nama ini.",
          namePlaceholder: "github",
          command: "Perintah",
          commandPlaceholder: "npx",
          arguments: "Argumen",
          argumentsHint: "Satu argumen per baris.",
          argumentsPlaceholder: "-y\n@modelcontextprotocol/server-github",
          url: "URL",
          urlHint: "HTTPS, kecuali localhost.",
          urlPlaceholder: "https://mcp.example.com/mcp",
          transport: "Mengangkut",
          http: "HTTP",
          sse: "SSE",
          env: "Variabel lingkungan",
          addVariable: "+ Tambahkan variabel",
          headers: "Header",
          addHeader: "+ Tambahkan tajuk",
          secretName: "Nama",
          secretValue: "Nilai",
          newSecretValue: "Nilai baru",
          replace: "Ganti",
          savedSecret: "Disimpan",
          revealSecret: "Tunjukkan nilai",
          hideSecret: "Sembunyikan nilai",
        },
        advanced: {
          title: "Lanjutan",
          alwaysLoadLabel: "Selalu muat fungsi alat ini",
          alwaysLoadHint:
            "Claude saja. Melewati pencarian alat; menggunakan lebih banyak konteks.",
        },
        trust: {
          local:
            "Perintah ini berjalan pada {{computer}} dengan akun pengguna Anda setiap kali agen dimulai. Hanya tambahkan alat yang Anda percayai.",
        },
        validation: {
          nameRequired: "Masukkan nama.",
          nameInvalid: "Gunakan huruf, angka, - dan _ saja.",
          nameReserved: "“{{name}}” dicadangkan untuk alat Amble itu sendiri.",
          nameDuplicate: "Alat bernama “{{name}}” sudah ada.",
          commandRequired: "Masukkan perintah untuk dijalankan.",
          urlRequired: "Masukkan URL.",
          urlInvalid: "Masukkan URL lengkap, termasuk https://.",
          urlInsecure:
            "Gunakan HTTPS. Biasa HTTP hanya diperbolehkan untuk localhost.",
          secretKeyInvalid: "Masukkan nama yang valid untuk entri ini.",
          secretValueRequired: "Masukkan nilai, atau hapus baris.",
        },
        actions: {
          add: "Tambahkan alat",
          save: "Simpan perubahan",
          cancel: "Batalkan",
          discardTitle: "Hapus perubahan?",
          discardBody: "Hasil edit Anda pada alat ini akan hilang.",
          discard: "Buang",
          keepEditing: "Lanjutkan mengedit",
          saving: "Menyimpan…",
          duplicateName: "{{name}}-salinan",
        },
        paste: {
          title: "Tempelkan konfigurasi",
          body: "Tempel JSON dari dokumen alat.",
          placeholder:
            '{\n  "mcpServer": {\n    "github": { "perintah": "npx", "args": ["-y", "server-github"] }\n  }\n}',
          detected_one: "{{count}} server ditemukan",
          detected_other: "{{count}} server ditemukan",
          addValid_one: "Tambahkan 1 alat",
          addValid_other: "Tambahkan alat {{count}}",
          transport: {
            local: "Komando lokal",
            http: "Jarak Jauh (HTTP)",
            sse: "Jarak Jauh (SSE)",
          },
          noneValid: "Tidak ada alat untuk ditambahkan",
          issue: {
            invalidJson: "Itu tidak sah JSON.",
            notAnObject: "Diharapkan JSON objek alat.",
            noServers: "Tidak ada alat yang ditemukan di JSON itu.",
            unknownShape: "Bukan alat yang dipahami versi ini.",
            nameReserved: "Menggunakan nama khusus {{name}}",
            missingCommand: "Perintah hilang",
            missingUrl: "Hilang URL",
            conflictsExisting:
              "Akan menggantikan “{{name}}” Anda yang sudah ada",
          },
        },
      },
    },
    containers: {
      refresh: "Muat ulang",
      temporaryBadge: "Sementara",
      actions: "Tindakan untuk {{name}}",
      tabs: {
        running: "Kontainer",
        temporary: "Sementara",
        runningInfo:
          "Setiap kontainer dilaporkan runtime di komputer ini. Host yang lebih baru juga menyertakan kontainer yang dihentikan dan kontrol siklus hidup.",
        temporaryInfo:
          "Wadah sekali pakai Amble dibuat di komputer ini. Mereka berhenti dan dihapus secara otomatis.",
      },
      runtime: {
        available: "{{runtime}} tersedia",
        checking: "Memeriksa…",
        unavailable: "Tidak ada waktu proses kontainer",
        unavailableMessage:
          "Docker atau Podman hilang atau berhenti di komputer ini.",
        code: "Kode: {{code}}",
        checkAgain: "Periksa lagi",
        setupDocker: "Siapkan Docker",
        unavailableHint: "Instal Docker atau Podman di komputer ini.",
      },
      search: {
        placeholder: "Temukan wadah…",
        clear: "Hapus pencarian",
        empty: "Tidak ada penampung yang cocok dengan penelusuran ini.",
      },
      state: {
        running: "Berjalan",
      },
      health: {
        healthy: "Sehat",
        unhealthy: "Tidak sehat",
        starting: "Pemeriksaan kesehatan dimulai",
      },
      details: {
        toggle: "Tampilkan detail untuk {{name}}",
        id: "ID Kontainer",
        image: "Gambar",
        command: "Perintah",
        size: "Ukuran",
        cpu: "CPU",
        memory: "Memori",
        created: "Dibuat",
        expires: "Kedaluwarsa",
        ports: "Pelabuhan",
        status: "Status",
      },
      remaining: {
        expiresIn: "Kedaluwarsa dalam {{duration}}",
        expired: "Kedaluwarsa",
      },
      remove: {
        menu: "Hapus wadah…",
        confirmTitle: "Hapus wadah?",
        confirmMessage:
          "Ini menghentikan dan menghapus {{name}} dari komputer ini.",
        action: "Hapus",
      },
      tools: {
        title: "{{name}} alat",
        logs: "Log",
        inspect: "Memeriksa",
        exec: "Jalankan perintah",
        files: "Telusuri file",
        refresh: "Muat ulang",
        run: "Jalankan",
        list: "Daftar",
        read: "Baca berkas",
        command: "Perintah",
        commandPlaceholder: "Masukkan perintah shell",
        path: "Jalur kontainer",
        loading: "Memuat…",
        empty: "Tidak ada keluaran.",
        error: "Alat kontainer gagal. Periksa status penampung dan coba lagi.",
        truncated: "Output dipersingkat agar tampilan ini tetap responsif.",
      },
      manage: {
        start: "Mulai",
        stop: "Hentikan",
        restart: "Mulai ulang",
        pause: "Jeda",
        unpause: "Lanjutkan",
        error:
          "Tidak dapat mengubah penampung. Periksa statusnya saat ini dan coba lagi.",
      },
      running: {
        empty: "Tidak ada kontainer yang berjalan.",
        loading: "Memuat kontainer yang sedang berjalan…",
        offline:
          "Hubungkan ke komputer ini untuk melihat container yang sedang berjalan.",
        errorLoad:
          "Tidak dapat membaca daftar kontainer dari komputer ini. Coba lagi.",
        errorDenied:
          "Perangkat ini tidak diizinkan melihat container di komputer ini.",
        errorUnavailable:
          "Docker atau Podman tidak diinstal atau dijangkau di komputer ini.",
      },
      temporary: {
        empty: "Tidak ada wadah sementara.",
        offline:
          "Hubungkan ke komputer ini untuk mengelola kontainer sementara.",
        errorLoad:
          "Tidak dapat memuat penampung sementara. Sambungkan kembali ke komputer ini dan coba lagi.",
        errorCreate:
          "Tidak dapat membuat penampung. Periksa gambar dan runtime komputer.",
        errorRemove: "Tidak dapat menghapus penampung. Coba lagi.",
        errorUnavailable:
          "Tidak ada waktu proses kontainer yang tersedia di komputer ini.",
      },
      list: {
        loading: "Memuat kontainer…",
      },
      create: {
        title: "Buat wadah sementara",
        info: "Lingkungan sekali pakai untuk pengujian di komputer ini.",
        imageHint:
          "Gunakan gambar apa pun yang kompatibel dengan Docker atau Podman.",
        action: "Buat wadah",
        creating: "Membuat…",
      },
      form: {
        image: "Gambar",
        imageRequired: "Masukkan nama gambar.",
        imageInvalid: "Gunakan referensi gambar kontainer yang valid.",
        name: "Nama (opsional)",
        namePlaceholder: "berjalan-jalan-tmp-…",
        nameInvalid: "Gunakan huruf, angka, titik, garis, atau garis bawah.",
        ttl: "Hapus setelahnya",
        ttlHint: "Wadah itu berhenti dan dikeluarkan dengan sendirinya.",
        ttlOptions: {
          minutes15: "15 menit",
          minutes60: "1 jam",
          minutes240: "4 jam",
          minutes1440: "24 jam",
        },
      },
      subtitle:
        "Periksa dan kendalikan kontainer atau buat lingkungan sementara di komputer ini.",
      scope: "{{name}} — perubahan di sini berlaku di komputer ini",
    },
    addons: {
      title: "Pengaya",
      trustedTitle: "Kode tepercaya",
      trustedDescription:
        "Mereka berjalan di host ini dan di dalam aplikasi tanpa sandbox. Instal hanya kode yang Anda percayai.",
      empty: "Tidak ada add-on yang dikonfigurasi",
      discoverHint:
        "Telusuri add-on yang menambahkan permukaan atau editor ruang kerja. Daftar tidak menginstal atau mengaktifkan kode.",
      sourceLabel: "Sumber tambahan",
      sourcePlaceholder: "direktori, paket Git URL, atau npm",
      sourceHint: "Masukkan sumber untuk menginstal.",
      install: "Instal tambahan",
      installing: "Menginstal.",
    },
    ambleTools: {
      computerUse: {
        label: "Penggunaan komputer",
        hint: "Agen dapat membaca dan mengoperasikan aplikasi desktop yang diizinkan di komputer ini. Amble itu sendiri dan permintaan persetujuannya selalu ditolak.",
        on: "Nyala",
        off: "Mati",
        loading: "Memeriksa...",
        failed:
          "Tidak dapat membaca pengaturannya. Coba lagi dari komputer ini.",
        unsupportedOs:
          "Kebutuhan penggunaan komputer macOS {{version}} atau lebih baru. Perbarui komputer ini untuk menggunakannya.",
        helperMissing:
          "Paket bantuan Open Computer Use tidak ada dalam instalasi ini. Instal ulang atau perbarui Amble, lalu coba lagi.",
        confirmTitle: "Aktifkan penggunaan komputer?",
        confirmMessage:
          "Agen akan dapat mengklik dan mengetik aplikasi yang Anda tambahkan di komputer ini. Tambahkan hanya aplikasi yang Anda rasa nyaman. Amble itu sendiri dan permintaan persetujuannya tidak akan pernah bisa dikendalikan. Hentikan penarikan kendali untuk setiap agen di komputer ini.",
        confirmAction: "Nyalakan",
        allowlistLabel: "Aplikasi yang diizinkan",
        allowlistHint:
          "Satu nama aplikasi per baris, seperti yang dilaporkan oleh daftar aplikasi. Nama cocok dengan aplikasi yang sedang berjalan, tidak pernah dengan judul jendela.",
        allowlistPlaceholder: "Sunting Teks\nGoogle Chrome",
        allowlistPlaceholderWindows: "buku catatan\nGoogle Chrome",
        allowlistPlaceholderOther: "Google Chrome",
        saveAllowlist: "Simpan",
        browse: "Jelajahi Aplikasi",
        browseTitle: "Pilih aplikasi",
        browseSearch: "Cari aplikasi",
        browseLoading: "Mencari aplikasi yang terinstal...",
        browseFailed:
          "Tidak dapat mencantumkan aplikasi yang terinstal. Ketikkan nama di dalam kotak.",
        browseEmpty: "Tidak ada aplikasi yang cocok dengan pencarian ini.",
        browseOther: "Juga ada di daftar Anda",
        browseDone: "Selesai",
        readOnlyOn: "Aktif untuk komputer ini",
        readOnlyOff: "Mati di komputer ini",
      },
      title: "Amble Alat",
      description:
        "Alat, instruksi, dan keterampilan bawaan untuk agen di komputer ini.",
      browserAccess: "Alat peramban",
      relatedSettings: "Perkakas terkait",
      externalTools: "Alat eksternal (MCP)",
      open: "Buka",
    },
    hostGroups: {
      devices: "Komputer",
      apps: "kerja",
      extensions: "Memperpanjang",
    },
    search: {
      placeholder: "Pengaturan pencarian",
      noResults: "Tidak ada pengaturan yang ditemukan",
      paths: {
        typography: "Tipografi",
        advancedTypography: "Tipografi tingkat lanjut",
      },
    },
  },
  workspaceSwitcher: {
    title: "Ruang kerja terkini",
    empty: "Tidak ada ruang kerja terbaru",
    hints: {
      cycleKey: "tab",
      cycle: "siklus",
      jump: "melompat",
      releaseKey: "Rilis {{modifier}}",
      switch: "Ganti",
      cancel: "Batalkan",
    },
  },
  watchCompanion: {
    title: "jam apel",
    status: {
      paired: "Dipasangkan",
      installed: "Aplikasi jam tangan terpasang",
      reachable: "Dapat dijangkau sekarang",
      lastSnapshot: "Cuplikan terakhir",
      never: "Belum ada cuplikan",
      yes: "Ya",
      no: "TIDAK",
      unavailable: "Pendamping jam tangan tidak termasuk dalam build ini.",
    },
    background: {
      title: "Jalankan di latar belakang",
      hint: "Pilih ini di jam tangan. Mati secara default. Saat aktif, jam tangan dapat menyegarkan status, menerima panggilan, dan mengirimkan lognya saat aplikasi ditutup. Mengirim dan menyetujui masih perlu Amble dibuka di iPhone ini.",
    },
    capabilities: {
      title: "Apa yang bisa dilakukan jam tangan",
      voiceNotes: "Catatan suara",
      approvals: "Setujui satu permintaan tunggu",
      fullCommand: "Tunjukkan perintah lengkapnya",
      queuedSend: "Tunggu obrolan yang sibuk",
      liveCalls: "Panggilan langsung",
      hints: {
        voiceNotes:
          "Merekam di jam tangan dan menyalinnya di telepon. Tidak ada yang dikirim tanpa ulasan.",
        approvals:
          "Izinkan sekali atau Tolak, dengan permintaan diperiksa ulang saat Anda menjawab.",
        fullCommand:
          "Seluruh perintah yang disunting, dapat digulir. Izinkan dinonaktifkan saat dipotong.",
        queuedSend:
          "Satu catatan dapat menunggu obrolan yang sibuk, dengan Batal dan masa berlakunya 10 menit.",
        liveCalls:
          "Suara dua arah latar depan melalui penyedia Anda sendiri, bila diaktifkan.",
      },
    },
    ring: {
      title: "Deringkan jam tangan Anda",
      agent: "Panggilan untuk",
      hint: "Membunyikan jam tangan yang dipasangkan untuk agen ini. Panggilan dimulai hanya ketika Anda menjawab di jam tangan.",
      action: "Jam tangan",
      none: "Buka obrolan dengan komputer yang terhubung untuk membunyikan jam tangan.",
      sent: "Menderingkan jam tangan untuk {{title}}.",
      failed:
        "Tidak dapat membunyikan jam tangan. Periksa sambungan jam tangan.",
    },
    runtime: {
      title: "Waktu proses suara host",
      host: "Komputer",
      status: "Status",
      action: "Komponen opsional",
      hint: "Disematkan oleh SHA-256. Pemasangan hanya setelah Anda mengonfirmasi, dan dapat dihapus kapan saja.",
      install: "Pasang",
      remove: "Hapus",
      installTitle: "Instal runtime suara jam tangan?",
      installMessage:
        "Menginstal runtime opsional pada {{host}} dari rilis yang dipasangi pin. Itu bisa dihapus nanti.",
      removeTitle: "Hapus runtime suara jam tangan?",
      removeMessage:
        "Panggilan jam tangan akan kembali ke status tidak tersedia hingga dipasang kembali.",
      installed: "Tonton runtime suara yang diinstal.",
      removed: "Tonton waktu proses suara dihapus.",
      failed: "Permintaan runtime suara jam tangan gagal.",
      unavailable: "Hubungkan ke komputer ini untuk memeriksa runtime.",
      loading: "Memeriksa…",
      statusInstalled: "Terpasang ({{version}})",
      statusAbsent: "Belum terpasang",
    },
    log: {
      title: "Perhatikan log masalah",
      hint: "Acara dan waktu saja. Tidak ada catatan, judul, jalur atau audio.",
      empty: "Tidak ada masalah jam tangan yang tercatat.",
      summary: "{{events}} acara, {{size}}",
      share: "Bagikan catatan",
      clear: "Hapus Log",
      clearTitle: "Hapus log masalah jam tangan?",
      clearMessage:
        "Tindakan ini akan menghapus rekaman peristiwa dari ponsel ini.",
      shared: "Tonton log masalah yang dibagikan.",
      shareFailed: "Tidak dapat membagikan log masalah jam tangan.",
      cleared: "Perhatikan log masalah yang dihapus.",
    },
  },
  voicePreview: {
    label: "Pratinjau suara",
    hint: "Dengarkan contoh singkat bahasa Inggris dengan suara dan kecepatan yang dipilih.",
    openAiHint:
      "Dengarkan sampel singkat dalam suara yang dipilih. Ini menggunakan kunci OpenAI yang disimpan di komputer itu.",
    play: "Putar",
    stop: "Hentikan",
    loading: "Mempersiapkan sampel…",
    playing: "Memutar sampel…",
    testMessage: {
      label: "Pesan tes",
      change: "Ubah Pesan Tes",
      title: "Ubah pesan pengujian",
      field: "Pesan tes",
      reset: "Atur ulang ke default",
      counter: "{{length}} / {{max}}",
      tooLong: "Pertahankan hingga {{max}} karakter atau kurang.",
      usesDefault: "Pesan default akan digunakan.",
    },
    blocked: {
      offline:
        "Komputer ini sedang offline. Hubungkan kembali untuk mendengarkan sampel.",
      saveModel: "Simpan untuk mendengarkan suara dari model yang Anda pilih.",
      saveOpenAi: "Simpan perubahan OpenAI ini untuk mendengarkan suara ini.",
      modelChecking: "Memeriksa model suara…",
      modelDownloading: "Model suara masih diunduh.",
      modelMissing: "Model suara belum diunduh. Unduh di bawah.",
    },
    failed: {
      offline: "Komputer menjadi offline. Hubungkan kembali dan coba lagi.",
      outdated: "Perbarui Amble di komputer itu untuk mendengar suara.",
      localNotSetUp: "Suara lokal tidak diatur di komputer itu.",
      openAiNotSetUp:
        "OpenAI suara belum siap di komputer itu. Periksa apakah kunci telah disimpan dan mode suara aktif.",
      openAiFailed:
        "OpenAI tidak dapat membuat sampel. Periksa kunci, alamat dan model.",
      addon:
        "Pengaya pengucapan tidak dapat mengucapkan suara ini. Instal ulang di komputer itu.",
      playback: "Perangkat ini tidak dapat memutar sampel.",
      host: "Komputer tidak dapat membuat sampel. Coba lagi.",
    },
    replyFailed: {
      message:
        "Tidak dapat membaca balasan ini dengan lantang. {{reason}} ({{code}})",
      offline: "Komputer sedang offline. Hubungkan kembali dan coba lagi.",
      outdated:
        "Perbarui Amble di komputer itu untuk membacakan balasan dengan lantang.",
      localNotSetUp: "Suara lokal tidak diatur di komputer itu.",
      openAiNotSetUp:
        "OpenAI suara belum siap di komputer itu. Periksa apakah kunci telah disimpan dan mode suara aktif.",
      openAiFailed:
        "OpenAI tidak dapat mengucapkan jawaban ini. Periksa kunci, alamat dan model.",
      addon:
        "Pengaya pengucapan tidak dapat mengucapkan suara ini. Instal ulang di komputer itu.",
      playback: "Perangkat ini tidak dapat memutar audio.",
      host: "Suara komputer tidak dapat mengucapkan jawaban ini.",
    },
  },
  botsHeadings: {
    other: "Bot lainnya",
    expand: "Tampilkan bot {{name}}, {{total}}",
    collapse: "Sembunyikan bot {{name}}, {{total}}",
    teamChat: "Buka obrolan tim",
    moveUp: "Pindah ke atas",
    moveDown: "Pindah ke bawah",
    settings: "Ganti nama atau hapus",
    inProject: "Dalam proyek {{name}}",
    newProject: "Proyek baru",
    add: "Tambah",
    limit:
      "Anda memiliki 64 proyek, Amble paling banyak disimpan. Hapus satu untuk menambahkan yang lain.",
    none: "Tidak ada proyek",
    hint: "Bot terdaftar di bawah setiap proyeknya. Sebuah proyek mengelompokkan bot dan tidak memberi mereka akses.",
  },
  replySpeed: {
    setting: "Tampilkan kecepatan balasan",
    hint: "Menampilkan token per detik di bawah balasan ketika perangkat lunak agen melaporkannya (Pi, OMP dan OpenCode 2). Disimpan di perangkat ini.",
    value: "~{{rate}} tok/dtk",
    spoken: "Ditulis dengan kecepatan sekitar {{rate}} token per detik",
  },
  connectionUsage: {
    backAt: "Kembali pada {{time}}",
    used: "{{percentage}}% digunakan",
  },
  quickAccess: {
    bar: "Bilah Akses Cepat",
    home: "Rumah",
    computers: "Komputer",
    manageComputers: "Kelola komputer",
    account: "Akun",
    signedIn: "Sudah masuk",
    signedOut: "Tidak masuk",
    signIn: "Masuk",
    accountSettings: "Pengaturan akun",
    moreDestinations: "Lainnya",
    newChat: "Baru",
    projects: "Proyek",
  },
  cloudUsage: {
    title: "Amble Cloud penggunaan",
    runningTime: "Waktu berjalan",
    storage: "Penyimpanan",
    storageHint: "Disk disimpan sekarang, termasuk saat komputer dihentikan.",
    hours: "{{used}} jam",
    hoursOfIncluded: "{{used}} dari {{included}} jam disertakan",
    gib: "{{used}} GiB",
    gibOfIncluded: "{{used}} dari {{included}} GiB",
    percentUsed: "{{percent}}% digunakan",
    lastDays: "{{days}} hari terakhir",
    rollingWindow:
      "Dihitung dalam jangka waktu {{days}}-hari yang bergulir, sehingga tidak ada tanggal penyetelan ulang yang tetap. Waktu berjalan menurun seiring bertambahnya usia.",
    unconfirmed:
      "Termasuk waktu yang belum dikonfirmasi berhentinya, seperti komputer yang sedang berjalan.",
    exhausted: "Jam operasional yang disertakan telah habis.",
    updated: "Diperbarui {{time}}",
    noUsage: "Tidak ada penggunaan cloud dalam {{days}} hari terakhir.",
    notIncluded: "Amble Cloud tidak termasuk dalam paket Anda saat ini.",
    loading: "Memuat penggunaan cloud…",
    unavailable: "Penggunaan cloud tidak tersedia saat ini.",
    stale: "Penyegaran gagal. Menampilkan penggunaan terakhir yang diketahui.",
    signedOut: "Masuk ke akun Amble Anda untuk melihat penggunaan cloud.",
    signInAgain: "Masuk lagi untuk melihat penggunaan cloud.",
    refresh: "Muat ulang",
    refreshLabel: "Segarkan penggunaan cloud",
    openCloud: "Buka Amble Cloud",
  },
  modelCatalogue: {
    costLow: "Biaya lebih rendah",
    costHigh: "Biaya lebih tinggi",
    retiresOn: "Pensiun {{date}}",
    retired: "Pensiun",
    remapped: "{{from}} telah dihentikan, jadi Amble menggunakan {{to}}.",
  },
  reactions: {
    react: "Tambahkan reaksi",
    remove: "Menghilangkan reaksi Anda",
    yours: "Reaksi Anda: {{emoji}}",
    agents: "Reaksi agen: {{emoji}}",
    failed: "Tidak dapat menyimpan reaksi Anda. Coba lagi.",
    names: {
      thumbsUp: "Acungan jempol",
      thumbsDown: "Tidak suka",
      heart: "Jantung",
      laugh: "Tertawa",
      surprised: "Terkejut",
      sad: "Sedih",
    },
  },
  computerControl: {
    line: "Agen ini mengendalikan {{app}} pada {{computer}}",
    lineNoComputer: "Agen ini mengendalikan {{app}}",
    pill: "Mengontrol {{app}}",
    stopAction: "Berhenti mengendalikan {{app}} pada {{computer}}",
    stopActionNoComputer: "Berhenti mengendalikan {{app}}",
    stop: "Hentikan",
    hint: "Menghentikan kontrol komputer di komputer ini. Tindakan desktop setiap agen berikutnya menanyakan Anda lagi.",
    failed: "Tidak dapat menghentikannya. Coba lagi.",
  },
  appBadge: {
    title: "Lencana ikon aplikasi",
    mode: {
      unread: "Obrolan yang belum dibaca",
      needsYou: "Hanya membutuhkanmu",
      off: "Mati",
    },
    caption: {
      unread:
        "Menghitung obrolan dengan balasan yang belum Anda lihat atau persetujuan atau pertanyaan menunggu Anda.",
      needsYou:
        "Menghitung obrolan yang memerlukan masukan Anda: persetujuan, pertanyaan, dan kegagalan yang tidak terlihat.",
      off: "Ikon Amble tidak menunjukkan nomor.",
    },
    closed: {
      title: "Sementara Amble ditutup",
      ios: "Peringatan komputer memperbarui nomor tersebut. Perubahan lainnya, dan apa pun yang peringatannya nonaktif, ditampilkan saat Anda membuka Amble.",
      android:
        "Android menandai ikon saat peringatan menunggu. Nomor tersebut diperbarui saat Anda membuka Amble.",
    },
    blocked: {
      title: "Nomornya tidak dapat ditampilkan",
      ios: "Izinkan notifikasi dan lencana untuk Amble di iOS Pengaturan.",
      android:
        "Peluncur ini tidak menampilkan angka pada ikon aplikasi, atau notifikasi Amble dimatikan.",
    },
    oldHost:
      "Perbarui Amble di komputer ini sehingga peringatannya dapat memperbarui nomor tersebut.",
  },
  desktopKeyBar: {
    name: "Bilah papan ketik",
    escape: "Melarikan diri",
    tab: "tab",
    enter: "Memasuki",
    up: "Panah atas",
    down: "Panah bawah",
    left: "Panah kiri",
    right: "Panah kanan",
    ctrl: "Ctrl",
    alt: "alternatif",
    shift: "Menggeser",
    meta: "Meta",
    modifierHint: "Berlaku untuk kunci berikutnya saja.",
    metaHint:
      "tombol Windows pada Windows, Perintah di Mac. Berlaku untuk kunci berikutnya saja.",
    pending: "Kunci berikutnya: {{keys}}",
    paste: "Pasta",
    pasteLabel: "Tempel di komputer",
    pasteHint:
      "Mengirimkan pintasan tempel komputer. Ini menempelkan papan klip komputer, bukan papan klip perangkat ini.",
    more: "Lainnya",
    tools: "Alat papan ketik",
    toolsHint: "Tombol fungsi, Beranda, Akhiri, Hapus dan pintasan.",
    showKeyboard: "Tampilkan papan ketik",
    hideKeyboard: "Sembunyikan papan ketik",
    needsControl: "Ambil kendali untuk menggunakan bilah keyboard.",
    needsConnection: "Bilah keyboard tersedia saat desktop terhubung dan siap.",
    sendFailed:
      "Masukan keyboard tidak dapat dikirim. Hubungkan kembali untuk mencoba lagi.",
    sendDenied:
      "Bilah keyboard tidak tersedia. Periksa koneksi dan izin kontrol.",
  },
  recoveredDatabase: {
    title: "Amble memulihkan data yang disimpannya",
    partial:
      "Amble tidak dapat membaca database-nya, jadi ia memulai database baru. Dipulihkan: {{restored}}. Tidak dapat dibaca: {{unreadable}}.",
    nothing:
      "Amble tidak dapat membaca database-nya, jadi ia memulai database baru. Tidak ada apa pun di file lama yang dapat dibaca.",
    copy: "Salinan yang belum tersentuh ada di {{path}}. Amble tidak pernah menghapusnya.",
  },
  helpCenter: {
    browseTopics: "Telusuri topik",
    allTopics: "Semua topik",
    expandAll: "Perluas jawaban",
    collapseAll: "Ciutkan jawaban",
    articleCount: "Artikel: {{count}}",
    results: "Hasil: {{count}}",
    noResultsHint:
      "Coba fitur atau tindakan, seperti menghubungkan, mempratinjau, membuat model, atau mempublikasikan.",
    recovery: "Jika Anda memerlukan bantuan",
    englishDetails:
      "Panduan lengkap saat ini tersedia dalam bahasa Inggris. Jawaban terjemahan yang sudah ada tetap tersedia.",
    categories: {
      start: "Memulai",
      connections: "Komputer & akses",
      projects: "Proyek & ruang kerja",
      agents: "AI & Agen",
      bot: "Bots & Spaces",
      apps: "Pratinjau, berbagi & penerbitan",
      files: "File, Git & terminal",
      activity: "Aktivitas & jadwal",
      settings: "Pengaturan & add-on",
      recovery: "Pemecahan masalah & dukungan",
    },
    articles: {
      bot: {
        title: "Mulailah percakapan spesialis Bot",
        text: "Bots adalah agen Amble yang selalu aktif: memberikan tugas kepada agen dan agen tersebut membagi pekerjaan dan menanganinya secara otomatis di latar belakang. Halaman Bots juga merupakan tampilan spesialis dan dokumen Amble. Seorang spesialis menyimpan identitasnya, instruksi dan referensi resminya terpisah dari tugas yang Anda ketik.",
        steps: [
          "Buka Bots dari navigasi utama, lalu pilih spesialis BOTS. Komposer pendaratannya menggunakan komputer yang dipilih dan pilihan model/profil yang tersedia.",
          "Gunakan obrolan baru plus atau sebaris baris spesialis untuk memulai draf percakapan berikutnya dari spesialis tersebut. Tanda plus di samping judul BOTS akan membuat spesialis baru dan membuka pengaturannya.",
          "Berikan nama kepada spesialis baru atau yang tidak disebutkan namanya di pengaturannya sebelum memulai obrolan. Tinjau instruksi, model, dan pilihan referensinya tanpa membuang draf saat ini.",
          "Ketik permintaan dan Kirim secara eksplisit. Perintah yang disarankan dan permintaan halaman yang disiapkan masih berupa draf sampai Anda mengirimkannya. Obrolan terkini kembali ke percakapan yang sudah ada.",
        ],
        recovery:
          "Jika model, komputer, atau hibah yang dipilih tidak tersedia, ikuti panduan pengaturan atau aksesnya. Peralihan spesialis mempertahankan draf dan tidak menghentikan pekerjaan yang sudah berjalan di host.",
      },
      "bot-settings": {
        title: "Konfigurasikan spesialis dan alatnya",
        text: "Pengaturan spesialis menentukan panduan dan tujuan pilihan. Preferensi perangkat bukanlah izin host, dan pemilihan model tidak menjalankannya.",
        steps: [
          "Buka pengaturan spesialis untuk mengedit nama, instruksi, resmi Spaces dan tujuan default. Periksa spesialis yang dipilih sebelum menyimpan.",
          "Pilih model/profil langsung yang tersedia untuk spesialis tersebut. Tinjau permintaan hibah pertama saat membuat percakapan kanonisnya.",
          "Dalam kontrol Alat Bots', periksa alat yang terdaftar dan keputusan pertama yang Diaktifkan dan Ditanyakan secara terpisah. Kelola alat yang terdaftar membuka pengaturan Alat yang ada pada komputer yang dipilih.",
        ],
        recovery:
          "Dukungan alat yang dikelola bergantung pada penyedia dan sesi host saat ini. Peralihan yang disimpan atau alat yang ditemukan tidak membuktikan penerapan atau membuat langganan peristiwa. Izin shell, jaringan, dan desktop penyedia biasa mempertahankan kontrolnya sendiri.",
      },
      spaces: {
        title: "Atur Spaces dan halaman",
        text: "Spaces mengatur Bots halaman dan hierarkinya. Catatan lokal adalah data perangkat dan tetap independen dari proses masuk cloud; mereka tidak secara otomatis dibagikan dengan komputer.",
        steps: [
          "Buka Spaces di Bots dan pilih Space. Gunakan kontrol pencarian, pengurutan, dan kisi/daftar yang ada untuk menemukan halaman, atau buat halaman dalam hierarki yang diinginkan.",
          "Buka halaman di editor fokus. Edit konten atau sumbernya yang kaya menggunakan kontrol yang tersedia, dan pertahankan peringatan penyimpanan atau konflik apa pun sebelum keluar.",
          "Gunakan percakapan halaman ketika Anda ingin agen bekerja dengan halaman itu. Tinjau referensi yang dipilih dan permintaan yang disiapkan sebelum dikirim.",
          "Gunakan pencadangan/impor salinan perangkat pengaturan Markdown atau pengaturan Bots yang telah ditinjau saat Anda memerlukan salinan. Data perangkat yang diimpor tidak memberikan akses host.",
        ],
        recovery:
          "Jika penyimpanan gagal, biarkan editor tetap terbuka dan gunakan percobaan ulang, ekspor, atau pemulihan konflik. Halaman lokal yang terlihat bukanlah bukti bahwa komputer telah menerimanya.",
      },
      "bot-pages": {
        title: "Tautkan Space dan bagikan halaman",
        text: "Menautkan Space akan membuat metadata Space kosong di komputer yang dipilih. Hanya Share eksplisit yang mentransfer halaman; draf lokal dan versi komputer mungkin berbeda.",
        steps: [
          "Gunakan tindakan menghubungkan komputer Space dan verifikasi komputer yang dimaksud dan Space. Koneksi dan akses saat ini diperlukan untuk tindakan host.",
          "Pilih tindakan Bagikan laman secara eksplisit bila Anda ingin laman tersebut ditransfer. Tinjau halaman dan izin baca/tulis apa pun melalui pemilik yang ada.",
          "Jika versi perangkat dan komputer mengalami konflik, buka perbandingan, periksa kedua draf, dan konfirmasikan versi yang diinginkan. Pertahankan revisi yang tepat dan keterkaitan Space yang ditunjukkan oleh tinjauan tersebut.",
          "Tinjau proposal halaman agen sebelum menyetujui perubahan. Respons tinjauan yang hilang atau habis waktunya harus diperiksa melalui identitas pemulihan yang disimpan, bukan diputar ulang sebagai editan baru.",
        ],
        recovery:
          "Penyegaran menjaga rancangan lokal yang kotor. Pembacaan offline atau ditolak bukan merupakan bukti bahwa halaman bersama telah dihapus. Sambungkan kembali atau tanyakan kepada pemiliknya, lalu periksa versi saat ini sebelum menimpa.",
      },
      "bot-knowledge": {
        title: "Tinjau kenangan dan proposal pembelajaran",
        text: "Bots' Memori & utilitas penelitian menunjukkan pengetahuan resmi untuk percakapan yang dipilih. Kenangan dan preferensi belajar adalah batas tertinggi; tuan rumah memiliki akses dan eksekusi sebenarnya.",
        steps: [
          "Buka Memori & penelitian dan pilih komputer, percakapan, dan spesialis yang dituju. Periksa konteks sebenarnya sebelum membaca atau mengedit memori.",
          "Gunakan tindakan edit, simpan, atau ingat memori eksplisit. Penarikan kembali menyiapkan permintaan yang belum terkirim; itu tidak mengirimkan prompt secara diam-diam.",
          "Tinjau bukti pembelajaran yang diambil dan proposal yang tidak dapat diubah sebelum menyetujui memori atau keterampilan. Membuka ringkasan proyek atau tinjauan impor keterampilan tidak akan menyimpan atau menginstalnya.",
          "Gunakan kontrol Simpan, Pratinjau, dan Terapkan yang ada di pemilik tujuan. Menerbitkan keterampilan yang disetujui adalah tindakan peninjauan terpisah dari pengumpulan bukti.",
        ],
        recovery:
          "Untuk revisi yang sudah usang, kehilangan akses, atau penulisan yang tidak pasti, simpan draf dan periksa status host saat ini sebelum mencoba lagi. Mengaktifkan pembelajaran nanti tidak akan mendaftarkan riwayat percakapan sebelumnya secara surut.",
      },
      "bot-research": {
        title: "Jalankan atau persiapkan Bots penelitian",
        text: "Penelitian menyimpan pertanyaan, catatan sumber yang dikutip, batasan dan hasil aktual dari percakapan yang dipilih. Pembukaan Penelitian tidak memulai model, layanan pencarian atau pemantauan.",
        steps: [
          "Buka Kenangan & penelitian > Penelitian. Masukkan pertanyaan dan tinjau semua pertanyaan publik, sumber URL, dan keikutsertaan memori.",
          "Jika pelari khusus didukung, pilih model penelitiannya yang memenuhi syarat dan layanan pencarian terdaftar yang ada. Pilihan ini tidak bergantung pada model obrolan biasa milik pakar.",
          "Gunakan Jalankan secara eksplisit, atau Persiapkan dalam obrolan untuk melakukan permintaan yang belum terkirim melalui percakapan yang ada. Kelola layanan pencarian membuka pemilik konfigurasi Alat normal host.",
          "Baca ringkasan yang diambil, judul sumber/URLs/kutipan, batasan dan hasil sebagian, gagal atau dibatalkan. Referensi sumber adalah bukti yang dilaporkan, bukan jaminan independen bahwa setiap klaim adalah benar.",
        ],
        recovery:
          "Jika penelusuran asli tidak tersedia, gunakan URL publik eksplisit atau panduan penyiapan yang ditawarkan. Penemuan alat saja tidak membuat layanan langganan atau pemantauan peristiwa berkelanjutan. Hasil yang tidak diketahui diperiksa, tidak dijalankan ulang secara otomatis pada model lain.",
      },
      tools: {
        title: "Pilih Alat atau Alat Ruang Kerja",
        text: "Alat & petunjuknya berisi alat MCP yang mencakup komputer, Amble Alat dan instruksi agen. Alat Ruang Kerja Asli adalah layar ruang kerja terpisah.",
        steps: [
          "Buka Pengaturan > komputer yang dipilih > Alat & petunjuk. Tambahkan atau edit alat yang disimpan, tempelkan konfigurasi, atau uji koneksi alat yang disimpan.",
          "Di bawah alat yang disimpan, Amble Alat menyimpan akses lintas komputer, instruksi agen, alat browser, penggunaan komputer, petunjuk metadata, dan keterampilan. Untuk GitHub atau Linear pengaturan read-only dan UI alat tersimpan, buka halaman Koneksi komputer dan tinjau konfigurasi, dukungan penyedia, dan kepercayaan sebelum menyimpan.",
          "Gunakan Alat Ruang Kerja untuk Tugas, Papan, Lingkungan, dan Pembersihan asli yang didukung oleh tuan rumah. Pilih ruang kerja yang diizinkan secara eksplisit; pilihan ini tidak mengubah ruang kerja aktif Anda.",
          "Alat Ruang Kerja Tambah membuka koneksi, status, atau formulir resep yang ada; itu tidak menyimpan, menjalankan perintah atau memberikan akses.",
        ],
        recovery:
          "Konfigurasi agen MCP tidak membuat koneksi Jira/Linear asli. Host offline, ditolak, dan tidak didukung memiliki pemulihan berbeda; gunakan status yang ditunjukkan oleh fitur sebenarnya.",
      },
      tasks: {
        title: "Gunakan Tugas Jira atau Linear",
        text: "Tugas Asli menggunakan koneksi Jira atau Linear yang disimpan di komputer yang dipilih. Ini terpisah dari pengaturan read-only MCP agen, dan pemilihan proyek/tim penyedia tetap berada di dalam Tasks.",
        steps: [
          "Buka Alat Ruang Kerja > Tugas jika ditawarkan. Gunakan Tambahkan untuk membuka formulir koneksi asli yang ada, lalu selesaikan konfigurasi eksplisitnya dan simpan alur.",
          "Ketika host online dan akses manajemen/tulis Anda memenuhi syarat dan sumber asli Jira atau Linear dikonfigurasi, buka Tugas dari menu ruang kerja + atau panel tab Baru di salah satu mode Antarmuka.",
          "Pilih proyek/tim sumber dan penyedia di Tugas. Baca daftar masalah dan detailnya, lalu tinjau setiap tindakan pembuatan, pengeditan, transisi, atau ruang kerja terkait masalah sebelum mengirimkannya.",
          "Untuk operasi penyedia yang tertunda atau tidak pasti, periksa jurnal operasi yang disimpan dan pemulihan. Jangan membuat masalah atau koneksi duplikat untuk menggantikan hasil yang tidak diketahui.",
        ],
        recovery:
          "Sumber saat ini berada dalam lingkup komputer; Amble tidak menyimpulkan koneksi proyek-ke-pelacak dari ruang kerja saat ini. Jika Tugas tidak ada, periksa metadata sumber asli, kemampuan host, koneksi, dan izin.",
      },
      board: {
        title: "Rencanakan pekerjaan dengan Dewan ruang kerja",
        text: "Papan melacak status perencanaan proyek manual. Status kartu atau catatan kemajuan tidak membuktikan bahwa agen, skrip, tes, atau tugas terkait telah selesai.",
        steps: [
          "Buka Workspace Tools > Workspace board untuk ruang kerja/proyek yang dituju. Gunakan Tambahkan untuk memfokuskan formulir Tambahkan status yang ada saat Anda menginginkan kolom baru.",
          "Gunakan status kartu, Pindah ke atas/Pindah ke bawah, catatan kemajuan, dan Kontrol terbuka. Unassigned menyimpan catatan kemajuannya ketika kartu tidak memiliki kolom status.",
          "Gunakan tindakan Ganti Nama, Pindahkan ke kiri/kanan, atau Hapus kolom secara eksplisit. Menghapus status yang tidak kosong memerlukan pemilihan status pengganti.",
          "Jika didukung, aktifkan Tautkan pembaruan tugas, lalu Periksa tugas tertaut. Pilih transisi dan konfirmasikan peninjauannya sebelum Perbarui tugas tertaut; mengubah kolom papan saja tidak melakukan transisi penyedia tersebut.",
        ],
        recovery:
          "Jika terjadi konflik revisi, simpan catatan lokal Anda dan tinjau snapshot host yang diperbarui sebelum menyimpannya lagi. Pembaruan tugas tertaut yang gagal membuat status dewan tidak berubah.",
      },
      environments: {
        title: "Tinjau dan jalankan resep lingkungan ruang kerja",
        text: "Lingkungan mengelola resep ruang kerja eksplisit dan waktu prosesnya. Hal ini memerlukan kemampuan host dan otoritas manajemen/penulisan saat ini; hanya membuka panel tidak memberikan apa-apa.",
        steps: [
          "Buka Alat Ruang Kerja > Lingkungan pengembangan untuk komputer, proyek, dan ruang kerja yang dituju. Tambahkan mengungkapkan editor resep yang ada.",
          "Edit dan validasi resep JSON yang sebenarnya, simpan melalui pemiliknya dan minta peninjauan perintah. Pengeditan membatalkan ulasan lama; tidak valid JSON tidak dapat mengirimkan resep yang valid sebelumnya.",
          "Baca perintah yang telah ditinjau secara tepat dan gunakan perintah Jalankan yang telah ditinjau hanya jika Anda menginginkan efeknya. Ulasan itu sendiri tidak menghasilkan apa-apa.",
          "Gunakan tindakan ruang kerja lingkungan Hubungkan atau Buka secara eksplisit setelah hasil runtime yang dikonfirmasi. Koneksi Amble yang disimpan dan SSH autentikasi/peninjauan kunci host mempertahankan pemilik yang ada.",
        ],
        recovery:
          "Untuk respons yang hilang, Segarkan dan periksa waktu proses. Coba lagi pengiriman perintah yang ditinjau menggunakan kembali identitas tinjauan/operasi asli saat ditawarkan; Penghancuran mempertahankan konfirmasi destruktifnya. Jangan luncurkan pengganti Buat secara otomatis.",
      },
      cleanup: {
        title: "Tinjau pembersihan ruang kerja",
        text: "Pembersihan ruang kerja memindai dan meninjau kandidat melalui pemilik host yang ada. Daftar kandidat bukanlah izin untuk mengarsipkan atau menghapus karya aktif.",
        steps: [
          "Buka Alat Ruang Kerja > Pembersihan ruang kerja untuk proyek yang dimaksud. Periksa alasan komputer, proyek, dan perlindungan saat ini.",
          "Jalankan pemindaian yang ditawarkan, periksa detail kandidat, dan pilih hanya pekerjaan yang ingin Anda bersihkan.",
          "Tinjau efek yang diusulkan secara tepat dan lengkapi konfirmasi arsip yang ada. Pertahankan pekerjaan aktif, draf, dan sumber daya yang dilindungi dengan pemiliknya saat ini.",
        ],
        recovery:
          "Jika cakupan, akses, atau status kandidat berubah, segarkan dan tinjau kembali. Pembersihan memiliki tindakan Buka, bukan formulir Tambahkan, dan bukan merupakan alur kerja penggabungan atau penghapusan cabang otomatis.",
      },
      overview: {
        title: "Bagaimana Amble bekerja",
        text: "Amble menghubungkan pekerjaan proyek, percakapan AI, dan aplikasi langsung. Komputer menampung file dan proses; perangkat yang terhubung menunjukkan karya yang diizinkan oleh pemiliknya untuk Anda gunakan.",
        steps: [
          "Mulai di Proyek. Pilih komputer, lalu proyek atau aplikasi bersama. Periksa nama komputer sebelum membuka atau berganti pekerjaan.",
          "Buka ruang kerja untuk menyatukan percakapan dan pandangan pendukungnya. Di desktop, aplikasi dan percakapan dapat muncul bersebelahan; tata letak yang ringkas menyediakan cara untuk beralih di antara keduanya.",
          "Minta perubahan pada agen, gunakan terminal, atau mulai pratinjau aplikasi. Ini adalah tindakan terpisah: membuka proyek atau membaca Bantuan tidak memulai agen atau aplikasi.",
          "Tinjau hasilnya sebelum membagikan undangan atau menerbitkan rilis. Proses yang berjalan saja tidak membuktikan bahwa suatu aplikasi berfungsi.",
        ],
        recovery:
          "Baru mengenal Amble? Buka panduan opsional di bawah. Anda dapat menutupnya dan kembali bekerja; pilihan pengaturan eksplisit ditangani oleh pengaturan yang ada.",
      },
      navigation: {
        title: "Temukan jalan keluarnya Amble",
        text: "Proyek adalah tempat untuk menemukan proyek dan aplikasi bersama. Aktivitas membantu Anda kembali bekerja yang membutuhkan perhatian. Pengaturan membedakan perangkat ini dari komputer yang dipilih.",
        steps: [
          "Gunakan pencarian Proyek dan komputer atau filter proyeknya untuk menemukan pekerjaan. Jika item yang disimpan tidak ada, periksa filter dan tampilan pekerjaan yang diarsipkan sebelum membuat proyek lain.",
          "Buka percakapan, aplikasi, atau tab pendukung di ruang kerja. Secara Sederhana, buka Alat Pengembang untuk kontrol ruang kerja tingkat lanjut; Penuh membuat lebih banyak kontrol terlihat.",
          "Di ponsel, gunakan menu utama untuk kembali ke Proyek dan tindakan File atau alat ruang kerja untuk mendukung tampilan. Pratinjau aplikasi kembali ke Agen.",
          "Gunakan ? menu untuk Bantuan, catatan rilis, diagnostik, dan pelaporan masalah. Pintasan keyboard muncul di perangkat yang mendukungnya.",
        ],
        recovery:
          "Mengalihkan tampilan tidak berarti menghentikan kerjanya. Gunakan tindakan penghentian aplikasi, agen, atau terminal ketika Anda ingin mengakhirinya.",
      },
      interface: {
        title: "Pilih Sederhana atau Penuh",
        text: "Pengaturan > Tampilan > Antarmuka mengubah seberapa banyak detail ruang kerja yang ditampilkan pada perangkat ini. Itu tidak memberikan akses pengembangan atau mengubah izin komputer yang terhubung.",
        steps: [
          "Pilih Sederhana untuk berpindah dari Proyek melalui percakapan, pratinjau, dan berbagi, dengan alat pengembang tersedia melalui pengungkapan.",
          "Pilih Penuh untuk ruang kerja yang lebih padat dan alat pendukungnya yang terlihat. Botjam presentasi menggunakan tujuan penerbitan yang didukung host yang sama.",
          "Gunakan Penampilan dan Tata Letak untuk menyesuaikan antarmuka, lebar konten, dan preferensi panel. Pilihan yang disimpan termasuk dalam kontrol pengaturan yang ada.",
        ],
        recovery:
          "Tindakan yang hilang mungkin memerlukan komputer yang terhubung, kemampuan atau izin yang berlaku. Mengubah Antarmuka tidak dapat memenuhi persyaratan tersebut.",
      },
      account: {
        title: "Apakah saya memerlukan akun Amble?",
        text: "Pekerjaan lokal dan koneksi komputer langsung yang ada dapat digunakan tanpa akun Amble. Akun Amble dan akun penyedia AI memiliki tujuan yang berbeda.",
        steps: [
          "Pada instalasi baru, gunakan opsi masuk yang tersedia atau pilih Lanjutkan tanpa akun. Anda dapat kembali ke pengaturan akun nanti.",
          "Kelola akun Amble Anda di Pengaturan > Akun. Setelah masuk email, pilih komputer yang ingin Anda pasangkan dan gunakan Pasangkan dan lanjutkan, atau Lanjutkan tanpa pemasangan baru.",
          "Siapkan proses masuk atau kunci penyedia pengkodean di pengaturan AI & Agen komputer yang dipilih. Masuk ke Amble tidak berarti masuk ke semua penyedia AI.",
        ],
        recovery:
          "Layanan yang didukung akun dapat memiliki persyaratan masuk dan paketnya sendiri. Jika layanan akun tidak tersedia, gunakan pekerjaan lokal yang didukung dan pemulihan yang ditunjukkan oleh layanan tersebut.",
      },
      walkthrough: {
        title: "Buka atau tinggalkan panduan opsional",
        text: "Panduan ini merupakan panduan pengenalan dan pengaturan opsional. Ini tersedia dari Bantuan dan dari Pengaturan > Dukungan > Tentang > Buka panduan.",
        steps: [
          "Pilih Panduan opsional di bawah bila Anda menginginkan panduan. Sesi Proyek pertama mungkin juga menawarkan Perlu panduan?. Menampilkan tawaran itu tidak membuka panduan.",
          "Bacalah pelajaran sesuai kecepatan Anda sendiri. Koneksi, izin, penamaan komputer, dan pengaturan agen menggunakan kontrol yang ada jika berlaku.",
          "Pilih Lewati ke video untuk mencapai pelajaran terakhir jika ditawarkan. Pemutaran video bersifat eksplisit, dan instruksi tertulis tetap tersedia.",
          "Pilih Tutup panduan untuk keluar, atau Buka Amble di akhir untuk kembali melalui Proyek normal atau permulaan pekerjaan yang dipilih.",
        ],
        recovery:
          "Jika panduan tidak dapat dimuat, gunakan tindakan Coba Lagi atau Tutup panduan. Menutup tidak membatalkan pilihan pengaturan yang Anda simpan secara eksplisit.",
      },
      connect: {
        title: "Hubungkan komputer",
        text: "Hubungkan komputer pemilik proyek atau aplikasi yang ingin Anda gunakan. Entri komputer yang disimpan terpisah dari koneksi yang sedang berfungsi.",
        steps: [
          "Di Proyek, pilih Hubungkan atau Tambahkan komputer. Pilih salah satu metode koneksi yang tersedia di perangkat ini.",
          "Ikuti alur penyandingan, alamat, atau undangan metode tersebut. Konfirmasikan komputer yang dituju sebelum menerima permintaan pemasangan atau akses.",
          "Setelah terhubung, pilih proyek yang diizinkan atau aplikasi bersama. Memasangkan saja tidak memberikan pengeditan proyek, terminal, atau kontrol seluruh desktop.",
        ],
        recovery:
          "Jika komputer sedang offline, buka Amble di sana dan periksa pengaturan koneksi dan jaringannya. Pertahankan koneksi yang tersimpan saat menyelidiki; pemutusan sementara tidak perlu menghapusnya.",
      },
      "connection-methods": {
        title: "Pilih metode koneksi",
        text: "Alur Connect menawarkan metode yang didukung oleh perangkat Anda dan komputer yang dipilih. Ketersediaan dapat berbeda antara desktop, ponsel, dan browser.",
        steps: [
          "Untuk komputer terdekat, gunakan penemuan jaringan lokal atau aliran alamat langsung yang ditawarkan. Simpan kedua perangkat di jaringan yang memungkinkan keduanya menjangkau satu sama lain.",
          "Untuk undangan, buka tautan yang tersedia atau pindai kode QR dan selesaikan konfirmasi yang ditampilkan. Undangan hanya memberikan akses yang dijelaskan oleh pemiliknya.",
          "Untuk komputer akun, masuk ke akun yang dimaksud dan pilih komputer yang akan dipasangkan. Kegagalan pemasangan tetap tersedia untuk dicoba lagi.",
          "Gunakan opsi soket, pipa, atau SSH tingkat lanjut hanya jika perangkat saat ini menawarkannya dan Anda memiliki tujuan yang benar. Ini adalah metode koneksi, bukan pemberian izin.",
        ],
        recovery:
          "Metode penemuan yang tidak didukung berbeda dengan pencarian yang tidak menemukan komputer. Ikuti batasan yang ditampilkan dan pilih metode lain yang didukung.",
      },
      reconnect: {
        title: "Hubungkan kembali komputer offline",
        text: "Komputer offline tidak dapat menyediakan data proyek baru, video aplikasi, atau balasan agen. Entri yang disimpan mungkin masih menampilkan informasi terakhir yang diketahui.",
        steps: [
          "Periksa nama komputer dan status koneksi di Proyek atau Pengaturan > Koneksi komputer yang dipilih.",
          "Pastikan Amble berjalan di komputer, dalam keadaan aktif, dan kedua ujungnya memiliki akses jaringan. Hubungkan kembali menggunakan tindakan yang tersedia pada koneksi tersimpan.",
          "Jika jaringan, alamat, atau jalur relai berubah, tinjau detail koneksi yang disimpan. Gunakan panduan koneksi atau percobaan ulang kesalahan sebelum membuat pasangan lain.",
          "Saat tersambung kembali, segarkan tampilan yang terpengaruh dan konfirmasikan statusnya. Koneksi yang dipulihkan tidak dengan sendirinya membuktikan bahwa pratinjau yang dihentikan atau tugas yang gagal telah dimulai ulang.",
        ],
        recovery:
          "Jika akses dicabut, menyambungkan kembali tidak dapat memulihkannya. Tanyakan kepada pemilik komputer atau aplikasi tentang akses baru yang sesuai.",
      },
      viewer: {
        title: "Apa yang dapat dilakukan oleh penampil khusus Aplikasi?",
        text: "Akses khusus aplikasi memungkinkan Anda menggunakan aplikasi yang dibagikan secara eksplisit. Itu tidak menyediakan file sumber, agen, terminal, pengaturan host atau akses seluruh desktop.",
        steps: [
          "Buka aplikasi bersama dari Projects atau tukarkan undangan Bagikan aplikasi pemilik.",
          "Gunakan input dan kontrol navigasi aplikasi yang tersedia. Akses khusus aplikasi tidak mencakup file sumber, agen, terminal, pengaturan host, atau akses seluruh desktop.",
          "Jika Anda perlu mengedit proyek atau menggunakan obrolan agen, mintalah pemilik komputer untuk memberikan akses pengembangan ke proyek tersebut.",
        ],
        recovery:
          "Jika aplikasi hilang atau akses ditolak, minta pemiliknya untuk memeriksa berbagi dan melihat pratinjau ketersediaan. Perubahan antarmuka dan pemasangan lainnya tidak memperluas hibah khusus aplikasi.",
      },
      access: {
        title: "Pahami pemilik, pengembang, dan akses aplikasi",
        text: "Koneksi, pemasangan, dan otorisasi terpisah. Komputer memiliki keputusan akses, termasuk proyek dan aplikasi bersama mana yang dapat digunakan perangkat.",
        steps: [
          "Periksa apakah Anda terhubung ke komputer yang dituju dan menggunakan proyek atau aplikasi bersama yang dimaksudkan.",
          "Untuk pekerjaan pengembangan, mintalah pemilik memberikan akses yang diperlukan ke proyek eksplisit. Proyek yang diizinkan tidak mengotorisasi setiap folder di komputer.",
          "Kelola undangan dan akses perangkat di kontrol berbagi dan perangkat tepercaya yang ada. Konfirmasikan cakupannya sebelum membuat atau menerima undangan.",
          "Saat menghapus akses, gunakan tindakan pencabutan dari pemilik izin. Pencabutan mengakhiri sesi yang terpengaruh; ini berbeda dengan sekadar menutup tampilan di perangkat Anda.",
        ],
        recovery:
          "Untuk tindakan yang ditolak, mintalah pemilik untuk meninjau hibah yang diperlukan. Jangan pernah menempelkan token atau detail undangan pribadi ke dalam terbitan publik.",
      },
      project: {
        title: "Pilih atau tambahkan proyek",
        text: "Sebuah proyek mengidentifikasi sumber dan aplikasi di komputer tertentu. Ruang kerja adalah tempat untuk bekerja dalam proyek tersebut.",
        steps: [
          "Di Proyek, pilih komputer dan proyek yang boleh Anda gunakan. Periksa kedua nama sebelum mengedit.",
          "Pilih Tambahkan proyek untuk menggunakan metode folder, kloning, atau impor yang ditawarkan oleh komputer itu. Pilih tujuan yang dituju dan ikuti validasi sebelum konfirmasi.",
          "Buka proyek dan pilih ruang kerja yang ada, atau mulai yang baru. Proyek, folder, dan ruang kerja yang ada adalah pilihan terpisah.",
        ],
        recovery:
          "Untuk proyek yang hilang, periksa filter komputer dan Proyek, pekerjaan yang diarsipkan, dan status koneksi. Untuk izin yang hilang, tanyakan kepada pemilik komputer daripada memindahkan file di luar proyek yang disetujui.",
      },
      workspace: {
        title: "Gunakan percakapan dan tampilan pendukung ruang kerja",
        text: "Ruang kerja menyatukan percakapan dan pandangan pendukung. Proyek, komputer, dan pohon kerjanya menentukan file dan proses mana yang terpengaruh oleh tindakan tersebut.",
        steps: [
          "Buka ruang kerja dari Projects. Periksa konteks komputer, proyek, dan cabang atau pohon kerjanya sebelum meminta perubahan.",
          "Gunakan tab atau menu alat yang ada di ruang kerja untuk membuka File, Perubahan, terminal, pratinjau, atau panel plugin yang tersedia.",
          "Pada layar lebar, atur tampilan pendukung di samping percakapan. Pada layar ringkas, alihkan tampilan dan gunakan kontrol kembali untuk kembali.",
          "Sebelum menutup atau menghentikan apa pun, bedakan panel percakapan dari agen yang sedang berjalan, dan tab terminal dari prosesnya. Ikuti konfirmasi yang ditampilkan saat pekerjaan aktif.",
        ],
        recovery:
          "Jika tampilan milik komputer atau ruang kerja lain, kembalilah ke ruang kerja yang dimaksud sebelum melanjutkan. Jangan menafsirkan tampilan lama yang terlihat sebagai data yang baru dimuat.",
      },
      "workspace-start": {
        title: "Mulailah dengan Obrolan, Pratinjau, atau Terminal",
        text: "Layar Baru memisahkan pemilihan mode awal dari peluncurannya. Memilih mode atau profil terminal tidak mengirim pesan atau memulai proses.",
        steps: [
          "Pilih komputer dan proyek yang dituju pada layar Baru, lalu buka pemilih mulai.",
          "Pilih Obrolan untuk menggunakan komposer, Pratinjau untuk menggunakan tindakan awal pratinjau, atau entri Terminal untuk menggunakan terminal default atau profil CLI yang dikonfigurasi.",
          "Untuk perubahan profil terminal, pilih Kelola profil di bagian bawah Terminal. Profil milik komputer yang dipilih.",
          "Tinjau target yang dipilih dan gunakan tindakan utama eksplisit mode tersebut. Kesalahan penyiapan dan izin tetap terjadi pada pemilik tindakan tersebut.",
        ],
        recovery:
          "Jika suatu mode tidak tersedia, periksa kemampuan host yang dipilih dan pengaturan yang diperlukan. Simpan draf komposer yang belum selesai sambil menyelesaikan konfigurasi.",
      },
      archive: {
        title: "Tutup atau arsipkan pekerjaan",
        text: "Menutup panel, mengarsipkan pekerjaan, dan menghapus file proyek memiliki efek berbeda. Gunakan tindakan yang sesuai dengan apa yang ingin Anda hentikan atau hapus.",
        steps: [
          "Gunakan Tutup untuk menghapus panel percakapan terbuka saat Anda ingin mengubah tata letak. Pekerjaan agen yang sedang berlangsung dan drafnya tetap dipertahankan oleh pemiliknya yang sudah ada.",
          "Gunakan Arsip dari ruang kerja atau menu anak terkelola untuk memindahkannya dari daftar aktif. Ikuti konfirmasi agen berjalan sebelum menerima.",
          "Buka pekerjaan yang diarsipkan dari Projects untuk menemukan pekerjaan yang disimpan. Periksa komputer dan filter yang benar jika tidak segera terlihat.",
        ],
        recovery:
          "Bacalah konfirmasi yang merusak dengan cermat. Pengarsipan bukanlah gabungan Git, pencadangan sistem file, atau izin untuk menghapus cabang atau direktori proyek.",
      },
      chat: {
        title: "Mintalah perubahan pada agen",
        text: "Komputer yang dipilih menjalankan agen pengkodean dan memasok penyedia dan model yang tersedia. Sebuah prompt mungkin membagikan konten proyek yang dipilih dengan penyedia tersebut.",
        steps: [
          "Buka percakapan proyek yang dimaksud. Jelaskan hasil yang Anda inginkan, konteks yang relevan, dan kendala apa pun.",
          "Pilih agen, model, dan mode tugas yang tersedia. Konfigurasikan penyedia yang hilang di Pengaturan > AI & Agen komputer yang dipilih.",
          "Tinjau lampiran dan konteks proyek, lalu kirimkan secara eksplisit. Tanggapi permintaan izin atau persetujuan apa pun melalui kontrol yang ditampilkan.",
          "Baca respons terakhir, periksa file yang diubah, dan coba perilaku aplikasi yang terpengaruh. Pergantian agen yang telah selesai bukanlah ujian kelulusan atau rilis yang dipublikasikan.",
        ],
        recovery:
          "Untuk permintaan yang gagal, simpan detail percakapan dan diagnostik. Periksa kesiapan penyedia, ketersediaan model, koneksi dan kuota sebelum mencoba kembali.",
      },
      ai: {
        title: "Pilih perangkat lunak AI dan model koneksi",
        text: "Perangkat lunak pengkodean, koneksi model, dan perutean terkait tetapi pengaturannya berbeda. Agen yang terinstal masih memerlukan koneksi model yang dapat digunakan.",
        steps: [
          "Buka Pengaturan komputer yang dipilih > AI & Agen. Gunakan perangkat lunak Agen untuk memeriksa alat dan profil yang didukung.",
          "Gunakan Koneksi untuk akun atau kunci penyedia. Ikuti proses masuk atau pengaturan kunci penyedia; jauhkan kredensial dari obrolan, tangkapan layar, dan laporan publik.",
          "Kembali ke komposer dan pilih agen dan model yang tersedia. Gunakan Penggunaan untuk memeriksa laporan yang sebenarnya disediakan oleh penyedia.",
        ],
        recovery:
          "Daftar katalog atau kredensial yang disimpan tidak membuktikan bahwa inferensi sudah siap. Ikuti kesalahan otentikasi, instalasi, kemampuan atau layanan yang dilaporkan.",
      },
      models: {
        title: "Temukan model dan pengaturan perutean",
        text: "Komposer menampilkan model yang disediakan oleh komputer dan penyedia yang dipilih. Kontrol Perutean Lanjutan termasuk dalam pengaturan AI & Agen yang ada.",
        steps: [
          "Buka pemilih model dan cari daftar yang tersedia. Periksa penyedia, model, dan opsi alasan atau mode yang didukung sebelum mengirim.",
          "Untuk model yang hilang, periksa koneksi penyedianya dan pemilihan model yang diaktifkan. Nama yang muncul di katalog tidak memberikan akses pada akun Anda.",
          "Secara Lengkap, gunakan Perutean untuk Penyedia & kunci, Model & rute, Aktivitas dan Pengaturan. Pertahankan pilihan eksplisit saat mengaktifkan model tambahan.",
        ],
        recovery:
          "Jika rute atau model gagal, gunakan kesalahan aktual dan kontrol pengaturannya. Jangan mencoba lagi dengan menambahkan kunci duplikat yang disimpan atau memposting kredensial yang disimpan.",
      },
      permissions: {
        title: "Tanggapi persetujuan dan izin agen",
        text: "Agen dapat meminta persetujuan sebelum melakukan tindakan yang dilindungi. Membaca permintaan, mengubah presentasi, atau memasangkan perangkat tidak menyetujui tindakan tersebut.",
        steps: [
          "Baca tindakan yang diminta, proyek, dan cakupan komputer. Periksa setiap perintah atau file terpengaruh yang disediakan oleh permukaan persetujuan.",
          "Setujui hanya jika operasi yang dijelaskan sesuai dengan maksud Anda, atau tolak dan jelaskan perubahan yang diperlukan dalam percakapan.",
          "Gunakan pemilik pengaturan yang ada untuk perubahan izin terus-menerus. Persetujuan satu kali dan kebijakan tersimpan dapat memiliki cakupan yang berbeda.",
        ],
        recovery:
          "Jika izin tidak tersedia untuk perangkat Anda, tanyakan kepada pemilik komputer. Kontrol tersembunyi atau agen yang berjalan bukanlah bukti otorisasi.",
      },
      "task-modes": {
        title: "Pilih mode tugas",
        text: "Mode tugas mengubah cara Amble mengatur permintaan agen. Ketersediaan model, persetujuan, batasan yang dikonfigurasi, dan izin host masih berlaku.",
        steps: [
          "Buka menu mode tugas di samping komposer dan pilih mode yang didukung oleh komputer dan agen saat ini.",
          "Gunakan Multitask bila Anda ingin subtugas berguna didelegasikan ke subagen. Ini juga mencoba mendelegasikan pada permintaan berikutnya, menghormati jumlah pekerja yang eksplisit dan menggunakan kembali tugas yang ada untuk tindak lanjut.",
          "Jika delegasi diblokir, periksa alat yang dilaporkan, izin atau batas kapasitas dan jumlah pekerja yang dikonfirmasi. Pekerja yang diminta dan pekerja yang berjalan berbeda.",
          "Manajer adalah bagian dari aplikasi dan memiliki halaman dan percakapannya sendiri. Itu tidak memberikan izin eksekusi atau penyedia.",
        ],
        recovery:
          "Pilihan yang disimpan dan percakapan yang ada dipertahankan. Tuan rumah tetap memutuskan kemampuan, izin, dan persetujuan.",
      },
      subagents: {
        title: "Ikuti pekerjaan subagen",
        text: "Subagen memperlihatkan anak-anak yang dibuat oleh obrolan saat ini, termasuk anak-anak lintas komputer. Ini bukan direktori setiap agen di setiap komputer.",
        steps: [
          "Buka Subagen dalam percakapan saat ini dan pilih anak untuk membacakan karyanya. Komputer offline dihilangkan dari daftar ini.",
          "Gunakan percakapan orang tua untuk mengirimkan pekerjaan tindak lanjut melalui pemilik tugas yang ada alih-alih membuat tugas duplikat yang tidak terkait.",
          "Pilih Tutup untuk panel percakapan terbuka anak ketika Anda hanya ingin mengubah tata letak. Pilih Arsip untuk anak yang dikelola ketika Anda ingin mengarsipkannya, dan ikuti konfirmasi pekerjaan yang sedang berjalan.",
        ],
        recovery:
          "Untuk komputer offline, gunakan koneksi tersimpan dan kontrol pemulihan. Menutup panel percakapan anak tidak membatalkan pekerjaan anak yang sedang berlangsung.",
      },
      usage: {
        title: "Pahami penggunaan dan kuota",
        text: "Laporan penggunaan bergantung pada penyedia yang terhubung dan layanan akun. Laporan yang hilang, saldo, dan jumlah permintaan yang tersisa menggambarkan hal yang berbeda.",
        steps: [
          "Buka Penggunaan dari sidebar atau pengaturan AI & Agen komputer yang dipilih. Periksa akun, penyedia, dan periode pelaporan mana yang dijelaskan oleh nilai yang ditampilkan.",
          "Bandingkan paket atau jatah yang ditampilkan di Pengaturan dengan penggunaan yang dilaporkan untuk akun dan periode yang sama sebelum Anda mengganti penyedia atau model.",
          "Untuk kesalahan kuota atau autentikasi, ikuti pemulihan akun atau penyedia yang ada. Permintaan yang gagal dapat memiliki hasil penerimaan yang berbeda dari permintaan yang diselesaikan.",
        ],
        recovery:
          "Untuk laporan yang tidak tersedia, sambungkan kembali atau gunakan kontrol akun yang didukung penyedia. Jangan pernah menyimpulkan sisa tunjangan dari percakapan lama atau layanan yang belum dikonfigurasi.",
      },
      preview: {
        title: "Mulai dan gunakan pratinjau aplikasi",
        text: "Pratinjau menjalankan aplikasi proyek yang dikonfigurasi di komputernya dan memungkinkan perangkat resmi berinteraksi dengannya. Siklus hidup agen dan aplikasi bersifat independen.",
        steps: [
          "Buka proyek atau ruang kerja yang diinginkan, pilih tindakan Aplikasi atau pratinjaunya, dan gunakan Mulai pratinjau saat ditawarkan.",
          "Ikuti panduan penyiapan yang hilang untuk meninjau perintah dan target memulai aplikasi. Memulai suatu proses tidak menjamin bahwa aplikasi telah siap.",
          "Gunakan aplikasi saat pratinjau melaporkan bahwa aplikasi tersebut tersedia. Di desktop, pratinjau startup dapat menempatkan aplikasi dan terminal startupnya di samping percakapan.",
          "Hentikan aplikasi dengan kontrol pratinjaunya atau hentikan agen dengan kontrol percakapannya, sesuai dengan pekerjaan yang ingin Anda akhiri.",
        ],
        recovery:
          "Untuk permulaan yang gagal, periksa terminal startup dan coba lagi kesalahannya atau panduan pengaturannya. Penonton khusus aplikasi harus meminta pemilik untuk memulai atau memperbaiki aplikasi bersama.",
      },
      "preview-controls": {
        title: "Navigasi aplikasi dan kontrol pratinjau",
        text: "Pratinjau presentasi, navigasi aplikasi, dan kontrol proses memiliki efek terpisah. Jaga agar jalur kembali ke ruang kerja Anda tetap terlihat saat mengubah presentasi.",
        steps: [
          "Gunakan kontrol Aplikasi dan Agen untuk berpindah antara aplikasi dan percakapannya. Pilih aplikasi di perangkat seluler dari Projects atau peluncur.",
          "Buka manajemen pratinjau melalui ikon perkakas untuk tindakan yang tersedia pada aplikasi saat ini. Gunakan kontrol mulai, berhenti, atau target yang ada hanya jika Anda menginginkan efek tersebut.",
          "Jika kontrol Mundur dan Depan browser tersedia, aktifkan melalui opsi pratinjau. Menampilkan kontrol navigasi tidak memerlukan memulai ulang aplikasi.",
          "Pada pratinjau aplikasi asli, gunakan alat Workspace, tangkapan layar, dan kontrol aktivitas yang tersedia. Akses khusus aplikasi mempertahankan kontrol terbatasnya.",
        ],
        recovery:
          "Jika input atau konten berhenti diperbarui, periksa pratinjau koneksi dan status akses sebelum memuat ulang. Hindari membuang masukan yang belum disimpan di aplikasi saat menyelidiki.",
      },
      sharing: {
        title: "Bagikan undangan aplikasi",
        text: "Berbagi aplikasi membuat akses khusus Aplikasi ke aplikasi yang diselesaikan. Ini berbeda dengan menerbitkan rilis atau membagikan situs web Amble.",
        steps: [
          "Pilih Bagikan aplikasi di proyek. Periksa komputer, aplikasi, dan cakupan Aplikasi saja sebelum membuat undangan.",
          "Buat undangan secara eksplisit, lalu kirimkan link atau kode QR nya. Penerima memiliki waktu lima menit untuk menebusnya; jendela itu bukan seumur hidup dari akses yang diberikan.",
          "Jaga agar host dan aplikasi tetap tersedia untuk penerima. Tinjau perangkat bersama dan hapus akses melalui kontrol berbagi yang ada bila diperlukan.",
        ],
        recovery:
          "Untuk tindakan Bagikan aplikasi yang tidak tersedia, periksa kesiapan pratinjau, koneksi komputer, dan izin berbagi. Untuk undangan yang sudah habis masa berlakunya, buat undangan baru secara eksplisit.",
      },
      publish: {
        title: "Publikasikan aplikasi atau buat build lokal",
        text: "Penerbitan menyiapkan rilis untuk tujuan yang didukung. Tautan pratinjau, undangan aplikasi bersama, dan rilis toko atau web yang dipublikasikan adalah hasil yang berbeda.",
        steps: [
          "Buka sidebar Explorer dari header ruang kerja dan pilih tab Publikasikan. Sederhana dan Penuh menawarkan tujuan yang sama yang didukung oleh tuan rumah.",
          "Periksa proyek, komputer, sumber dan tujuan yang dipilih. Gunakan Lokal untuk alur kerja build lokal yang tersedia, atau pilih toko, desktop, web, atau tujuan kustom yang didukung yang Anda inginkan.",
          "Selesaikan penyiapan tujuan yang hilang, tinjau efek rilis, dan konfirmasi tindakan publikasi atau pembuatannya secara eksplisit. Draf yang disimpan dan konfigurasi tujuan tetap ada dalam alur kerja tersebut.",
          "Setelah selesai, periksa artefak atau tujuan yang dihasilkan. Perintah yang menyelesaikan atau mengembalikan URL tidak dengan sendirinya memverifikasi ketersediaan publik.",
        ],
        recovery:
          "Jika hasilnya tidak diketahui, periksa status rilis dan pemulihan yang ada sebelum mencoba lagi. Pertahankan persyaratan izin konfirmasi dan penerbitan.",
      },
      "remote-desktop": {
        title: "Melihat atau mengontrol desktop jarak jauh",
        text: "Remote Desktop terpisah dari pratinjau aplikasi. Ia menggunakan akses komputer dan izin OS yang ada; berbagi hanya aplikasi tidak mengotorisasi desktop.",
        steps: [
          "Buka entri desktop jarak jauh komputer yang dipilih jika ditawarkan, pilih layar yang diinginkan, dan ikuti panduan akses dan izin.",
          "Penampil mengambil kendali ketika komputer mengizinkannya. Pilih Lihat saja untuk menonton tanpa mengirimkan masukan. Kontrol, kualitas, audio, dan pemilihan layar tetap memiliki kontrol terpisah.",
          "Gunakan Layar penuh untuk tampilan lebih besar. Di ponsel, geser ke dalam dari kedua sisi untuk memulihkan kontrol tersembunyi; di browser gunakan pintu keluar layar penuh atau pintasan yang Anda konfigurasikan.",
          "Gunakan Putuskan sambungan setelah selesai. Tinjau pintasan keyboard untuk pengikatan layar penuh/dekat saat ini alih-alih menggunakan kombinasi tombol tetap.",
        ],
        recovery:
          "Untuk pengambilan yang ditolak atau kosong, periksa izin pengambilan/input layar host dan status sesi. Kontrol seluruh desktop tidak memperluas izin proyek atau agen lainnya.",
      },
      "remote-allowance": {
        title: "Pahami batasan menonton jarak jauh",
        text: "Pengamatan jarak jauh dapat dipengaruhi oleh batasan akun, lalu lintas, dan waktu. Baca tunjangan dan pemulihan yang dilaporkan oleh host dan layanan yang terhubung.",
        steps: [
          "Periksa apakah sesi menggunakan lokal/IPC, LAN langsung atau jalur jarak jauh. Kebijakan Gratis saat ini menyediakan waktu tak terbatas untuk menonton lokal/IPC dan LAN langsung.",
          "Jika tunjangan jarak jauh yang diperbarui aktif, Gratis mencakup 30 menit per akun per bulan UTC untuk pratinjau aplikasi jarak jauh. Sesi simultan menambah waktunya, dan host harus masuk. Desktop jarak jauh yang jauh dari jaringan lokal memerlukan Premium atau lebih tinggi, sedangkan desktop LAN lokal dan langsung tetap tidak terbatas.",
          "Tingkat berbayar menghapus batas waktu luang tersebut sambil tetap mempertahankan kuota lainnya. Periksa paket akun aktual dan ketersediaan layanan di kontrol keanggotaan yang ada.",
        ],
        recovery:
          "Tunjangan menonton yang habis berakhir dengan menonton, bukan memasangkan, mengirim pesan, atau menjalankan pekerjaan agen. Host lama atau layanan yang tidak diaktifkan mungkin melaporkan ketersediaan berbeda; mengikuti status sebenarnya.",
      },
      files: {
        title: "Jelajahi dan edit file proyek",
        text: "File dan Explorer menampilkan konten dalam cakupan resmi proyek yang dipilih. Periksa ruang kerja dan pohon kerja sebelum mengedit.",
        steps: [
          "Buka File atau Explorer melalui alat ruang kerja atau kontrol tab. Pilih file yang didukung untuk melihatnya atau gunakan editor yang tersedia.",
          "Simpan melalui tindakan editor yang ada. Simpan draf yang belum disimpan saat mengganti tampilan pendukung atau mengubah tata letak.",
          "Jika file diubah di luar editor Anda, bandingkan versinya dan pilih Muat Ulang atau Timpa dengan sengaja. Timpa dapat menggantikan perubahan eksternal.",
        ],
        recovery:
          "Untuk file yang tidak tersedia, periksa koneksi, otorisasi, dan sumber yang dipilih. Folder fitur atau nama file yang terlihat bukanlah izin untuk mengakses jalur di luar proyek yang disetujui.",
      },
      changes: {
        title: "Tinjau perubahan dan konflik",
        text: "Perubahan memperlihatkan perubahan kerja atau perubahan bertahap pada ruang kerja yang dipilih. Konflik memerlukan pemeriksaan versi persisnya sebelum menyelesaikannya.",
        steps: [
          "Buka Perubahan dari Explorer atau permukaan GitHub dan pilih file yang relevan dan sisi kerja/penahapan.",
          "Baca perbedaannya sebelum menetapkan, membuang, atau menerapkan resolusi. Gunakan tindakan garis atau bongkahan hanya jika host saat ini mendukung dan menawarkannya.",
          "Untuk konflik, periksa versi yang tersedia di editor konflik dan simpan resolusi yang diinginkan. Pertahankan konfirmasi penimpaan dan destruktif yang ada.",
        ],
        recovery:
          "Jika diff sudah usang, segarkan tampilan repositori yang dipilih dan periksa sumbernya. Penyegaran belum tentu merupakan pengambilan dari jarak jauh Git.",
      },
      github: {
        title: "Gunakan GitHub, cabang dan pohon kerja",
        text: "Permukaan GitHub mengarah dengan file yang diedit di pohon kerja saat ini. Ia menggunakan repositori yang ada, pementasan dan pemilik izin host.",
        steps: [
          "Buka GitHub dan periksa komputer, proyek, pohon kerja, dan cabang saat ini. Gunakan Perubahan untuk file yang berfungsi/dipentaskan, lalu tampilkan file yang ingin Anda sertakan.",
          "Tinjau pesan set dan komit yang dipentaskan sebelum menggunakan tindakan komit manual. Alur kerja tersebut melakukan indeks bertahap; tindakan komit lain yang dihasilkan dapat memiliki cakupan berbeda.",
          "Gunakan pemilih pohon kerja untuk ruang kerja terdaftar dalam proyek ini, dan Cabang saat ini untuk peralihan cabang yang dilindungi. Ikuti perintah simpanan atau pemulihan apa pun sebelum beralih dengan perubahan.",
          "Gunakan History, Worktrees dan PR/MR untuk tampilannya masing-masing. Buka alat Git untuk cabang tingkat lanjut, simpanan, jarak jauh, dan operasi lain yang didukung.",
        ],
        recovery:
          "Pada host lama tanpa kemampuan alat Git asli, ikuti panduan pembaruan atau Buka Perubahan di Explorer. Jangan menghapus pohon kerja atau cabang hanya untuk memperbaiki masalah tampilan.",
      },
      terminal: {
        title: "Buka terminal atau profil CLI.",
        text: "Terminal berjalan pada komputer yang dipilih dalam konteks ruang kerja yang disetujui. Menutup pandangannya dan mengakhiri prosesnya adalah keputusan yang terpisah.",
        steps: [
          "Buka Terminal dari layar Baru atau menu alat/tab ruang kerja. Pilih terminal default atau profil yang dikonfigurasi, lalu gunakan tindakan peluncuran eksplisit.",
          "Kelola profil di Pengaturan > Terminal komputer yang dipilih. Tinjau profil dan target sebelum menjalankan perintah.",
          "Periksa status koneksi terminal dan status proses. Menghubungkan kembali tampilan terminal tidak membuktikan bahwa suatu perintah berhasil.",
          "Gunakan kontrol berhenti atau tutup yang ada setelah selesai dan ikuti konfirmasi proses aktif.",
        ],
        recovery:
          "Untuk kesalahan startup, periksa kesalahan aktual terminal dan konfigurasi profil. Tampilan terminal adalah ekstensi opsional; terminal dan profil tetap terpasang.",
      },
      activity: {
        title: "Temukan pekerjaan yang membutuhkan perhatian",
        text: "Kelompok aktivitas pekerjaan nyata berdasarkan perhatian dan kemajuan, seperti Membutuhkan masukan Anda, Siap meninjau dan Bekerja. Proses aplikasi dan perhatian agen adalah sinyal yang berbeda.",
        steps: [
          "Buka Aktivitas dan periksa cakupan dan filter komputer/proyek.",
          "Pilih percakapan yang sesuai untuk dibaca atau ditanggapi. Hanya membuka Aktivitas tidak mengakui setiap item.",
          "Tinjau hasilnya atau jawab permintaan persetujuan/masukan sebenarnya dalam percakapan itu. Status berjalan tidak menjamin aplikasi sehat atau lolos verifikasi.",
        ],
        recovery:
          "Jika status tampak basi, periksa koneksi host dan data terbaru percakapan. Pertahankan pekerjaan yang berjalan sambil mendiagnosis pembaruan yang hilang.",
      },
      schedules: {
        title: "Membuat atau mengelola jadwal",
        text: "Jadwal menjalankan tugas yang dikonfigurasi untuk proyek di komputer. Mereka bergantung pada host, penyedia, dan persyaratan izin yang ada.",
        steps: [
          "Buka Jadwal dan buat atau edit entri. Pilih Host sebelum Proyek ketika pemilihan komputer diperlukan, lalu jelaskan tugasnya.",
          "Tinjau ulangi, waktu dan zona waktu. Untuk cron khusus, pertahankan ekspresi yang tepat dan zona waktu yang disimpan; transisi musim panas dapat memengaruhi waktu eksekusi lokal.",
          "Pilih agen, model, dan opsi lanjutan yang tersedia, lalu simpan secara eksplisit. Gunakan tindakan Jalankan, Jeda, Edit, atau Hapus yang ada untuk jadwal tersimpan.",
        ],
        recovery:
          "Untuk proses yang terlewat atau gagal, periksa status jadwal tersebut, konektivitas komputer, dan kesiapan penyedia. Jangan menciptakan irama pengganti saat memecahkan masalah.",
      },
      notifications: {
        title: "Siapkan notifikasi di perangkat ini",
        text: "Preferensi notifikasi menjelaskan bagaimana perangkat ini harus mengingatkan Anda. Izin OS dan ketersediaan pengiriman komputer masih menentukan apakah peringatan eksternal dapat diterima.",
        steps: [
          "Buka Pengaturan > Notifikasi pada perangkat penerima dan pilih mode notifikasi yang didukung.",
          "Tinjau izin OS atau batasan pengiriman secara terpisah dari preferensi pilihan Anda. Aktivitas dapat tetap terlihat di dalam Amble meskipun peringatan eksternal tidak tersedia.",
          "Gunakan kontrol suara dan uji yang tersedia untuk memeriksa jalur yang didukung perangkat ini. Periksa kembali koneksi komputer yang dipilih apakah pengiriman bergantung padanya.",
        ],
        recovery:
          "Mode yang dipilih atau pengujian lokal yang berhasil tidak membuktikan bahwa komputer offline dapat mengirimkan peringatan di kemudian hari. Ikuti izin yang dilaporkan dan panduan koneksi.",
      },
      "settings-search": {
        title: "Temukan pengaturan dan periksa cakupannya",
        text: "Pengaturan memisahkan perangkat ini, akun Anda, komputer yang dipilih, dan konfigurasi proyek. Nama yang tampak serupa dapat mempengaruhi cakupan yang berbeda.",
        steps: [
          "Buka Pengaturan dan cari fitur atau kontrol yang Anda perlukan. Pilih hasil untuk menampilkan tujuan sebenarnya, termasuk grup lanjutan yang diciutkan jika berlaku.",
          "Periksa nama perangkat atau komputer sebelum mengedit. Alias ​​lokal perangkat dan nama seluruh komputer adalah pengaturan yang berbeda.",
          "Gunakan perilaku Simpan, Terapkan, atau simpan langsung yang ditunjukkan oleh pemilik tersebut. Masukan yang tidak valid harus diperbaiki sebelum diserahkan; simpan draft saat membuka pengungkapan.",
        ],
        recovery:
          "Untuk pengaturan yang hilang, periksa dukungan platform, koneksi, akses, dan pengungkapan Antarmuka. Ketersediaan layanan akun tidak menentukan apakah preferensi lokal dapat digunakan.",
      },
      plugins: {
        title: "Kelola plugin dan ekstensi",
        text: "Plugin yang Dapat Dieksekusi dan Ekstensi khusus katalog berbeda. Daftar, pratinjau, atau ilustrasi tidak menetapkan bahwa kode telah diinstal atau dapat dijalankan pada platform ini.",
        steps: [
          "Buka pengaturan Plugin atau Ekstensi komputer yang dipilih untuk kemampuan yang ingin Anda kelola.",
          "Tinjau persyaratan sumber, kepercayaan, kompatibilitas, dan platform sebelum menggunakan tindakan pemasangan atau pengaktifan yang didukung.",
          "Buka pengaturan plugin yang diinstal melalui entri yang ada. Gunakan kontrol pemiliknya untuk menonaktifkan atau menghapusnya, menjaga preferensi tetap yang dijelaskan oleh fitur tersebut.",
        ],
        recovery:
          "Klien toko asli dapat membatasi ekstensi yang dapat dieksekusi yang diunduh. Ikuti batasan platform sebenarnya daripada memperlakukan kartu katalog sebagai jalur instalasi.",
      },
      marketplace: {
        title: "Telusuri aplikasi dan templat Marketplace",
        text: "Marketplace menyediakan metadata katalog, pratinjau, dan tindakan instalasi atau sumber yang didukung oleh platform saat ini. Pratinjau terpisah dari proyek Anda sendiri.",
        steps: [
          "Buka Marketplace dan gunakan kontrol pencarian dan katalognya untuk menemukan aplikasi atau templat. Baca informasi sumber dan platformnya.",
          "Gunakan pratinjau yang tersedia untuk memeriksa contoh. Gunakan tindakan tambahkan, unduh, atau sumber yang didukung saat Anda ingin membuat salinan Anda sendiri.",
          "Untuk pembuatan proyek, pilih komputer yang dituju dan tujuan serta selesaikan validasi yang ada. Kemudian konfigurasikan dan mulai pratinjau proyek tersebut melalui pemilik normalnya.",
        ],
        recovery:
          "Jika data katalog atau gambar tidak dapat dimuat, periksa konektivitas dan status yang dilaporkan. Daftar offline yang terlihat tidak membuktikan bahwa pratinjau jarak jauh atau unduhannya saat ini tersedia.",
      },
      "terminal-appearance": {
        title: "Sesuaikan tampilan terminal",
        text: "Terminal Appearance adalah ekstensi opsional untuk font, warna, pratinjau, dan impor Ghostty yang ditinjau. Ruang kerja terminal, profil, dan kontrol proses tetap terpasang.",
        steps: [
          "Jika ekstensi yang didukung diinstal, buka Pengaturan > komputer yang dipilih > Plugin > Tampilan Terminal, atau tindakan Pusat Komandonya.",
          "Edit font dan warna, periksa pratinjau dan simpan melalui kontrol ekstensi. Untuk impor Ghostty, pilih file dan tinjau nilai yang diusulkan sebelum menerapkan.",
          "Gunakan Reset dengan sengaja ketika Anda ingin menghapus tampilan yang dikesampingkan. Menghapus ekstensi akan mempertahankan penggantian lokal perangkat yang tersimpan.",
        ],
        recovery:
          "Jika ekstensi tidak ada atau tidak didukung, terminal biasa masih berfungsi. Gunakan kepercayaan plugin, kompatibilitas, dan panduan platform untuk masalah instalasi.",
      },
      website: {
        title: "Bagikan Amble atau beri peringkat aplikasi",
        text: "Bagikan Amble berbagi situs web publik Amble. Itu tidak membagikan proyek, file, atau undangan aplikasi Anda.",
        steps: [
          "Buka Pengaturan > Dukungan > Tentang dan pilih Bagikan Amble.",
          "Pilih Bagikan tautan untuk membuka layanan berbagi perangkat, atau Salin tautan untuk pesan yang telah disiapkan dan tautan situs web. Membuka menu tidak melakukan tindakan apa pun.",
          "Pada perangkat Android atau iOS yang didukung, gunakan Nilai Amble untuk membuka penyimpanan yang ditunjukkan. Penilaian tetap opsional.",
        ],
        recovery:
          "Jika berbagi tidak tersedia, pilih Salin tautan. Membuka lembar saham tidak mengkonfirmasi pengiriman; gunakan Bagikan aplikasi di proyek untuk mengundang seseorang ke suatu aplikasi.",
      },
      unavailable: {
        title: "Mengapa pratinjau atau aplikasi Bagikan tidak tersedia?",
        text: "Pratinjau dan berbagi bergantung pada koneksi komputer, kesiapan aplikasi, kemampuan yang didukung, dan akses yang sesuai. Setiap persyaratan memiliki pemulihannya sendiri.",
        steps: [
          "Periksa komputer yang dipilih terhubung dan Anda membuka aplikasi atau proyek yang dimaksud.",
          "Untuk pemilik atau pengembang, buka penyiapan pratinjau dan periksa kesalahan startup atau perintah aplikasi yang hilang. Untuk akses Khusus Aplikasi, minta pemilik aplikasi untuk memulainya.",
          "Untuk Bagikan aplikasi, periksa izin berbagi dan aplikasi yang diselesaikan. Membuat undangan baru tidak memperbaiki permulaan aplikasi yang gagal.",
        ],
        recovery:
          "Gunakan tindakan penyiapan kesalahan tertentu atau coba lagi. Untuk akses yang ditolak atau dicabut, hubungi pemiliknya; untuk komputer offline, sambungkan kembali terlebih dahulu.",
      },
      "provider-recovery": {
        title: "Perbaiki agen atau model yang tidak tersedia",
        text: "Perangkat lunak agen, autentikasi akun, ketersediaan model, dan konektivitas host dapat gagal secara independen. Gunakan kegagalan yang dilaporkan untuk memilih langkah berikutnya.",
        steps: [
          "Simpan percakapan yang gagal dan baca kesalahannya. Konfirmasikan komputer yang dituju telah terhubung.",
          "Dalam pengaturan AI & Agen komputer tersebut, periksa kesiapan perangkat lunak agen dan koneksi penyedia yang dipilih. Selesaikan proses masuk atau pemulihan kunci yang ditawarkan secara eksplisit.",
          "Periksa akses model dan batas penggunaan. Pilih model lain yang sudah tersedia hanya jika sesuai dengan maksud Anda, lalu coba lagi permintaan tersebut secara eksplisit.",
        ],
        recovery:
          "Jika penyedia melaporkan pemadaman atau batas kuota, percobaan berulang yang sama mungkin tidak membantu. Catat kesalahan yang disunting dan waktu untuk dukungan; jangan pernah mengungkapkan kunci atau token masuk.",
      },
      diagnostics: {
        title: "Kumpulkan diagnostik dengan aman",
        text: "Diagnostik menjelaskan aplikasi saat ini dan status koneksi untuk pemecahan masalah. Membuka Bantuan tidak menjalankan diagnostik secara otomatis.",
        steps: [
          "Pilih Diagnostik di bawah atau dari ? menu. Pengaturan juga mempertahankan kontrol diagnostiknya.",
          "Baca laporan dan versi aplikasi/komputer serta konteks koneksinya. Gunakan kontrol diagnostik Salin eksplisit jika Anda ingin membagikannya.",
          "Tinjau salinan teks dan tangkapan layar sebelum memposting. Hapus konten proyek pribadi, kredensial, dan detail undangan dari laporan Anda.",
        ],
        recovery:
          "Laporan diagnostik adalah bukti, bukan perbaikan otomatis. Ikuti panduan sebenarnya atau lampirkan laporan yang telah ditinjau ke deskripsi masalah yang jelas.",
      },
      "issue-report": {
        title: "Laporkan masalah atau minta bantuan",
        text: "Itu? tindakan masalah GitHub di menu akan membuka tujuan pelaporan masalah Amble. Masalah publik cocok untuk masalah produk yang dapat direproduksi, bukan rahasia atau file proyek pribadi.",
        steps: [
          "Pertama cari panduan yang relevan dan pemulihan kesalahan itu sendiri. Simpan pekerjaan saat ini dan catat apa yang Anda harapkan dan apa yang sebenarnya terjadi.",
          "Kumpulkan versi aplikasi Amble, versi komputer yang terpengaruh, perangkat/platform, dan rangkaian singkat yang mereproduksi masalah. Sertakan kode diagnostik ketika ditampilkan.",
          "Pilih tindakan masalah GitHub di bawah atau di ? menu. Tinjau laporan tujuan yang ada, lalu gunakan formulir penerbitan yang sesuai.",
          "Bagikan hanya diagnostik dan tangkapan layar yang telah ditinjau. Sebutkan apakah masalahnya menyangkut pekerjaan lokal, komputer jarak jauh, aplikasi bersama, atau rilis yang diterbitkan.",
        ],
        recovery:
          "GitHub mungkin meminta Anda untuk masuk. Melaporkan masalah tidak memberikan dukungan akses ke komputer atau proyek Anda, dan pusat Bantuan ini tidak memulai percakapan dukungan AI.",
      },
      updates: {
        title: "Periksa versi, pembaruan, dan catatan rilis",
        text: "Aplikasi di perangkat Anda dan host di komputer yang terhubung dapat memiliki versi berbeda. Fitur yang lebih baru mungkin memerlukan host yang lebih baru tanpa mengubah koneksi tersimpan yang sudah ada.",
        steps: [
          "Menggunakan ? > Apa yang baru untuk membaca catatan rilis. Periksa versi aplikasi ini di Pengaturan > Dukungan > Tentang.",
          "Gunakan ? petunjuk versi komputer yang terhubung pada menu atau pengaturan komputer tersebut untuk mengidentifikasi versi hostnya. Status offline berbeda dengan versi terinstal yang tidak diketahui.",
          "Ikuti pemberitahuan pembaruan yang ada atau perbarui kontrol untuk platform yang terpengaruh. Simpan pekerjaan dan ikuti panduan memulai ulang atau penginstal sebelum menerapkan pembaruan.",
        ],
        recovery:
          "Untuk kemampuan yang ditandai tidak tersedia pada host lama, gunakan fallback yang didukung atau perbarui host tersebut. Jangan hapus pasangan atau koneksi tersimpan sebagai langkah pembaruan kecuali diperlukan migrasi eksplisit.",
      },
    },
  },
  providerRestrictions: {
    title: "Pembatasan penyedia berlaku",
    body: "Beberapa penyedia membatasi akses berbagi atau meminjamkan. Jangan membagikan model dari penyedia yang memiliki batasan: akun Anda dapat diblokir. Periksa persyaratan masing-masing penyedia.",
    restricted: "Terbatas",
    restrictedHint: "{{provider}} membatasi akses berbagi atau meminjamkan.",
    termsLink: "Ketentuan penyedia",
    termsLabel: "{{provider}} persyaratan layanan",
  },
  mobileSubscriptionRead: {
    checking: "Memeriksa status berlangganan…",
    unreachable:
      "Tidak dapat menjangkau layanan berlangganan. Coba periksa lagi rencana Anda.",
    appleUnavailable:
      "App Store tidak dapat memverifikasi status berlangganan saat ini. Coba lagi nanti.",
    storeUnavailable:
      "Penyimpanan perangkat Anda tidak tersedia. Coba lagi koneksi toko.",
    retry: "Coba Lagi",
    unavailable:
      "Status berlangganan tidak tersedia. Coba periksa lagi rencana Anda.",
  },
  purchaseHostNote: {
    mobileNote:
      "Langganan Anda berlaku untuk akun Anda. Tidak diperlukan koneksi komputer untuk berlangganan.",
    note: "Berlangganan dengan akun tempat Host Amble Anda masuk. Pemutakhiran memperbarui host tersebut.",
  },
  projectRemovalSchedules: {
    title: "Jadwal aktif menggunakan proyek ini",
    message:
      "Proses berikutnya dari jadwal ini dapat menambahkan “{{projectName}}” kembali. File di disk tidak akan diubah.",
    moveTo: "Pindahkan ke",
    chooseProject: "Pilih proyek",
    noDestination:
      "Tidak ada proyek lain di komputer ini yang dapat menjalankan jadwal ini.",
    moveHint:
      "Jadwal yang dipindahkan dijalankan di folder proyek yang dipilih. File tidak dipindahkan.",
    checkFailed:
      "Amble tidak dapat memeriksa setiap komputer untuk jadwal yang menggunakan proyek ini.",
    failed:
      "Tidak dapat memperbarui: {{names}}. Proyek tersebut tidak dihapus.",
    pause: "Jeda dan hapus",
    move: "Pindahkan dan hapus",
    keep: "Hapus saja",
  },
  retiredHostedModel: {
    label: "Model tidak tersedia",
    reason:
      "Amble tidak lagi menawarkan model atau penyedia ini (model yang dihosting dan OmniRoute). Pilih penyedia atau model lain untuk melanjutkan.",
  },
  remoteViewingAllowance: {
    desktopOffNetwork:
      "Desktop jarak jauh dari jaringan lokal Anda tersedia di Amble Premium dan lebih tinggi. Hubungkan dari jaringan yang sama, atau tingkatkan paket komputer.",
    desktopOffNetworkWithoutPurchases:
      "Desktop jarak jauh dari jaringan lokal Anda tidak tersedia pada paket komputer ini. Anda masih dapat terhubung melalui jaringan lokal.",
    localOnlyTitle: "Tampilan jarak jauh ada di Premium dan lebih tinggi",
    localOnlyBody:
      "Menonton jarak jauh dari jaringan lokal Anda tersedia di Amble Premium dan lebih tinggi. Jaringan lokal masih berfungsi. Hubungkan dari jaringan yang sama, atau tingkatkan paket komputer.",
    localOnlyBodyWithoutPurchases:
      "Melihat jarak jauh dari jaringan lokal Anda tidak tersedia pada paket komputer ini. Jaringan lokal masih berfungsi.",
    unavailableWithoutPurchases:
      "Tampilan jarak jauh tidak tersedia. Periksa waktu masuk komputer dan sisa kuota, atau sambungkan melalui jaringan lokal.",
    exhaustedWithoutPurchases:
      "Waktu menonton jarak jauh untuk akun komputer ini telah habis untuk bulan ini. Anda masih dapat terhubung melalui jaringan lokal.",
    exhaustedWithoutPurchasesReset:
      "Waktu menonton jarak jauh untuk akun komputer ini telah habis untuk bulan ini. Ini mengatur ulang {{date}}. Anda masih dapat terhubung melalui jaringan lokal.",
    exhaustedTitle: "Waktu menonton jarak jauh habis",
    exhaustedBody:
      "Anda telah menggunakan 30 menit menonton jarak jauh untuk bulan ini. Tingkatkan ke Premium untuk melanjutkan.",
    exhaustedBodyReset:
      "Anda telah menggunakan 30 menit menonton jarak jauh untuk bulan ini. Ini akan menyetel ulang {{date}}, atau meningkatkan ke Premium untuk melanjutkan.",
    ownerBody:
      "Waktu menonton jarak jauh untuk akun komputer ini telah habis untuk bulan ini. Pemilik akun dapat meningkatkan ke Premium untuk melanjutkan.",
    hoursUsedTitle: "Penglihatan jarak jauh bulanan sudah habis",
    hoursUsedBody:
      "Anda telah menggunakan jam menonton jarak jauh bulan ini pada paket Anda. Jaringan lokal masih berfungsi.",
    hoursUsedBodyReset:
      "Anda telah menggunakan jam menonton jarak jauh bulan ini pada paket Anda. Mereka mengatur ulang {{date}}. Jaringan lokal masih berfungsi.",
    probableTitle: "Tampilan jarak jauh tidak tersedia",
    probableBody:
      "Akun komputer ini mungkin tidak dapat mengakses 30 menit waktu luangnya dari jarak jauh bulan ini, atau keluar dari Amble. Pemilik akun dapat meningkatkan ke Premium untuk melanjutkan.",
    upgrade: "Tingkatkan ke Premium",
    dismiss: "Tutup",
    code: "Kode: {{code}}",
    selfConnect: "Siapkan koneksi Anda sendiri",
    selfConnectAccessibility: "Baca cara menghubungkan tanpa relai Amble",
  },
  multiAccountNotice: {
    notice:
      "Amble mendukung menghubungkan lebih dari satu akun. Memegang beberapa akun tidak selalu melanggar aturan penyedia, namun menggunakannya untuk melampaui batas penggunaan mungkin melanggar, dan penyedia Anda mungkin menandai atau menangguhkannya. Gunakan hanya akun Anda sendiri dan jangan pernah membagikannya.",
    noticeStrict:
      "Amble mendukung menghubungkan lebih dari satu akun, namun menggunakan beberapa akun untuk melewati batas penggunaan secara tegas dilarang oleh penyedia ini, dan akun Anda dapat ditangguhkan. Gunakan hanya akun Anda sendiri dan jangan pernah membagikannya.",
    switching:
      "Beralih akun untuk melampaui batas penggunaan dapat melanggar aturan penyedia Anda.",
    termsLink: "Ketentuan penyedia",
    termsLabel: "{{provider}} persyaratan layanan",
  },
  ambleRouting: {
    tab: "Amble Perutean",
    loading: "Memuat perutean…",
    emptyTitle: "Tambahkan model pertama Anda",
    emptyBody:
      "Pilih kunci atau login yang disimpan dan modelnya, lalu tambahkan lebih banyak sehingga Amble memiliki tempat untuk melanjutkan.",
    add: {
      open: "Tambahkan model",
      title: "Tambahkan model",
      connection: "Kunci atau login",
      connectionPlaceholder: "Pilih kunci atau login",
      model: "Model",
      modelPlaceholder: "Pilih model",
      noConnections:
        "Tidak ada kunci tersimpan atau login yang siap di komputer ini.",
      openConnections: "Buka Koneksi",
      noModels: "Tidak ada model yang terdaftar",
      submit: "Tambahkan ke daftar",
      cancel: "Batalkan",
      allowNewService: "Izinkan peralihan ke {{service}}",
      notNow: "Jangan sekarang",
      validation: {
        missing_connection: "Pilih kunci atau login.",
        missing_model: "Pilih model.",
        duplicate: "Model tersebut sudah terdaftar untuk kunci atau login ini.",
        unknown: "Pilihan itu tidak lagi tersedia.",
        full: "Daftarnya penuh.",
      },
    },
    returnToTop: {
      label: "Kembali ke atas saat disetel ulang",
      hint: "Kembali ke entri pertama setelah batasnya tercapai.",
    },
    row: {
      position: "Posisi {{index}}",
      moveUp: "Pindahkan {{model}} ke atas",
      moveDown: "Pindahkan {{model}} ke bawah",
      remove: "Hapus {{model}}",
      use: "Gunakan {{model}}",
      reorder: "Susun ulang {{model}}",
      subscription: "Login berlangganan",
      manualOnly: "Hanya panduan saja",
      defaultModel: "Model bawaan",
      missingConnection: "Tidak tersedia",
    },
    health: {
      running: "Amble Perutean sedang berjalan",
      runningOn: "Amble Perutean sedang berjalan · {{name}}",
      movedTo: "Amble Perutean dipindahkan ke {{name}} · {{reason}}",
      moved: "Amble Perutean dipindahkan ke akun berikutnya · {{reason}}",
      exhausted: "Amble Perutean: setiap akun berada pada batasnya",
      paused: "Amble Perutean tidak aktif",
      reason: {
        usage: "batas sesi tercapai",
        rate: "batas kecepatan tercapai",
        authentication: "diperlukan proses masuk",
        error: "kesalahan penyedia",
      },
      unavailable: {
        unsupported: "Amble Status perutean tidak tersedia di komputer ini",
        stale: "Amble Status perutean sudah kedaluwarsa",
        unreachable: "Amble Status perutean tidak tersedia",
        error: "Amble Perutean perlu diperhatikan",
      },
    },
    mode: {
      short: "Mulai masuk",
      label: "Mode awal untuk {{model}}",
      providerDefault: "Default penyedia",
      unknown: "{{mode}} (tidak ditawarkan)",
      acceptDefault: "Izinkan persetujuannya sendiri",
      acceptDefaultLabel:
        "Izinkan {{model}} menggunakan persetujuannya sendiri ketika Amble mengalihkan obrolan di sini",
      acceptDefaultHint:
        "Penyedia ini tidak memiliki mode izin. Mati, Amble tidak akan mengalihkan obrolan ke dalamnya. Aktif, obrolan berjalan dengan persetujuan default penyedia sendiri.",
    },
    status: {
      ready: "Siap",
      active: "Aktif",
      cooling: "Pendinginan hingga {{time}}",
      coolingUnknown: "Pendinginan",
      attention: "Perlu perhatian",
      attentionSignIn: "Perlu perhatian: masuk lagi",
      attentionMissing: "Perlu perhatian: kunci atau login tidak tersedia",
      off: "Mati",
      stale: "Status mungkin kedaluwarsa.",
    },
    saving: "Menyimpan…",
    saveError: {
      failed: "Tidak dapat menyimpan. Daftarnya kembali seperti semula.",
      denied:
        "Tidak disimpan. Hanya orang dengan Akses Penuh yang dapat mengubah perutean.",
      offline: "Tidak disimpan. Komputer ini sedang offline.",
      conflict:
        "Daftarnya berubah di tempat lain. Itu telah dimuat ulang; coba lagi.",
      dismiss: "Tutup",
      unknown:
        "Tidak dapat mengonfirmasi penyimpanan. Menampilkan apa yang dimiliki komputer ini sekarang.",
      consent:
        "Ditambahkan, namun beralih ke layanannya belum diperbolehkan. Hapus dan tambahkan lagi.",
    },
    state: {
      retry: "Coba Lagi",
      offlineTitle: "Tidak dapat menjangkau komputer ini",
      offlineBody: "Sambungkan kembali untuk melihat dan mengedit perutean.",
      deniedTitle: "Perutean dikelola oleh orang-orang dengan Akses Penuh",
      deniedBody:
        "Minta seseorang dengan Akses Penuh untuk mengubah daftar ini.",
      unsupportedTitle:
        "Perbarui komputer ini untuk menggunakan Amble Perutean",
      unsupportedBody: "Amble komputer ini belum menyertakan Amble Perutean.",
      failedTitle: "Tidak dapat memuat perutean",
      failedBody: "Tidak ada yang berubah. Coba lagi.",
      detail: "Detail: {{detail}}",
    },
    picker: {
      unavailable: "Amble Perutean belum dapat berjalan.",
      openSettings: "Buka pengaturan Perutean",
      listLabel: "Amble Merutekan akun dalam urutan prioritas",
      serving: "Melayani sekarang",
      standby: "Baris berikutnya",
      off: "Mati",
      atLimit: "Pada batasnya",
      atLimitUntil: "Pada batas: {{reason}}, kembali pada {{time}}",
    },
    diagnostic: {
      title: "Daftar perutean yang disimpan tidak dapat dibaca",
      body: "Amble memulai dengan daftar kosong dan membiarkan file yang rusak tidak tersentuh. Penyimpanan mungkin tidak tersedia sampai masalah tersebut diperbaiki.",
    },
    disclosure: {
      notice:
        "Gunakan hanya akun yang Anda miliki dan bayar. Ketika seseorang mengembalikan kesalahan, Amble melanjutkan yang berikutnya. Ini untuk orang-orang yang memiliki beberapa akun berbayar, bukan untuk beralih antara akun gratis atau tingkatan gratis. Beberapa penyedia membatasi jumlah akun yang dapat dimiliki oleh satu orang, atau tidak mengizinkan akun atau proyek tambahan untuk melampaui batas penggunaan. Anda bertanggung jawab untuk mengikuti ketentuan masing-masing penyedia.",
      header:
        "Amble mencobanya secara berurutan. Jika salah satu gagal, yang berikutnya melanjutkan obrolan Anda. Syarat dan batasan masing-masing layanan masih berlaku.",
      newServiceNote:
        "Beralih ke {{service}} mengirimkan riwayat obrolan ini, termasuk konten file dan hasil alat, ke {{service}}.",
      separateAccounts:
        "Saya pemilik akun ini dan ketentuan penyedianya mengizinkan saya menggunakannya dengan cara ini.",
      multipleLogins:
        "Lebih dari satu login langganan {{service}} terdaftar. Amble tidak akan beralih di antara keduanya secara otomatis.",
      freeTier:
        "{{service}} dapat menggunakan obrolan tingkat gratis untuk meningkatkan produknya.",
    },
  },
  credentialPool: {
    title: "Akun dan kunci",
    info: "Akun dan kunci API Amble dapat digunakan untuk setiap penyedia, dalam urutan yang ditunjukkan. Disimpan di komputer ini.",
    add: "Tambahkan akun",
    addShort: "Tambah",
    loading: "Memuat akun dan kunci…",
    retry: "Coba lagi",
    loadError: "Tidak dapat memuat akun dan kunci.",
    offlineTitle: "Komputer ini sedang offline",
    offlineBody: "Hubungkan ke komputer ini untuk mengelola akun dan kuncinya.",
    emptyTitle: "Belum ada akun atau kunci",
    emptyBody:
      "Tambahkan akun atau kunci API, atau biarkan Amble menggunakan login yang sudah Anda masuki di komputer ini.",
    kind: {
      apiKey: "Kunci API",
      signedIn: "Sudah masuk",
      account: "Akun masuk",
    },
    source: {
      environment: "Dari lingkungan Anda",
      claudeCode: "Dibagikan dengan Claude Kode",
      codexCli: "Disalin dari Codex CLI",
    },
    status: {
      ready: "Siap",
      cooling: "Pendinginan hingga {{time}}",
      coolingNoTime: "Pendinginan",
      needsSignIn: "Perlu masuk",
      needsSignInReason: "Perlu masuk ({{reason}})",
      paused: "Beberapa model berhenti sejenak",
    },
    reason: {
      rate: "batas tarif",
      billing: "Penagihan",
      signIn: "masa masuk sudah habis",
    },
    duplicate:
      "Akun yang sama dengan {{label}}; ini tidak menambah batasan tambahan.",
    menu: {
      turnOn: "Nyalakan",
      checkAndTurnOn: "Periksa kunci dan hidupkan",
      turnOff: "Matikan",
      edit: "Edit",
      rename: "Ganti Nama",
      signIn: "Masuk",
      label: "Tindakan untuk {{label}}",
      moveUp: "Pindah ke atas",
      moveDown: "Pindah ke bawah",
      refresh: "Segarkan proses masuk",
      reset: "Setel ulang status",
      remove: "Hapus",
    },
    remove: {
      cliMessage:
        "Hapus koneksi ini dari Amble. File login dan percakapannya tetap ada di komputer ini.",
      title: "Hapus {{label}}?",
      message:
        "Ini akan menghapus login atau kunci yang disimpan untuk {{label}} dari komputer ini. Itu tidak membuat Anda keluar dari {{provider}}.",
      confirm: "Hapus",
    },
    rotation: {
      label: "Rotasi untuk {{provider}}",
      title: "Rotasi",
      cacheNote:
        "Berpindah akun di tengah percakapan membuat penyedia membaca ulang seluruh percakapan dengan harga penuh, karena cache milik satu akun.",
      fillFirst: "Gunakan secara berurutan",
      fillFirstHint: "Gunakan akun pertama sampai habis, lalu berikutnya.",
      roundRobin: "Bergiliran",
      roundRobinHint: "Pindah ke akun berikutnya setiap kali akun digunakan.",
      leastUsed: "Paling sedikit digunakan",
      leastUsedHint:
        "Gunakan akun dengan permintaan paling sedikit sejauh ini.",
      random: "Acak",
      randomHint: "Pilih akun yang siap.",
    },
    adopt: {
      title: "Gunakan login yang sudah saya gunakan untuk masuk",
      body: "Amble akan menggunakan Kode Claude dan login Codex yang sudah ada di komputer ini, dan kunci API apa pun di lingkungan. Claude Login kode dibagikan dan disegarkan di tempatnya, atau di Mac disalin dari Rantai Kunci setelah Anda mengizinkannya; Codex disalin. Mematikan ini akan menghapus entri tersebut. Itu tidak mengeluarkan Anda dari Claude Kode atau Codex.",
      confirmTitle: "Gunakan login yang ada?",
      confirmMessage:
        "Amble akan menggunakan Kode Claude dan login Codex di komputer ini dan kunci API apa pun di lingkungan.",
      confirm: "Nyalakan",
    },
    keychain: {
      title: "Claude Kode masuk di Gantungan Kunci",
      body: "Tidak disalin. Amble dapat menggunakan proses masuk Rantai Kunci di komputer ini hanya setelah Anda mengizinkan penyalinannya.",
      allow: "Tinjau dan izinkan",
      allowed:
        "Amble dapat menyimpan salinan token akses Rantai Kunci komputer ini dalam file pribadi. Menonaktifkan pengaturan di atas akan menghapusnya, bersama dengan riwayat obrolan yang disimpan dengan akun tersebut.",
      confirmTitle: "Salin login Rantai Kunci Anda?",
      confirmMessage:
        "Komputer ini adalah Mac, di mana Claude Kode menyimpan proses masuknya di Rantai Kunci. Untuk menggunakannya, Amble menyalin token akses berumur pendeknya ke dalam file pribadi di folder akun Amble di komputer itu, hanya dapat dibaca oleh akun pengguna Anda. Token pembaruan tidak disalin dan item Gantungan Kunci tidak diubah. macOS mungkin meminta izin pada komputer itu. Mematikan penggunaan login yang ada, atau keluar dari Claude Kode, akan menghapus akun, salinan, dan riwayat obrolan yang disimpan dengan akun tersebut.",
      confirm: "Salin token",
      decline: "Jangan menyalin",
    },
    connection: {
      off: "Mati",
      unverified:
        "Kunci tidak dicentang: penyedia ini tidak memiliki pemeriksaan yang didukung",
      copiedLogin:
        "Disalin dari komputer lain dan disimpan sebagai file biasa di sini. Hapus dan masuk ke komputer ini.",
    },
    sheet: {
      chooseCli: "{{agent}} masuk",
      chooseCliHint: "Beri nama akun, lalu masuk dengan {{agent}} CLI.",
      title: "Tambahkan akun",
      chooseClaude: "Claude masuk",
      chooseClaudeHint:
        "Setujui akses di browser Anda, lalu tempelkan kodenya.",
      chooseCodex: "Codex masuk",
      chooseCodexHint: "Masukkan kode satu kali pada halaman masuk.",
      chooseKey: "Kunci API",
      chooseKeyHint: "Tempelkan kunci penyedia. Itu disimpan di komputer ini.",
      back: "Kembali",
      close: "Tutup",
      cancel: "Batalkan",
      done: "Selesai",
    },
    key: {
      provider: "Penyedia",
      providerPlaceholder: "Pilih penyedia",
      name: "Nama",
      namePlaceholder: "Misalnya, Kerja",
      apiKey: "Kunci API",
      apiKeyPlaceholder: "Tempelkan kunci",
      endpoint: "Titik akhir (opsional)",
      endpointPlaceholder: "https://",
      note: "Disimpan di komputer ini. Kuncinya tidak akan muncul lagi di sini.",
      save: "Simpan kunci",
      saved: "Kunci disimpan.",
      errorProvider: "Pilih penyedia.",
      errorKey: "Tempelkan kunci.",
    },
    login: {
      starting: "Mulai masuk…",
      openLink: "Buka halaman masuk",
      copyLink: "Salin Tautan",
      copied: "Disalin",
      claudeSteps:
        "Buka halaman masuk, setujui akses, lalu tempelkan kode yang ditampilkan.",
      codeLabel: "Kode dari halaman masuk",
      codePlaceholder: "Tempelkan kodenya",
      finish: "Selesaikan proses masuk",
      codexSteps:
        "Buka halaman masuk dan masukkan kode ini. Amble selesai dengan sendirinya.",
      userCode: "Kode Anda",
      copyCode: "Salin kode",
      waiting: "Menunggu persetujuan…",
      added: "Masuk. Akun telah ditambahkan.",
      failed: "Proses masuk belum selesai.",
      expired: "Proses masuk ini sudah habis masa berlakunya. Mulai lagi.",
      retry: "Mulai lagi",
      errorCode: "Paste kodenya terlebih dahulu.",
    },
    missingAgent: {
      status: "{{agent}} tidak diinstal pada komputer ini",
      body: "Akun ini telah masuk, tetapi tidak ada yang dapat berjalan di dalamnya hingga {{agent}} dipasang.",
      setUp: "Siapkan {{agent}}",
      beforeSignIn:
        "{{agent}} tidak diinstal pada komputer ini. Anda dapat masuk sekarang; akun dapat digunakan setelah {{agent}} diinstal.",
    },
    naming: {
      name: "Nama (opsional)",
      placeholder: "Biarkan kosong untuk menggunakan email akun",
    },
  },
  heartbeatTiming: {
    nextIn: "selanjutnya di {{time}}",
    due: "jatuh tempo sekarang",
    running: "berjalan sekarang",
  },
  documentTools: {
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
  ambleCloud: {
    executionLocation: "Amble Cloud: {{name}}",
    title: "Amble Cloud",
    upgradeRequired: "Tingkatkan untuk menggunakan Amble Cloud",
    upgradeRequiredHint:
      "Komputer Amble Cloud yang dihosting disertakan dengan Amble Pro dan yang lebih baru. Anda masih dapat mengatur cloud Anda sendiri di bawah.",
    webAccessRequired: "Akses Web diperlukan untuk Amble Cloud",
    webAccessHint:
      "Di komputer ini, buka Pengaturan > Komputer > Izin dan nyalakan Akses Web, lalu periksa lagi.",
    checkWebAccess: "Periksa Akses Web",
    byoc: {
      title: "Bawalah cloud Anda sendiri",
      notRequired: "Amble Cloud tidak diperlukan",
      intro:
        "Jalankan Amble pada server Linux yang Anda kendalikan. Repositori dan proses masuk agen Anda tetap berada di server tersebut, dan Anda menjangkaunya dari perangkat Anda yang lain melalui relai.",
      stepInstall: "1. Instal Amble di server",
      stepInstallHint: "Membutuhkan Node.js 20 atau lebih baru.",
      stepStart: "2. Mulai hostnya",
      stepStartHint:
        "Memulai host dan menghubungkannya ke relai. Tidak ada port masuk yang dibuka.",
      stepApprove: "3. Setujui komputer ini",
      stepApproveHint:
        "Jalankan di server. Tinjau akses host penuh yang diminta sebelum Anda menyetujuinya.",
      stepConnect: "4. Hubungkan di sini",
      stepConnectHint: "Tempel tautan pemasangan yang dicetak server.",
      connect: "Hubungkan server",
      copy: "Salin",
    },
    instances: "Contoh awan",
    subscription: "Berlangganan awan",
    allowance:
      "100 jam berjalan dan penyimpanan 10 GiB per jangka waktu berbayar, dengan data keluar diukur secara wajar (penyisihan diumumkan saat pengukuran dikirimkan).",
    includedInPro: "Disertakan dengan Amble Pro dan yang lebih baru.",
    planName: "Amble Cloud",
    upgradeToPro: "Tingkatkan ke Amble Pro",
    opening: "Pembukaan…",
    manage: "Kelola langganan",
    subscriptionLoading: "Memeriksa Amble Cloud…",
    signInRequired:
      "Masuk ke akun Amble Anda untuk menggunakan Amble Cloud yang dihosting. Itu milik akun, bukan komputer ini.",
    purchaseUnavailable: "Amble Cloud tidak dapat ditambahkan saat ini",
    purchaseUnavailableHint:
      "Penagihan tidak dapat dihubungi. Tidak ada yang dikenakan biaya. Coba lagi nanti.",
    awaitingPayment:
      "Selesaikan pembayaran di jendela checkout. Amble Cloud menyala di sini setelah pembayaran dikonfirmasi.",
    includedLabel: "Termasuk dalam Amble Pro",
    includedHint:
      "Paket Anda mencakup Amble Cloud, jadi tidak ada yang perlu dibeli.",
    includedOverlap:
      "Add-on Cloud terpisah Anda berhenti diperbarui dan tetap aktif hingga {{date}}.",
    activeLabel: "Amble Cloud aktif",
    activeHint:
      "Memperbarui {{date}}. Komputer cloud dan datanya disimpan jika Anda membatalkan.",
    activeHintNoDate:
      "Komputer cloud dan datanya disimpan jika Anda membatalkan.",
    endingLabel: "Amble Cloud berakhir {{date}}",
    endingHint:
      "Anda tetap memiliki akses sampai saat itu. Setelah itu komputer dan data cloud Anda disimpan, tetapi membuat atau memulainya memerlukan Amble Cloud.",
    botsLabel: "Bots di Awan",
    botsHint:
      "Bots dimulai dari obrolan di komputer ini yang dijalankan di sini saat sedang berjalan. Komputer yang berhenti tidak menjalankan pekerjaan terjadwal.",
  },
  executionLocation: {
    runningOn: "Berjalan pada {{where}}",
    thisComputer: "komputer ini",
  },
  scheduleRunOn: {
    runOn: "Jalankan",
    thisComputer: "Komputer ini",
    cloud: "Amble Cloud",
    none: "Tidak ada target lari yang ditemukan",
    cloudHint:
      "Amble Cloud berjalan, mulai komputer Cloud Anda dan gunakan waktu Cloud. Membutuhkan Amble Cloud dan Akses Web di komputer ini. Jika tidak dapat dimulai, proses akan dilewati dan Anda diberitahu.",
  },
  botsActions: {
    approve: "Setujui",
    decline: "Tolak",
    approved: "Disetujui",
    apps: "Aplikasi",
    setUpInTools: "Atur di Koneksi",
    tryAgain: "Coba lagi",
    turnOff: "Matikan",
    turningOff: "Mematikan…",
    allow: "Izinkan",
    allowedWithoutAsking: "Diizinkan tanpa diminta",
    deleteSpecialistTitle: "Hapus pakar?",
    deleteSpecialistMessage:
      "Tindakan ini akan menghapus spesialis ini, draf tugas lokalnya, dan jadwalnya. Percakapan Amble yang ada tetap ada di Riwayat.",
    deleteSpecialistConfirm: "Hapus spesialis",
    deleteSpecialistFailed:
      "Tidak dapat mencabut akses chat yang ada atau menghapus jadwal spesialis ini. Sambungkan kembali komputer yang tertaut dan coba lagi. DOTS_GRANT_FAILED",
    spaceNotLinked:
      "Tidak tertaut ke komputer, jadi chat Bot ini belum bisa membuka halamannya. Buka pengaturan Space ini dan pilih Tautan Space. ({{code}})",
    spaceWaiting: "Menunggu persetujuan Anda",
    spaceRequested:
      "Diminta di pengaturan Bot. Menyetujui menerapkannya satu kali.",
  },
  extensionDemo: {
    title: "Demo",
    unavailable: "Demo belum tersedia",
    staticNotice:
      "Gambar dari ekstensi sebenarnya. Melihat tidak menginstal apa pun.",
    imageUnavailable: "Gambar demo ini tidak tersedia.",
    step: "Langkah {{number}} dari {{total}}",
    stepButton: "Langkah {{number}}: {{caption}}",
    previous: "Langkah sebelumnya",
    next: "Langkah berikutnya",
    play: "Putar animasi",
    pause: "Jeda animasi",
    agentUses: "Apa yang bisa dilakukan agen",
    walkthrough:
      "{{name}} panduan demo. Gunakan tombol panah kiri dan kanan untuk mengubah langkah.",
    recorded:
      "Direkam dari {{name}} {{version}}. Melihatnya tidak menghasilkan apa-apa.",
    versionMismatch:
      "Direkam dari {{name}} {{version}}; versi yang terdaftar adalah {{current}}. Melihatnya tidak menghasilkan apa-apa.",
  },
  chatShare: {
    menu: "Bagikan obrolan",
    shareEntry: "Bagikan",
    snapshotTitle: "Bagikan cuplikan",
    snapshotHint: "Salinan hanya-baca yang Anda kirim sebagai kode",
    inviteTitle: "Undang ke obrolan ini",
    inviteHint: "Langsung: orang-orang bergabung dalam Amble dan ambil bagian",
    chooserUnavailable:
      "Tidak tersedia di sini: obrolan ini tidak dapat dibagikan dengan cara ini, atau komputer ini memerlukan pembaruan.",
    title: "Bagikan obrolan ini",
    intro:
      "Biarkan obrolan lain di komputer ini membaca yang ini. Ia melihat pesan dan balasan saja, bukan keluaran alat, file, atau lampiran. Hanya baca, dan berakhir dengan sendirinya.",
    lasts: "Berlangsung",
    minutes15: "15 menit",
    hour1: "1 jam",
    hours4: "4 jam",
    create: "Buat kode obrolan",
    creating: "Membuat kode...",
    codeLabel: "Kode obrolan",
    copyPrompt: "Salin Prompt",
    copied: "Prompt disalin",
    how: "Tempel perintah tersebut ke obrolan lain. Kode ini ditampilkan satu kali.",
    active: "Kode aktif",
    none: "Tidak ada kode aktif.",
    detail: "Berakhir {{time}} · {{reads}} dari {{max}} bacaan yang digunakan",
    revoke: "Berhenti berbagi",
    done: "Selesai",
    unavailable:
      "Berbagi obrolan memerlukan versi yang lebih baru di komputer ini. Perbarui untuk berbagi obrolan. (CHAT_SHARE_UNAVAILABLE)",
    limit:
      "Obrolan ini sudah memiliki kode paling aktif. Berhenti membagikannya dulu. (CHAT_SHARE_LIMIT)",
    failed:
      "Tidak dapat memperbarui berbagi. Obrolan Anda tidak berubah. (CHAT_SHARE_FAILED)",
    hostedLabel: "Biarkan juga komputer saya yang lain membacanya",
    hostedDetail:
      "Mengunggah salinan terenkripsi ke layanan akun Anda sehingga komputer yang tidak tersambung ke layanan ini dapat membacanya. Hanya kode yang membukanya. Salinannya adalah cuplikan dan dihapus ketika kode berakhir.",
    hostedBadge: "Komputer lain",
    signIn:
      "Masuk ke akun Anda untuk berbagi dengan komputer lain. (CHAT_SHARE_SIGN_IN_REQUIRED)",
  },
  shareIn: {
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
  sharedChat: {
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
  dangerousCommands: {
    title: "Pemeriksaan perintah berbahaya",
    hint: "Komputer ini menanyakan perintah sebelumnya tanpa jalan kembali, seperti menghapus drive atau folder utama Anda, memformat disk, menghapus perangkat, atau mematikan. Claude bertanya sebelum perintah dijalankan; agen lain hanya ketika mereka meminta izin. Ini bukan kotak pasir.",
    status: {
      loading: "Memuat pengaturan komputer ini…",
      on: "Pada. Perintah ini menunggu persetujuan satu kali di setiap mode agen.",
      off: "Mati. Perintah ini menampilkan peringatan dan mode persetujuan agen Anda yang menentukan.",
      environmentOff:
        "Nonaktif, disetel pada AMBLE_DANGEROUS_COMMAND_FLOOR=nonaktif pada komputer ini. Hapus variabel itu untuk menggunakan saklar ini.",
      unreadable:
        "Amble tidak dapat membaca berbahaya-commands.json di komputer ini, jadi pemeriksaan tetap aktif dan file tidak diubah.",
      failed:
        "Tidak dapat membaca setelan komputer ini. Hubungkan kembali dan coba lagi.",
      saveFailed: "Tidak dapat menyimpan. Pengaturan sebelumnya masih berlaku.",
    },
    confirm: {
      title: "Matikan pemeriksaan perintah berbahaya?",
      message:
        "Perintah tanpa jalan kembali tidak akan lagi menunggu persetujuan Anda. Mereka akan menampilkan peringatan, dan mode persetujuan agen Anda sendiri yang memutuskan.",
      action: "Matikan centang",
    },
    retry: "Coba lagi",
  },
  agentProtections: {
    title: "Keamanan",
    info: "Apa yang mungkin dilakukan agen di komputer ini terhadap agen lain dan pengaturannya. Semua aktif kecuali Anda mematikannya.",
    items: {
      limitHelperFreedom: {
        title: "Pembantu tidak mendapatkan kebebasan lebih dari penciptanya",
        hint: "Agen tidak dapat memulai atau mengubah helper, di sini atau di komputer lain, sehingga permintaan persetujuannya lebih sedikit dibandingkan yang diminta agen.",
        warning:
          "Agen akan dapat memulai pembantu pada komputer yang terhubung, atau pada penyedia lain, yang bertindak dengan persetujuan lebih sedikit dibandingkan yang mereka lakukan. Pemeriksaan persetujuan lainnya Amble tetap berjalan.",
      },
      manageOwnAgentsOnly: {
        title: "Agen hanya mengubah pembantunya sendiri",
        hint: "Agen dapat mengubah pengaturan dirinya dan agen yang memulainya, bukan pengaturan obrolan Anda yang lain.",
        warning:
          "Agen mana pun akan dapat mengganti nama dan mengkonfigurasi ulang obrolan Anda yang lain, dan memindahkannya ke akun atau penyedia lain.",
      },
      approveOwnAgentsOnly: {
        title: "Agen hanya menjawab permintaan pembantu mereka sendiri",
        hint: "Agen hanya dapat menjawab permintaan izin dari agen yang memulainya, dan tidak dapat menyetujui kebebasan lebih dari yang dimilikinya.",
        warning:
          "Agen mana pun akan dapat menyetujui permintaan agen lain, termasuk rencana dan izin yang berlaku.",
      },
      protectOwnerSchedules: {
        title: "Lindungi jadwal Anda",
        hint: "Agen tidak dapat mengedit, melanjutkan, atau menjalankan jadwal yang akan berlaku dengan persetujuan lebih sedikit dibandingkan yang dilakukan agen.",
        warning:
          "Agen akan dapat mengubah, melanjutkan, dan menjalankan jadwal Anda, termasuk jadwal yang berjalan tanpa diminta.",
      },
      protectInternalLabels: {
        title: "Lindungi label Amble sendiri",
        hint: "Agen tidak dapat menulis label yang Amble gunakan untuk melacak jadwal, peralihan akun, dan siapa yang memulai siapa.",
        warning:
          "Agen akan dapat menulis label internal Amble, yang dapat mengubah cara obrolan dikelompokkan, dibatasi, atau dialihkan. Label untuk siapa yang memulai dan siapa yang tetap terlindungi selama pengaturan pembantu di atas aktif.",
      },
    },
    confirm: {
      title: "Matikan perlindungan ini?",
      action: "Matikan",
    },
    status: {
      loading: "Memuat pengaturan komputer ini…",
      failed:
        "Tidak dapat membaca pengaturan komputer ini. Hubungkan kembali dan coba lagi.",
      saveFailed: "Tidak dapat menyimpan. Pengaturan sebelumnya masih berlaku.",
    },
    retry: "Coba lagi",
  },
  prRepair: {
    deliveryRejected:
      "Penugasan ditolak. Pilihan Anda disimpan. Periksa akses, lalu coba lagi secara eksplisit.",
    issuesNeedRefresh:
      "Muat masalah lagi sebelum melakukan triase. Halaman sebelumnya sudah tidak berlaku lagi.",
    checkAssignment: "Periksa tugas",
    title: "Perbaiki umpan balik",
    agent: "Agen ruang kerja",
    chooseAgent: "Pilih agen yang menganggur di pohon kerja ini.",
    noAgents: "Mulai obrolan di ruang kerja ini, lalu kembali ke sini.",
    fix: "Perbaiki masukan yang dipilih",
    open: "Buka",
    assigned: "Ditugaskan",
    fixProposed: "Perbaiki diusulkan",
    verified: "Terverifikasi",
    failed: "gagal",
    assigning: "Menugaskan…",
    deliveryUnknown:
      "Penugasan tidak dikonfirmasi. Buka agen sebelum mengambil tindakan lebih lanjut.",
    turn: "Pesan tugas: {{id}}",
    openAgent: "Agen terbuka",
    source: "Lihat sumber",
    markProposed: "Tandai perbaikan diusulkan",
    linkRun: "Periksa dan uji tautan dijalankan",
    reopen: "Buka kembali masukan",
    runHelp:
      "Jalankan Pengujian dan periksa konten yang diuji di hasil Tinjauan, lalu tautkan pengujian selanjutnya di sini.",
    recordedOutcome:
      "Hanya hasil tes yang dicatat. Tinjau komentar dan CI jarak jauh memerlukan tinjauan terpisah; pengeditan selanjutnya dapat membatalkan bukti ini.",
    openRun: "Buka terminal pengujian",
    optional: "Tinjau dan keluarkan triase",
    draftsOnly:
      "Hasil adalah draft di chat agen. Tinjau dan posting secara manual.",
    draftReady: "Draf tugas ditugaskan. Buka agen untuk hasilnya.",
    anotherDraft: "Siapkan draf lain",
    review: "Tinjau ini PR",
    loadIssues: "Masalah beban",
    loading: "Memuat masukan…",
    denied: "Akses ditolak.",
    failedLoad:
      "PR_REPAIR_UNAVAILABLE: Tidak dapat memuat masukan. Segarkan GitHub untuk mencoba lagi.",
    emptyIssues: "Tidak ditemukan masalah terbuka pada halaman yang dimuat.",
    triage: "Masalah triase",
    revision:
      "Revisi lokal: {{revision}} · Kesegaran head jarak jauh tidak terverifikasi",
    empty: "Tidak ada masukan yang dapat ditindaklanjuti.",
    offline:
      "Offline — menampilkan masukan terakhir yang diketahui. Hubungkan untuk menugaskan pekerjaan.",
    branchMismatch:
      "Buka pohon kerja PR dan segarkan GitHub sebelum menugaskan pekerjaan.",
    updateHost:
      "Perbarui Amble di komputer ini untuk memberikan masukan dengan aman.",
  },
  contextControls: {
    restoreStopped:
      "Restorasi terhenti. Versi di bawah ini berasal dari tinjauan sebelumnya; file saat ini mungkin telah berubah. Simpan kedua versi, periksa file saat ini dan kembali untuk tinjauan baru. (REWIND_REVIEW_REQUIRED)",
    coverage: "Apa yang dilindungi?",
    messageCoverage:
      "Pesan Undo: observasi latar depan Claude Tulis/Edit perubahan hanya pada sumber terlacak yang ada. Perubahan manual yang sudah ada sebelumnya pada file lain yang dilacak tetap dikecualikan dan tidak boleh diubah.",
    notCovered:
      "Penyedia lain, perintah shell, pembantu, file yang tidak terlacak/baru/dihapus/tertaut/dikecualikan, tindakan eksternal dan riwayat tanpa bukti yang diamati tidak tercakup dalam pesan yang dilindungi Undo.",
    editorCoverage:
      "Pos pemeriksaan file: penyimpanan editor yang memenuhi syarat, pencapaian manual, dan konten pra-pemulihan, dengan penyedia mana pun. Buka Pos pemeriksaan file di panel sumber untuk memeriksa versi.",
    protection:
      "Pekerjaan manual yang lebih baru menghalangi restorasi. Simpan kedua versi dan bandingkan sebelum memilih pengeditan; tidak ada penimpaan paksa.",
    limits:
      "Host-lokal dan terikat proyek. Bukti pesan: sesi saat ini, 32 jangkar, 64 suntingan/file, 128 KiB/file, 256 pratinjau KiB; ulasan sekali pakai berakhir dalam 2 menit. Riwayat editor: 20 snapshot atau 4 MiB/file.",
  },
  repositoryMemory: {
    initialSave: "Simpan dulu",
    scopeLabel: "Ruang lingkup memori",
    worktree: "Pohon kerja ini",
    repository: "Repositori ini",
    off: "Mati",
    scopeHint:
      "Cakupan repositori membagikan keputusan yang stabil di seluruh pohon kerja tertaut di komputer ini. Entri pohon kerja yang ada tetap bersifat lokal.",
    offHint:
      "Penyimpanan keputusan dan penarikan kembali tidak aktif. Entri dan draf yang disimpan dipertahankan.",
    stableHint:
      "Simpan hanya keputusan atau konvensi yang stabil untuk repositori ini. Jangan menyimpan rahasia, draf atau transkrip.",
    unavailable:
      "Memori repositori tidak tersedia. Periksa akses ke checkout utama, atau pilih Pohon kerja ini.",
    sourceWorktree: "Sumber pohon kerja",
    author: "Agen penulis",
    basedOnRevision: "Berdasarkan revisi",
    repositoryRevision: "Revisi pembacaan repositori",
    superseded:
      "Keputusan lama atau yang diganti secara lokal tetap disimpan: {{total}}.",
  },
  clientErrors: {
    sendToAgent: "Kirim ke agen",
    sending: "Mengirim...",
    copyDetails: "Salin detailnya",
    copied: "Detail kesalahan disalin",
    sent: "Laporan kesalahan dikirim ke agen",
    draftOpened: "Pilih model dan kirim laporan kesalahan",
    unavailable: "Tidak ada agen pengembang yang dapat menerima kesalahan ini.",
    fallbackCopied: "Agen tidak tersedia. Detail kesalahan malah disalin.",
    recovery: {
      interruptedTitle: "Koneksi terputus",
      revokedTitle: "Aplikasi ini tidak lagi dibagikan kepada Anda",
      expiredTitle: "Sesi menonton ini telah berakhir",
      accessTitle: "Akses tidak tersedia",
      unsupportedTitle: "Perangkat ini tidak mendukung aplikasi tersebut",
      unavailableTitle: "Aplikasi ini tidak tersedia",
      launchFailedTitle: "Aplikasi tidak dapat dimulai",
      unknownTitle: "Koneksi aplikasi gagal",
      updateRequiredTitle: "Perbarui host dan aplikasi untuk melanjutkan",
      interruptedBody:
        "Koneksi Anda terputus. Hubungkan kembali untuk melanjutkan.",
      revokedBody:
        "Aplikasi ini tidak lagi dibagikan kepada Anda. Mintalah undangan baru kepada pemilik aplikasi.",
      expiredBody:
        "Sesi menonton ini telah berakhir. Mintalah undangan baru kepada pemilik aplikasi untuk melanjutkan.",
      accessBody:
        "Akses tidak tersedia. Mintalah undangan baru kepada pemilik aplikasi.",
      unsupportedBody:
        "Amble di perangkat ini tidak dapat menampilkan aplikasi ini. Perbarui Amble di sini untuk melanjutkan.",
      unavailableBody:
        "Aplikasi ini tidak tersedia saat ini. Periksa koneksi dan coba lagi.",
      launchFailedBody:
        "Aplikasi tidak dapat dimulai. Periksa hostnya, lalu coba lagi.",
      updateRequiredBody:
        "Perbarui Amble pada perangkat ini dan hostnya, lalu coba lagi.",
      unknownBody:
        "Terjadi masalah saat membuka aplikasi. Periksa koneksi dan coba lagi.",
      footerTitle: "Akses hanya aplikasi",
      footerBody: "Anda hanya dapat menggunakan aplikasi bersama di Amble.",
      reconnect: "Coba sambungkan kembali",
      reconnecting: "Menghubungkan ulang…",
      backToApps: "Kembali ke aplikasi Anda",
      useInvitation: "Gunakan undangan",
    },
  },
  phoneAudit: {
    legal: {
      licenses: "Lisensi pihak ketiga",
      scope:
        "Pemberitahuan untuk komponen yang teridentifikasi. Ini bukan inventaris lengkap dari paket dependensi.",
      loading: "Memuat pemberitahuan yang dibundel…",
      unavailable:
        "LEGAL_NOTICES_UNAVAILABLE: Tidak dapat membaca pemberitahuan yang dibundel.",
      privacy: "Kebijakan privasi",
    },
  },
  installSteps: {
    title: "Menyiapkan {{provider}}",
    retry: "Coba lagi instalasi",
    copy: "Salin detailnya",
    copied: "Disalin",
    cancel: "Batalkan instalasi",
    keptProgress:
      "Langkah-langkah yang sudah selesai disimpan. Coba lagi untuk melanjutkan.",
    continues: "Amble akan melanjutkan pengaturan setelah selesai.",
    found:
      "npm {{npm}} ditemukan (Node.js {{node}}) di {{path}}. Sudah terinstal, jadi Amble menggunakannya.",
    step: {
      computer: "Memeriksa komputer ini",
      runtime: "Menyiapkan Node.js dan npm",
      provider: "Menginstal {{provider}}",
      verify: "Memeriksa instalasi",
      connect: "Menghubungkan {{provider}} ke Amble",
      signin: "Masuk ke {{provider}}",
      npm: "Memeriksa apakah npm sudah diinstal",
      consent: "Anda OK untuk menginstal Node.js dan npm",
    },
    state: {
      pending: "menunggu",
      active: "Berlangsung",
      done: "Selesai",
      failed: "gagal",
      cancelled: "Dibatalkan",
      waiting: "Membutuhkan izin Anda",
      declined: "Belum terpasang",
    },
    detail: {
      computer: "Memeriksa apakah sudah diinstal.",
      runtime:
        "Amble menggunakan salinannya sendiri dari Node.js dan npm. Milikmu tidak berubah.",
      provider:
        "Mengunduh dan menginstalnya. Ini bisa memakan waktu beberapa menit.",
      verify: "Memastikan itu dimulai.",
      connect: "Menambahkannya ke Amble.",
      signin: "Selanjutnya Anda akan masuk.",
      npm: "Mencari Node.js dan npm di komputer ini.",
      consent: "Amble menunggu jawaban Anda di bawah.",
    },
    npmResult: {
      missing: "Tidak ditemukan di komputer ini.",
      tooOld: "Node.js di komputer ini ({{version}}) terlalu tua.",
      unusable: "Ditemukan, tetapi Amble tidak dapat menjalankannya.",
    },
    consent: {
      title: "Instal Node.js dan npm untuk {{provider}}?",
      missing: "Node.js dan npm tidak diinstal pada komputer ini.",
      tooOld:
        "Node.js di komputer ini ({{version}}) lebih tua dari {{minimum}}, yang dibutuhkan {{provider}}.",
      unusable: "Amble tidak dapat menjalankan Node.js di komputer ini.",
      what: "Izinkan pemasangan salinan pribadi di penyimpanan Amble. Tidak ada hal lain di komputer ini yang berubah.",
      expires:
        "Jika Anda tidak menjawab, tidak ada yang diinstal dan pengaturan berhenti setelah beberapa menit.",
      allow: "Izinkan",
      deny: "Jangan sekarang",
    },
    declined: {
      title: "Tidak ada yang dipasang",
      body: "Anda memilih untuk tidak menginstal Node.js dan npm, jadi {{provider}} tidak disiapkan. Untuk melanjutkan sendiri, instal Node.js {{minimum}} atau yang lebih baru, lalu pilih Coba lagi instalasi.",
      expiredBody:
        "Tidak ada jawaban yang diberikan, jadi tidak ada yang dipasang. Pilih Coba lagi instalasi untuk memulai lagi.",
      commands:
        "Untuk menginstal Node.js sendiri, jalankan salah satu dari ini:",
      copyCommands: "Salin perintah",
      linux: "Pada Linux, gunakan manajer paket Anda atau nodejs.org.",
    },
  },
  productHelp: {
    searchHelp: "Cari bantuan Amble",
    helpTopics: "Menggunakan Amble",
    title: "Bantuan & dukungan",
    faq: "Bantuan / FAQ",
    faqHint: "Akun, akses dan pratinjau.",
    openFaq: "Buka FAQ",
    closeFaq: "Tutup FAQ",
    accountQuestion: "Apakah saya memerlukan akun Amble?",
    accountAnswer:
      "Bekerja secara lokal dan menghubungkan komputer tanpa akun Amble. Siapkan proses masuk atau kunci penyedia di AI & Agen di Pengaturan komputer.",
    viewerQuestion: "Apa yang dapat dilakukan oleh penampil khusus Aplikasi?",
    viewerAnswer:
      "Gunakan aplikasi yang dibagikan dengan Anda. Untuk pengeditan proyek atau obrolan, tanyakan kepada seseorang dengan Akses Penuh untuk akses pengembangan.",
    previewQuestion: "Mengapa pratinjau atau aplikasi Bagikan tidak tersedia?",
    previewAnswer:
      "Hubungkan komputer dan ikuti panduan pengaturan pratinjau atau coba lagi. Untuk akses yang hilang, tanyakan kepada pemilik aplikasi.",
    shareQuestion: "Apakah Bagikan Amble membagikan proyek saya?",
    shareAnswer:
      "Itu membagikan situs web kami. Untuk mengundang seseorang mencoba aplikasi Anda, gunakan Bagikan aplikasi di proyek.",
    walkthrough: "Panduan opsional",
    walkthroughHint:
      "Pilih gaya kerja Anda, sambungkan komputer, dan siapkan agen pengkodean. Tutup kapan saja.",
    walkthroughLoadFailed:
      "Tidak dapat memuat panduannya. Koneksi Anda yang tersimpan tidak berubah.",
    openGuide: "Buka panduan",
    offer: "Butuh panduan?",
    rate: "Nilai Amble",
    rateHint: "Buka {{store}}.",
    ratingOpened: "Diminta {{store}}. Nilai Amble di sana.",
    ratingFailed:
      "Tidak dapat membuka {{store}} (LYRE_PRODUCT_RATE_FAILED). Coba lagi saat toko tersedia.",
    developerNoteTitle: "Catatan dari pengembang",
    developerNote:
      "Amble dibuat oleh satu pengembang yang berupaya membuat pengembangan situs web dan aplikasi sedikit lebih mudah saat bepergian. Saya sangat menghargai penilaian dan komentar mengenai perbaikan yang ingin Anda lihat.",
    sendComments: "Kirim komentar",
    feedbackFailed:
      "Tidak dapat membuka Discord (LYRE_PRODUCT_FEEDBACK_FAILED). Periksa koneksi Anda dan coba lagi.",
    share: "Bagikan Amble",
    shareHint: "Bagikan situs web kami atau salin pesan dan tautan.",
    shareLink: "Bagikan tautan",
    copyLink: "Salin Tautan",
    copySearch: "Salin tautan Amble",
    shareMessage:
      "Coba Amble untuk bekerja pada aplikasi dengan agen AI dan pratinjau aplikasi tersebut di seluruh perangkat Anda.",
    copied: "Amble pesan dan tautan disalin.",
    copyFailed:
      "Tidak dapat menyalin (LYRE_PRODUCT_COPY_FAILED). Coba lagi atau gunakan Bagikan Amble.",
    sharingCancelled: "Berbagi dibatalkan. Tidak ada yang disalin.",
    sharingUnavailable:
      "Berbagi tidak tersedia di sini. Di Bagikan Amble, pilih Salin tautan.",
    sharingOpened:
      "Lembar berbagi dibuka. Amble tidak dapat mengkonfirmasi pengiriman.",
    sharingFailed:
      "Tidak dapat berbagi (LYRE_PRODUCT_SHARE_FAILED). Coba lagi atau pilih Salin tautan dari Bagikan Amble.",
    overviewTitle: "Bagaimana Amble bekerja",
    overviewText:
      "Komputer Anda menjalankan aplikasi. Hubungkan perangkat Anda untuk membuat dan mencoba perubahan.",
    connectTitle: "Hubungkan komputer",
    connectDefault:
      "Di Proyek, pilih Hubungkan (Tambahkan komputer). Penggunaan lokal tidak memerlukan akun Amble.",
    selectedComputer: "Komputer pilihan Anda",
    connectDeveloper:
      "{{computer}} terhubung. Selanjutnya, pilih proyek di Proyek.",
    connectViewer:
      "{{computer}} terhubung. Selanjutnya, pilih aplikasi bersama di Projects.",
    connectOffline:
      "{{computer}} tidak terhubung. Gunakan Connect di Projects atau pengaturan koneksi komputer.",
    projectTitle: "Pilih proyek di Proyek",
    projectDeveloper:
      "Di Proyek, pilih komputer Anda dan buka proyek yang dapat Anda akses, atau pilih Tambahkan proyek.",
    projectViewer:
      "Buka aplikasi bersama di Projects. Untuk mengedit, mintalah seseorang dengan Akses Penuh untuk akses proyek.",
    projectOffline:
      "Pengeditan proyek tidak tersedia. Hubungkan komputer, lalu pilih proyek di Projects.",
    chatTitle: "Minta perubahan di chat",
    chatDeveloper:
      "Jelaskan perubahan Anda dalam obrolan proyek. Pilih agen dan model, lalu kirim. Siapkan agen di Pengaturan komputer > AI & Agen.",
    chatViewer:
      "Perubahan obrolan tidak tersedia dengan akses hanya Aplikasi. Tanyakan kepada seseorang dengan Akses Penuh untuk perubahan atau akses proyek.",
    chatOffline: "Hubungkan komputer sebelum meminta perubahan dalam obrolan.",
    previewTitle: "Coba aplikasi dalam pratinjau",
    previewDeveloper:
      "Pilih Aplikasi / Coba aplikasi ini, lalu Mulai pratinjau jika ditawarkan. Ikuti panduan penyiapan atau coba lagi jika diperlukan. Anda dapat menghentikan aplikasi dan agen secara terpisah.",
    previewViewer:
      "Buka aplikasi bersama di Projects. Jika tidak tersedia, mintalah seseorang dengan Akses Penuh untuk memulainya atau memulihkan akses Anda.",
    previewOffline:
      "Pratinjau tidak tersedia. Hubungkan komputer, lalu buka aplikasi dari Projects.",
    shareAppTitle: "Bagikan aplikasi Anda",
    shareAppDeveloper:
      "Pilih Bagikan aplikasi di proyek, centang aplikasi dan Akses khusus aplikasi, lalu buat undangan. Kirim link atau kode QR nya. Penerima memiliki waktu lima menit untuk menebus; akses berlanjut setelahnya. Hapus akses di kontrol berbagi. Jika tidak tersedia, periksa pengaturan pratinjau dan izin berbagi.",
    shareAppViewer:
      "Tanyakan kepada seseorang dengan Akses Penuh untuk undangan Berbagi aplikasi. Akses hanya aplikasi tidak dapat membuat undangan.",
    shareAppOffline:
      "Hubungkan komputer, lalu pilih Bagikan aplikasi di proyek jika tersedia.",
    computerRowTitle: "Komputer Anda menghosting aplikasi",
    computerRowDetail:
      "File proyek dan aplikasi Anda tetap berada di komputer yang terhubung.",
    phoneRowTitle: "Ponsel Anda mencoba hasilnya",
    phoneRowDetail: "Buka dan gunakan pratinjau aplikasi yang disetujui.",
    aiRowTitle: "AI adalah pilihan Anda",
    aiRowDetail:
      "Pilih penyedia pengkodean Anda. Ini mungkin menerima petunjuk dan konten proyek yang dipilih.",
    pace: "Ikuti dengan kecepatan Anda sendiri.",
    back: "Kembali",
    closeGuide: "Tutup panduan",
    guideSuffix: "Panduan",
    progress: "Langkah {{step}} dari {{total}}",
    progressAccessibility: "Langkah {{step}} dari {{total}}: {{label}}",
    finish: "Selesaikan penelusuran",
    next: "Langkah berikutnya",
    exitTitle: "Keluar Amble?",
    exitMessage:
      "Anda dapat kembali bekerja ketika Anda membuka kembali Amble.",
    exit: "KELUAR",
  },
  workspaceNotifications: {
    title: "Pemberitahuan",
    muted: "Dibisukan",
    loading: "Memuat preferensi notifikasi...",
    scope: "Ruang kerja di perangkat ini. Aktivitas tetap terlihat di Amble.",
    off: "Notifikasi tidak aktif.",
    until: "Dibisukan hingga {{time}}",
    offline:
      "Hubungkan kembali komputer ini untuk menerapkan perubahan pemberitahuan push. Pilihan Anda yang disimpan sudah berlaku untuk peringatan lokal.",
    olderHost:
      "Perbarui Amble di komputer ini untuk menonaktifkan notifikasi push berdasarkan ruang kerja. Pilihan Anda yang disimpan hanya berlaku untuk peringatan lokal.",
    globalOff:
      "Semua peringatan aktivitas dinonaktifkan di Pengaturan. Melanjutkan ruang kerja ini akan mempertahankan pengaturan tersebut.",
    resume: "Lanjutkan pemberitahuan",
    turnOff: "Matikan notifikasi",
    duration15: "Diam selama 15 menit",
    duration60: "Diam selama 1 jam",
    duration120: "Diam selama 2 jam",
    duration480: "Diam selama 8 jam",
    duration1440: "Bisukan selama 1 hari",
  },
  projectContext: {
    compatibility: {
      title: "Kompatibilitas proyek",
      scope: "Periksa {{project}} di ruang kerja ini.",
      explanation:
        "Lihat instruksi, aturan, keterampilan, dan konfigurasi yang ada sebelum melanjutkan dengan agen lain.",
      scan: "Periksa kompatibilitas proyek",
      scanning: "Memeriksa file proyek…",
      refresh: "Periksa lagi",
      unavailable: "Hubungkan ke komputer ini untuk memeriksa file proyek.",
      missingWorkspace: "Pilih ruang kerja untuk memeriksa file proyeknya.",
      selectedProvider: "Perangkat lunak agen yang dipilih",
      providerUnknown: "Penyedia tidak dilaporkan",
      providerReady: "Siap untuk sesi baru",
      providerNotInstalled: "Tidak diinstal di komputer ini",
      providerDisabled: "Dinonaktifkan di komputer ini",
      providerUnavailable: "Saat ini tidak tersedia",
      providerUnreported: "Kesiapan tidak dilaporkan",
      toolsSupported:
        "Alat eksternal didukung; koneksi dan pemuatan tidak dilaporkan di sini.",
      toolsUnsupported:
        "Penyedia ini melaporkan tidak ada dukungan alat MCP eksternal.",
      toolsUnknown: "Dukungan alat eksternal tidak dilaporkan.",
      model: "Model sesi: {{model}}",
      mode: "Mode sesi: {{mode}}",
      version: "Versi terinstal tidak dilaporkan.",
      filesTitle: "Ditemukan di ruang kerja ini",
      found: "Ditemukan · Ruang lingkup ruang kerja",
      instructions: "instruksi",
      rules: "Aturan",
      skills: "Keahlian",
      commands: "Perintah",
      agents: "Definisi agen",
      configuration: "Konfigurasi",
      shared: "File agen bersama",
      claude: "Claude file",
      codex: "Codex file",
      opencode: "OpenCode file",
      rowDetail: "{{kind}} · {{origin}} · {{scope}}",
      workspace: "Ruang kerja",
      open: "Buka berkas",
      openNamed: "Buka {{path}}",
      empty:
        "Tidak ada file konfigurasi yang didukung ditemukan di lokasi yang diperiksa.",
      notChecked:
        "Tidak dicentang: {{path}}. Akses ditolak atau direktori tidak tersedia. (COMPATIBILITY_DIRECTORY_UNAVAILABLE)",
      incomplete:
        "Cek ini mencapai batasnya. File lain mungkin ada; gunakan File untuk memeriksa lebih lanjut.",
      stale:
        "Pemeriksaan sebelumnya. Periksa lagi setelah menyambung kembali atau kembali ke ruang kerja ini.",
      loaded: "Pemuatan waktu proses tidak dilaporkan",
      loadedHint:
        "Menemukan file tidak mengonfirmasi bahwa sesi ini memuatnya. Versi penyedia, impor instruksi, pengecualian, dan pengaturan akun dapat mengubah apa yang digunakan.",
      boundary:
        "Memeriksa nama file hanya di ruang kerja ini dan folder agen yang dikenal. Pengaturan pengguna, komputer, dan folder induk tidak diperiksa. Tidak ada yang disalin, diaktifkan atau dijalankan.",
      tools: "Kelola alat",
      software: "Perangkat lunak agen",
    },
    title: "Konteks proyek",
    references: "Referensi",
    connections: "Koneksi",
    compatibilityTab: "Kesesuaian",
    applied: "Referensi ditambahkan ke draf percakapan Anda.",
    applyFailed:
      "Referensi tidak dapat ditambahkan. Referensi yang Anda simpan tetap tersedia.",
    close: "Tutup",
    tabHelp: {
      references:
        "Simpan catatan desain, tautan, dan referensi file proyek di perangkat ini, lalu pilih apa yang ingin ditambahkan ke permintaan.",
      connections:
        "Konfigurasikan alat eksternal untuk komputer ini. Kelola daftar lengkapnya di Pengaturan > AI & agen > Alat.",
      compatibility:
        "Periksa ruang kerja ini untuk mengetahui instruksi, aturan, dan konfigurasi agen sebelum menggunakan agen lain. File yang ditemukan tidak membuktikan bahwa file tersebut dimuat.",
      memory:
        "Simpan ringkasan proyek dan tinjau keputusan, lalu pilih apa yang akan ditambahkan ke permintaan.",
      knowledge:
        "Pilih dokumen proyek, cari teksnya dan tambahkan kutipan ke permintaan.",
      semantic:
        "Cari sumber proyek yang diindeks berdasarkan makna atau teks persisnya. Penyiapan penyematan lokal dan pengindeksan eksplisit diperlukan.",
      inspect:
        "Periksa konteks percakapan yang dipilih dan detail runtime. Juga tersedia dari pengukur konteks.",
      automation:
        "Siapkan resep permintaan yang dapat diedit dan preset ulasan yang disimpan. Menambahkan satu ke permintaan tidak menjalankannya.",
    },
  },
  designContext: {
    applying: "Menambahkan referensi ke draf Anda…",
    title: "Referensi desain",
    scope: "Disimpan di perangkat ini untuk {{project}}",
    loading: "Memuat referensi…",
    loadFailed:
      "Referensi yang disimpan tidak dapat dibaca. Coba lagi tanpa mengubahnya.",
    saveFailed:
      "Referensi tidak dapat disimpan. Hasil edit Anda tetap ada di sini; coba Simpan lagi.",
    retry: "Coba Lagi",
    emptyTitle: "Belum ada referensi",
    empty:
      "Simpan catatan desain, tautan, dan aset proyek yang disetujui bersama-sama. Tambahkan referensi untuk digunakan kembali dalam permintaan Anda.",
    selectionHint:
      "Pilih referensi tersimpan untuk menambahkannya ke permintaan Anda berikutnya.",
    useAction: "Tambahkan ke permintaan",
    name: "Nama",
    fileHint:
      "Gunakan jalur relatif proyek, seperti design/logo.png. Ketersediaan dan akses file diperiksa ketika agen Anda membacanya.",
    approvalHint:
      "Tinjau konten ini sebelum menyimpan. Referensi yang disimpan ditambahkan hanya ketika Anda memilihnya; mereka tidak mengubah instruksi agen.",
    approve: "Setujui referensi ini",
    approved: "Referensi disetujui",
    select: "Pilih {{title}}",
    deselect: "Batalkan pilihan {{title}}",
    selected: "Terpilih",
    selectAction: "Memilih",
    edit: "Edit",
    remove: "Hapus",
    removeTitle: "Hapus referensi desain?",
    removeBody:
      "Tindakan ini akan menghapus referensi tersimpan dari perangkat ini. File proyek dan draf percakapan yang ada disimpan.",
    save: "Simpan referensi",
    cancel: "Batalkan",
    use_one: "Tambahkan referensi {{count}} ke permintaan",
    use_other: "Tambahkan referensi {{count}} ke permintaan",
    add: {
      note: "Tambah Catatan",
      link: "Tambahkan tautan",
      file: "Tambahkan aset proyek",
    },
    kinds: {
      note: "Catatan desain",
      link: "Tautan referensi",
      file: "File atau aset proyek",
    },
    values: {
      note: "Catatan desain",
      link: "HTTPS tautan referensi",
      file: "Jalur dalam proyek ini",
    },
    errors: {
      titleRequired: "Masukkan nama.",
      valueRequired: "Masukkan konten referensi.",
      invalidLink:
        "Masukkan tautan HTTPS tanpa nama pengguna atau kata sandi yang disematkan.",
      invalidPath: "Masukkan jalur proyek relatif tanpa segmen folder induk.",
      tooLong: "Persingkat referensi ini.",
      approvalRequired: "Tinjau dan setujui referensi ini sebelum menyimpan.",
      limitReached:
        "Simpan hingga 40 referensi per proyek. Edit atau hapus yang sudah ada.",
    },
  },
  activity: {
    sectionNeedsInput: "Membutuhkan masukan Anda",
    clearNotifications: "Hapus notifikasi",
    clearNotificationsFailed: "Tidak dapat menghapus notifikasi. Coba lagi.",
    sectionReady: "Siap untuk meninjau",
    title: "Aktivitas",
    subtitle: "Di seluruh komputer pilihan Anda",
    headline: {
      needs_one: "{{count}} membutuhkanmu",
      needs_other: "{{count}} membutuhkanmu",
      clear: "Tidak ada yang membutuhkanmu saat ini",
      review_one: "{{count}} siap untuk ditinjau",
      review_other: "{{count}} siap untuk ditinjau",
      working_one: "{{count}} berfungsi",
      working_other: "{{count}} berfungsi",
      scope: "di komputer pilihan Anda",
    },
    sectionWorking: "Sedang Diproses",
    loading: "Memeriksa komputer Anda…",
    offline:
      "Komputer pilihan Anda sedang offline. Menampilkan apa yang terakhir Anda lihat.",
    noHosts: "Hubungkan komputer untuk melihat aktivitas.",
    stale:
      "Komputer ini sedang offline. Menampilkan aktivitas terakhir yang diketahui.",
    pending_one: "{{count}} permintaan menunggu",
    pending_other: "{{count}} permintaan menunggu",
    tasks: "{{completed}}/{{total}} tugas",
    liveWire: {
      title: "Kawat listrik",
      cacheNotice:
        "Tugas dan tugas saat ini, ditambah peristiwa koordinasi yang disimpan dalam cache di perangkat ini. Buka percakapan untuk mengetahui riwayat lengkapnya.",
      empty:
        "Tidak ada acara koordinasi atau tugas yang diberikan dalam cakupan ini.",
      open: "Percakapan terbuka: {{title}}",
      kind: {
        task: "Tugas",
        message: "Pesan agen",
        handoff: "penyerahan",
        assignment: "Penugasan",
      },
      status: {
        in_progress: "Berlangsung",
        pending: "Tertunda",
        completed: "Diselesaikan",
        running: "Sedang Diproses",
        idle: "Menganggur",
        initializing: "Memulai",
        error: "gagal",
        failed: "gagal",
        canceled: "Dibatalkan",
        closed: "Tertutup",
        executing: "Berlangsung",
      },
    },
    filter: {
      workspace: "Ruang Kerja: {{name}}",
      allWorkspaces: "Semua ruang kerja",
      selectedWorkspace: "Ruang kerja yang dipilih",
      project: "Proyek",
      allComputers: "Semua komputer",
      noMatch: "Tidak ada aktivitas yang cocok",
      noMatchScope: "Tidak ada aktivitas di {{computer}} di {{project}}",
      showAllComputers: "Tampilkan semua komputer",
      noMatchBody:
        "Tidak ada apa pun di sini untuk komputer atau proyek ini. Hapus filter untuk melihat semua aktivitas.",
      allProjects: "Semua proyek",
      clear: "Hapus filter",
      overview: "Ringkasan",
      needsAttention: "Perlu perhatian",
      working: "Sedang Diproses",
    },
    state: {
      needsInput: "Membutuhkan masukan Anda",
      failed: "gagal",
      ready: "Siap",
      running: "Sedang Diproses",
    },
    action: {
      respond: "Menanggapi",
      review: "Tinjauan",
      open: "Buka",
    },
    upcoming: {
      title: "Mendatang",
      manage: "Kelola jadwal",
      empty: "Tidak ada jadwal mendatang",
    },
    empty: {
      title: "Anda semua terjebak",
      overview:
        "Tidak ada yang perlu diperhatikan dan tidak ada yang berhasil. Daftar aktivitasnya jelas.",
      needsAttention: "Tidak ada yang membutuhkan masukan Anda saat ini.",
      working: "Tidak ada agen yang bekerja saat ini.",
    },
  },
  modelDiscovery: {
    title: "Temukan server di jaringan ini",
    description:
      "Cari komputer ini dan jaringan lokalnya untuk server model yang sudah Anda jalankan. Tidak ada yang disimpan secara otomatis.",
    search: "Telusuri jaringan ini",
    searchingAction: "Mencari…",
    scanAgain: "Pindai lagi",
    searching: "Menelusuri jaringan ini...",
    searchingHint: "Mencari Ollama, LM Studio dan server model lokal lainnya.",
    resultsTitle: "{{count}} server ditemukan",
    modelCount: "{{count}} model",
    scannedHosts: "Memeriksa alamat {{count}}",
    emptyTitle: "Tidak ada server model yang ditemukan",
    emptyDescription:
      "Pastikan server model Anda berjalan dan perangkat ini berada di jaringan yang sama.",
    errorTitle: "Kami tidak dapat menelusuri jaringan ini",
    errorDescription: "Sambungkan kembali ke host dan coba lagi.",
    localScanFailed:
      "Penyegaran model lokal gagal. Hasil jaringan masih tersedia.",
    timeoutTitle: "Pencarian dihentikan lebih awal",
    timeoutDescription:
      "Beberapa tuan rumah tidak menjawab tepat waktu. Coba lagi.",
    truncated: "Beberapa hasil disembunyikan agar daftar tetap terbatas.",
    use: "Menghubungkan",
    useAccessibility: "Hubungkan ke {{address}}",
    location: {
      computer: "Komputer ini",
      network: "Di jaringan",
    },
    source: {
      loopback: "komputer ini",
      lan: "pemindaian jaringan",
      "local-hostname": "nama lokal",
      mdns: "mDNS",
    },
    status: {
      reachable: "Dapat dijangkau",
      "authentication-required": "Diperlukan proses masuk",
      "discovery-unavailable": "Tidak ada katalog",
    },
  },
  sessionLinks: {
    visibleMessages: "Pesan terlihat yang dipilih",
    browserLink: "Tautan peramban",
    chooseHint:
      "Pratinjau pesan terlihat yang dipilih sebelum membuat tautan browser. Tidak ada yang diunggah selama pratinjau.",
    accessTitle: "Akses tautan",
    accessEffect:
      "Siapa pun yang memiliki tautan dapat membaca dan menyalin cuplikan yang dipilih ini hingga masa berlakunya habis atau Anda mencabutnya. Itu disimpan dengan akun Amble Anda dan tetap tersedia saat komputer ini offline. Tinjau informasi sensitif lainnya sebelum membuat tautan.",
    excluded:
      "Hanya pesan-pesan terpilih yang terlihat yang dibagikan. Alat, penalaran, file, gambar, dan akses komputer tidak termasuk.",
    oneHour: "1 jam",
    oneDay: "1 hari",
    sevenDays: "7 hari",
    expires: "Kedaluwarsa {{time}}",
    open: "Buka tautan",
    manage: "Kelola tautan Anda",
    refresh: "Segarkan tautan",
    notLoaded: "Tautan belum dimuat.",
    empty: "Tidak ada tautan aktif.",
    revoke: "Cabut tautan",
    viewerTitle: "Percakapan bersama",
    viewerScope:
      "Snapshot yang dipilih hanya-baca. Tidak ada akses komputer atau proyek yang diberikan.",
    loading: "Memuat percakapan…",
    unavailable:
      "Tautan ini tidak valid, kedaluwarsa, dicabut, atau tidak tersedia. Minta tautan baru kepada pengirim, atau segarkan untuk memeriksa sambungan.",
    refreshViewer: "Segarkan percakapan",
    partial:
      "Ini adalah percakapan parsial. Hanya pesan yang dipilih oleh pengirim yang disertakan.",
    user: "Pengguna",
    assistant: "Asisten",
    copy: "Salin Tautan",
    create: "Buat tautan",
    copied: "Tautan disalin.",
    selectedPreview: "Cuplikan yang dipilih",
  },
  taskConnections: {
    title: "Hubungkan pekerjaan Anda",
    scope:
      "Alat untuk agen baru di {{computer}}. Agen yang berjalan mempertahankan alat mereka saat ini.",
    allTools: "Semua alat",
    configured:
      "Dikonfigurasi di komputer ini. Otentikasi dan ketersediaan diperiksa ketika agen terhubung.",
    review: "Tinjau pengaturan",
    setUp: "Siapkan mode baca-saja",
    useConnections: "Gunakan Koneksi",
    eligibility: "Periksa kelayakan",
    guide: "Panduan pengaturan",
    states: {
      loading: "Memuat alat komputer ini…",
      offline: "Hubungkan komputer ini untuk melihat alat yang disimpannya.",
      olderHost: "Perbarui komputer ini untuk mengelola alat.",
      denied: "Mengelola alat memerlukan akses pengaturan komputer.",
      error: "Alat tidak dapat dimuat. Buka Semua alat untuk mencoba lagi.",
    },
    descriptions: {
      github: "Repositori, masalah, permintaan penarikan, dan pemeriksaan.",
      linear: "Isu dan konteks proyek.",
      figma: "Konteks desain dari file Figma yang disetujui.",
    },
    requirements: {
      github: "Memerlukan token GitHub atau alur OAuth yang didukung penyedia.",
      linear:
        "Memerlukan kunci Linear API atau alur OAuth yang didukung penyedia.",
      figma:
        "Figma memerlukan klien MCP yang disetujui katalog, akses akun yang memenuhi syarat, dan autentikasi. Amble kelayakan klien belum diverifikasi.",
    },
  },
  botsComputerPane: {
    title: "Komputer",
    close: "Tutup tampilan komputer",
    tabs: {
      screen: "Layar",
      terminal: "Terminal",
    },
    noBrowser: "Bot ini belum memiliki browser yang terbuka.",
    chip: "Bot: {{name}}",
    reconnecting: "Menghubungkan kembali",
    status: {
      noChat: "Belum ada obrolan",
      offline: "Komputer offline",
      unsupported: "Layar langsung tidak tersedia",
      loading: "Memuat layar…",
      denied: "Akses layar ditolak",
      noGrant: "Akses browser tidak aktif",
      failed: "Layar tidak dimuat",
      botHasControl: "Bot memiliki kendali.",
      help: "Bot membutuhkan Anda.",
      transitioning: "Menyelesaikan tindakan saat ini…",
      handingBack: "Menyerahkan kembali…",
      youHaveControl: "Anda memiliki kendali.",
      otherHasControl: "Perangkat lain memiliki kendali.",
      recovery: "Periksa halaman sebelum Bot melanjutkan.",
      interrupted: "Kontrol berakhir.",
    },
    detail: {
      noChat: "Mulai obrolan dengan Bot ini dan layarnya muncul di sini.",
      offline:
        "{{name}} sedang offline. Layar Bot kembali ketika tersambung kembali.",
      unsupported:
        "Komputer ini tidak menawarkan layar langsung. Perbarui Amble untuk menonton dan mengambil kendali.",
      unsupportedLocal:
        "Komputer ini belum melaporkan browsernya. Tutup dan buka kembali Amble untuk mengembalikan layar langsung. Anda masih dapat menggunakan tab browser Bot di sini.",
      denied:
        "Hanya pemilik komputer ini yang dapat menonton atau mengontrol layar Bot.",
      noGrant:
        "Bot tidak memiliki akses browser di komputer ini. Izinkan di pengaturan komputer Bot.",
      failed: "Tidak ada yang berubah. Periksa koneksi komputer dan coba lagi.",
      screenshots:
        "Anda sedang melihat tangkapan layar. Mengambil kendali akan menjeda Bot saat Anda bekerja di tab browser.",
      helpDefault: "Ambil kendali untuk membantu, lalu serahkan kembali.",
      youPaused: "Bot dijeda sampai Anda mengembalikannya.",
      youTab: "Bekerja di tab browser, lalu kembalikan. Bot dijeda.",
      otherPaused: "Bot dijeda. Pemilik mana pun dapat mengembalikan kendali.",
      recovery:
        "Seseorang menggunakan halaman tersebut, jadi Bot memerlukan Anda untuk mengonfirmasi bahwa halaman tersebut dalam keadaan aman.",
      interrupted: "Permintaan Bot berakhir sebelum Anda mengambil kendali.",
    },
    action: {
      take: "Mengontrol",
      release: "Tangan kembali",
      check: "Saya memeriksa halamannya",
      retry: "Coba lagi",
      settings: "Buka Bot pengaturan komputer",
    },
    activity: {
      title: "Aktivitas",
      empty:
        "Belum ada apa-apa. Perintah untuk menjalankan Bot dan file yang dibacanya muncul di sini.",
      emptyNoChat:
        "Belum ada apa-apa. Mulai obrolan dan tindakan Bot muncul di sini.",
      showAll: "Tampilkan semua {{count}}",
      showFewer: "Tampilkan lebih sedikit",
      exit: "Keluar {{code}}",
      state: {
        running: "Berjalan",
        done: "Selesai",
        failed: "gagal",
        stopped: "Dihentikan",
      },
      label: {
        openPage: "Buka halaman",
        readPage: "Baca halaman",
        screenshot: "Ambil tangkapan layar",
        click: "Klik di halaman",
        type: "Ketik halaman",
        scroll: "Gulir halaman",
        otherBrowser: "Gunakan peramban",
        askHelp: "Mintalah bantuan Anda",
        command: "Jalankan perintah",
        file: "Baca berkas",
      },
    },
    terminal: {
      status: {
        loading: "Memuat terminal…",
        none: "Belum ada terminalnya",
        listFailed: "Terminal tidak memuat",
        checking: "Memeriksa siapa yang memiliki kendali…",
        controlFailed: "Siapa yang memiliki kendali tidak memuat",
        noControl: "Mengambil kendali tidak tersedia",
        denied: "Akses terminal ditolak",
        recovery: "Periksa terminal sebelum Bot melanjutkan.",
      },
      detail: {
        noChat: "Mulai obrolan dengan Bot ini dan terminalnya muncul di sini.",
        offline:
          "{{name}} sedang offline. Terminal Bot kembali ketika terhubung kembali.",
        none: "Bot belum membuka terminal. Perintah yang dijalankannya masih muncul di bawah Aktivitas.",
        noControl:
          "Komputer ini tidak menawarkan kontrol. Anda dapat menonton terminal; perbarui Amble untuk mengambil kendali.",
        noGrant:
          "Mengambil kendali memerlukan akses browser Bot, yang dinonaktifkan. Izinkan di pengaturan komputer Bot.",
        denied:
          "Hanya pemilik komputer ini yang dapat mengawasi atau mengontrol terminal Bot.",
        botHas:
          "Anda sedang menonton. Ambil kendali untuk mengetik; Bot menunggu sampai Anda mengembalikannya.",
        youHave:
          "Klik terminal dan ketik. Bot tidak dapat mengetik atau menggunakan browsernya sampai Anda mengembalikannya.",
        recovery:
          "Seseorang menggunakan komputer tersebut, jadi Bot memerlukan Anda untuk memastikan terminal dalam keadaan aman.",
      },
      action: {
        check: "Saya memeriksa terminal",
      },
      label: "Terminal Bot",
    },
    liveBrowser: {
      keys: "Kunci halaman",
      backspace: "Ruang belakang",
      enter: "Memasuki",
      tab: "tab",
      escape: "Melarikan diri",
      arrowLeft: "Panah kiri",
      arrowUp: "Panah atas",
      arrowRight: "Panah kanan",
      arrowDown: "Panah bawah",
    },
    desktopStop: {
      stop: "Hentikan desktop",
      stopping: "Henti…",
      failed: "Desktop cloud tidak dapat dihentikan.",
      stopped: "Desktop cloud dihentikan.",
    },
    desktop: {
      title: "Desktop awan",
      preview: "Pratinjau desktop langsung",
      open: "Buka desktop",
      unsupported:
        "Komputer ini belum dapat memberikan Bots desktop cloud. Perbarui Amble di atasnya.",
      offline:
        "Komputer offline. Sambungkan kembali untuk memulai atau melihat desktop Bot.",
      starting: "Memulai desktop cloud Bot…",
      unreachable:
        "Desktop cloud Bot tidak dapat dijangkau. Amble terus memeriksa.",
      running: "Desktop cloud Bot sedang berjalan.",
      notRunning: "Desktop cloud belum berjalan.",
      reason: {
        NO_ENTITLEMENT:
          "Paket Anda tidak termasuk Amble Cloud komputer. Bot terus berjalan di komputer ini.",
        WEB_ACCESS_OFF:
          "Aktifkan Akses Web di komputer ini untuk memberikan Bot desktop cloud. Bot terus berjalan di sini.",
        NO_CAPACITY:
          "Tidak ada kapasitas cloud yang tersedia saat ini. Bot terus berjalan di komputer ini.",
        NO_RUNTIME:
          "Belum ada runtime desktop cloud yang tersedia. Bot terus berjalan di komputer ini.",
        REVOKED:
          "Akses cloud dicabut, sehingga desktop dihentikan. Bot terus berjalan di sini.",
        BACKEND_ERROR:
          "Desktop cloud tidak dapat dimulai. Coba lagi; Bot terus berjalan di sini.",
      },
    },
    settings: {
      selectBot: "Pilih Bot terlebih dahulu.",
      runningOn: "Berjalan pada {{name}}",
      startChat: "Mulai obrolan dengan Bot ini untuk memilih komputernya",
      useThisMac: "Gunakan Mac ini sebagai gantinya",
      useThisMacNote:
        "Membuka Remote Desktop dan meminta akses terlebih dahulu.",
      staleBinding:
        "Ruang kerja yang disimpan ada di komputer lain. Pilih satu di sini.",
      connected: "Komputer terhubung",
      unavailable:
        "Komputer yang dipilih tidak tersedia. Pilihan yang disimpan akan dipertahankan.",
      refresh: "Segarkan sumber dan ruang kerja",
      workspace: "Ruang Kerja: {{name}}",
      workspaceAuto: "Dipilih secara otomatis dari obrolan Bot ini",
      browser: "Peramban: {{name}}",
      sourceMissing:
        "Browser yang disimpan tidak tersedia. Segarkan untuk memeriksa lagi.",
      chromiumDesktop: "Bots gunakan browser bawaan Amble.",
      chromiumOther: "Bots memerlukan aplikasi desktop Amble di komputer ini.",
      hostBrowser: "Browser ini berjalan di komputer.",
      openBrowser: "Buka browser Amble di perangkat ini",
      filesTitle: "File dan terminal",
      chooseWorkspace: "Pilih ruang kerja terlebih dahulu.",
      openFiles: "Buka file ruang kerja yang dipilih",
      listTerminals: "Daftar terminal ruang kerja yang dipilih",
      noTerminals: "Tidak ada terminal terbuka.",
      history: "Buka riwayat percakapan",
      savedComputerUnavailable: "Komputer yang disimpan tidak tersedia",
      savedWorkspace: "Ruang kerja tersimpan — segarkan untuk memverifikasi",
      noWorkspace: "Tidak ada ruang kerja yang dipilih",
      savedSource: "Sumber tersimpan — segarkan untuk memverifikasi",
      noSource: "Tidak ada sumber yang dipilih",
      saveRequired:
        "Belum dapat menyimpan perubahan Bots Anda, sehingga alat komputer tidak dapat dibuka. Coba lagi sebentar lagi.",
      actionFailed:
        "Tindakan komputer tidak dapat diselesaikan. Refresh komputer dan sumber yang dipilih sebelum mencoba lagi. {{code}}",
      grantsUnsupported:
        "Komputer ini tidak mendukung Bot hibah browser. Perbarui untuk menggunakan otomatisasi browser.",
    },
  },
  computerUseBots: {
    title: "Bots di komputer ini",
    hint: "Bots dengan akun yang terhubung tidak dapat menggunakan alat penggunaan komputer ini kecuali Anda mengaktifkannya. Lainnya Bots ikuti tombol di atas. Bot yang diaktifkan hanya dapat menggunakan aplikasi yang diizinkan; Amble sendiri dan kartu persetujuannya selalu ditolak.",
    computerOff:
      "Penggunaan komputer tidak aktif, jadi tombol-tombol ini belum berpengaruh.",
    empty: "Tidak ada Bot dengan akun yang terhubung di komputer ini.",
    loading: "Memuat Bots...",
    failed:
      "Tidak dapat memuat Bots. Coba lagi, atau perbarui Amble di komputer ini.",
    saveFailed: "Tidak dapat menyimpan. Sakelar menunjukkan apa yang disimpan.",
    retry: "Coba Lagi",
    unnamed: "Tanpa nama Bot {{id}}",
    confirmTitle: "Izinkan {{name}} menggunakan komputer ini?",
    confirmMessage:
      "Bot ini membaca konten dari akun yang terhubung dan akan dapat mengeklik dan mengetik sesuai keinginan Anda, hanya di aplikasi yang diizinkan. Amble itu sendiri dan permintaan persetujuannya tidak akan pernah dapat dikontrol, dan menonaktifkan Bot akan menarik permintaan yang sudah dibuka. Browser yang diizinkan dapat menjangkau situs mana pun. Belum ada tombol Take over. Mematikannya akan menolak panggilan penggunaan komputer di kemudian hari; yang sudah berjalan selesai.",
    confirmAction: "Menghidupkan",
  },
  botsApprovalCard: {
    eyebrow: "Permintaan persetujuan",
    title: "Bot ingin menggunakan {{tool}} pada {{server}}",
    expires: "Kedaluwarsa {{time}}",
    details: "Detail yang tepat",
    kind: {
      pay: "Membayar atau memindahkan uang",
      delete: "Menghapus sesuatu",
      send: "Mengirim ke orang lain",
      share: "Berbagi dengan orang lain",
      post: "Posting atau terbitkan",
      credential_change: "Mengubah pengaturan masuk atau keamanan",
    },
    answer: {
      once: "Izinkan sekali",
      conversation: "Izinkan percakapan ini",
      conversationHint:
        "Bot melakukannya sekarang, dan melakukan tindakan yang sama lagi dalam percakapan ini tanpa diminta.",
      always: "Selalu izinkan di sini",
      alwaysHint:
        "Bot melakukannya sekarang, dan tindakan yang sama tanpa diminta mulai sekarang. Untuk menghentikannya, ubah alat ini di pengaturan Bots.",
      deny: "Membantah",
      more: "Lebih banyak pilihan",
    },
    state: {
      checking: "Memeriksa permintaan ini",
      offline:
        "Komputer sedang offline, jadi permintaan ini tidak dapat dijawab di sini. Ini menunggu Anda di pengaturan Bots.",
      failed: "Permintaan ini tidak dapat ditampilkan ({{code}}).",
      allowedOnce: "Diizinkan sekali",
      allowedConversation: "Diizinkan untuk percakapan ini",
      allowedAlways: "Selalu diperbolehkan",
      denied: "Ditolak",
      expired: "Permintaan ini kedaluwarsa sebelum dijawab.",
      settled: "Permintaan ini tidak lagi menunggu jawaban.",
      done: "Itu berlari.",
      unknown:
        "Ini dimulai, tapi Amble tidak tahu apakah sudah selesai. Itu tidak dijalankan lagi.",
      notDone: "Aplikasi melaporkan kesalahan.",
    },
    askAgain: "Tanyakan lagi pada agennya",
    askedAgain: "Tanya agen itu",
  },
  botsHandoffCard: {
    eyebrow: "Perubahan kredensial",
    title: "Bot tidak dapat mengubah proses masuk pada {{host}}",
    titleNoHost: "Bot tidak dapat mengubah proses masuk di situs web ini",
    body: "Lakukan sendiri di browser, lalu beri tahu Bot apa yang terjadi. Bot tidak pernah mengetikkan kata sandi atau kode keamanan.",
    did: "Saya melakukannya sendiri",
    decline: "Jangan lakukan itu",
    sent: "Diceritakan pada Bot",
    failed: "Bot tidak dapat diberitahukan ({{code}}). Coba lagi dari obrolan.",
  },
  botsStanding: {
    autoReview: {
      title: "Tinjauan otomatis",
      hint: "Tinjauan cerdas memungkinkan model yang Anda pilih menjawab Bot tindakan yang seharusnya ditanyakan kepada Anda. Ini berlaku untuk setiap Bot di komputer ini. Ia dapat menyetujui tindakan berisiko rendah hanya untuk tindakan itu, menolak tindakan yang berbahaya, atau mengirimkan tindakan yang tidak pasti kepada Anda. Ia tidak pernah melihat kata sandi, cookie, token, file, atau rahasia yang diketik. Ini adalah kenyamanan, bukan batasan keamanan, dan seseorang yang mengontrol akun komputer ini dapat menulis ulang lognya.",
      manual: "Manual",
      manualHint: "Setiap tindakan meminta Anda. Ini adalah standarnya.",
      smart: "Cerdas",
      warningGeneral:
        "Persetujuan menjawab satu tindakan. Sebuah model bisa saja salah, dan keputusan otomatis bukanlah batas keamanan. Setiap keputusan otomatis ditulis ke log di komputer ini sebelum keputusan tersebut berlaku; seseorang yang mengontrol akun komputer ini dapat menulis ulang log itu.",
      warningSmart:
        "Tinjauan cerdas menggunakan model untuk menilai risiko. Tindakan berisiko rendah disetujui secara otomatis hanya untuk tindakan tersebut. Tindakan yang benar-benar berbahaya akan ditolak secara otomatis. Kasus yang tidak pasti akan meningkat menjadi perintah manual. Uang, kredensial, penghapusan, pengiriman, pembagian, dan pengeposan selalu menanyakan Anda dan tidak pernah mencapai modelnya. Kesalahan apa pun, batas waktu habis, atau jawaban yang tidak jelas akan ditanyakan kepada Anda.",
      chainBad:
        "Log keputusan tidak diperiksa, jadi tinjauan otomatis tidak akan berfungsi dan Bot menanyakan Anda setiap saat. ({{code}})",
      modelHint:
        "Pilih salah satu model konfigurasi Anda sendiri. Tidak ada yang dikirim ke penyedia yang belum Anda siapkan.",
      noModels:
        "Tidak ada penyedia terkonfigurasi yang siap. Siapkan satu di Pengaturan → AI & agen terlebih dahulu.",
      guidanceLabel: "Panduan untuk pengulas",
      guidanceHint:
        "Katakan untuk apa organisasi Anda membutuhkan seseorang, atau apa yang rutin. Keamanan internal tetap diutamakan. Periksa sebelum disimpan.",
      checkGuidance: "Periksa panduan",
      saveGuidance: "Simpan panduan",
      guidanceSaved: "Panduan disimpan.",
      guidanceOk: "Dibaca sebagai panduan. Keamanan internal tetap diutamakan.",
      guidanceRefused: "Ini tidak akan disimpan. {{reason}}",
      ackHint:
        "Mengaktifkannya mencatat kalimat ini: model yang Anda pilih mungkin mengizinkan tindakan biasa, mungkin menolak tindakan berbahaya, setiap keputusan dicatat, dan kesalahan apa pun, batas waktu, atau jawaban tidak jelas yang ditanyakan kepada Anda.",
      turnOn: "Aktifkan ulasan cerdas",
      turnedOn:
        "Diaktifkan. Ia hanya bertindak jika peninjau menjawab dan keputusan dicatat; jika tidak, ia akan bertanya padamu.",
      on: "Aktif: {{provider}} · {{model}}",
      turnOff: "Matikan ulasan cerdas",
      turnedOff: "Mati. Ia menanyakanmu lagi.",
      killAll: "Matikan di mana-mana",
      killed: "Dinonaktifkan untuk setiap Bot di komputer ini.",
      failed: "Ini tidak dapat diubah ({{code}}).",
      replayTitle: "Uji keputusan terkini",
      replayHint:
        "Jalankan peninjau dengan panduan Anda saat ini atas 25 keputusan terakhir yang Anda jawab. Itu menghasilkan hingga 25 panggilan model, satu untuk masing-masing panggilan. Tidak ada yang disimpan.",
      replayRun: "Uji keputusan terkini",
      replayDone: "Tes selesai.",
      replaySummary:
        "Setuju dengan Anda pada {{agreed}} dari {{reviewed}}. Itu akan membiarkan {{letThrough}} Anda menolak, menolak {{denied}} Anda mengizinkan, dan menanyakan tentang {{asked}} Anda mengizinkan. {{unreviewed}} tidak punya jawaban yang bisa digunakan.",
      replayNone: "Belum ada keputusan terjawab untuk diuji.",
      replayRow:
        "{{summary}} — Anda: {{owner}}; pengulas: {{would}}. {{reason}}",
      replayOwnerAllow: "diizinkan",
      replayOwnerDeny: "ditolak",
      replayWouldProceed: "akan lari",
      replayWouldDeny: "akan menyangkal",
      replayWouldAsk: "akan bertanya",
      recentTitle: "Keputusan terkini",
      recentNone: "Belum ada.",
      recent: {
        allow: "{{time}}: berlari tanpa bertanya. {{reason}}",
        deny: "{{time}}: ditolak tanpa bertanya. {{reason}}",
        ask: "{{time}}: bertanya padamu. {{reason}}",
        error: "{{time}}: peninjau gagal. {{reason}}",
        control: "{{time}}: {{event}}",
      },
      event: {
        enabled: "Aktif",
        disabled: "mati",
        killed: "dimatikan di mana-mana",
        guidance: "bimbingan berubah",
      },
    },
    list: {
      title: "Diizinkan tanpa diminta",
      hint: "Tindakan ini dijalankan tanpa Anda minta terlebih dahulu. Matikan satu dan Bot bertanya lagi di lain waktu.",
      empty: "Tidak ada sesuatu pun yang diperbolehkan tanpa memintanya Bot.",
      scope: {
        conversation: "Untuk percakapan ini",
        always: "Selalu di sini",
      },
      kind: {
        delete: "Menghapus",
        send: "Mengirim ke orang lain",
        post: "Posting atau penerbitan",
      },
      lastUsed: "Terakhir digunakan {{time}}",
      neverUsed: "Belum digunakan",
      reference: "Jalankan referensi audit {{ref}}",
      turnOff: "Matikan",
      turnOffFor: "Matikan {{scope}} untuk {{tool}}",
      turningOff: "Mematikan",
      turnedOff: "Mati. Bot bertanya terlebih dahulu pada saat berikutnya.",
      unavailable:
        "Daftar tindakan yang diperbolehkan tidak dapat dibaca. Sampai bisa, setiap tindakan diminta terlebih dahulu. ({{code}})",
      failed: "Ini tidak dapat dimatikan ({{code}}). Itu masih diperbolehkan.",
      denied:
        "Hanya pemilik yang dapat mengubah apa yang diperbolehkan tanpa diminta.",
      otherTools: "Alat lainnya",
    },
    whatIf: {
      title: "Bagaimana kalau",
      hint: "Jelaskan satu tindakan untuk melihat setiap kontrol yang akan dipenuhi. Tidak ada yang dibuka.",
      address: "Alamat halaman",
      label: "Teks tombol atau bidang (opsional)",
      stepLabel: "Melangkah",
      step: {
        navigate: "Buka halaman",
        click: "Klik",
        type: "Jenis",
      },
      run: "Tunjukkan jawabannya",
      checking: "Memeriksa…",
      failed: "Tidak dapat memeriksa. {{code}}",
      unsupported: "Belum tersedia di komputer ini. Perbarui.",
      verdict: {
        runs: "Itu akan berjalan tanpa diminta.",
        asks: "Ia akan menanyakanmu terlebih dahulu.",
        blocked: "Aturan Anda akan memblokirnya.",
        owner_does_it: "Terserah Anda untuk melakukannya.",
        never: "Itu tidak pernah diperbolehkan.",
      },
      control: {
        never_allowed: "Batasan tetap",
        sign_in: "Masuk dan kata sandi",
        rules: "Aturan situs Anda",
        always_ask: "Tindakan yang selalu meminta",
        ask_first: "Tanyakan sebelum setiap tindakan",
      },
      result: {
        passes: "Lulus",
        asks: "Bertanya padamu",
        stops: "Hentikan",
        not_reached: "Tidak tercapai",
      },
      rule: "Aturan {{n}}",
      limit:
        "Selalu izinkan jawaban atau tinjauan otomatis yang disimpan dapat menjawab langkah yang ditanyakan.",
    },
    rulesCheck: {
      covers:
        "Pilih situs mana yang dapat dibuka dan digunakan oleh tindakan komputer Bot ini. Aturan blok menang. Alat browser biasa, unduhan, unggahan, perintah, dan file tidak tercakup.",
      notSetUp:
        "Komputer ini tidak memiliki rekaman obrolan yang disimpan seperti ini Bot, jadi aturannya belum dapat ditetapkan untuk itu. Mulai obrolan baru dengan Bot ini di komputer ini, lalu coba lagi. ({{code}})",
      title: "Coba sebuah situs",
      hint: "Lihat apa yang akan dilakukan aturan ini pada halaman sebelum Bot mencobanya. Tidak ada yang dibuka.",
      address: "Alamat situs",
      kindLabel: "Apa yang Bot akan lakukan",
      kind: {
        navigate: "Buka halamannya",
        interact: "Klik atau ketik pada halaman tersebut",
      },
      run: "Memeriksa",
      checking: "Memeriksa",
      usingDraft: "Menggunakan hasil edit Anda yang belum disimpan.",
      usingSaved: "Menggunakan aturan yang disimpan.",
      fixRules: "Perbaiki aturan di atas untuk memeriksanya.",
      allowed: "Diizinkan",
      blocked: "Diblokir",
      byRule: "Aturan {{n}} memutuskan: {{pattern}}",
      byDefault:
        "Tidak ada aturan yang cocok dengan situs ini, jadi setelan untuk situs yang tidak cocok akan berlaku.",
      notAddress:
        "Ini bukan alamat web yang Bot dapat dibuka. Itu harus dimulai dengan http:// atau https://, dan diblokir jika ada aturan.",
      previewNote:
        "Anda juga bertanya sebelum melakukan setiap tindakan, jadi ini akan menunggu persetujuan Anda.",
      failed: "Pengecekan tidak dapat dijalankan ({{code}}).",
      unavailable:
        "Aturan komputer belum dapat diedit di komputer ini. Perbarui Amble untuk menggunakannya.",
    },
  },
  workspaceCleanup: {
    reasonBotRun: "Bot lari",
    reasonAutomationRun: "Jadwal dijalankan",
  },
  botsPets: {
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
  chatHistory: {
    open: "Buka lampiran riwayat obrolan",
    title: "Riwayat obrolan",
    snapshot:
      "Percakapan asli tidak lagi tersedia. Menampilkan salinan yang disimpan dengan pesan ini.",
    unavailable: "Riwayat obrolan ini tidak lagi tersedia.",
  },
  botsPersonMemory: {
    title: "Dibagikan dengan semua Bots Anda",
    hint: "Fakta yang Anda tambahkan dibagikan ke semua Bots Anda di komputer ini. Fakta yang diambil Bot saat bekerja tetap ada di Bot.",
    computer: "Pada {{name}}",
    add: "Ingat sebuah fakta",
    fieldLabel: "Fakta",
    fieldHint:
      "Diberikan kepada setiap Bot di awal percakapan baru. Percakapan lama mempertahankan apa yang mereka miliki.",
    save: "Simpan",
    cancel: "Batalkan",
    edit: "Edit",
    forget: "Lupakan",
    use: "Gunakan fakta ini: {{fact}}",
    sourceOwner: "Ditambahkan oleh Anda",
    sourceBot: "Diambil oleh Bot",
    shared: "Dibagikan",
    paused: "Dijeda",
    count: "{{count}} dari {{limit}} fakta",
    loading: "Memuat fakta yang dibagikan…",
    empty: "Belum ada fakta yang dibagikan. Tambahkan satu dengan Ingat fakta.",
    unavailable:
      "Fakta yang dibagikan tidak tersedia hingga komputer ini tersambung dan diperbarui.",
    denied:
      "Hanya pemilik komputer ini yang dapat melihat atau mengubah fakta yang dibagikan.",
    loadError: "Tidak dapat memuat fakta yang dibagikan.",
    retry: "Coba lagi",
    conflict:
      "Fakta ini berubah di tempat lain. Daftarnya telah disegarkan. Coba lagi.",
    limit:
      "Anda dapat terus mengetahui {{limit}} fakta yang dibagikan. Lupakan satu untuk menambahkan yang lain.",
    invalid:
      "Fakta itu tidak bisa diselamatkan. Periksa teksnya dan coba lagi.",
    forbidden: "Hanya pemilik yang dapat mengubah fakta yang dibagikan.",
    failed: "Tidak dapat menyimpan kembaliannya. Coba lagi.",
    botOnly: "Ini Bot saja",
    botSourceOwner: "Ditambahkan oleh Anda",
    botSourceBot: "Diambil oleh Bot",
  },
  botsCheckIns: {
    title: "Check-in",
    hint: "Check-in melihat satu hal untuk Anda dan meninggalkan catatan singkat. Itu hanya terlihat dan dilaporkan, dan tidak ada yang dimulai sampai Anda memilih waktunya.",
    loading: "Membaca check-in…",
    unavailable:
      "Check-in tidak tersedia hingga komputer ini tersambung dan diperbarui.",
    denied: "Hanya pemilik komputer ini yang dapat mengelola check-in.",
    loadError: "Tidak dapat membaca check-in.",
    retry: "Coba lagi",
    empty:
      "Belum ada check-in. Tambahkan satu agar Bot ini melihat sesuatu dan melaporkan kembali.",
    add: "Check-in baru",
    subject: "Apa yang harus diperiksa",
    subjectHint:
      "Beberapa kata, misalnya Luncurkan secara singkat di Notion atau Kotak masuk Anda.",
    focus: "Apa yang harus dicari",
    focusHint:
      "Opsional. Katakan apa yang dianggap layak untuk diberitahukan kepada Anda.",
    trigger: "Kapan harus check-in",
    triggerPlaceholder: "Pilih kapan",
    trigger_schedule: "Sesuai jadwal",
    trigger_source: "Ketika sesuatu berubah",
    trigger_manual: "Hanya ketika saya bertanya",
    cadence: "seberapa sering",
    cadencePlaceholder: "Pilih seberapa sering",
    cadenceFloor: "Jangan pernah lebih sering dari setiap 15 menit.",
    manualNote:
      "Tidak ada yang berjalan dengan sendirinya. Gunakan Check in sekarang kapan pun Anda menginginkannya.",
    sourceNote:
      "Check-in yang bereaksi terhadap sumber yang terhubung diatur di bawah Tugas, tempat Anda meninjau sumber sebenarnya terlebih dahulu.",
    sourceOpen: "Siapkan di Tugas",
    safety:
      "Check-in diminta untuk melihat dan melaporkan, tidak mengubah apa pun. Jika memerlukan persetujuan Anda, ia menunggu Anda.",
    save: "Simpan check-in",
    cancel: "Batalkan",
    working: "Bekerja…",
    statusOn: "Nyala",
    statusPaused: "Dijeda",
    statusManual: "Hanya ketika Anda bertanya",
    customSchedule: "Jadwal khusus",
    next: "Berikutnya: {{when}}",
    noRun: "Belum ada yang berjalan.",
    resultUnknown: "Riwayat pengoperasian tidak dapat dibaca.",
    resultRunning: "Berjalan sejak {{when}}",
    resultFinished: "Terakhir selesai {{when}}",
    resultFailed: "Proses terakhir gagal {{when}}",
    now: "Periksa sekarang",
    pause: "Jeda",
    resume: "Lanjutkan",
    remove: "Hapus",
    removeAsk: "Hapus lapor masuk ini?",
    removeYes: "Ya, hapus",
    keep: "Menyimpan",
    more: "{{count}} selengkapnya di Terjadwal & aktivitas",
    errSubject: "Katakan apa yang harus diperiksa.",
    errTooLong: "Teks itu terlalu panjang.",
    errSecret:
      "Hapus kata sandi, kunci, dan token dari teks. Check-in tidak pernah membutuhkannya.",
    errTrigger: "Pilih waktu untuk check-in.",
    errCadence: "Pilih seberapa sering.",
    errBusy: "Obrolan ini sedang sibuk. Coba lagi saat idle.",
    errPaused: "Bots dijeda di komputer ini. Lanjutkan terlebih dahulu.",
    errFloor: "Itu lebih sering daripada minimum 15 menit.",
    errCap: "Anda telah mencapai batas jadwal berjalan. Jeda dulu.",
    errFailed:
      "Tidak dapat menyelesaikannya. Tidak ada yang berubah. ({{code}})",
    offerTitle: "Awasi {{subject}}?",
    offerBody:
      "Bot ini akan melihatnya dan memberi tahu Anda ketika ada sesuatu yang membutuhkan Anda. Itu hanya melihat dan melaporkan, dan tidak ada yang dijadwalkan sampai Anda menyalakannya.",
    offerFocus: "Cari: {{focus}}",
    offerAccept: "Nyalakan",
    offerDecline: "Jangan sekarang",
    offerDeclined:
      "Tidak ada check-in pada {{subject}}. Anda dapat menambahkannya di Check-in.",
    offerOn: "Check-in pada {{subject}} telah diatur. Ubah di Check-in.",
    errDuplicate:
      "Anda sudah memiliki “{{name}}”. Ubah atau hapus alih-alih menambahkan yang lain.",
    itemsTitle: "Perlu kamu",
    itemFrom: "Dari check-in pada {{subject}}",
    itemWork: "Kerjakan itu",
    itemHide: "Bersembunyi",
    itemStaged:
      "Ditambahkan ke kotak pesan Anda. Tinjau dan kirimkan ketika Anda siap.",
    itemStagedAlready: "Itu sudah ada di kotak pesan Anda.",
    errStage:
      "Tidak dapat menambahkannya ke kotak pesan Anda. Buka obrolan ini dan coba lagi. ({{code}})",
    itemFromBot: "Dari check-in {{bot}} pada {{subject}}",
  },
  activityAnswer: {
    answer: "Jawab di sini",
    hide: "Sembunyikan jawaban",
  },
  botsAppMemory: {
    title: "Memori dari suatu aplikasi",
    intro:
      "Mati sampai Anda memilih. Komputer ini membaca satu operasi sekitar satu kali dalam satu jam, dan Bot Anda dapat melihat salinannya. Teks dari aplikasi tidak dipercaya: orang lain mungkin yang menulisnya.",
    loading: "Memuat…",
    loadFailed: "Tidak dapat memuat memori aplikasi Bot ini.",
    retry: "Coba lagi",
    none: "Tidak ada memori aplikasi",
    chooseApp: "Pilih aplikasi di atas untuk memilih apa yang perlu diingat.",
    noEligible:
      "Tidak ada apa pun di aplikasi ini yang dapat dibaca dengan cara ini. Aktifkan sumber daya, atau matikan Tanya dulu untuk alat yang hanya membaca.",
    operation: "Apa yang harus dibaca",
    operationPlaceholder: "Pilih apa yang akan dibaca",
    resource: "Sumber daya: {{name}}",
    tool: "Alat: {{name}}",
    arguments: "Pengaturan untuk alat (JSON)",
    argumentsInvalid: "Masukkan objek JSON, seperti {}",
    duration: "Teruslah membaca untuk",
    days: "{{count}} hari",
    save: "Simpan dan baca sekarang",
    saving: "Membaca…",
    saveFailed: "Tidak dapat menyimpan sumber itu. Coba lagi.",
    notEligible:
      "Komputer ini tidak akan membacanya. Harusnya hanya dibaca saja, dan Tanya dulu harus dimatikan.",
    limit:
      "Terlalu banyak Bots yang menyimpan memori aplikasi di komputer ini.",
    reads: "Membaca {{operation}} dari {{app}}",
    statusOk: "Baca {{when}}",
    statusWaiting: "Belum dibaca",
    statusFailed: "Pembacaan terakhir gagal",
    statusNeedsReview:
      "Akses diubah, jadi salinannya dihapus. Pilih sumbernya lagi.",
    statusMemoryOff: "Memori mati atau Bot dijeda. Tidak ada yang dibaca.",
    staleNote:
      "Salinannya sudah berumur lebih dari satu hari, jadi Bot tidak diberikan.",
    cutNote: "Salinannya dipotong pada 4.096 byte.",
    until: "Berhenti pada {{when}}",
    copy: "Teks yang disalin (dari luar, tidak tepercaya)",
    readNow: "Baca sekarang",
    change: "Ubah",
    remove: "Hapus",
    removeTitle: "Hapus memori aplikasi?",
    removeMessage:
      "Salinannya dihapus dan komputer ini berhenti membaca aplikasi untuk ini Bot.",
    cancel: "Batalkan",
    actionFailed: "Itu tidak berhasil. Coba lagi.",
  },
  botsAskLog: {
    open: "Ajukan pertanyaan",
    close: "Tutup",
    question: "Pertanyaan Anda",
    placeholder: "Apa yang gagal kemarin?",
    model: "Model untuk bertanya",
    modelPlaceholder: "Pilih model",
    noModels:
      "Tidak ada model di komputer ini yang dapat ditanyakan. Siapkan satu di Pengaturan > AI & agen.",
    modelsFailed: "Tidak dapat memuat model.",
    sends:
      "Pertanyaan Anda dan nama Bots' Anda dikirim ke model ini. Tidak ada baris log yang dikirim.",
    ask: "Bertanya",
    asking: "Meminta…",
    failed:
      "Tidak dapat mengubah pertanyaan itu menjadi filter. Coba lagi, atau tanyakan cara lain.",
    showing: "Menampilkan baris untuk pertanyaan Anda: {{filters}}",
    showingAll: "Pertanyaan Anda memilih setiap baris.",
    partly: "Baris-baris tersebut hanya menjawab sebagian saja.",
    cannot: "Log tidak dapat menjawab ini.",
    clear: "Tampilkan semua baris",
    bot: "Bot: {{name}}",
    startedBy: "Dimulai oleh: {{kind}}",
    automated: "Berjalan otomatis",
    yours: "Proses yang Anda mulai",
    failedRows: "gagal",
    startedRows: "Dimulai",
    since: "Dari {{time}}",
    until: "Sampai {{time}}",
  },
  botsGenerative: {
    basisRead: "Baca dari: {{sources}}",
    basisGiven: "Dari angka yang Anda berikan",
    basisRecalled: "Tidak dicentang: Bot mengingat angka-angka ini",
    asOf: "Pada {{when}}",
    total: "Jumlah: {{value}}",
    target: "{{value}} dari {{target}}",
    overTarget: "Melebihi sasaran",
    sortBy: "Urutkan berdasarkan {{column}}",
    doneCount: "{{done}} dari {{total}} selesai",
    done: "Selesai",
    notDone: "Belum selesai",
    toneGood: "Kabar baik",
    toneCaution: "Perhatian",
    toneProblem: "Masalah",
    sent: "Terkirim",
    answered: "Anda menjawab setelah ini.",
    readOnly: "Jawab di percakapan Bot.",
    sendFailed: "Tidak dapat mengirimkan jawaban Anda. Coba lagi.",
    submit: "Kirim jawaban",
    optional: "Opsional",
    select: "Pilih",
    required: "Isi kolom ini.",
    tooLong: "Gunakan 2.000 karakter atau kurang.",
    email: "Masukkan alamat email yang valid.",
    option: "Pilih salah satu opsi yang tercantum.",
    number: "Masukkan nomor.",
    min: "Masukkan {{min}} atau lebih.",
    max: "Masukkan {{max}} atau kurang.",
    reportTitle: "Bot aktivitas",
    reportPeriod: "{{days}} hari terakhir",
    reportLoading: "Aktivitas membaca…",
    reportDenied: "Hanya pemilik komputer ini yang dapat melihat laporan ini.",
    reportUnavailable:
      "Laporan ini memerlukan koneksi ke komputer yang menyimpan catatan aktivitas.",
    reportEmpty: "Tidak ada Bot yang dijalankan pada periode ini.",
    reportRow:
      "Berjalan: {{started}} · Tanpa pengawasan: {{unattended}} · Gagal: {{failed}}",
    reportPartial: "Hitungan hanya mencakup catatan {{count}} terbaru.",
    retry: "Coba lagi",
  },
  botsRoomTranscript: {
    viewLabel: "Pemandangan kamar",
    viewChat: "Obrolan koordinator",
    viewTranscript: "Transkrip kamar",
    title: "Transkrip kamar",
    hint: "Balasan dari Bots di ruangan ini, di satu tempat. Masing-masing Bot masih mengerjakan percakapannya sendiri dan hanya menyimpan aksesnya sendiri.",
    loading: "Membaca ruangan…",
    empty:
      "Belum ada apa pun di sini. Balasan dan penyerahan dari Bots ruangan ini muncul di sini.",
    unavailable:
      "Transkrip ruangan memerlukan komputer ini untuk terhubung dan diperbarui.",
    denied: "Hanya pemilik komputer ini yang dapat membaca transkrip ruangan.",
    notFound: "Ruangan ini belum ada di komputer ini.",
    loadError: "Tidak dapat membaca transkrip ruangan.",
    retry: "Coba lagi",
    refresh: "Muat ulang",
    older: "Tampilkan lebih tua",
    olderLoading: "Memuat…",
    windowNote:
      "Hanya pesan terbaru dari masing-masing Bot yang dibaca di sini. Yang lebih tua ada dalam percakapan Bot itu sendiri.",
    membersNote:
      "Ruangan ini memiliki lebih banyak Bots daripada yang dibaca di sini.",
    unreadable: "Belum ada percakapan untuk dibaca: {{names}}.",
    youTo: "Anda ke {{bot}}",
    handoff: "{{from}} menyerahkan pekerjaan kepada {{to}}",
    notice: "Catatan untuk {{bot}}",
    shortened:
      "Disingkat di sini. Pesan selengkapnya ada di percakapan {{bot}} sendiri.",
    unknownBot: "Bot",
  },
  botsLiveVoice: {
    deviceOnly:
      "Suara bot ini dipasang di perangkat ini saja, jadi panggilannya menggunakan suara komputer.",
    hostDefault:
      "Komputer ini tidak dapat mengucapkan suara bot ini secara langsung, sehingga panggilan menggunakan suara defaultnya.",
  },
  botsTracking: {
    title: "Pelacakan Halaman",
    hint: "Pelacakan melihat satu halaman web pada jadwal yang Anda pilih dan memberi tahu Anda dalam obrolan ini ketika kondisi Anda terpenuhi. Itu hanya membaca halaman. Tidak ada yang berjalan sampai Anda melanjutkannya.",
    loading: "Membaca Pelacakan…",
    unavailable:
      "Pelacakan tidak tersedia hingga komputer ini tersambung dan diperbarui.",
    denied: "Hanya pemilik komputer ini yang dapat mengelola Pelacakan.",
    loadError: "Tidak dapat membaca Pelacakan.",
    retry: "Coba lagi",
    empty:
      "Belum ada Pelacakan. Tambahkan satu halaman tontonan untuk ini Bot.",
    add: "Pelacakan Baru",
    safety:
      "Hanya membaca. Kata sandi, cookie, dan token tidak pernah disimpan. Jika suatu halaman mengharuskan Anda masuk, Anda harus masuk sendiri.",
    fieldTitle: "Nama",
    fieldUrl: "Alamat halaman",
    fieldUrlHint: "Alamat web yang dimulai dengan https://.",
    fieldCondition: "Beritahu aku kapan",
    condPlaceholder: "Pilih suatu kondisi",
    cond_change: "Halamannya berubah",
    cond_contains: "Halaman itu berisi beberapa teks",
    cond_price: "Suatu harga turun di bawah suatu jumlah",
    fieldContains: "Teks yang harus dicari",
    fieldPrice: "Harga di bawah",
    fieldInterval: "Seberapa sering memeriksanya",
    intervalPlaceholder: "Pilih seberapa sering",
    intervalFloor: "Jangan pernah lebih sering dari setiap 15 menit.",
    int_15: "Setiap 15 menit",
    int_30: "Setiap 30 menit",
    int_60: "Setiap jam",
    int_360: "Setiap 6 jam",
    int_1440: "Setiap hari",
    int_10080: "Setiap minggu",
    everyMinutes: "Setiap {{minutes}} menit",
    save: "Buat Pelacakan",
    cancel: "Batalkan",
    working: "Bekerja…",
    now: "Periksa sekarang",
    pause: "Jeda",
    resume: "Lanjutkan",
    remove: "Hapus",
    removeAsk: "Hapus Pelacakan ini?",
    removeYes: "Hapus",
    keep: "Menyimpan",
    statePaused: "Dijeda",
    stateActive: "Aktif",
    stateChecking: "Memeriksa sekarang",
    next: "Selanjutnya periksa {{when}}",
    never: "Belum diperiksa",
    last: "Pemeriksaan terakhir {{when}}",
    condSummary_change: "Saat halaman berubah",
    condSummary_contains: "Ketika halaman berisi “{{text}}”",
    condSummary_price: "Ketika harga di bawah {{amount}}",
    out_baseline:
      "Tampilan pertama disimpan. Perubahan dilaporkan mulai saat ini.",
    out_unchanged: "Tidak ada perubahan",
    out_quiet: "Hanya perubahan kecil, tidak dilaporkan",
    out_matched: "Kondisi terpenuhi",
    out_still_matched: "Masih ketemu, sudah lapor",
    out_not_matched: "Kondisi tidak terpenuhi",
    out_needs_sign_in: "Perlu masuk",
    out_failed: "Tidak dapat membaca halaman tersebut",
    reason: "Alasan: {{reason}}",
    needsSignIn: "Perlu masuk",
    needsSignInHint:
      "Halaman ini mengharuskan Anda masuk. Pemeriksaan dihentikan sampai Anda melakukannya. Masuk sendiri di browser Bot ini, lalu pilih Periksa sekarang.",
    signIn: "Masuk",
    signInSent:
      "Browser Bot Anda sedang menunggu Anda. Masuk di sana, lalu pilih Periksa sekarang.",
    signInNone: "Bot ini tidak memiliki akses browser untuk masuk.",
    errTitle: "Masukkan nama.",
    errUrl: "Masukkan alamat web yang dimulai dengan https://.",
    errContains: "Masukkan teks yang ingin dicari.",
    errPrice: "Masukkan jumlah di atas nol.",
    errInterval: "Pilih seberapa sering Anda memeriksanya.",
    errCondition: "Pilih suatu kondisi.",
    errLimit: "Bot atau komputer ini telah mencapai batas Pelacakan.",
    errBusy: "Pelacakan itu sedang sibuk. Coba lagi sebentar lagi.",
    errFailed: "Itu tidak berhasil. Tidak ada yang berubah.",
    errDenied: "Hanya pemilik komputer ini yang bisa melakukan itu.",
    errNotFound: "Pelacakan itu sudah tidak ada lagi.",
  },
  botCheckpoints: {
    title: "Pos pemeriksaan file yang berfungsi",
    hint: "Snapshot diambil pada awal putaran Bot, sebelum perubahannya. Batalkan kenyamanan saja, bukan kotak pasir.",
    enable: "Simpan pos pemeriksaan",
    enableHint:
      "Mati secara default. Salinan bayangan terpisah disimpan; .git proyek itu sendiri tidak pernah ditulis.",
    take: "Simpan pos pemeriksaan sekarang",
    saved: "Pos pemeriksaan disimpan",
    unchanged: "Tidak ada yang berubah sejak pos pemeriksaan terakhir",
    empty: "Belum ada pos pemeriksaan",
    show: "Tampilkan perubahan",
    wouldChange: "File {{count}} berbeda dari pohon kerja",
    truncated: "Hanya 500 perubahan pertama yang terdaftar.",
    confirmRestore:
      "Pemulihan akan menimpa file-file yang berfungsi ini. Pos pemeriksaan keamanan diambil terlebih dahulu.",
    restore: "Memulihkan",
    restoreConfirm: "Pulihkan file yang berfungsi",
    restored:
      "File yang berfungsi dipulihkan. Sebuah pos pemeriksaan keamanan dipertahankan.",
    cancel: "Batalkan",
    off: "Pos pemeriksaan tidak aktif. Aktifkan satu untuk merekamnya.",
    bot: "Bot",
    noBots: "Belum ada Bot dengan ruang kerja host",
    files: "{{files}} file",
    triggerTurnStart: "Diambil saat giliran start",
    triggerManual: "Diambil secara manual",
    triggerDaily: "Salinan harian",
    restoring: "Memulihkan file yang berfungsi…",
    dailyHint:
      "Saat pos pemeriksaan aktif, satu salinan setiap hari juga disimpan. 7 salinan harian terakhir disimpan.",
    triggerBeforeRestore: "Salinan keamanan sebelum pemulihan",
    unavailable: "Pos pemeriksaan tidak tersedia saat ini.",
  },
  botCurator: {
    title: "Pemeliharaan keterampilan",
    hint: "Basi setelah 14 hari tidak berubah, peninjauan arsip setelah 30. Jangan pernah dihapus; keterampilan yang diarsipkan dapat dipulihkan.",
    enable: "Tinjau keterampilan basi",
    enableHint:
      "Mati secara default. Hanya keterampilan yang dibuat agen dan tidak dipasangi pin yang tidak digunakan dalam jadwal yang dipertimbangkan.",
    preview: "Pratinjau",
    run: "Kirim proposal arsip",
    empty: "Tidak ada keterampilan yang memenuhi syarat saat ini",
    archiveAfter: "{{days}} hari tidak berubah · peninjauan arsip",
    staleAfter: "{{days}} hari tidak berubah · basi",
    pin: "Sematkan",
    unpin: "Lepas Sematan",
    skipped:
      "{{count}} keterampilan dilewati (disematkan, dijadwalkan, dibuat oleh pemilik, atau sudah diusulkan).",
    archived: "Diarsipkan oleh kurator",
    restore: "Minta pemulihan",
    restoreQueued:
      "Pulihkan proposal yang masuk antrean untuk ditinjau pemilik.",
    proposed: "{{count}} proposal arsip masuk antrean untuk ditinjau pemilik.",
    unavailable: "Kurator tidak tersedia saat ini.",
  },
  botImport: {
    title: "Impor paket Bot",
    hint: "Pratinjau tidak menghasilkan apa pun. Membuat Bot, mengaktifkan jadwal, memasang keterampilan dan memberikan koneksi tetap pada pemiliknya.",
    preview: "Pratinjau",
    empty: "Tempelkan paket Bot JSON terlebih dahulu.",
    invalid: "Itu bukan paket Bot yang valid.",
    placeholder: "Tempel amble.bot-package/1 JSON",
    paused: "{{count}} jadwal, semua dinonaktifkan",
    disabled: "dengan disabilitas",
    pendingReview: "menunggu peninjauan",
    connectionNeedsOwner: "koneksi membutuhkan Pemilik",
    excluded: "{{count}} file yang tampak kredensial dikecualikan",
    nothingCreated: "Pratinjau tidak menghasilkan apa pun.",
  },
  agUiSettings: {
    title: "Agen jarak jauh",
    hint: "Hubungkan Bot ke agen yang berjalan di tempat lain dan menggunakan AG-UI. Anda menambahkan alamatnya dan, jika memerlukannya, sebuah kunci. Kuncinya disimpan di komputer ini dan tidak pernah ditampilkan lagi.",
    noTools:
      "Amble tidak menawarkan alatnya sendiri kepada agen jarak jauh. Alat yang dijalankan agen itu sendiri berjalan di sisinya, dan persetujuan apa pun yang diminta akan muncul sebagai perintah izin biasa.",
    loading: "Membaca agen jarak jauh…",
    unavailable:
      "Agen jarak jauh tidak tersedia hingga komputer ini tersambung dan diperbarui.",
    denied: "Hanya pemilik komputer ini yang dapat mengelola agen jarak jauh.",
    loadError: "Tidak dapat membaca agen jarak jauh.",
    retry: "Coba lagi",
    empty:
      "Belum ada agen jarak jauh. Tambahkan satu untuk mendukung Bot dengannya.",
    add: "Tambahkan agen jarak jauh",
    noHost: "Alamat tidak dapat digunakan",
    state_untested: "Belum diuji",
    state_available: "Tersedia",
    state_unavailable: "Tidak tersedia",
    keySaved: "Kunci disimpan di komputer ini",
    noKey: "Tidak ada kunci yang disimpan",
    sentIn: "dikirim dalam {{header}}",
    privateConfirmed:
      "Anda mengonfirmasi alamat ini ada di jaringan Anda sendiri.",
    testedOk: "Uji koneksi berhasil.",
    disclosure:
      "Bot ini berjalan pada agen di {{host}}. Amble mengirimkan percakapan Anda, termasuk hasil alat. Amble tidak dapat melihat atau membatasi apa yang dilakukan agen sendiri.",
    thisAddress: "alamat yang Anda masukkan",
    fieldName: "Nama",
    fieldUrl: "Alamat agen",
    fieldUrlHint:
      "Alamat yang dimulai dengan https://. Agen yang berjalan di komputer ini dapat menggunakan http://localhost.",
    fieldUrlHintEdit: "Tersimpan: {{host}}. Biarkan kosong untuk menyimpannya.",
    fieldFramework: "Kerangka (opsional)",
    fieldKey: "Kunci (opsional)",
    fieldKeyHint:
      "Disimpan di komputer ini. Itu tidak pernah ditampilkan lagi.",
    fieldKeyHintEdit:
      "Biarkan kosong untuk menyimpan kunci yang disimpan. Kunci baru menggantikannya.",
    fieldHeader: "Header yang membawa kunci (opsional)",
    fieldHeaderHint:
      "Biarkan kosong untuk mengirimkannya sebagai Otorisasi: Pembawa.",
    confirmDisclosure:
      "Saya memahami agen ini berada di luar Amble dan menerima percakapan saya",
    confirmPrivate: "Saya tahu ini ada di jaringan saya",
    privateHint:
      "Alamat di jaringan rumah atau kantor ditolak kecuali Anda mengonfirmasi host dan port yang tepat di sini. Mereka tetap harus menggunakan https. Alamat diperiksa lagi setiap kali Amble terhubung.",
    save: "Simpan",
    cancel: "Batalkan",
    working: "Bekerja…",
    test: "Uji koneksi",
    edit: "Edit",
    remove: "Hapus",
    removeKey: "Hapus kunci",
    removeAsk: "Hapus agen jarak jauh ini dan kuncinya?",
    removeYes: "Hapus",
    keep: "Menyimpan",
    errName: "Masukkan nama.",
    errUrl: "Masukkan alamat yang dimulai dengan https://.",
    errDisclosure: "Konfirmasikan bahwa agen ini menerima percakapan Anda.",
    errHeader:
      "Gunakan nama header yang terdiri dari huruf, angka, dan tanda hubung.",
    errKey: "Kunci hanya boleh berisi karakter yang terlihat, tanpa spasi.",
    code_AGUI_UNAUTHORIZED: "Agen menolak kuncinya.",
    code_AGUI_UNREACHABLE: "Agennya tidak dapat dihubungi.",
    code_AGUI_TIMEOUT: "Agen tidak menjawab tepat waktu.",
    code_AGUI_PROTOCOL_ERROR:
      "Alamatnya menjawab, tapi bukan sebagai agen AG-UI.",
    code_AGUI_REDIRECT_REFUSED:
      "Alamatnya dialihkan ke tempat lain. Amble tidak mengikuti pengalihan; gunakan alamat akhir.",
    code_AGUI_ENDPOINT_BLOCKED:
      "Alamat ini ditolak. Itu harus https ke alamat publik atau komputer ini; alamat di jaringan rumah atau kantor memerlukan konfirmasi di atas.",
    code_AGUI_ENDPOINT_INVALID: "Itu bukan alamat yang bisa digunakan.",
    code_AGUI_DISCLOSURE_UNCONFIRMED:
      "Konfirmasikan bahwa agen ini menerima percakapan Anda, lalu simpan lagi.",
    code_AGUI_CREDENTIAL_MISSING:
      "Kunci yang disimpan tidak dapat dibaca. Masukkan lagi.",
    code_AGUI_RESPONSE_TOO_LARGE:
      "Agen yang mengirim lebih dari Amble akan menerima.",
    code_AGUI_CONFIG_INVALID: "Pengaturannya tidak diterima.",
    code_unknown: "Ada yang tidak beres. Coba lagi.",
  },
  eventTriggers: {
    title: "Pemicu peristiwa",
    hint: "Pemicu peristiwa membangunkan Bot ini ketika sesuatu terjadi di tempat lain: webhook, permintaan penarikan GitHub, masalah Linear, atau kesalahan Penjaga. Itu tidak pernah berjalan pada pengatur waktu. Jika Bot memerlukan persetujuan Anda untuk sesuatu, ia menunggu Anda.",
    loading: "Membaca peristiwa memicu…",
    unavailable:
      "Pemicu peristiwa tidak tersedia hingga komputer ini tersambung dan diperbarui.",
    denied: "Hanya pemilik komputer ini yang dapat mengelola pemicu peristiwa.",
    loadError: "Tidak dapat membaca pemicu peristiwa.",
    retry: "Coba lagi",
    empty:
      "Belum ada peristiwa yang terpicu pada Bot ini. Pilih Ketika sesuatu berubah untuk menambahkannya.",
    listTitle: "Pemicu peristiwa pada Bot ini",
    add: "Pemicu peristiwa baru",
    fieldName: "Nama",
    fieldNameHint: "Beberapa kata, misalnya Deploy selesai.",
    fieldInstruction: "Apa yang Bot harus lakukan",
    fieldInstructionHint:
      "Dikatakan kepada Bot setiap kali terbangun. Data webhook tidak pernah diteruskan ke Bot. GitHub, Linear dan acara Sentry menambahkan ringkasan singkat yang telah dibersihkan dan ditandai sebagai tidak tepercaya.",
    fieldMode: "Saat terbangun",
    modePlaceholder: "Pilih apa yang terjadi",
    mode_ask: "Hanya lihat dan beritahu saya",
    mode_act:
      "Bertindak, tapi tanyakan padaku sebelum melakukan apa pun yang memerlukan persetujuan",
    fieldSource: "Dari mana peristiwa itu berasal",
    sourcePlaceholder: "Pilih sumber",
    source_webhook: "Webhook apa pun",
    source_github: "GitHub",
    source_linear: "Linear",
    source_sentry: "Penjaga",
    fieldSecret: "Rahasia penandatanganan",
    fieldSecretHint:
      "Rahasia yang Anda siapkan dengan {{vendor}}. Itu disimpan di komputer ini dan tidak pernah ditampilkan lagi.",
    fieldEvents: "Acara",
    fieldEventsHint:
      "Pilih setidaknya satu. Tidak ada yang dipilih untuk Anda.",
    filtersHint:
      "Opsional. Hanya peristiwa yang cocok dengan setiap filter yang membangunkan Bot.",
    filter_repo: "Repositori (pemilik/nama)",
    filter_label: "Label",
    filter_project: "Proyek",
    filter_conclusion: "Kesimpulan, misalnya kegagalan",
    fieldExpiry: "Tetap pakai untuk",
    fieldExpiryRenew: "Perpanjang untuk (opsional)",
    expiryPlaceholder: "Pilih berapa lama",
    expiryOne: "1 hari",
    expiryMany: "{{count}} hari",
    expiryHint:
      "Pemicu akan mati dengan sendirinya saat ini habis. Anda dapat memperbaruinya di sini. Paling lama adalah 31 hari.",
    safety:
      "Alamat dan rahasia ditampilkan satu kali, saat Anda membuat atau menggantinya, dan tidak dapat dibaca kembali. Setiap bangun ditulis ke riwayat pengoperasian Bot, dan bangun yang tidak ditonton oleh siapa pun tidak dapat menyetujui apa pun untuk dirinya sendiri.",
    save: "Simpan pemicu peristiwa",
    saveChanges: "Simpan perubahan",
    cancel: "Batalkan",
    working: "Bekerja…",
    stateOn: "Nyala",
    statePaused: "Dijeda",
    stateExpired: "Kedaluwarsa",
    stateReview: "Membutuhkan ulasan Anda",
    stateGone: "Tugas dihapus",
    sourceWebhook: "Webhook",
    sourceVendor: "{{vendor}}: {{events}}",
    expiresOn: "Mematikan {{when}}",
    expiredOn: "Kedaluwarsa {{when}}",
    noDeliveries: "Belum ada yang tiba.",
    deliveries: "Pengiriman diterima: {{count}}",
    lastSettled: "Pengiriman terakhir diserahkan kepada Bot.",
    lastAccepted: "Pengiriman terakhir menunggu Bot gratis.",
    lastUnknown:
      "Pengiriman terakhir tidak dapat dikonfirmasi. Periksa riwayat pengoperasian Bot.",
    lastExpired:
      "Pengiriman terakhir menunggu terlalu lama dan tidak berjalan.",
    reviewNote:
      "Tugas di balik pemicu ini berubah di luar editor ini. Bacalah, lalu pilih Tinjau dan terus gunakan lagi.",
    goneNote: "Tugas di balik pemicu ini telah hilang. Hapus pemicunya.",
    turnOn: "Nyalakan",
    pause: "Jeda",
    edit: "Edit",
    rotate: "Kredensial baru",
    replaceSecret: "Ganti rahasia",
    review: "Tinjau dan simpan",
    remove: "Hapus",
    removeAsk: "Hapus pemicu peristiwa ini?",
    removeYes: "Ya, hapus",
    keep: "Menyimpan",
    secretNew: "Rahasia baru",
    secretSave: "Simpan rahasia",
    issuedTitle: "Simpan ini sekarang. Itu hanya ditampilkan sekali.",
    issuedPath: "Jalur pengiriman",
    issuedPathHint:
      "Tambahkan ke alamat rute yang Anda gunakan untuk mencapai komputer ini.",
    issuedToken: "Token pembawa",
    issuedSigning: "Rahasia penandatanganan",
    issuedVendorNote:
      "Arahkan pengirim ke jalur ini. Rahasia yang Anda masukkan tetap ada di komputer ini.",
    issuedPaused: "Pemicunya dijeda. Nyalakan saat pengirim sudah siap.",
    issuedDone: "Saya menyimpannya",
    errName: "Beri nama.",
    errInstruction: "Katakan apa yang Bot harus lakukan.",
    errTooLong: "Teks itu terlalu panjang.",
    errSecretText:
      "Hapus kata sandi, kunci, dan token dari teks. Pemicu tidak pernah membutuhkannya.",
    errMode: "Pilih apa yang terjadi saat ia bangun.",
    errSource: "Pilih dari mana peristiwa berasal.",
    errSecret: "Masukkan rahasia penandatanganan, 8 hingga 256 karakter.",
    errEvents: "Pilih setidaknya satu acara.",
    errExpiry: "Pilih berapa lama untuk menyimpannya.",
    failDenied:
      "Hanya pemilik komputer ini yang dapat mengelola pemicu peristiwa.",
    failLimit:
      "Komputer ini telah mencapai batasnya untuk pemicu atau jadwal acara.",
    failReview:
      "Tugas berubah di luar editor ini. Pilih Tinjau dan simpan sebelum menyalakannya.",
    failExpired:
      "Pemicu ini sudah habis masa berlakunya. Edit dan pilih panjang baru terlebih dahulu.",
    failNotFound: "Pemicu peristiwa itu sudah tidak ada lagi.",
    failInvalid: "Komputer tidak dapat menerima pengaturan tersebut.",
    failFailed: "Ada yang tidak beres. Kode: {{code}}",
  },
  botsPresets: {
    title: "Tambahkan aplikasi dari preset",
    hint: "Prasetel mengisi alamat server aplikasi untuk Anda. Tidak ada yang disimpan, masuk, atau diaktifkan hingga Anda meninjaunya dan menekan Simpan.",
    search: "Cari preset",
    empty: "Tidak ada preset yang cocok dengan pencarian Anda.",
    state_offline: "Preset tidak tersedia sampai komputer ini terhubung.",
    state_olderHost:
      "Perbarui aplikasi Amble di komputer ini untuk menambahkan aplikasi dari preset.",
    state_denied: "Hanya pemilik komputer ini yang dapat menambahkan aplikasi.",
    state_loading: "Membaca server tersimpan Anda…",
    state_error: "Tidak dapat membaca server tersimpan Anda.",
    retry: "Coba lagi",
    available: "Tersedia",
    unavailable: "Tidak tersedia",
    added:
      "Ditambahkan sebagai {{server}}. Ditambahkan tidak membuktikan proses masuk berhasil.",
    server: "Server: {{host}}",
    auth_oauth: "Anda masuk dengan akun {{name}} Anda.",
    "auth_bearer-token": "Membutuhkan token akses yang Anda buat di {{name}}.",
    "auth_api-key": "Membutuhkan kunci API yang Anda dapatkan dari {{name}}.",
    auth_none: "Tidak perlu masuk.",
    "auth_optional-key":
      "Bekerja tanpa masuk, dengan batasan penyedia. Untuk batas yang lebih tinggi, tambahkan kunci API di sheet.",
    reads: "Dapat dibaca: {{list}}.",
    writes: "Dapat berubah: {{list}}.",
    writesOff:
      "Perubahan akan tetap nonaktif sampai Anda mengaktifkannya, dan masing-masing perubahan akan bertanya terlebih dahulu.",
    readOnly: "Hanya baca. Prasetel ini tidak menawarkan tindakan perubahan.",
    add: "Tambah",
    addLabel: "Tambahkan {{name}} dari preset",
    cap_search: "Cari",
    cap_readWeb: "halaman web publik",
    cap_readPages: "halaman dan database",
    cap_readRepositories: "repositori",
    cap_readIssues: "masalah dan proyek",
    cap_changePages: "membuat dan mengedit halaman",
  },
  connectors: {
    title: "Koneksi aplikasi",
    hint: "Hubungkan server milik aplikasi ke agen di komputer ini. Masuk atau tambahkan kunci. Setiap alat akan meminta terlebih dahulu, dan jangan mengubah tindakan sampai Anda mengizinkannya.",
    search: "Cari aplikasi",
    empty: "Tidak ada aplikasi yang cocok dengan penelusuran Anda.",
    offline: "Koneksi aplikasi tidak tersedia hingga komputer ini tersambung.",
    olderHost:
      "Perbarui aplikasi Amble di komputer ini untuk menghubungkan aplikasi dari daftar ini.",
    denied: "Hanya pemilik komputer ini yang dapat menghubungkan aplikasi.",
    loading: "Membaca katalog aplikasi…",
    loadError: "Tidak dapat membaca katalog aplikasi. ({{code}})",
    retry: "Coba lagi",
    refresh: "Muat ulang",
    preview:
      "{{name}} ada di pratinjau vendor. Servernya mungkin berubah atau berhenti bekerja.",
    appRegistration:
      "{{name}} memerlukan aplikasi yang Anda daftarkan ke vendor agar proses masuk dapat berfungsi.",
    keyAt: "Buat kunci di {{host}}.",
    oauthOn: "Anda selesai masuk di browser pada {{computer}}.",
    endpoint: "Server: {{host}}",
    "state_not-connected": "Tidak terhubung",
    state_pending: "Menunggu masuk",
    state_connected: "Terhubung",
    state_unverified: "Terhubung, belum diuji",
    "state_needs-sign-in": "Perlu masuk",
    state_failed: "gagal",
    connect: "Menghubungkan",
    connectOAuth: "Masuk dengan {{name}}",
    keyLabel: "tombol {{name}}",
    keyHint:
      "Kuncinya disimpan di komputer ini dan tidak pernah ditampilkan lagi.",
    clientId: "ID klien OAuth",
    clientSecret: "Rahasia klien OAuth",
    test: "Tes",
    refreshSignIn: "Segarkan proses masuk",
    disconnect: "Memutuskan",
    remove: "Hapus",
    removeConfirmTitle: "Hapus {{name}}?",
    removeConfirmBody:
      "Tindakan ini akan menghapus kunci atau token yang disimpan dan menghapus server yang ditambahkan layar ini. Server yang Anda daftarkan secara manual disimpan.",
    actionDone: "{{name}}: {{state}}",
    errorWithCode: "Ada yang tidak beres ({{code}}).",
    testUnsupported:
      "Aplikasi ini tidak memiliki alamat pengujian yang terdokumentasi. Kunci yang disimpan tidak diverifikasi.",
    testFailed: "Tes tersebut tidak berhasil.",
    openAccount: "Akun dan tautan bersama",
    openAgentTools: "Alat agen",
    showAll: "Tampilkan semua {{count}}",
    docs: "Panduan pengaturan vendor",
    appCommandTag: "Aplikasi",
    appCommandHint: "<apa yang harus dilakukan>",
    appCommandReady: "Gunakan {{name}} dalam obrolan ini",
    appCommandReload: "Muat ulang agen ini untuk menggunakan {{name}}",
    appCommandNotRunning: "Mulai obrolan ini untuk menggunakan {{name}}",
    appCommandReloadError:
      "Obrolan ini dimulai sebelum {{name}} terhubung. Muat ulang agen dari menu tabnya, lalu kirim lagi. Pesan Anda disimpan. ({{code}})",
    appCommandNotRunningError:
      "Obrolan ini tidak berjalan, jadi Amble tidak tahu apakah ada {{name}}. Kirim pesan apa pun untuk memulainya, lalu gunakan /{{command}} lagi. Pesan Anda disimpan. ({{code}})",
    toolsHeading: "Alat",
    toolsListOnly:
      "Apa yang ditawarkan server {{name}} kepada agen. Daftar ini tidak menjalankan apa pun dan tidak mengubah persetujuan.",
    toolsSearch: "Alat pencarian",
    toolsSearchClear: "Hapus pencarian alat",
    toolsLoading: "Membaca alat dari {{name}}…",
    toolsEmpty: "Server {{name}} melaporkan tidak ada alat.",
    toolsNoMatch: "Tidak ada alat yang cocok dengan penelusuran Anda.",
    toolsPartial:
      "Menampilkan alat {{count}}. Server memiliki lebih banyak, atau beberapa tidak dapat ditampilkan.",
    toolsOffline: "Daftar alat tersedia ketika {{computer}} terhubung.",
    toolsOlderHost:
      "Perbarui Amble pada {{computer}} untuk melihat alat aplikasi ini.",
    toolsError: "Tidak dapat mencantumkan alatnya. ({{code}})",
    modeOauth: "Masuk",
    modeKey: "Gunakan kunci",
    modeLabel: "Bagaimana cara menghubungkan",
    waitingHint:
      "Selesaikan masuk di browser pada {{computer}}. Halaman ini diperbarui dengan sendirinya.",
    reconnectOauth:
      "Proses masuk Anda ke {{name}} berakhir atau gagal. Masuk lagi untuk terus menggunakannya.",
    reconnectKey:
      "{{name}} tidak menerima kunci yang disimpan. Ganti untuk tetap menggunakan aplikasi ini.",
    connectedHint:
      "Terhubung. Agen di {{computer}} dapat menggunakan {{name}}, dan Amble bertanya sebelum setiap tindakan.",
    checkSignIn: "Periksa masuk",
    signInAgain: "Masuk Lagi",
    replaceKey: "Ganti kunci",
    testConnection: "Uji koneksi",
    startOver: "Mulai ulang",
    cancelSignIn: "Batalkan masuk",
    moreActions: "Lebih banyak tindakan",
    disconnectConfirmTitle: "Putuskan sambungan {{name}}?",
    disconnectConfirmBody:
      "Tindakan ini akan menghapus kunci tersimpan atau login di komputer ini. Agen tidak dapat menggunakan {{name}} sampai Anda terhubung kembali.",
    stepVendorTitle: "Periksa apa yang dibutuhkan vendor",
    stepClientTitle: "Buat klien OAuth",
    stepClientGoogle:
      "Di Google Cloud Console, buat klien OAuth dengan jenis aplikasi Desktop. Amble masuk melalui alamat lokal, sehingga klien aplikasi Web tidak akan berfungsi.",
    stepClientGeneric:
      "Daftarkan aplikasi OAuth dengan vendor. Pilih jenis desktop atau alamat lokal jika diminta, dan izinkan alamat pengalihan di bawah.",
    redirectLabel: "Alamat pengalihan",
    redirectNote:
      "Amble memilih port lokal gratis saat Anda masuk. Vendor yang menerima alamat lokal mengabaikan port tersebut.",
    copy: "Salin",
    copied: "Disalin",
    stepCredentialsTitle: "Tempelkan ID klien",
    clientSecretHint: "Tambahkan rahasia hanya jika vendor mengeluarkannya.",
    stepSignInTitle: "Masuk",
    stepKeyCreateTitle: "Buat kunci",
    stepKeyPasteTitle: "Tempelkan kuncinya",
    openConsole: "Buka {{host}}",
    permissionsHeading: "Apa yang bisa dilakukan agen",
    permissionsAsk:
      "Amble bertanya sebelum setiap tindakan. Tindakan yang mengubah keadaan tidak akan dilakukan sampai Anda mengizinkannya.",
    perm_read: "Baca dan cari",
    perm_write: "Buat dan ubah",
    perm_delete: "Hapus",
    perm_send: "Kirimkan untukmu",
    perm_share: "Bagikan dengan orang lain",
    perm_pay: "Pindahkan uang",
    perm_credential_change: "Ubah kredensial",
    perm_miscellaneous: "Tindakan lainnya",
    detailsShow: "Tampilkan detailnya",
    detailsHide: "Sembunyikan detailnya",
    scopesHeading: "Akses diminta saat masuk",
    scopeOther: "Akses lain: {{scope}}",
    scope_gmail_readonly: "Baca email Anda",
    scope_gmail_compose: "Buat draf dan kirim email",
    scope_gmail_modify: "Ubah label dan pindahkan email",
    scope_drive_readonly: "Lihat file Drive Anda",
    scope_drive_file: "File yang dibuat atau dibuka aplikasi ini",
    scope_calendar_calendarlist_readonly: "Lihat daftar kalender Anda",
    scope_calendar_events_freebusy: "Lihat kapan Anda senggang atau sibuk",
    scope_calendar_events_readonly: "Baca acara Anda",
    scope_calendar_events: "Membuat dan mengubah acara",
    cardConnect: "Menghubungkan",
    popular: "Populer",
    stepClientGoogleFixed:
      "Di Google Cloud Console, buat klien OAuth dengan jenis aplikasi Web atau aplikasi Desktop. Untuk aplikasi Web, tambahkan alamat di bawah ini sebagai pengalihan resmi URI.",
    redirectFixedNote:
      "Daftarkan alamat persis ini ke vendor. Porta harus kosong pada {{computer}} saat Anda masuk.",
    callbackPortLabel: "Port pengembalian tetap (opsional)",
    callbackPortHint:
      "Biarkan kosong dan Amble pilih port gratis. Tetapkan satu ketika vendor membutuhkan alamat pengirim yang tepat.",
    callbackPortInvalid: "Gunakan bilangan bulat dari 1024 hingga 65535.",
    keptClient: "Menggunakan klien {{clientId}} yang Anda masukkan sebelumnya.",
    useDifferentClient: "Gunakan klien yang berbeda",
    errors_MCP_OAUTH_PORT_BUSY:
      "Port pengembalian itu sudah digunakan. Tutup apa yang menggunakannya, atau pilih port lain dan perbarui alamat dengan vendor.",
    errors_MCP_OAUTH_PORT_INVALID:
      "Port pengembalian harus berupa bilangan bulat dari 1024 hingga 65535.",
  },
  botsLearning: {
    switch: "Belajar dari obrolan saya",
    hint: "Mati secara default. Jika aktif, percakapan pembelajaran terpisah berjalan sesuai jadwal di bawah ini dan mengusulkan kenangan dan keterampilan untuk Anda tinjau di bagian Pembelajaran yang ditinjau. Ia sendiri tidak pernah menyetujui apa pun.",
    needsSetup:
      "Untuk mengaktifkannya, pilih percakapan pembelajaran dan jadwal di bawah, lalu simpan pengaturannya.",
    confirmTitle: "Belajar dari obrolan saya?",
    confirmMessage:
      "Pada jadwalnya, percakapan pembelajaran terpisah membacakan catatan penelitian yang Anda arsipkan untuk ini Bot dan mengusulkan kenangan dan keterampilan. Anda menyetujui atau menolak masing-masing. Tidak ada yang berubah tanpa persetujuan Anda.",
    confirmOn: "Nyalakan",
    failed: "Tidak dapat mengubah jadwal pembelajaran. Tidak ada yang berubah.",
  },
  botsTeach: {
    title: "Ajarkan ini Bot",
    hint: "Jelaskan tugas, atau tempelkan langkah-langkah yang Anda ambil. Bot mengubahnya menjadi proposal yang Anda ulas di bawah. Tidak ada yang berubah sampai Anda menyetujuinya, dan Bot tidak dapat menyetujuinya sendiri.",
    modeDescribe: "Jelaskan itu",
    modeSteps: "Tempel langkah saya",
    wantLabel: "Apa yang seharusnya terjadi?",
    wantAny: "Biarkan Bot yang memutuskan",
    wantFact: "Sebuah fakta",
    wantSkill: "Sebuah keterampilan",
    wantInstruction: "Sebuah instruksi",
    titleLabel: "Nama (opsional)",
    textLabel: "Apa yang harus dipelajarinya?",
    stepsLabel: "Langkah-langkah yang Anda ambil",
    counter: "{{count}} dari {{max}} karakter",
    secret:
      "Sepertinya ini berisi kata sandi, kunci, atau token. Hapus dan katakan di mana Bot seharusnya menanyakannya kepada Anda. (BOT_TEACH_SECRET)",
    tooLong:
      "Pertahankan pengajaran pada {{max}} karakter. (BOT_TEACH_TEXT_TOO_LONG)",
    titleTooLong:
      "Pertahankan nama hingga {{max}} karakter. (BOT_TEACH_TITLE_TOO_LONG)",
    needResearch:
      "Izinkan catatan Penelitian di bawah Akses & izin sebelum mengajar.",
    needLearning:
      "Izinkan proposal pembelajaran yang ditinjau di bawah Akses & izin sebelum mengajar.",
    needEnrollment:
      "Percakapan ini tidak terdaftar dalam pembelajaran. Mengajar dari percakapan baru yang kosong dengan pembelajaran diperbolehkan.",
    needMemory:
      "Memori khusus yang eksplisit tidak aktif, sehingga Anda dapat meninjau fakta namun tidak dapat menyimpannya hingga Anda mengizinkannya.",
    limits: "Paling banyak {{count}} proposal berasal dari satu pengajaran.",
    prepare: "Siapkan permintaan pengajaran",
    prepared:
      "Permintaan pengajaran disiapkan di komposer yang belum terkirim Amble. Tinjau dan kirimkan ke sana. Proposal muncul di bawah pada Pembelajaran yang telah ditinjau, dan tidak ada perubahan sampai Anda menyetujuinya.",
    failed:
      "Tidak dapat menyiapkan permintaan pengajaran. Teks Anda masih di sini. (BOT_KNOWLEDGE_UNAVAILABLE)",
    recStart: "Catat langkahku",
    recHint:
      "Rekam apa yang Anda klik dan ketik di tab ini sampai Anda berhenti. Kata sandi, nomor kartu, token, dan bidang sensitif lainnya tidak pernah dicatat. Tidak ada yang dikirim atau dipelajari sampai Anda meninjau langkah-langkah dalam Ajarkan ini Bot dan mengirimkannya sendiri. Dalam teks ulasan, apa yang Anda ketik atau pilih hanya ditampilkan sebagai placeholder yang diberi nama sesuai bidang, tidak pernah sebagai nilainya.",
    recIndicator: "Rekaman",
    recCount: "{{count}} langkah sejauh ini",
    recStop: "Berhenti merekam",
    recFailed: "Itu tidak berhasil. Tidak ada yang direkam. ({{code}})",
    recDone:
      "{{count}} langkah dicatat. Buka Ajarkan ini Bot (tab Pengetahuan, Pembelajaran) untuk meninjaunya dan mengirimkannya ke Bot Anda.",
    recDoneCut:
      "{{count}} langkah dicatat. Rekaman dipotong hingga batasnya. Buka Ajarkan ini Bot (tab Pengetahuan, Pembelajaran) untuk meninjaunya.",
    recDiscard: "Buang rekaman",
    recReady:
      "Anda mencatat langkah {{count}} di browser Bot. Tinjau dan edit, lalu siapkan permintaan.",
    recUse: "Gunakan langkah-langkah saya yang tercatat",
    recUsed:
      "Langkah-langkah yang direkam ditambahkan. Tinjaulah sebelum menyiapkan permintaan. Teks halaman di dalamnya tidak dipercaya dan tidak dijalankan.",
  },
  agentBrowserPreview: {
    title: "Menggunakan browser",
    open: "Buka tab",
    enlarge: "Perbesar pratinjau",
    shrink: "Kecilkan pratinjau",
    hide: "Sembunyikan pratinjau browser",
    secret: "Tersembunyi saat bidang kata sandi difokuskan",
    noPicture: "Tidak ada gambar dari browser ini",
  },
  browserAgentAccess: {
    label: "Hanya agen yang saya izinkan yang dapat menggunakan browser",
    hintAll:
      "Setiap agen dapat menggunakan browser Amble saat alat browser aktif.",
    hintListed:
      "Hanya agen dan ruang kerja yang tercantum di bawah ini yang dapat menggunakan browser Amble.",
    listLabel: "Agen dan ruang kerja yang diizinkan",
    listHelp:
      "Satu per baris, sebagai agen:ID atau ruang kerja:ID. Agen yang dibuat oleh agen lain tidak diperbolehkan kecuali agen tersebut atau ruang kerjanya terdaftar.",
    placeholder: "ruang kerja:id-ruang kerja saya",
    confirmTitle: "Izinkan setiap agen menggunakan browser?",
    confirmMessage:
      "Setiap agen di komputer ini akan dapat menggunakan browser Amble, termasuk agen yang dibuat oleh agen lain.",
    confirmAction: "Izinkan semua agen",
    invalid:
      "Tidak dapat membaca: {{lines}}. Gunakan agen:ID atau ruang kerja:ID.",
    status: {
      loading: "Memuat…",
      saved: "Disimpan.",
      failed: "Tidak dapat menghubungi tuan rumah.",
    },
  },
  botsKnowledge: {
    researchSourcesNote:
      "Sumber dilaporkan oleh agen. Perlakukan data tersebut sebagai data referensi, bukan bukti yang diverifikasi secara independen.",
    researchStartTitle: "Mulailah tugas penelitian",
    researchStartHint:
      "Ajukan pertanyaan. Anda dapat menambahkan hingga tiga kueri topik dan hingga lima sumber publik URLs. Amble menyiapkan permintaan dalam obrolan Anda yang belum terkirim; Anda meninjau dan mengirimkannya.",
    researchSavedTitle: "Penelitian yang disimpan",
    researchEmpty:
      "Belum ada penelitian yang disimpan. Mulai tugas di atas; penelitian catatan agen muncul di sini.",
    researchShowDetails: "Tampilkan detailnya",
    researchHideDetails: "Sembunyikan detailnya",
    researchSourceCount: "Sumber: {{count}}",
    researchSourcesHeading: "Sumber (data referensi yang dilaporkan agen)",
    outcomeComplete: "Menyelesaikan",
    outcomePartial: "Sebagian",
    outcomeFailed: "gagal",
    outcomeCancelled: "Dibatalkan",
    stateLoading: "Memuat catatan…",
    stateDeniedHeadline: "Akses terhadap catatan-catatan ini ditolak",
    stateDeniedNext:
      "Periksa apakah percakapan ini masih memiliki akses Bots ke Space, lalu segarkan.",
    stateUnavailableHeadline: "Catatan tidak tersedia",
    stateUnavailableNext:
      "Komputer ini tidak menjawab. Periksa apakah sudah online dan berjalan Amble, lalu segarkan.",
    stateStaleHeadline: "Menampilkan catatan dari sebelumnya",
    stateStaleNext:
      "Penyegaran terbaru gagal, jadi apa yang Anda lihat mungkin sudah ketinggalan zaman. Segarkan untuk mencoba lagi.",
    stateFailedHeadline: "Tidak dapat memuat catatan",
    stateFailedNext: "Tidak ada yang berubah. Segarkan untuk mencoba lagi.",
    memoryOffTitle: "Memori tidak aktif",
    memoryOffDetail:
      "Memori tidak aktif secara default. Meskipun tidak aktif, tidak ada yang disimpan atau diterapkan pada awal sesi baru. Mengaktifkannya memungkinkan Anda menambahkan kenangan; Anda masih menyetujui masing-masing.",
    memoryOnTitle: "Memori aktif",
    memoryOnDetail:
      "Kenangan yang disimpan diterapkan pada awal sesi baru. Anda dapat mematikan memori di bawah Akses & izin.",
    memoryTurnOn: "Nyalakan memori",
    memoryWhat:
      "Memori adalah fakta tetap yang diterapkan pada awal sesi baru. Itu disimpan di komputer ini untuk ini Bot. Menghapus seseorang tidak dapat membatalkan pengiriman percakapan sebelumnya.",
    memoryEmpty:
      "Belum ada kenangan. Memori adalah fakta tetap yang diterapkan pada awal sesi baru. Anda menyetujui masing-masing; agen hanya bisa mengusulkan.",
    memoryLoading: "Memuat kenangan…",
    memoryNoMatch: "Tidak ada kenangan yang cocok.",
    memorySearch: "Cari kenangan",
    memoryAddTitle: "Tambahkan memori",
    memoryEditTitle: "Sunting memori",
    memoryEditHint:
      "Anda sedang mengedit revisi {{revision}}. Menyimpan cek pertama bahwa tidak ada yang mengubahnya sejak Anda membukanya.",
    memoryAdd: "Tambahkan memori",
    memorySaveChanges: "Simpan perubahan",
    memoryCancelEdit: "Batalkan pengeditan",
    memoryEdit: "Edit",
    memoryRemove: "Hapus",
    memoryAdded: "Memori ditambahkan.",
    memorySaved: "Memori disimpan.",
    memorySavedTitle: "Kenangan yang tersimpan ({{count}})",
    memoryScope: "Cakupan: {{bot}}, di komputer ini",
    removeConfirmTitle: "Hapus memori?",
    removeConfirmMessage:
      "Ini menghentikan penarikan kembali di masa depan untuk ini Bot. Permintaan yang dikirim sebelumnya tetap ada dalam percakapan mereka.",
    conflictTitle: "Memori ini berubah saat Anda mengedit",
    conflictChecking: "Memeriksa apa yang disimpan sekarang…",
    conflictBody:
      "Perubahan lainnya telah disimpan terlebih dahulu dan sekarang menjadi revisi {{revision}}. Teks Anda masih dalam bentuk di bawah ini dan tidak ada yang tertimpa.",
    conflictGone:
      "Memori ini telah dihapus sebelum Anda menyimpan. Teks Anda masih dalam bentuk di bawah ini dan tidak ada yang hilang.",
    conflictSavedNow: "Disimpan sekarang:",
    conflictKeepMine: "Simpan teksku",
    conflictKeepNotice:
      "Teks Anda disimpan dan sekarang dibuat pada versi terbaru. Tinjau, lalu pilih Simpan perubahan.",
    conflictSaveAsNew: "Simpan milikku sebagai kenangan baru",
    conflictSaveAsNewNotice:
      "Teks Anda disimpan sebagai draf memori baru. Pilih Tambahkan memori untuk menyimpannya.",
    conflictDismiss: "Tutup",
    conflictRemoveTitle: "Memori ini berubah sebelum dihapus",
    conflictRemoveBody:
      "Sekarang revisi {{revision}}, jadi tidak dihapus. Tinjau versi saat ini, lalu hapus lagi jika Anda masih menginginkannya.",
    conflictRemoveGone:
      "Memori ini telah dihapus. Tidak ada lagi yang bisa dilakukan.",
    conflictReview: "Tinjau kenangan yang disimpan",
    learningLoading: "Memuat status pembelajaran…",
    learningUnavailableHeadline: "Status pembelajaran tidak tersedia",
    learningUnavailableDetail:
      "Tidak dapat memuat rekaman percakapan ini. Segarkan untuk mencoba lagi.",
    learningHostHeadline: "Pembelajaran tidak tersedia di komputer ini",
    learningHostDetail:
      "Komputer ini tidak dapat mengonfirmasi bahwa suatu percakapan adalah percakapan baru, sehingga tidak dapat mendaftarkan percakapan dalam pembelajaran. Perbarui Amble di komputer ini atau sambungkan kembali, lalu mulai percakapan pembelajaran baru.",
    learningOffHeadline: "Pembelajaran tidak aktif",
    learningOffEnrolledDetail:
      "Izinkan proposal pembelajaran yang telah ditinjau di bagian Akses & izin untuk menggunakannya.",
    learningOffLateDetail:
      "Percakapan ini dimulai tanpa pembelajaran, dan pendaftaran tidak dapat diubah nanti. Mulailah percakapan pembelajaran baru untuk mengumpulkan bukti dan menerima proposal.",
    learningNotEnrolledHeadline: "Tidak terdaftar",
    learningNotEnrolledDetail:
      "Percakapan ini tidak didaftarkan saat dimulai, dan pendaftaran tidak dapat diubah di lain waktu. Mulailah percakapan pembelajaran baru untuk mengumpulkan bukti dan menerima proposal.",
    learningEnrolledHeadline: "Terdaftar",
    learningEvidence: "Bukti ditangkap",
    learningNoEvidence: "Belum ada bukti",
    learningWaiting: "Menunggu ulasan Anda: {{count}}",
    learningNoneWaiting: "Tidak ada proposal yang menunggu",
    startLearning: "Mulailah percakapan pembelajaran baru",
    startLearningHint:
      "Buka percakapan kosong dengan Bot ini dengan pembelajaran terus. Tidak ada yang terkirim dan percakapan ini tidak berubah.",
    startLearningOpened:
      "Percakapan kosong baru sudah siap. Kirim pesan pertama Anda ke sana untuk mulai belajar.",
    startLearningPolicyOff:
      "Pembelajaran dihentikan karena ini Bot. Aktifkan Proposal pembelajaran yang telah ditinjau di pengaturan Bot, lalu coba lagi.",
    startLearningFailed: "Tidak dapat membuka percakapan baru.",
    proposalsWaitingTitle: "Menunggu ulasan Anda",
    proposalsHistoryTitle: "Sejarah",
    proposalsEmpty:
      "Belum ada proposal pembelajaran. Proposal yang dibuat agen menunggu di sini untuk ditinjau.",
    proposalApprove: "Setujui",
    proposalReject: "Tolak",
    decisionPending: "menunggu",
    decisionApproved: "Disetujui",
    decisionRejected: "Ditolak",
    kindMemory: "Memori",
    kindSkill: "Draf keterampilan",
    approveMemoryConsequence:
      "Menyetujui akan menyimpan teks persis ini sebagai memori di komputer ini. Menolak tidak akan menyelamatkan apa pun.",
    approveSkillConsequence:
      "Menyetujui hanya menerima draf ini. Menerapkannya akan membuka peninjau keterampilan. Menolak tidak akan menyelamatkan apa pun.",
  },
  botsSettings: {
    title: "Bot",
    scope: "Pengaturan ini berlaku untuk Bot percakapan di {{host}}",
    activity: "Semua Bots di komputer ini",
    connections: "Koneksi",
    botConnections: "Bot koneksi",
    modeOff: "Tidak pernah",
    modeAsk: "Tanyakan setiap saat",
    modeAllowed: "Selalu izinkan",
    hostOffHint: "Bots tidak dapat menggunakan koneksi melalui alat Bot.",
    hostAskHint:
      "Setiap penggunaan menunggu persetujuan Anda, bahkan penggunaan yang Anda izinkan sebelumnya",
    hostAllowedHint:
      "Setiap Bot hanya menggunakan apa yang Anda aktifkan. Tindakan sensitif masih bertanya",
    scopeNote:
      "Meliputi penggunaan koneksi Bots melalui alat Bot Amble, termasuk obrolan Bot baru, jam tangan, dan rangkaian pesan Slack yang ditautkan. Obrolan Bot juga dapat menggunakan alat perangkat lunak agennya sendiri dalam mode izin obrolan tersebut. Pengaturan ini tidak mengubah hal itu.",
    available: "Tersedia untuk Bots",
    blocked: "Tidak pernah, untuk setiap Bot",
    unsupported: "Bots belum dapat menggunakan koneksi seperti ini",
    noConnections: "Tidak ada koneksi di komputer ini",
    manageConnections: "Kelola koneksi",
    open: "Buka",
    computer: "Komputer",
    browser: "Akses peramban",
    browserOn:
      "Aktif untuk setiap agen. Bots menjelajah hanya di browser bawaan Amble",
    browserOff: "Off untuk setiap agen",
    eachBot: "Masing-masing Bot",
    noBots: "Belum Bots",
    openBots: "Buka Bots",
    unnamed: "Baru Bot",
    unknownBot: "Bot disimpan di komputer ini",
    summary: "Koneksi: {{mode}}. Diaktifkan: {{count}}",
    botOffHint: "Bot ini tidak dapat menggunakan koneksi melalui alat Bot.",
    botAskHint: "Setiap penggunaan Bot ini menunggu persetujuan Anda",
    botAllowedHint:
      "Bot ini menggunakan apa yang Anda aktifkan. Tindakan sensitif masih bertanya",
    computerOff:
      "Komputer ini disetel ke Never, jadi Bot ini tidak dapat menggunakannya",
    computerAsk:
      "Komputer ini bertanya setiap saat, apa pun yang diizinkan Bot ini",
    botServerOn: "Aktif untuk ini Bot",
    botServerOff: "Nonaktif untuk ini Bot",
    botServerNotSetUp:
      "Tidak diatur untuk ini Bot. Tambahkan dari halaman Koneksi Bot",
    openBotSettings: "Buka pengaturan Bot",
    openBotSettingsHint: "Aturan komputer, jadwal, Spaces, memori, dan lainnya",
    defaults: "Default pada perangkat ini",
    newChats: "Obrolan baru dari perangkat ini",
    loading: "Memuat…",
    saving: "Menyimpan…",
    offline: "Hubungkan ke komputer ini untuk mengubah pengaturan Bot-nya",
    update: "Perbarui Amble di komputer ini untuk mengatur koneksi Bot di sini",
    failed: "Bot pengaturan koneksi tidak dapat dibaca ({{code}})",
    retry: "Coba lagi",
    conflict:
      "Pengaturan ini diubah di tempat lain. Tinjau dan coba lagi ({{code}})",
    saveFailed:
      "Tidak dapat menyimpan. Pengaturan komputer saat ini ditampilkan ({{code}})",
  },
  idleChatUnload: {
    title: "Bongkar obrolan kosong",
    hint: "Kosongkan memori di komputer ini dengan menutup perangkat lunak agen obrolan menganggur. Obrolan yang disimpan dilanjutkan pada pesan Anda berikutnya.",
    off: "Mati",
    minutes: "{{count}} mnt",
    unloaded: "Obrolan diturunkan dari memori.",
    retained:
      "Tidak dibongkar. Obrolan sedang sibuk, menunggu masukan atau pekerjaan sedang berlangsung.",
    failed: "Tidak dapat membongkar obrolan ini. Coba lagi.",
    action: "Bongkar dari memori",
  },
  scheduleForm: {
    makeChanges: "Ubah tugas atau irama untuk menyimpan jadwal ini.",
    chooseHost: "Pilih komputer untuk membuat jadwal ini.",
    chooseProject: "Pilih proyek untuk membuat jadwal ini.",
    chooseAgent: "Pilih agen untuk membuat jadwal ini.",
    describeTask: "Jelaskan tugas yang akan dijadwalkan.",
    chooseWorkspace: "Pilih ruang kerja yang tersedia.",
    chooseModel: "Pilih model yang tersedia.",
    checkCadence: "Periksa irama jadwal.",
    availability: "Komputer Anda harus tersedia saat tugas dijalankan.",
  },
  "Add a task": "Tambahkan tugas",
  "Needs attention": "Perlu perhatian",
  Completed: "Diselesaikan",
  "Remove bot from project": "Hapus bot dari proyek",
  clientPreview: {
    savedApp: {
      forgetRefreshFailed:
        "Aplikasi yang disimpan telah dihapus. Segarkan daftar aplikasi untuk memperbarui tampilan ini.",
      forgetAction: "Lupakan aplikasi di perangkat ini",
      forgetTitle: "Lupa {{appName}} di perangkat ini?",
      forgetMessage:
        "Hapus aplikasi tersimpan ini dari perangkat ini. Akses host, aplikasi lain, dan pasangan komputer tetap tidak berubah. Anda dapat menambahkannya lagi dengan undangan.",
      forgetConfirm: "Lupakan aplikasi",
      cancel: "Batalkan",
      forgetDenied:
        "Aplikasi tersimpan ini tidak dapat dilupakan di sini. Segarkan daftar aplikasi dan coba lagi.",
      forgetUnavailable:
        "Perbarui Amble untuk melupakan aplikasi tersimpan di perangkat ini.",
      forgetStorageFailed:
        "Aplikasi yang disimpan tidak dapat dihapus. Buka kunci perangkat ini dan coba lagi.",
      forgetFailed:
        "Aplikasi yang disimpan tidak dapat dihapus. Segarkan daftar aplikasi dan coba lagi.",
    },
  },
  orchestrate: {
    title: "Mengatur",
    renderError:
      "Orkestrasi tidak dapat dibuka. Tutup dialog ini dan coba lagi. Obrolan Anda masih tersedia.",
    cancel: "Batalkan",
    saveAsDefault: "Simpan sebagai default",
    modeHeading: "Bagaimana cara menjalankannya?",
    changeMode: "Ubah",
    taskLabel: "Tugas",
    attachmentsTravel_one:
      "Lampiran {{count}} obrolan ini bergerak seiring proses.",
    attachmentsTravel_other:
      "Lampiran {{count}} obrolan ini berjalan seiring dengan proses.",
    attachmentsStayInChat_one:
      "Mode ini menggunakan teks tugas. Lampiran {{count}} obrolan ini tetap ada di obrolan.",
    attachmentsStayInChat_other:
      "Mode ini menggunakan teks tugas. Lampiran {{count}} obrolan ini tetap ada di obrolan.",
    attachmentsUnsupported_one:
      "Mode ini tidak dapat membawa lampiran {{count}} obrolan ini. Hapus, atau gunakan di komputer ini.",
    attachmentsUnsupported_other:
      "Mode ini tidak dapat membawa lampiran {{count}} obrolan ini. Hapus, atau gunakan di komputer ini.",
    section: {
      whereItRuns: "Di mana ia berjalan",
      models: "Model",
      project: "Proyek",
    },
    mode: {
      local: {
        title: "Di komputer ini",
        description: "Agen obrolan ini memulai pembantu di sini.",
        unavailableNoChat: "Buka obrolan untuk memulai pembantu darinya.",
      },
      crossHost: {
        title: "Di seluruh komputer",
        description: "Satu rencana komputer; yang lain melakukan bagian.",
        unavailableNoComputer: "Pasangkan komputer lain untuk menggunakan ini.",
      },
      remoteAgent: {
        title: "Agen jarak jauh di sini",
        description: "Model di komputer lain sedang mengerjakan proyek ini.",
      },
    },
    task: {
      local: "Apa yang harus dilakukan agen obrolan ini dengan pembantu?",
      crossHost: "Apa yang harus dipisahkan oleh koordinator antar komputer?",
      remoteAgent:
        "Apa yang harus dikerjakan oleh model jarak jauh dalam proyek ini?",
    },
    local: {
      mainAgentLabel: "Agen utama",
      mainAgentHint:
        "Obrolan Anda saat ini merencanakan pekerjaan dan memulai pembantu.",
      noModel: "Model yang digunakan obrolan ini.",
      noChatAgent: "Buka obrolan untuk memulai pembantu darinya.",
      taskRequired: "Jelaskan tugasnya terlebih dahulu.",
      agentBusy:
        "Agen ini sedang sibuk. Tunggu hingga giliran selesai, atau hentikan.",
      nativeCommandHelpers:
        "Perintah asli menggunakan model pembantu yang disimpan. Pulihkan model tersebut, simpan pilihan ini sebagai default, atau jelaskan tugas sebagai gantinya.",
      helperModelsHint: "Pembantu memulai di komputer ini dengan model ini.",
      noHelperModels:
        "Tidak ada model pembantu yang disimpan. Agen utama akan memilih pembantu dari penyedianya sendiri.",
      noProviders: "Belum ada penyedia di komputer ini yang siap.",
      removeHelper: "Hapus model pembantu {{model}}",
      startHelpers: "Mulai pembantu",
    },
  },
  remoteAgent: {
    modelFromLabel: "Model dari",
    modelFromHint:
      "Model ini berjalan di komputer lain; alat filenya dijalankan di sini.",
    chooseComputer: "Pilih komputer",
    chooseModelHint: "Pilih model",
    noOtherComputer: "Tidak ada komputer lain yang terhubung ke komputer ini.",
    noUsableComputer:
      "Aktifkan berbagi model di komputer lain untuk menggunakan modelnya.",
    noProject: "Buka proyek di komputer ini terlebih dahulu.",
    selectionLimit: "Komputer ini sudah memiliki maksimal 32 model jarak jauh.",
    selectionSaveFailed: "Model tersebut tidak dapat disimpan di komputer ini.",
    savingSelection: "Menyimpan model di komputer ini…",
    capabilityNote:
      "Dapat membaca, mengedit dan membuat file dalam proyek ini. Perintah terminal belum tersedia untuk model jarak jauh.",
    start: "Mulai agen jarak jauh",
    state: {
      ready: "Berbagi model",
      loading: "Memeriksa modelnya…",
      offline:
        "Offline · sambungkan kembali komputer ini untuk menggunakan modelnya",
      unsupported: "Perlu pembaruan untuk berbagi model",
      denied: "Berbagi model dimatikan di komputer itu",
      noRunnableModel: "Belum ada model yang dapat memulai agen di sini.",
    },
    stateSuffix: {
      ready: "Berbagi model",
      loading: "Memeriksa…",
      offline: "Luring",
      unsupported: "Perlu pembaruan",
      denied: "Berbagi",
    },
    blocked: {
      hostUnsupported:
        "Perbarui komputer ini untuk menjalankan model dari komputer lain.",
      hostDisconnected:
        "Hubungkan ke komputer ini untuk memulai agen jarak jauh.",
      noComputer:
        "Pasangkan komputer lain untuk menggunakan model yang berjalan di sana.",
      noSharing: "Aktifkan berbagi model di komputer lain.",
      noTask: "Jelaskan tugasnya terlebih dahulu.",
      chooseComputer: "Pilih komputer yang menyediakan model.",
      chooseModel: "Pilih model dari komputer itu.",
      modelNotSaved:
        "Menyimpan model itu di komputer ini. Coba lagi sebentar lagi.",
    },
    runsOnLabel: "Berjalan terus",
    chooseProject: "Pilih proyek",
    searchProjects: "Cari proyek",
    noMatchingProjects: "Tidak ada proyek yang cocok.",
    noSharingDetail:
      "Belum ada komputer yang berbagi model dengan komputer ini.",
  },
  localApps: {
    open: "Buka aplikasi",
    start: "Mulai aplikasi",
    actionFor: "{{action}}: {{name}}",
    openInStudio: "Buka di Studio",
    unavailableProject: "Proyek ini tidak tersedia di komputer ini saat ini.",
    empty: "Proyek ini belum memiliki aplikasi untuk dipratinjau.",
    setUp: "Siapkan perintah mulai",
    nativeNote:
      "Aplikasi desktop terbuka di jendelanya sendiri. Amble tidak dapat membawa yang sudah berjalan ke depan.",
    showDesktop: "Tampilkan desktop dan aplikasi yang disimpan",
    backToApps: "Kembali ke Desktop Jarak Jauh",
    status: {
      unavailable: "Tidak tersedia",
      stopped: "Dihentikan",
      running: "Berjalan di jendelanya sendiri",
      ready: "Siap",
      checking: "Memeriksa kesiapan",
      notReady: "Berlari, belum siap",
      private: "Membuka tampilan pribadi",
    },
    chooseHost: {
      message: "Pilih komputer untuk dilihat.",
      action: "Pilih komputer",
    },
    title: "Desktop Jarak Jauh",
  },
  manager: {
    plannedOutput: "Keluaran yang direncanakan",
    journey: {
      approval: "Persetujuan",
      work: "kerja",
      approved: "Disetujui",
      notStarted: "Belum dimulai",
      unknown: "Status tidak tersedia",
      workFinished: "Pekerjaan selesai",
    },
    newProject: "Buat proyek",
    newProjectApproval:
      "Mulai tugas menyetujui pembuatan proyek dan ruang kerja ini.",
    computer: "Komputer",
    plannedWorkspace: "Ruang kerja yang direncanakan",
    title: "Manajer",
    delegatedTask: "Tugas dari komputer lain",
    hostScope: "Di seluruh proyek",
    projectScope: "Proyek ini",
    tasksTeams: "Tugas & tim",
    tasks: "Tugas",
    teams: "Tim",
    noTasks: "Belum ada tugas",
    noTeams: "Belum ada tim",
    loading: "Memuat Manajer",
    offline: "Komputer offline",
    unavailable: "Manajer tidak tersedia",
    unsupported: "Penyedia ini tidak mendukung Manajer",
    denied: "Akses manajer tidak tersedia",
    retry: "Coba Lagi",
    chooseComputer: "Pilih komputer",
    connect: "Menghubungkan",
    editProposal: "Sunting usulan",
    startTask: "Mulai tugas",
    stopTask: "Hentikan tugas",
    saveProposal: "Simpan usulan",
    cancelConfirmTitle: "Hentikan tugas ini?",
    cancelConfirmMessage:
      "Hentikan sisa pekerjaan tugas ini. Tugas dan percakapan lainnya berlanjut.",
    cancelConfirmAction: "Hentikan tugas",
    review: "Tinjauan",
    reviewer: "pengulas",
    openReviewer: "Buka obrolan pengulas",
    openOutput: "Buka keluaran",
    output: "Output",
    sources: "Sumber",
    team: "Tim",
    details: "Detail tim dan model",
    sourceUnavailable: "Sumber yang dipilih tidak tersedia",
    loadMore: "Muat lebih banyak",
    back: "Kembali",
    close: "Tutup",
    save: "Simpan",
    titleLabel: "Judul",
    outcome: "Hasil yang diharapkan",
    purpose: "Tujuan",
    role: "Peran",
    provider: "Penyedia",
    model: "Model",
    outputPath: "Jalur keluaran",
    maxWorkers: "Pekerja serentak",
    runningSeconds: "Waktu berjalan (detik)",
    costLimit: "Batas biaya yang dilaporkan (USD)",
    limitsHint:
      "Hanya batasan yang didukung oleh penyedia terpilih yang dapat diterapkan",
    projectContext: "Deskripsi & sumber proyek",
    description: "Deskripsi proyek",
    noSources: "Tidak ada sumber yang dipilih",
    addSource: "Tambahkan sumber",
    removeSource: "Hapus sumber",
    sourceTitle: "Nama sumber",
    sourcePath: "Jalur relatif proyek",
    sourceFormat: "Format",
    sourceProvider: "Penyedia konektor",
    sourceUrl: "Tautan HTTPS yang dipilih",
    sourceLocal: "Berkas lokal",
    sourceConnector: "Tautan konektor",
    saveContext: "Simpan deskripsi & sumber",
    saveTeam: "Simpan tim",
    teamName: "Nama tim",
    teamPurpose: "Tujuan tim",
    addSpecialist: "Tambahkan spesialis",
    specialists: "Spesialis",
    revisionConflict: "Rekor ini berubah. Segarkan sebelum menyimpan.",
    uncertain: "Hasilnya tidak pasti. Segarkan sebelum mencoba lagi.",
    invalid: "Tinjau nilai yang dimasukkan",
    saveFailed: "Tidak dapat menyimpan. Tinjau koneksi dan coba lagi.",
    scopeChanged: "Komputer atau proyek yang dipilih berubah",
    reviewUnavailable: "Tinjau bukti tidak tersedia",
    unknownCost: "Pelaporan biaya tidak tersedia",
    noProjectContext: "Konfigurasi proyek tidak tersedia",
    state: {
      proposed: "Diajukan",
      awaiting_approval: "Menunggu persetujuan",
      queued: "Dalam antrean",
      working: "Sedang Diproses",
      needs_input: "Membutuhkan masukan Anda",
      in_review: "Dalam ulasan",
      ready: "Siap untuk meninjau",
      complete: "Menyelesaikan",
      failed: "gagal",
      cancelled: "Dibatalkan",
      uncertain: "Tidak pasti",
      waiting_remote: "Menunggu komputer",
    },
    reviewState: {
      pending: "Tinjauan tertunda",
      working: "Meninjau",
      passed: "Tinjauan berlalu",
      needs_rework: "Perlu pengerjaan ulang",
      unavailable: "Ulasan tidak tersedia",
      stale: "Ulasan sudah ketinggalan jaman",
      failed: "Peninjauan gagal",
    },
  },
  library: {
    projectsHeading: "Proyek",
    allComputers: "Semua komputer",
    connected: "{{n}} terhubung",
    connection: {
      noticeTitle: "{{host}} perlu perhatian",
      offlineDescription:
        "Proyek di komputer ini tidak tersedia sampai tersambung kembali.",
      needsAttentionOne: "{{n}} perlu perhatian",
      needsAttentionMany: "{{n}} perlu perhatian",
      retry: "Coba lagi koneksi",
      retrying: "Mencoba lagi…",
      review: "Tinjau koneksi",
      details: "Detail koneksi",
    },
    title: "Proyek Anda",
    subtitle:
      "Lanjutkan dari bagian terakhir yang Anda tinggalkan, atau mulai sesuatu yang baru.",
    searchPlaceholder: "Temukan proyek…",
    searchPlaceholderCompact: "Temukan proyek…",
    searchClear: "Hapus pencarian",
    actions: {
      newProject: "Proyek baru",
      addProject: "Tambahkan proyek",
      addComputer: "Tambahkan komputer",
      connectHost: "Hubungkan ke host",
      justChat: "Ngobrol saja",
    },
    filters: {
      all: "Semua",
      recent: "Terbaru",
      running: "Berjalan",
    },
    states: {
      openFolderFailed: "Tidak dapat membuka folder itu.",
      noHostsTitle: "Belum ada komputer",
      noHostsDescription: "Hubungkan komputer untuk melihat proyeknya di sini.",
      browserHostTitle: "Browser Anda memerlukan host Amble.",
      browserHostDescription:
        "Hubungkan ke Amble yang berjalan di komputer untuk bekerja dengan proyek dan agen. Buka Amble di komputer itu, lalu sambungkan di sini menggunakan tautan pasangannya atau kode QR. Butuh tuan rumah? Unduh Amble di bawah.",
      noProjectsTitle: "Belum ada proyek",
      noProjectsDescription: "Tambahkan proyek atau buka folder untuk memulai.",
      noMatchTitle: "Tidak ada proyek yang cocok",
      noMatchDescription: "Coba penelusuran atau filter lain.",
      noRunningTitle: "Tidak ada yang berjalan",
      noRunningDescription:
        "Proyek muncul di sini ketika aplikasi atau agen aktif.",
      offline:
        "Beberapa komputer sedang offline. Proyek yang di-cache tetap tersedia.",
    },
    status: {
      scripts: "Skrip berjalan",
      appRunning: "Aplikasi berjalan",
      working: "Sedang Diproses",
      needsInput: "Perlu masukan",
      ready: "Siap untuk meninjau",
      failed: "gagal",
      idle: "Menganggur",
      unknown: "Tidak tersedia",
      compact: {
        ready: "Siap",
        needsInput: "Input",
        working: "Sedang Diproses",
        scripts: "Skrip",
        unknown: "Tidak tersedia",
        unknownOffline: "Luring",
      },
    },
    card: {
      openAction: "Buka",
      open: "Buka {{name}}",
      detailsAction: "Detail",
      details: "Detail untuk {{name}}",
      noWorkspaces: "Tidak ada ruang kerja",
      workspaceCountOne: "{{n}} ruang kerja",
      workspaceCountMany: "{{n}} ruang kerja",
      hostCountMany: "{{n}} komputer",
      offlineHosts: "{{n}} luring",
      mostRecent: "Percakapan terkini",
      noRecentTask: "Tidak ada percakapan baru-baru ini",
    },
    setup: {
      heading: "Mulailah sesuatu yang baru",
      addProject: {
        title: "Tambahkan proyek",
        description: "Cari, telusuri, kloning, atau buat folder proyek",
      },
      importSession: {
        title: "Impor percakapan",
        description:
          "Lanjutkan sesi agen, atau bawa konteks dari ChatGPT, Claude dan obrolan lainnya",
      },
      setupProviders: {
        title: "Hubungkan model AI",
        description: "Claude Kode, Codex dan banyak lagi",
      },
      pairDevice: {
        title: "Pasangkan perangkat",
        description: "Hubungkan ponsel Anda ke komputer ini",
      },
    },
  },
  productNavigation: {
    allProjects: "Semua proyek",
    connection: {
      checking: "Memeriksa koneksi ke {{host}}…",
      connecting: "Menghubungkan ke {{host}}…",
      reconnecting: "Menghubungkan kembali ke {{host}}…",
      failed: "Tidak dapat terhubung ke {{host}}",
      retry: "Coba Lagi",
      retryLabel: "Coba lagi koneksi ke {{host}}",
      connections: "Koneksi",
      connectionsLabel: "Pengaturan koneksi untuk {{host}}",
    },
    hostCard: {
      openSettingsLabel: "Buka pengaturan {{host}}",
      addDevice: "Tambahkan perangkat",
      chooseComputer: "Pilih komputer",
      refreshComputers: "Segarkan komputer",
      refreshError: {
        discovery:
          "Pencarian terdekat tidak tersedia. Koneksi yang disimpan telah diperiksa. (NET_DISCOVERY_BLOCKED)",
        connection:
          "Beberapa komputer tidak dapat terhubung. Periksa pengaturan koneksinya dan coba lagi.",
      },
    },
    workspaceTools: {
      back: "Kembali ke pratinjau dan alat",
      previewErrorsTitle: "Kesalahan pratinjau",
      previewErrorsSubtitle:
        "Peringatan dan kesalahan dari aplikasi yang sedang berjalan",
    },
  },
  backgroundProcesses: {
    title: "Latar belakang",
    scope: "Perintah shell asli dalam percakapan ini.",
    unavailable:
      "Status proses latar belakang tidak tersedia. Periksa koneksi, lalu segarkan.",
    unsupported: "Penyedia ini tidak mendukung kontrol proses latar belakang.",
    stopUnsupported:
      "Menghentikan proses individual tidak tersedia untuk penyedia ini.",
    refresh: "Muat ulang",
    stateRunning: "Berjalan",
    stateUnavailable: "Status tidak tersedia",
    shell: "Perintah cangkang {{number}}",
    stop: "Hentikan",
    stopping: "Henti…",
  },
  uiRecovery: {
    openProjects: "Buka Proyek",
    workspaceMissing:
      "Ruang kerja ini tidak lagi terdaftar. Mungkin telah diarsipkan, dihapus, atau tidak dimuat.",
    noMatchingAddons: "Tidak ada add-on yang cocok dengan filter ini.",
    interfaceSavesImmediately:
      "Memilih antarmuka akan langsung menyimpannya di perangkat ini.",
    saveAndContinue: "Simpan dan lanjutkan",
    accessSaveHint:
      "Simpan dan lanjutkan menerapkan perubahan pada nama komputer ini dan pengaturan akses.",
    overwriteTitle: "Timpa versi di komputer ini?",
    overwriteMessage:
      "Versi di komputer ini akan digantikan oleh draf Anda yang belum disimpan.",
    addFolderTitle: "Tambahkan proyek",
    addFolderMessage: "Tambahkan folder ini ke Proyek? {{path}}",
  },
  bots: {
    newBot: "Bot baru",
    deleteBot: "Hapus bot",
    hostBrowserUnavailable:
      "Browser di komputer ini tidak dapat dijalankan. Coba lagi, atau periksa apakah komputer sedang berjalan dan browsernya telah terinstal.",
    hostBrowserAllow: "Izinkan otomatisasi browser komputer ini",
    hostBrowserHint:
      "Spesialis ini menggunakan browser di komputernya sendiri. Mengizinkannya membuka tab browser di sana.",
  },
  "Give this bot a task": "Berikan tugas pada bot ini",
  "Choose an outcome and when to check in.": "Pilih hasil dan waktu check-in.",
  "Refreshing tasks…": "Menyegarkan tugas…",
  "{{count}} more tasks": "{{count}} tugas lainnya",
  "Active tasks": "tugas aktif",
  Scheduled: "Terjadwal",
  "Task options": "Opsi tugas",
  "Task actions: {{name}}": "Tindakan tugas: {{name}}",
  "Task details": "Detail tugas",
  "Hide task details": "Sembunyikan detail tugas",
  "Bot actions: {{name}}": "Bot tindakan: {{name}}",
  "Hide task form": "Sembunyikan formulir tugas",
  compareImplementations: {
    title: "Bandingkan implementasi",
    experimental: "Eksperimental",
    hint: "Coba tugas yang sama dengan dua agen di pohon kerja terpisah. Perbandingan yang disimpan tetap tersedia saat dinonaktifkan.",
    startEntry: "Cobalah dua cara",
    savedEntry: "Perbandingan tersimpan",
    back: "Kembali ke ruang kerja",
    readOnly:
      "Eksperimen ini tidak aktif. Perbandingan yang disimpan bersifat hanya-baca; proses tetap berada di ruang kerja mereka.",
    unavailable:
      "Untuk menggunakan perbandingan, buka proyek di komputer Anda yang tersambung.",
    loading: "Memuat perbandingan yang disimpan…",
    task: "Tugas",
    taskPlaceholder: "Jelaskan tugas yang harus dicoba oleh kedua agen",
    profile: "Pendekatan {{side}} profil",
    profilePlaceholder: "Pilih profil agen",
    noProfiles:
      "Konfigurasikan profil agen di Pengaturan > AI & agen > Perangkat lunak agen.",
    cost: "Dua proses menggunakan kira-kira dua kali penggunaan penyedia. Masing-masing berjalan di pohon kerjanya sendiri.",
    cleanBase:
      "Mulai dari cabang yang bersih dengan perubahan yang dilakukan. File yang tidak dikomit tidak disalin.",
    start: "Mulai dua kali lari",
    refresh: "Penyegaran berjalan",
    empty: "Tidak ada perbandingan tersimpan untuk ruang kerja ini.",
    approach: "Pendekatan {{side}}",
    base: "Pangkalan {{head}} · target {{branch}}",
    openRun: "Jalankan terbuka",
    changes: "Perubahan",
    stop: "Hentikan proses ini",
    use: "Gunakan yang ini",
    useTitle: "Integrasikan pendekatan {{side}}?",
    useMessage:
      "Gabungkan perubahan yang dilakukan pendekatan ini menjadi {{branch}}. Botjam proses harus dihentikan dan kedua checkout bersih. Pohon kerja lainnya disimpan.",
    cancel: "Batalkan",
    archive: "Arsipkan proses lainnya",
    archiveTitle: "Arsipkan proses lainnya?",
    archiveMessage:
      "Arsipkan agen dan ruang kerjanya. Amble dapat menghapus pohon kerja terkelola ini. Perubahan yang tidak dikomit memerlukan pemulihan di ruang kerja terlebih dahulu.",
    recovery:
      "Buka proses untuk memeriksa hasil yang tidak diketahui atau menyelesaikan konflik Git. Tidak ada tindakan yang dicoba ulang secara otomatis.",
    refreshFirst:
      "Hentikan kedua proses, tinjau Perubahan dan hasil pengujian, lalu Segarkan proses sebelum memilih.",
    historicalTests:
      "Pengujian: {{status}} · direkam {{time}} · konten saat ini tidak diverifikasi",
    noTests: "Tes: tidak tersedia. Jalankan Tes di ruang kerja proses ini.",
    needsInput: "Membutuhkan masukan Anda",
    testStatuses: {
      running: "Berjalan",
      passed: "berhasil",
      failed: "gagal",
      cancelled: "Dibatalkan",
      unknown: "Tidak diketahui",
    },
    diffLoading: "Memuat perubahan…",
    diffUnavailable:
      "Perubahan tidak tersedia. Buka tampilan Perubahan yang dijalankan ini untuk memeriksa akses dan batasan.",
    diffEmpty:
      "Tidak ada perubahan yang dilaporkan terhadap pangkalan yang direbut.",
    operationError:
      "Tindakan perbandingan tidak dapat diselesaikan ({{code}}). Periksa komputer ini dan kedua ruang kerja sebelum melanjutkan.",
    phases: {
      preparing: "Mempersiapkan pohon kerja",
      running: "Proses dimulai",
      review: "Siap membandingkan",
      integrating: "Hasil integrasi tertunda",
      integrated: "Pendekatan yang dipilih terintegrasi",
      unknown: "Hasil tidak diketahui",
    },
    statuses: {
      pending: "Alokasi tertunda",
      prepared: "Pohon kerja sudah siap",
      starting: "Memulai",
      initializing: "Inisialisasi",
      running: "Sedang Diproses",
      idle: "Dihentikan",
      error: "Jalankan kesalahan",
      closed: "Tertutup",
      unknown: "Tidak diketahui",
      archived: "Diarsipkan",
    },
  },
  verificationRuns: {
    refresh: "Segarkan sejarah",
    linkConversation: "Tautkan percakapan saat ini",
    offline:
      "Hubungkan ke komputer ini untuk meninjau proses pengujian yang disimpan.",
    denied:
      "Akses ke proses tersimpan tidak lagi tersedia untuk ruang kerja ini.",
    artifactCaptured: "Ditangkap {{time}}",
    referenceSaved: "Direferensikan {{time}}",
    title: "Tes tersimpan berjalan",
    localOnly:
      "Disimpan di perangkat ini. Hasil-hasilnya bersifat historis; konten saat ini tidak diverifikasi.",
    empty:
      "Tidak ada pengujian tersimpan yang dijalankan untuk ruang kerja ini.",
    checking: "Memeriksa akses?",
    unavailable:
      "VERIFIKASI_RUNS_UNAVAILABLE ? Proses yang disimpan tidak dapat diakses dengan koneksi ini.",
    saveFailed:
      "VERIFIKASI_RUNS_SAVE_FAILED ? Sejarah tidak dapat disimpan. Tanda terima disimpan untuk dicoba lagi.",
    latest: "Lari terbaru",
    select: "Tinjau proses ini",
    selected: "Dipilih untuk ditinjau",
    forget: "Lupakan",
    forgetTitle: "Lupakan proses simpanan ini?",
    forgetMessage:
      "Menghapus metadata tersimpan perangkat ini. Tes, percakapan, dan file disimpan.",
    cancel: "Batalkan",
    openConversation: "Percakapan terbuka",
    openArtifact: "Pratinjau artefak yang disimpan",
    refsUnavailable:
      "Referensi yang disimpan tidak tersedia atau tidak lagi diotorisasi.",
    link: "Tautkan tangkapan layar yang dipilih",
    linked: "Referensi tersimpan yang dipilih ditautkan.",
    missing:
      "Tangkapan layar yang belum terkirim atau hilang tidak dapat disimpan sebagai referensi riwayat.",
    pending: "Hasil tidak dilaporkan",
    captured: "Disimpan {{time}}",
    finished: "Selesai {{time}}",
    started: "Dimulai {{time}}",
  },
  artifactsLibrary: {
    published: "Diterbitkan",
    timeFrame: "Kerangka waktu",
    timeFrames: {
      last30: "30 hari terakhir",
      last60: "60 hari terakhir",
      last90: "90 hari terakhir",
      all: "Sepanjang waktu",
    },
    emptyTimeFrame: "Tidak ada artefak dalam rentang waktu ini",
    filters: "Filter dan ketertiban",
    title: "Artefak",
    thumbnailLoading: "Memuat gambar mini...",
    thumbnailUnavailable: "Gambar kecil tidak tersedia",
    search: "Cari berdasarkan nama, proyek, ruang kerja, atau jalur file",
    searchMore: "Temukan lebih banyak",
    moreAvailable:
      "Temukan lebih banyak lagi untuk terus mencari percakapan yang disimpan.",
    clearSearch: "Hapus pencarian artefak",
    clearFilters: "Hapus filter",
    computer: "Komputer",
    project: "Proyek",
    workspace: "Ruang kerja",
    type: "Jenis",
    sort: "Memesan",
    allComputers: "Semua komputer",
    allProjects: "Semua proyek",
    allWorkspaces: "Semua ruang kerja",
    allTypes: "Semua tipe",
    all: "Semua artefak",
    favorites: "Favorit",
    favorite: "Favorit {{name}}",
    unfavorite: "Hapus {{name}} dari favorit",
    preview: "Pratinjau {{name}}",
    conversation: "Buka percakapan untuk {{name}}",
    refresh: "Muat ulang",
    retry: "Coba lagi",
    opening: "Membuka artefak…",
    unavailable:
      "Artefak ini tidak tersedia. Periksa koneksi komputer dan akses proyek, lalu coba lagi. [ARTIFACT_UNAVAILABLE]",
    empty: "Belum ada artefak dalam percakapan tersimpan",
    noMatches: "Tidak ada artefak yang cocok dengan filter ini",
    loading: "Melihat percakapan yang disimpan…",
    incomplete:
      "Beberapa komputer tidak dapat dicari. Hubungkan kembali dan segarkan untuk mencoba lagi.",
    connect: "Hubungkan komputer dari Projects untuk menelusuri artefaknya",
    openLibrary: "Buka Proyek",
    results_one:
      "{{count}} artefak · tanggal menunjukkan referensi tersimpan terbaru",
    results_other:
      "{{count}} artefak · tanggal menunjukkan referensi tersimpan terbaru",
    resultsSoFar_one: "{{count}} artefak sejauh ini · pencarian belum selesai",
    resultsSoFar_other:
      "{{count}} artefak sejauh ini · pencarian belum selesai",
    sortOrder: {
      latest: "Terbaru dulu",
      oldest: "Yang tertua terlebih dahulu",
      name: "Nama A–Z",
    },
    archive: "Arsipkan",
    archived: "Diarsipkan",
    restore: "Memulihkan",
    delete: "Hapus",
    cancel: "Batalkan",
    deleteConfirm:
      "Hapus artefak ini dan semua versinya? Hal ini tidak dapat dibatalkan.",
    kind: {
      generated: "Dibuat oleh agen",
      working: "File yang berfungsi",
      screenshot: "Tangkapan layar",
      recording: "Rekaman",
      file: "File bersama",
    },
    subtitle: "File dari percakapan yang disimpan, dan agen item diterbitkan",
    previewPublished: "Pratinjau dipublikasikan {{name}}",
    publishedAll: "Semua diterbitkan",
    publishedType: "Diterbitkan: {{kind}}",
    publishedKind: {
      markdown: "Markdown",
      html: "HTML",
      image: "Gambar",
      diagram: "Diagram",
    },
    showArchived: "Tampilkan arsip yang diterbitkan",
    publishedLoadFailed:
      "Item yang dipublikasikan pada {{computer}} tidak dapat dimuat.",
    publishedRetry: "Coba lagi item yang diterbitkan pada {{computer}}",
    publishedUnlinked:
      "Item terbitan tersembunyi: {{count}}. Item yang diterbitkan tidak tertaut ke proyek atau ruang kerja.",
    publishedOutsideTimeFrame:
      "Item lama yang diterbitkan di luar jangka waktu ini: {{count}}. Pilih Sepanjang waktu untuk melihatnya.",
    publishedOpenFailed: "Item yang dipublikasikan ini tidak dapat dibuka.",
    publishedNoReply:
      "Komputer tidak menjawab. Periksa item ini sebelum mencoba lagi.",
  },
  spreadsheet: {
    editable: "Dapat diedit",
    unsaved: "Perubahan yang belum disimpan",
    saveChanges: "Simpan perubahan",
    cellValue: "Nilai atau rumus sel {{address}}",
    conflict:
      "File diubah di komputer. Muat ulang untuk meninjaunya sebelum menyimpan.",
    editFailed:
      "Tidak dapat menyimpan hasil edit ini. Sel yang dilindungi, digabungkan, array, atau rumus bersama mungkin memerlukan Excel. Hasil edit Anda dipertahankan.",
    editNote:
      "Edit nilai atau rumus sel. Excel menghitung ulang rumus saat dibuka. Awali teks dengan apostrof untuk menjadikannya sebagai teks.",
    viewOnly: "Hanya baca",
    zoom: "Perbesar",
    download: "Unduh",
    downloadFile: "Unduh {{filename}}",
    saveFailed:
      "Tidak dapat menyimpan spreadsheet ini. Coba Unduh lagi. (SPREADSHEET_SAVE_FAILED)",
    shareOpened: "Simpan atau bagikan lembar yang dibuka.",
    open: "Buka spreadsheet",
    readOnly: "Read-only · Rumus menunjukkan hasil yang disimpan",
    rows: "Baris {{start}}–{{end}} dari {{count}}",
    previous: "Baris sebelumnya",
    next: "Baris berikutnya",
    limited:
      "Pratinjau terbatas pada 10.000 baris pertama dan 200 kolom pertama. Buka di aplikasi spreadsheet untuk melihat sisanya.",
    selectCell: "Pilih sel untuk membaca nilai dan rumus lengkapnya.",
    empty: "Lembar kerja ini kosong.",
    failed:
      "Tidak dapat membaca spreadsheet ini. Mungkin rusak atau dilindungi kata sandi. Buka di aplikasi spreadsheet.",
    tooLarge:
      "Spreadsheet ini melebihi batas pratinjau. Pilih file berukuran kurang dari 8 MB atau buka di aplikasi spreadsheet.",
    unavailable:
      "Tuan rumah tidak mengembalikan byte spreadsheet. Coba Unduh dari menu File.",
    unsupported:
      "Pilih file Excel (.xlsx, .xls, .xlsm), OpenDocument (.ods), CSV, atau TSV.",
  },
  reviewPacket: {
    checksUnavailable: "Pemeriksaan pratinjau tidak dapat diambil.",
    filesUnavailable: "File yang diubah tidak dapat diambil.",
    omittedChecks: "{{count}} pemeriksaan dihilangkan oleh batas paket.",
    omittedFiles: "{{count}} file dihilangkan oleh batas paket.",
    imageLimit: "Hingga 8 gambar PNG/JPEG · masing-masing 8 MB · total 24 MB.",
    listLimit: "Menampilkan hingga 40 tangkapan.",
    imageName: "{{name}} ({{number}})",
    viewImage: "Lihat {{name}}",
    previewUnavailable:
      "Pratinjau tangkapan layar tidak tersedia. Pilih tangkapan PNG atau JPEG terbaru.",
    title: "Tinjau hasil",
    reviewResult: "Tinjau hasil",
    changes: "Perubahan",
    scope: "{{project}} pada {{computer}}",
    explanation:
      "Ambil pemeriksaan pratinjau dan ringkasan file yang diubah, lalu pilih tangkapan layar untuk arsip ulasan.",
    prepare: "Tangkap hasilnya",
    captureHint:
      "Mengumpulkan ringkasan file yang diubah, pemeriksaan pratinjau HTTP dan pengamatan konsol yang tersedia untuk ditinjau atau diekspor. Jalankan pengujian proyek secara terpisah.",
    refresh: "Tangkap lagi",
    checking: "Menangkap hasil…",
    checkLimit:
      "Pemeriksaan pratinjau memverifikasi HTTP tanggapan. Tes proyek dan kesalahan sisi browser tidak dicentang.",
    noChecks: "Tidak ada pemeriksaan pratinjau terdaftar yang dikembalikan.",
    noFiles: "Tidak ada file yang diubah yang dikembalikan.",
    unavailable: "Hubungkan ruang kerja ini untuk mengambil hasil ulasan.",
    captured: "Ditangkap {{time}}",
    screenshots: "Tangkapan layar dan anotasi",
    noScreenshots:
      "Lampirkan tangkapan layar ke percakapan atau beri anotasi pada pratinjau agar tersedia di sini.",
    select: "Sertakan {{name}}",
    selected: "Termasuk",
    include: "Termasuk",
    notes: "Tinjau catatan",
    notesPlaceholder: "Apa yang harus dicoba atau diperhatikan oleh pengulas?",
    export: "Export ZIP",
    exporting: "Mempersiapkan arsip…",
    exported: "Arsip ulasan telah disiapkan.",
    failed:
      "Arsip ulasan tidak dapat disiapkan. Coba lagi dengan lebih sedikit tangkapan layar.",
    share: "Bagikan aplikasi",
    shareHint:
      "Berbagi menggunakan akses aplikasi dan kontrol undangan yang ada.",
    files: "File yang diubah (tidak terikat)",
    checks: "Pemeriksaan pratinjau",
    partial:
      "Beberapa hasil tidak tersedia. Statusnya akan tetap terlihat di arsip.",
    close: "Tutup",
  },
  linkActions: {
    openInApp: "Buka di Amble",
    openInDefaultBrowser: "Buka di browser bawaan",
    openLink: "Buka tautan",
    copyLink: "Salin Tautan",
  },
};
