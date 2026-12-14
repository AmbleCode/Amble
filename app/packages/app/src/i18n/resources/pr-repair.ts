export const prRepairEnglish = {
  deliveryRejected:
    "Assignment rejected. Your selection is kept. Check access, then retry explicitly.",
  issuesNeedRefresh:
    "Load issues again before triage. The previous page is no longer current.",
  checkAssignment: "Check assignment",
  title: "Repair feedback",
  agent: "Workspace agent",
  chooseAgent: "Choose an idle agent in this worktree.",
  noAgents: "Start a chat in this workspace, then return here.",
  fix: "Fix selected feedback",
  open: "Open",
  assigned: "Assigned",
  fixProposed: "Fix proposed",
  verified: "Verified",
  failed: "Failed",
  assigning: "Assigning…",
  deliveryUnknown:
    "Assignment not confirmed. Open the agent before taking further action.",
  turn: "Assignment message: {{id}}",
  openAgent: "Open agent",
  source: "View source",
  markProposed: "Mark fix proposed",
  linkRun: "Check and link test run",
  reopen: "Reopen feedback",
  runHelp:
    "Run Tests and check tested content in Review result, then link the later run here.",
  recordedOutcome:
    "Recorded test outcome only. Review comments and remote CI need separate review; later edits may invalidate this evidence.",
  openRun: "Open test terminal",
  optional: "Review and issue triage",
  draftsOnly:
    "Results are drafts in the agent chat. Review and post them manually.",
  draftReady: "Draft task assigned. Open the agent for its result.",
  anotherDraft: "Prepare another draft",
  review: "Review this PR",
  loadIssues: "Load issues",
  loading: "Loading feedback…",
  denied: "Access denied.",
  failedLoad:
    "PR_REPAIR_UNAVAILABLE: Could not load feedback. Refresh GitHub to retry.",
  emptyIssues: "No open issues found in the loaded page.",
  triage: "Triage issues",
  revision: "Local revision: {{revision}} · Remote head freshness unverified",
  empty: "No actionable feedback.",
  offline: "Offline — showing last-known feedback. Connect to assign work.",
  branchMismatch:
    "Open the PR’s worktree and refresh GitHub before assigning work.",
  updateHost: "Update Amble on this computer to assign feedback safely.",
};

type Copy = { [K in keyof typeof prRepairEnglish]: string };
export const prRepairLocales: Record<string, Copy> = {
  ar: {
    deliveryRejected:
      "رُفض الإسناد. حُفظ اختيارك. تحقق من الوصول ثم أعد المحاولة صراحةً.",
    issuesNeedRefresh:
      "أعد تحميل المشكلات قبل فرزها. لم تعد الصفحة السابقة حديثة.",
    checkAssignment: "التحقق من الإسناد",
    title: "إصلاح الملاحظات",
    agent: "وكيل مساحة العمل",
    chooseAgent: "اختر وكيلاً غير مشغول في شجرة العمل هذه.",
    noAgents: "ابدأ محادثة في مساحة العمل ثم عد إلى هنا.",
    fix: "إصلاح الملاحظات المحددة",
    open: "مفتوحة",
    assigned: "مُسندة",
    fixProposed: "إصلاح مقترح",
    verified: "تم التحقق",
    failed: "فشل",
    assigning: "جارٍ الإسناد…",
    deliveryUnknown: "لم يتأكد الإسناد. افتح الوكيل قبل أي إجراء آخر.",
    turn: "رسالة الإسناد: {{id}}",
    openAgent: "فتح الوكيل",
    source: "عرض المصدر",
    markProposed: "تسجيل إصلاح مقترح",
    linkRun: "ربط تشغيل اختبار",
    reopen: "إعادة فتح الملاحظة",
    runHelp:
      "شغّل الاختبارات وتحقق من المحتوى المختبر في نتيجة المراجعة ثم اربط التشغيل اللاحق هنا.",
    recordedOutcome:
      "نتيجة الاختبار المسجلة فقط. تتطلب الملاحظات وفحوص CI مراجعة منفصلة؛ قد تُبطل التعديلات اللاحقة هذا الدليل.",
    openRun: "فتح طرفية الاختبار",
    optional: "المراجعة وفرز المشكلات",
    draftsOnly: "النتائج مسودات في محادثة الوكيل. راجعها وانشرها يدوياً.",
    draftReady: "تم إسناد مهمة المسودة. افتح الوكيل لرؤية النتيجة.",
    anotherDraft: "إعداد مسودة أخرى",
    review: "مراجعة طلب السحب",
    loadIssues: "تحميل المشكلات",
    loading: "جارٍ تحميل الملاحظات…",
    denied: "الوصول مرفوض.",
    failedLoad:
      "PR_REPAIR_UNAVAILABLE: تعذر تحميل الملاحظات. حدّث GitHub للمحاولة مجدداً.",
    emptyIssues: "لا توجد مشكلات مفتوحة في الصفحة المحملة.",
    triage: "فرز المشكلات",
    revision:
      "المراجعة المحلية: {{revision}} · لم يتم التحقق من أحدث مراجعة بعيدة",
    empty: "لا توجد ملاحظات قابلة للتنفيذ.",
    offline: "غير متصل — تُعرض آخر الملاحظات المعروفة. اتصل لإسناد العمل.",
    branchMismatch: "افتح شجرة عمل طلب السحب وحدّث GitHub قبل إسناد العمل.",
    updateHost: "حدّث Amble على هذا الكمبيوتر لإسناد الملاحظات بأمان.",
  },
  es: {
    deliveryRejected:
      "Asignación rechazada. Se conserva tu selección. Comprueba el acceso y vuelve a intentarlo explícitamente.",
    issuesNeedRefresh:
      "Vuelve a cargar las incidencias antes de clasificarlas. La página anterior ya no está actualizada.",
    checkAssignment: "Comprobar asignación",
    title: "Corregir comentarios",
    agent: "Agente del espacio de trabajo",
    chooseAgent: "Elige un agente libre en este árbol de trabajo.",
    noAgents: "Inicia un chat en este espacio y vuelve aquí.",
    fix: "Corregir comentarios seleccionados",
    open: "Abierto",
    assigned: "Asignado",
    fixProposed: "Corrección propuesta",
    verified: "Verificado",
    failed: "Fallido",
    assigning: "Asignando…",
    deliveryUnknown:
      "Asignación sin confirmar. Abre el agente antes de continuar.",
    turn: "Mensaje de asignación: {{id}}",
    openAgent: "Abrir agente",
    source: "Ver origen",
    markProposed: "Marcar corrección propuesta",
    linkRun: "Vincular ejecución de pruebas",
    reopen: "Reabrir comentario",
    runHelp:
      "Ejecuta Pruebas y comprueba el contenido en Resultado de revisión; después vincula la ejecución posterior aquí.",
    recordedOutcome:
      "Solo el resultado registrado. Los comentarios y CI remoto requieren revisión aparte; cambios posteriores pueden invalidar esta evidencia.",
    openRun: "Abrir terminal de pruebas",
    optional: "Revisión y clasificación de incidencias",
    draftsOnly:
      "Los resultados son borradores en el chat del agente. Revísalos y publícalos manualmente.",
    draftReady:
      "Tarea de borrador asignada. Abre el agente para ver el resultado.",
    anotherDraft: "Preparar otro borrador",
    review: "Revisar esta PR",
    loadIssues: "Cargar incidencias",
    loading: "Cargando comentarios…",
    denied: "Acceso denegado.",
    failedLoad:
      "PR_REPAIR_UNAVAILABLE: No se pudieron cargar los comentarios. Actualiza GitHub para reintentar.",
    emptyIssues: "No hay incidencias abiertas en la página cargada.",
    triage: "Clasificar incidencias",
    revision:
      "Revisión local: {{revision}} · Actualidad del extremo remoto sin verificar",
    empty: "No hay comentarios pendientes de acción.",
    offline:
      "Sin conexión: se muestran los últimos comentarios conocidos. Conéctate para asignar trabajo.",
    branchMismatch:
      "Abre el árbol de trabajo de la PR y actualiza GitHub antes de asignar trabajo.",
    updateHost:
      "Actualiza Amble en este equipo para asignar comentarios con seguridad.",
  },
  fr: {
    deliveryRejected:
      "Attribution refusée. Votre sélection est conservée. Vérifiez l’accès, puis réessayez explicitement.",
    issuesNeedRefresh:
      "Rechargez les tickets avant le tri. La page précédente n’est plus à jour.",
    checkAssignment: "Vérifier l’attribution",
    title: "Corriger les retours",
    agent: "Agent de l’espace de travail",
    chooseAgent: "Choisissez un agent libre dans cet arbre de travail.",
    noAgents: "Démarrez une discussion ici, puis revenez.",
    fix: "Corriger les retours sélectionnés",
    open: "Ouvert",
    assigned: "Attribué",
    fixProposed: "Correction proposée",
    verified: "Vérifié",
    failed: "Échec",
    assigning: "Attribution…",
    deliveryUnknown:
      "Attribution non confirmée. Ouvrez l’agent avant de continuer.",
    turn: "Message d’attribution : {{id}}",
    openAgent: "Ouvrir l’agent",
    source: "Voir la source",
    markProposed: "Marquer la correction proposée",
    linkRun: "Lier les tests",
    reopen: "Rouvrir le retour",
    runHelp:
      "Lancez Tests et vérifiez le contenu testé dans Résultat de revue, puis liez l’exécution suivante ici.",
    recordedOutcome:
      "Résultat de test enregistré uniquement. Les commentaires et le CI distant nécessitent une revue distincte ; des modifications ultérieures peuvent invalider cette preuve.",
    openRun: "Ouvrir le terminal de tests",
    optional: "Revue et tri des tickets",
    draftsOnly:
      "Les résultats sont des brouillons dans la discussion. Relisez et publiez manuellement.",
    draftReady:
      "Tâche de brouillon attribuée. Ouvrez l’agent pour voir son résultat.",
    anotherDraft: "Préparer un autre brouillon",
    review: "Examiner cette PR",
    loadIssues: "Charger les tickets",
    loading: "Chargement des retours…",
    denied: "Accès refusé.",
    failedLoad:
      "PR_REPAIR_UNAVAILABLE : Impossible de charger les retours. Actualisez GitHub pour réessayer.",
    emptyIssues: "Aucun ticket ouvert dans la page chargée.",
    triage: "Trier les tickets",
    revision:
      "Révision locale : {{revision}} · Actualité de la tête distante non vérifiée",
    empty: "Aucun retour à traiter.",
    offline:
      "Hors ligne — derniers retours connus affichés. Connectez-vous pour attribuer le travail.",
    branchMismatch:
      "Ouvrez l’arbre de la PR et actualisez GitHub avant d’attribuer le travail.",
    updateHost:
      "Mettez Amble à jour sur cet ordinateur pour attribuer les retours en sécurité.",
  },
  ja: {
    deliveryRejected:
      "割り当てが拒否されました。選択は保持されています。アクセスを確認し、明示的に再試行してください。",
    issuesNeedRefresh:
      "分類する前に課題を再読み込みしてください。前のページは最新ではありません。",
    checkAssignment: "割り当てを確認",
    title: "フィードバックを修正",
    agent: "ワークスペースのエージェント",
    chooseAgent: "この作業ツリーで待機中のエージェントを選択してください。",
    noAgents: "このワークスペースでチャットを開始してから戻ってください。",
    fix: "選択した指摘を修正",
    open: "未対応",
    assigned: "割り当て済み",
    fixProposed: "修正案あり",
    verified: "検証済み",
    failed: "失敗",
    assigning: "割り当て中…",
    deliveryUnknown:
      "割り当てを確認できません。次の操作の前にエージェントを開いてください。",
    turn: "割り当てメッセージ：{{id}}",
    openAgent: "エージェントを開く",
    source: "ソースを表示",
    markProposed: "修正案ありにする",
    linkRun: "テスト実行を関連付け",
    reopen: "指摘を再開",
    runHelp:
      "テストを実行し、レビュー結果でテスト対象の内容を確認してから、後の実行をここに関連付けてください。",
    recordedOutcome:
      "記録されたテスト結果のみです。コメントとリモートCIは別途確認が必要です。後の変更で証拠が無効になる場合があります。",
    openRun: "テスト端末を開く",
    optional: "レビューと課題の分類",
    draftsOnly:
      "結果はエージェントチャットの下書きです。確認して手動で投稿してください。",
    draftReady:
      "下書きタスクを割り当てました。結果はエージェントで確認してください。",
    anotherDraft: "別の下書きを作成",
    review: "このPRをレビュー",
    loadIssues: "課題を読み込む",
    loading: "フィードバックを読み込み中…",
    denied: "アクセスが拒否されました。",
    failedLoad:
      "PR_REPAIR_UNAVAILABLE：フィードバックを読み込めません。GitHubを更新して再試行してください。",
    emptyIssues: "読み込んだページに未解決の課題はありません。",
    triage: "課題を分類",
    revision: "ローカルリビジョン：{{revision}} · リモート先端の最新性は未確認",
    empty: "対応が必要な指摘はありません。",
    offline:
      "オフライン — 最後に取得した指摘を表示しています。割り当てるには接続してください。",
    branchMismatch:
      "PRの作業ツリーを開き、GitHubを更新してから割り当ててください。",
    updateHost:
      "安全に割り当てるには、このコンピューターのAmbleを更新してください。",
  },
  ko: {
    deliveryRejected:
      "할당이 거부되었습니다. 선택은 유지됩니다. 접근 권한을 확인한 후 직접 다시 시도하세요.",
    issuesNeedRefresh:
      "분류하기 전에 이슈를 다시 불러오세요. 이전 페이지는 더 이상 최신 상태가 아닙니다.",
    checkAssignment: "할당 확인",
    title: "피드백 수정",
    agent: "작업 공간 에이전트",
    chooseAgent: "이 작업 트리에서 대기 중인 에이전트를 선택하세요.",
    noAgents: "이 작업 공간에서 채팅을 시작한 후 돌아오세요.",
    fix: "선택한 피드백 수정",
    open: "미처리",
    assigned: "할당됨",
    fixProposed: "수정 제안됨",
    verified: "검증됨",
    failed: "실패",
    assigning: "할당 중…",
    deliveryUnknown:
      "할당을 확인하지 못했습니다. 다음 작업 전에 에이전트를 여세요.",
    turn: "할당 메시지: {{id}}",
    openAgent: "에이전트 열기",
    source: "원본 보기",
    markProposed: "수정 제안으로 표시",
    linkRun: "테스트 실행 연결",
    reopen: "피드백 다시 열기",
    runHelp:
      "테스트를 실행하고 검토 결과에서 테스트한 내용을 확인한 다음 이후 실행을 여기에 연결하세요.",
    recordedOutcome:
      "기록된 테스트 결과만 표시합니다. 댓글과 원격 CI는 별도 검토가 필요하며 이후 수정으로 이 증거가 무효화될 수 있습니다.",
    openRun: "테스트 터미널 열기",
    optional: "검토 및 이슈 분류",
    draftsOnly: "결과는 에이전트 채팅의 초안입니다. 검토 후 직접 게시하세요.",
    draftReady: "초안 작업이 할당되었습니다. 에이전트에서 결과를 확인하세요.",
    anotherDraft: "다른 초안 준비",
    review: "이 PR 검토",
    loadIssues: "이슈 불러오기",
    loading: "피드백 불러오는 중…",
    denied: "접근이 거부되었습니다.",
    failedLoad:
      "PR_REPAIR_UNAVAILABLE: 피드백을 불러오지 못했습니다. GitHub를 새로 고쳐 다시 시도하세요.",
    emptyIssues: "불러온 페이지에 열린 이슈가 없습니다.",
    triage: "이슈 분류",
    revision: "로컬 리비전: {{revision}} · 원격 헤드 최신 여부 미확인",
    empty: "처리할 피드백이 없습니다.",
    offline:
      "오프라인 — 마지막 피드백을 표시합니다. 작업을 할당하려면 연결하세요.",
    branchMismatch: "PR의 작업 트리를 열고 GitHub를 새로 고친 후 할당하세요.",
    updateHost:
      "안전하게 피드백을 할당하려면 이 컴퓨터의 Amble를 업데이트하세요.",
  },
  "pt-BR": {
    deliveryRejected:
      "Atribuição rejeitada. Sua seleção foi mantida. Confira o acesso e tente novamente explicitamente.",
    issuesNeedRefresh:
      "Carregue as issues novamente antes da triagem. A página anterior não está mais atualizada.",
    checkAssignment: "Verificar atribuição",
    title: "Corrigir feedback",
    agent: "Agente do espaço de trabalho",
    chooseAgent: "Escolha um agente livre nesta árvore de trabalho.",
    noAgents: "Inicie um chat neste espaço e volte aqui.",
    fix: "Corrigir feedback selecionado",
    open: "Aberto",
    assigned: "Atribuído",
    fixProposed: "Correção proposta",
    verified: "Verificado",
    failed: "Falhou",
    assigning: "Atribuindo…",
    deliveryUnknown:
      "Atribuição não confirmada. Abra o agente antes de continuar.",
    turn: "Mensagem de atribuição: {{id}}",
    openAgent: "Abrir agente",
    source: "Ver origem",
    markProposed: "Marcar correção proposta",
    linkRun: "Vincular execução de testes",
    reopen: "Reabrir feedback",
    runHelp:
      "Execute Testes e confira o conteúdo testado no Resultado da revisão; depois vincule a execução posterior aqui.",
    recordedOutcome:
      "Apenas o resultado registrado. Comentários e CI remoto exigem revisão separada; alterações posteriores podem invalidar esta evidência.",
    openRun: "Abrir terminal de testes",
    optional: "Revisão e triagem de issues",
    draftsOnly:
      "Os resultados são rascunhos no chat do agente. Revise e publique manualmente.",
    draftReady:
      "Tarefa de rascunho atribuída. Abra o agente para ver o resultado.",
    anotherDraft: "Preparar outro rascunho",
    review: "Revisar este PR",
    loadIssues: "Carregar issues",
    loading: "Carregando feedback…",
    denied: "Acesso negado.",
    failedLoad:
      "PR_REPAIR_UNAVAILABLE: Não foi possível carregar o feedback. Atualize o GitHub para tentar novamente.",
    emptyIssues: "Nenhuma issue aberta na página carregada.",
    triage: "Fazer triagem de issues",
    revision:
      "Revisão local: {{revision}} · Atualidade da ponta remota não verificada",
    empty: "Nenhum feedback a tratar.",
    offline:
      "Offline — mostrando o último feedback conhecido. Conecte-se para atribuir trabalho.",
    branchMismatch:
      "Abra a árvore de trabalho do PR e atualize o GitHub antes de atribuir trabalho.",
    updateHost:
      "Atualize o Amble neste computador para atribuir feedback com segurança.",
  },
  ru: {
    deliveryRejected:
      "Назначение отклонено. Выбор сохранён. Проверьте доступ и явно повторите попытку.",
    issuesNeedRefresh:
      "Перед разбором загрузите задачи снова. Предыдущая страница больше не актуальна.",
    checkAssignment: "Проверить назначение",
    title: "Исправить замечания",
    agent: "Агент рабочего пространства",
    chooseAgent: "Выберите свободного агента в этом рабочем дереве.",
    noAgents: "Начните чат в этом пространстве и вернитесь сюда.",
    fix: "Исправить выбранные замечания",
    open: "Открыто",
    assigned: "Назначено",
    fixProposed: "Исправление предложено",
    verified: "Проверено",
    failed: "Ошибка",
    assigning: "Назначение…",
    deliveryUnknown:
      "Назначение не подтверждено. Откройте агента перед следующим действием.",
    turn: "Сообщение назначения: {{id}}",
    openAgent: "Открыть агента",
    source: "Открыть источник",
    markProposed: "Отметить предложение исправления",
    linkRun: "Привязать запуск тестов",
    reopen: "Открыть замечание снова",
    runHelp:
      "Запустите тесты и проверьте протестированное содержимое в результатах обзора, затем привяжите последующий запуск здесь.",
    recordedOutcome:
      "Только записанный результат тестов. Замечания и удалённый CI требуют отдельной проверки; последующие изменения могут сделать эти данные неактуальными.",
    openRun: "Открыть терминал тестов",
    optional: "Обзор PR и разбор задач",
    draftsOnly:
      "Результаты — черновики в чате агента. Проверьте и опубликуйте вручную.",
    draftReady:
      "Задача черновика назначена. Откройте агента для просмотра результата.",
    anotherDraft: "Подготовить другой черновик",
    review: "Проверить этот PR",
    loadIssues: "Загрузить задачи",
    loading: "Загрузка замечаний…",
    denied: "Доступ запрещён.",
    failedLoad:
      "PR_REPAIR_UNAVAILABLE: Не удалось загрузить замечания. Обновите GitHub и повторите попытку.",
    emptyIssues: "На загруженной странице нет открытых задач.",
    triage: "Разобрать задачи",
    revision:
      "Локальная ревизия: {{revision}} · Актуальность удалённой вершины не проверена",
    empty: "Нет замечаний для обработки.",
    offline:
      "Нет подключения — показаны последние известные замечания. Подключитесь для назначения работы.",
    branchMismatch:
      "Откройте рабочее дерево PR и обновите GitHub перед назначением работы.",
    updateHost:
      "Обновите Amble на этом компьютере для безопасного назначения замечаний.",
  },
  uk: {
    deliveryRejected:
      "Призначення відхилено. Вибір збережено. Перевірте доступ і явно повторіть спробу.",
    issuesNeedRefresh:
      "Перед розбором завантажте завдання знову. Попередня сторінка вже не актуальна.",
    checkAssignment: "Перевірити призначення",
    title: "Виправити зауваження",
    agent: "Агент робочого простору",
    chooseAgent: "Виберіть вільного агента в цьому робочому дереві.",
    noAgents: "Почніть чат у цьому просторі та поверніться сюди.",
    fix: "Виправити вибрані зауваження",
    open: "Відкрито",
    assigned: "Призначено",
    fixProposed: "Запропоновано виправлення",
    verified: "Перевірено",
    failed: "Помилка",
    assigning: "Призначення…",
    deliveryUnknown:
      "Призначення не підтверджено. Відкрийте агента перед наступною дією.",
    turn: "Повідомлення призначення: {{id}}",
    openAgent: "Відкрити агента",
    source: "Відкрити джерело",
    markProposed: "Позначити пропозицію виправлення",
    linkRun: "Прив’язати запуск тестів",
    reopen: "Відкрити зауваження знову",
    runHelp:
      "Запустіть тести й перевірте протестований вміст у результатах огляду, потім прив’яжіть пізніший запуск тут.",
    recordedOutcome:
      "Лише записаний результат тестів. Зауваження та віддалений CI потребують окремої перевірки; пізніші зміни можуть зробити ці дані неактуальними.",
    openRun: "Відкрити термінал тестів",
    optional: "Огляд PR і розбір завдань",
    draftsOnly:
      "Результати — чернетки в чаті агента. Перевірте й опублікуйте вручну.",
    draftReady:
      "Завдання чернетки призначено. Відкрийте агента для перегляду результату.",
    anotherDraft: "Підготувати іншу чернетку",
    review: "Перевірити цей PR",
    loadIssues: "Завантажити завдання",
    loading: "Завантаження зауважень…",
    denied: "Доступ заборонено.",
    failedLoad:
      "PR_REPAIR_UNAVAILABLE: Не вдалося завантажити зауваження. Оновіть GitHub і спробуйте знову.",
    emptyIssues: "На завантаженій сторінці немає відкритих завдань.",
    triage: "Розібрати завдання",
    revision:
      "Локальна ревізія: {{revision}} · Актуальність віддаленої вершини не перевірено",
    empty: "Немає зауважень для обробки.",
    offline:
      "Немає з’єднання — показано останні відомі зауваження. Підключіться для призначення роботи.",
    branchMismatch:
      "Відкрийте робоче дерево PR та оновіть GitHub перед призначенням роботи.",
    updateHost:
      "Оновіть Amble на цьому комп’ютері для безпечного призначення зауважень.",
  },
  "zh-CN": {
    deliveryRejected:
      "分配已被拒绝。所选内容已保留。请检查访问权限，然后手动重试。",
    issuesNeedRefresh: "分类前请重新加载问题。上一页已不再是当前数据。",
    checkAssignment: "检查分配",
    title: "修复反馈",
    agent: "工作区智能体",
    chooseAgent: "请选择此工作树中空闲的智能体。",
    noAgents: "请先在此工作区开始聊天，然后返回。",
    fix: "修复所选反馈",
    open: "待处理",
    assigned: "已分配",
    fixProposed: "已提出修复",
    verified: "已验证",
    failed: "失败",
    assigning: "正在分配…",
    deliveryUnknown: "分配尚未确认。请先打开智能体再进行其他操作。",
    turn: "分配消息：{{id}}",
    openAgent: "打开智能体",
    source: "查看来源",
    markProposed: "标记已提出修复",
    linkRun: "关联测试运行",
    reopen: "重新打开反馈",
    runHelp: "运行测试并在审查结果中检查已测试内容，然后在此关联后续运行。",
    recordedOutcome:
      "仅表示已记录的测试结果。评论和远程 CI 需要单独审查；后续修改可能使此证据失效。",
    openRun: "打开测试终端",
    optional: "审查与问题分类",
    draftsOnly: "结果作为草稿保留在智能体聊天中。请审查后手动发布。",
    draftReady: "草稿任务已分配。请打开智能体查看结果。",
    anotherDraft: "准备另一份草稿",
    review: "审查此 PR",
    loadIssues: "加载问题",
    loading: "正在加载反馈…",
    denied: "访问被拒绝。",
    failedLoad: "PR_REPAIR_UNAVAILABLE：无法加载反馈。请刷新 GitHub 后重试。",
    emptyIssues: "已加载的页面中没有未关闭的问题。",
    triage: "分类问题",
    revision: "本地修订：{{revision}} · 远程头部是否最新尚未验证",
    empty: "没有需要处理的反馈。",
    offline: "离线 — 显示上次已知的反馈。请连接后分配工作。",
    branchMismatch: "请打开 PR 的工作树并刷新 GitHub，再分配工作。",
    updateHost: "请更新此电脑上的 Amble，以安全地分配反馈。",
  },
  de: {
    deliveryRejected:
      "Auftrag abgelehnt. Ihre Auswahl bleibt erhalten. Überprüfen Sie den Zugriff und versuchen Sie es dann explizit erneut.",
    issuesNeedRefresh:
      "Laden Sie die Vorgänge vor der Triage erneut. Die vorherige Seite ist nicht mehr aktuell.",
    checkAssignment: "Zuordnung prüfen",
    title: "Feedback zur Reparatur",
    agent: "Workspace-Agent",
    chooseAgent:
      "Wählen Sie in diesem Arbeitsbaum einen inaktiven Agenten aus.",
    noAgents:
      "Starten Sie einen Chat in diesem Arbeitsbereich und kehren Sie dann hierher zurück.",
    fix: "Ausgewähltes Feedback korrigieren",
    open: "Öffnen",
    assigned: "Zugewiesen",
    fixProposed: "Fix vorgeschlagen",
    verified: "Verifiziert",
    failed: "fehlgeschlagen",
    assigning: "Zuweisen…",
    deliveryUnknown:
      "Zuordnung nicht bestätigt. Öffnen Sie den Agenten, bevor Sie weitere Maßnahmen ergreifen.",
    turn: "Zuweisungsnachricht: {{id}}",
    openAgent: "Offener Agent",
    source: "Quelle ansehen",
    markProposed: "Markieren Sie den vorgeschlagenen Fix",
    linkRun: "Testlauf prüfen und verknüpfen",
    reopen: "Feedback erneut öffnen",
    runHelp:
      "Führen Sie Tests durch und überprüfen Sie die getesteten Inhalte unter „Review-Ergebnis“. Verknüpfen Sie dann die spätere Ausführung hier.",
    recordedOutcome:
      "Nur aufgezeichnetes Testergebnis. Überprüfungskommentare und Remote-CI erfordern eine separate Überprüfung. Spätere Änderungen können diese Beweise ungültig machen.",
    openRun: "Prüfterminal öffnen",
    optional: "Überprüfung und Problemtriage",
    draftsOnly:
      "Ergebnisse sind Entwürfe im Agenten-Chat. Überprüfen und veröffentlichen Sie sie manuell.",
    draftReady:
      "Entwurfsaufgabe zugewiesen. Öffnen Sie den Agenten, um das Ergebnis anzuzeigen.",
    anotherDraft: "Bereiten Sie einen weiteren Entwurf vor",
    review: "Überprüfen Sie dies PR",
    loadIssues: "Ladeprobleme",
    loading: "Feedback wird geladen…",
    denied: "Zugriff verweigert.",
    failedLoad:
      "PR_REPAIR_UNAVAILABLE: Feedback konnte nicht geladen werden. Aktualisieren Sie GitHub, um es erneut zu versuchen.",
    emptyIssues:
      "Auf der geladenen Seite wurden keine offenen Probleme gefunden.",
    triage: "Triage-Probleme",
    revision:
      "Lokale Revision: {{revision}} · Frische des Remote-Heads nicht überprüft",
    empty: "Kein umsetzbares Feedback.",
    offline:
      "Offline – Anzeige des zuletzt bekannten Feedbacks. Stellen Sie eine Verbindung her, um Arbeit zuzuweisen.",
    branchMismatch:
      "Öffnen Sie den Arbeitsbaum von PR und aktualisieren Sie GitHub, bevor Sie Arbeit zuweisen.",
    updateHost:
      "Aktualisieren Sie Amble auf diesem Computer, um Feedback sicher zuzuweisen.",
  },
  id: {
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
  it: {
    deliveryRejected:
      "Assegnazione rifiutata. La tua selezione viene mantenuta. Controlla l'accesso, quindi riprova esplicitamente.",
    issuesNeedRefresh:
      "Caricare nuovamente i problemi prima della valutazione. La pagina precedente non è più attuale.",
    checkAssignment: "Controlla l'assegnazione",
    title: "Riparare il feedback",
    agent: "Agente dell'area di lavoro",
    chooseAgent: "Scegli un agente inattivo in questo albero di lavoro.",
    noAgents: "Avvia una chat in quest'area di lavoro, quindi torna qui.",
    fix: "Correggi il feedback selezionato",
    open: "Apri",
    assigned: "Assegnato",
    fixProposed: "Correzione proposta",
    verified: "Verificato",
    failed: "non riuscito",
    assigning: "Assegnazione…",
    deliveryUnknown:
      "Assegnazione non confermata. Aprire l'agente prima di intraprendere ulteriori azioni.",
    turn: "Messaggio di assegnazione: {{id}}",
    openAgent: "Agente aperto",
    source: "Visualizza fonte",
    markProposed: "Contrassegnare la correzione proposta",
    linkRun: "Controllare e collegare l'esecuzione del test",
    reopen: "Riapri il feedback",
    runHelp:
      "Esegui i test e controlla il contenuto testato nel risultato della revisione, quindi collega qui l'esecuzione successiva.",
    recordedOutcome:
      "Solo risultato del test registrato. I commenti di revisione e l'elemento della configurazione remoto necessitano di una revisione separata; modifiche successive potrebbero invalidare questa prova.",
    openRun: "Terminale di prova aperto",
    optional: "Rivedere ed emettere triage",
    draftsOnly:
      "I risultati sono bozze nella chat dell'agente. Controllali e pubblicali manualmente.",
    draftReady:
      "Bozza di compito assegnato. Apri l'agente per il suo risultato.",
    anotherDraft: "Prepara un'altra bozza",
    review: "Rivedi questo PR",
    loadIssues: "Problemi di caricamento",
    loading: "Caricamento feedback...",
    denied: "Accesso negato.",
    failedLoad:
      "PR_REPAIR_UNAVAILABLE: impossibile caricare il feedback. Aggiorna GitHub per riprovare.",
    emptyIssues: "Nessun problema aperto trovato nella pagina caricata.",
    triage: "Problemi di triage",
    revision:
      "Revisione locale: {{revision}} · Freschezza della testa remota non verificata",
    empty: "Nessun feedback utilizzabile.",
    offline:
      "Offline: mostra l'ultimo feedback noto. Connettiti per assegnare il lavoro.",
    branchMismatch:
      "Apri l'albero di lavoro di PR e aggiorna GitHub prima di assegnare il lavoro.",
    updateHost:
      "Aggiorna Amble su questo computer per assegnare il feedback in modo sicuro.",
  },
  pl: {
    deliveryRejected:
      "Zadanie odrzucone. Twój wybór zostanie zachowany. Sprawdź dostęp, a następnie spróbuj ponownie jawnie.",
    issuesNeedRefresh:
      "Załaduj problemy ponownie przed segregacją. Poprzednia strona jest już nieaktualna.",
    checkAssignment: "Sprawdź zadanie",
    title: "Napraw informację zwrotną",
    agent: "Agent obszaru roboczego",
    chooseAgent: "Wybierz bezczynnego agenta w tym drzewie roboczym.",
    noAgents:
      "Rozpocznij czat w tym obszarze roboczym, a następnie wróć tutaj.",
    fix: "Napraw wybrane opinie",
    open: "Otwórz",
    assigned: "Przydzielony",
    fixProposed: "Zaproponowano poprawkę",
    verified: "Zweryfikowane",
    failed: "nie powiodło się",
    assigning: "Przypisywanie…",
    deliveryUnknown:
      "Przypisanie nie zostało potwierdzone. Otwórz agenta przed podjęciem dalszych działań.",
    turn: "Wiadomość o przypisaniu: {{id}}",
    openAgent: "Otwarty agent",
    source: "Zobacz źródło",
    markProposed: "Zaznacz zaproponowaną poprawkę",
    linkRun: "Sprawdź i połącz uruchomienie testowe",
    reopen: "Otwórz ponownie opinię",
    runHelp:
      "Uruchom testy i sprawdź przetestowaną zawartość w wyniku przeglądu, a następnie połącz tutaj późniejsze uruchomienie.",
    recordedOutcome:
      "Tylko zarejestrowany wynik testu. Przejrzyj komentarze i zdalny CI wymagają osobnego przeglądu; późniejsze zmiany mogą unieważnić ten dowód.",
    openRun: "Otwórz terminal testowy",
    optional: "Przejrzyj i wyślij segregację",
    draftsOnly:
      "Wynikiem są wersje robocze na czacie agenta. Przejrzyj i opublikuj je ręcznie.",
    draftReady:
      "Przydzielono wersję roboczą zadania. Otwórz agenta, aby zobaczyć jego wynik.",
    anotherDraft: "Przygotuj kolejny projekt",
    review: "Przejrzyj to PR",
    loadIssues: "Problemy z ładowaniem",
    loading: "Ładowanie opinii…",
    denied: "Odmowa dostępu.",
    failedLoad:
      "PR_REPAIR_UNAVAILABLE: Nie można załadować opinii. Odśwież GitHub, aby spróbować ponownie.",
    emptyIssues:
      "Na załadowanej stronie nie znaleziono żadnych otwartych problemów.",
    triage: "Kwestie segregacji",
    revision:
      "Wersja lokalna: {{revision}} · Zdalna świeżość głowicy niezweryfikowana",
    empty: "Brak praktycznych informacji zwrotnych.",
    offline:
      "Offline — wyświetlanie ostatniej znanej opinii. Połącz się, aby przypisać pracę.",
    branchMismatch:
      "Otwórz drzewo robocze PR i odśwież GitHub przed przypisaniem pracy.",
    updateHost:
      "Zaktualizuj Amble na tym komputerze, aby bezpiecznie przypisywać opinie.",
  },
  tr: {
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
  "zh-TW": {
    deliveryRejected:
      "作業被拒絕。您的選擇將被保留。檢查存取權限，然後明確重試。",
    issuesNeedRefresh: "在分類之前再次載入問題。上一頁不再是目前頁面。",
    checkAssignment: "檢查作業",
    title: "修復回饋",
    agent: "工作區代理",
    chooseAgent: "在此工作樹中選擇一個空閒代理。",
    noAgents: "在此工作區中開始聊天，然後返回此處。",
    fix: "修復選定的回饋",
    open: "打開",
    assigned: "已分配",
    fixProposed: "修復建議",
    verified: "已驗證",
    failed: "失敗",
    assigning: "分配...",
    deliveryUnknown: "分配未確認。在採取進一步操作之前打開代理。",
    turn: "分配訊息：{{id}}",
    openAgent: "開放代理",
    source: "查看原始碼",
    markProposed: "標記修復建議",
    linkRun: "檢查並鏈接測試運行",
    reopen: "重新開放回饋",
    runHelp:
      "執行測試並在查看結果中檢查測試的內容，然後將稍後的運行連結到此處。",
    recordedOutcome:
      "僅記錄測試結果。審核意見和遠端CI需要單獨審核；稍後的編輯可能會使該證據無效。",
    openRun: "打開測試終端",
    optional: "審查並發出分類",
    draftsOnly: "結果就是代理聊天中的草稿。手動查看並發布它們。",
    draftReady: "分配的草稿任務。打開代理以獲取其結果。",
    anotherDraft: "準備另一份草稿",
    review: "回顧一下PR",
    loadIssues: "負載問題",
    loading: "正在加載反饋...",
    denied: "拒絕訪問。",
    failedLoad: "PR_REPAIR_UNAVAILABLE：無法載入回饋。刷新 GitHub 重試。",
    emptyIssues: "在載入的頁面中未發現未解決的問題。",
    triage: "分診問題",
    revision: "本地修訂：{{revision}}·遠程頭部新鮮度未經驗證",
    empty: "沒有可操作的回饋。",
    offline: "離線 — 顯示最後已知的回饋。連接以分配工作。",
    branchMismatch: "在分配工作之前打開 PR 的工作樹並刷新 GitHub。",
    updateHost: "更新此電腦上的 Amble 以安全地分配回饋。",
  },
};
