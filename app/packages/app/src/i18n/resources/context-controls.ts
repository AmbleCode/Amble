import type { SupportedLocale } from "../locales";

const en = {
  compact: "Compact now",
  readOnly: "Write access to this workspace is required.",
  offline: "Connect to this computer to use context actions.",
  inactive: "Open an active conversation in a workspace.",
  busy: "Wait for the current turn and permission decisions to finish.",
  compactUnavailable: "This session has not reported a native compact command.",
  failed: "Compaction failed. Your history and draft are retained. (CONTEXT_CONTROL_FAILED)",
  restoreStopped:
    "Restoration stopped. The versions below are from the earlier review; current files may have changed. Keep both versions, inspect current files and go Back for a new review. (REWIND_REVIEW_REQUIRED)",
  coverage: "What is protected?",
  messageCoverage:
    "Message Undo: observed foreground Claude Write/Edit changes to existing tracked source only. Pre-existing manual changes in other tracked files stay excluded and must remain unchanged.",
  notCovered:
    "Other providers, shell commands, helpers, untracked/new/deleted/linked/excluded files, external actions and history without observed evidence are not covered by protected message Undo.",
  editorCoverage:
    "File checkpoints: eligible editor saves, manual milestones and pre-restore contents, with any provider. Open File checkpoints in the source pane to inspect versions.",
  protection:
    "Newer manual work blocks restoration. Keep both versions and compare them before choosing an edit; no forced overwrite.",
  limits:
    "Host-local and project-bound. Message evidence: current session, 32 anchors, 64 edits/files, 128 KiB/file, 256 KiB preview; one-use review expires in 2 minutes. Editor history: 20 snapshots or 4 MiB/file.",
};
type Copy = { [Key in keyof typeof en]: string };

/** Same keys in every shipped locale; these strings describe capabilities, not saved status. */
export const contextControlsResources: Record<SupportedLocale, Copy> = {
  en,
  es: {
    compact: "Compactar ahora",
    readOnly: "Se necesita acceso de escritura a este espacio de trabajo.",
    offline: "Conéctate a este equipo para usar las acciones de contexto.",
    inactive: "Abre una conversación activa en un espacio de trabajo.",
    busy: "Espera a que terminen el turno actual y las decisiones de permisos.",
    compactUnavailable: "Esta sesión no ha informado de un comando nativo para compactar.",
    failed:
      "La compactación falló. Se conservan el historial y el borrador. (CONTEXT_CONTROL_FAILED)",
    restoreStopped:
      "Se detuvo la restauración. Las versiones de abajo son de la revisión anterior; los archivos actuales pueden haber cambiado. Conserva ambas versiones, inspecciona los archivos y vuelve Atrás para una nueva revisión. (REWIND_REVIEW_REQUIRED)",
    coverage: "¿Qué está protegido?",
    messageCoverage:
      "Deshacer mensaje: solo cambios Claude Write/Edit observados en primer plano sobre código existente rastreado. Los cambios manuales previos en otros archivos rastreados quedan excluidos y deben permanecer intactos.",
    notCovered:
      "No cubre otros proveedores, comandos de shell, asistentes, archivos sin rastrear, nuevos, eliminados, enlazados o excluidos, acciones externas ni historial sin evidencia observada.",
    editorCoverage:
      "Puntos de control de archivos: guardados válidos del editor, hitos manuales y contenido anterior a restaurar, con cualquier proveedor. Inspecciona las versiones en el panel de código.",
    protection:
      "El trabajo manual más reciente bloquea la restauración. Conserva ambas versiones y compáralas antes de editar; no hay sobrescritura forzada.",
    limits:
      "Locales al anfitrión y al proyecto. Evidencia de mensajes: sesión actual, 32 anclas, 64 ediciones/archivos, 128 KiB/archivo, vista previa de 256 KiB; revisión de un uso válida 2 minutos. Editor: 20 instantáneas o 4 MiB/archivo.",
  },
  fr: {
    compact: "Compacter maintenant",
    readOnly: "L’accès en écriture à cet espace de travail est requis.",
    offline: "Connectez-vous à cet ordinateur pour agir sur le contexte.",
    inactive: "Ouvrez une conversation active dans un espace de travail.",
    busy: "Attendez la fin du tour et des décisions d’autorisation.",
    compactUnavailable: "Cette session n’a pas signalé de commande native de compaction.",
    failed:
      "La compaction a échoué. L’historique et le brouillon sont conservés. (CONTEXT_CONTROL_FAILED)",
    restoreStopped:
      "Restauration arrêtée. Les versions ci-dessous viennent de la vérification précédente ; les fichiers actuels ont peut-être changé. Gardez les deux versions, inspectez les fichiers puis revenez pour une nouvelle vérification. (REWIND_REVIEW_REQUIRED)",
    coverage: "Qu’est-ce qui est protégé ?",
    messageCoverage:
      "Annulation de message : modifications Claude Write/Edit observées au premier plan sur des sources existantes suivies uniquement. Les modifications manuelles préexistantes d’autres fichiers suivis sont exclues et doivent rester inchangées.",
    notCovered:
      "Autres fournisseurs, commandes shell, assistants, fichiers non suivis, nouveaux, supprimés, liés ou exclus, actions externes et historique sans preuve observée ne sont pas couverts.",
    editorCoverage:
      "Points de contrôle : enregistrements admissibles de l’éditeur, jalons manuels et contenu avant restauration, avec tout fournisseur. Inspectez les versions dans le panneau source.",
    protection:
      "Un travail manuel plus récent bloque la restauration. Gardez les deux versions et comparez-les avant de modifier ; aucun écrasement forcé.",
    limits:
      "Liés à l’hôte et au projet. Messages : session actuelle, 32 repères, 64 modifications/fichiers, 128 KiB/fichier, aperçu de 256 KiB ; vérification à usage unique valable 2 minutes. Éditeur : 20 instantanés ou 4 MiB/fichier.",
  },
  ja: {
    compact: "今すぐ圧縮",
    readOnly: "このワークスペースへの書き込み権限が必要です。",
    offline: "コンテキスト操作にはこのコンピューターへの接続が必要です。",
    inactive: "ワークスペース内の有効な会話を開いてください。",
    busy: "現在のターンと権限の判断が終わるまでお待ちください。",
    compactUnavailable: "このセッションはネイティブの圧縮コマンドを報告していません。",
    failed: "圧縮に失敗しました。履歴と下書きは保持されています。(CONTEXT_CONTROL_FAILED)",
    restoreStopped:
      "復元を停止しました。下の版は以前の確認時のものです。現在のファイルは変わっている可能性があります。両方を保持し、現在のファイルを調べてから戻って再確認してください。(REWIND_REVIEW_REQUIRED)",
    coverage: "何が保護されますか？",
    messageCoverage:
      "メッセージの取り消し：既存の追跡対象ソースに対する、観測済みの前面 Claude Write/Edit のみ。他の追跡対象ファイルにある既存の手動変更は除外され、変更せずに保持する必要があります。",
    notCovered:
      "他のプロバイダー、シェル、補助エージェント、未追跡・新規・削除・リンク・除外ファイル、外部操作、観測証拠のない履歴は対象外です。",
    editorCoverage:
      "ファイルのチェックポイント：すべてのプロバイダーで、対象のエディター保存、手動の節目、復元直前の内容を保護します。ソースパネルで各版を確認できます。",
    protection:
      "新しい手動作業がある場合は復元を停止します。両方の版を保持し、比較してから編集してください。強制上書きはしません。",
    limits:
      "ホスト内・プロジェクト単位。メッセージの証拠：現在のセッション、32 アンカー、64 編集/ファイル、128 KiB/ファイル、256 KiB プレビュー。使い切り確認は 2 分で失効。エディター履歴：20 件または 4 MiB/ファイル。",
  },
  ko: {
    compact: "지금 압축",
    readOnly: "이 작업 공간에 쓰기 권한이 필요합니다.",
    offline: "컨텍스트 작업을 사용하려면 이 컴퓨터에 연결하세요.",
    inactive: "작업 공간에서 활성 대화를 여세요.",
    busy: "현재 턴과 권한 결정이 끝날 때까지 기다리세요.",
    compactUnavailable: "이 세션에서 기본 압축 명령을 보고하지 않았습니다.",
    failed: "압축에 실패했습니다. 기록과 초안은 유지됩니다. (CONTEXT_CONTROL_FAILED)",
    restoreStopped:
      "복원이 중단되었습니다. 아래 버전은 이전 검토 당시의 것이며 현재 파일은 변경되었을 수 있습니다. 두 버전을 유지하고 현재 파일을 확인한 뒤 뒤로 가서 다시 검토하세요. (REWIND_REVIEW_REQUIRED)",
    coverage: "무엇이 보호되나요?",
    messageCoverage:
      "메시지 실행 취소: 기존 추적 소스에 관측된 전경 Claude Write/Edit 변경만 포함합니다. 다른 추적 파일의 기존 수동 변경은 제외되며 그대로 유지되어야 합니다.",
    notCovered:
      "다른 제공자, 셸 명령, 도우미, 미추적·신규·삭제·연결·제외 파일, 외부 작업, 관측 근거 없는 기록은 보호되지 않습니다.",
    editorCoverage:
      "파일 체크포인트: 모든 제공자에서 적격 편집기 저장, 수동 이정표, 복원 직전 내용을 보관합니다. 소스 패널에서 버전을 살펴보세요.",
    protection:
      "새 수동 작업은 복원을 차단합니다. 두 버전을 유지하고 비교한 뒤 편집하세요. 강제 덮어쓰기는 없습니다.",
    limits:
      "호스트 로컬, 프로젝트별 보관. 메시지: 현재 세션, 앵커 32개, 편집/파일 64개, 파일당 128 KiB, 미리보기 256 KiB. 일회용 검토는 2분 후 만료됩니다. 편집기: 파일당 스냅샷 20개 또는 4 MiB.",
  },
  "pt-BR": {
    compact: "Compactar agora",
    readOnly: "É necessário acesso de escrita a este espaço de trabalho.",
    offline: "Conecte-se a este computador para usar ações de contexto.",
    inactive: "Abra uma conversa ativa em um espaço de trabalho.",
    busy: "Espere o turno atual e as decisões de permissão terminarem.",
    compactUnavailable: "Esta sessão não informou um comando nativo de compactação.",
    failed:
      "A compactação falhou. O histórico e o rascunho foram preservados. (CONTEXT_CONTROL_FAILED)",
    restoreStopped:
      "Restauração interrompida. As versões abaixo são da revisão anterior; os arquivos atuais podem ter mudado. Preserve ambas, inspecione os arquivos e volte para uma nova revisão. (REWIND_REVIEW_REQUIRED)",
    coverage: "O que está protegido?",
    messageCoverage:
      "Desfazer mensagem: apenas mudanças Claude Write/Edit observadas em primeiro plano em fontes existentes rastreadas. Mudanças manuais prévias em outros arquivos rastreados ficam excluídas e devem permanecer intactas.",
    notCovered:
      "Não cobre outros provedores, comandos shell, auxiliares, arquivos não rastreados, novos, excluídos, vinculados ou inelegíveis, ações externas e histórico sem evidência observada.",
    editorCoverage:
      "Pontos de controle: salvamentos elegíveis no editor, marcos manuais e conteúdo anterior à restauração, com qualquer provedor. Inspecione versões no painel de código.",
    protection:
      "Trabalho manual mais recente bloqueia a restauração. Preserve ambas as versões e compare antes de editar; não há sobrescrita forçada.",
    limits:
      "Locais ao host e ao projeto. Mensagens: sessão atual, 32 âncoras, 64 edições/arquivos, 128 KiB/arquivo, prévia de 256 KiB; revisão única válida por 2 minutos. Editor: 20 instantâneos ou 4 MiB/arquivo.",
  },
  ru: {
    compact: "Сжать сейчас",
    readOnly: "Нужно право записи в рабочую область.",
    offline: "Подключитесь к этому компьютеру для действий с контекстом.",
    inactive: "Откройте активную беседу в рабочей области.",
    busy: "Дождитесь завершения текущего хода и решений о разрешениях.",
    compactUnavailable: "Сеанс не сообщил о собственной команде сжатия.",
    failed: "Сжатие не удалось. История и черновик сохранены. (CONTEXT_CONTROL_FAILED)",
    restoreStopped:
      "Восстановление остановлено. Ниже версии из прежней проверки; текущие файлы могли измениться. Сохраните обе версии, изучите текущие файлы и вернитесь для новой проверки. (REWIND_REVIEW_REQUIRED)",
    coverage: "Что защищено?",
    messageCoverage:
      "Отмена сообщения: только наблюдаемые изменения Claude Write/Edit на переднем плане в существующих отслеживаемых исходниках. Прежние ручные правки других отслеживаемых файлов исключены и должны оставаться неизменными.",
    notCovered:
      "Другие провайдеры, shell-команды, помощники, неотслеживаемые, новые, удалённые, связанные и исключённые файлы, внешние действия и история без наблюдаемых данных не защищены.",
    editorCoverage:
      "Контрольные точки файлов: допустимые сохранения редактора, ручные этапы и содержимое перед восстановлением для любого провайдера. Просматривайте версии на панели исходников.",
    protection:
      "Более новые ручные правки блокируют восстановление. Сохраните обе версии и сравните перед редактированием; принудительной перезаписи нет.",
    limits:
      "Локально на хосте, в пределах проекта. Сообщения: текущий сеанс, 32 якоря, 64 правки/файла, 128 KiB/файл, предпросмотр 256 KiB; одноразовая проверка действует 2 минуты. Редактор: 20 снимков или 4 MiB/файл.",
  },
  uk: {
    compact: "Стиснути зараз",
    readOnly: "Потрібне право запису до цього робочого простору.",
    offline: "Під’єднайтеся до цього комп’ютера для дій із контекстом.",
    inactive: "Відкрийте активну розмову в робочому просторі.",
    busy: "Дочекайтеся завершення поточного ходу й рішень щодо дозволів.",
    compactUnavailable: "Сеанс не повідомив про власну команду стиснення.",
    failed: "Стиснення не вдалося. Історію й чернетку збережено. (CONTEXT_CONTROL_FAILED)",
    restoreStopped:
      "Відновлення зупинено. Нижче версії з попередньої перевірки; поточні файли могли змінитися. Збережіть обидві версії, огляньте поточні файли й поверніться для нової перевірки. (REWIND_REVIEW_REQUIRED)",
    coverage: "Що захищено?",
    messageCoverage:
      "Скасування повідомлення: лише спостережені зміни Claude Write/Edit на передньому плані в наявних відстежуваних джерелах. Попередні ручні зміни інших відстежуваних файлів виключені й мають лишатися незмінними.",
    notCovered:
      "Інші провайдери, shell-команди, помічники, невідстежувані, нові, видалені, пов’язані й виключені файли, зовнішні дії та історія без спостережених даних не захищені.",
    editorCoverage:
      "Контрольні точки файлів: допустимі збереження редактора, ручні етапи й вміст перед відновленням для будь-якого провайдера. Переглядайте версії на панелі джерел.",
    protection:
      "Новіші ручні зміни блокують відновлення. Збережіть обидві версії й порівняйте перед редагуванням; примусового перезапису немає.",
    limits:
      "Локально на хості, у межах проєкту. Повідомлення: поточний сеанс, 32 якорі, 64 зміни/файли, 128 KiB/файл, перегляд 256 KiB; одноразова перевірка діє 2 хвилини. Редактор: 20 знімків або 4 MiB/файл.",
  },
  "zh-CN": {
    compact: "立即压缩",
    readOnly: "需要此工作区的写入权限。",
    offline: "连接此电脑后才能使用上下文操作。",
    inactive: "请在工作区中打开活跃的对话。",
    busy: "请等待当前轮次和权限决策完成。",
    compactUnavailable: "此会话尚未报告原生压缩命令。",
    failed: "压缩失败。历史和草稿已保留。(CONTEXT_CONTROL_FAILED)",
    restoreStopped:
      "恢复已停止。以下版本来自之前的审查，当前文件可能已更改。请保留两个版本、检查当前文件，然后返回重新审查。(REWIND_REVIEW_REQUIRED)",
    coverage: "哪些内容受保护？",
    messageCoverage:
      "消息撤销：仅覆盖已观察到的前台 Claude Write/Edit 对现有受跟踪源文件的修改。其他受跟踪文件中原有的手动修改将被排除，并须保持不变。",
    notCovered:
      "不覆盖其他提供商、Shell 命令、辅助代理、未跟踪/新增/删除/链接/排除文件、外部操作及没有观察证据的历史。",
    editorCoverage:
      "文件检查点：适用于任何提供商，涵盖符合条件的编辑器保存、手动里程碑和恢复前内容。可在源码面板检查各版本。",
    protection: "较新的手动工作将阻止恢复。请保留并比较两个版本后再编辑；不提供强制覆盖。",
    limits:
      "仅限本地主机和项目。消息证据：当前会话、32 个锚点、64 次编辑/文件、每文件 128 KiB、预览 256 KiB；一次性审查在 2 分钟后失效。编辑器历史：每文件 20 个快照或 4 MiB。",
  },
  ar: {
    compact: "ضغط الآن",
    readOnly: "يلزم الوصول للكتابة في مساحة العمل هذه.",
    offline: "اتصل بهذا الكمبيوتر لاستخدام إجراءات السياق.",
    inactive: "افتح محادثة نشطة في مساحة عمل.",
    busy: "انتظر انتهاء الدور الحالي وقرارات الأذونات.",
    compactUnavailable: "لم تبلغ هذه الجلسة عن أمر ضغط أصلي.",
    failed: "فشل الضغط. تم الاحتفاظ بالسجل والمسودة. (CONTEXT_CONTROL_FAILED)",
    restoreStopped:
      "توقفت الاستعادة. النسخ أدناه من المراجعة السابقة وقد تكون الملفات الحالية قد تغيرت. احتفظ بالنسختين وافحص الملفات الحالية ثم ارجع لإجراء مراجعة جديدة. (REWIND_REVIEW_REQUIRED)",
    coverage: "ما الذي تتم حمايته؟",
    messageCoverage:
      "التراجع عن الرسالة: تغييرات Claude Write/Edit المرصودة في المقدمة للمصادر الموجودة والمتتبعة فقط. تُستثنى التغييرات اليدوية السابقة في الملفات المتتبعة الأخرى ويجب أن تبقى دون تغيير.",
    notCovered:
      "لا تشمل الحماية المزوّدين الآخرين وأوامر الصدفة والمساعدين والملفات غير المتتبعة أو الجديدة أو المحذوفة أو المرتبطة أو المستثناة والإجراءات الخارجية والسجل دون دليل مرصود.",
    editorCoverage:
      "نقاط تحقق الملفات: عمليات الحفظ المؤهلة في المحرر والمعالم اليدوية والمحتوى قبل الاستعادة مع أي مزوّد. افحص النسخ في لوحة المصدر.",
    protection:
      "يمنع العمل اليدوي الأحدث الاستعادة. احتفظ بالنسختين وقارنهما قبل اختيار تعديل؛ لا استبدال قسري.",
    limits:
      "محلية للمضيف ومرتبطة بالمشروع. أدلة الرسائل: الجلسة الحالية، 32 مرساة، 64 تعديلًا/ملفًا، 128 KiB للملف، معاينة 256 KiB؛ مراجعة لمرة واحدة تنتهي بعد دقيقتين. المحرر: 20 لقطة أو 4 MiB للملف.",
  },
};
