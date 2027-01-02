/** The install steps on the welcome screen. One namespace, so every language stays whole. */
export const welcomeInstallResources = {
  en: {
    alreadyRunning: "Already running Amble?",
    install: "Install Amble on your computer",
    npm: {
      start: "Set it up and start it",
      scanQrCode: "Say yes to pairing, then scan the QR code it shows",
      pasteLink: "Say yes to pairing, then use {{label}} with its link",
    },
    docker: {
      run: "Set your own password, then run",
      connect: "Use {{label}} with port 6767 and that password",
      guide: "Guide",
    },
    desktop: {
      label: "Desktop",
      download: "Download",
      openSettings: "Open Settings, then {{label}}",
      pairDevice: "Choose {{label}}",
    },
  },
  ar: {
    alreadyRunning: "هل يعمل Amble لديك بالفعل؟",
    install: "ثبّت Amble على جهاز الكمبيوتر",
    npm: {
      start: "أعدّه وشغّله",
      scanQrCode: "وافق على الاقتران، ثم امسح رمز QR الذي يظهر",
      pasteLink: "وافق على الاقتران، ثم استخدم «{{label}}» مع الرابط الذي يظهر",
    },
    docker: {
      run: "عيّن كلمة مرور خاصة بك، ثم شغّل",
      connect: "استخدم «{{label}}» مع المنفذ 6767 وكلمة المرور هذه",
      guide: "الدليل",
    },
    desktop: {
      label: "سطح المكتب",
      download: "تنزيل",
      openSettings: "افتح الإعدادات، ثم «{{label}}»",
      pairDevice: "اختر «{{label}}»",
    },
  },
  es: {
    alreadyRunning: "¿Ya tienes Amble en marcha?",
    install: "Instala Amble en tu ordenador",
    npm: {
      start: "Configúralo e inícialo",
      scanQrCode: "Acepta el emparejamiento y escanea el código QR que aparece",
      pasteLink: "Acepta el emparejamiento y usa «{{label}}» con el enlace que aparece",
    },
    docker: {
      run: "Elige tu propia contraseña y ejecuta",
      connect: "Usa «{{label}}» con el puerto 6767 y esa contraseña",
      guide: "Guía",
    },
    desktop: {
      label: "Escritorio",
      download: "Descargar",
      openSettings: "Abre Ajustes y luego «{{label}}»",
      pairDevice: "Elige «{{label}}»",
    },
  },
  fr: {
    alreadyRunning: "Amble tourne déjà ?",
    install: "Installez Amble sur votre ordinateur",
    npm: {
      start: "Configurez-le et lancez-le",
      scanQrCode: "Acceptez l’association, puis scannez le code QR affiché",
      pasteLink: "Acceptez l’association, puis utilisez « {{label}} » avec le lien affiché",
    },
    docker: {
      run: "Choisissez votre mot de passe, puis lancez",
      connect: "Utilisez « {{label}} » avec le port 6767 et ce mot de passe",
      guide: "Guide",
    },
    desktop: {
      label: "Bureau",
      download: "Télécharger",
      openSettings: "Ouvrez les Paramètres, puis « {{label}} »",
      pairDevice: "Choisissez « {{label}} »",
    },
  },
  ja: {
    alreadyRunning: "すでに Amble を実行中ですか？",
    install: "コンピューターに Amble をインストール",
    npm: {
      start: "設定して起動する",
      scanQrCode: "ペアリングを承認し、表示される QR コードをスキャン",
      pasteLink: "ペアリングを承認し、表示されるリンクを「{{label}}」で使用",
    },
    docker: {
      run: "パスワードを自分で設定して実行",
      connect: "「{{label}}」でポート 6767 とそのパスワードを使用",
      guide: "ガイド",
    },
    desktop: {
      label: "デスクトップ",
      download: "ダウンロード",
      openSettings: "設定を開き、「{{label}}」を選択",
      pairDevice: "「{{label}}」を選択",
    },
  },
  ko: {
    alreadyRunning: "이미 Amble을 실행 중인가요?",
    install: "컴퓨터에 Amble 설치",
    npm: {
      start: "설정하고 시작하기",
      scanQrCode: "페어링을 수락한 다음 표시되는 QR 코드를 스캔",
      pasteLink: "페어링을 수락한 다음 표시되는 링크로 ‘{{label}}’ 사용",
    },
    docker: {
      run: "직접 정한 비밀번호로 바꾼 뒤 실행",
      connect: "포트 6767과 그 비밀번호로 ‘{{label}}’ 사용",
      guide: "가이드",
    },
    desktop: {
      label: "데스크톱",
      download: "다운로드",
      openSettings: "설정을 열고 ‘{{label}}’ 선택",
      pairDevice: "‘{{label}}’ 선택",
    },
  },
  "pt-BR": {
    alreadyRunning: "Já está com o Amble rodando?",
    install: "Instale o Amble no seu computador",
    npm: {
      start: "Configure e inicie",
      scanQrCode: "Aceite o pareamento e escaneie o QR code exibido",
      pasteLink: "Aceite o pareamento e use “{{label}}” com o link exibido",
    },
    docker: {
      run: "Defina sua própria senha e execute",
      connect: "Use “{{label}}” com a porta 6767 e essa senha",
      guide: "Guia",
    },
    desktop: {
      label: "Desktop",
      download: "Baixar",
      openSettings: "Abra as Configurações e depois “{{label}}”",
      pairDevice: "Escolha “{{label}}”",
    },
  },
  ru: {
    alreadyRunning: "Amble уже запущен?",
    install: "Установите Amble на компьютер",
    npm: {
      start: "Настройте и запустите",
      scanQrCode: "Согласитесь на сопряжение и отсканируйте показанный QR-код",
      pasteLink:
        "Согласитесь на сопряжение, затем выберите «{{label}}» и вставьте показанную ссылку",
    },
    docker: {
      run: "Задайте свой пароль и выполните",
      connect: "Выберите «{{label}}», укажите порт 6767 и этот пароль",
      guide: "Руководство",
    },
    desktop: {
      label: "Компьютер",
      download: "Скачать",
      openSettings: "Откройте настройки, затем «{{label}}»",
      pairDevice: "Выберите «{{label}}»",
    },
  },
  uk: {
    alreadyRunning: "Amble уже запущено?",
    install: "Встановіть Amble на комп'ютер",
    npm: {
      start: "Налаштуйте та запустіть",
      scanQrCode: "Погодьтеся на сполучення й відскануйте показаний QR-код",
      pasteLink: "Погодьтеся на сполучення, виберіть «{{label}}» і вставте показане посилання",
    },
    docker: {
      run: "Задайте власний пароль і виконайте",
      connect: "Виберіть «{{label}}», вкажіть порт 6767 і цей пароль",
      guide: "Посібник",
    },
    desktop: {
      label: "Комп'ютер",
      download: "Завантажити",
      openSettings: "Відкрийте налаштування, потім «{{label}}»",
      pairDevice: "Виберіть «{{label}}»",
    },
  },
  "zh-CN": {
    alreadyRunning: "已经在运行 Amble？",
    install: "在电脑上安装 Amble",
    npm: {
      start: "完成设置并启动",
      scanQrCode: "同意配对，然后扫描显示的二维码",
      pasteLink: "同意配对，然后在“{{label}}”中使用显示的链接",
    },
    docker: {
      run: "设置你自己的密码，然后运行",
      connect: "使用“{{label}}”，填写端口 6767 和该密码",
      guide: "指南",
    },
    desktop: {
      label: "桌面端",
      download: "下载",
      openSettings: "打开设置，然后选择“{{label}}”",
      pairDevice: "选择“{{label}}”",
    },
  },
};
