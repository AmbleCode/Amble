// The Remote Desktop viewer on a phone: the app row, the one-surface keyboard, their switches in
// Settings, and the clearer disconnect and error lines, in every supported locale. Key legends
// such as Ctrl and Alt keep the shared key bar spelling.
export const remoteDesktopViewerResources = {
  en: {
    settings: {
      appRow: {
        label: "Show app row",
        hint: "Shows your Quick Access apps in a row above the remote screen. Tap one to switch to it. Applies to this device.",
      },
      oneSurface: {
        label: "One-surface keyboard",
        hint: "Type and move the pointer on the same keyboard. Tap a key to type, slide across the keys to move the pointer. Applies to this device.",
      },
      acceleration: {
        label: "Faster pointer on quick slides",
        hint: "The pointer travels farther when you slide quickly. Applies to the trackpad and the one-surface keyboard on this device.",
      },
    },
    appRow: {
      name: "Quick Access apps",
      open: "Switch to {{name}}",
      unavailable: "{{name}} can't be started from here",
    },
    keyboard: {
      name: "Keyboard and pointer",
      hint: "Tap a key to type. Slide across the keys to move the pointer.",
      space: "Space",
      backspace: "Backspace",
      enter: "Enter",
      shift: "Shift",
      ctrl: "Ctrl",
      alt: "Alt",
      meta: "Meta",
      needsControl: "Take control to use the keyboard.",
      sendFailed: "Keyboard input could not be sent. Reconnect to try again.",
    },
    messages: {
      screenSharingOff:
        "Screen sharing is off on this computer. Open Amble there and choose Reconnect, then try again.",
      screenUnreachable:
        "Amble can't reach this computer's screen. Open Amble on that computer, make sure it is running, then try again.",
      keepRunning: "Your apps and agents keep running when you disconnect.",
    },
  },
  ar: {
    settings: {
      appRow: {
        label: "إظهار صف التطبيقات",
        hint: "يعرض تطبيقات الوصول السريع في صف فوق الشاشة البعيدة. اضغط على أحدها للتبديل إليه. ينطبق على هذا الجهاز.",
      },
      oneSurface: {
        label: "لوحة مفاتيح بسطح واحد",
        hint: "اكتب وحرّك المؤشر على لوحة المفاتيح نفسها. اضغط على مفتاح للكتابة، وانزلق فوق المفاتيح لتحريك المؤشر. ينطبق على هذا الجهاز.",
      },
      acceleration: {
        label: "مؤشر أسرع عند الانزلاق السريع",
        hint: "يقطع المؤشر مسافة أكبر عندما تنزلق بسرعة. ينطبق على لوحة اللمس ولوحة المفاتيح ذات السطح الواحد على هذا الجهاز.",
      },
    },
    appRow: {
      name: "تطبيقات الوصول السريع",
      open: "التبديل إلى {{name}}",
      unavailable: "لا يمكن تشغيل {{name}} من هنا",
    },
    keyboard: {
      name: "لوحة المفاتيح والمؤشر",
      hint: "اضغط على مفتاح للكتابة. انزلق فوق المفاتيح لتحريك المؤشر.",
      space: "مسافة",
      backspace: "مسح للخلف",
      enter: "إدخال",
      shift: "Shift",
      ctrl: "Ctrl",
      alt: "Alt",
      meta: "Meta",
      needsControl: "تولَّ التحكم لاستخدام لوحة المفاتيح.",
      sendFailed: "تعذّر إرسال إدخال لوحة المفاتيح. أعد الاتصال وحاول مرة أخرى.",
    },
    messages: {
      screenSharingOff:
        "مشاركة الشاشة متوقفة على هذا الحاسوب. افتح Amble هناك واختر إعادة الاتصال، ثم حاول مرة أخرى.",
      screenUnreachable:
        "لا يستطيع Amble الوصول إلى شاشة هذا الحاسوب. افتح Amble على ذلك الحاسوب وتأكد من أنه يعمل، ثم حاول مرة أخرى.",
      keepRunning: "تبقى تطبيقاتك ووكلاؤك قيد التشغيل عند قطع الاتصال.",
    },
  },
  es: {
    settings: {
      appRow: {
        label: "Mostrar la fila de apps",
        hint: "Muestra tus apps de Acceso rápido en una fila sobre la pantalla remota. Toca una para cambiar a ella. Se aplica a este dispositivo.",
      },
      oneSurface: {
        label: "Teclado de una sola superficie",
        hint: "Escribe y mueve el puntero en el mismo teclado. Toca una tecla para escribir y desliza el dedo sobre las teclas para mover el puntero. Se aplica a este dispositivo.",
      },
      acceleration: {
        label: "Puntero más rápido en deslizamientos veloces",
        hint: "El puntero recorre más distancia cuando deslizas rápido. Se aplica al trackpad y al teclado de una sola superficie en este dispositivo.",
      },
    },
    appRow: {
      name: "Apps de Acceso rápido",
      open: "Cambiar a {{name}}",
      unavailable: "{{name}} no se puede iniciar desde aquí",
    },
    keyboard: {
      name: "Teclado y puntero",
      hint: "Toca una tecla para escribir. Desliza el dedo sobre las teclas para mover el puntero.",
      space: "Espacio",
      backspace: "Retroceso",
      enter: "Intro",
      shift: "Shift",
      ctrl: "Ctrl",
      alt: "Alt",
      meta: "Meta",
      needsControl: "Toma el control para usar el teclado.",
      sendFailed:
        "No se pudo enviar la entrada del teclado. Vuelve a conectarte e inténtalo de nuevo.",
    },
    messages: {
      screenSharingOff:
        "La pantalla compartida está desactivada en este ordenador. Abre Amble allí, elige Reconectar y vuelve a intentarlo.",
      screenUnreachable:
        "Amble no puede acceder a la pantalla de este ordenador. Abre Amble en ese ordenador, comprueba que se esté ejecutando y vuelve a intentarlo.",
      keepRunning: "Tus apps y agentes siguen funcionando cuando te desconectas.",
    },
  },
  fr: {
    settings: {
      appRow: {
        label: "Afficher la rangée d'apps",
        hint: "Affiche vos apps d'Accès rapide dans une rangée au-dessus de l'écran distant. Touchez-en une pour y basculer. S'applique à cet appareil.",
      },
      oneSurface: {
        label: "Clavier à surface unique",
        hint: "Tapez et déplacez le pointeur sur le même clavier. Touchez une touche pour taper, glissez sur les touches pour déplacer le pointeur. S'applique à cet appareil.",
      },
      acceleration: {
        label: "Pointeur plus rapide lors des glissements vifs",
        hint: "Le pointeur parcourt plus de distance quand vous glissez vite. S'applique au pavé tactile et au clavier à surface unique sur cet appareil.",
      },
    },
    appRow: {
      name: "Apps d'Accès rapide",
      open: "Basculer vers {{name}}",
      unavailable: "{{name}} ne peut pas être lancée d'ici",
    },
    keyboard: {
      name: "Clavier et pointeur",
      hint: "Touchez une touche pour taper. Glissez sur les touches pour déplacer le pointeur.",
      space: "Espace",
      backspace: "Retour arrière",
      enter: "Entrée",
      shift: "Maj",
      ctrl: "Ctrl",
      alt: "Alt",
      meta: "Meta",
      needsControl: "Prenez le contrôle pour utiliser le clavier.",
      sendFailed: "La saisie n'a pas pu être envoyée. Reconnectez-vous et réessayez.",
    },
    messages: {
      screenSharingOff:
        "Le partage d'écran est désactivé sur cet ordinateur. Ouvrez Amble sur place, choisissez Reconnecter, puis réessayez.",
      screenUnreachable:
        "Amble ne parvient pas à joindre l'écran de cet ordinateur. Ouvrez Amble sur cet ordinateur, vérifiez qu'il est en cours d'exécution, puis réessayez.",
      keepRunning: "Vos apps et vos agents continuent de fonctionner quand vous vous déconnectez.",
    },
  },
  ja: {
    settings: {
      appRow: {
        label: "アプリの行を表示",
        hint: "リモート画面の上に、クイックアクセスのアプリを1行で表示します。タップするとそのアプリに切り替わります。このデバイスに適用されます。",
      },
      oneSurface: {
        label: "ワンサーフェスキーボード",
        hint: "同じキーボードで入力とポインターの移動ができます。キーをタップすると入力、キーの上をスライドするとポインターが動きます。このデバイスに適用されます。",
      },
      acceleration: {
        label: "素早いスライドでポインターを速く",
        hint: "素早くスライドすると、ポインターがより遠くまで動きます。このデバイスのトラックパッドとワンサーフェスキーボードに適用されます。",
      },
    },
    appRow: {
      name: "クイックアクセスのアプリ",
      open: "{{name}} に切り替える",
      unavailable: "{{name}} はここから起動できません",
    },
    keyboard: {
      name: "キーボードとポインター",
      hint: "キーをタップして入力します。キーの上をスライドするとポインターが動きます。",
      space: "スペース",
      backspace: "バックスペース",
      enter: "Enter",
      shift: "Shift",
      ctrl: "Ctrl",
      alt: "Alt",
      meta: "Meta",
      needsControl: "キーボードを使うには操作権を取得してください。",
      sendFailed: "キーボード入力を送信できませんでした。再接続してもう一度お試しください。",
    },
    messages: {
      screenSharingOff:
        "このコンピューターでは画面共有がオフです。そこで Amble を開き、「再接続」を選んでから、もう一度お試しください。",
      screenUnreachable:
        "Amble がこのコンピューターの画面に接続できません。そのコンピューターで Amble を開き、実行中であることを確認してから、もう一度お試しください。",
      keepRunning: "接続を切断しても、アプリとエージェントは動き続けます。",
    },
  },
  ko: {
    settings: {
      appRow: {
        label: "앱 줄 표시",
        hint: "원격 화면 위에 빠른 접근 앱을 한 줄로 보여 줍니다. 앱을 탭하면 해당 앱으로 전환됩니다. 이 기기에 적용됩니다.",
      },
      oneSurface: {
        label: "원 서피스 키보드",
        hint: "같은 키보드에서 입력하고 포인터를 움직입니다. 키를 탭하면 입력되고, 키 위를 밀면 포인터가 움직입니다. 이 기기에 적용됩니다.",
      },
      acceleration: {
        label: "빠르게 밀 때 포인터 가속",
        hint: "빠르게 밀면 포인터가 더 멀리 이동합니다. 이 기기의 트랙패드와 원 서피스 키보드에 적용됩니다.",
      },
    },
    appRow: {
      name: "빠른 접근 앱",
      open: "{{name}}(으)로 전환",
      unavailable: "여기에서는 {{name}}을(를) 시작할 수 없습니다",
    },
    keyboard: {
      name: "키보드 및 포인터",
      hint: "키를 탭하면 입력됩니다. 키 위를 밀면 포인터가 움직입니다.",
      space: "스페이스",
      backspace: "백스페이스",
      enter: "Enter",
      shift: "Shift",
      ctrl: "Ctrl",
      alt: "Alt",
      meta: "Meta",
      needsControl: "키보드를 사용하려면 제어권을 가져오세요.",
      sendFailed: "키보드 입력을 보내지 못했습니다. 다시 연결한 뒤 시도하세요.",
    },
    messages: {
      screenSharingOff:
        "이 컴퓨터에서 화면 공유가 꺼져 있습니다. 해당 컴퓨터에서 Amble을 열고 다시 연결을 선택한 다음 다시 시도하세요.",
      screenUnreachable:
        "Amble이 이 컴퓨터의 화면에 연결할 수 없습니다. 해당 컴퓨터에서 Amble을 열어 실행 중인지 확인한 다음 다시 시도하세요.",
      keepRunning: "연결을 끊어도 앱과 에이전트는 계속 실행됩니다.",
    },
  },
  "pt-BR": {
    settings: {
      appRow: {
        label: "Mostrar a linha de apps",
        hint: "Mostra seus apps de Acesso rápido em uma linha acima da tela remota. Toque em um para alternar para ele. Vale para este dispositivo.",
      },
      oneSurface: {
        label: "Teclado de superfície única",
        hint: "Digite e mova o ponteiro no mesmo teclado. Toque em uma tecla para digitar e deslize sobre as teclas para mover o ponteiro. Vale para este dispositivo.",
      },
      acceleration: {
        label: "Ponteiro mais rápido em deslizes rápidos",
        hint: "O ponteiro percorre mais distância quando você desliza rápido. Vale para o trackpad e para o teclado de superfície única neste dispositivo.",
      },
    },
    appRow: {
      name: "Apps de Acesso rápido",
      open: "Alternar para {{name}}",
      unavailable: "{{name}} não pode ser iniciado daqui",
    },
    keyboard: {
      name: "Teclado e ponteiro",
      hint: "Toque em uma tecla para digitar. Deslize sobre as teclas para mover o ponteiro.",
      space: "Espaço",
      backspace: "Backspace",
      enter: "Enter",
      shift: "Shift",
      ctrl: "Ctrl",
      alt: "Alt",
      meta: "Meta",
      needsControl: "Assuma o controle para usar o teclado.",
      sendFailed: "Não foi possível enviar a entrada do teclado. Reconecte e tente novamente.",
    },
    messages: {
      screenSharingOff:
        "O compartilhamento de tela está desativado neste computador. Abra o Amble nele, escolha Reconectar e tente novamente.",
      screenUnreachable:
        "O Amble não consegue acessar a tela deste computador. Abra o Amble nesse computador, confirme que ele está em execução e tente novamente.",
      keepRunning: "Seus apps e agentes continuam em execução quando você se desconecta.",
    },
  },
  ru: {
    settings: {
      appRow: {
        label: "Показывать ряд приложений",
        hint: "Показывает приложения быстрого доступа в ряду над удалённым экраном. Нажмите на одно из них, чтобы переключиться. Действует на этом устройстве.",
      },
      oneSurface: {
        label: "Клавиатура-одна поверхность",
        hint: "Печатайте и двигайте указатель на одной клавиатуре. Нажмите клавишу, чтобы напечатать, и проведите по клавишам, чтобы переместить указатель. Действует на этом устройстве.",
      },
      acceleration: {
        label: "Быстрее указатель при резких движениях",
        hint: "При быстром движении пальца указатель проходит большее расстояние. Действует для трекпада и клавиатуры-одной поверхности на этом устройстве.",
      },
    },
    appRow: {
      name: "Приложения быстрого доступа",
      open: "Переключиться на {{name}}",
      unavailable: "{{name}} нельзя запустить отсюда",
    },
    keyboard: {
      name: "Клавиатура и указатель",
      hint: "Нажмите клавишу, чтобы напечатать. Проведите по клавишам, чтобы переместить указатель.",
      space: "Пробел",
      backspace: "Backspace",
      enter: "Ввод",
      shift: "Shift",
      ctrl: "Ctrl",
      alt: "Alt",
      meta: "Meta",
      needsControl: "Возьмите управление, чтобы пользоваться клавиатурой.",
      sendFailed: "Не удалось отправить ввод с клавиатуры. Переподключитесь и повторите попытку.",
    },
    messages: {
      screenSharingOff:
        "Показ экрана на этом компьютере выключен. Откройте там Amble, выберите «Подключиться снова» и повторите попытку.",
      screenUnreachable:
        "Amble не может связаться с экраном этого компьютера. Откройте Amble на этом компьютере, убедитесь, что он запущен, и повторите попытку.",
      keepRunning: "Ваши приложения и агенты продолжают работать после отключения.",
    },
  },
  uk: {
    settings: {
      appRow: {
        label: "Показувати ряд застосунків",
        hint: "Показує застосунки швидкого доступу в ряду над віддаленим екраном. Торкніться одного з них, щоб перемкнутися. Діє на цьому пристрої.",
      },
      oneSurface: {
        label: "Клавіатура-одна поверхня",
        hint: "Друкуйте й рухайте вказівник на одній клавіатурі. Торкніться клавіші, щоб надрукувати, і проведіть по клавішах, щоб перемістити вказівник. Діє на цьому пристрої.",
      },
      acceleration: {
        label: "Швидший вказівник під час різких рухів",
        hint: "Під час швидкого руху пальця вказівник проходить більшу відстань. Діє для трекпада й клавіатури-однієї поверхні на цьому пристрої.",
      },
    },
    appRow: {
      name: "Застосунки швидкого доступу",
      open: "Перемкнутися на {{name}}",
      unavailable: "{{name}} не можна запустити звідси",
    },
    keyboard: {
      name: "Клавіатура та вказівник",
      hint: "Торкніться клавіші, щоб надрукувати. Проведіть по клавішах, щоб перемістити вказівник.",
      space: "Пробіл",
      backspace: "Backspace",
      enter: "Ввід",
      shift: "Shift",
      ctrl: "Ctrl",
      alt: "Alt",
      meta: "Meta",
      needsControl: "Візьміть керування, щоб користуватися клавіатурою.",
      sendFailed: "Не вдалося надіслати ввід із клавіатури. Підключіться знову й повторіть спробу.",
    },
    messages: {
      screenSharingOff:
        "Показ екрана на цьому комп'ютері вимкнено. Відкрийте там Amble, виберіть «Підключитися знову» й повторіть спробу.",
      screenUnreachable:
        "Amble не може зв'язатися з екраном цього комп'ютера. Відкрийте Amble на цьому комп'ютері, переконайтеся, що він запущений, і повторіть спробу.",
      keepRunning: "Ваші застосунки та агенти продовжують працювати після відключення.",
    },
  },
  "zh-CN": {
    settings: {
      appRow: {
        label: "显示应用栏",
        hint: "在远程画面上方的一行中显示你的快速访问应用。点按其中一个即可切换。仅对本设备生效。",
      },
      oneSurface: {
        label: "单面键盘",
        hint: "在同一个键盘上输入并移动指针。点按按键即可输入，在按键上滑动即可移动指针。仅对本设备生效。",
      },
      acceleration: {
        label: "快速滑动时加快指针",
        hint: "快速滑动时指针移动得更远。适用于本设备上的触控板和单面键盘。",
      },
    },
    appRow: {
      name: "快速访问应用",
      open: "切换到 {{name}}",
      unavailable: "无法从这里启动 {{name}}",
    },
    keyboard: {
      name: "键盘与指针",
      hint: "点按按键即可输入。在按键上滑动即可移动指针。",
      space: "空格",
      backspace: "退格",
      enter: "回车",
      shift: "Shift",
      ctrl: "Ctrl",
      alt: "Alt",
      meta: "Meta",
      needsControl: "获取控制权后才能使用键盘。",
      sendFailed: "无法发送键盘输入。请重新连接后再试。",
    },
    messages: {
      screenSharingOff:
        "这台电脑上的屏幕共享已关闭。请在那台电脑上打开 Amble，选择“重新连接”，然后再试一次。",
      screenUnreachable:
        "Amble 无法连接到这台电脑的屏幕。请在那台电脑上打开 Amble，确认它正在运行，然后再试一次。",
      keepRunning: "断开连接后，你的应用和智能体会继续运行。",
    },
  },
};

export type RemoteDesktopViewerStrings = (typeof remoteDesktopViewerResources)["en"];
