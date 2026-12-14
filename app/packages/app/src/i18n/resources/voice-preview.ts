// Voice preview and reply read-aloud copy (the sample in the speech provider sheet, and the notice when a reply cannot be read aloud), in every supported locale.
export const voicePreviewResources = {
  en: {
    label: "Voice preview",
    hint: "Hear a short English sample in the selected voice and speed.",
    openAiHint:
      "Hear a short sample in the selected voice. It uses the OpenAI key saved on that computer.",
    play: "Play",
    stop: "Stop",
    loading: "Preparing the sample…",
    playing: "Playing the sample…",
    testMessage: {
      label: "Test message",
      change: "Change Test Message",
      title: "Change test message",
      field: "Test message",
      reset: "Reset to default",
      counter: "{{length}} / {{max}}",
      tooLong: "Keep it to {{max}} characters or fewer.",
      usesDefault: "The default message will be used.",
    },
    blocked: {
      offline: "This computer is offline. Reconnect it to hear a sample.",
      saveModel: "Save to hear voices from the model you picked.",
      saveOpenAi: "Save these OpenAI changes to hear this voice.",
      modelChecking: "Checking the voice model…",
      modelDownloading: "The voice model is still downloading.",
      modelMissing: "The voice model is not downloaded yet. Download it below.",
    },
    failed: {
      offline: "The computer went offline. Reconnect it and try again.",
      outdated: "Update Amble on that computer to hear voices.",
      localNotSetUp: "Local voice is not set up on that computer.",
      openAiNotSetUp:
        "OpenAI voice is not ready on that computer. Check that a key is saved and voice mode is on.",
      openAiFailed:
        "OpenAI could not make the sample. Check the key, address and model.",
      addon:
        "The pronunciation add-on could not speak this voice. Reinstall it on that computer.",
      playback: "This device could not play the sample.",
      host: "The computer could not make the sample. Try again.",
    },
    replyFailed: {
      message: "Couldn't read this reply aloud. {{reason}} ({{code}})",
      offline: "The computer is offline. Reconnect it and try again.",
      outdated: "Update Amble on that computer to read replies aloud.",
      localNotSetUp: "Local voice is not set up on that computer.",
      openAiNotSetUp:
        "OpenAI voice is not ready on that computer. Check that a key is saved and voice mode is on.",
      openAiFailed:
        "OpenAI could not speak this reply. Check the key, address and model.",
      addon:
        "The pronunciation add-on could not speak this voice. Reinstall it on that computer.",
      playback: "This device could not play the audio.",
      host: "The computer's voice could not speak this reply.",
    },
  },
  ar: {
    label: "معاينة الصوت",
    hint: "استمع إلى عينة قصيرة بالإنجليزية بالصوت والسرعة المحددين.",
    openAiHint:
      "استمع إلى عينة قصيرة بالصوت المحدد. تستخدم مفتاح OpenAI المحفوظ على ذلك الحاسوب.",
    play: "تشغيل",
    stop: "إيقاف",
    loading: "جارٍ تجهيز العينة…",
    playing: "جارٍ تشغيل العينة…",
    testMessage: {
      label: "رسالة الاختبار",
      change: "تغيير رسالة الاختبار",
      title: "تغيير رسالة الاختبار",
      field: "رسالة الاختبار",
      reset: "إعادة التعيين إلى الافتراضي",
      counter: "{{length}} / {{max}}",
      tooLong: "اجعلها {{max}} حرفًا أو أقل.",
      usesDefault: "ستُستخدم الرسالة الافتراضية.",
    },
    blocked: {
      offline: "هذا الحاسوب غير متصل. أعد توصيله لسماع عينة.",
      saveModel: "احفظ لسماع أصوات النموذج الذي اخترته.",
      saveOpenAi: "احفظ تغييرات OpenAI هذه لسماع هذا الصوت.",
      modelChecking: "جارٍ التحقق من نموذج الصوت…",
      modelDownloading: "لا يزال تنزيل نموذج الصوت جاريًا.",
      modelMissing: "لم يُنزَّل نموذج الصوت بعد. نزّله في الأسفل.",
    },
    failed: {
      offline: "انقطع اتصال الحاسوب. أعد توصيله وحاول مرة أخرى.",
      outdated: "حدّث Amble على ذلك الحاسوب لسماع الأصوات.",
      localNotSetUp: "الصوت المحلي غير معدّ على ذلك الحاسوب.",
      openAiNotSetUp:
        "صوت OpenAI غير جاهز على ذلك الحاسوب. تأكد من حفظ مفتاح ومن تشغيل وضع الصوت.",
      openAiFailed:
        "تعذّر على OpenAI إنشاء العينة. تحقق من المفتاح والعنوان والنموذج.",
      addon:
        "تعذّر على إضافة النطق قراءة هذا الصوت. أعد تثبيتها على ذلك الحاسوب.",
      playback: "تعذّر على هذا الجهاز تشغيل العينة.",
      host: "تعذّر على الحاسوب إنشاء العينة. حاول مرة أخرى.",
    },
    replyFailed: {
      message: "تعذّرت قراءة هذا الرد بصوت عالٍ. {{reason}} ({{code}})",
      offline: "الحاسوب غير متصل. أعد توصيله وحاول مرة أخرى.",
      outdated: "حدّث Amble على ذلك الحاسوب لقراءة الردود بصوت عالٍ.",
      localNotSetUp: "الصوت المحلي غير معدّ على ذلك الحاسوب.",
      openAiNotSetUp:
        "صوت OpenAI غير جاهز على ذلك الحاسوب. تأكد من حفظ مفتاح ومن تشغيل وضع الصوت.",
      openAiFailed:
        "تعذّر على OpenAI قراءة هذا الرد. تحقق من المفتاح والعنوان والنموذج.",
      addon:
        "تعذّر على إضافة النطق قراءة هذا الصوت. أعد تثبيتها على ذلك الحاسوب.",
      playback: "تعذّر على هذا الجهاز تشغيل الصوت.",
      host: "تعذّر على صوت الحاسوب قراءة هذا الرد.",
    },
  },
  es: {
    label: "Prueba de voz",
    hint: "Escucha una muestra corta en inglés con la voz y velocidad seleccionadas.",
    openAiHint:
      "Escucha una muestra corta con la voz seleccionada. Usa la clave de OpenAI guardada en ese equipo.",
    play: "Reproducir",
    stop: "Detener",
    loading: "Preparando la muestra…",
    playing: "Reproduciendo la muestra…",
    testMessage: {
      label: "Mensaje de prueba",
      change: "Cambiar mensaje de prueba",
      title: "Cambiar mensaje de prueba",
      field: "Mensaje de prueba",
      reset: "Restablecer valor predeterminado",
      counter: "{{length}} / {{max}}",
      tooLong: "Usa {{max}} caracteres o menos.",
      usesDefault: "Se usará el mensaje predeterminado.",
    },
    blocked: {
      offline:
        "Este equipo está sin conexión. Vuelve a conectarlo para escuchar una muestra.",
      saveModel: "Guarda para escuchar las voces del modelo elegido.",
      saveOpenAi: "Guarda estos cambios de OpenAI para escuchar esta voz.",
      modelChecking: "Comprobando el modelo de voz…",
      modelDownloading: "El modelo de voz aún se está descargando.",
      modelMissing:
        "El modelo de voz aún no está descargado. Descárgalo abajo.",
    },
    failed: {
      offline:
        "El equipo se desconectó. Vuelve a conectarlo e inténtalo de nuevo.",
      outdated: "Actualiza Amble en ese equipo para escuchar voces.",
      localNotSetUp: "La voz local no está configurada en ese equipo.",
      openAiNotSetUp:
        "La voz de OpenAI no está lista en ese equipo. Comprueba que haya una clave guardada y que el modo de voz esté activado.",
      openAiFailed:
        "OpenAI no pudo crear la muestra. Revisa la clave, la dirección y el modelo.",
      addon:
        "El complemento de pronunciación no pudo leer con esta voz. Vuelve a instalarlo en ese equipo.",
      playback: "Este dispositivo no pudo reproducir la muestra.",
      host: "El equipo no pudo crear la muestra. Inténtalo de nuevo.",
    },
    replyFailed: {
      message:
        "No se pudo leer esta respuesta en voz alta. {{reason}} ({{code}})",
      offline:
        "El equipo está sin conexión. Vuelve a conectarlo e inténtalo de nuevo.",
      outdated:
        "Actualiza Amble en ese equipo para leer respuestas en voz alta.",
      localNotSetUp: "La voz local no está configurada en ese equipo.",
      openAiNotSetUp:
        "La voz de OpenAI no está lista en ese equipo. Comprueba que haya una clave guardada y que el modo de voz esté activado.",
      openAiFailed:
        "OpenAI no pudo leer esta respuesta. Comprueba la clave, la dirección y el modelo.",
      addon:
        "El complemento de pronunciación no pudo hablar con esta voz. Reinstálalo en ese equipo.",
      playback: "Este dispositivo no pudo reproducir el audio.",
      host: "La voz del equipo no pudo leer esta respuesta.",
    },
  },
  fr: {
    label: "Aperçu de la voix",
    hint: "Écoutez un court extrait en anglais avec la voix et la vitesse choisies.",
    openAiHint:
      "Écoutez un court extrait avec la voix choisie. Il utilise la clé OpenAI enregistrée sur cet ordinateur.",
    play: "Écouter",
    stop: "Arrêter",
    loading: "Préparation de l’extrait…",
    playing: "Lecture de l’extrait…",
    testMessage: {
      label: "Message de test",
      change: "Modifier le message de test",
      title: "Modifier le message de test",
      field: "Message de test",
      reset: "Rétablir la valeur par défaut",
      counter: "{{length}} / {{max}}",
      tooLong: "Limitez-le à {{max}} caractères.",
      usesDefault: "Le message par défaut sera utilisé.",
    },
    blocked: {
      offline:
        "Cet ordinateur est hors ligne. Reconnectez-le pour écouter un extrait.",
      saveModel: "Enregistrez pour écouter les voix du modèle choisi.",
      saveOpenAi: "Enregistrez ces changements OpenAI pour écouter cette voix.",
      modelChecking: "Vérification du modèle vocal…",
      modelDownloading:
        "Le modèle vocal est encore en cours de téléchargement.",
      modelMissing:
        "Le modèle vocal n’est pas encore téléchargé. Téléchargez-le ci-dessous.",
    },
    failed: {
      offline: "L’ordinateur s’est déconnecté. Reconnectez-le et réessayez.",
      outdated: "Mettez à jour Amble sur cet ordinateur pour écouter les voix.",
      localNotSetUp: "La voix locale n’est pas configurée sur cet ordinateur.",
      openAiNotSetUp:
        "La voix OpenAI n’est pas prête sur cet ordinateur. Vérifiez qu’une clé est enregistrée et que le mode vocal est activé.",
      openAiFailed:
        "OpenAI n’a pas pu créer l’extrait. Vérifiez la clé, l’adresse et le modèle.",
      addon:
        "Le module de prononciation n’a pas pu lire avec cette voix. Réinstallez-le sur cet ordinateur.",
      playback: "Cet appareil n’a pas pu lire l’extrait.",
      host: "L’ordinateur n’a pas pu créer l’extrait. Réessayez.",
    },
    replyFailed: {
      message:
        "Impossible de lire cette réponse à voix haute. {{reason}} ({{code}})",
      offline: "L’ordinateur est hors ligne. Reconnectez-le et réessayez.",
      outdated:
        "Mettez à jour Amble sur cet ordinateur pour lire les réponses à voix haute.",
      localNotSetUp: "La voix locale n’est pas configurée sur cet ordinateur.",
      openAiNotSetUp:
        "La voix OpenAI n’est pas prête sur cet ordinateur. Vérifiez qu’une clé est enregistrée et que le mode vocal est activé.",
      openAiFailed:
        "OpenAI n’a pas pu lire cette réponse. Vérifiez la clé, l’adresse et le modèle.",
      addon:
        "Le module de prononciation n’a pas pu parler avec cette voix. Réinstallez-le sur cet ordinateur.",
      playback: "Cet appareil n’a pas pu lire l’audio.",
      host: "La voix de l’ordinateur n’a pas pu lire cette réponse.",
    },
  },
  ja: {
    label: "音声の試聴",
    hint: "選択した声と速度で短い英語のサンプルを聞けます。",
    openAiHint:
      "選択した声で短いサンプルを聞けます。そのコンピューターに保存された OpenAI キーを使います。",
    play: "再生",
    stop: "停止",
    loading: "サンプルを準備中…",
    playing: "サンプルを再生中…",
    testMessage: {
      label: "テストメッセージ",
      change: "テストメッセージを変更",
      title: "テストメッセージを変更",
      field: "テストメッセージ",
      reset: "初期設定に戻す",
      counter: "{{length}} / {{max}}",
      tooLong: "{{max}}文字以内にしてください。",
      usesDefault: "初期設定のメッセージが使われます。",
    },
    blocked: {
      offline:
        "このコンピューターはオフラインです。再接続するとサンプルを聞けます。",
      saveModel: "選んだモデルの声を聞くには保存してください。",
      saveOpenAi: "この声を聞くには OpenAI の変更を保存してください。",
      modelChecking: "音声モデルを確認中…",
      modelDownloading: "音声モデルはまだダウンロード中です。",
      modelMissing:
        "音声モデルがまだダウンロードされていません。下からダウンロードしてください。",
    },
    failed: {
      offline:
        "コンピューターがオフラインになりました。再接続してもう一度お試しください。",
      outdated: "声を聞くには、そのコンピューターの Amble を更新してください。",
      localNotSetUp: "そのコンピューターではローカル音声が設定されていません。",
      openAiNotSetUp:
        "そのコンピューターで OpenAI 音声が使えません。キーが保存され、音声モードがオンになっているか確認してください。",
      openAiFailed:
        "OpenAI でサンプルを作成できませんでした。キー、アドレス、モデルを確認してください。",
      addon:
        "発音アドオンがこの声を読み上げられませんでした。そのコンピューターで再インストールしてください。",
      playback: "このデバイスでサンプルを再生できませんでした。",
      host: "コンピューターがサンプルを作成できませんでした。もう一度お試しください。",
    },
    replyFailed: {
      message: "この返信を読み上げられませんでした。{{reason}}（{{code}}）",
      offline:
        "コンピューターがオフラインです。再接続してもう一度お試しください。",
      outdated:
        "返信を読み上げるには、そのコンピューターの Amble を更新してください。",
      localNotSetUp: "そのコンピューターでローカル音声が設定されていません。",
      openAiNotSetUp:
        "そのコンピューターで OpenAI 音声の準備ができていません。キーが保存され、音声モードがオンになっているか確認してください。",
      openAiFailed:
        "OpenAI がこの返信を読み上げられませんでした。キー、アドレス、モデルを確認してください。",
      addon:
        "発音アドオンがこの音声で話せませんでした。そのコンピューターに再インストールしてください。",
      playback: "このデバイスで音声を再生できませんでした。",
      host: "コンピューターの音声でこの返信を読み上げられませんでした。",
    },
  },
  ko: {
    label: "음성 미리 듣기",
    hint: "선택한 목소리와 속도로 짧은 영어 샘플을 들어 보세요.",
    openAiHint:
      "선택한 목소리로 짧은 샘플을 들어 보세요. 해당 컴퓨터에 저장된 OpenAI 키를 사용합니다.",
    play: "재생",
    stop: "중지",
    loading: "샘플 준비 중…",
    playing: "샘플 재생 중…",
    testMessage: {
      label: "테스트 메시지",
      change: "테스트 메시지 변경",
      title: "테스트 메시지 변경",
      field: "테스트 메시지",
      reset: "기본값으로 재설정",
      counter: "{{length}} / {{max}}",
      tooLong: "{{max}}자 이하로 입력하세요.",
      usesDefault: "기본 메시지가 사용됩니다.",
    },
    blocked: {
      offline:
        "이 컴퓨터가 오프라인입니다. 다시 연결하면 샘플을 들을 수 있습니다.",
      saveModel: "선택한 모델의 목소리를 들으려면 저장하세요.",
      saveOpenAi: "이 목소리를 들으려면 OpenAI 변경 사항을 저장하세요.",
      modelChecking: "음성 모델 확인 중…",
      modelDownloading: "음성 모델을 아직 다운로드하는 중입니다.",
      modelMissing:
        "음성 모델이 아직 다운로드되지 않았습니다. 아래에서 다운로드하세요.",
    },
    failed: {
      offline: "컴퓨터가 오프라인이 되었습니다. 다시 연결한 뒤 시도하세요.",
      outdated: "목소리를 들으려면 해당 컴퓨터의 Amble을 업데이트하세요.",
      localNotSetUp: "해당 컴퓨터에 로컬 음성이 설정되어 있지 않습니다.",
      openAiNotSetUp:
        "해당 컴퓨터에서 OpenAI 음성을 사용할 수 없습니다. 키가 저장되어 있고 음성 모드가 켜져 있는지 확인하세요.",
      openAiFailed:
        "OpenAI에서 샘플을 만들지 못했습니다. 키, 주소, 모델을 확인하세요.",
      addon:
        "발음 추가 기능이 이 목소리로 읽지 못했습니다. 해당 컴퓨터에서 다시 설치하세요.",
      playback: "이 기기에서 샘플을 재생하지 못했습니다.",
      host: "컴퓨터에서 샘플을 만들지 못했습니다. 다시 시도하세요.",
    },
    replyFailed: {
      message: "이 답장을 소리 내어 읽지 못했습니다. {{reason}} ({{code}})",
      offline: "컴퓨터가 오프라인입니다. 다시 연결한 후 다시 시도하세요.",
      outdated:
        "답장을 소리 내어 읽으려면 해당 컴퓨터의 Amble을 업데이트하세요.",
      localNotSetUp: "해당 컴퓨터에 로컬 음성이 설정되어 있지 않습니다.",
      openAiNotSetUp:
        "해당 컴퓨터에서 OpenAI 음성이 준비되지 않았습니다. 키가 저장되어 있고 음성 모드가 켜져 있는지 확인하세요.",
      openAiFailed:
        "OpenAI가 이 답장을 읽지 못했습니다. 키, 주소, 모델을 확인하세요.",
      addon:
        "발음 애드온이 이 음성으로 말하지 못했습니다. 해당 컴퓨터에 다시 설치하세요.",
      playback: "이 기기에서 오디오를 재생하지 못했습니다.",
      host: "컴퓨터 음성이 이 답장을 읽지 못했습니다.",
    },
  },
  "pt-BR": {
    label: "Prévia da voz",
    hint: "Ouça uma amostra curta em inglês com a voz e a velocidade escolhidas.",
    openAiHint:
      "Ouça uma amostra curta com a voz escolhida. Ela usa a chave da OpenAI salva nesse computador.",
    play: "Ouvir",
    stop: "Parar",
    loading: "Preparando a amostra…",
    playing: "Tocando a amostra…",
    testMessage: {
      label: "Mensagem de teste",
      change: "Alterar mensagem de teste",
      title: "Alterar mensagem de teste",
      field: "Mensagem de teste",
      reset: "Restaurar padrão",
      counter: "{{length}} / {{max}}",
      tooLong: "Use no máximo {{max}} caracteres.",
      usesDefault: "A mensagem padrão será usada.",
    },
    blocked: {
      offline:
        "Este computador está offline. Reconecte-o para ouvir uma amostra.",
      saveModel: "Salve para ouvir as vozes do modelo escolhido.",
      saveOpenAi: "Salve essas mudanças da OpenAI para ouvir esta voz.",
      modelChecking: "Verificando o modelo de voz…",
      modelDownloading: "O modelo de voz ainda está sendo baixado.",
      modelMissing: "O modelo de voz ainda não foi baixado. Baixe-o abaixo.",
    },
    failed: {
      offline: "O computador ficou offline. Reconecte-o e tente novamente.",
      outdated: "Atualize o Amble nesse computador para ouvir vozes.",
      localNotSetUp: "A voz local não está configurada nesse computador.",
      openAiNotSetUp:
        "A voz da OpenAI não está pronta nesse computador. Verifique se há uma chave salva e se o modo de voz está ativado.",
      openAiFailed:
        "A OpenAI não conseguiu criar a amostra. Verifique a chave, o endereço e o modelo.",
      addon:
        "O complemento de pronúncia não conseguiu ler com esta voz. Reinstale-o nesse computador.",
      playback: "Este dispositivo não conseguiu tocar a amostra.",
      host: "O computador não conseguiu criar a amostra. Tente novamente.",
    },
    replyFailed: {
      message:
        "Não foi possível ler esta resposta em voz alta. {{reason}} ({{code}})",
      offline: "O computador está offline. Reconecte-o e tente novamente.",
      outdated:
        "Atualize o Amble nesse computador para ler respostas em voz alta.",
      localNotSetUp: "A voz local não está configurada nesse computador.",
      openAiNotSetUp:
        "A voz da OpenAI não está pronta nesse computador. Verifique se há uma chave salva e se o modo de voz está ativado.",
      openAiFailed:
        "A OpenAI não conseguiu ler esta resposta. Verifique a chave, o endereço e o modelo.",
      addon:
        "O complemento de pronúncia não conseguiu falar com esta voz. Reinstale-o nesse computador.",
      playback: "Este dispositivo não conseguiu reproduzir o áudio.",
      host: "A voz do computador não conseguiu ler esta resposta.",
    },
  },
  ru: {
    label: "Прослушать голос",
    hint: "Послушайте короткий пример на английском с выбранными голосом и скоростью.",
    openAiHint:
      "Послушайте короткий пример выбранным голосом. Используется ключ OpenAI, сохранённый на этом компьютере.",
    play: "Слушать",
    stop: "Стоп",
    loading: "Подготовка примера…",
    playing: "Воспроизведение примера…",
    testMessage: {
      label: "Тестовое сообщение",
      change: "Изменить тестовое сообщение",
      title: "Изменить тестовое сообщение",
      field: "Тестовое сообщение",
      reset: "Сбросить по умолчанию",
      counter: "{{length}} / {{max}}",
      tooLong: "Не более {{max}} символов.",
      usesDefault: "Будет использовано сообщение по умолчанию.",
    },
    blocked: {
      offline:
        "Этот компьютер не в сети. Подключите его снова, чтобы услышать пример.",
      saveModel: "Сохраните, чтобы услышать голоса выбранной модели.",
      saveOpenAi: "Сохраните изменения OpenAI, чтобы услышать этот голос.",
      modelChecking: "Проверка голосовой модели…",
      modelDownloading: "Голосовая модель ещё загружается.",
      modelMissing: "Голосовая модель ещё не загружена. Загрузите её ниже.",
    },
    failed: {
      offline:
        "Компьютер отключился от сети. Подключите его и повторите попытку.",
      outdated: "Обновите Amble на этом компьютере, чтобы слушать голоса.",
      localNotSetUp: "Локальный голос не настроен на этом компьютере.",
      openAiNotSetUp:
        "Голос OpenAI не готов на этом компьютере. Проверьте, что ключ сохранён и голосовой режим включён.",
      openAiFailed:
        "OpenAI не удалось создать пример. Проверьте ключ, адрес и модель.",
      addon:
        "Дополнение для произношения не смогло озвучить этот голос. Переустановите его на этом компьютере.",
      playback: "Это устройство не смогло воспроизвести пример.",
      host: "Компьютеру не удалось создать пример. Повторите попытку.",
    },
    replyFailed: {
      message: "Не удалось прочитать этот ответ вслух. {{reason}} ({{code}})",
      offline: "Компьютер не в сети. Подключите его и повторите попытку.",
      outdated: "Обновите Amble на этом компьютере, чтобы читать ответы вслух.",
      localNotSetUp: "Локальный голос не настроен на этом компьютере.",
      openAiNotSetUp:
        "Голос OpenAI не готов на этом компьютере. Проверьте, что ключ сохранён и голосовой режим включён.",
      openAiFailed:
        "OpenAI не удалось прочитать этот ответ. Проверьте ключ, адрес и модель.",
      addon:
        "Дополнение произношения не смогло озвучить этот голос. Переустановите его на этом компьютере.",
      playback: "Это устройство не смогло воспроизвести звук.",
      host: "Голос компьютера не смог прочитать этот ответ.",
    },
  },
  uk: {
    label: "Прослухати голос",
    hint: "Послухайте короткий приклад англійською з вибраними голосом і швидкістю.",
    openAiHint:
      "Послухайте короткий приклад вибраним голосом. Використовується ключ OpenAI, збережений на цьому комп’ютері.",
    play: "Слухати",
    stop: "Зупинити",
    loading: "Підготовка прикладу…",
    playing: "Відтворення прикладу…",
    testMessage: {
      label: "Тестове повідомлення",
      change: "Змінити тестове повідомлення",
      title: "Змінити тестове повідомлення",
      field: "Тестове повідомлення",
      reset: "Скинути до типового",
      counter: "{{length}} / {{max}}",
      tooLong: "Не більше {{max}} символів.",
      usesDefault: "Буде використано типове повідомлення.",
    },
    blocked: {
      offline:
        "Цей комп’ютер не в мережі. Підключіть його знову, щоб почути приклад.",
      saveModel: "Збережіть, щоб почути голоси вибраної моделі.",
      saveOpenAi: "Збережіть зміни OpenAI, щоб почути цей голос.",
      modelChecking: "Перевірка голосової моделі…",
      modelDownloading: "Голосова модель ще завантажується.",
      modelMissing: "Голосову модель ще не завантажено. Завантажте її нижче.",
    },
    failed: {
      offline:
        "Комп’ютер вийшов з мережі. Підключіть його та спробуйте ще раз.",
      outdated: "Оновіть Amble на цьому комп’ютері, щоб слухати голоси.",
      localNotSetUp: "Локальний голос не налаштовано на цьому комп’ютері.",
      openAiNotSetUp:
        "Голос OpenAI не готовий на цьому комп’ютері. Перевірте, що ключ збережено й голосовий режим увімкнено.",
      openAiFailed:
        "OpenAI не вдалося створити приклад. Перевірте ключ, адресу та модель.",
      addon:
        "Доповнення для вимови не змогло озвучити цей голос. Перевстановіть його на цьому комп’ютері.",
      playback: "Цей пристрій не зміг відтворити приклад.",
      host: "Комп’ютеру не вдалося створити приклад. Спробуйте ще раз.",
    },
    replyFailed: {
      message:
        "Не вдалося прочитати цю відповідь уголос. {{reason}} ({{code}})",
      offline: "Комп’ютер не в мережі. Під’єднайте його й спробуйте ще раз.",
      outdated:
        "Оновіть Amble на цьому комп’ютері, щоб читати відповіді вголос.",
      localNotSetUp: "Локальний голос не налаштовано на цьому комп’ютері.",
      openAiNotSetUp:
        "Голос OpenAI не готовий на цьому комп’ютері. Перевірте, що ключ збережено і голосовий режим увімкнено.",
      openAiFailed:
        "OpenAI не вдалося прочитати цю відповідь. Перевірте ключ, адресу й модель.",
      addon:
        "Доповнення вимови не змогло озвучити цей голос. Перевстановіть його на цьому комп’ютері.",
      playback: "Цей пристрій не зміг відтворити звук.",
      host: "Голос комп’ютера не зміг прочитати цю відповідь.",
    },
  },
  "zh-CN": {
    label: "语音试听",
    hint: "用所选声音和语速试听一小段英文示例。",
    openAiHint:
      "用所选声音试听一小段示例。会使用保存在该电脑上的 OpenAI 密钥。",
    play: "播放",
    stop: "停止",
    loading: "正在准备示例…",
    playing: "正在播放示例…",
    testMessage: {
      label: "测试消息",
      change: "更改测试消息",
      title: "更改测试消息",
      field: "测试消息",
      reset: "恢复默认",
      counter: "{{length}} / {{max}}",
      tooLong: "请不要超过 {{max}} 个字符。",
      usesDefault: "将使用默认消息。",
    },
    blocked: {
      offline: "这台电脑已离线。重新连接后即可试听。",
      saveModel: "保存后即可试听所选模型的声音。",
      saveOpenAi: "保存这些 OpenAI 更改后即可试听此声音。",
      modelChecking: "正在检查语音模型…",
      modelDownloading: "语音模型仍在下载。",
      modelMissing: "语音模型尚未下载。请在下方下载。",
    },
    failed: {
      offline: "电脑已离线。请重新连接后再试。",
      outdated: "请更新该电脑上的 Amble 以试听声音。",
      localNotSetUp: "该电脑尚未设置本地语音。",
      openAiNotSetUp:
        "该电脑上的 OpenAI 语音尚未就绪。请确认已保存密钥并已开启语音模式。",
      openAiFailed: "OpenAI 无法生成示例。请检查密钥、地址和模型。",
      addon: "发音附加组件无法朗读此声音。请在该电脑上重新安装。",
      playback: "此设备无法播放示例。",
      host: "电脑无法生成示例。请重试。",
    },
    replyFailed: {
      message: "无法朗读此回复。{{reason}}（{{code}}）",
      offline: "电脑已离线。请重新连接后再试。",
      outdated: "请在那台电脑上更新 Amble 以朗读回复。",
      localNotSetUp: "那台电脑上尚未设置本地语音。",
      openAiNotSetUp:
        "那台电脑上的 OpenAI 语音尚未就绪。请检查是否已保存密钥并开启语音模式。",
      openAiFailed: "OpenAI 无法朗读此回复。请检查密钥、地址和模型。",
      addon: "发音附加组件无法使用此语音朗读。请在那台电脑上重新安装。",
      playback: "此设备无法播放音频。",
      host: "电脑的语音无法朗读此回复。",
    },
  },
  de: {
    label: "Sprachvorschau",
    hint: "Hören Sie ein kurzes englisches Beispiel in der ausgewählten Stimme und Geschwindigkeit.",
    openAiHint:
      "Hören Sie ein kurzes Beispiel in der ausgewählten Stimme. Es verwendet die auf diesem Computer gespeicherte Taste OpenAI.",
    play: "Abspielen",
    stop: "Stoppen",
    loading: "Vorbereitung der Probe…",
    playing: "Das Sample wird abgespielt…",
    testMessage: {
      label: "Testnachricht",
      change: "Testnachricht ändern",
      title: "Testnachricht ändern",
      field: "Testnachricht",
      reset: "Auf Standard zurücksetzen",
      counter: "{{length}} / {{max}}",
      tooLong: "Beschränken Sie sich auf maximal {{max}} Zeichen.",
      usesDefault: "Es wird die Standardnachricht verwendet.",
    },
    blocked: {
      offline:
        "Dieser Computer ist offline. Schließen Sie es erneut an, um eine Probe anzuhören.",
      saveModel:
        "Speichern Sie, um Stimmen des von Ihnen ausgewählten Modells zu hören.",
      saveOpenAi:
        "Speichern Sie diese OpenAI Änderungen, um diese Stimme zu hören.",
      modelChecking: "Überprüfung des Sprachmodells…",
      modelDownloading: "Das Sprachmodell wird noch heruntergeladen.",
      modelMissing:
        "Das Sprachmodell wurde noch nicht heruntergeladen. Laden Sie es unten herunter.",
    },
    failed: {
      offline:
        "Der Computer ging offline. Schließen Sie es erneut an und versuchen Sie es erneut.",
      outdated:
        "Aktualisieren Sie Amble auf diesem Computer, um Stimmen zu hören.",
      localNotSetUp:
        "Auf diesem Computer ist die lokale Sprachübertragung nicht eingerichtet.",
      openAiNotSetUp:
        "OpenAI Die Stimme ist auf diesem Computer nicht bereit. Überprüfen Sie, ob ein Schlüssel gespeichert ist und der Sprachmodus aktiviert ist.",
      openAiFailed:
        "OpenAI konnte die Probe nicht erstellen. Überprüfen Sie Schlüssel, Adresse und Modell.",
      addon:
        "Das Aussprache-Add-on konnte diese Stimme nicht sprechen. Installieren Sie es erneut auf diesem Computer.",
      playback: "Dieses Gerät konnte das Sample nicht abspielen.",
      host: "Der Computer konnte die Probe nicht erstellen. Versuchen Sie es erneut.",
    },
    replyFailed: {
      message:
        "Diese Antwort konnte nicht laut vorgelesen werden. {{reason}} ({{code}})",
      offline:
        "Der Computer ist offline. Schließen Sie es erneut an und versuchen Sie es erneut.",
      outdated:
        "Aktualisieren Sie Amble auf diesem Computer, um Antworten vorzulesen.",
      localNotSetUp:
        "Auf diesem Computer ist die lokale Sprachübertragung nicht eingerichtet.",
      openAiNotSetUp:
        "OpenAI Die Stimme ist auf diesem Computer nicht bereit. Überprüfen Sie, ob ein Schlüssel gespeichert ist und der Sprachmodus aktiviert ist.",
      openAiFailed:
        "OpenAI konnte diese Antwort nicht sprechen. Überprüfen Sie Schlüssel, Adresse und Modell.",
      addon:
        "Das Aussprache-Add-on konnte diese Stimme nicht sprechen. Installieren Sie es erneut auf diesem Computer.",
      playback: "Dieses Gerät konnte den Ton nicht wiedergeben.",
      host: "Die Stimme des Computers konnte diese Antwort nicht sprechen.",
    },
  },
  id: {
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
  it: {
    label: "Anteprima vocale",
    hint: "Ascolta un breve campione inglese con la voce e la velocità selezionate.",
    openAiHint:
      "Ascolta un breve campione nella voce selezionata. Utilizza la chiave OpenAI salvata su quel computer.",
    play: "Riproduci",
    stop: "Interrompi",
    loading: "Preparazione del campione...",
    playing: "Riproduzione del campione...",
    testMessage: {
      label: "Messaggio di prova",
      change: "Modifica messaggio di prova",
      title: "Modificare il messaggio di prova",
      field: "Messaggio di prova",
      reset: "Ripristina le impostazioni predefinite",
      counter: "{{length}} / {{max}}",
      tooLong: "Mantienilo a {{max}} caratteri o meno.",
      usesDefault: "Verrà utilizzato il messaggio predefinito.",
    },
    blocked: {
      offline:
        "Questo computer è offline. Ricollegatelo per ascoltare un campione.",
      saveModel: "Salva per ascoltare le voci del modello che hai scelto.",
      saveOpenAi: "Salva queste OpenAI modifiche per ascoltare questa voce.",
      modelChecking: "Controllo del modello vocale…",
      modelDownloading: "Il modello vocale è ancora in fase di download.",
      modelMissing:
        "Il modello vocale non è stato ancora scaricato. Scaricalo qui sotto.",
    },
    failed: {
      offline: "Il computer è andato offline. Ricollegalo e riprova.",
      outdated: "Aggiorna Amble su quel computer per sentire le voci.",
      localNotSetUp: "La voce locale non è impostata su quel computer.",
      openAiNotSetUp:
        "OpenAI la voce non è pronta su quel computer. Verifica che la chiave sia salvata e che la modalità vocale sia attiva.",
      openAiFailed:
        "OpenAI non è riuscito a realizzare il campione. Controlla la chiave, l'indirizzo e il modello.",
      addon:
        "Il componente aggiuntivo per la pronuncia non è in grado di pronunciare questa voce. Reinstallarlo su quel computer.",
      playback: "Questo dispositivo non è riuscito a riprodurre il campione.",
      host: "Il computer non è riuscito a creare il campione. Riprova.",
    },
    replyFailed: {
      message:
        "Non ho potuto leggere questa risposta ad alta voce. {{reason}} ({{code}})",
      offline: "Il computer è offline. Ricollegalo e riprova.",
      outdated:
        "Aggiorna Amble su quel computer per leggere le risposte ad alta voce.",
      localNotSetUp: "La voce locale non è impostata su quel computer.",
      openAiNotSetUp:
        "OpenAI la voce non è pronta su quel computer. Verifica che la chiave sia salvata e che la modalità vocale sia attiva.",
      openAiFailed:
        "OpenAI non ha potuto pronunciare questa risposta. Controlla la chiave, l'indirizzo e il modello.",
      addon:
        "Il componente aggiuntivo per la pronuncia non è in grado di pronunciare questa voce. Reinstallarlo su quel computer.",
      playback: "Questo dispositivo non è in grado di riprodurre l'audio.",
      host: "La voce del computer non poteva pronunciare questa risposta.",
    },
  },
  pl: {
    label: "Podgląd głosu",
    hint: "Posłuchaj krótkiej próbki języka angielskiego w wybranym głosie i szybkości.",
    openAiHint:
      "Posłuchaj krótkiej próbki wybranego głosu. Używa klucza OpenAI zapisanego na tym komputerze.",
    play: "Odtwórz",
    stop: "Zatrzymaj",
    loading: "Przygotowanie próbki…",
    playing: "Odtwarzam próbkę…",
    testMessage: {
      label: "Wiadomość testowa",
      change: "Zmień wiadomość testową",
      title: "Zmień wiadomość testową",
      field: "Wiadomość testowa",
      reset: "Przywróć ustawienia domyślne",
      counter: "{{length}} / {{max}}",
      tooLong: "Zachowaj maksymalnie {{max}} znaków.",
      usesDefault: "Zostanie użyty komunikat domyślny.",
    },
    blocked: {
      offline:
        "Ten komputer jest offline. Podłącz go ponownie, aby odsłuchać próbkę.",
      saveModel: "Zapisz, aby usłyszeć głosy z wybranego modelu.",
      saveOpenAi: "Zapisz te OpenAI zmiany, aby usłyszeć ten głos.",
      modelChecking: "Sprawdzanie modelu głosu…",
      modelDownloading: "Trwa pobieranie modelu głosu.",
      modelMissing:
        "Model głosu nie został jeszcze pobrany. Pobierz go poniżej.",
    },
    failed: {
      offline:
        "Komputer przeszedł w tryb offline. Podłącz go ponownie i spróbuj ponownie.",
      outdated: "Zaktualizuj Amble na tym komputerze, aby słyszeć głosy.",
      localNotSetUp: "Głos lokalny nie jest skonfigurowany na tym komputerze.",
      openAiNotSetUp:
        "OpenAI głos nie jest gotowy na tym komputerze. Sprawdź, czy klucz został zapisany i czy tryb głosowy jest włączony.",
      openAiFailed:
        "OpenAI nie mógł wykonać próbki. Sprawdź klucz, adres i model.",
      addon:
        "Dodatek do wymowy nie mógł mówić tym głosem. Zainstaluj go ponownie na tym komputerze.",
      playback: "To urządzenie nie mogło odtworzyć próbki.",
      host: "Komputer nie mógł wykonać próbki. Spróbuj ponownie.",
    },
    replyFailed: {
      message:
        "Nie udało mi się przeczytać tej odpowiedzi na głos. {{reason}} ({{code}})",
      offline: "Komputer jest offline. Podłącz go ponownie i spróbuj ponownie.",
      outdated:
        "Zaktualizuj Amble na tym komputerze, aby czytać odpowiedzi na głos.",
      localNotSetUp: "Głos lokalny nie jest skonfigurowany na tym komputerze.",
      openAiNotSetUp:
        "OpenAI głos nie jest gotowy na tym komputerze. Sprawdź, czy klucz został zapisany i czy tryb głosowy jest włączony.",
      openAiFailed:
        "OpenAI nie mógł wypowiedzieć tej odpowiedzi. Sprawdź klucz, adres i model.",
      addon:
        "Dodatek do wymowy nie mógł mówić tym głosem. Zainstaluj go ponownie na tym komputerze.",
      playback: "To urządzenie nie mogło odtworzyć dźwięku.",
      host: "Głos komputera nie mógł wypowiedzieć tej odpowiedzi.",
    },
  },
  tr: {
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
  "zh-TW": {
    label: "語音預覽",
    hint: "以選定的語音和速度聆聽簡短的英語樣本。",
    openAiHint:
      "聆聽所選聲音的簡短樣本。它使用保存在該計算機上的 OpenAI 密鑰。",
    play: "播放",
    stop: "停止",
    loading: "準備樣品...",
    playing: "播放樣本...",
    testMessage: {
      label: "測試訊息",
      change: "更改測試訊息",
      title: "更改測試訊息",
      field: "測試訊息",
      reset: "重設為預設值",
      counter: "{{length}} / {{max}}",
      tooLong: "保持在 {{max}} 個字元或更少。",
      usesDefault: "將使用預設訊息。",
    },
    blocked: {
      offline: "這台計算機處於離線狀態。重新連接以聆聽樣本。",
      saveModel: "儲存以聆聽您選擇的模型的聲音。",
      saveOpenAi: "儲存這些 OpenAI 變更以聽到此聲音。",
      modelChecking: "檢查語音模型...",
      modelDownloading: "語音模型仍在下載中。",
      modelMissing: "語音模型尚未下載。下載如下。",
    },
    failed: {
      offline: "電腦離線了。重新連線並重試。",
      outdated: "更新該計算機上的 Amble 以聽到聲音。",
      localNotSetUp: "該計算機上未設定本機語音。",
      openAiNotSetUp:
        "OpenAI 該計算機上的語音尚未準備好。檢查密鑰是否已儲存且語音模式是否已開啟。",
      openAiFailed: "OpenAI無法製作樣品。檢查金鑰、地址和型號。",
      addon: "發音外掛無法說出該聲音。在該電腦上重新安裝它。",
      playback: "該設備無法播放樣本。",
      host: "計算機無法製作樣品。再試一次。",
    },
    replyFailed: {
      message: "無法大聲朗讀此回應。 {{reason}} ({{code}})",
      offline: "電腦處於離線狀態。重新連線並重試。",
      outdated: "更新該計算機上的 Amble 以大聲朗讀回應。",
      localNotSetUp: "該計算機上未設定本機語音。",
      openAiNotSetUp:
        "OpenAI 該計算機上的語音尚未準備好。檢查密鑰是否已儲存且語音模式是否已開啟。",
      openAiFailed: "OpenAI 無法說出此回應。檢查金鑰、地址和型號。",
      addon: "發音外掛無法說出該聲音。在該電腦上重新安裝它。",
      playback: "該設備無法播放音訊。",
      host: "電腦的聲音無法說出這個回應。",
    },
  },
};
