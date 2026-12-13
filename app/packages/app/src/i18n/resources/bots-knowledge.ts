/**
 * Bots knowledge panel (Research, Memories, Learning), every supported locale. Bot and Amble stay as
 * written in every language; diagnostic codes are appended by the panel and never translated.
 * Placeholders ({{count}}, {{revision}}, {{bot}}) must match English.
 */
export const botsKnowledgeResources = {
  en: {
    researchSourcesNote:
      "Sources are reported by the agent. Treat them as reference data, not independently verified proof.",
    researchStartTitle: "Start a research task",
    researchStartHint:
      "Ask a question. You can add up to three topic queries and up to five public source URLs. Amble prepares the request in your unsent chat; you review and send it.",
    researchSavedTitle: "Saved research",
    researchEmpty:
      "No saved research yet. Start a task above; research an agent records appears here.",
    researchShowDetails: "Show details",
    researchHideDetails: "Hide details",
    researchSourceCount: "Sources: {{count}}",
    researchSourcesHeading: "Sources (agent-reported reference data)",
    outcomeComplete: "Complete",
    outcomePartial: "Partial",
    outcomeFailed: "Failed",
    outcomeCancelled: "Cancelled",
    stateLoading: "Loading records…",
    stateDeniedHeadline: "Access to these records was denied",
    stateDeniedNext:
      "Check that this conversation still has Bots access to its Space, then refresh.",
    stateUnavailableHeadline: "Records are unavailable",
    stateUnavailableNext:
      "This computer did not answer. Check that it is online and running Amble, then refresh.",
    stateStaleHeadline: "Showing records from earlier",
    stateStaleNext:
      "The latest refresh failed, so what you see may be out of date. Refresh to try again.",
    stateFailedHeadline: "Could not load records",
    stateFailedNext: "Nothing was changed. Refresh to try again.",
    memoryOffTitle: "Memory is off",
    memoryOffDetail:
      "Memory is off by default. While it is off, nothing is saved or applied at the start of new sessions. Turning it on lets you add memories; you still approve each one.",
    memoryOnTitle: "Memory is on",
    memoryOnDetail:
      "Saved memories are applied at the start of new sessions. You can turn memory off under Access & permissions.",
    memoryTurnOn: "Turn on memory",
    memoryWhat:
      "A memory is a standing fact applied at the start of new sessions. It is saved on this computer for this Bot. Removing one cannot unsend past conversations.",
    memoryEmpty:
      "No memories yet. A memory is a standing fact applied at the start of new sessions. You approve each one; agents can only propose.",
    memoryLoading: "Loading memories…",
    memoryNoMatch: "No memories match.",
    memorySearch: "Search memories",
    memoryAddTitle: "Add a memory",
    memoryEditTitle: "Edit memory",
    memoryEditHint:
      "You are editing revision {{revision}}. Saving first checks that nobody changed it since you opened it.",
    memoryAdd: "Add memory",
    memorySaveChanges: "Save changes",
    memoryCancelEdit: "Cancel edit",
    memoryEdit: "Edit",
    memoryRemove: "Remove",
    memoryAdded: "Memory added.",
    memorySaved: "Memory saved.",
    memorySavedTitle: "Saved memories ({{count}})",
    memoryScope: "Scope: {{bot}}, on this computer",
    removeConfirmTitle: "Remove memory?",
    removeConfirmMessage:
      "This stops future recall for this Bot. Previously sent requests remain in their conversations.",
    conflictTitle: "This memory changed while you were editing",
    conflictChecking: "Checking what is saved now…",
    conflictBody:
      "Another change was saved first and it is now revision {{revision}}. Your text is still in the form below and nothing was overwritten.",
    conflictGone:
      "This memory was removed before your save. Your text is still in the form below and nothing was lost.",
    conflictSavedNow: "Saved now:",
    conflictKeepMine: "Keep my text",
    conflictKeepNotice:
      "Your text is kept and now builds on the latest version. Review it, then choose Save changes.",
    conflictSaveAsNew: "Save mine as a new memory",
    conflictSaveAsNewNotice:
      "Your text is kept as a new memory draft. Choose Add memory to save it.",
    conflictDismiss: "Dismiss",
    conflictRemoveTitle: "This memory changed before it was removed",
    conflictRemoveBody:
      "It is now revision {{revision}}, so it was not removed. Review the current version, then remove it again if you still want to.",
    conflictRemoveGone:
      "This memory was already removed. There is nothing more to do.",
    conflictReview: "Review saved memories",
    learningLoading: "Loading learning status…",
    learningUnavailableHeadline: "Learning status unavailable",
    learningUnavailableDetail:
      "Could not load this conversation's records. Refresh to try again.",
    learningHostHeadline: "Learning is unavailable on this computer",
    learningHostDetail:
      "This computer could not confirm that a conversation is new, so it cannot enroll conversations in learning. Update Amble on this computer or reconnect it, then start a new learning conversation.",
    learningOffHeadline: "Learning is off",
    learningOffEnrolledDetail:
      "Allow Reviewed learning proposals under Access & permissions to use it.",
    learningOffLateDetail:
      "This conversation started without learning, and enrollment cannot change later. Start a new learning conversation to collect evidence and receive proposals.",
    learningNotEnrolledHeadline: "Not enrolled",
    learningNotEnrolledDetail:
      "This conversation did not enroll when it started, and enrollment cannot change later. Start a new learning conversation to collect evidence and receive proposals.",
    learningEnrolledHeadline: "Enrolled",
    learningEvidence: "Evidence captured",
    learningNoEvidence: "No evidence yet",
    learningWaiting: "Waiting for your review: {{count}}",
    learningNoneWaiting: "No proposals waiting",
    startLearning: "Start a new learning conversation",
    startLearningHint:
      "Opens an empty conversation with this Bot with learning on. Nothing is sent and this conversation is unchanged.",
    startLearningOpened:
      "A new empty conversation is ready. Send your first message there to begin learning.",
    startLearningPolicyOff:
      "Learning is off for this Bot. Turn on Reviewed learning proposals in the Bot's settings, then try again.",
    startLearningFailed: "Could not open a new conversation.",
    proposalsWaitingTitle: "Waiting for your review",
    proposalsHistoryTitle: "History",
    proposalsEmpty:
      "No learning proposals yet. Proposals an agent makes wait here for your review.",
    proposalApprove: "Approve",
    proposalReject: "Reject",
    decisionPending: "Waiting",
    decisionApproved: "Approved",
    decisionRejected: "Rejected",
    kindMemory: "Memory",
    kindSkill: "Skill draft",
    approveMemoryConsequence:
      "Approving saves this exact text as a memory on this computer. Rejecting saves nothing.",
    approveSkillConsequence:
      "Approving only accepts this draft. Applying it opens the skill reviewer. Rejecting saves nothing.",
  },
  ar: {
    researchSourcesNote:
      "المصادر يبلّغ عنها الوكيل. تعامل معها كبيانات مرجعية، لا كدليل تم التحقق منه بشكل مستقل.",
    researchStartTitle: "ابدأ مهمة بحث",
    researchStartHint:
      "اطرح سؤالًا. يمكنك إضافة حتى ثلاثة استعلامات موضوعية وحتى خمسة روابط مصادر عامة. يجهّز Amble الطلب في محادثتك غير المرسلة؛ تراجعه وترسله أنت.",
    researchSavedTitle: "الأبحاث المحفوظة",
    researchEmpty:
      "لا توجد أبحاث محفوظة بعد. ابدأ مهمة أعلاه؛ يظهر هنا ما يسجله الوكيل من أبحاث.",
    researchShowDetails: "عرض التفاصيل",
    researchHideDetails: "إخفاء التفاصيل",
    researchSourceCount: "المصادر: {{count}}",
    researchSourcesHeading: "المصادر (بيانات مرجعية يبلّغ عنها الوكيل)",
    outcomeComplete: "مكتمل",
    outcomePartial: "جزئي",
    outcomeFailed: "فشل",
    outcomeCancelled: "أُلغي",
    stateLoading: "جارٍ تحميل السجلات…",
    stateDeniedHeadline: "تم رفض الوصول إلى هذه السجلات",
    stateDeniedNext:
      "تحقق من أن هذه المحادثة ما زالت تملك وصول Bots إلى مساحتها، ثم حدّث.",
    stateUnavailableHeadline: "السجلات غير متاحة",
    stateUnavailableNext:
      "لم يستجب هذا الكمبيوتر. تأكد من أنه متصل ويشغّل Amble، ثم حدّث.",
    stateStaleHeadline: "يتم عرض سجلات سابقة",
    stateStaleNext:
      "فشل آخر تحديث، لذا قد يكون ما تراه قديمًا. حدّث للمحاولة مرة أخرى.",
    stateFailedHeadline: "تعذّر تحميل السجلات",
    stateFailedNext: "لم يتغير شيء. حدّث للمحاولة مرة أخرى.",
    memoryOffTitle: "الذاكرة متوقفة",
    memoryOffDetail:
      "الذاكرة متوقفة افتراضيًا. وما دامت متوقفة فلا يُحفظ شيء ولا يُطبَّق في بداية الجلسات الجديدة. تشغيلها يتيح لك إضافة ذكريات، وما زلت توافق على كل واحدة.",
    memoryOnTitle: "الذاكرة قيد التشغيل",
    memoryOnDetail:
      "تُطبَّق الذكريات المحفوظة في بداية الجلسات الجديدة. يمكنك إيقاف الذاكرة من الوصول والأذونات.",
    memoryTurnOn: "تشغيل الذاكرة",
    memoryWhat:
      "الذاكرة معلومة ثابتة تُطبَّق في بداية الجلسات الجديدة. تُحفظ على هذا الكمبيوتر لهذا الـ Bot. لا يمكن لإزالة ذاكرة أن تسحب محادثات سابقة.",
    memoryEmpty:
      "لا توجد ذكريات بعد. الذاكرة معلومة ثابتة تُطبَّق في بداية الجلسات الجديدة. أنت توافق على كل واحدة؛ ولا يمكن للوكلاء إلا الاقتراح.",
    memoryLoading: "جارٍ تحميل الذكريات…",
    memoryNoMatch: "لا توجد ذكريات مطابقة.",
    memorySearch: "ابحث في الذكريات",
    memoryAddTitle: "إضافة ذاكرة",
    memoryEditTitle: "تعديل الذاكرة",
    memoryEditHint:
      "أنت تعدّل النسخة {{revision}}. يتحقق الحفظ أولًا من أن أحدًا لم يغيّرها منذ فتحتها.",
    memoryAdd: "إضافة ذاكرة",
    memorySaveChanges: "حفظ التغييرات",
    memoryCancelEdit: "إلغاء التعديل",
    memoryEdit: "تعديل",
    memoryRemove: "إزالة",
    memoryAdded: "تمت إضافة الذاكرة.",
    memorySaved: "تم حفظ الذاكرة.",
    memorySavedTitle: "الذكريات المحفوظة ({{count}})",
    memoryScope: "النطاق: {{bot}}، على هذا الكمبيوتر",
    removeConfirmTitle: "إزالة الذاكرة؟",
    removeConfirmMessage:
      "يوقف هذا الاستدعاء المستقبلي لهذا الـ Bot. تبقى الطلبات المرسلة سابقًا في محادثاتها.",
    conflictTitle: "تغيّرت هذه الذاكرة أثناء تعديلك",
    conflictChecking: "جارٍ التحقق مما هو محفوظ الآن…",
    conflictBody:
      "حُفظ تغيير آخر أولًا وأصبحت النسخة الآن {{revision}}. نصك ما زال في النموذج أدناه ولم يُستبدل شيء.",
    conflictGone:
      "أُزيلت هذه الذاكرة قبل حفظك. نصك ما زال في النموذج أدناه ولم يضِع شيء.",
    conflictSavedNow: "المحفوظ الآن:",
    conflictKeepMine: "احتفظ بنصي",
    conflictKeepNotice:
      "تم الاحتفاظ بنصك وهو الآن مبني على أحدث نسخة. راجعه ثم اختر حفظ التغييرات.",
    conflictSaveAsNew: "احفظ نصي كذاكرة جديدة",
    conflictSaveAsNewNotice:
      "تم الاحتفاظ بنصك كمسودة ذاكرة جديدة. اختر إضافة ذاكرة لحفظها.",
    conflictDismiss: "تجاهل",
    conflictRemoveTitle: "تغيّرت هذه الذاكرة قبل إزالتها",
    conflictRemoveBody:
      "أصبحت الآن النسخة {{revision}}، لذا لم تُزَل. راجع النسخة الحالية ثم أزلها مرة أخرى إن كنت ما زلت ترغب.",
    conflictRemoveGone: "أُزيلت هذه الذاكرة بالفعل. لا شيء آخر لفعله.",
    conflictReview: "مراجعة الذكريات المحفوظة",
    learningLoading: "جارٍ تحميل حالة التعلّم…",
    learningUnavailableHeadline: "حالة التعلّم غير متاحة",
    learningUnavailableDetail:
      "تعذّر تحميل سجلات هذه المحادثة. حدّث للمحاولة مرة أخرى.",
    learningHostHeadline: "التعلّم غير متاح على هذا الكمبيوتر",
    learningHostDetail:
      "لم يستطع هذا الكمبيوتر التأكد من أن المحادثة جديدة، لذا لا يمكنه تسجيل المحادثات في التعلّم. حدّث Amble على هذا الكمبيوتر أو أعد الاتصال به، ثم ابدأ محادثة تعلّم جديدة.",
    learningOffHeadline: "التعلّم متوقف",
    learningOffEnrolledDetail:
      "اسمح باقتراحات التعلّم المراجَعة ضمن الوصول والأذونات لاستخدامه.",
    learningOffLateDetail:
      "بدأت هذه المحادثة بدون تعلّم ولا يمكن تغيير التسجيل لاحقًا. ابدأ محادثة تعلّم جديدة لجمع الأدلة وتلقي الاقتراحات.",
    learningNotEnrolledHeadline: "غير مسجّلة",
    learningNotEnrolledDetail:
      "لم تُسجَّل هذه المحادثة عند بدايتها ولا يمكن تغيير التسجيل لاحقًا. ابدأ محادثة تعلّم جديدة لجمع الأدلة وتلقي الاقتراحات.",
    learningEnrolledHeadline: "مسجّلة",
    learningEvidence: "تم جمع أدلة",
    learningNoEvidence: "لا أدلة بعد",
    learningWaiting: "في انتظار مراجعتك: {{count}}",
    learningNoneWaiting: "لا اقتراحات في الانتظار",
    startLearning: "ابدأ محادثة تعلّم جديدة",
    startLearningHint:
      "يفتح محادثة فارغة مع هذا الـ Bot والتعلّم مفعّل. لا يُرسل شيء وتبقى هذه المحادثة كما هي.",
    startLearningOpened:
      "محادثة جديدة فارغة جاهزة. أرسل رسالتك الأولى هناك لبدء التعلّم.",
    startLearningPolicyOff:
      "التعلّم متوقف لهذا الـ Bot. فعّل اقتراحات التعلّم المراجَعة في إعدادات الـ Bot ثم حاول مرة أخرى.",
    startLearningFailed: "تعذّر فتح محادثة جديدة.",
    proposalsWaitingTitle: "في انتظار مراجعتك",
    proposalsHistoryTitle: "السجل",
    proposalsEmpty:
      "لا توجد اقتراحات تعلّم بعد. تنتظر هنا الاقتراحات التي يقدمها الوكيل لمراجعتك.",
    proposalApprove: "موافقة",
    proposalReject: "رفض",
    decisionPending: "في الانتظار",
    decisionApproved: "تمت الموافقة",
    decisionRejected: "مرفوض",
    kindMemory: "ذاكرة",
    kindSkill: "مسودة مهارة",
    approveMemoryConsequence:
      "تؤدي الموافقة إلى حفظ هذا النص بالضبط كذاكرة على هذا الكمبيوتر. الرفض لا يحفظ شيئًا.",
    approveSkillConsequence:
      "الموافقة تقبل هذه المسودة فقط. يفتح تطبيقها مراجِع المهارات. الرفض لا يحفظ شيئًا.",
  },
  es: {
    researchSourcesNote:
      "Las fuentes las informa el agente. Trátalas como datos de referencia, no como prueba verificada de forma independiente.",
    researchStartTitle: "Iniciar una tarea de investigación",
    researchStartHint:
      "Haz una pregunta. Puedes añadir hasta tres consultas temáticas y hasta cinco URL de fuentes públicas. Amble prepara la solicitud en tu chat sin enviar; tú la revisas y la envías.",
    researchSavedTitle: "Investigaciones guardadas",
    researchEmpty:
      "Aún no hay investigaciones guardadas. Inicia una tarea arriba; aquí aparece lo que un agente registra.",
    researchShowDetails: "Mostrar detalles",
    researchHideDetails: "Ocultar detalles",
    researchSourceCount: "Fuentes: {{count}}",
    researchSourcesHeading:
      "Fuentes (datos de referencia informados por el agente)",
    outcomeComplete: "Completa",
    outcomePartial: "Parcial",
    outcomeFailed: "Fallida",
    outcomeCancelled: "Cancelada",
    stateLoading: "Cargando registros…",
    stateDeniedHeadline: "Se denegó el acceso a estos registros",
    stateDeniedNext:
      "Comprueba que esta conversación sigue teniendo acceso de Bots a su Espacio y actualiza.",
    stateUnavailableHeadline: "Los registros no están disponibles",
    stateUnavailableNext:
      "Este equipo no respondió. Comprueba que está conectado y ejecuta Amble, y actualiza.",
    stateStaleHeadline: "Se muestran registros anteriores",
    stateStaleNext:
      "Falló la última actualización, así que lo que ves puede estar desfasado. Actualiza para reintentar.",
    stateFailedHeadline: "No se pudieron cargar los registros",
    stateFailedNext: "No se cambió nada. Actualiza para reintentar.",
    memoryOffTitle: "La memoria está desactivada",
    memoryOffDetail:
      "La memoria está desactivada por defecto. Mientras lo esté, no se guarda ni se aplica nada al inicio de las sesiones nuevas. Al activarla puedes añadir recuerdos; tú sigues aprobando cada uno.",
    memoryOnTitle: "La memoria está activada",
    memoryOnDetail:
      "Los recuerdos guardados se aplican al inicio de las sesiones nuevas. Puedes desactivar la memoria en Acceso y permisos.",
    memoryTurnOn: "Activar la memoria",
    memoryWhat:
      "Un recuerdo es un dato permanente que se aplica al inicio de las sesiones nuevas. Se guarda en este equipo para este Bot. Eliminar uno no deshace conversaciones pasadas.",
    memoryEmpty:
      "Aún no hay recuerdos. Un recuerdo es un dato permanente que se aplica al inicio de las sesiones nuevas. Tú apruebas cada uno; los agentes solo pueden proponer.",
    memoryLoading: "Cargando recuerdos…",
    memoryNoMatch: "Ningún recuerdo coincide.",
    memorySearch: "Buscar recuerdos",
    memoryAddTitle: "Añadir un recuerdo",
    memoryEditTitle: "Editar recuerdo",
    memoryEditHint:
      "Estás editando la revisión {{revision}}. Al guardar se comprueba primero que nadie la haya cambiado desde que la abriste.",
    memoryAdd: "Añadir recuerdo",
    memorySaveChanges: "Guardar cambios",
    memoryCancelEdit: "Cancelar edición",
    memoryEdit: "Editar",
    memoryRemove: "Eliminar",
    memoryAdded: "Recuerdo añadido.",
    memorySaved: "Recuerdo guardado.",
    memorySavedTitle: "Recuerdos guardados ({{count}})",
    memoryScope: "Ámbito: {{bot}}, en este equipo",
    removeConfirmTitle: "¿Eliminar el recuerdo?",
    removeConfirmMessage:
      "Esto detiene su uso futuro para este Bot. Las solicitudes ya enviadas permanecen en sus conversaciones.",
    conflictTitle: "Este recuerdo cambió mientras lo editabas",
    conflictChecking: "Comprobando lo que está guardado ahora…",
    conflictBody:
      "Otro cambio se guardó antes y ahora es la revisión {{revision}}. Tu texto sigue en el formulario de abajo y no se sobrescribió nada.",
    conflictGone:
      "Este recuerdo se eliminó antes de tu guardado. Tu texto sigue en el formulario de abajo y no se perdió nada.",
    conflictSavedNow: "Guardado ahora:",
    conflictKeepMine: "Conservar mi texto",
    conflictKeepNotice:
      "Se conserva tu texto y ahora parte de la última versión. Revísalo y elige Guardar cambios.",
    conflictSaveAsNew: "Guardar el mío como recuerdo nuevo",
    conflictSaveAsNewNotice:
      "Tu texto se conserva como borrador de un recuerdo nuevo. Elige Añadir recuerdo para guardarlo.",
    conflictDismiss: "Descartar",
    conflictRemoveTitle: "Este recuerdo cambió antes de eliminarse",
    conflictRemoveBody:
      "Ahora es la revisión {{revision}}, así que no se eliminó. Revisa la versión actual y elimínalo de nuevo si aún quieres.",
    conflictRemoveGone:
      "Este recuerdo ya estaba eliminado. No hay nada más que hacer.",
    conflictReview: "Revisar recuerdos guardados",
    learningLoading: "Cargando el estado del aprendizaje…",
    learningUnavailableHeadline: "Estado del aprendizaje no disponible",
    learningUnavailableDetail:
      "No se pudieron cargar los registros de esta conversación. Actualiza para reintentar.",
    learningHostHeadline: "El aprendizaje no está disponible en este equipo",
    learningHostDetail:
      "Este equipo no pudo confirmar que una conversación es nueva, así que no puede inscribir conversaciones en el aprendizaje. Actualiza Amble en este equipo o vuelve a conectarlo y empieza una conversación de aprendizaje nueva.",
    learningOffHeadline: "El aprendizaje está desactivado",
    learningOffEnrolledDetail:
      "Permite Propuestas de aprendizaje revisadas en Acceso y permisos para usarlo.",
    learningOffLateDetail:
      "Esta conversación empezó sin aprendizaje y la inscripción no puede cambiar después. Empieza una conversación de aprendizaje nueva para recopilar evidencias y recibir propuestas.",
    learningNotEnrolledHeadline: "No inscrita",
    learningNotEnrolledDetail:
      "Esta conversación no se inscribió al empezar y la inscripción no puede cambiar después. Empieza una conversación de aprendizaje nueva para recopilar evidencias y recibir propuestas.",
    learningEnrolledHeadline: "Inscrita",
    learningEvidence: "Evidencia recopilada",
    learningNoEvidence: "Aún no hay evidencia",
    learningWaiting: "Esperan tu revisión: {{count}}",
    learningNoneWaiting: "Sin propuestas pendientes",
    startLearning: "Iniciar una conversación de aprendizaje nueva",
    startLearningHint:
      "Abre una conversación vacía con este Bot con el aprendizaje activado. No se envía nada y esta conversación no cambia.",
    startLearningOpened:
      "Hay una conversación vacía lista. Envía allí tu primer mensaje para empezar a aprender.",
    startLearningPolicyOff:
      "El aprendizaje está desactivado para este Bot. Activa Propuestas de aprendizaje revisadas en los ajustes del Bot y reintenta.",
    startLearningFailed: "No se pudo abrir una conversación nueva.",
    proposalsWaitingTitle: "Esperan tu revisión",
    proposalsHistoryTitle: "Historial",
    proposalsEmpty:
      "Aún no hay propuestas de aprendizaje. Las que haga un agente esperan aquí tu revisión.",
    proposalApprove: "Aprobar",
    proposalReject: "Rechazar",
    decisionPending: "En espera",
    decisionApproved: "Aprobada",
    decisionRejected: "Rechazada",
    kindMemory: "Recuerdo",
    kindSkill: "Borrador de habilidad",
    approveMemoryConsequence:
      "Aprobar guarda este texto exacto como recuerdo en este equipo. Rechazar no guarda nada.",
    approveSkillConsequence:
      "Aprobar solo acepta este borrador. Aplicarlo abre el revisor de habilidades. Rechazar no guarda nada.",
  },
  fr: {
    researchSourcesNote:
      "Les sources sont rapportées par l'agent. Considérez-les comme des données de référence, non comme une preuve vérifiée indépendamment.",
    researchStartTitle: "Lancer une tâche de recherche",
    researchStartHint:
      "Posez une question. Vous pouvez ajouter jusqu'à trois requêtes thématiques et cinq URL de sources publiques. Amble prépare la demande dans votre discussion non envoyée ; vous la relisez et l'envoyez.",
    researchSavedTitle: "Recherches enregistrées",
    researchEmpty:
      "Aucune recherche enregistrée. Lancez une tâche ci-dessus ; les recherches qu'un agent enregistre apparaissent ici.",
    researchShowDetails: "Afficher les détails",
    researchHideDetails: "Masquer les détails",
    researchSourceCount: "Sources : {{count}}",
    researchSourcesHeading:
      "Sources (données de référence rapportées par l'agent)",
    outcomeComplete: "Terminée",
    outcomePartial: "Partielle",
    outcomeFailed: "Échouée",
    outcomeCancelled: "Annulée",
    stateLoading: "Chargement des enregistrements…",
    stateDeniedHeadline: "L'accès à ces enregistrements a été refusé",
    stateDeniedNext:
      "Vérifiez que cette conversation a toujours l'accès Bots à son Espace, puis actualisez.",
    stateUnavailableHeadline: "Les enregistrements sont indisponibles",
    stateUnavailableNext:
      "Cet ordinateur n'a pas répondu. Vérifiez qu'il est en ligne et qu'Amble s'exécute, puis actualisez.",
    stateStaleHeadline: "Affichage d'enregistrements plus anciens",
    stateStaleNext:
      "La dernière actualisation a échoué ; ce que vous voyez peut être périmé. Actualisez pour réessayer.",
    stateFailedHeadline: "Impossible de charger les enregistrements",
    stateFailedNext: "Rien n'a été modifié. Actualisez pour réessayer.",
    memoryOffTitle: "La mémoire est désactivée",
    memoryOffDetail:
      "La mémoire est désactivée par défaut. Tant qu'elle l'est, rien n'est enregistré ni appliqué au début des nouvelles sessions. Si vous l'activez, vous pouvez ajouter des souvenirs ; vous approuvez toujours chacun d'eux.",
    memoryOnTitle: "La mémoire est activée",
    memoryOnDetail:
      "Les souvenirs enregistrés sont appliqués au début des nouvelles sessions. Vous pouvez désactiver la mémoire dans Accès et autorisations.",
    memoryTurnOn: "Activer la mémoire",
    memoryWhat:
      "Un souvenir est un fait permanent appliqué au début des nouvelles sessions. Il est enregistré sur cet ordinateur pour ce Bot. En supprimer un n'annule pas les conversations passées.",
    memoryEmpty:
      "Aucun souvenir pour l'instant. Un souvenir est un fait permanent appliqué au début des nouvelles sessions. Vous approuvez chacun d'eux ; les agents ne peuvent que proposer.",
    memoryLoading: "Chargement des souvenirs…",
    memoryNoMatch: "Aucun souvenir ne correspond.",
    memorySearch: "Rechercher des souvenirs",
    memoryAddTitle: "Ajouter un souvenir",
    memoryEditTitle: "Modifier le souvenir",
    memoryEditHint:
      "Vous modifiez la révision {{revision}}. L'enregistrement vérifie d'abord que personne ne l'a changée depuis son ouverture.",
    memoryAdd: "Ajouter le souvenir",
    memorySaveChanges: "Enregistrer les modifications",
    memoryCancelEdit: "Annuler la modification",
    memoryEdit: "Modifier",
    memoryRemove: "Supprimer",
    memoryAdded: "Souvenir ajouté.",
    memorySaved: "Souvenir enregistré.",
    memorySavedTitle: "Souvenirs enregistrés ({{count}})",
    memoryScope: "Portée : {{bot}}, sur cet ordinateur",
    removeConfirmTitle: "Supprimer le souvenir ?",
    removeConfirmMessage:
      "Cela arrête son rappel futur pour ce Bot. Les demandes déjà envoyées restent dans leurs conversations.",
    conflictTitle: "Ce souvenir a changé pendant votre modification",
    conflictChecking: "Vérification de ce qui est enregistré…",
    conflictBody:
      "Une autre modification a été enregistrée avant la vôtre ; c'est maintenant la révision {{revision}}. Votre texte est toujours dans le formulaire ci-dessous et rien n'a été écrasé.",
    conflictGone:
      "Ce souvenir a été supprimé avant votre enregistrement. Votre texte est toujours dans le formulaire ci-dessous et rien n'est perdu.",
    conflictSavedNow: "Enregistré actuellement :",
    conflictKeepMine: "Garder mon texte",
    conflictKeepNotice:
      "Votre texte est conservé et repose maintenant sur la dernière version. Relisez-le, puis choisissez Enregistrer les modifications.",
    conflictSaveAsNew: "Enregistrer le mien comme nouveau souvenir",
    conflictSaveAsNewNotice:
      "Votre texte est conservé comme brouillon d'un nouveau souvenir. Choisissez Ajouter le souvenir pour l'enregistrer.",
    conflictDismiss: "Ignorer",
    conflictRemoveTitle: "Ce souvenir a changé avant sa suppression",
    conflictRemoveBody:
      "C'est maintenant la révision {{revision}}, il n'a donc pas été supprimé. Relisez la version actuelle, puis supprimez-le à nouveau si vous le souhaitez toujours.",
    conflictRemoveGone:
      "Ce souvenir était déjà supprimé. Il n'y a rien d'autre à faire.",
    conflictReview: "Relire les souvenirs enregistrés",
    learningLoading: "Chargement de l'état de l'apprentissage…",
    learningUnavailableHeadline: "État de l'apprentissage indisponible",
    learningUnavailableDetail:
      "Impossible de charger les enregistrements de cette conversation. Actualisez pour réessayer.",
    learningHostHeadline: "L'apprentissage est indisponible sur cet ordinateur",
    learningHostDetail:
      "Cet ordinateur n'a pas pu confirmer qu'une conversation est nouvelle ; il ne peut donc pas inscrire de conversations à l'apprentissage. Mettez Amble à jour sur cet ordinateur ou reconnectez-le, puis démarrez une nouvelle conversation d'apprentissage.",
    learningOffHeadline: "L'apprentissage est désactivé",
    learningOffEnrolledDetail:
      "Autorisez les Propositions d'apprentissage relues dans Accès et autorisations pour l'utiliser.",
    learningOffLateDetail:
      "Cette conversation a démarré sans apprentissage, et l'inscription ne peut plus changer. Démarrez une nouvelle conversation d'apprentissage pour recueillir des éléments et recevoir des propositions.",
    learningNotEnrolledHeadline: "Non inscrite",
    learningNotEnrolledDetail:
      "Cette conversation ne s'est pas inscrite au départ, et l'inscription ne peut plus changer. Démarrez une nouvelle conversation d'apprentissage pour recueillir des éléments et recevoir des propositions.",
    learningEnrolledHeadline: "Inscrite",
    learningEvidence: "Éléments recueillis",
    learningNoEvidence: "Aucun élément pour l'instant",
    learningWaiting: "En attente de votre relecture : {{count}}",
    learningNoneWaiting: "Aucune proposition en attente",
    startLearning: "Démarrer une nouvelle conversation d'apprentissage",
    startLearningHint:
      "Ouvre une conversation vide avec ce Bot, apprentissage activé. Rien n'est envoyé et cette conversation reste inchangée.",
    startLearningOpened:
      "Une nouvelle conversation vide est prête. Envoyez-y votre premier message pour commencer à apprendre.",
    startLearningPolicyOff:
      "L'apprentissage est désactivé pour ce Bot. Activez les Propositions d'apprentissage relues dans les réglages du Bot, puis réessayez.",
    startLearningFailed: "Impossible d'ouvrir une nouvelle conversation.",
    proposalsWaitingTitle: "En attente de votre relecture",
    proposalsHistoryTitle: "Historique",
    proposalsEmpty:
      "Aucune proposition d'apprentissage pour l'instant. Celles d'un agent attendent ici votre relecture.",
    proposalApprove: "Approuver",
    proposalReject: "Rejeter",
    decisionPending: "En attente",
    decisionApproved: "Approuvée",
    decisionRejected: "Rejetée",
    kindMemory: "Souvenir",
    kindSkill: "Brouillon de compétence",
    approveMemoryConsequence:
      "Approuver enregistre ce texte exact comme souvenir sur cet ordinateur. Rejeter n'enregistre rien.",
    approveSkillConsequence:
      "Approuver accepte seulement ce brouillon. L'appliquer ouvre le relecteur de compétences. Rejeter n'enregistre rien.",
  },
  ja: {
    researchSourcesNote:
      "ソースはエージェントが報告したものです。独立して検証された証拠ではなく、参考データとして扱ってください。",
    researchStartTitle: "リサーチタスクを開始",
    researchStartHint:
      "質問を入力します。トピック検索は最大3件、公開ソースのURLは最大5件まで追加できます。Amble は未送信のチャットにリクエストを準備し、確認して送信するのはあなたです。",
    researchSavedTitle: "保存済みのリサーチ",
    researchEmpty:
      "保存済みのリサーチはまだありません。上でタスクを開始してください。エージェントが記録したリサーチはここに表示されます。",
    researchShowDetails: "詳細を表示",
    researchHideDetails: "詳細を隠す",
    researchSourceCount: "ソース: {{count}}",
    researchSourcesHeading: "ソース（エージェントが報告した参考データ）",
    outcomeComplete: "完了",
    outcomePartial: "一部完了",
    outcomeFailed: "失敗",
    outcomeCancelled: "キャンセル",
    stateLoading: "記録を読み込み中…",
    stateDeniedHeadline: "これらの記録へのアクセスが拒否されました",
    stateDeniedNext:
      "この会話が Space への Bots アクセスを引き続き持っているか確認し、更新してください。",
    stateUnavailableHeadline: "記録を利用できません",
    stateUnavailableNext:
      "このコンピューターから応答がありません。オンラインで Amble が動作しているか確認し、更新してください。",
    stateStaleHeadline: "以前の記録を表示しています",
    stateStaleNext:
      "最新の更新に失敗したため、表示は古い可能性があります。更新して再試行してください。",
    stateFailedHeadline: "記録を読み込めませんでした",
    stateFailedNext: "何も変更されていません。更新して再試行してください。",
    memoryOffTitle: "メモリーはオフです",
    memoryOffDetail:
      "メモリーは初期状態でオフです。オフの間は、新しいセッションの開始時に何も保存も適用もされません。オンにするとメモリーを追加できますが、各メモリーはあなたが承認します。",
    memoryOnTitle: "メモリーはオンです",
    memoryOnDetail:
      "保存したメモリーは新しいセッションの開始時に適用されます。メモリーは「アクセスと権限」でオフにできます。",
    memoryTurnOn: "メモリーをオンにする",
    memoryWhat:
      "メモリーは、新しいセッションの開始時に適用される常設の事実です。このコンピューター上のこの Bot 用に保存されます。削除しても、過去の会話を取り消すことはできません。",
    memoryEmpty:
      "メモリーはまだありません。メモリーは、新しいセッションの開始時に適用される常設の事実です。各メモリーはあなたが承認し、エージェントは提案しかできません。",
    memoryLoading: "メモリーを読み込み中…",
    memoryNoMatch: "一致するメモリーはありません。",
    memorySearch: "メモリーを検索",
    memoryAddTitle: "メモリーを追加",
    memoryEditTitle: "メモリーを編集",
    memoryEditHint:
      "リビジョン {{revision}} を編集中です。保存時に、開いてから誰も変更していないことを最初に確認します。",
    memoryAdd: "メモリーを追加",
    memorySaveChanges: "変更を保存",
    memoryCancelEdit: "編集をキャンセル",
    memoryEdit: "編集",
    memoryRemove: "削除",
    memoryAdded: "メモリーを追加しました。",
    memorySaved: "メモリーを保存しました。",
    memorySavedTitle: "保存済みのメモリー（{{count}}）",
    memoryScope: "範囲: {{bot}}、このコンピューター上",
    removeConfirmTitle: "メモリーを削除しますか？",
    removeConfirmMessage:
      "この Bot で今後呼び出されなくなります。すでに送信したリクエストは各会話に残ります。",
    conflictTitle: "編集中にこのメモリーが変更されました",
    conflictChecking: "現在保存されている内容を確認中…",
    conflictBody:
      "別の変更が先に保存され、現在はリビジョン {{revision}} です。あなたのテキストは下のフォームに残っており、何も上書きされていません。",
    conflictGone:
      "保存の前にこのメモリーは削除されました。あなたのテキストは下のフォームに残っており、失われていません。",
    conflictSavedNow: "現在の保存内容:",
    conflictKeepMine: "自分のテキストを残す",
    conflictKeepNotice:
      "あなたのテキストを残し、最新バージョンを基にしました。内容を確認して「変更を保存」を選んでください。",
    conflictSaveAsNew: "自分のテキストを新しいメモリーとして保存",
    conflictSaveAsNewNotice:
      "あなたのテキストを新しいメモリーの下書きとして残しました。「メモリーを追加」を選ぶと保存されます。",
    conflictDismiss: "閉じる",
    conflictRemoveTitle: "削除する前にこのメモリーが変更されました",
    conflictRemoveBody:
      "現在はリビジョン {{revision}} のため、削除されませんでした。現在の内容を確認し、それでも削除したい場合はもう一度削除してください。",
    conflictRemoveGone:
      "このメモリーはすでに削除されています。これ以上の操作は不要です。",
    conflictReview: "保存済みのメモリーを確認",
    learningLoading: "学習の状態を読み込み中…",
    learningUnavailableHeadline: "学習の状態を取得できません",
    learningUnavailableDetail:
      "この会話の記録を読み込めませんでした。更新して再試行してください。",
    learningHostHeadline: "このコンピューターでは学習を利用できません",
    learningHostDetail:
      "このコンピューターは会話が新しいことを確認できないため、会話を学習に登録できません。このコンピューターの Amble を更新するか再接続してから、新しい学習用の会話を始めてください。",
    learningOffHeadline: "学習はオフです",
    learningOffEnrolledDetail:
      "使うには「アクセスと権限」で確認済みの学習提案を許可してください。",
    learningOffLateDetail:
      "この会話は学習なしで始まり、登録は後から変更できません。新しい学習用の会話を始めると、根拠の収集と提案の受け取りができます。",
    learningNotEnrolledHeadline: "未登録",
    learningNotEnrolledDetail:
      "この会話は開始時に登録されず、登録は後から変更できません。新しい学習用の会話を始めると、根拠の収集と提案の受け取りができます。",
    learningEnrolledHeadline: "登録済み",
    learningEvidence: "根拠を収集済み",
    learningNoEvidence: "根拠はまだありません",
    learningWaiting: "確認待ち: {{count}}件",
    learningNoneWaiting: "待機中の提案はありません",
    startLearning: "新しい学習用の会話を始める",
    startLearningHint:
      "学習をオンにしたこの Bot との空の会話を開きます。何も送信されず、この会話は変更されません。",
    startLearningOpened:
      "新しい空の会話を用意しました。最初のメッセージをそこで送信すると学習が始まります。",
    startLearningPolicyOff:
      "この Bot では学習がオフです。Bot の設定で確認済みの学習提案をオンにして、もう一度お試しください。",
    startLearningFailed: "新しい会話を開けませんでした。",
    proposalsWaitingTitle: "確認待ち",
    proposalsHistoryTitle: "履歴",
    proposalsEmpty:
      "学習提案はまだありません。エージェントの提案はここで確認を待ちます。",
    proposalApprove: "承認",
    proposalReject: "却下",
    decisionPending: "待機中",
    decisionApproved: "承認済み",
    decisionRejected: "却下済み",
    kindMemory: "メモリー",
    kindSkill: "スキルの下書き",
    approveMemoryConsequence:
      "承認すると、このテキストそのままがこのコンピューターにメモリーとして保存されます。却下しても何も保存されません。",
    approveSkillConsequence:
      "承認はこの下書きを受け入れるだけです。適用するとスキルのレビューが開きます。却下しても何も保存されません。",
  },
  ko: {
    researchSourcesNote:
      "출처는 에이전트가 보고한 것입니다. 독립적으로 검증된 증거가 아니라 참고 자료로 다루세요.",
    researchStartTitle: "조사 작업 시작",
    researchStartHint:
      "질문을 입력하세요. 주제 검색어는 최대 3개, 공개 출처 URL은 최대 5개까지 추가할 수 있습니다. Amble은 아직 보내지 않은 채팅에 요청을 준비하며, 검토하고 보내는 것은 직접 하세요.",
    researchSavedTitle: "저장된 조사",
    researchEmpty:
      "저장된 조사가 아직 없습니다. 위에서 작업을 시작하세요. 에이전트가 기록한 조사가 여기에 표시됩니다.",
    researchShowDetails: "자세히 보기",
    researchHideDetails: "자세히 숨기기",
    researchSourceCount: "출처: {{count}}",
    researchSourcesHeading: "출처 (에이전트가 보고한 참고 자료)",
    outcomeComplete: "완료",
    outcomePartial: "부분 완료",
    outcomeFailed: "실패",
    outcomeCancelled: "취소됨",
    stateLoading: "기록을 불러오는 중…",
    stateDeniedHeadline: "이 기록에 대한 접근이 거부되었습니다",
    stateDeniedNext:
      "이 대화가 해당 Space에 대한 Bots 접근 권한을 아직 가지고 있는지 확인한 뒤 새로고침하세요.",
    stateUnavailableHeadline: "기록을 사용할 수 없습니다",
    stateUnavailableNext:
      "이 컴퓨터가 응답하지 않았습니다. 온라인 상태이고 Amble이 실행 중인지 확인한 뒤 새로고침하세요.",
    stateStaleHeadline: "이전 기록을 표시하고 있습니다",
    stateStaleNext:
      "최근 새로고침에 실패하여 표시된 내용이 오래되었을 수 있습니다. 새로고침하여 다시 시도하세요.",
    stateFailedHeadline: "기록을 불러오지 못했습니다",
    stateFailedNext: "변경된 것은 없습니다. 새로고침하여 다시 시도하세요.",
    memoryOffTitle: "메모리가 꺼져 있습니다",
    memoryOffDetail:
      "메모리는 기본적으로 꺼져 있습니다. 꺼져 있는 동안에는 새 세션을 시작할 때 아무것도 저장되거나 적용되지 않습니다. 켜면 메모리를 추가할 수 있으며, 각 메모리는 직접 승인합니다.",
    memoryOnTitle: "메모리가 켜져 있습니다",
    memoryOnDetail:
      "저장된 메모리는 새 세션을 시작할 때 적용됩니다. 접근 및 권한에서 메모리를 끌 수 있습니다.",
    memoryTurnOn: "메모리 켜기",
    memoryWhat:
      "메모리는 새 세션을 시작할 때 적용되는 고정된 사실입니다. 이 컴퓨터에 이 Bot용으로 저장됩니다. 메모리를 삭제해도 이미 진행된 대화는 되돌릴 수 없습니다.",
    memoryEmpty:
      "아직 메모리가 없습니다. 메모리는 새 세션을 시작할 때 적용되는 고정된 사실입니다. 각 메모리는 직접 승인하며, 에이전트는 제안만 할 수 있습니다.",
    memoryLoading: "메모리를 불러오는 중…",
    memoryNoMatch: "일치하는 메모리가 없습니다.",
    memorySearch: "메모리 검색",
    memoryAddTitle: "메모리 추가",
    memoryEditTitle: "메모리 편집",
    memoryEditHint:
      "리비전 {{revision}}을(를) 편집 중입니다. 저장하기 전에 연 이후 누군가 변경하지 않았는지 먼저 확인합니다.",
    memoryAdd: "메모리 추가",
    memorySaveChanges: "변경 사항 저장",
    memoryCancelEdit: "편집 취소",
    memoryEdit: "편집",
    memoryRemove: "삭제",
    memoryAdded: "메모리를 추가했습니다.",
    memorySaved: "메모리를 저장했습니다.",
    memorySavedTitle: "저장된 메모리 ({{count}})",
    memoryScope: "범위: {{bot}}, 이 컴퓨터",
    removeConfirmTitle: "메모리를 삭제할까요?",
    removeConfirmMessage:
      "이 Bot에서 앞으로 더 이상 불러오지 않습니다. 이미 보낸 요청은 해당 대화에 남습니다.",
    conflictTitle: "편집하는 동안 이 메모리가 변경되었습니다",
    conflictChecking: "현재 저장된 내용을 확인하는 중…",
    conflictBody:
      "다른 변경 사항이 먼저 저장되어 현재 리비전 {{revision}}입니다. 내 텍스트는 아래 양식에 그대로 있으며 아무것도 덮어쓰지 않았습니다.",
    conflictGone:
      "저장하기 전에 이 메모리가 삭제되었습니다. 내 텍스트는 아래 양식에 그대로 있으며 잃은 것은 없습니다.",
    conflictSavedNow: "현재 저장된 내용:",
    conflictKeepMine: "내 텍스트 유지",
    conflictKeepNotice:
      "내 텍스트를 유지하고 최신 버전을 기준으로 합니다. 확인한 뒤 변경 사항 저장을 선택하세요.",
    conflictSaveAsNew: "내 텍스트를 새 메모리로 저장",
    conflictSaveAsNewNotice:
      "내 텍스트를 새 메모리 초안으로 유지했습니다. 저장하려면 메모리 추가를 선택하세요.",
    conflictDismiss: "닫기",
    conflictRemoveTitle: "삭제하기 전에 이 메모리가 변경되었습니다",
    conflictRemoveBody:
      "현재 리비전 {{revision}}이므로 삭제되지 않았습니다. 현재 버전을 확인한 뒤 계속 삭제하려면 다시 삭제하세요.",
    conflictRemoveGone: "이 메모리는 이미 삭제되었습니다. 더 할 일은 없습니다.",
    conflictReview: "저장된 메모리 검토",
    learningLoading: "학습 상태를 불러오는 중…",
    learningUnavailableHeadline: "학습 상태를 확인할 수 없습니다",
    learningUnavailableDetail:
      "이 대화의 기록을 불러오지 못했습니다. 새로고침하여 다시 시도하세요.",
    learningHostHeadline: "이 컴퓨터에서는 학습을 사용할 수 없습니다",
    learningHostDetail:
      "이 컴퓨터는 대화가 새 대화인지 확인할 수 없어 대화를 학습에 등록할 수 없습니다. 이 컴퓨터의 Amble을 업데이트하거나 다시 연결한 뒤 새 학습 대화를 시작하세요.",
    learningOffHeadline: "학습이 꺼져 있습니다",
    learningOffEnrolledDetail:
      "사용하려면 접근 및 권한에서 검토된 학습 제안을 허용하세요.",
    learningOffLateDetail:
      "이 대화는 학습 없이 시작되었고 등록은 나중에 바꿀 수 없습니다. 새 학습 대화를 시작하면 근거를 수집하고 제안을 받을 수 있습니다.",
    learningNotEnrolledHeadline: "등록되지 않음",
    learningNotEnrolledDetail:
      "이 대화는 시작할 때 등록되지 않았고 등록은 나중에 바꿀 수 없습니다. 새 학습 대화를 시작하면 근거를 수집하고 제안을 받을 수 있습니다.",
    learningEnrolledHeadline: "등록됨",
    learningEvidence: "근거 수집됨",
    learningNoEvidence: "아직 근거가 없습니다",
    learningWaiting: "검토 대기 중: {{count}}",
    learningNoneWaiting: "대기 중인 제안 없음",
    startLearning: "새 학습 대화 시작",
    startLearningHint:
      "학습을 켠 상태로 이 Bot과의 빈 대화를 엽니다. 아무것도 전송되지 않으며 이 대화는 그대로입니다.",
    startLearningOpened:
      "새 빈 대화가 준비되었습니다. 그곳에서 첫 메시지를 보내 학습을 시작하세요.",
    startLearningPolicyOff:
      "이 Bot은 학습이 꺼져 있습니다. Bot 설정에서 검토된 학습 제안을 켠 뒤 다시 시도하세요.",
    startLearningFailed: "새 대화를 열지 못했습니다.",
    proposalsWaitingTitle: "검토 대기 중",
    proposalsHistoryTitle: "기록",
    proposalsEmpty:
      "아직 학습 제안이 없습니다. 에이전트가 만든 제안은 여기에서 검토를 기다립니다.",
    proposalApprove: "승인",
    proposalReject: "거절",
    decisionPending: "대기 중",
    decisionApproved: "승인됨",
    decisionRejected: "거절됨",
    kindMemory: "메모리",
    kindSkill: "스킬 초안",
    approveMemoryConsequence:
      "승인하면 이 텍스트가 그대로 이 컴퓨터에 메모리로 저장됩니다. 거절하면 아무것도 저장되지 않습니다.",
    approveSkillConsequence:
      "승인은 이 초안을 수락하기만 합니다. 적용하면 스킬 검토가 열립니다. 거절하면 아무것도 저장되지 않습니다.",
  },
  "pt-BR": {
    researchSourcesNote:
      "As fontes são informadas pelo agente. Trate-as como dados de referência, não como prova verificada de forma independente.",
    researchStartTitle: "Iniciar uma tarefa de pesquisa",
    researchStartHint:
      "Faça uma pergunta. Você pode adicionar até três consultas de tópico e até cinco URLs de fontes públicas. O Amble prepara a solicitação no seu chat não enviado; você revisa e envia.",
    researchSavedTitle: "Pesquisas salvas",
    researchEmpty:
      "Ainda não há pesquisas salvas. Inicie uma tarefa acima; as pesquisas que um agente registra aparecem aqui.",
    researchShowDetails: "Mostrar detalhes",
    researchHideDetails: "Ocultar detalhes",
    researchSourceCount: "Fontes: {{count}}",
    researchSourcesHeading:
      "Fontes (dados de referência informados pelo agente)",
    outcomeComplete: "Concluída",
    outcomePartial: "Parcial",
    outcomeFailed: "Falhou",
    outcomeCancelled: "Cancelada",
    stateLoading: "Carregando registros…",
    stateDeniedHeadline: "O acesso a estes registros foi negado",
    stateDeniedNext:
      "Verifique se esta conversa ainda tem acesso do Bots ao seu Espaço e atualize.",
    stateUnavailableHeadline: "Os registros estão indisponíveis",
    stateUnavailableNext:
      "Este computador não respondeu. Verifique se ele está online e executando o Amble e atualize.",
    stateStaleHeadline: "Mostrando registros anteriores",
    stateStaleNext:
      "A última atualização falhou, então o que você vê pode estar desatualizado. Atualize para tentar de novo.",
    stateFailedHeadline: "Não foi possível carregar os registros",
    stateFailedNext: "Nada foi alterado. Atualize para tentar de novo.",
    memoryOffTitle: "A memória está desativada",
    memoryOffDetail:
      "A memória vem desativada por padrão. Enquanto estiver assim, nada é salvo nem aplicado no início de novas sessões. Ao ativá-la, você pode adicionar memórias; você continua aprovando cada uma.",
    memoryOnTitle: "A memória está ativada",
    memoryOnDetail:
      "As memórias salvas são aplicadas no início de novas sessões. Você pode desativar a memória em Acesso e permissões.",
    memoryTurnOn: "Ativar a memória",
    memoryWhat:
      "Uma memória é um fato permanente aplicado no início de novas sessões. Ela é salva neste computador para este Bot. Remover uma não desfaz conversas passadas.",
    memoryEmpty:
      "Ainda não há memórias. Uma memória é um fato permanente aplicado no início de novas sessões. Você aprova cada uma; os agentes só podem propor.",
    memoryLoading: "Carregando memórias…",
    memoryNoMatch: "Nenhuma memória corresponde.",
    memorySearch: "Pesquisar memórias",
    memoryAddTitle: "Adicionar uma memória",
    memoryEditTitle: "Editar memória",
    memoryEditHint:
      "Você está editando a revisão {{revision}}. Ao salvar, primeiro se verifica se ninguém a alterou desde que você a abriu.",
    memoryAdd: "Adicionar memória",
    memorySaveChanges: "Salvar alterações",
    memoryCancelEdit: "Cancelar edição",
    memoryEdit: "Editar",
    memoryRemove: "Remover",
    memoryAdded: "Memória adicionada.",
    memorySaved: "Memória salva.",
    memorySavedTitle: "Memórias salvas ({{count}})",
    memoryScope: "Escopo: {{bot}}, neste computador",
    removeConfirmTitle: "Remover a memória?",
    removeConfirmMessage:
      "Isso interrompe seu uso futuro para este Bot. As solicitações já enviadas permanecem em suas conversas.",
    conflictTitle: "Esta memória mudou enquanto você a editava",
    conflictChecking: "Verificando o que está salvo agora…",
    conflictBody:
      "Outra alteração foi salva primeiro e agora é a revisão {{revision}}. Seu texto continua no formulário abaixo e nada foi sobrescrito.",
    conflictGone:
      "Esta memória foi removida antes do seu salvamento. Seu texto continua no formulário abaixo e nada se perdeu.",
    conflictSavedNow: "Salvo agora:",
    conflictKeepMine: "Manter meu texto",
    conflictKeepNotice:
      "Seu texto foi mantido e agora parte da versão mais recente. Revise e escolha Salvar alterações.",
    conflictSaveAsNew: "Salvar o meu como nova memória",
    conflictSaveAsNewNotice:
      "Seu texto foi mantido como rascunho de uma nova memória. Escolha Adicionar memória para salvá-lo.",
    conflictDismiss: "Dispensar",
    conflictRemoveTitle: "Esta memória mudou antes de ser removida",
    conflictRemoveBody:
      "Agora é a revisão {{revision}}, então ela não foi removida. Revise a versão atual e remova de novo se ainda quiser.",
    conflictRemoveGone:
      "Esta memória já havia sido removida. Não há mais nada a fazer.",
    conflictReview: "Revisar memórias salvas",
    learningLoading: "Carregando o status do aprendizado…",
    learningUnavailableHeadline: "Status do aprendizado indisponível",
    learningUnavailableDetail:
      "Não foi possível carregar os registros desta conversa. Atualize para tentar de novo.",
    learningHostHeadline: "O aprendizado não está disponível neste computador",
    learningHostDetail:
      "Este computador não conseguiu confirmar que uma conversa é nova, então não pode inscrever conversas no aprendizado. Atualize o Amble neste computador ou reconecte-o e inicie uma nova conversa de aprendizado.",
    learningOffHeadline: "O aprendizado está desativado",
    learningOffEnrolledDetail:
      "Permita Propostas de aprendizado revisadas em Acesso e permissões para usá-lo.",
    learningOffLateDetail:
      "Esta conversa começou sem aprendizado e a inscrição não pode mudar depois. Inicie uma nova conversa de aprendizado para coletar evidências e receber propostas.",
    learningNotEnrolledHeadline: "Não inscrita",
    learningNotEnrolledDetail:
      "Esta conversa não foi inscrita ao começar e a inscrição não pode mudar depois. Inicie uma nova conversa de aprendizado para coletar evidências e receber propostas.",
    learningEnrolledHeadline: "Inscrita",
    learningEvidence: "Evidências coletadas",
    learningNoEvidence: "Ainda sem evidências",
    learningWaiting: "Aguardando sua revisão: {{count}}",
    learningNoneWaiting: "Nenhuma proposta aguardando",
    startLearning: "Iniciar uma nova conversa de aprendizado",
    startLearningHint:
      "Abre uma conversa vazia com este Bot com o aprendizado ativado. Nada é enviado e esta conversa não muda.",
    startLearningOpened:
      "Uma nova conversa vazia está pronta. Envie lá a sua primeira mensagem para começar a aprender.",
    startLearningPolicyOff:
      "O aprendizado está desativado para este Bot. Ative Propostas de aprendizado revisadas nas configurações do Bot e tente de novo.",
    startLearningFailed: "Não foi possível abrir uma nova conversa.",
    proposalsWaitingTitle: "Aguardando sua revisão",
    proposalsHistoryTitle: "Histórico",
    proposalsEmpty:
      "Ainda não há propostas de aprendizado. As que um agente faz aguardam aqui a sua revisão.",
    proposalApprove: "Aprovar",
    proposalReject: "Rejeitar",
    decisionPending: "Aguardando",
    decisionApproved: "Aprovada",
    decisionRejected: "Rejeitada",
    kindMemory: "Memória",
    kindSkill: "Rascunho de habilidade",
    approveMemoryConsequence:
      "Aprovar salva este texto exato como memória neste computador. Rejeitar não salva nada.",
    approveSkillConsequence:
      "Aprovar apenas aceita este rascunho. Aplicá-lo abre o revisor de habilidades. Rejeitar não salva nada.",
  },
  ru: {
    researchSourcesNote:
      "Источники сообщает агент. Считайте их справочными данными, а не независимо проверенным доказательством.",
    researchStartTitle: "Начать исследовательскую задачу",
    researchStartHint:
      "Задайте вопрос. Можно добавить до трёх тематических запросов и до пяти URL публичных источников. Amble подготовит запрос в вашем неотправленном чате; вы проверяете и отправляете его сами.",
    researchSavedTitle: "Сохранённые исследования",
    researchEmpty:
      "Сохранённых исследований пока нет. Начните задачу выше; исследования, которые записывает агент, появятся здесь.",
    researchShowDetails: "Показать подробности",
    researchHideDetails: "Скрыть подробности",
    researchSourceCount: "Источников: {{count}}",
    researchSourcesHeading: "Источники (справочные данные, сообщённые агентом)",
    outcomeComplete: "Завершено",
    outcomePartial: "Частично",
    outcomeFailed: "Не удалось",
    outcomeCancelled: "Отменено",
    stateLoading: "Загрузка записей…",
    stateDeniedHeadline: "Доступ к этим записям запрещён",
    stateDeniedNext:
      "Проверьте, что у этого разговора по-прежнему есть доступ Bots к его Пространству, и обновите.",
    stateUnavailableHeadline: "Записи недоступны",
    stateUnavailableNext:
      "Этот компьютер не ответил. Проверьте, что он в сети и Amble запущен, затем обновите.",
    stateStaleHeadline: "Показаны более ранние записи",
    stateStaleNext:
      "Последнее обновление не удалось, поэтому показанное может быть устаревшим. Обновите, чтобы повторить.",
    stateFailedHeadline: "Не удалось загрузить записи",
    stateFailedNext: "Ничего не изменилось. Обновите, чтобы повторить.",
    memoryOffTitle: "Память выключена",
    memoryOffDetail:
      "По умолчанию память выключена. Пока она выключена, в начале новых сеансов ничего не сохраняется и не применяется. Если включить её, вы сможете добавлять воспоминания; каждое по-прежнему одобряете вы.",
    memoryOnTitle: "Память включена",
    memoryOnDetail:
      "Сохранённые воспоминания применяются в начале новых сеансов. Память можно выключить в разделе «Доступ и разрешения».",
    memoryTurnOn: "Включить память",
    memoryWhat:
      "Воспоминание — это постоянный факт, применяемый в начале новых сеансов. Оно хранится на этом компьютере для этого Bot. Удаление не отменяет прошлые разговоры.",
    memoryEmpty:
      "Воспоминаний пока нет. Воспоминание — это постоянный факт, применяемый в начале новых сеансов. Каждое одобряете вы; агенты могут только предлагать.",
    memoryLoading: "Загрузка воспоминаний…",
    memoryNoMatch: "Подходящих воспоминаний нет.",
    memorySearch: "Поиск воспоминаний",
    memoryAddTitle: "Добавить воспоминание",
    memoryEditTitle: "Изменить воспоминание",
    memoryEditHint:
      "Вы редактируете версию {{revision}}. Перед сохранением проверяется, что с момента открытия её никто не менял.",
    memoryAdd: "Добавить воспоминание",
    memorySaveChanges: "Сохранить изменения",
    memoryCancelEdit: "Отменить редактирование",
    memoryEdit: "Изменить",
    memoryRemove: "Удалить",
    memoryAdded: "Воспоминание добавлено.",
    memorySaved: "Воспоминание сохранено.",
    memorySavedTitle: "Сохранённые воспоминания ({{count}})",
    memoryScope: "Область: {{bot}}, на этом компьютере",
    removeConfirmTitle: "Удалить воспоминание?",
    removeConfirmMessage:
      "Этот Bot больше не будет его использовать. Уже отправленные запросы остаются в своих разговорах.",
    conflictTitle: "Это воспоминание изменилось, пока вы его редактировали",
    conflictChecking: "Проверяем, что сохранено сейчас…",
    conflictBody:
      "Другое изменение сохранилось раньше, теперь это версия {{revision}}. Ваш текст остался в форме ниже, ничего не перезаписано.",
    conflictGone:
      "Это воспоминание было удалено до вашего сохранения. Ваш текст остался в форме ниже, ничего не потеряно.",
    conflictSavedNow: "Сейчас сохранено:",
    conflictKeepMine: "Оставить мой текст",
    conflictKeepNotice:
      "Ваш текст сохранён и теперь основан на последней версии. Проверьте его и выберите «Сохранить изменения».",
    conflictSaveAsNew: "Сохранить мой текст как новое воспоминание",
    conflictSaveAsNewNotice:
      "Ваш текст сохранён как черновик нового воспоминания. Выберите «Добавить воспоминание», чтобы сохранить его.",
    conflictDismiss: "Закрыть",
    conflictRemoveTitle: "Это воспоминание изменилось до удаления",
    conflictRemoveBody:
      "Теперь это версия {{revision}}, поэтому оно не удалено. Просмотрите текущую версию и удалите снова, если всё ещё хотите.",
    conflictRemoveGone:
      "Это воспоминание уже удалено. Больше ничего делать не нужно.",
    conflictReview: "Просмотреть сохранённые воспоминания",
    learningLoading: "Загрузка состояния обучения…",
    learningUnavailableHeadline: "Состояние обучения недоступно",
    learningUnavailableDetail:
      "Не удалось загрузить записи этого разговора. Обновите, чтобы повторить.",
    learningHostHeadline: "Обучение недоступно на этом компьютере",
    learningHostDetail:
      "Этот компьютер не смог подтвердить, что разговор новый, поэтому не может зачислять разговоры в обучение. Обновите Amble на этом компьютере или переподключите его, затем начните новый разговор для обучения.",
    learningOffHeadline: "Обучение выключено",
    learningOffEnrolledDetail:
      "Чтобы использовать его, разрешите «Проверяемые предложения обучения» в разделе «Доступ и разрешения».",
    learningOffLateDetail:
      "Этот разговор начался без обучения, а зачисление позже изменить нельзя. Начните новый разговор для обучения, чтобы собирать подтверждения и получать предложения.",
    learningNotEnrolledHeadline: "Не зачислен",
    learningNotEnrolledDetail:
      "Этот разговор не был зачислен при запуске, а зачисление позже изменить нельзя. Начните новый разговор для обучения, чтобы собирать подтверждения и получать предложения.",
    learningEnrolledHeadline: "Зачислен",
    learningEvidence: "Подтверждения собраны",
    learningNoEvidence: "Подтверждений пока нет",
    learningWaiting: "Ждут вашей проверки: {{count}}",
    learningNoneWaiting: "Нет ожидающих предложений",
    startLearning: "Начать новый разговор для обучения",
    startLearningHint:
      "Открывает пустой разговор с этим Bot с включённым обучением. Ничего не отправляется, этот разговор не меняется.",
    startLearningOpened:
      "Новый пустой разговор готов. Отправьте там первое сообщение, чтобы начать обучение.",
    startLearningPolicyOff:
      "Для этого Bot обучение выключено. Включите «Проверяемые предложения обучения» в настройках Bot и повторите.",
    startLearningFailed: "Не удалось открыть новый разговор.",
    proposalsWaitingTitle: "Ждут вашей проверки",
    proposalsHistoryTitle: "История",
    proposalsEmpty:
      "Предложений обучения пока нет. Предложения агента ждут здесь вашей проверки.",
    proposalApprove: "Одобрить",
    proposalReject: "Отклонить",
    decisionPending: "Ожидает",
    decisionApproved: "Одобрено",
    decisionRejected: "Отклонено",
    kindMemory: "Воспоминание",
    kindSkill: "Черновик навыка",
    approveMemoryConsequence:
      "Одобрение сохранит именно этот текст как воспоминание на этом компьютере. Отклонение ничего не сохраняет.",
    approveSkillConsequence:
      "Одобрение лишь принимает этот черновик. Применение открывает проверку навыка. Отклонение ничего не сохраняет.",
  },
  uk: {
    researchSourcesNote:
      "Джерела повідомляє агент. Сприймайте їх як довідкові дані, а не як незалежно перевірений доказ.",
    researchStartTitle: "Почати дослідницьке завдання",
    researchStartHint:
      "Поставте запитання. Можна додати до трьох тематичних запитів і до п’яти URL публічних джерел. Amble підготує запит у вашому ненадісланому чаті; ви перевіряєте й надсилаєте його самі.",
    researchSavedTitle: "Збережені дослідження",
    researchEmpty:
      "Збережених досліджень поки немає. Почніть завдання вище; дослідження, які записує агент, з’являться тут.",
    researchShowDetails: "Показати подробиці",
    researchHideDetails: "Сховати подробиці",
    researchSourceCount: "Джерел: {{count}}",
    researchSourcesHeading: "Джерела (довідкові дані, повідомлені агентом)",
    outcomeComplete: "Завершено",
    outcomePartial: "Частково",
    outcomeFailed: "Не вдалося",
    outcomeCancelled: "Скасовано",
    stateLoading: "Завантаження записів…",
    stateDeniedHeadline: "Доступ до цих записів заборонено",
    stateDeniedNext:
      "Перевірте, що ця розмова все ще має доступ Bots до свого Простору, і оновіть.",
    stateUnavailableHeadline: "Записи недоступні",
    stateUnavailableNext:
      "Цей комп’ютер не відповів. Перевірте, що він у мережі й Amble запущено, потім оновіть.",
    stateStaleHeadline: "Показано ранніші записи",
    stateStaleNext:
      "Останнє оновлення не вдалося, тож побачене може бути застарілим. Оновіть, щоб повторити.",
    stateFailedHeadline: "Не вдалося завантажити записи",
    stateFailedNext: "Нічого не змінено. Оновіть, щоб повторити.",
    memoryOffTitle: "Пам’ять вимкнено",
    memoryOffDetail:
      "За замовчуванням пам’ять вимкнено. Поки вона вимкнена, на початку нових сеансів нічого не зберігається й не застосовується. Якщо її ввімкнути, можна додавати спогади; кожен із них ви все одно схвалюєте.",
    memoryOnTitle: "Пам’ять ввімкнено",
    memoryOnDetail:
      "Збережені спогади застосовуються на початку нових сеансів. Пам’ять можна вимкнути в розділі «Доступ і дозволи».",
    memoryTurnOn: "Увімкнути пам’ять",
    memoryWhat:
      "Спогад — це постійний факт, що застосовується на початку нових сеансів. Він зберігається на цьому комп’ютері для цього Bot. Видалення не скасовує минулих розмов.",
    memoryEmpty:
      "Спогадів поки немає. Спогад — це постійний факт, що застосовується на початку нових сеансів. Кожен схвалюєте ви; агенти можуть лише пропонувати.",
    memoryLoading: "Завантаження спогадів…",
    memoryNoMatch: "Відповідних спогадів немає.",
    memorySearch: "Пошук спогадів",
    memoryAddTitle: "Додати спогад",
    memoryEditTitle: "Редагувати спогад",
    memoryEditHint:
      "Ви редагуєте версію {{revision}}. Перед збереженням перевіряється, що відтоді, як ви її відкрили, ніхто її не змінював.",
    memoryAdd: "Додати спогад",
    memorySaveChanges: "Зберегти зміни",
    memoryCancelEdit: "Скасувати редагування",
    memoryEdit: "Редагувати",
    memoryRemove: "Видалити",
    memoryAdded: "Спогад додано.",
    memorySaved: "Спогад збережено.",
    memorySavedTitle: "Збережені спогади ({{count}})",
    memoryScope: "Область: {{bot}}, на цьому комп’ютері",
    removeConfirmTitle: "Видалити спогад?",
    removeConfirmMessage:
      "Цей Bot більше не використовуватиме його. Уже надіслані запити залишаються у своїх розмовах.",
    conflictTitle: "Цей спогад змінився, поки ви його редагували",
    conflictChecking: "Перевіряємо, що збережено зараз…",
    conflictBody:
      "Іншу зміну збережено раніше, тепер це версія {{revision}}. Ваш текст залишився у формі нижче, нічого не перезаписано.",
    conflictGone:
      "Цей спогад було видалено до вашого збереження. Ваш текст залишився у формі нижче, нічого не втрачено.",
    conflictSavedNow: "Зараз збережено:",
    conflictKeepMine: "Залишити мій текст",
    conflictKeepNotice:
      "Ваш текст збережено, і тепер він ґрунтується на найновішій версії. Перегляньте його й виберіть «Зберегти зміни».",
    conflictSaveAsNew: "Зберегти мій текст як новий спогад",
    conflictSaveAsNewNotice:
      "Ваш текст збережено як чернетку нового спогаду. Виберіть «Додати спогад», щоб зберегти його.",
    conflictDismiss: "Закрити",
    conflictRemoveTitle: "Цей спогад змінився до видалення",
    conflictRemoveBody:
      "Тепер це версія {{revision}}, тому його не видалено. Перегляньте поточну версію й видаліть знову, якщо все ще хочете.",
    conflictRemoveGone:
      "Цей спогад уже видалено. Більше нічого робити не потрібно.",
    conflictReview: "Переглянути збережені спогади",
    learningLoading: "Завантаження стану навчання…",
    learningUnavailableHeadline: "Стан навчання недоступний",
    learningUnavailableDetail:
      "Не вдалося завантажити записи цієї розмови. Оновіть, щоб повторити.",
    learningHostHeadline: "Навчання недоступне на цьому комп’ютері",
    learningHostDetail:
      "Цей комп’ютер не зміг підтвердити, що розмова нова, тому не може зараховувати розмови до навчання. Оновіть Amble на цьому комп’ютері або перепідключіть його, потім почніть нову розмову для навчання.",
    learningOffHeadline: "Навчання вимкнено",
    learningOffEnrolledDetail:
      "Щоб користуватися ним, дозвольте «Перевірені пропозиції навчання» в розділі «Доступ і дозволи».",
    learningOffLateDetail:
      "Ця розмова почалася без навчання, а зарахування пізніше змінити не можна. Почніть нову розмову для навчання, щоб збирати підтвердження й отримувати пропозиції.",
    learningNotEnrolledHeadline: "Не зараховано",
    learningNotEnrolledDetail:
      "Ця розмова не була зарахована під час запуску, а зарахування пізніше змінити не можна. Почніть нову розмову для навчання, щоб збирати підтвердження й отримувати пропозиції.",
    learningEnrolledHeadline: "Зараховано",
    learningEvidence: "Підтвердження зібрано",
    learningNoEvidence: "Підтверджень поки немає",
    learningWaiting: "Чекають вашої перевірки: {{count}}",
    learningNoneWaiting: "Немає пропозицій, що очікують",
    startLearning: "Почати нову розмову для навчання",
    startLearningHint:
      "Відкриває порожню розмову з цим Bot із увімкненим навчанням. Нічого не надсилається, ця розмова не змінюється.",
    startLearningOpened:
      "Нова порожня розмова готова. Надішліть там перше повідомлення, щоб почати навчання.",
    startLearningPolicyOff:
      "Для цього Bot навчання вимкнено. Увімкніть «Перевірені пропозиції навчання» в налаштуваннях Bot і спробуйте ще раз.",
    startLearningFailed: "Не вдалося відкрити нову розмову.",
    proposalsWaitingTitle: "Чекають вашої перевірки",
    proposalsHistoryTitle: "Історія",
    proposalsEmpty:
      "Пропозицій навчання поки немає. Пропозиції агента чекають тут на вашу перевірку.",
    proposalApprove: "Схвалити",
    proposalReject: "Відхилити",
    decisionPending: "Очікує",
    decisionApproved: "Схвалено",
    decisionRejected: "Відхилено",
    kindMemory: "Спогад",
    kindSkill: "Чернетка навички",
    approveMemoryConsequence:
      "Схвалення збереже саме цей текст як спогад на цьому комп’ютері. Відхилення нічого не зберігає.",
    approveSkillConsequence:
      "Схвалення лише приймає цю чернетку. Застосування відкриває перевірку навички. Відхилення нічого не зберігає.",
  },
  "zh-CN": {
    researchSourcesNote:
      "来源由代理报告。请将其视为参考数据，而不是经过独立验证的证据。",
    researchStartTitle: "开始研究任务",
    researchStartHint:
      "提出一个问题。可添加最多三个主题查询和最多五个公开来源网址。Amble 会在你尚未发送的聊天中准备好请求；由你检查并发送。",
    researchSavedTitle: "已保存的研究",
    researchEmpty:
      "还没有已保存的研究。请在上方开始任务；代理记录的研究会显示在这里。",
    researchShowDetails: "显示详情",
    researchHideDetails: "隐藏详情",
    researchSourceCount: "来源：{{count}}",
    researchSourcesHeading: "来源（代理报告的参考数据）",
    outcomeComplete: "已完成",
    outcomePartial: "部分完成",
    outcomeFailed: "失败",
    outcomeCancelled: "已取消",
    stateLoading: "正在加载记录…",
    stateDeniedHeadline: "访问这些记录被拒绝",
    stateDeniedNext: "请确认此对话仍拥有对其空间的 Bots 访问权限，然后刷新。",
    stateUnavailableHeadline: "记录不可用",
    stateUnavailableNext:
      "这台电脑没有响应。请确认它在线且 Amble 正在运行，然后刷新。",
    stateStaleHeadline: "正在显示较早的记录",
    stateStaleNext: "最近一次刷新失败，所见内容可能已过期。请刷新重试。",
    stateFailedHeadline: "无法加载记录",
    stateFailedNext: "没有任何更改。请刷新重试。",
    memoryOffTitle: "记忆已关闭",
    memoryOffDetail:
      "记忆默认关闭。关闭期间，新会话开始时不会保存或应用任何内容。开启后你可以添加记忆，每一条仍由你批准。",
    memoryOnTitle: "记忆已开启",
    memoryOnDetail:
      "已保存的记忆会在新会话开始时应用。你可以在“访问与权限”中关闭记忆。",
    memoryTurnOn: "开启记忆",
    memoryWhat:
      "记忆是在新会话开始时应用的长期事实。它保存在这台电脑上，仅用于此 Bot。删除记忆无法撤回过去的对话。",
    memoryEmpty:
      "还没有记忆。记忆是在新会话开始时应用的长期事实。每一条都由你批准；代理只能提出建议。",
    memoryLoading: "正在加载记忆…",
    memoryNoMatch: "没有匹配的记忆。",
    memorySearch: "搜索记忆",
    memoryAddTitle: "添加记忆",
    memoryEditTitle: "编辑记忆",
    memoryEditHint:
      "你正在编辑第 {{revision}} 版。保存时会先检查自你打开以来是否有人更改过它。",
    memoryAdd: "添加记忆",
    memorySaveChanges: "保存更改",
    memoryCancelEdit: "取消编辑",
    memoryEdit: "编辑",
    memoryRemove: "删除",
    memoryAdded: "记忆已添加。",
    memorySaved: "记忆已保存。",
    memorySavedTitle: "已保存的记忆（{{count}}）",
    memoryScope: "范围：{{bot}}，在这台电脑上",
    removeConfirmTitle: "删除此记忆？",
    removeConfirmMessage:
      "此 Bot 今后将不再调用它。已发送的请求仍保留在各自的对话中。",
    conflictTitle: "你编辑期间，这条记忆已被更改",
    conflictChecking: "正在检查当前保存的内容…",
    conflictBody:
      "另一项更改先被保存，现在是第 {{revision}} 版。你的文本仍在下方表单中，没有任何内容被覆盖。",
    conflictGone:
      "这条记忆在你保存之前已被删除。你的文本仍在下方表单中，没有丢失任何内容。",
    conflictSavedNow: "当前已保存：",
    conflictKeepMine: "保留我的文本",
    conflictKeepNotice:
      "已保留你的文本，并以最新版本为基础。请检查后选择“保存更改”。",
    conflictSaveAsNew: "将我的文本另存为新记忆",
    conflictSaveAsNewNotice:
      "已将你的文本保留为新记忆的草稿。选择“添加记忆”即可保存。",
    conflictDismiss: "关闭",
    conflictRemoveTitle: "这条记忆在删除前已被更改",
    conflictRemoveBody:
      "它现在是第 {{revision}} 版，因此没有被删除。请查看当前版本，如仍想删除请再次删除。",
    conflictRemoveGone: "这条记忆已被删除，无需再做任何操作。",
    conflictReview: "查看已保存的记忆",
    learningLoading: "正在加载学习状态…",
    learningUnavailableHeadline: "无法获取学习状态",
    learningUnavailableDetail: "无法加载此对话的记录。请刷新重试。",
    learningHostHeadline: "这台电脑上无法使用学习",
    learningHostDetail:
      "这台电脑无法确认对话是否为新对话，因此不能将对话加入学习。请更新这台电脑上的 Amble 或重新连接，然后开始新的学习对话。",
    learningOffHeadline: "学习已关闭",
    learningOffEnrolledDetail:
      "请在“访问与权限”中允许“经审核的学习建议”后再使用。",
    learningOffLateDetail:
      "此对话开始时未启用学习，且加入状态之后无法更改。请开始新的学习对话，以收集依据并接收建议。",
    learningNotEnrolledHeadline: "未加入",
    learningNotEnrolledDetail:
      "此对话开始时未加入学习，且加入状态之后无法更改。请开始新的学习对话，以收集依据并接收建议。",
    learningEnrolledHeadline: "已加入",
    learningEvidence: "已收集依据",
    learningNoEvidence: "暂无依据",
    learningWaiting: "等待你审核：{{count}}",
    learningNoneWaiting: "没有等待中的建议",
    startLearning: "开始新的学习对话",
    startLearningHint:
      "打开与此 Bot 的空白对话并开启学习。不会发送任何内容，当前对话也不会改变。",
    startLearningOpened: "新的空白对话已就绪。请在那里发送第一条消息开始学习。",
    startLearningPolicyOff:
      "此 Bot 的学习已关闭。请在 Bot 设置中开启“经审核的学习建议”，然后重试。",
    startLearningFailed: "无法打开新对话。",
    proposalsWaitingTitle: "等待你审核",
    proposalsHistoryTitle: "历史",
    proposalsEmpty: "还没有学习建议。代理提出的建议会在这里等待你审核。",
    proposalApprove: "批准",
    proposalReject: "拒绝",
    decisionPending: "等待中",
    decisionApproved: "已批准",
    decisionRejected: "已拒绝",
    kindMemory: "记忆",
    kindSkill: "技能草稿",
    approveMemoryConsequence:
      "批准会将这段文本原样保存为这台电脑上的记忆。拒绝不会保存任何内容。",
    approveSkillConsequence:
      "批准只是接受此草稿。应用时会打开技能审核。拒绝不会保存任何内容。",
  },
  de: {
    researchSourcesNote:
      "Quellen werden vom Agenten angegeben. Behandeln Sie sie als Referenzdaten und nicht als unabhängig überprüften Beweis.",
    researchStartTitle: "Starten Sie eine Forschungsaufgabe",
    researchStartHint:
      "Eine Frage stellen. Sie können bis zu drei Themenabfragen und bis zu fünf öffentliche Quellen URLs hinzufügen. Amble bereitet die Anfrage in Ihrem nicht gesendeten Chat vor; Sie überprüfen und senden es.",
    researchSavedTitle: "Gespeicherte Recherche",
    researchEmpty:
      "Noch keine gespeicherte Recherche. Starten Sie oben eine Aufgabe. Die Recherche zu den Aufzeichnungen eines Agenten erscheint hier.",
    researchShowDetails: "Details anzeigen",
    researchHideDetails: "Details ausblenden",
    researchSourceCount: "Quellen: {{count}}",
    researchSourcesHeading: "Quellen (vom Agenten gemeldete Referenzdaten)",
    outcomeComplete: "Vollständig",
    outcomePartial: "Teilweise",
    outcomeFailed: "fehlgeschlagen",
    outcomeCancelled: "Abgebrochen",
    stateLoading: "Datensätze werden geladen…",
    stateDeniedHeadline:
      "Der Zugriff auf diese Aufzeichnungen wurde verweigert",
    stateDeniedNext:
      "Überprüfen Sie, ob diese Konversation noch Bots Zugriff auf ihre Space hat, und aktualisieren Sie sie dann.",
    stateUnavailableHeadline: "Datensätze sind nicht verfügbar",
    stateUnavailableNext:
      "Dieser Computer hat nicht geantwortet. Überprüfen Sie, ob es online ist und ausgeführt wird Amble, und aktualisieren Sie es dann.",
    stateStaleHeadline: "Zeigt Aufzeichnungen von früher",
    stateStaleNext:
      "Die letzte Aktualisierung ist fehlgeschlagen. Das, was Sie sehen, ist möglicherweise veraltet. Aktualisieren Sie, um es erneut zu versuchen.",
    stateFailedHeadline: "Datensätze konnten nicht geladen werden",
    stateFailedNext:
      "Es wurde nichts geändert. Aktualisieren Sie, um es erneut zu versuchen.",
    memoryOffTitle: "Der Speicher ist ausgeschaltet",
    memoryOffDetail:
      "Der Speicher ist standardmäßig deaktiviert. Solange es deaktiviert ist, wird beim Start neuer Sitzungen nichts gespeichert oder angewendet. Wenn Sie es einschalten, können Sie Erinnerungen hinzufügen. Sie genehmigen immer noch jeden einzelnen.",
    memoryOnTitle: "Der Speicher ist aktiviert",
    memoryOnDetail:
      "Gespeicherte Erinnerungen werden zu Beginn neuer Sitzungen angewendet. Sie können den Speicher unter Zugriff und Berechtigungen deaktivieren.",
    memoryTurnOn: "Speicher einschalten",
    memoryWhat:
      "Eine Erinnerung ist eine ständige Tatsache, die zu Beginn neuer Sitzungen angewendet wird. Es wird hierfür auf diesem Computer gespeichert Bot. Durch das Entfernen können vergangene Konversationen nicht rückgängig gemacht werden.",
    memoryEmpty:
      "Noch keine Erinnerungen. Eine Erinnerung ist eine ständige Tatsache, die zu Beginn neuer Sitzungen angewendet wird. Sie genehmigen jeden einzelnen; Agenten können nur Vorschläge machen.",
    memoryLoading: "Erinnerungen werden geladen…",
    memoryNoMatch: "Keine Erinnerungen stimmen überein.",
    memorySearch: "Erinnerungen suchen",
    memoryAddTitle: "Fügen Sie eine Erinnerung hinzu",
    memoryEditTitle: "Speicher bearbeiten",
    memoryEditHint:
      "Sie bearbeiten Revision {{revision}}. Beim ersten Speichern wird sichergestellt, dass seit dem Öffnen niemand Änderungen vorgenommen hat.",
    memoryAdd: "Speicher hinzufügen",
    memorySaveChanges: "Änderungen sichern",
    memoryCancelEdit: "Bearbeitung abbrechen",
    memoryEdit: "Bearbeiten",
    memoryRemove: "Entfernen",
    memoryAdded: "Speicher hinzugefügt.",
    memorySaved: "Speicher gespeichert.",
    memorySavedTitle: "Gespeicherte Erinnerungen ({{count}})",
    memoryScope: "Geltungsbereich: {{bot}}, auf diesem Computer",
    removeConfirmTitle: "Speicher entfernen?",
    removeConfirmMessage:
      "Dadurch wird der zukünftige Rückruf für dieses Bot gestoppt. Zuvor gesendete Anfragen bleiben in ihren Konversationen erhalten.",
    conflictTitle: "Diese Erinnerung hat sich während der Bearbeitung geändert",
    conflictChecking: "Überprüfen Sie, was jetzt gespeichert ist ...",
    conflictBody:
      "Eine weitere Änderung wurde zuerst gespeichert und ist nun Revision {{revision}}. Ihr Text befindet sich immer noch in der untenstehenden Form und es wurde nichts überschrieben.",
    conflictGone:
      "Dieser Speicher wurde vor dem Speichern entfernt. Ihr Text befindet sich immer noch in der untenstehenden Form und es ist nichts verloren gegangen.",
    conflictSavedNow: "Jetzt gespeichert:",
    conflictKeepMine: "Behalte meinen Text",
    conflictKeepNotice:
      "Ihr Text bleibt erhalten und baut nun auf der neuesten Version auf. Überprüfen Sie es und wählen Sie dann „Änderungen speichern“.",
    conflictSaveAsNew: "Speichern Sie meine als neue Erinnerung",
    conflictSaveAsNewNotice:
      "Ihr Text bleibt als neuer Speicherentwurf erhalten. Wählen Sie Speicher hinzufügen, um es zu speichern.",
    conflictDismiss: "Schließen",
    conflictRemoveTitle:
      "Dieser Speicher hat sich geändert, bevor er entfernt wurde",
    conflictRemoveBody:
      "Es ist jetzt Revision {{revision}} und wurde daher nicht entfernt. Überprüfen Sie die aktuelle Version und entfernen Sie sie dann erneut, wenn Sie dies dennoch möchten.",
    conflictRemoveGone:
      "Dieser Speicher wurde bereits entfernt. Es gibt nichts mehr zu tun.",
    conflictReview: "Überprüfen Sie gespeicherte Erinnerungen",
    learningLoading: "Lernstatus wird geladen…",
    learningUnavailableHeadline: "Lernstatus nicht verfügbar",
    learningUnavailableDetail:
      "Die Aufzeichnungen dieser Konversation konnten nicht geladen werden. Aktualisieren Sie, um es erneut zu versuchen.",
    learningHostHeadline: "Auf diesem Computer ist kein Lernen möglich",
    learningHostDetail:
      "Dieser Computer konnte nicht bestätigen, dass eine Konversation neu ist, daher kann er Konversationen nicht für das Lernen registrieren. Aktualisieren Sie Amble auf diesem Computer oder verbinden Sie ihn erneut und starten Sie dann ein neues Lerngespräch.",
    learningOffHeadline: "Lernen ist aus",
    learningOffEnrolledDetail:
      "Erlauben Sie überprüften Lernvorschlägen unter „Zugriff und Berechtigungen“ die Verwendung.",
    learningOffLateDetail:
      "Dieses Gespräch begann ohne etwas zu lernen und die Anmeldung kann später nicht mehr geändert werden. Starten Sie ein neues Lerngespräch, um Beweise zu sammeln und Vorschläge zu erhalten.",
    learningNotEnrolledHeadline: "Nicht eingeschrieben",
    learningNotEnrolledDetail:
      "Diese Konversation wurde zu Beginn nicht registriert und die Registrierung kann später nicht mehr geändert werden. Starten Sie ein neues Lerngespräch, um Beweise zu sammeln und Vorschläge zu erhalten.",
    learningEnrolledHeadline: "Eingeschrieben",
    learningEvidence: "Beweise erfasst",
    learningNoEvidence: "Noch keine Beweise",
    learningWaiting: "Warten auf Ihre Bewertung: {{count}}",
    learningNoneWaiting: "Keine Vorschläge warten",
    startLearning: "Starten Sie ein neues Lerngespräch",
    startLearningHint:
      "Öffnet eine leere Konversation mit diesem Bot mit eingeschaltetem Lernen. Es wird nichts gesendet und diese Konversation bleibt unverändert.",
    startLearningOpened:
      "Ein neues leeres Gespräch ist fertig. Senden Sie Ihre erste Nachricht dorthin, um mit dem Lernen zu beginnen.",
    startLearningPolicyOff:
      "Das Lernen ist hierfür unterbrochen Bot. Aktivieren Sie „Überprüfte Lernvorschläge“ in den Einstellungen von Bot und versuchen Sie es dann erneut.",
    startLearningFailed: "Es konnte keine neue Konversation geöffnet werden.",
    proposalsWaitingTitle: "Warten auf Ihre Bewertung",
    proposalsHistoryTitle: "Geschichte",
    proposalsEmpty:
      "Noch keine Lernvorschläge. Vorschläge, die ein Makler macht, warten hier auf Ihre Bewertung.",
    proposalApprove: "Freigeben",
    proposalReject: "Ablehnen",
    decisionPending: "wartet",
    decisionApproved: "Genehmigt",
    decisionRejected: "Abgelehnt",
    kindMemory: "Gedächtnis",
    kindSkill: "Fertigkeitsentwurf",
    approveMemoryConsequence:
      "Durch die Genehmigung wird genau dieser Text als Speicher auf diesem Computer gespeichert. Eine Ablehnung rettet nichts.",
    approveSkillConsequence:
      "Durch die Genehmigung wird nur dieser Entwurf akzeptiert. Wenn Sie es anwenden, wird der Skill-Reviewer geöffnet. Eine Ablehnung rettet nichts.",
  },
  id: {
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
  it: {
    researchSourcesNote:
      "Le fonti sono riportate dall'agente. Trattateli come dati di riferimento, non come prove verificate in modo indipendente.",
    researchStartTitle: "Avvia un'attività di ricerca",
    researchStartHint:
      "Fai una domanda. Puoi aggiungere fino a tre query di argomenti e fino a cinque fonti pubbliche URL. Amble prepara la richiesta nella chat non inviata; lo rivedi e lo invii.",
    researchSavedTitle: "Ricerca salvata",
    researchEmpty:
      "Nessuna ricerca ancora salvata. Avvia un'attività sopra; la ricerca sui record di un agente viene visualizzata qui.",
    researchShowDetails: "Mostra dettagli",
    researchHideDetails: "Nascondi dettagli",
    researchSourceCount: "Fonti: {{count}}",
    researchSourcesHeading: "Fonti (dati di riferimento segnalati dall'agente)",
    outcomeComplete: "Completare",
    outcomePartial: "Parziale",
    outcomeFailed: "non riuscito",
    outcomeCancelled: "Annullato",
    stateLoading: "Caricamento record...",
    stateDeniedHeadline: "L'accesso a questi record è stato negato",
    stateDeniedNext:
      "Controlla che questa conversazione abbia ancora Bots accesso al suo Space, quindi aggiorna.",
    stateUnavailableHeadline: "I record non sono disponibili",
    stateUnavailableNext:
      "Questo computer non ha risposto. Controlla che sia online e in esecuzione Amble, quindi aggiorna.",
    stateStaleHeadline: "Visualizzazione dei record precedenti",
    stateStaleNext:
      "L'ultimo aggiornamento non è riuscito, quindi ciò che vedi potrebbe non essere aggiornato. Aggiorna per riprovare.",
    stateFailedHeadline: "Impossibile caricare i record",
    stateFailedNext: "Niente è stato cambiato. Aggiorna per riprovare.",
    memoryOffTitle: "La memoria è disattivata",
    memoryOffDetail:
      "La memoria è disattivata per impostazione predefinita. Mentre è disattivato, nulla viene salvato o applicato all'inizio di nuove sessioni. Accenderlo ti consente di aggiungere ricordi; li approvi ancora ciascuno.",
    memoryOnTitle: "La memoria è attiva",
    memoryOnDetail:
      "Le memorie salvate vengono applicate all'inizio di nuove sessioni. Puoi disattivare la memoria in Accesso e autorizzazioni.",
    memoryTurnOn: "Attiva la memoria",
    memoryWhat:
      "Un ricordo è un fatto permanente applicato all'inizio di nuove sessioni. Viene salvato su questo computer per questo Bot. Rimuovendone uno non è possibile annullare l'invio delle conversazioni passate.",
    memoryEmpty:
      "Nessun ricordo ancora. Un ricordo è un fatto permanente applicato all'inizio di nuove sessioni. Approvi ciascuno; gli agenti possono solo proporre.",
    memoryLoading: "Caricamento ricordi...",
    memoryNoMatch: "Nessun ricordo corrisponde.",
    memorySearch: "Cerca ricordi",
    memoryAddTitle: "Aggiungi un ricordo",
    memoryEditTitle: "Modifica memoria",
    memoryEditHint:
      "Stai modificando la revisione {{revision}}. Il primo salvataggio controlla che nessuno lo abbia modificato da quando lo hai aperto.",
    memoryAdd: "Aggiungi memoria",
    memorySaveChanges: "Salva modifiche",
    memoryCancelEdit: "Annulla modifica",
    memoryEdit: "Modifica",
    memoryRemove: "Rimuovi",
    memoryAdded: "Memoria aggiunta.",
    memorySaved: "Memoria salvata.",
    memorySavedTitle: "Memorie salvate ({{count}})",
    memoryScope: "Ambito: {{bot}}, su questo computer",
    removeConfirmTitle: "Rimuovere la memoria?",
    removeConfirmMessage:
      "Ciò interrompe il richiamo futuro di questo Bot. Le richieste inviate in precedenza rimangono nelle loro conversazioni.",
    conflictTitle: "Questo ricordo è cambiato mentre stavi modificando",
    conflictChecking: "Verifica cosa è stato salvato adesso...",
    conflictBody:
      "Prima è stata salvata un'altra modifica e ora è la revisione {{revision}}. Il tuo testo è ancora nel modulo sottostante e nulla è stato sovrascritto.",
    conflictGone:
      "Questa memoria è stata rimossa prima del salvataggio. Il tuo testo è ancora nel modulo sottostante e nulla è andato perduto.",
    conflictSavedNow: "Salvato ora:",
    conflictKeepMine: "Conserva il mio testo",
    conflictKeepNotice:
      "Il tuo testo viene mantenuto e ora si basa sulla versione più recente. Esaminalo, quindi scegli Salva modifiche.",
    conflictSaveAsNew: "Salva il mio come nuovo ricordo",
    conflictSaveAsNewNotice:
      "Il tuo testo viene conservato come una nuova bozza di memoria. Scegli Aggiungi memoria per salvarla.",
    conflictDismiss: "Chiudi",
    conflictRemoveTitle: "Questa memoria è cambiata prima di essere rimossa",
    conflictRemoveBody:
      "Ora è la revisione {{revision}}, quindi non è stata rimossa. Controlla la versione corrente, quindi rimuovila di nuovo se lo desideri ancora.",
    conflictRemoveGone:
      "Questa memoria è stata già rimossa. Non c'è altro da fare.",
    conflictReview: "Rivedi i ricordi salvati",
    learningLoading: "Caricamento stato apprendimento…",
    learningUnavailableHeadline: "Stato di apprendimento non disponibile",
    learningUnavailableDetail:
      "Impossibile caricare i record di questa conversazione. Aggiorna per riprovare.",
    learningHostHeadline:
      "L'apprendimento non è disponibile su questo computer",
    learningHostDetail:
      "Questo computer non è riuscito a confermare che una conversazione è nuova, quindi non può registrare le conversazioni nell'apprendimento. Aggiorna Amble su questo computer o ricollegalo, quindi avvia una nuova conversazione di apprendimento.",
    learningOffHeadline: "L'apprendimento è disattivato",
    learningOffEnrolledDetail:
      "Consenti alle proposte di apprendimento riviste in Accesso e autorizzazioni di utilizzarlo.",
    learningOffLateDetail:
      "Questa conversazione è iniziata senza apprendimento e la registrazione non può essere modificata in seguito. Avvia una nuova conversazione di apprendimento per raccogliere prove e ricevere proposte.",
    learningNotEnrolledHeadline: "Non iscritto",
    learningNotEnrolledDetail:
      "Questa conversazione non è stata registrata quando è iniziata e la registrazione non può essere modificata in seguito. Avvia una nuova conversazione di apprendimento per raccogliere prove e ricevere proposte.",
    learningEnrolledHeadline: "Iscritto",
    learningEvidence: "Prove catturate",
    learningNoEvidence: "Nessuna prova ancora",
    learningWaiting: "In attesa della tua recensione: {{count}}",
    learningNoneWaiting: "Nessuna proposta in attesa",
    startLearning: "Inizia una nuova conversazione di apprendimento",
    startLearningHint:
      "Apre una conversazione vuota con questo Bot con l'apprendimento attivo. Non viene inviato nulla e questa conversazione rimane invariata.",
    startLearningOpened:
      "Una nuova conversazione vuota è pronta. Invia il tuo primo messaggio lì per iniziare a imparare.",
    startLearningPolicyOff:
      "L'apprendimento è interrotto per questo Bot. Attiva Proposte di apprendimento riviste nelle impostazioni di Bot, quindi riprova.",
    startLearningFailed: "Impossibile aprire una nuova conversazione.",
    proposalsWaitingTitle: "Aspetto la tua recensione",
    proposalsHistoryTitle: "Storia",
    proposalsEmpty:
      "Nessuna proposta di apprendimento ancora. Le proposte che un agente fa attendere qui per la tua revisione.",
    proposalApprove: "Approva",
    proposalReject: "Rifiuta",
    decisionPending: "in attesa",
    decisionApproved: "Approvato",
    decisionRejected: "Respinto",
    kindMemory: "Memoria",
    kindSkill: "Bozza di abilità",
    approveMemoryConsequence:
      "L'approvazione salva questo testo esatto come memoria su questo computer. Rifiutare non salva nulla.",
    approveSkillConsequence:
      "L'approvazione accetta solo questa bozza. Applicandolo si apre il revisore delle competenze. Rifiutare non salva nulla.",
  },
  pl: {
    researchSourcesNote:
      "Źródła podaje agent. Traktuj je jako dane referencyjne, a nie niezależnie zweryfikowany dowód.",
    researchStartTitle: "Rozpocznij zadanie badawcze",
    researchStartHint:
      "Zadaj pytanie. Możesz dodać maksymalnie trzy zapytania tematyczne i maksymalnie pięć źródeł publicznych URL. Amble przygotowuje żądanie na niewysłanym czacie; przeglądasz i wysyłasz.",
    researchSavedTitle: "Zapisane badania",
    researchEmpty:
      "Nie ma jeszcze zapisanych badań. Rozpocznij zadanie powyżej; Tutaj pojawiają się zapisy dotyczące badań agenta.",
    researchShowDetails: "Pokaż szczegóły",
    researchHideDetails: "Ukryj szczegóły",
    researchSourceCount: "Źródła: {{count}}",
    researchSourcesHeading:
      "Źródła (dane referencyjne przekazane przez agenta)",
    outcomeComplete: "Kompletny",
    outcomePartial: "Częściowy",
    outcomeFailed: "nie powiodło się",
    outcomeCancelled: "Anulowane",
    stateLoading: "Ładowanie rekordów…",
    stateDeniedHeadline: "Odmówiono dostępu do tych rejestrów",
    stateDeniedNext:
      "Sprawdź, czy ta rozmowa nadal ma Bots dostęp do Space, a następnie odśwież.",
    stateUnavailableHeadline: "Zapisy są niedostępne",
    stateUnavailableNext:
      "Ten komputer nie odpowiedział. Sprawdź, czy jest online i działa Amble, a następnie odśwież.",
    stateStaleHeadline: "Wyświetlanie zapisów z wcześniej",
    stateStaleNext:
      "Ostatnie odświeżenie nie powiodło się, więc to, co widzisz, może być nieaktualne. Odśwież, aby spróbować ponownie.",
    stateFailedHeadline: "Nie udało się wczytać rekordów",
    stateFailedNext:
      "Nic nie zostało zmienione. Odśwież, aby spróbować ponownie.",
    memoryOffTitle: "Pamięć jest wyłączona",
    memoryOffDetail:
      "Pamięć jest domyślnie wyłączona. Gdy jest wyłączona, na początku nowych sesji nic nie jest zapisywane ani stosowane. Włączenie tej opcji umożliwia dodawanie wspomnień; nadal zatwierdzasz każdego z nich.",
    memoryOnTitle: "Pamięć jest włączona",
    memoryOnDetail:
      "Zapisane wspomnienia są stosowane na początku nowych sesji. Możesz wyłączyć pamięć w obszarze Dostęp i uprawnienia.",
    memoryTurnOn: "Włącz pamięć",
    memoryWhat:
      "Wspomnienie jest stałym faktem stosowanym na początku nowych sesji. W tym celu jest on zapisywany na tym komputerze Bot. Usunięcie nie może cofnąć wysłanych rozmów.",
    memoryEmpty:
      "Nie ma jeszcze żadnych wspomnień. Wspomnienie jest stałym faktem stosowanym na początku nowych sesji. Zatwierdzasz każdy z nich; agenci mogą jedynie proponować.",
    memoryLoading: "Ładowanie wspomnień…",
    memoryNoMatch: "Żadne wspomnienia nie pasują.",
    memorySearch: "Szukaj wspomnień",
    memoryAddTitle: "Dodaj wspomnienie",
    memoryEditTitle: "Edytuj pamięć",
    memoryEditHint:
      "Edytujesz wersję {{revision}}. Zapisanie pierwszego sprawdza, czy nikt go nie zmieniał od chwili otwarcia.",
    memoryAdd: "Dodaj pamięć",
    memorySaveChanges: "Zapisz zmiany",
    memoryCancelEdit: "Anuluj edycję",
    memoryEdit: "Edycja",
    memoryRemove: "Usuń",
    memoryAdded: "Dodano pamięć.",
    memorySaved: "Pamięć zapisana.",
    memorySavedTitle: "Zapisane wspomnienia ({{count}})",
    memoryScope: "Zakres: {{bot}}, na tym komputerze",
    removeConfirmTitle: "Usunąć pamięć?",
    removeConfirmMessage:
      "Uniemożliwia to wycofanie tego w przyszłości Bot. Wcześniej wysłane prośby pozostają w ich rozmowach.",
    conflictTitle: "To wspomnienie uległo zmianie podczas edycji",
    conflictChecking: "Sprawdzam, co jest teraz zapisane…",
    conflictBody:
      "Najpierw zapisano inną zmianę i jest to teraz wersja {{revision}}. Twój tekst nadal znajduje się w poniższej formie i nic nie zostało nadpisane.",
    conflictGone:
      "To wspomnienie zostało usunięte przed zapisaniem. Twój tekst jest nadal w poniższym formularzu i nic nie zginęło.",
    conflictSavedNow: "Zapisano teraz:",
    conflictKeepMine: "Zachowaj mój tekst",
    conflictKeepNotice:
      "Twój tekst zostanie zachowany i teraz bazuje na najnowszej wersji. Przejrzyj go, a następnie wybierz Zapisz zmiany.",
    conflictSaveAsNew: "Zapisz moje jako nowe wspomnienie",
    conflictSaveAsNewNotice:
      "Twój tekst zostanie zachowany jako nowa wersja robocza pamięci. Wybierz opcję Dodaj pamięć, aby ją zapisać.",
    conflictDismiss: "Zamknij",
    conflictRemoveTitle: "Ta pamięć uległa zmianie, zanim została usunięta",
    conflictRemoveBody:
      "Jest to obecnie wersja {{revision}}, więc nie została usunięta. Przejrzyj bieżącą wersję, a następnie usuń ją ponownie, jeśli nadal chcesz.",
    conflictRemoveGone:
      "To wspomnienie zostało już usunięte. Nie ma nic więcej do zrobienia.",
    conflictReview: "Przejrzyj zapisane wspomnienia",
    learningLoading: "Ładowanie stanu nauki…",
    learningUnavailableHeadline: "Stan uczenia się niedostępny",
    learningUnavailableDetail:
      "Nie można wczytać zapisów tej rozmowy. Odśwież, aby spróbować ponownie.",
    learningHostHeadline: "Nauka jest niedostępna na tym komputerze",
    learningHostDetail:
      "Ten komputer nie mógł potwierdzić, że rozmowa jest nowa, więc nie może zarejestrować rozmów w procesie uczenia się. Zaktualizuj Amble na tym komputerze lub podłącz go ponownie, a następnie rozpocznij nową rozmowę edukacyjną.",
    learningOffHeadline: "Nauka jest wyłączona",
    learningOffEnrolledDetail:
      "Zezwól na sprawdzone propozycje szkoleń w obszarze Dostęp i uprawnienia, aby z nich korzystać.",
    learningOffLateDetail:
      "Ta rozmowa rozpoczęła się bez nauki, a rejestracja nie może zostać później zmieniona. Rozpocznij nową rozmowę edukacyjną, aby zebrać dowody i otrzymać propozycje.",
    learningNotEnrolledHeadline: "Niezapisany",
    learningNotEnrolledDetail:
      "Ta rozmowa nie została zarejestrowana na początku i nie można jej później zmienić. Rozpocznij nową rozmowę edukacyjną, aby zebrać dowody i otrzymać propozycje.",
    learningEnrolledHeadline: "Przyjęty",
    learningEvidence: "Zdobyte dowody",
    learningNoEvidence: "Nie ma jeszcze dowodów",
    learningWaiting: "Czekam na Twoją recenzję: {{count}}",
    learningNoneWaiting: "Żadne propozycje nie czekają",
    startLearning: "Rozpocznij nową rozmowę edukacyjną",
    startLearningHint:
      "Otwiera pustą rozmowę z tym Bot z dalszą nauką. Nic nie jest wysyłane i ta rozmowa pozostaje niezmieniona.",
    startLearningOpened:
      "Nowa pusta rozmowa jest gotowa. Wyślij tam swoją pierwszą wiadomość, aby rozpocząć naukę.",
    startLearningPolicyOff:
      "Nauka jest w tym przypadku wyłączona Bot. Włącz opcję Sprawdzone propozycje zajęć w ustawieniach Bot, a następnie spróbuj ponownie.",
    startLearningFailed: "Nie można otworzyć nowej rozmowy.",
    proposalsWaitingTitle: "Czekam na Twoją recenzję",
    proposalsHistoryTitle: "Historia",
    proposalsEmpty:
      "Nie ma jeszcze propozycji zajęć. Propozycje złożone przez agenta czekają tutaj na Twoją recenzję.",
    proposalApprove: "Zatwierdź",
    proposalReject: "Odrzuć",
    decisionPending: "oczekuje",
    decisionApproved: "Zatwierdzony",
    decisionRejected: "Odrzucony",
    kindMemory: "Pamięć",
    kindSkill: "Projekt umiejętności",
    approveMemoryConsequence:
      "Zatwierdzenie powoduje zapisanie dokładnie tego tekstu w pamięci tego komputera. Odrzucenie niczego nie ratuje.",
    approveSkillConsequence:
      "Zatwierdzenie akceptuje tylko tę wersję roboczą. Zastosowanie go otwiera okno przeglądu umiejętności. Odrzucenie niczego nie ratuje.",
  },
  tr: {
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
  "zh-TW": {
    researchSourcesNote:
      "消息來源由代理人報告。將它們視為參考數據，而不是獨立驗證的證據。",
    researchStartTitle: "開始一項研究任務",
    researchStartHint:
      "問一個問題。您最多可以新增三個主題查詢和最多五個公共來源 URL。 Amble 在您未發送的聊天中準備請求；您查看並發送它。",
    researchSavedTitle: "保存的研究",
    researchEmpty: "尚未保存研究。開始上面的任務；研究代理記錄出現在此。",
    researchShowDetails: "顯示詳情",
    researchHideDetails: "隱藏詳細訊息",
    researchSourceCount: "來源：{{count}}",
    researchSourcesHeading: "來源（代理報告的參考資料）",
    outcomeComplete: "完全的",
    outcomePartial: "部分的",
    outcomeFailed: "失敗",
    outcomeCancelled: "已取消",
    stateLoading: "正在加載記錄...",
    stateDeniedHeadline: "存取這些記錄被拒絕",
    stateDeniedNext:
      "檢查此對話是否仍具有對其 Space 的 Bots 存取權限，然後重新整理。",
    stateUnavailableHeadline: "記錄不可用",
    stateUnavailableNext:
      "這台計算機沒有應答。檢查它是否在線並正在運行 Amble，然後刷新。",
    stateStaleHeadline: "顯示較早的記錄",
    stateStaleNext: "最新刷新失敗，因此您看到的內容可能已過時。刷新再試一次。",
    stateFailedHeadline: "無法載入記錄",
    stateFailedNext: "一切都沒有改變。刷新再試一次。",
    memoryOffTitle: "記憶體已關閉",
    memoryOffDetail:
      "預設情況下記憶體處於關閉狀態。當它關閉時，在新會話開始時不會儲存或套用任何內容。打開它可以讓你添加記憶；你仍然批准每一項。",
    memoryOnTitle: "記憶體已開啟",
    memoryOnDetail:
      "保存的記憶將在新會話開始時應用。您可以在存取和權限下關閉記憶體。",
    memoryTurnOn: "打開記憶體",
    memoryWhat:
      "記憶是在新會話開始時應用的長期事實。它為此 Bot 保存在這台電腦上。刪除一個無法取消發送過去的對話。",
    memoryEmpty:
      "還沒有記憶。記憶是在新會話開始時應用的長期事實。每一項都得到您的認可；代理人只能提出建議。",
    memoryLoading: "正在載入記憶...",
    memoryNoMatch: "沒有記憶匹配。",
    memorySearch: "搜尋記憶",
    memoryAddTitle: "添加內存",
    memoryEditTitle: "編輯記憶",
    memoryEditHint:
      "您正在編輯修訂版 {{revision}}。保存第一個檢查，確認自您打開它以來沒有人更改過它。",
    memoryAdd: "添加內存",
    memorySaveChanges: "儲存變更",
    memoryCancelEdit: "取消編輯",
    memoryEdit: "編輯",
    memoryRemove: "移除",
    memoryAdded: "記憶體已新增。",
    memorySaved: "內存已儲存。",
    memorySavedTitle: "保存的記憶 ({{count}})",
    memoryScope: "範圍：{{bot}}，在此計算機上",
    removeConfirmTitle: "刪除記憶體？",
    removeConfirmMessage:
      "這將阻止未來對此的召回Bot。之前發送的請求仍保留在他們的對話中。",
    conflictTitle: "當您編輯時此記憶體已更改",
    conflictChecking: "檢查現在儲存的內容...",
    conflictBody:
      "另一個變更首先被儲存，現在是修訂版 {{revision}}。您的文字仍採用下面的形式，並且沒有任何內容被覆蓋。",
    conflictGone:
      "該記憶在您保存之前已被刪除。您的文字仍採用下面的形式，沒有遺失任何內容。",
    conflictSavedNow: "現已儲存：",
    conflictKeepMine: "保留我的文字",
    conflictKeepNotice:
      "您的文字將被保留，並且現在基於最新版本。查看它，然後選擇儲存變更。",
    conflictSaveAsNew: "將我的保存為新的記憶",
    conflictSaveAsNewNotice:
      "您的文字將作為新的記憶草稿保存。選擇添加內存以保存它。",
    conflictDismiss: "關閉",
    conflictRemoveTitle: "該內存在被刪除之前發生了變化",
    conflictRemoveBody:
      "現在是修訂版 {{revision}}，因此未被刪除。查看目前版本，如果仍需要，請再次刪除。",
    conflictRemoveGone: "這段記憶已經被刪除了。沒有什麼可做的了。",
    conflictReview: "看保存的記憶",
    learningLoading: "正在載入學習狀態...",
    learningUnavailableHeadline: "學習狀態不可用",
    learningUnavailableDetail: "無法載入此對話的記錄。刷新再試一次。",
    learningHostHeadline: "此計算機上無法學習",
    learningHostDetail:
      "該計算機無法確認對話是新的，因此無法將對話註冊到學習中。更新此電腦上的 Amble 或重新連接它，然後開始新的學習對話。",
    learningOffHeadline: "學習已關閉",
    learningOffEnrolledDetail:
      "允許在「存取和權限」下查看已審查的學習提案以使用它。",
    learningOffLateDetail:
      "這次談話是在沒有學習的情況下開始的，以後註冊不能改變。開始新的學習對話以收集證據並接收建議。",
    learningNotEnrolledHeadline: "未註冊",
    learningNotEnrolledDetail:
      "此對話在開始時並未註冊，且以後無法變更註冊。開始新的學習對話以收集證據並接收建議。",
    learningEnrolledHeadline: "已註冊",
    learningEvidence: "捕獲的證據",
    learningNoEvidence: "尚無證據",
    learningWaiting: "等待您的審核：{{count}}",
    learningNoneWaiting: "沒有等待的建議",
    startLearning: "開始新的學習對話",
    startLearningHint:
      "與此Bot開啟一個空對話並繼續學習。沒有發送任何內容，且此對話沒有改變。",
    startLearningOpened:
      "一個新的空對話已準備就緒。在那裡發送您的第一條訊息以開始學習。",
    startLearningPolicyOff:
      "學習已經結束了Bot。在 Bot 的設定中開啟已審查的學習建議，然後再試一次。",
    startLearningFailed: "無法開啟新對話。",
    proposalsWaitingTitle: "等待您的審核",
    proposalsHistoryTitle: "歷史",
    proposalsEmpty: "還沒有學習建議。代理人提出的建議在這裡等待您的審核。",
    proposalApprove: "核准",
    proposalReject: "拒絕",
    decisionPending: "等待中",
    decisionApproved: "得到正式認可的",
    decisionRejected: "被拒絕",
    kindMemory: "記憶",
    kindSkill: "技能草案",
    approveMemoryConsequence:
      "批准後會將準確的文字保存在此電腦上。拒絕什麼也拯救不了。",
    approveSkillConsequence:
      "批准僅接受此草案。應用它會打開技能審核器。拒絕什麼也拯救不了。",
  },
} as const;
