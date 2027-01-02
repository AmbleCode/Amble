// Remote desktop session strings in every supported locale: wake, resume and link offers, viewer
// status, errors, quality warnings and stats, and the consent prompt. English is the source.
export const remoteDesktopSessionResources = {
  en: {
    wake: {
      hint: "This computer is offline or asleep.",
      action: "Wake this computer",
      waking: "Sending wake request…",
      waiting: "Waiting for it to connect…",
      connected: "Connected.",
      timedOut: "It didn't connect. Check Wake setup, then try again.",
      denied: {
        ACCOUNT_AUTH_REQUIRED: "Sign in to Amble on this device to wake the computer.",
        WAKE_PERMISSION_DENIED: "Wake isn't set up for this computer.",
        WAKE_UNAVAILABLE: "Wake isn't available on this device.",
        WAKE_SEND_FAILED: "Couldn't send the wake request. Check your network and try again.",
      },
    },
    offer: {
      resume: "Resume",
      resumeHint: "Pick up where you left off. Consent and control are asked for as usual.",
      open: "Open",
      linkHint: "Opened from a link. Nothing starts until you tap.",
    },
    autoOpen: {
      desktopUnavailable:
        "The saved desktop is unavailable on this computer. Choose another App destination.",
      screenGone: "The saved desktop screen is no longer available. Choose another screen.",
      gatewayUnavailable:
        "The saved desktop gateway is unavailable. Choose another desktop source.",
      appUnavailable:
        "The saved Quick Access app is unavailable or no longer shared. Choose another App destination.",
      appCheckFailed: "The saved Quick Access app could not be checked. Reconnect and try again.",
    },
    session: {
      endedTitle: "Desktop session ended",
      endedBody: "Reconnect to try again. Diagnostic code: {{code}}",
      thisDesktop: "this desktop",
    },
    viewer: {
      connecting: "Connecting…",
      loadingPreferences: "Loading video preferences…",
      reconnecting: "Reconnecting to the computer…",
      unavailableTitle: "Desktop unavailable",
      connectingTitle: "Connecting to your computer",
      titleDesktop: "Desktop",
      titleVirtual: "Virtual Screen",
      statusLive: "Live · {{mode}}",
      statusNotConnected: "Not connected",
      modeControl: "Control",
      modeViewOnly: "View only",
      takeControl: "Take control",
      viewOnlyByOwner: "The owner has allowed viewing only for this connection.",
      details: "Keyboard and mouse stay on the remote computer while the preview is focused.",
      screensLabel: "Computer Screens",
      viewScreen: "View screen {{screen}}",
      zoomIn: "Zoom in",
      zoomOut: "Zoom out",
      returnToAgent: "Return to Agent",
      lockScreen: "Lock screen of the computer",
      lockScreenReturn: "Show the screen",
      fullscreenHint: "Press Esc or swipe inward from either edge to exit full screen",
      shortcutUnsupported: "This browser does not support system shortcut capture.",
      shortcutDenied:
        "System shortcut capture was denied. Check browser permissions, then turn the capture option off and on to retry.",
      reportCopied: "Connection report copied.",
      reportDenied: "Clipboard permission denied. Connection report was not copied.",
      audioBlocked:
        "Audio playback was blocked on this device. Choose Play host audio to try again.",
    },
    errors: {
      hostLocked:
        "This computer's screen is locked. Unlock it at the computer. The view reconnects by itself.",
      busy: "Another connection is using this desktop. Try again when they disconnect.",
      accessEnded: "Desktop access ended. Check your connection and access, then reconnect.",
      streamEnded:
        "The desktop stream ended. Check Amble on the computer. Away from the same network, check its media relay or TURN setup, then reconnect.",
      connectionEnded:
        "The connection ended. Check that this computer is online and desktop sharing is enabled.",
    },
    stats: {
      unavailable: "Performance data unavailable",
      frames: "{{decoded}} frames",
      framesShown: "{{decoded}}/{{displayed}} frames",
      fps: "{{value}} fps decode",
      kbps: "{{value}} kbps",
      loss: "{{value}}% loss",
      jitter: "{{value}} ms jitter",
      buffer: "{{value}} ms in buffer",
      roundTrip: "{{value}} ms round trip",
      decode: "{{value}} ms decode",
      relay: "Relayed path",
      direct: "Direct path",
      decoder: "{{value}} decoding",
    },
    warnings: {
      packetLoss: "Packet loss is affecting this stream.",
      highJitter: "Network jitter is affecting this stream.",
      highLatency: "This connection has a high round trip time. Input may feel slow.",
      slowDecode: "This device is decoding this stream slowly.",
    },
    consent: {
      title: "Share this app's screen?",
      body: "Amble shows the selected app window from your computer here and can send keyboard, pointer and scroll input when the host grants control. The host shows a capture indicator while it is streaming.",
      action: "Start viewing",
      live: "Live",
      sharingActive: "Screen sharing is active",
    },
    phone: {
      textQueued: "Text sent; the draft is kept until you confirm it appeared remotely.",
      textInvalid:
        "Shorten the draft. Line breaks are allowed; tabs and control characters are not supported.",
      textUnconfirmed:
        "Text could not be confirmed. Your draft is kept; check the connection before sending again.",
      textFinishEditing: "Finish editing the draft before typing it remotely.",
      textEditTimeout:
        "Editing did not finish. Your draft is kept; close the keyboard and try again.",
      textUnsupported: "This host does not support committed text.",
      videoRecovering: "Refreshing stalled video…",
      videoExhausted: "Video remains stalled. Reconnect to try again.",
      videoStalled: "Video is stalled; waiting to refresh playback.",
      reportCopied: "Connection report copied to this device.",
      reportDenied: "Clipboard permission denied or unavailable on this device.",
      videoLoadFailed: "Desktop video could not load. Reconnect to try again.",
      tooManySignals: "Too many desktop signals. Reconnect to try again.",
      tooManyCandidates: "Too many desktop candidates. Reconnect to try again.",
      connectionEnded: "The desktop connection ended. Reconnect to try again.",
      videoUnavailable: "The desktop video is unavailable. Reconnect to try again.",
      noAccess: "This device does not have access to the computer's whole desktop.",
      captureReconnecting:
        "Amble desktop capture is reconnecting on this computer. Reconnect in a moment.",
      noScreens:
        "No desktop screen is available on this computer. Check its display and reconnect.",
      osUnsupported: "This computer's operating system cannot serve remote desktop.",
      openAmbleOnComputer:
        "Open Amble on this computer to restore built-in desktop capture, then reconnect.",
      needsBuiltInCapture:
        "This phone needs Amble's built-in desktop capture. Open Amble on this computer and reconnect.",
      screenGone: "The selected screen is no longer available. Choose another screen.",
      accessUnavailable: "Desktop access is unavailable. Check this device's access and reconnect.",
      busyLater: "Another connection is using this desktop. Try again after they disconnect.",
      relayNeedsPremium:
        "Desktop access through the relay requires Amble Premium or above and permission on this computer.",
      relayUnavailable:
        "Desktop access through the relay is unavailable. Check this computer's permissions, sign-in and remaining allowance.",
      sessionEnded: "The desktop session ended. Reconnect to try again.",
      sessionUnsupported: "This desktop session is not supported on this phone.",
      couldNotStart: "The desktop connection could not start. Reconnect to try again.",
      stopTitle: "Stop desktop viewing?",
      stopMessage: "This ends the current screen sharing session.",
      stopConfirm: "Stop desktop",
      stopCancel: "Keep viewing",
      headerRemoteDesktop: "Remote Desktop",
      headerLabel: "Remote Desktop, {{computer}}",
      headerAgent: "Agent",
      stop: "Stop",
      stopDesktop: "Stop desktop",
      fullScreen: "Full screen",
      viewQuestion: "View the desktop on {{computer}}?",
      viewExplain:
        "The remote computer will share the selected screen and, when supported and permitted, system audio. The microphone is not shared. Your touch and keyboard input control the computer when it allows control. Choose View only to stop sending input.",
      loadingSaved: "Loading saved video preferences…",
      connectFirst: "Connect to this computer, then reconnect.",
      connectingDesktop: "Connecting to the desktop…",
      reconnectingLive: "Reconnecting…",
      textPlaceholder: "Text for remote computer",
      type: "Type",
      clearDraft: "Clear draft",
      scrollUp: "Scroll up",
      scrollDown: "Scroll down",
    },
  },
  ar: {
    wake: {
      hint: "هذا الحاسوب غير متصل أو في وضع السكون.",
      action: "إيقاظ هذا الحاسوب",
      waking: "جارٍ إرسال طلب الإيقاظ…",
      waiting: "بانتظار اتصاله…",
      connected: "تم الاتصال.",
      timedOut: "تعذّر الاتصال. تحقق من إعداد الإيقاظ ثم حاول مرة أخرى.",
      denied: {
        ACCOUNT_AUTH_REQUIRED: "سجّل الدخول إلى Amble على هذا الجهاز لإيقاظ الحاسوب.",
        WAKE_PERMISSION_DENIED: "لم يتم إعداد الإيقاظ لهذا الحاسوب.",
        WAKE_UNAVAILABLE: "الإيقاظ غير متاح على هذا الجهاز.",
        WAKE_SEND_FAILED: "تعذّر إرسال طلب الإيقاظ. تحقق من الشبكة وحاول مرة أخرى.",
      },
    },
    offer: {
      resume: "استئناف",
      resumeHint: "تابع من حيث توقفت. سيُطلب الموافقة والتحكم كالمعتاد.",
      open: "فتح",
      linkHint: "تم الفتح من رابط. لن يبدأ شيء حتى تضغط.",
    },
    autoOpen: {
      desktopUnavailable: "سطح المكتب المحفوظ غير متاح على هذا الحاسوب. اختر وجهة App أخرى.",
      screenGone: "شاشة سطح المكتب المحفوظة لم تعد متاحة. اختر شاشة أخرى.",
      gatewayUnavailable: "بوابة سطح المكتب المحفوظة غير متاحة. اختر مصدر سطح مكتب آخر.",
      appUnavailable: "تطبيق Quick Access المحفوظ غير متاح أو لم يعد مشاركًا. اختر وجهة App أخرى.",
      appCheckFailed: "تعذّر التحقق من تطبيق Quick Access المحفوظ. أعد الاتصال وحاول مرة أخرى.",
    },
    session: {
      endedTitle: "انتهت جلسة سطح المكتب",
      endedBody: "أعد الاتصال للمحاولة مرة أخرى. رمز التشخيص: {{code}}",
      thisDesktop: "سطح المكتب هذا",
    },
    viewer: {
      connecting: "جارٍ الاتصال…",
      loadingPreferences: "جارٍ تحميل تفضيلات الفيديو…",
      reconnecting: "جارٍ إعادة الاتصال بالحاسوب…",
      unavailableTitle: "سطح المكتب غير متاح",
      connectingTitle: "جارٍ الاتصال بحاسوبك",
      titleDesktop: "سطح المكتب",
      titleVirtual: "شاشة افتراضية",
      statusLive: "مباشر · {{mode}}",
      statusNotConnected: "غير متصل",
      modeControl: "التحكم",
      modeViewOnly: "عرض فقط",
      takeControl: "تولَّ التحكم",
      viewOnlyByOwner: "سمح المالك بالعرض فقط لهذا الاتصال.",
      details: "تبقى لوحة المفاتيح والماوس على الحاسوب البعيد أثناء تركيز المعاينة.",
      screensLabel: "شاشات الحاسوب",
      viewScreen: "عرض الشاشة {{screen}}",
      zoomIn: "تكبير",
      zoomOut: "تصغير",
      returnToAgent: "العودة إلى الوكيل",
      lockScreen: "شاشة قفل الكمبيوتر",
      lockScreenReturn: "عرض الشاشة",
      fullscreenHint: "اضغط Esc أو اسحب للداخل من أي حافة للخروج من ملء الشاشة",
      shortcutUnsupported: "هذا المتصفح لا يدعم التقاط اختصارات النظام.",
      shortcutDenied:
        "تم رفض التقاط اختصارات النظام. تحقق من أذونات المتصفح ثم أوقف خيار الالتقاط وشغّله للمحاولة مرة أخرى.",
      reportCopied: "تم نسخ تقرير الاتصال.",
      reportDenied: "تم رفض إذن الحافظة. لم يُنسخ تقرير الاتصال.",
      audioBlocked: "تم حظر تشغيل الصوت على هذا الجهاز. اختر تشغيل صوت المضيف للمحاولة مرة أخرى.",
    },
    errors: {
      hostLocked: "شاشة هذا الكمبيوتر مقفلة. افتح قفلها من الكمبيوتر، وسيُعاد الاتصال تلقائيًا.",
      busy: "اتصال آخر يستخدم سطح المكتب هذا. حاول مرة أخرى بعد انقطاعه.",
      accessEnded: "انتهى الوصول إلى سطح المكتب. تحقق من اتصالك ووصولك ثم أعد الاتصال.",
      streamEnded:
        "انتهى بث سطح المكتب. تحقق من Amble على الحاسوب. خارج الشبكة نفسها، تحقق من مرحّل الوسائط أو إعداد TURN ثم أعد الاتصال.",
      connectionEnded:
        "انتهى الاتصال. تأكد من أن هذا الحاسوب متصل بالإنترنت وأن مشاركة سطح المكتب مفعّلة.",
    },
    stats: {
      unavailable: "بيانات الأداء غير متاحة",
      frames: "{{decoded}} إطار",
      framesShown: "{{decoded}}/{{displayed}} إطار",
      fps: "{{value}} fps لفك الترميز",
      kbps: "{{value}} kbps",
      loss: "فقد {{value}}%",
      jitter: "اهتزاز {{value}} ms",
      buffer: "{{value}} ms في المخزن المؤقت",
      roundTrip: "{{value}} ms ذهابًا وإيابًا",
      decode: "فك الترميز {{value}} ms",
      relay: "مسار عبر مرحّل",
      direct: "مسار مباشر",
      decoder: "فك الترميز بواسطة {{value}}",
    },
    warnings: {
      packetLoss: "فقد الحزم يؤثر في هذا البث.",
      highJitter: "اهتزاز الشبكة يؤثر في هذا البث.",
      highLatency: "زمن الذهاب والإياب لهذا الاتصال مرتفع. قد يبدو الإدخال بطيئًا.",
      slowDecode: "هذا الجهاز يفك ترميز هذا البث ببطء.",
    },
    consent: {
      title: "مشاركة شاشة هذا التطبيق؟",
      body: "يعرض Amble هنا نافذة التطبيق المحدد من حاسوبك، ويمكنه إرسال إدخال لوحة المفاتيح والمؤشر والتمرير عندما يمنح المضيف التحكم. يعرض المضيف مؤشر التقاط أثناء البث.",
      action: "بدء العرض",
      live: "مباشر",
      sharingActive: "مشاركة الشاشة نشطة",
    },
    phone: {
      textQueued: "تم إرسال النص؛ تبقى المسوّدة حتى تؤكد ظهوره على الحاسوب البعيد.",
      textInvalid: "اختصر المسوّدة. يُسمح بفواصل الأسطر، ولا تُدعم علامات التبويب ولا محارف التحكم.",
      textUnconfirmed: "تعذّر تأكيد النص. تم الاحتفاظ بمسوّدتك؛ تحقق من الاتصال قبل الإرسال مرة أخرى.",
      textFinishEditing: "أنهِ تحرير المسوّدة قبل كتابتها على الحاسوب البعيد.",
      textEditTimeout: "لم ينتهِ التحرير. تم الاحتفاظ بمسوّدتك؛ أغلق لوحة المفاتيح وحاول مرة أخرى.",
      textUnsupported: "هذا المضيف لا يدعم النص المؤكَّد.",
      videoRecovering: "جارٍ تحديث الفيديو المتوقف…",
      videoExhausted: "ما زال الفيديو متوقفًا. أعد الاتصال للمحاولة مرة أخرى.",
      videoStalled: "الفيديو متوقف؛ بانتظار تحديث التشغيل.",
      reportCopied: "تم نسخ تقرير الاتصال إلى هذا الجهاز.",
      reportDenied: "تم رفض إذن الحافظة أو أنه غير متاح على هذا الجهاز.",
      videoLoadFailed: "تعذّر تحميل فيديو سطح المكتب. أعد الاتصال للمحاولة مرة أخرى.",
      tooManySignals: "إشارات سطح المكتب كثيرة جدًا. أعد الاتصال للمحاولة مرة أخرى.",
      tooManyCandidates: "مرشحات سطح المكتب كثيرة جدًا. أعد الاتصال للمحاولة مرة أخرى.",
      connectionEnded: "انتهى الاتصال بسطح المكتب. أعد الاتصال للمحاولة مرة أخرى.",
      videoUnavailable: "فيديو سطح المكتب غير متاح. أعد الاتصال للمحاولة مرة أخرى.",
      noAccess: "ليس لهذا الجهاز وصول إلى سطح المكتب الكامل للحاسوب.",
      captureReconnecting:
        "يعيد التقاط سطح المكتب في Amble الاتصال على هذا الحاسوب. أعد الاتصال بعد قليل.",
      noScreens: "لا توجد شاشة سطح مكتب متاحة على هذا الحاسوب. تحقق من شاشته وأعد الاتصال.",
      osUnsupported: "نظام تشغيل هذا الحاسوب لا يمكنه تقديم سطح مكتب بعيد.",
      openAmbleOnComputer:
        "افتح Amble على هذا الحاسوب لاستعادة التقاط سطح المكتب المدمج ثم أعد الاتصال.",
      needsBuiltInCapture:
        "يحتاج هذا الهاتف إلى التقاط سطح المكتب المدمج في Amble. افتح Amble على هذا الحاسوب وأعد الاتصال.",
      screenGone: "الشاشة المحددة لم تعد متاحة. اختر شاشة أخرى.",
      accessUnavailable: "الوصول إلى سطح المكتب غير متاح. تحقق من وصول هذا الجهاز وأعد الاتصال.",
      busyLater: "اتصال آخر يستخدم سطح المكتب هذا. حاول مرة أخرى بعد انقطاعه.",
      relayNeedsPremium:
        "يتطلب الوصول إلى سطح المكتب عبر المرحّل Amble Premium أو أعلى، وإذنًا على هذا الحاسوب.",
      relayUnavailable:
        "الوصول إلى سطح المكتب عبر المرحّل غير متاح. تحقق من أذونات هذا الحاسوب وتسجيل الدخول والحصة المتبقية.",
      sessionEnded: "انتهت جلسة سطح المكتب. أعد الاتصال للمحاولة مرة أخرى.",
      sessionUnsupported: "جلسة سطح المكتب هذه غير مدعومة على هذا الهاتف.",
      couldNotStart: "تعذّر بدء الاتصال بسطح المكتب. أعد الاتصال للمحاولة مرة أخرى.",
      stopTitle: "إيقاف عرض سطح المكتب؟",
      stopMessage: "سيؤدي هذا إلى إنهاء جلسة مشاركة الشاشة الحالية.",
      stopConfirm: "إيقاف سطح المكتب",
      stopCancel: "متابعة العرض",
      headerRemoteDesktop: "سطح المكتب البعيد",
      headerLabel: "سطح المكتب البعيد، {{computer}}",
      headerAgent: "الوكيل",
      stop: "إيقاف",
      stopDesktop: "إيقاف سطح المكتب",
      fullScreen: "ملء الشاشة",
      viewQuestion: "عرض سطح المكتب على {{computer}}؟",
      viewExplain:
        "سيشارك الحاسوب البعيد الشاشة المحددة، وصوت النظام عند الدعم والسماح. لا تتم مشاركة الميكروفون. يتحكم إدخال اللمس ولوحة المفاتيح لديك بالحاسوب عندما يسمح بالتحكم. اختر عرض فقط لإيقاف إرسال الإدخال.",
      loadingSaved: "جارٍ تحميل تفضيلات الفيديو المحفوظة…",
      connectFirst: "اتصل بهذا الحاسوب ثم أعد الاتصال.",
      connectingDesktop: "جارٍ الاتصال بسطح المكتب…",
      reconnectingLive: "جارٍ إعادة الاتصال…",
      textPlaceholder: "نص للحاسوب البعيد",
      type: "كتابة",
      clearDraft: "مسح المسوّدة",
      scrollUp: "تمرير لأعلى",
      scrollDown: "تمرير لأسفل",
    },
  },
  es: {
    wake: {
      hint: "Este equipo está sin conexión o en suspensión.",
      action: "Reactivar este equipo",
      waking: "Enviando solicitud de reactivación…",
      waiting: "Esperando a que se conecte…",
      connected: "Conectado.",
      timedOut: "No se conectó. Revisa la configuración de reactivación e inténtalo de nuevo.",
      denied: {
        ACCOUNT_AUTH_REQUIRED:
          "Inicia sesión en Amble en este dispositivo para reactivar el equipo.",
        WAKE_PERMISSION_DENIED: "La reactivación no está configurada para este equipo.",
        WAKE_UNAVAILABLE: "La reactivación no está disponible en este dispositivo.",
        WAKE_SEND_FAILED:
          "No se pudo enviar la solicitud de reactivación. Revisa tu red e inténtalo de nuevo.",
      },
    },
    offer: {
      resume: "Reanudar",
      resumeHint:
        "Continúa donde lo dejaste. Se pedirá el consentimiento y el control como siempre.",
      open: "Abrir",
      linkHint: "Abierto desde un enlace. No empieza nada hasta que toques.",
    },
    autoOpen: {
      desktopUnavailable:
        "El escritorio guardado no está disponible en este equipo. Elige otro destino de App.",
      screenGone: "La pantalla de escritorio guardada ya no está disponible. Elige otra pantalla.",
      gatewayUnavailable:
        "La puerta de enlace de escritorio guardada no está disponible. Elige otro origen de escritorio.",
      appUnavailable:
        "La app de Quick Access guardada no está disponible o ya no se comparte. Elige otro destino de App.",
      appCheckFailed:
        "No se pudo comprobar la app de Quick Access guardada. Vuelve a conectar e inténtalo de nuevo.",
    },
    session: {
      endedTitle: "Sesión de escritorio finalizada",
      endedBody: "Vuelve a conectar para intentarlo de nuevo. Código de diagnóstico: {{code}}",
      thisDesktop: "este escritorio",
    },
    viewer: {
      connecting: "Conectando…",
      loadingPreferences: "Cargando preferencias de vídeo…",
      reconnecting: "Reconectando con el equipo…",
      unavailableTitle: "Escritorio no disponible",
      connectingTitle: "Conectando con tu equipo",
      titleDesktop: "Escritorio",
      titleVirtual: "Pantalla virtual",
      statusLive: "En vivo · {{mode}}",
      statusNotConnected: "Sin conexión",
      modeControl: "Control",
      modeViewOnly: "Solo ver",
      takeControl: "Tomar el control",
      viewOnlyByOwner: "El propietario ha permitido solo ver en esta conexión.",
      details:
        "El teclado y el ratón permanecen en el equipo remoto mientras la vista previa tiene el foco.",
      screensLabel: "Pantallas del equipo",
      viewScreen: "Ver pantalla {{screen}}",
      zoomIn: "Acercar",
      zoomOut: "Alejar",
      returnToAgent: "Volver al agente",
      lockScreen: "Pantalla de bloqueo del equipo",
      lockScreenReturn: "Mostrar la pantalla",
      fullscreenHint:
        "Pulsa Esc o desliza hacia dentro desde cualquier borde para salir de pantalla completa",
      shortcutUnsupported: "Este navegador no admite la captura de atajos del sistema.",
      shortcutDenied:
        "Se denegó la captura de atajos del sistema. Revisa los permisos del navegador y luego desactiva y activa la opción de captura para reintentar.",
      reportCopied: "Informe de conexión copiado.",
      reportDenied: "Permiso del portapapeles denegado. No se copió el informe de conexión.",
      audioBlocked:
        "Se bloqueó la reproducción de audio en este dispositivo. Elige Reproducir audio del host para intentarlo de nuevo.",
    },
    errors: {
      hostLocked:
        "La pantalla de este equipo está bloqueada. Desbloquéala en el equipo. La vista se reconecta sola.",
      busy: "Otra conexión está usando este escritorio. Inténtalo de nuevo cuando se desconecte.",
      accessEnded:
        "El acceso al escritorio finalizó. Revisa tu conexión y tu acceso, y vuelve a conectar.",
      streamEnded:
        "La transmisión del escritorio finalizó. Revisa Amble en el equipo. Fuera de la misma red, revisa su relé de medios o la configuración de TURN y vuelve a conectar.",
      connectionEnded:
        "La conexión finalizó. Comprueba que este equipo esté en línea y que compartir el escritorio esté activado.",
    },
    stats: {
      unavailable: "Datos de rendimiento no disponibles",
      frames: "{{decoded}} fotogramas",
      framesShown: "{{decoded}}/{{displayed}} fotogramas",
      fps: "{{value}} fps de decodificación",
      kbps: "{{value}} kbps",
      loss: "{{value}} % de pérdida",
      jitter: "{{value}} ms de fluctuación",
      buffer: "{{value}} ms en búfer",
      roundTrip: "{{value}} ms de ida y vuelta",
      decode: "{{value}} ms de decodificación",
      relay: "Ruta por relé",
      direct: "Ruta directa",
      decoder: "Decodificando con {{value}}",
    },
    warnings: {
      packetLoss: "La pérdida de paquetes afecta a esta transmisión.",
      highJitter: "La fluctuación de red afecta a esta transmisión.",
      highLatency:
        "Esta conexión tiene un tiempo de ida y vuelta alto. La entrada puede notarse lenta.",
      slowDecode: "Este dispositivo decodifica esta transmisión con lentitud.",
    },
    consent: {
      title: "¿Compartir la pantalla de esta app?",
      body: "Amble muestra aquí la ventana de la app seleccionada de tu equipo y puede enviar entrada de teclado, puntero y desplazamiento cuando el host concede el control. El host muestra un indicador de captura mientras transmite.",
      action: "Empezar a ver",
      live: "En vivo",
      sharingActive: "Se está compartiendo la pantalla",
    },
    phone: {
      textQueued:
        "Texto enviado; el borrador se conserva hasta que confirmes que apareció en el equipo remoto.",
      textInvalid:
        "Acorta el borrador. Se permiten saltos de línea; no se admiten tabulaciones ni caracteres de control.",
      textUnconfirmed:
        "No se pudo confirmar el texto. Se conserva el borrador; revisa la conexión antes de volver a enviar.",
      textFinishEditing: "Termina de editar el borrador antes de escribirlo en el equipo remoto.",
      textEditTimeout:
        "La edición no terminó. Se conserva el borrador; cierra el teclado e inténtalo de nuevo.",
      textUnsupported: "Este host no admite texto confirmado.",
      videoRecovering: "Actualizando vídeo detenido…",
      videoExhausted: "El vídeo sigue detenido. Vuelve a conectar para intentarlo de nuevo.",
      videoStalled: "El vídeo está detenido; esperando para actualizar la reproducción.",
      reportCopied: "Informe de conexión copiado en este dispositivo.",
      reportDenied: "Permiso del portapapeles denegado o no disponible en este dispositivo.",
      videoLoadFailed:
        "No se pudo cargar el vídeo del escritorio. Vuelve a conectar para intentarlo de nuevo.",
      tooManySignals:
        "Demasiadas señales de escritorio. Vuelve a conectar para intentarlo de nuevo.",
      tooManyCandidates:
        "Demasiados candidatos de escritorio. Vuelve a conectar para intentarlo de nuevo.",
      connectionEnded:
        "La conexión con el escritorio finalizó. Vuelve a conectar para intentarlo de nuevo.",
      videoUnavailable:
        "El vídeo del escritorio no está disponible. Vuelve a conectar para intentarlo de nuevo.",
      noAccess: "Este dispositivo no tiene acceso a todo el escritorio del equipo.",
      captureReconnecting:
        "La captura de escritorio de Amble se está reconectando en este equipo. Vuelve a conectar en un momento.",
      noScreens:
        "No hay ninguna pantalla de escritorio disponible en este equipo. Revisa su pantalla y vuelve a conectar.",
      osUnsupported: "El sistema operativo de este equipo no puede ofrecer escritorio remoto.",
      openAmbleOnComputer:
        "Abre Amble en este equipo para restaurar la captura de escritorio integrada y vuelve a conectar.",
      needsBuiltInCapture:
        "Este teléfono necesita la captura de escritorio integrada de Amble. Abre Amble en este equipo y vuelve a conectar.",
      screenGone: "La pantalla seleccionada ya no está disponible. Elige otra pantalla.",
      accessUnavailable:
        "El acceso al escritorio no está disponible. Revisa el acceso de este dispositivo y vuelve a conectar.",
      busyLater:
        "Otra conexión está usando este escritorio. Inténtalo de nuevo cuando se desconecte.",
      relayNeedsPremium:
        "El acceso al escritorio mediante relé requiere Amble Premium o superior y permiso en este equipo.",
      relayUnavailable:
        "El acceso al escritorio mediante relé no está disponible. Revisa los permisos de este equipo, el inicio de sesión y la cuota restante.",
      sessionEnded: "La sesión de escritorio finalizó. Vuelve a conectar para intentarlo de nuevo.",
      sessionUnsupported: "Esta sesión de escritorio no se admite en este teléfono.",
      couldNotStart:
        "No se pudo iniciar la conexión con el escritorio. Vuelve a conectar para intentarlo de nuevo.",
      stopTitle: "¿Dejar de ver el escritorio?",
      stopMessage: "Esto finaliza la sesión actual de pantalla compartida.",
      stopConfirm: "Detener escritorio",
      stopCancel: "Seguir viendo",
      headerRemoteDesktop: "Escritorio remoto",
      headerLabel: "Escritorio remoto, {{computer}}",
      headerAgent: "Agente",
      stop: "Detener",
      stopDesktop: "Detener escritorio",
      fullScreen: "Pantalla completa",
      viewQuestion: "¿Ver el escritorio de {{computer}}?",
      viewExplain:
        "El equipo remoto compartirá la pantalla seleccionada y, si es compatible y está permitido, el audio del sistema. El micrófono no se comparte. Tu entrada táctil y de teclado controla el equipo cuando este permite el control. Elige Solo ver para dejar de enviar entrada.",
      loadingSaved: "Cargando preferencias de vídeo guardadas…",
      connectFirst: "Conecta con este equipo y luego vuelve a conectar.",
      connectingDesktop: "Conectando con el escritorio…",
      reconnectingLive: "Reconectando…",
      textPlaceholder: "Texto para el equipo remoto",
      type: "Escribir",
      clearDraft: "Borrar borrador",
      scrollUp: "Desplazar hacia arriba",
      scrollDown: "Desplazar hacia abajo",
    },
  },
  fr: {
    wake: {
      hint: "Cet ordinateur est hors ligne ou en veille.",
      action: "Réveiller cet ordinateur",
      waking: "Envoi de la demande de réveil…",
      waiting: "En attente de la connexion…",
      connected: "Connecté.",
      timedOut: "La connexion a échoué. Vérifiez la configuration du réveil, puis réessayez.",
      denied: {
        ACCOUNT_AUTH_REQUIRED:
          "Connectez-vous à Amble sur cet appareil pour réveiller l’ordinateur.",
        WAKE_PERMISSION_DENIED: "Le réveil n’est pas configuré pour cet ordinateur.",
        WAKE_UNAVAILABLE: "Le réveil n’est pas disponible sur cet appareil.",
        WAKE_SEND_FAILED:
          "Impossible d’envoyer la demande de réveil. Vérifiez votre réseau et réessayez.",
      },
    },
    offer: {
      resume: "Reprendre",
      resumeHint:
        "Reprenez où vous vous étiez arrêté. Le consentement et le contrôle sont demandés comme d’habitude.",
      open: "Ouvrir",
      linkHint: "Ouvert depuis un lien. Rien ne démarre tant que vous n’appuyez pas.",
    },
    autoOpen: {
      desktopUnavailable:
        "Le bureau enregistré n’est pas disponible sur cet ordinateur. Choisissez une autre destination App.",
      screenGone: "L’écran de bureau enregistré n’est plus disponible. Choisissez un autre écran.",
      gatewayUnavailable:
        "La passerelle de bureau enregistrée n’est pas disponible. Choisissez une autre source de bureau.",
      appUnavailable:
        "L’app Quick Access enregistrée n’est pas disponible ou n’est plus partagée. Choisissez une autre destination App.",
      appCheckFailed:
        "Impossible de vérifier l’app Quick Access enregistrée. Reconnectez-vous et réessayez.",
    },
    session: {
      endedTitle: "Session de bureau terminée",
      endedBody: "Reconnectez-vous pour réessayer. Code de diagnostic : {{code}}",
      thisDesktop: "ce bureau",
    },
    viewer: {
      connecting: "Connexion…",
      loadingPreferences: "Chargement des préférences vidéo…",
      reconnecting: "Reconnexion à l’ordinateur…",
      unavailableTitle: "Bureau indisponible",
      connectingTitle: "Connexion à votre ordinateur",
      titleDesktop: "Bureau",
      titleVirtual: "Écran virtuel",
      statusLive: "En direct · {{mode}}",
      statusNotConnected: "Non connecté",
      modeControl: "Contrôle",
      modeViewOnly: "Lecture seule",
      takeControl: "Prendre le contrôle",
      viewOnlyByOwner: "Le propriétaire n’autorise que l’affichage pour cette connexion.",
      details:
        "Le clavier et la souris restent sur l’ordinateur distant tant que l’aperçu a le focus.",
      screensLabel: "Écrans de l’ordinateur",
      viewScreen: "Afficher l’écran {{screen}}",
      zoomIn: "Zoom avant",
      zoomOut: "Zoom arrière",
      returnToAgent: "Retour à l’agent",
      lockScreen: "Écran de verrouillage de l’ordinateur",
      lockScreenReturn: "Afficher l’écran",
      fullscreenHint:
        "Appuyez sur Esc ou balayez vers l’intérieur depuis un bord pour quitter le plein écran",
      shortcutUnsupported: "Ce navigateur ne permet pas de capturer les raccourcis système.",
      shortcutDenied:
        "La capture des raccourcis système a été refusée. Vérifiez les autorisations du navigateur, puis désactivez et réactivez l’option de capture pour réessayer.",
      reportCopied: "Rapport de connexion copié.",
      reportDenied:
        "Autorisation du presse-papiers refusée. Le rapport de connexion n’a pas été copié.",
      audioBlocked:
        "La lecture audio a été bloquée sur cet appareil. Choisissez Lire l’audio de l’hôte pour réessayer.",
    },
    errors: {
      hostLocked:
        "L’écran de cet ordinateur est verrouillé. Déverrouillez-le sur l’ordinateur. L’affichage se reconnecte tout seul.",
      busy: "Une autre connexion utilise ce bureau. Réessayez après sa déconnexion.",
      accessEnded:
        "L’accès au bureau est terminé. Vérifiez votre connexion et votre accès, puis reconnectez-vous.",
      streamEnded:
        "Le flux du bureau est terminé. Vérifiez Amble sur l’ordinateur. Hors du même réseau, vérifiez son relais multimédia ou sa configuration TURN, puis reconnectez-vous.",
      connectionEnded:
        "La connexion est terminée. Vérifiez que cet ordinateur est en ligne et que le partage du bureau est activé.",
    },
    stats: {
      unavailable: "Données de performance indisponibles",
      frames: "{{decoded}} images",
      framesShown: "{{decoded}}/{{displayed}} images",
      fps: "{{value}} fps de décodage",
      kbps: "{{value}} kbps",
      loss: "{{value}} % de perte",
      jitter: "{{value}} ms de gigue",
      buffer: "{{value}} ms en mémoire tampon",
      roundTrip: "{{value}} ms d’aller-retour",
      decode: "{{value}} ms de décodage",
      relay: "Chemin relayé",
      direct: "Chemin direct",
      decoder: "Décodage : {{value}}",
    },
    warnings: {
      packetLoss: "La perte de paquets affecte ce flux.",
      highJitter: "La gigue du réseau affecte ce flux.",
      highLatency: "Cette connexion a un temps d’aller-retour élevé. La saisie peut sembler lente.",
      slowDecode: "Cet appareil décode ce flux lentement.",
    },
    consent: {
      title: "Partager l’écran de cette app ?",
      body: "Amble affiche ici la fenêtre de l’app sélectionnée sur votre ordinateur et peut envoyer le clavier, le pointeur et le défilement lorsque l’hôte accorde le contrôle. L’hôte affiche un indicateur de capture pendant la diffusion.",
      action: "Commencer à regarder",
      live: "En direct",
      sharingActive: "Le partage d’écran est actif",
    },
    phone: {
      textQueued:
        "Texte envoyé ; le brouillon est conservé jusqu’à ce que vous confirmiez son apparition à distance.",
      textInvalid:
        "Raccourcissez le brouillon. Les sauts de ligne sont autorisés ; les tabulations et caractères de contrôle ne sont pas pris en charge.",
      textUnconfirmed:
        "Le texte n’a pas pu être confirmé. Votre brouillon est conservé ; vérifiez la connexion avant de renvoyer.",
      textFinishEditing: "Terminez la modification du brouillon avant de le saisir à distance.",
      textEditTimeout:
        "La modification n’a pas abouti. Votre brouillon est conservé ; fermez le clavier et réessayez.",
      textUnsupported: "Cet hôte ne prend pas en charge le texte validé.",
      videoRecovering: "Actualisation de la vidéo bloquée…",
      videoExhausted: "La vidéo reste bloquée. Reconnectez-vous pour réessayer.",
      videoStalled: "La vidéo est bloquée ; en attente d’actualisation de la lecture.",
      reportCopied: "Rapport de connexion copié sur cet appareil.",
      reportDenied: "Autorisation du presse-papiers refusée ou indisponible sur cet appareil.",
      videoLoadFailed: "Impossible de charger la vidéo du bureau. Reconnectez-vous pour réessayer.",
      tooManySignals: "Trop de signaux de bureau. Reconnectez-vous pour réessayer.",
      tooManyCandidates: "Trop de candidats de bureau. Reconnectez-vous pour réessayer.",
      connectionEnded: "La connexion au bureau est terminée. Reconnectez-vous pour réessayer.",
      videoUnavailable: "La vidéo du bureau est indisponible. Reconnectez-vous pour réessayer.",
      noAccess: "Cet appareil n’a pas accès à l’ensemble du bureau de l’ordinateur.",
      captureReconnecting:
        "La capture de bureau d’Amble se reconnecte sur cet ordinateur. Reconnectez-vous dans un instant.",
      noScreens:
        "Aucun écran de bureau n’est disponible sur cet ordinateur. Vérifiez son affichage et reconnectez-vous.",
      osUnsupported:
        "Le système d’exploitation de cet ordinateur ne peut pas fournir de bureau à distance.",
      openAmbleOnComputer:
        "Ouvrez Amble sur cet ordinateur pour rétablir la capture de bureau intégrée, puis reconnectez-vous.",
      needsBuiltInCapture:
        "Ce téléphone nécessite la capture de bureau intégrée d’Amble. Ouvrez Amble sur cet ordinateur et reconnectez-vous.",
      screenGone: "L’écran sélectionné n’est plus disponible. Choisissez un autre écran.",
      accessUnavailable:
        "L’accès au bureau est indisponible. Vérifiez l’accès de cet appareil et reconnectez-vous.",
      busyLater: "Une autre connexion utilise ce bureau. Réessayez après sa déconnexion.",
      relayNeedsPremium:
        "L’accès au bureau via le relais nécessite Amble Premium ou supérieur et une autorisation sur cet ordinateur.",
      relayUnavailable:
        "L’accès au bureau via le relais est indisponible. Vérifiez les autorisations de cet ordinateur, la connexion et le quota restant.",
      sessionEnded: "La session de bureau est terminée. Reconnectez-vous pour réessayer.",
      sessionUnsupported: "Cette session de bureau n’est pas prise en charge sur ce téléphone.",
      couldNotStart:
        "Impossible de démarrer la connexion au bureau. Reconnectez-vous pour réessayer.",
      stopTitle: "Arrêter l’affichage du bureau ?",
      stopMessage: "Cela met fin à la session de partage d’écran en cours.",
      stopConfirm: "Arrêter le bureau",
      stopCancel: "Continuer à regarder",
      headerRemoteDesktop: "Bureau à distance",
      headerLabel: "Bureau à distance, {{computer}}",
      headerAgent: "Agent",
      stop: "Arrêter",
      stopDesktop: "Arrêter le bureau",
      fullScreen: "Plein écran",
      viewQuestion: "Afficher le bureau de {{computer}} ?",
      viewExplain:
        "L’ordinateur distant partagera l’écran sélectionné et, si c’est pris en charge et autorisé, le son du système. Le microphone n’est pas partagé. Vos saisies tactiles et clavier pilotent l’ordinateur lorsqu’il autorise le contrôle. Choisissez Lecture seule pour ne plus envoyer de saisie.",
      loadingSaved: "Chargement des préférences vidéo enregistrées…",
      connectFirst: "Connectez-vous à cet ordinateur, puis reconnectez-vous.",
      connectingDesktop: "Connexion au bureau…",
      reconnectingLive: "Reconnexion…",
      textPlaceholder: "Texte pour l’ordinateur distant",
      type: "Saisir",
      clearDraft: "Effacer le brouillon",
      scrollUp: "Défiler vers le haut",
      scrollDown: "Défiler vers le bas",
    },
  },
  ja: {
    wake: {
      hint: "このコンピュータはオフラインかスリープ中です。",
      action: "このコンピュータを起こす",
      waking: "起動リクエストを送信中…",
      waiting: "接続を待っています…",
      connected: "接続しました。",
      timedOut: "接続できませんでした。起動の設定を確認して、もう一度お試しください。",
      denied: {
        ACCOUNT_AUTH_REQUIRED:
          "コンピュータを起こすには、このデバイスで Amble にサインインしてください。",
        WAKE_PERMISSION_DENIED: "このコンピュータでは起動が設定されていません。",
        WAKE_UNAVAILABLE: "このデバイスでは起動を利用できません。",
        WAKE_SEND_FAILED:
          "起動リクエストを送信できませんでした。ネットワークを確認して、もう一度お試しください。",
      },
    },
    offer: {
      resume: "再開",
      resumeHint: "前回の続きから始めます。同意と操作は、いつもどおり確認されます。",
      open: "開く",
      linkHint: "リンクから開きました。タップするまで何も始まりません。",
    },
    autoOpen: {
      desktopUnavailable:
        "保存したデスクトップは、このコンピュータでは利用できません。別の App の接続先を選んでください。",
      screenGone: "保存したデスクトップの画面は利用できなくなりました。別の画面を選んでください。",
      gatewayUnavailable:
        "保存したデスクトップのゲートウェイは利用できません。別のデスクトップのソースを選んでください。",
      appUnavailable:
        "保存した Quick Access のアプリは利用できないか、共有されなくなりました。別の App の接続先を選んでください。",
      appCheckFailed:
        "保存した Quick Access のアプリを確認できませんでした。再接続してもう一度お試しください。",
    },
    session: {
      endedTitle: "デスクトップのセッションが終了しました",
      endedBody: "再接続してもう一度お試しください。診断コード: {{code}}",
      thisDesktop: "このデスクトップ",
    },
    viewer: {
      connecting: "接続中…",
      loadingPreferences: "ビデオ設定を読み込み中…",
      reconnecting: "コンピュータに再接続中…",
      unavailableTitle: "デスクトップを利用できません",
      connectingTitle: "コンピュータに接続中",
      titleDesktop: "デスクトップ",
      titleVirtual: "仮想画面",
      statusLive: "ライブ · {{mode}}",
      statusNotConnected: "未接続",
      modeControl: "操作",
      modeViewOnly: "閲覧のみ",
      takeControl: "操作を引き継ぐ",
      viewOnlyByOwner: "所有者が、この接続を閲覧のみに設定しています。",
      details:
        "プレビューにフォーカスがあるあいだ、キーボードとマウスはリモートのコンピュータで使われます。",
      screensLabel: "コンピュータの画面",
      viewScreen: "画面 {{screen}} を表示",
      zoomIn: "拡大",
      zoomOut: "縮小",
      returnToAgent: "エージェントに戻る",
      lockScreen: "コンピューターのロック画面",
      lockScreenReturn: "画面を表示",
      fullscreenHint:
        "全画面表示を終了するには、Esc を押すか、どちらかの端から内側にスワイプします",
      shortcutUnsupported: "このブラウザは、システムショートカットの取り込みに対応していません。",
      shortcutDenied:
        "システムショートカットの取り込みが拒否されました。ブラウザの権限を確認し、取り込みの設定をオフにしてからオンに戻してください。",
      reportCopied: "接続レポートをコピーしました。",
      reportDenied: "クリップボードの権限が拒否されました。接続レポートはコピーされていません。",
      audioBlocked:
        "このデバイスでは音声の再生がブロックされました。もう一度試すには「ホストの音声を再生」を選んでください。",
    },
    errors: {
      hostLocked:
        "このコンピューターの画面はロックされています。コンピューターでロックを解除してください。表示は自動で再接続されます。",
      busy: "別の接続がこのデスクトップを使っています。切断されてからもう一度お試しください。",
      accessEnded:
        "デスクトップへのアクセスが終了しました。接続とアクセス権を確認して、再接続してください。",
      streamEnded:
        "デスクトップのストリームが終了しました。コンピュータ側の Amble を確認してください。同じネットワークの外にいる場合は、メディアリレーまたは TURN の設定を確認して、再接続してください。",
      connectionEnded:
        "接続が終了しました。このコンピュータがオンラインで、デスクトップ共有が有効になっているか確認してください。",
    },
    stats: {
      unavailable: "パフォーマンスデータはありません",
      frames: "{{decoded}} フレーム",
      framesShown: "{{decoded}}/{{displayed}} フレーム",
      fps: "{{value}} fps デコード",
      kbps: "{{value}} kbps",
      loss: "損失 {{value}}%",
      jitter: "ジッター {{value}} ms",
      buffer: "バッファ {{value}} ms",
      roundTrip: "往復 {{value}} ms",
      decode: "デコード {{value}} ms",
      relay: "リレー経路",
      direct: "直接経路",
      decoder: "{{value}} でデコード中",
    },
    warnings: {
      packetLoss: "パケット損失がこのストリームに影響しています。",
      highJitter: "ネットワークのジッターがこのストリームに影響しています。",
      highLatency: "この接続は往復時間が長めです。入力が遅く感じることがあります。",
      slowDecode: "このデバイスでは、このストリームのデコードが遅くなっています。",
    },
    consent: {
      title: "このアプリの画面を共有しますか?",
      body: "Amble は、選んだアプリのウィンドウをコンピュータからここに表示します。ホストが操作を許可している場合は、キーボード、ポインタ、スクロールの入力も送れます。ストリーミング中は、ホスト側にキャプチャの表示が出ます。",
      action: "表示を開始",
      live: "ライブ",
      sharingActive: "画面を共有中です",
    },
    phone: {
      textQueued:
        "テキストを送信しました。リモートに表示されたことを確認するまで、下書きは残ります。",
      textInvalid:
        "下書きを短くしてください。改行は使えますが、タブと制御文字には対応していません。",
      textUnconfirmed:
        "テキストを確認できませんでした。下書きは残っています。もう一度送る前に、接続を確認してください。",
      textFinishEditing: "リモートに入力する前に、下書きの編集を完了してください。",
      textEditTimeout:
        "編集が完了しませんでした。下書きは残っています。キーボードを閉じて、もう一度お試しください。",
      textUnsupported: "このホストは、確定したテキストに対応していません。",
      videoRecovering: "止まった映像を更新中…",
      videoExhausted: "映像が止まったままです。再接続してもう一度お試しください。",
      videoStalled: "映像が止まっています。再生の更新を待っています。",
      reportCopied: "接続レポートをこのデバイスにコピーしました。",
      reportDenied: "クリップボードの権限が拒否されたか、このデバイスでは利用できません。",
      videoLoadFailed:
        "デスクトップの映像を読み込めませんでした。再接続してもう一度お試しください。",
      tooManySignals: "デスクトップのシグナルが多すぎます。再接続してもう一度お試しください。",
      tooManyCandidates: "デスクトップの候補が多すぎます。再接続してもう一度お試しください。",
      connectionEnded: "デスクトップの接続が終了しました。再接続してもう一度お試しください。",
      videoUnavailable: "デスクトップの映像を利用できません。再接続してもう一度お試しください。",
      noAccess: "このデバイスには、コンピュータのデスクトップ全体へのアクセス権がありません。",
      captureReconnecting:
        "このコンピュータで Amble のデスクトップキャプチャが再接続中です。少し待ってから再接続してください。",
      noScreens:
        "このコンピュータで利用できるデスクトップ画面がありません。ディスプレイを確認して、再接続してください。",
      osUnsupported: "このコンピュータの OS では、リモートデスクトップを提供できません。",
      openAmbleOnComputer:
        "内蔵のデスクトップキャプチャを復元するため、このコンピュータで Amble を開いてから、再接続してください。",
      needsBuiltInCapture:
        "このスマートフォンには、Amble の内蔵デスクトップキャプチャが必要です。このコンピュータで Amble を開いて、再接続してください。",
      screenGone: "選んだ画面は利用できなくなりました。別の画面を選んでください。",
      accessUnavailable:
        "デスクトップにアクセスできません。このデバイスのアクセス権を確認して、再接続してください。",
      busyLater: "別の接続がこのデスクトップを使っています。切断されてからもう一度お試しください。",
      relayNeedsPremium:
        "リレー経由のデスクトップアクセスには、Amble Premium 以上と、このコンピュータでの許可が必要です。",
      relayUnavailable:
        "リレー経由のデスクトップアクセスを利用できません。このコンピュータの権限、サインイン、残りの利用枠を確認してください。",
      sessionEnded: "デスクトップのセッションが終了しました。再接続してもう一度お試しください。",
      sessionUnsupported: "このスマートフォンは、このデスクトップのセッションに対応していません。",
      couldNotStart: "デスクトップの接続を開始できませんでした。再接続してもう一度お試しください。",
      stopTitle: "デスクトップの表示を停止しますか?",
      stopMessage: "現在の画面共有セッションを終了します。",
      stopConfirm: "デスクトップを停止",
      stopCancel: "表示を続ける",
      headerRemoteDesktop: "リモートデスクトップ",
      headerLabel: "リモートデスクトップ、{{computer}}",
      headerAgent: "エージェント",
      stop: "停止",
      stopDesktop: "デスクトップを停止",
      fullScreen: "全画面表示",
      viewQuestion: "{{computer}} のデスクトップを表示しますか?",
      viewExplain:
        "リモートのコンピュータが、選んだ画面と、対応していて許可されている場合はシステム音声を共有します。マイクは共有されません。コンピュータが操作を許可している場合、タッチとキーボードの入力でコンピュータを操作できます。入力を送らないようにするには「閲覧のみ」を選んでください。",
      loadingSaved: "保存したビデオ設定を読み込み中…",
      connectFirst: "このコンピュータに接続してから、再接続してください。",
      connectingDesktop: "デスクトップに接続中…",
      reconnectingLive: "再接続中…",
      textPlaceholder: "リモートのコンピュータに送るテキスト",
      type: "入力",
      clearDraft: "下書きを消去",
      scrollUp: "上にスクロール",
      scrollDown: "下にスクロール",
    },
  },
  ko: {
    wake: {
      hint: "이 컴퓨터가 오프라인이거나 절전 상태입니다.",
      action: "이 컴퓨터 깨우기",
      waking: "깨우기 요청을 보내는 중…",
      waiting: "연결을 기다리는 중…",
      connected: "연결되었습니다.",
      timedOut: "연결되지 않았습니다. 깨우기 설정을 확인한 뒤 다시 시도하세요.",
      denied: {
        ACCOUNT_AUTH_REQUIRED: "컴퓨터를 깨우려면 이 기기에서 Amble에 로그인하세요.",
        WAKE_PERMISSION_DENIED: "이 컴퓨터에는 깨우기가 설정되어 있지 않습니다.",
        WAKE_UNAVAILABLE: "이 기기에서는 깨우기를 사용할 수 없습니다.",
        WAKE_SEND_FAILED: "깨우기 요청을 보내지 못했습니다. 네트워크를 확인한 뒤 다시 시도하세요.",
      },
    },
    offer: {
      resume: "이어하기",
      resumeHint: "마지막 위치에서 이어서 시작합니다. 동의와 제어는 평소처럼 확인합니다.",
      open: "열기",
      linkHint: "링크로 열렸습니다. 탭하기 전에는 아무것도 시작되지 않습니다.",
    },
    autoOpen: {
      desktopUnavailable:
        "저장된 데스크톱을 이 컴퓨터에서 사용할 수 없습니다. 다른 App 대상을 선택하세요.",
      screenGone: "저장된 데스크톱 화면을 더 이상 사용할 수 없습니다. 다른 화면을 선택하세요.",
      gatewayUnavailable:
        "저장된 데스크톱 게이트웨이를 사용할 수 없습니다. 다른 데스크톱 소스를 선택하세요.",
      appUnavailable:
        "저장된 Quick Access 앱을 사용할 수 없거나 더 이상 공유되지 않습니다. 다른 App 대상을 선택하세요.",
      appCheckFailed: "저장된 Quick Access 앱을 확인하지 못했습니다. 다시 연결한 뒤 시도하세요.",
    },
    session: {
      endedTitle: "데스크톱 세션이 종료되었습니다",
      endedBody: "다시 연결한 뒤 시도하세요. 진단 코드: {{code}}",
      thisDesktop: "이 데스크톱",
    },
    viewer: {
      connecting: "연결 중…",
      loadingPreferences: "비디오 설정을 불러오는 중…",
      reconnecting: "컴퓨터에 다시 연결하는 중…",
      unavailableTitle: "데스크톱을 사용할 수 없습니다",
      connectingTitle: "컴퓨터에 연결하는 중",
      titleDesktop: "데스크톱",
      titleVirtual: "가상 화면",
      statusLive: "라이브 · {{mode}}",
      statusNotConnected: "연결되지 않음",
      modeControl: "제어",
      modeViewOnly: "보기 전용",
      takeControl: "제어권 가져오기",
      viewOnlyByOwner: "소유자가 이 연결을 보기 전용으로만 허용했습니다.",
      details: "미리보기에 포커스가 있는 동안 키보드와 마우스는 원격 컴퓨터에서 사용됩니다.",
      screensLabel: "컴퓨터 화면",
      viewScreen: "화면 {{screen}} 보기",
      zoomIn: "확대",
      zoomOut: "축소",
      returnToAgent: "에이전트로 돌아가기",
      lockScreen: "컴퓨터 잠금 화면",
      lockScreenReturn: "화면 표시",
      fullscreenHint:
        "전체 화면을 끝내려면 Esc를 누르거나 양쪽 가장자리에서 안쪽으로 스와이프하세요",
      shortcutUnsupported: "이 브라우저는 시스템 단축키 캡처를 지원하지 않습니다.",
      shortcutDenied:
        "시스템 단축키 캡처가 거부되었습니다. 브라우저 권한을 확인한 뒤 캡처 옵션을 껐다가 다시 켜서 시도하세요.",
      reportCopied: "연결 보고서를 복사했습니다.",
      reportDenied: "클립보드 권한이 거부되었습니다. 연결 보고서를 복사하지 못했습니다.",
      audioBlocked:
        "이 기기에서 오디오 재생이 차단되었습니다. 다시 시도하려면 호스트 오디오 재생을 선택하세요.",
    },
    errors: {
      hostLocked:
        "이 컴퓨터의 화면이 잠겨 있습니다. 컴퓨터에서 잠금을 해제하세요. 화면은 자동으로 다시 연결됩니다.",
      busy: "다른 연결이 이 데스크톱을 사용 중입니다. 연결이 끊어진 뒤 다시 시도하세요.",
      accessEnded: "데스크톱 접근이 종료되었습니다. 연결과 접근 권한을 확인한 뒤 다시 연결하세요.",
      streamEnded:
        "데스크톱 스트림이 종료되었습니다. 컴퓨터의 Amble을 확인하세요. 같은 네트워크 밖에 있다면 미디어 릴레이나 TURN 설정을 확인한 뒤 다시 연결하세요.",
      connectionEnded:
        "연결이 종료되었습니다. 이 컴퓨터가 온라인이고 데스크톱 공유가 켜져 있는지 확인하세요.",
    },
    stats: {
      unavailable: "성능 데이터를 사용할 수 없습니다",
      frames: "{{decoded}}프레임",
      framesShown: "{{decoded}}/{{displayed}}프레임",
      fps: "{{value}} fps 디코딩",
      kbps: "{{value}} kbps",
      loss: "손실 {{value}}%",
      jitter: "지터 {{value}} ms",
      buffer: "버퍼 {{value}} ms",
      roundTrip: "왕복 {{value}} ms",
      decode: "디코딩 {{value}} ms",
      relay: "릴레이 경로",
      direct: "직접 경로",
      decoder: "{{value}} 디코딩",
    },
    warnings: {
      packetLoss: "패킷 손실이 이 스트림에 영향을 주고 있습니다.",
      highJitter: "네트워크 지터가 이 스트림에 영향을 주고 있습니다.",
      highLatency: "이 연결은 왕복 시간이 깁니다. 입력이 느리게 느껴질 수 있습니다.",
      slowDecode: "이 기기에서 이 스트림의 디코딩이 느립니다.",
    },
    consent: {
      title: "이 앱의 화면을 공유할까요?",
      body: "Amble이 선택한 앱 창을 컴퓨터에서 가져와 여기에 표시합니다. 호스트가 제어를 허용하면 키보드, 포인터, 스크롤 입력도 보낼 수 있습니다. 스트리밍 중에는 호스트에 캡처 표시가 나타납니다.",
      action: "보기 시작",
      live: "라이브",
      sharingActive: "화면 공유 중입니다",
    },
    phone: {
      textQueued: "텍스트를 보냈습니다. 원격에 표시된 것을 확인할 때까지 초안은 유지됩니다.",
      textInvalid:
        "초안을 줄여 주세요. 줄바꿈은 사용할 수 있지만 탭과 제어 문자는 지원하지 않습니다.",
      textUnconfirmed:
        "텍스트를 확인하지 못했습니다. 초안은 유지됩니다. 다시 보내기 전에 연결을 확인하세요.",
      textFinishEditing: "원격으로 입력하기 전에 초안 편집을 마치세요.",
      textEditTimeout:
        "편집이 끝나지 않았습니다. 초안은 유지됩니다. 키보드를 닫고 다시 시도하세요.",
      textUnsupported: "이 호스트는 확정된 텍스트를 지원하지 않습니다.",
      videoRecovering: "멈춘 비디오를 새로 고치는 중…",
      videoExhausted: "비디오가 계속 멈춰 있습니다. 다시 연결한 뒤 시도하세요.",
      videoStalled: "비디오가 멈췄습니다. 재생 새로 고침을 기다리는 중입니다.",
      reportCopied: "연결 보고서를 이 기기에 복사했습니다.",
      reportDenied: "클립보드 권한이 거부되었거나 이 기기에서 사용할 수 없습니다.",
      videoLoadFailed: "데스크톱 비디오를 불러오지 못했습니다. 다시 연결한 뒤 시도하세요.",
      tooManySignals: "데스크톱 신호가 너무 많습니다. 다시 연결한 뒤 시도하세요.",
      tooManyCandidates: "데스크톱 후보가 너무 많습니다. 다시 연결한 뒤 시도하세요.",
      connectionEnded: "데스크톱 연결이 종료되었습니다. 다시 연결한 뒤 시도하세요.",
      videoUnavailable: "데스크톱 비디오를 사용할 수 없습니다. 다시 연결한 뒤 시도하세요.",
      noAccess: "이 기기에는 컴퓨터의 전체 데스크톱에 대한 접근 권한이 없습니다.",
      captureReconnecting:
        "이 컴퓨터에서 Amble 데스크톱 캡처를 다시 연결하는 중입니다. 잠시 후 다시 연결하세요.",
      noScreens:
        "이 컴퓨터에서 사용할 수 있는 데스크톱 화면이 없습니다. 디스플레이를 확인한 뒤 다시 연결하세요.",
      osUnsupported: "이 컴퓨터의 운영 체제는 원격 데스크톱을 제공할 수 없습니다.",
      openAmbleOnComputer:
        "내장 데스크톱 캡처를 복원하려면 이 컴퓨터에서 Amble을 연 다음 다시 연결하세요.",
      needsBuiltInCapture:
        "이 휴대폰에는 Amble의 내장 데스크톱 캡처가 필요합니다. 이 컴퓨터에서 Amble을 열고 다시 연결하세요.",
      screenGone: "선택한 화면을 더 이상 사용할 수 없습니다. 다른 화면을 선택하세요.",
      accessUnavailable:
        "데스크톱에 접근할 수 없습니다. 이 기기의 접근 권한을 확인한 뒤 다시 연결하세요.",
      busyLater: "다른 연결이 이 데스크톱을 사용 중입니다. 연결이 끊어진 뒤 다시 시도하세요.",
      relayNeedsPremium:
        "릴레이를 통한 데스크톱 접근에는 Amble Premium 이상과 이 컴퓨터의 허용이 필요합니다.",
      relayUnavailable:
        "릴레이를 통한 데스크톱 접근을 사용할 수 없습니다. 이 컴퓨터의 권한, 로그인, 남은 사용량을 확인하세요.",
      sessionEnded: "데스크톱 세션이 종료되었습니다. 다시 연결한 뒤 시도하세요.",
      sessionUnsupported: "이 휴대폰은 이 데스크톱 세션을 지원하지 않습니다.",
      couldNotStart: "데스크톱 연결을 시작하지 못했습니다. 다시 연결한 뒤 시도하세요.",
      stopTitle: "데스크톱 보기를 중지할까요?",
      stopMessage: "현재 화면 공유 세션이 종료됩니다.",
      stopConfirm: "데스크톱 중지",
      stopCancel: "계속 보기",
      headerRemoteDesktop: "원격 데스크톱",
      headerLabel: "원격 데스크톱, {{computer}}",
      headerAgent: "에이전트",
      stop: "중지",
      stopDesktop: "데스크톱 중지",
      fullScreen: "전체 화면",
      viewQuestion: "{{computer}}의 데스크톱을 볼까요?",
      viewExplain:
        "원격 컴퓨터가 선택한 화면을 공유하며, 지원되고 허용된 경우 시스템 오디오도 공유합니다. 마이크는 공유되지 않습니다. 컴퓨터가 제어를 허용하면 터치와 키보드 입력으로 컴퓨터를 제어합니다. 입력 전송을 멈추려면 보기 전용을 선택하세요.",
      loadingSaved: "저장된 비디오 설정을 불러오는 중…",
      connectFirst: "이 컴퓨터에 연결한 뒤 다시 연결하세요.",
      connectingDesktop: "데스크톱에 연결하는 중…",
      reconnectingLive: "다시 연결하는 중…",
      textPlaceholder: "원격 컴퓨터로 보낼 텍스트",
      type: "입력",
      clearDraft: "초안 지우기",
      scrollUp: "위로 스크롤",
      scrollDown: "아래로 스크롤",
    },
  },
  "pt-BR": {
    wake: {
      hint: "Este computador está offline ou em repouso.",
      action: "Despertar este computador",
      waking: "Enviando solicitação para despertar…",
      waiting: "Aguardando a conexão…",
      connected: "Conectado.",
      timedOut: "Não foi possível conectar. Verifique a configuração de despertar e tente de novo.",
      denied: {
        ACCOUNT_AUTH_REQUIRED: "Entre no Amble neste dispositivo para despertar o computador.",
        WAKE_PERMISSION_DENIED: "O despertar não está configurado para este computador.",
        WAKE_UNAVAILABLE: "O despertar não está disponível neste dispositivo.",
        WAKE_SEND_FAILED:
          "Não foi possível enviar a solicitação para despertar. Verifique sua rede e tente de novo.",
      },
    },
    offer: {
      resume: "Retomar",
      resumeHint:
        "Continue de onde parou. O consentimento e o controle são pedidos como de costume.",
      open: "Abrir",
      linkHint: "Aberto por um link. Nada começa até você tocar.",
    },
    autoOpen: {
      desktopUnavailable:
        "A área de trabalho salva não está disponível neste computador. Escolha outro destino em App.",
      screenGone: "A tela salva da área de trabalho não está mais disponível. Escolha outra tela.",
      gatewayUnavailable:
        "O gateway da área de trabalho salva não está disponível. Escolha outra origem de área de trabalho.",
      appUnavailable:
        "O app do Quick Access salvo não está disponível ou não é mais compartilhado. Escolha outro destino em App.",
      appCheckFailed:
        "Não foi possível verificar o app do Quick Access salvo. Reconecte e tente de novo.",
    },
    session: {
      endedTitle: "Sessão da área de trabalho encerrada",
      endedBody: "Reconecte para tentar de novo. Código de diagnóstico: {{code}}",
      thisDesktop: "esta área de trabalho",
    },
    viewer: {
      connecting: "Conectando…",
      loadingPreferences: "Carregando preferências de vídeo…",
      reconnecting: "Reconectando ao computador…",
      unavailableTitle: "Área de trabalho indisponível",
      connectingTitle: "Conectando ao seu computador",
      titleDesktop: "Área de trabalho",
      titleVirtual: "Tela virtual",
      statusLive: "Ao vivo · {{mode}}",
      statusNotConnected: "Não conectado",
      modeControl: "Controle",
      modeViewOnly: "Somente visualização",
      takeControl: "Assumir o controle",
      viewOnlyByOwner: "O proprietário permitiu apenas visualização nesta conexão.",
      details: "O teclado e o mouse ficam no computador remoto enquanto a prévia estiver em foco.",
      screensLabel: "Telas do computador",
      viewScreen: "Ver tela {{screen}}",
      zoomIn: "Aumentar zoom",
      zoomOut: "Diminuir zoom",
      returnToAgent: "Voltar ao agente",
      lockScreen: "Tela de bloqueio do computador",
      lockScreenReturn: "Mostrar a tela",
      fullscreenHint:
        "Pressione Esc ou deslize para dentro a partir de qualquer borda para sair da tela cheia",
      shortcutUnsupported: "Este navegador não permite capturar atalhos do sistema.",
      shortcutDenied:
        "A captura de atalhos do sistema foi negada. Verifique as permissões do navegador e desative e ative a opção de captura para tentar de novo.",
      reportCopied: "Relatório de conexão copiado.",
      reportDenied:
        "Permissão da área de transferência negada. O relatório de conexão não foi copiado.",
      audioBlocked:
        "A reprodução de áudio foi bloqueada neste dispositivo. Escolha Reproduzir áudio do host para tentar de novo.",
    },
    errors: {
      hostLocked:
        "A tela deste computador está bloqueada. Desbloqueie no computador. A visualização reconecta sozinha.",
      busy: "Outra conexão está usando esta área de trabalho. Tente de novo quando ela se desconectar.",
      accessEnded:
        "O acesso à área de trabalho foi encerrado. Verifique sua conexão e seu acesso e reconecte.",
      streamEnded:
        "A transmissão da área de trabalho terminou. Verifique o Amble no computador. Fora da mesma rede, verifique o relay de mídia ou a configuração de TURN e reconecte.",
      connectionEnded:
        "A conexão foi encerrada. Verifique se este computador está online e se o compartilhamento da área de trabalho está ativado.",
    },
    stats: {
      unavailable: "Dados de desempenho indisponíveis",
      frames: "{{decoded}} quadros",
      framesShown: "{{decoded}}/{{displayed}} quadros",
      fps: "{{value}} fps de decodificação",
      kbps: "{{value}} kbps",
      loss: "{{value}}% de perda",
      jitter: "{{value}} ms de jitter",
      buffer: "{{value}} ms no buffer",
      roundTrip: "{{value}} ms de ida e volta",
      decode: "{{value}} ms de decodificação",
      relay: "Caminho por relay",
      direct: "Caminho direto",
      decoder: "Decodificando com {{value}}",
    },
    warnings: {
      packetLoss: "A perda de pacotes está afetando esta transmissão.",
      highJitter: "O jitter da rede está afetando esta transmissão.",
      highLatency: "Esta conexão tem um tempo de ida e volta alto. A entrada pode parecer lenta.",
      slowDecode: "Este dispositivo está decodificando esta transmissão lentamente.",
    },
    consent: {
      title: "Compartilhar a tela deste app?",
      body: "O Amble mostra aqui a janela do app selecionado do seu computador e pode enviar entrada de teclado, ponteiro e rolagem quando o host concede o controle. O host mostra um indicador de captura enquanto a transmissão estiver ativa.",
      action: "Começar a ver",
      live: "Ao vivo",
      sharingActive: "O compartilhamento de tela está ativo",
    },
    phone: {
      textQueued:
        "Texto enviado. O rascunho é mantido até você confirmar que ele apareceu no computador remoto.",
      textInvalid:
        "Encurte o rascunho. Quebras de linha são permitidas; tabulações e caracteres de controle não são aceitos.",
      textUnconfirmed:
        "Não foi possível confirmar o texto. Seu rascunho foi mantido; verifique a conexão antes de enviar de novo.",
      textFinishEditing: "Termine de editar o rascunho antes de digitá-lo no computador remoto.",
      textEditTimeout:
        "A edição não terminou. Seu rascunho foi mantido; feche o teclado e tente de novo.",
      textUnsupported: "Este host não aceita texto confirmado.",
      videoRecovering: "Atualizando o vídeo travado…",
      videoExhausted: "O vídeo continua travado. Reconecte para tentar de novo.",
      videoStalled: "O vídeo travou; aguardando para atualizar a reprodução.",
      reportCopied: "Relatório de conexão copiado para este dispositivo.",
      reportDenied: "Permissão da área de transferência negada ou indisponível neste dispositivo.",
      videoLoadFailed:
        "Não foi possível carregar o vídeo da área de trabalho. Reconecte para tentar de novo.",
      tooManySignals: "Sinais demais da área de trabalho. Reconecte para tentar de novo.",
      tooManyCandidates: "Candidatos demais da área de trabalho. Reconecte para tentar de novo.",
      connectionEnded:
        "A conexão com a área de trabalho foi encerrada. Reconecte para tentar de novo.",
      videoUnavailable:
        "O vídeo da área de trabalho está indisponível. Reconecte para tentar de novo.",
      noAccess: "Este dispositivo não tem acesso a toda a área de trabalho do computador.",
      captureReconnecting:
        "A captura da área de trabalho do Amble está reconectando neste computador. Reconecte em instantes.",
      noScreens:
        "Nenhuma tela da área de trabalho está disponível neste computador. Verifique o monitor e reconecte.",
      osUnsupported:
        "O sistema operacional deste computador não pode oferecer a área de trabalho remota.",
      openAmbleOnComputer:
        "Abra o Amble neste computador para restaurar a captura integrada da área de trabalho e reconecte.",
      needsBuiltInCapture:
        "Este celular precisa da captura integrada da área de trabalho do Amble. Abra o Amble neste computador e reconecte.",
      screenGone: "A tela selecionada não está mais disponível. Escolha outra tela.",
      accessUnavailable:
        "O acesso à área de trabalho está indisponível. Verifique o acesso deste dispositivo e reconecte.",
      busyLater:
        "Outra conexão está usando esta área de trabalho. Tente de novo depois que ela se desconectar.",
      relayNeedsPremium:
        "O acesso à área de trabalho pelo relay exige o Amble Premium ou superior e permissão neste computador.",
      relayUnavailable:
        "O acesso à área de trabalho pelo relay está indisponível. Verifique as permissões deste computador, o login e a cota restante.",
      sessionEnded: "A sessão da área de trabalho terminou. Reconecte para tentar de novo.",
      sessionUnsupported: "Esta sessão da área de trabalho não é aceita neste celular.",
      couldNotStart:
        "Não foi possível iniciar a conexão com a área de trabalho. Reconecte para tentar de novo.",
      stopTitle: "Parar de ver a área de trabalho?",
      stopMessage: "Isso encerra a sessão atual de compartilhamento de tela.",
      stopConfirm: "Parar área de trabalho",
      stopCancel: "Continuar vendo",
      headerRemoteDesktop: "Área de trabalho remota",
      headerLabel: "Área de trabalho remota, {{computer}}",
      headerAgent: "Agente",
      stop: "Parar",
      stopDesktop: "Parar área de trabalho",
      fullScreen: "Tela cheia",
      viewQuestion: "Ver a área de trabalho de {{computer}}?",
      viewExplain:
        "O computador remoto vai compartilhar a tela selecionada e, quando houver suporte e permissão, o áudio do sistema. O microfone não é compartilhado. Seu toque e seu teclado controlam o computador quando ele permite o controle. Escolha Somente visualização para não enviar entrada.",
      loadingSaved: "Carregando preferências de vídeo salvas…",
      connectFirst: "Conecte-se a este computador e depois reconecte.",
      connectingDesktop: "Conectando à área de trabalho…",
      reconnectingLive: "Reconectando…",
      textPlaceholder: "Texto para o computador remoto",
      type: "Digitar",
      clearDraft: "Limpar rascunho",
      scrollUp: "Rolar para cima",
      scrollDown: "Rolar para baixo",
    },
  },
  ru: {
    wake: {
      hint: "Компьютер выключен или находится в спящем режиме.",
      action: "Разбудить компьютер",
      waking: "Отправка запроса на пробуждение…",
      waiting: "Ожидание подключения…",
      connected: "Подключено.",
      timedOut: "Подключиться не удалось. Проверьте настройку пробуждения и повторите попытку.",
      denied: {
        ACCOUNT_AUTH_REQUIRED: "Войдите в Amble на этом устройстве, чтобы разбудить компьютер.",
        WAKE_PERMISSION_DENIED: "Пробуждение для этого компьютера не настроено.",
        WAKE_UNAVAILABLE: "Пробуждение недоступно на этом устройстве.",
        WAKE_SEND_FAILED:
          "Не удалось отправить запрос на пробуждение. Проверьте сеть и повторите попытку.",
      },
    },
    offer: {
      resume: "Продолжить",
      resumeHint:
        "Вернитесь к тому, на чём остановились. Согласие и управление запрашиваются как обычно.",
      open: "Открыть",
      linkHint: "Открыто по ссылке. Ничего не начнётся, пока вы не нажмёте.",
    },
    autoOpen: {
      desktopUnavailable:
        "Сохранённый рабочий стол недоступен на этом компьютере. Выберите другое место назначения App.",
      screenGone: "Сохранённый экран рабочего стола больше недоступен. Выберите другой экран.",
      gatewayUnavailable:
        "Шлюз сохранённого рабочего стола недоступен. Выберите другой источник рабочего стола.",
      appUnavailable:
        "Сохранённое приложение Quick Access недоступно или больше не доступно для общего доступа. Выберите другое место назначения App.",
      appCheckFailed:
        "Не удалось проверить сохранённое приложение Quick Access. Подключитесь заново и повторите попытку.",
    },
    session: {
      endedTitle: "Сеанс рабочего стола завершён",
      endedBody: "Подключитесь заново и повторите попытку. Код диагностики: {{code}}",
      thisDesktop: "этот рабочий стол",
    },
    viewer: {
      connecting: "Подключение…",
      loadingPreferences: "Загрузка настроек видео…",
      reconnecting: "Повторное подключение к компьютеру…",
      unavailableTitle: "Рабочий стол недоступен",
      connectingTitle: "Подключение к вашему компьютеру",
      titleDesktop: "Рабочий стол",
      titleVirtual: "Виртуальный экран",
      statusLive: "В эфире · {{mode}}",
      statusNotConnected: "Нет подключения",
      modeControl: "Управление",
      modeViewOnly: "Только просмотр",
      takeControl: "Взять управление",
      viewOnlyByOwner: "Владелец разрешил для этого подключения только просмотр.",
      details: "Пока окно просмотра в фокусе, клавиатура и мышь работают на удалённом компьютере.",
      screensLabel: "Экраны компьютера",
      viewScreen: "Показать экран {{screen}}",
      zoomIn: "Увеличить",
      zoomOut: "Уменьшить",
      returnToAgent: "Вернуться к агенту",
      lockScreen: "Экран блокировки компьютера",
      lockScreenReturn: "Показать экран",
      fullscreenHint:
        "Нажмите Esc или проведите от края внутрь, чтобы выйти из полноэкранного режима",
      shortcutUnsupported: "Этот браузер не поддерживает перехват системных сочетаний клавиш.",
      shortcutDenied:
        "Перехват системных сочетаний клавиш отклонён. Проверьте разрешения браузера, затем выключите и снова включите перехват.",
      reportCopied: "Отчёт о подключении скопирован.",
      reportDenied: "Нет доступа к буферу обмена. Отчёт о подключении не скопирован.",
      audioBlocked:
        "Воспроизведение звука на этом устройстве заблокировано. Выберите «Play host audio», чтобы повторить.",
    },
    errors: {
      hostLocked:
        "Экран этого компьютера заблокирован. Разблокируйте его на компьютере. Подключение восстановится само.",
      busy: "Этот рабочий стол занят другим подключением. Повторите попытку, когда оно завершится.",
      accessEnded:
        "Доступ к рабочему столу прекращён. Проверьте подключение и доступ, затем подключитесь заново.",
      streamEnded:
        "Трансляция рабочего стола прервалась. Проверьте Amble на компьютере. Вне той же сети проверьте медиаретранслятор или настройку TURN, затем подключитесь заново.",
      connectionEnded:
        "Подключение прервано. Убедитесь, что компьютер в сети и общий доступ к рабочему столу включён.",
    },
    stats: {
      unavailable: "Данные о производительности недоступны",
      frames: "Кадров: {{decoded}}",
      framesShown: "Кадров: {{decoded}}/{{displayed}}",
      fps: "Декодирование: {{value}} fps",
      kbps: "{{value}} kbps",
      loss: "Потери: {{value}}%",
      jitter: "Джиттер: {{value}} ms",
      buffer: "В буфере: {{value}} ms",
      roundTrip: "Круговая задержка: {{value}} ms",
      decode: "Декодирование: {{value}} ms",
      relay: "Путь через ретранслятор",
      direct: "Прямой путь",
      decoder: "Декодер: {{value}}",
    },
    warnings: {
      packetLoss: "Потеря пакетов влияет на эту трансляцию.",
      highJitter: "Сетевой джиттер влияет на эту трансляцию.",
      highLatency: "Высокая круговая задержка подключения. Ввод может запаздывать.",
      slowDecode: "Это устройство медленно декодирует трансляцию.",
    },
    consent: {
      title: "Показать экран этого приложения?",
      body: "Amble показывает здесь окно выбранного приложения с вашего компьютера и может передавать ввод с клавиатуры, указателя и прокрутки, если хост разрешает управление. Пока идёт трансляция, хост показывает индикатор захвата.",
      action: "Начать просмотр",
      live: "В эфире",
      sharingActive: "Демонстрация экрана включена",
    },
    phone: {
      textQueued:
        "Текст отправлен. Черновик сохранён, пока вы не убедитесь, что он появился на компьютере.",
      textInvalid:
        "Сократите черновик. Переносы строк допустимы, табуляция и управляющие символы не поддерживаются.",
      textUnconfirmed:
        "Не удалось подтвердить текст. Черновик сохранён. Проверьте подключение, прежде чем отправлять снова.",
      textFinishEditing:
        "Завершите редактирование черновика, прежде чем вводить его на компьютере.",
      textEditTimeout:
        "Редактирование не завершено. Черновик сохранён. Закройте клавиатуру и повторите попытку.",
      textUnsupported: "Этот хост не поддерживает передачу готового текста.",
      videoRecovering: "Обновление зависшего видео…",
      videoExhausted: "Видео по-прежнему зависло. Подключитесь заново и повторите попытку.",
      videoStalled: "Видео зависло. Ожидание обновления воспроизведения.",
      reportCopied: "Отчёт о подключении скопирован на это устройство.",
      reportDenied: "Нет доступа к буферу обмена или он недоступен на этом устройстве.",
      videoLoadFailed:
        "Не удалось загрузить видео рабочего стола. Подключитесь заново и повторите попытку.",
      tooManySignals:
        "Слишком много сигналов рабочего стола. Подключитесь заново и повторите попытку.",
      tooManyCandidates:
        "Слишком много кандидатов рабочего стола. Подключитесь заново и повторите попытку.",
      connectionEnded:
        "Подключение к рабочему столу прервано. Подключитесь заново и повторите попытку.",
      videoUnavailable: "Видео рабочего стола недоступно. Подключитесь заново и повторите попытку.",
      noAccess: "У этого устройства нет доступа ко всему рабочему столу компьютера.",
      captureReconnecting:
        "Захват рабочего стола Amble на компьютере подключается заново. Подключитесь через минуту.",
      noScreens:
        "На этом компьютере нет доступных экранов. Проверьте дисплей и подключитесь заново.",
      osUnsupported:
        "Операционная система этого компьютера не поддерживает удалённый рабочий стол.",
      openAmbleOnComputer:
        "Откройте Amble на этом компьютере, чтобы восстановить встроенный захват рабочего стола, затем подключитесь заново.",
      needsBuiltInCapture:
        "Этому телефону нужен встроенный захват рабочего стола Amble. Откройте Amble на этом компьютере и подключитесь заново.",
      screenGone: "Выбранный экран больше недоступен. Выберите другой экран.",
      accessUnavailable:
        "Доступ к рабочему столу недоступен. Проверьте доступ этого устройства и подключитесь заново.",
      busyLater:
        "Этот рабочий стол занят другим подключением. Повторите попытку, когда оно завершится.",
      relayNeedsPremium:
        "Для доступа к рабочему столу через ретранслятор нужен Amble Premium или выше и разрешение на этом компьютере.",
      relayUnavailable:
        "Доступ к рабочему столу через ретранслятор недоступен. Проверьте разрешения этого компьютера, вход в аккаунт и остаток лимита.",
      sessionEnded: "Сеанс рабочего стола завершён. Подключитесь заново и повторите попытку.",
      sessionUnsupported: "Этот сеанс рабочего стола не поддерживается на этом телефоне.",
      couldNotStart:
        "Не удалось запустить подключение к рабочему столу. Подключитесь заново и повторите попытку.",
      stopTitle: "Остановить просмотр рабочего стола?",
      stopMessage: "Текущий сеанс демонстрации экрана будет завершён.",
      stopConfirm: "Остановить",
      stopCancel: "Продолжить просмотр",
      headerRemoteDesktop: "Удалённый рабочий стол",
      headerLabel: "Удалённый рабочий стол, {{computer}}",
      headerAgent: "Агент",
      stop: "Стоп",
      stopDesktop: "Остановить",
      fullScreen: "Во весь экран",
      viewQuestion: "Показать рабочий стол на {{computer}}?",
      viewExplain:
        "Удалённый компьютер будет передавать выбранный экран и, если это поддерживается и разрешено, системный звук. Микрофон не передаётся. Ваши касания и ввод с клавиатуры управляют компьютером, если он разрешает управление. Выберите «Только просмотр», чтобы не отправлять ввод.",
      loadingSaved: "Загрузка сохранённых настроек видео…",
      connectFirst: "Подключитесь к этому компьютеру, затем подключитесь заново.",
      connectingDesktop: "Подключение к рабочему столу…",
      reconnectingLive: "Повторное подключение…",
      textPlaceholder: "Текст для удалённого компьютера",
      type: "Ввести",
      clearDraft: "Очистить черновик",
      scrollUp: "Прокрутить вверх",
      scrollDown: "Прокрутить вниз",
    },
  },
  uk: {
    wake: {
      hint: "Комп’ютер вимкнено або він у режимі сну.",
      action: "Розбудити комп’ютер",
      waking: "Надсилання запиту на пробудження…",
      waiting: "Очікування підключення…",
      connected: "Підключено.",
      timedOut: "Підключитися не вдалося. Перевірте налаштування пробудження й повторіть спробу.",
      denied: {
        ACCOUNT_AUTH_REQUIRED: "Увійдіть в Amble на цьому пристрої, щоб розбудити комп’ютер.",
        WAKE_PERMISSION_DENIED: "Пробудження для цього комп’ютера не налаштовано.",
        WAKE_UNAVAILABLE: "Пробудження недоступне на цьому пристрої.",
        WAKE_SEND_FAILED:
          "Не вдалося надіслати запит на пробудження. Перевірте мережу й повторіть спробу.",
      },
    },
    offer: {
      resume: "Продовжити",
      resumeHint: "Поверніться до місця, де зупинилися. Згоду й керування запитують як зазвичай.",
      open: "Відкрити",
      linkHint: "Відкрито за посиланням. Нічого не почнеться, доки ви не натиснете.",
    },
    autoOpen: {
      desktopUnavailable:
        "Збережений робочий стіл недоступний на цьому комп’ютері. Виберіть інше призначення App.",
      screenGone: "Збережений екран робочого стола більше недоступний. Виберіть інший екран.",
      gatewayUnavailable:
        "Шлюз збереженого робочого стола недоступний. Виберіть інше джерело робочого стола.",
      appUnavailable:
        "Збережений застосунок Quick Access недоступний або більше не надається у спільний доступ. Виберіть інше призначення App.",
      appCheckFailed:
        "Не вдалося перевірити збережений застосунок Quick Access. Підключіться знову й повторіть спробу.",
    },
    session: {
      endedTitle: "Сеанс робочого стола завершено",
      endedBody: "Підключіться знову й повторіть спробу. Діагностичний код: {{code}}",
      thisDesktop: "цей робочий стіл",
    },
    viewer: {
      connecting: "Підключення…",
      loadingPreferences: "Завантаження налаштувань відео…",
      reconnecting: "Повторне підключення до комп’ютера…",
      unavailableTitle: "Робочий стіл недоступний",
      connectingTitle: "Підключення до вашого комп’ютера",
      titleDesktop: "Робочий стіл",
      titleVirtual: "Віртуальний екран",
      statusLive: "Наживо · {{mode}}",
      statusNotConnected: "Не підключено",
      modeControl: "Керування",
      modeViewOnly: "Лише перегляд",
      takeControl: "Перейняти керування",
      viewOnlyByOwner: "Власник дозволив для цього підключення лише перегляд.",
      details:
        "Поки вікно перегляду в фокусі, клавіатура й миша працюють на віддаленому комп’ютері.",
      screensLabel: "Екрани комп’ютера",
      viewScreen: "Показати екран {{screen}}",
      zoomIn: "Збільшити",
      zoomOut: "Зменшити",
      returnToAgent: "Повернутися до агента",
      lockScreen: "Екран блокування комп’ютера",
      lockScreenReturn: "Показати екран",
      fullscreenHint:
        "Натисніть Esc або проведіть від краю досередини, щоб вийти з повноекранного режиму",
      shortcutUnsupported: "Цей браузер не підтримує перехоплення системних комбінацій клавіш.",
      shortcutDenied:
        "Перехоплення системних комбінацій клавіш відхилено. Перевірте дозволи браузера, потім вимкніть і знову ввімкніть перехоплення.",
      reportCopied: "Звіт про підключення скопійовано.",
      reportDenied: "Немає доступу до буфера обміну. Звіт про підключення не скопійовано.",
      audioBlocked:
        "Відтворення звуку на цьому пристрої заблоковано. Виберіть «Play host audio», щоб повторити.",
    },
    errors: {
      hostLocked:
        "Екран цього комп’ютера заблоковано. Розблокуйте його на комп’ютері. Підключення відновиться саме.",
      busy: "Цей робочий стіл зайнятий іншим підключенням. Повторіть спробу, коли воно завершиться.",
      accessEnded:
        "Доступ до робочого стола припинено. Перевірте підключення й доступ, потім підключіться знову.",
      streamEnded:
        "Трансляцію робочого стола завершено. Перевірте Amble на комп’ютері. Поза тією самою мережею перевірте медіаретранслятор або налаштування TURN, потім підключіться знову.",
      connectionEnded:
        "З’єднання перервано. Переконайтеся, що комп’ютер в мережі, а спільний доступ до робочого стола ввімкнено.",
    },
    stats: {
      unavailable: "Дані про продуктивність недоступні",
      frames: "Кадрів: {{decoded}}",
      framesShown: "Кадрів: {{decoded}}/{{displayed}}",
      fps: "Декодування: {{value}} fps",
      kbps: "{{value}} kbps",
      loss: "Втрати: {{value}}%",
      jitter: "Джитер: {{value}} ms",
      buffer: "У буфері: {{value}} ms",
      roundTrip: "Кругова затримка: {{value}} ms",
      decode: "Декодування: {{value}} ms",
      relay: "Шлях через ретранслятор",
      direct: "Прямий шлях",
      decoder: "Декодер: {{value}}",
    },
    warnings: {
      packetLoss: "Втрата пакетів впливає на цю трансляцію.",
      highJitter: "Мережевий джитер впливає на цю трансляцію.",
      highLatency: "Підключення має велику кругову затримку. Введення може запізнюватися.",
      slowDecode: "Цей пристрій повільно декодує трансляцію.",
    },
    consent: {
      title: "Показати екран цього застосунку?",
      body: "Amble показує тут вікно вибраного застосунку з вашого комп’ютера й може передавати введення з клавіатури, вказівника та прокручування, якщо хост дозволяє керування. Поки триває трансляція, хост показує індикатор захоплення.",
      action: "Почати перегляд",
      live: "Наживо",
      sharingActive: "Демонстрацію екрана ввімкнено",
    },
    phone: {
      textQueued:
        "Текст надіслано. Чернетку збережено, доки ви не переконаєтеся, що він з’явився на комп’ютері.",
      textInvalid:
        "Скоротіть чернетку. Розриви рядків дозволено, табуляція та керівні символи не підтримуються.",
      textUnconfirmed:
        "Не вдалося підтвердити текст. Чернетку збережено. Перевірте підключення, перш ніж надсилати знову.",
      textFinishEditing: "Завершіть редагування чернетки, перш ніж вводити її на комп’ютері.",
      textEditTimeout:
        "Редагування не завершено. Чернетку збережено. Закрийте клавіатуру й повторіть спробу.",
      textUnsupported: "Цей хост не підтримує передавання готового тексту.",
      videoRecovering: "Оновлення завислого відео…",
      videoExhausted: "Відео досі зависло. Підключіться знову й повторіть спробу.",
      videoStalled: "Відео зависло. Очікування оновлення відтворення.",
      reportCopied: "Звіт про підключення скопійовано на цей пристрій.",
      reportDenied: "Немає доступу до буфера обміну або він недоступний на цьому пристрої.",
      videoLoadFailed:
        "Не вдалося завантажити відео робочого стола. Підключіться знову й повторіть спробу.",
      tooManySignals: "Забагато сигналів робочого стола. Підключіться знову й повторіть спробу.",
      tooManyCandidates:
        "Забагато кандидатів робочого стола. Підключіться знову й повторіть спробу.",
      connectionEnded:
        "З’єднання з робочим столом перервано. Підключіться знову й повторіть спробу.",
      videoUnavailable: "Відео робочого стола недоступне. Підключіться знову й повторіть спробу.",
      noAccess: "Цей пристрій не має доступу до всього робочого стола комп’ютера.",
      captureReconnecting:
        "Захоплення робочого стола Amble на комп’ютері підключається знову. Підключіться за хвилину.",
      noScreens:
        "На цьому комп’ютері немає доступних екранів. Перевірте дисплей і підключіться знову.",
      osUnsupported: "Операційна система цього комп’ютера не підтримує віддалений робочий стіл.",
      openAmbleOnComputer:
        "Відкрийте Amble на цьому комп’ютері, щоб відновити вбудоване захоплення робочого стола, потім підключіться знову.",
      needsBuiltInCapture:
        "Цьому телефону потрібне вбудоване захоплення робочого стола Amble. Відкрийте Amble на цьому комп’ютері й підключіться знову.",
      screenGone: "Вибраний екран більше недоступний. Виберіть інший екран.",
      accessUnavailable:
        "Доступ до робочого стола недоступний. Перевірте доступ цього пристрою й підключіться знову.",
      busyLater:
        "Цей робочий стіл зайнятий іншим підключенням. Повторіть спробу, коли воно завершиться.",
      relayNeedsPremium:
        "Для доступу до робочого стола через ретранслятор потрібен Amble Premium або вище та дозвіл на цьому комп’ютері.",
      relayUnavailable:
        "Доступ до робочого стола через ретранслятор недоступний. Перевірте дозволи цього комп’ютера, вхід в обліковий запис і залишок ліміту.",
      sessionEnded: "Сеанс робочого стола завершено. Підключіться знову й повторіть спробу.",
      sessionUnsupported: "Цей сеанс робочого стола не підтримується на цьому телефоні.",
      couldNotStart:
        "Не вдалося запустити підключення до робочого стола. Підключіться знову й повторіть спробу.",
      stopTitle: "Зупинити перегляд робочого стола?",
      stopMessage: "Поточний сеанс демонстрації екрана буде завершено.",
      stopConfirm: "Зупинити",
      stopCancel: "Продовжити перегляд",
      headerRemoteDesktop: "Віддалений робочий стіл",
      headerLabel: "Віддалений робочий стіл, {{computer}}",
      headerAgent: "Агент",
      stop: "Стоп",
      stopDesktop: "Зупинити",
      fullScreen: "На весь екран",
      viewQuestion: "Показати робочий стіл на {{computer}}?",
      viewExplain:
        "Віддалений комп’ютер передаватиме вибраний екран і, якщо це підтримується й дозволено, системний звук. Мікрофон не передається. Ваші дотики та введення з клавіатури керують комп’ютером, якщо він дозволяє керування. Виберіть «Лише перегляд», щоб не надсилати введення.",
      loadingSaved: "Завантаження збережених налаштувань відео…",
      connectFirst: "Підключіться до цього комп’ютера, потім підключіться знову.",
      connectingDesktop: "Підключення до робочого стола…",
      reconnectingLive: "Повторне підключення…",
      textPlaceholder: "Текст для віддаленого комп’ютера",
      type: "Ввести",
      clearDraft: "Очистити чернетку",
      scrollUp: "Прокрутити вгору",
      scrollDown: "Прокрутити вниз",
    },
  },
  "zh-CN": {
    wake: {
      hint: "这台电脑已离线或处于睡眠状态。",
      action: "唤醒这台电脑",
      waking: "正在发送唤醒请求…",
      waiting: "正在等待连接…",
      connected: "已连接。",
      timedOut: "未能连接。请检查唤醒设置，然后重试。",
      denied: {
        ACCOUNT_AUTH_REQUIRED: "请在此设备上登录 Amble，以唤醒电脑。",
        WAKE_PERMISSION_DENIED: "这台电脑尚未设置唤醒。",
        WAKE_UNAVAILABLE: "此设备不支持唤醒。",
        WAKE_SEND_FAILED: "无法发送唤醒请求。请检查网络后重试。",
      },
    },
    offer: {
      resume: "继续",
      resumeHint: "从上次中断的地方继续。仍会照常请求同意和控制权限。",
      open: "打开",
      linkHint: "通过链接打开。点按之前不会开始任何操作。",
    },
    autoOpen: {
      desktopUnavailable: "此电脑上无法使用已保存的桌面。请选择其他应用目标。",
      screenGone: "已保存的桌面屏幕已不可用。请选择其他屏幕。",
      gatewayUnavailable: "已保存的桌面网关不可用。请选择其他桌面来源。",
      appUnavailable: "已保存的 Quick Access 应用不可用，或已不再共享。请选择其他应用目标。",
      appCheckFailed: "无法检查已保存的 Quick Access 应用。请重新连接后再试。",
    },
    session: {
      endedTitle: "桌面会话已结束",
      endedBody: "请重新连接后再试。诊断代码：{{code}}",
      thisDesktop: "此桌面",
    },
    viewer: {
      connecting: "正在连接…",
      loadingPreferences: "正在加载视频偏好设置…",
      reconnecting: "正在重新连接电脑…",
      unavailableTitle: "桌面不可用",
      connectingTitle: "正在连接你的电脑",
      titleDesktop: "桌面",
      titleVirtual: "虚拟屏幕",
      statusLive: "实时 · {{mode}}",
      statusNotConnected: "未连接",
      modeControl: "控制",
      modeViewOnly: "仅查看",
      takeControl: "接管控制",
      viewOnlyByOwner: "所有者仅允许此连接查看。",
      details: "预览获得焦点时，键盘和鼠标作用于远程电脑。",
      screensLabel: "电脑屏幕",
      viewScreen: "查看屏幕 {{screen}}",
      zoomIn: "放大",
      zoomOut: "缩小",
      returnToAgent: "返回智能体",
      lockScreen: "电脑锁屏界面",
      lockScreenReturn: "显示屏幕",
      fullscreenHint: "按 Esc 或从任一边缘向内滑动即可退出全屏",
      shortcutUnsupported: "此浏览器不支持捕获系统快捷键。",
      shortcutDenied: "系统快捷键捕获被拒绝。请检查浏览器权限，然后关闭并重新开启捕获选项再试。",
      reportCopied: "连接报告已复制。",
      reportDenied: "剪贴板权限被拒绝，连接报告未复制。",
      audioBlocked: "此设备已阻止音频播放。请选择“播放主机音频”重试。",
    },
    errors: {
      hostLocked: "此电脑的屏幕已锁定。请在电脑上解锁，画面会自动重新连接。",
      busy: "另一个连接正在使用此桌面。请在对方断开后重试。",
      accessEnded: "桌面访问已结束。请检查连接和访问权限，然后重新连接。",
      streamEnded:
        "桌面串流已结束。请检查电脑上的 Amble。不在同一网络时，请检查其媒体中继或 TURN 设置，然后重新连接。",
      connectionEnded: "连接已结束。请确认这台电脑在线，并已开启桌面共享。",
    },
    stats: {
      unavailable: "性能数据不可用",
      frames: "{{decoded}} 帧",
      framesShown: "{{decoded}}/{{displayed}} 帧",
      fps: "解码 {{value}} fps",
      kbps: "{{value}} kbps",
      loss: "丢包 {{value}}%",
      jitter: "抖动 {{value}} ms",
      buffer: "缓冲 {{value}} ms",
      roundTrip: "往返 {{value}} ms",
      decode: "解码 {{value}} ms",
      relay: "中继路径",
      direct: "直连路径",
      decoder: "解码器：{{value}}",
    },
    warnings: {
      packetLoss: "丢包正在影响此串流。",
      highJitter: "网络抖动正在影响此串流。",
      highLatency: "此连接的往返时间较长，输入可能有延迟。",
      slowDecode: "此设备解码此串流较慢。",
    },
    consent: {
      title: "共享此应用的屏幕？",
      body: "Amble 会在此显示你电脑上所选应用的窗口，并在主机授予控制权限时发送键盘、指针和滚动输入。串流期间，主机会显示捕获指示。",
      action: "开始查看",
      live: "实时",
      sharingActive: "屏幕共享已开启",
    },
    phone: {
      textQueued: "文本已发送。在你确认它已出现在远程电脑上之前，草稿会保留。",
      textInvalid: "请缩短草稿。允许换行，不支持制表符和控制字符。",
      textUnconfirmed: "无法确认文本。草稿已保留；再次发送前请检查连接。",
      textFinishEditing: "请先完成草稿编辑，再输入到远程电脑。",
      textEditTimeout: "编辑未完成。草稿已保留；请关闭键盘后重试。",
      textUnsupported: "此主机不支持提交文本。",
      videoRecovering: "正在刷新卡住的视频…",
      videoExhausted: "视频仍然卡住。请重新连接后再试。",
      videoStalled: "视频已卡住，正在等待刷新播放。",
      reportCopied: "连接报告已复制到此设备。",
      reportDenied: "剪贴板权限被拒绝，或此设备无法使用剪贴板。",
      videoLoadFailed: "无法加载桌面视频。请重新连接后再试。",
      tooManySignals: "桌面信号过多。请重新连接后再试。",
      tooManyCandidates: "桌面候选项过多。请重新连接后再试。",
      connectionEnded: "桌面连接已结束。请重新连接后再试。",
      videoUnavailable: "桌面视频不可用。请重新连接后再试。",
      noAccess: "此设备无权访问这台电脑的整个桌面。",
      captureReconnecting: "这台电脑上的 Amble 桌面捕获正在重新连接。请稍后重新连接。",
      noScreens: "这台电脑没有可用的桌面屏幕。请检查显示器后重新连接。",
      osUnsupported: "这台电脑的操作系统无法提供远程桌面。",
      openAmbleOnComputer: "请在这台电脑上打开 Amble 以恢复内置桌面捕获，然后重新连接。",
      needsBuiltInCapture: "此手机需要 Amble 的内置桌面捕获。请在这台电脑上打开 Amble 并重新连接。",
      screenGone: "所选屏幕已不可用。请选择其他屏幕。",
      accessUnavailable: "桌面访问不可用。请检查此设备的访问权限并重新连接。",
      busyLater: "另一个连接正在使用此桌面。请在对方断开后重试。",
      relayNeedsPremium:
        "通过中继访问桌面需要 Amble Premium 或更高版本，并需在这台电脑上获得许可。",
      relayUnavailable: "无法通过中继访问桌面。请检查这台电脑的权限、登录状态和剩余额度。",
      sessionEnded: "桌面会话已结束。请重新连接后再试。",
      sessionUnsupported: "此手机不支持这个桌面会话。",
      couldNotStart: "无法启动桌面连接。请重新连接后再试。",
      stopTitle: "停止查看桌面？",
      stopMessage: "这将结束当前的屏幕共享会话。",
      stopConfirm: "停止桌面",
      stopCancel: "继续查看",
      headerRemoteDesktop: "远程桌面",
      headerLabel: "远程桌面，{{computer}}",
      headerAgent: "智能体",
      stop: "停止",
      stopDesktop: "停止桌面",
      fullScreen: "全屏",
      viewQuestion: "查看 {{computer}} 上的桌面？",
      viewExplain:
        "远程电脑将共享所选屏幕，并在支持且获准时共享系统音频。不会共享麦克风。电脑允许控制时，你的触摸和键盘输入会控制它。选择“仅查看”可停止发送输入。",
      loadingSaved: "正在加载已保存的视频偏好设置…",
      connectFirst: "请先连接这台电脑，然后重新连接。",
      connectingDesktop: "正在连接桌面…",
      reconnectingLive: "正在重新连接…",
      textPlaceholder: "发送到远程电脑的文本",
      type: "输入",
      clearDraft: "清除草稿",
      scrollUp: "向上滚动",
      scrollDown: "向下滚动",
    },
  },
} as const;
