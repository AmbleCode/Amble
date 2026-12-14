import type { SupportedLocale } from "../locales";

/**
 * Phone workspace chrome (actions sheet, bottom bar, composer, Changes/diff/GitHub panels and the
 * account-list sync setting) for locales whose main resource files still fall back to English.
 * Composed beside each locale's existing resources; AI-generated translations.
 */
export const workspaceChromeResources = {
  ar: {
    composer: {
      fileFreshness: {
        capture: "التقاط الملف",
        check: "التحقق من التغييرات",
        checkAgain: "تحقق مرة أخرى",
        retry: "حاول مرة أخرى",
        review: "مراجعة التغييرات",
        hideReview: "إخفاء التغييرات",
        refresh: "إرفاق أحدث نسخة",
        captured: "المرفق الملتقط",
        latest: "آخر ملف تم فحصه",
        disabled: "اتصل بالكمبيوتر وأنهِ الإرسال الحالي للتحقق من الملفات.",
        badge: {
          reference: "المسار فقط",
          captured: "تم التقاط النص {{time}}",
          checking: "جارٍ التحقق…",
          capturing: "جارٍ الالتقاط…",
          current: "دون تغيير عند آخر فحص",
          changed: "تغيّر منذ الالتقاط",
          scopeChanged: "من مساحة عمل أخرى",
          unsupported: "لا يمكن التقاط النص",
          unavailable: "تعذّرت قراءة الملف",
        },
        hint: {
          keepsCapture: "يظل النص الذي تم التقاطه {{time}} مرفقًا.",
          pathOnly: "يتم إرسال مسار الملف فقط.",
          changed:
            "ترسل الرسالة النص الذي تم التقاطه {{time}} إلى أن ترفق أحدث نسخة.",
          scopeChanged:
            "تم الالتقاط على كمبيوتر أو مساحة عمل أخرى. أزله وأرفق الملف من مساحة العمل هذه.",
          unsupported:
            "يدعم الالتقاط ملفات UTF-8 النصية حتى 256 KiB في مساحة العمل هذه.",
          unavailable: "تحقق من الاتصال ومن صلاحية وصولك إلى هذا المشروع.",
        },
        view: {
          changes: "التغييرات",
          captured: "الملتقط",
          latest: "الأحدث",
        },
        comparison: {
          checkAgainLabel: "تحقق من الملف مرة أخرى دون تغيير المرفق",
          tooLarge: "كبير جدًا للمقارنة سطرًا بسطر. تُعرض كل نسخة كاملة.",
          lineEndings: "تغيّرت نهايات الأسطر فقط. قارن النسختين بدقة.",
          statsLabel: "الأسطر المضافة: {{added}}، الأسطر المحذوفة: {{removed}}",
          refreshHint:
            "يعيد قراءة الملف ويستبدل النص الملتقط. تبقى رسالتك والملف كما هما.",
        },
      },
      guided: {
        title: "ماذا تريد أن تغيّر؟",
        screenshotHint: "أضف لقطة شاشة لتوضيح ما تقصده.",
        starters: {
          feature: "إضافة ميزة",
          look: "تغيير المظهر",
          fix: "إصلاح مشكلة",
        },
        starterDrafts: {
          feature: "أودّ إضافة ميزة ",
          look: "أودّ تغيير مظهر التطبيق. ",
          fix: "هناك شيء لا يعمل. هذا ما حدث: ",
        },
        task: {
          agent: "تغيير التطبيق",
          plan: "تخطيط",
          ask: "اطرح سؤالًا",
          more: "مزيد من خيارات المهمة",
          title: "مساعدة في هذه المهمة",
          agentHint: "إجراء تغييرات على هذا التطبيق.",
          askHint: "اطلب شرحًا؛ تظل الأذونات الحالية سارية.",
        },
        progress: {
          needsInput: "يحتاج إلى مدخلاتك",
          needsInputHint: "راجع السؤال أو طلب الإذن في هذه المحادثة.",
          starting: "جارٍ بدء طلبك",
          working: "جارٍ العمل على طلبك",
          stopping: "جارٍ إيقاف هذا الطلب",
          failed: "فشل الطلب",
          failedHint: "تحقق من الخطأ في هذه المحادثة، ثم اختر كيف تتابع.",
        },
      },
      placeholders: {
        desktop:
          "راسل الوكيل، أو أشر إلى @files، أو استخدم /commands و /skills",
        mobile: "رسالة، @files، /commands",
        fallback: "رسالة...",
        terminal: "موجّه الأوامر",
      },
      input: {
        terminalAccessibilityLabel: "موجّه الطرفية",
      },
      attachments: {
        recentPrompts: "الطلبات الأخيرة",
        addImage: "أضف صورة",
        addMedia: "إضافة صور أو مقاطع فيديو",
        pasteImage: "لصق صورة",
        addFile: "رفع ملف",
        addIssueOrPr: "أضف مشكلة أو PR",
        addIssueOrPr_mr: "أضف مشكلة أو MR",
        dropImagesHere: "إسقاط الصور هنا",
        dropFilesHere: "أفلت الملفات هنا",
        editQueuedMessage: "تحرير الرسالة في قائمة الانتظار",
        sendQueuedMessageNow: "إرسال رسالة في قائمة الانتظار الآن",
        openImage: "فتح مرفق الصورة",
        removeImage: "إزالة مرفق الصورة",
        removeFile: "إزالة مرفق الملف",
        openGithub: "افتح {{kind}} {{number}}",
        removeGithub: "إزالة {{kind}} {{number}}",
        element: "عنصر",
        openBrowserElement: "افتح مرفق عنصر المتصفح",
        removeBrowserElement: "إزالة مرفق عنصر المتصفح",
        openReview: "فتح مرفق المراجعة",
        removeReview: "إزالة مرفق المراجعة",
      },
      errors: {
        uploadFailed: "فشل رفع الملف",
        fileTooLarge: "{{fileName}} كبير جدًا (الحد الأقصى {{size}})",
      },
    },
    workspace: {
      fileExplorer: {
        gitStatus: {
          statuses: {
            modified: "معدَّل",
            added: "مضاف",
            deleted: "محذوف",
            untracked: "غير متتبَّع",
            conflicted: "متعارض",
            renamed: "أُعيدت تسميته",
          },
          directory: "{{count}} ملف متغير؛ يتضمن {{status}}",
          directory_one: "ملف متغير واحد؛ يتضمن {{status}}",
          directory_other: "{{count}} ملف متغير؛ يتضمن {{status}}",
          staleDescription: "{{status}}؛ آخر حالة Git معروفة",
          clean: "لا توجد تغييرات في Git",
          changed: "{{count}} ملف متغير",
          changed_one: "ملف متغير واحد",
          changed_other: "{{count}} ملف متغير",
          states: {
            loading: "جارٍ تحميل حالة Git…",
            limited: "بعض تغييرات Git غير متاحة. حدّث أو اعرض التغييرات.",
            unsupported: "حالة Git غير متاحة على هذا الكمبيوتر",
            offline: "حالة Git غير متاحة أثناء عدم اتصال هذا الكمبيوتر",
            stale: "تُعرض آخر حالة Git معروفة. حدّث عند الاتصال.",
            unavailable: "حالة Git غير متاحة. حدّث للمحاولة مرة أخرى.",
            "not-git": "ليس مستودع Git",
          },
          directory_zero: "{{count}} ملف متغير؛ يتضمن {{status}}",
          directory_two: "ملفان متغيران؛ يتضمن {{status}}",
          directory_few: "{{count}} ملفات متغيرة؛ يتضمن {{status}}",
          directory_many: "{{count}} ملفًا متغيرًا؛ يتضمن {{status}}",
          changed_zero: "{{count}} ملف متغير",
          changed_two: "ملفان متغيران",
          changed_few: "{{count}} ملفات متغيرة",
          changed_many: "{{count}} ملفًا متغيرًا",
        },
        import: {
          drop: "أفلت الملفات في {{directory}}",
          progress: "جارٍ استيراد {{name}}...",
          complete: "تم استيراد {{count}} ملف. أخفق: {{failed}}.",
          foldersUnsupported:
            "أفلت الملفات فرديًا. استيراد المجلدات غير مدعوم (FILE_IMPORT_DIRECTORY_UNSUPPORTED).",
          tooLarge:
            "{{name}} يتجاوز حد الاستيراد البالغ 8 MiB (FILE_IMPORT_TOO_LARGE). اختر ملفًا أصغر.",
          replaceTitle: "استبدال الملف؟",
          replaceMessage: "هل تريد استبدال {{path}} بالملف الذي أفلتّه؟",
          replace: "استبدال",
          failed: "تعذّر استيراد {{name}} ({{code}}).",
          refreshFailed:
            "تم استيراد الملفات، لكن تعذّر تحديث القائمة. استخدم تحديث (FILE_IMPORT_REFRESH_FAILED).",
        },
      },
      tabs: {
        fallback: {
          newAgent: "وكيل جديد",
          setup: "يثبت",
          workspaceSetup: "إعداد Workspace",
          terminal: "الطرفية",
          browser: "المتصفح",
          preview: "معاينة",
          remoteDesktop: "سطح المكتب عن بُعد",
          tasks: "المهام",
          localApps: "التطبيقات على هذا الكمبيوتر",
          agent: "الوكيل",
          workspace: "مساحة العمل",
        },
        menu: {
          copyFilePath: "نسخ مسار الملف",
        },
        actions: {
          pullRequest: "طلب السحب",
          terminalProfilesMenu: "ملفات تعريف الطرفية",
          editTerminalProfiles: "تعديل ملفات التعريف",
        },
        toasts: {
          filePathCopiedLabel: "مسار الملف",
        },
      },
      git: {
        reviewBase: {
          title: "أساس المقارنة",
          trigger: "أساس المقارنة: {{base}}",
          workspace: "أساس مساحة العمل",
          search: "البحث في الفروع المحمّلة",
          empty: "لا توجد فروع محمّلة مطابقة.",
          loading: "جارٍ تحميل فروع المقارنة…",
          failed:
            "فروع المقارنة غير متاحة. أعد المحاولة أو استخدم أساس مساحة العمل.",
          unsupported:
            "يتطلب اختيار أساس المقارنة دعمًا محدّثًا لمراجع Git على هذا الكمبيوتر.",
          offline: "أعد الاتصال لاختيار أساس المقارنة.",
          denied: "فروع المقارنة غير متاحة لصلاحية الوصول إلى مساحة العمل هذه.",
          loadMore: "تحميل مزيد من الفروع",
          retry: "إعادة المحاولة",
          reset: "استخدام أساس مساحة العمل",
          local: "فرع محلي",
          remote: "فرع بعيد",
          storage: "تعذّر تذكّر هذا الاختيار على هذا الجهاز.",
          coverage: "يشمل البحث الفروع المحمّلة. حمّل المزيد لتضمين فروع إضافية.",
          unavailable:
            "أساس المقارنة المحفوظ غير متاح على هذا الكمبيوتر. استخدم أساس مساحة العمل أو اختر فرعًا آخر.",
        },
        diff: {
          base: "قاعدة",
          commits: {
            title: "الإيداعات",
          },
        },
        openInEditor: {
          openFileIn: "فتح {{fileName}} في {{target}}",
        },
        pr: {
          sections: {
            pipeline: "خط المعالجة",
          },
          accessibility: {
            checkStatus: {
              manual: "يدوي",
            },
          },
        },
      },
    },
    panels: {
      repository: {
        currentRepository: "المستودع الحالي",
        repositoryViews: "عروض المستودع",
        fetchRemote: "جلب {{remote}}",
        openRepositoryIn: "فتح المستودع في {{target}}",
        openIn: "فتح في {{target}}",
        noLocalChanges: "لا توجد تغييرات محلية",
        selectChangedFile: "اختر ملفًا متغيرًا",
        cleanWorktreeHint:
          "لا توجد تغييرات غير مودعة في شجرة العمل هذه. اختر ما تفعله لاحقًا.",
        reviewFilesHint:
          "اختر ملفًا على اليسار لمراجعة تغييراته العاملة والمجهّزة.",
        reviewBranch: "مراجعة هذا الفرع",
        viewRepositoryFiles: "عرض ملفات مستودعك",
        openRepositoryOnGitHub: "فتح صفحة المستودع على GitHub",
        viewOnGitHub: "عرض على GitHub",
        label: "GitHub",
        subtitle: "التغييرات والسجل والفروع وأشجار العمل وطلبات السحب",
        section: "عرض GitHub",
        notGit:
          "عناصر تحكم GitHub تتطلب مستودع Git. تظل الملفات متاحة في المستكشف.",
        history: "السجل",
        branches: "الفروع",
        worktrees: "أشجار العمل",
        pullRequest: "طلب سحب",
        pullRequest_mr: "طلب دمج",
        changes: "التغييرات",
        currentWorktree: "شجرة العمل الحالية",
        switchWorktree: "تبديل شجرة العمل: {{name}}",
        openChanges: "فتح التغييرات في المستكشف",
        changesNeedUpdate:
          "حدّث Amble على هذا الكمبيوتر لمراجعة الملفات وتجهيزها هنا. تبقى التغييرات متاحة في المستكشف.",
        repositoryName: "المستودع",
        currentBranch: "الفرع الحالي",
        upToDate: "محدَّث مع {{upstream}}",
        selectCommit: "اختر إيداعًا",
        selectCommitHint: "اختر إيداعًا من السجل لمراجعة تغييراته.",
        loading: "جارٍ تحميل المستودع…",
        retry: "إعادة المحاولة",
        refresh: "تحديث",
        gitActions: "إجراءات Git",
        help: {
          action: "مساعدة",
          title: "مساعدة Git",
          back: "العودة إلى المستودع",
          allTopics: "كل المواضيع",
          search: "البحث في مساعدة Git",
          noResults: "لا توجد مواضيع مطابقة. جرّب أمر Git أو عبارة أقصر.",
          language:
            "أدلة Git متاحة حاليًا بالإنجليزية. تشرح الأمثلة أوامر الطرفية ولا تنفّذها.",
          inAmble: "في Amble",
          howTo: "كيفية الاستخدام",
          examples: "أمثلة لأوامر الطرفية",
          exampleHint:
            "استبدل المسارات والفروع ومعرّفات الإيداعات في الأمثلة بقيمك. اقرأ الخطوات قبل استخدام أي أمر.",
          caution: "قبل المتابعة",
          manual: "فتح دليل Git",
          related: "مواضيع ذات صلة",
          loading: "جارٍ تحميل مساعدة Git…",
        },
        offline: "الكمبيوتر غير متصل. تُعرض آخر بيانات معروفة للمستودع.",
        statusError: "تعذّر تحميل حالة المستودع. استخدم تحديث لإعادة المحاولة.",
        detachedHead: "HEAD منفصل",
        uncommitted: "تغييرات غير مودعة",
        syncStatus: "متقدم بـ {{ahead}} · متأخر بـ {{behind}} عن {{upstream}}",
        current: "الحالي",
        historyTitle: "سجل الإيداعات",
        searchHistory: "البحث في الإيداعات بالرسالة أو المؤلف أو SHA",
        searchCommits: "البحث في الإيداعات",
        clearSearch: "مسح البحث",
        recent: "السجل الأخير",
        ahead: "متقدم على الأساس",
        onBase: "على الأساس",
        onBaseBranch: "على {{branch}}",
        openCommit: "فتح الإيداع",
        changedFiles: "الملفات المتغيرة: {{count}}",
        unpushed: "غير مدفوع",
        local: "محلي",
        remote: "بعيد",
        branchSync: "متقدم بـ {{ahead}} · متأخر بـ {{behind}} عن البعيد",
        noCommits: "لا توجد إيداعات مطابقة لهذا العرض.",
        historyLimit:
          "الإيداعات المتقدمة على الأساس وآخر 10 إيداعات في الأساس.",
        historyUnsupported: "حدّث الكمبيوتر لعرض سجل الإيداعات.",
        historyError: "تعذّر تحميل سجل الإيداعات.",
        switchBranch: "تبديل الفرع",
        searchBranches: "البحث في الفروع المحلية والبعيدة",
        searchBranchesShort: "البحث في الفروع",
        noBranches: "لا توجد فروع مطابقة.",
        branchesError: "تعذّر تحميل الفروع.",
        branchLimit: "حتى 200 نتيجة. ابحث للعثور على فرع آخر.",
        archivesShow: "مساحات العمل المؤرشفة",
        archivesBack: "مساحات العمل النشطة",
        archivesRecovery:
          "افتح مساحة عمل مؤرشفة لمراجعة الاسترداد. تتطلب الاستعادة إجراءً صريحًا منفصلًا؛ لا يمكن استرداد التغييرات المحذوفة غير المثبتة.",
        archivesEmpty: "لا توجد مساحات عمل مؤرشفة في هذه الصفحة.",
        archivesOpen: "مراجعة الاسترداد",
        archivesOpenNamed: "مراجعة استرداد {{name}}",
        archivesPrevious: "الصفحة السابقة",
        archivesNext: "الصفحة التالية",
        archivesArchive: "أرشفة مساحة العمل…",
        archivesArchiveNamed: "أرشفة {{name}}",
        archivesArchiveUnavailable:
          "تتطلب الأرشفة مراجعة شجرة عمل مرتبطة موجودة ومدارة وغير مقفلة.",
        worktreesTitle: "أشجار عمل Amble",
        worktreesScope:
          "مساحات العمل لهذا المشروع المسجلة في Amble على هذا الكمبيوتر.",
        worktree: "شجرة العمل",
        localCheckout: "مساحة عمل محلية",
        newWorkspace: "جديد",
        open: "فتح",
        dependencyAlerts: "تنبيهات الاعتمادات",
        plugin: {
          "not-installed": "لوحة GitHub إضافة غير مثبتة على هذا الكمبيوتر.",
          disabled: "إضافة لوحة GitHub مثبتة ولكنها معطلة.",
          failed: "تعذر تشغيل إضافة لوحة GitHub.",
          unknown: "لا يستطيع Amble التأكد من تثبيت إضافة لوحة GitHub.",
        },
      },
      pullRequest: {
        label: "طلب السحب",
      },
      diff: {
        diffLabel: "الفرق",
      },
    },
    review: {
      structured: {
        title: "تقدّم المراجعة",
        summary: "تمت مراجعة {{reviewed}} من {{total}} ملف",
        open: "أدوات المراجعة",
        suggest: "اقتراح بديل",
        replacement: "الشيفرة البديلة",
        original: "الأصل الذي روجع",
        endLine: "السطر الأخير",
        note: "ملاحظة المراجعة",
        save: "حفظ الاقتراح",
        edit: "تعديل الاقتراح",
        current: "المراجعة الحالية",
        stale: "اقتراح قديم",
        unavailable: "المراجعة غير متاحة",
        unavailableHint: "أعد الاتصال بمضيف يوفّر مراجعات النسخ.",
        filteredHint:
          "أظهر تغييرات المسافات البيضاء لوضع علامة على الملفات كمراجَعة.",
        partialHint:
          "تقدّم المراجعة غير متاح أثناء تحميل هذه المقارنة أو عند عدم اكتمالها أو فشلها.",
        staleHint:
          "تغيّرت النسخة التي روجعت. يبقى هذا الاقتراح في مسوداتك ويُستبعد من الملاحظات.",
        rangeHint: "اختر حتى 200 سطر متتالٍ ظاهر في الجانب الجديد.",
        artifactHint: "الحفظ يضيف اقتراح مراجعة. ولا يغيّر الملفات.",
        mark: "تعليم كمراجَع",
        reviewed: "تمت المراجعة",
        empty: "لا توجد ملفات قابلة للمراجعة",
        staleCount: "اقتراحات تحتاج إلى مراجعة: {{count}}",
        tooLong: "الشيفرة البديلة طويلة جدًا.",
        invalidRange: "اختر نطاق أسطر ظاهرًا وصالحًا.",
        progressHint: "تنطبق علامات المراجعة على مراجعة المقارنة هذه فقط.",
      },
    },
    settings: {
      general: {
        accountListSync: {
          label: "مزامنة قوائم المحادثات ومساحات العمل",
          description:
            "تتم مزامنة محادثاتك ومثبّتاتك وتخطيط الشريط الجانبي بين أجهزتك.",
          offEffect:
            "إيقاف المزامنة يُبقي القوائم الحالية هنا. لا تتأثر الأجهزة الأخرى.",
          "signed-out":
            "سجّل الدخول لمزامنة المثبّتات وترتيب القوائم. تتم مزامنة علامات تبويب المحادثات عبر المضيفين المتصلين.",
          disabled: "متوقفة على هذا الجهاز. لا تتأثر أجهزتك الأخرى.",
          syncing: "جارٍ المزامنة…",
          synced: "محدَّث",
          unavailable:
            "تتعذّر المزامنة الآن. تبقى التغييرات على هذا الجهاز؛ تابع العمل محليًا.",
          capacity: "مساحة المزامنة ممتلئة. تبقى التغييرات الجديدة هنا.",
          storageFull:
            "مساحة تخزين القوائم ممتلئة على هذا الجهاز. التغييرات غير محفوظة؛ أبقِ Amble مفتوحًا.",
          storageFailed:
            "تعذّر حفظ تغييرات قوائم المحادثات/مساحات العمل على هذا الجهاز. أبقِ Amble مفتوحًا للاحتفاظ بها.",
        },
      },
    },
    chrome: {
      remoteDesktop: "سطح المكتب البعيد",
      workspaceTools: "أدوات مساحة العمل",
      managePreviews: "إدارة معاينات التطبيق",
      reviewChanges: "مراجعة التغييرات",
      appControls: "عناصر تحكم التطبيق",
      runApp: "تشغيل التطبيق",
      openingApp: "جارٍ فتح التطبيق...",
      refreshScripts: "تحديث السكربتات",
      refreshingScripts: "جارٍ تحديث السكربتات…",
      editScripts: "تعديل السكربتات",
      scriptCompleted: "اكتمل",
      scriptStopped: "متوقف",
      viewErrorTimeline: "عرض الجدول الزمني للأخطاء والطرفية",
      viewRunTimeline: "عرض الجدول الزمني للتشغيل والطرفية",
      openNamedInStudio: "فتح {{name}} في Studio",
      openInStudio: "فتح في Studio",
      askAgentFix: "اطلب من الوكيل إصلاح {{name}}",
      failureResponsibility: "مسؤولية الفشل",
      failureResponsibilityFor: "مسؤولية الفشل في {{name}}",
      runScript: "تشغيل {{name}}",
      appService: "خدمة التطبيق",
      command: "الأمر",
      workspaceLocation: "موقع مساحة العمل",
      computer: "الكمبيوتر",
      projectComputerLabel: "المشروع {{project}}، الكمبيوتر {{computer}}",
      unknownProject: "مشروع غير معروف",
      projectComputerHint: "عرض الاسمين الكاملين للمشروع والكمبيوتر",
      agentRunning: "الوكيل يعمل",
    },
    nav: {
      app: "التطبيق",
      desktop: "سطح المكتب",
      agent: "الوكيل",
    },
    tools: {
      backToWorkspace: "العودة إلى مساحة العمل",
      workspaceUnavailable:
        "مساحة العمل غير متاحة. ارجع إلى المكتبة للتحقق من هذا الكمبيوتر.",
      tool: "الأداة",
      selectTool: "اختر أداة",
      noTools: "لا توجد أدوات مساحة عمل متاحة",
      requiresNewer:
        "تتطلب أدوات مساحة العمل مضيف Amble أحدث وصلاحية الوصول المناسبة.",
      names: {
        tasks: "المهام",
        board: "لوحة مساحة العمل",
        environments: "بيئة التطوير (تجريبي)",
        cleanup: "تنظيف مساحة العمل",
      },
    },
    modes: {
      agent: {
        label: "وكيل",
        description: "أجرِ التغييرات وأنجز المهمة حتى النهاية.",
      },
      plan: {
        label: "تخطيط",
        description: "استكشف الأسلوب وضع خطة.",
      },
      debug: {
        label: "تصحيح",
        description: "افحص المشكلة وأصلح سببها ثم تحقق.",
      },
      multitask: {
        label: "مهام متعددة",
        description: "وزّع العمل على وكلاء متوازيين.",
      },
      ask: {
        label: "سؤال",
        description: "اطرح أسئلة واحصل على شروحات.",
      },
      orchestrate: {
        label: "تنسيق",
        description: "وزّع العمل: هنا أو عبر الأجهزة أو مع نموذج بعيد.",
      },
      manager: {
        label: "مدير",
        description: "اقترح عملاً محدد النطاق ونسّق المتخصصين وراجع النتائج.",
      },
      title: "وضع المهمة",
      accessibility: "وضع المهمة: {{mode}}",
    },
  },
  en: {
    composer: {
      fileFreshness: {
        capture: "Capture file",
        check: "Check for changes",
        checkAgain: "Check again",
        retry: "Try again",
        review: "Review changes",
        hideReview: "Hide changes",
        refresh: "Attach latest version",
        captured: "Captured attachment",
        latest: "Latest checked file",
        disabled:
          "Connect to the computer and finish the current send to check files.",
        badge: {
          reference: "Path only",
          captured: "Text captured {{time}}",
          checking: "Checking…",
          capturing: "Capturing…",
          current: "Unchanged at last check",
          changed: "Changed since capture",
          scopeChanged: "From another workspace",
          unsupported: "Text can't be captured",
          unavailable: "Can't read file",
        },
        hint: {
          keepsCapture: "The text captured {{time}} stays attached.",
          pathOnly: "Only the file path is sent.",
          changed:
            "The message sends the text captured {{time}} until you attach the latest version.",
          scopeChanged:
            "Captured on another computer or workspace. Remove it and attach the file from this workspace.",
          unsupported:
            "Capture supports UTF-8 text files up to 256 KiB in this workspace.",
          unavailable: "Check the connection and your access to this project.",
        },
        view: {
          changes: "Changes",
          captured: "Captured",
          latest: "Latest",
        },
        comparison: {
          checkAgainLabel:
            "Check the file again without changing the attachment",
          tooLarge:
            "Too large to compare line by line. Each version is shown in full.",
          lineEndings: "Only line endings changed. Compare the exact versions.",
          statsLabel: "{{added}} lines added, {{removed}} lines removed",
          refreshHint:
            "Rereads the file and replaces the captured text. Your message and the file stay as they are.",
        },
      },
      guided: {
        title: "What would you like to change?",
        screenshotHint: "Add a screenshot to show what you mean.",
        starters: {
          feature: "Add a feature",
          look: "Change the look",
          fix: "Fix a problem",
        },
        starterDrafts: {
          feature: "I'd like to add a feature that ",
          look: "I'd like to change how the app looks. ",
          fix: "Something isn't working. Here's what happened: ",
        },
        task: {
          agent: "Change app",
          plan: "Plan",
          ask: "Ask a question",
          more: "More task options",
          title: "Help with this task",
          agentHint: "Make changes to this app.",
          askHint: "Request an explanation; current permissions still apply.",
        },
        progress: {
          needsInput: "Needs your input",
          needsInputHint:
            "Review the question or permission request in this chat.",
          starting: "Starting your request",
          working: "Working on your request",
          stopping: "Stopping this request",
          failed: "Request failed",
          failedHint:
            "Check the error in this chat, then choose how to continue.",
        },
      },
      placeholders: {
        desktop: "Message the agent, tag @files, or use /commands and /skills",
        mobile: "Message, @files, /commands",
        fallback: "Message...",
        terminal: "Prompt",
      },
      input: {
        terminalAccessibilityLabel: "Terminal prompt",
      },
      attachments: {
        recentPrompts: "Recent prompts",
        addImage: "Add image",
        addMedia: "Add photos or videos",
        pasteImage: "Paste image",
        addFile: "Upload file",
        addIssueOrPr: "Add issue or PR",
        addIssueOrPr_mr: "Add issue or MR",
        dropImagesHere: "Drop images here",
        dropFilesHere: "Drop files here",
        editQueuedMessage: "Edit queued message",
        sendQueuedMessageNow: "Send queued message now",
        openImage: "Open image attachment",
        removeImage: "Remove image attachment",
        removeFile: "Remove file attachment",
        openGithub: "Open {{kind}} {{number}}",
        removeGithub: "Remove {{kind}} {{number}}",
        element: "Element",
        openBrowserElement: "Open browser element attachment",
        removeBrowserElement: "Remove browser element attachment",
        openReview: "Open review attachment",
        removeReview: "Remove review attachment",
      },
      errors: {
        uploadFailed: "Failed to upload file",
        fileTooLarge: "{{fileName}} is too large (max {{size}})",
      },
    },
    workspace: {
      fileExplorer: {
        gitStatus: {
          statuses: {
            modified: "Modified",
            added: "Added",
            deleted: "Deleted",
            untracked: "Untracked",
            conflicted: "Conflicted",
            renamed: "Renamed",
          },
          directory: "{{count}} changed files; includes {{status}}",
          directory_one: "{{count}} changed file; includes {{status}}",
          directory_other: "{{count}} changed files; includes {{status}}",
          staleDescription: "{{status}}; last known Git status",
          clean: "No Git changes",
          changed: "{{count}} changed files",
          changed_one: "{{count}} changed file",
          changed_other: "{{count}} changed files",
          states: {
            loading: "Loading Git status?",
            limited:
              "Some Git changes are unavailable. Refresh or view Changes.",
            unsupported: "Git status is unavailable on this computer",
            offline: "Git status is unavailable while this computer is offline",
            stale: "Showing last known Git status. Refresh when connected.",
            unavailable: "Git status is unavailable. Refresh to try again.",
            "not-git": "Not a Git repository",
          },
        },
        import: {
          drop: "Drop files into {{directory}}",
          progress: "Importing {{name}}...",
          complete: "Imported {{count}} file(s). Failed: {{failed}}.",
          foldersUnsupported:
            "Drop files individually. Folder import is not supported (FILE_IMPORT_DIRECTORY_UNSUPPORTED).",
          tooLarge:
            "{{name}} exceeds the 8 MiB import limit (FILE_IMPORT_TOO_LARGE). Choose a smaller file.",
          replaceTitle: "Replace file?",
          replaceMessage: "Replace {{path}} with the dropped file?",
          replace: "Replace",
          failed: "Could not import {{name}} ({{code}}).",
          refreshFailed:
            "Files were imported, but the list could not refresh. Use Refresh (FILE_IMPORT_REFRESH_FAILED).",
        },
      },
      tabs: {
        fallback: {
          newAgent: "New agent",
          setup: "Setup",
          workspaceSetup: "Workspace setup",
          terminal: "Terminal",
          browser: "Browser",
          preview: "Preview",
          remoteDesktop: "Remote Desktop",
          tasks: "Tasks",
          localApps: "Remote Desktop",
          agent: "Agent",
          workspace: "Workspace",
        },
        menu: {
          copyFilePath: "Copy file path",
        },
        actions: {
          pullRequest: "Pull request",
          terminalProfilesMenu: "Terminal profiles",
          editTerminalProfiles: "Edit profiles",
        },
        toasts: {
          filePathCopiedLabel: "File path",
        },
      },
      git: {
        reviewBase: {
          title: "Comparison base",
          trigger: "Comparison base: {{base}}",
          workspace: "Workspace base",
          search: "Search loaded branches",
          empty: "No loaded branches match.",
          loading: "Loading comparison branches…",
          failed:
            "Comparison branches are unavailable. Retry or use the workspace base.",
          unsupported:
            "Choosing a comparison base requires updated Git reference support on this computer.",
          offline: "Reconnect to choose a comparison base.",
          denied:
            "Comparison branches are unavailable for this workspace access.",
          loadMore: "Load more branches",
          retry: "Retry",
          reset: "Use workspace base",
          local: "Local branch",
          remote: "Remote branch",
          storage: "This choice could not be remembered on this device.",
          coverage:
            "Search covers loaded branches. Load more to include additional branches.",
          unavailable:
            "The saved comparison base is unavailable on this computer. Use the workspace base or choose another branch.",
        },
        diff: {
          base: "base",
          commits: {
            title: "Commits",
          },
        },
        openInEditor: {
          openFileIn: "Open {{fileName}} in {{target}}",
        },
        pr: {
          sections: {
            pipeline: "Pipeline",
          },
          accessibility: {
            checkStatus: {
              manual: "Manual",
            },
          },
        },
      },
    },
    panels: {
      repository: {
        currentRepository: "Current repository",
        repositoryViews: "Repository views",
        fetchRemote: "Fetch {{remote}}",
        openRepositoryIn: "Open the repository in {{target}}",
        openIn: "Open in {{target}}",
        noLocalChanges: "No local changes",
        selectChangedFile: "Select a changed file",
        cleanWorktreeHint:
          "There are no uncommitted changes in this worktree. Choose what to do next.",
        reviewFilesHint:
          "Select a file on the left to review its working and staged changes.",
        reviewBranch: "Review this branch",
        viewRepositoryFiles: "View the files in your repository",
        openRepositoryOnGitHub: "Open the repository page on GitHub",
        viewOnGitHub: "View on GitHub",
        label: "GitHub",
        subtitle: "Changes, history, branches, worktrees and pull requests",
        section: "GitHub view",
        notGit:
          "GitHub controls need a Git repository. Files remain available in Explorer.",
        history: "History",
        branches: "Branches",
        worktrees: "Worktrees",
        pullRequest: "Pull request",
        pullRequest_mr: "Merge request",
        changes: "Changes",
        currentWorktree: "Current worktree",
        switchWorktree: "Switch worktree: {{name}}",
        openChanges: "Open Changes in Explorer",
        changesNeedUpdate:
          "Update Amble on this computer to review and stage files here. Changes remain available in Explorer.",
        repositoryName: "Repository",
        currentBranch: "Current branch",
        upToDate: "Up to date with {{upstream}}",
        selectCommit: "Select a commit",
        selectCommitHint:
          "Choose a commit from the history to review its changes.",
        loading: "Loading repository…",
        retry: "Retry",
        refresh: "Refresh",
        gitActions: "Git actions",
        help: {
          action: "Help",
          title: "Git help",
          back: "Back to repository",
          allTopics: "All topics",
          search: "Search Git help",
          noResults: "No topics match. Try a Git command or a shorter phrase.",
          language:
            "Git guides are currently in English. Examples explain terminal commands; they do not run them.",
          inAmble: "In Amble",
          howTo: "How to use it",
          examples: "Terminal examples",
          exampleHint:
            "Replace example paths, branches and commit names. Read the steps before using a command.",
          caution: "Before you continue",
          manual: "Open Git manual",
          related: "Related topics",
          loading: "Loading Git help…",
        },
        offline: "Computer disconnected. Showing last known repository data.",
        statusError: "Could not load repository status. Use Refresh to retry.",
        detachedHead: "Detached HEAD",
        uncommitted: "Uncommitted changes",
        syncStatus: "{{ahead}} ahead · {{behind}} behind {{upstream}}",
        current: "Current",
        historyTitle: "Commit history",
        searchHistory: "Search commits by message, author or SHA",
        searchCommits: "Search commits",
        clearSearch: "Clear search",
        recent: "Recent history",
        ahead: "Ahead of base",
        onBase: "On base",
        onBaseBranch: "On {{branch}}",
        openCommit: "Open commit",
        changedFiles: "{{count}} changed files",
        unpushed: "Unpushed",
        local: "Local",
        remote: "Remote",
        branchSync: "{{ahead}} ahead · {{behind}} behind remote",
        noCommits: "No commits match this view.",
        historyLimit:
          "Commits ahead of base and the 10 most recent base commits.",
        historyUnsupported: "Update the computer to view commit history.",
        historyError: "Could not load commit history.",
        switchBranch: "Switch branch",
        searchBranches: "Search local and remote branches",
        searchBranchesShort: "Search branches",
        noBranches: "No matching branches.",
        branchesError: "Could not load branches.",
        branchLimit: "Up to 200 matches. Search to find another branch.",
        archivesShow: "Archived workspaces",
        archivesBack: "Active workspaces",
        archivesRecovery:
          "Open an archived workspace to review recovery. Restore is a separate explicit action; deleted uncommitted changes cannot be recovered.",
        archivesEmpty: "No archived workspaces on this page.",
        archivesOpen: "Review recovery",
        archivesOpenNamed: "Review recovery for {{name}}",
        archivesPrevious: "Previous page",
        archivesNext: "Next page",
        archivesArchive: "Archive workspace…",
        archivesArchiveNamed: "Archive {{name}}",
        archivesArchiveUnavailable:
          "Archiving is unavailable until a present, managed, unlocked linked worktree is reviewed.",
        worktreesTitle: "Amble worktrees",
        worktreesScope:
          "Workspaces for this project registered in Amble on this computer.",
        worktree: "Worktree",
        localCheckout: "Local workspace",
        newWorkspace: "New",
        open: "Open",
        dependencyAlerts: "Dependency alerts",
        plugin: {
          "not-installed":
            "The GitHub panel is a plugin and is not installed on this computer.",
          disabled: "The GitHub panel plugin is installed but disabled.",
          failed: "The GitHub panel plugin failed to start.",
          unknown:
            "Amble cannot confirm that the GitHub panel plugin is installed.",
        },
      },
      pullRequest: {
        label: "Pull request",
      },
      diff: {
        diffLabel: "Diff",
      },
    },
    review: {
      structured: {
        title: "Review progress",
        summary: "Reviewed {{reviewed}} of {{total}} files",
        open: "Review tools",
        suggest: "Suggest replacement",
        replacement: "Replacement code",
        original: "Reviewed original",
        endLine: "Last line",
        note: "Review note",
        save: "Save suggestion",
        edit: "Edit suggestion",
        current: "Current revision",
        stale: "Outdated suggestion",
        unavailable: "Revision unavailable",
        unavailableHint: "Reconnect to a host that supplies review revisions.",
        filteredHint: "Show whitespace changes to mark files reviewed.",
        partialHint:
          "Review progress is unavailable while this comparison is loading, incomplete or failed.",
        staleHint:
          "The reviewed version changed. This suggestion is kept in your drafts and excluded from feedback.",
        rangeHint:
          "Choose up to 200 consecutive visible lines on the new side.",
        artifactHint:
          "Saving adds a review suggestion. It does not change files.",
        mark: "Mark reviewed",
        reviewed: "Reviewed",
        empty: "No reviewable files",
        staleCount: "{{count}} suggestions need review",
        tooLong: "Replacement code is too long.",
        invalidRange: "Choose a valid visible line range.",
        progressHint: "Review marks apply only to this comparison revision.",
      },
    },
    settings: {
      general: {
        accountListSync: {
          label: "Sync chat and workspace lists",
          description:
            "Syncs your chats, pins and sidebar layout across devices.",
          offEffect:
            "Turning off sync keeps current lists here. Other devices are unaffected.",
          "signed-out":
            "Sign in to sync pins and list order. Chat tabs sync through connected hosts.",
          disabled: "Off on this device. Your other devices are not affected.",
          syncing: "Syncing?",
          synced: "Up to date",
          unavailable:
            "Can't sync right now. Changes stay on this device; keep working locally.",
          capacity: "Sync storage is full. New changes stay on this device.",
          storageFull:
            "List storage is full on this device. Changes are unsaved; keep Amble open.",
          storageFailed:
            "Couldn't save chat/workspace list changes on this device. Keep Amble open to retain them.",
        },
      },
    },
    chrome: {
      remoteDesktop: "Remote Desktop",
      workspaceTools: "Workspace tools",
      managePreviews: "Manage app previews",
      reviewChanges: "Review changes",
      appControls: "App controls",
      runApp: "Run app",
      openingApp: "Opening app...",
      refreshScripts: "Refresh scripts",
      refreshingScripts: "Refreshing scripts…",
      editScripts: "Edit scripts",
      scriptCompleted: "Completed",
      scriptStopped: "Stopped",
      viewErrorTimeline: "View error timeline and terminal",
      viewRunTimeline: "View run timeline and terminal",
      openNamedInStudio: "View {{name}} in Studio",
      openInStudio: "View in Studio",
      askAgentFix: "Ask agent to fix {{name}}",
      failureResponsibility: "Failure responsibility",
      failureResponsibilityFor: "Failure responsibility for {{name}}",
      runScript: "Run {{name}}",
      appService: "App service",
      command: "Command",
      workspaceLocation: "Workspace location",
      computer: "Computer",
      projectComputerLabel: "Project {{project}}, computer {{computer}}",
      unknownProject: "Unknown project",
      projectComputerHint: "Show the full project and computer names",
      agentRunning: "Agent running",
    },
    nav: {
      app: "App",
      desktop: "Desktop",
      agent: "Agent",
    },
    tools: {
      backToWorkspace: "Back to workspace",
      workspaceUnavailable:
        "The workspace is unavailable. Return to Projects to check this computer.",
      tool: "Tool",
      selectTool: "Select a tool",
      noTools: "No workspace tools available",
      requiresNewer:
        "Workspace tools require a newer Amble host and the appropriate access.",
      names: {
        tasks: "Tasks",
        board: "Workspace board",
        environments: "Development environment (Experimental)",
        cleanup: "Workspace cleanup",
      },
    },
    modes: {
      agent: {
        label: "Agent",
        description: "Make changes and carry the task through.",
      },
      plan: {
        label: "Plan",
        description: "Explore the approach and produce a plan.",
      },
      debug: {
        label: "Debug",
        description: "Investigate a problem, fix its cause, and verify.",
      },
      multitask: {
        label: "Multitask",
        description: "Split work across parallel agents.",
      },
      ask: {
        label: "Ask",
        description: "Ask questions and get explanations.",
      },
      orchestrate: {
        label: "Orchestrate",
        description:
          "Split work: here, across computers, or with a remote model.",
      },
      manager: {
        label: "Manager",
        description:
          "Propose scoped work, coordinate specialists, and review results.",
      },
      title: "Task mode",
      accessibility: "Task mode: {{mode}}",
    },
  },
  es: {
    composer: {
      fileFreshness: {
        capture: "Capturar archivo",
        check: "Buscar cambios",
        checkAgain: "Comprobar de nuevo",
        retry: "Reintentar",
        review: "Revisar cambios",
        hideReview: "Ocultar cambios",
        refresh: "Adjuntar la última versión",
        captured: "Adjunto capturado",
        latest: "Último archivo comprobado",
        disabled:
          "Conéctate a la computadora y espera a que termine el envío actual para comprobar los archivos.",
        badge: {
          reference: "Solo la ruta",
          captured: "Texto capturado {{time}}",
          checking: "Comprobando…",
          capturing: "Capturando…",
          current: "Sin cambios en la última comprobación",
          changed: "Modificado desde la captura",
          scopeChanged: "De otro espacio de trabajo",
          unsupported: "No se puede capturar el texto",
          unavailable: "No se puede leer el archivo",
        },
        hint: {
          keepsCapture: "El texto capturado {{time}} sigue adjunto.",
          pathOnly: "Solo se envía la ruta del archivo.",
          changed:
            "El mensaje envía el texto capturado {{time}} hasta que adjuntes la última versión.",
          scopeChanged:
            "Capturado en otra computadora o espacio de trabajo. Quítalo y adjunta el archivo desde este espacio de trabajo.",
          unsupported:
            "La captura admite archivos de texto UTF-8 de hasta 256 KiB en este espacio de trabajo.",
          unavailable: "Revisa la conexión y tu acceso a este proyecto.",
        },
        view: {
          changes: "Cambios",
          captured: "Capturado",
          latest: "Último",
        },
        comparison: {
          checkAgainLabel:
            "Comprobar el archivo de nuevo sin cambiar el adjunto",
          tooLarge:
            "Demasiado grande para comparar línea por línea. Se muestra cada versión completa.",
          lineEndings:
            "Solo cambiaron los finales de línea. Compara las versiones exactas.",
          statsLabel:
            "{{added}} líneas añadidas, {{removed}} líneas eliminadas",
          refreshHint:
            "Vuelve a leer el archivo y reemplaza el texto capturado. Tu mensaje y el archivo no cambian.",
        },
      },
      guided: {
        title: "¿Qué quieres cambiar?",
        screenshotHint:
          "Añade una captura de pantalla para mostrar a qué te refieres.",
        starters: {
          feature: "Añadir una función",
          look: "Cambiar el aspecto",
          fix: "Corregir un problema",
        },
        starterDrafts: {
          feature: "Me gustaría añadir una función que ",
          look: "Me gustaría cambiar el aspecto de la app. ",
          fix: "Algo no funciona. Esto fue lo que pasó: ",
        },
        task: {
          agent: "Modificar app",
          plan: "Planificar",
          ask: "Hacer una pregunta",
          more: "Más opciones de tarea",
          title: "Ayuda con esta tarea",
          agentHint: "Hacer cambios en esta app.",
          askHint:
            "Pedir una explicación; se siguen aplicando los permisos actuales.",
        },
        progress: {
          needsInput: "Se necesita tu respuesta",
          needsInputHint:
            "Revisa la pregunta o la solicitud de permiso en este chat.",
          starting: "Iniciando tu solicitud",
          working: "Trabajando en tu solicitud",
          stopping: "Deteniendo esta solicitud",
          failed: "La solicitud falló",
          failedHint: "Revisa el error en este chat y elige cómo continuar.",
        },
      },
      placeholders: {
        desktop: "Escribe al agente, etiqueta @files o usa /commands y /skills",
        mobile: "Mensaje, @files, /commands",
        fallback: "Mensaje...",
        terminal: "Prompt",
      },
      input: {
        terminalAccessibilityLabel: "Prompt de la terminal",
      },
      attachments: {
        recentPrompts: "Instrucciones recientes",
        addImage: "Agregar imagen",
        addMedia: "Añadir fotos o vídeos",
        pasteImage: "Pegar imagen",
        addFile: "Subir archivo",
        addIssueOrPr: "Agregar problema oPR",
        addIssueOrPr_mr: "Agregar problema o MR",
        dropImagesHere: "Suelta imágenes aquí",
        dropFilesHere: "Suelta los archivos aquí",
        editQueuedMessage: "Editar mensaje en cola",
        sendQueuedMessageNow: "Enviar mensaje en cola ahora",
        openImage: "Abrir imagen adjunta",
        removeImage: "Quitar imagen adjunta",
        removeFile: "Quitar archivo adjunto",
        openGithub: "Abrir {{kind}} {{number}}",
        removeGithub: "Quitar {{kind}} {{number}}",
        element: "Elemento",
        openBrowserElement: "Abrir archivo adjunto de elemento del navegador",
        removeBrowserElement:
          "Eliminar el archivo adjunto del elemento del navegador",
        openReview: "Abrir archivo adjunto de reseña",
        removeReview: "Eliminar archivo adjunto de reseña",
      },
      errors: {
        uploadFailed: "No se pudo subir el archivo",
        fileTooLarge: "{{fileName}} es demasiado grande (máx. {{size}})",
      },
    },
    workspace: {
      fileExplorer: {
        gitStatus: {
          statuses: {
            modified: "Modificado",
            added: "Añadido",
            deleted: "Eliminado",
            untracked: "Sin seguimiento",
            conflicted: "En conflicto",
            renamed: "Renombrado",
          },
          directory: "{{count}} archivos modificados; incluye {{status}}",
          directory_one: "{{count}} archivo modificado; incluye {{status}}",
          directory_other: "{{count}} archivos modificados; incluye {{status}}",
          staleDescription: "{{status}}; último estado de Git conocido",
          clean: "Sin cambios en Git",
          changed: "{{count}} archivos modificados",
          changed_one: "{{count}} archivo modificado",
          changed_other: "{{count}} archivos modificados",
          states: {
            loading: "Cargando estado de Git…",
            limited:
              "Algunos cambios de Git no están disponibles. Actualiza o consulta Cambios.",
            unsupported:
              "El estado de Git no está disponible en esta computadora",
            offline:
              "El estado de Git no está disponible mientras esta computadora está sin conexión",
            stale:
              "Se muestra el último estado de Git conocido. Actualiza cuando te conectes.",
            unavailable:
              "El estado de Git no está disponible. Actualiza para reintentar.",
            "not-git": "No es un repositorio de Git",
          },
        },
        import: {
          drop: "Suelta archivos en {{directory}}",
          progress: "Importando {{name}}...",
          complete: "{{count}} archivo(s) importado(s). Con error: {{failed}}.",
          foldersUnsupported:
            "Suelta los archivos de uno en uno. No se admite importar carpetas (FILE_IMPORT_DIRECTORY_UNSUPPORTED).",
          tooLarge:
            "{{name}} supera el límite de importación de 8 MiB (FILE_IMPORT_TOO_LARGE). Elige un archivo más pequeño.",
          replaceTitle: "¿Reemplazar archivo?",
          replaceMessage: "¿Reemplazar {{path}} con el archivo soltado?",
          replace: "Reemplazar",
          failed: "No se pudo importar {{name}} ({{code}}).",
          refreshFailed:
            "Se importaron los archivos, pero no se pudo actualizar la lista. Usa Actualizar (FILE_IMPORT_REFRESH_FAILED).",
        },
      },
      tabs: {
        fallback: {
          newAgent: "Nuevo agente",
          setup: "Configuración",
          workspaceSetup: "Configuración deWorkspace",
          terminal: "Terminal",
          browser: "Navegador",
          preview: "Vista previa",
          remoteDesktop: "Escritorio remoto",
          tasks: "Tareas",
          localApps: "Apps en este equipo",
          agent: "Agente",
          workspace: "Espacio de trabajo",
        },
        menu: {
          copyFilePath: "Copiar ruta del archivo",
        },
        actions: {
          pullRequest: "Solicitud de extracción",
          terminalProfilesMenu: "Perfiles de terminal",
          editTerminalProfiles: "Editar perfiles",
        },
        toasts: {
          filePathCopiedLabel: "Ruta del archivo",
        },
      },
      git: {
        reviewBase: {
          title: "Base de comparación",
          trigger: "Base de comparación: {{base}}",
          workspace: "Base del espacio de trabajo",
          search: "Buscar ramas cargadas",
          empty: "Ninguna rama cargada coincide.",
          loading: "Cargando ramas de comparación…",
          failed:
            "Las ramas de comparación no están disponibles. Reintenta o usa la base del espacio de trabajo.",
          unsupported:
            "Elegir una base de comparación requiere compatibilidad actualizada con referencias de Git en esta computadora.",
          offline: "Vuelve a conectarte para elegir una base de comparación.",
          denied:
            "Las ramas de comparación no están disponibles con el acceso actual a este espacio de trabajo.",
          loadMore: "Cargar más ramas",
          retry: "Reintentar",
          reset: "Usar base del espacio de trabajo",
          local: "Rama local",
          remote: "Rama remota",
          storage: "No se pudo recordar esta elección en este dispositivo.",
          coverage:
            "La búsqueda abarca las ramas cargadas. Carga más para incluir otras ramas.",
          unavailable:
            "La base de comparación guardada no está disponible en esta computadora. Usa la base del espacio de trabajo o elige otra rama.",
        },
        diff: {
          base: "base",
          commits: {
            title: "Commits",
          },
        },
        openInEditor: {
          openFileIn: "Abrir {{fileName}} en {{target}}",
        },
        pr: {
          sections: {
            pipeline: "Pipeline",
          },
          accessibility: {
            checkStatus: {
              manual: "Manual",
            },
          },
        },
      },
    },
    panels: {
      repository: {
        currentRepository: "Repositorio actual",
        repositoryViews: "Vistas del repositorio",
        fetchRemote: "Hacer fetch de {{remote}}",
        openRepositoryIn: "Abrir el repositorio en {{target}}",
        openIn: "Abrir en {{target}}",
        noLocalChanges: "Sin cambios locales",
        selectChangedFile: "Selecciona un archivo modificado",
        cleanWorktreeHint:
          "No hay cambios sin confirmar en este worktree. Elige qué hacer a continuación.",
        reviewFilesHint:
          "Selecciona un archivo a la izquierda para revisar sus cambios en el área de trabajo y en staging.",
        reviewBranch: "Revisar esta rama",
        viewRepositoryFiles: "Ver los archivos de tu repositorio",
        openRepositoryOnGitHub: "Abrir la página del repositorio en GitHub",
        viewOnGitHub: "Ver en GitHub",
        label: "GitHub",
        subtitle: "Cambios, historial, ramas, worktrees y pull requests",
        section: "Vista de GitHub",
        notGit:
          "Los controles de GitHub requieren un repositorio de Git. Los archivos siguen disponibles en el Explorador.",
        history: "Historial",
        branches: "Ramas",
        worktrees: "Worktrees",
        pullRequest: "Pull request",
        pullRequest_mr: "Merge request",
        changes: "Cambios",
        currentWorktree: "Árbol de trabajo actual",
        switchWorktree: "Cambiar árbol de trabajo: {{name}}",
        openChanges: "Abrir Cambios en el explorador",
        changesNeedUpdate:
          "Actualiza Amble en este equipo para revisar y preparar archivos aquí. Los cambios siguen disponibles en el explorador.",
        repositoryName: "Repositorio",
        currentBranch: "Rama actual",
        upToDate: "Al día con {{upstream}}",
        selectCommit: "Selecciona un commit",
        selectCommitHint:
          "Elige un commit del historial para revisar sus cambios.",
        loading: "Cargando repositorio…",
        retry: "Reintentar",
        refresh: "Actualizar",
        gitActions: "Acciones de Git",
        help: {
          action: "Ayuda",
          title: "Ayuda de Git",
          back: "Volver al repositorio",
          allTopics: "Todos los temas",
          search: "Buscar en la ayuda de Git",
          noResults:
            "Ningún tema coincide. Prueba con un comando de Git o una frase más corta.",
          language:
            "Las guías de Git están por ahora en inglés. Los ejemplos explican comandos de terminal; no los ejecutan.",
          inAmble: "En Amble",
          howTo: "Cómo usarlo",
          examples: "Ejemplos de terminal",
          exampleHint:
            "Sustituye las rutas, ramas y nombres de commit de los ejemplos. Lee los pasos antes de usar un comando.",
          caution: "Antes de continuar",
          manual: "Abrir el manual de Git",
          related: "Temas relacionados",
          loading: "Cargando la ayuda de Git…",
        },
        offline:
          "Computadora desconectada. Se muestran los últimos datos conocidos del repositorio.",
        statusError:
          "No se pudo cargar el estado del repositorio. Usa Actualizar para reintentar.",
        detachedHead: "HEAD desacoplado",
        uncommitted: "Cambios sin confirmar",
        syncStatus:
          "{{ahead}} por delante · {{behind}} por detrás de {{upstream}}",
        current: "Actual",
        historyTitle: "Historial de commits",
        searchHistory: "Buscar commits por mensaje, autor o SHA",
        searchCommits: "Buscar commits",
        clearSearch: "Borrar búsqueda",
        recent: "Historial reciente",
        ahead: "Por delante de la base",
        onBase: "En la base",
        onBaseBranch: "En {{branch}}",
        openCommit: "Abrir commit",
        changedFiles: "{{count}} archivos modificados",
        unpushed: "Sin enviar",
        local: "Local",
        remote: "Remota",
        branchSync: "{{ahead}} por delante · {{behind}} por detrás del remoto",
        noCommits: "Ningún commit coincide con esta vista.",
        historyLimit:
          "Commits por delante de la base y los 10 commits más recientes de la base.",
        historyUnsupported:
          "Actualiza la computadora para ver el historial de commits.",
        historyError: "No se pudo cargar el historial de commits.",
        switchBranch: "Cambiar de rama",
        searchBranches: "Buscar ramas locales y remotas",
        searchBranchesShort: "Buscar ramas",
        noBranches: "No hay ramas coincidentes.",
        branchesError: "No se pudieron cargar las ramas.",
        branchLimit: "Hasta 200 coincidencias. Busca para encontrar otra rama.",
        archivesShow: "Espacios archivados",
        archivesBack: "Espacios activos",
        archivesRecovery:
          "Abre un espacio archivado para revisar su recuperación. Restaurar requiere una acción explícita; los cambios no confirmados eliminados no se pueden recuperar.",
        archivesEmpty: "No hay espacios archivados en esta página.",
        archivesOpen: "Revisar recuperación",
        archivesOpenNamed: "Revisar recuperación de {{name}}",
        archivesPrevious: "Página anterior",
        archivesNext: "Página siguiente",
        archivesArchive: "Archivar espacio…",
        archivesArchiveNamed: "Archivar {{name}}",
        archivesArchiveUnavailable:
          "Para archivar se debe revisar un worktree vinculado presente, administrado y desbloqueado.",
        worktreesTitle: "Worktrees de Amble",
        worktreesScope:
          "Espacios de trabajo de este proyecto registrados en Amble en esta computadora.",
        worktree: "Worktree",
        localCheckout: "Espacio de trabajo local",
        newWorkspace: "Nuevo",
        open: "Abrir",
        dependencyAlerts: "Alertas de dependencias",
        plugin: {
          "not-installed":
            "El panel de GitHub es un complemento y no está instalado en este equipo.",
          disabled:
            "El complemento del panel de GitHub está instalado pero desactivado.",
          failed: "No se pudo iniciar el complemento del panel de GitHub.",
          unknown:
            "Amble no puede confirmar que el complemento del panel de GitHub esté instalado.",
        },
      },
      pullRequest: {
        label: "Solicitud de extracción",
      },
      diff: {
        diffLabel: "Diferencia",
      },
    },
    review: {
      structured: {
        title: "Progreso de la revisión",
        summary: "{{reviewed}} de {{total}} archivos revisados",
        open: "Herramientas de revisión",
        suggest: "Sugerir reemplazo",
        replacement: "Código de reemplazo",
        original: "Original revisado",
        endLine: "Última línea",
        note: "Nota de revisión",
        save: "Guardar sugerencia",
        edit: "Editar sugerencia",
        current: "Revisión actual",
        stale: "Sugerencia desactualizada",
        unavailable: "Revisión no disponible",
        unavailableHint:
          "Vuelve a conectarte a un host que proporcione revisiones.",
        filteredHint:
          "Muestra los cambios de espacios en blanco para marcar archivos como revisados.",
        partialHint:
          "El progreso de la revisión no está disponible mientras esta comparación se carga, está incompleta o falló.",
        staleHint:
          "La versión revisada cambió. Esta sugerencia se conserva en tus borradores y se excluye de los comentarios.",
        rangeHint:
          "Elige hasta 200 líneas visibles consecutivas en el lado nuevo.",
        artifactHint:
          "Al guardar se añade una sugerencia de revisión. No modifica archivos.",
        mark: "Marcar como revisado",
        reviewed: "Revisado",
        empty: "No hay archivos para revisar",
        staleCount: "{{count}} sugerencias necesitan revisión",
        tooLong: "El código de reemplazo es demasiado largo.",
        invalidRange: "Elige un rango de líneas visibles válido.",
        progressHint:
          "Las marcas de revisión solo se aplican a esta revisión de la comparación.",
      },
    },
    settings: {
      general: {
        accountListSync: {
          label: "Sincronizar listas de chats y espacios de trabajo",
          description:
            "Sincroniza tus chats, fijados y barra lateral entre dispositivos.",
          offEffect:
            "Al desactivar la sincronización, las listas actuales se conservan aquí. Los demás dispositivos no se ven afectados.",
          "signed-out":
            "Inicia sesión para sincronizar los elementos fijados y el orden de las listas. Las pestañas de chat se sincronizan a través de los hosts conectados.",
          disabled:
            "Desactivado en este dispositivo. Tus otros dispositivos no se ven afectados.",
          syncing: "Sincronizando…",
          synced: "Al día",
          unavailable:
            "No se puede sincronizar ahora. Los cambios se quedan en este dispositivo; sigue trabajando en local.",
          capacity:
            "Almacenamiento de sincronización lleno. Lo nuevo se queda aquí.",
          storageFull:
            "El almacenamiento de listas está lleno en este dispositivo. Los cambios no se han guardado; mantén Amble abierto.",
          storageFailed:
            "No se pudieron guardar los cambios de las listas de chats y espacios de trabajo en este dispositivo. Mantén Amble abierto para conservarlos.",
        },
      },
    },
    chrome: {
      remoteDesktop: "Escritorio remoto",
      workspaceTools: "Herramientas del espacio de trabajo",
      managePreviews: "Administrar vistas previas de la app",
      reviewChanges: "Revisar cambios",
      appControls: "Controles de la app",
      runApp: "Ejecutar app",
      openingApp: "Abriendo app...",
      refreshScripts: "Actualizar scripts",
      refreshingScripts: "Actualizando scripts…",
      editScripts: "Editar scripts",
      scriptCompleted: "Completado",
      scriptStopped: "Detenido",
      viewErrorTimeline: "Ver cronología de errores y terminal",
      viewRunTimeline: "Ver cronología de ejecución y terminal",
      openNamedInStudio: "Abrir {{name}} en Studio",
      openInStudio: "Abrir en Studio",
      askAgentFix: "Pedir al agente que corrija {{name}}",
      failureResponsibility: "Responsable del fallo",
      failureResponsibilityFor: "Responsable del fallo de {{name}}",
      runScript: "Ejecutar {{name}}",
      appService: "Servicio de la app",
      command: "Comando",
      workspaceLocation: "Ubicación del espacio de trabajo",
      computer: "Computadora",
      projectComputerLabel: "Proyecto {{project}}, computadora {{computer}}",
      unknownProject: "Proyecto desconocido",
      projectComputerHint:
        "Mostrar los nombres completos del proyecto y la computadora",
      agentRunning: "Agente en ejecución",
    },
    nav: {
      app: "App",
      desktop: "Escritorio",
      agent: "Agente",
    },
    tools: {
      backToWorkspace: "Volver al espacio de trabajo",
      workspaceUnavailable:
        "El espacio de trabajo no está disponible. Vuelve a Proyectos para comprobar esta computadora.",
      tool: "Herramienta",
      selectTool: "Selecciona una herramienta",
      noTools: "No hay herramientas del espacio de trabajo disponibles",
      requiresNewer:
        "Las herramientas del espacio de trabajo requieren un host de Amble más reciente y el acceso adecuado.",
      names: {
        tasks: "Tareas",
        board: "Tablero del espacio de trabajo",
        environments: "Entorno de desarrollo (Experimental)",
        cleanup: "Limpieza del espacio de trabajo",
      },
    },
    modes: {
      agent: {
        label: "Agente",
        description: "Haz cambios y lleva la tarea hasta el final.",
      },
      plan: {
        label: "Plan",
        description: "Explora el enfoque y genera un plan.",
      },
      debug: {
        label: "Depurar",
        description: "Investiga un problema, corrige su causa y verifica.",
      },
      multitask: {
        label: "Multitarea",
        description: "Reparte el trabajo entre agentes en paralelo.",
      },
      ask: {
        label: "Preguntar",
        description: "Haz preguntas y obtén explicaciones.",
      },
      orchestrate: {
        label: "Orquestar",
        description:
          "Reparte el trabajo: aquí, entre equipos o con un modelo remoto.",
      },
      manager: {
        label: "Gestor",
        description:
          "Propón trabajo acotado, coordina especialistas y revisa resultados.",
      },
      title: "Modo de tarea",
      accessibility: "Modo de tarea: {{mode}}",
    },
  },
  fr: {
    composer: {
      fileFreshness: {
        capture: "Capturer le fichier",
        check: "Rechercher des modifications",
        checkAgain: "Vérifier à nouveau",
        retry: "Réessayer",
        review: "Examiner les modifications",
        hideReview: "Masquer les modifications",
        refresh: "Joindre la dernière version",
        captured: "Pièce jointe capturée",
        latest: "Dernier fichier vérifié",
        disabled:
          "Connectez-vous à l'ordinateur et attendez la fin de l'envoi en cours pour vérifier les fichiers.",
        badge: {
          reference: "Chemin uniquement",
          captured: "Texte capturé {{time}}",
          checking: "Vérification…",
          capturing: "Capture…",
          current: "Inchangé à la dernière vérification",
          changed: "Modifié depuis la capture",
          scopeChanged: "Provient d'un autre espace de travail",
          unsupported: "Texte non capturable",
          unavailable: "Fichier illisible",
        },
        hint: {
          keepsCapture: "Le texte capturé {{time}} reste joint.",
          pathOnly: "Seul le chemin du fichier est envoyé.",
          changed:
            "Le message envoie le texte capturé {{time}} tant que vous ne joignez pas la dernière version.",
          scopeChanged:
            "Capturé sur un autre ordinateur ou espace de travail. Supprimez-le et joignez le fichier depuis cet espace de travail.",
          unsupported:
            "La capture prend en charge les fichiers texte UTF-8 jusqu'à 256 KiB dans cet espace de travail.",
          unavailable: "Vérifiez la connexion et votre accès à ce projet.",
        },
        view: {
          changes: "Modifications",
          captured: "Capturé",
          latest: "Dernière version",
        },
        comparison: {
          checkAgainLabel:
            "Vérifier à nouveau le fichier sans modifier la pièce jointe",
          tooLarge:
            "Trop volumineux pour une comparaison ligne par ligne. Chaque version est affichée en entier.",
          lineEndings:
            "Seules les fins de ligne ont changé. Comparez les versions exactes.",
          statsLabel:
            "{{added}} lignes ajoutées, {{removed}} lignes supprimées",
          refreshHint:
            "Relit le fichier et remplace le texte capturé. Votre message et le fichier restent inchangés.",
        },
      },
      guided: {
        title: "Que souhaitez-vous modifier ?",
        screenshotHint:
          "Ajoutez une capture d'écran pour illustrer votre demande.",
        starters: {
          feature: "Ajouter une fonctionnalité",
          look: "Changer l'apparence",
          fix: "Corriger un problème",
        },
        starterDrafts: {
          feature: "J'aimerais ajouter une fonctionnalité qui ",
          look: "J'aimerais changer l'apparence de l'app. ",
          fix: "Quelque chose ne fonctionne pas. Voici ce qui s'est passé : ",
        },
        task: {
          agent: "Modifier l'app",
          plan: "Planifier",
          ask: "Poser une question",
          more: "Plus d'options de tâche",
          title: "Aide pour cette tâche",
          agentHint: "Apporter des modifications à cette app.",
          askHint:
            "Demander une explication ; les autorisations actuelles s'appliquent toujours.",
        },
        progress: {
          needsInput: "Votre réponse est requise",
          needsInputHint:
            "Consultez la question ou la demande d'autorisation dans ce chat.",
          starting: "Démarrage de votre demande",
          working: "Traitement de votre demande",
          stopping: "Arrêt de cette demande",
          failed: "Échec de la demande",
          failedHint:
            "Consultez l'erreur dans ce chat, puis choisissez comment continuer.",
        },
      },
      placeholders: {
        desktop:
          "Écrivez à l'agent, mentionnez des @files ou utilisez /commands et /skills",
        mobile: "Message, @files, /commands",
        fallback: "Message...",
        terminal: "Invite",
      },
      input: {
        terminalAccessibilityLabel: "Prompt du terminal",
      },
      attachments: {
        recentPrompts: "Instructions récentes",
        addImage: "Ajouter une image",
        addMedia: "Ajouter des photos ou vidéos",
        pasteImage: "Coller une image",
        addFile: "Importer un fichier",
        addIssueOrPr: "Ajouter un ticket ou une PR",
        addIssueOrPr_mr: "Ajouter un ticket ou une MR",
        dropImagesHere: "Déposez des images ici",
        dropFilesHere: "Déposez des fichiers ici",
        editQueuedMessage: "Modifier le message en file d’attente",
        sendQueuedMessageNow: "Envoyer maintenant le message en file d’attente",
        openImage: "Ouvrir l’image jointe",
        removeImage: "Retirer l’image jointe",
        removeFile: "Retirer le fichier joint",
        openGithub: "Ouvrir {{kind}} {{number}}",
        removeGithub: "Retirer {{kind}} {{number}}",
        element: "Élément",
        openBrowserElement: "Ouvrir l’élément de navigateur joint",
        removeBrowserElement: "Retirer l’élément de navigateur joint",
        openReview: "Ouvrir la revue jointe",
        removeReview: "Retirer la revue jointe",
      },
      errors: {
        uploadFailed: "Impossible d’importer le fichier",
        fileTooLarge: "{{fileName}} est trop volumineux (maximum {{size}})",
      },
    },
    workspace: {
      fileExplorer: {
        gitStatus: {
          statuses: {
            modified: "Modifié",
            added: "Ajouté",
            deleted: "Supprimé",
            untracked: "Non suivi",
            conflicted: "En conflit",
            renamed: "Renommé",
          },
          directory: "{{count}} fichiers modifiés ; inclut : {{status}}",
          directory_one: "{{count}} fichier modifié ; inclut : {{status}}",
          directory_other: "{{count}} fichiers modifiés ; inclut : {{status}}",
          staleDescription: "{{status}} ; dernier statut Git connu",
          clean: "Aucune modification Git",
          changed: "{{count}} fichiers modifiés",
          changed_one: "{{count}} fichier modifié",
          changed_other: "{{count}} fichiers modifiés",
          states: {
            loading: "Chargement du statut Git…",
            limited:
              "Certaines modifications Git sont indisponibles. Actualisez ou consultez les modifications.",
            unsupported: "Le statut Git est indisponible sur cet ordinateur",
            offline:
              "Le statut Git est indisponible tant que cet ordinateur est hors ligne",
            stale:
              "Affichage du dernier statut Git connu. Actualisez une fois connecté.",
            unavailable:
              "Le statut Git est indisponible. Actualisez pour réessayer.",
            "not-git": "Ce n'est pas un dépôt Git",
          },
        },
        import: {
          drop: "Déposer les fichiers dans {{directory}}",
          progress: "Importation de {{name}}...",
          complete: "{{count}} fichier(s) importé(s). Échecs : {{failed}}.",
          foldersUnsupported:
            "Déposez les fichiers un par un. L'importation de dossiers n'est pas prise en charge (FILE_IMPORT_DIRECTORY_UNSUPPORTED).",
          tooLarge:
            "{{name}} dépasse la limite d'importation de 8 MiB (FILE_IMPORT_TOO_LARGE). Choisissez un fichier plus petit.",
          replaceTitle: "Remplacer le fichier ?",
          replaceMessage: "Remplacer {{path}} par le fichier déposé ?",
          replace: "Remplacer",
          failed: "Impossible d'importer {{name}} ({{code}}).",
          refreshFailed:
            "Les fichiers ont été importés, mais la liste n'a pas pu être actualisée. Utilisez Actualiser (FILE_IMPORT_REFRESH_FAILED).",
        },
      },
      tabs: {
        fallback: {
          newAgent: "Nouvel agent",
          setup: "Configuration",
          workspaceSetup: "Configuration de l’espace de travail",
          terminal: "Terminal",
          browser: "Navigateur",
          preview: "Aperçu",
          remoteDesktop: "Bureau à distance",
          tasks: "Tâches",
          localApps: "Apps sur cet ordinateur",
          agent: "Agent",
          workspace: "Espace de travail",
        },
        menu: {
          copyFilePath: "Copier le chemin du fichier",
        },
        actions: {
          pullRequest: "Pull request",
          terminalProfilesMenu: "Profils de terminal",
          editTerminalProfiles: "Modifier les profils",
        },
        toasts: {
          filePathCopiedLabel: "Chemin du fichier",
        },
      },
      git: {
        reviewBase: {
          title: "Base de comparaison",
          trigger: "Base de comparaison : {{base}}",
          workspace: "Base de l'espace de travail",
          search: "Rechercher dans les branches chargées",
          empty: "Aucune branche chargée ne correspond.",
          loading: "Chargement des branches de comparaison…",
          failed:
            "Les branches de comparaison sont indisponibles. Réessayez ou utilisez la base de l'espace de travail.",
          unsupported:
            "Le choix d'une base de comparaison nécessite une prise en charge à jour des références Git sur cet ordinateur.",
          offline: "Reconnectez-vous pour choisir une base de comparaison.",
          denied:
            "Les branches de comparaison sont indisponibles avec l'accès actuel à cet espace de travail.",
          loadMore: "Charger plus de branches",
          retry: "Réessayer",
          reset: "Utiliser la base de l'espace de travail",
          local: "Branche locale",
          remote: "Branche distante",
          storage: "Ce choix n'a pas pu être mémorisé sur cet appareil.",
          coverage:
            "La recherche porte sur les branches chargées. Chargez-en davantage pour inclure d'autres branches.",
          unavailable:
            "La base de comparaison enregistrée est indisponible sur cet ordinateur. Utilisez la base de l'espace de travail ou choisissez une autre branche.",
        },
        diff: {
          base: "base",
          commits: {
            title: "Commits",
          },
        },
        openInEditor: {
          openFileIn: "Ouvrir {{fileName}} dans {{target}}",
        },
        pr: {
          sections: {
            pipeline: "Pipeline",
          },
          accessibility: {
            checkStatus: {
              manual: "Manuelle",
            },
          },
        },
      },
    },
    panels: {
      repository: {
        currentRepository: "Dépôt actuel",
        repositoryViews: "Vues du dépôt",
        fetchRemote: "Récupérer {{remote}}",
        openRepositoryIn: "Ouvrir le dépôt dans {{target}}",
        openIn: "Ouvrir dans {{target}}",
        noLocalChanges: "Aucune modification locale",
        selectChangedFile: "Sélectionnez un fichier modifié",
        cleanWorktreeHint:
          "Ce worktree ne contient aucune modification non validée. Choisissez la suite.",
        reviewFilesHint:
          "Sélectionnez un fichier à gauche pour examiner ses modifications en cours et indexées.",
        reviewBranch: "Examiner cette branche",
        viewRepositoryFiles: "Afficher les fichiers de votre dépôt",
        openRepositoryOnGitHub: "Ouvrir la page du dépôt sur GitHub",
        viewOnGitHub: "Afficher sur GitHub",
        label: "GitHub",
        subtitle:
          "Modifications, historique, branches, worktrees et pull requests",
        section: "Vue GitHub",
        notGit:
          "Les commandes GitHub nécessitent un dépôt Git. Les fichiers restent disponibles dans l'Explorateur.",
        history: "Historique",
        branches: "Branches",
        worktrees: "Worktrees",
        pullRequest: "Pull request",
        pullRequest_mr: "Merge request",
        changes: "Modifications",
        currentWorktree: "Arbre de travail actuel",
        switchWorktree: "Changer d’arbre de travail : {{name}}",
        openChanges: "Ouvrir les modifications dans l’explorateur",
        changesNeedUpdate:
          "Mettez Amble à jour sur cet ordinateur pour examiner et indexer les fichiers ici. Les modifications restent accessibles dans l’explorateur.",
        repositoryName: "Dépôt",
        currentBranch: "Branche actuelle",
        upToDate: "À jour avec {{upstream}}",
        selectCommit: "Sélectionnez un commit",
        selectCommitHint:
          "Choisissez un commit dans l'historique pour examiner ses modifications.",
        loading: "Chargement du dépôt…",
        retry: "Réessayer",
        refresh: "Actualiser",
        gitActions: "Actions Git",
        help: {
          action: "Aide",
          title: "Aide Git",
          back: "Retour au dépôt",
          allTopics: "Tous les sujets",
          search: "Rechercher dans l'aide Git",
          noResults:
            "Aucun sujet ne correspond. Essayez une commande Git ou une expression plus courte.",
          language:
            "Les guides Git sont actuellement en anglais. Les exemples expliquent des commandes de terminal ; ils ne les exécutent pas.",
          inAmble: "Dans Amble",
          howTo: "Mode d'emploi",
          examples: "Exemples de terminal",
          exampleHint:
            "Remplacez les chemins, branches et noms de commit d'exemple. Lisez les étapes avant d'utiliser une commande.",
          caution: "Avant de continuer",
          manual: "Ouvrir le manuel Git",
          related: "Sujets associés",
          loading: "Chargement de l'aide Git…",
        },
        offline:
          "Ordinateur déconnecté. Affichage des dernières données connues du dépôt.",
        statusError:
          "Impossible de charger le statut du dépôt. Utilisez Actualiser pour réessayer.",
        detachedHead: "HEAD détaché",
        uncommitted: "Modifications non validées",
        syncStatus:
          "{{ahead}} en avance · {{behind}} en retard sur {{upstream}}",
        current: "Actuelle",
        historyTitle: "Historique des commits",
        searchHistory: "Rechercher des commits par message, auteur ou SHA",
        searchCommits: "Rechercher des commits",
        clearSearch: "Effacer la recherche",
        recent: "Historique récent",
        ahead: "En avance sur la base",
        onBase: "Sur la base",
        onBaseBranch: "Sur {{branch}}",
        openCommit: "Ouvrir le commit",
        changedFiles: "{{count}} fichiers modifiés",
        unpushed: "Non poussé",
        local: "Local",
        remote: "Distant",
        branchSync: "{{ahead}} en avance · {{behind}} en retard sur le distant",
        noCommits: "Aucun commit ne correspond à cette vue.",
        historyLimit:
          "Commits en avance sur la base et les 10 commits de base les plus récents.",
        historyUnsupported:
          "Mettez à jour l'ordinateur pour afficher l'historique des commits.",
        historyError: "Impossible de charger l'historique des commits.",
        switchBranch: "Changer de branche",
        searchBranches: "Rechercher des branches locales et distantes",
        searchBranchesShort: "Rechercher des branches",
        noBranches: "Aucune branche correspondante.",
        branchesError: "Impossible de charger les branches.",
        branchLimit:
          "200 résultats maximum. Lancez une recherche pour trouver une autre branche.",
        archivesShow: "Espaces archivés",
        archivesBack: "Espaces actifs",
        archivesRecovery:
          "Ouvrez un espace archivé pour examiner sa récupération. La restauration exige une action explicite ; les modifications non validées supprimées sont irrécupérables.",
        archivesEmpty: "Aucun espace archivé sur cette page.",
        archivesOpen: "Examiner la récupération",
        archivesOpenNamed: "Examiner la récupération de {{name}}",
        archivesPrevious: "Page précédente",
        archivesNext: "Page suivante",
        archivesArchive: "Archiver l’espace…",
        archivesArchiveNamed: "Archiver {{name}}",
        archivesArchiveUnavailable:
          "L’archivage nécessite un worktree lié présent, géré, déverrouillé et examiné.",
        worktreesTitle: "Worktrees Amble",
        worktreesScope:
          "Espaces de travail de ce projet enregistrés dans Amble sur cet ordinateur.",
        worktree: "Worktree",
        localCheckout: "Espace de travail local",
        newWorkspace: "Nouveau",
        open: "Ouvrir",
        dependencyAlerts: "Alertes de dépendances",
        plugin: {
          "not-installed":
            "Le panneau GitHub est un plugin qui n’est pas installé sur cet ordinateur.",
          disabled: "Le plugin du panneau GitHub est installé mais désactivé.",
          failed: "Le plugin du panneau GitHub n’a pas pu démarrer.",
          unknown:
            "Amble ne peut pas confirmer que le plugin du panneau GitHub est installé.",
        },
      },
      pullRequest: {
        label: "Pull request",
      },
      diff: {
        diffLabel: "Diff",
      },
    },
    review: {
      structured: {
        title: "Progression de la revue",
        summary: "{{reviewed}} fichiers examinés sur {{total}}",
        open: "Outils de revue",
        suggest: "Suggérer un remplacement",
        replacement: "Code de remplacement",
        original: "Original examiné",
        endLine: "Dernière ligne",
        note: "Note de revue",
        save: "Enregistrer la suggestion",
        edit: "Modifier la suggestion",
        current: "Révision actuelle",
        stale: "Suggestion obsolète",
        unavailable: "Révision indisponible",
        unavailableHint:
          "Reconnectez-vous à un hôte qui fournit les révisions de revue.",
        filteredHint:
          "Affichez les modifications d'espaces pour marquer les fichiers comme examinés.",
        partialHint:
          "La progression de la revue est indisponible tant que cette comparaison est en cours de chargement, incomplète ou en échec.",
        staleHint:
          "La version examinée a changé. Cette suggestion est conservée dans vos brouillons et exclue des retours.",
        rangeHint:
          "Choisissez jusqu'à 200 lignes visibles consécutives du côté nouveau.",
        artifactHint:
          "L'enregistrement ajoute une suggestion de revue. Aucun fichier n'est modifié.",
        mark: "Marquer comme examiné",
        reviewed: "Examiné",
        empty: "Aucun fichier à examiner",
        staleCount: "{{count}} suggestions à examiner",
        tooLong: "Le code de remplacement est trop long.",
        invalidRange: "Choisissez une plage de lignes visibles valide.",
        progressHint:
          "Les marques de revue ne s'appliquent qu'à cette révision de la comparaison.",
      },
    },
    settings: {
      general: {
        accountListSync: {
          label: "Synchroniser les listes de chats et d'espaces de travail",
          description:
            "Synchronise vos chats, épingles et barre latérale entre appareils.",
          offEffect:
            "La désactivation de la synchronisation conserve les listes actuelles ici. Les autres appareils ne sont pas affectés.",
          "signed-out":
            "Connectez-vous pour synchroniser les éléments épinglés et l'ordre des listes. Les onglets de chat se synchronisent via les hôtes connectés.",
          disabled:
            "Désactivée sur cet appareil. Vos autres appareils ne sont pas affectés.",
          syncing: "Synchronisation…",
          synced: "À jour",
          unavailable:
            "Synchronisation impossible pour le moment. Les modifications restent sur cet appareil ; continuez à travailler en local.",
          capacity: "Stockage de synchro plein. Les changements restent ici.",
          storageFull:
            "Le stockage des listes est plein sur cet appareil. Les modifications ne sont pas enregistrées ; gardez Amble ouvert.",
          storageFailed:
            "Impossible d'enregistrer les modifications des listes de chats et d'espaces de travail sur cet appareil. Gardez Amble ouvert pour les conserver.",
        },
      },
    },
    chrome: {
      remoteDesktop: "Bureau à distance",
      workspaceTools: "Outils de l'espace de travail",
      managePreviews: "Gérer les aperçus de l'app",
      reviewChanges: "Examiner les modifications",
      appControls: "Commandes de l'app",
      runApp: "Lancer l'app",
      openingApp: "Ouverture de l'app...",
      refreshScripts: "Actualiser les scripts",
      refreshingScripts: "Actualisation des scripts…",
      editScripts: "Modifier les scripts",
      scriptCompleted: "Terminé",
      scriptStopped: "Arrêté",
      viewErrorTimeline: "Afficher la chronologie des erreurs et le terminal",
      viewRunTimeline: "Afficher la chronologie d'exécution et le terminal",
      openNamedInStudio: "Ouvrir {{name}} dans Studio",
      openInStudio: "Ouvrir dans Studio",
      askAgentFix: "Demander à l'agent de corriger {{name}}",
      failureResponsibility: "Responsabilité de l'échec",
      failureResponsibilityFor: "Responsabilité de l'échec pour {{name}}",
      runScript: "Exécuter {{name}}",
      appService: "Service de l'app",
      command: "Commande",
      workspaceLocation: "Emplacement de l'espace de travail",
      computer: "Ordinateur",
      projectComputerLabel: "Projet {{project}}, ordinateur {{computer}}",
      unknownProject: "Projet inconnu",
      projectComputerHint:
        "Afficher les noms complets du projet et de l'ordinateur",
      agentRunning: "Agent en cours d'exécution",
    },
    nav: {
      app: "App",
      desktop: "Bureau",
      agent: "Agent",
    },
    tools: {
      backToWorkspace: "Retour à l'espace de travail",
      workspaceUnavailable:
        "L'espace de travail est indisponible. Retournez à Projets pour vérifier cet ordinateur.",
      tool: "Outil",
      selectTool: "Sélectionnez un outil",
      noTools: "Aucun outil d'espace de travail disponible",
      requiresNewer:
        "Les outils de l'espace de travail nécessitent un hôte Amble plus récent et l'accès approprié.",
      names: {
        tasks: "Tâches",
        board: "Tableau de l'espace de travail",
        environments: "Environnement de développement (expérimental)",
        cleanup: "Nettoyage de l'espace de travail",
      },
    },
    modes: {
      agent: {
        label: "Agent",
        description: "Apporte des modifications et mène la tâche à terme.",
      },
      plan: {
        label: "Plan",
        description: "Explore l’approche et produis un plan.",
      },
      debug: {
        label: "Débogage",
        description: "Analyse un problème, corrige sa cause et vérifie.",
      },
      multitask: {
        label: "Multitâche",
        description: "Répartis le travail entre des agents en parallèle.",
      },
      ask: {
        label: "Question",
        description: "Pose des questions et obtiens des explications.",
      },
      orchestrate: {
        label: "Orchestration",
        description:
          "Répartis le travail : ici, entre ordinateurs ou avec un modèle distant.",
      },
      manager: {
        label: "Gestionnaire",
        description:
          "Propose un travail délimité, coordonne des spécialistes et passe en revue les résultats.",
      },
      title: "Mode de tâche",
      accessibility: "Mode de tâche : {{mode}}",
    },
  },
  ja: {
    composer: {
      fileFreshness: {
        capture: "ファイルをキャプチャ",
        check: "変更を確認",
        checkAgain: "再確認",
        retry: "再試行",
        review: "変更をレビュー",
        hideReview: "変更を非表示",
        refresh: "最新版を添付",
        captured: "キャプチャ済みの添付ファイル",
        latest: "最後に確認したファイル",
        disabled:
          "コンピューターに接続し、現在の送信が完了するとファイルを確認できます。",
        badge: {
          reference: "パスのみ",
          captured: "{{time}}にテキストをキャプチャ",
          checking: "確認中…",
          capturing: "キャプチャ中…",
          current: "前回の確認時から変更なし",
          changed: "キャプチャ後に変更あり",
          scopeChanged: "別のワークスペースのファイル",
          unsupported: "テキストをキャプチャできません",
          unavailable: "ファイルを読み取れません",
        },
        hint: {
          keepsCapture:
            "{{time}}にキャプチャしたテキストが添付されたままになります。",
          pathOnly: "ファイルのパスのみが送信されます。",
          changed:
            "最新版を添付するまで、メッセージには{{time}}にキャプチャしたテキストが送信されます。",
          scopeChanged:
            "別のコンピューターまたはワークスペースでキャプチャされています。削除して、このワークスペースからファイルを添付してください。",
          unsupported:
            "このワークスペースでは、256 KiBまでのUTF-8テキストファイルをキャプチャできます。",
          unavailable:
            "接続状況と、このプロジェクトへのアクセス権を確認してください。",
        },
        view: {
          changes: "変更",
          captured: "キャプチャ済み",
          latest: "最新",
        },
        comparison: {
          checkAgainLabel: "添付ファイルを変更せずにファイルを再確認",
          tooLarge:
            "サイズが大きすぎて行単位で比較できません。各バージョンを全文表示します。",
          lineEndings:
            "改行コードのみが変更されています。正確なバージョンを比較してください。",
          statsLabel: "{{added}}行追加、{{removed}}行削除",
          refreshHint:
            "ファイルを再読み込みして、キャプチャしたテキストを置き換えます。メッセージとファイルはそのままです。",
        },
      },
      guided: {
        title: "何を変更しますか?",
        screenshotHint:
          "スクリーンショットを追加すると、イメージが伝わります。",
        starters: {
          feature: "機能を追加",
          look: "見た目を変更",
          fix: "問題を修正",
        },
        starterDrafts: {
          feature: "次のような機能を追加したいです: ",
          look: "アプリの見た目を変更したいです。",
          fix: "うまく動作しません。状況は次のとおりです: ",
        },
        task: {
          agent: "アプリを変更",
          plan: "計画",
          ask: "質問する",
          more: "その他のタスクオプション",
          title: "このタスクをサポート",
          agentHint: "このアプリに変更を加えます。",
          askHint: "説明を求めます。現在の権限は引き続き適用されます。",
        },
        progress: {
          needsInput: "入力が必要です",
          needsInputHint:
            "このチャットの質問または権限リクエストを確認してください。",
          starting: "リクエストを開始しています",
          working: "リクエストを処理しています",
          stopping: "このリクエストを停止しています",
          failed: "リクエストに失敗しました",
          failedHint:
            "このチャットのエラーを確認して、続行方法を選択してください。",
        },
      },
      placeholders: {
        desktop:
          "エージェントにメッセージを送信、@filesでファイルを指定、/commandsや/skillsを使用",
        mobile: "メッセージ、@files、/commands",
        fallback: "メッセージ...",
        terminal: "プロンプト",
      },
      input: {
        terminalAccessibilityLabel: "ターミナルプロンプト",
      },
      attachments: {
        recentPrompts: "最近のプロンプト",
        addImage: "画像を追加",
        addMedia: "写真や動画を追加",
        pasteImage: "画像を貼り付け",
        addFile: "ファイルをアップロード",
        addIssueOrPr: "イシューまたはPRを追加",
        addIssueOrPr_mr: "イシューまたはMRを追加",
        dropImagesHere: "ここに画像をドロップ",
        dropFilesHere: "ここにファイルをドロップ",
        editQueuedMessage: "キューに入れたメッセージを編集",
        sendQueuedMessageNow: "キューに入れたメッセージを今すぐ送信",
        openImage: "画像添付ファイルを開く",
        removeImage: "画像添付ファイルを削除",
        removeFile: "ファイル添付ファイルを削除",
        openGithub: "{{kind}} {{number}}を開く",
        removeGithub: "{{kind}} {{number}}を削除",
        element: "要素",
        openBrowserElement: "ブラウザ要素の添付ファイルを開く",
        removeBrowserElement: "ブラウザ要素の添付ファイルを削除",
        openReview: "レビュー添付ファイルを開く",
        removeReview: "レビュー添付ファイルを削除",
      },
      errors: {
        uploadFailed: "ファイルのアップロードに失敗しました",
        fileTooLarge: "{{fileName}}が大きすぎます（最大{{size}}）",
      },
    },
    workspace: {
      fileExplorer: {
        gitStatus: {
          statuses: {
            modified: "変更済み",
            added: "追加済み",
            deleted: "削除済み",
            untracked: "未追跡",
            conflicted: "競合",
            renamed: "名前変更済み",
          },
          directory: "変更されたファイル{{count}}件、{{status}}を含む",
          directory_one: "変更されたファイル{{count}}件、{{status}}を含む",
          directory_other: "変更されたファイル{{count}}件、{{status}}を含む",
          staleDescription: "{{status}}、最後に確認したGitステータス",
          clean: "Gitの変更なし",
          changed: "変更されたファイル{{count}}件",
          changed_one: "変更されたファイル{{count}}件",
          changed_other: "変更されたファイル{{count}}件",
          states: {
            loading: "Gitステータスを読み込み中…",
            limited:
              "一部のGitの変更を表示できません。更新するか、変更を表示してください。",
            unsupported: "このコンピューターではGitステータスを利用できません",
            offline:
              "このコンピューターがオフラインのため、Gitステータスを利用できません",
            stale:
              "最後に確認したGitステータスを表示しています。接続後に更新してください。",
            unavailable:
              "Gitステータスを利用できません。更新して再試行してください。",
            "not-git": "Gitリポジトリではありません",
          },
        },
        import: {
          drop: "ファイルを{{directory}}にドロップ",
          progress: "{{name}}をインポート中...",
          complete:
            "{{count}}件のファイルをインポートしました。失敗: {{failed}}件。",
          foldersUnsupported:
            "ファイルを個別にドロップしてください。フォルダーのインポートには対応していません (FILE_IMPORT_DIRECTORY_UNSUPPORTED)。",
          tooLarge:
            "{{name}}がインポート上限の8 MiBを超えています (FILE_IMPORT_TOO_LARGE)。より小さいファイルを選択してください。",
          replaceTitle: "ファイルを置き換えますか?",
          replaceMessage: "{{path}}をドロップしたファイルで置き換えますか?",
          replace: "置き換え",
          failed: "{{name}}をインポートできませんでした ({{code}})。",
          refreshFailed:
            "ファイルはインポートされましたが、一覧を更新できませんでした。「更新」を使用してください (FILE_IMPORT_REFRESH_FAILED)。",
        },
      },
      tabs: {
        fallback: {
          newAgent: "新しいエージェント",
          setup: "セットアップ",
          workspaceSetup: "ワークスペースセットアップ",
          terminal: "ターミナル",
          browser: "ブラウザ",
          preview: "プレビュー",
          remoteDesktop: "リモートデスクトップ",
          tasks: "タスク",
          localApps: "このコンピューターのアプリ",
          agent: "エージェント",
          workspace: "ワークスペース",
        },
        menu: {
          copyFilePath: "ファイルパスをコピー",
        },
        actions: {
          pullRequest: "プルリクエスト",
          terminalProfilesMenu: "ターミナルプロファイル",
          editTerminalProfiles: "プロファイルを編集",
        },
        toasts: {
          filePathCopiedLabel: "ファイルパス",
        },
      },
      git: {
        reviewBase: {
          title: "比較元",
          trigger: "比較元: {{base}}",
          workspace: "ワークスペースのベース",
          search: "読み込み済みのブランチを検索",
          empty: "一致する読み込み済みブランチはありません。",
          loading: "比較用ブランチを読み込み中…",
          failed:
            "比較用ブランチを利用できません。再試行するか、ワークスペースのベースを使用してください。",
          unsupported:
            "比較元を選択するには、このコンピューターでGit参照の最新サポートが必要です。",
          offline: "比較元を選択するには再接続してください。",
          denied:
            "このワークスペースへのアクセス権では、比較用ブランチを利用できません。",
          loadMore: "ブランチをさらに読み込む",
          retry: "再試行",
          reset: "ワークスペースのベースを使用",
          local: "ローカルブランチ",
          remote: "リモートブランチ",
          storage: "この選択をこのデバイスに保存できませんでした。",
          coverage:
            "検索対象は読み込み済みのブランチです。さらに読み込むと、追加のブランチも対象になります。",
          unavailable:
            "保存された比較元はこのコンピューターでは利用できません。ワークスペースのベースを使用するか、別のブランチを選択してください。",
        },
        diff: {
          base: "ベース",
          commits: {
            title: "コミット",
          },
        },
        openInEditor: {
          openFileIn: "{{target}}で{{fileName}}を開く",
        },
        pr: {
          sections: {
            pipeline: "パイプライン",
          },
          accessibility: {
            checkStatus: {
              manual: "手動",
            },
          },
        },
      },
    },
    panels: {
      repository: {
        currentRepository: "現在のリポジトリ",
        repositoryViews: "リポジトリビュー",
        fetchRemote: "{{remote}}をフェッチ",
        openRepositoryIn: "リポジトリを{{target}}で開く",
        openIn: "{{target}}で開く",
        noLocalChanges: "ローカルの変更なし",
        selectChangedFile: "変更されたファイルを選択",
        cleanWorktreeHint:
          "このワークツリーにコミットされていない変更はありません。次の操作を選択してください。",
        reviewFilesHint:
          "左側のファイルを選択すると、作業中およびステージ済みの変更をレビューできます。",
        reviewBranch: "このブランチをレビュー",
        viewRepositoryFiles: "リポジトリのファイルを表示",
        openRepositoryOnGitHub: "GitHubでリポジトリのページを開く",
        viewOnGitHub: "GitHubで表示",
        label: "GitHub",
        subtitle: "変更、履歴、ブランチ、ワークツリー、プルリクエスト",
        section: "GitHubビュー",
        notGit:
          "GitHubの操作にはGitリポジトリが必要です。ファイルはエクスプローラーから引き続き利用できます。",
        history: "履歴",
        branches: "ブランチ",
        worktrees: "ワークツリー",
        pullRequest: "プルリクエスト",
        pullRequest_mr: "マージリクエスト",
        changes: "変更",
        currentWorktree: "現在のワークツリー",
        switchWorktree: "ワークツリーを切り替え: {{name}}",
        openChanges: "エクスプローラーで変更を開く",
        changesNeedUpdate:
          "このコンピューターのAmbleを更新すると、ここでファイルの確認とステージングができます。変更は引き続きエクスプローラーで確認できます。",
        repositoryName: "リポジトリ",
        currentBranch: "現在のブランチ",
        upToDate: "{{upstream}}と同期済み",
        selectCommit: "コミットを選択",
        selectCommitHint:
          "履歴からコミットを選択すると、その変更をレビューできます。",
        loading: "リポジトリを読み込み中…",
        retry: "再試行",
        refresh: "更新",
        gitActions: "Gitアクション",
        help: {
          action: "ヘルプ",
          title: "Gitヘルプ",
          back: "リポジトリに戻る",
          allTopics: "すべてのトピック",
          search: "Gitヘルプを検索",
          noResults:
            "一致するトピックはありません。Gitコマンドや、より短い語句をお試しください。",
          language:
            "Gitガイドは現在英語のみです。例はターミナルコマンドの説明であり、実行されるものではありません。",
          inAmble: "Ambleでの操作",
          howTo: "使い方",
          examples: "ターミナルでの例",
          exampleHint:
            "例のパス、ブランチ、コミット名は置き換えてください。コマンドを使う前に手順をよくお読みください。",
          caution: "続行する前に",
          manual: "Gitマニュアルを開く",
          related: "関連トピック",
          loading: "Gitヘルプを読み込み中…",
        },
        offline:
          "コンピューターの接続が切断されました。最後に取得したリポジトリのデータを表示しています。",
        statusError:
          "リポジトリのステータスを読み込めませんでした。「更新」で再試行してください。",
        detachedHead: "デタッチされたHEAD",
        uncommitted: "コミットされていない変更",
        syncStatus: "{{upstream}}より{{ahead}}進み · {{behind}}遅れ",
        current: "現在",
        historyTitle: "コミット履歴",
        searchHistory: "メッセージ、作成者、SHAでコミットを検索",
        searchCommits: "コミットを検索",
        clearSearch: "検索をクリア",
        recent: "最近の履歴",
        ahead: "ベースより先行",
        onBase: "ベース上",
        onBaseBranch: "{{branch}}上",
        openCommit: "コミットを開く",
        changedFiles: "変更されたファイル{{count}}件",
        unpushed: "未プッシュ",
        local: "ローカル",
        remote: "リモート",
        branchSync: "リモートより{{ahead}}進み · {{behind}}遅れ",
        noCommits: "このビューに一致するコミットはありません。",
        historyLimit:
          "ベースより先行するコミットと、ベースの直近10件のコミット。",
        historyUnsupported:
          "コミット履歴を表示するには、コンピューターを更新してください。",
        historyError: "コミット履歴を読み込めませんでした。",
        switchBranch: "ブランチを切り替え",
        searchBranches: "ローカルとリモートのブランチを検索",
        searchBranchesShort: "ブランチを検索",
        noBranches: "一致するブランチはありません。",
        branchesError: "ブランチを読み込めませんでした。",
        branchLimit:
          "最大200件まで表示します。他のブランチは検索してください。",
        archivesShow: "アーカイブ済みワークスペース",
        archivesBack: "有効なワークスペース",
        archivesRecovery:
          "アーカイブ済みワークスペースを開いて復元方法を確認します。復元には明示的な操作が必要です。削除された未コミットの変更は復元できません。",
        archivesEmpty: "このページにアーカイブ済みワークスペースはありません。",
        archivesOpen: "復元方法を確認",
        archivesOpenNamed: "{{name}}の復元方法を確認",
        archivesPrevious: "前のページ",
        archivesNext: "次のページ",
        archivesArchive: "ワークスペースをアーカイブ…",
        archivesArchiveNamed: "{{name}}をアーカイブ",
        archivesArchiveUnavailable:
          "アーカイブするには、存在する管理対象のロックされていないリンク済みworktreeを確認してください。",
        worktreesTitle: "Ambleのワークツリー",
        worktreesScope:
          "このコンピューターのAmbleに登録されている、このプロジェクトのワークスペースです。",
        worktree: "ワークツリー",
        localCheckout: "ローカルワークスペース",
        newWorkspace: "新規",
        open: "開く",
        dependencyAlerts: "依存関係のアラート",
        plugin: {
          "not-installed":
            "GitHub パネルはプラグインで、このコンピューターにはインストールされていません。",
          disabled:
            "GitHub パネルのプラグインはインストールされていますが、無効です。",
          failed: "GitHub パネルのプラグインを起動できませんでした。",
          unknown:
            "GitHub パネルのプラグインがインストールされているか、Amble では確認できません。",
        },
      },
      pullRequest: {
        label: "プルリクエスト",
      },
      diff: {
        diffLabel: "差分",
      },
    },
    review: {
      structured: {
        title: "レビューの進捗",
        summary: "{{total}}件中{{reviewed}}件のファイルをレビュー済み",
        open: "レビューツール",
        suggest: "置き換えを提案",
        replacement: "置き換え後のコード",
        original: "レビュー対象の元のコード",
        endLine: "最終行",
        note: "レビューメモ",
        save: "提案を保存",
        edit: "提案を編集",
        current: "現在のリビジョン",
        stale: "古くなった提案",
        unavailable: "リビジョンを利用できません",
        unavailableHint:
          "レビュー用リビジョンを提供するホストに再接続してください。",
        filteredHint:
          "空白の変更を表示すると、ファイルをレビュー済みにできます。",
        partialHint:
          "この比較の読み込み中、不完全な場合、または失敗した場合は、レビューの進捗を利用できません。",
        staleHint:
          "レビューしたバージョンが変更されました。この提案は下書きに保持され、フィードバックには含まれません。",
        rangeHint:
          "新しい側で表示されている連続した行を最大200行まで選択してください。",
        artifactHint:
          "保存するとレビューの提案が追加されます。ファイルは変更されません。",
        mark: "レビュー済みにする",
        reviewed: "レビュー済み",
        empty: "レビュー可能なファイルなし",
        staleCount: "確認が必要な提案が{{count}}件あります",
        tooLong: "置き換え後のコードが長すぎます。",
        invalidRange: "表示されている有効な行範囲を選択してください。",
        progressHint:
          "レビュー済みの印は、この比較リビジョンにのみ適用されます。",
      },
    },
    settings: {
      general: {
        accountListSync: {
          label: "チャットとワークスペースの一覧を同期",
          description:
            "チャット、ピン留め、サイドバーの配置をデバイス間で同期します。",
          offEffect:
            "同期をオフにしても、現在の一覧はここに残ります。他のデバイスには影響しません。",
          "signed-out":
            "サインインすると、ピン留めと一覧の順序を同期できます。チャットタブは接続済みのホスト経由で同期されます。",
          disabled: "このデバイスではオフです。他のデバイスには影響しません。",
          syncing: "同期中…",
          synced: "最新の状態",
          unavailable:
            "現在同期できません。変更はこのデバイスに保持されます。ローカルで作業を続けてください。",
          capacity:
            "同期ストレージがいっぱいです。新しい変更はこのデバイスに残ります。",
          storageFull:
            "このデバイスの一覧用ストレージがいっぱいです。変更は保存されていません。Ambleを開いたままにしてください。",
          storageFailed:
            "チャットとワークスペースの一覧の変更をこのデバイスに保存できませんでした。変更を保持するため、Ambleを開いたままにしてください。",
        },
      },
    },
    chrome: {
      remoteDesktop: "リモートデスクトップ",
      workspaceTools: "ワークスペースツール",
      managePreviews: "アプリのプレビューを管理",
      reviewChanges: "変更をレビュー",
      appControls: "アプリのコントロール",
      runApp: "アプリを実行",
      openingApp: "アプリを開いています...",
      refreshScripts: "スクリプトを更新",
      refreshingScripts: "スクリプトを更新中…",
      editScripts: "スクリプトを編集",
      scriptCompleted: "完了",
      scriptStopped: "停止",
      viewErrorTimeline: "エラーのタイムラインとターミナルを表示",
      viewRunTimeline: "実行のタイムラインとターミナルを表示",
      openNamedInStudio: "{{name}}をStudioで開く",
      openInStudio: "Studioで開く",
      askAgentFix: "エージェントに{{name}}の修正を依頼",
      failureResponsibility: "障害の担当",
      failureResponsibilityFor: "{{name}}の障害の担当",
      runScript: "{{name}}を実行",
      appService: "アプリサービス",
      command: "コマンド",
      workspaceLocation: "ワークスペースの場所",
      computer: "コンピューター",
      projectComputerLabel:
        "プロジェクト{{project}}、コンピューター{{computer}}",
      unknownProject: "不明なプロジェクト",
      projectComputerHint: "プロジェクト名とコンピューター名をすべて表示",
      agentRunning: "エージェント実行中",
    },
    nav: {
      app: "アプリ",
      desktop: "デスクトップ",
      agent: "エージェント",
    },
    tools: {
      backToWorkspace: "ワークスペースに戻る",
      workspaceUnavailable:
        "ワークスペースを利用できません。プロジェクトに戻って、このコンピューターを確認してください。",
      tool: "ツール",
      selectTool: "ツールを選択",
      noTools: "利用できるワークスペースツールはありません",
      requiresNewer:
        "ワークスペースツールには、新しいバージョンのAmbleホストと適切なアクセス権が必要です。",
      names: {
        tasks: "タスク",
        board: "ワークスペースボード",
        environments: "開発環境 (試験運用)",
        cleanup: "ワークスペースのクリーンアップ",
      },
    },
    modes: {
      agent: {
        label: "エージェント",
        description: "変更を加えてタスクを最後まで進めます。",
      },
      plan: {
        label: "計画",
        description: "方針を検討し、計画を作成します。",
      },
      debug: {
        label: "デバッグ",
        description: "問題を調査し、原因を修正して検証します。",
      },
      multitask: {
        label: "マルチタスク",
        description: "作業を並列のエージェントに分担します。",
      },
      ask: {
        label: "質問",
        description: "質問して説明を受けます。",
      },
      orchestrate: {
        label: "オーケストレーション",
        description:
          "作業を分担します。ここで、複数のコンピューターで、またはリモートモデルで。",
      },
      manager: {
        label: "マネージャー",
        description:
          "範囲を絞った作業を提案し、専門エージェントを調整して結果をレビューします。",
      },
      title: "タスクモード",
      accessibility: "タスクモード: {{mode}}",
    },
  },
  ko: {
    composer: {
      fileFreshness: {
        capture: "파일 캡처",
        check: "변경 사항 확인",
        checkAgain: "다시 확인",
        retry: "다시 시도",
        review: "변경 사항 검토",
        hideReview: "변경 사항 숨기기",
        refresh: "최신 버전 첨부",
        captured: "캡처된 첨부 파일",
        latest: "마지막으로 확인한 파일",
        disabled:
          "컴퓨터에 연결하고 현재 전송이 끝나면 파일을 확인할 수 있어요.",
        badge: {
          reference: "경로만",
          captured: "{{time}}에 텍스트 캡처됨",
          checking: "확인 중…",
          capturing: "캡처 중…",
          current: "마지막 확인 이후 변경 없음",
          changed: "캡처 이후 변경됨",
          scopeChanged: "다른 워크스페이스의 파일",
          unsupported: "텍스트를 캡처할 수 없음",
          unavailable: "파일을 읽을 수 없음",
        },
        hint: {
          keepsCapture: "{{time}}에 캡처한 텍스트가 계속 첨부돼요.",
          pathOnly: "파일 경로만 전송돼요.",
          changed:
            "최신 버전을 첨부하기 전까지는 {{time}}에 캡처한 텍스트가 메시지와 함께 전송돼요.",
          scopeChanged:
            "다른 컴퓨터 또는 워크스페이스에서 캡처되었어요. 삭제한 후 이 워크스페이스에서 파일을 첨부해 주세요.",
          unsupported:
            "이 워크스페이스에서는 최대 256 KiB의 UTF-8 텍스트 파일을 캡처할 수 있어요.",
          unavailable:
            "연결 상태와 이 프로젝트에 대한 액세스 권한을 확인해 주세요.",
        },
        view: {
          changes: "변경 사항",
          captured: "캡처됨",
          latest: "최신",
        },
        comparison: {
          checkAgainLabel: "첨부 파일은 그대로 두고 파일 다시 확인",
          tooLarge:
            "너무 커서 줄 단위로 비교할 수 없어요. 각 버전을 전체 표시해요.",
          lineEndings:
            "줄 끝 문자만 변경되었어요. 정확한 버전을 비교해 보세요.",
          statsLabel: "{{added}}줄 추가, {{removed}}줄 삭제",
          refreshHint:
            "파일을 다시 읽어 캡처된 텍스트를 바꿔요. 메시지와 파일은 그대로 유지돼요.",
        },
      },
      guided: {
        title: "무엇을 변경할까요?",
        screenshotHint: "스크린샷을 추가하면 원하는 내용을 보여 줄 수 있어요.",
        starters: {
          feature: "기능 추가",
          look: "디자인 변경",
          fix: "문제 해결",
        },
        starterDrafts: {
          feature: "이런 기능을 추가하고 싶어요: ",
          look: "앱의 디자인을 바꾸고 싶어요. ",
          fix: "제대로 작동하지 않아요. 상황은 이래요: ",
        },
        task: {
          agent: "앱 변경",
          plan: "계획",
          ask: "질문하기",
          more: "작업 옵션 더 보기",
          title: "이 작업 도움받기",
          agentHint: "이 앱을 변경해요.",
          askHint: "설명을 요청해요. 현재 권한은 그대로 적용돼요.",
        },
        progress: {
          needsInput: "입력이 필요해요",
          needsInputHint: "이 채팅의 질문 또는 권한 요청을 확인해 주세요.",
          starting: "요청을 시작하는 중",
          working: "요청을 처리하는 중",
          stopping: "이 요청을 중지하는 중",
          failed: "요청 실패",
          failedHint:
            "이 채팅에서 오류를 확인한 후 계속할 방법을 선택해 주세요.",
        },
      },
      placeholders: {
        desktop:
          "에이전트에게 메시지 보내기, @files로 파일 지정, /commands와 /skills 사용",
        mobile: "메시지, @files, /commands",
        fallback: "메시지...",
        terminal: "프롬프트",
      },
      input: {
        terminalAccessibilityLabel: "터미널 프롬프트",
      },
      attachments: {
        recentPrompts: "최근 프롬프트",
        addImage: "이미지 추가",
        addMedia: "사진 또는 동영상 추가",
        pasteImage: "이미지 붙여넣기",
        addFile: "파일 업로드",
        addIssueOrPr: "이슈 또는 PR 추가",
        addIssueOrPr_mr: "이슈 또는 MR 추가",
        dropImagesHere: "여기에 이미지를 끌어다 놓으세요",
        dropFilesHere: "여기에 파일을 끌어다 놓으세요",
        editQueuedMessage: "대기 중인 메시지 편집",
        sendQueuedMessageNow: "대기 중인 메시지 지금 보내기",
        openImage: "이미지 첨부 열기",
        removeImage: "이미지 첨부 제거",
        removeFile: "파일 첨부 제거",
        openGithub: "{{kind}} {{number}} 열기",
        removeGithub: "{{kind}} {{number}} 제거",
        element: "요소",
        openBrowserElement: "브라우저 요소 첨부 열기",
        removeBrowserElement: "브라우저 요소 첨부 제거",
        openReview: "리뷰 첨부 열기",
        removeReview: "리뷰 첨부 제거",
      },
      errors: {
        uploadFailed: "파일을 업로드하지 못했습니다",
        fileTooLarge: "{{fileName}}이(가) 너무 큽니다 (최대 {{size}})",
      },
    },
    workspace: {
      fileExplorer: {
        gitStatus: {
          statuses: {
            modified: "수정됨",
            added: "추가됨",
            deleted: "삭제됨",
            untracked: "추적 안 됨",
            conflicted: "충돌",
            renamed: "이름 변경됨",
          },
          directory: "변경된 파일 {{count}}개, {{status}} 포함",
          directory_one: "변경된 파일 {{count}}개, {{status}} 포함",
          directory_other: "변경된 파일 {{count}}개, {{status}} 포함",
          staleDescription: "{{status}}, 마지막으로 확인한 Git 상태",
          clean: "Git 변경 사항 없음",
          changed: "변경된 파일 {{count}}개",
          changed_one: "변경된 파일 {{count}}개",
          changed_other: "변경된 파일 {{count}}개",
          states: {
            loading: "Git 상태 불러오는 중…",
            limited:
              "일부 Git 변경 사항을 표시할 수 없어요. 새로고침하거나 변경 사항을 확인해 주세요.",
            unsupported: "이 컴퓨터에서는 Git 상태를 사용할 수 없어요",
            offline: "이 컴퓨터가 오프라인이라 Git 상태를 사용할 수 없어요",
            stale:
              "마지막으로 확인한 Git 상태를 표시하고 있어요. 연결되면 새로고침해 주세요.",
            unavailable:
              "Git 상태를 사용할 수 없어요. 새로고침하여 다시 시도해 주세요.",
            "not-git": "Git 저장소가 아님",
          },
        },
        import: {
          drop: "{{directory}}에 파일 놓기",
          progress: "{{name}} 가져오는 중...",
          complete: "파일 {{count}}개를 가져왔어요. 실패: {{failed}}개.",
          foldersUnsupported:
            "파일을 하나씩 놓아 주세요. 폴더 가져오기는 지원하지 않아요 (FILE_IMPORT_DIRECTORY_UNSUPPORTED).",
          tooLarge:
            "{{name}}이(가) 가져오기 한도인 8 MiB를 초과해요 (FILE_IMPORT_TOO_LARGE). 더 작은 파일을 선택해 주세요.",
          replaceTitle: "파일을 바꿀까요?",
          replaceMessage: "{{path}}을(를) 놓은 파일로 바꿀까요?",
          replace: "바꾸기",
          failed: "{{name}}을(를) 가져오지 못했어요 ({{code}}).",
          refreshFailed:
            "파일을 가져왔지만 목록을 새로고침하지 못했어요. 새로고침을 사용해 주세요 (FILE_IMPORT_REFRESH_FAILED).",
        },
      },
      tabs: {
        fallback: {
          newAgent: "새 에이전트",
          setup: "설정",
          workspaceSetup: "워크스페이스 설정",
          terminal: "터미널",
          browser: "브라우저",
          preview: "미리보기",
          remoteDesktop: "원격 데스크톱",
          tasks: "작업",
          localApps: "이 컴퓨터의 앱",
          agent: "에이전트",
          workspace: "워크스페이스",
        },
        menu: {
          copyFilePath: "파일 경로 복사",
        },
        actions: {
          pullRequest: "풀 리퀘스트",
          terminalProfilesMenu: "터미널 프로필",
          editTerminalProfiles: "프로필 편집",
        },
        toasts: {
          filePathCopiedLabel: "파일 경로",
        },
      },
      git: {
        reviewBase: {
          title: "비교 기준",
          trigger: "비교 기준: {{base}}",
          workspace: "워크스페이스 기준",
          search: "불러온 브랜치 검색",
          empty: "일치하는 불러온 브랜치가 없어요.",
          loading: "비교할 브랜치 불러오는 중…",
          failed:
            "비교할 브랜치를 사용할 수 없어요. 다시 시도하거나 워크스페이스 기준을 사용해 주세요.",
          unsupported:
            "비교 기준을 선택하려면 이 컴퓨터에서 업데이트된 Git 참조 지원이 필요해요.",
          offline: "비교 기준을 선택하려면 다시 연결해 주세요.",
          denied:
            "이 워크스페이스 액세스 권한으로는 비교할 브랜치를 사용할 수 없어요.",
          loadMore: "브랜치 더 불러오기",
          retry: "다시 시도",
          reset: "워크스페이스 기준 사용",
          local: "로컬 브랜치",
          remote: "원격 브랜치",
          storage: "이 선택을 이 기기에 저장하지 못했어요.",
          coverage:
            "불러온 브랜치만 검색해요. 더 불러오면 추가 브랜치도 검색에 포함돼요.",
          unavailable:
            "저장된 비교 기준을 이 컴퓨터에서 사용할 수 없어요. 워크스페이스 기준을 사용하거나 다른 브랜치를 선택해 주세요.",
        },
        diff: {
          base: "기준",
          commits: {
            title: "커밋",
          },
        },
        openInEditor: {
          openFileIn: "{{target}}에서 {{fileName}} 열기",
        },
        pr: {
          sections: {
            pipeline: "파이프라인",
          },
          accessibility: {
            checkStatus: {
              manual: "수동",
            },
          },
        },
      },
    },
    panels: {
      repository: {
        currentRepository: "현재 저장소",
        repositoryViews: "저장소 보기",
        fetchRemote: "{{remote}} 가져오기",
        openRepositoryIn: "저장소를 {{target}}에서 열기",
        openIn: "{{target}}에서 열기",
        noLocalChanges: "로컬 변경 사항 없음",
        selectChangedFile: "변경된 파일 선택",
        cleanWorktreeHint:
          "이 워크트리에는 커밋되지 않은 변경 사항이 없어요. 다음 작업을 선택해 주세요.",
        reviewFilesHint:
          "왼쪽에서 파일을 선택하면 작업 중인 변경 사항과 스테이징된 변경 사항을 검토할 수 있어요.",
        reviewBranch: "이 브랜치 검토",
        viewRepositoryFiles: "저장소의 파일 보기",
        openRepositoryOnGitHub: "GitHub에서 저장소 페이지 열기",
        viewOnGitHub: "GitHub에서 보기",
        label: "GitHub",
        subtitle: "변경 사항, 기록, 브랜치, 워크트리, 풀 리퀘스트",
        section: "GitHub 보기",
        notGit:
          "GitHub 기능을 사용하려면 Git 저장소가 필요해요. 파일은 탐색기에서 계속 사용할 수 있어요.",
        history: "기록",
        branches: "브랜치",
        worktrees: "워크트리",
        pullRequest: "풀 리퀘스트",
        pullRequest_mr: "머지 리퀘스트",
        changes: "변경 사항",
        currentWorktree: "현재 워크트리",
        switchWorktree: "워크트리 전환: {{name}}",
        openChanges: "탐색기에서 변경 사항 열기",
        changesNeedUpdate:
          "이 컴퓨터의 Amble를 업데이트하면 여기에서 파일을 검토하고 스테이징할 수 있습니다. 변경 사항은 탐색기에서 계속 확인할 수 있습니다.",
        repositoryName: "저장소",
        currentBranch: "현재 브랜치",
        upToDate: "{{upstream}}와(과) 최신 상태",
        selectCommit: "커밋 선택",
        selectCommitHint:
          "기록에서 커밋을 선택하면 변경 사항을 검토할 수 있어요.",
        loading: "저장소 불러오는 중…",
        retry: "다시 시도",
        refresh: "새로고침",
        gitActions: "Git 작업",
        help: {
          action: "도움말",
          title: "Git 도움말",
          back: "저장소로 돌아가기",
          allTopics: "모든 주제",
          search: "Git 도움말 검색",
          noResults:
            "일치하는 주제가 없어요. Git 명령어나 더 짧은 표현으로 검색해 보세요.",
          language:
            "Git 가이드는 현재 영어로만 제공돼요. 예시는 터미널 명령어를 설명할 뿐 실행하지 않아요.",
          inAmble: "Amble에서",
          howTo: "사용 방법",
          examples: "터미널 예시",
          exampleHint:
            "예시의 경로, 브랜치, 커밋 이름은 바꿔서 사용해 주세요. 명령어를 사용하기 전에 단계를 읽어 보세요.",
          caution: "계속하기 전에",
          manual: "Git 매뉴얼 열기",
          related: "관련 주제",
          loading: "Git 도움말 불러오는 중…",
        },
        offline:
          "컴퓨터 연결이 끊겼어요. 마지막으로 확인한 저장소 데이터를 표시하고 있어요.",
        statusError:
          "저장소 상태를 불러오지 못했어요. 새로고침하여 다시 시도해 주세요.",
        detachedHead: "분리된 HEAD",
        uncommitted: "커밋되지 않은 변경 사항",
        syncStatus: "{{upstream}}보다 {{ahead}}개 앞섬 · {{behind}}개 뒤처짐",
        current: "현재",
        historyTitle: "커밋 기록",
        searchHistory: "메시지, 작성자 또는 SHA로 커밋 검색",
        searchCommits: "커밋 검색",
        clearSearch: "검색 지우기",
        recent: "최근 기록",
        ahead: "기준보다 앞섬",
        onBase: "기준 위",
        onBaseBranch: "{{branch}} 위",
        openCommit: "커밋 열기",
        changedFiles: "변경된 파일 {{count}}개",
        unpushed: "푸시 안 됨",
        local: "로컬",
        remote: "원격",
        branchSync: "원격보다 {{ahead}}개 앞섬 · {{behind}}개 뒤처짐",
        noCommits: "이 보기와 일치하는 커밋이 없어요.",
        historyLimit: "기준보다 앞선 커밋과 기준의 최근 커밋 10개예요.",
        historyUnsupported: "커밋 기록을 보려면 컴퓨터를 업데이트해 주세요.",
        historyError: "커밋 기록을 불러오지 못했어요.",
        switchBranch: "브랜치 전환",
        searchBranches: "로컬 및 원격 브랜치 검색",
        searchBranchesShort: "브랜치 검색",
        noBranches: "일치하는 브랜치가 없어요.",
        branchesError: "브랜치를 불러오지 못했어요.",
        branchLimit:
          "최대 200개까지 표시해요. 다른 브랜치는 검색해서 찾아보세요.",
        archivesShow: "보관된 워크스페이스",
        archivesBack: "활성 워크스페이스",
        archivesRecovery:
          "보관된 워크스페이스를 열어 복구를 검토하세요. 복원은 별도의 명시적 작업이며 삭제된 미커밋 변경 사항은 복구할 수 없습니다.",
        archivesEmpty: "이 페이지에는 보관된 워크스페이스가 없습니다.",
        archivesOpen: "복구 검토",
        archivesOpenNamed: "{{name}} 복구 검토",
        archivesPrevious: "이전 페이지",
        archivesNext: "다음 페이지",
        archivesArchive: "워크스페이스 보관…",
        archivesArchiveNamed: "{{name}} 보관",
        archivesArchiveUnavailable:
          "보관하려면 존재하고 관리되며 잠금 해제된 연결 worktree를 검토해야 합니다.",
        worktreesTitle: "Amble 워크트리",
        worktreesScope:
          "이 컴퓨터의 Amble에 등록된 이 프로젝트의 워크스페이스예요.",
        worktree: "워크트리",
        localCheckout: "로컬 워크스페이스",
        newWorkspace: "새로 만들기",
        open: "열기",
        dependencyAlerts: "종속성 알림",
        plugin: {
          "not-installed":
            "GitHub 패널은 플러그인이며 이 컴퓨터에 설치되어 있지 않습니다.",
          disabled:
            "GitHub 패널 플러그인이 설치되어 있지만 비활성화되어 있습니다.",
          failed: "GitHub 패널 플러그인을 시작하지 못했습니다.",
          unknown:
            "GitHub 패널 플러그인이 설치되어 있는지 Amble에서 확인할 수 없습니다.",
        },
      },
      pullRequest: {
        label: "풀 리퀘스트",
      },
      diff: {
        diffLabel: "Diff",
      },
    },
    review: {
      structured: {
        title: "검토 진행 상황",
        summary: "파일 {{total}}개 중 {{reviewed}}개 검토함",
        open: "검토 도구",
        suggest: "대체 코드 제안",
        replacement: "대체 코드",
        original: "검토한 원본",
        endLine: "마지막 줄",
        note: "검토 메모",
        save: "제안 저장",
        edit: "제안 편집",
        current: "현재 리비전",
        stale: "오래된 제안",
        unavailable: "리비전을 사용할 수 없음",
        unavailableHint:
          "검토용 리비전을 제공하는 호스트에 다시 연결해 주세요.",
        filteredHint:
          "공백 변경 사항을 표시하면 파일을 검토 완료로 표시할 수 있어요.",
        partialHint:
          "이 비교를 불러오는 중이거나 불완전하거나 실패한 경우에는 검토 진행 상황을 사용할 수 없어요.",
        staleHint:
          "검토한 버전이 변경되었어요. 이 제안은 초안에 보관되며 피드백에서는 제외돼요.",
        rangeHint: "새 쪽에서 보이는 연속된 줄을 최대 200줄까지 선택해 주세요.",
        artifactHint: "저장하면 검토 제안이 추가돼요. 파일은 변경되지 않아요.",
        mark: "검토 완료로 표시",
        reviewed: "검토 완료",
        empty: "검토할 파일 없음",
        staleCount: "확인이 필요한 제안 {{count}}개",
        tooLong: "대체 코드가 너무 길어요.",
        invalidRange: "보이는 줄 중에서 올바른 범위를 선택해 주세요.",
        progressHint: "검토 표시는 이 비교 리비전에만 적용돼요.",
      },
    },
    settings: {
      general: {
        accountListSync: {
          label: "채팅 및 워크스페이스 목록 동기화",
          description: "채팅, 고정 항목, 사이드바 구성을 기기 간에 동기화해요.",
          offEffect:
            "동기화를 꺼도 현재 목록은 여기에 그대로 유지돼요. 다른 기기에는 영향이 없어요.",
          "signed-out":
            "로그인하면 고정 항목과 목록 순서를 동기화할 수 있어요. 채팅 탭은 연결된 호스트를 통해 동기화돼요.",
          disabled: "이 기기에서는 꺼져 있어요. 다른 기기에는 영향이 없어요.",
          syncing: "동기화 중…",
          synced: "최신 상태",
          unavailable:
            "지금은 동기화할 수 없어요. 변경 사항은 이 기기에 유지되니 로컬에서 계속 작업해 주세요.",
          capacity:
            "동기화 저장 공간이 가득 찼어요. 새 변경 사항은 이 기기에 남아요.",
          storageFull:
            "이 기기의 목록 저장 공간이 가득 찼어요. 변경 사항이 저장되지 않았으니 Amble를 열어 두세요.",
          storageFailed:
            "채팅/워크스페이스 목록 변경 사항을 이 기기에 저장하지 못했어요. 변경 사항을 유지하려면 Amble를 열어 두세요.",
        },
      },
    },
    chrome: {
      remoteDesktop: "원격 데스크톱",
      workspaceTools: "워크스페이스 도구",
      managePreviews: "앱 미리보기 관리",
      reviewChanges: "변경 사항 검토",
      appControls: "앱 컨트롤",
      runApp: "앱 실행",
      openingApp: "앱 여는 중...",
      refreshScripts: "스크립트 새로고침",
      refreshingScripts: "스크립트 새로고침 중…",
      editScripts: "스크립트 편집",
      scriptCompleted: "완료됨",
      scriptStopped: "중지됨",
      viewErrorTimeline: "오류 타임라인 및 터미널 보기",
      viewRunTimeline: "실행 타임라인 및 터미널 보기",
      openNamedInStudio: "Studio에서 {{name}} 열기",
      openInStudio: "Studio에서 열기",
      askAgentFix: "에이전트에게 {{name}} 수정 요청",
      failureResponsibility: "실패 담당",
      failureResponsibilityFor: "{{name}}의 실패 담당",
      runScript: "{{name}} 실행",
      appService: "앱 서비스",
      command: "명령어",
      workspaceLocation: "워크스페이스 위치",
      computer: "컴퓨터",
      projectComputerLabel: "프로젝트 {{project}}, 컴퓨터 {{computer}}",
      unknownProject: "알 수 없는 프로젝트",
      projectComputerHint: "프로젝트 이름과 컴퓨터 이름 전체 표시",
      agentRunning: "에이전트 실행 중",
    },
    nav: {
      app: "앱",
      desktop: "데스크톱",
      agent: "에이전트",
    },
    tools: {
      backToWorkspace: "워크스페이스로 돌아가기",
      workspaceUnavailable:
        "워크스페이스를 사용할 수 없어요. 프로젝트로 돌아가 이 컴퓨터를 확인해 주세요.",
      tool: "도구",
      selectTool: "도구 선택",
      noTools: "사용할 수 있는 워크스페이스 도구가 없어요",
      requiresNewer:
        "워크스페이스 도구를 사용하려면 최신 Amble 호스트와 적절한 액세스 권한이 필요해요.",
      names: {
        tasks: "작업",
        board: "워크스페이스 보드",
        environments: "개발 환경 (실험적)",
        cleanup: "워크스페이스 정리",
      },
    },
    modes: {
      agent: {
        label: "에이전트",
        description: "변경 사항을 적용하고 작업을 끝까지 진행합니다.",
      },
      plan: {
        label: "계획",
        description: "접근 방식을 탐색하고 계획을 만듭니다.",
      },
      debug: {
        label: "디버그",
        description: "문제를 조사하고 원인을 고친 뒤 확인합니다.",
      },
      multitask: {
        label: "멀티태스크",
        description: "작업을 병렬 에이전트로 나눕니다.",
      },
      ask: {
        label: "질문",
        description: "질문하고 설명을 받습니다.",
      },
      orchestrate: {
        label: "오케스트레이션",
        description:
          "작업을 나눕니다. 여기서, 여러 컴퓨터에서, 또는 원격 모델로.",
      },
      manager: {
        label: "매니저",
        description:
          "범위가 정해진 작업을 제안하고, 전문가를 조율하고, 결과를 검토합니다.",
      },
      title: "작업 모드",
      accessibility: "작업 모드: {{mode}}",
    },
  },
  "pt-BR": {
    composer: {
      fileFreshness: {
        capture: "Capturar arquivo",
        check: "Verificar alterações",
        checkAgain: "Verificar novamente",
        retry: "Tentar novamente",
        review: "Revisar alterações",
        hideReview: "Ocultar alterações",
        refresh: "Anexar a versão mais recente",
        captured: "Anexo capturado",
        latest: "Último arquivo verificado",
        disabled:
          "Conecte-se ao computador e aguarde o envio atual terminar para verificar os arquivos.",
        badge: {
          reference: "Somente o caminho",
          captured: "Texto capturado {{time}}",
          checking: "Verificando…",
          capturing: "Capturando…",
          current: "Sem alterações na última verificação",
          changed: "Alterado desde a captura",
          scopeChanged: "De outro workspace",
          unsupported: "Não é possível capturar o texto",
          unavailable: "Não é possível ler o arquivo",
        },
        hint: {
          keepsCapture: "O texto capturado {{time}} continua anexado.",
          pathOnly: "Somente o caminho do arquivo é enviado.",
          changed:
            "A mensagem envia o texto capturado {{time}} até você anexar a versão mais recente.",
          scopeChanged:
            "Capturado em outro computador ou workspace. Remova-o e anexe o arquivo a partir deste workspace.",
          unsupported:
            "A captura aceita arquivos de texto UTF-8 de até 256 KiB neste workspace.",
          unavailable: "Verifique a conexão e seu acesso a este projeto.",
        },
        view: {
          changes: "Alterações",
          captured: "Capturado",
          latest: "Mais recente",
        },
        comparison: {
          checkAgainLabel: "Verificar o arquivo novamente sem alterar o anexo",
          tooLarge:
            "Grande demais para comparar linha a linha. Cada versão é exibida por completo.",
          lineEndings:
            "Somente as quebras de linha mudaram. Compare as versões exatas.",
          statsLabel:
            "{{added}} linhas adicionadas, {{removed}} linhas removidas",
          refreshHint:
            "Lê o arquivo novamente e substitui o texto capturado. Sua mensagem e o arquivo permanecem como estão.",
        },
      },
      guided: {
        title: "O que você gostaria de alterar?",
        screenshotHint:
          "Adicione uma captura de tela para mostrar o que você quer dizer.",
        starters: {
          feature: "Adicionar um recurso",
          look: "Mudar o visual",
          fix: "Corrigir um problema",
        },
        starterDrafts: {
          feature: "Gostaria de adicionar um recurso que ",
          look: "Gostaria de mudar o visual do app. ",
          fix: "Algo não está funcionando. Veja o que aconteceu: ",
        },
        task: {
          agent: "Alterar app",
          plan: "Planejar",
          ask: "Fazer uma pergunta",
          more: "Mais opções de tarefa",
          title: "Ajuda com esta tarefa",
          agentHint: "Fazer alterações neste app.",
          askHint:
            "Pedir uma explicação; as permissões atuais continuam valendo.",
        },
        progress: {
          needsInput: "Precisa da sua resposta",
          needsInputHint:
            "Veja a pergunta ou o pedido de permissão neste chat.",
          starting: "Iniciando seu pedido",
          working: "Trabalhando no seu pedido",
          stopping: "Interrompendo este pedido",
          failed: "O pedido falhou",
          failedHint: "Veja o erro neste chat e escolha como continuar.",
        },
      },
      placeholders: {
        desktop:
          "Envie uma mensagem ao agente, marque @files ou use /commands e /skills",
        mobile: "Mensagem, @files, /commands",
        fallback: "Mensagem...",
        terminal: "Prompt",
      },
      input: {
        terminalAccessibilityLabel: "Prompt do terminal",
      },
      attachments: {
        recentPrompts: "Prompts recentes",
        addImage: "Adicionar imagem",
        addMedia: "Adicionar fotos ou vídeos",
        pasteImage: "Colar imagem",
        addFile: "Enviar arquivo",
        addIssueOrPr: "Adicionar issue ou PR",
        addIssueOrPr_mr: "Adicionar issue ou MR",
        dropImagesHere: "Solte imagens aqui",
        dropFilesHere: "Solte arquivos aqui",
        editQueuedMessage: "Editar mensagem na fila",
        sendQueuedMessageNow: "Enviar mensagem da fila agora",
        openImage: "Abrir anexo de imagem",
        removeImage: "Remover anexo de imagem",
        removeFile: "Remover anexo de arquivo",
        openGithub: "Abrir {{kind}} {{number}}",
        removeGithub: "Remover {{kind}} {{number}}",
        element: "Elemento",
        openBrowserElement: "Abrir anexo de elemento do navegador",
        removeBrowserElement: "Remover anexo de elemento do navegador",
        openReview: "Abrir anexo de revisão",
        removeReview: "Remover anexo de revisão",
      },
      errors: {
        uploadFailed: "Falha ao enviar arquivo",
        fileTooLarge: "{{fileName}} é grande demais (máximo {{size}})",
      },
    },
    workspace: {
      fileExplorer: {
        gitStatus: {
          statuses: {
            modified: "Modificado",
            added: "Adicionado",
            deleted: "Excluído",
            untracked: "Não rastreado",
            conflicted: "Em conflito",
            renamed: "Renomeado",
          },
          directory: "{{count}} arquivos alterados; inclui {{status}}",
          directory_one: "{{count}} arquivo alterado; inclui {{status}}",
          directory_other: "{{count}} arquivos alterados; inclui {{status}}",
          staleDescription: "{{status}}; último status do Git conhecido",
          clean: "Sem alterações no Git",
          changed: "{{count}} arquivos alterados",
          changed_one: "{{count}} arquivo alterado",
          changed_other: "{{count}} arquivos alterados",
          states: {
            loading: "Carregando status do Git…",
            limited:
              "Algumas alterações do Git não estão disponíveis. Atualize ou veja Alterações.",
            unsupported: "O status do Git não está disponível neste computador",
            offline:
              "O status do Git não está disponível enquanto este computador está offline",
            stale:
              "Exibindo o último status do Git conhecido. Atualize quando estiver conectado.",
            unavailable:
              "O status do Git não está disponível. Atualize para tentar novamente.",
            "not-git": "Não é um repositório Git",
          },
        },
        import: {
          drop: "Solte arquivos em {{directory}}",
          progress: "Importando {{name}}...",
          complete: "{{count}} arquivo(s) importado(s). Com falha: {{failed}}.",
          foldersUnsupported:
            "Solte os arquivos um a um. A importação de pastas não é compatível (FILE_IMPORT_DIRECTORY_UNSUPPORTED).",
          tooLarge:
            "{{name}} excede o limite de importação de 8 MiB (FILE_IMPORT_TOO_LARGE). Escolha um arquivo menor.",
          replaceTitle: "Substituir arquivo?",
          replaceMessage: "Substituir {{path}} pelo arquivo solto?",
          replace: "Substituir",
          failed: "Não foi possível importar {{name}} ({{code}}).",
          refreshFailed:
            "Os arquivos foram importados, mas não foi possível atualizar a lista. Use Atualizar (FILE_IMPORT_REFRESH_FAILED).",
        },
      },
      tabs: {
        fallback: {
          newAgent: "Novo agente",
          setup: "Configuração",
          workspaceSetup: "Configuração do workspace",
          terminal: "Terminal",
          browser: "Navegador",
          preview: "Prévia",
          remoteDesktop: "Área de trabalho remota",
          tasks: "Tarefas",
          localApps: "Apps neste computador",
          agent: "Agente",
          workspace: "Workspace",
        },
        menu: {
          copyFilePath: "Copiar caminho do arquivo",
        },
        actions: {
          pullRequest: "Pull request",
          terminalProfilesMenu: "Perfis de terminal",
          editTerminalProfiles: "Editar perfis",
        },
        toasts: {
          filePathCopiedLabel: "Caminho do arquivo",
        },
      },
      git: {
        reviewBase: {
          title: "Base de comparação",
          trigger: "Base de comparação: {{base}}",
          workspace: "Base do workspace",
          search: "Pesquisar branches carregadas",
          empty: "Nenhuma branch carregada corresponde.",
          loading: "Carregando branches de comparação…",
          failed:
            "As branches de comparação não estão disponíveis. Tente novamente ou use a base do workspace.",
          unsupported:
            "Escolher uma base de comparação exige suporte atualizado a referências do Git neste computador.",
          offline: "Reconecte-se para escolher uma base de comparação.",
          denied:
            "As branches de comparação não estão disponíveis com o acesso atual a este workspace.",
          loadMore: "Carregar mais branches",
          retry: "Tentar novamente",
          reset: "Usar base do workspace",
          local: "Branch local",
          remote: "Branch remota",
          storage: "Não foi possível lembrar esta escolha neste dispositivo.",
          coverage:
            "A pesquisa abrange as branches carregadas. Carregue mais para incluir outras branches.",
          unavailable:
            "A base de comparação salva não está disponível neste computador. Use a base do workspace ou escolha outra branch.",
        },
        diff: {
          base: "base",
          commits: {
            title: "Commits",
          },
        },
        openInEditor: {
          openFileIn: "Abrir {{fileName}} em {{target}}",
        },
        pr: {
          sections: {
            pipeline: "Pipeline",
          },
          accessibility: {
            checkStatus: {
              manual: "Manual",
            },
          },
        },
      },
    },
    panels: {
      repository: {
        currentRepository: "Repositório atual",
        repositoryViews: "Visões do repositório",
        fetchRemote: "Fazer fetch de {{remote}}",
        openRepositoryIn: "Abrir o repositório em {{target}}",
        openIn: "Abrir em {{target}}",
        noLocalChanges: "Sem alterações locais",
        selectChangedFile: "Selecione um arquivo alterado",
        cleanWorktreeHint:
          "Não há alterações sem commit neste worktree. Escolha o que fazer em seguida.",
        reviewFilesHint:
          "Selecione um arquivo à esquerda para revisar as alterações no diretório de trabalho e em staging.",
        reviewBranch: "Revisar esta branch",
        viewRepositoryFiles: "Ver os arquivos do seu repositório",
        openRepositoryOnGitHub: "Abrir a página do repositório no GitHub",
        viewOnGitHub: "Ver no GitHub",
        label: "GitHub",
        subtitle: "Alterações, histórico, branches, worktrees e pull requests",
        section: "Visão do GitHub",
        notGit:
          "Os controles do GitHub exigem um repositório Git. Os arquivos continuam disponíveis no Explorador.",
        history: "Histórico",
        branches: "Branches",
        worktrees: "Worktrees",
        pullRequest: "Pull request",
        pullRequest_mr: "Merge request",
        changes: "Alterações",
        currentWorktree: "Árvore de trabalho atual",
        switchWorktree: "Mudar árvore de trabalho: {{name}}",
        openChanges: "Abrir Alterações no explorador",
        changesNeedUpdate:
          "Atualize o Amble neste computador para revisar e preparar arquivos aqui. As alterações continuam disponíveis no explorador.",
        repositoryName: "Repositório",
        currentBranch: "Branch atual",
        upToDate: "Atualizado com {{upstream}}",
        selectCommit: "Selecione um commit",
        selectCommitHint:
          "Escolha um commit do histórico para revisar suas alterações.",
        loading: "Carregando repositório…",
        retry: "Tentar novamente",
        refresh: "Atualizar",
        gitActions: "Ações do Git",
        help: {
          action: "Ajuda",
          title: "Ajuda do Git",
          back: "Voltar ao repositório",
          allTopics: "Todos os tópicos",
          search: "Pesquisar na ajuda do Git",
          noResults:
            "Nenhum tópico corresponde. Tente um comando do Git ou uma frase mais curta.",
          language:
            "Os guias do Git estão atualmente em inglês. Os exemplos explicam comandos de terminal; eles não os executam.",
          inAmble: "No Amble",
          howTo: "Como usar",
          examples: "Exemplos de terminal",
          exampleHint:
            "Substitua os caminhos, branches e nomes de commit dos exemplos. Leia os passos antes de usar um comando.",
          caution: "Antes de continuar",
          manual: "Abrir o manual do Git",
          related: "Tópicos relacionados",
          loading: "Carregando a ajuda do Git…",
        },
        offline:
          "Computador desconectado. Exibindo os últimos dados conhecidos do repositório.",
        statusError:
          "Não foi possível carregar o status do repositório. Use Atualizar para tentar novamente.",
        detachedHead: "HEAD desanexado",
        uncommitted: "Alterações sem commit",
        syncStatus: "{{ahead}} à frente · {{behind}} atrás de {{upstream}}",
        current: "Atual",
        historyTitle: "Histórico de commits",
        searchHistory: "Pesquisar commits por mensagem, autor ou SHA",
        searchCommits: "Pesquisar commits",
        clearSearch: "Limpar pesquisa",
        recent: "Histórico recente",
        ahead: "À frente da base",
        onBase: "Na base",
        onBaseBranch: "Em {{branch}}",
        openCommit: "Abrir commit",
        changedFiles: "{{count}} arquivos alterados",
        unpushed: "Sem push",
        local: "Local",
        remote: "Remota",
        branchSync: "{{ahead}} à frente · {{behind}} atrás do remoto",
        noCommits: "Nenhum commit corresponde a esta visão.",
        historyLimit:
          "Commits à frente da base e os 10 commits mais recentes da base.",
        historyUnsupported:
          "Atualize o computador para ver o histórico de commits.",
        historyError: "Não foi possível carregar o histórico de commits.",
        switchBranch: "Trocar de branch",
        searchBranches: "Pesquisar branches locais e remotas",
        searchBranchesShort: "Pesquisar branches",
        noBranches: "Nenhuma branch correspondente.",
        branchesError: "Não foi possível carregar as branches.",
        branchLimit:
          "Até 200 resultados. Pesquise para encontrar outra branch.",
        archivesShow: "Espaços arquivados",
        archivesBack: "Espaços ativos",
        archivesRecovery:
          "Abra um espaço arquivado para revisar a recuperação. Restaurar exige uma ação explícita; alterações excluídas sem commit não podem ser recuperadas.",
        archivesEmpty: "Nenhum espaço arquivado nesta página.",
        archivesOpen: "Revisar recuperação",
        archivesOpenNamed: "Revisar recuperação de {{name}}",
        archivesPrevious: "Página anterior",
        archivesNext: "Próxima página",
        archivesArchive: "Arquivar espaço…",
        archivesArchiveNamed: "Arquivar {{name}}",
        archivesArchiveUnavailable:
          "O arquivamento exige revisar um worktree vinculado presente, gerenciado e desbloqueado.",
        worktreesTitle: "Worktrees do Amble",
        worktreesScope:
          "Workspaces deste projeto registrados no Amble neste computador.",
        worktree: "Worktree",
        localCheckout: "Workspace local",
        newWorkspace: "Novo",
        open: "Abrir",
        dependencyAlerts: "Alertas de dependências",
        plugin: {
          "not-installed":
            "O painel do GitHub é um plugin e não está instalado neste computador.",
          disabled:
            "O plugin do painel do GitHub está instalado, mas desativado.",
          failed: "Não foi possível iniciar o plugin do painel do GitHub.",
          unknown:
            "O Amble não consegue confirmar que o plugin do painel do GitHub está instalado.",
        },
      },
      pullRequest: {
        label: "Pull request",
      },
      diff: {
        diffLabel: "Diff",
      },
    },
    review: {
      structured: {
        title: "Progresso da revisão",
        summary: "{{reviewed}} de {{total}} arquivos revisados",
        open: "Ferramentas de revisão",
        suggest: "Sugerir substituição",
        replacement: "Código de substituição",
        original: "Original revisado",
        endLine: "Última linha",
        note: "Nota de revisão",
        save: "Salvar sugestão",
        edit: "Editar sugestão",
        current: "Revisão atual",
        stale: "Sugestão desatualizada",
        unavailable: "Revisão indisponível",
        unavailableHint: "Reconecte-se a um host que forneça revisões.",
        filteredHint:
          "Mostre as alterações de espaços em branco para marcar arquivos como revisados.",
        partialHint:
          "O progresso da revisão não está disponível enquanto esta comparação está carregando, incompleta ou com falha.",
        staleHint:
          "A versão revisada mudou. Esta sugestão fica nos seus rascunhos e é excluída do feedback.",
        rangeHint: "Escolha até 200 linhas visíveis consecutivas no lado novo.",
        artifactHint:
          "Salvar adiciona uma sugestão de revisão. Não altera arquivos.",
        mark: "Marcar como revisado",
        reviewed: "Revisado",
        empty: "Nenhum arquivo para revisar",
        staleCount: "{{count}} sugestões precisam de revisão",
        tooLong: "O código de substituição é longo demais.",
        invalidRange: "Escolha um intervalo de linhas visíveis válido.",
        progressHint:
          "As marcas de revisão se aplicam somente a esta revisão da comparação.",
      },
    },
    settings: {
      general: {
        accountListSync: {
          label: "Sincronizar listas de chats e workspaces",
          description:
            "Sincroniza chats, itens fixados e a barra lateral entre dispositivos.",
          offEffect:
            "Desativar a sincronização mantém as listas atuais aqui. Os outros dispositivos não são afetados.",
          "signed-out":
            "Entre para sincronizar itens fixados e a ordem das listas. As abas de chat são sincronizadas pelos hosts conectados.",
          disabled:
            "Desativado neste dispositivo. Seus outros dispositivos não são afetados.",
          syncing: "Sincronizando…",
          synced: "Atualizado",
          unavailable:
            "Não é possível sincronizar agora. As alterações ficam neste dispositivo; continue trabalhando localmente.",
          capacity:
            "Armazenamento de sincronização cheio. O que for novo fica aqui.",
          storageFull:
            "O armazenamento de listas está cheio neste dispositivo. As alterações não foram salvas; mantenha o Amble aberto.",
          storageFailed:
            "Não foi possível salvar as alterações das listas de chats e workspaces neste dispositivo. Mantenha o Amble aberto para preservá-las.",
        },
      },
    },
    chrome: {
      remoteDesktop: "Área de Trabalho Remota",
      workspaceTools: "Ferramentas do workspace",
      managePreviews: "Gerenciar prévias do app",
      reviewChanges: "Revisar alterações",
      appControls: "Controles do app",
      runApp: "Executar app",
      openingApp: "Abrindo app...",
      refreshScripts: "Atualizar scripts",
      refreshingScripts: "Atualizando scripts…",
      editScripts: "Editar scripts",
      scriptCompleted: "Concluído",
      scriptStopped: "Interrompido",
      viewErrorTimeline: "Ver linha do tempo de erros e terminal",
      viewRunTimeline: "Ver linha do tempo de execução e terminal",
      openNamedInStudio: "Abrir {{name}} no Studio",
      openInStudio: "Abrir no Studio",
      askAgentFix: "Pedir ao agente para corrigir {{name}}",
      failureResponsibility: "Responsável pela falha",
      failureResponsibilityFor: "Responsável pela falha de {{name}}",
      runScript: "Executar {{name}}",
      appService: "Serviço do app",
      command: "Comando",
      workspaceLocation: "Local do workspace",
      computer: "Computador",
      projectComputerLabel: "Projeto {{project}}, computador {{computer}}",
      unknownProject: "Projeto desconhecido",
      projectComputerHint:
        "Mostrar os nomes completos do projeto e do computador",
      agentRunning: "Agente em execução",
    },
    nav: {
      app: "App",
      desktop: "Desktop",
      agent: "Agente",
    },
    tools: {
      backToWorkspace: "Voltar ao workspace",
      workspaceUnavailable:
        "O workspace não está disponível. Volte a Projetos para verificar este computador.",
      tool: "Ferramenta",
      selectTool: "Selecione uma ferramenta",
      noTools: "Nenhuma ferramenta de workspace disponível",
      requiresNewer:
        "As ferramentas do workspace exigem um host do Amble mais recente e o acesso adequado.",
      names: {
        tasks: "Tarefas",
        board: "Quadro do workspace",
        environments: "Ambiente de desenvolvimento (Experimental)",
        cleanup: "Limpeza do workspace",
      },
    },
    modes: {
      agent: {
        label: "Agente",
        description: "Faça alterações e leve a tarefa até o fim.",
      },
      plan: {
        label: "Plano",
        description: "Explore a abordagem e gere um plano.",
      },
      debug: {
        label: "Depurar",
        description: "Investigue um problema, corrija a causa e verifique.",
      },
      multitask: {
        label: "Multitarefa",
        description: "Divida o trabalho entre agentes em paralelo.",
      },
      ask: {
        label: "Perguntar",
        description: "Faça perguntas e receba explicações.",
      },
      orchestrate: {
        label: "Orquestrar",
        description:
          "Divida o trabalho: aqui, entre computadores ou com um modelo remoto.",
      },
      manager: {
        label: "Gerente",
        description:
          "Proponha trabalho delimitado, coordene especialistas e revise os resultados.",
      },
      title: "Modo de tarefa",
      accessibility: "Modo de tarefa: {{mode}}",
    },
  },
  ru: {
    composer: {
      fileFreshness: {
        capture: "Зафиксировать файл",
        check: "Проверить изменения",
        checkAgain: "Проверить ещё раз",
        retry: "Повторить",
        review: "Просмотреть изменения",
        hideReview: "Скрыть изменения",
        refresh: "Прикрепить последнюю версию",
        captured: "Зафиксированное вложение",
        latest: "Последний проверенный файл",
        disabled:
          "Подключитесь к компьютеру и дождитесь завершения текущей отправки, чтобы проверить файлы.",
        badge: {
          reference: "Только путь",
          captured: "Текст зафиксирован {{time}}",
          checking: "Проверка…",
          capturing: "Фиксация…",
          current: "Не изменялся с последней проверки",
          changed: "Изменён после фиксации",
          scopeChanged: "Из другой рабочей области",
          unsupported: "Текст нельзя зафиксировать",
          unavailable: "Не удаётся прочитать файл",
        },
        hint: {
          keepsCapture:
            "Текст, зафиксированный {{time}}, остаётся прикреплённым.",
          pathOnly: "Отправляется только путь к файлу.",
          changed:
            "Сообщение отправит текст, зафиксированный {{time}}, пока вы не прикрепите последнюю версию.",
          scopeChanged:
            "Зафиксировано на другом компьютере или в другой рабочей области. Удалите вложение и прикрепите файл из этой рабочей области.",
          unsupported:
            "Фиксация поддерживает текстовые файлы UTF-8 размером до 256 KiB в этой рабочей области.",
          unavailable: "Проверьте подключение и свой доступ к этому проекту.",
        },
        view: {
          changes: "Изменения",
          captured: "Зафиксировано",
          latest: "Последняя",
        },
        comparison: {
          checkAgainLabel: "Проверить файл ещё раз, не меняя вложение",
          tooLarge:
            "Слишком велик для построчного сравнения. Каждая версия показана целиком.",
          lineEndings:
            "Изменились только окончания строк. Сравните версии точно.",
          statsLabel: "Добавлено строк: {{added}}, удалено строк: {{removed}}",
          refreshHint:
            "Перечитывает файл и заменяет зафиксированный текст. Ваше сообщение и файл остаются без изменений.",
        },
      },
      guided: {
        title: "Что вы хотите изменить?",
        screenshotHint:
          "Добавьте скриншот, чтобы показать, что вы имеете в виду.",
        starters: {
          feature: "Добавить функцию",
          look: "Изменить внешний вид",
          fix: "Исправить проблему",
        },
        starterDrafts: {
          feature: "Я хотел бы добавить функцию, которая ",
          look: "Я хотел бы изменить внешний вид приложения. ",
          fix: "Что-то не работает. Вот что произошло: ",
        },
        task: {
          agent: "Изменить приложение",
          plan: "План",
          ask: "Задать вопрос",
          more: "Другие параметры задачи",
          title: "Помощь с этой задачей",
          agentHint: "Внести изменения в это приложение.",
          askHint:
            "Запросить объяснение; текущие разрешения по-прежнему действуют.",
        },
        progress: {
          needsInput: "Нужен ваш ответ",
          needsInputHint:
            "Просмотрите вопрос или запрос разрешения в этом чате.",
          starting: "Запуск вашего запроса",
          working: "Выполнение вашего запроса",
          stopping: "Остановка запроса",
          failed: "Запрос не выполнен",
          failedHint:
            "Проверьте ошибку в этом чате, затем выберите, как продолжить.",
        },
      },
      placeholders: {
        desktop:
          "Напишите агенту, укажите @files или используйте /commands и /skills",
        mobile: "Сообщение, @files, /commands",
        fallback: "Сообщение...",
        terminal: "Команда",
      },
      input: {
        terminalAccessibilityLabel: "Командная строка терминала",
      },
      attachments: {
        recentPrompts: "Недавние запросы",
        addImage: "Добавить изображение",
        addMedia: "Добавить фото или видео",
        pasteImage: "Вставить изображение",
        addFile: "Загрузить файл",
        addIssueOrPr: "Добавить проблему или PR",
        addIssueOrPr_mr: "Добавить проблему или MR",
        dropImagesHere: "Скиньте изображения сюда",
        dropFilesHere: "Переместите файлы сюда",
        editQueuedMessage: "Изменить сообщение из очереди",
        sendQueuedMessageNow: "Отправить сообщение из очереди сейчас",
        openImage: "Открыть прикрепленное изображение",
        removeImage: "Удалить прикрепленное изображение",
        removeFile: "Удалить прикрепленный файл",
        openGithub: "Открыть {{kind}} {{number}}",
        removeGithub: "Удалить {{kind}} {{number}}",
        element: "Элемент",
        openBrowserElement: "Открыть вложение с элементом браузера",
        removeBrowserElement: "Удалить вложение с элементом браузера",
        openReview: "Открыть вложение проверки",
        removeReview: "Удалить вложение проверки",
      },
      errors: {
        uploadFailed: "Ошибка загрузки файла",
        fileTooLarge:
          "Файл {{fileName}} слишком большой (максимальный размер: {{size}})",
      },
    },
    workspace: {
      fileExplorer: {
        gitStatus: {
          statuses: {
            modified: "Изменён",
            added: "Добавлен",
            deleted: "Удалён",
            untracked: "Не отслеживается",
            conflicted: "Конфликт",
            renamed: "Переименован",
          },
          directory: "Изменённых файлов: {{count}}; включая {{status}}",
          directory_one: "{{count}} изменённый файл; включая {{status}}",
          directory_other: "{{count}} изменённого файла; включая {{status}}",
          staleDescription: "{{status}}; последний известный статус Git",
          clean: "Нет изменений Git",
          changed: "Изменённых файлов: {{count}}",
          changed_one: "{{count}} изменённый файл",
          changed_other: "{{count}} изменённого файла",
          states: {
            loading: "Загрузка статуса Git…",
            limited:
              "Часть изменений Git недоступна. Обновите или откройте «Изменения».",
            unsupported: "Статус Git недоступен на этом компьютере",
            offline: "Статус Git недоступен, пока этот компьютер не в сети",
            stale:
              "Показан последний известный статус Git. Обновите после подключения.",
            unavailable:
              "Статус Git недоступен. Обновите, чтобы повторить попытку.",
            "not-git": "Не репозиторий Git",
          },
          directory_few: "{{count}} изменённых файла; включая {{status}}",
          directory_many: "{{count}} изменённых файлов; включая {{status}}",
          changed_few: "{{count}} изменённых файла",
          changed_many: "{{count}} изменённых файлов",
        },
        import: {
          drop: "Перетащите файлы в {{directory}}",
          progress: "Импорт {{name}}...",
          complete: "Импортировано файлов: {{count}}. Не удалось: {{failed}}.",
          foldersUnsupported:
            "Перетаскивайте файлы по отдельности. Импорт папок не поддерживается (FILE_IMPORT_DIRECTORY_UNSUPPORTED).",
          tooLarge:
            "{{name}} превышает лимит импорта в 8 MiB (FILE_IMPORT_TOO_LARGE). Выберите файл меньшего размера.",
          replaceTitle: "Заменить файл?",
          replaceMessage: "Заменить {{path}} перетащенным файлом?",
          replace: "Заменить",
          failed: "Не удалось импортировать {{name}} ({{code}}).",
          refreshFailed:
            "Файлы импортированы, но список не удалось обновить. Нажмите «Обновить» (FILE_IMPORT_REFRESH_FAILED).",
        },
      },
      tabs: {
        fallback: {
          newAgent: "Новый агент",
          setup: "Настройка",
          workspaceSetup: "Настройка рабочего пространства",
          terminal: "Терминал",
          browser: "Браузер",
          preview: "Предпросмотр",
          remoteDesktop: "Удалённый рабочий стол",
          tasks: "Задачи",
          localApps: "Приложения на этом компьютере",
          agent: "Агент",
          workspace: "Рабочее пространство",
        },
        menu: {
          copyFilePath: "Скопировать путь к файлу",
        },
        actions: {
          pullRequest: "PR",
          terminalProfilesMenu: "Профили терминала",
          editTerminalProfiles: "Изменить профили",
        },
        toasts: {
          filePathCopiedLabel: "Путь к файлу",
        },
      },
      git: {
        reviewBase: {
          title: "База сравнения",
          trigger: "База сравнения: {{base}}",
          workspace: "База рабочей области",
          search: "Поиск по загруженным веткам",
          empty: "Нет подходящих загруженных веток.",
          loading: "Загрузка веток для сравнения…",
          failed:
            "Ветки для сравнения недоступны. Повторите попытку или используйте базу рабочей области.",
          unsupported:
            "Для выбора базы сравнения на этом компьютере нужна обновлённая поддержка ссылок Git.",
          offline: "Подключитесь снова, чтобы выбрать базу сравнения.",
          denied:
            "Ветки для сравнения недоступны при таком доступе к рабочей области.",
          loadMore: "Загрузить ещё ветки",
          retry: "Повторить",
          reset: "Использовать базу рабочей области",
          local: "Локальная ветка",
          remote: "Удалённая ветка",
          storage: "Не удалось запомнить этот выбор на данном устройстве.",
          coverage:
            "Поиск охватывает загруженные ветки. Загрузите ещё, чтобы включить дополнительные ветки.",
          unavailable:
            "Сохранённая база сравнения недоступна на этом компьютере. Используйте базу рабочей области или выберите другую ветку.",
        },
        diff: {
          base: "базовая ветка",
          commits: {
            title: "Коммиты",
          },
        },
        openInEditor: {
          openFileIn: "Открыть {{fileName}} в {{target}}",
        },
        pr: {
          sections: {
            pipeline: "Пайплайн",
          },
          accessibility: {
            checkStatus: {
              manual: "Вручную",
            },
          },
        },
      },
    },
    panels: {
      repository: {
        currentRepository: "Текущий репозиторий",
        repositoryViews: "Представления репозитория",
        fetchRemote: "Выполнить fetch для {{remote}}",
        openRepositoryIn: "Открыть репозиторий в {{target}}",
        openIn: "Открыть в {{target}}",
        noLocalChanges: "Нет локальных изменений",
        selectChangedFile: "Выберите изменённый файл",
        cleanWorktreeHint:
          "В этом рабочем дереве нет незафиксированных изменений. Выберите, что делать дальше.",
        reviewFilesHint:
          "Выберите файл слева, чтобы просмотреть его рабочие и индексированные изменения.",
        reviewBranch: "Просмотреть эту ветку",
        viewRepositoryFiles: "Просмотреть файлы репозитория",
        openRepositoryOnGitHub: "Открыть страницу репозитория на GitHub",
        viewOnGitHub: "Открыть на GitHub",
        label: "GitHub",
        subtitle: "Изменения, история, ветки, рабочие деревья и pull request",
        section: "Представление GitHub",
        notGit:
          "Для элементов GitHub нужен репозиторий Git. Файлы по-прежнему доступны в проводнике.",
        history: "История",
        branches: "Ветки",
        worktrees: "Рабочие деревья",
        pullRequest: "Pull request",
        pullRequest_mr: "Merge request",
        changes: "Изменения",
        currentWorktree: "Текущее рабочее дерево",
        switchWorktree: "Сменить рабочее дерево: {{name}}",
        openChanges: "Открыть изменения в проводнике",
        changesNeedUpdate:
          "Обновите Amble на этом компьютере, чтобы просматривать и индексировать файлы здесь. Изменения доступны в проводнике.",
        repositoryName: "Репозиторий",
        currentBranch: "Текущая ветка",
        upToDate: "Синхронизировано с {{upstream}}",
        selectCommit: "Выберите коммит",
        selectCommitHint:
          "Выберите коммит из истории, чтобы просмотреть его изменения.",
        loading: "Загрузка репозитория…",
        retry: "Повторить",
        refresh: "Обновить",
        gitActions: "Действия Git",
        help: {
          action: "Помощь",
          title: "Справка по Git",
          back: "Вернуться к репозиторию",
          allTopics: "Все темы",
          search: "Поиск в справке по Git",
          noResults:
            "Подходящих тем нет. Попробуйте команду Git или более короткую фразу.",
          language:
            "Руководства по Git пока доступны на английском. Примеры объясняют команды терминала, но не выполняют их.",
          inAmble: "В Amble",
          howTo: "Как пользоваться",
          examples: "Примеры команд терминала",
          exampleHint:
            "Замените пути, ветки и идентификаторы коммитов из примеров своими. Прочитайте шаги перед выполнением команды.",
          caution: "Прежде чем продолжить",
          manual: "Открыть руководство Git",
          related: "Связанные темы",
          loading: "Загрузка справки по Git…",
        },
        offline:
          "Компьютер отключён. Показаны последние известные данные репозитория.",
        statusError:
          "Не удалось загрузить статус репозитория. Нажмите «Обновить», чтобы повторить.",
        detachedHead: "Отсоединённый HEAD",
        uncommitted: "Незафиксированные изменения",
        syncStatus:
          "Впереди: {{ahead}} · позади: {{behind}} относительно {{upstream}}",
        current: "Текущая",
        historyTitle: "История коммитов",
        searchHistory: "Поиск коммитов по сообщению, автору или SHA",
        searchCommits: "Поиск коммитов",
        clearSearch: "Очистить поиск",
        recent: "Недавняя история",
        ahead: "Впереди базы",
        onBase: "На базе",
        onBaseBranch: "На {{branch}}",
        openCommit: "Открыть коммит",
        changedFiles: "Изменённых файлов: {{count}}",
        unpushed: "Не отправлено",
        local: "Локальная",
        remote: "Удалённая",
        branchSync:
          "Впереди: {{ahead}} · позади: {{behind}} относительно удалённой",
        noCommits: "Нет коммитов, подходящих для этого представления.",
        historyLimit: "Коммиты впереди базы и 10 последних коммитов базы.",
        historyUnsupported:
          "Обновите компьютер, чтобы просматривать историю коммитов.",
        historyError: "Не удалось загрузить историю коммитов.",
        switchBranch: "Сменить ветку",
        searchBranches: "Поиск по локальным и удалённым веткам",
        searchBranchesShort: "Поиск веток",
        noBranches: "Нет подходящих веток.",
        branchesError: "Не удалось загрузить ветки.",
        branchLimit:
          "До 200 совпадений. Используйте поиск, чтобы найти другую ветку.",
        archivesShow: "Архивные рабочие пространства",
        archivesBack: "Активные рабочие пространства",
        archivesRecovery:
          "Откройте архивное пространство для проверки восстановления. Восстановление требует отдельного явного действия; удалённые незакоммиченные изменения не восстановить.",
        archivesEmpty: "На этой странице нет архивных пространств.",
        archivesOpen: "Проверить восстановление",
        archivesOpenNamed: "Проверить восстановление {{name}}",
        archivesPrevious: "Предыдущая страница",
        archivesNext: "Следующая страница",
        archivesArchive: "Архивировать пространство…",
        archivesArchiveNamed: "Архивировать {{name}}",
        archivesArchiveUnavailable:
          "Для архивации нужно проверить существующее управляемое связанное рабочее дерево без блокировки.",
        worktreesTitle: "Рабочие деревья Amble",
        worktreesScope:
          "Рабочие области этого проекта, зарегистрированные в Amble на этом компьютере.",
        worktree: "Рабочее дерево",
        localCheckout: "Локальная рабочая область",
        newWorkspace: "Новое",
        open: "Открыть",
        dependencyAlerts: "Оповещения о зависимостях",
        plugin: {
          "not-installed":
            "Панель GitHub — это плагин, и он не установлен на этом компьютере.",
          disabled: "Плагин панели GitHub установлен, но отключён.",
          failed: "Не удалось запустить плагин панели GitHub.",
          unknown:
            "Amble не может подтвердить, что плагин панели GitHub установлен.",
        },
      },
      pullRequest: {
        label: "PR",
      },
      diff: {
        diffLabel: "Дифф",
      },
    },
    review: {
      structured: {
        title: "Ход проверки",
        summary: "Проверено файлов: {{reviewed}} из {{total}}",
        open: "Инструменты проверки",
        suggest: "Предложить замену",
        replacement: "Код замены",
        original: "Проверенный оригинал",
        endLine: "Последняя строка",
        note: "Заметка к проверке",
        save: "Сохранить предложение",
        edit: "Изменить предложение",
        current: "Текущая ревизия",
        stale: "Устаревшее предложение",
        unavailable: "Ревизия недоступна",
        unavailableHint:
          "Подключитесь к хосту, который предоставляет ревизии для проверки.",
        filteredHint:
          "Покажите изменения пробелов, чтобы отмечать файлы проверенными.",
        partialHint:
          "Ход проверки недоступен, пока это сравнение загружается, неполное или завершилось ошибкой.",
        staleHint:
          "Проверенная версия изменилась. Это предложение сохранено в черновиках и исключено из отзыва.",
        rangeHint:
          "Выберите до 200 последовательных видимых строк в новой версии.",
        artifactHint:
          "Сохранение добавляет предложение к проверке. Файлы не изменяются.",
        mark: "Отметить проверенным",
        reviewed: "Проверено",
        empty: "Нет файлов для проверки",
        staleCount: "Предложений, требующих проверки: {{count}}",
        tooLong: "Код замены слишком длинный.",
        invalidRange: "Выберите допустимый диапазон видимых строк.",
        progressHint:
          "Отметки проверки действуют только для этой ревизии сравнения.",
      },
    },
    settings: {
      general: {
        accountListSync: {
          label: "Синхронизировать списки чатов и рабочих областей",
          description:
            "Синхронизирует чаты, закрепления и боковую панель между устройствами.",
          offEffect:
            "После отключения синхронизации текущие списки останутся здесь. Другие устройства не затрагиваются.",
          "signed-out":
            "Войдите, чтобы синхронизировать закреплённые элементы и порядок списков. Вкладки чатов синхронизируются через подключённые хосты.",
          disabled:
            "Отключено на этом устройстве. Ваши другие устройства не затрагиваются.",
          syncing: "Синхронизация…",
          synced: "Актуально",
          unavailable:
            "Сейчас синхронизация невозможна. Изменения остаются на этом устройстве; продолжайте работать локально.",
          capacity:
            "Хранилище синхронизации заполнено. Изменения остаются здесь.",
          storageFull:
            "Хранилище списков на этом устройстве заполнено. Изменения не сохранены; не закрывайте Amble.",
          storageFailed:
            "Не удалось сохранить изменения списков чатов и рабочих областей на этом устройстве. Не закрывайте Amble, чтобы сохранить их.",
        },
      },
    },
    chrome: {
      remoteDesktop: "Удалённый рабочий стол",
      workspaceTools: "Инструменты рабочей области",
      managePreviews: "Управление предпросмотром приложения",
      reviewChanges: "Просмотреть изменения",
      appControls: "Управление приложением",
      runApp: "Запустить приложение",
      openingApp: "Открытие приложения...",
      refreshScripts: "Обновить скрипты",
      refreshingScripts: "Обновление скриптов…",
      editScripts: "Изменить скрипты",
      scriptCompleted: "Завершено",
      scriptStopped: "Остановлено",
      viewErrorTimeline: "Показать хронологию ошибок и терминал",
      viewRunTimeline: "Показать хронологию запуска и терминал",
      openNamedInStudio: "Открыть {{name}} в Studio",
      openInStudio: "Открыть в Studio",
      askAgentFix: "Попросить агента исправить {{name}}",
      failureResponsibility: "Ответственность за сбой",
      failureResponsibilityFor: "Ответственность за сбой: {{name}}",
      runScript: "Запустить {{name}}",
      appService: "Служба приложения",
      command: "Команда",
      workspaceLocation: "Расположение рабочей области",
      computer: "Компьютер",
      projectComputerLabel: "Проект {{project}}, компьютер {{computer}}",
      unknownProject: "Неизвестный проект",
      projectComputerHint: "Показать полные названия проекта и компьютера",
      agentRunning: "Агент работает",
    },
    nav: {
      app: "Приложение",
      desktop: "Рабочий стол",
      agent: "Агент",
    },
    tools: {
      backToWorkspace: "Назад к рабочей области",
      workspaceUnavailable:
        "Рабочая область недоступна. Вернитесь в «Проекты», чтобы проверить этот компьютер.",
      tool: "Инструмент",
      selectTool: "Выберите инструмент",
      noTools: "Нет доступных инструментов рабочей области",
      requiresNewer:
        "Для инструментов рабочей области нужен более новый хост Amble и соответствующий доступ.",
      names: {
        tasks: "Задачи",
        board: "Доска рабочей области",
        environments: "Среда разработки (экспериментально)",
        cleanup: "Очистка рабочей области",
      },
    },
    modes: {
      agent: {
        label: "Агент",
        description: "Вносите изменения и доводите задачу до конца.",
      },
      plan: {
        label: "План",
        description: "Изучите подход и составьте план.",
      },
      debug: {
        label: "Отладка",
        description:
          "Исследуйте проблему, исправьте причину и проверьте результат.",
      },
      multitask: {
        label: "Многозадачность",
        description: "Распределите работу между параллельными агентами.",
      },
      ask: {
        label: "Вопрос",
        description: "Задавайте вопросы и получайте объяснения.",
      },
      orchestrate: {
        label: "Оркестрация",
        description:
          "Распределите работу: здесь, между компьютерами или с удалённой моделью.",
      },
      manager: {
        label: "Менеджер",
        description:
          "Предлагайте ограниченную по объёму работу, координируйте специалистов и проверяйте результаты.",
      },
      title: "Режим задачи",
      accessibility: "Режим задачи: {{mode}}",
    },
  },
  uk: {
    composer: {
      fileFreshness: {
        capture: "Зберегти знімок файлу",
        check: "Перевірити зміни",
        checkAgain: "Перевірити ще раз",
        retry: "Спробувати ще раз",
        review: "Переглянути зміни",
        hideReview: "Сховати зміни",
        refresh: "Прикріпити останню версію",
        captured: "Збережений знімок вкладення",
        latest: "Остання перевірена версія файлу",
        disabled:
          "Під’єднайтеся до комп’ютера та завершіть поточне надсилання, щоб перевірити файли.",
        badge: {
          reference: "Лише шлях",
          captured: "Текст збережено: {{time}}",
          checking: "Перевірка…",
          capturing: "Збереження знімка…",
          current: "Без змін на час останньої перевірки",
          changed: "Змінено після збереження знімка",
          scopeChanged: "З іншого робочого простору",
          unsupported: "Неможливо зберегти знімок тексту",
          unavailable: "Не вдалося прочитати файл",
        },
        hint: {
          keepsCapture: "Текст, збережений {{time}}, залишається прикріпленим.",
          pathOnly: "Надсилається лише шлях до файлу.",
          changed:
            "Повідомлення надсилатиме текст, збережений {{time}}, доки ви не прикріпите останню версію.",
          scopeChanged:
            "Знімок зроблено на іншому комп’ютері або в іншому робочому просторі. Видаліть його й прикріпіть файл із цього простору.",
          unsupported:
            "Знімки підтримують текстові файли UTF-8 до 256 КіБ у цьому робочому просторі.",
          unavailable: "Перевірте з’єднання та свій доступ до проєкту.",
        },
        view: {
          changes: "Зміни",
          captured: "Збережений знімок",
          latest: "Остання версія",
        },
        comparison: {
          checkAgainLabel: "Перевірити файл знову, не змінюючи вкладення",
          tooLarge:
            "Завеликі для порядкового порівняння. Кожну версію показано повністю.",
          lineEndings:
            "Змінилися лише закінчення рядків. Порівняйте точні версії.",
          statsLabel: "Додано рядків: {{added}}, видалено: {{removed}}",
          refreshHint:
            "Повторно читає файл і замінює збережений текст. Повідомлення й файл не змінюються.",
        },
      },
      guided: {
        title: "Що ви хочете змінити?",
        screenshotHint:
          "Додайте знімок екрана, щоб показати, що ви маєте на увазі.",
        starters: {
          feature: "Додати можливість",
          look: "Змінити вигляд",
          fix: "Виправити проблему",
        },
        starterDrafts: {
          feature: "Хочу додати можливість, яка ",
          look: "Хочу змінити вигляд застосунку. ",
          fix: "Дещо не працює. Ось що сталося: ",
        },
        task: {
          agent: "Змінити застосунок",
          plan: "План",
          ask: "Поставити запитання",
          more: "Інші варіанти завдання",
          title: "Допомога із завданням",
          agentHint: "Внести зміни до цього застосунку.",
          askHint: "Попросити пояснення; чинні дозволи зберігаються.",
        },
        progress: {
          needsInput: "Потрібна ваша відповідь",
          needsInputHint:
            "Перегляньте запитання або запит дозволу в цьому чаті.",
          starting: "Запуск вашого запиту",
          working: "Виконання вашого запиту",
          stopping: "Зупинка цього запиту",
          failed: "Не вдалося виконати запит",
          failedHint:
            "Перегляньте помилку в цьому чаті й виберіть, як продовжити.",
        },
      },
      placeholders: {
        desktop:
          "Напишіть агентові, згадайте @файли або використайте /команди й /навички",
        mobile: "Повідомлення, @файли, /команди",
        fallback: "Повідомлення...",
        terminal: "Промпт",
      },
      input: {
        terminalAccessibilityLabel: "Промпт терміналу",
      },
      attachments: {
        recentPrompts: "Недавні запити",
        addImage: "Додати зображення",
        addMedia: "Додати фото або відео",
        pasteImage: "Вставити зображення",
        addFile: "Завантажити файл",
        addIssueOrPr: "Додати issue або PR",
        addIssueOrPr_mr: "Додати issue або MR",
        dropImagesHere: "Перетягніть зображення сюди",
        dropFilesHere: "Перетягніть файли сюди",
        editQueuedMessage: "Редагувати повідомлення в черзі",
        sendQueuedMessageNow: "Надіслати повідомлення з черги зараз",
        openImage: "Відкрити вкладене зображення",
        removeImage: "Вилучити вкладене зображення",
        removeFile: "Вилучити вкладений файл",
        openGithub: "Відкрити {{kind}} {{number}}",
        removeGithub: "Вилучити {{kind}} {{number}}",
        element: "Елемент",
        openBrowserElement: "Відкрити вкладений елемент браузера",
        removeBrowserElement: "Вилучити вкладений елемент браузера",
        openReview: "Відкрити вкладене рев'ю",
        removeReview: "Вилучити вкладене рев'ю",
      },
      errors: {
        uploadFailed: "Не вдалося завантажити файл",
        fileTooLarge: "Файл {{fileName}} завеликий (макс. {{size}})",
      },
    },
    workspace: {
      fileExplorer: {
        gitStatus: {
          statuses: {
            modified: "Змінено",
            added: "Додано",
            deleted: "Видалено",
            untracked: "Не відстежується",
            conflicted: "Конфлікт",
            renamed: "Перейменовано",
          },
          directory: "{{count}} змінених файлів; зокрема: {{status}}",
          directory_one: "{{count}} змінений файл; зокрема: {{status}}",
          directory_other: "{{count}} зміненого файла; зокрема: {{status}}",
          staleDescription: "{{status}}; останній відомий стан Git",
          clean: "Без змін Git",
          changed: "{{count}} змінених файлів",
          changed_one: "{{count}} змінений файл",
          changed_other: "{{count}} зміненого файла",
          states: {
            loading: "Завантаження стану Git…",
            limited:
              "Частина змін Git недоступна. Оновіть або відкрийте «Зміни».",
            unsupported: "Стан Git недоступний на цьому комп’ютері",
            offline: "Стан Git недоступний, поки цей комп’ютер офлайн",
            stale:
              "Показано останній відомий стан Git. Оновіть після підключення.",
            unavailable: "Стан Git недоступний. Оновіть, щоб повторити спробу.",
            "not-git": "Не репозиторій Git",
          },
          directory_few: "{{count}} змінені файли; зокрема: {{status}}",
          directory_many: "{{count}} змінених файлів; зокрема: {{status}}",
          changed_few: "{{count}} змінені файли",
          changed_many: "{{count}} змінених файлів",
        },
        import: {
          drop: "Перетягніть файли до {{directory}}",
          progress: "Імпортування {{name}}…",
          complete: "Імпортовано файлів: {{count}}. Помилок: {{failed}}.",
          foldersUnsupported:
            "Перетягуйте файли окремо. Імпортування тек не підтримується (FILE_IMPORT_DIRECTORY_UNSUPPORTED).",
          tooLarge:
            "{{name}} перевищує ліміт імпортування 8 МіБ (FILE_IMPORT_TOO_LARGE). Виберіть менший файл.",
          replaceTitle: "Замінити файл?",
          replaceMessage: "Замінити {{path}} перетягнутим файлом?",
          replace: "Замінити",
          failed: "Не вдалося імпортувати {{name}} ({{code}}).",
          refreshFailed:
            "Файли імпортовано, але список не вдалося оновити. Скористайтеся дією «Оновити» (FILE_IMPORT_REFRESH_FAILED).",
        },
      },
      tabs: {
        fallback: {
          newAgent: "Новий агент",
          setup: "Підготовка",
          workspaceSetup: "Підготовка робочого простору",
          terminal: "Термінал",
          browser: "Браузер",
          preview: "Перегляд",
          remoteDesktop: "Віддалений робочий стіл",
          tasks: "Завдання",
          localApps: "Віддалений робочий стіл",
          agent: "Агент",
          workspace: "Робочий простір",
        },
        menu: {
          copyFilePath: "Копіювати шлях до файлу",
        },
        actions: {
          pullRequest: "Запит на злиття",
          terminalProfilesMenu: "Профілі терміналу",
          editTerminalProfiles: "Редагувати профілі",
        },
        toasts: {
          filePathCopiedLabel: "Шлях до файлу",
        },
      },
      git: {
        reviewBase: {
          title: "Основа порівняння",
          trigger: "Основа порівняння: {{base}}",
          workspace: "Основа робочого простору",
          search: "Пошук серед завантажених гілок",
          empty: "Серед завантажених гілок немає збігів.",
          loading: "Завантаження гілок для порівняння…",
          failed:
            "Гілки для порівняння недоступні. Повторіть спробу або використайте основу робочого простору.",
          unsupported:
            "Для вибору основи порівняння потрібна оновлена підтримка посилань Git на цьому комп’ютері.",
          offline: "Відновіть з’єднання, щоб вибрати основу порівняння.",
          denied:
            "Поточний доступ до робочого простору не дозволяє переглядати гілки для порівняння.",
          loadMore: "Завантажити ще гілки",
          retry: "Повторити",
          reset: "Використати основу робочого простору",
          local: "Локальна гілка",
          remote: "Віддалена гілка",
          storage: "Не вдалося запам’ятати цей вибір на цьому пристрої.",
          coverage:
            "Пошук охоплює завантажені гілки. Завантажте ще, щоб додати інші гілки.",
          unavailable:
            "Збережена основа порівняння недоступна на цьому комп’ютері. Використайте основу робочого простору або виберіть іншу гілку.",
        },
        diff: {
          base: "базової гілки",
          commits: {
            title: "Коміти",
          },
        },
        openInEditor: {
          openFileIn: "Відкрити {{fileName}} у {{target}}",
        },
        pr: {
          sections: {
            pipeline: "Конвеєр",
          },
          accessibility: {
            checkStatus: {
              manual: "Вручну",
            },
          },
        },
      },
    },
    panels: {
      repository: {
        currentRepository: "Поточний репозиторій",
        repositoryViews: "Подання репозиторію",
        fetchRemote: "Отримати зміни з {{remote}}",
        openRepositoryIn: "Відкрити репозиторій у {{target}}",
        openIn: "Відкрити в {{target}}",
        noLocalChanges: "Локальних змін немає",
        selectChangedFile: "Виберіть змінений файл",
        cleanWorktreeHint:
          "У цьому робочому дереві немає незакомічених змін. Виберіть наступну дію.",
        reviewFilesHint:
          "Виберіть файл ліворуч, щоб переглянути його робочі та підготовлені зміни.",
        reviewBranch: "Перевірити цю гілку",
        viewRepositoryFiles: "Переглянути файли репозиторію",
        openRepositoryOnGitHub: "Відкрити сторінку репозиторію на GitHub",
        viewOnGitHub: "Переглянути на GitHub",
        label: "GitHub",
        subtitle: "Зміни, історія, гілки, робочі дерева й pull request",
        section: "Подання GitHub",
        notGit:
          "Для дій GitHub потрібен репозиторій Git. Файли залишаються доступними в Провіднику.",
        history: "Історія",
        branches: "Гілки",
        worktrees: "Робочі дерева",
        pullRequest: "Запит на злиття",
        pullRequest_mr: "Запит на злиття",
        changes: "Зміни",
        currentWorktree: "Поточне робоче дерево",
        switchWorktree: "Перемкнути робоче дерево: {{name}}",
        openChanges: "Відкрити Зміни в Провіднику",
        changesNeedUpdate:
          "Оновіть Amble на цьому комп’ютері, щоб переглядати й підготовлювати файли тут. Зміни доступні в Провіднику.",
        repositoryName: "Репозиторій",
        currentBranch: "Поточна гілка",
        upToDate: "Узгоджено з {{upstream}}",
        selectCommit: "Виберіть коміт",
        selectCommitHint:
          "Виберіть коміт з історії, щоб переглянути його зміни.",
        loading: "Завантаження репозиторію…",
        retry: "Повторити",
        refresh: "Оновити",
        gitActions: "Дії Git",
        help: {
          action: "Довідка",
          title: "Довідка Git",
          back: "Назад до репозиторію",
          allTopics: "Усі теми",
          search: "Шукати в довідці Git",
          noResults:
            "Тем не знайдено. Спробуйте команду Git або коротшу фразу.",
          language:
            "Посібники Git наразі англійською. Приклади пояснюють команди термінала, але не запускають їх.",
          inAmble: "У Amble",
          howTo: "Як користуватися",
          examples: "Приклади для термінала",
          exampleHint:
            "Замініть шляхи, гілки й назви комітів із прикладів. Прочитайте кроки перед виконанням команди.",
          caution: "Перш ніж продовжити",
          manual: "Відкрити посібник Git",
          related: "Пов’язані теми",
          loading: "Завантаження довідки Git…",
        },
        offline:
          "Комп’ютер від’єднано. Показано останні відомі дані репозиторію.",
        statusError:
          "Не вдалося завантажити стан репозиторію. Натисніть «Оновити», щоб повторити.",
        detachedHead: "Відокремлений HEAD",
        uncommitted: "Незакомічені зміни",
        syncStatus:
          "Випереджає на {{ahead}} · відстає від {{upstream}} на {{behind}}",
        current: "Поточна",
        historyTitle: "Історія комітів",
        searchHistory: "Шукати коміти за повідомленням, автором або SHA",
        searchCommits: "Шукати коміти",
        clearSearch: "Очистити пошук",
        recent: "Недавня історія",
        ahead: "Попереду основи",
        onBase: "На основі",
        onBaseBranch: "На {{branch}}",
        openCommit: "Відкрити коміт",
        changedFiles: "Змінених файлів: {{count}}",
        unpushed: "Не надіслано",
        local: "Локальне",
        remote: "Віддалена",
        branchSync: "Випереджає віддалену на {{ahead}} · відстає на {{behind}}",
        noCommits: "Немає комітів для цього подання.",
        historyLimit: "Коміти попереду основи й 10 останніх комітів основи.",
        historyUnsupported: "Оновіть комп’ютер для перегляду історії комітів.",
        historyError: "Не вдалося завантажити історію комітів.",
        switchBranch: "Перемкнути гілку",
        searchBranches: "Шукати локальні й віддалені гілки",
        searchBranchesShort: "Шукати гілки",
        noBranches: "Відповідних гілок немає.",
        branchesError: "Не вдалося завантажити гілки.",
        branchLimit:
          "До 200 збігів. Скористайтеся пошуком, щоб знайти іншу гілку.",
        archivesShow: "Архівовані робочі простори",
        archivesBack: "Активні робочі простори",
        archivesRecovery:
          "Відкрийте архівований простір для перевірки відновлення. Відновлення є окремою явною дією; видалені незакомічені зміни відновити неможливо.",
        archivesEmpty: "На сторінці немає архівованих робочих просторів.",
        archivesOpen: "Перевірити відновлення",
        archivesOpenNamed: "Перевірити відновлення для {{name}}",
        archivesPrevious: "Попередня сторінка",
        archivesNext: "Наступна сторінка",
        archivesArchive: "Архівувати робочий простір…",
        archivesArchiveNamed: "Архівувати {{name}}",
        archivesArchiveUnavailable:
          "Архівування недоступне до перевірки наявного керованого розблокованого пов’язаного робочого дерева.",
        worktreesTitle: "Робочі дерева Amble",
        worktreesScope:
          "Робочі простори цього проєкту, зареєстровані в Amble на цьому комп’ютері.",
        worktree: "Робоче дерево",
        localCheckout: "Локальний робочий простір",
        newWorkspace: "Нове",
        open: "Відкрити",
        dependencyAlerts: "Сповіщення про залежності",
        plugin: {
          "not-installed":
            "Панель GitHub — це плагін, який не встановлено на цьому комп’ютері.",
          disabled: "Плагін панелі GitHub встановлено, але вимкнено.",
          failed: "Не вдалося запустити плагін панелі GitHub.",
          unknown:
            "Amble не може підтвердити, що плагін панелі GitHub встановлено.",
        },
      },
      pullRequest: {
        label: "Запит на злиття",
      },
      diff: {
        diffLabel: "Різниця",
      },
    },
    review: {
      structured: {
        title: "Стан перевірки",
        summary: "Перевірено файлів: {{reviewed}} із {{total}}",
        open: "Інструменти перевірки",
        suggest: "Запропонувати заміну",
        replacement: "Код заміни",
        original: "Перевірений оригінал",
        endLine: "Останній рядок",
        note: "Примітка перевірки",
        save: "Зберегти пропозицію",
        edit: "Змінити пропозицію",
        current: "Поточна версія",
        stale: "Застаріла пропозиція",
        unavailable: "Версія недоступна",
        unavailableHint:
          "Під’єднайтеся знову до комп’ютера, що надає версії для перевірки.",
        filteredHint:
          "Покажіть зміни пробілів, щоб позначити файли перевіреними.",
        partialHint:
          "Стан перевірки недоступний, доки порівняння завантажується, неповне або завершилося помилкою.",
        staleHint:
          "Перевірена версія змінилася. Пропозиція зберігається в чернетках і не додається до відгуку.",
        rangeHint:
          "Виберіть до 200 послідовних видимих рядків на новій стороні.",
        artifactHint:
          "Збереження додає пропозицію перевірки. Файли не змінюються.",
        mark: "Позначити перевіреним",
        reviewed: "Перевірено",
        empty: "Немає файлів для перевірки",
        staleCount: "Потребують перевірки пропозицій: {{count}}",
        tooLong: "Код заміни задовгий.",
        invalidRange: "Виберіть коректний діапазон видимих рядків.",
        progressHint:
          "Позначки перевірки діють лише для цієї версії порівняння.",
      },
    },
    settings: {
      general: {
        accountListSync: {
          label: "Синхронізувати списки чатів і робочих просторів",
          description:
            "Синхронізує чати, закріплення й бічну панель між пристроями.",
          offEffect:
            "Вимкнення синхронізації збереже поточні списки тут. Інші пристрої не зміняться.",
          "signed-out":
            "Увійдіть, щоб синхронізувати закріплення й порядок списків. Вкладки чатів синхронізуються через підключені комп’ютери.",
          disabled:
            "Вимкнено на цьому пристрої. Це не впливає на інші пристрої.",
          syncing: "Синхронізація?",
          synced: "Оновлено",
          unavailable:
            "Зараз не вдається синхронізувати. Зміни залишаються на цьому пристрої; продовжуйте працювати локально.",
          capacity: "Сховище синхронізації заповнене. Зміни залишаються тут.",
          storageFull:
            "Сховище списків на цьому пристрої заповнено. Зміни не збережено; не закривайте Amble.",
          storageFailed:
            "Не вдалося зберегти зміни списків чатів і робочих просторів на цьому пристрої. Не закривайте Amble, щоб не втратити їх.",
        },
      },
    },
    chrome: {
      remoteDesktop: "Віддалений робочий стіл",
      workspaceTools: "Інструменти робочої області",
      managePreviews: "Керувати попереднім переглядом застосунків",
      reviewChanges: "Переглянути зміни",
      appControls: "Керування застосунком",
      runApp: "Запустити застосунок",
      openingApp: "Відкриття застосунку…",
      refreshScripts: "Оновити скрипти",
      refreshingScripts: "Оновлення скриптів…",
      editScripts: "Редагувати скрипти",
      scriptCompleted: "Завершено",
      scriptStopped: "Зупинено",
      viewErrorTimeline: "Переглянути хронологію помилки й термінал",
      viewRunTimeline: "Переглянути хронологію запуску й термінал",
      openNamedInStudio: "Відкрити {{name}} у Studio",
      openInStudio: "Відкрити в Studio",
      askAgentFix: "Попросити агента виправити {{name}}",
      failureResponsibility: "Відповідальність за збої",
      failureResponsibilityFor: "Відповідальність за збої для {{name}}",
      runScript: "Запустити {{name}}",
      appService: "Сервіс застосунку",
      command: "Команда",
      workspaceLocation: "Розташування робочої області",
      computer: "Комп’ютер",
      projectComputerLabel: "Проєкт {{project}}, комп’ютер {{computer}}",
      unknownProject: "Невідомий проєкт",
      projectComputerHint: "Показати повні назви проєкту й комп’ютера",
      agentRunning: "Агент працює",
    },
    nav: {
      app: "Застосунок",
      desktop: "Робочий стіл",
      agent: "Агент",
    },
    tools: {
      backToWorkspace: "Назад до робочої області",
      workspaceUnavailable:
        "Робоча область недоступна. Поверніться до «Проєктів», щоб перевірити цей комп’ютер.",
      tool: "Інструмент",
      selectTool: "Виберіть інструмент",
      noTools: "Немає доступних інструментів робочої області",
      requiresNewer:
        "Для інструментів робочої області потрібен новіший хост Amble та відповідний доступ.",
      names: {
        tasks: "Завдання",
        board: "Дошка робочої області",
        environments: "Середовище розробки (експериментальне)",
        cleanup: "Очищення робочої області",
      },
    },
    modes: {
      agent: {
        label: "Агент",
        description: "Вносьте зміни й доводьте завдання до кінця.",
      },
      plan: {
        label: "План",
        description: "Дослідіть підхід і складіть план.",
      },
      debug: {
        label: "Налагодження",
        description:
          "Дослідіть проблему, виправте причину та перевірте результат.",
      },
      multitask: {
        label: "Багатозадачність",
        description: "Розподіліть роботу між паралельними агентами.",
      },
      ask: {
        label: "Запитання",
        description: "Ставте запитання й отримуйте пояснення.",
      },
      orchestrate: {
        label: "Оркестрація",
        description:
          "Розподіліть роботу: тут, між комп’ютерами або з віддаленою моделлю.",
      },
      manager: {
        label: "Менеджер",
        description:
          "Пропонуйте обмежену за обсягом роботу, координуйте спеціалістів і перевіряйте результати.",
      },
      title: "Режим завдання",
      accessibility: "Режим завдання: {{mode}}",
    },
  },
  "zh-CN": {
    composer: {
      fileFreshness: {
        capture: "捕获文件",
        check: "检查更改",
        checkAgain: "再次检查",
        retry: "重试",
        review: "查看更改",
        hideReview: "隐藏更改",
        refresh: "附加最新版本",
        captured: "已捕获的附件",
        latest: "最近检查的文件",
        disabled: "请连接到电脑并等待当前发送完成后再检查文件。",
        badge: {
          reference: "仅路径",
          captured: "文本已于 {{time}} 捕获",
          checking: "正在检查…",
          capturing: "正在捕获…",
          current: "上次检查时未更改",
          changed: "捕获后已更改",
          scopeChanged: "来自其他工作区",
          unsupported: "无法捕获文本",
          unavailable: "无法读取文件",
        },
        hint: {
          keepsCapture: "{{time}} 捕获的文本仍保持附加。",
          pathOnly: "仅发送文件路径。",
          changed: "在你附加最新版本之前，消息将发送 {{time}} 捕获的文本。",
          scopeChanged:
            "在其他电脑或工作区捕获。请移除后，从此工作区重新附加该文件。",
          unsupported: "在此工作区中，捕获支持最大 256 KiB 的 UTF-8 文本文件。",
          unavailable: "请检查连接以及你对此项目的访问权限。",
        },
        view: {
          changes: "更改",
          captured: "已捕获",
          latest: "最新",
        },
        comparison: {
          checkAgainLabel: "再次检查文件，不更改附件",
          tooLarge: "文件过大，无法逐行比较。将完整显示每个版本。",
          lineEndings: "仅行尾发生了变化。请比较确切的版本。",
          statsLabel: "新增 {{added}} 行，删除 {{removed}} 行",
          refreshHint:
            "重新读取文件并替换已捕获的文本。你的消息和文件保持不变。",
        },
      },
      guided: {
        title: "你想更改什么？",
        screenshotHint: "添加截图来说明你的想法。",
        starters: {
          feature: "添加功能",
          look: "更改外观",
          fix: "修复问题",
        },
        starterDrafts: {
          feature: "我想添加一个功能，",
          look: "我想更改应用的外观。",
          fix: "有些功能不正常。事情经过是： ",
        },
        task: {
          agent: "修改应用",
          plan: "规划",
          ask: "提问",
          more: "更多任务选项",
          title: "任务帮助",
          agentHint: "对此应用进行更改。",
          askHint: "请求解释；当前权限仍然适用。",
        },
        progress: {
          needsInput: "需要你的输入",
          needsInputHint: "请在此聊天中查看问题或权限请求。",
          starting: "正在开始处理你的请求",
          working: "正在处理你的请求",
          stopping: "正在停止此请求",
          failed: "请求失败",
          failedHint: "请在此聊天中查看错误，然后选择如何继续。",
        },
      },
      placeholders: {
        desktop: "给智能体发消息，标记 @files，或使用 /commands 和 /skills",
        mobile: "消息, @files, /commands",
        fallback: "消息...",
        terminal: "提示符",
      },
      input: {
        terminalAccessibilityLabel: "终端提示符",
      },
      attachments: {
        recentPrompts: "最近的提示词",
        addImage: "添加图片",
        addMedia: "添加照片或视频",
        pasteImage: "粘贴图片",
        addFile: "上传文件",
        addIssueOrPr: "添加 issue 或 PR",
        addIssueOrPr_mr: "添加 issue 或 MR",
        dropImagesHere: "将图片拖放到这里",
        dropFilesHere: "将文件拖放到此处",
        editQueuedMessage: "编辑排队消息",
        sendQueuedMessageNow: "立即发送排队消息",
        openImage: "打开图片附件",
        removeImage: "移除图片附件",
        removeFile: "移除文件附件",
        openGithub: "打开 {{kind}} {{number}}",
        removeGithub: "移除 {{kind}} {{number}}",
        element: "元素",
        openBrowserElement: "打开浏览器元素附件",
        removeBrowserElement: "移除浏览器元素附件",
        openReview: "打开 review 附件",
        removeReview: "移除 review 附件",
      },
      errors: {
        uploadFailed: "文件上传失败",
        fileTooLarge: "{{fileName}} 过大（最大 {{size}}）",
      },
    },
    workspace: {
      fileExplorer: {
        gitStatus: {
          statuses: {
            modified: "已修改",
            added: "已添加",
            deleted: "已删除",
            untracked: "未跟踪",
            conflicted: "有冲突",
            renamed: "已重命名",
          },
          directory: "{{count}} 个已更改文件；包含{{status}}",
          directory_one: "{{count}} 个已更改文件；包含{{status}}",
          directory_other: "{{count}} 个已更改文件；包含{{status}}",
          staleDescription: "{{status}}；上次已知的 Git 状态",
          clean: "没有 Git 更改",
          changed: "{{count}} 个已更改文件",
          changed_one: "{{count}} 个已更改文件",
          changed_other: "{{count}} 个已更改文件",
          states: {
            loading: "正在加载 Git 状态…",
            limited: "部分 Git 更改不可用。请刷新或查看更改。",
            unsupported: "此电脑上无法使用 Git 状态",
            offline: "此电脑离线时无法使用 Git 状态",
            stale: "正在显示上次已知的 Git 状态。连接后请刷新。",
            unavailable: "Git 状态不可用。请刷新后重试。",
            "not-git": "不是 Git 仓库",
          },
        },
        import: {
          drop: "将文件拖放到 {{directory}}",
          progress: "正在导入 {{name}}...",
          complete: "已导入 {{count}} 个文件。失败：{{failed}}。",
          foldersUnsupported:
            "请逐个拖放文件。不支持导入文件夹 (FILE_IMPORT_DIRECTORY_UNSUPPORTED)。",
          tooLarge:
            "{{name}} 超过 8 MiB 的导入上限 (FILE_IMPORT_TOO_LARGE)。请选择更小的文件。",
          replaceTitle: "替换文件？",
          replaceMessage: "用拖放的文件替换 {{path}}？",
          replace: "替换",
          failed: "无法导入 {{name}} ({{code}})。",
          refreshFailed:
            "文件已导入，但列表无法刷新。请使用刷新 (FILE_IMPORT_REFRESH_FAILED)。",
        },
      },
      tabs: {
        fallback: {
          newAgent: "新建 Agent",
          setup: "设置",
          workspaceSetup: "工作区设置",
          terminal: "终端",
          browser: "浏览器",
          preview: "预览",
          remoteDesktop: "远程桌面",
          tasks: "任务",
          localApps: "此电脑上的应用",
          agent: "智能体",
          workspace: "工作区",
        },
        menu: {
          copyFilePath: "复制文件路径",
        },
        actions: {
          pullRequest: "拉取请求",
          terminalProfilesMenu: "终端配置文件",
          editTerminalProfiles: "编辑配置文件",
        },
        toasts: {
          filePathCopiedLabel: "文件路径",
        },
      },
      git: {
        reviewBase: {
          title: "比较基准",
          trigger: "比较基准：{{base}}",
          workspace: "工作区基准",
          search: "搜索已加载的分支",
          empty: "没有匹配的已加载分支。",
          loading: "正在加载比较分支…",
          failed: "比较分支不可用。请重试或使用工作区基准。",
          unsupported: "选择比较基准需要此电脑上更新的 Git 引用支持。",
          offline: "请重新连接以选择比较基准。",
          denied: "当前工作区访问权限下无法使用比较分支。",
          loadMore: "加载更多分支",
          retry: "重试",
          reset: "使用工作区基准",
          local: "本地分支",
          remote: "远程分支",
          storage: "无法在此设备上记住该选择。",
          coverage: "搜索范围为已加载的分支。加载更多以包含其他分支。",
          unavailable:
            "此电脑上无法使用已保存的比较基准。请使用工作区基准或选择其他分支。",
        },
        diff: {
          base: "基准",
          commits: {
            title: "提交",
          },
        },
        openInEditor: {
          openFileIn: "在 {{target}} 中打开 {{fileName}}",
        },
        pr: {
          sections: {
            pipeline: "流水线",
          },
          accessibility: {
            checkStatus: {
              manual: "手动",
            },
          },
        },
      },
    },
    panels: {
      repository: {
        currentRepository: "当前仓库",
        repositoryViews: "仓库视图",
        fetchRemote: "抓取 {{remote}}",
        openRepositoryIn: "在 {{target}} 中打开仓库",
        openIn: "在 {{target}} 中打开",
        noLocalChanges: "没有本地更改",
        selectChangedFile: "选择一个已更改的文件",
        cleanWorktreeHint: "此工作树中没有未提交的更改。请选择下一步操作。",
        reviewFilesHint: "在左侧选择一个文件，查看其工作区和暂存的更改。",
        reviewBranch: "审查此分支",
        viewRepositoryFiles: "查看仓库中的文件",
        openRepositoryOnGitHub: "在 GitHub 上打开仓库页面",
        viewOnGitHub: "在 GitHub 上查看",
        label: "GitHub",
        subtitle: "更改、历史记录、分支、工作树和拉取请求",
        section: "GitHub 视图",
        notGit: "GitHub 控件需要 Git 仓库。文件仍可在资源管理器中使用。",
        history: "历史记录",
        branches: "分支",
        worktrees: "工作树",
        pullRequest: "拉取请求",
        pullRequest_mr: "合并请求",
        changes: "更改",
        currentWorktree: "当前工作树",
        switchWorktree: "切换工作树：{{name}}",
        openChanges: "在资源管理器中打开更改",
        changesNeedUpdate:
          "更新此计算机上的 Amble，即可在此查看并暂存文件。更改仍可在资源管理器中查看。",
        repositoryName: "仓库",
        currentBranch: "当前分支",
        upToDate: "与 {{upstream}} 保持同步",
        selectCommit: "选择一个提交",
        selectCommitHint: "从历史记录中选择一个提交以查看其更改。",
        loading: "正在加载仓库…",
        retry: "重试",
        refresh: "刷新",
        gitActions: "Git 操作",
        help: {
          action: "帮助",
          title: "Git 帮助",
          back: "返回仓库",
          allTopics: "所有主题",
          search: "搜索 Git 帮助",
          noResults: "没有匹配的主题。请尝试 Git 命令或更短的短语。",
          language: "Git 指南目前为英文。示例用于解释终端命令，不会运行它们。",
          inAmble: "在 Amble 中",
          howTo: "使用方法",
          examples: "终端示例",
          exampleHint:
            "请替换示例中的路径、分支和提交名称。使用命令前请先阅读步骤。",
          caution: "继续之前",
          manual: "打开 Git 手册",
          related: "相关主题",
          loading: "正在加载 Git 帮助…",
        },
        offline: "电脑已断开连接。正在显示上次已知的仓库数据。",
        statusError: "无法加载仓库状态。请使用刷新重试。",
        detachedHead: "分离的 HEAD",
        uncommitted: "未提交的更改",
        syncStatus: "领先 {{ahead}} · 落后 {{behind}}（{{upstream}}）",
        current: "当前",
        historyTitle: "提交历史",
        searchHistory: "按消息、作者或 SHA 搜索提交",
        searchCommits: "搜索提交",
        clearSearch: "清除搜索",
        recent: "最近历史",
        ahead: "领先于基准",
        onBase: "位于基准",
        onBaseBranch: "位于 {{branch}}",
        openCommit: "打开提交",
        changedFiles: "{{count}} 个已更改文件",
        unpushed: "未推送",
        local: "本地",
        remote: "远程",
        branchSync: "领先 {{ahead}} · 落后远程 {{behind}}",
        noCommits: "没有符合此视图的提交。",
        historyLimit: "领先于基准的提交，以及最近 10 个基准提交。",
        historyUnsupported: "请更新电脑以查看提交历史。",
        historyError: "无法加载提交历史。",
        switchBranch: "切换分支",
        searchBranches: "搜索本地和远程分支",
        searchBranchesShort: "搜索分支",
        noBranches: "没有匹配的分支。",
        branchesError: "无法加载分支。",
        branchLimit: "最多显示 200 个匹配项。请搜索以查找其他分支。",
        archivesShow: "已归档工作区",
        archivesBack: "活动工作区",
        archivesRecovery:
          "打开已归档工作区以查看恢复选项。恢复需要单独明确操作；已删除的未提交更改无法恢复。",
        archivesEmpty: "此页没有已归档工作区。",
        archivesOpen: "查看恢复选项",
        archivesOpenNamed: "查看 {{name}} 的恢复选项",
        archivesPrevious: "上一页",
        archivesNext: "下一页",
        archivesArchive: "归档工作区…",
        archivesArchiveNamed: "归档 {{name}}",
        archivesArchiveUnavailable:
          "归档前需查看存在、受管理且未锁定的关联工作树。",
        worktreesTitle: "Amble 工作树",
        worktreesScope: "此项目在这台电脑上已注册到 Amble 的工作区。",
        worktree: "工作树",
        localCheckout: "本地工作区",
        newWorkspace: "新建",
        open: "打开",
        dependencyAlerts: "依赖项警报",
        plugin: {
          "not-installed": "GitHub 面板是一个插件，尚未安装在这台电脑上。",
          disabled: "GitHub 面板插件已安装，但已被停用。",
          failed: "GitHub 面板插件启动失败。",
          unknown: "Amble 无法确认是否已安装 GitHub 面板插件。",
        },
      },
      pullRequest: {
        label: "拉取请求",
      },
      diff: {
        diffLabel: "差异",
      },
    },
    review: {
      structured: {
        title: "审查进度",
        summary: "已审查 {{reviewed}} / {{total}} 个文件",
        open: "审查工具",
        suggest: "建议替换",
        replacement: "替换代码",
        original: "已审查的原始内容",
        endLine: "最后一行",
        note: "审查备注",
        save: "保存建议",
        edit: "编辑建议",
        current: "当前修订版",
        stale: "已过期的建议",
        unavailable: "修订版不可用",
        unavailableHint: "请重新连接到提供审查修订版的主机。",
        filteredHint: "显示空白字符更改，以将文件标记为已审查。",
        partialHint: "此比较正在加载、不完整或失败时，无法使用审查进度。",
        staleHint:
          "已审查的版本发生了变化。此建议会保留在你的草稿中，并从反馈中排除。",
        rangeHint: "在新版本一侧最多选择 200 个连续的可见行。",
        artifactHint: "保存会添加一条审查建议，不会更改文件。",
        mark: "标记为已审查",
        reviewed: "已审查",
        empty: "没有可审查的文件",
        staleCount: "{{count}} 条建议需要审查",
        tooLong: "替换代码过长。",
        invalidRange: "请选择有效的可见行范围。",
        progressHint: "审查标记仅适用于此比较修订版。",
      },
    },
    settings: {
      general: {
        accountListSync: {
          label: "同步聊天和工作区列表",
          description: "在设备之间同步聊天、置顶项和侧边栏布局。",
          offEffect: "关闭同步后，当前列表会保留在此设备上。其他设备不受影响。",
          "signed-out":
            "登录以同步置顶项和列表顺序。聊天标签页通过已连接的主机同步。",
          disabled: "此设备上已关闭。你的其他设备不受影响。",
          syncing: "正在同步…",
          synced: "已是最新",
          unavailable: "暂时无法同步。更改会保留在此设备上；请继续在本地工作。",
          capacity: "同步存储空间已满。新的更改会保留在此设备上。",
          storageFull:
            "此设备上的列表存储空间已满。更改尚未保存；请保持 Amble 打开。",
          storageFailed:
            "无法在此设备上保存聊天/工作区列表的更改。请保持 Amble 打开以保留这些更改。",
        },
      },
    },
    chrome: {
      remoteDesktop: "远程桌面",
      workspaceTools: "工作区工具",
      managePreviews: "管理应用预览",
      reviewChanges: "查看更改",
      appControls: "应用控制",
      runApp: "运行应用",
      openingApp: "正在打开应用...",
      refreshScripts: "刷新脚本",
      refreshingScripts: "正在刷新脚本…",
      editScripts: "编辑脚本",
      scriptCompleted: "已完成",
      scriptStopped: "已停止",
      viewErrorTimeline: "查看错误时间线和终端",
      viewRunTimeline: "查看运行时间线和终端",
      openNamedInStudio: "在 Studio 中打开 {{name}}",
      openInStudio: "在 Studio 中打开",
      askAgentFix: "让智能体修复 {{name}}",
      failureResponsibility: "故障责任",
      failureResponsibilityFor: "{{name}} 的故障责任",
      runScript: "运行 {{name}}",
      appService: "应用服务",
      command: "命令",
      workspaceLocation: "工作区位置",
      computer: "电脑",
      projectComputerLabel: "项目 {{project}}，电脑 {{computer}}",
      unknownProject: "未知项目",
      projectComputerHint: "显示完整的项目和电脑名称",
      agentRunning: "智能体运行中",
    },
    nav: {
      app: "应用",
      desktop: "桌面",
      agent: "智能体",
    },
    tools: {
      backToWorkspace: "返回工作区",
      workspaceUnavailable: "工作区不可用。请返回项目页检查这台电脑。",
      tool: "工具",
      selectTool: "选择工具",
      noTools: "没有可用的工作区工具",
      requiresNewer: "工作区工具需要更新版本的 Amble 主机以及相应的访问权限。",
      names: {
        tasks: "任务",
        board: "工作区看板",
        environments: "开发环境（实验性）",
        cleanup: "工作区清理",
      },
    },
    modes: {
      agent: {
        label: "智能体",
        description: "进行修改并完成整个任务。",
      },
      plan: {
        label: "计划",
        description: "探索方案并制定计划。",
      },
      debug: {
        label: "调试",
        description: "调查问题、修复根因并验证。",
      },
      multitask: {
        label: "多任务",
        description: "将工作拆分给并行的智能体。",
      },
      ask: {
        label: "提问",
        description: "提问并获得解释。",
      },
      orchestrate: {
        label: "编排",
        description: "拆分工作：在本机、跨电脑或使用远程模型。",
      },
      manager: {
        label: "管理者",
        description: "提出范围明确的工作、协调专家并审查结果。",
      },
      title: "任务模式",
      accessibility: "任务模式：{{mode}}",
    },
  },
  de: {
    composer: {
      fileFreshness: {
        capture: "Capture-Datei",
        check: "Auf Änderungen prüfen",
        checkAgain: "Erneut prüfen",
        retry: "Erneut versuchen",
        review: "Überprüfen Sie die Änderungen",
        hideReview: "Änderungen ausblenden",
        refresh: "Hängen Sie die neueste Version an",
        captured: "Erfasster Anhang",
        latest: "Zuletzt überprüfte Datei",
        disabled:
          "Stellen Sie eine Verbindung zum Computer her und beenden Sie den aktuellen Sendevorgang, um die Dateien zu überprüfen.",
        badge: {
          reference: "Nur Pfad",
          captured: "Text erfasst {{time}}",
          checking: "Wird geprüft …",
          capturing: "Erfassen…",
          current: "Bei der letzten Überprüfung unverändert",
          changed: "Seit der Erfassung geändert",
          scopeChanged: "Aus einem anderen Arbeitsbereich",
          unsupported: "Text kann nicht erfasst werden",
          unavailable: "Datei kann nicht gelesen werden",
        },
        hint: {
          keepsCapture: "Der erfasste Text {{time}} bleibt angehängt.",
          pathOnly: "Es wird nur der Dateipfad gesendet.",
          changed:
            "Die Nachricht sendet den erfassten Text {{time}}, bis Sie die neueste Version anhängen.",
          scopeChanged:
            "Auf einem anderen Computer oder Arbeitsplatz aufgenommen. Entfernen Sie es und hängen Sie die Datei aus diesem Arbeitsbereich an.",
          unsupported:
            "Capture unterstützt in diesem Arbeitsbereich UTF-8-Textdateien mit bis zu 256 KiB.",
          unavailable:
            "Überprüfen Sie die Verbindung und Ihren Zugriff auf dieses Projekt.",
        },
        view: {
          changes: "Änderungen",
          captured: "Gefangen",
          latest: "Neueste",
        },
        comparison: {
          checkAgainLabel:
            "Überprüfen Sie die Datei erneut, ohne den Anhang zu ändern",
          tooLarge:
            "Zu groß, um Zeile für Zeile zu vergleichen. Jede Version wird vollständig angezeigt.",
          lineEndings:
            "Lediglich die Zeilenenden wurden geändert. Vergleichen Sie die genauen Versionen.",
          statsLabel:
            "{{added}} Zeilen hinzugefügt, {{removed}} Zeilen entfernt",
          refreshHint:
            "Liest die Datei erneut und ersetzt den erfassten Text. Ihre Nachricht und die Datei bleiben unverändert.",
        },
      },
      guided: {
        title: "Was möchten Sie ändern?",
        screenshotHint:
          "Fügen Sie einen Screenshot hinzu, um zu zeigen, was Sie meinen.",
        starters: {
          feature: "Fügen Sie eine Funktion hinzu",
          look: "Ändern Sie das Aussehen",
          fix: "Beheben Sie ein Problem",
        },
        starterDrafts: {
          feature: "Ich würde gerne eine Funktion hinzufügen",
          look: "Ich möchte das Aussehen der App ändern.",
          fix: "Etwas funktioniert nicht. Folgendes ist passiert:",
        },
        task: {
          agent: "App ändern",
          plan: "Vorhaben",
          ask: "Eine Frage stellen",
          more: "Weitere Aufgabenoptionen",
          title: "Helfen Sie bei dieser Aufgabe",
          agentHint: "Nehmen Sie Änderungen an dieser App vor.",
          askHint:
            "Fordern Sie eine Erklärung an; Die aktuellen Berechtigungen gelten weiterhin.",
        },
        progress: {
          needsInput: "Benötigt Ihren Input",
          needsInputHint:
            "Überprüfen Sie die Frage oder Erlaubnisanfrage in diesem Chat.",
          starting: "Starten Sie Ihre Anfrage",
          working: "Wir arbeiten an Ihrer Anfrage",
          stopping: "Diese Anfrage wird gestoppt",
          failed: "Die Anfrage ist fehlgeschlagen",
          failedHint:
            "Überprüfen Sie den Fehler in diesem Chat und wählen Sie dann aus, wie Sie fortfahren möchten.",
        },
      },
      placeholders: {
        desktop:
          "Schreiben Sie dem Agenten eine Nachricht, markieren Sie @files oder verwenden Sie /commands und /skills.",
        mobile: "Nachricht, @files, /commands",
        fallback: "Nachricht...",
        terminal: "Prompt",
      },
      input: {
        terminalAccessibilityLabel: "Terminal-Eingabeaufforderung",
      },
      attachments: {
        recentPrompts: "Aktuelle Eingabeaufforderungen",
        addImage: "Bild hinzufügen",
        addMedia: "Fügen Sie Fotos oder Videos hinzu",
        pasteImage: "Bild einfügen",
        addFile: "Datei hochladen",
        addIssueOrPr: "Problem hinzufügen oder PR",
        addIssueOrPr_mr: "Problem hinzufügen oder MR",
        dropImagesHere: "Legen Sie Bilder hier ab",
        dropFilesHere: "Legen Sie die Dateien hier ab",
        editQueuedMessage: "Nachricht in der Warteschlange bearbeiten",
        sendQueuedMessageNow:
          "Senden Sie jetzt eine Nachricht in der Warteschlange",
        openImage: "Bildanhang öffnen",
        removeImage: "Bildanhang entfernen",
        removeFile: "Dateianhang entfernen",
        openGithub: "Öffnen Sie {{kind}} {{number}}",
        removeGithub: "Entfernen {{kind}} {{number}}",
        element: "Element",
        openBrowserElement: "Browser-Element-Anhang öffnen",
        removeBrowserElement: "Entfernen Sie den Browserelement-Anhang",
        openReview: "Bewertungsanhang öffnen",
        removeReview: "Bewertungsanhang entfernen",
      },
      errors: {
        uploadFailed: "Datei konnte nicht hochgeladen werden",
        fileTooLarge: "{{fileName}} ist zu groß (maximal {{size}})",
      },
    },
    workspace: {
      fileExplorer: {
        gitStatus: {
          statuses: {
            modified: "Geändert",
            added: "Hinzugefügt",
            deleted: "Gelöscht",
            untracked: "Nicht verfolgt",
            conflicted: "Widersprüchlich",
            renamed: "Umbenannt",
          },
          directory: "{{count}} geänderte Dateien; beinhaltet {{status}}",
          directory_one: "{{count}} Datei geändert; beinhaltet {{status}}",
          directory_other: "{{count}} geänderte Dateien; beinhaltet {{status}}",
          staleDescription: "{{status}}; letzter bekannter Git Status",
          clean: "Keine Git Änderungen",
          changed: "{{count}} Dateien geändert",
          changed_one: "{{count}} Datei geändert",
          changed_other: "{{count}} Dateien geändert",
          states: {
            loading: "Git-Status wird geladen?",
            limited:
              "Einige Git Änderungen sind nicht verfügbar. Aktualisieren oder Änderungen anzeigen.",
            unsupported:
              "Der Status Git ist auf diesem Computer nicht verfügbar",
            offline:
              "Der Status Git ist nicht verfügbar, während dieser Computer offline ist",
            stale:
              "Zeigt den letzten bekannten Git-Status. Bei Verbindung aktualisieren.",
            unavailable:
              "Der Status Git ist nicht verfügbar. Aktualisieren Sie, um es erneut zu versuchen.",
            "not-git": "Kein Git-Repository",
          },
        },
        import: {
          drop: "Dateien in {{directory}} ablegen",
          progress: "{{name}} wird importiert...",
          complete:
            "Importierte {{count}} Datei(en). Fehlgeschlagen: {{failed}}.",
          foldersUnsupported:
            "Legen Sie Dateien einzeln ab. Der Ordnerimport wird nicht unterstützt (FILE_IMPORT_DIRECTORY_UNSUPPORTED).",
          tooLarge:
            "{{name}} überschreitet das Importlimit von 8 MiB (FILE_IMPORT_TOO_LARGE). Wählen Sie eine kleinere Datei.",
          replaceTitle: "Datei ersetzen?",
          replaceMessage: "{{path}} durch die abgelegte Datei ersetzen?",
          replace: "Ersetzen",
          failed: "{{name}} ({{code}}) konnte nicht importiert werden.",
          refreshFailed:
            "Dateien wurden importiert, aber die Liste konnte nicht aktualisiert werden. Verwenden Sie Aktualisieren (FILE_IMPORT_REFRESH_FAILED).",
        },
      },
      tabs: {
        fallback: {
          newAgent: "Neuer Agent",
          setup: "Einrichtung",
          workspaceSetup: "Arbeitsbereichseinrichtung",
          terminal: "Terminal",
          browser: "Browser",
          preview: "Vorschau",
          remoteDesktop: "Remotedesktop",
          tasks: "Aufgaben",
          localApps: "Remotedesktop",
          agent: "Agent",
          workspace: "Arbeitsbereich",
        },
        menu: {
          copyFilePath: "Dateipfad kopieren",
        },
        actions: {
          pullRequest: "Pull-Anfrage",
          terminalProfilesMenu: "Terminalprofile",
          editTerminalProfiles: "Profile bearbeiten",
        },
        toasts: {
          filePathCopiedLabel: "Dateipfad",
        },
      },
      git: {
        reviewBase: {
          title: "Vergleichsbasis",
          trigger: "Vergleichsbasis: {{base}}",
          workspace: "Arbeitsplatzbasis",
          search: "Durchsuchen Sie geladene Zweige",
          empty: "Es stimmen keine geladenen Zweige überein.",
          loading: "Vergleichszweige werden geladen…",
          failed:
            "Vergleichszweige sind nicht verfügbar. Versuchen Sie es erneut oder verwenden Sie die Arbeitsbereichsbasis.",
          unsupported:
            "Die Auswahl einer Vergleichsbasis erfordert eine aktualisierte Git Referenzunterstützung auf diesem Computer.",
          offline:
            "Stellen Sie die Verbindung erneut her, um eine Vergleichsbasis auszuwählen.",
          denied:
            "Vergleichszweige sind für diesen Arbeitsbereichszugriff nicht verfügbar.",
          loadMore: "Laden Sie weitere Zweige",
          retry: "Erneut versuchen",
          reset: "Arbeitsbereichsbasis verwenden",
          local: "Lokale Niederlassung",
          remote: "Remote-Zweig",
          storage:
            "Diese Auswahl konnte auf diesem Gerät nicht gespeichert werden.",
          coverage:
            "Die Suche deckt geladene Zweige ab. Laden Sie mehr, um zusätzliche Zweige einzuschließen.",
          unavailable:
            "Die gespeicherte Vergleichsbasis ist auf diesem Computer nicht verfügbar. Nutzen Sie die Arbeitsbereichsbasis oder wählen Sie einen anderen Zweig.",
        },
        diff: {
          base: "Base",
          commits: {
            title: "Commits",
          },
        },
        openInEditor: {
          openFileIn: "Öffnen Sie {{fileName}} in {{target}}",
        },
        pr: {
          sections: {
            pipeline: "Pipeline",
          },
          accessibility: {
            checkStatus: {
              manual: "Manuell",
            },
          },
        },
      },
    },
    panels: {
      repository: {
        currentRepository: "Aktuelles Repository",
        repositoryViews: "Repository-Ansichten",
        fetchRemote: "Holen Sie sich {{remote}}",
        openRepositoryIn: "Öffnen Sie das Repository in {{target}}",
        openIn: "Öffnen in {{target}}",
        noLocalChanges: "Keine lokalen Änderungen",
        selectChangedFile: "Wählen Sie eine geänderte Datei aus",
        cleanWorktreeHint:
          "In diesem Arbeitsbaum gibt es keine nicht festgeschriebenen Änderungen. Wählen Sie, was als Nächstes zu tun ist.",
        reviewFilesHint:
          "Wählen Sie links eine Datei aus, um deren funktionierende und bereitgestellte Änderungen zu überprüfen.",
        reviewBranch: "Überprüfen Sie diesen Zweig",
        viewRepositoryFiles:
          "Sehen Sie sich die Dateien in Ihrem Repository an",
        openRepositoryOnGitHub: "Öffnen Sie die Repository-Seite unter GitHub",
        viewOnGitHub: "Anzeigen auf GitHub",
        label: "GitHub",
        subtitle: "Änderungen, Verlauf, Zweige, Arbeitsbäume und Pull-Anfragen",
        section: "GitHub Ansicht",
        notGit:
          "GitHub-Steuerelemente benötigen ein Git-Repository. Dateien bleiben im Explorer verfügbar.",
        history: "Geschichte",
        branches: "Zweige",
        worktrees: "Arbeitsbäume",
        pullRequest: "Pull-Anfrage",
        pullRequest_mr: "Zusammenführungsanfrage",
        changes: "Änderungen",
        currentWorktree: "Aktueller Arbeitsbaum",
        switchWorktree: "Arbeitsbaum wechseln: {{name}}",
        openChanges: "Öffnen Sie Änderungen im Explorer",
        changesNeedUpdate:
          "Aktualisieren Sie Amble auf diesem Computer, um Dateien hier zu überprüfen und bereitzustellen. Änderungen bleiben im Explorer verfügbar.",
        repositoryName: "Repository",
        currentBranch: "Aktueller Zweig",
        upToDate: "Auf dem neuesten Stand mit {{upstream}}",
        selectCommit: "Wählen Sie einen Commit aus",
        selectCommitHint:
          "Wählen Sie einen Commit aus dem Verlauf aus, um dessen Änderungen zu überprüfen.",
        loading: "Repository wird geladen…",
        retry: "Erneut versuchen",
        refresh: "Aktualisieren",
        gitActions: "Git Aktionen",
        help: {
          action: "Helfen",
          title: "Git Hilfe",
          back: "Zurück zum Repository",
          allTopics: "Alle Themen",
          search: "Durchsuchen Sie Git Hilfe",
          noResults:
            "Es stimmen keine Themen überein. Versuchen Sie es mit einem Git-Befehl oder einer kürzeren Phrase.",
          language:
            "Git Leitfäden sind derzeit auf Englisch. Beispiele erläutern Terminalbefehle; Sie führen sie nicht aus.",
          inAmble: "In Amble",
          howTo: "Wie man es benutzt",
          examples: "Terminalbeispiele",
          exampleHint:
            "Ersetzen Sie Beispielpfade, Zweige und Commit-Namen. Lesen Sie die Schritte, bevor Sie einen Befehl verwenden.",
          caution: "Bevor Sie fortfahren",
          manual: "Öffnen Sie das Handbuch Git.",
          related: "Verwandte Themen",
          loading: "Git Hilfe wird geladen…",
        },
        offline:
          "Computer getrennt. Zeigt die letzten bekannten Repository-Daten an.",
        statusError:
          "Der Repository-Status konnte nicht geladen werden. Verwenden Sie „Aktualisieren“, um es erneut zu versuchen.",
        detachedHead: "Freistehender KOPF",
        uncommitted: "Nicht festgeschriebene Änderungen",
        syncStatus: "{{ahead}} voraus · {{behind}} hinter {{upstream}}",
        current: "Aktuell",
        historyTitle: "Commit-Verlauf",
        searchHistory: "Durchsuchen Sie Commits nach Nachricht, Autor oder SHA",
        searchCommits: "Such-Commits",
        clearSearch: "Suche löschen",
        recent: "Jüngste Geschichte",
        ahead: "Vor der Basis",
        onBase: "Auf der Basis",
        onBaseBranch: "Am {{branch}}",
        openCommit: "Commit öffnen",
        changedFiles: "{{count}} Dateien geändert",
        unpushed: "Ungepusht",
        local: "Lokal",
        remote: "Fernbedienung",
        branchSync: "{{ahead}} voraus · {{behind}} hinter der Fernbedienung",
        noCommits: "Keine Commits stimmen mit dieser Ansicht überein.",
        historyLimit:
          "Commits vor der Basis und den 10 aktuellsten Basis-Commits.",
        historyUnsupported:
          "Aktualisieren Sie den Computer, um den Commit-Verlauf anzuzeigen.",
        historyError: "Der Commit-Verlauf konnte nicht geladen werden.",
        switchBranch: "Zweig wechseln",
        searchBranches: "Durchsuchen Sie lokale und entfernte Filialen",
        searchBranchesShort: "Filialen durchsuchen",
        noBranches: "Keine passenden Zweige.",
        branchesError: "Zweige konnten nicht geladen werden.",
        branchLimit:
          "Bis zu 200 Spiele. Suchen Sie nach einer anderen Filiale.",
        archivesShow: "Archivierte Arbeitsbereiche",
        archivesBack: "Aktive Arbeitsbereiche",
        archivesRecovery:
          "Öffnen Sie einen archivierten Arbeitsbereich, um die Wiederherstellung zu überprüfen. Die Wiederherstellung ist eine separate explizite Aktion. Gelöschte, nicht festgeschriebene Änderungen können nicht wiederhergestellt werden.",
        archivesEmpty: "Keine archivierten Arbeitsbereiche auf dieser Seite.",
        archivesOpen: "Überprüfen Sie die Wiederherstellung",
        archivesOpenNamed: "Überprüfen Sie die Wiederherstellung für {{name}}",
        archivesPrevious: "Vorherige Seite",
        archivesNext: "Nächste Seite",
        archivesArchive: "Archivarbeitsbereich…",
        archivesArchiveNamed: "Archiv {{name}}",
        archivesArchiveUnavailable:
          "Die Archivierung ist erst verfügbar, wenn ein vorhandener, verwalteter, entsperrter verknüpfter Arbeitsbaum überprüft wird.",
        worktreesTitle: "Amble Arbeitsbäume",
        worktreesScope:
          "Arbeitsbereiche für dieses Projekt, registriert in Amble auf diesem Computer.",
        worktree: "Arbeitsbaum",
        localCheckout: "Lokaler Arbeitsbereich",
        newWorkspace: "Neu",
        open: "Öffnen",
        dependencyAlerts: "Abhängigkeitswarnungen",
        plugin: {
          "not-installed":
            "Das GitHub-Panel ist ein Plugin und nicht auf diesem Computer installiert.",
          disabled:
            "Das Panel-Plugin GitHub ist installiert, aber deaktiviert.",
          failed: "Das Panel-Plugin GitHub konnte nicht gestartet werden.",
          unknown:
            "Amble kann nicht bestätigen, dass das Panel-Plugin GitHub installiert ist.",
        },
      },
      pullRequest: {
        label: "Pull-Anfrage",
      },
      diff: {
        diffLabel: "Diff",
      },
    },
    review: {
      structured: {
        title: "Überprüfen Sie den Fortschritt",
        summary: "{{reviewed}} von {{total}} Dateien überprüft",
        open: "Überprüfen Sie die Tools",
        suggest: "Schlagen Sie einen Ersatz vor",
        replacement: "Ersatzcode",
        original: "Rezensiertes Original",
        endLine: "Letzte Zeile",
        note: "Rezensionsnotiz",
        save: "Vorschlag speichern",
        edit: "Vorschlag bearbeiten",
        current: "Aktuelle Revision",
        stale: "Veralteter Vorschlag",
        unavailable: "Überarbeitung nicht verfügbar",
        unavailableHint:
          "Stellen Sie erneut eine Verbindung zu einem Host her, der Rezensionsrevisionen bereitstellt.",
        filteredHint:
          "Zeigen Sie Leerzeichenänderungen an, um überprüfte Dateien zu markieren.",
        partialHint:
          "Der Überprüfungsfortschritt ist nicht verfügbar, während dieser Vergleich geladen wird, unvollständig oder fehlgeschlagen ist.",
        staleHint:
          "Die überprüfte Version hat sich geändert. Dieser Vorschlag wird in Ihren Entwürfen gespeichert und vom Feedback ausgeschlossen.",
        rangeHint:
          "Wählen Sie bis zu 200 aufeinanderfolgende sichtbare Linien auf der neuen Seite.",
        artifactHint:
          "Beim Speichern wird ein Bewertungsvorschlag hinzugefügt. Es werden keine Dateien geändert.",
        mark: "Mark überprüft",
        reviewed: "Bewertet",
        empty: "Keine überprüfbaren Dateien",
        staleCount: "{{count}} Vorschläge müssen überprüft werden",
        tooLong: "Der Ersatzcode ist zu lang.",
        invalidRange: "Wählen Sie einen gültigen sichtbaren Linienbereich.",
        progressHint:
          "Bewertungsnoten gelten nur für diese Vergleichsrevision.",
      },
    },
    settings: {
      general: {
        accountListSync: {
          label: "Chat- und Arbeitsbereichslisten synchronisieren",
          description:
            "Synchronisiert Ihre Chats, Pins und das Seitenleistenlayout geräteübergreifend.",
          offEffect:
            "Wenn Sie die Synchronisierung deaktivieren, bleiben die aktuellen Listen hier erhalten. Andere Geräte sind davon nicht betroffen.",
          "signed-out":
            "Melden Sie sich an, um Pins und Listenreihenfolge zu synchronisieren. Chat-Registerkarten werden über verbundene Hosts synchronisiert.",
          disabled:
            "Aus auf diesem Gerät. Ihre anderen Geräte sind nicht betroffen.",
          syncing: "Synchronisieren?",
          synced: "Auf dem neuesten Stand",
          unavailable:
            "Die Synchronisierung ist momentan nicht möglich. Änderungen bleiben auf diesem Gerät; Arbeiten Sie weiterhin vor Ort.",
          capacity:
            "Der Synchronisierungsspeicher ist voll. Neue Änderungen bleiben auf diesem Gerät erhalten.",
          storageFull:
            "Der Listenspeicher auf diesem Gerät ist voll. Änderungen werden nicht gespeichert; Amble offen halten.",
          storageFailed:
            "Änderungen an der Chat-/Workspace-Liste konnten auf diesem Gerät nicht gespeichert werden. Halten Sie Amble offen, um sie aufzubewahren.",
        },
      },
    },
    chrome: {
      remoteDesktop: "Remotedesktop",
      workspaceTools: "Arbeitsbereich-Tools",
      managePreviews: "App-Vorschauen verwalten",
      reviewChanges: "Überprüfen Sie die Änderungen",
      appControls: "App-Steuerelemente",
      runApp: "App ausführen",
      openingApp: "App wird geöffnet...",
      refreshScripts: "Skripte aktualisieren",
      refreshingScripts: "Erfrischende Skripte…",
      editScripts: "Bearbeiten Sie Skripte",
      scriptCompleted: "Abgeschlossen",
      scriptStopped: "Gestoppt",
      viewErrorTimeline: "Fehlerzeitleiste und Terminal anzeigen",
      viewRunTimeline: "Laufzeitleiste und Terminal anzeigen",
      openNamedInStudio: "{{name}} in Studio anzeigen",
      openInStudio: "Im Studio ansehen",
      askAgentFix: "Bitten Sie den Agenten, das Problem zu beheben {{name}}",
      runScript: "Führen Sie {{name}} aus",
      appService: "App-Dienst",
      command: "Befehl",
      workspaceLocation: "Standort des Arbeitsbereichs",
      computer: "Computer",
      projectComputerLabel: "Projekt {{project}}, Computer {{computer}}",
      unknownProject: "Unbekanntes Projekt",
      projectComputerHint:
        "Zeigen Sie die vollständigen Projekt- und Computernamen an",
      agentRunning: "Agent läuft",
    },
    nav: {
      app: "App",
      desktop: "Desktop",
      agent: "Agent",
    },
    tools: {
      backToWorkspace: "Zurück zum Arbeitsbereich",
      workspaceUnavailable:
        "Der Arbeitsbereich ist nicht verfügbar. Kehren Sie zu „Projekte“ zurück, um diesen Computer zu überprüfen.",
      tool: "Tool",
      selectTool: "Wählen Sie ein Werkzeug aus",
      noTools: "Keine Arbeitsbereichstools verfügbar",
      requiresNewer:
        "Workspace-Tools erfordern einen neueren Amble Host und den entsprechenden Zugriff.",
      names: {
        tasks: "Aufgaben",
        board: "Arbeitsbereichstafel",
        environments: "Entwicklungsumgebung (experimentell)",
        cleanup: "Aufräumen des Arbeitsbereichs",
      },
    },
    modes: {
      agent: {
        label: "Agent",
        description:
          "Nehmen Sie Änderungen vor und führen Sie die Aufgabe durch.",
      },
      plan: {
        label: "Vorhaben",
        description: "Erkunden Sie den Ansatz und erstellen Sie einen Plan.",
      },
      debug: {
        label: "Debuggen",
        description:
          "Untersuchen Sie ein Problem, beheben Sie seine Ursache und überprüfen Sie es.",
      },
      multitask: {
        label: "Multitasking",
        description: "Teilen Sie die Arbeit auf parallele Agenten auf.",
      },
      ask: {
        label: "Fragen",
        description: "Stellen Sie Fragen und erhalten Sie Erklärungen.",
      },
      orchestrate: {
        label: "Orchestrieren",
        description:
          "Geteilte Arbeit: hier, auf mehreren Computern oder mit einem Remote-Modell.",
      },
      manager: {
        label: "Manager",
        description:
          "Schlagen Sie zielgerichtete Arbeiten vor, koordinieren Sie Spezialisten und überprüfen Sie die Ergebnisse.",
      },
      title: "Aufgabenmodus",
      accessibility: "Aufgabenmodus: {{mode}}",
    },
  },
  id: {
    composer: {
      fileFreshness: {
        capture: "Tangkap berkas",
        check: "Periksa perubahannya",
        checkAgain: "Periksa lagi",
        retry: "Coba lagi",
        review: "Tinjau perubahan",
        hideReview: "Sembunyikan perubahan",
        refresh: "Lampirkan versi terbaru",
        captured: "Lampiran yang diambil",
        latest: "File terakhir yang diperiksa",
        disabled:
          "Hubungkan ke komputer dan selesaikan pengiriman saat ini untuk memeriksa file.",
        badge: {
          reference: "Hanya jalur",
          captured: "Teks diambil {{time}}",
          checking: "Memeriksa…",
          capturing: "Menangkap…",
          current: "Tidak berubah pada pemeriksaan terakhir",
          changed: "Berubah sejak penangkapan",
          scopeChanged: "Dari ruang kerja lain",
          unsupported: "Teks tidak dapat ditangkap",
          unavailable: "Tidak dapat membaca file",
        },
        hint: {
          keepsCapture: "Teks yang diambil {{time}} tetap terlampir.",
          pathOnly: "Hanya jalur file yang dikirim.",
          changed:
            "Pesan mengirimkan teks yang diambil {{time}} hingga Anda melampirkan versi terbaru.",
          scopeChanged:
            "Diambil di komputer atau ruang kerja lain. Hapus dan lampirkan file dari ruang kerja ini.",
          unsupported:
            "Capture mendukung file teks UTF-8 hingga 256 KiB di ruang kerja ini.",
          unavailable: "Periksa koneksi dan akses Anda ke proyek ini.",
        },
        view: {
          changes: "Perubahan",
          captured: "Ditangkap",
          latest: "Terbaru",
        },
        comparison: {
          checkAgainLabel:
            "Periksa kembali file tersebut tanpa mengubah lampirannya",
          tooLarge:
            "Terlalu besar untuk membandingkan baris demi baris. Setiap versi ditampilkan secara lengkap.",
          lineEndings:
            "Hanya akhir baris yang berubah. Bandingkan versi persisnya.",
          statsLabel: "{{added}} baris ditambahkan, baris {{removed}} dihapus",
          refreshHint:
            "Membaca ulang file dan mengganti teks yang diambil. Pesan dan file Anda tetap apa adanya.",
        },
      },
      guided: {
        title: "Apa yang ingin Anda ubah?",
        screenshotHint:
          "Tambahkan tangkapan layar untuk menunjukkan maksud Anda.",
        starters: {
          feature: "Tambahkan fitur",
          look: "Ubah tampilannya",
          fix: "Perbaiki masalah",
        },
        starterDrafts: {
          feature: "Saya ingin menambahkan fitur itu",
          look: "Saya ingin mengubah tampilan aplikasi.",
          fix: "Ada yang tidak berfungsi. Inilah yang terjadi:",
        },
        task: {
          agent: "Ubah aplikasi",
          plan: "Rencana",
          ask: "Ajukan pertanyaan",
          more: "Opsi tugas lainnya",
          title: "Bantuan dengan tugas ini",
          agentHint: "Buat perubahan pada aplikasi ini.",
          askHint: "Minta penjelasan; izin saat ini masih berlaku.",
        },
        progress: {
          needsInput: "Membutuhkan masukan Anda",
          needsInputHint:
            "Tinjau pertanyaan atau permintaan izin dalam obrolan ini.",
          starting: "Memulai permintaan Anda",
          working: "Mengerjakan permintaan Anda",
          stopping: "Menghentikan permintaan ini",
          failed: "Permintaan gagal",
          failedHint:
            "Periksa kesalahan pada chat ini, lalu pilih cara melanjutkan.",
        },
      },
      placeholders: {
        desktop:
          "Kirim pesan ke agen, tandai @files, atau gunakan /commands dan /skills",
        mobile: "Pesan, @files, /commands",
        fallback: "Pesan...",
        terminal: "Prompt",
      },
      input: {
        terminalAccessibilityLabel: "Perintah terminal",
      },
      attachments: {
        recentPrompts: "Petunjuk terbaru",
        addImage: "Tambahkan gambar",
        addMedia: "Tambahkan foto atau video",
        pasteImage: "Tempel gambar",
        addFile: "Unggah berkas",
        addIssueOrPr: "Tambahkan masalah atau PR",
        addIssueOrPr_mr: "Tambahkan masalah atau MR",
        dropImagesHere: "Letakkan gambar di sini",
        dropFilesHere: "Letakkan file di sini",
        editQueuedMessage: "Edit pesan dalam antrean",
        sendQueuedMessageNow: "Kirim pesan antri sekarang",
        openImage: "Buka lampiran gambar",
        removeImage: "Hapus lampiran gambar",
        removeFile: "Hapus lampiran file",
        openGithub: "Buka {{kind}} {{number}}",
        removeGithub: "Hapus {{kind}} {{number}}",
        element: "Elemen",
        openBrowserElement: "Buka lampiran elemen browser",
        removeBrowserElement: "Hapus lampiran elemen browser",
        openReview: "Buka lampiran ulasan",
        removeReview: "Hapus lampiran ulasan",
      },
      errors: {
        uploadFailed: "Gagal mengunggah file",
        fileTooLarge: "{{fileName}} terlalu besar (maks {{size}})",
      },
    },
    workspace: {
      fileExplorer: {
        gitStatus: {
          statuses: {
            modified: "Dimodifikasi",
            added: "Ditambahkan",
            deleted: "Dihapus",
            untracked: "Tidak terlacak",
            conflicted: "Berkonflik",
            renamed: "Berganti nama",
          },
          directory: "{{count}} mengubah file; termasuk {{status}}",
          directory_one: "{{count}} mengubah file; termasuk {{status}}",
          directory_other: "{{count}} mengubah file; termasuk {{status}}",
          staleDescription: "{{status}}; status Git terakhir yang diketahui",
          clean: "Tidak ada Git perubahan",
          changed: "{{count}} mengubah file",
          changed_one: "{{count}} mengubah file",
          changed_other: "{{count}} mengubah file",
          states: {
            loading: "Memuat status Git?",
            limited:
              "Beberapa Git perubahan tidak tersedia. Segarkan atau lihat Perubahan.",
            unsupported: "Status Git tidak tersedia di komputer ini",
            offline: "Status Git tidak tersedia saat komputer ini offline",
            stale:
              "Menampilkan status Git yang terakhir diketahui. Segarkan saat terhubung.",
            unavailable:
              "Status Git tidak tersedia. Segarkan untuk mencoba lagi.",
            "not-git": "Bukan repositori Git",
          },
        },
        import: {
          drop: "Letakkan file ke {{directory}}",
          progress: "Mengimpor {{name}}...",
          complete: "File {{count}} yang diimpor. Gagal: {{failed}}.",
          foldersUnsupported:
            "Jatuhkan file satu per satu. Impor folder tidak didukung (FILE_IMPORT_DIRECTORY_UNSUPPORTED).",
          tooLarge:
            "{{name}} melebihi batas impor 8 MiB (FILE_IMPORT_TOO_LARGE). Pilih file yang lebih kecil.",
          replaceTitle: "Ganti berkas?",
          replaceMessage: "Ganti {{path}} dengan file yang dijatuhkan?",
          replace: "Ganti",
          failed: "Tidak dapat mengimpor {{name}} ({{code}}).",
          refreshFailed:
            "File telah diimpor, namun daftarnya tidak dapat disegarkan. Gunakan Segarkan (FILE_IMPORT_REFRESH_FAILED).",
        },
      },
      tabs: {
        fallback: {
          newAgent: "Agen baru",
          setup: "Penyiapan",
          workspaceSetup: "Pengaturan ruang kerja",
          terminal: "Terminal",
          browser: "Peramban",
          preview: "Pratinjau",
          remoteDesktop: "Desktop Jarak Jauh",
          tasks: "Tugas",
          localApps: "Desktop Jarak Jauh",
          agent: "Agen",
          workspace: "Ruang kerja",
        },
        menu: {
          copyFilePath: "Salin jalur file",
        },
        actions: {
          pullRequest: "Tarik permintaan",
          terminalProfilesMenu: "Profil terminal",
          editTerminalProfiles: "Sunting profil",
        },
        toasts: {
          filePathCopiedLabel: "Jalur berkas",
        },
      },
      git: {
        reviewBase: {
          title: "Basis perbandingan",
          trigger: "Basis perbandingan: {{base}}",
          workspace: "Basis ruang kerja",
          search: "Cari cabang yang dimuat",
          empty: "Tidak ada cabang yang dimuat yang cocok.",
          loading: "Memuat cabang perbandingan…",
          failed:
            "Cabang perbandingan tidak tersedia. Coba lagi atau gunakan basis ruang kerja.",
          unsupported:
            "Memilih basis perbandingan memerlukan dukungan referensi Git yang diperbarui di komputer ini.",
          offline: "Hubungkan kembali untuk memilih basis perbandingan.",
          denied:
            "Cabang perbandingan tidak tersedia untuk akses ruang kerja ini.",
          loadMore: "Muat lebih banyak cabang",
          retry: "Coba Lagi",
          reset: "Gunakan basis ruang kerja",
          local: "Cabang lokal",
          remote: "Cabang terpencil",
          storage: "Pilihan ini tidak dapat diingat pada perangkat ini.",
          coverage:
            "Pencarian mencakup cabang yang dimuat. Muat lebih banyak untuk menyertakan cabang tambahan.",
          unavailable:
            "Basis perbandingan yang disimpan tidak tersedia di komputer ini. Gunakan basis ruang kerja atau pilih cabang lain.",
        },
        diff: {
          base: "basis",
          commits: {
            title: "Berkomitmen",
          },
        },
        openInEditor: {
          openFileIn: "Buka {{fileName}} di {{target}}",
        },
        pr: {
          sections: {
            pipeline: "Saluran pipa",
          },
          accessibility: {
            checkStatus: {
              manual: "Manual",
            },
          },
        },
      },
    },
    panels: {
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
        label: "GitHub",
        subtitle:
          "Perubahan, riwayat, cabang, pohon kerja, dan permintaan tarik",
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
        searchHistory:
          "Pencarian dilakukan berdasarkan pesan, penulis atau SHA",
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
        historyUnsupported:
          "Perbarui komputer untuk melihat riwayat penerapan.",
        historyError: "Tidak dapat memuat riwayat penerapan.",
        switchBranch: "Beralih cabang",
        searchBranches: "Cari cabang lokal dan terpencil",
        searchBranchesShort: "Cari cabang",
        noBranches: "Tidak ada cabang yang cocok.",
        branchesError: "Tidak dapat memuat cabang.",
        branchLimit:
          "Hingga 200 pertandingan. Cari untuk menemukan cabang lain.",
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
        dependencyAlerts: "Peringatan ketergantungan",
        plugin: {
          "not-installed":
            "Panel GitHub adalah sebuah plugin dan tidak diinstal pada komputer ini.",
          disabled: "Plugin panel GitHub diinstal tetapi dinonaktifkan.",
          failed: "Plugin panel GitHub gagal dimulai.",
          unknown:
            "Amble tidak dapat memastikan bahwa plugin panel GitHub telah diinstal.",
        },
      },
      pullRequest: {
        label: "Tarik permintaan",
      },
      diff: {
        diffLabel: "Beda",
      },
    },
    review: {
      structured: {
        title: "Tinjau kemajuan",
        summary: "Meninjau {{reviewed}} dari {{total}} file",
        open: "Alat ulasan",
        suggest: "Sarankan penggantian",
        replacement: "Kode pengganti",
        original: "Diulas asli",
        endLine: "Baris terakhir",
        note: "Catatan ulasan",
        save: "Simpan saran",
        edit: "Sunting saran",
        current: "Revisi saat ini",
        stale: "Saran yang ketinggalan jaman",
        unavailable: "Revisi tidak tersedia",
        unavailableHint:
          "Hubungkan kembali ke host yang menyediakan revisi ulasan.",
        filteredHint:
          "Tampilkan perubahan spasi untuk menandai file yang ditinjau.",
        partialHint:
          "Kemajuan peninjauan tidak tersedia saat perbandingan ini dimuat, tidak lengkap, atau gagal.",
        staleHint:
          "Versi yang ditinjau berubah. Saran ini disimpan dalam draf Anda dan dikecualikan dari masukan.",
        rangeHint:
          "Pilih hingga 200 garis terlihat berturut-turut di sisi baru.",
        artifactHint:
          "Menyimpan menambahkan saran ulasan. Itu tidak mengubah file.",
        mark: "Tandai ditinjau",
        reviewed: "Ditinjau",
        empty: "Tidak ada file yang dapat ditinjau",
        staleCount: "{{count}} saran perlu ditinjau",
        tooLong: "Kode pengganti terlalu panjang.",
        invalidRange: "Pilih rentang garis terlihat yang valid.",
        progressHint:
          "Tanda tinjauan hanya berlaku untuk revisi perbandingan ini.",
      },
    },
    settings: {
      general: {
        accountListSync: {
          label: "Sinkronkan daftar obrolan dan ruang kerja",
          description:
            "Menyinkronkan obrolan, pin, dan tata letak bilah sisi Anda di seluruh perangkat.",
          offEffect:
            "Menonaktifkan sinkronisasi akan menyimpan daftar terkini di sini. Perangkat lain tidak terpengaruh.",
          "signed-out":
            "Masuk untuk menyinkronkan pin dan urutan daftar. Tab obrolan disinkronkan melalui host yang terhubung.",
          disabled:
            "Mati di perangkat ini. Perangkat Anda yang lain tidak terpengaruh.",
          syncing: "Menyinkronkan?",
          synced: "Terkini",
          unavailable:
            "Tidak dapat menyinkronkan saat ini. Perubahan tetap ada di perangkat ini; tetap bekerja secara lokal.",
          capacity:
            "Penyimpanan sinkronisasi penuh. Perubahan baru tetap ada di perangkat ini.",
          storageFull:
            "Penyimpanan daftar penuh di perangkat ini. Perubahan belum disimpan; biarkan Amble tetap terbuka.",
          storageFailed:
            "Tidak dapat menyimpan perubahan daftar chat/ruang kerja di perangkat ini. Biarkan Amble tetap terbuka untuk menyimpannya.",
        },
      },
    },
    chrome: {
      remoteDesktop: "Desktop Jarak Jauh",
      workspaceTools: "Alat ruang kerja",
      managePreviews: "Kelola pratinjau aplikasi",
      reviewChanges: "Tinjau perubahan",
      appControls: "Kontrol aplikasi",
      runApp: "Jalankan aplikasi",
      openingApp: "Membuka aplikasi...",
      refreshScripts: "Segarkan skrip",
      refreshingScripts: "Menyegarkan skrip…",
      editScripts: "Sunting skrip",
      scriptCompleted: "Diselesaikan",
      scriptStopped: "Dihentikan",
      viewErrorTimeline: "Lihat garis waktu kesalahan dan terminal",
      viewRunTimeline: "Lihat garis waktu dan terminal yang dijalankan",
      openNamedInStudio: "Lihat {{name}} di Studio",
      openInStudio: "Lihat di Studio",
      askAgentFix: "Minta agen untuk memperbaikinya {{name}}",
      runScript: "Jalankan {{name}}",
      appService: "Layanan aplikasi",
      command: "Perintah",
      workspaceLocation: "Lokasi ruang kerja",
      computer: "Komputer",
      projectComputerLabel: "Proyek {{project}}, komputer {{computer}}",
      unknownProject: "Proyek tidak diketahui",
      projectComputerHint: "Tampilkan proyek lengkap dan nama komputer",
      agentRunning: "Agen berjalan",
    },
    nav: {
      app: "Aplikasi",
      desktop: "Desktop",
      agent: "Agen",
    },
    tools: {
      backToWorkspace: "Kembali ke ruang kerja",
      workspaceUnavailable:
        "Ruang kerja tidak tersedia. Kembali ke Proyek untuk memeriksa komputer ini.",
      tool: "Alat",
      selectTool: "Pilih alat",
      noTools: "Tidak ada alat ruang kerja yang tersedia",
      requiresNewer:
        "Alat ruang kerja memerlukan host Amble yang lebih baru dan akses yang sesuai.",
      names: {
        tasks: "Tugas",
        board: "Papan ruang kerja",
        environments: "Lingkungan pengembangan (Eksperimental)",
        cleanup: "Pembersihan ruang kerja",
      },
    },
    modes: {
      agent: {
        label: "Agen",
        description: "Buat perubahan dan laksanakan tugas tersebut.",
      },
      plan: {
        label: "Rencana",
        description: "Jelajahi pendekatannya dan buatlah rencana.",
      },
      debug: {
        label: "Men-debug",
        description: "Selidiki masalah, perbaiki penyebabnya, dan verifikasi.",
      },
      multitask: {
        label: "Multitugas",
        description: "Bagi pekerjaan di seluruh agen paralel.",
      },
      ask: {
        label: "Bertanya",
        description: "Ajukan pertanyaan dan dapatkan penjelasan.",
      },
      orchestrate: {
        label: "Mengatur",
        description:
          "Pekerjaan terpisah: di sini, antar komputer, atau dengan model jarak jauh.",
      },
      manager: {
        label: "Manajer",
        description:
          "Usulkan cakupan kerja, koordinasikan spesialis, dan tinjau hasilnya.",
      },
      title: "Modus tugas",
      accessibility: "Mode tugas: {{mode}}",
    },
  },
  it: {
    composer: {
      fileFreshness: {
        capture: "Cattura file",
        check: "Controlla le modifiche",
        checkAgain: "Ricontrolla",
        retry: "Riprova",
        review: "Esaminare le modifiche",
        hideReview: "Nascondi modifiche",
        refresh: "Allega l'ultima versione",
        captured: "Attaccamento catturato",
        latest: "Ultimo file controllato",
        disabled:
          "Connettersi al computer e terminare l'invio corrente per controllare i file.",
        badge: {
          reference: "Solo percorso",
          captured: "Testo catturato {{time}}",
          checking: "Verifica…",
          capturing: "Catturare…",
          current: "Invariato all'ultimo controllo",
          changed: "Modificato dalla cattura",
          scopeChanged: "Da un altro spazio di lavoro",
          unsupported: "Impossibile acquisire il testo",
          unavailable: "Impossibile leggere il file",
        },
        hint: {
          keepsCapture: "Il testo catturato {{time}} rimane allegato.",
          pathOnly: "Viene inviato solo il percorso del file.",
          changed:
            "Il messaggio invia il testo catturato {{time}} finché non si allega la versione più recente.",
          scopeChanged:
            "Catturato su un altro computer o spazio di lavoro. Rimuovilo e allega il file da questa area di lavoro.",
          unsupported:
            "Capture supporta file di testo UTF-8 fino a 256 KiB in questo spazio di lavoro.",
          unavailable:
            "Controlla la connessione e il tuo accesso a questo progetto.",
        },
        view: {
          changes: "Cambiamenti",
          captured: "Catturato",
          latest: "Più recente",
        },
        comparison: {
          checkAgainLabel:
            "Controlla di nuovo il file senza modificare l'allegato",
          tooLarge:
            "Troppo grande per essere confrontato riga per riga. Ogni versione è mostrata per intero.",
          lineEndings:
            "Sono cambiate solo le terminazioni di riga. Confronta le versioni esatte.",
          statsLabel: "{{added}} righe aggiunte, {{removed}} righe rimosse",
          refreshHint:
            "Rilegge il file e sostituisce il testo catturato. Il tuo messaggio e il file rimangono così come sono.",
        },
      },
      guided: {
        title: "Cosa vorresti cambiare?",
        screenshotHint: "Aggiungi uno screenshot per mostrare cosa intendi.",
        starters: {
          feature: "Aggiungi una funzionalità",
          look: "Cambia l'aspetto",
          fix: "Risolvi un problema",
        },
        starterDrafts: {
          feature: "Vorrei aggiungere una funzionalità che",
          look: "Vorrei cambiare l'aspetto dell'app.",
          fix: "Qualcosa non funziona. Ecco cosa è successo:",
        },
        task: {
          agent: "Cambia app",
          plan: "Piano",
          ask: "Fai una domanda",
          more: "Altre opzioni di attività",
          title: "Aiuta con questo compito",
          agentHint: "Apporta modifiche a questa app.",
          askHint:
            "Richiedere una spiegazione; si applicano ancora le autorizzazioni attuali.",
        },
        progress: {
          needsInput: "Ha bisogno del tuo contributo",
          needsInputHint:
            "Esamina la domanda o la richiesta di autorizzazione in questa chat.",
          starting: "Avvio della tua richiesta",
          working: "Lavorando sulla tua richiesta",
          stopping: "Interruzione di questa richiesta",
          failed: "Richiesta non riuscita",
          failedHint:
            "Controlla l'errore in questa chat, quindi scegli come continuare.",
        },
      },
      placeholders: {
        desktop:
          "Invia un messaggio all'agente, tagga @files o utilizza /commands e /skills",
        mobile: "Messaggio, @files, /commands",
        fallback: "Messaggio...",
        terminal: "Prompt",
      },
      input: {
        terminalAccessibilityLabel: "Richiesta del terminale",
      },
      attachments: {
        recentPrompts: "Suggerimenti recenti",
        addImage: "Aggiungi immagine",
        addMedia: "Aggiungi foto o video",
        pasteImage: "Incolla l'immagine",
        addFile: "Carica file",
        addIssueOrPr: "Aggiungi problema o PR",
        addIssueOrPr_mr: "Aggiungi problema o MR",
        dropImagesHere: "Rilascia le immagini qui",
        dropFilesHere: "Rilascia i file qui",
        editQueuedMessage: "Modifica messaggio in coda",
        sendQueuedMessageNow: "Invia subito il messaggio in coda",
        openImage: "Apri l'immagine allegata",
        removeImage: "Rimuovi l'immagine allegata",
        removeFile: "Rimuovere il file allegato",
        openGithub: "Apri {{kind}} {{number}}",
        removeGithub: "Rimuovi {{kind}} {{number}}",
        element: "Elemento",
        openBrowserElement: "Apri l'allegato dell'elemento del browser",
        removeBrowserElement: "Rimuovi l'allegato dell'elemento del browser",
        openReview: "Apri l'allegato di recensione",
        removeReview: "Rimuovi l'allegato della recensione",
      },
      errors: {
        uploadFailed: "Impossibile caricare il file",
        fileTooLarge: "{{fileName}} è troppo grande (massimo {{size}})",
      },
    },
    workspace: {
      fileExplorer: {
        gitStatus: {
          statuses: {
            modified: "Modificato",
            added: "Aggiunto",
            deleted: "Eliminato",
            untracked: "Non tracciato",
            conflicted: "Conflitto",
            renamed: "Rinominato",
          },
          directory: "{{count}} ha cambiato file; include {{status}}",
          directory_one: "{{count}} ha cambiato file; include {{status}}",
          directory_other: "{{count}} ha cambiato file; include {{status}}",
          staleDescription: "{{status}}; ultimo stato Git conosciuto",
          clean: "Nessuna modifica Git.",
          changed: "{{count}} ha cambiato file",
          changed_one: "{{count}} ha cambiato file",
          changed_other: "{{count}} ha cambiato file",
          states: {
            loading: "Caricamento dello stato Git?",
            limited:
              "Alcune Git modifiche non sono disponibili. Aggiorna o visualizza le modifiche.",
            unsupported: "Lo stato Git non è disponibile su questo computer",
            offline:
              "Lo stato Git non è disponibile mentre il computer è offline",
            stale:
              "Mostra l'ultimo stato Git conosciuto. Aggiorna quando connesso.",
            unavailable:
              "Lo stato Git non è disponibile. Aggiorna per riprovare.",
            "not-git": "Non un Git repository",
          },
        },
        import: {
          drop: "Rilascia i file in {{directory}}",
          progress: "Importazione {{name}}...",
          complete: "File {{count}} importati. Non riuscito: {{failed}}.",
          foldersUnsupported:
            "Rilascia i file individualmente. L'importazione di cartelle non è supportata (FILE_IMPORT_DIRECTORY_UNSUPPORTED).",
          tooLarge:
            "{{name}} supera il limite di importazione di 8 MiB (FILE_IMPORT_TOO_LARGE). Scegli un file più piccolo.",
          replaceTitle: "Sostituire il file?",
          replaceMessage: "Sostituire {{path}} con il file eliminato?",
          replace: "Sostituisci",
          failed: "Impossibile importare {{name}} ({{code}}).",
          refreshFailed:
            "I file sono stati importati, ma non è stato possibile aggiornare l'elenco. Utilizza Aggiorna (FILE_IMPORT_REFRESH_FAILED).",
        },
      },
      tabs: {
        fallback: {
          newAgent: "Nuovo agente",
          setup: "Configurazione",
          workspaceSetup: "Configurazione dell'area di lavoro",
          terminal: "Terminale",
          browser: "Navigatore",
          preview: "Anteprima",
          remoteDesktop: "Desktop remoto",
          tasks: "Attività",
          localApps: "Desktop remoto",
          agent: "Agente",
          workspace: "Spazio di lavoro",
        },
        menu: {
          copyFilePath: "Copia il percorso del file",
        },
        actions: {
          pullRequest: "Richiesta pull",
          terminalProfilesMenu: "Profili terminali",
          editTerminalProfiles: "Modifica profili",
        },
        toasts: {
          filePathCopiedLabel: "Percorso del file",
        },
      },
      git: {
        reviewBase: {
          title: "Base di confronto",
          trigger: "Base di confronto: {{base}}",
          workspace: "Base dell'area di lavoro",
          search: "Cerca rami caricati",
          empty: "Nessun ramo caricato corrisponde.",
          loading: "Caricamento dei rami di confronto…",
          failed:
            "I rami di confronto non sono disponibili. Riprovare o utilizzare la base dell'area di lavoro.",
          unsupported:
            "La scelta di una base di confronto richiede il supporto di riferimento Git aggiornato su questo computer.",
          offline: "Riconnettiti per scegliere una base di confronto.",
          denied:
            "I rami di confronto non sono disponibili per questo accesso all'area di lavoro.",
          loadMore: "Carica più rami",
          retry: "Riprova",
          reset: "Utilizza la base dell'area di lavoro",
          local: "Filiale locale",
          remote: "Filiale remota",
          storage:
            "Questa scelta non può essere ricordata su questo dispositivo.",
          coverage:
            "La ricerca copre i rami caricati. Carica altro per includere rami aggiuntivi.",
          unavailable:
            "La base di confronto salvata non è disponibile su questo computer. Utilizza la base dell'area di lavoro o scegli un altro ramo.",
        },
        diff: {
          base: "base",
          commits: {
            title: "Si impegna",
          },
        },
        openInEditor: {
          openFileIn: "Apri {{fileName}} in {{target}}",
        },
        pr: {
          sections: {
            pipeline: "Conduttura",
          },
          accessibility: {
            checkStatus: {
              manual: "Manuale",
            },
          },
        },
      },
    },
    panels: {
      repository: {
        currentRepository: "Deposito attuale",
        repositoryViews: "Viste del repository",
        fetchRemote: "Recupera {{remote}}",
        openRepositoryIn: "Apri il repository in {{target}}",
        openIn: "Apri tra {{target}}",
        noLocalChanges: "Nessun cambiamento locale",
        selectChangedFile: "Seleziona un file modificato",
        cleanWorktreeHint:
          "Non sono presenti modifiche non confermate in questo albero di lavoro. Scegli cosa fare dopo.",
        reviewFilesHint:
          "Seleziona un file a sinistra per esaminarne il funzionamento e le modifiche graduali.",
        reviewBranch: "Esamina questo ramo",
        viewRepositoryFiles: "Visualizza i file nel tuo repository",
        openRepositoryOnGitHub: "Apri la pagina del repository su GitHub",
        viewOnGitHub: "Visualizza su GitHub",
        label: "GitHub",
        subtitle:
          "Modifiche, cronologia, rami, alberi di lavoro e richieste pull",
        section: "GitHub vista",
        notGit:
          "I GitHub controlli necessitano di un Git repository. I file rimangono disponibili in Explorer.",
        history: "Storia",
        branches: "Rami",
        worktrees: "Alberi di lavoro",
        pullRequest: "Richiesta pull",
        pullRequest_mr: "Richiesta di unione",
        changes: "Cambiamenti",
        currentWorktree: "Albero di lavoro corrente",
        switchWorktree: "Cambia albero di lavoro: {{name}}",
        openChanges: "Apri Modifiche in Explorer",
        changesNeedUpdate:
          "Aggiorna Amble su questo computer per rivedere e organizzare i file qui. Le modifiche rimangono disponibili in Explorer.",
        repositoryName: "Deposito",
        currentBranch: "Ramo attuale",
        upToDate: "Aggiornato con {{upstream}}",
        selectCommit: "Seleziona un impegno",
        selectCommitHint:
          "Scegli un commit dalla cronologia per esaminarne le modifiche.",
        loading: "Caricamento archivio…",
        retry: "Riprova",
        refresh: "Aggiorna",
        gitActions: "Git azioni",
        help: {
          action: "Aiuto",
          title: "Git aiuto",
          back: "Torna al deposito",
          allTopics: "Tutti gli argomenti",
          search: "Cerca Git aiuto",
          noResults:
            "Nessun argomento corrisponde. Prova un comando Git o una frase più breve.",
          language:
            "Git le guide sono attualmente in inglese. Gli esempi spiegano i comandi del terminale; non li eseguono.",
          inAmble: "Nel Amble",
          howTo: "Come usarlo",
          examples: "Esempi di terminali",
          exampleHint:
            "Sostituisci percorsi, rami e nomi di commit di esempio. Leggere i passaggi prima di utilizzare un comando.",
          caution: "Prima di continuare",
          manual: "Apri il manuale Git.",
          related: "Argomenti correlati",
          loading: "Caricamento della guida Git…",
        },
        offline:
          "Computer disconnesso. Visualizzazione degli ultimi dati del repository conosciuti.",
        statusError:
          "Impossibile caricare lo stato del repository. Utilizzare Aggiorna per riprovare.",
        detachedHead: "TESTA staccata",
        uncommitted: "Modifiche non vincolate",
        syncStatus: "{{ahead}} davanti · {{behind}} dietro {{upstream}}",
        current: "Attuale",
        historyTitle: "Commetti la cronologia",
        searchHistory: "Cerca commit per messaggio, autore o SHA",
        searchCommits: "La ricerca si impegna",
        clearSearch: "Cancella ricerca",
        recent: "Storia recente",
        ahead: "Davanti alla base",
        onBase: "Sulla base",
        onBaseBranch: "Il {{branch}}",
        openCommit: "Apri commit",
        changedFiles: "{{count}} ha cambiato file",
        unpushed: "Non spinto",
        local: "Locale",
        remote: "Remoto",
        branchSync: "{{ahead}} davanti · {{behind}} dietro il telecomando",
        noCommits: "Nessun commit corrisponde a questa visualizzazione.",
        historyLimit:
          "Commit prima della base e dei 10 commit base più recenti.",
        historyUnsupported:
          "Aggiorna il computer per visualizzare la cronologia dei commit.",
        historyError: "Impossibile caricare la cronologia dei commit.",
        switchBranch: "Cambia ramo",
        searchBranches: "Cerca filiali locali e remote",
        searchBranchesShort: "Cerca filiali",
        noBranches: "Nessun ramo corrispondente.",
        branchesError: "Impossibile caricare i rami.",
        branchLimit: "Fino a 200 partite. Cerca per trovare un'altra filiale.",
        archivesShow: "Aree di lavoro archiviate",
        archivesBack: "Spazi di lavoro attivi",
        archivesRecovery:
          "Aprire un'area di lavoro archiviata per esaminare il ripristino. Il ripristino è un'azione esplicita separata; le modifiche cancellate non salvate non possono essere recuperate.",
        archivesEmpty: "Nessuno spazio di lavoro archiviato in questa pagina.",
        archivesOpen: "Rivedere il recupero",
        archivesOpenNamed: "Esamina il recupero per {{name}}",
        archivesPrevious: "Pagina precedente",
        archivesNext: "Pagina successiva",
        archivesArchive: "Archivia area di lavoro…",
        archivesArchiveNamed: "Archivio {{name}}",
        archivesArchiveUnavailable:
          "L'archiviazione non è disponibile finché non viene revisionato un albero di lavoro collegato presente, gestito e sbloccato.",
        worktreesTitle: "Amble alberi di lavoro",
        worktreesScope:
          "Aree di lavoro per questo progetto registrate in Amble su questo computer.",
        worktree: "Albero di lavoro",
        localCheckout: "Spazio di lavoro locale",
        newWorkspace: "Nuovi",
        open: "Apri",
        dependencyAlerts: "Avvisi di dipendenza",
        plugin: {
          "not-installed":
            "Il pannello GitHub è un plugin e non è installato su questo computer.",
          disabled:
            "Il plugin del pannello GitHub è installato ma disabilitato.",
          failed: "Impossibile avviare il plug-in del pannello GitHub.",
          unknown:
            "Amble non può confermare che il plugin del pannello GitHub sia installato.",
        },
      },
      pullRequest: {
        label: "Richiesta pull",
      },
      diff: {
        diffLabel: "Diff",
      },
    },
    review: {
      structured: {
        title: "Esaminare i progressi",
        summary: "Revisionato {{reviewed}} di {{total}} file",
        open: "Strumenti di revisione",
        suggest: "Suggerire la sostituzione",
        replacement: "Codice sostitutivo",
        original: "Originale revisionato",
        endLine: "Ultima riga",
        note: "Nota di revisione",
        save: "Salva suggerimento",
        edit: "Modifica suggerimento",
        current: "Revisione attuale",
        stale: "Suggerimento obsoleto",
        unavailable: "Revisione non disponibile",
        unavailableHint:
          "Riconnettiti a un host che fornisce revisioni delle revisioni.",
        filteredHint:
          "Mostra le modifiche agli spazi bianchi per contrassegnare i file revisionati.",
        partialHint:
          "L'avanzamento della revisione non è disponibile durante il caricamento del confronto, è incompleto o non riuscito.",
        staleHint:
          "La versione rivista è cambiata. Questo suggerimento viene mantenuto nelle bozze ed escluso dal feedback.",
        rangeHint:
          "Scegli fino a 200 linee visibili consecutive sul nuovo lato.",
        artifactHint:
          "Il salvataggio aggiunge un suggerimento di revisione. Non modifica i file.",
        mark: "Marco ha recensito",
        reviewed: "Recensito",
        empty: "Nessun file revisionabile",
        staleCount: "{{count}} suggerimenti necessitano di revisione",
        tooLong: "Il codice sostitutivo è troppo lungo.",
        invalidRange: "Scegli un intervallo di linee visibili valido.",
        progressHint:
          "I voti di revisione si applicano solo a questa revisione comparativa.",
      },
    },
    settings: {
      general: {
        accountListSync: {
          label: "Sincronizza gli elenchi di chat e aree di lavoro",
          description:
            "Sincronizza le tue chat, i pin e il layout della barra laterale su tutti i dispositivi.",
          offEffect:
            "La disattivazione della sincronizzazione mantiene gli elenchi correnti qui. Gli altri dispositivi non sono interessati.",
          "signed-out":
            "Accedi per sincronizzare i pin e l'ordine dell'elenco. Le schede di chat si sincronizzano tramite host connessi.",
          disabled:
            "Disattivato su questo dispositivo. Gli altri tuoi dispositivi non sono interessati.",
          syncing: "Sincronizzazione?",
          synced: "Aggiornato",
          unavailable:
            "Impossibile sincronizzare in questo momento. Le modifiche rimangono su questo dispositivo; continuare a lavorare localmente.",
          capacity:
            "Lo spazio di sincronizzazione è pieno. Le nuove modifiche rimangono su questo dispositivo.",
          storageFull:
            "La memoria dell'elenco è piena su questo dispositivo. Le modifiche non vengono salvate; mantieni Amble aperto.",
          storageFailed:
            "Impossibile salvare le modifiche all'elenco chat/area di lavoro su questo dispositivo. Tieni Amble aperto per trattenerli.",
        },
      },
    },
    chrome: {
      remoteDesktop: "Desktop remoto",
      workspaceTools: "Strumenti dell'area di lavoro",
      managePreviews: "Gestisci le anteprime delle app",
      reviewChanges: "Esaminare le modifiche",
      appControls: "Controlli dell'app",
      runApp: "Esegui l'app",
      openingApp: "Apertura dell'app...",
      refreshScripts: "Aggiorna gli script",
      refreshingScripts: "Aggiornamento degli script…",
      editScripts: "Modifica script",
      scriptCompleted: "Completato",
      scriptStopped: "Interrotto",
      viewErrorTimeline:
        "Visualizza la sequenza temporale e il terminale degli errori",
      viewRunTimeline:
        "Visualizza la sequenza temporale e il terminale dell'esecuzione",
      openNamedInStudio: "Visualizza {{name}} in Studio",
      openInStudio: "Visualizza in studio",
      askAgentFix: "Chiedi all'agente di risolvere {{name}}",
      runScript: "Esegui {{name}}",
      appService: "Servizio dell'app",
      command: "Comando",
      workspaceLocation: "Posizione dell'area di lavoro",
      computer: "Computer",
      projectComputerLabel: "Progetto {{project}}, computer {{computer}}",
      unknownProject: "Progetto sconosciuto",
      projectComputerHint: "Mostra il progetto completo e i nomi dei computer",
      agentRunning: "Agente in esecuzione",
    },
    nav: {
      app: "App",
      desktop: "Desktop",
      agent: "Agente",
    },
    tools: {
      backToWorkspace: "Ritorno allo spazio di lavoro",
      workspaceUnavailable:
        "L'area di lavoro non è disponibile. Torna a Progetti per controllare questo computer.",
      tool: "Strumento",
      selectTool: "Seleziona uno strumento",
      noTools: "Nessuno strumento dell'area di lavoro disponibile",
      requiresNewer:
        "Gli strumenti dell'area di lavoro richiedono un host Amble più recente e l'accesso appropriato.",
      names: {
        tasks: "Attività",
        board: "Scheda dell'area di lavoro",
        environments: "Ambiente di sviluppo (sperimentale)",
        cleanup: "Pulizia dell'area di lavoro",
      },
    },
    modes: {
      agent: {
        label: "Agente",
        description: "Apporta modifiche e porta a termine l'attività.",
      },
      plan: {
        label: "Piano",
        description: "Esplorare l'approccio e produrre un piano.",
      },
      debug: {
        label: "Debug",
        description:
          "Esaminare un problema, correggerne la causa e verificare.",
      },
      multitask: {
        label: "Multitasking",
        description: "Suddivisione del lavoro tra agenti paralleli.",
      },
      ask: {
        label: "Chiedere",
        description: "Fai domande e ottieni spiegazioni.",
      },
      orchestrate: {
        label: "Orchestrare",
        description:
          "Lavoro suddiviso: qui, su più computer o con un modello remoto.",
      },
      manager: {
        label: "Manager",
        description:
          "Proporre un lavoro mirato, coordinare gli specialisti ed esaminare i risultati.",
      },
      title: "Modalità attività",
      accessibility: "Modalità attività: {{mode}}",
    },
  },
  pl: {
    composer: {
      fileFreshness: {
        capture: "Przechwyć plik",
        check: "Sprawdź zmiany",
        checkAgain: "Sprawdź ponownie",
        retry: "Spróbuj ponownie",
        review: "Przejrzyj zmiany",
        hideReview: "Ukryj zmiany",
        refresh: "Załącz najnowszą wersję",
        captured: "Przechwycony załącznik",
        latest: "Ostatnio sprawdzany plik",
        disabled:
          "Połącz się z komputerem i zakończ bieżące wysyłanie, aby sprawdzić pliki.",
        badge: {
          reference: "Tylko ścieżka",
          captured: "Przechwycony tekst {{time}}",
          checking: "Sprawdzanie…",
          capturing: "Przechwytywanie…",
          current: "Niezmienione przy ostatnim sprawdzeniu",
          changed: "Zmieniono od czasu przechwycenia",
          scopeChanged: "Z innego obszaru roboczego",
          unsupported: "Nie można przechwycić tekstu",
          unavailable: "Nie można odczytać pliku",
        },
        hint: {
          keepsCapture: "Przechwycony tekst {{time}} pozostaje dołączony.",
          pathOnly: "Wysyłana jest tylko ścieżka pliku.",
          changed:
            "Wiadomość wysyła przechwycony tekst {{time}} do czasu dołączenia najnowszej wersji.",
          scopeChanged:
            "Przechwycone na innym komputerze lub obszarze roboczym. Usuń go i dołącz plik z tego obszaru roboczego.",
          unsupported:
            "Capture obsługuje w tym obszarze roboczym pliki tekstowe UTF-8 o rozmiarze do 256 KiB.",
          unavailable: "Sprawdź połączenie i swój dostęp do tego projektu.",
        },
        view: {
          changes: "Zmiany",
          captured: "Złapany",
          latest: "Najnowsze",
        },
        comparison: {
          checkAgainLabel: "Sprawdź plik ponownie, bez zmiany załącznika",
          tooLarge:
            "Zbyt duży, aby porównać wiersz po wierszu. Każda wersja jest pokazana w całości.",
          lineEndings:
            "Zmieniły się jedynie zakończenia linii. Porównaj dokładne wersje.",
          statsLabel: "Dodano {{added}} wiersze, usunięto {{removed}} wiersze",
          refreshHint:
            "Ponownie odczytuje plik i zastępuje przechwycony tekst. Twoja wiadomość i plik pozostaną bez zmian.",
        },
      },
      guided: {
        title: "Co chciałbyś zmienić?",
        screenshotHint: "Dodaj zrzut ekranu, aby pokazać, co masz na myśli.",
        starters: {
          feature: "Dodaj funkcję",
          look: "Zmień wygląd",
          fix: "Napraw problem",
        },
        starterDrafts: {
          feature: "Chciałbym dodać taką funkcję",
          look: "Chciałbym zmienić wygląd aplikacji.",
          fix: "Coś nie działa. Oto co się stało:",
        },
        task: {
          agent: "Zmień aplikację",
          plan: "Plan",
          ask: "Zadaj pytanie",
          more: "Więcej opcji zadań",
          title: "Pomóż w tym zadaniu",
          agentHint: "Wprowadź zmiany w tej aplikacji.",
          askHint:
            "Poproś o wyjaśnienie; aktualne uprawnienia nadal obowiązują.",
        },
        progress: {
          needsInput: "Potrzebuje Twojego wkładu",
          needsInputHint:
            "Przejrzyj pytanie lub prośbę o pozwolenie na tym czacie.",
          starting: "Rozpoczynam Twoją prośbę",
          working: "Pracujemy na Twoją prośbę",
          stopping: "Zatrzymywanie tego żądania",
          failed: "Żądanie nie powiodło się",
          failedHint:
            "Sprawdź błąd na tym czacie, a następnie wybierz sposób kontynuowania.",
        },
      },
      placeholders: {
        desktop:
          "Wyślij wiadomość do agenta, oznacz @files lub użyj /commands i /skills",
        mobile: "Wiadomość, @files, /commands",
        fallback: "Wiadomość...",
        terminal: "Prompt",
      },
      input: {
        terminalAccessibilityLabel: "Monit terminala",
      },
      attachments: {
        recentPrompts: "Najnowsze podpowiedzi",
        addImage: "Dodaj obraz",
        addMedia: "Dodaj zdjęcia lub filmy",
        pasteImage: "Wklej obraz",
        addFile: "Prześlij plik",
        addIssueOrPr: "Dodaj problem lub PR",
        addIssueOrPr_mr: "Dodaj problem lub MR",
        dropImagesHere: "Upuść obrazy tutaj",
        dropFilesHere: "Upuść pliki tutaj",
        editQueuedMessage: "Edytuj wiadomość w kolejce",
        sendQueuedMessageNow: "Wyślij teraz wiadomość z kolejki",
        openImage: "Otwórz załącznik obrazu",
        removeImage: "Usuń załącznik obrazu",
        removeFile: "Usuń załącznik pliku",
        openGithub: "Otwórz {{kind}} {{number}}",
        removeGithub: "Usuń {{kind}} {{number}}",
        element: "Element",
        openBrowserElement: "Otwórz załącznik elementu przeglądarki",
        removeBrowserElement: "Usuń załącznik elementu przeglądarki",
        openReview: "Otwórz załącznik z recenzją",
        removeReview: "Usuń załącznik z recenzją",
      },
      errors: {
        uploadFailed: "Nie udało się przesłać pliku",
        fileTooLarge: "{{fileName}} jest za duży (maks. {{size}})",
      },
    },
    workspace: {
      fileExplorer: {
        gitStatus: {
          statuses: {
            modified: "Zmodyfikowany",
            added: "W dodatku",
            deleted: "Usunięto",
            untracked: "Nieśledzony",
            conflicted: "Konflikt",
            renamed: "Zmieniono nazwę",
          },
          directory: "{{count}} zmienione pliki; obejmuje {{status}}",
          directory_one: "{{count}} zmieniony plik; obejmuje {{status}}",
          directory_other: "{{count}} zmienione pliki; obejmuje {{status}}",
          staleDescription: "{{status}}; ostatni znany stan Git.",
          clean: "Brak Git zmian",
          changed: "{{count}} zmienił pliki",
          changed_one: "{{count}} zmieniony plik",
          changed_other: "{{count}} zmienił pliki",
          states: {
            loading: "Ładuję status Git?",
            limited:
              "Niektóre Git zmiany są niedostępne. Odśwież lub wyświetl zmiany.",
            unsupported: "Stan Git jest niedostępny na tym komputerze",
            offline:
              "Stan Git jest niedostępny, gdy ten komputer jest w trybie offline",
            stale:
              "Wyświetlanie ostatniego znanego stanu Git. Odśwież po podłączeniu.",
            unavailable:
              "Stan Git jest niedostępny. Odśwież, aby spróbować ponownie.",
            "not-git": "To nie jest repozytorium Git.",
          },
        },
        import: {
          drop: "Upuść pliki do {{directory}}",
          progress: "Importowanie {{name}}...",
          complete:
            "Zaimportowano {{count}} plików. Niepowodzenie: {{failed}}.",
          foldersUnsupported:
            "Upuść pliki pojedynczo. Import folderów nie jest obsługiwany (FILE_IMPORT_DIRECTORY_UNSUPPORTED).",
          tooLarge:
            "{{name}} przekracza limit importu 8 MiB (FILE_IMPORT_TOO_LARGE). Wybierz mniejszy plik.",
          replaceTitle: "Zamienić plik?",
          replaceMessage: "Zastąpić {{path}} usuniętym plikiem?",
          replace: "Zastąp",
          failed: "Nie można zaimportować {{name}} ({{code}}).",
          refreshFailed:
            "Pliki zostały zaimportowane, ale listy nie udało się odświeżyć. Użyj Odśwież (FILE_IMPORT_REFRESH_FAILED).",
        },
      },
      tabs: {
        fallback: {
          newAgent: "Nowy agent",
          setup: "Konfiguracja",
          workspaceSetup: "Konfiguracja obszaru roboczego",
          terminal: "Terminal",
          browser: "Przeglądarka",
          preview: "Zapowiedź",
          remoteDesktop: "Pulpit zdalny",
          tasks: "Zadania",
          localApps: "Pulpit zdalny",
          agent: "Agent",
          workspace: "Obszar roboczy",
        },
        menu: {
          copyFilePath: "Skopiuj ścieżkę pliku",
        },
        actions: {
          pullRequest: "Pociągnij żądanie",
          terminalProfilesMenu: "Profile terminali",
          editTerminalProfiles: "Edytuj profile",
        },
        toasts: {
          filePathCopiedLabel: "Ścieżka pliku",
        },
      },
      git: {
        reviewBase: {
          title: "Baza porównawcza",
          trigger: "Baza porównania: {{base}}",
          workspace: "Baza przestrzeni roboczej",
          search: "Szukaj załadowanych gałęzi",
          empty: "Żadne załadowane gałęzie nie pasują.",
          loading: "Ładowanie oddziałów porównawczych…",
          failed:
            "Oddziały porównawcze są niedostępne. Spróbuj ponownie lub użyj bazy obszaru roboczego.",
          unsupported:
            "Wybór bazy porównawczej wymaga zaktualizowanej obsługi referencyjnej Git na tym komputerze.",
          offline: "Połącz się ponownie, aby wybrać bazę porównawczą.",
          denied:
            "Gałęzie porównawcze są niedostępne dla tego obszaru roboczego.",
          loadMore: "Załaduj więcej gałęzi",
          retry: "Spróbuj ponownie",
          reset: "Użyj bazy obszaru roboczego",
          local: "Lokalny oddział",
          remote: "Oddział zdalny",
          storage: "Tego wyboru nie udało się zapamiętać na tym urządzeniu.",
          coverage:
            "Wyszukiwanie obejmuje załadowane gałęzie. Załaduj więcej, aby uwzględnić dodatkowe gałęzie.",
          unavailable:
            "Zapisana baza porównawcza jest niedostępna na tym komputerze. Skorzystaj z bazy obszaru roboczego lub wybierz inną gałąź.",
        },
        diff: {
          base: "opierać",
          commits: {
            title: "Zatwierdza",
          },
        },
        openInEditor: {
          openFileIn: "Otwórz {{fileName}} w {{target}}",
        },
        pr: {
          sections: {
            pipeline: "Rurociąg",
          },
          accessibility: {
            checkStatus: {
              manual: "Ręczny",
            },
          },
        },
      },
    },
    panels: {
      repository: {
        currentRepository: "Aktualne repozytorium",
        repositoryViews: "Widoki repozytorium",
        fetchRemote: "Pobierz {{remote}}",
        openRepositoryIn: "Otwórz repozytorium w {{target}}",
        openIn: "Otwórz w {{target}}",
        noLocalChanges: "Żadnych lokalnych zmian",
        selectChangedFile: "Wybierz zmieniony plik",
        cleanWorktreeHint:
          "W tym drzewie roboczym nie ma niezatwierdzonych zmian. Wybierz, co robić dalej.",
        reviewFilesHint:
          "Wybierz plik po lewej stronie, aby przejrzeć zmiany robocze i etapowe.",
        reviewBranch: "Przejrzyj tę gałąź",
        viewRepositoryFiles: "Wyświetl pliki w swoim repozytorium",
        openRepositoryOnGitHub: "Otwórz stronę repozytorium na GitHub",
        viewOnGitHub: "Zobacz na GitHub",
        label: "GitHub",
        subtitle:
          "Zmiany, historia, gałęzie, drzewa robocze i żądania ściągnięcia",
        section: "GitHub widok",
        notGit:
          "Kontrole GitHub wymagają repozytorium Git. Pliki pozostają dostępne w Eksploratorze.",
        history: "Historia",
        branches: "Gałęzie",
        worktrees: "Drzewa robocze",
        pullRequest: "Pociągnij żądanie",
        pullRequest_mr: "Żądanie połączenia",
        changes: "Zmiany",
        currentWorktree: "Bieżące drzewo pracy",
        switchWorktree: "Przełącz drzewo robocze: {{name}}",
        openChanges: "Otwórz zmiany w Eksploratorze",
        changesNeedUpdate:
          "Zaktualizuj Amble na tym komputerze, aby przeglądać i umieszczać pliki tutaj. Zmiany pozostają dostępne w Eksploratorze.",
        repositoryName: "Magazyn",
        currentBranch: "Obecny oddział",
        upToDate: "Na bieżąco z {{upstream}}",
        selectCommit: "Wybierz zatwierdzenie",
        selectCommitHint:
          "Wybierz zatwierdzenie z historii, aby przejrzeć zmiany w nim zawarte.",
        loading: "Ładowanie repozytorium…",
        retry: "Spróbuj ponownie",
        refresh: "Odśwież",
        gitActions: "Git działania",
        help: {
          action: "Pomoc",
          title: "Git pomocy",
          back: "Powrót do repozytorium",
          allTopics: "Wszystkie tematy",
          search: "Wyszukaj Git pomoc",
          noResults:
            "Żaden temat nie pasuje. Wypróbuj polecenie Git lub krótszą frazę.",
          language:
            "Git przewodniki są obecnie w języku angielskim. Przykłady wyjaśniają polecenia terminala; nie prowadzą ich.",
          inAmble: "W Amble",
          howTo: "Jak z niego korzystać",
          examples: "Przykłady terminali",
          exampleHint:
            "Zamień przykładowe ścieżki, gałęzie i nazwy zatwierdzeń. Przeczytaj kroki przed użyciem polecenia.",
          caution: "Zanim będziesz kontynuować",
          manual: "Otwórz Git podręcznik",
          related: "Powiązane tematy",
          loading: "Ładowanie Git pomocy…",
        },
        offline:
          "Komputer odłączony. Wyświetlanie ostatnich znanych danych repozytorium.",
        statusError:
          "Nie można wczytać stanu repozytorium. Użyj opcji Odśwież, aby spróbować ponownie.",
        detachedHead: "Odłączona GŁOWA",
        uncommitted: "Niezatwierdzone zmiany",
        syncStatus: "{{ahead}} naprzód · {{behind}} za {{upstream}}",
        current: "Bieżący",
        historyTitle: "Zaangażuj historię",
        searchHistory: "Szukaj zatwierdzeń według wiadomości, autora lub SHA",
        searchCommits: "Wyszukaj zatwierdzenia",
        clearSearch: "Wyczyść wyszukiwanie",
        recent: "Najnowsza historia",
        ahead: "Przed bazą",
        onBase: "Na bazie",
        onBaseBranch: "Na {{branch}}",
        openCommit: "Otwórz zatwierdzenie",
        changedFiles: "{{count}} zmienił pliki",
        unpushed: "Niepchnięty",
        local: "Lokalnie",
        remote: "Zdalny",
        branchSync: "{{ahead}} przed nami · {{behind}} za pilotem",
        noCommits: "Żadne zatwierdzenia nie pasują do tego widoku.",
        historyLimit:
          "Zatwierdzenia przed bazą i 10 najnowszych zatwierdzeń bazowych.",
        historyUnsupported:
          "Zaktualizuj komputer, aby wyświetlić historię zatwierdzeń.",
        historyError: "Nie można wczytać historii zatwierdzeń.",
        switchBranch: "Zmień oddział",
        searchBranches: "Przeszukuj oddziały lokalne i zdalne",
        searchBranchesShort: "Szukaj oddziałów",
        noBranches: "Brak pasujących gałęzi.",
        branchesError: "Nie można załadować gałęzi.",
        branchLimit: "Do 200 meczów. Szukaj, aby znaleźć inny oddział.",
        archivesShow: "Zarchiwizowane obszary robocze",
        archivesBack: "Aktywne obszary robocze",
        archivesRecovery:
          "Otwórz zarchiwizowany obszar roboczy, aby sprawdzić proces odzyskiwania. Przywróć to osobna, jawna akcja; usuniętych niezatwierdzonych zmian nie można odzyskać.",
        archivesEmpty:
          "Brak zarchiwizowanych obszarów roboczych na tej stronie.",
        archivesOpen: "Przejrzyj odzyskiwanie",
        archivesOpenNamed: "Sprawdź odzyskiwanie dla {{name}}",
        archivesPrevious: "Poprzednia strona",
        archivesNext: "Następna strona",
        archivesArchive: "Archiwizuj obszar roboczy…",
        archivesArchiveNamed: "Archiwum {{name}}",
        archivesArchiveUnavailable:
          "Archiwizacja jest niedostępna do czasu sprawdzenia obecnego, zarządzanego i odblokowanego połączonego drzewa roboczego.",
        worktreesTitle: "Amble drzewa robocze",
        worktreesScope:
          "Obszary robocze dla tego projektu zarejestrowane w Amble na tym komputerze.",
        worktree: "Drzewo pracy",
        localCheckout: "Lokalny obszar roboczy",
        newWorkspace: "Nowe",
        open: "Otwórz",
        dependencyAlerts: "Alerty zależności",
        plugin: {
          "not-installed":
            "Panel GitHub jest wtyczką i nie jest zainstalowany na tym komputerze.",
          disabled: "Wtyczka panelu GitHub jest zainstalowana, ale wyłączona.",
          failed: "Nie udało się uruchomić wtyczki panelu GitHub.",
          unknown:
            "Amble nie może potwierdzić, że wtyczka panelu GitHub jest zainstalowana.",
        },
      },
      pullRequest: {
        label: "Pociągnij żądanie",
      },
      diff: {
        diffLabel: "Różnica",
      },
    },
    review: {
      structured: {
        title: "Przejrzyj postęp",
        summary: "Przejrzano {{reviewed}} z {{total}} plików",
        open: "Przejrzyj narzędzia",
        suggest: "Zaproponuj wymianę",
        replacement: "Kod zastępczy",
        original: "Recenzowany oryginał",
        endLine: "Ostatnia linia",
        note: "Przejrzyj notatkę",
        save: "Zapisz sugestię",
        edit: "Edytuj sugestię",
        current: "Aktualna wersja",
        stale: "Nieaktualna sugestia",
        unavailable: "Wersja niedostępna",
        unavailableHint:
          "Połącz się ponownie z hostem dostarczającym wersje recenzji.",
        filteredHint:
          "Pokaż zmiany w białych znakach, aby oznaczyć pliki jako sprawdzone.",
        partialHint:
          "Postęp przeglądu jest niedostępny podczas ładowania porównania, jest niekompletny lub nie powiódł się.",
        staleHint:
          "Wersja recenzowana uległa zmianie. Ta sugestia jest przechowywana w wersjach roboczych i wykluczona z opinii.",
        rangeHint:
          "Wybierz do 200 kolejnych widocznych linii po nowej stronie.",
        artifactHint: "Zapisanie dodaje sugestię recenzji. Nie zmienia plików.",
        mark: "Marek zrecenzował",
        reviewed: "Recenzja",
        empty: "Brak plików do sprawdzenia",
        staleCount: "{{count}} sugestie wymagają sprawdzenia",
        tooLong: "Kod zastępczy jest za długi.",
        invalidRange: "Wybierz prawidłowy widoczny zakres linii.",
        progressHint:
          "Oceny recenzji dotyczą wyłącznie tej wersji porównawczej.",
      },
    },
    settings: {
      general: {
        accountListSync: {
          label: "Synchronizuj listy czatów i obszarów roboczych",
          description:
            "Synchronizuje czaty, piny i układ paska bocznego na różnych urządzeniach.",
          offEffect:
            "Wyłączenie synchronizacji powoduje zachowanie aktualnych list w tym miejscu. Inne urządzenia pozostają nienaruszone.",
          "signed-out":
            "Zaloguj się, aby zsynchronizować piny i kolejność na liście. Karty czatu synchronizują się za pośrednictwem podłączonych hostów.",
          disabled:
            "Wyłączone na tym urządzeniu. Nie ma to wpływu na inne urządzenia.",
          syncing: "Synchronizowanie?",
          synced: "Aktualne",
          unavailable:
            "Nie można teraz zsynchronizować. Zmiany pozostaną na tym urządzeniu; kontynuuj pracę lokalną.",
          capacity:
            "Pamięć synchronizacji jest pełna. Nowe zmiany pozostaną na tym urządzeniu.",
          storageFull:
            "Pamięć list na tym urządzeniu jest pełna. Zmiany nie zostały zapisane; zachowaj Amble otwarte.",
          storageFailed:
            "Nie można zapisać zmian na liście czatu/obszaru roboczego na tym urządzeniu. Trzymaj Amble otwarte, aby je zatrzymać.",
        },
      },
    },
    chrome: {
      remoteDesktop: "Pulpit zdalny",
      workspaceTools: "Narzędzia obszaru roboczego",
      managePreviews: "Zarządzaj podglądami aplikacji",
      reviewChanges: "Przejrzyj zmiany",
      appControls: "Kontrola aplikacji",
      runApp: "Uruchom aplikację",
      openingApp: "Otwieram aplikację...",
      refreshScripts: "Odśwież skrypty",
      refreshingScripts: "Odświeżanie skryptów…",
      editScripts: "Edytuj skrypty",
      scriptCompleted: "Ukończone",
      scriptStopped: "Zatrzymano",
      viewErrorTimeline: "Wyświetl oś czasu i terminal błędów",
      viewRunTimeline: "Wyświetl oś czasu i terminal",
      openNamedInStudio: "Wyświetl {{name}} w Studio",
      openInStudio: "Zobacz w Studio",
      askAgentFix: "Poproś agenta o naprawę {{name}}",
      runScript: "Uruchom {{name}}",
      appService: "Usługa aplikacji",
      command: "Polecenie",
      workspaceLocation: "Lokalizacja obszaru roboczego",
      computer: "Komputer",
      projectComputerLabel: "Projekt {{project}}, komputer {{computer}}",
      unknownProject: "Nieznany projekt",
      projectComputerHint: "Pokaż pełną nazwę projektu i komputera",
      agentRunning: "Działa agent",
    },
    nav: {
      app: "Aplikacja",
      desktop: "Komputer",
      agent: "Agent",
    },
    tools: {
      backToWorkspace: "Powrót do obszaru roboczego",
      workspaceUnavailable:
        "Obszar roboczy jest niedostępny. Wróć do Projektów, aby sprawdzić ten komputer.",
      tool: "Narzędzie",
      selectTool: "Wybierz narzędzie",
      noTools: "Brak dostępnych narzędzi obszaru roboczego",
      requiresNewer:
        "Narzędzia Workspace wymagają nowszego Amble hosta i odpowiedniego dostępu.",
      names: {
        tasks: "Zadania",
        board: "Tablica obszaru roboczego",
        environments: "Środowisko programistyczne (eksperymentalne)",
        cleanup: "Sprzątanie przestrzeni roboczej",
      },
    },
    modes: {
      agent: {
        label: "Agent",
        description: "Wprowadź zmiany i wykonaj zadanie.",
      },
      plan: {
        label: "Plan",
        description: "Przeanalizuj podejście i przygotuj plan.",
      },
      debug: {
        label: "Odpluskwić",
        description: "Zbadaj problem, usuń jego przyczynę i zweryfikuj.",
      },
      multitask: {
        label: "Wielozadaniowość",
        description: "Podziel pracę między równoległych agentów.",
      },
      ask: {
        label: "Zapytać",
        description: "Zadawaj pytania i uzyskuj wyjaśnienia.",
      },
      orchestrate: {
        label: "Orkiestrować",
        description:
          "Podziel pracę: tutaj, między komputerami lub za pomocą modelu zdalnego.",
      },
      manager: {
        label: "Menedżer",
        description:
          "Proponuj zakres prac, koordynuj specjalistów i przeglądaj wyniki.",
      },
      title: "Tryb zadań",
      accessibility: "Tryb zadania: {{mode}}",
    },
  },
  tr: {
    composer: {
      fileFreshness: {
        capture: "Dosyayı yakala",
        check: "Değişiklikleri kontrol et",
        checkAgain: "Yeniden denetle",
        retry: "Yeniden Dene",
        review: "Değişiklikleri inceleyin",
        hideReview: "Değişiklikleri gizle",
        refresh: "En son sürümü ekleyin",
        captured: "Yakalanan ek",
        latest: "En son kontrol edilen dosya",
        disabled:
          "Bilgisayara bağlanın ve dosyaları kontrol etmek için mevcut gönderimi tamamlayın.",
        badge: {
          reference: "Yalnızca yol",
          captured: "Yakalanan metin {{time}}",
          checking: "Denetleniyor…",
          capturing: "Yakalanıyor…",
          current: "Son kontrolde değişmedi",
          changed: "Yakalandıktan sonra değişti",
          scopeChanged: "Başka bir çalışma alanından",
          unsupported: "Metin yakalanamıyor",
          unavailable: "Dosya okunamıyor",
        },
        hint: {
          keepsCapture: "Yakalanan metin {{time}} eklenmiş olarak kalır.",
          pathOnly: "Yalnızca dosya yolu gönderilir.",
          changed:
            "Mesaj, siz en son sürümü ekleyene kadar {{time}} kaydedilen metni gönderir.",
          scopeChanged:
            "Başka bir bilgisayarda veya çalışma alanında yakalandı. Onu kaldırın ve dosyayı bu çalışma alanından ekleyin.",
          unsupported:
            "Capture, bu çalışma alanında 256 KiB'ye kadar UTF-8 metin dosyalarını destekler.",
          unavailable: "Bağlantıyı ve bu projeye erişiminizi kontrol edin.",
        },
        view: {
          changes: "Değişiklikler",
          captured: "Yakalandı",
          latest: "En son",
        },
        comparison: {
          checkAgainLabel: "Eki değiştirmeden dosyayı tekrar kontrol edin",
          tooLarge:
            "Satır satır karşılaştırılamayacak kadar büyük. Her sürüm tam olarak gösterilmiştir.",
          lineEndings:
            "Yalnızca satır sonları değiştirildi. Tam sürümleri karşılaştırın.",
          statsLabel: "{{added}} satır eklendi, {{removed}} satır kaldırıldı",
          refreshHint:
            "Dosyayı yeniden okur ve yakalanan metni değiştirir. Mesajınız ve dosyanız olduğu gibi kalır.",
        },
      },
      guided: {
        title: "Neyi değiştirmek istersiniz?",
        screenshotHint:
          "Ne demek istediğinizi göstermek için bir ekran görüntüsü ekleyin.",
        starters: {
          feature: "Özellik ekle",
          look: "Görünümü değiştir",
          fix: "Bir sorunu düzeltme",
        },
        starterDrafts: {
          feature: "şöyle bir özellik eklemek istiyorum",
          look: "Uygulamanın görünüşünü değiştirmek istiyorum.",
          fix: "Bir şey çalışmıyor. İşte olanlar:",
        },
        task: {
          agent: "Uygulamayı değiştir",
          plan: "Plan",
          ask: "Bir soru sor",
          more: "Daha fazla görev seçeneği",
          title: "Bu göreve yardımcı olun",
          agentHint: "Bu uygulamada değişiklik yapın.",
          askHint: "Bir açıklama isteyin; mevcut izinler hala geçerlidir.",
        },
        progress: {
          needsInput: "Girişinize ihtiyacı var",
          needsInputHint: "Bu sohbetteki soruyu veya izin isteğini inceleyin.",
          starting: "İsteğinizi başlatıyoruz",
          working: "İsteğiniz üzerinde çalışıyoruz",
          stopping: "Bu isteği durdurma",
          failed: "İstek başarısız oldu",
          failedHint:
            "Bu sohbetteki hatayı kontrol edin ve ardından nasıl devam edeceğinizi seçin.",
        },
      },
      placeholders: {
        desktop:
          "Temsilciye mesaj gönderin, @files etiketleyin veya /commands ve /skills kullanın",
        mobile: "Mesaj, @files, /commands",
        fallback: "Mesaj...",
        terminal: "İstem",
      },
      input: {
        terminalAccessibilityLabel: "Terminal istemi",
      },
      attachments: {
        recentPrompts: "Son istemler",
        addImage: "Resim ekle",
        addMedia: "Fotoğraf veya video ekleyin",
        pasteImage: "Resmi yapıştır",
        addFile: "Dosya yükle",
        addIssueOrPr: "Sorun ekle veya PR",
        addIssueOrPr_mr: "Sorun ekle veya MR",
        dropImagesHere: "Resimleri buraya bırakın",
        dropFilesHere: "Dosyaları buraya bırakın",
        editQueuedMessage: "Sıradaki mesajı düzenle",
        sendQueuedMessageNow: "Sıraya alınmış mesajı şimdi gönder",
        openImage: "Resim ekini aç",
        removeImage: "Resim ekini kaldır",
        removeFile: "Dosya ekini kaldır",
        openGithub: "{{kind}} {{number}}'i aç",
        removeGithub: "{{kind}} {{number}}'i kaldır",
        element: "Öğe",
        openBrowserElement: "Tarayıcı öğesi ekini aç",
        removeBrowserElement: "Tarayıcı öğesi ekini kaldır",
        openReview: "İnceleme ekini aç",
        removeReview: "İnceleme ekini kaldır",
      },
      errors: {
        uploadFailed: "Dosya yüklenemedi",
        fileTooLarge: "{{fileName}} çok büyük (maks. {{size}})",
      },
    },
    workspace: {
      fileExplorer: {
        gitStatus: {
          statuses: {
            modified: "Değiştirildi",
            added: "Eklendi",
            deleted: "Silindi",
            untracked: "Takip edilmiyor",
            conflicted: "Çatışmalı",
            renamed: "Yeniden adlandırıldı",
          },
          directory: "{{count}} dosyaları değiştirdi; {{status}} içerir",
          directory_one: "{{count}} dosyayı değiştirdi; {{status}} içerir",
          directory_other: "{{count}} dosyaları değiştirdi; {{status}} içerir",
          staleDescription: "{{status}}; bilinen son Git durumu",
          clean: "Git değişiklik yok",
          changed: "{{count}} dosyaları değiştirdi",
          changed_one: "{{count}} dosyayı değiştirdi",
          changed_other: "{{count}} dosyaları değiştirdi",
          states: {
            loading: "Git durumu yükleniyor mu?",
            limited:
              "Bazı Git değişiklikler kullanılamıyor. Değişiklikleri yenileyin veya görüntüleyin.",
            unsupported: "Git durumu bu bilgisayarda kullanılamıyor",
            offline: "Bu bilgisayar çevrimdışıyken Git durumu kullanılamıyor",
            stale:
              "Bilinen son Git durumu gösteriliyor. Bağlandığınızda yenileyin.",
            unavailable:
              "Git durumu mevcut değil. Tekrar denemek için yenileyin.",
            "not-git": "Git deposu değil",
          },
        },
        import: {
          drop: "Dosyaları {{directory}} içine bırakın",
          progress: "{{name}} içe aktarılıyor...",
          complete:
            "{{count}} dosya(lar) içe aktarıldı. Başarısız: {{failed}}.",
          foldersUnsupported:
            "Dosyaları tek tek bırakın. Klasörün içe aktarımı desteklenmiyor (FILE_IMPORT_DIRECTORY_UNSUPPORTED).",
          tooLarge:
            "{{name}}, 8 MiB içe aktarma sınırını (FILE_IMPORT_TOO_LARGE) aşıyor. Daha küçük bir dosya seçin.",
          replaceTitle: "Dosya değiştirilsin mi?",
          replaceMessage: "{{path}} bırakılan dosyayla değiştirilsin mi?",
          replace: "Değiştir",
          failed: "{{name}} ({{code}}) içe aktarılamadı.",
          refreshFailed:
            "Dosyalar içe aktarıldı ancak liste yenilenemedi. Yenile'yi kullanın (FILE_IMPORT_REFRESH_FAILED).",
        },
      },
      tabs: {
        fallback: {
          newAgent: "Yeni temsilci",
          setup: "Kurulum",
          workspaceSetup: "Çalışma alanı kurulumu",
          terminal: "Terminal",
          browser: "Tarayıcı",
          preview: "Önizleme",
          remoteDesktop: "Uzak Masaüstü",
          tasks: "Görevler",
          localApps: "Uzak Masaüstü",
          agent: "Ajan",
          workspace: "Çalışma Alanı",
        },
        menu: {
          copyFilePath: "Dosya yolunu kopyala",
        },
        actions: {
          pullRequest: "Çekme isteği",
          terminalProfilesMenu: "Terminal profilleri",
          editTerminalProfiles: "Profilleri düzenle",
        },
        toasts: {
          filePathCopiedLabel: "Dosya yolu",
        },
      },
      git: {
        reviewBase: {
          title: "Karşılaştırma tabanı",
          trigger: "Karşılaştırma tabanı: {{base}}",
          workspace: "Çalışma alanı tabanı",
          search: "Yüklü dalları ara",
          empty: "Yüklü dal eşleşmesi yok.",
          loading: "Karşılaştırma dalları yükleniyor…",
          failed:
            "Karşılaştırma dalları mevcut değil. Yeniden deneyin veya çalışma alanı tabanını kullanın.",
          unsupported:
            "Bir karşılaştırma tabanı seçmek, bu bilgisayarda güncellenmiş Git referans desteği gerektirir.",
          offline: "Bir karşılaştırma tabanı seçmek için yeniden bağlanın.",
          denied:
            "Bu çalışma alanı erişimi için karşılaştırma dalları kullanılamaz.",
          loadMore: "Daha fazla şube yükle",
          retry: "Yeniden Dene",
          reset: "Çalışma alanı tabanını kullan",
          local: "Yerel şube",
          remote: "Uzak şube",
          storage: "Bu seçim bu cihazda hatırlanamadı.",
          coverage:
            "Arama yüklü dalları kapsar. Ek dallar eklemek için daha fazlasını yükleyin.",
          unavailable:
            "Kaydedilen karşılaştırma tabanı bu bilgisayarda kullanılamıyor. Çalışma alanı tabanını kullanın veya başka bir şube seçin.",
        },
        diff: {
          base: "temel",
          commits: {
            title: "Taahhütler",
          },
        },
        openInEditor: {
          openFileIn: "{{target}}'de {{fileName}}'ı açın",
        },
        pr: {
          sections: {
            pipeline: "Boru hattı",
          },
          accessibility: {
            checkStatus: {
              manual: "Elle",
            },
          },
        },
      },
    },
    panels: {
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
        dependencyAlerts: "Bağımlılık uyarıları",
        plugin: {
          "not-installed":
            "GitHub paneli bir eklentidir ve bu bilgisayarda yüklü değildir.",
          disabled: "GitHub panel eklentisi yüklü ancak devre dışı.",
          failed: "GitHub panel eklentisi başlatılamadı.",
          unknown:
            "Amble, GitHub panel eklentisinin kurulu olduğunu doğrulayamıyor.",
        },
      },
      pullRequest: {
        label: "Çekme isteği",
      },
      diff: {
        diffLabel: "Fark",
      },
    },
    review: {
      structured: {
        title: "İlerlemeyi gözden geçirin",
        summary: "{{total}} dosyadan {{reviewed}} tanesi incelendi",
        open: "Araçları inceleyin",
        suggest: "Değiştirmeyi öner",
        replacement: "Değiştirme kodu",
        original: "İncelenen orijinal",
        endLine: "Son satır",
        note: "Notu inceleyin",
        save: "Öneriyi kaydet",
        edit: "Öneriyi düzenle",
        current: "Güncel revizyon",
        stale: "Güncel olmayan öneri",
        unavailable: "Düzeltme mevcut değil",
        unavailableHint:
          "İnceleme revizyonlarını sağlayan bir ana bilgisayara yeniden bağlanın.",
        filteredHint:
          "İncelenen dosyaları işaretlemek için boşluk değişikliklerini gösterin.",
        partialHint:
          "Bu karşılaştırma yüklenirken, eksik veya başarısızken inceleme ilerlemesi kullanılamaz.",
        staleHint:
          "İncelenen sürüm değişti. Bu öneri taslaklarınızda tutulur ve geri bildirimlerden çıkarılır.",
        rangeHint: "Yeni tarafta en fazla 200 ardışık görünür çizgi seçin.",
        artifactHint:
          "Kaydedildiğinde bir inceleme önerisi eklenir. Dosyaları değiştirmez.",
        mark: "İncelendi olarak işaretle",
        reviewed: "İncelendi",
        empty: "İncelenebilir dosya yok",
        staleCount: "{{count}} önerinin incelenmesi gerekiyor",
        tooLong: "Değiştirme kodu çok uzun.",
        invalidRange: "Geçerli bir görünür çizgi aralığı seçin.",
        progressHint:
          "İnceleme işaretleri yalnızca bu karşılaştırma revizyonu için geçerlidir.",
      },
    },
    settings: {
      general: {
        accountListSync: {
          label: "Sohbet ve çalışma alanı listelerini senkronize edin",
          description:
            "Sohbetlerinizi, pinlerinizi ve kenar çubuğu düzeninizi cihazlar arasında senkronize eder.",
          offEffect:
            "Senkronizasyonun kapatılması mevcut listelerin burada kalmasını sağlar. Diğer cihazlar etkilenmez.",
          "signed-out":
            "Pinleri ve liste sırasını senkronize etmek için oturum açın. Sohbet sekmeleri bağlı ana bilgisayarlar aracılığıyla senkronize edilir.",
          disabled: "Bu cihazda kapalı. Diğer cihazlarınız etkilenmez.",
          syncing: "Senkronizasyon mu?",
          synced: "Güncel",
          unavailable:
            "Şu anda senkronize edilemiyor. Değişiklikler bu cihazda kalır; Yerel olarak çalışmaya devam edin.",
          capacity:
            "Senkronizasyon depolama alanı dolu. Yeni değişiklikler bu cihazda kalacak.",
          storageFull:
            "Bu cihazdaki liste depolama alanı dolu. Değişiklikler kaydedilmez; Amble'yi açık tut.",
          storageFailed:
            "Sohbet/çalışma alanı listesi değişiklikleri bu cihaza kaydedilemedi. Bunları korumak için Amble'yi açık tutun.",
        },
      },
    },
    chrome: {
      remoteDesktop: "Uzak Masaüstü",
      workspaceTools: "Çalışma alanı araçları",
      managePreviews: "Uygulama önizlemelerini yönetin",
      reviewChanges: "Değişiklikleri inceleyin",
      appControls: "Uygulama kontrolleri",
      runApp: "Uygulamayı çalıştır",
      openingApp: "Uygulama açılıyor...",
      refreshScripts: "Komut dosyalarını yenile",
      refreshingScripts: "Komut dosyaları yenileniyor…",
      editScripts: "Komut dosyalarını düzenleyin",
      scriptCompleted: "Tamamlandı",
      scriptStopped: "Durduruldu",
      viewErrorTimeline: "Hata zaman çizelgesini ve terminalini görüntüleyin",
      viewRunTimeline: "Çalıştırma zaman çizelgesini ve terminali görüntüleyin",
      openNamedInStudio: "{{name}}'ı Studio'da görüntüle",
      openInStudio: "Studio'da görüntüle",
      askAgentFix: "Temsilciden {{name}} düzeltmesini isteyin",
      runScript: "{{name}} çalıştır",
      appService: "Uygulama hizmeti",
      command: "Komut",
      workspaceLocation: "Çalışma alanı konumu",
      computer: "Bilgisayar",
      projectComputerLabel: "Proje {{project}}, bilgisayar {{computer}}",
      unknownProject: "Bilinmeyen proje",
      projectComputerHint: "Projenin tamamını ve bilgisayar adlarını göster",
      agentRunning: "Aracı çalışıyor",
    },
    nav: {
      app: "Uygulama",
      desktop: "Masaüstü",
      agent: "Ajan",
    },
    tools: {
      backToWorkspace: "Çalışma alanına geri dön",
      workspaceUnavailable:
        "Çalışma alanı kullanılamıyor. Bu bilgisayarı kontrol etmek için Projeler'e dönün.",
      tool: "Araç",
      selectTool: "Bir araç seçin",
      noTools: "Çalışma alanı aracı yok",
      requiresNewer:
        "Çalışma alanı araçları daha yeni bir Amble ana bilgisayar ve uygun erişim gerektirir.",
      names: {
        tasks: "Görevler",
        board: "Çalışma alanı panosu",
        environments: "Geliştirme ortamı (Deneysel)",
        cleanup: "Çalışma alanı temizliği",
      },
    },
    modes: {
      agent: {
        label: "Ajan",
        description: "Değişiklikler yapın ve görevi tamamlayın.",
      },
      plan: {
        label: "Plan",
        description: "Yaklaşımı keşfedin ve bir plan üretin.",
      },
      debug: {
        label: "Hata ayıklama",
        description: "Bir sorunu araştırın, nedenini düzeltin ve doğrulayın.",
      },
      multitask: {
        label: "Çoklu görev",
        description: "İşi paralel temsilciler arasında bölün.",
      },
      ask: {
        label: "Sormak",
        description: "Soru sorun ve açıklamalar alın.",
      },
      orchestrate: {
        label: "Orkestre etmek",
        description:
          "İşi bölme: burada, bilgisayarlar arasında veya uzak bir modelle.",
      },
      manager: {
        label: "Müdür",
        description:
          "Kapsamlı çalışma önerin, uzmanları koordine edin ve sonuçları inceleyin.",
      },
      title: "Görev modu",
      accessibility: "Görev modu: {{mode}}",
    },
  },
  "zh-TW": {
    composer: {
      fileFreshness: {
        capture: "捕獲文件",
        check: "檢查是否有變化",
        checkAgain: "再檢查一次",
        retry: "再試一次",
        review: "審查變更",
        hideReview: "隱藏更改",
        refresh: "附上最新版本",
        captured: "捕獲的附件",
        latest: "最新檢查的文件",
        disabled: "連接電腦並完成目前發送檢查檔案。",
        badge: {
          reference: "僅路徑",
          captured: "捕獲的文本 {{time}}",
          checking: "檢查中…",
          capturing: "捕捉…",
          current: "上次檢查時未發生變化",
          changed: "捕獲後發生變化",
          scopeChanged: "從另一個工作區",
          unsupported: "無法捕捉文字",
          unavailable: "無法讀取文件",
        },
        hint: {
          keepsCapture: "捕獲的文字 {{time}} 保持附加狀態。",
          pathOnly: "僅發送文件路徑。",
          changed: "該訊息將發送捕獲的文字 {{time}}，直到您附加最新版本。",
          scopeChanged:
            "在另一台電腦或工作空間上捕獲。將其刪除並附加此工作區中的檔案。",
          unsupported:
            "Capture 在此工作區中支援最大 256 KiB 的 UTF-8 文字檔案。",
          unavailable: "檢查連線以及您對此項目的存取權限。",
        },
        view: {
          changes: "變化",
          captured: "被捕獲",
          latest: "最新",
        },
        comparison: {
          checkAgainLabel: "再次檢查文件而不更改附件",
          tooLarge: "太大，無法逐行比較。每個版本均完整顯示。",
          lineEndings: "僅行結尾發生變化。比較確切的版本。",
          statsLabel: "新增了 {{added}} 行，刪除了 {{removed}} 行",
          refreshHint: "重新讀取文件並替換捕獲的文字。您的訊息和文件保持原樣。",
        },
      },
      guided: {
        title: "您想改變什麼？",
        screenshotHint: "添加螢幕截圖以顯示您的意思。",
        starters: {
          feature: "新增一個功能",
          look: "改變外觀",
          fix: "修復問題",
        },
        starterDrafts: {
          feature: "我想新增一個功能",
          look: "我想更改應用程式的外觀。",
          fix: "有什麼東西不工作了。事情是這樣的：",
        },
        task: {
          agent: "更改應用程式",
          plan: "計畫",
          ask: "問一個問題",
          more: "更多任務選項",
          title: "幫助完成此任務",
          agentHint: "對此應用程式進行更改。",
          askHint: "要求解釋；目前權限仍然適用。",
        },
        progress: {
          needsInput: "需要您的意見",
          needsInputHint: "查看此聊天中的問題或權限請求。",
          starting: "開始您的請求",
          working: "根據您的要求進行工作",
          stopping: "停止此請求",
          failed: "請求失敗",
          failedHint: "檢查此聊天中的錯誤，然後選擇如何繼續。",
        },
      },
      placeholders: {
        desktop: "向客服人員發送訊息，標記 @files，或使用 /commands 和 /skills",
        mobile: "訊息，@files，/commands",
        fallback: "訊息...",
        terminal: "提示詞",
      },
      input: {
        terminalAccessibilityLabel: "終端機提示",
      },
      attachments: {
        recentPrompts: "最近的提示",
        addImage: "新增圖片",
        addMedia: "添加照片或視頻",
        pasteImage: "貼上影像",
        addFile: "上傳文件",
        addIssueOrPr: "新增問題或 PR",
        addIssueOrPr_mr: "新增問題或 MR",
        dropImagesHere: "將圖像拖放到此處",
        dropFilesHere: "將文件拖放到此處",
        editQueuedMessage: "編輯排隊中的訊息",
        sendQueuedMessageNow: "立即發送排隊的訊息",
        openImage: "打開圖像附件",
        removeImage: "刪除影像附件",
        removeFile: "刪除文件附件",
        openGithub: "開啟 {{kind}} {{number}}",
        removeGithub: "刪除 {{kind}} {{number}}",
        element: "元素",
        openBrowserElement: "開啟瀏覽器元素附件",
        removeBrowserElement: "刪除瀏覽器元素附件",
        openReview: "開啟審閱附件",
        removeReview: "刪除評論附件",
      },
      errors: {
        uploadFailed: "上傳文件失敗",
        fileTooLarge: "{{fileName}} 太大（最大 {{size}}）",
      },
    },
    workspace: {
      fileExplorer: {
        gitStatus: {
          statuses: {
            modified: "修改的",
            added: "額外",
            deleted: "已刪除",
            untracked: "未追蹤",
            conflicted: "衝突的",
            renamed: "更名",
          },
          directory: "{{count}} changed files; includes {{status}}",
          directory_one: "{{count}} changed file; includes {{status}}",
          directory_other: "{{count}} changed files; includes {{status}}",
          staleDescription: "{{status}}； last known Git status",
          clean: "No Git changes",
          changed: "{{count}} 已更改的文件",
          changed_one: "{{count}} 已更改文件",
          changed_other: "{{count}} 已更改的文件",
          states: {
            loading: "Loading Git status?",
            limited: "某些 Git 變更不可用。 Refresh or view Changes.",
            unsupported: "Git 狀態在此計算機上不可用",
            offline: "此計算機離線時，Git 狀態不可用",
            stale: "顯示最後已知的 Git 狀態。 Refresh when connected.",
            unavailable: "Git 狀態不可用。刷新再試一次。",
            "not-git": "Not a Git repository",
          },
        },
        import: {
          drop: "Drop files into {{directory}}",
          progress: "Importing {{name}}...",
          complete: "Imported {{count}} file(s). Failed: {{failed}}.",
          foldersUnsupported:
            "單獨刪除檔案。不支援資料夾導入 (FILE_IMPORT_DIRECTORY_UNSUPPORTED)。",
          tooLarge:
            "{{name}} 超過 8 MiB 導入限制 (FILE_IMPORT_TOO_LARGE)。選擇較小的檔案。",
          replaceTitle: "Replace file?",
          replaceMessage: "將 {{path}} 替換為刪除的檔案？",
          replace: "取代",
          failed: "無法導入 {{name}} ({{code}})。",
          refreshFailed:
            "文件已匯入，但清單無法刷新。使用刷新 (FILE_IMPORT_REFRESH_FAILED)。",
        },
      },
      tabs: {
        fallback: {
          newAgent: "新代理",
          setup: "設定",
          workspaceSetup: "工作區設定",
          terminal: "終端機",
          browser: "瀏覽器",
          preview: "預覽",
          remoteDesktop: "遠端桌面",
          tasks: "任務",
          localApps: "遠端桌面",
          agent: "代理人",
          workspace: "工作區",
        },
        menu: {
          copyFilePath: "複製檔案路徑",
        },
        actions: {
          pullRequest: "拉取請求",
          terminalProfilesMenu: "終端設定檔",
          editTerminalProfiles: "編輯個人資料",
        },
        toasts: {
          filePathCopiedLabel: "文件路徑",
        },
      },
      git: {
        reviewBase: {
          title: "比較基地",
          trigger: "比較基數：{{base}}",
          workspace: "Workspace base",
          search: "搜尋載入的分支",
          empty: "沒有載入的分支匹配。",
          loading: "正在載入比較分支...",
          failed: "比較分支不可用。重試或使用工作區基礎。",
          unsupported: "選擇比較基礎需要此計算機上更新的 Git 參考支援。",
          offline: "重新連接以選擇比較基準。",
          denied: "比較分支不可用於此工作區存取。",
          loadMore: "載入更多分支",
          retry: "重試",
          reset: "使用工作區底座",
          local: "當地分公司",
          remote: "遠端分支",
          storage: "該設備無法記住此選擇。",
          coverage: "搜尋涵蓋載入的分支。載入更多以包含其他分支。",
          unavailable:
            "儲存的比較基準在此計算機上不可用。使用工作區基礎或選擇另一個分支。",
        },
        diff: {
          base: "根據",
          commits: {
            title: "提交",
          },
        },
        openInEditor: {
          openFileIn: "Open {{fileName}} in {{target}}",
        },
        pr: {
          sections: {
            pipeline: "管道",
          },
          accessibility: {
            checkStatus: {
              manual: "手動",
            },
          },
        },
      },
    },
    panels: {
      repository: {
        currentRepository: "目前儲存庫",
        repositoryViews: "儲存庫視圖",
        fetchRemote: "取得{{remote}}",
        openRepositoryIn: "開啟 {{target}} 中的儲存庫",
        openIn: "在 {{target}} 中打開",
        noLocalChanges: "沒有本地更改",
        selectChangedFile: "選擇更改的文件",
        cleanWorktreeHint: "此工作樹中沒有未提交的變更。選擇下一步要做什麼。",
        reviewFilesHint: "選擇左側的文件以查看其工作和暫存的變更。",
        reviewBranch: "評論這個分支",
        viewRepositoryFiles: "查看儲存庫中的文件",
        openRepositoryOnGitHub: "開啟 GitHub 上的儲存庫頁面",
        viewOnGitHub: "查看 GitHub",
        label: "GitHub",
        subtitle: "更改、歷史記錄、分支、工作樹和拉取請求",
        section: "GitHub 查看",
        notGit: "GitHub 控制項需要 Git 儲存庫。文件在資源管理器中仍然可用。",
        history: "歷史",
        branches: "分公司",
        worktrees: "工作樹",
        pullRequest: "拉取請求",
        pullRequest_mr: "合併請求",
        changes: "變化",
        currentWorktree: "目前工作樹",
        switchWorktree: "切換工作樹：{{name}}",
        openChanges: "在資源管理器中開啟更改",
        changesNeedUpdate:
          "在此電腦上更新 Amble 以在此處查看和暫存文件。更改在資源管理器中仍然可用。",
        repositoryName: "儲存庫",
        currentBranch: "目前分行",
        upToDate: "已更新至 {{upstream}}",
        selectCommit: "選擇一個提交",
        selectCommitHint: "從歷史記錄中選擇一個提交來查看其變更。",
        loading: "正在加載存儲庫...",
        retry: "重試",
        refresh: "重新整理",
        gitActions: "Git行動",
        help: {
          action: "幫助",
          title: "Git 幫助",
          back: "返回儲存庫",
          allTopics: "所有主題",
          search: "搜尋 Git 幫助",
          noResults: "沒有匹配的主題。嘗試使用 Git 命令或更短的短語。",
          language: "Git 指引目前為英語。範例解釋終端命令；他們不運行它們。",
          inAmble: "在Amble中",
          howTo: "如何使用",
          examples: "終端機範例",
          exampleHint: "替換範例路徑、分支和提交名稱。使用命令之前請閱讀步驟。",
          caution: "在繼續之前",
          manual: "開Git手冊",
          related: "相關主題",
          loading: "正在載入 Git 幫助...",
        },
        offline: "電腦已斷開連線。顯示最後已知的儲存庫資料。",
        statusError: "無法載入儲存庫狀態。使用“刷新”重試。",
        detachedHead: "分離頭",
        uncommitted: "未提交的更改",
        syncStatus: "{{ahead}} 領先 · {{behind}} 落後 {{upstream}}",
        current: "目前",
        historyTitle: "提交歷史",
        searchHistory: "按訊息、作者或 SHA 搜尋提交",
        searchCommits: "搜尋提交",
        clearSearch: "清除搜尋",
        recent: "最近的歷史",
        ahead: "前方基地",
        onBase: "在基地",
        onBaseBranch: "關於 {{branch}}",
        openCommit: "打開提交",
        changedFiles: "{{count}} 已更改的文件",
        unpushed: "未受推動",
        local: "本機",
        remote: "偏僻的",
        branchSync: "{{ahead}} 前方 · {{behind}} 後方遠程",
        noCommits: "沒有提交與此視圖相符。",
        historyLimit: "基礎提交之前的提交以及最近 10 個基礎提交。",
        historyUnsupported: "更新計算機以查看提交歷史記錄。",
        historyError: "無法載入提交歷史記錄。",
        switchBranch: "切換分支",
        searchBranches: "搜尋本地和遠端分支",
        searchBranchesShort: "搜尋分行",
        noBranches: "沒有匹配的分支。",
        branchesError: "無法載入分支。",
        branchLimit: "最多 200 場比賽。搜尋以找到另一個分支。",
        archivesShow: "存檔的工作空間",
        archivesBack: "活躍的工作空間",
        archivesRecovery:
          "開啟已存檔的工作區以查看恢復情況。恢復是一個單獨的明確操作；已刪除的未提交的更改無法恢復。",
        archivesEmpty: "此頁面上沒有存檔的工作區。",
        archivesOpen: "查看恢復狀況",
        archivesOpenNamed: "查看 {{name}} 的恢復情況",
        archivesPrevious: "上一頁",
        archivesNext: "下一頁",
        archivesArchive: "存檔工作區...",
        archivesArchiveNamed: "存檔 {{name}}",
        archivesArchiveUnavailable:
          "在審核現有的、託管的、解鎖的連結工作樹之前，存檔不可用。",
        worktreesTitle: "Amble 工作樹",
        worktreesScope: "此專案的工作空間在此電腦上的 Amble 中註冊。",
        worktree: "工作樹",
        localCheckout: "本地工作區",
        newWorkspace: "新的",
        open: "打開",
        dependencyAlerts: "依賴性警報",
        plugin: {
          "not-installed": "GitHub 面板是一個插件，未安裝在此電腦上。",
          disabled: "GitHub 面板插件已安裝但已停用。",
          failed: "GitHub 面板插件無法啟動。",
          unknown: "Amble無法確認GitHub面板插件是否已安裝。",
        },
      },
      pullRequest: {
        label: "拉取請求",
      },
      diff: {
        diffLabel: "差異",
      },
    },
    review: {
      structured: {
        title: "檢討進度",
        summary: "已審閱 {{reviewed}} 份文件（共 {{total}} 份）",
        open: "審閱工具",
        suggest: "建議更換",
        replacement: "更換代碼",
        original: "已審核原件",
        endLine: "最後一行",
        note: "複習筆記",
        save: "保存建議",
        edit: "編輯建議",
        current: "目前版本",
        stale: "過時的建議",
        unavailable: "無法修改",
        unavailableHint: "重新連線到提供審閱修訂的主機。",
        filteredHint: "顯示空白變更以標記已審閱的文件。",
        partialHint: "當比較正在載入、不完整或失敗時，無法查看進度。",
        staleHint:
          "審閱的版本發生了變化。此建議保留在您的草稿中，並且不包含在回饋中。",
        rangeHint: "在新面上選擇最多 200 條連續的可見線。",
        artifactHint: "儲存新增評論建議。它不會更改文件。",
        mark: "標記已審核",
        reviewed: "已審核",
        empty: "沒有可審查的文件",
        staleCount: "{{count}}建議需要審核",
        tooLong: "替換代碼太長。",
        invalidRange: "選擇有效的可見線範圍。",
        progressHint: "評審標記僅適用於本次比較修訂版。",
      },
    },
    settings: {
      general: {
        accountListSync: {
          label: "同步聊天和工作區列表",
          description: "跨裝置同步您的聊天、圖釘和側邊欄佈局。",
          offEffect: "關閉同步會將目前清單保留在此。其他設備不受影響。",
          "signed-out":
            "登入以同步引腳和列出順序。聊天選項卡透過連接的主機同步。",
          disabled: "在此設備上關閉。您的其他裝置不受影響。",
          syncing: "正在同步？",
          synced: "最新",
          unavailable: "現在無法同步。更改保留在此設備上；繼續在本地工作。",
          capacity: "同步儲存已滿。新變更保留在此裝置上。",
          storageFull: "該裝置上的清單儲存已滿。更改未儲存；保持Amble開啟。",
          storageFailed:
            "無法在此裝置上儲存聊天/工作區清單變更。保持 Amble 打開以保留它們。",
        },
      },
    },
    chrome: {
      remoteDesktop: "遠端桌面",
      workspaceTools: "工作區工具",
      managePreviews: "管理應用程式預覽",
      reviewChanges: "審查變更",
      appControls: "應用程式控制",
      runApp: "運行應用程式",
      openingApp: "開啟應用程式...",
      refreshScripts: "重新整理腳本",
      refreshingScripts: "正在刷新腳本...",
      editScripts: "編輯腳本",
      scriptCompleted: "已完成",
      scriptStopped: "已停止",
      viewErrorTimeline: "查看錯誤時間軸和終端",
      viewRunTimeline: "查看運行時間軸和終端",
      openNamedInStudio: "在 Studio 中查看 {{name}}",
      openInStudio: "在工作室查看",
      askAgentFix: "請求代理修復 {{name}}",
      runScript: "運行{{name}}",
      appService: "應用程式服務",
      command: "指令",
      workspaceLocation: "工作區位置",
      computer: "電腦",
      projectComputerLabel: "項目 {{project}}，計算機 {{computer}}",
      unknownProject: "未知項目",
      projectComputerHint: "顯示完整的項目和電腦名稱",
      agentRunning: "代理運行",
    },
    nav: {
      app: "應用程式",
      desktop: "桌面",
      agent: "代理人",
    },
    tools: {
      backToWorkspace: "Back to workspace",
      workspaceUnavailable: "工作區不可用。返回“項目”以檢查此計算機。",
      tool: "工具",
      selectTool: "選擇一個工具",
      noTools: "沒有可用的工作區工具",
      requiresNewer:
        "Workspace tools require a newer Amble host and the appropriate access.",
      names: {
        tasks: "任務",
        board: "工作區板",
        environments: "開發環境（實驗）",
        cleanup: "工作區清理",
      },
    },
    modes: {
      agent: {
        label: "代理人",
        description: "做出改變並完成任務。",
      },
      plan: {
        label: "計畫",
        description: "探索方法並製定計劃。",
      },
      debug: {
        label: "偵錯",
        description: "調查問題、解決原因並進行驗證。",
      },
      multitask: {
        label: "多任務",
        description: "在並行代理之間分配工作。",
      },
      ask: {
        label: "問",
        description: "提出問題並獲得解釋。",
      },
      orchestrate: {
        label: "編排",
        description:
          "Split work: here, across computers, or with a remote model.",
      },
      manager: {
        label: "主管",
        description:
          "Propose scoped work, coordinate specialists, and review results.",
      },
      title: "任務模式",
      accessibility: "任務模式：{{mode}}",
    },
  },
} as const;

export function withWorkspaceChrome<Resource extends object>(
  resource: Resource,
  locale: SupportedLocale,
) {
  return { ...resource, workspaceChrome: workspaceChromeResources[locale] };
}
