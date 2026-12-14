/**
 * Standing approvals list (Connections panel) and the computer rules "Try a site" check, for every
 * supported locale. `{{tool}}`, `{{scope}}`, `{{time}}`, `{{ref}}`, `{{code}}`, `{{n}}` and `{{pattern}}`
 * are a tool name, a scope label, a clock time, a short run-audit reference, a diagnostic code, a rule
 * number and a site pattern: shown as they are, never translated. Bot stays "Bot" in every language.
 * The allowed-actions line has "Turn off"; Stage 2 slice 3 (ADR-0173).
 */
export const botsStandingResources = {
  en: {
    autoReview: {
      title: "Auto-review",
      hint: "Smart review lets a model you choose answer a Bot action that would otherwise ask you. It applies to every Bot on this computer. It can approve a low-risk action for that action only, deny a dangerous one, or send an uncertain one to you. It never sees passwords, cookies, tokens, files or typed secrets. It is a convenience, not a security boundary, and someone who controls this computer's account could rewrite its log.",
      manual: "Manual",
      manualHint: "Every action asks you. This is the default.",
      smart: "Smart",
      warningGeneral:
        "An approval answers one action. A model can be wrong, and an automatic decision is not a security boundary. Every automatic decision is written to a log on this computer before it takes effect; someone who controls this computer's account could rewrite that log.",
      warningSmart:
        "Smart review uses a model to assess risk. Low-risk actions are auto-approved for that action only. Genuinely dangerous actions are auto-denied. Uncertain cases escalate to a manual prompt. Money, credentials, deletion, sending, sharing and posting always ask you and never reach the model. Any error, timeout or unclear answer asks you instead.",
      chainBad:
        "The decision log did not check out, so auto-review will not act and the Bot asks you every time. ({{code}})",
      modelHint:
        "Choose one of your own configured models. Nothing is sent to a provider you have not set up.",
      noModels:
        "No configured provider is ready. Set one up in Settings → AI & agents first.",
      guidanceLabel: "Guidance for the reviewer",
      guidanceHint:
        "Say what your organization needs a person for, or what is routine. Built-in safety still comes first. Check it before saving.",
      checkGuidance: "Check guidance",
      saveGuidance: "Save guidance",
      guidanceSaved: "Guidance saved.",
      guidanceOk: "Reads as guidance. Built-in safety still comes first.",
      guidanceRefused: "This will not be saved. {{reason}}",
      ackHint:
        "Turning it on records this sentence: a model you chose may allow ordinary actions, it may deny a dangerous action, every decision is recorded, and any error, timeout or unclear answer asks you.",
      turnOn: "Turn on smart review",
      turnedOn:
        "Turned on. It acts only when the reviewer answers and the decision is recorded; otherwise it asks you.",
      on: "On: {{provider}} · {{model}}",
      turnOff: "Turn off smart review",
      turnedOff: "Turned off. It asks you again.",
      killAll: "Turn off everywhere",
      killed: "Turned off for every Bot on this computer.",
      failed: "This could not be changed ({{code}}).",
      replayTitle: "Test on recent decisions",
      replayHint:
        "Runs the reviewer with your current guidance over the last 25 decisions you answered. That makes up to 25 model calls, one for each. Nothing is saved.",
      replayRun: "Test on recent decisions",
      replayDone: "Test finished.",
      replaySummary:
        "Agreed with you on {{agreed}} of {{reviewed}}. It would have let through {{letThrough}} you denied, denied {{denied}} you allowed, and asked about {{asked}} you allowed. {{unreviewed}} had no usable answer.",
      replayNone: "No answered decisions to test yet.",
      replayRow:
        "{{summary}} — you: {{owner}}; reviewer: {{would}}. {{reason}}",
      replayOwnerAllow: "allowed",
      replayOwnerDeny: "denied",
      replayWouldProceed: "would run",
      replayWouldDeny: "would deny",
      replayWouldAsk: "would ask",
      recentTitle: "Recent decisions",
      recentNone: "None yet.",
      recent: {
        allow: "{{time}}: ran without asking. {{reason}}",
        deny: "{{time}}: denied without asking. {{reason}}",
        ask: "{{time}}: asked you. {{reason}}",
        error: "{{time}}: reviewer failed. {{reason}}",
        control: "{{time}}: {{event}}",
      },
      event: {
        enabled: "turned on",
        disabled: "turned off",
        killed: "turned off everywhere",
        guidance: "guidance changed",
      },
    },
    list: {
      title: "Allowed without asking",
      hint: "These actions run without asking you first. Turn one off and the Bot asks again the next time.",
      empty: "Nothing is allowed without asking for this Bot.",
      scope: { conversation: "For this conversation", always: "Always here" },
      kind: {
        delete: "Deleting",
        send: "Sending to other people",
        post: "Posting or publishing",
      },
      lastUsed: "Last used {{time}}",
      neverUsed: "Not used yet",
      reference: "Run audit reference {{ref}}",
      turnOff: "Turn off",
      turnOffFor: "Turn off {{scope}} for {{tool}}",
      turningOff: "Turning off",
      turnedOff: "Turned off. The Bot asks first the next time.",
      unavailable:
        "The list of allowed actions could not be read. Until it can, every action asks first. ({{code}})",
      failed: "This could not be turned off ({{code}}). It is still allowed.",
      denied: "Only the owner can change what is allowed without asking.",
      otherTools: "Other tools",
    },
    whatIf: {
      title: "What if",
      hint: "Describe one action to see each control it would meet. Nothing is opened.",
      address: "Page address",
      label: "Button or field text (optional)",
      stepLabel: "Step",
      step: { navigate: "Open page", click: "Click", type: "Type" },
      run: "Show the answer",
      checking: "Checking…",
      failed: "Could not check. {{code}}",
      unsupported: "Not available on this computer yet. Update it.",
      verdict: {
        runs: "It would run without asking.",
        asks: "It would ask you first.",
        blocked: "Your rules would block it.",
        owner_does_it: "It would be left for you to do.",
        never: "It is never allowed.",
      },
      control: {
        never_allowed: "Fixed limits",
        sign_in: "Sign-ins and passwords",
        rules: "Your site rules",
        always_ask: "Actions that always ask",
        ask_first: "Ask before each action",
      },
      result: {
        passes: "Passes",
        asks: "Asks you",
        stops: "Stops it",
        not_reached: "Not reached",
      },
      rule: "Rule {{n}}",
      limit:
        "A saved Always allow answer or auto-review can answer a step that asks.",
    },
    rulesCheck: {
      covers:
        "Choose which sites this Bot's computer actions can open and use. Block rules win. Ordinary browser tools, downloads, uploads, commands and files aren't covered.",
      notSetUp:
        "This computer has no saved record of this chat as this Bot's, so rules can't be set for it yet. Start a new chat with this Bot on this computer, then try again. ({{code}})",
      title: "Try a site",
      hint: "See what these rules would do with a page before the Bot tries it. Nothing is opened.",
      address: "Site address",
      kindLabel: "What the Bot would do",
      kind: {
        navigate: "Open the page",
        interact: "Click or type on the page",
      },
      run: "Check",
      checking: "Checking",
      usingDraft: "Using your unsaved edits.",
      usingSaved: "Using the saved rules.",
      fixRules: "Fix the rules above to check them.",
      allowed: "Allowed",
      blocked: "Blocked",
      byRule: "Rule {{n}} decides: {{pattern}}",
      byDefault:
        "No rule matches this site, so the setting for unmatched sites applies.",
      notAddress:
        "This is not a web address the Bot can open. It must start with http:// or https://, and it is blocked once any rules exist.",
      previewNote:
        "You also ask before each action, so this would wait for your approval.",
      failed: "The check could not run ({{code}}).",
      unavailable:
        "Computer rules cannot be edited on this computer yet. Update Amble on it to use them.",
    },
  },
  ar: {
    autoReview: {
      title: "المراجعة التلقائية",
      hint: "قد يسمح نموذج تختاره لـ Bot بتنفيذ إجراءات عادية دون سؤالك أولاً. يرى نوع الإجراء، والأداة أو الموقع، وملخصاً قصيراً، والعنصر الذي سيستخدمه؛ ولا يرى كلمات المرور أو ملفات تعريف الارتباط أو الرموز أو الملفات أو الأسرار المكتوبة. ما زالت القواعد المدمجة تسأل عن المال وبيانات الاعتماد والحذف والإرسال والمشاركة والنشر. أي خطأ أو مهلة أو إجابة غير واضحة يسألك. يُكتب كل قرار تلقائي في سجل على حاسوبك قبل تنفيذه؛ ويمكن لمن يتحكم في حساب هذا الحاسوب أن يعيد كتابة السجل. إنه تسهيل، وليس حداً أمنياً.",
      manual: "Manual",
      manualHint: "Every action asks you. This is the default.",
      smart: "Smart",
      warningGeneral:
        "An approval answers one action. A model can be wrong, and an automatic decision is not a security boundary. Every automatic decision is written to a log on this computer before it takes effect; someone who controls this computer's account could rewrite that log.",
      warningSmart:
        "Smart review uses a model to assess risk. Low-risk actions are auto-approved for that action only. Genuinely dangerous actions are auto-denied. Uncertain cases escalate to a manual prompt. Money, credentials, deletion, sending, sharing and posting always ask you and never reach the model. Any error, timeout or unclear answer asks you instead.",
      chainBad:
        "لم يجتز سجل القرارات التحقق، لذا لن تعمل المراجعة التلقائية وسيسألك Bot في كل مرة. ({{code}})",
      modelHint:
        "اختر أحد نماذجك المهيأة. لا يُرسل شيء إلى مزود لم تقم بإعداده.",
      noModels:
        "لا يوجد مزود مهيأ وجاهز. أعدّ واحداً في الإعدادات ← الذكاء الاصطناعي والوكلاء أولاً.",
      guidanceLabel: "توجيهات للمراجع",
      guidanceHint:
        "قل ما تحتاج مؤسستك إلى شخص من أجله، أو ما هو روتيني. تبقى الحماية المدمجة أولاً. تحقق منها قبل الحفظ.",
      checkGuidance: "تحقق من التوجيهات",
      saveGuidance: "احفظ التوجيهات",
      guidanceSaved: "تم حفظ التوجيهات.",
      guidanceOk: "تُقرأ كتوجيهات. تبقى الحماية المدمجة أولاً.",
      guidanceRefused: "لن يُحفظ هذا. {{reason}}",
      ackHint:
        "عند التشغيل تُسجَّل هذه الجملة: قد يسمح نموذج اخترته بإجراءات عادية، ويُسجَّل كل قرار، وأي خطأ أو مهلة أو إجابة غير واضحة يسألك.",
      turnOn: "شغّل المراجعة التلقائية",
      turnedOn:
        "تم التشغيل. يعمل فقط عندما يجيب المراجع ويُسجَّل القرار؛ وإلا سيسألك.",
      on: "مشغّل: {{provider}} · {{model}}",
      turnOff: "أوقف المراجعة التلقائية",
      turnedOff: "تم الإيقاف. سيسألك مرة أخرى.",
      killAll: "أوقف في كل مكان",
      killed: "تم الإيقاف لكل Bot على هذا الحاسوب.",
      failed: "تعذّر تغيير هذا ({{code}}).",
      replayTitle: "اختبر على القرارات الأخيرة",
      replayHint:
        "يشغّل المراجع بتوجيهاتك الحالية على آخر 25 قراراً أجبت عنها. هذا حتى 25 استدعاء نموذج، واحد لكل قرار. لا يُحفظ شيء.",
      replayRun: "اختبر على القرارات الأخيرة",
      replayDone: "انتهى الاختبار.",
      replaySummary:
        "Agreed with you on {{agreed}} of {{reviewed}}. It would have let through {{letThrough}} you denied, denied {{denied}} you allowed, and asked about {{asked}} you allowed. {{unreviewed}} had no usable answer.",
      replayNone: "لا توجد قرارات مجابة للاختبار بعد.",
      replayRow: "{{summary}} — أنت: {{owner}}؛ المراجع: {{would}}. {{reason}}",
      replayOwnerAllow: "سمحت",
      replayOwnerDeny: "رفضت",
      replayWouldProceed: "كان سينفّذ",
      replayWouldDeny: "would deny",
      replayWouldAsk: "كان سيسأل",
      recentTitle: "القرارات الأخيرة",
      recentNone: "لا شيء بعد.",
      recent: {
        allow: "{{time}}: نُفّذ دون سؤال. {{reason}}",
        deny: "{{time}}: denied without asking. {{reason}}",
        ask: "{{time}}: سألك. {{reason}}",
        error: "{{time}}: فشل المراجع. {{reason}}",
        control: "{{time}}: {{event}}",
      },
      event: {
        enabled: "شُغّل",
        disabled: "أُوقف",
        killed: "أُوقف في كل مكان",
        guidance: "تغيّرت التوجيهات",
      },
    },
    list: {
      title: "مسموح بدون سؤال",
      hint: "تُنفَّذ هذه الإجراءات دون أن تُسأل أولاً. أوقف أحدها وسيسألك Bot في المرة القادمة.",
      empty: "لا شيء مسموح بدون سؤال لهذا Bot.",
      scope: { conversation: "لهذه المحادثة", always: "دائماً هنا" },
      kind: {
        delete: "الحذف",
        send: "الإرسال إلى أشخاص آخرين",
        post: "النشر",
      },
      lastUsed: "آخر استخدام {{time}}",
      neverUsed: "لم يُستخدم بعد",
      reference: "مرجع سجل التشغيل {{ref}}",
      turnOff: "إيقاف",
      turnOffFor: "إيقاف {{scope}} لـ {{tool}}",
      turningOff: "جارٍ الإيقاف",
      turnedOff: "تم الإيقاف. سيسأل Bot أولاً في المرة القادمة.",
      unavailable:
        "تعذّرت قراءة قائمة الإجراءات المسموح بها. إلى أن تُقرأ، يسأل كل إجراء أولاً. ({{code}})",
      failed: "تعذّر إيقاف هذا ({{code}}). ما زال مسموحاً.",
      denied: "المالك وحده يستطيع تغيير ما هو مسموح بدون سؤال.",
      otherTools: "أدوات أخرى",
    },
    whatIf: {
      title: "ماذا لو",
      hint: "صِف إجراءً واحدًا لترى كل ضابط سيمر به. لن يُفتح شيء.",
      address: "عنوان الموقع",
      label: "نص الزر أو الحقل (اختياري)",
      stepLabel: "الخطوة",
      step: { navigate: "فتح صفحة", click: "نقر", type: "كتابة" },
      run: "عرض الإجابة",
      checking: "جارٍ التحقق…",
      failed: "تعذّر التحقق. {{code}}",
      unsupported: "غير متاح على هذا الحاسوب بعد. حدّثه.",
      verdict: {
        runs: "سيُنفَّذ دون سؤالك.",
        asks: "سيسألك أولًا.",
        blocked: "ستحظره قواعدك.",
        owner_does_it: "سيُترك لك لتنفيذه.",
        never: "غير مسموح به أبدًا.",
      },
      control: {
        never_allowed: "الحدود الثابتة",
        sign_in: "تسجيل الدخول وكلمات المرور",
        rules: "قواعد المواقع الخاصة بك",
        always_ask: "إجراءات تتطلب السؤال دائمًا",
        ask_first: "السؤال قبل كل إجراء",
      },
      result: {
        passes: "يمر",
        asks: "يسألك",
        stops: "يوقفه",
        not_reached: "لم يُبلغ",
      },
      rule: "القاعدة {{n}}",
      limit:
        "يمكن لإجابة «السماح دائمًا» المحفوظة أو المراجعة التلقائية أن تجيب عن خطوة تتطلب السؤال.",
    },
    rulesCheck: {
      covers:
        "اختر المواقع التي يمكن لإجراءات هذا Bot على الكمبيوتر فتحها واستخدامها. الأولوية لقواعد الحظر. لا تشمل القواعد أدوات المتصفح العادية ولا التنزيلات ولا الرفع ولا الأوامر ولا الملفات.",
      notSetUp:
        "لا يوجد على هذا الكمبيوتر سجل محفوظ بأن هذه المحادثة تخص هذا Bot، لذا لا يمكن ضبط قواعد لها بعد. ابدأ محادثة جديدة مع هذا Bot على هذا الكمبيوتر ثم أعد المحاولة. ({{code}})",
      title: "جرّب موقعاً",
      hint: "اعرف ما ستفعله هذه القواعد بصفحة قبل أن يجرّبها Bot. لا يُفتح شيء.",
      address: "عنوان الموقع",
      kindLabel: "ما سيفعله Bot",
      kind: { navigate: "فتح الصفحة", interact: "النقر أو الكتابة في الصفحة" },
      run: "تحقّق",
      checking: "جارٍ التحقق",
      usingDraft: "باستخدام تعديلاتك غير المحفوظة.",
      usingSaved: "باستخدام القواعد المحفوظة.",
      fixRules: "أصلح القواعد أعلاه للتحقق منها.",
      allowed: "مسموح",
      blocked: "محظور",
      byRule: "القاعدة {{n}} تقرّر: {{pattern}}",
      byDefault:
        "لا توجد قاعدة تطابق هذا الموقع، لذا يُطبَّق إعداد المواقع غير المطابقة.",
      notAddress:
        "هذا ليس عنوان ويب يستطيع Bot فتحه. يجب أن يبدأ بـ http:// أو https://، ويُحظر بمجرد وجود أي قواعد.",
      previewNote: "أنت تسأل أيضاً قبل كل إجراء، لذا سينتظر هذا موافقتك.",
      failed: "تعذّر تشغيل التحقق ({{code}}).",
      unavailable:
        "لا يمكن تعديل قواعد الكمبيوتر على هذا الكمبيوتر بعد. حدّث Amble عليه لاستخدامها.",
    },
  },
  es: {
    autoReview: {
      title: "Revisión automática",
      hint: "Un modelo que elijas puede permitir que las acciones ordinarias del Bot se ejecuten sin preguntarte antes. Ve el tipo de acción, la herramienta o el sitio, un resumen breve, y el elemento que usaría; nunca ve contraseñas, cookies, tokens, archivos ni secretos escritos. Las reglas integradas siguen preguntando por dinero, credenciales, borrar, enviar, compartir y publicar. Cualquier error, tiempo de espera o respuesta poco clara te pregunta. Cada decisión automática se escribe en un registro de tu computadora antes de ejecutarse; quien controle la cuenta de esta computadora podría reescribir ese registro. Es una comodidad, no una barrera de seguridad.",
      manual: "Manual",
      manualHint: "Every action asks you. This is the default.",
      smart: "Smart",
      warningGeneral:
        "An approval answers one action. A model can be wrong, and an automatic decision is not a security boundary. Every automatic decision is written to a log on this computer before it takes effect; someone who controls this computer's account could rewrite that log.",
      warningSmart:
        "Smart review uses a model to assess risk. Low-risk actions are auto-approved for that action only. Genuinely dangerous actions are auto-denied. Uncertain cases escalate to a manual prompt. Money, credentials, deletion, sending, sharing and posting always ask you and never reach the model. Any error, timeout or unclear answer asks you instead.",
      chainBad:
        "El registro de decisiones no superó la verificación, así que la revisión automática no actuará y el Bot te preguntará cada vez. ({{code}})",
      modelHint:
        "Elige uno de tus modelos configurados. No se envía nada a un proveedor que no hayas configurado.",
      noModels:
        "No hay ningún proveedor configurado listo. Configura uno en Ajustes → IA y agentes primero.",
      guidanceLabel: "Instrucciones para el revisor",
      guidanceHint:
        "Di para qué necesita tu organización a una persona, o qué es rutinario. La seguridad integrada sigue primero. Compruébalo antes de guardar.",
      checkGuidance: "Comprobar instrucciones",
      saveGuidance: "Guardar instrucciones",
      guidanceSaved: "Instrucciones guardadas.",
      guidanceOk:
        "Se lee como instrucciones. La seguridad integrada sigue primero.",
      guidanceRefused: "Esto no se guardará. {{reason}}",
      ackHint:
        "Al activarlo se registra esta frase: un modelo que elegiste puede permitir acciones ordinarias, cada decisión se registra y cualquier error, tiempo de espera o respuesta poco clara te pregunta.",
      turnOn: "Activar la revisión automática",
      turnedOn:
        "Activada. Solo actúa cuando el revisor responde y la decisión queda registrada; si no, te pregunta.",
      on: "Activada: {{provider}} · {{model}}",
      turnOff: "Desactivar la revisión automática",
      turnedOff: "Desactivada. Te preguntará de nuevo.",
      killAll: "Desactivar en todas partes",
      killed: "Desactivada para todos los Bot de esta computadora.",
      failed: "No se pudo cambiar ({{code}}).",
      replayTitle: "Probar con decisiones recientes",
      replayHint:
        "Ejecuta el revisor con tus instrucciones actuales sobre las últimas 25 decisiones que respondiste. Son hasta 25 llamadas al modelo, una por decisión. No se guarda nada.",
      replayRun: "Probar con decisiones recientes",
      replayDone: "Prueba terminada.",
      replaySummary:
        "Agreed with you on {{agreed}} of {{reviewed}}. It would have let through {{letThrough}} you denied, denied {{denied}} you allowed, and asked about {{asked}} you allowed. {{unreviewed}} had no usable answer.",
      replayNone: "Aún no hay decisiones respondidas que probar.",
      replayRow: "{{summary}} — tú: {{owner}}; revisor: {{would}}. {{reason}}",
      replayOwnerAllow: "permitiste",
      replayOwnerDeny: "rechazaste",
      replayWouldProceed: "habría ejecutado",
      replayWouldDeny: "would deny",
      replayWouldAsk: "habría preguntado",
      recentTitle: "Decisiones recientes",
      recentNone: "Ninguna todavía.",
      recent: {
        allow: "{{time}}: se ejecutó sin preguntar. {{reason}}",
        deny: "{{time}}: denied without asking. {{reason}}",
        ask: "{{time}}: te preguntó. {{reason}}",
        error: "{{time}}: falló el revisor. {{reason}}",
        control: "{{time}}: {{event}}",
      },
      event: {
        enabled: "activada",
        disabled: "desactivada",
        killed: "desactivada en todas partes",
        guidance: "instrucciones cambiadas",
      },
    },
    list: {
      title: "Permitido sin preguntar",
      hint: "Estas acciones se ejecutan sin preguntarte antes. Desactiva una y el Bot volverá a preguntar la próxima vez.",
      empty: "Nada está permitido sin preguntar para este Bot.",
      scope: { conversation: "Para esta conversación", always: "Siempre aquí" },
      kind: {
        delete: "Eliminar",
        send: "Enviar a otras personas",
        post: "Publicar",
      },
      lastUsed: "Último uso {{time}}",
      neverUsed: "Aún sin usar",
      reference: "Referencia del registro de ejecuciones {{ref}}",
      turnOff: "Desactivar",
      turnOffFor: "Desactivar {{scope}} para {{tool}}",
      turningOff: "Desactivando",
      turnedOff: "Desactivado. El Bot preguntará primero la próxima vez.",
      unavailable:
        "No se pudo leer la lista de acciones permitidas. Hasta entonces, toda acción pregunta primero. ({{code}})",
      failed: "No se pudo desactivar ({{code}}). Sigue permitido.",
      denied:
        "Solo el propietario puede cambiar lo que se permite sin preguntar.",
      otherTools: "Otras herramientas",
    },
    whatIf: {
      title: "Qué pasaría si",
      hint: "Describe una acción para ver cada control que encontraría. No se abre nada.",
      address: "Dirección del sitio",
      label: "Texto del botón o campo (opcional)",
      stepLabel: "Paso",
      step: { navigate: "Abrir página", click: "Clic", type: "Escribir" },
      run: "Ver respuesta",
      checking: "Comprobando…",
      failed: "No se pudo comprobar. {{code}}",
      unsupported: "Aún no disponible en este equipo. Actualízalo.",
      verdict: {
        runs: "Se ejecutaría sin preguntar.",
        asks: "Te preguntaría primero.",
        blocked: "Tus reglas lo bloquearían.",
        owner_does_it: "Quedaría para que lo hagas tú.",
        never: "Nunca está permitido.",
      },
      control: {
        never_allowed: "Límites fijos",
        sign_in: "Inicios de sesión y contraseñas",
        rules: "Tus reglas de sitios",
        always_ask: "Acciones que siempre preguntan",
        ask_first: "Preguntar antes de cada acción",
      },
      result: {
        passes: "Pasa",
        asks: "Te pregunta",
        stops: "Lo detiene",
        not_reached: "No se llega",
      },
      rule: "Regla {{n}}",
      limit:
        "Una respuesta guardada de Permitir siempre o la revisión automática puede responder un paso que pregunta.",
    },
    rulesCheck: {
      covers:
        "Elige qué sitios pueden abrir y usar las acciones de ordenador de este Bot. Las reglas de bloqueo tienen prioridad. No cubren las herramientas de navegador normales, las descargas, las subidas, los comandos ni los archivos.",
      notSetUp:
        "Este ordenador no tiene guardado que este chat sea de este Bot, así que todavía no se le pueden poner reglas. Inicia un chat nuevo con este Bot en este ordenador y vuelve a intentarlo. ({{code}})",
      title: "Probar un sitio",
      hint: "Mira qué harían estas reglas con una página antes de que el Bot lo intente. No se abre nada.",
      address: "Dirección del sitio",
      kindLabel: "Lo que haría el Bot",
      kind: {
        navigate: "Abrir la página",
        interact: "Hacer clic o escribir en la página",
      },
      run: "Comprobar",
      checking: "Comprobando",
      usingDraft: "Usando tus cambios sin guardar.",
      usingSaved: "Usando las reglas guardadas.",
      fixRules: "Corrige las reglas de arriba para comprobarlas.",
      allowed: "Permitido",
      blocked: "Bloqueado",
      byRule: "La regla {{n}} decide: {{pattern}}",
      byDefault:
        "Ninguna regla coincide con este sitio, así que se aplica el ajuste para sitios sin coincidencia.",
      notAddress:
        "Esta no es una dirección web que el Bot pueda abrir. Debe empezar por http:// o https://, y se bloquea en cuanto hay reglas.",
      previewNote:
        "También preguntas antes de cada acción, así que esto esperaría tu aprobación.",
      failed: "No se pudo ejecutar la comprobación ({{code}}).",
      unavailable:
        "Las reglas del ordenador aún no se pueden editar en este ordenador. Actualiza Amble en él para usarlas.",
    },
  },
  fr: {
    autoReview: {
      title: "Révision automatique",
      hint: "Un modèle que vous choisissez peut laisser des actions ordinaires du Bot s'exécuter sans vous demander. Il voit le type d'action, l'outil ou le site, un court résumé, et l'élément qu'il utiliserait ; il ne voit jamais les mots de passe, cookies, jetons, fichiers ni secrets saisis. Les règles intégrées demandent toujours pour l'argent, les identifiants, la suppression, l'envoi, le partage et la publication. Toute erreur, expiration ou réponse peu claire vous demande. Chaque décision automatique est écrite dans un journal sur votre ordinateur avant son exécution ; quelqu'un qui contrôle le compte de cet ordinateur pourrait réécrire ce journal. C'est une commodité, pas une barrière de sécurité.",
      manual: "Manual",
      manualHint: "Every action asks you. This is the default.",
      smart: "Smart",
      warningGeneral:
        "An approval answers one action. A model can be wrong, and an automatic decision is not a security boundary. Every automatic decision is written to a log on this computer before it takes effect; someone who controls this computer's account could rewrite that log.",
      warningSmart:
        "Smart review uses a model to assess risk. Low-risk actions are auto-approved for that action only. Genuinely dangerous actions are auto-denied. Uncertain cases escalate to a manual prompt. Money, credentials, deletion, sending, sharing and posting always ask you and never reach the model. Any error, timeout or unclear answer asks you instead.",
      chainBad:
        "Le journal des décisions n'a pas été vérifié, donc la révision automatique n'agira pas et le Bot vous demandera à chaque fois. ({{code}})",
      modelHint:
        "Choisissez l'un de vos modèles configurés. Rien n'est envoyé à un fournisseur que vous n'avez pas configuré.",
      noModels:
        "Aucun fournisseur configuré n'est prêt. Configurez-en un dans Réglages → IA et agents.",
      guidanceLabel: "Consignes pour le réviseur",
      guidanceHint:
        "Dites ce pour quoi votre organisation a besoin d'une personne, ou ce qui est routine. La sécurité intégrée passe toujours en premier. Vérifiez avant d'enregistrer.",
      checkGuidance: "Vérifier les consignes",
      saveGuidance: "Enregistrer les consignes",
      guidanceSaved: "Consignes enregistrées.",
      guidanceOk:
        "Se lit comme des consignes. La sécurité intégrée passe toujours en premier.",
      guidanceRefused: "Ceci ne sera pas enregistré. {{reason}}",
      ackHint:
        "L'activation enregistre cette phrase : un modèle que vous avez choisi peut autoriser des actions ordinaires, chaque décision est enregistrée, et toute erreur, expiration ou réponse peu claire vous demande.",
      turnOn: "Activer la révision automatique",
      turnedOn:
        "Activée. Elle n'agit que si le réviseur répond et que la décision est enregistrée ; sinon, elle vous demande.",
      on: "Activée : {{provider}} · {{model}}",
      turnOff: "Désactiver la révision automatique",
      turnedOff: "Désactivée. Elle vous demandera de nouveau.",
      killAll: "Désactiver partout",
      killed: "Désactivée pour tous les Bot de cet ordinateur.",
      failed: "Impossible de modifier ({{code}}).",
      replayTitle: "Tester sur des décisions récentes",
      replayHint:
        "Exécute le réviseur avec vos consignes actuelles sur les 25 dernières décisions auxquelles vous avez répondu. Cela fait jusqu'à 25 appels au modèle, un par décision. Rien n'est enregistré.",
      replayRun: "Tester sur des décisions récentes",
      replayDone: "Test terminé.",
      replaySummary:
        "Agreed with you on {{agreed}} of {{reviewed}}. It would have let through {{letThrough}} you denied, denied {{denied}} you allowed, and asked about {{asked}} you allowed. {{unreviewed}} had no usable answer.",
      replayNone: "Aucune décision répondue à tester pour l'instant.",
      replayRow:
        "{{summary}} — vous : {{owner}} ; réviseur : {{would}}. {{reason}}",
      replayOwnerAllow: "autorisé",
      replayOwnerDeny: "refusé",
      replayWouldProceed: "aurait exécuté",
      replayWouldDeny: "would deny",
      replayWouldAsk: "aurait demandé",
      recentTitle: "Décisions récentes",
      recentNone: "Aucune pour l'instant.",
      recent: {
        allow: "{{time}} : exécutée sans demander. {{reason}}",
        deny: "{{time}}: denied without asking. {{reason}}",
        ask: "{{time}} : vous a demandé. {{reason}}",
        error: "{{time}} : échec du réviseur. {{reason}}",
        control: "{{time}} : {{event}}",
      },
      event: {
        enabled: "activée",
        disabled: "désactivée",
        killed: "désactivée partout",
        guidance: "consignes modifiées",
      },
    },
    list: {
      title: "Autorisé sans demander",
      hint: "Ces actions s’exécutent sans vous demander d’abord. Désactivez-en une et le Bot redemandera la prochaine fois.",
      empty: "Rien n’est autorisé sans demander pour ce Bot.",
      scope: {
        conversation: "Pour cette conversation",
        always: "Toujours ici",
      },
      kind: {
        delete: "Supprimer",
        send: "Envoyer à d’autres personnes",
        post: "Publier",
      },
      lastUsed: "Dernier usage {{time}}",
      neverUsed: "Pas encore utilisé",
      reference: "Référence du journal d’exécution {{ref}}",
      turnOff: "Désactiver",
      turnOffFor: "Désactiver {{scope}} pour {{tool}}",
      turningOff: "Désactivation",
      turnedOff: "Désactivé. Le Bot demandera d’abord la prochaine fois.",
      unavailable:
        "La liste des actions autorisées n’a pas pu être lue. D’ici là, chaque action demande d’abord. ({{code}})",
      failed: "Impossible de le désactiver ({{code}}). Il reste autorisé.",
      denied:
        "Seul le propriétaire peut modifier ce qui est autorisé sans demander.",
      otherTools: "Autres outils",
    },
    whatIf: {
      title: "Et si",
      hint: "Décrivez une action pour voir chaque contrôle qu'elle rencontrerait. Rien n'est ouvert.",
      address: "Adresse du site",
      label: "Texte du bouton ou du champ (facultatif)",
      stepLabel: "Étape",
      step: { navigate: "Ouvrir la page", click: "Cliquer", type: "Saisir" },
      run: "Voir la réponse",
      checking: "Vérification…",
      failed: "Vérification impossible. {{code}}",
      unsupported:
        "Pas encore disponible sur cet ordinateur. Mettez-le à jour.",
      verdict: {
        runs: "Elle s'exécuterait sans demander.",
        asks: "Elle vous demanderait d'abord.",
        blocked: "Vos règles la bloqueraient.",
        owner_does_it: "Elle vous serait laissée.",
        never: "Elle n'est jamais autorisée.",
      },
      control: {
        never_allowed: "Limites fixes",
        sign_in: "Connexions et mots de passe",
        rules: "Vos règles de sites",
        always_ask: "Actions qui demandent toujours",
        ask_first: "Demander avant chaque action",
      },
      result: {
        passes: "Passe",
        asks: "Vous demande",
        stops: "L'arrête",
        not_reached: "Non atteint",
      },
      rule: "Règle {{n}}",
      limit:
        "Une réponse « Toujours autoriser » enregistrée ou l'examen automatique peut répondre à une étape qui demande.",
    },
    rulesCheck: {
      covers:
        "Choisissez les sites que les actions de ce Bot sur l’ordinateur peuvent ouvrir et utiliser. Les règles de blocage l’emportent. Les outils de navigateur ordinaires, les téléchargements, les envois, les commandes et les fichiers ne sont pas couverts.",
      notSetUp:
        "Cet ordinateur n’a aucune trace indiquant que cette discussion appartient à ce Bot ; impossible d’y définir des règles pour l’instant. Démarrez une nouvelle discussion avec ce Bot sur cet ordinateur, puis réessayez. ({{code}})",
      title: "Essayer un site",
      hint: "Voyez ce que ces règles feraient d’une page avant que le Bot n’essaie. Rien n’est ouvert.",
      address: "Adresse du site",
      kindLabel: "Ce que ferait le Bot",
      kind: {
        navigate: "Ouvrir la page",
        interact: "Cliquer ou saisir sur la page",
      },
      run: "Vérifier",
      checking: "Vérification",
      usingDraft: "Avec vos modifications non enregistrées.",
      usingSaved: "Avec les règles enregistrées.",
      fixRules: "Corrigez les règles ci-dessus pour les vérifier.",
      allowed: "Autorisé",
      blocked: "Bloqué",
      byRule: "La règle {{n}} décide : {{pattern}}",
      byDefault:
        "Aucune règle ne correspond à ce site, donc le réglage des sites sans correspondance s’applique.",
      notAddress:
        "Ce n’est pas une adresse web que le Bot peut ouvrir. Elle doit commencer par http:// ou https://, et elle est bloquée dès qu’il existe des règles.",
      previewNote:
        "Vous demandez aussi avant chaque action, donc ceci attendrait votre accord.",
      failed: "La vérification n’a pas pu s’exécuter ({{code}}).",
      unavailable:
        "Les règles de l’ordinateur ne peuvent pas encore être modifiées sur cet ordinateur. Mettez Amble à jour dessus pour les utiliser.",
    },
  },
  ja: {
    autoReview: {
      title: "自動レビュー",
      hint: "選んだモデルが、通常の Bot の操作を確認なしで実行できるようにすることがあります。モデルが見るのは操作の種類、ツールまたはサイト、短い要約、使用する要素です。パスワード、Cookie、トークン、ファイル、入力した秘密は見ません。組み込みのルールは、お金、認証情報、削除、送信、共有、投稿について引き続き確認します。エラー、タイムアウト、不明瞭な回答はすべてあなたへの確認になります。自動の決定は実行前にこのコンピューターのログに記録されます。このコンピューターのアカウントを管理する人はそのログを書き換えられます。これは利便性であり、セキュリティ境界ではありません。",
      manual: "Manual",
      manualHint: "Every action asks you. This is the default.",
      smart: "Smart",
      warningGeneral:
        "An approval answers one action. A model can be wrong, and an automatic decision is not a security boundary. Every automatic decision is written to a log on this computer before it takes effect; someone who controls this computer's account could rewrite that log.",
      warningSmart:
        "Smart review uses a model to assess risk. Low-risk actions are auto-approved for that action only. Genuinely dangerous actions are auto-denied. Uncertain cases escalate to a manual prompt. Money, credentials, deletion, sending, sharing and posting always ask you and never reach the model. Any error, timeout or unclear answer asks you instead.",
      chainBad:
        "決定ログの検証に失敗したため、自動レビューは動作せず、Bot は毎回あなたに確認します。({{code}})",
      modelHint:
        "設定済みのモデルから選んでください。設定していないプロバイダーには何も送られません。",
      noModels:
        "利用可能な設定済みプロバイダーがありません。先に設定 → AI とエージェントで設定してください。",
      guidanceLabel: "レビュー担当への指示",
      guidanceHint:
        "組織が人に確認してほしいこと、または日常的なことを書いてください。組み込みの安全が常に優先されます。保存前に確認してください。",
      checkGuidance: "指示を確認",
      saveGuidance: "指示を保存",
      guidanceSaved: "指示を保存しました。",
      guidanceOk: "指示として読めます。組み込みの安全が常に優先されます。",
      guidanceRefused: "これは保存されません。{{reason}}",
      ackHint:
        "有効にするとこの文が記録されます。選んだモデルが通常の操作を許可することがあり、すべての決定が記録され、エラー、タイムアウト、不明瞭な回答はあなたに確認されます。",
      turnOn: "自動レビューを有効にする",
      turnedOn:
        "有効にしました。レビュー担当が回答し決定が記録されたときだけ実行し、それ以外はあなたに確認します。",
      on: "有効: {{provider}} · {{model}}",
      turnOff: "自動レビューを無効にする",
      turnedOff: "無効にしました。次回から確認します。",
      killAll: "すべて無効にする",
      killed: "このコンピューターのすべての Bot で無効にしました。",
      failed: "変更できませんでした ({{code}})。",
      replayTitle: "最近の決定で試す",
      replayHint:
        "現在の指示で、あなたが回答した直近 25 件の決定をレビュー担当に実行させます。最大 25 回のモデル呼び出しです。何も保存されません。",
      replayRun: "最近の決定で試す",
      replayDone: "テストが終了しました。",
      replaySummary:
        "Agreed with you on {{agreed}} of {{reviewed}}. It would have let through {{letThrough}} you denied, denied {{denied}} you allowed, and asked about {{asked}} you allowed. {{unreviewed}} had no usable answer.",
      replayNone: "試せる回答済みの決定はまだありません。",
      replayRow:
        "{{summary}} — あなた: {{owner}}、レビュー担当: {{would}}。{{reason}}",
      replayOwnerAllow: "許可",
      replayOwnerDeny: "拒否",
      replayWouldProceed: "実行した",
      replayWouldDeny: "would deny",
      replayWouldAsk: "確認した",
      recentTitle: "最近の決定",
      recentNone: "まだありません。",
      recent: {
        allow: "{{time}}: 確認なしで実行。{{reason}}",
        deny: "{{time}}: denied without asking. {{reason}}",
        ask: "{{time}}: あなたに確認。{{reason}}",
        error: "{{time}}: レビュー担当が失敗。{{reason}}",
        control: "{{time}}: {{event}}",
      },
      event: {
        enabled: "有効化",
        disabled: "無効化",
        killed: "すべて無効化",
        guidance: "指示を変更",
      },
    },
    list: {
      title: "確認なしで許可",
      hint: "これらの操作は事前に確認せず実行されます。1 つをオフにすると、次回から Bot は確認します。",
      empty: "この Bot に確認なしで許可されているものはありません。",
      scope: { conversation: "この会話のみ", always: "ここでは常に" },
      kind: {
        delete: "削除",
        send: "他の人への送信",
        post: "投稿・公開",
      },
      lastUsed: "最終使用 {{time}}",
      neverUsed: "まだ使われていません",
      reference: "実行監査の参照 {{ref}}",
      turnOff: "オフにする",
      turnOffFor: "{{tool}} の「{{scope}}」をオフにする",
      turningOff: "オフにしています",
      turnedOff: "オフにしました。次回から Bot は先に確認します。",
      unavailable:
        "許可した操作の一覧を読み取れませんでした。読み取れるまで、すべての操作で先に確認します。({{code}})",
      failed: "オフにできませんでした（{{code}}）。引き続き許可されています。",
      denied: "確認なしで許可する内容を変更できるのはオーナーだけです。",
      otherTools: "その他のツール",
    },
    whatIf: {
      title: "もしも",
      hint: "操作を1つ指定すると、通過する各チェックを確認できます。何も開きません。",
      address: "サイトのアドレス",
      label: "ボタンや入力欄の文字（任意）",
      stepLabel: "ステップ",
      step: { navigate: "ページを開く", click: "クリック", type: "入力" },
      run: "結果を表示",
      checking: "確認中…",
      failed: "確認できませんでした。{{code}}",
      unsupported:
        "このコンピューターではまだ利用できません。更新してください。",
      verdict: {
        runs: "確認なしで実行されます。",
        asks: "先にあなたに確認します。",
        blocked: "ルールによりブロックされます。",
        owner_does_it: "あなた自身の操作に任されます。",
        never: "許可されることはありません。",
      },
      control: {
        never_allowed: "固定の制限",
        sign_in: "サインインとパスワード",
        rules: "サイトのルール",
        always_ask: "常に確認する操作",
        ask_first: "操作のたびに確認",
      },
      result: {
        passes: "通過",
        asks: "確認する",
        stops: "停止",
        not_reached: "未到達",
      },
      rule: "ルール {{n}}",
      limit:
        "確認が必要なステップは、保存済みの「常に許可」や自動レビューが回答することがあります。",
    },
    rulesCheck: {
      covers:
        "このBotのコンピューター操作で開いて使えるサイトを選びます。ブロックのルールが優先されます。通常のブラウザーツール、ダウンロード、アップロード、コマンド、ファイルは対象外です。",
      notSetUp:
        "このコンピューターには、このチャットがこのBotのものだという記録がないため、まだルールを設定できません。このコンピューターでこのBotとの新しいチャットを始めてから、もう一度お試しください。（{{code}}）",
      title: "サイトを試す",
      hint: "Bot が試す前に、これらのルールがページをどう扱うかを確認します。何も開きません。",
      address: "サイトのアドレス",
      kindLabel: "Bot の操作",
      kind: {
        navigate: "ページを開く",
        interact: "ページでクリックまたは入力する",
      },
      run: "確認",
      checking: "確認中",
      usingDraft: "未保存の編集内容を使っています。",
      usingSaved: "保存済みのルールを使っています。",
      fixRules: "確認するには、上のルールを修正してください。",
      allowed: "許可",
      blocked: "ブロック",
      byRule: "ルール {{n}} が判断: {{pattern}}",
      byDefault:
        "このサイトに一致するルールがないため、一致しないサイトの設定が適用されます。",
      notAddress:
        "Bot が開ける Web アドレスではありません。http:// または https:// で始める必要があり、ルールがあるとブロックされます。",
      previewNote:
        "各操作の前に確認する設定でもあるため、これはあなたの承認を待ちます。",
      failed: "確認を実行できませんでした（{{code}}）。",
      unavailable:
        "このコンピュータでは、コンピュータのルールをまだ編集できません。使うには、そのコンピュータの Amble を更新してください。",
    },
  },
  ko: {
    autoReview: {
      title: "자동 검토",
      hint: "선택한 모델이 일반적인 Bot 작업을 먼저 묻지 않고 실행하도록 허용할 수 있습니다. 모델은 작업 종류, 도구 또는 사이트, 짧은 요약, 사용할 요소를 봅니다. 비밀번호, 쿠키, 토큰, 파일, 입력한 비밀은 보지 않습니다. 내장 규칙은 금전, 자격 증명, 삭제, 전송, 공유, 게시에 대해 계속 묻습니다. 오류, 시간 초과, 불명확한 답변은 모두 사용자에게 묻습니다. 모든 자동 결정은 실행 전에 이 컴퓨터의 로그에 기록됩니다. 이 컴퓨터 계정을 관리하는 사람은 로그를 다시 쓸 수 있습니다. 편의 기능이며 보안 경계가 아닙니다.",
      manual: "Manual",
      manualHint: "Every action asks you. This is the default.",
      smart: "Smart",
      warningGeneral:
        "An approval answers one action. A model can be wrong, and an automatic decision is not a security boundary. Every automatic decision is written to a log on this computer before it takes effect; someone who controls this computer's account could rewrite that log.",
      warningSmart:
        "Smart review uses a model to assess risk. Low-risk actions are auto-approved for that action only. Genuinely dangerous actions are auto-denied. Uncertain cases escalate to a manual prompt. Money, credentials, deletion, sending, sharing and posting always ask you and never reach the model. Any error, timeout or unclear answer asks you instead.",
      chainBad:
        "결정 로그 검증에 실패하여 자동 검토가 작동하지 않고 Bot이 매번 묻습니다. ({{code}})",
      modelHint:
        "설정된 모델 중 하나를 선택하세요. 설정하지 않은 공급자에게는 아무것도 전송되지 않습니다.",
      noModels:
        "준비된 공급자가 없습니다. 먼저 설정 → AI 및 에이전트에서 설정하세요.",
      guidanceLabel: "검토자 지침",
      guidanceHint:
        "조직이 사람에게 확인해야 하는 일이나 일상적인 일을 적으세요. 내장 안전이 항상 우선합니다. 저장 전에 확인하세요.",
      checkGuidance: "지침 확인",
      saveGuidance: "지침 저장",
      guidanceSaved: "지침을 저장했습니다.",
      guidanceOk: "지침으로 읽힙니다. 내장 안전이 항상 우선합니다.",
      guidanceRefused: "저장되지 않습니다. {{reason}}",
      ackHint:
        "켜면 이 문장이 기록됩니다. 선택한 모델이 일반 작업을 허용할 수 있고, 모든 결정이 기록되며, 오류, 시간 초과, 불명확한 답변은 사용자에게 묻습니다.",
      turnOn: "자동 검토 켜기",
      turnedOn:
        "켰습니다. 검토자가 답하고 결정이 기록될 때만 실행하며, 그렇지 않으면 묻습니다.",
      on: "켜짐: {{provider}} · {{model}}",
      turnOff: "자동 검토 끄기",
      turnedOff: "껐습니다. 다시 묻습니다.",
      killAll: "모두 끄기",
      killed: "이 컴퓨터의 모든 Bot에 대해 껐습니다.",
      failed: "변경할 수 없습니다 ({{code}}).",
      replayTitle: "최근 결정으로 시험",
      replayHint:
        "현재 지침으로 최근에 답한 25개 결정에 검토자를 실행합니다. 최대 25번의 모델 호출입니다. 아무것도 저장되지 않습니다.",
      replayRun: "최근 결정으로 시험",
      replayDone: "시험이 끝났습니다.",
      replaySummary:
        "Agreed with you on {{agreed}} of {{reviewed}}. It would have let through {{letThrough}} you denied, denied {{denied}} you allowed, and asked about {{asked}} you allowed. {{unreviewed}} had no usable answer.",
      replayNone: "시험할 답변된 결정이 아직 없습니다.",
      replayRow:
        "{{summary}} — 사용자: {{owner}}; 검토자: {{would}}. {{reason}}",
      replayOwnerAllow: "허용",
      replayOwnerDeny: "거부",
      replayWouldProceed: "실행했을 것",
      replayWouldDeny: "would deny",
      replayWouldAsk: "물었을 것",
      recentTitle: "최근 결정",
      recentNone: "아직 없습니다.",
      recent: {
        allow: "{{time}}: 묻지 않고 실행. {{reason}}",
        deny: "{{time}}: denied without asking. {{reason}}",
        ask: "{{time}}: 사용자에게 물음. {{reason}}",
        error: "{{time}}: 검토자 실패. {{reason}}",
        control: "{{time}}: {{event}}",
      },
      event: {
        enabled: "켬",
        disabled: "껐음",
        killed: "모두 껐음",
        guidance: "지침 변경",
      },
    },
    list: {
      title: "묻지 않고 허용",
      hint: "이 작업들은 먼저 묻지 않고 실행됩니다. 하나를 끄면 다음부터 Bot이 다시 묻습니다.",
      empty: "이 Bot에 묻지 않고 허용된 항목이 없습니다.",
      scope: { conversation: "이 대화에서만", always: "여기서는 항상" },
      kind: {
        delete: "삭제",
        send: "다른 사람에게 보내기",
        post: "게시",
      },
      lastUsed: "마지막 사용 {{time}}",
      neverUsed: "아직 사용되지 않음",
      reference: "실행 감사 참조 {{ref}}",
      turnOff: "끄기",
      turnOffFor: "{{tool}}의 {{scope}} 끄기",
      turningOff: "끄는 중",
      turnedOff: "껐습니다. 다음부터 Bot이 먼저 묻습니다.",
      unavailable:
        "허용된 작업 목록을 읽을 수 없습니다. 읽을 수 있을 때까지 모든 작업이 먼저 묻습니다. ({{code}})",
      failed: "끌 수 없습니다({{code}}). 여전히 허용되어 있습니다.",
      denied: "묻지 않고 허용할 항목은 소유자만 변경할 수 있습니다.",
      otherTools: "다른 도구",
    },
    whatIf: {
      title: "만약에",
      hint: "작업 하나를 설명하면 거치게 될 각 통제를 보여 줍니다. 아무것도 열지 않습니다.",
      address: "사이트 주소",
      label: "버튼 또는 입력란 텍스트(선택)",
      stepLabel: "단계",
      step: { navigate: "페이지 열기", click: "클릭", type: "입력" },
      run: "결과 보기",
      checking: "확인 중…",
      failed: "확인하지 못했습니다. {{code}}",
      unsupported: "이 컴퓨터에서는 아직 사용할 수 없습니다. 업데이트하세요.",
      verdict: {
        runs: "묻지 않고 실행됩니다.",
        asks: "먼저 사용자에게 묻습니다.",
        blocked: "규칙에 따라 차단됩니다.",
        owner_does_it: "사용자가 직접 하도록 남겨 둡니다.",
        never: "절대 허용되지 않습니다.",
      },
      control: {
        never_allowed: "고정 제한",
        sign_in: "로그인 및 비밀번호",
        rules: "사이트 규칙",
        always_ask: "항상 묻는 작업",
        ask_first: "모든 작업 전에 묻기",
      },
      result: {
        passes: "통과",
        asks: "물어봄",
        stops: "중단",
        not_reached: "도달하지 않음",
      },
      rule: "규칙 {{n}}",
      limit:
        "묻는 단계는 저장된 '항상 허용' 답변이나 자동 검토가 대신 답할 수 있습니다.",
    },
    rulesCheck: {
      covers:
        "이 Bot의 컴퓨터 작업이 열고 사용할 수 있는 사이트를 선택하세요. 차단 규칙이 우선합니다. 일반 브라우저 도구, 다운로드, 업로드, 명령, 파일은 적용되지 않습니다.",
      notSetUp:
        "이 컴퓨터에는 이 채팅이 이 Bot의 것이라는 기록이 없어 아직 규칙을 설정할 수 없습니다. 이 컴퓨터에서 이 Bot과 새 채팅을 시작한 뒤 다시 시도하세요. ({{code}})",
      title: "사이트 시험하기",
      hint: "Bot이 시도하기 전에 이 규칙이 페이지를 어떻게 처리할지 확인합니다. 아무것도 열리지 않습니다.",
      address: "사이트 주소",
      kindLabel: "Bot이 할 일",
      kind: {
        navigate: "페이지 열기",
        interact: "페이지에서 클릭하거나 입력하기",
      },
      run: "확인",
      checking: "확인하는 중",
      usingDraft: "저장하지 않은 편집 내용을 사용합니다.",
      usingSaved: "저장된 규칙을 사용합니다.",
      fixRules: "확인하려면 위의 규칙을 먼저 고치세요.",
      allowed: "허용됨",
      blocked: "차단됨",
      byRule: "규칙 {{n}}이(가) 결정: {{pattern}}",
      byDefault:
        "이 사이트와 일치하는 규칙이 없어 일치하지 않는 사이트 설정이 적용됩니다.",
      notAddress:
        "Bot이 열 수 있는 웹 주소가 아닙니다. http:// 또는 https://로 시작해야 하며, 규칙이 하나라도 있으면 차단됩니다.",
      previewNote:
        "모든 작업 전에 묻도록 설정되어 있으므로 이 작업도 승인을 기다립니다.",
      failed: "확인을 실행할 수 없습니다({{code}}).",
      unavailable:
        "이 컴퓨터에서는 컴퓨터 규칙을 아직 편집할 수 없습니다. 사용하려면 해당 컴퓨터의 Amble을 업데이트하세요.",
    },
  },
  "pt-BR": {
    autoReview: {
      title: "Revisão automática",
      hint: "Um modelo que você escolher pode permitir que ações comuns do Bot sejam executadas sem perguntar antes. Ele vê o tipo de ação, a ferramenta ou o site, um resumo curto, e o elemento que usaria; nunca vê senhas, cookies, tokens, arquivos ou segredos digitados. As regras integradas continuam perguntando sobre dinheiro, credenciais, exclusão, envio, compartilhamento e publicação. Qualquer erro, tempo esgotado ou resposta pouco clara pergunta a você. Cada decisão automática é registrada em um log no seu computador antes de ser executada; quem controla a conta deste computador pode reescrever esse log. É uma conveniência, não uma barreira de segurança.",
      manual: "Manual",
      manualHint: "Every action asks you. This is the default.",
      smart: "Smart",
      warningGeneral:
        "An approval answers one action. A model can be wrong, and an automatic decision is not a security boundary. Every automatic decision is written to a log on this computer before it takes effect; someone who controls this computer's account could rewrite that log.",
      warningSmart:
        "Smart review uses a model to assess risk. Low-risk actions are auto-approved for that action only. Genuinely dangerous actions are auto-denied. Uncertain cases escalate to a manual prompt. Money, credentials, deletion, sending, sharing and posting always ask you and never reach the model. Any error, timeout or unclear answer asks you instead.",
      chainBad:
        "O log de decisões não passou na verificação, então a revisão automática não agirá e o Bot perguntará a você sempre. ({{code}})",
      modelHint:
        "Escolha um dos seus modelos configurados. Nada é enviado a um provedor que você não configurou.",
      noModels:
        "Nenhum provedor configurado está pronto. Configure um em Ajustes → IA e agentes primeiro.",
      guidanceLabel: "Orientações para o revisor",
      guidanceHint:
        "Diga para que sua organização precisa de uma pessoa, ou o que é rotina. A segurança integrada continua primeiro. Verifique antes de salvar.",
      checkGuidance: "Verificar orientações",
      saveGuidance: "Salvar orientações",
      guidanceSaved: "Orientações salvas.",
      guidanceOk:
        "Lê-se como orientação. A segurança integrada continua primeiro.",
      guidanceRefused: "Isto não será salvo. {{reason}}",
      ackHint:
        "Ao ativar, esta frase é registrada: um modelo que você escolheu pode permitir ações comuns, cada decisão é registrada, e qualquer erro, tempo esgotado ou resposta pouco clara pergunta a você.",
      turnOn: "Ativar a revisão automática",
      turnedOn:
        "Ativada. Só age quando o revisor responde e a decisão é registrada; caso contrário, pergunta a você.",
      on: "Ativada: {{provider}} · {{model}}",
      turnOff: "Desativar a revisão automática",
      turnedOff: "Desativada. Vai perguntar novamente.",
      killAll: "Desativar em todos os lugares",
      killed: "Desativada para todos os Bots neste computador.",
      failed: "Não foi possível alterar ({{code}}).",
      replayTitle: "Testar com decisões recentes",
      replayHint:
        "Executa o revisor com suas orientações atuais sobre as últimas 25 decisões que você respondeu. São até 25 chamadas ao modelo, uma por decisão. Nada é salvo.",
      replayRun: "Testar com decisões recentes",
      replayDone: "Teste concluído.",
      replaySummary:
        "Agreed with you on {{agreed}} of {{reviewed}}. It would have let through {{letThrough}} you denied, denied {{denied}} you allowed, and asked about {{asked}} you allowed. {{unreviewed}} had no usable answer.",
      replayNone: "Ainda não há decisões respondidas para testar.",
      replayRow:
        "{{summary}} — você: {{owner}}; revisor: {{would}}. {{reason}}",
      replayOwnerAllow: "permitiu",
      replayOwnerDeny: "negou",
      replayWouldProceed: "teria executado",
      replayWouldDeny: "would deny",
      replayWouldAsk: "teria perguntado",
      recentTitle: "Decisões recentes",
      recentNone: "Nenhuma ainda.",
      recent: {
        allow: "{{time}}: executou sem perguntar. {{reason}}",
        deny: "{{time}}: denied without asking. {{reason}}",
        ask: "{{time}}: perguntou a você. {{reason}}",
        error: "{{time}}: o revisor falhou. {{reason}}",
        control: "{{time}}: {{event}}",
      },
      event: {
        enabled: "ativada",
        disabled: "desativada",
        killed: "desativada em todos os lugares",
        guidance: "orientações alteradas",
      },
    },
    list: {
      title: "Permitido sem perguntar",
      hint: "Estas ações são executadas sem perguntar antes. Desative uma e o Bot voltará a perguntar na próxima vez.",
      empty: "Nada é permitido sem perguntar para este Bot.",
      scope: { conversation: "Para esta conversa", always: "Sempre aqui" },
      kind: {
        delete: "Excluir",
        send: "Enviar para outras pessoas",
        post: "Publicar",
      },
      lastUsed: "Último uso {{time}}",
      neverUsed: "Ainda não usado",
      reference: "Referência do registro de execuções {{ref}}",
      turnOff: "Desativar",
      turnOffFor: "Desativar {{scope}} para {{tool}}",
      turningOff: "Desativando",
      turnedOff: "Desativado. O Bot perguntará primeiro na próxima vez.",
      unavailable:
        "Não foi possível ler a lista de ações permitidas. Até lá, toda ação pergunta primeiro. ({{code}})",
      failed: "Não foi possível desativar ({{code}}). Continua permitido.",
      denied:
        "Somente o proprietário pode alterar o que é permitido sem perguntar.",
      otherTools: "Outras ferramentas",
    },
    whatIf: {
      title: "E se",
      hint: "Descreva uma ação para ver cada controle que ela encontraria. Nada é aberto.",
      address: "Endereço do site",
      label: "Texto do botão ou campo (opcional)",
      stepLabel: "Etapa",
      step: { navigate: "Abrir página", click: "Clicar", type: "Digitar" },
      run: "Ver resposta",
      checking: "Verificando…",
      failed: "Não foi possível verificar. {{code}}",
      unsupported: "Ainda não disponível neste computador. Atualize-o.",
      verdict: {
        runs: "Seria executada sem perguntar.",
        asks: "Perguntaria a você primeiro.",
        blocked: "Suas regras a bloqueariam.",
        owner_does_it: "Ficaria para você fazer.",
        never: "Nunca é permitida.",
      },
      control: {
        never_allowed: "Limites fixos",
        sign_in: "Logins e senhas",
        rules: "Suas regras de sites",
        always_ask: "Ações que sempre perguntam",
        ask_first: "Perguntar antes de cada ação",
      },
      result: {
        passes: "Passa",
        asks: "Pergunta a você",
        stops: "Interrompe",
        not_reached: "Não alcançado",
      },
      rule: "Regra {{n}}",
      limit:
        "Uma resposta salva de Sempre permitir ou a revisão automática pode responder uma etapa que pergunta.",
    },
    rulesCheck: {
      covers:
        "Escolha quais sites as ações deste Bot no computador podem abrir e usar. As regras de bloqueio prevalecem. Ferramentas comuns de navegador, downloads, uploads, comandos e arquivos não são cobertos.",
      notSetUp:
        "Este computador não tem registro de que esta conversa seja deste Bot, então ainda não é possível definir regras para ela. Inicie uma nova conversa com este Bot neste computador e tente de novo. ({{code}})",
      title: "Testar um site",
      hint: "Veja o que estas regras fariam com uma página antes de o Bot tentar. Nada é aberto.",
      address: "Endereço do site",
      kindLabel: "O que o Bot faria",
      kind: {
        navigate: "Abrir a página",
        interact: "Clicar ou digitar na página",
      },
      run: "Verificar",
      checking: "Verificando",
      usingDraft: "Usando suas edições não salvas.",
      usingSaved: "Usando as regras salvas.",
      fixRules: "Corrija as regras acima para verificá-las.",
      allowed: "Permitido",
      blocked: "Bloqueado",
      byRule: "A regra {{n}} decide: {{pattern}}",
      byDefault:
        "Nenhuma regra corresponde a este site, então vale a configuração para sites sem correspondência.",
      notAddress:
        "Este não é um endereço da web que o Bot possa abrir. Ele deve começar com http:// ou https://, e é bloqueado assim que existe qualquer regra.",
      previewNote:
        "Você também pergunta antes de cada ação, então isto aguardaria sua aprovação.",
      failed: "Não foi possível executar a verificação ({{code}}).",
      unavailable:
        "As regras do computador ainda não podem ser editadas neste computador. Atualize o Amble nele para usá-las.",
    },
  },
  ru: {
    autoReview: {
      title: "Автоматическая проверка",
      hint: "Выбранная вами модель может разрешать обычные действия Bot без вопроса. Она видит тип действия, инструмент или сайт, краткое описание, и элемент, который будет использован; она никогда не видит пароли, cookie, токены, файлы или введённые секреты. Встроенные правила по-прежнему спрашивают о деньгах, учётных данных, удалении, отправке, публикации и обмене. Любая ошибка, тайм-аут или неясный ответ спрашивает вас. Каждое автоматическое решение записывается в журнал на вашем компьютере до выполнения; тот, кто управляет учётной записью этого компьютера, может переписать журнал. Это удобство, а не граница безопасности.",
      manual: "Manual",
      manualHint: "Every action asks you. This is the default.",
      smart: "Smart",
      warningGeneral:
        "An approval answers one action. A model can be wrong, and an automatic decision is not a security boundary. Every automatic decision is written to a log on this computer before it takes effect; someone who controls this computer's account could rewrite that log.",
      warningSmart:
        "Smart review uses a model to assess risk. Low-risk actions are auto-approved for that action only. Genuinely dangerous actions are auto-denied. Uncertain cases escalate to a manual prompt. Money, credentials, deletion, sending, sharing and posting always ask you and never reach the model. Any error, timeout or unclear answer asks you instead.",
      chainBad:
        "Журнал решений не прошёл проверку, поэтому автоматическая проверка не будет действовать, и Bot спросит вас каждый раз. ({{code}})",
      modelHint:
        "Выберите одну из настроенных моделей. Ничего не отправляется провайдеру, который вы не настроили.",
      noModels:
        "Нет готового настроенного провайдера. Сначала настройте его в Настройки → ИИ и агенты.",
      guidanceLabel: "Указания для проверяющего",
      guidanceHint:
        "Скажите, для чего вашей организации нужен человек, или что является обычным. Встроенная безопасность всегда впереди. Проверьте перед сохранением.",
      checkGuidance: "Проверить указания",
      saveGuidance: "Сохранить указания",
      guidanceSaved: "Указания сохранены.",
      guidanceOk:
        "Читается как указание. Встроенная безопасность всегда впереди.",
      guidanceRefused: "Это не будет сохранено. {{reason}}",
      ackHint:
        "При включении записывается эта фраза: выбранная вами модель может разрешать обычные действия, каждое решение записывается, а любая ошибка, тайм-аут или неясный ответ спрашивает вас.",
      turnOn: "Включить автоматическую проверку",
      turnedOn:
        "Включено. Действует только когда проверяющий ответил и решение записано; иначе спрашивает вас.",
      on: "Включено: {{provider}} · {{model}}",
      turnOff: "Выключить автоматическую проверку",
      turnedOff: "Выключено. Снова будет спрашивать.",
      killAll: "Выключить везде",
      killed: "Выключено для всех Bot на этом компьютере.",
      failed: "Не удалось изменить ({{code}}).",
      replayTitle: "Проверить на недавних решениях",
      replayHint:
        "Запускает проверяющего с текущими указаниями на последние 25 решений, на которые вы ответили. Это до 25 вызовов модели, по одному на решение. Ничего не сохраняется.",
      replayRun: "Проверить на недавних решениях",
      replayDone: "Проверка завершена.",
      replaySummary:
        "Agreed with you on {{agreed}} of {{reviewed}}. It would have let through {{letThrough}} you denied, denied {{denied}} you allowed, and asked about {{asked}} you allowed. {{unreviewed}} had no usable answer.",
      replayNone: "Пока нет отвеченных решений для проверки.",
      replayRow:
        "{{summary}} — вы: {{owner}}; проверяющий: {{would}}. {{reason}}",
      replayOwnerAllow: "разрешили",
      replayOwnerDeny: "отклонили",
      replayWouldProceed: "выполнил бы",
      replayWouldDeny: "would deny",
      replayWouldAsk: "спросил бы",
      recentTitle: "Недавние решения",
      recentNone: "Пока нет.",
      recent: {
        allow: "{{time}}: выполнено без вопроса. {{reason}}",
        deny: "{{time}}: denied without asking. {{reason}}",
        ask: "{{time}}: спросил вас. {{reason}}",
        error: "{{time}}: проверяющий ошибся. {{reason}}",
        control: "{{time}}: {{event}}",
      },
      event: {
        enabled: "включено",
        disabled: "выключено",
        killed: "выключено везде",
        guidance: "указания изменены",
      },
    },
    list: {
      title: "Разрешено без вопросов",
      hint: "Эти действия выполняются без предварительного вопроса. Отключите одно, и в следующий раз Bot спросит снова.",
      empty: "Для этого Bot нет действий, разрешённых без вопросов.",
      scope: { conversation: "Для этой беседы", always: "Всегда здесь" },
      kind: {
        delete: "Удаление",
        send: "Отправка другим людям",
        post: "Публикация",
      },
      lastUsed: "Последнее использование {{time}}",
      neverUsed: "Ещё не использовалось",
      reference: "Ссылка на журнал запусков {{ref}}",
      turnOff: "Отключить",
      turnOffFor: "Отключить «{{scope}}» для {{tool}}",
      turningOff: "Отключение",
      turnedOff: "Отключено. В следующий раз Bot сначала спросит.",
      unavailable:
        "Не удалось прочитать список разрешённых действий. Пока это так, каждое действие сначала спрашивает. ({{code}})",
      failed:
        "Не удалось отключить ({{code}}). Действие по-прежнему разрешено.",
      denied: "Только владелец может менять то, что разрешено без вопросов.",
      otherTools: "Другие инструменты",
    },
    whatIf: {
      title: "Что если",
      hint: "Опишите одно действие, чтобы увидеть каждую проверку на его пути. Ничего не открывается.",
      address: "Адрес сайта",
      label: "Текст кнопки или поля (необязательно)",
      stepLabel: "Шаг",
      step: { navigate: "Открыть страницу", click: "Нажатие", type: "Ввод" },
      run: "Показать ответ",
      checking: "Проверка…",
      failed: "Не удалось проверить. {{code}}",
      unsupported: "Пока недоступно на этом компьютере. Обновите его.",
      verdict: {
        runs: "Выполнится без вопроса.",
        asks: "Сначала спросит вас.",
        blocked: "Ваши правила заблокируют это.",
        owner_does_it: "Это останется сделать вам.",
        never: "Это никогда не разрешено.",
      },
      control: {
        never_allowed: "Постоянные ограничения",
        sign_in: "Входы и пароли",
        rules: "Ваши правила сайтов",
        always_ask: "Действия, о которых всегда спрашивают",
        ask_first: "Спрашивать перед каждым действием",
      },
      result: {
        passes: "Проходит",
        asks: "Спрашивает вас",
        stops: "Останавливает",
        not_reached: "Не достигнуто",
      },
      rule: "Правило {{n}}",
      limit:
        "На шаг с вопросом может ответить сохранённое «Всегда разрешать» или автопроверка.",
    },
    rulesCheck: {
      covers:
        "Выберите, какие сайты можно открывать и использовать в действиях этого Bot на компьютере. Правила блокировки имеют приоритет. Обычные инструменты браузера, скачивание, отправка файлов, команды и файлы не охватываются.",
      notSetUp:
        "На этом компьютере нет записи о том, что этот чат принадлежит этому Bot, поэтому правила для него пока нельзя задать. Начните новый чат с этим Bot на этом компьютере и повторите попытку. ({{code}})",
      title: "Проверить сайт",
      hint: "Узнайте, как эти правила поступят со страницей, прежде чем Bot попробует. Ничего не открывается.",
      address: "Адрес сайта",
      kindLabel: "Что сделает Bot",
      kind: {
        navigate: "Открыть страницу",
        interact: "Нажать или ввести текст на странице",
      },
      run: "Проверить",
      checking: "Проверка",
      usingDraft: "Используются ваши несохранённые изменения.",
      usingSaved: "Используются сохранённые правила.",
      fixRules: "Исправьте правила выше, чтобы проверить их.",
      allowed: "Разрешено",
      blocked: "Заблокировано",
      byRule: "Решает правило {{n}}: {{pattern}}",
      byDefault:
        "Ни одно правило не подходит к этому сайту, поэтому действует настройка для сайтов без совпадений.",
      notAddress:
        "Это не веб-адрес, который Bot может открыть. Он должен начинаться с http:// или https:// и блокируется, как только появляются правила.",
      previewNote:
        "Вы также спрашиваете перед каждым действием, поэтому оно будет ждать вашего одобрения.",
      failed: "Не удалось выполнить проверку ({{code}}).",
      unavailable:
        "Правила компьютера пока нельзя изменять на этом компьютере. Обновите на нём Amble, чтобы пользоваться ими.",
    },
  },
  uk: {
    autoReview: {
      title: "Автоматичний перегляд",
      hint: "Обрана вами модель може дозволяти звичайні дії Bot без запитання. Вона бачить тип дії, інструмент або сайт, короткий опис, і елемент, який буде використано; вона ніколи не бачить паролі, cookie, токени, файли або введені секрети. Вбудовані правила й далі запитують про гроші, облікові дані, видалення, надсилання, публікацію та обмін. Будь-яка помилка, тайм-аут або нечітка відповідь запитує вас. Кожне автоматичне рішення записується в журнал на вашому комп'ютері до виконання; той, хто керує обліковим записом цього комп'ютера, може переписати журнал. Це зручність, а не межа безпеки.",
      manual: "Manual",
      manualHint: "Every action asks you. This is the default.",
      smart: "Smart",
      warningGeneral:
        "An approval answers one action. A model can be wrong, and an automatic decision is not a security boundary. Every automatic decision is written to a log on this computer before it takes effect; someone who controls this computer's account could rewrite that log.",
      warningSmart:
        "Smart review uses a model to assess risk. Low-risk actions are auto-approved for that action only. Genuinely dangerous actions are auto-denied. Uncertain cases escalate to a manual prompt. Money, credentials, deletion, sending, sharing and posting always ask you and never reach the model. Any error, timeout or unclear answer asks you instead.",
      chainBad:
        "Журнал рішень не пройшов перевірку, тому автоматичний перегляд не діятиме, і Bot запитуватиме вас щоразу. ({{code}})",
      modelHint:
        "Виберіть одну з налаштованих моделей. Нічого не надсилається постачальнику, якого ви не налаштували.",
      noModels:
        "Немає готового налаштованого постачальника. Спершу налаштуйте його в Налаштування → ШІ та агенти.",
      guidanceLabel: "Вказівки для перевіряча",
      guidanceHint:
        "Скажіть, для чого вашій організації потрібна людина, або що є звичайним. Вбудована безпека завжди попереду. Перевірте перед збереженням.",
      checkGuidance: "Перевірити вказівки",
      saveGuidance: "Зберегти вказівки",
      guidanceSaved: "Вказівки збережено.",
      guidanceOk: "Читається як вказівка. Вбудована безпека завжди попереду.",
      guidanceRefused: "Це не буде збережено. {{reason}}",
      ackHint:
        "Під час увімкнення записується ця фраза: обрана вами модель може дозволяти звичайні дії, кожне рішення записується, а будь-яка помилка, тайм-аут або нечітка відповідь запитує вас.",
      turnOn: "Увімкнути автоматичний перегляд",
      turnedOn:
        "Увімкнено. Діє лише коли перевіряч відповів і рішення записано; інакше запитує вас.",
      on: "Увімкнено: {{provider}} · {{model}}",
      turnOff: "Вимкнути автоматичний перегляд",
      turnedOff: "Вимкнено. Знову запитуватиме.",
      killAll: "Вимкнути всюди",
      killed: "Вимкнено для всіх Bot на цьому комп'ютері.",
      failed: "Не вдалося змінити ({{code}}).",
      replayTitle: "Перевірити на недавніх рішеннях",
      replayHint:
        "Запускає перевіряча з поточними вказівками на останні 25 рішень, на які ви відповіли. Це до 25 викликів моделі, по одному на рішення. Нічого не зберігається.",
      replayRun: "Перевірити на недавніх рішеннях",
      replayDone: "Перевірку завершено.",
      replaySummary:
        "Agreed with you on {{agreed}} of {{reviewed}}. It would have let through {{letThrough}} you denied, denied {{denied}} you allowed, and asked about {{asked}} you allowed. {{unreviewed}} had no usable answer.",
      replayNone: "Поки немає відповідених рішень для перевірки.",
      replayRow:
        "{{summary}} — ви: {{owner}}; перевіряч: {{would}}. {{reason}}",
      replayOwnerAllow: "дозволили",
      replayOwnerDeny: "відхилили",
      replayWouldProceed: "виконав би",
      replayWouldDeny: "would deny",
      replayWouldAsk: "запитав би",
      recentTitle: "Недавні рішення",
      recentNone: "Поки немає.",
      recent: {
        allow: "{{time}}: виконано без запитання. {{reason}}",
        deny: "{{time}}: denied without asking. {{reason}}",
        ask: "{{time}}: запитав вас. {{reason}}",
        error: "{{time}}: перевіряч помилився. {{reason}}",
        control: "{{time}}: {{event}}",
      },
      event: {
        enabled: "увімкнено",
        disabled: "вимкнено",
        killed: "вимкнено всюди",
        guidance: "вказівки змінено",
      },
    },
    list: {
      title: "Дозволено без запитів",
      hint: "Ці дії виконуються без попереднього запиту. Вимкніть одну, і наступного разу Bot запитає знову.",
      empty: "Для цього Bot немає дій, дозволених без запитів.",
      scope: { conversation: "Для цієї розмови", always: "Завжди тут" },
      kind: {
        delete: "Видалення",
        send: "Надсилання іншим людям",
        post: "Публікація",
      },
      lastUsed: "Останнє використання {{time}}",
      neverUsed: "Ще не використовувалося",
      reference: "Посилання на журнал запусків {{ref}}",
      turnOff: "Вимкнути",
      turnOffFor: "Вимкнути «{{scope}}» для {{tool}}",
      turningOff: "Вимикання",
      turnedOff: "Вимкнено. Наступного разу Bot спершу запитає.",
      unavailable:
        "Не вдалося прочитати список дозволених дій. Доки так, кожна дія спершу запитує. ({{code}})",
      failed: "Не вдалося вимкнути ({{code}}). Дію все ще дозволено.",
      denied: "Лише власник може змінювати те, що дозволено без запитів.",
      otherTools: "Інші інструменти",
    },
    whatIf: {
      title: "Що якщо",
      hint: "Опишіть одну дію, щоб побачити кожну перевірку на її шляху. Нічого не відкривається.",
      address: "Адреса сайту",
      label: "Текст кнопки або поля (необов’язково)",
      stepLabel: "Крок",
      step: {
        navigate: "Відкрити сторінку",
        click: "Клацання",
        type: "Введення",
      },
      run: "Показати відповідь",
      checking: "Перевірка…",
      failed: "Не вдалося перевірити. {{code}}",
      unsupported: "Поки недоступно на цьому комп’ютері. Оновіть його.",
      verdict: {
        runs: "Виконається без запитання.",
        asks: "Спершу запитає вас.",
        blocked: "Ваші правила заблокують це.",
        owner_does_it: "Це залишиться зробити вам.",
        never: "Це ніколи не дозволено.",
      },
      control: {
        never_allowed: "Сталі обмеження",
        sign_in: "Входи та паролі",
        rules: "Ваші правила сайтів",
        always_ask: "Дії, про які завжди запитують",
        ask_first: "Запитувати перед кожною дією",
      },
      result: {
        passes: "Проходить",
        asks: "Запитує вас",
        stops: "Зупиняє",
        not_reached: "Не досягнуто",
      },
      rule: "Правило {{n}}",
      limit:
        "На крок із запитанням може відповісти збережене «Завжди дозволяти» або автоперевірка.",
    },
    rulesCheck: {
      covers:
        "Виберіть, які сайти можуть відкривати й використовувати дії цього Bot на комп’ютері. Правила блокування мають пріоритет. Звичайні інструменти браузера, завантаження, вивантаження, команди та файли не охоплюються.",
      notSetUp:
        "На цьому комп’ютері немає запису про те, що цей чат належить цьому Bot, тому правила для нього поки не можна задати. Почніть новий чат із цим Bot на цьому комп’ютері та спробуйте ще раз. ({{code}})",
      title: "Перевірити сайт",
      hint: "Дізнайтеся, як ці правила вчинять зі сторінкою, перш ніж Bot спробує. Нічого не відкривається.",
      address: "Адреса сайту",
      kindLabel: "Що зробить Bot",
      kind: {
        navigate: "Відкрити сторінку",
        interact: "Натиснути або ввести текст на сторінці",
      },
      run: "Перевірити",
      checking: "Перевірка",
      usingDraft: "Використовуються ваші незбережені зміни.",
      usingSaved: "Використовуються збережені правила.",
      fixRules: "Виправте правила вище, щоб їх перевірити.",
      allowed: "Дозволено",
      blocked: "Заблоковано",
      byRule: "Вирішує правило {{n}}: {{pattern}}",
      byDefault:
        "Жодне правило не підходить до цього сайту, тому діє налаштування для сайтів без збігів.",
      notAddress:
        "Це не вебадреса, яку Bot може відкрити. Вона має починатися з http:// або https:// і блокується, щойно з’являються правила.",
      previewNote:
        "Ви також запитуєте перед кожною дією, тому ця чекатиме вашого схвалення.",
      failed: "Не вдалося виконати перевірку ({{code}}).",
      unavailable:
        "Правила комп’ютера поки не можна змінювати на цьому комп’ютері. Оновіть на ньому Amble, щоб користуватися ними.",
    },
  },
  "zh-CN": {
    autoReview: {
      title: "自动审核",
      hint: "你选择的模型可能会允许 Bot 执行普通操作而不再先询问你。它会看到操作类型、工具或站点、简短摘要、以及将使用的元素；它永远不会看到密码、Cookie、令牌、文件或输入的机密。内置规则仍会询问金钱、凭据、删除、发送、分享和发布。任何错误、超时或不清楚的回答都会询问你。每个自动决定都会在执行前写入你电脑上的日志；控制这台电脑账户的人可以改写该日志。这是便利功能，不是安全边界。",
      manual: "Manual",
      manualHint: "Every action asks you. This is the default.",
      smart: "Smart",
      warningGeneral:
        "An approval answers one action. A model can be wrong, and an automatic decision is not a security boundary. Every automatic decision is written to a log on this computer before it takes effect; someone who controls this computer's account could rewrite that log.",
      warningSmart:
        "Smart review uses a model to assess risk. Low-risk actions are auto-approved for that action only. Genuinely dangerous actions are auto-denied. Uncertain cases escalate to a manual prompt. Money, credentials, deletion, sending, sharing and posting always ask you and never reach the model. Any error, timeout or unclear answer asks you instead.",
      chainBad:
        "决定日志未通过校验，因此自动审核不会生效，Bot 每次都询问你。({{code}})",
      modelHint:
        "从你已配置的模型中选择一个。不会向你尚未设置的提供商发送任何内容。",
      noModels: "没有已配置且就绪的提供商。请先在设置 → AI 与代理中设置。",
      guidanceLabel: "给审核者的指引",
      guidanceHint:
        "说明你的组织需要人工处理什么，或者什么是常规操作。内置安全始终优先。保存前请先检查。",
      checkGuidance: "检查指引",
      saveGuidance: "保存指引",
      guidanceSaved: "指引已保存。",
      guidanceOk: "读起来像指引。内置安全始终优先。",
      guidanceRefused: "这不会被保存。{{reason}}",
      ackHint:
        "开启时会记录这句话：你选择的模型可能允许普通操作，每个决定都会被记录，任何错误、超时或不清楚的回答都会询问你。",
      turnOn: "开启自动审核",
      turnedOn:
        "已开启。只有在审核者回答且决定被记录时才会执行；否则会询问你。",
      on: "已开启：{{provider}} · {{model}}",
      turnOff: "关闭自动审核",
      turnedOff: "已关闭。它会再次询问你。",
      killAll: "在所有位置关闭",
      killed: "已为这台电脑上的所有 Bot 关闭。",
      failed: "无法更改 ({{code}})。",
      replayTitle: "用最近的决定测试",
      replayHint:
        "用你当前的指引，对最近 25 个你回答过的决定运行审核者。最多进行 25 次模型调用，每个决定一次。不会保存任何内容。",
      replayRun: "用最近的决定测试",
      replayDone: "测试完成。",
      replaySummary:
        "Agreed with you on {{agreed}} of {{reviewed}}. It would have let through {{letThrough}} you denied, denied {{denied}} you allowed, and asked about {{asked}} you allowed. {{unreviewed}} had no usable answer.",
      replayNone: "还没有已回答的决定可供测试。",
      replayRow: "{{summary}} — 你：{{owner}}；审核者：{{would}}。{{reason}}",
      replayOwnerAllow: "允许",
      replayOwnerDeny: "拒绝",
      replayWouldProceed: "本会执行",
      replayWouldDeny: "would deny",
      replayWouldAsk: "本会询问",
      recentTitle: "最近的决定",
      recentNone: "还没有。",
      recent: {
        allow: "{{time}}：未询问即执行。{{reason}}",
        deny: "{{time}}: denied without asking. {{reason}}",
        ask: "{{time}}：询问了你。{{reason}}",
        error: "{{time}}：审核者失败。{{reason}}",
        control: "{{time}}：{{event}}",
      },
      event: {
        enabled: "已开启",
        disabled: "已关闭",
        killed: "已在所有位置关闭",
        guidance: "指引已更改",
      },
    },
    list: {
      title: "无需询问即可执行",
      hint: "这些操作会在不先询问你的情况下执行。关闭其中一项后，Bot 下次会重新询问。",
      empty: "此 Bot 没有无需询问即可执行的操作。",
      scope: { conversation: "仅限此对话", always: "在此始终允许" },
      kind: {
        delete: "删除",
        send: "发送给其他人",
        post: "发布",
      },
      lastUsed: "上次使用 {{time}}",
      neverUsed: "尚未使用",
      reference: "运行审计引用 {{ref}}",
      turnOff: "关闭",
      turnOffFor: "关闭 {{tool}} 的“{{scope}}”",
      turningOff: "正在关闭",
      turnedOff: "已关闭。Bot 下次会先询问。",
      unavailable:
        "无法读取已允许操作的列表。在可读取之前，每个操作都会先询问。（{{code}}）",
      failed: "无法关闭（{{code}}）。它仍然被允许。",
      denied: "只有所有者可以更改无需询问即可执行的内容。",
      otherTools: "其他工具",
    },
    whatIf: {
      title: "假设测试",
      hint: "描述一个操作，查看它会经过的每项控制。不会打开任何内容。",
      address: "网站地址",
      label: "按钮或输入框文字（可选）",
      stepLabel: "步骤",
      step: { navigate: "打开页面", click: "点击", type: "输入" },
      run: "查看结果",
      checking: "正在检查…",
      failed: "无法检查。{{code}}",
      unsupported: "此电脑尚不支持。请更新。",
      verdict: {
        runs: "会直接执行，不询问。",
        asks: "会先询问你。",
        blocked: "你的规则会阻止它。",
        owner_does_it: "会留给你自己完成。",
        never: "永远不允许。",
      },
      control: {
        never_allowed: "固定限制",
        sign_in: "登录和密码",
        rules: "你的网站规则",
        always_ask: "总是询问的操作",
        ask_first: "每次操作前询问",
      },
      result: {
        passes: "通过",
        asks: "询问你",
        stops: "阻止",
        not_reached: "未到达",
      },
      rule: "规则 {{n}}",
      limit: "需要询问的步骤可能由已保存的“始终允许”或自动审核回答。",
    },
    rulesCheck: {
      covers:
        "选择此 Bot 的电脑操作可以打开和使用哪些网站。阻止规则优先。普通浏览器工具、下载、上传、命令和文件不在范围内。",
      notSetUp:
        "此电脑没有该聊天属于此 Bot 的记录，因此暂时无法为它设置规则。请在此电脑上与此 Bot 开始新聊天，然后重试。（{{code}}）",
      title: "试一试网站",
      hint: "在 Bot 尝试之前，先看看这些规则会如何处理某个页面。不会打开任何内容。",
      address: "网站地址",
      kindLabel: "Bot 将执行的操作",
      kind: { navigate: "打开页面", interact: "在页面上点击或输入" },
      run: "检查",
      checking: "正在检查",
      usingDraft: "使用你尚未保存的修改。",
      usingSaved: "使用已保存的规则。",
      fixRules: "请先修正上面的规则再检查。",
      allowed: "允许",
      blocked: "已阻止",
      byRule: "由规则 {{n}} 决定：{{pattern}}",
      byDefault: "没有规则匹配此网站，因此适用“未匹配网站”的设置。",
      notAddress:
        "这不是 Bot 能打开的网址。它必须以 http:// 或 https:// 开头，并且只要存在规则就会被阻止。",
      previewNote: "你还设置了每个操作前询问，因此这会等待你的批准。",
      failed: "无法运行检查（{{code}}）。",
      unavailable: "此电脑上暂时无法编辑电脑规则。请更新其上的 Amble 后使用。",
    },
  },
  de: {
    autoReview: {
      title: "Automatische Überprüfung",
      hint: "Durch die intelligente Überprüfung kann ein von Ihnen ausgewähltes Modell eine Bot Aktion beantworten, die Sie sonst gefragt hätte. Es gilt für alle Bot auf diesem Computer. Es kann eine Aktion mit geringem Risiko nur für diese Aktion genehmigen, eine gefährliche Aktion ablehnen oder Ihnen eine unsichere Aktion zusenden. Es sieht niemals Passwörter, Cookies, Token, Dateien oder eingegebene Geheimnisse. Es handelt sich um eine Annehmlichkeit, nicht um eine Sicherheitsgrenze, und jemand, der das Konto dieses Computers kontrolliert, könnte dessen Protokoll neu schreiben.",
      manual: "Manuell",
      manualHint: "Jede Aktion fragt dich. Dies ist die Standardeinstellung.",
      smart: "Smart",
      warningGeneral:
        "Eine Genehmigung beantwortet eine Aktion. Ein Modell kann falsch sein und eine automatische Entscheidung stellt keine Sicherheitsgrenze dar. Jede automatische Entscheidung wird vor ihrem Inkrafttreten in ein Protokoll auf diesem Computer geschrieben; Jemand, der das Konto dieses Computers kontrolliert, könnte dieses Protokoll neu schreiben.",
      warningSmart:
        "Smart Review verwendet ein Modell zur Risikobewertung. Aktionen mit geringem Risiko werden nur für diese Aktion automatisch genehmigt. Wirklich gefährliche Aktionen werden automatisch abgelehnt. Unsichere Fälle eskalieren zu einer manuellen Eingabeaufforderung. Geld, Anmeldeinformationen, Löschen, Senden, Teilen und Posten fragen Sie immer und erreichen das Modell nie. Bei Fehlern, Zeitüberschreitungen oder unklaren Antworten werden Sie stattdessen gefragt.",
      chainBad:
        "Das Entscheidungsprotokoll wurde nicht ausgecheckt, daher funktioniert die automatische Überprüfung nicht und Sie werden jedes Mal von Bot gefragt. ({{code}})",
      modelHint:
        "Wählen Sie eines Ihrer selbst konfigurierten Modelle. Es wird nichts an einen Anbieter gesendet, den Sie nicht eingerichtet haben.",
      noModels:
        "Kein konfigurierter Anbieter ist bereit. Richten Sie zunächst eines unter „Einstellungen“ → „KI & Agenten“ ein.",
      guidanceLabel: "Leitfaden für den Rezensenten",
      guidanceHint:
        "Sagen Sie, wofür Ihre Organisation eine Person braucht oder was Routine ist. Die eingebaute Sicherheit steht immer noch an erster Stelle. Überprüfen Sie es vor dem Speichern.",
      checkGuidance: "Überprüfen Sie die Anleitung",
      saveGuidance: "Anleitung speichern",
      guidanceSaved: "Anleitung gespeichert.",
      guidanceOk:
        "Liest sich als Anleitung. Die eingebaute Sicherheit steht immer noch an erster Stelle.",
      guidanceRefused: "Dies wird nicht gespeichert. {{reason}}",
      ackHint:
        "Wenn Sie es einschalten, wird dieser Satz aufgezeichnet: Ein von Ihnen ausgewähltes Modell kann gewöhnliche Aktionen zulassen, eine gefährliche Aktion kann es verweigern, jede Entscheidung wird aufgezeichnet und jeder Fehler, jede Zeitüberschreitung oder unklare Antwort fragt Sie.",
      turnOn: "Aktivieren Sie die intelligente Überprüfung",
      turnedOn:
        "Eingeschaltet. Es wird nur dann gehandelt, wenn der Gutachter antwortet und die Entscheidung protokolliert wird; sonst fragt es dich.",
      on: "Am: {{provider}} · {{model}}",
      turnOff: "Deaktivieren Sie die intelligente Überprüfung",
      turnedOff: "Ausgeschaltet. Es fragt dich noch einmal.",
      killAll: "Überall abschalten",
      killed: "Für alle Bot auf diesem Computer deaktiviert.",
      failed: "Dies konnte nicht geändert werden ({{code}}).",
      replayTitle: "Testen Sie aktuelle Entscheidungen",
      replayHint:
        "Führt den Prüfer mit Ihrer aktuellen Anleitung zu den letzten 25 Entscheidungen durch, auf die Sie geantwortet haben. Das macht bis zu 25 Modellaufrufe, jeweils einen. Es wird nichts gespeichert.",
      replayRun: "Testen Sie aktuelle Entscheidungen",
      replayDone: "Test beendet.",
      replaySummary:
        "Einverstanden mit Ihnen am {{agreed}} von {{reviewed}}. Es hätte durchgelassen, {{letThrough}}, was Sie abgelehnt haben, {{denied}}, das Sie zugelassen haben, abgelehnt und nach {{asked}} gefragt, das Sie zugelassen haben. {{unreviewed}} hatte keine brauchbare Antwort.",
      replayNone: "Noch keine beantworteten Entscheidungen zum Testen.",
      replayRow:
        "{{summary}} – Sie: {{owner}}; Rezensent: {{would}}. {{reason}}",
      replayOwnerAllow: "erlaubt",
      replayOwnerDeny: "bestritten",
      replayWouldProceed: "würde laufen",
      replayWouldDeny: "würde leugnen",
      replayWouldAsk: "würde fragen",
      recentTitle: "Aktuelle Entscheidungen",
      recentNone: "Noch keine.",
      recent: {
        allow: "{{time}}: rannte ohne zu fragen. {{reason}}",
        deny: "{{time}}: ohne Nachfrage abgelehnt. {{reason}}",
        ask: "{{time}}: habe dich gefragt. {{reason}}",
        error: "{{time}}: Prüfer ist fehlgeschlagen. {{reason}}",
        control: "{{time}}: {{event}}",
      },
      event: {
        enabled: "Eingeschaltet",
        disabled: "ausgeschaltet",
        killed: "überall ausgeschaltet",
        guidance: "Anleitung geändert",
      },
    },
    list: {
      title: "Ohne Nachfrage erlaubt",
      hint: "Diese Aktionen werden ausgeführt, ohne dass Sie vorher gefragt werden müssen. Schalten Sie einen aus und der Bot fragt beim nächsten Mal erneut.",
      empty: "Nichts ist erlaubt, ohne darum zu bitten Bot.",
      scope: {
        conversation: "Für dieses Gespräch",
        always: "Immer hier",
      },
      kind: {
        delete: "Löschen",
        send: "An andere Personen senden",
        post: "Posten oder Veröffentlichen",
      },
      lastUsed: "Zuletzt verwendet {{time}}",
      neverUsed: "Noch nicht verwendet",
      reference: "Audit-Referenz ausführen {{ref}}",
      turnOff: "Ausschalten",
      turnOffFor: "Deaktivieren Sie {{scope}} für {{tool}}",
      turningOff: "Ausschalten",
      turnedOff: "Ausgeschaltet. Der Bot fragt beim nächsten Mal zuerst.",
      unavailable:
        "Die Liste der erlaubten Aktionen konnte nicht gelesen werden. Bis es soweit ist, fragt jede Aktion zuerst nach. ({{code}})",
      failed:
        "Dies konnte nicht ausgeschaltet werden ({{code}}). Es ist weiterhin erlaubt.",
      denied: "Nur der Eigentümer kann ungefragt ändern, was erlaubt ist.",
      otherTools: "Andere Werkzeuge",
    },
    whatIf: {
      title: "Was ist, wenn",
      hint: "Beschreiben Sie eine Aktion, um alle Kontrollen zu sehen, denen sie entsprechen würde. Es wird nichts geöffnet.",
      address: "Seitenadresse",
      label: "Schaltflächen- oder Feldtext (optional)",
      stepLabel: "Schritt",
      step: {
        navigate: "Seite öffnen",
        click: "Klicken",
        type: "Typ",
      },
      run: "Zeigen Sie die Antwort",
      checking: "Wird geprüft …",
      failed: "Konnte nicht überprüft werden. {{code}}",
      unsupported:
        "Noch nicht auf diesem Computer verfügbar. Aktualisieren Sie es.",
      verdict: {
        runs: "Es würde ohne Aufforderung laufen.",
        asks: "Es würde Sie zuerst fragen.",
        blocked: "Ihre Regeln würden es blockieren.",
        owner_does_it: "Es wäre Ihnen überlassen, dies zu tun.",
        never: "Es ist niemals erlaubt.",
      },
      control: {
        never_allowed: "Feste Grenzen",
        sign_in: "Anmeldungen und Passwörter",
        rules: "Ihre Website-Regeln",
        always_ask: "Aktionen, die immer fragen",
        ask_first: "Fragen Sie vor jeder Aktion",
      },
      result: {
        passes: "Pässe",
        asks: "Fragt dich",
        stops: "Stoppt es",
        not_reached: "Nicht erreicht",
      },
      rule: "Regel {{n}}",
      limit:
        "Eine gespeicherte Antwort „Immer zulassen“ oder eine automatische Überprüfung kann einen Schritt beantworten, bei dem eine Frage gestellt wird.",
    },
    rulesCheck: {
      covers:
        "Wählen Sie aus, welche Websites die Computeraktionen dieses Bot öffnen und verwenden können. Blockregeln gewinnen. Gewöhnliche Browser-Tools, Downloads, Uploads, Befehle und Dateien sind nicht abgedeckt.",
      notSetUp:
        "Dieser Computer hat keine gespeicherte Aufzeichnung dieses Chats wie dieser Bot, daher können noch keine Regeln dafür festgelegt werden. Starten Sie einen neuen Chat mit diesem Bot auf diesem Computer und versuchen Sie es dann erneut. ({{code}})",
      title: "Probieren Sie eine Website aus",
      hint: "Sehen Sie, was diese Regeln mit einer Seite bewirken würden, bevor Bot es versucht. Es wird nichts geöffnet.",
      address: "Site-Adresse",
      kindLabel: "Was die Bot tun würden",
      kind: {
        navigate: "Öffnen Sie die Seite",
        interact: "Klicken oder tippen Sie auf der Seite",
      },
      run: "Überprüfen",
      checking: "Überprüfung",
      usingDraft: "Verwendung Ihrer nicht gespeicherten Änderungen.",
      usingSaved: "Verwendung der gespeicherten Regeln.",
      fixRules:
        "Korrigieren Sie die oben genannten Regeln, um sie zu überprüfen.",
      allowed: "Erlaubt",
      blocked: "Blockiert",
      byRule: "Regel {{n}} entscheidet: {{pattern}}",
      byDefault:
        "Keine Regel stimmt mit dieser Site überein, daher gilt die Einstellung für nicht übereinstimmende Sites.",
      notAddress:
        "Dies ist keine Webadresse, die Bot öffnen kann. Es muss mit http:// oder https://, beginnen und wird blockiert, sobald Regeln vorhanden sind.",
      previewNote:
        "Sie fragen auch vor jeder Aktion nach, sodass diese auf Ihre Zustimmung wartet.",
      failed: "Die Prüfung konnte nicht ausgeführt werden ({{code}}).",
      unavailable:
        "Computerregeln können auf diesem Computer noch nicht bearbeitet werden. Aktualisieren Sie Amble, um sie zu verwenden.",
    },
  },
  id: {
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
  it: {
    autoReview: {
      title: "Revisione automatica",
      hint: "La revisione intelligente consente al modello scelto di rispondere a un'azione Bot che altrimenti verrebbe richiesta da te. Si applica a ogni Bot su questo computer. Può approvare un'azione a basso rischio solo per quell'azione, negarne un'altra pericolosa o inviarti un'azione incerta. Non vede mai password, cookie, token, file o segreti digitati. È una comodità, non un limite di sicurezza, e qualcuno che controlla l'account di questo computer potrebbe riscriverne il registro.",
      manual: "Manuale",
      manualHint:
        "Ogni azione te lo chiede. Questa è l'impostazione predefinita.",
      smart: "Smart",
      warningGeneral:
        "Un'approvazione risponde ad un'azione. Un modello può essere sbagliato e una decisione automatica non costituisce un limite di sicurezza. Ogni decisione automatica viene scritta in un registro su questo computer prima che abbia effetto; qualcuno che controlla l'account di questo computer potrebbe riscrivere quel registro.",
      warningSmart:
        "La revisione intelligente utilizza un modello per valutare il rischio. Le azioni a basso rischio vengono approvate automaticamente solo per quell'azione. Le azioni veramente pericolose vengono negate automaticamente. I casi incerti passano a un prompt manuale. Denaro, credenziali, cancellazione, invio, condivisione e distacco te lo chiedono sempre e non raggiungono mai la modella. Qualsiasi errore, timeout o risposta poco chiara te lo chiede invece.",
      chainBad:
        "Il registro delle decisioni non è stato verificato, quindi la revisione automatica non funzionerà e Bot te lo chiederà ogni volta. ({{code}})",
      modelHint:
        "Scegli uno dei tuoi modelli configurati. Non viene inviato nulla a un provider che non hai configurato.",
      noModels:
        "Nessun provider configurato è pronto. Configurane prima uno in Impostazioni → AI e agenti.",
      guidanceLabel: "Guida per il revisore",
      guidanceHint:
        "Spiega per cosa la tua organizzazione ha bisogno di una persona o qual è la routine. La sicurezza integrata è ancora al primo posto. Controllalo prima di salvare.",
      checkGuidance: "Controlla la guida",
      saveGuidance: "Salva la guida",
      guidanceSaved: "Guida salvata.",
      guidanceOk:
        "Legge come guida. La sicurezza integrata è ancora al primo posto.",
      guidanceRefused: "Questo non verrà salvato. {{reason}}",
      ackHint:
        "Accendendolo si registra questa frase: un modello da te scelto può consentire azioni ordinarie, può negare un'azione pericolosa, ogni decisione viene registrata, e qualsiasi errore, timeout o risposta poco chiara te lo chiede.",
      turnOn: "Attiva la revisione intelligente",
      turnedOn:
        "Acceso. Agisce solo quando il revisore risponde e la decisione viene registrata; altrimenti te lo chiede.",
      on: "Acceso: {{provider}} · {{model}}",
      turnOff: "Disattiva la revisione intelligente",
      turnedOff: "Spento. Te lo chiede di nuovo.",
      killAll: "Spegni ovunque",
      killed: "Disattivato per ogni Bot su questo computer.",
      failed: "Impossibile modificare questo valore ({{code}}).",
      replayTitle: "Test sulle decisioni recenti",
      replayHint:
        "Esegue il revisore con le tue indicazioni attuali sulle ultime 25 decisioni a cui hai risposto. Ciò comporta fino a 25 chiamate di modello, una per ciascuna. Niente viene salvato.",
      replayRun: "Test sulle decisioni recenti",
      replayDone: "Prova terminata.",
      replaySummary:
        "D'accordo con te il {{agreed}} di {{reviewed}}. Avrebbe lasciato passare {{letThrough}} che hai negato, negato {{denied}} che hai consentito e chiesto informazioni su {{asked}} che hai consentito. {{unreviewed}} non aveva una risposta utilizzabile.",
      replayNone: "Nessuna decisione con risposta da testare ancora.",
      replayRow: "{{summary}} — tu: {{owner}}; revisore: {{would}}. {{reason}}",
      replayOwnerAllow: "consentito",
      replayOwnerDeny: "negato",
      replayWouldProceed: "correrebbe",
      replayWouldDeny: "negherebbe",
      replayWouldAsk: "chiederebbe",
      recentTitle: "Decisioni recenti",
      recentNone: "Nessuno ancora.",
      recent: {
        allow: "{{time}}: eseguito senza chiedere. {{reason}}",
        deny: "{{time}}: negato senza chiedere. {{reason}}",
        ask: "{{time}}: te l'ho chiesto. {{reason}}",
        error: "{{time}}: revisore non riuscito. {{reason}}",
        control: "{{time}}: {{event}}",
      },
      event: {
        enabled: "Attivato",
        disabled: "spento",
        killed: "spento ovunque",
        guidance: "la guida è cambiata",
      },
    },
    list: {
      title: "Consentito senza chiedere",
      hint: "Queste azioni vengono eseguite senza prima chiedertelo. Spegnine uno e Bot te lo chiederà di nuovo la volta successiva.",
      empty: "Nulla è permesso senza chiedere questo Bot.",
      scope: {
        conversation: "Per questa conversazione",
        always: "Sempre qui",
      },
      kind: {
        delete: "Eliminazione",
        send: "Invio ad altre persone",
        post: "Inserimento o pubblicazione",
      },
      lastUsed: "Ultimo utilizzo {{time}}",
      neverUsed: "Non ancora utilizzato",
      reference: "Esegui riferimento controllo {{ref}}",
      turnOff: "Disattiva",
      turnOffFor: "Disattiva {{scope}} per {{tool}}",
      turningOff: "Spegnimento",
      turnedOff: "Spento. Il Bot lo chiederà per primo la prossima volta.",
      unavailable:
        "Impossibile leggere l'elenco delle azioni consentite. Finché può, ogni azione chiede prima. ({{code}})",
      failed:
        "Non è stato possibile disattivarlo ({{code}}). È ancora consentito.",
      denied:
        "Solo il proprietario può modificare ciò che è consentito senza chiedere.",
      otherTools: "Altri strumenti",
    },
    whatIf: {
      title: "Cosa succede se",
      hint: "Descrivi un'azione per vedere ogni controllo che incontrerebbe. Non è aperto nulla.",
      address: "Indirizzo della pagina",
      label: "Pulsante o testo del campo (facoltativo)",
      stepLabel: "Fare un passo",
      step: {
        navigate: "Apri pagina",
        click: "Clic",
        type: "Tipo",
      },
      run: "Mostra la risposta",
      checking: "Verifica…",
      failed: "Impossibile verificare. {{code}}",
      unsupported: "Non ancora disponibile su questo computer. Aggiornalo.",
      verdict: {
        runs: "Funzionerebbe senza chiedere.",
        asks: "Te lo chiederebbe prima.",
        blocked: "Le tue regole lo bloccherebbero.",
        owner_does_it: "Sarebbe lasciato a te il compito.",
        never: "Non è mai consentito.",
      },
      control: {
        never_allowed: "Limiti fissi",
        sign_in: "Accessi e password",
        rules: "Le regole del tuo sito",
        always_ask: "Azioni che chiedono sempre",
        ask_first: "Chiedi prima di ogni azione",
      },
      result: {
        passes: "Passa",
        asks: "Te lo chiede",
        stops: "Lo ferma",
        not_reached: "Non raggiunto",
      },
      rule: "Regola {{n}}",
      limit:
        "Una risposta Consenti sempre salvata o una revisione automatica può rispondere a un passaggio che richiede.",
    },
    rulesCheck: {
      covers:
        "Scegli quali siti le azioni del computer di questo Bot possono aprire e utilizzare. Le regole del blocco vincono. I normali strumenti del browser, download, caricamenti, comandi e file non sono coperti.",
      notSetUp:
        "Questo computer non ha record salvati di questa chat come questo di Bot, quindi non è ancora possibile impostare le regole per questo. Avvia una nuova chat con questo Bot su questo computer, quindi riprova. ({{code}})",
      title: "Prova un sito",
      hint: "Scopri cosa farebbero queste regole con una pagina prima che Bot la provi. Non è aperto nulla.",
      address: "Indirizzo del sito",
      kindLabel: "Cosa farebbero i Bot?",
      kind: {
        navigate: "Apri la pagina",
        interact: "Fare clic o digitare nella pagina",
      },
      run: "Controllo",
      checking: "Controllo",
      usingDraft: "Utilizzando le modifiche non salvate.",
      usingSaved: "Utilizzando le regole salvate.",
      fixRules: "Correggi le regole sopra per controllarle.",
      allowed: "Consentito",
      blocked: "Bloccato",
      byRule: "La regola {{n}} decide: {{pattern}}",
      byDefault:
        "Nessuna regola corrisponde a questo sito, pertanto viene applicata l'impostazione per i siti senza corrispondenza.",
      notAddress:
        "Questo non è un indirizzo web che Bot può aprire. Deve iniziare con http:// o https://, e viene bloccato quando esistono regole.",
      previewNote:
        "Chiedi anche prima di ogni azione, quindi aspetterebbe la tua approvazione.",
      failed: "Impossibile eseguire il controllo ({{code}}).",
      unavailable:
        "Le regole del computer non possono ancora essere modificate su questo computer. Aggiorna Amble per usarli.",
    },
  },
  pl: {
    autoReview: {
      title: "Automatyczna recenzja",
      hint: "Inteligentny przegląd pozwala wybranemu modelowi odpowiedzieć na Bot akcję, o którą w przeciwnym razie byś się zapytał. Dotyczy każdego Bot na tym komputerze. Może zatwierdzić tylko akcję niskiego ryzyka dla tej akcji, odrzucić niebezpieczną lub wysłać do ciebie niepewną. Nigdy nie widzi haseł, plików cookie, tokenów, plików ani wpisanych sekretów. Jest to wygoda, a nie granica bezpieczeństwa, a osoba kontrolująca konto tego komputera może przepisać jego dziennik.",
      manual: "Ręczny",
      manualHint:
        "Każde działanie cię o to prosi. To jest ustawienie domyślne.",
      smart: "Inteligentny",
      warningGeneral:
        "Zatwierdzenie odpowiada na jedną akcję. Model może być błędny, a automatyczna decyzja nie stanowi granicy bezpieczeństwa. Każda automatyczna decyzja jest zapisywana w dzienniku na tym komputerze, zanim zacznie obowiązywać; ktoś, kto kontroluje konto tego komputera, mógłby przepisać ten dziennik.",
      warningSmart:
        "Inteligentny przegląd wykorzystuje model do oceny ryzyka. Działania o niskim ryzyku są automatycznie zatwierdzane tylko w przypadku tych działań. Naprawdę niebezpieczne działania są automatycznie odrzucane. Niepewne przypadki są eskalowane do monitu ręcznego. Pieniądze, dane uwierzytelniające, usuwanie, wysyłanie, udostępnianie i publikowanie zawsze Cię o to proszą i nigdy nie docierają do modelu. Zamiast tego pojawi się komunikat o błędzie, przekroczeniu limitu czasu lub niejasnej odpowiedzi.",
      chainBad:
        "Dziennik decyzji nie został sprawdzony, więc automatyczna recenzja nie będzie działać, a Bot zadaje pytanie za każdym razem. ({{code}})",
      modelHint:
        "Wybierz jeden z samodzielnie skonfigurowanych modeli. Nic nie jest wysyłane do dostawcy, którego nie skonfigurowałeś.",
      noModels:
        "Żaden skonfigurowany dostawca nie jest gotowy. Najpierw skonfiguruj je w Ustawieniach → AI i agenci.",
      guidanceLabel: "Wskazówki dla recenzenta",
      guidanceHint:
        "Powiedz, do czego Twoja organizacja potrzebuje danej osoby lub co jest rutyną. Wbudowane bezpieczeństwo nadal jest na pierwszym miejscu. Sprawdź to przed zapisaniem.",
      checkGuidance: "Sprawdź wskazówki",
      saveGuidance: "Zapisz wskazówki",
      guidanceSaved: "Wskazówki zapisane.",
      guidanceOk:
        "Czyta się jako wskazówki. Wbudowane bezpieczeństwo nadal jest na pierwszym miejscu.",
      guidanceRefused: "To nie zostanie zapisane. {{reason}}",
      ackHint:
        "Włączenie powoduje zapisanie następującego zdania: wybrany model może pozwolić na zwykłe działania, może uniemożliwić wykonanie niebezpiecznego działania, każda decyzja jest rejestrowana, a każdy błąd, przekroczenie limitu czasu lub niejasna odpowiedź powoduje pytanie.",
      turnOn: "Włącz inteligentną recenzję",
      turnedOn:
        "Włączony. Działa tylko wtedy, gdy recenzent odpowie, a decyzja zostanie odnotowana; w przeciwnym razie zapyta.",
      on: "Włączone: {{provider}} · {{model}}",
      turnOff: "Wyłącz inteligentną recenzję",
      turnedOff: "Wyłączony. Zapyta cię ponownie.",
      killAll: "Wyłącz wszędzie",
      killed: "Wyłączone dla każdego Bot na tym komputerze.",
      failed: "Nie można tego zmienić ({{code}}).",
      replayTitle: "Sprawdź najnowsze decyzje",
      replayHint:
        "Uruchamia recenzenta z bieżącymi wskazówkami dotyczącymi ostatnich 25 decyzji, na które odpowiedziałeś. Daje to do 25 wywołań modeli, po jednym dla każdego. Nic nie jest zapisane.",
      replayRun: "Sprawdź najnowsze decyzje",
      replayDone: "Test zakończony.",
      replaySummary:
        "Zgadzam się z Tobą w dniu {{agreed}} z {{reviewed}}. Przepuściłoby {{letThrough}}, któremu zaprzeczyłeś, zaprzeczyło {{denied}}, na które pozwoliłeś, i zapytało o {{asked}}, na które pozwoliłeś. {{unreviewed}} nie miał użytecznej odpowiedzi.",
      replayNone: "Brak jeszcze decyzji do przetestowania.",
      replayRow:
        "{{summary}} — ty: {{owner}}; recenzent: {{would}}. {{reason}}",
      replayOwnerAllow: "dozwolony",
      replayOwnerDeny: "zaprzeczony",
      replayWouldProceed: "pobiegłby",
      replayWouldDeny: "zaprzeczyłby",
      replayWouldAsk: "zapytałby",
      recentTitle: "Ostatnie decyzje",
      recentNone: "Jeszcze żaden.",
      recent: {
        allow: "{{time}}: pobiegł bez pytania. {{reason}}",
        deny: "{{time}}: odrzucono bez pytania. {{reason}}",
        ask: "{{time}}: zapytałem cię. {{reason}}",
        error: "{{time}}: recenzent nie powiódł się. {{reason}}",
        control: "{{time}}: {{event}}",
      },
      event: {
        enabled: "Włączone",
        disabled: "wyłączony",
        killed: "wszędzie wyłączone",
        guidance: "wytyczne uległy zmianie",
      },
    },
    list: {
      title: "Dozwolone bez pytania",
      hint: "Te akcje są uruchamiane bez uprzedniego pytania. Wyłącz jedno, a Bot zapyta ponownie następnym razem.",
      empty: "Nic nie jest dozwolone bez prośby o to Bot.",
      scope: {
        conversation: "Do tej rozmowy",
        always: "Zawsze tutaj",
      },
      kind: {
        delete: "Usuwanie",
        send: "Wysyłanie do innych osób",
        post: "Publikowanie lub publikowanie",
      },
      lastUsed: "Ostatnio używane {{time}}",
      neverUsed: "Jeszcze nie używany",
      reference: "Uruchom odwołanie do audytu {{ref}}",
      turnOff: "Wyłącz",
      turnOffFor: "Wyłącz {{scope}} dla {{tool}}",
      turningOff: "Wyłączanie",
      turnedOff: "Wyłączony. Następnym razem Bot pyta pierwszy.",
      unavailable:
        "Nie można odczytać listy dozwolonych działań. Dopóki nie będzie to możliwe, każde działanie najpierw prosi. ({{code}})",
      failed: "Nie można tego wyłączyć ({{code}}). Jest to nadal dozwolone.",
      denied:
        "Tylko właściciel może zmienić to, co jest dozwolone, bez pytania.",
      otherTools: "Inne narzędzia",
    },
    whatIf: {
      title: "A co jeśli",
      hint: "Opisz jedną akcję, aby zobaczyć wszystkie elementy sterujące, które spełnia. Nic nie jest otwierane.",
      address: "Adres strony",
      label: "Tekst przycisku lub pola (opcjonalnie)",
      stepLabel: "Krok",
      step: {
        navigate: "Otwórz stronę",
        click: "Trzask",
        type: "Typ",
      },
      run: "Pokaż odpowiedź",
      checking: "Sprawdzanie…",
      failed: "Nie udało się sprawdzić. {{code}}",
      unsupported: "Jeszcze niedostępne na tym komputerze. Zaktualizuj to.",
      verdict: {
        runs: "Działałby bez pytania.",
        asks: "Najpierw zapytałoby ciebie.",
        blocked: "Twoje zasady by to zablokowały.",
        owner_does_it: "To pozostałoby tobie.",
        never: "To nigdy nie jest dozwolone.",
      },
      control: {
        never_allowed: "Ustalone limity",
        sign_in: "Logowania i hasła",
        rules: "Zasady Twojej witryny",
        always_ask: "Działania, które zawsze pytają",
        ask_first: "Pytaj przed każdym działaniem",
      },
      result: {
        passes: "Przechodzi",
        asks: "Pyta cię",
        stops: "Zatrzymuje to",
        not_reached: "Nie osiągnięto",
      },
      rule: "Reguła {{n}}",
      limit:
        "Zapisana opcja Zawsze zezwalaj na odpowiedź lub automatyczna recenzja może odpowiedzieć na krok, w którym pojawia się pytanie.",
    },
    rulesCheck: {
      covers:
        "Wybierz witryny, które mogą być otwierane i wykorzystywane przez działania komputera tego Bot. Reguły blokowe wygrywają. Zwykłe narzędzia przeglądarki, pliki do pobrania, przesłania, polecenia i pliki nie są uwzględnione.",
      notSetUp:
        "Na tym komputerze nie zapisano żadnych zapisów tego czatu jako tego Bot, więc nie można jeszcze dla niego ustawić reguł. Rozpocznij nowy czat z tym Bot na tym komputerze, a następnie spróbuj ponownie. ({{code}})",
      title: "Wypróbuj witrynę",
      hint: "Zobacz, co te reguły zrobią ze stroną, zanim Bot spróbuje tego zrobić. Nic nie jest otwierane.",
      address: "Adres witryny",
      kindLabel: "Co by zrobił Bot.",
      kind: {
        navigate: "Otwórz stronę",
        interact: "Kliknij lub wpisz na stronie",
      },
      run: "Sprawdzać",
      checking: "Kontrola",
      usingDraft: "Korzystanie z niezapisanych zmian.",
      usingSaved: "Korzystanie z zapisanych reguł.",
      fixRules: "Napraw powyższe zasady, aby je sprawdzić.",
      allowed: "Dozwolony",
      blocked: "Zablokowany",
      byRule: "Reguła {{n}} decyduje: {{pattern}}",
      byDefault:
        "Żadna reguła nie pasuje do tej witryny, dlatego obowiązuje ustawienie dla niedopasowanych witryn.",
      notAddress:
        "To nie jest adres internetowy, który może otworzyć Bot. Musi zaczynać się od http:// lub https://, i jest blokowany, gdy istnieją jakiekolwiek reguły.",
      previewNote:
        "Pytasz także przed każdą akcją, więc to będzie czekać na Twoją akceptację.",
      failed: "Sprawdzanie nie mogło zostać przeprowadzone ({{code}}).",
      unavailable:
        "Na tym komputerze nie można jeszcze edytować reguł komputera. Zaktualizuj Amble, aby z nich skorzystać.",
    },
  },
  tr: {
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
  "zh-TW": {
    autoReview: {
      title: "自動審核",
      hint: "智慧審核可讓您選擇的模型回答原本會詢問您的 Bot 操作。它適用於該計算機上的每個 Bot。它可以仅批准该操作的低风险操作，拒绝危险操作，或向您发送不确定的操作。它永遠不會看到密碼、cookie、令牌、檔案或鍵入的秘密。這是一種便利，而不是安全邊界，控制該電腦帳戶的人可以重寫其日誌。",
      manual: "手動",
      manualHint: "每個動作都要求你。這是預設值。",
      smart: "智慧",
      warningGeneral:
        "一項批准回應一項行動。模型可能是错误的，自动决策不是安全边界。每个自动决定在生效之前都会写入此计算机上的日志中；控制该计算机帐户的人可以重写该日志。",
      warningSmart:
        "智慧審查使用模型來評估風險。低風險操作僅針對該操作自動核准。真正危險的行為會被自動拒絕。不確定的情況會升級為手動提示。金錢、憑證、刪除、發送、共享和發布總是詢問您，但永遠無法達到模型。任何錯誤、超時或不清楚的答案都會問您。",
      chainBad:
        "决策日志未签出，因此自动审核不会执行，并且 Bot 每次都会询问您。 ({{code}})",
      modelHint:
        "選擇您自己配置的型號之一。不会向您未设置的提供商发送任何内容。",
      noModels:
        "沒有準備好已配置的提供者。首先在“设置”→“AI 和代理”中进行设置。",
      guidanceLabel: "審稿者指導",
      guidanceHint:
        "说出您的组织需要一个人来做什么，或者日常工作是什么。內建安全性仍然是第一位的。儲存前檢查一下。",
      checkGuidance: "檢查指導",
      saveGuidance: "保存指導",
      guidanceSaved: "指導已保存。",
      guidanceOk: "閱讀作為指導。內建安全性仍然是第一位的。",
      guidanceRefused: "這將不會被保存。 {{reason}}",
      ackHint:
        "打開它會記錄這句話：你選擇的模型可能允許普通行為，它可能拒絕危險行為，每一個決定都會被記錄，任何錯誤、超時或不明確的答案都會詢問你。",
      turnOn: "開啟智慧審核",
      turnedOn:
        "已開啟。只有當審閱者回答並記錄決定時它才會起作用；否則它會問你。",
      on: "開啟：{{provider}}·{{model}}",
      turnOff: "關閉智慧審核",
      turnedOff: "已關閉。它又問你了。",
      killAll: "到處都關掉",
      killed: "已關閉此計算機上的每個 Bot。",
      failed: "這無法更改 ({{code}})。",
      replayTitle: "測試最近的決定",
      replayHint:
        "根據您對最近回答的 25 個決策的當前指導來運行審閱者。這最多可進行 25 個模型調用，每個模型調用一個。什麼都沒有保存。",
      replayRun: "測試最近的決定",
      replayDone: "測試完畢。",
      replaySummary:
        "同意您關於 {{reviewed}} 的 {{agreed}} 的意見。它會讓你拒絕的{{letThrough}}通過，拒絕你允許的{{denied}}，並詢問你允許的{{asked}}。 {{unreviewed}}沒有可用的答案。",
      replayNone: "尚未回答測試的決定。",
      replayRow: "{{summary}} — 你：{{owner}}；審稿人：{{would}}。 {{reason}}",
      replayOwnerAllow: "允許",
      replayOwnerDeny: "被拒絕",
      replayWouldProceed: "會跑",
      replayWouldDeny: "會否認",
      replayWouldAsk: "會問",
      recentTitle: "最近的決定",
      recentNone: "還沒有。",
      recent: {
        allow: "{{time}}：不問就跑。 {{reason}}",
        deny: "{{time}}：不問就拒絕。 {{reason}}",
        ask: "{{time}}：問你了。 {{reason}}",
        error: "{{time}}：審稿失敗。 {{reason}}",
        control: "{{time}}：{{event}}",
      },
      event: {
        enabled: "已開啟",
        disabled: "關閉",
        killed: "到處都關掉了",
        guidance: "指導方針改變了",
      },
    },
    list: {
      title: "無需詢問即可允許",
      hint: "這些操作無需先詢問您即可運行。關閉其中一個，Bot 下次會再詢問。",
      empty: "沒有要求就不允許任何事情Bot。",
      scope: {
        conversation: "對於這次談話",
        always: "永遠在這裡",
      },
      kind: {
        delete: "正在刪除",
        send: "發送給其他人",
        post: "發布或發布",
      },
      lastUsed: "上次使用 {{time}}",
      neverUsed: "尚未使用",
      reference: "運行審核參考 {{ref}}",
      turnOff: "關閉",
      turnOffFor: "關閉 {{tool}} 的 {{scope}}",
      turningOff: "正在關閉",
      turnedOff: "已關閉。下次先由Bot詢問。",
      unavailable:
        "無法讀取允許的操作清單。在此之前，每項行動都會先詢問。 ({{code}})",
      failed: "此功能無法關閉 ({{code}})。仍然是允許的。",
      denied: "只有所有者可以在不詢問的情況下更改允許的內容。",
      otherTools: "其他工具",
    },
    whatIf: {
      title: "如果什麼",
      hint: "描述一個操作以查看它會遇到的每個控制項。什麼也沒有打開。",
      address: "頁面位址",
      label: "按鈕或欄位文字（可選）",
      stepLabel: "步",
      step: {
        navigate: "開啟頁面",
        click: "點選",
        type: "類型",
      },
      run: "顯示答案",
      checking: "檢查中…",
      failed: "無法檢查。 {{code}}",
      unsupported: "在此計算機上尚不可用。更新一下吧",
      verdict: {
        runs: "它無需詢問即可運行。",
        asks: "它會先問你。",
        blocked: "你的規則會阻止它。",
        owner_does_it: "這將留給你去做。",
        never: "這是絕對不允許的。",
      },
      control: {
        never_allowed: "固定限制",
        sign_in: "登入名稱和密碼",
        rules: "您的網站規則",
        always_ask: "總是要求的行動",
        ask_first: "每次行動前詢問",
      },
      result: {
        passes: "通行證",
        asks: "問你",
        stops: "停止它",
        not_reached: "未達",
      },
      rule: "規則 {{n}}",
      limit: "儲存的「始終允許回答」或「自動審閱」可以回答詢問的步驟。",
    },
    rulesCheck: {
      covers:
        "選擇此 Bot 的電腦操作可以開啟和使用哪些站點。塊規則獲勝。普通瀏覽器工具、下載、上傳、命令和檔案不包括在內。",
      notSetUp:
        "該計算機沒有保存此Bot的聊天記錄，因此尚無法為其設定規則。在此計算機上與此 Bot 開始新的聊天，然後重試。 ({{code}})",
      title: "嘗試一個網站",
      hint: "在 Bot 嘗試之前查看這些規則會對頁面執行什麼動作。什麼也沒有打開。",
      address: "站址",
      kindLabel: "Bot 會做什麼",
      kind: {
        navigate: "開啟頁面",
        interact: "點擊或在頁面上輸入",
      },
      run: "查看",
      checking: "檢查",
      usingDraft: "使用您未儲存的編輯。",
      usingSaved: "使用已儲存的規則。",
      fixRules: "修復上面的規則來檢查它們。",
      allowed: "允許",
      blocked: "被阻止",
      byRule: "規則 {{n}} 決定：{{pattern}}",
      byDefault: "沒有規則與此網站匹配，因此套用不匹配網站的設定。",
      notAddress:
        "這不是 Bot 可以開啟的網址。它必須以 http:// 或 https://, 開頭，一旦有任何規則，它就會被阻止。",
      previewNote: "您還會在每次操作之前詢問，因此這將等待您的批准。",
      failed: "檢查無法運作 ({{code}})。",
      unavailable: "尚無法在此電腦上編輯電腦規則。更新Amble以使用它們。",
    },
  },
} as const;
