/**
 * Free remote viewing time used up: the message shown when starting or keeping an app
 * preview or remote desktop is refused for that reason, for every supported locale.
 * `{{date}}` is a UTC reset date and `{{code}}` is the real diagnostic code.
 */
export const remoteViewingAllowanceResources = {
  en: {
    desktopOffNetwork:
      "Remote desktop away from your local network is available on Amble Premium and above. Connect from the same network, or upgrade the computer’s plan.",
    desktopOffNetworkWithoutPurchases:
      "Remote desktop away from your local network is not available on this computer’s plan. You can still connect over the local network.",
    localOnlyTitle: "Remote viewing is on Premium and above",
    localOnlyBody:
      "Remote viewing away from your local network is available on Amble Premium and above. The local network still works. Connect from the same network, or upgrade the computer’s plan.",
    localOnlyBodyWithoutPurchases:
      "Remote viewing away from your local network is not available on this computer’s plan. The local network still works.",
    unavailableWithoutPurchases:
      "Remote viewing is unavailable. Check the computer’s sign-in and remaining allowance, or connect over the local network.",
    exhaustedWithoutPurchases:
      "Remote viewing time for this computer’s account is used up for this month. You can still connect over the local network.",
    exhaustedWithoutPurchasesReset:
      "Remote viewing time for this computer’s account is used up for this month. It resets {{date}}. You can still connect over the local network.",
    exhaustedTitle: "Remote viewing time used up",
    exhaustedBody:
      "You have used your 30 minutes of remote viewing for this month. Upgrade to Premium to continue.",
    exhaustedBodyReset:
      "You have used your 30 minutes of remote viewing for this month. It resets {{date}}, or upgrade to Premium to continue.",
    ownerBody:
      "Remote viewing time for this computer’s account is used up for this month. The account owner can upgrade to Premium to continue.",
    hoursUsedTitle: "Monthly remote viewing used up",
    hoursUsedBody:
      "You have used this month's remote viewing hours on your plan. The local network still works.",
    hoursUsedBodyReset:
      "You have used this month's remote viewing hours on your plan. They reset {{date}}. The local network still works.",
    probableTitle: "Remote viewing unavailable",
    probableBody:
      "This computer’s account may be out of its 30 free minutes of remote viewing this month, or signed out of Amble. The account owner can upgrade to Premium to continue.",
    upgrade: "Upgrade to Premium",
    dismiss: "Dismiss",
    code: "Code: {{code}}",
    selfConnect: "Set up your own connection",
    selfConnectAccessibility: "Read how to connect without Amble's relay",
  },
  ar: {
    desktopOffNetwork:
      "سطح المكتب البعيد خارج شبكتك المحلية متاح في Amble Premium وما فوقها. اتصل من الشبكة نفسها، أو قم بترقية خطة الكمبيوتر.",
    desktopOffNetworkWithoutPurchases:
      "سطح المكتب البعيد خارج شبكتك المحلية غير متاح في خطة هذا الكمبيوتر. لا يزال بإمكانك الاتصال عبر الشبكة المحلية.",
    localOnlyTitle: "المشاهدة عن بُعد متاحة في Premium وما فوقها",
    localOnlyBody:
      "المشاهدة عن بُعد خارج شبكتك المحلية متاحة في Amble Premium وما فوقها. لا تزال الشبكة المحلية تعمل. اتصل من الشبكة نفسها، أو قم بترقية خطة الكمبيوتر.",
    localOnlyBodyWithoutPurchases:
      "المشاهدة عن بُعد خارج شبكتك المحلية غير متاحة في خطة هذا الكمبيوتر. لا تزال الشبكة المحلية تعمل.",
    unavailableWithoutPurchases:
      "المشاهدة عن بُعد غير متاحة. تحقق من تسجيل الدخول والوقت المتبقي على الكمبيوتر، أو اتصل عبر الشبكة المحلية.",
    exhaustedWithoutPurchases:
      "استُنفد وقت المشاهدة عن بُعد لحساب هذا الكمبيوتر لهذا الشهر. لا يزال بإمكانك الاتصال عبر الشبكة المحلية.",
    exhaustedWithoutPurchasesReset:
      "استُنفد وقت المشاهدة عن بُعد لحساب هذا الكمبيوتر لهذا الشهر. يتجدد في {{date}}. لا يزال بإمكانك الاتصال عبر الشبكة المحلية.",
    exhaustedTitle: "انتهى وقت المشاهدة عن بُعد",
    exhaustedBody:
      "لقد استخدمت 30 دقيقة من المشاهدة عن بُعد لهذا الشهر. قم بالترقية إلى Premium للمتابعة.",
    exhaustedBodyReset:
      "لقد استخدمت 30 دقيقة من المشاهدة عن بُعد لهذا الشهر. يتجدد الوقت في {{date}}، أو قم بالترقية إلى Premium للمتابعة.",
    ownerBody:
      "انتهى وقت المشاهدة عن بُعد لحساب هذا الكمبيوتر لهذا الشهر. يمكن لمالك الحساب الترقية إلى Premium للمتابعة.",
    hoursUsedTitle: "استُنفدت ساعات المشاهدة عن بُعد لهذا الشهر",
    hoursUsedBody:
      "لقد استخدمت ساعات المشاهدة عن بُعد المتاحة في خطتك لهذا الشهر. لا تزال الشبكة المحلية تعمل.",
    hoursUsedBodyReset:
      "لقد استخدمت ساعات المشاهدة عن بُعد المتاحة في خطتك لهذا الشهر. تتجدد في {{date}}. لا تزال الشبكة المحلية تعمل.",
    probableTitle: "المشاهدة عن بُعد غير متاحة",
    probableBody:
      "ربما استنفد حساب هذا الكمبيوتر الدقائق الثلاثين المجانية للمشاهدة عن بُعد هذا الشهر، أو أنه غير مسجّل الدخول إلى Amble. يمكن لمالك الحساب الترقية إلى Premium للمتابعة.",
    upgrade: "الترقية إلى Premium",
    dismiss: "إغلاق",
    code: "الرمز: {{code}}",
    selfConnect: "أعدّ اتصالك الخاص",
    selfConnectAccessibility: "اقرأ كيفية الاتصال دون ترحيل Amble",
  },
  es: {
    desktopOffNetwork:
      "El escritorio remoto fuera de tu red local está disponible en Amble Premium y superiores. Conéctate desde la misma red o mejora el plan del ordenador.",
    desktopOffNetworkWithoutPurchases:
      "El escritorio remoto fuera de tu red local no está disponible en el plan de este ordenador. Puedes seguir conectándote por la red local.",
    localOnlyTitle: "La visualización remota está en Premium y superiores",
    localOnlyBody:
      "La visualización remota fuera de tu red local está disponible en Amble Premium y superiores. La red local sigue funcionando. Conéctate desde la misma red o mejora el plan del ordenador.",
    localOnlyBodyWithoutPurchases:
      "La visualización remota fuera de tu red local no está disponible en el plan de este ordenador. La red local sigue funcionando.",
    unavailableWithoutPurchases:
      "La visualización remota no está disponible. Comprueba el inicio de sesión y el tiempo restante del ordenador, o conéctate por la red local.",
    exhaustedWithoutPurchases:
      "Se agotó el tiempo de visualización remota de la cuenta de este ordenador para este mes. Puedes seguir conectándote por la red local.",
    exhaustedWithoutPurchasesReset:
      "Se agotó el tiempo de visualización remota de la cuenta de este ordenador para este mes. Se restablece el {{date}}. Puedes seguir conectándote por la red local.",
    exhaustedTitle: "Se agotó el tiempo de visualización remota",
    exhaustedBody:
      "Has usado tus 30 minutos de visualización remota de este mes. Mejora a Premium para continuar.",
    exhaustedBodyReset:
      "Has usado tus 30 minutos de visualización remota de este mes. Se restablece el {{date}}, o mejora a Premium para continuar.",
    ownerBody:
      "El tiempo de visualización remota de la cuenta de este ordenador se agotó este mes. El propietario de la cuenta puede mejorar a Premium para continuar.",
    hoursUsedTitle: "Horas de visualización remota agotadas este mes",
    hoursUsedBody:
      "Has usado las horas de visualización remota de tu plan de este mes. La red local sigue funcionando.",
    hoursUsedBodyReset:
      "Has usado las horas de visualización remota de tu plan de este mes. Se restablecen el {{date}}. La red local sigue funcionando.",
    probableTitle: "Visualización remota no disponible",
    probableBody:
      "Es posible que la cuenta de este ordenador haya agotado sus 30 minutos gratuitos de visualización remota este mes, o que no haya iniciado sesión en Amble. El propietario de la cuenta puede mejorar a Premium para continuar.",
    upgrade: "Mejorar a Premium",
    dismiss: "Cerrar",
    code: "Código: {{code}}",
    selfConnect: "Configura tu propia conexión",
    selfConnectAccessibility: "Lee cómo conectarte sin el relé de Amble",
  },
  fr: {
    desktopOffNetwork:
      "Le bureau à distance hors de votre réseau local est disponible avec Amble Premium et les offres supérieures. Connectez-vous depuis le même réseau ou passez à une offre supérieure sur l’ordinateur.",
    desktopOffNetworkWithoutPurchases:
      "Le bureau à distance hors de votre réseau local n’est pas disponible avec l’offre de cet ordinateur. Vous pouvez toujours vous connecter via le réseau local.",
    localOnlyTitle: "La visualisation à distance est réservée à Premium et au-dessus",
    localOnlyBody:
      "La visualisation à distance hors de votre réseau local est disponible avec Amble Premium et les offres supérieures. Le réseau local fonctionne toujours. Connectez-vous depuis le même réseau, ou faites évoluer l’offre de l’ordinateur.",
    localOnlyBodyWithoutPurchases:
      "La visualisation à distance hors de votre réseau local n’est pas disponible avec l’offre de cet ordinateur. Le réseau local fonctionne toujours.",
    unavailableWithoutPurchases:
      "La visualisation à distance est indisponible. Vérifiez la connexion au compte et le temps restant sur cet ordinateur, ou connectez-vous via le réseau local.",
    exhaustedWithoutPurchases:
      "Le temps de visualisation à distance du compte de cet ordinateur est épuisé pour ce mois. Vous pouvez toujours vous connecter via le réseau local.",
    exhaustedWithoutPurchasesReset:
      "Le temps de visualisation à distance du compte de cet ordinateur est épuisé pour ce mois. Il sera réinitialisé le {{date}}. Vous pouvez toujours vous connecter via le réseau local.",
    exhaustedTitle: "Temps de visualisation à distance épuisé",
    exhaustedBody:
      "Vous avez utilisé vos 30 minutes de visualisation à distance ce mois-ci. Passez à Premium pour continuer.",
    exhaustedBodyReset:
      "Vous avez utilisé vos 30 minutes de visualisation à distance ce mois-ci. Le temps est réinitialisé le {{date}}, ou passez à Premium pour continuer.",
    ownerBody:
      "Le temps de visualisation à distance du compte de cet ordinateur est épuisé pour ce mois. Le propriétaire du compte peut passer à Premium pour continuer.",
    hoursUsedTitle: "Heures de visualisation à distance épuisées ce mois-ci",
    hoursUsedBody:
      "Vous avez utilisé les heures de visualisation à distance de votre forfait pour ce mois-ci. Le réseau local fonctionne toujours.",
    hoursUsedBodyReset:
      "Vous avez utilisé les heures de visualisation à distance de votre forfait pour ce mois-ci. Elles sont réinitialisées le {{date}}. Le réseau local fonctionne toujours.",
    probableTitle: "Visualisation à distance indisponible",
    probableBody:
      "Le compte de cet ordinateur a peut-être épuisé ses 30 minutes gratuites de visualisation à distance ce mois-ci, ou n’est pas connecté à Amble. Le propriétaire du compte peut passer à Premium pour continuer.",
    upgrade: "Passer à Premium",
    dismiss: "Fermer",
    code: "Code : {{code}}",
    selfConnect: "Configurer votre propre connexion",
    selfConnectAccessibility: "Lire comment se connecter sans le relais d’Amble",
  },
  ja: {
    desktopOffNetwork:
      "ローカルネットワーク外でのリモートデスクトップは、Amble Premium以上でご利用いただけます。同じネットワークから接続するか、コンピュータのプランをアップグレードしてください。",
    desktopOffNetworkWithoutPurchases:
      "ローカルネットワーク外でのリモートデスクトップは、このコンピュータのプランではご利用いただけません。ローカルネットワーク経由では引き続き接続できます。",
    localOnlyTitle: "リモート表示は Premium 以上で利用できます",
    localOnlyBody:
      "ローカルネットワーク外でのリモート表示は Amble Premium 以上で利用できます。ローカルネットワークは引き続き利用できます。同じネットワークから接続するか、コンピューターのプランをアップグレードしてください。",
    localOnlyBodyWithoutPurchases:
      "ローカルネットワーク外でのリモート表示は、このコンピューターのプランでは利用できません。ローカルネットワークは引き続き利用できます。",
    unavailableWithoutPurchases:
      "リモート表示は利用できません。コンピュータのサインインと残り時間を確認するか、ローカルネットワーク経由で接続してください。",
    exhaustedWithoutPurchases:
      "このコンピュータのアカウントの今月のリモート表示時間を使い切りました。ローカルネットワーク経由では引き続き接続できます。",
    exhaustedWithoutPurchasesReset:
      "このコンピュータのアカウントの今月のリモート表示時間を使い切りました。{{date}}にリセットされます。ローカルネットワーク経由では引き続き接続できます。",
    exhaustedTitle: "リモート表示の時間を使い切りました",
    exhaustedBody:
      "今月のリモート表示の30分を使い切りました。続けるにはPremiumにアップグレードしてください。",
    exhaustedBodyReset:
      "今月のリモート表示の30分を使い切りました。{{date}}にリセットされます。続けるにはPremiumにアップグレードしてください。",
    ownerBody:
      "このコンピュータのアカウントの今月のリモート表示時間を使い切りました。続けるには、アカウントの所有者がPremiumにアップグレードしてください。",
    hoursUsedTitle: "今月のリモート表示時間を使い切りました",
    hoursUsedBody:
      "今月分のプランのリモート表示時間を使い切りました。ローカルネットワークは引き続き利用できます。",
    hoursUsedBodyReset:
      "今月分のプランのリモート表示時間を使い切りました。{{date}} にリセットされます。ローカルネットワークは引き続き利用できます。",
    probableTitle: "リモート表示を利用できません",
    probableBody:
      "このコンピュータのアカウントは、今月の無料リモート表示30分を使い切ったか、Ambleにサインインしていない可能性があります。続けるには、アカウントの所有者がPremiumにアップグレードしてください。",
    upgrade: "Premiumにアップグレード",
    dismiss: "閉じる",
    code: "コード: {{code}}",
    selfConnect: "自分で接続を設定する",
    selfConnectAccessibility: "Amble のリレーを使わずに接続する方法を読む",
  },
  ko: {
    desktopOffNetwork:
      "로컬 네트워크 밖에서의 원격 데스크톱은 Amble Premium 이상에서 사용할 수 있습니다. 같은 네트워크에서 연결하거나 컴퓨터의 요금제를 업그레이드하세요.",
    desktopOffNetworkWithoutPurchases:
      "로컬 네트워크 밖에서의 원격 데스크톱은 이 컴퓨터의 요금제에서 사용할 수 없습니다. 로컬 네트워크로는 계속 연결할 수 있습니다.",
    localOnlyTitle: "원격 보기는 Premium 이상에서 사용할 수 있습니다",
    localOnlyBody:
      "로컬 네트워크 밖에서의 원격 보기는 Amble Premium 이상에서 사용할 수 있습니다. 로컬 네트워크는 계속 사용할 수 있습니다. 같은 네트워크에서 연결하거나 컴퓨터의 요금제를 업그레이드하세요.",
    localOnlyBodyWithoutPurchases:
      "로컬 네트워크 밖에서의 원격 보기는 이 컴퓨터의 요금제에서 사용할 수 없습니다. 로컬 네트워크는 계속 사용할 수 있습니다.",
    unavailableWithoutPurchases:
      "원격 보기를 사용할 수 없습니다. 컴퓨터의 로그인 상태와 남은 시간을 확인하거나 로컬 네트워크로 연결하세요.",
    exhaustedWithoutPurchases:
      "이 컴퓨터 계정의 이번 달 원격 보기 시간을 모두 사용했습니다. 로컬 네트워크로는 계속 연결할 수 있습니다.",
    exhaustedWithoutPurchasesReset:
      "이 컴퓨터 계정의 이번 달 원격 보기 시간을 모두 사용했습니다. {{date}}에 초기화됩니다. 로컬 네트워크로는 계속 연결할 수 있습니다.",
    exhaustedTitle: "원격 보기 시간을 모두 사용했습니다",
    exhaustedBody:
      "이번 달 원격 보기 30분을 모두 사용했습니다. 계속하려면 Premium로 업그레이드하세요.",
    exhaustedBodyReset:
      "이번 달 원격 보기 30분을 모두 사용했습니다. {{date}}에 초기화되며, 계속하려면 Premium로 업그레이드하세요.",
    ownerBody:
      "이 컴퓨터 계정의 이번 달 원격 보기 시간을 모두 사용했습니다. 계속하려면 계정 소유자가 Premium로 업그레이드할 수 있습니다.",
    hoursUsedTitle: "이번 달 원격 보기 시간을 모두 사용했습니다",
    hoursUsedBody:
      "이번 달 요금제의 원격 보기 시간을 모두 사용했습니다. 로컬 네트워크는 계속 사용할 수 있습니다.",
    hoursUsedBodyReset:
      "이번 달 요금제의 원격 보기 시간을 모두 사용했습니다. {{date}}에 초기화됩니다. 로컬 네트워크는 계속 사용할 수 있습니다.",
    probableTitle: "원격 보기를 사용할 수 없습니다",
    probableBody:
      "이 컴퓨터의 계정이 이번 달 무료 원격 보기 30분을 모두 사용했거나 Amble에 로그인되어 있지 않을 수 있습니다. 계속하려면 계정 소유자가 Premium로 업그레이드할 수 있습니다.",
    upgrade: "Premium로 업그레이드",
    dismiss: "닫기",
    code: "코드: {{code}}",
    selfConnect: "직접 연결 설정하기",
    selfConnectAccessibility: "Amble 릴레이 없이 연결하는 방법 읽기",
  },
  "pt-BR": {
    desktopOffNetwork:
      "A área de trabalho remota fora da sua rede local está disponível no Amble Premium e superiores. Conecte-se pela mesma rede ou faça upgrade do plano do computador.",
    desktopOffNetworkWithoutPurchases:
      "A área de trabalho remota fora da sua rede local não está disponível no plano deste computador. Você ainda pode se conectar pela rede local.",
    localOnlyTitle: "A visualização remota está no Premium e acima",
    localOnlyBody:
      "A visualização remota fora da sua rede local está disponível no Amble Premium e acima. A rede local continua funcionando. Conecte-se pela mesma rede ou faça upgrade do plano do computador.",
    localOnlyBodyWithoutPurchases:
      "A visualização remota fora da sua rede local não está disponível no plano deste computador. A rede local continua funcionando.",
    unavailableWithoutPurchases:
      "A visualização remota está indisponível. Verifique o login e o tempo restante no computador ou conecte-se pela rede local.",
    exhaustedWithoutPurchases:
      "O tempo de visualização remota da conta deste computador acabou neste mês. Você ainda pode se conectar pela rede local.",
    exhaustedWithoutPurchasesReset:
      "O tempo de visualização remota da conta deste computador acabou neste mês. Ele será redefinido em {{date}}. Você ainda pode se conectar pela rede local.",
    exhaustedTitle: "Tempo de visualização remota esgotado",
    exhaustedBody:
      "Você usou seus 30 minutos de visualização remota deste mês. Faça upgrade para o Premium para continuar.",
    exhaustedBodyReset:
      "Você usou seus 30 minutos de visualização remota deste mês. O tempo é renovado em {{date}}, ou faça upgrade para o Premium para continuar.",
    ownerBody:
      "O tempo de visualização remota da conta deste computador esgotou neste mês. O proprietário da conta pode fazer upgrade para o Premium para continuar.",
    hoursUsedTitle: "Horas de visualização remota esgotadas neste mês",
    hoursUsedBody:
      "Você usou as horas de visualização remota do seu plano neste mês. A rede local continua funcionando.",
    hoursUsedBodyReset:
      "Você usou as horas de visualização remota do seu plano neste mês. Elas são renovadas em {{date}}. A rede local continua funcionando.",
    probableTitle: "Visualização remota indisponível",
    probableBody:
      "A conta deste computador pode ter esgotado os 30 minutos gratuitos de visualização remota deste mês ou não estar conectada ao Amble. O proprietário da conta pode fazer upgrade para o Premium para continuar.",
    upgrade: "Fazer upgrade para o Premium",
    dismiss: "Dispensar",
    code: "Código: {{code}}",
    selfConnect: "Configure sua própria conexão",
    selfConnectAccessibility: "Leia como se conectar sem o relay do Amble",
  },
  ru: {
    desktopOffNetwork:
      "Удалённый рабочий стол вне вашей локальной сети доступен в Amble Premium и выше. Подключитесь из той же сети или повысьте тариф компьютера.",
    desktopOffNetworkWithoutPurchases:
      "Удалённый рабочий стол вне вашей локальной сети недоступен на тарифе этого компьютера. Вы по-прежнему можете подключаться по локальной сети.",
    localOnlyTitle: "Удалённый просмотр доступен в Premium и выше",
    localOnlyBody:
      "Удалённый просмотр вне локальной сети доступен в Amble Premium и выше. Локальная сеть по-прежнему работает. Подключитесь из той же сети или повысьте тариф компьютера.",
    localOnlyBodyWithoutPurchases:
      "Удалённый просмотр вне локальной сети недоступен на тарифе этого компьютера. Локальная сеть по-прежнему работает.",
    unavailableWithoutPurchases:
      "Удалённый просмотр недоступен. Проверьте вход в аккаунт и оставшееся время на компьютере или подключитесь по локальной сети.",
    exhaustedWithoutPurchases:
      "Время удалённого просмотра для аккаунта этого компьютера в этом месяце израсходовано. Вы по-прежнему можете подключаться по локальной сети.",
    exhaustedWithoutPurchasesReset:
      "Время удалённого просмотра для аккаунта этого компьютера в этом месяце израсходовано. Оно обновится {{date}}. Вы по-прежнему можете подключаться по локальной сети.",
    exhaustedTitle: "Время удалённого просмотра исчерпано",
    exhaustedBody:
      "Вы использовали 30 минут удалённого просмотра в этом месяце. Перейдите на Premium, чтобы продолжить.",
    exhaustedBodyReset:
      "Вы использовали 30 минут удалённого просмотра в этом месяце. Время обновится {{date}}, или перейдите на Premium, чтобы продолжить.",
    ownerBody:
      "Время удалённого просмотра для аккаунта этого компьютера исчерпано в этом месяце. Владелец аккаунта может перейти на Premium, чтобы продолжить.",
    hoursUsedTitle: "Часы удалённого просмотра за этот месяц закончились",
    hoursUsedBody:
      "Вы использовали часы удалённого просмотра по своему тарифу за этот месяц. Локальная сеть по-прежнему работает.",
    hoursUsedBodyReset:
      "Вы использовали часы удалённого просмотра по своему тарифу за этот месяц. Они обновятся {{date}}. Локальная сеть по-прежнему работает.",
    probableTitle: "Удалённый просмотр недоступен",
    probableBody:
      "Возможно, аккаунт этого компьютера израсходовал 30 бесплатных минут удалённого просмотра в этом месяце или не выполнил вход в Amble. Владелец аккаунта может перейти на Premium, чтобы продолжить.",
    upgrade: "Перейти на Premium",
    dismiss: "Закрыть",
    code: "Код: {{code}}",
    selfConnect: "Настроить собственное подключение",
    selfConnectAccessibility: "Прочитать, как подключиться без ретранслятора Amble",
  },
  uk: {
    desktopOffNetwork:
      "Віддалений робочий стіл поза вашою локальною мережею доступний у Amble Premium і вище. Підключіться з тієї самої мережі або підвищте тариф комп’ютера.",
    desktopOffNetworkWithoutPurchases:
      "Віддалений робочий стіл поза вашою локальною мережею недоступний на тарифі цього комп’ютера. Ви й далі можете підключатися через локальну мережу.",
    localOnlyTitle: "Віддалений перегляд доступний у Premium і вище",
    localOnlyBody:
      "Віддалений перегляд поза локальною мережею доступний в Amble Premium і вище. Локальна мережа, як і раніше, працює. Підключіться з тієї самої мережі або підвищіть тариф комп’ютера.",
    localOnlyBodyWithoutPurchases:
      "Віддалений перегляд поза локальною мережею недоступний на тарифі цього комп’ютера. Локальна мережа, як і раніше, працює.",
    unavailableWithoutPurchases:
      "Віддалений перегляд недоступний. Перевірте вхід в обліковий запис і залишок часу на комп’ютері або підключіться через локальну мережу.",
    exhaustedWithoutPurchases:
      "Час віддаленого перегляду для облікового запису цього комп’ютера цього місяця вичерпано. Ви й далі можете підключатися через локальну мережу.",
    exhaustedWithoutPurchasesReset:
      "Час віддаленого перегляду для облікового запису цього комп’ютера цього місяця вичерпано. Він оновиться {{date}}. Ви й далі можете підключатися через локальну мережу.",
    exhaustedTitle: "Час віддаленого перегляду вичерпано",
    exhaustedBody:
      "Ви використали 30 хвилин віддаленого перегляду цього місяця. Перейдіть на Premium, щоб продовжити.",
    exhaustedBodyReset:
      "Ви використали 30 хвилин віддаленого перегляду цього місяця. Час оновиться {{date}}, або перейдіть на Premium, щоб продовжити.",
    ownerBody:
      "Час віддаленого перегляду для облікового запису цього комп’ютера вичерпано цього місяця. Власник облікового запису може перейти на Premium, щоб продовжити.",
    hoursUsedTitle: "Години віддаленого перегляду за цей місяць закінчилися",
    hoursUsedBody:
      "Ви використали години віддаленого перегляду за своїм тарифом за цей місяць. Локальна мережа й далі працює.",
    hoursUsedBodyReset:
      "Ви використали години віддаленого перегляду за своїм тарифом за цей місяць. Вони оновляться {{date}}. Локальна мережа й далі працює.",
    probableTitle: "Віддалений перегляд недоступний",
    probableBody:
      "Можливо, обліковий запис цього комп’ютера вичерпав 30 безкоштовних хвилин віддаленого перегляду цього місяця або не ввійшов у Amble. Власник облікового запису може перейти на Premium, щоб продовжити.",
    upgrade: "Перейти на Premium",
    dismiss: "Закрити",
    code: "Код: {{code}}",
    selfConnect: "Налаштувати власне підключення",
    selfConnectAccessibility: "Прочитати, як підключитися без ретранслятора Amble",
  },
  "zh-CN": {
    desktopOffNetwork:
      "本地网络之外的远程桌面适用于 Amble Premium 及以上套餐。请在同一网络下连接，或升级此电脑的套餐。",
    desktopOffNetworkWithoutPurchases:
      "此电脑的套餐不支持在本地网络之外使用远程桌面。您仍可通过本地网络连接。",
    localOnlyTitle: "远程查看需要 Premium 及以上套餐",
    localOnlyBody:
      "本地网络之外的远程查看在 Amble Premium 及以上套餐中提供。本地网络仍可使用。请从同一网络连接，或升级这台电脑的套餐。",
    localOnlyBodyWithoutPurchases: "这台电脑的套餐不提供本地网络之外的远程查看。本地网络仍可使用。",
    unavailableWithoutPurchases:
      "远程查看不可用。请检查电脑上的登录状态和剩余时间，或通过本地网络连接。",
    exhaustedWithoutPurchases: "此电脑账户本月的远程查看时间已用完。您仍可通过本地网络连接。",
    exhaustedWithoutPurchasesReset:
      "此电脑账户本月的远程查看时间已用完。时间将于 {{date}} 重置。您仍可通过本地网络连接。",
    exhaustedTitle: "远程查看时间已用完",
    exhaustedBody: "本月 30 分钟的远程查看时间已用完。升级到 Premium 即可继续。",
    exhaustedBodyReset:
      "本月 30 分钟的远程查看时间已用完。将于 {{date}} 重置，或升级到 Premium 继续使用。",
    ownerBody: "此电脑账户本月的远程查看时间已用完。账户所有者可以升级到 Premium 继续使用。",
    hoursUsedTitle: "本月远程查看时长已用完",
    hoursUsedBody: "您已用完套餐本月的远程查看时长。本地网络仍可使用。",
    hoursUsedBodyReset: "您已用完套餐本月的远程查看时长。将于 {{date}} 重置。本地网络仍可使用。",
    probableTitle: "无法使用远程查看",
    probableBody:
      "此电脑的账户本月的 30 分钟免费远程查看时间可能已用完，或未登录 Amble。账户所有者可以升级到 Premium 继续使用。",
    upgrade: "升级到 Premium",
    dismiss: "关闭",
    code: "代码：{{code}}",
    selfConnect: "设置你自己的连接",
    selfConnectAccessibility: "阅读如何不使用 Amble 中继进行连接",
  },
};
