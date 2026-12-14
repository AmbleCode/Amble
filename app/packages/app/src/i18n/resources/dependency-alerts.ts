/** Dependency alerts panel strings. `errors` has one entry per host diagnostic code. */
const en = {
  title: "Dependency alerts",
  subtitle:
    "GitHub Dependabot alerts for this repository. Project impact requires investigation.",
  refresh: "Refresh alerts",
  reading: "Reading alerts…",
  updateHost: "Update Amble on this computer to read dependency alerts.",
  connect: "Connect to this computer to read alerts.",
  initial:
    "Refresh to read alerts using this computer’s existing GitHub CLI sign-in.",
  needsFullAccess:
    "Dependency alerts require Full Access to this computer and project.",
  readAt: "{{repository}} · Read {{time}}",
  partial:
    "Showing 50 of the most recently updated alerts. This is a partial list.",
  severityLabel: "Severity",
  chooseSeverity: "Choose severity",
  noSeverities: "No severities available.",
  severity: {
    all: "All severities",
    critical: "Critical",
    high: "High",
    medium: "Medium",
    low: "Low",
    unknown: "Unknown",
  },
  noMatch: "No alerts match this filter.",
  noOpen:
    "GitHub reported no open alerts at this read. This is not a security assessment.",
  rowLabel: "Alert {{number}}: {{package}}, {{severity}}",
  previousRead: "Previous read; refresh before use.",
  scope: {
    runtime: "runtime dependency",
    development: "development dependency",
    unknown: "dependency of unknown scope",
  },
  affected: "Affected: {{range}}",
  firstPatched: "First patched version: {{version}}",
  noPatched: "No patched version reported.",
  githubStatus: "GitHub status: {{state}}",
  prepare: "Prepare repair draft",
  draftField: "Repair draft",
  draftAccessibility: "Dependency repair draft",
  draftHint:
    "Review and edit, then add to your conversation. Sending remains explicit.",
  add: "Add to conversation draft",
  clear: "Clear repair draft",
  notice: {
    added: "Added to an unsent conversation draft.",
    draftLimit:
      "Keep or clear your current repair draft before selecting more alerts.",
  },
  errors: {
    DEPENDENCY_ALERTS_BUSY:
      "Another alert read is running. Try again when it finishes.",
    DEPENDENCY_ALERTS_DENIED:
      "Dependency alerts require current Full Access to this project.",
    DEPENDENCY_ALERTS_CLI_MISSING:
      "GitHub CLI (gh) was not found on this computer. Install it, run `gh auth login`, then refresh.",
    DEPENDENCY_ALERTS_SIGN_IN_REQUIRED:
      "GitHub CLI on this computer is not signed in, or its sign-in expired. Run `gh auth login` there, then refresh.",
    DEPENDENCY_ALERTS_SCOPE_MISSING:
      "The GitHub CLI sign-in on this computer lacks permission to read alerts. Run `gh auth refresh -h github.com -s security_events` there, then refresh.",
    DEPENDENCY_ALERTS_ACCESS_UNAVAILABLE:
      "The GitHub account signed in on this computer cannot read this repository’s alerts. Check the account with `gh auth status`. It needs write access to the repository or the security manager role; a fine-grained token also needs “Dependabot alerts: Read”.",
    DEPENDENCY_ALERTS_DISABLED:
      "Dependabot alerts are turned off for this repository. A repository admin can turn them on in the repository’s security settings on GitHub, then refresh.",
    DEPENDENCY_ALERTS_ARCHIVED:
      "This repository is archived, so GitHub does not provide Dependabot alerts for it.",
    DEPENDENCY_ALERTS_RATE_LIMITED:
      "GitHub’s request limit for this account is used up. Wait a while, then refresh.",
    DEPENDENCY_ALERTS_NETWORK:
      "This computer could not get an answer from GitHub. Check its internet connection, then refresh.",
    DEPENDENCY_ALERTS_UNSUPPORTED_REPOSITORY:
      "This project’s origin remote is missing or is not on github.com. Dependency alerts need a github.com repository; check with `git remote -v`.",
    DEPENDENCY_ALERTS_SCOPE_CHANGED:
      "The repository, alert or conversation changed. Your draft is retained. Check the source and destination before trying again.",
    DEPENDENCY_ALERTS_INVALID_RESPONSE:
      "GitHub returned an unsupported or oversized alert response. Refresh to try again.",
    DEPENDENCY_ALERTS_NO_REPLY:
      "The computer running this project did not return alerts. Check the connection to it, then refresh.",
    DEPENDENCY_ALERTS_UNAVAILABLE:
      "Alerts could not be read. In this project on that computer, run `gh api repos/{owner}/{repo}/dependabot/alerts` to see GitHub’s answer.",
  },
};

type DependencyAlertsStrings = typeof en;

const ar: DependencyAlertsStrings = {
  title: "تنبيهات التبعيات",
  subtitle:
    "تنبيهات GitHub Dependabot لهذا المستودع. يلزم التحقق من تأثيرها على المشروع.",
  refresh: "تحديث التنبيهات",
  reading: "جارٍ قراءة التنبيهات…",
  updateHost: "حدّث Amble على هذا الكمبيوتر لقراءة تنبيهات التبعيات.",
  connect: "اتصل بهذا الكمبيوتر لقراءة التنبيهات.",
  initial:
    "حدّث لقراءة التنبيهات باستخدام تسجيل دخول GitHub CLI الموجود على هذا الكمبيوتر.",
  needsFullAccess:
    "تتطلب تنبيهات التبعيات وصولًا كاملًا إلى هذا الكمبيوتر والمشروع.",
  readAt: "{{repository}} · قُرئت {{time}}",
  partial: "يتم عرض 50 من التنبيهات الأحدث تحديثًا. هذه قائمة جزئية.",
  severityLabel: "الخطورة",
  chooseSeverity: "اختر الخطورة",
  noSeverities: "لا توجد مستويات خطورة.",
  severity: {
    all: "كل المستويات",
    critical: "حرجة",
    high: "عالية",
    medium: "متوسطة",
    low: "منخفضة",
    unknown: "غير معروفة",
  },
  noMatch: "لا توجد تنبيهات تطابق عامل التصفية هذا.",
  noOpen:
    "لم يُبلغ GitHub عن تنبيهات مفتوحة في هذه القراءة. هذا ليس تقييمًا أمنيًا.",
  rowLabel: "التنبيه {{number}}: {{package}}، {{severity}}",
  previousRead: "قراءة سابقة؛ حدّث قبل الاستخدام.",
  scope: {
    runtime: "تبعية وقت التشغيل",
    development: "تبعية تطوير",
    unknown: "تبعية غير معروفة النطاق",
  },
  affected: "المتأثر: {{range}}",
  firstPatched: "أول إصدار مصحَّح: {{version}}",
  noPatched: "لم يُذكر إصدار مصحَّح.",
  githubStatus: "الحالة في GitHub: {{state}}",
  prepare: "إعداد مسودة الإصلاح",
  draftField: "مسودة الإصلاح",
  draftAccessibility: "مسودة إصلاح التبعية",
  draftHint: "راجع وعدّل ثم أضفها إلى محادثتك. يبقى الإرسال بقرارك.",
  add: "إضافة إلى مسودة المحادثة",
  clear: "مسح مسودة الإصلاح",
  notice: {
    added: "أُضيفت إلى مسودة محادثة غير مرسلة.",
    draftLimit:
      "احتفظ بمسودة الإصلاح الحالية أو امسحها قبل تحديد تنبيهات أخرى.",
  },
  errors: {
    DEPENDENCY_ALERTS_BUSY:
      "هناك قراءة أخرى للتنبيهات قيد التنفيذ. أعد المحاولة بعد انتهائها.",
    DEPENDENCY_ALERTS_DENIED:
      "تتطلب تنبيهات التبعيات وصولًا كاملًا حاليًا إلى هذا المشروع.",
    DEPENDENCY_ALERTS_CLI_MISSING:
      "لم يُعثر على GitHub CLI (gh) على هذا الكمبيوتر. ثبّته وشغّل `gh auth login` ثم حدّث.",
    DEPENDENCY_ALERTS_SIGN_IN_REQUIRED:
      "لم يتم تسجيل الدخول في GitHub CLI على هذا الكمبيوتر أو انتهت صلاحيته. شغّل `gh auth login` هناك ثم حدّث.",
    DEPENDENCY_ALERTS_SCOPE_MISSING:
      "تسجيل دخول GitHub CLI على هذا الكمبيوتر لا يملك إذن قراءة التنبيهات. شغّل `gh auth refresh -h github.com -s security_events` هناك ثم حدّث.",
    DEPENDENCY_ALERTS_ACCESS_UNAVAILABLE:
      "حساب GitHub المسجَّل على هذا الكمبيوتر لا يمكنه قراءة تنبيهات هذا المستودع. تحقق من الحساب باستخدام `gh auth status`. يحتاج إلى صلاحية الكتابة في المستودع أو دور مدير الأمان؛ ويحتاج الرمز المفصَّل أيضًا إلى “Dependabot alerts: Read”.",
    DEPENDENCY_ALERTS_DISABLED:
      "تنبيهات Dependabot متوقفة لهذا المستودع. يمكن لمشرف المستودع تشغيلها من إعدادات الأمان على GitHub، ثم حدّث.",
    DEPENDENCY_ALERTS_ARCHIVED:
      "هذا المستودع مؤرشف، لذلك لا يوفر GitHub تنبيهات Dependabot له.",
    DEPENDENCY_ALERTS_RATE_LIMITED:
      "استُنفد حد طلبات GitHub لهذا الحساب. انتظر قليلًا ثم حدّث.",
    DEPENDENCY_ALERTS_NETWORK:
      "تعذر على هذا الكمبيوتر الحصول على رد من GitHub. تحقق من اتصاله بالإنترنت ثم حدّث.",
    DEPENDENCY_ALERTS_UNSUPPORTED_REPOSITORY:
      "المستودع البعيد origin لهذا المشروع مفقود أو ليس على github.com. تحتاج التنبيهات إلى مستودع على github.com؛ تحقق باستخدام `git remote -v`.",
    DEPENDENCY_ALERTS_SCOPE_CHANGED:
      "تغيّر المستودع أو التنبيه أو المحادثة. تم الاحتفاظ بمسودتك. تحقق من المصدر والوجهة قبل إعادة المحاولة.",
    DEPENDENCY_ALERTS_INVALID_RESPONSE:
      "أرجع GitHub ردًا غير مدعوم أو أكبر من الحد. حدّث لإعادة المحاولة.",
    DEPENDENCY_ALERTS_NO_REPLY:
      "لم يُرجع الكمبيوتر الذي يشغّل هذا المشروع التنبيهات. تحقق من الاتصال به ثم حدّث.",
    DEPENDENCY_ALERTS_UNAVAILABLE:
      "تعذرت قراءة التنبيهات. في هذا المشروع على ذلك الكمبيوتر، شغّل `gh api repos/{owner}/{repo}/dependabot/alerts` لرؤية رد GitHub.",
  },
};

const es: DependencyAlertsStrings = {
  title: "Alertas de dependencias",
  subtitle:
    "Alertas de GitHub Dependabot para este repositorio. Hay que investigar su impacto en el proyecto.",
  refresh: "Actualizar alertas",
  reading: "Leyendo alertas…",
  updateHost:
    "Actualiza Amble en este ordenador para leer las alertas de dependencias.",
  connect: "Conéctate a este ordenador para leer las alertas.",
  initial:
    "Actualiza para leer las alertas con el inicio de sesión de GitHub CLI que ya tiene este ordenador.",
  needsFullAccess:
    "Las alertas de dependencias requieren acceso completo a este ordenador y proyecto.",
  readAt: "{{repository}} · Leído {{time}}",
  partial:
    "Se muestran las 50 alertas actualizadas más recientemente. La lista es parcial.",
  severityLabel: "Gravedad",
  chooseSeverity: "Elegir gravedad",
  noSeverities: "No hay gravedades disponibles.",
  severity: {
    all: "Todas las gravedades",
    critical: "Crítica",
    high: "Alta",
    medium: "Media",
    low: "Baja",
    unknown: "Desconocida",
  },
  noMatch: "Ninguna alerta coincide con este filtro.",
  noOpen:
    "GitHub no informó de alertas abiertas en esta lectura. Esto no es una evaluación de seguridad.",
  rowLabel: "Alerta {{number}}: {{package}}, {{severity}}",
  previousRead: "Lectura anterior; actualiza antes de usarla.",
  scope: {
    runtime: "dependencia de ejecución",
    development: "dependencia de desarrollo",
    unknown: "dependencia de ámbito desconocido",
  },
  affected: "Afectadas: {{range}}",
  firstPatched: "Primera versión corregida: {{version}}",
  noPatched: "No se indica ninguna versión corregida.",
  githubStatus: "Estado en GitHub: {{state}}",
  prepare: "Preparar borrador de reparación",
  draftField: "Borrador de reparación",
  draftAccessibility: "Borrador de reparación de la dependencia",
  draftHint:
    "Revisa y edita, y añádelo a tu conversación. Enviar sigue siendo decisión tuya.",
  add: "Añadir al borrador de la conversación",
  clear: "Borrar borrador de reparación",
  notice: {
    added: "Añadido a un borrador de conversación sin enviar.",
    draftLimit:
      "Conserva o borra el borrador actual antes de seleccionar más alertas.",
  },
  errors: {
    DEPENDENCY_ALERTS_BUSY:
      "Hay otra lectura de alertas en curso. Inténtalo cuando termine.",
    DEPENDENCY_ALERTS_DENIED:
      "Las alertas de dependencias requieren acceso completo vigente a este proyecto.",
    DEPENDENCY_ALERTS_CLI_MISSING:
      "No se encontró GitHub CLI (gh) en este ordenador. Instálalo, ejecuta `gh auth login` y actualiza.",
    DEPENDENCY_ALERTS_SIGN_IN_REQUIRED:
      "GitHub CLI en este ordenador no ha iniciado sesión o la sesión caducó. Ejecuta `gh auth login` allí y actualiza.",
    DEPENDENCY_ALERTS_SCOPE_MISSING:
      "La sesión de GitHub CLI en este ordenador no tiene permiso para leer alertas. Ejecuta `gh auth refresh -h github.com -s security_events` allí y actualiza.",
    DEPENDENCY_ALERTS_ACCESS_UNAVAILABLE:
      "La cuenta de GitHub de este ordenador no puede leer las alertas de este repositorio. Comprueba la cuenta con `gh auth status`. Necesita acceso de escritura al repositorio o el rol de gestor de seguridad; un token detallado también necesita “Dependabot alerts: Read”.",
    DEPENDENCY_ALERTS_DISABLED:
      "Las alertas de Dependabot están desactivadas en este repositorio. Un administrador puede activarlas en la configuración de seguridad en GitHub; después, actualiza.",
    DEPENDENCY_ALERTS_ARCHIVED:
      "Este repositorio está archivado, así que GitHub no ofrece alertas de Dependabot para él.",
    DEPENDENCY_ALERTS_RATE_LIMITED:
      "Se agotó el límite de solicitudes de GitHub de esta cuenta. Espera un poco y actualiza.",
    DEPENDENCY_ALERTS_NETWORK:
      "Este ordenador no obtuvo respuesta de GitHub. Comprueba su conexión a internet y actualiza.",
    DEPENDENCY_ALERTS_UNSUPPORTED_REPOSITORY:
      "El remoto origin de este proyecto falta o no está en github.com. Las alertas necesitan un repositorio de github.com; compruébalo con `git remote -v`.",
    DEPENDENCY_ALERTS_SCOPE_CHANGED:
      "Cambió el repositorio, la alerta o la conversación. Tu borrador se conserva. Revisa el origen y el destino antes de reintentar.",
    DEPENDENCY_ALERTS_INVALID_RESPONSE:
      "GitHub devolvió una respuesta de alertas no admitida o demasiado grande. Actualiza para reintentar.",
    DEPENDENCY_ALERTS_NO_REPLY:
      "El ordenador que ejecuta este proyecto no devolvió las alertas. Comprueba la conexión con él y actualiza.",
    DEPENDENCY_ALERTS_UNAVAILABLE:
      "No se pudieron leer las alertas. En este proyecto en ese ordenador, ejecuta `gh api repos/{owner}/{repo}/dependabot/alerts` para ver la respuesta de GitHub.",
  },
};

const fr: DependencyAlertsStrings = {
  title: "Alertes de dépendances",
  subtitle:
    "Alertes GitHub Dependabot de ce dépôt. Leur impact sur le projet reste à vérifier.",
  refresh: "Actualiser les alertes",
  reading: "Lecture des alertes…",
  updateHost:
    "Mettez à jour Amble sur cet ordinateur pour lire les alertes de dépendances.",
  connect: "Connectez-vous à cet ordinateur pour lire les alertes.",
  initial:
    "Actualisez pour lire les alertes avec la connexion GitHub CLI déjà présente sur cet ordinateur.",
  needsFullAccess:
    "Les alertes de dépendances nécessitent un accès complet à cet ordinateur et au projet.",
  readAt: "{{repository}} · Lu {{time}}",
  partial:
    "Les 50 alertes les plus récemment modifiées sont affichées. La liste est partielle.",
  severityLabel: "Gravité",
  chooseSeverity: "Choisir la gravité",
  noSeverities: "Aucune gravité disponible.",
  severity: {
    all: "Toutes les gravités",
    critical: "Critique",
    high: "Élevée",
    medium: "Moyenne",
    low: "Faible",
    unknown: "Inconnue",
  },
  noMatch: "Aucune alerte ne correspond à ce filtre.",
  noOpen:
    "GitHub n’a signalé aucune alerte ouverte lors de cette lecture. Ce n’est pas une évaluation de sécurité.",
  rowLabel: "Alerte {{number}} : {{package}}, {{severity}}",
  previousRead: "Lecture précédente ; actualisez avant de l’utiliser.",
  scope: {
    runtime: "dépendance d’exécution",
    development: "dépendance de développement",
    unknown: "dépendance de portée inconnue",
  },
  affected: "Versions concernées : {{range}}",
  firstPatched: "Première version corrigée : {{version}}",
  noPatched: "Aucune version corrigée signalée.",
  githubStatus: "État sur GitHub : {{state}}",
  prepare: "Préparer un brouillon de correction",
  draftField: "Brouillon de correction",
  draftAccessibility: "Brouillon de correction de la dépendance",
  draftHint:
    "Relisez, modifiez, puis ajoutez à votre conversation. L’envoi reste votre choix.",
  add: "Ajouter au brouillon de conversation",
  clear: "Effacer le brouillon de correction",
  notice: {
    added: "Ajouté à un brouillon de conversation non envoyé.",
    draftLimit:
      "Conservez ou effacez le brouillon actuel avant de sélectionner d’autres alertes.",
  },
  errors: {
    DEPENDENCY_ALERTS_BUSY:
      "Une autre lecture d’alertes est en cours. Réessayez quand elle sera terminée.",
    DEPENDENCY_ALERTS_DENIED:
      "Les alertes de dépendances nécessitent un accès complet actif à ce projet.",
    DEPENDENCY_ALERTS_CLI_MISSING:
      "GitHub CLI (gh) est introuvable sur cet ordinateur. Installez-le, exécutez `gh auth login`, puis actualisez.",
    DEPENDENCY_ALERTS_SIGN_IN_REQUIRED:
      "GitHub CLI n’est pas connecté sur cet ordinateur, ou la connexion a expiré. Exécutez-y `gh auth login`, puis actualisez.",
    DEPENDENCY_ALERTS_SCOPE_MISSING:
      "La connexion GitHub CLI de cet ordinateur n’a pas le droit de lire les alertes. Exécutez-y `gh auth refresh -h github.com -s security_events`, puis actualisez.",
    DEPENDENCY_ALERTS_ACCESS_UNAVAILABLE:
      "Le compte GitHub connecté sur cet ordinateur ne peut pas lire les alertes de ce dépôt. Vérifiez le compte avec `gh auth status`. Il lui faut un accès en écriture au dépôt ou le rôle de responsable de la sécurité ; un jeton à granularité fine nécessite aussi « Dependabot alerts: Read ».",
    DEPENDENCY_ALERTS_DISABLED:
      "Les alertes Dependabot sont désactivées pour ce dépôt. Un administrateur peut les activer dans les paramètres de sécurité sur GitHub, puis actualisez.",
    DEPENDENCY_ALERTS_ARCHIVED:
      "Ce dépôt est archivé : GitHub ne fournit pas d’alertes Dependabot pour lui.",
    DEPENDENCY_ALERTS_RATE_LIMITED:
      "La limite de requêtes GitHub de ce compte est atteinte. Patientez, puis actualisez.",
    DEPENDENCY_ALERTS_NETWORK:
      "Cet ordinateur n’a pas obtenu de réponse de GitHub. Vérifiez sa connexion internet, puis actualisez.",
    DEPENDENCY_ALERTS_UNSUPPORTED_REPOSITORY:
      "Le dépôt distant origin de ce projet est absent ou n’est pas sur github.com. Les alertes exigent un dépôt github.com ; vérifiez avec `git remote -v`.",
    DEPENDENCY_ALERTS_SCOPE_CHANGED:
      "Le dépôt, l’alerte ou la conversation a changé. Votre brouillon est conservé. Vérifiez la source et la destination avant de réessayer.",
    DEPENDENCY_ALERTS_INVALID_RESPONSE:
      "GitHub a renvoyé une réponse d’alertes non prise en charge ou trop volumineuse. Actualisez pour réessayer.",
    DEPENDENCY_ALERTS_NO_REPLY:
      "L’ordinateur qui exécute ce projet n’a pas renvoyé les alertes. Vérifiez la connexion avec lui, puis actualisez.",
    DEPENDENCY_ALERTS_UNAVAILABLE:
      "Impossible de lire les alertes. Dans ce projet sur cet ordinateur, exécutez `gh api repos/{owner}/{repo}/dependabot/alerts` pour voir la réponse de GitHub.",
  },
};

const ja: DependencyAlertsStrings = {
  title: "依存関係アラート",
  subtitle:
    "このリポジトリの GitHub Dependabot アラートです。プロジェクトへの影響は調査が必要です。",
  refresh: "アラートを更新",
  reading: "アラートを読み込み中…",
  updateHost:
    "依存関係アラートを読むには、このコンピューターの Amble を更新してください。",
  connect: "アラートを読むには、このコンピューターに接続してください。",
  initial:
    "更新すると、このコンピューターの GitHub CLI のサインインを使ってアラートを読み込みます。",
  needsFullAccess:
    "依存関係アラートには、このコンピューターとプロジェクトへのフルアクセスが必要です。",
  readAt: "{{repository}} · {{time}} に取得",
  partial:
    "最近更新された 50 件のアラートを表示しています。一覧は一部のみです。",
  severityLabel: "重大度",
  chooseSeverity: "重大度を選択",
  noSeverities: "選択できる重大度はありません。",
  severity: {
    all: "すべての重大度",
    critical: "緊急",
    high: "高",
    medium: "中",
    low: "低",
    unknown: "不明",
  },
  noMatch: "このフィルターに一致するアラートはありません。",
  noOpen:
    "今回の取得で GitHub は未解決のアラートを報告していません。これはセキュリティ評価ではありません。",
  rowLabel: "アラート {{number}}: {{package}}、{{severity}}",
  previousRead: "以前の取得内容です。使う前に更新してください。",
  scope: {
    runtime: "実行時の依存関係",
    development: "開発用の依存関係",
    unknown: "範囲不明の依存関係",
  },
  affected: "影響を受けるバージョン: {{range}}",
  firstPatched: "最初の修正バージョン: {{version}}",
  noPatched: "修正バージョンは報告されていません。",
  githubStatus: "GitHub の状態: {{state}}",
  prepare: "修正の下書きを作成",
  draftField: "修正の下書き",
  draftAccessibility: "依存関係の修正の下書き",
  draftHint: "内容を確認・編集してから会話に追加します。送信は自分で行います。",
  add: "会話の下書きに追加",
  clear: "修正の下書きを消去",
  notice: {
    added: "未送信の会話の下書きに追加しました。",
    draftLimit:
      "別のアラートを選ぶ前に、現在の下書きを残すか消去してください。",
  },
  errors: {
    DEPENDENCY_ALERTS_BUSY:
      "別のアラート読み込みを実行中です。終わってから再試行してください。",
    DEPENDENCY_ALERTS_DENIED:
      "依存関係アラートには、このプロジェクトへの現在有効なフルアクセスが必要です。",
    DEPENDENCY_ALERTS_CLI_MISSING:
      "このコンピューターに GitHub CLI（gh）が見つかりません。インストールして `gh auth login` を実行し、更新してください。",
    DEPENDENCY_ALERTS_SIGN_IN_REQUIRED:
      "このコンピューターの GitHub CLI はサインインしていないか、期限が切れています。そのコンピューターで `gh auth login` を実行し、更新してください。",
    DEPENDENCY_ALERTS_SCOPE_MISSING:
      "このコンピューターの GitHub CLI のサインインにはアラートを読む権限がありません。そのコンピューターで `gh auth refresh -h github.com -s security_events` を実行し、更新してください。",
    DEPENDENCY_ALERTS_ACCESS_UNAVAILABLE:
      "このコンピューターでサインインしている GitHub アカウントは、このリポジトリのアラートを読めません。`gh auth status` でアカウントを確認してください。リポジトリへの書き込み権限かセキュリティマネージャーの役割が必要で、きめ細かいトークンには “Dependabot alerts: Read” も必要です。",
    DEPENDENCY_ALERTS_DISABLED:
      "このリポジトリでは Dependabot アラートがオフです。リポジトリ管理者が GitHub のセキュリティ設定でオンにしてから、更新してください。",
    DEPENDENCY_ALERTS_ARCHIVED:
      "このリポジトリはアーカイブされているため、GitHub は Dependabot アラートを提供しません。",
    DEPENDENCY_ALERTS_RATE_LIMITED:
      "このアカウントの GitHub リクエスト上限に達しました。しばらく待ってから更新してください。",
    DEPENDENCY_ALERTS_NETWORK:
      "このコンピューターは GitHub から応答を受け取れませんでした。インターネット接続を確認して更新してください。",
    DEPENDENCY_ALERTS_UNSUPPORTED_REPOSITORY:
      "このプロジェクトの origin リモートがないか、github.com ではありません。アラートには github.com のリポジトリが必要です。`git remote -v` で確認してください。",
    DEPENDENCY_ALERTS_SCOPE_CHANGED:
      "リポジトリ、アラート、または会話が変わりました。下書きは保持されています。再試行する前に、元と追加先を確認してください。",
    DEPENDENCY_ALERTS_INVALID_RESPONSE:
      "GitHub の応答が未対応の形式か大きすぎます。更新して再試行してください。",
    DEPENDENCY_ALERTS_NO_REPLY:
      "このプロジェクトを実行しているコンピューターからアラートが返りませんでした。接続を確認して更新してください。",
    DEPENDENCY_ALERTS_UNAVAILABLE:
      "アラートを読み込めませんでした。そのコンピューターのこのプロジェクトで `gh api repos/{owner}/{repo}/dependabot/alerts` を実行し、GitHub の応答を確認してください。",
  },
};

const ko: DependencyAlertsStrings = {
  title: "종속성 알림",
  subtitle:
    "이 저장소의 GitHub Dependabot 알림입니다. 프로젝트 영향은 조사가 필요합니다.",
  refresh: "알림 새로 고침",
  reading: "알림 읽는 중…",
  updateHost: "종속성 알림을 읽으려면 이 컴퓨터의 Amble을 업데이트하세요.",
  connect: "알림을 읽으려면 이 컴퓨터에 연결하세요.",
  initial:
    "새로 고치면 이 컴퓨터의 기존 GitHub CLI 로그인으로 알림을 읽습니다.",
  needsFullAccess:
    "종속성 알림에는 이 컴퓨터와 프로젝트에 대한 전체 액세스가 필요합니다.",
  readAt: "{{repository}} · {{time}} 읽음",
  partial: "가장 최근에 업데이트된 알림 50개를 표시합니다. 일부 목록입니다.",
  severityLabel: "심각도",
  chooseSeverity: "심각도 선택",
  noSeverities: "선택할 수 있는 심각도가 없습니다.",
  severity: {
    all: "모든 심각도",
    critical: "치명적",
    high: "높음",
    medium: "중간",
    low: "낮음",
    unknown: "알 수 없음",
  },
  noMatch: "이 필터에 맞는 알림이 없습니다.",
  noOpen:
    "이번에 GitHub가 보고한 열린 알림이 없습니다. 이는 보안 평가가 아닙니다.",
  rowLabel: "알림 {{number}}: {{package}}, {{severity}}",
  previousRead: "이전에 읽은 내용입니다. 사용하기 전에 새로 고치세요.",
  scope: {
    runtime: "런타임 종속성",
    development: "개발 종속성",
    unknown: "범위를 알 수 없는 종속성",
  },
  affected: "영향받는 버전: {{range}}",
  firstPatched: "첫 수정 버전: {{version}}",
  noPatched: "보고된 수정 버전이 없습니다.",
  githubStatus: "GitHub 상태: {{state}}",
  prepare: "수정 초안 만들기",
  draftField: "수정 초안",
  draftAccessibility: "종속성 수정 초안",
  draftHint: "검토하고 편집한 뒤 대화에 추가하세요. 보내기는 직접 합니다.",
  add: "대화 초안에 추가",
  clear: "수정 초안 지우기",
  notice: {
    added: "보내지 않은 대화 초안에 추가했습니다.",
    draftLimit: "알림을 더 선택하기 전에 현재 수정 초안을 유지하거나 지우세요.",
  },
  errors: {
    DEPENDENCY_ALERTS_BUSY:
      "다른 알림 읽기가 실행 중입니다. 끝난 뒤 다시 시도하세요.",
    DEPENDENCY_ALERTS_DENIED:
      "종속성 알림에는 이 프로젝트에 대한 현재 전체 액세스가 필요합니다.",
    DEPENDENCY_ALERTS_CLI_MISSING:
      "이 컴퓨터에서 GitHub CLI(gh)를 찾을 수 없습니다. 설치하고 `gh auth login`을 실행한 뒤 새로 고치세요.",
    DEPENDENCY_ALERTS_SIGN_IN_REQUIRED:
      "이 컴퓨터의 GitHub CLI가 로그인되어 있지 않거나 만료되었습니다. 그 컴퓨터에서 `gh auth login`을 실행한 뒤 새로 고치세요.",
    DEPENDENCY_ALERTS_SCOPE_MISSING:
      "이 컴퓨터의 GitHub CLI 로그인에는 알림을 읽을 권한이 없습니다. 그 컴퓨터에서 `gh auth refresh -h github.com -s security_events`를 실행한 뒤 새로 고치세요.",
    DEPENDENCY_ALERTS_ACCESS_UNAVAILABLE:
      "이 컴퓨터에 로그인한 GitHub 계정은 이 저장소의 알림을 읽을 수 없습니다. `gh auth status`로 계정을 확인하세요. 저장소 쓰기 권한이나 보안 관리자 역할이 필요하며, 세분화된 토큰에는 “Dependabot alerts: Read”도 필요합니다.",
    DEPENDENCY_ALERTS_DISABLED:
      "이 저장소에서 Dependabot 알림이 꺼져 있습니다. 저장소 관리자가 GitHub 보안 설정에서 켠 뒤 새로 고치세요.",
    DEPENDENCY_ALERTS_ARCHIVED:
      "이 저장소는 보관되어 있어 GitHub가 Dependabot 알림을 제공하지 않습니다.",
    DEPENDENCY_ALERTS_RATE_LIMITED:
      "이 계정의 GitHub 요청 한도를 모두 사용했습니다. 잠시 후 새로 고치세요.",
    DEPENDENCY_ALERTS_NETWORK:
      "이 컴퓨터가 GitHub의 응답을 받지 못했습니다. 인터넷 연결을 확인한 뒤 새로 고치세요.",
    DEPENDENCY_ALERTS_UNSUPPORTED_REPOSITORY:
      "이 프로젝트의 origin 원격이 없거나 github.com이 아닙니다. 알림에는 github.com 저장소가 필요합니다. `git remote -v`로 확인하세요.",
    DEPENDENCY_ALERTS_SCOPE_CHANGED:
      "저장소, 알림 또는 대화가 변경되었습니다. 초안은 유지됩니다. 다시 시도하기 전에 원본과 대상을 확인하세요.",
    DEPENDENCY_ALERTS_INVALID_RESPONSE:
      "GitHub가 지원되지 않거나 너무 큰 알림 응답을 보냈습니다. 새로 고쳐 다시 시도하세요.",
    DEPENDENCY_ALERTS_NO_REPLY:
      "이 프로젝트를 실행하는 컴퓨터가 알림을 반환하지 않았습니다. 연결을 확인한 뒤 새로 고치세요.",
    DEPENDENCY_ALERTS_UNAVAILABLE:
      "알림을 읽을 수 없습니다. 그 컴퓨터의 이 프로젝트에서 `gh api repos/{owner}/{repo}/dependabot/alerts`를 실행해 GitHub의 응답을 확인하세요.",
  },
};

const ptBR: DependencyAlertsStrings = {
  title: "Alertas de dependências",
  subtitle:
    "Alertas do GitHub Dependabot deste repositório. O impacto no projeto precisa ser investigado.",
  refresh: "Atualizar alertas",
  reading: "Lendo alertas…",
  updateHost:
    "Atualize o Amble neste computador para ler os alertas de dependências.",
  connect: "Conecte-se a este computador para ler os alertas.",
  initial:
    "Atualize para ler os alertas usando o login do GitHub CLI já existente neste computador.",
  needsFullAccess:
    "Os alertas de dependências exigem acesso total a este computador e ao projeto.",
  readAt: "{{repository}} · Lido {{time}}",
  partial:
    "Mostrando os 50 alertas atualizados mais recentemente. A lista é parcial.",
  severityLabel: "Gravidade",
  chooseSeverity: "Escolher gravidade",
  noSeverities: "Nenhuma gravidade disponível.",
  severity: {
    all: "Todas as gravidades",
    critical: "Crítica",
    high: "Alta",
    medium: "Média",
    low: "Baixa",
    unknown: "Desconhecida",
  },
  noMatch: "Nenhum alerta corresponde a este filtro.",
  noOpen:
    "O GitHub não informou alertas abertos nesta leitura. Isto não é uma avaliação de segurança.",
  rowLabel: "Alerta {{number}}: {{package}}, {{severity}}",
  previousRead: "Leitura anterior; atualize antes de usar.",
  scope: {
    runtime: "dependência de execução",
    development: "dependência de desenvolvimento",
    unknown: "dependência de escopo desconhecido",
  },
  affected: "Afetadas: {{range}}",
  firstPatched: "Primeira versão corrigida: {{version}}",
  noPatched: "Nenhuma versão corrigida informada.",
  githubStatus: "Status no GitHub: {{state}}",
  prepare: "Preparar rascunho de correção",
  draftField: "Rascunho de correção",
  draftAccessibility: "Rascunho de correção da dependência",
  draftHint:
    "Revise e edite, depois adicione à conversa. O envio continua sendo sua decisão.",
  add: "Adicionar ao rascunho da conversa",
  clear: "Limpar rascunho de correção",
  notice: {
    added: "Adicionado a um rascunho de conversa não enviado.",
    draftLimit:
      "Mantenha ou limpe o rascunho atual antes de selecionar mais alertas.",
  },
  errors: {
    DEPENDENCY_ALERTS_BUSY:
      "Outra leitura de alertas está em andamento. Tente quando terminar.",
    DEPENDENCY_ALERTS_DENIED:
      "Os alertas de dependências exigem acesso total atual a este projeto.",
    DEPENDENCY_ALERTS_CLI_MISSING:
      "O GitHub CLI (gh) não foi encontrado neste computador. Instale-o, execute `gh auth login` e atualize.",
    DEPENDENCY_ALERTS_SIGN_IN_REQUIRED:
      "O GitHub CLI neste computador não está conectado ou o login expirou. Execute `gh auth login` nele e atualize.",
    DEPENDENCY_ALERTS_SCOPE_MISSING:
      "O login do GitHub CLI neste computador não tem permissão para ler alertas. Execute `gh auth refresh -h github.com -s security_events` nele e atualize.",
    DEPENDENCY_ALERTS_ACCESS_UNAVAILABLE:
      "A conta do GitHub conectada neste computador não pode ler os alertas deste repositório. Confira a conta com `gh auth status`. Ela precisa de acesso de escrita ao repositório ou da função de gerente de segurança; um token refinado também precisa de “Dependabot alerts: Read”.",
    DEPENDENCY_ALERTS_DISABLED:
      "Os alertas do Dependabot estão desativados neste repositório. Um administrador pode ativá-los nas configurações de segurança no GitHub; depois, atualize.",
    DEPENDENCY_ALERTS_ARCHIVED:
      "Este repositório está arquivado, então o GitHub não fornece alertas do Dependabot para ele.",
    DEPENDENCY_ALERTS_RATE_LIMITED:
      "O limite de solicitações do GitHub desta conta acabou. Aguarde um pouco e atualize.",
    DEPENDENCY_ALERTS_NETWORK:
      "Este computador não obteve resposta do GitHub. Verifique a conexão com a internet e atualize.",
    DEPENDENCY_ALERTS_UNSUPPORTED_REPOSITORY:
      "O remoto origin deste projeto não existe ou não está no github.com. Os alertas exigem um repositório do github.com; verifique com `git remote -v`.",
    DEPENDENCY_ALERTS_SCOPE_CHANGED:
      "O repositório, o alerta ou a conversa mudou. Seu rascunho foi mantido. Confira a origem e o destino antes de tentar de novo.",
    DEPENDENCY_ALERTS_INVALID_RESPONSE:
      "O GitHub retornou uma resposta de alertas sem suporte ou grande demais. Atualize para tentar de novo.",
    DEPENDENCY_ALERTS_NO_REPLY:
      "O computador que executa este projeto não retornou os alertas. Verifique a conexão com ele e atualize.",
    DEPENDENCY_ALERTS_UNAVAILABLE:
      "Não foi possível ler os alertas. Neste projeto naquele computador, execute `gh api repos/{owner}/{repo}/dependabot/alerts` para ver a resposta do GitHub.",
  },
};

const ru: DependencyAlertsStrings = {
  title: "Оповещения о зависимостях",
  subtitle:
    "Оповещения GitHub Dependabot для этого репозитория. Влияние на проект нужно проверить.",
  refresh: "Обновить оповещения",
  reading: "Чтение оповещений…",
  updateHost:
    "Обновите Amble на этом компьютере, чтобы читать оповещения о зависимостях.",
  connect: "Подключитесь к этому компьютеру, чтобы читать оповещения.",
  initial:
    "Обновите, чтобы прочитать оповещения через уже выполненный вход GitHub CLI на этом компьютере.",
  needsFullAccess:
    "Для оповещений о зависимостях нужен полный доступ к этому компьютеру и проекту.",
  readAt: "{{repository}} · Прочитано {{time}}",
  partial: "Показаны 50 недавно обновлённых оповещений. Список неполный.",
  severityLabel: "Серьёзность",
  chooseSeverity: "Выберите серьёзность",
  noSeverities: "Нет доступных уровней серьёзности.",
  severity: {
    all: "Все уровни",
    critical: "Критическая",
    high: "Высокая",
    medium: "Средняя",
    low: "Низкая",
    unknown: "Неизвестная",
  },
  noMatch: "Нет оповещений, соответствующих фильтру.",
  noOpen:
    "GitHub не сообщил об открытых оповещениях при этом чтении. Это не оценка безопасности.",
  rowLabel: "Оповещение {{number}}: {{package}}, {{severity}}",
  previousRead: "Данные прошлого чтения; обновите перед использованием.",
  scope: {
    runtime: "зависимость выполнения",
    development: "зависимость разработки",
    unknown: "зависимость с неизвестной областью",
  },
  affected: "Затронуты: {{range}}",
  firstPatched: "Первая исправленная версия: {{version}}",
  noPatched: "Исправленная версия не указана.",
  githubStatus: "Статус на GitHub: {{state}}",
  prepare: "Подготовить черновик исправления",
  draftField: "Черновик исправления",
  draftAccessibility: "Черновик исправления зависимости",
  draftHint:
    "Проверьте и отредактируйте, затем добавьте в разговор. Отправляете вы сами.",
  add: "Добавить в черновик разговора",
  clear: "Очистить черновик исправления",
  notice: {
    added: "Добавлено в неотправленный черновик разговора.",
    draftLimit:
      "Сохраните или очистите текущий черновик, прежде чем выбирать другие оповещения.",
  },
  errors: {
    DEPENDENCY_ALERTS_BUSY:
      "Идёт другое чтение оповещений. Повторите, когда оно закончится.",
    DEPENDENCY_ALERTS_DENIED:
      "Для оповещений о зависимостях нужен действующий полный доступ к проекту.",
    DEPENDENCY_ALERTS_CLI_MISSING:
      "GitHub CLI (gh) не найден на этом компьютере. Установите его, выполните `gh auth login` и обновите.",
    DEPENDENCY_ALERTS_SIGN_IN_REQUIRED:
      "В GitHub CLI на этом компьютере не выполнен вход или он истёк. Выполните там `gh auth login` и обновите.",
    DEPENDENCY_ALERTS_SCOPE_MISSING:
      "У входа GitHub CLI на этом компьютере нет права читать оповещения. Выполните там `gh auth refresh -h github.com -s security_events` и обновите.",
    DEPENDENCY_ALERTS_ACCESS_UNAVAILABLE:
      "Учётная запись GitHub на этом компьютере не может читать оповещения этого репозитория. Проверьте её командой `gh auth status`. Нужен доступ на запись в репозиторий или роль менеджера безопасности; токену с точной настройкой также нужно «Dependabot alerts: Read».",
    DEPENDENCY_ALERTS_DISABLED:
      "Оповещения Dependabot в этом репозитории отключены. Администратор может включить их в настройках безопасности на GitHub, затем обновите.",
    DEPENDENCY_ALERTS_ARCHIVED:
      "Репозиторий в архиве, поэтому GitHub не предоставляет для него оповещения Dependabot.",
    DEPENDENCY_ALERTS_RATE_LIMITED:
      "Лимит запросов GitHub для этой учётной записи исчерпан. Подождите и обновите.",
    DEPENDENCY_ALERTS_NETWORK:
      "Этот компьютер не получил ответ от GitHub. Проверьте подключение к интернету и обновите.",
    DEPENDENCY_ALERTS_UNSUPPORTED_REPOSITORY:
      "У проекта нет удалённого репозитория origin или он не на github.com. Нужен репозиторий github.com; проверьте командой `git remote -v`.",
    DEPENDENCY_ALERTS_SCOPE_CHANGED:
      "Репозиторий, оповещение или разговор изменились. Черновик сохранён. Проверьте источник и место назначения и повторите.",
    DEPENDENCY_ALERTS_INVALID_RESPONSE:
      "GitHub вернул неподдерживаемый или слишком большой ответ. Обновите, чтобы повторить.",
    DEPENDENCY_ALERTS_NO_REPLY:
      "Компьютер с этим проектом не вернул оповещения. Проверьте подключение к нему и обновите.",
    DEPENDENCY_ALERTS_UNAVAILABLE:
      "Не удалось прочитать оповещения. В этом проекте на том компьютере выполните `gh api repos/{owner}/{repo}/dependabot/alerts`, чтобы увидеть ответ GitHub.",
  },
};

const uk: DependencyAlertsStrings = {
  title: "Сповіщення про залежності",
  subtitle:
    "Сповіщення GitHub Dependabot для цього репозиторію. Вплив на проєкт потрібно перевірити.",
  refresh: "Оновити сповіщення",
  reading: "Читання сповіщень…",
  updateHost:
    "Оновіть Amble на цьому комп’ютері, щоб читати сповіщення про залежності.",
  connect: "Під’єднайтеся до цього комп’ютера, щоб читати сповіщення.",
  initial:
    "Оновіть, щоб прочитати сповіщення через наявний вхід GitHub CLI на цьому комп’ютері.",
  needsFullAccess:
    "Для сповіщень про залежності потрібен повний доступ до цього комп’ютера та проєкту.",
  readAt: "{{repository}} · Прочитано {{time}}",
  partial: "Показано 50 нещодавно оновлених сповіщень. Список неповний.",
  severityLabel: "Серйозність",
  chooseSeverity: "Виберіть серйозність",
  noSeverities: "Немає доступних рівнів серйозності.",
  severity: {
    all: "Усі рівні",
    critical: "Критична",
    high: "Висока",
    medium: "Середня",
    low: "Низька",
    unknown: "Невідома",
  },
  noMatch: "Немає сповіщень, що відповідають фільтру.",
  noOpen:
    "GitHub не повідомив про відкриті сповіщення під час цього читання. Це не оцінка безпеки.",
  rowLabel: "Сповіщення {{number}}: {{package}}, {{severity}}",
  previousRead: "Дані попереднього читання; оновіть перед використанням.",
  scope: {
    runtime: "залежність виконання",
    development: "залежність розробки",
    unknown: "залежність із невідомою областю",
  },
  affected: "Уражені: {{range}}",
  firstPatched: "Перша виправлена версія: {{version}}",
  noPatched: "Виправлену версію не вказано.",
  githubStatus: "Статус на GitHub: {{state}}",
  prepare: "Підготувати чернетку виправлення",
  draftField: "Чернетка виправлення",
  draftAccessibility: "Чернетка виправлення залежності",
  draftHint:
    "Перегляньте й відредагуйте, потім додайте до розмови. Надсилаєте ви самі.",
  add: "Додати до чернетки розмови",
  clear: "Очистити чернетку виправлення",
  notice: {
    added: "Додано до ненадісланої чернетки розмови.",
    draftLimit:
      "Збережіть або очистьте поточну чернетку, перш ніж вибирати інші сповіщення.",
  },
  errors: {
    DEPENDENCY_ALERTS_BUSY:
      "Триває інше читання сповіщень. Повторіть, коли воно завершиться.",
    DEPENDENCY_ALERTS_DENIED:
      "Для сповіщень про залежності потрібен чинний повний доступ до проєкту.",
    DEPENDENCY_ALERTS_CLI_MISSING:
      "GitHub CLI (gh) не знайдено на цьому комп’ютері. Установіть його, виконайте `gh auth login` і оновіть.",
    DEPENDENCY_ALERTS_SIGN_IN_REQUIRED:
      "У GitHub CLI на цьому комп’ютері не виконано вхід або він застарів. Виконайте там `gh auth login` і оновіть.",
    DEPENDENCY_ALERTS_SCOPE_MISSING:
      "Вхід GitHub CLI на цьому комп’ютері не має права читати сповіщення. Виконайте там `gh auth refresh -h github.com -s security_events` і оновіть.",
    DEPENDENCY_ALERTS_ACCESS_UNAVAILABLE:
      "Обліковий запис GitHub на цьому комп’ютері не може читати сповіщення цього репозиторію. Перевірте його командою `gh auth status`. Потрібен доступ на запис до репозиторію або роль менеджера безпеки; точно налаштованому токену також потрібно «Dependabot alerts: Read».",
    DEPENDENCY_ALERTS_DISABLED:
      "Сповіщення Dependabot для цього репозиторію вимкнено. Адміністратор може ввімкнути їх у налаштуваннях безпеки на GitHub, потім оновіть.",
    DEPENDENCY_ALERTS_ARCHIVED:
      "Репозиторій заархівовано, тому GitHub не надає для нього сповіщень Dependabot.",
    DEPENDENCY_ALERTS_RATE_LIMITED:
      "Ліміт запитів GitHub для цього облікового запису вичерпано. Зачекайте й оновіть.",
    DEPENDENCY_ALERTS_NETWORK:
      "Цей комп’ютер не отримав відповіді від GitHub. Перевірте підключення до інтернету й оновіть.",
    DEPENDENCY_ALERTS_UNSUPPORTED_REPOSITORY:
      "У проєкту немає віддаленого репозиторію origin або він не на github.com. Потрібен репозиторій github.com; перевірте командою `git remote -v`.",
    DEPENDENCY_ALERTS_SCOPE_CHANGED:
      "Репозиторій, сповіщення або розмова змінилися. Чернетку збережено. Перевірте джерело та призначення й повторіть.",
    DEPENDENCY_ALERTS_INVALID_RESPONSE:
      "GitHub повернув непідтримувану або завелику відповідь. Оновіть, щоб повторити.",
    DEPENDENCY_ALERTS_NO_REPLY:
      "Комп’ютер із цим проєктом не повернув сповіщення. Перевірте з’єднання з ним і оновіть.",
    DEPENDENCY_ALERTS_UNAVAILABLE:
      "Не вдалося прочитати сповіщення. У цьому проєкті на тому комп’ютері виконайте `gh api repos/{owner}/{repo}/dependabot/alerts`, щоб побачити відповідь GitHub.",
  },
};

const zhCN: DependencyAlertsStrings = {
  title: "依赖项警报",
  subtitle: "此仓库的 GitHub Dependabot 警报。对项目的影响需要进一步调查。",
  refresh: "刷新警报",
  reading: "正在读取警报…",
  updateHost: "请在这台电脑上更新 Amble 以读取依赖项警报。",
  connect: "连接到这台电脑以读取警报。",
  initial: "刷新后将使用这台电脑现有的 GitHub CLI 登录读取警报。",
  needsFullAccess: "依赖项警报需要对这台电脑和项目的完全访问权限。",
  readAt: "{{repository}} · 读取于 {{time}}",
  partial: "显示最近更新的 50 条警报。这是部分列表。",
  severityLabel: "严重程度",
  chooseSeverity: "选择严重程度",
  noSeverities: "没有可选的严重程度。",
  severity: {
    all: "所有严重程度",
    critical: "严重",
    high: "高",
    medium: "中",
    low: "低",
    unknown: "未知",
  },
  noMatch: "没有符合此筛选条件的警报。",
  noOpen: "本次读取中 GitHub 未报告未解决的警报。这不是安全评估。",
  rowLabel: "警报 {{number}}：{{package}}，{{severity}}",
  previousRead: "这是之前读取的内容；使用前请刷新。",
  scope: {
    runtime: "运行时依赖项",
    development: "开发依赖项",
    unknown: "范围未知的依赖项",
  },
  affected: "受影响版本：{{range}}",
  firstPatched: "首个修复版本：{{version}}",
  noPatched: "未报告修复版本。",
  githubStatus: "GitHub 状态：{{state}}",
  prepare: "准备修复草稿",
  draftField: "修复草稿",
  draftAccessibility: "依赖项修复草稿",
  draftHint: "检查并编辑后添加到对话。是否发送仍由你决定。",
  add: "添加到对话草稿",
  clear: "清除修复草稿",
  notice: {
    added: "已添加到未发送的对话草稿。",
    draftLimit: "选择更多警报前，请保留或清除当前的修复草稿。",
  },
  errors: {
    DEPENDENCY_ALERTS_BUSY: "另一项警报读取正在进行。请在其完成后重试。",
    DEPENDENCY_ALERTS_DENIED: "依赖项警报需要当前对此项目的完全访问权限。",
    DEPENDENCY_ALERTS_CLI_MISSING:
      "这台电脑上未找到 GitHub CLI（gh）。请安装并运行 `gh auth login`，然后刷新。",
    DEPENDENCY_ALERTS_SIGN_IN_REQUIRED:
      "这台电脑上的 GitHub CLI 未登录或登录已过期。请在该电脑上运行 `gh auth login`，然后刷新。",
    DEPENDENCY_ALERTS_SCOPE_MISSING:
      "这台电脑上的 GitHub CLI 登录没有读取警报的权限。请在该电脑上运行 `gh auth refresh -h github.com -s security_events`，然后刷新。",
    DEPENDENCY_ALERTS_ACCESS_UNAVAILABLE:
      "这台电脑上登录的 GitHub 账号无法读取此仓库的警报。请用 `gh auth status` 检查账号。它需要仓库的写入权限或安全管理员角色；细粒度令牌还需要“Dependabot alerts: Read”。",
    DEPENDENCY_ALERTS_DISABLED:
      "此仓库已关闭 Dependabot 警报。仓库管理员可在 GitHub 的安全设置中开启，然后刷新。",
    DEPENDENCY_ALERTS_ARCHIVED:
      "此仓库已归档，因此 GitHub 不提供它的 Dependabot 警报。",
    DEPENDENCY_ALERTS_RATE_LIMITED:
      "此账号的 GitHub 请求限额已用完。请稍后刷新。",
    DEPENDENCY_ALERTS_NETWORK:
      "这台电脑未能获得 GitHub 的响应。请检查其网络连接，然后刷新。",
    DEPENDENCY_ALERTS_UNSUPPORTED_REPOSITORY:
      "此项目缺少 origin 远程仓库，或它不在 github.com 上。依赖项警报需要 github.com 仓库；请用 `git remote -v` 检查。",
    DEPENDENCY_ALERTS_SCOPE_CHANGED:
      "仓库、警报或对话已发生变化。草稿已保留。请确认来源和目标后重试。",
    DEPENDENCY_ALERTS_INVALID_RESPONSE:
      "GitHub 返回了不支持或过大的警报响应。请刷新后重试。",
    DEPENDENCY_ALERTS_NO_REPLY:
      "运行此项目的电脑未返回警报。请检查与它的连接，然后刷新。",
    DEPENDENCY_ALERTS_UNAVAILABLE:
      "无法读取警报。请在该电脑上的此项目中运行 `gh api repos/{owner}/{repo}/dependabot/alerts` 查看 GitHub 的回复。",
  },
};

export const dependencyAlertsResources = {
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
    title: "Abhängigkeitswarnungen",
    subtitle:
      "GitHub Dependabot-Warnungen für dieses Repository. Die Auswirkungen des Projekts müssen untersucht werden.",
    refresh: "Benachrichtigungen aktualisieren",
    reading: "Benachrichtigungen werden gelesen…",
    updateHost:
      "Aktualisieren Sie Amble auf diesem Computer, um Abhängigkeitswarnungen zu lesen.",
    connect:
      "Stellen Sie eine Verbindung zu diesem Computer her, um Warnungen zu lesen.",
    initial:
      "Aktualisieren Sie, um Warnungen mit der vorhandenen GitHub CLI-Anmeldung dieses Computers zu lesen.",
    needsFullAccess:
      "Abhängigkeitswarnungen erfordern Vollzugriff auf diesen Computer und dieses Projekt.",
    readAt: "{{repository}} · Lesen Sie {{time}}",
    partial:
      "Zeigt 50 der zuletzt aktualisierten Warnungen. Dies ist eine unvollständige Liste.",
    severityLabel: "Dringlichkeit",
    chooseSeverity: "Wählen Sie den Schweregrad",
    noSeverities: "Keine Schweregrade verfügbar.",
    severity: {
      all: "Alle Schweregrade",
      critical: "Kritisch",
      high: "Hoch",
      medium: "Mittel",
      low: "Niedrig",
      unknown: "Unbekannt",
    },
    noMatch: "Keine Warnungen entsprechen diesem Filter.",
    noOpen:
      "GitHub hat bei dieser Lektüre keine offenen Warnungen gemeldet. Dies ist keine Sicherheitsbewertung.",
    rowLabel: "Warnung {{number}}: {{package}}, {{severity}}",
    previousRead: "Vorherige Lektüre; vor Gebrauch auffrischen.",
    scope: {
      runtime: "Laufzeitabhängigkeit",
      development: "Entwicklungsabhängigkeit",
      unknown: "Abhängigkeit unbekannten Umfangs",
    },
    affected: "Betroffen: {{range}}",
    firstPatched: "Erste gepatchte Version: {{version}}",
    noPatched: "Keine gepatchte Version gemeldet.",
    githubStatus: "GitHub Status: {{state}}",
    prepare: "Reparaturentwurf erstellen",
    draftField: "Reparaturentwurf",
    draftAccessibility: "Entwurf zur Abhängigkeitsreparatur",
    draftHint:
      "Überprüfen und bearbeiten Sie es und fügen Sie es dann zu Ihrer Konversation hinzu. Das Senden bleibt explizit.",
    add: "Zum Gesprächsentwurf hinzufügen",
    clear: "Klarer Reparaturentwurf",
    notice: {
      added: "Zu einem nicht gesendeten Konversationsentwurf hinzugefügt.",
      draftLimit:
        "Behalten oder löschen Sie Ihren aktuellen Reparaturentwurf, bevor Sie weitere Benachrichtigungen auswählen.",
    },
    errors: {
      DEPENDENCY_ALERTS_BUSY:
        "Eine weitere Warnungslesung wird ausgeführt. Versuchen Sie es erneut, wenn der Vorgang abgeschlossen ist.",
      DEPENDENCY_ALERTS_DENIED:
        "Abhängigkeitswarnungen erfordern aktuellen Vollzugriff auf dieses Projekt.",
      DEPENDENCY_ALERTS_CLI_MISSING:
        "GitHub CLI (gh) wurde auf diesem Computer nicht gefunden. Installieren Sie es, führen Sie `gh auth login` aus und aktualisieren Sie es.",
      DEPENDENCY_ALERTS_SIGN_IN_REQUIRED:
        "GitHub CLI auf diesem Computer ist nicht angemeldet oder die Anmeldung ist abgelaufen. Führen Sie dort `gh auth login` aus und aktualisieren Sie dann.",
      DEPENDENCY_ALERTS_SCOPE_MISSING:
        "Der GitHub CLI-Anmeldung auf diesem Computer fehlt die Berechtigung zum Lesen von Warnungen. Führen Sie dort `gh auth refresh -h github.com -s security_events` aus und aktualisieren Sie dann.",
      DEPENDENCY_ALERTS_ACCESS_UNAVAILABLE:
        "Das auf diesem Computer angemeldete Konto GitHub kann die Warnungen dieses Repositorys nicht lesen. Überprüfen Sie das Konto mit `gh auth status`. Es benötigt Schreibzugriff auf das Repository oder die Rolle des Sicherheitsmanagers; Ein feinkörniges Token benötigt außerdem „Dependabot-Warnungen: Lesen“.",
      DEPENDENCY_ALERTS_DISABLED:
        "Dependabot-Warnungen sind für dieses Repository deaktiviert. Ein Repository-Administrator kann sie in den Sicherheitseinstellungen des Repositorys unter GitHub aktivieren und dann aktualisieren.",
      DEPENDENCY_ALERTS_ARCHIVED:
        "Dieses Repository ist archiviert, daher stellt GitHub keine Dependabot-Warnungen dafür bereit.",
      DEPENDENCY_ALERTS_RATE_LIMITED:
        "Das Anfragelimit von GitHub für dieses Konto ist aufgebraucht. Warten Sie eine Weile und aktualisieren Sie dann.",
      DEPENDENCY_ALERTS_NETWORK:
        "Dieser Computer konnte keine Antwort von GitHub erhalten. Überprüfen Sie die Internetverbindung und aktualisieren Sie sie.",
      DEPENDENCY_ALERTS_UNSUPPORTED_REPOSITORY:
        "Die Original-Remote dieses Projekts fehlt oder ist nicht auf github.com. Abhängigkeitswarnungen benötigen ein github.com-Repository; Überprüfen Sie mit `git remote -v`.",
      DEPENDENCY_ALERTS_SCOPE_CHANGED:
        "Das Repository, die Warnung oder die Konversation hat sich geändert. Ihr Entwurf bleibt erhalten. Überprüfen Sie die Quelle und das Ziel, bevor Sie es erneut versuchen.",
      DEPENDENCY_ALERTS_INVALID_RESPONSE:
        "GitHub hat eine nicht unterstützte oder übergroße Alarmantwort zurückgegeben. Aktualisieren Sie, um es erneut zu versuchen.",
      DEPENDENCY_ALERTS_NO_REPLY:
        "Der Computer, auf dem dieses Projekt ausgeführt wird, hat keine Warnungen zurückgegeben. Überprüfen Sie die Verbindung dazu und aktualisieren Sie sie anschließend.",
      DEPENDENCY_ALERTS_UNAVAILABLE:
        "Warnungen konnten nicht gelesen werden. Führen Sie in diesem Projekt auf diesem Computer `gh api repos/{owner}/{repo}/dependabot/alerts` aus, um die Antwort von GitHub anzuzeigen.",
    },
  },
  id: {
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
  it: {
    title: "Avvisi di dipendenza",
    subtitle:
      "GitHub Avvisi Dependabot per questo repository. L’impatto del progetto richiede un’indagine.",
    refresh: "Aggiorna avvisi",
    reading: "Lettura degli avvisi...",
    updateHost:
      "Aggiorna Amble su questo computer per leggere gli avvisi sulle dipendenze.",
    connect: "Connettiti a questo computer per leggere gli avvisi.",
    initial:
      "Aggiorna per leggere gli avvisi utilizzando l'accesso GitHub CLI esistente di questo computer.",
    needsFullAccess:
      "Gli avvisi di dipendenza richiedono l'accesso completo a questo computer e progetto.",
    readAt: "{{repository}} · Leggi {{time}}",
    partial:
      "Mostra 50 degli avvisi aggiornati più recentemente. Questo è un elenco parziale.",
    severityLabel: "Gravità",
    chooseSeverity: "Scegli la gravità",
    noSeverities: "Nessuna gravità disponibile.",
    severity: {
      all: "Tutte le gravità",
      critical: "Critica",
      high: "Alta",
      medium: "Media",
      low: "Bassa",
      unknown: "Sconosciuto",
    },
    noMatch: "Nessun avviso corrisponde a questo filtro.",
    noOpen:
      "GitHub non ha segnalato alcun avviso aperto a questa lettura. Questa non è una valutazione della sicurezza.",
    rowLabel: "Avviso {{number}}: {{package}}, {{severity}}",
    previousRead: "Lettura precedente; rinfrescare prima dell'uso.",
    scope: {
      runtime: "dipendenza dal tempo di esecuzione",
      development: "dipendenza dallo sviluppo",
      unknown: "dipendenza di ambito sconosciuto",
    },
    affected: "Interessati: {{range}}",
    firstPatched: "Prima versione con patch: {{version}}",
    noPatched: "Nessuna versione patchata segnalata.",
    githubStatus: "GitHub stato: {{state}}",
    prepare: "Preparare il progetto di riparazione",
    draftField: "Bozza di riparazione",
    draftAccessibility: "Bozza di riparazione delle dipendenze",
    draftHint:
      "Rivedi e modifica, quindi aggiungi alla conversazione. L'invio rimane esplicito.",
    add: "Aggiungi alla bozza della conversazione",
    clear: "Cancella progetto di riparazione",
    notice: {
      added: "Aggiunto a una bozza di conversazione non inviata.",
      draftLimit:
        "Conserva o cancella la bozza di riparazione corrente prima di selezionare altri avvisi.",
    },
    errors: {
      DEPENDENCY_ALERTS_BUSY:
        "È in corso un'altra lettura dell'avviso. Riprovare al termine.",
      DEPENDENCY_ALERTS_DENIED:
        "Gli avvisi di dipendenza richiedono l'accesso completo corrente a questo progetto.",
      DEPENDENCY_ALERTS_CLI_MISSING:
        "GitHub CLI (gh) non è stato trovato su questo computer. Installalo, esegui `gh auth login`, quindi aggiorna.",
      DEPENDENCY_ALERTS_SIGN_IN_REQUIRED:
        "GitHub CLI su questo computer non ha effettuato l'accesso oppure il suo accesso è scaduto. Esegui `gh auth login` lì, quindi aggiorna.",
      DEPENDENCY_ALERTS_SCOPE_MISSING:
        "L'accesso GitHub CLI su questo computer non dispone dell'autorizzazione per leggere gli avvisi. Esegui `gh auth refresh -h github.com -s security_events` lì, quindi aggiorna.",
      DEPENDENCY_ALERTS_ACCESS_UNAVAILABLE:
        "L'account GitHub registrato su questo computer non può leggere gli avvisi di questo repository. Controlla l'account con `gh auth status`. È necessario l'accesso in scrittura al repository o il ruolo di responsabile della sicurezza; un token a grana fine necessita anche di “Avvisi Dependabot: Leggi”.",
      DEPENDENCY_ALERTS_DISABLED:
        "Gli avvisi Dependabot sono disattivati ​​per questo repository. Un amministratore del repository può attivarli nelle impostazioni di sicurezza del repository su GitHub, quindi aggiornare.",
      DEPENDENCY_ALERTS_ARCHIVED:
        "Questo repository è archiviato, quindi GitHub non fornisce avvisi Dependabot al riguardo.",
      DEPENDENCY_ALERTS_RATE_LIMITED:
        "Il limite di richieste di GitHub per questo account è esaurito. Aspetta un po', poi aggiorna.",
      DEPENDENCY_ALERTS_NETWORK:
        "Questo computer non è riuscito a ottenere una risposta da GitHub. Controlla la sua connessione Internet, quindi aggiorna.",
      DEPENDENCY_ALERTS_UNSUPPORTED_REPOSITORY:
        "Il telecomando di origine di questo progetto manca o non è su github.com. Gli avvisi di dipendenza richiedono un repository github.com; verificare con `git remote -v`.",
      DEPENDENCY_ALERTS_SCOPE_CHANGED:
        "Il repository, l'avviso o la conversazione sono cambiati. La tua bozza viene mantenuta. Controlla l'origine e la destinazione prima di riprovare.",
      DEPENDENCY_ALERTS_INVALID_RESPONSE:
        "GitHub ha restituito una risposta di avviso non supportata o di dimensioni eccessive. Aggiorna per riprovare.",
      DEPENDENCY_ALERTS_NO_REPLY:
        "Il computer che esegue questo progetto non ha restituito avvisi. Controlla la connessione ad esso, quindi aggiorna.",
      DEPENDENCY_ALERTS_UNAVAILABLE:
        "Impossibile leggere gli avvisi. In questo progetto su quel computer, esegui `gh api repos/{owner}/{repo}/dependabot/alerts` per vedere la risposta di GitHub.",
    },
  },
  pl: {
    title: "Alerty zależności",
    subtitle:
      "GitHub Alerty zależnego robota dla tego repozytorium. Wpływ projektu wymaga zbadania.",
    refresh: "Odśwież alerty",
    reading: "Czytanie alertów…",
    updateHost:
      "Zaktualizuj Amble na tym komputerze, aby czytać alerty zależności.",
    connect: "Połącz się z tym komputerem, aby przeczytać alerty.",
    initial:
      "Odśwież, aby przeczytać alerty przy użyciu istniejącego logowania GitHub CLI tego komputera.",
    needsFullAccess:
      "Alerty zależności wymagają pełnego dostępu do tego komputera i projektu.",
    readAt: "{{repository}} · Przeczytaj {{time}}",
    partial:
      "Wyświetlanie 50 ostatnio zaktualizowanych alertów. To jest częściowa lista.",
    severityLabel: "Poziom",
    chooseSeverity: "Wybierz intensywność",
    noSeverities: "Brak dostępnych poziomów ważności.",
    severity: {
      all: "Wszystkie dotkliwości",
      critical: "Krytyczny",
      high: "Wysoki",
      medium: "Średni",
      low: "Niski",
      unknown: "Nieznane",
    },
    noMatch: "Żadne alerty nie pasują do tego filtra.",
    noOpen:
      "GitHub nie zgłosiło żadnych otwartych alertów w tym odczycie. To nie jest ocena bezpieczeństwa.",
    rowLabel: "Alarm {{number}}: {{package}}, {{severity}}",
    previousRead: "Poprzednie przeczytanie; odświeżyć przed użyciem.",
    scope: {
      runtime: "zależność od czasu wykonania",
      development: "zależność rozwojowa",
      unknown: "zależność o nieznanym zakresie",
    },
    affected: "Dotknięte: {{range}}",
    firstPatched: "Pierwsza poprawiona wersja: {{version}}",
    noPatched: "Nie zgłoszono żadnej poprawionej wersji.",
    githubStatus: "GitHub stan: {{state}}",
    prepare: "Przygotuj projekt naprawy",
    draftField: "Napraw projekt",
    draftAccessibility: "Wersja robocza naprawy zależności",
    draftHint:
      "Przejrzyj i edytuj, a następnie dodaj do rozmowy. Wysyłanie pozostaje wyraźne.",
    add: "Dodaj do wersji roboczej konwersacji",
    clear: "Wyczyść projekt naprawy",
    notice: {
      added: "Dodano do niewysłanej wersji roboczej konwersacji.",
      draftLimit:
        "Zachowaj lub wyczyść bieżącą wersję roboczą naprawy, zanim wybierzesz więcej alertów.",
    },
    errors: {
      DEPENDENCY_ALERTS_BUSY:
        "Trwa odczytywanie innego alertu. Spróbuj ponownie po zakończeniu.",
      DEPENDENCY_ALERTS_DENIED:
        "Alerty zależności wymagają bieżącego pełnego dostępu do tego projektu.",
      DEPENDENCY_ALERTS_CLI_MISSING:
        "GitHub CLI (gh) nie został znaleziony na tym komputerze. Zainstaluj, uruchom `gh auth login`, a następnie odśwież.",
      DEPENDENCY_ALERTS_SIGN_IN_REQUIRED:
        "GitHub CLI na tym komputerze nie jest zalogowany lub jego logowanie wygasło. Uruchom tam `gh auth login`, a następnie odśwież.",
      DEPENDENCY_ALERTS_SCOPE_MISSING:
        "Osoba zalogowana GitHub CLI na tym komputerze nie ma uprawnień do odczytu alertów. Uruchom tam `gh auth refresh -h github.com -s security_events`, a następnie odśwież.",
      DEPENDENCY_ALERTS_ACCESS_UNAVAILABLE:
        "Konto GitHub zalogowane na tym komputerze nie może odczytać alertów tego repozytorium. Sprawdź konto za pomocą `gh auth status`. Wymaga dostępu do zapisu w repozytorium lub roli menedżera bezpieczeństwa; drobnoziarnisty token wymaga również „Alerty Dependabot: Przeczytaj”.",
      DEPENDENCY_ALERTS_DISABLED:
        "Alerty programu Depabot są wyłączone dla tego repozytorium. Administrator repozytorium może je włączyć w ustawieniach zabezpieczeń repozytorium na GitHub, a następnie odświeżyć.",
      DEPENDENCY_ALERTS_ARCHIVED:
        "To repozytorium jest zarchiwizowane, więc GitHub nie udostępnia dla niego alertów Zależnego Robota.",
      DEPENDENCY_ALERTS_RATE_LIMITED:
        "Limit żądań GitHub dla tego konta został wyczerpany. Poczekaj chwilę, a następnie odśwież.",
      DEPENDENCY_ALERTS_NETWORK:
        "Ten komputer nie mógł uzyskać odpowiedzi od GitHub. Sprawdź połączenie internetowe, a następnie odśwież.",
      DEPENDENCY_ALERTS_UNSUPPORTED_REPOSITORY:
        "Brakuje pilota Origin tego projektu lub nie ma go na github.com. Alerty zależności wymagają repozytorium github.com; sprawdź za pomocą `git remote -v`.",
      DEPENDENCY_ALERTS_SCOPE_CHANGED:
        "Repozytorium, alert lub rozmowa uległy zmianie. Wersja robocza zostanie zachowana. Przed ponowną próbą sprawdź źródło i miejsce docelowe.",
      DEPENDENCY_ALERTS_INVALID_RESPONSE:
        "GitHub zwróciło nieobsługiwaną lub zbyt dużą odpowiedź na alert. Odśwież, aby spróbować ponownie.",
      DEPENDENCY_ALERTS_NO_REPLY:
        "Komputer, na którym działa ten projekt, nie zwrócił alertów. Sprawdź połączenie z nim, a następnie odśwież.",
      DEPENDENCY_ALERTS_UNAVAILABLE:
        "Nie udało się odczytać alertów. W tym projekcie na tym komputerze uruchom `gh api repos/{owner}/{repo}/dependabot/alerts`, aby zobaczyć odpowiedź GitHub.",
    },
  },
  tr: {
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
  "zh-TW": {
    title: "依賴性警報",
    subtitle: "GitHub Dependabot 對此儲存庫發出警報。項目影響需要調查。",
    refresh: "刷新提醒",
    reading: "閱讀警報...",
    updateHost: "更新此計算機上的 Amble 以讀取相依性警報。",
    connect: "連接到此電腦以讀取警報。",
    initial: "刷新以使用該計算機現有的 GitHub CLI 登入來讀取警報。",
    needsFullAccess: "相依性警報需要對此電腦和項目的完全存取權。",
    readAt: "{{repository}}·讀{{time}}",
    partial: "顯示 50 個最近更新的警報。這是部分列表。",
    severityLabel: "嚴重程度",
    chooseSeverity: "選擇嚴重程度",
    noSeverities: "沒有可用的嚴重性。",
    severity: {
      all: "所有嚴重程度",
      critical: "危急",
      high: "高",
      medium: "中",
      low: "低",
      unknown: "未知",
    },
    noMatch: "沒有警報與此過濾器相符。",
    noOpen: "GitHub 報告本次讀取時沒有開啟的警報。這不是安全評估。",
    rowLabel: "警報 {{number}}：{{package}}，{{severity}}",
    previousRead: "以前讀過；使用前刷新。",
    scope: {
      runtime: "運行時依賴",
      development: "發展依賴性",
      unknown: "未知範圍的依賴",
    },
    affected: "受影響：{{range}}",
    firstPatched: "第一個修補版本：{{version}}",
    noPatched: "沒有報告修補版本。",
    githubStatus: "GitHub狀態：{{state}}",
    prepare: "準備維修草稿",
    draftField: "修稿",
    draftAccessibility: "依賴修復草案",
    draftHint: "查看和編輯，然後新增到您的對話中。發送仍然是明確的。",
    add: "新增到對話草稿",
    clear: "清除維修草稿",
    notice: {
      added: "新增到未傳送的對話草稿中。",
      draftLimit: "在選擇更多警報之前，保留或清除目前的修復草稿。",
    },
    errors: {
      DEPENDENCY_ALERTS_BUSY: "另一個警報讀取正在運作。完成後重試。",
      DEPENDENCY_ALERTS_DENIED: "依賴項警報需要目前對該項目的完全存取權。",
      DEPENDENCY_ALERTS_CLI_MISSING:
        "在此計算機上找不到 GitHub CLI (gh)。安裝它，運行`gh auth login`，然後刷新。",
      DEPENDENCY_ALERTS_SIGN_IN_REQUIRED:
        "此計算機上的 GitHub CLI 未登錄，或其登入已過期。在那裡運行 `gh auth login`，然後刷新。",
      DEPENDENCY_ALERTS_SCOPE_MISSING:
        "此計算機上的 GitHub CLI 登入缺少讀取警報的權限。在那裡運行 `gh auth refresh -h github.com -s security_events`，然後刷新。",
      DEPENDENCY_ALERTS_ACCESS_UNAVAILABLE:
        "在此電腦上登入的 GitHub 帳戶無法讀取此儲存庫的警報。使用`gh auth status`檢查帳戶。它需要對儲存庫或安全管理員角色的寫入存取權限；細粒度的令牌還需要「Dependabot警報：讀取」。",
      DEPENDENCY_ALERTS_DISABLED:
        "此儲存庫的 Dependabot 警報已關閉。儲存庫管理員可以在 GitHub 上的儲存庫安全性設定中開啟它們，然後刷新。",
      DEPENDENCY_ALERTS_ARCHIVED:
        "此儲存庫已存檔，因此 GitHub 不為其提供 Dependabot 警報。",
      DEPENDENCY_ALERTS_RATE_LIMITED:
        "GitHub對此帳戶的請求限制已用完。稍等片刻，然後刷新。",
      DEPENDENCY_ALERTS_NETWORK:
        "這台計算機無法從 GitHub 獲得答案。檢查其互聯網連接，然後刷新。",
      DEPENDENCY_ALERTS_UNSUPPORTED_REPOSITORY:
        "該專案的原始遠端遺失或不在 github.com 上。依賴警報需要 github.com 儲存庫；檢查`git remote -v`。",
      DEPENDENCY_ALERTS_SCOPE_CHANGED:
        "儲存庫、警報或對話已變更。您的草稿將會保留。在重試之前請檢查來源和目標。",
      DEPENDENCY_ALERTS_INVALID_RESPONSE:
        "GitHub 回傳了不受支援或過大的警報響應。刷新再試一次。",
      DEPENDENCY_ALERTS_NO_REPLY:
        "運行該項目的計算機沒有返回警報。檢查與其的連接，然後刷新。",
      DEPENDENCY_ALERTS_UNAVAILABLE:
        "無法讀取警報。在此計算機上的此項目中，執行 `gh api repos/{owner}/{repo}/dependabot/alerts` 以查看 GitHub 的答案。",
    },
  },
};
