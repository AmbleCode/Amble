// `workspace.fileExplorer` strings for selecting several files and searching file contents.
export const fileSearchResources = {
  ar: {
    selection: {
      select: "تحديد الملفات",
      open: "فتح المحدد ({{count}})",
      cancel: "إلغاء",
      hint: "حدد الملفات لفتحها معًا.",
    },
    search: {
      modes: {
        files: "الملفات",
        text: "بحث في النص",
      },
      placeholders: {
        all: "بحث",
        files: "ابحث عن ملف…",
        text: "ابحث عن نص في الملفات…",
      },
      accessibility: {
        searchAll: "البحث في أسماء الملفات والمحتوى المحفوظ",
        matchCase: "مطابقة حالة الأحرف",
        matchWholeWord: "مطابقة الكلمة كاملة",
        regex: "استخدام تعبير نمطي",
        searchFilenames: "البحث في أسماء الملفات",
        searchText: "البحث في نص الملفات",
        clearQuery: "مسح البحث",
        clearScope: "مسح نطاق البحث",
      },
      scope: {
        label: "حصر البحث في ملف أو مجلد",
        wholeWorkspace: "مساحة العمل بالكامل",
        chip: "النطاق: {{path}}",
      },
      states: {
        namesUnavailable:
          "البحث عن أسماء الملفات غير متاح. اكتمل البحث في المحتوى.",
        contentsUnavailable:
          "البحث في المحتوى غير متاح. اكتمل البحث عن أسماء الملفات.",
        searching: "جارٍ البحث...",
        empty: "لا نتائج",
        hostUpdate: "حدّث المضيف للبحث في الملفات",
        error: "البحث غير متاح. أعد التحميل وحاول مرة أخرى.",
      },
      status: {
        results: "{{count}} نتيجة",
        truncated: "تم بلوغ الحد؛ ضيّق نطاق بحثك",
        skipped: "تم تخطي {{count}} عنصرًا عبر عمليات البحث",
      },
    },
  },
  en: {
    selection: {
      select: "Select files",
      open: "Open selected ({{count}})",
      cancel: "Cancel",
      hint: "Select files to open together.",
    },
    search: {
      modes: {
        files: "Files",
        text: "Search text",
      },
      placeholders: {
        all: "Search",
        files: "Find a file…",
        text: "Find text in files…",
      },
      accessibility: {
        searchAll: "Search filenames and saved contents",
        matchCase: "Match case",
        matchWholeWord: "Match whole word",
        regex: "Use regular expression",
        searchFilenames: "Search filenames",
        searchText: "Search text in files",
        clearQuery: "Clear search",
        clearScope: "Clear search scope",
      },
      scope: {
        label: "Scope search to a file or folder",
        wholeWorkspace: "Whole workspace",
        chip: "Scope: {{path}}",
      },
      states: {
        namesUnavailable:
          "Filename search is unavailable. Content search completed.",
        contentsUnavailable:
          "Content search is unavailable. Filename search completed.",
        searching: "Searching...",
        empty: "No results",
        hostUpdate: "Update the host to search files",
        error: "Search unavailable. Refresh and try again.",
      },
      status: {
        results: "{{count}} results",
        truncated: "limit reached; narrow your search",
        skipped: "{{count}} entries skipped across searches",
      },
    },
  },
  es: {
    selection: {
      select: "Seleccionar archivos",
      open: "Abrir selección ({{count}})",
      cancel: "Cancelar",
      hint: "Selecciona los archivos que quieras abrir juntos.",
    },
    search: {
      modes: {
        files: "Archivos",
        text: "Buscar texto",
      },
      placeholders: {
        all: "Buscar",
        files: "Busca un archivo…",
        text: "Busca texto en archivos…",
      },
      accessibility: {
        searchAll: "Buscar nombres de archivo y contenido guardado",
        matchCase: "Distinguir mayúsculas",
        matchWholeWord: "Coincidir palabra completa",
        regex: "Usar expresión regular",
        searchFilenames: "Buscar nombres de archivo",
        searchText: "Buscar texto en archivos",
        clearQuery: "Limpiar búsqueda",
        clearScope: "Limpiar ámbito de búsqueda",
      },
      scope: {
        label: "Limitar la búsqueda a un archivo o carpeta",
        wholeWorkspace: "Espacio de trabajo completo",
        chip: "Ámbito: {{path}}",
      },
      states: {
        namesUnavailable:
          "La búsqueda de nombres no está disponible. La búsqueda de contenido finalizó.",
        contentsUnavailable:
          "La búsqueda de contenido no está disponible. La búsqueda de nombres finalizó.",
        searching: "Buscando...",
        empty: "Sin resultados",
        hostUpdate: "Actualiza el host para buscar archivos",
        error: "Búsqueda no disponible. Actualiza e inténtalo de nuevo.",
      },
      status: {
        results: "{{count}} resultados",
        truncated: "límite alcanzado; acota tu búsqueda",
        skipped: "{{count}} entradas omitidas en las búsquedas",
      },
    },
  },
  fr: {
    selection: {
      select: "Sélectionner des fichiers",
      open: "Ouvrir la sélection ({{count}})",
      cancel: "Annuler",
      hint: "Sélectionnez les fichiers à ouvrir ensemble.",
    },
    search: {
      modes: {
        files: "Fichiers",
        text: "Rechercher du texte",
      },
      placeholders: {
        all: "Rechercher",
        files: "Rechercher un fichier…",
        text: "Rechercher du texte dans les fichiers…",
      },
      accessibility: {
        searchAll: "Rechercher les noms de fichiers et le contenu enregistré",
        matchCase: "Respecter la casse",
        matchWholeWord: "Mot entier",
        regex: "Utiliser une expression régulière",
        searchFilenames: "Rechercher des noms de fichiers",
        searchText: "Rechercher du texte dans les fichiers",
        clearQuery: "Effacer la recherche",
        clearScope: "Effacer la portée de recherche",
      },
      scope: {
        label: "Limiter la recherche à un fichier ou un dossier",
        wholeWorkspace: "Espace de travail entier",
        chip: "Portée : {{path}}",
      },
      states: {
        namesUnavailable:
          "La recherche de noms est indisponible. La recherche de contenu est terminée.",
        contentsUnavailable:
          "La recherche de contenu est indisponible. La recherche de noms est terminée.",
        searching: "Recherche...",
        empty: "Aucun résultat",
        hostUpdate: "Mettez à jour l'hôte pour rechercher des fichiers",
        error: "Recherche indisponible. Actualisez et réessayez.",
      },
      status: {
        results: "{{count}} résultats",
        truncated: "limite atteinte ; affinez votre recherche",
        skipped: "{{count}} éléments ignorés pendant les recherches",
      },
    },
  },
  ja: {
    selection: {
      select: "ファイルを選択",
      open: "選択したファイルを開く ({{count}})",
      cancel: "キャンセル",
      hint: "まとめて開くファイルを選択してください。",
    },
    search: {
      modes: {
        files: "ファイル",
        text: "テキストを検索",
      },
      placeholders: {
        all: "検索",
        files: "ファイルを検索…",
        text: "ファイル内のテキストを検索…",
      },
      accessibility: {
        searchAll: "ファイル名と保存済みの内容を検索",
        matchCase: "大文字と小文字を区別",
        matchWholeWord: "単語単位で一致",
        regex: "正規表現を使用",
        searchFilenames: "ファイル名を検索",
        searchText: "ファイル内のテキストを検索",
        clearQuery: "検索をクリア",
        clearScope: "検索範囲をクリア",
      },
      scope: {
        label: "ファイルまたはフォルダーに検索範囲を限定",
        wholeWorkspace: "ワークスペース全体",
        chip: "範囲: {{path}}",
      },
      states: {
        namesUnavailable:
          "ファイル名を検索できません。内容の検索は完了しました。",
        contentsUnavailable:
          "内容を検索できません。ファイル名の検索は完了しました。",
        searching: "検索中...",
        empty: "結果なし",
        hostUpdate: "ファイルを検索するにはホストを更新してください",
        error: "検索を利用できません。更新して再試行してください。",
      },
      status: {
        results: "{{count}} 件の結果",
        truncated: "上限に達しました。検索を絞り込んでください",
        skipped: "検索で{{count}}件をスキップ",
      },
    },
  },
  ko: {
    selection: {
      select: "파일 선택",
      open: "선택 항목 열기 ({{count}})",
      cancel: "취소",
      hint: "함께 열 파일을 선택하세요.",
    },
    search: {
      modes: {
        files: "파일",
        text: "텍스트 검색",
      },
      placeholders: {
        all: "검색",
        files: "파일 찾기…",
        text: "파일에서 텍스트 찾기…",
      },
      accessibility: {
        searchAll: "파일 이름 및 저장된 내용 검색",
        matchCase: "대소문자 구분",
        matchWholeWord: "단어 단위 일치",
        regex: "정규식 사용",
        searchFilenames: "파일 이름 검색",
        searchText: "파일 텍스트 검색",
        clearQuery: "검색 지우기",
        clearScope: "검색 범위 지우기",
      },
      scope: {
        label: "파일 또는 폴더로 검색 범위 지정",
        wholeWorkspace: "전체 워크스페이스",
        chip: "범위: {{path}}",
      },
      states: {
        namesUnavailable:
          "파일 이름 검색을 사용할 수 없습니다. 내용 검색은 완료되었습니다.",
        contentsUnavailable:
          "내용 검색을 사용할 수 없습니다. 파일 이름 검색은 완료되었습니다.",
        searching: "검색 중...",
        empty: "결과 없음",
        hostUpdate: "파일을 검색하려면 호스트를 업데이트하세요",
        error: "검색을 사용할 수 없습니다. 새로 고친 후 다시 시도하세요.",
      },
      status: {
        results: "결과 {{count}}개",
        truncated: "한도 도달; 검색 범위를 좁히세요",
        skipped: "검색에서 {{count}}개 항목 건너뜀",
      },
    },
  },
  "pt-BR": {
    selection: {
      select: "Selecionar arquivos",
      open: "Abrir selecionados ({{count}})",
      cancel: "Cancelar",
      hint: "Selecione os arquivos para abrir juntos.",
    },
    search: {
      modes: {
        files: "Arquivos",
        text: "Pesquisar texto",
      },
      placeholders: {
        all: "Pesquisar",
        files: "Encontre um arquivo…",
        text: "Encontre texto nos arquivos…",
      },
      accessibility: {
        searchAll: "Pesquisar nomes de arquivos e conteúdo salvo",
        matchCase: "Diferenciar maiúsculas",
        matchWholeWord: "Palavra inteira",
        regex: "Usar expressão regular",
        searchFilenames: "Pesquisar nomes de arquivos",
        searchText: "Pesquisar texto nos arquivos",
        clearQuery: "Limpar pesquisa",
        clearScope: "Limpar escopo da pesquisa",
      },
      scope: {
        label: "Limitar a pesquisa a um arquivo ou pasta",
        wholeWorkspace: "Espaço de trabalho inteiro",
        chip: "Escopo: {{path}}",
      },
      states: {
        namesUnavailable:
          "A pesquisa de nomes está indisponível. A pesquisa de conteúdo foi concluída.",
        contentsUnavailable:
          "A pesquisa de conteúdo está indisponível. A pesquisa de nomes foi concluída.",
        searching: "Pesquisando...",
        empty: "Nenhum resultado",
        hostUpdate: "Atualize o host para pesquisar arquivos",
        error: "Pesquisa indisponível. Atualize e tente novamente.",
      },
      status: {
        results: "{{count}} resultados",
        truncated: "limite atingido; refine sua pesquisa",
        skipped: "{{count}} entradas ignoradas nas pesquisas",
      },
    },
  },
  ru: {
    selection: {
      select: "Выбрать файлы",
      open: "Открыть выбранные ({{count}})",
      cancel: "Отмена",
      hint: "Выберите файлы, которые хотите открыть вместе.",
    },
    search: {
      modes: {
        files: "Файлы",
        text: "Поиск текста",
      },
      placeholders: {
        all: "Поиск",
        files: "Найти файл…",
        text: "Найти текст в файлах…",
      },
      accessibility: {
        searchAll: "Поиск по именам файлов и сохранённому содержимому",
        matchCase: "Учитывать регистр",
        matchWholeWord: "Слово целиком",
        regex: "Использовать регулярное выражение",
        searchFilenames: "Поиск имён файлов",
        searchText: "Поиск текста в файлах",
        clearQuery: "Очистить поиск",
        clearScope: "Очистить область поиска",
      },
      scope: {
        label: "Ограничить поиск файлом или папкой",
        wholeWorkspace: "Всё рабочее пространство",
        chip: "Область: {{path}}",
      },
      states: {
        namesUnavailable:
          "Поиск по именам недоступен. Поиск по содержимому завершён.",
        contentsUnavailable:
          "Поиск по содержимому недоступен. Поиск по именам завершён.",
        searching: "Поиск...",
        empty: "Нет результатов",
        hostUpdate: "Обновите хост, чтобы искать файлы",
        error: "Поиск недоступен. Обновите и повторите попытку.",
      },
      status: {
        results: "{{count}} результатов",
        truncated: "достигнут предел; сузьте поиск",
        skipped: "Пропущено элементов при поиске: {{count}}",
      },
    },
  },
  uk: {
    selection: {
      select: "Вибрати файли",
      open: "Відкрити вибрані ({{count}})",
      cancel: "Скасувати",
      hint: "Виберіть файли, які потрібно відкрити разом.",
    },
    search: {
      modes: {
        files: "Файли",
        text: "Пошук тексту",
      },
      placeholders: {
        all: "Пошук",
        files: "Знайти файл…",
        text: "Знайти текст у файлах…",
      },
      accessibility: {
        searchAll: "Пошук у назвах файлів і збереженому вмісті",
        matchCase: "Враховувати регістр",
        matchWholeWord: "Шукати ціле слово",
        regex: "Використовувати регулярний вираз",
        searchFilenames: "Пошук назв файлів",
        searchText: "Пошук тексту у файлах",
        clearQuery: "Очистити пошук",
        clearScope: "Очистити область пошуку",
      },
      scope: {
        label: "Обмежити пошук файлом або текою",
        wholeWorkspace: "Увесь робочий простір",
        chip: "Область: {{path}}",
      },
      states: {
        namesUnavailable:
          "Пошук назв файлів недоступний. Пошук у вмісті завершено.",
        contentsUnavailable:
          "Пошук у вмісті недоступний. Пошук назв файлів завершено.",
        searching: "Пошук...",
        empty: "Результатів немає",
        hostUpdate: "Оновіть хост, щоб шукати файли",
        error: "Пошук недоступний. Оновіть і спробуйте ще раз.",
      },
      status: {
        results: "Результатів: {{count}}",
        truncated: "досягнуто ліміту; уточніть пошук",
        skipped: "Пропущено записів у пошуках: {{count}}",
      },
    },
  },
  "zh-CN": {
    selection: {
      select: "选择文件",
      open: "打开所选文件 ({{count}})",
      cancel: "取消",
      hint: "选择要一起打开的文件。",
    },
    search: {
      modes: {
        files: "文件",
        text: "搜索文本",
      },
      placeholders: {
        all: "搜索",
        files: "查找文件…",
        text: "在文件中查找文本…",
      },
      accessibility: {
        searchAll: "搜索文件名和已保存的内容",
        matchCase: "区分大小写",
        matchWholeWord: "全字匹配",
        regex: "使用正则表达式",
        searchFilenames: "搜索文件名",
        searchText: "在文件中搜索文本",
        clearQuery: "清除搜索",
        clearScope: "清除搜索范围",
      },
      scope: {
        label: "将搜索范围限定为文件或文件夹",
        wholeWorkspace: "整个工作区",
        chip: "范围：{{path}}",
      },
      states: {
        namesUnavailable: "文件名搜索不可用。内容搜索已完成。",
        contentsUnavailable: "内容搜索不可用。文件名搜索已完成。",
        searching: "正在搜索...",
        empty: "无结果",
        hostUpdate: "更新主机以搜索文件",
        error: "搜索不可用。刷新后重试。",
      },
      status: {
        results: "{{count}} 个结果",
        truncated: "已达上限；请缩小搜索范围",
        skipped: "搜索中跳过了 {{count}} 个条目",
      },
    },
  },
  de: {
    selection: {
      select: "Wählen Sie Dateien aus",
      open: "Ausgewählte öffnen ({{count}})",
      cancel: "Abbrechen",
      hint: "Wählen Sie Dateien aus, die Sie gemeinsam öffnen möchten.",
    },
    search: {
      modes: {
        files: "Dateien",
        text: "Suchtext",
      },
      placeholders: {
        all: "Suchen",
        files: "Eine Datei finden…",
        text: "Text in Dateien suchen…",
      },
      accessibility: {
        searchAll: "Durchsuchen Sie Dateinamen und gespeicherte Inhalte",
        matchCase: "Streichholzetui",
        matchWholeWord: "Ganzes Wort zuordnen",
        regex: "Verwenden Sie reguläre Ausdrücke",
        searchFilenames: "Dateinamen suchen",
        searchText: "Suchen Sie nach Text in Dateien",
        clearQuery: "Suche löschen",
        clearScope: "Suchbereich löschen",
      },
      scope: {
        label: "Bereichssuche auf eine Datei oder einen Ordner",
        wholeWorkspace: "Ganzer Arbeitsbereich",
        chip: "Geltungsbereich: {{path}}",
      },
      states: {
        namesUnavailable:
          "Die Suche nach Dateinamen ist nicht verfügbar. Inhaltssuche abgeschlossen.",
        contentsUnavailable:
          "Die Inhaltssuche ist nicht verfügbar. Suche nach Dateinamen abgeschlossen.",
        searching: "Suche...",
        empty: "Keine Ergebnisse",
        hostUpdate: "Aktualisieren Sie den Host, um Dateien zu durchsuchen",
        error:
          "Suche nicht verfügbar. Aktualisieren Sie und versuchen Sie es erneut.",
      },
      status: {
        results: "{{count}} Ergebnisse",
        truncated: "Grenze erreicht; Grenzen Sie Ihre Suche ein",
        skipped: "{{count}} Einträge wurden bei Suchanfragen übersprungen",
      },
    },
  },
  id: {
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
  },
  it: {
    selection: {
      select: "Seleziona i file",
      open: "Apri selezionato ({{count}})",
      cancel: "Annulla",
      hint: "Seleziona i file da aprire insieme.",
    },
    search: {
      modes: {
        files: "File",
        text: "Cerca testo",
      },
      placeholders: {
        all: "Cerca",
        files: "Trova un file...",
        text: "Trova testo nei file...",
      },
      accessibility: {
        searchAll: "Cerca nomi di file e contenuti salvati",
        matchCase: "Caso di corrispondenza",
        matchWholeWord: "Abbina la parola intera",
        regex: "Utilizza l'espressione regolare",
        searchFilenames: "Cerca nomi di file",
        searchText: "Cerca testo nei file",
        clearQuery: "Cancella ricerca",
        clearScope: "Cancella ambito di ricerca",
      },
      scope: {
        label: "Ricerca nell'ambito di un file o di una cartella",
        wholeWorkspace: "Intero spazio di lavoro",
        chip: "Ambito: {{path}}",
      },
      states: {
        namesUnavailable:
          "La ricerca del nome file non è disponibile. Ricerca contenuto completata.",
        contentsUnavailable:
          "La ricerca del contenuto non è disponibile. Ricerca nome file completata.",
        searching: "Ricerca...",
        empty: "Nessun risultato",
        hostUpdate: "Aggiorna l'host per cercare i file",
        error: "Ricerca non disponibile. Aggiorna e riprova.",
      },
      status: {
        results: "{{count}} risultati",
        truncated: "limite raggiunto; restringi la ricerca",
        skipped: "{{count}} voci saltate nelle ricerche",
      },
    },
  },
  pl: {
    selection: {
      select: "Wybierz pliki",
      open: "Otwórz wybrane ({{count}})",
      cancel: "Anuluj",
      hint: "Wybierz pliki, które chcesz otworzyć razem.",
    },
    search: {
      modes: {
        files: "Pliki",
        text: "Wyszukaj tekst",
      },
      placeholders: {
        all: "Szukaj",
        files: "Znajdź plik…",
        text: "Znajdź tekst w plikach…",
      },
      accessibility: {
        searchAll: "Wyszukaj nazwy plików i zapisaną zawartość",
        matchCase: "Sprawa dopasowania",
        matchWholeWord: "Dopasuj całe słowo",
        regex: "Użyj wyrażenia regularnego",
        searchFilenames: "Wyszukaj nazwy plików",
        searchText: "Wyszukaj tekst w plikach",
        clearQuery: "Wyczyść wyszukiwanie",
        clearScope: "Wyczyść zakres wyszukiwania",
      },
      scope: {
        label: "Wyszukiwanie zakresu do pliku lub folderu",
        wholeWorkspace: "Cały obszar roboczy",
        chip: "Zakres: {{path}}",
      },
      states: {
        namesUnavailable:
          "Wyszukiwanie według nazw plików jest niedostępne. Wyszukiwanie treści zakończone.",
        contentsUnavailable:
          "Wyszukiwanie treści jest niedostępne. Wyszukiwanie według nazwy pliku zostało zakończone.",
        searching: "Badawczy...",
        empty: "Brak wyników",
        hostUpdate: "Zaktualizuj hosta, aby wyszukiwał pliki",
        error: "Wyszukiwanie niedostępne. Odśwież i spróbuj ponownie.",
      },
      status: {
        results: "{{count}} wyników",
        truncated: "osiągnięty limit; zawęź wyszukiwanie",
        skipped: "{{count}} wpisy pominięte podczas wyszukiwania",
      },
    },
  },
  tr: {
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
  },
  "zh-TW": {
    selection: {
      select: "選擇文件",
      open: "開啟所選內容 ({{count}})",
      cancel: "取消",
      hint: "選擇要一起開啟的文件。",
    },
    search: {
      modes: {
        files: "檔案",
        text: "搜尋文字",
      },
      placeholders: {
        all: "搜尋",
        files: "查找文件...",
        text: "在文件中尋找文字...",
      },
      accessibility: {
        searchAll: "搜尋檔案名稱和儲存的內容",
        matchCase: "火柴盒",
        matchWholeWord: "匹配整個單字",
        regex: "使用正規表示式",
        searchFilenames: "搜尋檔案名稱",
        searchText: "搜尋文件中的文字",
        clearQuery: "清除搜尋",
        clearScope: "明確搜尋範圍",
      },
      scope: {
        label: "將搜尋範圍限制為文件或資料夾",
        wholeWorkspace: "整個工作空間",
        chip: "範圍：{{path}}",
      },
      states: {
        namesUnavailable: "檔案名稱搜尋不可用。內容搜尋完成。",
        contentsUnavailable: "內容搜尋不可用。文件名搜尋完成。",
        searching: "正在尋找...",
        empty: "無結果",
        hostUpdate: "更新主機以搜尋文件",
        error: "搜尋不可用。刷新並重試。",
      },
      status: {
        results: "{{count}} 結果",
        truncated: "達到限制；縮小搜尋範圍",
        skipped: "{{count}} 條目在搜尋中跳過",
      },
    },
  },
};
