import { fileSearchResources } from "./file-search";
import { computerUseBotsResources } from "./computer-use-bots";
import { chatHistoryResources } from "./chat-history";
import { attachmentReaderResources } from "./attachment-reader";
import { botsComputerPaneResources } from "./bots-computer-pane";
import { botsApprovalCardResources } from "./bots-approval-card";
import { botsHandoffCardResources } from "./bots-handoff-card";
import { botsHandoffRulesResources } from "./bots-handoff-rules";
import { botsPetsResources } from "./bots-pets";
import { botsPersonMemoryResources } from "./bots-person-memory";
import { botsCheckInsResources } from "./bots-check-ins";
import { botsReviewDelegateResources } from "./bots-review-delegate";
import { activityAnswerResources } from "./activity-answer";
import { chatExportResources } from "./chat-export";
import { botsAppMemoryResources } from "./bots-app-memory";
import { botsAskLogResources } from "./bots-ask-log";
import { botsGenerativeResources } from "./bots-generative";
import { botsLiveVoiceResources } from "./bots-live-voice";
import { botsRoomTranscriptResources } from "./bots-room-transcript";
import { botsTrackingResources } from "./bots-tracking";
import { botsHermesResources } from "./bots-hermes";
import { agUiSettingsResources } from "./ag-ui-settings";
import { eventTriggersResources } from "./event-triggers";
import { botsPresetsResources } from "./bots-presets";
import { connectorsResources } from "./connectors";
import { botsLearningResources } from "./bots-learning";
import { botsTeachResources } from "./bots-teach";
import { agentBrowserPreviewResources } from "./agent-browser-preview";
import { agentDesktopPreviewResources } from "./agent-desktop-preview";
import { browserAgentAccessResources } from "./browser-agent-access";
import { browserPressGuardResources } from "./browser-press-guard";
import { browserPageResources } from "./browser-page";
import { botsKnowledgeResources } from "./bots-knowledge";
import { botsSettingsResources } from "./bots-settings";
import { botsStandingResources } from "./bots-standing";
import { workspaceCleanupResources } from "./workspace-cleanup";
import { byocEnglish } from "./amble-cloud";
import { scheduleRunOnResources } from "./schedule-run-on";
import { setupWalkthroughResources } from "./setup-walkthrough";
import { botsActionsResources } from "./bots-actions";
import { ambleHelperResources } from "./amble-helper";
import { dependencyAlertsResources } from "./dependency-alerts";
import { publicLinkResources } from "./public-links";
// Amble additions to the es catalog, kept apart from the base resource
export const esLocalePorted = {
  botsComputerPane: botsComputerPaneResources["es"],
  computerUseBots: computerUseBotsResources["es"],
  botsApprovalCard: botsApprovalCardResources["es"],
  botsHandoffCard: botsHandoffCardResources["es"],
  botsHandoffRules: botsHandoffRulesResources["es"],
  botsStanding: botsStandingResources["es"],
  workspaceCleanup: workspaceCleanupResources["es"],
  botsPets: botsPetsResources["es"],
  chatHistory: chatHistoryResources["es"],
  attachmentReader: attachmentReaderResources["es"],
  botsPersonMemory: botsPersonMemoryResources["es"],
  botsCheckIns: botsCheckInsResources["es"],
  botsReviewDelegate: botsReviewDelegateResources["es"],
  chatExport: chatExportResources["es"],
  activityAnswer: activityAnswerResources["es"],
  botsAppMemory: botsAppMemoryResources["es"],
  botsAskLog: botsAskLogResources["es"],
  botsGenerative: botsGenerativeResources["es"],
  botsRoomTranscript: botsRoomTranscriptResources["es"],
  botsLiveVoice: botsLiveVoiceResources["es"],
  botsTracking: botsTrackingResources["es"],
  botCheckpoints: botsHermesResources["es"].checkpoints,
  botCurator: botsHermesResources["es"].curator,
  botImport: botsHermesResources["es"].import,
  scheduleRunOn: scheduleRunOnResources["es"],
  setupWalkthrough: setupWalkthroughResources["es"],
  botsActions: botsActionsResources["es"],
  ambleHelper: ambleHelperResources["es"],
  dependencyAlerts: dependencyAlertsResources["es"],
  publicLinks: publicLinkResources["es"],
  agUiSettings: agUiSettingsResources["es"],
  eventTriggers: eventTriggersResources["es"],
  botsPresets: botsPresetsResources["es"],
  connectors: connectorsResources["es"],
  botsLearning: botsLearningResources["es"],
  botsTeach: botsTeachResources["es"],
  agentBrowserPreview: agentBrowserPreviewResources["es"],
  agentDesktopPreview: agentDesktopPreviewResources["es"],
  browserAgentAccess: browserAgentAccessResources["es"],
  browserPressGuard: browserPressGuardResources["es"],
  browserPage: browserPageResources["es"],
  botsKnowledge: botsKnowledgeResources["es"],
  botsSettings: botsSettingsResources["es"],
  helpCenter: {
    browseTopics: "Explorar temas",
    allTopics: "Todos los temas",
    expandAll: "Expandir respuestas",
    collapseAll: "Contraer respuestas",
    articleCount: "Artículos: {{count}}",
    results: "Resultados: {{count}}",
    noResultsHint: "Prueba una función o acción, como conectar, vista previa, modelo o publicar.",
    recovery: "Si necesitas ayuda",
    englishDetails:
      "Las guías detalladas están disponibles en inglés. Se conservan las respuestas traducidas existentes.",
    categories: {
      bot: "Bots y Spaces",
      start: "Primeros pasos",
      connections: "Ordenadores y acceso",
      projects: "Proyectos y espacios de trabajo",
      agents: "IA y agentes",
      apps: "Vistas previas, compartir y publicar",
      files: "Archivos, Git y terminales",
      activity: "Actividad y programaciones",
      settings: "Ajustes y complementos",
      recovery: "Solución de problemas y soporte",
    },
    articles: {
      bot: {
        title: "Inicia una conversación con un especialista de Bots",
        text: "Bots son los agentes siempre activos de Amble: dale una tarea a un agente y repartirá el trabajo y lo gestionará automáticamente en segundo plano. La página Bots también es la vista de especialistas y documentos de Amble. Un especialista mantiene su identidad, instrucciones y referencias autorizadas separadas de la tarea que escribes.",
        steps: [
          "Abre Bots desde la navegación principal y elige un especialista en BOTS. Su compositor de inicio usa el equipo seleccionado y las opciones de modelo/perfil disponibles.",
          "Usa el signo más de la fila del especialista o Nuevo chat en línea para iniciar el borrador de la siguiente conversación de ese especialista. El signo más junto al encabezado BOTS crea un especialista nuevo y abre sus ajustes.",
          "Da un nombre a un especialista nuevo o sin nombre en sus ajustes antes de iniciar un chat. Revisa sus instrucciones, modelo y referencias sin descartar el borrador actual.",
          "Escribe la solicitud y envíala explícitamente. Las sugerencias y las solicitudes de página preparadas son borradores hasta que las envíes. Chats recientes vuelve a las conversaciones existentes.",
        ],
        recovery:
          "Si el modelo, el equipo o la concesión seleccionados no están disponibles, sigue su guía de configuración o acceso. Cambiar de especialista conserva los borradores y no detiene el trabajo que ya se ejecuta en el host.",
      },
      "bot-settings": {
        title: "Configura un especialista y sus herramientas",
        text: "Los ajustes del especialista definen la guía y los destinos preferidos. Las preferencias del dispositivo no son permisos del host, y elegir un modelo no lo ejecuta.",
        steps: [
          "Abre los ajustes del especialista para editar su nombre, instrucciones, Espacios autorizados y destino predeterminado. Comprueba el especialista seleccionado antes de guardar.",
          "Elige un modelo/perfil directo disponible para ese especialista. Revisa la solicitud de concesión del primer mensaje al crear su conversación canónica.",
          "En los controles de Herramientas de Bots, inspecciona las herramientas registradas y sus decisiones independientes de Activado y Preguntar primero. Gestionar herramientas registradas abre los ajustes de Herramientas existentes del equipo seleccionado.",
        ],
        recovery:
          "La compatibilidad de las herramientas gestionadas depende del proveedor y de la sesión actual del host. Un interruptor guardado o una herramienta detectada no demuestran su aplicación ni establecen una suscripción a eventos. Los permisos normales de shell, red y escritorio del proveedor conservan sus propios controles.",
      },
      spaces: {
        title: "Organiza Espacios y páginas",
        text: "Los Espacios organizan las páginas de Bots y su jerarquía. Las notas locales son datos del dispositivo y permanecen independientes del inicio de sesión en la nube; no se comparten automáticamente con un equipo.",
        steps: [
          "Abre Espacios en Bots y selecciona un Espacio. Usa sus controles existentes de búsqueda, orden y cuadrícula/lista para encontrar una página, o crea una página en la jerarquía deseada.",
          "Abre una página en el editor enfocado. Edita su contenido enriquecido o su código fuente con los controles disponibles, y conserva cualquier aviso de guardado o conflicto antes de salir.",
          "Usa una conversación de página cuando quieras que un agente trabaje con esa página. Revisa las referencias seleccionadas y la solicitud preparada antes de enviar.",
          "Usa la exportación Markdown de la página o la copia de seguridad/importación revisada del dispositivo en los ajustes de Bots cuando necesites una copia. Los datos importados del dispositivo no transmiten acceso al host.",
        ],
        recovery:
          "Si falla el guardado, mantén el editor abierto y usa su reintento, exportación o recuperación de conflictos. Una página local visible no demuestra que un equipo la haya recibido.",
      },
      "bot-pages": {
        title: "Vincula un Espacio y comparte una página",
        text: "Vincular un Espacio crea metadatos vacíos del Espacio en el equipo seleccionado. Solo Compartir transfiere una página de forma explícita; después, los borradores locales y las versiones del equipo pueden diferir.",
        steps: [
          "Usa la acción de vinculación con el equipo del Espacio y verifica el equipo y el Espacio deseados. Las acciones del host requieren conexión y acceso actual.",
          "Elige explícitamente la acción Compartir de la página cuando quieras transferirla. Revisa la página y cualquier concesión de lectura/escritura a través del propietario existente.",
          "Cuando entren en conflicto las versiones del dispositivo y del equipo, abre la comparación, inspecciona ambos borradores y confirma la versión deseada. Conserva la revisión exacta y la asociación de Espacio que muestra la revisión.",
          "Revisa las propuestas de página del agente antes de aprobar cambios. Una respuesta de revisión perdida o agotada debe inspeccionarse mediante su identidad de recuperación conservada, no reproducirse como una edición nueva.",
        ],
        recovery:
          "Actualizar conserva los borradores locales sin guardar. Una lectura sin conexión o denegada no demuestra que se haya eliminado una página compartida. Vuelve a conectar o pregunta al propietario y, después, inspecciona las versiones actuales antes de sobrescribir.",
      },
      "bot-knowledge": {
        title: "Revisa memorias y propuestas de aprendizaje",
        text: "La utilidad Memoria e investigación de Bots muestra el conocimiento autorizado para la conversación seleccionada. Las memorias y las preferencias de aprendizaje son límites superiores; el host posee el acceso y la ejecución reales.",
        steps: [
          "Abre Memoria e investigación y selecciona el equipo, la conversación y el especialista deseados. Comprueba el contexto exacto antes de leer o editar una memoria.",
          "Usa acciones explícitas de editar, guardar o recuperar memoria. Recuperar prepara una solicitud sin enviar; no envía un mensaje en silencio.",
          "Revisa las pruebas de aprendizaje capturadas y la propuesta inmutable antes de aprobar una memoria o habilidad. Abrir un resumen de proyecto o una revisión de importación de habilidades no lo guarda ni lo instala.",
          "Usa los controles existentes Guardar, Previsualizar y Aplicar del propietario del destino. Publicar una habilidad aprobada es una acción revisada distinta de recopilar pruebas.",
        ],
        recovery:
          "Ante revisiones desactualizadas, pérdida de acceso o una escritura incierta, conserva el borrador e inspecciona el estado actual del host antes de reintentar. Activar el aprendizaje más tarde no incorpora retroactivamente el historial anterior.",
      },
      "bot-research": {
        title: "Run or prepare Bots research",
        text: "La investigación conserva la pregunta, los registros de fuentes citadas, las limitaciones y el resultado real junto con la conversación seleccionada. Abrir Investigación no inicia ningún modelo, servicio de búsqueda ni monitorización.",
        steps: [
          "Abre Memoria e investigación > Investigación. Escribe la pregunta y revisa las consultas públicas, las URL de origen y la aceptación de memoria.",
          "Donde se admita el ejecutor dedicado, selecciona su modelo de investigación apto y un servicio de búsqueda registrado existente. Esta elección es independiente del modelo de chat habitual del especialista.",
          "Usa Ejecutar explícitamente, o Preparar en el chat para preparar una solicitud sin enviar mediante la conversación existente. Gestionar servicio de búsqueda abre el propietario normal de configuración de Herramientas del host.",
          "Lee el resumen capturado, los títulos/URL/extractos de las fuentes, las limitaciones y el resultado parcial, fallido o cancelado. Las referencias de fuentes son pruebas informadas, no una garantía independiente de que cada afirmación sea correcta.",
        ],
        recovery:
          "Si la búsqueda nativa no está disponible, usa las URL públicas explícitas ofrecidas o la guía de configuración. La detección de herramientas por sí sola no crea una suscripción a eventos continua ni un servicio de monitorización. Los resultados desconocidos se inspeccionan; no se vuelven a ejecutar automáticamente en otro modelo.",
      },
      tools: {
        title: "Elige Herramientas o Herramientas del espacio de trabajo",
        text: "La superficie de ajustes Herramientas separa las herramientas MCP del ámbito del equipo de las Herramientas del espacio de trabajo nativas. Sus paneles con búsqueda tienen listas, búsqueda y expansión independientes.",
        steps: [
          "Abre Configuración > equipo seleccionado > IA y agentes > Herramientas. Revisa las herramientas registradas guardadas, el Diagnóstico de conexión y el Registro de herramientas del equipo encima de los paneles de detección.",
          "Usa el panel Herramientas para una conexión MCP ofrecida o una configuración personalizada/pegada. Agregar abre el editor existente; revisa la configuración, la compatibilidad del proveedor y la confianza antes de guardar.",
          "Usa Herramientas del espacio de trabajo para Tareas, Tablero, Entornos y Limpieza nativos donde el host los admita. Selecciona explícitamente un espacio de trabajo permitido; esta selección no cambia tu espacio de trabajo activo.",
          "Busca o contrae cualquiera de los paneles de forma independiente. Agregar en Herramientas del espacio de trabajo abre su formulario existente de conexión, estado o receta; no guarda, ejecuta un comando ni concede acceso.",
        ],
        recovery:
          "La configuración MCP del agente no establece una conexión nativa con Jira/Linear. Los hosts sin conexión, denegados y no compatibles tienen recuperaciones distintas; usa el estado que muestra la función real.",
      },
      tasks: {
        title: "Usa Tareas de Jira o Linear",
        text: "Tareas nativo usa las conexiones guardadas de Jira o Linear del equipo seleccionado. Es independiente de la configuración MCP de solo lectura de un agente, y la selección de proyecto/equipo del proveedor permanece dentro de Tareas.",
        steps: [
          "Abre Herramientas del espacio de trabajo > Tareas donde se ofrezca. Usa Agregar para abrir el formulario existente de conexión nativa y completa su configuración explícita y su flujo de guardado.",
          "Cuando el host esté en línea, tu acceso de gestión/escritura cumpla los requisitos y haya una fuente nativa de Jira o Linear configurada, abre Tareas desde el menú + del espacio de trabajo o el panel de pestaña Nueva en cualquiera de los dos modos de interfaz.",
          "Elige la fuente y el proyecto/equipo del proveedor en Tareas. Lee la lista de incidencias y sus detalles y, después, revisa cualquier acción de crear, editar, cambiar de estado o vincular incidencia antes de enviarla.",
          "Para una operación pendiente o incierta del proveedor, inspecciona el diario de operaciones conservado y su recuperación. No crees incidencias ni conexiones duplicadas para sustituir un resultado desconocido.",
        ],
        recovery:
          "Las fuentes tienen actualmente el ámbito del equipo; Amble no infiere una conexión de proyecto a gestor de tareas desde el espacio de trabajo actual. Si Tareas no aparece, comprueba los metadatos de la fuente nativa, la capacidad del host, la conexión y los permisos.",
      },
      board: {
        title: "Planifica el trabajo con el Tablero del espacio de trabajo",
        text: "El Tablero registra el estado de planificación manual del proyecto. El estado o la nota de progreso de una tarjeta no demuestran que un agente, script, test o tarea vinculada haya terminado.",
        steps: [
          "Abre Herramientas del espacio de trabajo > Tablero del espacio de trabajo para el espacio/proyecto deseado. Usa Agregar para enfocar el formulario existente Agregar estado cuando quieras una columna nueva.",
          "Usa el estado de una tarjeta, Mover arriba/Mover abajo, la nota de progreso y los controles Abrir. Sin asignar conserva su nota de progreso guardada cuando una tarjeta no tiene columna de estado.",
          "Usa las acciones explícitas Cambiar nombre, Mover a la izquierda/derecha o Eliminar columna. Eliminar un estado no vacío requiere seleccionar un estado de reemplazo.",
          "Si se admite, activa Vincular actualizaciones de tareas y elige Comprobar tareas vinculadas. Elige una transición y confirma su revisión antes de Actualizar tarea vinculada; cambiar solo una columna del tablero no realiza esa transición del proveedor.",
        ],
        recovery:
          "Si hay un conflicto de revisión, conserva tu nota local y revisa la instantánea actualizada del host antes de volver a guardar. Una actualización fallida de una tarea vinculada deja el estado del tablero sin cambios.",
      },
      environments: {
        title: "Revisa y ejecuta una receta de entorno del espacio de trabajo",
        text: "Entornos gestiona una receta explícita del espacio de trabajo y su tiempo de ejecución. Requiere la capacidad actual del host y autoridad de gestión/escritura; abrir el panel por sí solo no aprovisiona nada.",
        steps: [
          "Abre Herramientas del espacio de trabajo > Entorno de desarrollo para el equipo, proyecto y espacio de trabajo deseados. Agregar muestra el editor de recetas existente.",
          "Edita y valida la receta JSON real, guárdala a través de su propietario y solicita una revisión del comando. Editar invalida la revisión anterior; un JSON no válido no puede enviar una receta válida anterior.",
          "Lee el comando revisado exacto y usa Ejecutar comando revisado solo cuando quieras su efecto. La revisión en sí no ejecuta nada.",
          "Usa las acciones explícitas Conectar o Abrir espacio de trabajo del entorno tras un resultado confirmado del tiempo de ejecución. Las conexiones guardadas de Amble y la revisión de autenticación/clave de host SSH conservan sus propietarios existentes.",
        ],
        recovery:
          "Si se pierde la respuesta, Actualiza e inspecciona el tiempo de ejecución. Reintentar la entrega del comando revisado reutiliza la identidad de revisión/operación original cuando se ofrece; Destruir conserva su confirmación destructiva. No inicies automáticamente un Crear de reemplazo.",
      },
      cleanup: {
        title: "Revisa la limpieza del espacio de trabajo",
        text: "La limpieza del espacio de trabajo analiza y revisa candidatos a través de su propietario existente en el host. Una lista de candidatos no es permiso para archivar o eliminar trabajo activo.",
        steps: [
          "Abre Herramientas del espacio de trabajo > Limpieza del espacio de trabajo para el proyecto deseado. Comprueba el equipo, el proyecto y los motivos de protección actuales.",
          "Ejecuta el análisis ofrecido, inspecciona los detalles de los candidatos y selecciona solo el trabajo que quieras limpiar.",
          "Revisa los efectos propuestos exactos y completa la confirmación de archivo existente. Conserva el trabajo activo, los borradores y los recursos protegidos con sus propietarios existentes.",
        ],
        recovery:
          "Si cambian el ámbito, el acceso o el estado de los candidatos, actualiza y revisa de nuevo. Limpieza tiene una acción Abrir en lugar de un formulario Agregar, y no es un flujo automático de fusión ni de eliminación de ramas.",
      },
      overview: {
        title: "Cómo funciona Amble",
        text: "Amble conecta el trabajo del proyecto, las conversaciones con IA y las apps en vivo. Un equipo aloja los archivos y los procesos; un dispositivo conectado muestra el trabajo que su propietario te ha permitido usar.",
        steps: [
          "Empieza en Proyectos. Elige un equipo y, después, un proyecto o una app compartida. Comprueba el nombre del equipo antes de abrir o cambiar trabajo.",
          "Abre un espacio de trabajo para mantener juntas una conversación y sus vistas de apoyo. En escritorio, la app y la conversación pueden aparecer una al lado de la otra; los diseños compactos ofrecen una forma de cambiar entre ellas.",
          "Pide un cambio a un agente, usa un terminal o inicia una vista previa de la app. Son acciones distintas: abrir un proyecto o leer la Ayuda no inicia un agente ni una app.",
          "Revisa el resultado antes de compartir una invitación o publicar una versión. Un proceso en ejecución por sí solo no demuestra que una app funcione.",
        ],
        recovery:
          "¿Eres nuevo en Amble? Abre el recorrido opcional de abajo. Puedes cerrarlo y volver a tu trabajo; las elecciones explícitas de configuración las gestionan sus ajustes existentes.",
      },
      navigation: {
        title: "Oriéntate en Amble",
        text: "Proyectos es el lugar para encontrar proyectos y apps compartidas. Actividad te ayuda a volver al trabajo que necesita atención. Configuración distingue este dispositivo de un equipo seleccionado.",
        steps: [
          "Usa la búsqueda de Proyectos y sus filtros de equipo o proyecto para encontrar trabajo. Si falta un elemento guardado, comprueba los filtros y la vista de trabajo archivado antes de crear otro proyecto.",
          "Abre la conversación, la app o la pestaña de apoyo de un espacio de trabajo. En Simplificada, abre Herramientas de desarrollo para controles avanzados del espacio de trabajo; Completa mantiene más controles visibles.",
          "En un teléfono, usa el menú principal para volver a Proyectos y las acciones Archivos o herramientas del espacio de trabajo para las vistas de apoyo. La vista previa de la app tiene su propio regreso a Agente.",
          "Usa el menú ? para Ayuda, notas de la versión, diagnósticos y notificación de problemas. Los atajos de teclado aparecen en los dispositivos que los admiten.",
        ],
        recovery:
          "Cambiar de vista no significa detener su trabajo. Usa la acción de detener propia de la app, el agente o el terminal cuando quieras terminarlo.",
      },
      interface: {
        title: "Choose Simplified or Full",
        text: "Configuración > Apariencia > Interfaz cambia cuánto detalle del espacio de trabajo se muestra en este dispositivo. No concede acceso de desarrollo ni cambia los permisos del equipo conectado.",
        steps: [
          "Elige Simplificada para pasar de Proyectos a la conversación, la vista previa y el uso compartido, con las herramientas de desarrollo disponibles mediante un desplegable.",
          "Elige Completa para el espacio de trabajo más denso y sus herramientas de apoyo visibles. Ambas presentaciones usan los mismos destinos de publicación compatibles con el host.",
          "Usa Apariencia y Diseño para ajustar la interfaz, el ancho del contenido y las preferencias de paneles. Las elecciones guardadas pertenecen a sus controles de ajustes existentes.",
        ],
        recovery:
          "Una acción que falta puede requerir un equipo conectado, una capacidad aplicable o un permiso. Cambiar la Interfaz no puede suplir esos requisitos.",
      },
      account: {
        title: "¿Necesito una cuenta de Amble?",
        text: "El trabajo local y las conexiones directas existentes a equipos se pueden usar sin una cuenta de Amble. Una cuenta de Amble y una cuenta de proveedor de IA tienen propósitos distintos.",
        steps: [
          "En una instalación nueva, usa las opciones de inicio de sesión disponibles o elige Continuar sin cuenta. Puedes volver a los ajustes de cuenta más tarde.",
          "Gestiona tu cuenta de Amble en Configuración > Cuenta. Tras iniciar sesión con correo, selecciona los equipos que quieras emparejar y usa Emparejar y continuar, o Continuar sin un emparejamiento nuevo.",
          "Configura el inicio de sesión o la clave de un proveedor de programación en los ajustes IA y agentes del equipo seleccionado. Iniciar sesión en Amble no inicia sesión en todos los proveedores de IA.",
        ],
        recovery:
          "Los servicios respaldados por la cuenta pueden tener sus propios requisitos de inicio de sesión y plan. Si el servicio de cuenta no está disponible, usa el trabajo local compatible y la recuperación que muestre ese servicio.",
      },
      walkthrough: {
        title: "Abre o cierra el recorrido opcional",
        text: "El recorrido es una introducción y guía de configuración opcionales. Está disponible en Ayuda y en Configuración > Soporte > Acerca de > Abrir guía.",
        steps: [
          "Elige Recorrido opcional abajo cuando quieras orientación. La primera sesión en Proyectos también puede ofrecer ¿Necesitas una guía? Mostrar esa oferta no abre la guía.",
          "Lee las lecciones a tu ritmo. La conexión, los permisos, el nombre del equipo y la configuración del agente usan sus controles existentes cuando corresponde.",
          "Elige Saltar al vídeo para llegar a la lección final si se ofrece. La reproducción de vídeo es explícita y las instrucciones escritas siguen disponibles.",
          "Elige Cerrar guía para salir, o Abrir Amble al final para volver mediante el inicio normal de Proyectos o del trabajo seleccionado.",
        ],
        recovery:
          "Si la guía no se puede cargar, usa su acción Reintentar o Cerrar guía. Cerrar no deshace las elecciones de configuración que guardaste explícitamente.",
      },
      connect: {
        title: "Conecta un equipo",
        text: "Conecta el equipo que tiene el proyecto o la app que quieres usar. Una entrada guardada de equipo es distinta de una conexión que funciona ahora.",
        steps: [
          "En Proyectos, elige Conectar o Agregar un equipo. Elige uno de los métodos de conexión disponibles en este dispositivo.",
          "Sigue el flujo de emparejamiento, dirección o invitación de ese método. Confirma el equipo deseado antes de aceptar un emparejamiento o una solicitud de acceso.",
          "Después de conectar, elige un proyecto permitido o una app compartida. El emparejamiento por sí solo no concede edición de proyectos, terminales ni control de todo el escritorio.",
        ],
        recovery:
          "Si el equipo está desconectado, abre Amble allí y comprueba sus ajustes de conexión y su red. Mantén la conexión guardada mientras investigas; una desconexión temporal no exige eliminarla.",
      },
      "connection-methods": {
        title: "Elige un método de conexión",
        text: "El flujo Conectar ofrece los métodos compatibles con tu dispositivo y el equipo seleccionado. La disponibilidad puede variar entre escritorio, teléfono y navegador.",
        steps: [
          "Para un equipo cercano, usa el flujo ofrecido de detección en la red local o de dirección directa. Mantén ambos dispositivos en una red que les permita alcanzarse.",
          "Para una invitación, abre el enlace proporcionado o escanea su código QR y completa la confirmación mostrada. Las invitaciones conceden solo el acceso que describe su propietario.",
          "Para un equipo de la cuenta, inicia sesión en la cuenta deseada y selecciona los equipos que quieres emparejar. Un fallo de emparejamiento sigue disponible para reintentar.",
          "Usa una opción avanzada de socket, tubería o SSH solo cuando el dispositivo actual la ofrezca y tengas el destino correcto. Son métodos de conexión, no concesiones de permisos.",
        ],
        recovery:
          "Un método de detección no compatible es distinto de una búsqueda que no encontró equipos. Sigue la limitación mostrada y elige otro método compatible.",
      },
      reconnect: {
        title: "Reconecta un equipo desconectado",
        text: "Un equipo desconectado no puede proporcionar datos actualizados del proyecto, vídeo de la app ni respuestas del agente. Las entradas guardadas pueden seguir mostrando su última información conocida.",
        steps: [
          "Comprueba el nombre del equipo y el estado de la conexión en Proyectos o en Configuración > Conexiones del equipo seleccionado.",
          "Asegúrate de que Amble se ejecuta en el equipo, de que no está suspendido y de que ambos extremos tienen acceso a la red. Vuelve a conectar con la acción disponible de la conexión guardada.",
          "Si cambió una red, una dirección o una ruta de retransmisión, revisa los detalles de la conexión guardada. Usa el reintento o la guía de conexión del error antes de crear otro emparejamiento.",
          "Cuando vuelvas a conectar, actualiza la vista afectada y confirma su estado. Una conexión recuperada no demuestra por sí sola que una vista previa detenida o una tarea fallida se hayan reiniciado.",
        ],
        recovery:
          "Si se revocó el acceso, reconectar no puede restaurarlo. Pide al propietario del equipo o de la app el nuevo acceso adecuado.",
      },
      viewer: {
        title: "¿Qué puede hacer un visor de solo app?",
        text: "El acceso de solo app te permite usar apps compartidas explícitamente. No proporciona archivos de código, agentes, terminales, ajustes del host ni acceso a todo el escritorio.",
        steps: [
          "Abre una app compartida desde Proyectos o canjea la invitación Compartir app del propietario.",
          "Usa los controles de entrada y navegación disponibles de la app. El acceso de solo app no incluye archivos de código, agentes, terminales, ajustes del host ni acceso a todo el escritorio.",
          "Si necesitas editar un proyecto o usar el chat del agente, pide al propietario del equipo acceso de desarrollo a ese proyecto.",
        ],
        recovery:
          "Si la app desaparece o se deniega el acceso, pide a su propietario que compruebe el uso compartido y la disponibilidad de la vista previa. Cambiar la Interfaz y otro emparejamiento no amplían una concesión de solo app.",
      },
      access: {
        title: "Entiende el acceso de propietario, desarrollador y app",
        text: "La conexión, el emparejamiento y la autorización son independientes. El equipo toma las decisiones de acceso, incluidos los proyectos y las apps compartidas que puede usar un dispositivo.",
        steps: [
          "Comprueba que estás conectado al equipo deseado y usando el proyecto o la app compartida deseados.",
          "Para el trabajo de desarrollo, pide al propietario que conceda el acceso necesario al proyecto explícito. Un proyecto permitido no autoriza todas las carpetas del equipo.",
          "Gestiona las invitaciones y el acceso de dispositivos en sus controles existentes de uso compartido y dispositivos de confianza. Confirma el ámbito antes de crear o aceptar una invitación.",
          "Al quitar el acceso, usa la acción de revocar del propietario de la concesión. La revocación termina las sesiones afectadas; es distinto de simplemente cerrar una vista en tu dispositivo.",
        ],
        recovery:
          "Si se deniega una acción, pide al propietario que revise la concesión necesaria. Nunca pegues tokens ni detalles privados de invitaciones en una incidencia pública.",
      },
      project: {
        title: "Elige o agrega un proyecto",
        text: "Un proyecto identifica el código y la app en un equipo concreto. Un espacio de trabajo es un lugar para trabajar dentro de ese proyecto.",
        steps: [
          "En Proyectos, selecciona el equipo y un proyecto que tengas permitido usar. Comprueba ambos nombres antes de editar.",
          "Elige Agregar un proyecto para usar los métodos de carpeta, clonación o importación que ofrezca ese equipo. Selecciona el destino deseado y sigue la validación antes de confirmar.",
          "Abre el proyecto y elige un espacio de trabajo existente, o inicia uno nuevo. Los proyectos, las carpetas y los espacios de trabajo existentes son elecciones distintas.",
        ],
        recovery:
          "Si falta un proyecto, comprueba los filtros de equipo y de Proyectos, el trabajo archivado y el estado de la conexión. Si falta permiso, pide al propietario del equipo en lugar de mover archivos fuera del proyecto aprobado.",
      },
      workspace: {
        title: "Usa conversaciones y vistas de apoyo del espacio de trabajo",
        text: "Un espacio de trabajo mantiene juntas su conversación y sus vistas de apoyo. Su proyecto, equipo y árbol de trabajo determinan qué archivos y procesos afectan las acciones.",
        steps: [
          "Abre el espacio de trabajo desde Proyectos. Comprueba su equipo, proyecto y rama o contexto de árbol de trabajo antes de pedir cambios.",
          "Usa el menú de pestañas o de herramientas existente del espacio de trabajo para abrir Archivos, Cambios, un terminal, la vista previa o un panel de plugin disponible.",
          "En una pantalla ancha, organiza las vistas de apoyo junto a la conversación. En pantallas compactas, cambia de vista y usa sus controles de regreso para volver.",
          "Antes de cerrar o detener algo, distingue un panel de conversación de su agente en ejecución, y una pestaña de terminal de su proceso. Sigue la confirmación mostrada cuando hay trabajo activo.",
        ],
        recovery:
          "Si una vista pertenece a otro equipo u otro espacio de trabajo, vuelve al espacio deseado antes de continuar. No interpretes una vista antigua visible como datos recién cargados.",
      },
      "workspace-start": {
        title: "Empieza con Chat, Vista previa o Terminal",
        text: "La pantalla Nueva separa la elección de un modo de inicio de su lanzamiento. Seleccionar un modo o un perfil de terminal no envía un mensaje ni inicia un proceso.",
        steps: [
          "Elige el equipo y el proyecto deseados en la pantalla Nueva y, después, abre el selector de inicio.",
          "Elige Chat para usar el compositor, Vista previa para usar la acción de inicio de la vista previa, o una entrada Terminal para usar el terminal predeterminado o un perfil de CLI configurado.",
          "Para cambiar el perfil de terminal, elige Gestionar perfiles al final de la sección Terminal. Los perfiles pertenecen al equipo seleccionado.",
          "Revisa el destino seleccionado y usa la acción principal explícita del modo. Los errores de configuración y permisos siguen perteneciendo al propietario existente de esa acción.",
        ],
        recovery:
          "Si un modo no está disponible, comprueba las capacidades del host seleccionado y la configuración necesaria. Conserva el borrador del compositor sin terminar mientras resuelves la configuración.",
      },
      archive: {
        title: "Close or archive work",
        text: "Cerrar un panel, archivar trabajo y eliminar archivos del proyecto tienen efectos distintos. Usa la acción que corresponda a lo que quieras detener o quitar.",
        steps: [
          "Usa Cerrar para quitar un panel de conversación abierto cuando quieras cambiar el diseño. El trabajo en curso del agente y sus borradores conservan su propietario existente.",
          "Usa Archivar desde el menú del espacio de trabajo o del agente hijo gestionado para sacarlo de la lista activa. Sigue cualquier confirmación de agente en ejecución antes de aceptar.",
          "Abre el trabajo archivado desde Proyectos para encontrar el trabajo conservado. Comprueba el equipo y los filtros correctos si no aparece de inmediato.",
        ],
        recovery:
          "Lee con atención las confirmaciones destructivas. Archivar no es una fusión de Git, una copia de seguridad del sistema de archivos ni permiso para eliminar una rama o el directorio del proyecto.",
      },
      chat: {
        title: "Pide un cambio a un agente",
        text: "El equipo seleccionado ejecuta el agente de programación y proporciona los proveedores y modelos disponibles. Un mensaje puede compartir contenido seleccionado del proyecto con ese proveedor.",
        steps: [
          "Abre la conversación del proyecto deseado. Describe el resultado que quieres, el contexto relevante y cualquier restricción.",
          "Elige un agente, un modelo y un modo de tarea disponibles. Configura los proveedores que falten en Configuración > IA y agentes del equipo seleccionado.",
          "Revisa los archivos adjuntos y el contexto del proyecto y, después, envía explícitamente. Responde a cualquier solicitud de permiso o aprobación mediante sus controles mostrados.",
          "Lee la respuesta final, inspecciona los archivos modificados y prueba el comportamiento afectado de la app. Un turno de agente completado no es un test superado ni una versión publicada.",
        ],
        recovery:
          "Si una solicitud falla, conserva la conversación y los detalles de diagnóstico. Comprueba la preparación del proveedor, la disponibilidad del modelo, la conexión y la cuota antes de reintentar.",
      },
      ai: {
        title: "Elige software de IA y conexiones de modelos",
        text: "El software de programación, las conexiones de modelos y el enrutamiento son ajustes relacionados pero distintos. Un agente instalado aún necesita una conexión de modelo utilizable.",
        steps: [
          "Abre Configuración > IA y agentes del equipo seleccionado. Usa Software de agentes para inspeccionar las herramientas y los perfiles compatibles.",
          "Usa Conexiones para las cuentas o claves de proveedores. Sigue la configuración de inicio de sesión o clave del proveedor; mantén las credenciales fuera del chat, las capturas y los informes públicos.",
          "Vuelve al compositor y elige un agente y un modelo disponibles. Usa Uso para inspeccionar los informes que el proveedor proporciona realmente.",
        ],
        recovery:
          "Una entrada del catálogo o una credencial guardada no demuestran que la inferencia esté lista. Sigue el error indicado de autenticación, instalación, capacidad o servicio.",
      },
      models: {
        title: "Encuentra modelos y ajustes de enrutamiento",
        text: "El compositor muestra los modelos que ponen a disposición el equipo y el proveedor seleccionados. Los controles de Enrutamiento avanzado pertenecen a los ajustes existentes de IA y agentes.",
        steps: [
          "Abre el selector de modelos y busca en la lista disponible. Comprueba el proveedor, el modelo y cualquier opción de razonamiento o modo compatible antes de enviar.",
          "Si falta un modelo, comprueba la conexión de su proveedor y la selección de modelos habilitados. Un nombre que aparece en un catálogo no establece acceso con tu cuenta.",
          "En Completa, usa Enrutamiento para Proveedores y claves, Modelos y rutas, Actividad y Configuración. Conserva las selecciones explícitas al habilitar más modelos.",
        ],
        recovery:
          "Si falla una ruta o un modelo, usa su error real y sus controles de configuración. No reintentes agregando claves guardadas duplicadas ni publicando credenciales almacenadas.",
      },
      permissions: {
        title: "Responde a las aprobaciones y permisos del agente",
        text: "Un agente puede solicitar aprobación antes de una acción protegida. Leer una solicitud, cambiar la presentación o emparejar un dispositivo no aprueba esa acción.",
        steps: [
          "Lee la acción solicitada y el ámbito de proyecto y equipo. Inspecciona cualquier comando o archivo afectado que proporcione la superficie de aprobación.",
          "Aprueba solo cuando la operación descrita coincida con tu intención, o deniégala y explica en la conversación el cambio necesario.",
          "Usa el propietario de ajustes existente para los cambios de permisos persistentes. Una aprobación puntual y una política guardada pueden tener ámbitos distintos.",
        ],
        recovery:
          "Si un permiso no está disponible para tu dispositivo, pregunta al propietario del equipo. Un control oculto o un agente en ejecución no son prueba de autorización.",
      },
      "task-modes": {
        title: "Elige un modo de tarea",
        text: "Los modos de tarea cambian cómo organiza Amble una solicitud al agente. La disponibilidad de modelos, las aprobaciones, los límites configurados y los permisos del host siguen aplicándose.",
        steps: [
          "Abre el menú de modos de tarea junto al compositor y elige un modo compatible con el equipo y el agente actuales.",
          "Usa Multitarea cuando quieras delegar subtareas útiles a subagentes. También intenta delegar en solicitudes posteriores, respeta un número explícito de trabajadores y reutiliza las asignaciones existentes para los seguimientos.",
          "Si la delegación está bloqueada, inspecciona la herramienta, el permiso o el límite de capacidad indicados y el número de trabajadores confirmado. Los trabajadores solicitados y los que se ejecutan son distintos.",
          "Manager forma parte de la app y se abre desde la barra lateral. No concede permisos de ejecución ni de proveedor.",
        ],
        recovery:
          "Las elecciones guardadas y las conversaciones existentes se conservan. El host sigue decidiendo la capacidad, el permiso y la aprobación.",
      },
      subagents: {
        title: "Follow subagent work",
        text: "Subagentes muestra los hijos creados por el chat actual, incluidos los de otros equipos. No es un directorio de todos los agentes de todos los equipos.",
        steps: [
          "Abre Subagentes en la conversación actual y selecciona un hijo para leer su trabajo. Los equipos desconectados se omiten de esta lista.",
          "Usa la conversación principal para enviar trabajo de seguimiento mediante el propietario de la asignación existente, en lugar de crear una asignación duplicada no relacionada.",
          "Elige Cerrar para el panel de conversación abierto de un hijo cuando solo quieras cambiar el diseño. Elige Archivar para un hijo gestionado cuando quieras archivarlo, y sigue la confirmación de trabajo en ejecución.",
        ],
        recovery:
          "Para un equipo desconectado, usa su conexión guardada y sus controles de recuperación. Cerrar el panel de conversación de un hijo no cancela su trabajo en curso.",
      },
      usage: {
        title: "Entiende el uso y las cuotas",
        text: "Los informes de uso dependen del proveedor y del servicio de cuenta conectados. Los informes, saldos y recuentos de solicitudes restantes que faltan describen cosas distintas.",
        steps: [
          "Abre Uso desde la barra lateral o desde los ajustes IA y agentes del equipo seleccionado. Comprueba a qué cuenta, proveedor y periodo de informe corresponde el valor mostrado.",
          "Compara un plan o una asignación mostrados en Configuración con el uso indicado para la misma cuenta y periodo antes de cambiar de proveedor o modelo.",
          "Si hay un error de cuota o autenticación, sigue la recuperación existente de la cuenta o del proveedor. Una solicitud fallida puede tener un resultado de admisión distinto de una completada.",
        ],
        recovery:
          "Si los informes no están disponibles, vuelve a conectar o usa los controles de cuenta compatibles del proveedor. Nunca infieras la asignación restante a partir de una conversación antigua o de un servicio sin configurar.",
      },
      preview: {
        title: "Inicia y usa una vista previa de la app",
        text: "Una vista previa ejecuta la app configurada del proyecto en su equipo y permite que un dispositivo autorizado interactúe con ella. Los ciclos de vida del agente y de la app son independientes.",
        steps: [
          "Abre el proyecto o espacio de trabajo deseado, elige su acción App o de vista previa y usa Iniciar vista previa cuando se ofrezca.",
          "Sigue la guía de configuración que falte para revisar los comandos de inicio y el destino de la app. Iniciar un proceso no garantiza que la app esté lista.",
          "Usa la app cuando la vista previa indique que está disponible. En escritorio, el inicio de la vista previa puede colocar la app y sus terminales de inicio junto a la conversación.",
          "Detén la app con sus controles de vista previa o detén el agente con sus controles de conversación, según el trabajo que quieras terminar.",
        ],
        recovery:
          "Si el inicio falla, inspecciona el terminal de inicio y el reintento o la guía de configuración del error. Los visores de solo app deben pedir al propietario que inicie o repare la app compartida.",
      },
      "preview-controls": {
        title: "Navega por los controles de la app y de la vista previa",
        text: "La presentación de la vista previa, la navegación por la app y los controles del proceso tienen efectos distintos. Mantén visible el camino de regreso a tu espacio de trabajo al cambiar la presentación.",
        steps: [
          "Usa los controles App y Agente para moverte entre la app y su conversación. En móvil, selecciona apps desde Proyectos o el lanzador.",
          "Abre la gestión de la vista previa con su icono de llave para ver las acciones disponibles de la app actual. Usa los controles existentes de inicio, detención o destino solo cuando quieras esos efectos.",
          "Si los controles Atrás y Adelante del navegador están disponibles, actívalos en las opciones de la vista previa. Mostrar los controles de navegación no requiere reiniciar la app.",
          "En las vistas previas nativas de app, usa los controles disponibles de Herramientas del espacio de trabajo, captura de pantalla y actividad. El acceso de solo app conserva sus controles restringidos.",
        ],
        recovery:
          "Si la entrada o el contenido dejan de actualizarse, comprueba la conexión de la vista previa y el estado del acceso antes de recargar. Evita descartar la entrada sin guardar de la app mientras investigas.",
      },
      sharing: {
        title: "Comparte una invitación de app",
        text: "Compartir app crea acceso de solo app a la app resuelta. Es distinto de publicar una versión o compartir el sitio web de Amble.",
        steps: [
          "Elige Compartir app en el proyecto. Comprueba el equipo, la app y el ámbito de solo app antes de crear una invitación.",
          "Crea la invitación explícitamente y, después, envía su enlace o código QR. El destinatario tiene cinco minutos para canjearla; ese plazo no es la duración del acceso concedido.",
          "Mantén el host y la app disponibles para el destinatario. Revisa los dispositivos compartidos y quita el acceso mediante los controles de uso compartido existentes cuando sea necesario.",
        ],
        recovery:
          "Si la acción Compartir app no está disponible, comprueba la preparación de la vista previa, la conexión del equipo y el permiso de uso compartido. Si una invitación caducó, crea una nueva explícitamente.",
      },
      publish: {
        title: "Publica una app o crea una compilación local",
        text: "La publicación prepara una versión para un destino compatible. Un enlace de vista previa, una invitación de app compartida y una versión publicada en tienda o web son resultados distintos.",
        steps: [
          "Abre Publicar en la barra de herramientas del espacio de trabajo, o Más > Publicar en diseños compactos. Simplificada y Completa ofrecen los mismos destinos compatibles con el host.",
          "Comprueba el proyecto, el equipo, el origen seleccionado y el destino. Usa Local para un flujo de compilación local disponible, o elige el destino compatible de tienda, escritorio, web o personalizado que quieras.",
          "Completa la configuración que falte del destino, revisa el efecto de la versión y confirma su acción explícita de publicar o compilar. Los borradores guardados y la configuración del destino permanecen en ese flujo.",
          "Al terminar, inspecciona el artefacto o destino resultante. Que un comando termine o devuelva una URL no verifica por sí solo la disponibilidad pública.",
        ],
        recovery:
          "Si el resultado es desconocido, inspecciona el estado de la versión existente y su recuperación antes de reintentar. Conserva las confirmaciones y los requisitos de permiso de publicación.",
      },
      "remote-desktop": {
        title: "Ve o controla un escritorio remoto",
        text: "Escritorio remoto es independiente de una vista previa de app. Usa el acceso existente del equipo y los permisos del sistema operativo; el uso compartido de solo app no autoriza el escritorio.",
        steps: [
          "Abre la entrada de escritorio remoto del equipo seleccionado si se ofrece, selecciona la pantalla deseada o la puerta de enlace externa guardada y sigue la guía de acceso y permisos.",
          "El visor toma el control cuando el ordenador lo permite. Elige Solo ver para mirar sin enviar entrada. El control, la calidad, el audio y la selección de pantalla conservan sus controles independientes.",
          "Usa Pantalla completa para una vista mayor. En un teléfono, desliza hacia dentro desde cualquiera de los bordes laterales para recuperar los controles ocultos; en un navegador, usa su salida de pantalla completa o el atajo que tengas configurado.",
          "Usa Desconectar al terminar. Revisa los Atajos de teclado para conocer las combinaciones actuales de cierre/pantalla completa en lugar de suponer una combinación fija.",
        ],
        recovery:
          "Si la captura se deniega o aparece en blanco, comprueba el permiso de captura de pantalla/entrada del host y el estado de la sesión. El control de todo el escritorio no amplía los permisos de otros proyectos o agentes.",
      },
      "remote-allowance": {
        title: "Understand remote viewing limits",
        text: "La visualización remota puede estar sujeta a límites de cuenta, tráfico y tiempo. Lee la asignación y la recuperación que indiquen el host y el servicio conectados.",
        steps: [
          "Comprueba si la sesión usa local/IPC, LAN directa o una ruta remota. La política actual de Free reserva tiempo ilimitado para la visualización local/IPC y de LAN directa.",
          "Donde esté activa la asignación remota actualizada, Free incluye 30 minutos por cuenta y mes UTC para vistas previas remotas de apps. Las sesiones simultáneas suman su tiempo y el host debe iniciar sesión. El escritorio remoto fuera de la red local requiere Premium o superior, mientras que el escritorio local y de LAN directa sigue siendo ilimitado.",
          "Los planes de pago eliminan ese límite de tiempo de Free y conservan sus demás cuotas. Comprueba el plan de cuenta real y la disponibilidad del servicio en los controles de membresía existentes.",
        ],
        recovery:
          "Agotar la asignación de visualización termina la visualización, no el emparejamiento, la mensajería ni el trabajo del agente en ejecución. Un host antiguo o un servicio no activado pueden indicar una disponibilidad distinta; sigue su estado real.",
      },
      files: {
        title: "Explora y edita los archivos del proyecto",
        text: "Archivos y Explorador muestran el contenido dentro del ámbito autorizado del proyecto seleccionado. Comprueba el espacio de trabajo y el árbol de trabajo antes de editar.",
        steps: [
          "Abre Archivos o Explorador mediante los controles de herramientas o pestañas del espacio de trabajo. Selecciona un archivo compatible para verlo o usar su editor disponible.",
          "Guarda mediante la acción existente del editor. Conserva los borradores sin guardar al cambiar de vista de apoyo o de diseño.",
          "Si un archivo cambió fuera de tu editor, compara las versiones y elige Recargar o Sobrescribir deliberadamente. Sobrescribir puede reemplazar el cambio externo.",
        ],
        recovery:
          "Si un archivo no está disponible, comprueba la conexión, la autorización y el origen seleccionado. Una carpeta de función o un nombre de archivo visible no son permiso para acceder a rutas fuera del proyecto aprobado.",
      },
      changes: {
        title: "Revisa cambios y conflictos",
        text: "Cambios muestra los cambios de trabajo o preparados del espacio de trabajo seleccionado. Un conflicto requiere inspeccionar las versiones exactas antes de resolverlo.",
        steps: [
          "Abre Cambios desde Explorador o la superficie de GitHub y selecciona el archivo y el lado de trabajo/preparado correspondientes.",
          "Lee el diff antes de preparar, descartar o aplicar una resolución. Usa acciones de línea o fragmento solo cuando el host actual las admita y las ofrezca.",
          "Si hay un conflicto, inspecciona las versiones disponibles en el editor de conflictos y guarda la resolución deseada. Conserva las confirmaciones existentes de sobrescritura y destructivas.",
        ],
        recovery:
          "Si un diff está desactualizado, actualiza la vista del repositorio seleccionado y comprueba su origen. Actualizar no es necesariamente traer cambios del remoto de Git.",
      },
      github: {
        title: "Usa GitHub, ramas y árboles de trabajo",
        text: "La superficie de GitHub prioriza los archivos editados del árbol de trabajo actual. Usa los propietarios existentes del repositorio, la preparación y los permisos del host.",
        steps: [
          "Abre GitHub y comprueba el equipo, el proyecto, el árbol de trabajo y la rama actuales. Usa Cambios para los archivos de trabajo/preparados y, después, prepara los archivos que quieras incluir.",
          "Revisa el conjunto preparado y el mensaje de confirmación antes de usar la acción manual de confirmar. Ese flujo confirma el índice preparado; otras acciones generadas de confirmación pueden tener otro ámbito.",
          "Usa el selector de árboles de trabajo para los espacios de trabajo registrados en este proyecto, y Rama actual para el cambio de rama protegido. Sigue cualquier aviso de stash o restauración antes de cambiar con cambios pendientes.",
          "Usa Historial, Árboles de trabajo y PR/MR para sus vistas respectivas. Abre Herramientas de Git para operaciones avanzadas compatibles de ramas, stash, remotos y otras.",
        ],
        recovery:
          "En un host antiguo sin la capacidad nativa de Herramientas de Git, sigue la guía de actualización o Abrir Cambios en Explorador. No elimines un árbol de trabajo ni una rama solo para arreglar un problema de visualización.",
      },
      terminal: {
        title: "Abre un terminal o un perfil de CLI",
        text: "Un terminal se ejecuta en el equipo seleccionado dentro del contexto aprobado de su espacio de trabajo. Cerrar su vista y terminar su proceso son decisiones distintas.",
        steps: [
          "Abre Terminal desde la pantalla Nueva o el menú de herramientas/pestañas del espacio de trabajo. Elige el terminal predeterminado o un perfil configurado y, después, usa la acción explícita de inicio.",
          "Gestiona los perfiles en Configuración > Terminales del equipo seleccionado. Revisa el perfil y el destino antes de ejecutar comandos.",
          "Comprueba tanto el estado de la conexión del terminal como el estado del proceso. Reconectar una vista de terminal no demuestra que un comando haya funcionado.",
          "Usa los controles existentes de detener o cerrar al terminar y sigue la confirmación del proceso activo.",
        ],
        recovery:
          "Si hay errores de inicio, inspecciona el error real del terminal y la configuración del perfil. La apariencia del terminal es una extensión opcional; el terminal y los perfiles siguen integrados.",
      },
      activity: {
        title: "Encuentra el trabajo que necesita atención",
        text: "Actividad agrupa el trabajo real por atención y progreso, como Necesita tu respuesta, Listo para revisar y En curso. Los procesos de apps y la atención del agente son señales distintas.",
        steps: [
          "Abre Actividad y comprueba el ámbito de equipo/proyecto y los filtros.",
          "Selecciona la conversación correspondiente para leer o responder. Abrir Actividad por sí solo no reconoce todos los elementos.",
          "Revisa el resultado o responde a la solicitud real de aprobación/entrada en esa conversación. Un estado en ejecución no garantiza que la app esté sana ni que la verificación haya pasado.",
        ],
        recovery:
          "Si un estado parece desactualizado, comprueba la conexión del host y los datos más recientes de la conversación. Conserva el trabajo en ejecución mientras diagnosticas una actualización que falta.",
      },
      schedules: {
        title: "Crea o gestiona una programación",
        text: "Las programaciones ejecutan tareas configuradas para un proyecto en un equipo. Dependen de los requisitos existentes del host, del proveedor y de los permisos.",
        steps: [
          "Abre Programaciones y crea o edita una entrada. Selecciona Host antes que Proyecto cuando necesites elegir un equipo y, después, describe la tarea.",
          "Revisa la repetición, la hora y la zona horaria. Para cron personalizado, conserva la expresión exacta y la zona horaria guardada; los cambios de horario de verano pueden afectar a las horas de ejecución locales.",
          "Elige el agente, el modelo y las opciones avanzadas disponibles y, después, guarda explícitamente. Usa la acción existente Ejecutar, Pausar, Editar o Eliminar para una programación guardada.",
        ],
        recovery:
          "Si una ejecución se omite o falla, inspecciona el estado de esa programación, la conectividad del equipo y la preparación del proveedor. No inventes una cadencia de reemplazo mientras solucionas el problema.",
      },
      notifications: {
        title: "Configura las notificaciones en este dispositivo",
        text: "Las preferencias de notificación describen cómo debe avisarte este dispositivo. El permiso del sistema operativo y la disponibilidad de entrega del equipo siguen determinando si puede llegar un aviso externo.",
        steps: [
          "Abre Configuración > Notificaciones en el dispositivo receptor y elige un modo de notificación compatible.",
          "Revisa el permiso del sistema operativo o las limitaciones de entrega por separado de la preferencia elegida. La Actividad puede seguir visible dentro de Amble aunque los avisos externos no estén disponibles.",
          "Usa los controles de sonido y prueba disponibles para comprobar la ruta compatible de este dispositivo. Vuelve a comprobar la conexión del equipo seleccionado si la entrega depende de ella.",
        ],
        recovery:
          "Un modo seleccionado o una prueba local correcta no demuestran que un equipo desconectado pueda entregar un aviso posterior. Sigue la guía indicada de permisos y conexión.",
      },
      "settings-search": {
        title: "Encuentra un ajuste y comprueba su ámbito",
        text: "Configuración separa este dispositivo, tu cuenta, un equipo seleccionado y la configuración del proyecto. Nombres parecidos pueden afectar a ámbitos distintos.",
        steps: [
          "Abre Configuración y busca la función o el control que necesites. Selecciona el resultado para mostrar su destino real, incluido un grupo avanzado contraído cuando corresponda.",
          "Comprueba el nombre del dispositivo o del equipo antes de editar. Un alias local del dispositivo y un nombre para todo el equipo son ajustes distintos.",
          "Usa el comportamiento existente de Guardar, Aplicar o guardado inmediato que muestre ese propietario. La entrada no válida debe corregirse antes de enviarla; conserva los borradores al abrir desplegables.",
        ],
        recovery:
          "Si falta un ajuste, comprueba la compatibilidad de la plataforma, la conexión, el acceso y el desplegable de Interfaz. La disponibilidad del servicio de cuenta no determina si se pueden usar las preferencias locales.",
      },
      plugins: {
        title: "Gestiona plugins y extensiones",
        text: "Los Plugins ejecutables y las Extensiones solo de catálogo son distintos. Una entrada, vista previa o ilustración no demuestran que el código se haya instalado ni que pueda ejecutarse en esta plataforma.",
        steps: [
          "Abre los ajustes Plugins o Extensiones del equipo seleccionado para la capacidad que quieras gestionar.",
          "Revisa el origen, la confianza, la compatibilidad y los requisitos de plataforma antes de usar una acción compatible de instalar o habilitar.",
          "Abre los ajustes de un plugin instalado mediante su entrada existente. Usa los controles de su propietario para desactivarlo o quitarlo, conservando las preferencias retenidas que describa esa función.",
        ],
        recovery:
          "Los clientes de tienda nativos pueden restringir las extensiones ejecutables descargadas. Sigue la limitación real de la plataforma en lugar de tratar una ficha del catálogo como una vía de instalación.",
      },
      marketplace: {
        title: "Explora apps y plantillas de Marketplace",
        text: "Marketplace proporciona metadatos de catálogo, vistas previas y las acciones de instalación u origen compatibles con la plataforma actual. Una vista previa es distinta de tu propio proyecto.",
        steps: [
          "Abre Marketplace y usa sus controles de búsqueda y catálogo para encontrar una app o plantilla. Lee su información de origen y plataforma.",
          "Usa la vista previa disponible para inspeccionar el ejemplo. Usa una acción compatible de agregar, descargar u origen cuando quieras crear tu propia copia.",
          "Para crear un proyecto, elige el equipo y el destino deseados y completa la validación existente. Después, configura e inicia la vista previa de ese proyecto mediante su propietario normal.",
        ],
        recovery:
          "Si no se pueden cargar los datos del catálogo o las imágenes, comprueba la conectividad y el estado indicado. Una ficha visible sin conexión no demuestra que su vista previa remota o descarga esté disponible en ese momento.",
      },
      "terminal-appearance": {
        title: "Customize terminal appearance",
        text: "La apariencia del terminal es una extensión opcional para fuentes, colores, vista previa e importación revisada de Ghostty. Los espacios de trabajo de terminal, los perfiles y el control de procesos siguen integrados.",
        steps: [
          "Si la extensión compatible está instalada, abre Configuración > equipo seleccionado > Plugins > Apariencia del terminal, o su acción del Centro de comandos.",
          "Edita las fuentes y los colores, inspecciona la vista previa y guarda mediante los controles de la extensión. Para la importación de Ghostty, elige un archivo y revisa los valores propuestos antes de aplicar.",
          "Usa Restablecer deliberadamente cuando quieras borrar los cambios de apariencia. Quitar la extensión conserva los cambios guardados localmente en el dispositivo.",
        ],
        recovery:
          "Si la extensión no está o no es compatible, los terminales normales siguen funcionando. Usa la guía de confianza, compatibilidad y plataforma de los plugins para los problemas de instalación.",
      },
      website: {
        title: "Comparte Amble o valora la app",
        text: "Compartir Amble comparte el sitio web público de Amble. No comparte tu proyecto, tus archivos ni una invitación de app.",
        steps: [
          "Abre Configuración > Soporte > Acerca de y elige Compartir Amble.",
          "Elige Compartir enlace para abrir el servicio de compartir del dispositivo, o Copiar enlace para el mensaje preparado y el enlace del sitio. Abrir el menú no realiza ninguna de las dos acciones.",
          "En dispositivos Android o iOS compatibles, usa Valorar Amble para abrir la tienda indicada. La valoración sigue siendo opcional.",
        ],
        recovery:
          "Si compartir no está disponible, elige Copiar enlace. Abrir una hoja de compartir no confirma la entrega; usa Compartir app en el proyecto para invitar a alguien a una app.",
      },
      unavailable: {
        title: "¿Por qué no están disponibles la vista previa o Compartir app?",
        text: "La vista previa y el uso compartido dependen de la conexión del equipo, la preparación de la app, la capacidad compatible y el acceso adecuado. Cada requisito tiene su propia recuperación.",
        steps: [
          "Comprueba que el equipo seleccionado está conectado y que abres la app o el proyecto deseados.",
          "Para propietarios o desarrolladores, abre la configuración de la vista previa e inspecciona los errores de inicio o los comandos de app que falten. Para el acceso de solo app, pide al propietario de la app que la inicie.",
          "Para Compartir app, comprueba el permiso de uso compartido y la app resuelta. Crear una invitación nueva no repara un inicio de app fallido.",
        ],
        recovery:
          "Usa la acción de configuración o reintento del error concreto. Para el acceso denegado o revocado, contacta con el propietario; para un equipo desconectado, vuelve a conectarlo primero.",
      },
      "provider-recovery": {
        title: "Soluciona un agente o modelo no disponible",
        text: "El software de agentes, la autenticación de la cuenta, la disponibilidad del modelo y la conectividad del host pueden fallar de forma independiente. Usa el fallo indicado para elegir el siguiente paso.",
        steps: [
          "Conserva la conversación fallida y lee su error. Confirma que el equipo deseado está conectado.",
          "En los ajustes IA y agentes de ese equipo, comprueba la preparación del software de agentes y la conexión del proveedor seleccionado. Completa explícitamente la recuperación de inicio de sesión o clave ofrecida.",
          "Comprueba el acceso al modelo y los límites de uso. Elige otro modelo ya disponible solo si coincide con tu intención y, después, reintenta la solicitud explícitamente.",
        ],
        recovery:
          "Si un proveedor indica una interrupción o un límite de cuota, los reintentos idénticos repetidos pueden no ayudar. Registra el error redactado y la hora para soporte; nunca reveles claves ni tokens de inicio de sesión.",
      },
      diagnostics: {
        title: "Collect diagnostics safely",
        text: "Diagnóstico describe el estado actual de la app y de la conexión para solucionar problemas. Abrir la Ayuda no ejecuta diagnósticos automáticamente.",
        steps: [
          "Elige Diagnóstico abajo o en el menú ?. Configuración también conserva sus controles de diagnóstico.",
          "Lee el informe, la versión de la app/equipo y el contexto de conexión. Usa el control explícito Copiar diagnóstico si quieres compartirlo.",
          "Revisa el texto copiado y las capturas antes de publicar. Quita de tu informe el contenido privado del proyecto, las credenciales y los detalles de invitaciones.",
        ],
        recovery:
          "Un informe de diagnóstico es una prueba, no una reparación automática. Sigue su guía real o adjunta el informe revisado a una descripción clara del problema.",
      },
      "issue-report": {
        title: "Informa de un problema o solicita ayuda",
        text: "La acción de incidencia de GitHub del menú ? abre el destino de notificación de problemas de Amble. Las incidencias públicas son adecuadas para problemas reproducibles del producto, no para secretos ni archivos privados del proyecto.",
        steps: [
          "Primero busca la guía correspondiente y la recuperación propia del error. Conserva el trabajo actual y anota qué esperabas y qué ocurrió realmente.",
          "Recopila la versión de la app Amble, la versión del equipo afectado, el dispositivo/plataforma y una secuencia breve que reproduzca el problema. Incluye un código de diagnóstico cuando se muestre.",
          "Elige la acción de incidencia de GitHub abajo o en el menú ?. Revisa los informes existentes del destino y usa el formulario de incidencia adecuado.",
          "Comparte solo diagnósticos y capturas revisados. Menciona si el problema afecta al trabajo local, a un equipo remoto, a una app compartida o a una versión publicada.",
        ],
        recovery:
          "GitHub puede pedirte que inicies sesión. Informar de un problema no concede acceso de soporte a tu equipo o proyecto, y este centro de Ayuda no inicia una conversación de soporte con IA.",
      },
      updates: {
        title: "Comprueba versiones, actualizaciones y notas de la versión",
        text: "La app de tu dispositivo y el host de un equipo conectado pueden tener versiones distintas. Una función más reciente puede requerir un host más reciente sin cambiar las conexiones guardadas existentes.",
        steps: [
          "Usa ? > Novedades para leer las notas de la versión. Consulta la versión de esta app en Configuración > Soporte > Acerca de.",
          "Usa las indicaciones de versión del equipo conectado del menú ? o los ajustes de ese equipo para identificar su versión de host. El estado sin conexión es distinto de una versión instalada desconocida.",
          "Sigue la notificación de actualización o los controles de actualización existentes de la plataforma afectada. Guarda el trabajo y sigue cualquier guía de reinicio o instalador antes de aplicar una actualización.",
        ],
        recovery:
          "Para una capacidad marcada como no disponible en un host antiguo, usa la alternativa compatible o actualiza ese host. No elimines emparejamientos ni conexiones guardadas como paso de actualización a menos que una migración explícita lo requiera.",
      },
    },
  },
  providerRestrictions: {
    title: "Se aplican restricciones del proveedor",
    body: "Algunos proveedores restringen compartir o prestar el acceso. No compartas modelos de proveedores con restricciones: tu cuenta podría ser suspendida. Consulta las condiciones de cada proveedor.",
    restricted: "Restringido",
    restrictedHint: "{{provider}} restringe compartir o prestar el acceso.",
    termsLink: "Condiciones del proveedor",
    termsLabel: "Condiciones del servicio de {{provider}}",
  },
  mobileSubscriptionRead: {
    checking: "Comprobando el estado de la suscripción…",
    unreachable:
      "No se puede conectar con el servicio de suscripciones. Reintenta para comprobar tu plan.",
    appleUnavailable:
      "El App Store no puede verificar el estado de la suscripción ahora. Reintenta más tarde.",
    storeUnavailable: "La tienda de tu dispositivo no está disponible. Reintenta la conexión.",
    retry: "Reintentar",
    unavailable:
      "El estado de la suscripción no está disponible. Reintenta para comprobar tu plan.",
  },
  purchaseHostNote: {
    mobileNote:
      "La suscripción se aplica a tu cuenta. No necesitas conectarte a un ordenador para suscribirte.",
    note: "Suscríbete con la cuenta en la que ha iniciado sesión tu host de Amble. La mejora actualiza ese host.",
  },
  shareIn: {
    title: "Enviar a Amble",
    intro:
      "Elige un proyecto para iniciar un chat con estas {{count}} imágenes. No se envía nada hasta que tú las envíes.",
    intro_one:
      "Elige un proyecto para iniciar un chat con esta imagen. No se envía nada hasta que tú lo envíes.",
    intro_other:
      "Elige un proyecto para iniciar un chat con estas {{count}} imágenes. No se envía nada hasta que tú las envíes.",
    intro_many:
      "Elige un proyecto para iniciar un chat con estas {{count}} imágenes. No se envía nada hasta que tú las envíes.",
    skipped: "{{count}} elementos compartidos no eran imágenes y se omitieron.",
    skipped_one: "{{count}} elemento compartido no era una imagen y se omitió.",
    skipped_other: "{{count}} elementos compartidos no eran imágenes y se omitieron.",
    skipped_many: "{{count}} elementos compartidos no eran imágenes y se omitieron.",
    noProjects:
      "No hay proyectos disponibles. Abre Amble, conecta un ordenador y añade un proyecto; después comparte de nuevo.",
    failed:
      "No se pudieron preparar las imágenes. No se envió nada. Inténtalo de nuevo o cancela. (SHARE_IN_FAILED)",
    cancel: "Cancelar",
    linkTitle: "Chat nuevo desde un enlace",
    linkIntro:
      "Elige un proyecto para iniciar un chat con este texto. No se envía nada hasta que tú lo envíes.",
    linkTooLong:
      "El texto de este enlace es demasiado largo para abrirlo. No se envió nada. (SHARE_IN_LINK_TOO_LONG)",
    linkFailed:
      "No se pudo iniciar el chat. No se envió nada. Inténtalo de nuevo o cancela. (SHARE_IN_FAILED)",
    linkNoProjects:
      "No hay proyectos disponibles. Conecta un ordenador y añade un proyecto; después vuelve a abrir el enlace.",
  },
  retiredHostedModel: {
    label: "Modelo no disponible",
    reason: "Amble ya no ofrece modelos alojados. Elige otro proveedor o modelo para continuar.",
  },
  remoteViewingAllowance: {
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
  multiAccountNotice: {
    notice:
      "Amble permite conectar más de una cuenta. Tener varias cuentas no siempre va contra las normas de un proveedor, pero usarlas para superar los límites de uso puede hacerlo, y tu proveedor podría marcarlas o suspenderlas. Usa solo tus propias cuentas y nunca las compartas.",
    noticeStrict:
      "Amble permite conectar más de una cuenta, pero este proveedor prohíbe expresamente usar varias cuentas para superar los límites de uso, y tus cuentas podrían suspenderse. Usa solo tus propias cuentas y nunca las compartas.",
    switching:
      "Cambiar de cuenta para superar los límites de uso puede infringir las normas de tu proveedor.",
    termsLink: "Condiciones del proveedor",
    termsLabel: "Condiciones del servicio de {{provider}}",
  },
  ambleRouting: {
    tab: "Amble Routing",
    mode: {
      short: "Inicia en",
      label: "Modo inicial para {{model}}",
      providerDefault: "Predeterminado del proveedor",
      unknown: "{{mode}} (no disponible)",
      acceptDefault: "Allow its own approvals",
      acceptDefaultLabel:
        "Allow {{model}} to use its own approvals when Amble switches a chat here",
      acceptDefaultHint:
        "This provider has no permission modes. Off, Amble will not switch a chat onto it. On, the chat runs with the provider's own default approvals.",
    },
    health: {
      running: "Amble Routing está en ejecución",
      runningOn: "Amble Routing está en ejecución · {{name}}",
      movedTo: "Amble Routing moved to {{name}} · {{reason}}",
      moved: "Amble Routing pasó a la siguiente cuenta · {{reason}}",
      exhausted: "Amble Routing: todas las cuentas alcanzaron su límite",
      paused: "Amble Routing está desactivado",
      reason: {
        usage: "session limit reached",
        rate: "rate limit reached",
        authentication: "se requiere iniciar sesión",
        error: "error del proveedor",
      },
      unavailable: {
        unsupported: "Estado de Amble Routing no disponible en este equipo",
        stale: "El estado de Amble Routing está desactualizado",
        unreachable: "Amble Routing status unavailable",
        error: "Amble Routing needs attention",
      },
    },
    loading: "Cargando el enrutamiento…",
    emptyTitle: "Añade tu primer modelo",
    emptyBody:
      "Elige una clave o inicio de sesión guardado y un modelo; luego añade más para que Amble tenga dónde continuar.",
    add: {
      open: "Añadir modelo",
      title: "Añadir un modelo",
      connection: "Clave o inicio de sesión",
      connectionPlaceholder: "Elige una clave o inicio de sesión",
      model: "Modelo",
      modelPlaceholder: "Elige un modelo",
      noConnections: "No hay claves ni inicios de sesión guardados listos en este equipo.",
      openConnections: "Abrir Conexiones",
      noModels: "No hay modelos",
      submit: "Añadir a la lista",
      cancel: "Cancelar",
      allowNewService: "Permitir el cambio a {{service}}",
      notNow: "Ahora no",
      validation: {
        missing_connection: "Elige una clave o inicio de sesión.",
        missing_model: "Elige un modelo.",
        duplicate: "Ese modelo ya está en la lista para esta clave o inicio de sesión.",
        unknown: "Esa opción ya no está disponible.",
        full: "La lista está llena.",
      },
    },
    returnToTop: {
      label: "Volver arriba al restablecerse",
      hint: "Vuelve a la primera entrada cuando se libere su límite.",
    },
    row: {
      position: "Posición {{index}}",
      moveUp: "Subir {{model}}",
      moveDown: "Bajar {{model}}",
      remove: "Quitar {{model}}",
      use: "Usar {{model}}",
      reorder: "Reordenar {{model}}",
      subscription: "Inicio de sesión de suscripción",
      manualOnly: "Solo manual",
      defaultModel: "Modelo predeterminado",
      missingConnection: "No disponible",
    },
    status: {
      ready: "Listo",
      active: "Activo",
      cooling: "En pausa hasta las {{time}}",
      coolingUnknown: "En pausa",
      attention: "Requiere atención",
      attentionSignIn: "Requiere atención: inicia sesión de nuevo",
      attentionMissing: "Requiere atención: clave o inicio de sesión no disponible",
      off: "Desactivado",
      stale: "El estado puede estar desactualizado.",
    },
    saving: "Guardando…",
    saveError: {
      failed: "No se pudo guardar. La lista volvió a como estaba.",
      denied: "No se guardó. Solo el propietario de este equipo puede cambiar el enrutamiento.",
      offline: "No se guardó. Este equipo está sin conexión.",
      conflict: "La lista cambió en otro lugar. Se recargó; inténtalo de nuevo.",
      dismiss: "Descartar",
      unknown: "No se pudo confirmar el guardado. Se muestra lo que tiene este equipo ahora.",
      consent:
        "Añadido, pero aún no se permite cambiar a su servicio. Quítalo y vuelve a añadirlo.",
    },
    state: {
      retry: "Reintentar",
      offlineTitle: "No se puede acceder a este equipo",
      offlineBody: "Vuelve a conectar para ver y editar el enrutamiento.",
      deniedTitle: "El propietario del equipo gestiona el enrutamiento",
      deniedBody: "Pide al propietario que cambie esta lista.",
      unsupportedTitle: "Actualiza este equipo para usar Amble Routing",
      unsupportedBody: "El Amble de este equipo aún no incluye Amble Routing.",
      failedTitle: "No se pudo cargar el enrutamiento",
      failedBody: "No se cambió nada. Inténtalo de nuevo.",
      detail: "Detalles: {{detail}}",
    },
    picker: {
      unavailable: "Amble Routing aún no puede ejecutarse.",
      openSettings: "Abrir ajustes de enrutamiento",
      listLabel: "Cuentas de Amble Routing por orden de prioridad",
      serving: "Serving now",
      standby: "Siguiente en la lista",
      off: "Off",
      atLimit: "En su límite",
      atLimitUntil: "At limit: {{reason}}, back at {{time}}",
    },
    diagnostic: {
      title: "No se pudo leer la lista de enrutamiento guardada",
      body: "Amble empezó con una lista vacía y dejó intacto el archivo dañado. Puede que no se pueda guardar hasta que se repare.",
    },
    disclosure: {
      notice:
        "Usa solo cuentas propias y pagadas. Cuando una devuelve un error, Amble continúa con la siguiente. Esto es para personas con varias cuentas pagadas, no para saltar entre cuentas gratuitas o niveles gratuitos. Algunos proveedores limitan cuántas cuentas puede tener una persona, o no permiten cuentas o proyectos adicionales para eludir los límites de uso. Eres responsable de cumplir las condiciones de cada proveedor.",
      header:
        "Amble las prueba en orden. Si una falla, la siguiente continúa tu chat. Las condiciones y los límites de cada servicio siguen aplicándose.",
      newServiceNote:
        "Cambiar a {{service}} envía el historial de este chat, incluido el contenido de archivos y los resultados de herramientas, a {{service}}.",
      separateAccounts:
        "Soy propietario de esta cuenta y las condiciones de su proveedor me permiten usarla así.",
      multipleLogins:
        "Hay más de un inicio de sesión de suscripción de {{service}} en la lista. Amble no cambiará entre ellos automáticamente.",
      freeTier: "{{service}} puede usar los chats del nivel gratuito para mejorar sus productos.",
    },
  },
  ambleCloud: {
    byoc: byocEnglish,
    executionLocation: "Amble Cloud: {{name}}",
    title: "Amble Cloud",
    upgradeRequired: "Mejora tu plan para usar Amble Cloud",
    upgradeRequiredHint:
      "Los equipos de Amble Cloud alojados están incluidos en Amble Pro y superiores. Aún puedes configurar tu propia nube abajo.",
    webAccessRequired: "Amble Cloud requiere acceso web",
    webAccessHint:
      "En este equipo, abre Ajustes > Equipo > Permisos y activa el acceso web. Después, vuelve a comprobar.",
    checkWebAccess: "Comprobar acceso web",
    instances: "Instancias en la nube",
    subscription: "Suscripción a la nube",
    allowance:
      "100 horas de ejecución por periodo de pago (ventana móvil de 31 días) y 10 GiB de almacenamiento; los datos salientes se miden de forma justa (la cuota se anunciará cuando llegue la medición).",
    includedInPro: "Incluido con Amble Pro y planes superiores.",
    planName: "Amble Cloud",
    upgradeToPro: "Mejorar a Amble Pro",
    opening: "Abriendo…",
    manage: "Gestionar suscripción",
    subscriptionLoading: "Comprobando Amble Cloud…",
    signInRequired:
      "Inicia sesión en tu cuenta de Amble para añadir Amble Cloud. Pertenece a la cuenta, no a este equipo.",
    purchaseUnavailable: "Ahora no se puede añadir Amble Cloud",
    purchaseUnavailableHint:
      "No se pudo contactar con la facturación. No se ha cobrado nada. Inténtalo más tarde.",
    awaitingPayment:
      "Completa el pago en la ventana de pago. Amble Cloud se activará aquí cuando se confirme.",
    includedLabel: "Incluido en Amble Pro",
    includedHint: "Tu plan ya incluye Amble Cloud, así que no hay nada que comprar.",
    includedOverlap:
      "Tu complemento de Cloud independiente deja de renovarse y sigue activo hasta el {{date}}.",
    activeLabel: "Amble Cloud está activo",
    activeHint:
      "Se renueva el {{date}}. Los equipos en la nube y sus datos se conservan si cancelas.",
    activeHintNoDate: "Los equipos en la nube y sus datos se conservan si cancelas.",
    endingLabel: "Amble Cloud termina el {{date}}",
    endingHint:
      "Mantienes el acceso hasta entonces. Después se conservan tus equipos en la nube y sus datos, pero crear o iniciar uno requiere Amble Cloud.",
    botsLabel: "Bots en la nube",
    botsHint:
      "Los bots iniciados desde un chat en este equipo se ejecutan aquí mientras esté en marcha. Un equipo detenido no ejecuta tareas programadas.",
  },
  executionLocation: {
    runningOn: "Se ejecuta en {{where}}",
    thisComputer: "este equipo",
  },
  extensionDemo: {
    title: "Demostración",
    unavailable: "Aún no hay una demostración disponible",
    staticNotice: "Imágenes de la extensión real. Verlas no instala nada.",
    imageUnavailable: "Esta imagen de demostración no está disponible.",
    step: "Paso {{number}} de {{total}}",
    stepButton: "Paso {{number}}: {{caption}}",
    previous: "Paso anterior",
    next: "Paso siguiente",
    play: "Reproducir animación",
    pause: "Pausar animación",
    agentUses: "Qué pueden hacer los agentes",
    walkthrough:
      "Demostración de {{name}}. Usa las flechas izquierda y derecha para cambiar de paso.",
    recorded: "Grabado en {{name}} {{version}}. Verlo no instala nada.",
    versionMismatch:
      "Grabado en {{name}} {{version}}; la versión del catálogo es {{current}}. Verlo no instala nada.",
  },
  repositoryMemory: {
    initialSave: "Primer guardado",
    scopeLabel: "Ámbito de la memoria",
    worktree: "Este árbol de trabajo",
    repository: "Este repositorio",
    off: "Desactivada",
    scopeHint:
      "El ámbito del repositorio comparte decisiones estables entre árboles vinculados en este equipo. Las entradas existentes siguen siendo locales.",
    offHint:
      "El guardado y la recuperación de decisiones están desactivados. Se conservan las entradas y los borradores.",
    stableHint:
      "Guarda solo decisiones o convenciones estables para este repositorio. No guardes secretos, borradores ni transcripciones.",
    unavailable:
      "La memoria del repositorio no está disponible. Comprueba el acceso a la copia principal o elige Este árbol de trabajo.",
    sourceWorktree: "Árbol de trabajo de origen",
    author: "Agente autor",
    basedOnRevision: "Basado en la revisión",
    repositoryRevision: "Revisión leída del repositorio",
    superseded: "Se conservan las decisiones anteriores o sustituidas localmente: {{total}}.",
  },
  chatShare: {
    menu: "Compartir chat",
    shareEntry: "Compartir",
    snapshotTitle: "Compartir una instantánea",
    snapshotHint: "Copia de solo lectura que envías como código",
    inviteTitle: "Invitar a este chat",
    inviteHint: "En vivo: se unen en Amble y participan",
    chooserUnavailable:
      "No disponible aquí: este chat no se puede compartir así, o este equipo necesita una actualización.",
    title: "Compartir este chat",
    intro:
      "Permite que otro chat de este equipo lea este. Solo ve los mensajes y las respuestas, no la salida de herramientas, archivos ni adjuntos. Es de solo lectura y termina solo.",
    lasts: "Dura",
    minutes15: "15 minutos",
    hour1: "1 hora",
    hours4: "4 horas",
    create: "Crear código de chat",
    creating: "Creando código...",
    codeLabel: "Código de chat",
    copyPrompt: "Copiar mensaje",
    copied: "Mensaje copiado",
    how: "Pega el mensaje en el otro chat. Este código se muestra una sola vez.",
    active: "Códigos activos",
    none: "No hay códigos activos.",
    detail: "Termina {{time}} · {{reads}} de {{max}} lecturas usadas",
    revoke: "Dejar de compartir",
    done: "Listo",
    unavailable:
      "Compartir chats requiere una versión más reciente en este equipo. Actualízalo para compartir. (CHAT_SHARE_UNAVAILABLE)",
    limit:
      "Este chat ya tiene el máximo de códigos activos. Deja de compartir uno primero. (CHAT_SHARE_LIMIT)",
    failed: "No se pudo actualizar el uso compartido. Tu chat no cambió. (CHAT_SHARE_FAILED)",
    hostedLabel: "Permitir también que mis otros equipos lo lean",
    hostedDetail:
      "Sube una copia cifrada al servicio de tu cuenta para que un equipo no conectado a este pueda leerla. Solo el código la abre. La copia es una instantánea y se elimina cuando termina el código.",
    hostedBadge: "Otros equipos",
    signIn:
      "Inicia sesión en tu cuenta para compartir con otros equipos. (CHAT_SHARE_SIGN_IN_REQUIRED)",
  },
  prRepair: {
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
    deliveryUnknown: "Asignación sin confirmar. Abre el agente antes de continuar.",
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
    draftReady: "Tarea de borrador asignada. Abre el agente para ver el resultado.",
    anotherDraft: "Preparar otro borrador",
    review: "Revisar esta PR",
    loadIssues: "Cargar incidencias",
    loading: "Cargando comentarios…",
    denied: "Acceso denegado.",
    failedLoad:
      "PR_REPAIR_UNAVAILABLE: No se pudieron cargar los comentarios. Actualiza GitHub para reintentar.",
    emptyIssues: "No hay incidencias abiertas en la página cargada.",
    triage: "Clasificar incidencias",
    revision: "Revisión local: {{revision}} · Actualidad del extremo remoto sin verificar",
    empty: "No hay comentarios pendientes de acción.",
    offline:
      "Sin conexión: se muestran los últimos comentarios conocidos. Conéctate para asignar trabajo.",
    branchMismatch:
      "Abre el árbol de trabajo de la PR y actualiza GitHub antes de asignar trabajo.",
    updateHost: "Actualiza Amble en este equipo para asignar comentarios con seguridad.",
  },
  contextControls: {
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
  paneFind: {
    connectionFailure:
      "No se pudo buscar en este chat. Comprueba la conexión con el host y vuelve a intentarlo.",
    historyChangedFailure: "El chat cambió durante la búsqueda. Vuelve a buscar.",
    searching: "Buscando…",
    loading: "Cargando…",
    close: "Cerrar búsqueda",
  },
  common: {
    back: "Atrás",
    actions: {
      back: "Atrás",
      copyLine: "Copiar línea",
      details: "Detalles",
    },
    empty: {
      noOptionsMatchSearch: "Ninguna opción coincide con su búsqueda.",
    },
    errors: {
      daemonClientDisconnected: "El cliente del demonio está desconectado",
      noFileFound: "No se encontró ningún archivo para {{token}}",
      folderOutsideWorkspace: "{{path}} está fuera de este espacio de trabajo",
    },
    connectionStatus: {
      online: "En línea",
    },
  },
  shell: {
    menu: {
      open: "abrir menú",
      close: "Cerrar menú",
    },
    commandCenter: {
      modeSearchKeywords: "acceso permiso aprobación modo",
      planModeSearchKeywords: "plan planificación modo plan",
      fastModeGroupLabel: "Rápido",
      fastModeSearchKeywords: "rápido velocidad baja latencia",
    },
  },
  composer: {
    placeholders: {
      desktop: "Envíe un mensaje al agente, etiquete `@files` o use `/commands` y `/skills`",
    },
    input: {
      interruptAgent: "agente de interrupción",
      longPressToQueue: "Mantén pulsado para poner en cola",
      longPressToSendNow: "Mantén pulsado para enviar ahora",
    },
    cancel: {
      cancelingAgent: "Agente de cancelación",
    },
    attachments: {
      dropImagesHere: "Suelta imágenes aquí",
      openReview: "Abrir archivo adjunto de reseña",
      removeReview: "Eliminar archivo adjunto de reseña",
    },
    errors: {
      noHostSelected: "Ningún anfitrión seleccionado",
    },
    github: {
      searching: "Búsqueda...",
      searchPlaceholder: "Problemas de búsqueda y relaciones públicas...",
      searchPlaceholder_mr: "Problemas de búsqueda y MRs...",
    },
    recentPrompts: {
      title: "Instrucciones recientes",
      searchPlaceholder: "Buscar instrucciones...",
      empty: "No hay instrucciones cargadas en esta conversación",
      noMatch: "No hay instrucciones que coincidan",
      hint: "Añade texto a tu borrador. No incluye los archivos adjuntos.",
      star: "Destacar instrucción",
      unstar: "Quitar de destacadas",
      starDraft: "Destacar borrador",
      scopeThread: "Chat",
      scopeProject: "Proyecto",
      scopeAll: "Todas",
      loading: "Cargando instrucciones anteriores…",
    },
  },
  agentControls: {
    thinking: {
      select: "Seleccione la opción de pensamiento",
      selectWithValue: "Seleccione la opción de pensamiento ({{value}})",
    },
    features: {
      title: "Características",
    },
    mode: {
      searchPlaceholder: "Modos de búsqueda...",
    },
  },
  agentStream: {
    permission: {
      question: "¿Cómo le gustaría proceder?",
    },
  },
  agentPanel: {
    states: {
      timelineSyncRetrying: "Reintentando…",
    },
    unavailable: {
      selectedHost: "Anfitrión seleccionado",
      unknownHost:
        "No se puede abrir este agente porque {{serverLabel}} no está configurado en este dispositivo.",
      addHost:
        "Agregue el host en Configuración o abra un agente en un servidor configurado para continuar.",
      preparingSession: "Preparando sesión {{serverLabel}}...",
      showWhenOnline: "Le mostraremos a este agente una vez que el anfitrión esté en línea.",
      reconnectingTo: "Reconectándose a {{serverLabel}}...",
      showAgainWhenReachable:
        "Le mostraremos a este agente nuevamente tan pronto como podamos comunicarnos con el anfitrión.",
    },
    archived: {
      callout: "Este agente está archivado.",
    },
  },
  sessions: {
    empty: "Aún no hay sesiones",
    tooManyMatches: "Demasiadas coincidencias: acota la búsqueda",
    actions: {
      loadMore: "Cargar más",
      clearSearch: "Borrar búsqueda",
    },
    matchUser: "User message",
    matchAssistant: "Assistant reply",
  },
  agentList: {
    fallbackTitle: "Nueva sesión",
    dateSections: {
      older: "Más viejo",
    },
    badges: {
      attention: "Atención",
    },
    archiveSheet: {
      hostOffline: "Host fuera de línea",
      runningAgent: "Este agente todavía está ejecutándose. Archivarlo detendrá al agente.",
    },
  },
  message: {
    actions: {
      copyCode: "Copiar código",
      forkInNewTab: "Bifurcar en una pestaña nueva",
      forkMissingWorkspace: "Este agente no está en un espacio de trabajo.",
    },
    attachments: {
      review: "Revisión",
    },
    speak: {
      header: "Habló",
    },
    dictation: {
      paused: "Micrófono interrumpido. Esperando para reanudar…",
      insert: "Insertar transcripción",
      insertAndSend: "Insertar transcripción y enviar",
      failedRetry: "El dictado falló. Toca reintentar.",
    },
    question: {
      responseFailed: "No se pudo enviar tu respuesta. Inténtalo de nuevo.",
    },
    backgroundWork: {
      notRunning: "Ya no está en ejecución",
      stopping: "Deteniendo…",
      stopError: "No se pudo confirmar la detención.",
    },
    todo: {
      empty: "Aún no hay tareas.",
      activity: {
        added: "Añadida",
      },
    },
    turnFooter: {
      workedFor: "Trabajó durante {{duration}}",
    },
    compaction: {
      auto: "Contexto compactado automáticamente",
    },
  },
  importSession: {
    title: "Importar sesión",
    status: {
      connectHost: "Conéctese a un host para importar sesiones",
      failedImport: "No se pudo importar la sesión seleccionada.",
    },
    actions: {
      loadMore: "Cargar más",
    },
    preview: {
      untitledSession: "Sesión sin título",
    },
    empty: {
      noMatches: "Ninguna sesión coincide con tu búsqueda.",
      alreadyImported: "Todas las sesiones recientes ya están importadas.",
    },
    providerSessions: "Sesiones del proveedor",
    handoff: {
      openExport: "Abrir archivo de exportación",
      searchConversations: "Search conversation titles",
      exportLoaded_one: "{{name}} · {{count}} conversación lista para revisar",
      exportLoaded_other: "{{name}} · {{count}} conversaciones listas para revisar",
      ignoredFiles_one: "{{count}} unrelated file omitted.",
      ignoredFiles_other: "{{count}} unrelated files omitted.",
      exportLoaded: "{{name}} · {{count}} conversaciones listas para revisar",
      ignoredFiles: "{{count}} unrelated files omitted.",
      title: "File or text",
      hint: "Trae una conversación de ChatGPT, Claude u otra app. Pega el texto del chat o el JSON de la conversación exportada y revísalo antes de continuar.",
      source: "Original chat app",
      input: "Conversation text or JSON",
      inputPlaceholder: "Pega una conversación o el JSON de tu exportación de datos",
      review: "Review conversation",
      conversation: "Elige una conversación",
      showMessage: "View full message",
      hideMessage: "Hide full message",
      contextSource: "Contexto de {{source}}",
      textOnly:
        "Solo se incluye el texto de la conversación. Las imágenes, los archivos, la salida de herramientas y las ramas alternativas no se transfieren.",
      truncated:
        "Esta vista previa solo incluye los {{limit}} caracteres más recientes. Revisa o edita el contexto exacto abajo antes de continuar.",
      omittedConversations: "{{count}} conversaciones no tenían texto compatible y se omitieron.",
      context: "Contexto para enviar",
      contextRequired: "Add conversation context before continuing.",
      requestRequired: "Describe el siguiente paso antes de continuar.",
      project: "Proyecto",
      chooseProject: "Elige un proyecto",
      noProjects: "Agrega o abre un proyecto en este equipo para continuar con este contexto.",
      provider: "Continue using",
      chooseProvider: "Elige el software de agentes",
      noProviders: "Conecta el software de agentes en IA y agentes para continuar.",
      loadingProviders: "Comprobando el software de agentes disponible…",
      providerUnavailable:
        "El software de agentes seleccionado no está disponible. Vuelve a conectar o elige otro.",
      projectUnavailable:
        "El proyecto seleccionado no está disponible. Vuelve a conectar o elige otro.",
      nextRequest: "¿Qué te gustaría hacer ahora?",
      requestPlaceholder: "Describe el siguiente paso para este proyecto",
      newSession:
        "Esto crea una sesión nueva con la cuenta y las aprobaciones configuradas del agente seleccionado. No reanuda tu chat web original.",
      continue: "Continuar con este contexto",
      creating: "Creating session…",
      sources: {
        chatgpt: "ChatGPT",
        claude: "Claude",
        other: "Another app",
      },
      errors: {
        empty: "Pega una conversación para revisarla.",
        fileTooLarge:
          "Este archivo supera los 20 MB. Elige una exportación más pequeña o pega una conversación.",
        invalidArchive:
          "No se pudo leer este ZIP. Expórtalo de nuevo o elige su archivo JSON de conversación.",
        unsafeArchive:
          "Este ZIP contiene rutas o entradas no compatibles. Elige en su lugar su archivo JSON de conversación.",
        archiveTooLarge:
          "Este ZIP supera los límites de importación. Elige una exportación más pequeña o un archivo de una conversación.",
        unsupportedFile: "Choose one JSON, text or ZIP conversation export.",
        readFailed: "No se pudo abrir el archivo. Elígelo de nuevo o pega la conversación.",
        tooLarge:
          "Usa una exportación más pequeña o pega una conversación (hasta 2 millones de caracteres y 500 conversaciones).",
        invalidJson:
          "Este JSON está incompleto o no es válido. Pega el JSON completo de la conversación o el texto del chat.",
        unsupported:
          "No se encontró texto de conversación compatible. Pega el texto del chat, el JSON de la conversación de ChatGPT o el de Claude.",
        ambiguousBranch:
          "No se pudo determinar la rama de la conversación de ChatGPT. Pega el texto de la conversación en su lugar.",
        createFailed:
          "No se pudo crear la sesión. Comprueba la conexión y vuelve a intentarlo; reintentar con el mismo contexto reutiliza la misma solicitud.",
        contextTooLarge: "Acorta el contexto a 24.000 caracteres antes de continuar.",
        requestTooLarge: "Acorta la siguiente solicitud a 8.000 caracteres antes de continuar.",
      },
    },
    archived: {
      title: "Chats archivados",
      open: "Abrir {{title}}",
      hint: "Chats que archivaste. Al abrir uno se muestra tal como estaba; no se envía nada.",
      loading: "Cargando chats archivados…",
      failed: "No se pudieron cargar los chats archivados.",
      empty: "No hay chats archivados.",
      noMatches: "Ningún chat archivado coincide.",
    },
    hidden: {
      title: "Agentes ocultos",
      hint: "Agentes ocultos de la lista del espacio de trabajo. Al abrir uno se muestra tal como estaba; no se envía nada.",
      loading: "Cargando agentes ocultos…",
      failed: "No se pudieron cargar los agentes ocultos.",
      empty: "No hay agentes ocultos.",
      noMatches: "Ningún agente oculto coincide.",
    },
    historyFilters: {
      archived: "Chats archivados",
    },
    addAll: {
      action: "Añadir todos los chats de {{provider}}",
      hint: "Añade todos los chats guardados de {{provider}} en este ordenador, con su carpeta de proyecto. No se envía nada.",
      added_one: "{{count}} conversación agregada a Amble.",
      added_other: "{{count}} conversaciones agregadas a Amble.",
      failed_one: "No se pudo agregar {{count}} conversación.",
      failed_other: "No se pudieron agregar {{count}} conversaciones.",
      stop: "Stop import",
      resume: "Retry import",
      states: {
        discovering: "Finding saved conversations…",
        adding: "Adding conversations…",
        complete: "Se agregó el historial disponible",
        stopped: "Import stopped",
        failed: "Some history still needs attention",
      },
      errors: {
        unsupported:
          "Esta app no admite la detección de historial guardado en este equipo. Sus conversaciones existentes de Amble siguen disponibles en el historial de Amble.",
        discovery:
          "No se pudo leer el historial. Comprueba la conexión de este equipo y la configuración de la app, y vuelve a intentarlo.",
        import:
          "No se pudieron agregar algunas conversaciones. Tus importaciones correctas se guardaron; vuelve a intentarlo para continuar con el resto.",
        incomplete:
          "El host devolvió conversaciones que ya se habían procesado. La detección no pudo confirmar que terminó. Actualiza la conexión del host y vuelve a intentarlo.",
      },
    },
    webApps: {
      chatgptUnavailable:
        "Iniciar sesión en ChatGPT no da a Amble acceso a tu historial de chats web o de app ni a tus proyectos. Las sesiones de Codex de este equipo se pueden agregar eligiendo Codex.",
      claudeUnavailable:
        "Amble no puede leer automáticamente los chats web o de app de Claude ni sus proyectos mediante una conexión de historial personal compatible. Las sesiones de Claude Code de este equipo se pueden agregar eligiendo Claude Code.",
    },
    bulk: {
      done: "Listo",
    },
  },
  workspace: {
    route: {
      hostOffline: "{{hostName}} está desconectado",
      recovery: {
        restoreDescription:
          "Restaura {{workspaceName}} para volver a sus agentes. Su worktree usará la rama {{branch}}.",
        restoreWithoutBranchDescription:
          "Restaura {{workspaceName}} para volver a sus agentes. Se creará una rama nueva desde la base guardada o la rama predeterminada del repositorio.",
        unarchiveDescription:
          "{{workspaceName}} está archivado. Desarchívalo para volver a abrirlo.",
      },
    },
    fileActions: {
      addToChat: "Añadir al chat",
      moreActions: "Más acciones",
      confirmDelete: {
        fileTitle: "¿Eliminar archivo?",
        folderTitle: "¿Eliminar carpeta?",
        message: '"{{name}}" se eliminará permanentemente.',
      },
      confirmRevert: {
        title: "¿Descartar cambios?",
        message: 'Los cambios en "{{name}}" se descartarán permanentemente.',
      },
    },
    fileExplorer: {
      ...fileSearchResources.es,
      sort: {
        size: "Tamaño",
      },
      context: {
        size: "Tamaño",
      },
      actions: {
        back: "Atrás",
      },
      states: {
        unavailable: "Workspace no está disponible",
      },
    },
    setup: {
      updateHost: "Actualiza el host para ver los detalles de configuración del espacio de trabajo",
      descriptor: {
        label: "Configuración",
        completed: "Configuración completada",
        failed: "Error de configuración",
        workspace: "Configuración de Workspace",
        blocked: "Configuración bloqueada",
      },
      status: {
        waiting: "Esperando el resultado de la configuración",
      },
      blocked: {
        title: "No se ejecutó la configuración",
        description:
          "Este PR proviene de {{repository}}, un repositorio diferente. Su configuración y scripts podrían ejecutar código que no has revisado.",
        run: "Ejecutar configuración",
        runFailed: "No se pudo ejecutar la configuración",
      },
      empty: {
        noCommands: "No se ejecutó ningún comando de configuración para este espacio de trabajo.",
      },
      accessibility: {
        noCommands: "No se ejecutó ningún comando de configuración para este espacio de trabajo",
        log: "Registro de configuración de Workspace",
      },
    },
    browser: {
      session: "Sesión de navegador {{browserId}}",
      controls: {
        back: "Atrás",
        selectorLoading: "Espera a que la página termine de cargar",
      },
      annotate: {
        placeholder: "Mensaje al agente sobre este elemento…",
      },
      devices: {
        label: "Tamaño del dispositivo",
      },
      errors: {
        failedToLoad: "No se pudo cargar la página",
        invalidUrl: "Navegador no válido URL",
      },
    },
    terminal: {
      hostDisconnected: "Host no está conectado",
      uploadingFile: "Subiendo archivo…",
    },
    sheet: {
      openAsTab: "Abrir como pestaña",
    },
    tabs: {
      loadingAgentTitle: "Título del agente de carga",
      fallback: {
        tasks: "Tasks",
        setup: "Configuración",
        workspaceSetup: "Configuración de Workspace",
        remoteDesktop: "Escritorio remoto",
      },
      switcher: {
        trigger: "Cambiar pestañas ({{count}} abiertas)",
        title: "Pestañas del workspace",
        searchPlaceholder: "Pestañas de búsqueda",
      },
      menu: {
        openFor: "Menú abierto para {{label}}",
        copyResumeCommand: "Copiar comando de reanudación",
        closeAbove: "Cerrar pestañas arriba",
        closeBelow: "Cerrar pestañas a continuación",
        closeLeft: "Cerrar pestañas a la izquierda",
        closeRight: "Cerrar pestañas a la derecha",
        closeOthers: "Cerrar otras pestañas",
        reloadAgentTooltip:
          "Vuelva a cargar el agente para actualizar habilidades, MCP o estado de inicio de sesión.",
        archiveAgent: "Archivar agente",
      },
      actions: {
        newTab: "Nueva pestaña",
        preparingTerminal: "Preparando la pestaña del terminal",
        exitFocusMode: "Salir del modo de concentración",
        pullRequest: "Solicitud de extracción",
      },
      toasts: {
        resumeCommandUnavailable: "Comando de reanudación no disponible",
      },
      confirmations: {
        unsavedMessage:
          "Esta pestaña tiene cambios sin guardar. Al cerrarla se descartará el borrador.",
        closePaneTitle: "¿Cerrar panel?",
        bulkUnsaved:
          "{{count}} pestaña(s) tienen cambios sin guardar. Al cerrar se descartarán esos borradores.",
        closeTerminalTitle: "¿Cerrar terminal?",
        closeTerminalMessage:
          "Cualquier proceso en ejecución en esta terminal se detendrá inmediatamente.",
        archiveRunningAgentTitle: "¿Agente de ejecución de archivos?",
        archiveRunningAgentMessage:
          "Este agente todavía está ejecutándose. Archivarlo detendrá al agente y cerrará la pestaña.",
        closeTabsLeftTitle: "¿Cerrar pestañas a la izquierda?",
        closeTabsRightTitle: "¿Cerrar pestañas a la derecha?",
        closeOtherTabsTitle: "¿Cerrar otras pestañas?",
        bulk: {
          all: "Esto archivará los agentes {{agents}}, cerrará los terminales {{terminals}} y cerrará las pestañas {{tabs}}. Cualquier proceso en ejecución en una terminal cerrada se detendrá inmediatamente.",
          agentsAndTerminals:
            "Esto archivará los agentes {{agents}} y cerrará los terminales {{terminals}}. Cualquier proceso en ejecución en una terminal cerrada se detendrá inmediatamente.",
          terminalsAndTabs:
            "Esto cerrará los terminales {{terminals}} y cerrará las pestañas {{tabs}}. Cualquier proceso en ejecución en una terminal cerrada se detendrá inmediatamente.",
          agentsAndTabs: "Esto archivará los agentes {{agents}} y cerrará las pestañas {{tabs}}.",
          terminals:
            "Esto cerrará los terminales {{terminals}}. Cualquier proceso en ejecución en una terminal cerrada se detendrá inmediatamente.",
          tabs: "Esto cerrará las pestañas {{tabs}}.",
          agents: "Esto archivará los agentes {{agents}}.",
        },
      },
    },
    header: {
      actions: {
        newBrowser: "Nueva pestaña del navegador",
        importSession: "Importar sesión",
        showSetup: "Mostrar configuración",
      },
      toasts: {
        workspacePathUnavailable: "La ruta Workspace aún no está disponible",
        terminalQueued:
          "Preparando el espacio de trabajo, abriendo la terminal cuando esté listo...",
      },
    },
    scripts: {
      accessibility: {
        script: "Guión {{scriptName}}",
      },
      states: {
        running: "En ejecución",
        runningCount: "{{count}} en ejecución",
      },
    },
    tree: {
      showFolderTree: "Mostrar árbol de carpetas",
      hideFolderTree: "Ocultar árbol de carpetas",
    },
    git: {
      actions: {
        moreOptions: "Más opciones",
        moreActions: "Más acciones",
        commit: {
          pending: "Comprometiéndose...",
        },
        pull: {
          pending: "Tracción...",
        },
        mergeFromBase: {
          label: "Actualización desde {{baseRef}}",
        },
        autoMerge: {
          enableSquash: "Fusión automática (squash)",
          enableMerge: "Fusión automática (merge)",
          enableRebase: "Fusión automática (rebase)",
          enabled: "Combinación automática habilitada",
          enabling: "Habilitando la fusión automática...",
          disabling: "Desactivando la fusión automática...",
          disabled: "Fusión automática deshabilitada",
        },
        unavailable: {
          viewPrNoForge:
            "Ver {{noun}} no está disponible en este momento porque {{brand}} no está conectado",
          pullNoRemote:
            "Pull no está disponible aquí porque esta rama aún no está conectada a un control remoto",
          pullDirty:
            "La extracción no está disponible mientras tenga cambios locales, así que confírmelos o guárdelos primero",
          pullUpToDate: "La extracción no está disponible porque esta rama ya está actualizada",
          pushNoRemote:
            "Push no está disponible aquí porque esta rama aún no está conectada a un control remoto",
          pushBehind:
            "Push aún no está disponible porque hay cambios más nuevos que implementar primero",
          pushNothing: "Push no está disponible porque no hay nada nuevo que enviar",
          pullAndPushNoRemote:
            "Tirar y empujar no está disponible aquí porque esta rama aún no está conectada a un control remoto",
          pullAndPushDirty:
            "Tirar y empujar no está disponible mientras tenga cambios locales, así que confírmelos o guárdelos primero",
          pullAndPushNoIncoming:
            "Pull and push no está disponible porque no hay cambios entrantes que traer primero",
          pullAndPushInSync:
            "Pull and push no está disponible porque esta rama ya está sincronizada",
          pullAndPushNothingToPush:
            "Pull and push no está disponible porque no hay nada nuevo que enviar después de pull",
          createPrNoForge:
            "Crear {{noun}} no está disponible en este momento porque {{brand}} no está conectado",
          createPrNoCommits:
            "Crear PR no está disponible porque esta rama aún no tiene nuevas confirmaciones",
          mergeNoBase:
            "La combinación no está disponible porque no pudimos determinar la rama base",
          mergeDirty:
            "La combinación no está disponible mientras tenga cambios locales, así que confírmelos o guárdelos primero",
          mergeNothing:
            "La combinación no está disponible porque esta rama aún no tiene nada nuevo que fusionar",
          updateNoBase:
            "La actualización no está disponible porque no pudimos determinar la rama base",
          updateDirty:
            "La actualización no está disponible mientras tenga cambios locales, así que confírmelos o guárdelos primero",
          updateCurrent:
            "La actualización no está disponible porque esta rama ya está actualizada con {{baseRef}}",
          mergePrNoGithub:
            "Fusionar PR no está disponible en este momento porque GitHub no está conectado",
          archiveNotWorktree:
            "El archivo no está disponible aquí porque este espacio de trabajo no se creó como un árbol de trabajo de Amble",
          mergePrNoForge:
            "Fusionar {{noun}} no está disponible en este momento porque {{brand}} no está conectado",
          mergePrMissing:
            "Fusionar PR no está disponible porque aún no hay una solicitud de extracción",
          mergePrDraft:
            "Fusionar PR no está disponible porque la solicitud de extracción aún es un borrador",
          mergePrMerged:
            "Fusionar PR no está disponible porque la solicitud de extracción ya está fusionada",
          mergePrClosed:
            "Fusionar PR no está disponible porque la solicitud de extracción está cerrada",
          mergePrConflicts:
            "Fusionar PR no está disponible porque la solicitud de extracción tiene conflictos",
          mergePrQueue:
            "Fusionar PR no está disponible aquí porque este repositorio utiliza una cola de fusión",
          mergePrNotReady:
            "Fusionar {{noun}} no está disponible hasta que {{brand}} informe que {{noun}} está listo para fusionarse",
          autoMergeCannotDisable:
            "La combinación automática está habilitada, pero esta cuenta no puede deshabilitarla",
        },
        toasts: {
          failedEnableAutoMerge: "No se pudo habilitar la combinación automática",
          failedDisableAutoMerge: "No se pudo deshabilitar la combinación automática",
        },
        archiveWarning: {
          title: '¿Archivo "{{workspaceName}}"?',
          addedLine: "{{count}} línea añadida",
          addedLines: "{{count}} líneas añadidas",
          deletedLine: "{{count}} línea eliminada",
          deletedLines: "{{count}} líneas eliminadas",
          unpushedCommit: "{{count}} confirmación sin enviar",
        },
      },
      diff: {
        openChangesTab: "Abrir la pestaña Cambios",
        openDiffTab: "Abrir la pestaña Diferencia",
        closeChangesTab: "Cerrar la pestaña Cambios",
        previewTooLargeDescription: "Reduce la comparación para previsualizarla aquí",
        commits: {
          noneAhead: "Aún no hay commits por delante de {{baseRef}}",
          loading: "Cargando commits…",
          empty: "Aún no hay commits",
        },
      },
      pr: {
        actions: {
          addToChat: "Añadir al chat",
          addAllToChat: "Añadir todo al chat",
          addingToChat: "Añadiendo...",
        },
        checksOverview: {
          headline: {
            actionRequired: "Algunas comprobaciones requieren tu atención",
            pending: "Algunas comprobaciones aún no han terminado",
          },
          count: {
            actionRequired: "{{count}} con acción pendiente",
          },
          detailOne: "Comprobación: {{parts}}",
          groupOne: {
            actionRequired: "{{count}} comprobación con acción pendiente",
            warning: "{{count}} comprobación con advertencia",
            failure: "{{count}} comprobación con error",
            pending: "{{count}} comprobación en curso",
            manual: "{{count}} comprobación manual",
            success: "{{count}} comprobación superada",
            ignored: "{{count}} comprobación omitida",
          },
          groupMany: {
            actionRequired: "{{count}} comprobaciones con acción pendiente",
          },
        },
        checksSummary: {
          passedLabel: "pasó",
          failedLabel: "falló",
        },
        sections: {
          reviews: "Reseñas",
        },
        empty: {
          noActivity: "Aún no hay actividad",
        },
        accessibility: {
          pullRequest: "Solicitud de extracción n.°{{number}}",
          pullRequest_mr: "Solicitud de fusión !{{number}}",
          checkStatus: {
            actionRequired: "Acción requerida",
          },
        },
        activity: {
          commented: "Comentó",
          approved: "Aprobó",
          requestedChanges: "Solicitó cambios",
          reviewed: "Revisó",
        },
        thread: {
          discussion: "Hilo de discusión",
        },
        errors: {
          statusLoadFailed: "No se puede cargar el estado de la solicitud de extracción",
          activityLoadFailed: "No se puede cargar la actividad de solicitud de extracción",
        },
      },
    },
  },
  workspaceLabels: {
    creating: "Creando…",
    colors: {
      indigo: "Índigo",
      amber: "Ámbar",
    },
    manage: {
      open: "Gestionar etiquetas…",
      deleteTitle: "¿Eliminar {{name}}?",
      offline: "Este host está desconectado.",
    },
  },
  changelog: {
    showMore: "Mostrar más",
    error: {
      description: "Comprueba tu conexión e inténtalo de nuevo.",
    },
  },
  sidebar: {
    view: {
      agentUnavailable: "El agente ya no está disponible",
      terminalUnavailable: "La terminal ya no está disponible",
      projectUnavailable: "El proyecto ya no está disponible",
    },
    statusBucket: {
      working: "En ejecución",
    },
    display: {
      trigger: "Preferencias de visualización",
      heading: "Visualización",
      sort: {
        created: "Creación",
        byLabel: "Etiqueta",
        lastPrompt: "Último prompt",
      },
      grouping: {
        label: "Agrupación",
        byLabel: "Etiqueta",
        none: "Sin agrupar",
      },
      titleSource: {
        label: "Título",
        title: "Título",
      },
      show: {
        diff: "Estadísticas de cambios",
        timestamp: "Última actividad",
      },
    },
    filterEmpty: {
      title: "Ningún espacio de trabajo coincide",
    },
    host: {
      noHost: "Sin anfitrión",
      switchTitle: "Cambiar de anfitrión",
    },
    actions: {
      newWorkspace: "Nuevo",
      moreActions: "Más acciones",
      library: "Proyectos",
    },
    help: {
      diagnostics: "Ejecutar diagnóstico",
    },
    sections: {
      bots: "Bots",
    },
    worktreeSetup: {
      title: "Configurar secuencias de comandos del árbol de trabajo",
      description:
        "Agregue comandos de configuración para que los nuevos árboles de trabajo puedan instalar dependencias y prepararse automáticamente.",
      openProjectSettings: "Abrir la configuración del proyecto",
    },
    project: {
      actions: {
        openSettings: "Abrir la configuración del proyecto",
        groupByLabel: "Agrupar por etiqueta",
      },
      confirmations: {
        removeTitle: "¿Quitar proyecto?",
        removeMessage:
          '¿Quitar "{{projectName}}" de la barra lateral?\n\nLos archivos en el disco no se cambiarán.',
      },
      toasts: {
        hostDisconnected: "Host no está conectado",
      },
      empty: {
        title: "Aún no hay proyectos",
        description: "Añade un proyecto para empezar",
      },
    },
    workspace: {
      status: {
        serviceRunning: "Servicio {{name}} en ejecución",
      },
      checks: {
        actionRequired: "Acción requerida: {{count}}",
      },
      actions: {
        newWorkspace: "Nuevo",
        showMore: "Mostrar más",
        hiding: "Ocultación...",
      },
      confirmations: {
        hideTitle: "¿Ocultar espacio de trabajo?",
        hideMessage:
          '¿Ocultar "{{workspaceName}}" de la barra lateral?\n\nLos archivos en el disco no se cambiarán.',
      },
      rename: {
        invalidBranchName: "Nombre de sucursal no válido",
      },
      toasts: {
        hostDisconnected: "Host no está conectado",
      },
    },
  },
  newWorkspace: {
    intents: {
      label: "Cómo empezar",
      change: "Chat",
      changeDescription: "Describe una idea, corrige un problema o haz una pregunta.",
      try: "Vista previa",
      tryDescription: "Abre la vista previa sin iniciar un agente.",
      terminal: "Terminal",
      terminalDescription: "Ejecuta un comando o abre un shell vacío.",
    },
    titlePlaceholder: "Título (opcional)",
    errors: {
      hostDisconnected: "Host no está conectado",
      createWorktreeFailed: "No se pudo crear el árbol de trabajo",
    },
    tooltips: {
      startingRef: "Elige por dónde empezar",
    },
    refPicker: {
      startingRef: "Árbitro inicial",
      searching: "Búsqueda...",
      noMatchingRefs: "No hay árbitros coincidentes.",
    },
  },
  desktop: {
    daemon: {
      status: {
        builtInOnly: "Aquí solo se muestra el demonio de escritorio integrado.",
      },
      management: {
        pauseMessage:
          "Esto detendrá el demonio incorporado inmediatamente. Se detendrán los agentes en ejecución y los terminales conectados al demonio integrado.",
        pausedStopFailed:
          "La gestión del demonio integrado se pausó, pero Amble no pudo detener el demonio.",
        updateFailed: "No se puede actualizar la gestión de demonios integrada.",
      },
      keepRunning: {
        title: "Mantener el demonio en ejecución después de salir",
        hint: "El daemon sigue ejecutándose cuando sales de Amble",
      },
      logs: {
        empty: "(el archivo de registro está vacío)",
      },
      fullStatus: {
        hint: "Ejecuta`amble daemon status`y muestra la salida.",
      },
      openAdvancedSettings: "Abrir configuración avanzada del demonio",
      versionMismatch:
        "Las versiones de la aplicación y del demonio no coinciden. Actualice ambos a la misma versión para obtener la mejor experiencia.",
    },
    updates: {
      status: {
        checking: "Buscando actualizaciones de la aplicación...",
        installing: "Instalando actualización de la aplicación...",
        upToDate: "La aplicación está actualizada.",
        pending: "Le avisaremos cuando la actualización esté lista.",
        pendingWithLastChecked:
          "Le avisaremos cuando la actualización esté lista. Última comprobación a las {{time}}.",
        pendingWithVersion: "Actualización encontrada: {{version}}. Descargando...",
        pendingWithVersionAndLastChecked:
          "Actualización encontrada: {{version}}. Descargando... Última comprobación a las {{time}}.",
        availableWithVersion: "Actualización lista: {{version}}",
        availableWithVersionAndLastChecked:
          "Actualización lista: {{version}}. Última comprobación a las {{time}}.",
        available: "Una actualización de la aplicación está lista para instalarse.",
        availableWithLastChecked:
          "Una actualización de la aplicación está lista para instalarse. Última comprobación a las {{time}}.",
        installed: "Actualización de la aplicación instalada. Se requiere reinicio.",
        failed: "No se pudo actualizar la aplicación.",
        idle: "El estado de la actualización aún no se ha comprobado.",
      },
      installError: "No se puede instalar la actualización de la aplicación de escritorio.",
      callout: {
        installingTitle: "Instalando actualización",
        failedTitle: "La actualización falló",
        availableTitle: "Actualización disponible",
        genericError: "Algo salió mal.",
        whatsNew: "Qué hay de nuevo",
        versionReady: "{{version}} está listo para instalar.",
        newVersionReady: "Una nueva versión está lista para instalar.",
        restartWarning:
          "La actualización de la aplicación dejará de ejecutar agentes y cerrará sesiones de terminal.",
      },
    },
    settings: {
      loadFailed: "No se puede cargar la configuración del escritorio.",
      saveFailed: "No se puede guardar la configuración del escritorio.",
    },
    rosetta: {
      title: "Descargue la compilación Apple Silicon",
      runningIntel: "Estás ejecutando la compilación Intel de Amble en Rosetta en Apple Silicon.",
      highCpu:
        "Esto provoca un uso elevado de la CPU. Descargue la compilación Apple Silicon para solucionarlo.",
    },
    permissions: {
      notifications: {
        denied: "Las notificaciones se niegan en la configuración del sistema.",
        notGranted: "Las notificaciones aún no han sido concedidas.",
        webOnly:
          "El estado de notificación de escritorio solo está disponible en tiempo de ejecución web.",
        apiUnavailable: "La API de notificación web no está disponible en este entorno.",
        requestsWebOnly:
          "Las solicitudes de notificación de escritorio solo están disponibles en tiempo de ejecución web.",
        requestUnavailable: "RequestPermission() de la API de notificación web no está disponible.",
        requestFailed: "No se pudo solicitar permiso de notificación: {{message}}",
        unexpectedState: "Estado de permiso de notificación inesperado: {{state}}",
      },
      microphone: {
        webOnly:
          "El estado del micrófono de escritorio solo está disponible en tiempo de ejecución web.",
        navigatorUnavailable: "Navigator no está disponible en este entorno.",
        granted: "Se concede acceso al micrófono.",
        denied: "El acceso al micrófono está denegado en la configuración del sistema.",
        notGranted: "Aún no se ha concedido el permiso para el micrófono.",
        unexpectedState: "Estado de permiso de micrófono inesperado: {{state}}",
        statusApiUnavailable:
          "La API de estado del micrófono no está disponible en este tiempo de ejecución. Utilice Solicitud para comprobar el acceso.",
        queryFailed: "No se pudo consultar el estado del micrófono: {{message}}",
        captureUnavailable: "La captura de micrófono no está disponible en este entorno.",
        permissionApiUnavailable:
          "La API de estado de permiso no está disponible. Utilice Solicitud para comprobar el acceso.",
        requestsWebOnly:
          "Las solicitudes de micrófono de escritorio solo están disponibles en tiempo de ejecución web.",
        captureApiUnavailable: "La API de captura de micrófono no está disponible en este entorno.",
        requestDenied: "El usuario o el sistema denegaron el permiso del micrófono.",
        noDevice: "No se encontró ningún dispositivo de micrófono.",
        requestFailed: "No se pudo solicitar el permiso del micrófono: {{message}}",
      },
      empty: {
        notifications: "El estado de la notificación aún no se ha verificado.",
        microphone: "El estado del micrófono aún no se ha comprobado.",
      },
      testNotification: {
        title: "Prueba de notificación de Amble",
        notDelivered:
          "La notificación no fue entregada. Verifique Configuración del sistema > Notificaciones.",
        failed: "No se pudo enviar la notificación.",
      },
    },
    integrations: {
      cli: {
        statusFailed: "No se puede verificar el estado de instalación de CLI.",
        keptForeign:
          "Se conservó un comando que Amble no instaló. Elimínalo tú mismo para desinstalarlo.",
      },
    },
  },
  startup: {
    errorTitle: "algo salió mal",
    errorDescription:
      "El servidor local no pudo iniciarse. Si esto continúa sucediendo, informe el problema en GitHub e incluya los registros a continuación.",
    repair: {
      action: "Reparar archivos de inicio",
      actionBusy: "Reparando archivos de inicio...",
      busyDetail:
        "Comprobando los archivos de inicio y confirmando que no haya ningún host de Amble en ejecución.",
      backupKept: "El archivo original se conservó en {{path}}.",
      results: {
        unavailable:
          "Esta versión de Amble no puede reparar los archivos de inicio en el equipo conectado.",
        started: {
          repaired: "Se reparó el archivo de inicio y se inició el host local.",
          filesValid: "Los archivos de inicio ya eran válidos. Se inició el host local.",
        },
        notStarted: {
          repaired: "Se reparó el archivo de inicio, pero el host local no se inició.",
          filesValid: "Los archivos de inicio ya eran válidos y el host local no se inició.",
        },
        blocked: {
          startInFlight:
            "Amble ya está iniciando el host local. Espere a que termine e inténtelo de nuevo.",
          ownerRunning:
            "Todavía hay un host de Amble en ejecución para este equipo, así que el archivo de inicio no se modificó.",
          ownerUnverified:
            "Amble no pudo confirmar si hay un host en ejecución para este equipo, así que el archivo de inicio no se modificó.",
          fileChanged:
            "El archivo de inicio cambió mientras se comprobaba, así que no se reemplazó nada.",
          unsupportedFile: "Amble no reemplazará este archivo.",
          readFailed: "Amble no pudo leer el archivo de inicio, así que no se reemplazó nada.",
          replaceFailed: "Amble no pudo reemplazar el archivo de inicio, así que no se movió nada.",
        },
      },
      prerequisites: {
        stopHost: "Detenga el host de Amble de este equipo y vuelva a intentarlo.",
        confirmNoHost:
          "Confirme que no haya ningún host de Amble en ejecución para este equipo y vuelva a intentarlo.",
        retryRepair: "Elija Reparar archivos de inicio de nuevo.",
        inspectFile: "Revise el archivo de abajo y elimínelo o cámbiele el nombre usted mismo.",
        permissions: "Compruebe que Amble pueda escribir en esa carpeta y vuelva a intentarlo.",
      },
    },
  },
  openProject: {
    tiles: {
      addProject: {
        description: "Abra una carpeta en su máquina",
      },
      importSession: {
        title: "Importar sesión",
      },
      setupProviders: {
        title: "Proveedores de configuración",
        description: "Configurar Claude Code, Codex y más",
      },
      pairDevice: {
        description: "Conecta tu teléfono a este demonio",
      },
    },
  },
  projectPicker: {
    browse: "Explorar…",
    errors: {
      directory_not_found: "No se encontró el directorio.",
    },
  },
  branchSwitcher: {
    uncommittedMessage: "Tienes cambios no confirmados. ¿Guardarlos antes de cambiar de sucursal?",
    restoreStashTitle: "¿Restaurar cambios ocultos?",
    restoreStashMessage:
      "Esta rama ha ocultado cambios de una sesión anterior. ¿Quieres restaurarlos?",
    later: "Más tarde",
  },
  imageAttachmentPicker: {
    permissionMessage: "Permita el acceso a su biblioteca de fotos para adjuntar imágenes.",
    dialogTitle: "Adjuntar imágenes",
    dialogFilterName: "Imágenes",
  },
  workspaceSetup: {
    errors: {
      failedCreateWorktree: "No se pudo crear el árbol de trabajo",
      hostDisconnected: "Host no está conectado",
      pendingRequired: "No hay ninguna configuración de espacio de trabajo pendiente",
      composerStateRequired: "Se requiere el estado del compositor de configuración Workspace",
    },
  },
  onboarding: {
    setup: {
      skip: "Omitir configuración",
      steps: {
        providers: {
          description: "Amble usa las CLI de agentes que ya están en este ordenador",
        },
        projects: {
          title: "Añade tus proyectos",
          description: "Dónde quieres que trabajen tus agentes",
          addProject: "Añadir proyecto",
          added: "Añadido",
          suggestions: {
            lastUsed: "Último uso {{time}}",
            addSelected_one: "Añadir {{count}} proyecto",
            addSelected_other: "Añadir {{count}} proyectos",
            adding: "Añadiendo…",
            addFailed: "No se pudo añadir esta carpeta",
          },
        },
        orchestration: {
          label: "Orquestación",
        },
        plugins: {
          label: "Complementos",
          designHint: "Diseña y maqueta interfaces junto a tus agentes.",
          videoHint: "Edita vídeo en el panel principal con la ayuda de los agentes de Amble.",
          title: "Complementos",
          description:
            "Elige los complementos que quieres descargar. Puedes añadirlos o quitarlos más tarde en Ajustes > Complementos.",
          none: "Ahora mismo no hay complementos para descargar. Puedes encontrarlos más tarde en Ajustes > Complementos.",
          failed:
            "Algunos complementos no se instalaron. Inténtalo de nuevo o desactívalos para omitirlos.",
          installed: "Ya está en este equipo",
          installing: "Descargando e instalando…",
          done: "Instalado",
          skipped: "Omitido. Puedes instalarlo más tarde en Ajustes > Complementos.",
          retry: "Reintentar",
          later:
            "Este equipo no puede descargar complementos desde aquí. Instálalos más tarde en Ajustes > Complementos.",
        },
        phone: {
          label: "Móvil",
          description:
            "La app móvil nativa completa te permite controlar cualquier ordenador con Amble desde tu teléfono",
          connectTitle: "Elige cómo conectarte",
          openConnectDocs: "Abrir la documentación de conectividad",
          relay: {
            title: "Relé",
            hint: "Cifrado de extremo a extremo, escanea un código QR",
          },
          tailscale: {
            hint: "Requiere algo de configuración",
          },
        },
      },
    },
  },
  modelSelector: {
    noMatches: "Ningún modelo coincide con tu búsqueda",
    noMatchesForQuery: "Ningún modelo coincide con «{{query}}»",
    openProviderSettings: "Abrir configuración de {{provider}}",
    connectedSwitchingKeys: "Claves guardadas",
    addSwitchingConnection: "Add",
    editSwitchingList: "Edit list",
    addSwitchingKey: "Add key",
    addSwitchingAccount: "Add account",
    addToSwitching: "Agregar {{key}} al cambio automático",
    removeFromSwitching: "Quitar {{key}} del cambio automático",
    switchingAdded: "{{key}} se agregó al cambio automático",
    switchingRemoved: "{{key}} se quitó del cambio automático",
    switchingEmpty: "No hay conexiones seleccionadas",
    noMoreSwitchingConnections:
      "Todas las conexiones disponibles para este proveedor ya están en la lista.",
    createSwitchingConnection: "Crear una conexión nueva",
    addConnection: "Añadir conexión",
    switchingConnectionOwnerOnly:
      "Quienes tienen Acceso completo pueden crear una conexión nueva en Configuración → Conexiones.",
    switchingLimit: "Esta lista puede contener hasta 100 conexiones. Quita una para agregar otra.",
    keySelectionUnavailable:
      "Actualiza Amble en este equipo para agregar o quitar conexiones del cambio automático.",
    keySelectionSaveFailed: "No se pudo guardar la lista. La selección anterior sigue en uso.",
    keyOrder: "Key order",
    editKeyOrder: "Edit order",
    hideKeyOrder: "Done",
    moveKeyUp: "Move {{key}} up",
    moveKeyDown: "Move {{key}} down",
    keyMoved: "{{key}} se movió a la posición {{position}}",
    keyOrderSaveFailed:
      "No se pudo guardar el orden de las claves. El orden anterior sigue en uso.",
    keyOrderUnavailable: "Actualiza Amble en este equipo para cambiar el orden de las claves",
    keyOrderDraftScope: "Se usa para conversaciones nuevas en este dispositivo",
    keyOrderAgentScope: "Se usa para esta conversación",
  },
  providerCatalog: {
    search: "Proveedores de búsqueda",
    clearSearch: "Borrar búsqueda",
    actions: {
      addProvider: "Añadir {{provider}}",
      adding: "Añadiendo",
      installInstructions: "Instrucciones de instalación",
      installInstructionsFor: "Instrucciones de instalación de {{provider}}",
    },
  },
  providerSelection: {
    readiness: {
      modelDefaultsLoading: "Los valores predeterminados del modelo aún se están cargando",
      noModelAvailable: "No hay ningún modelo disponible para el proveedor seleccionado",
      hostDisconnected: "Host no está conectado",
    },
    notCheckedYet: "Aún sin comprobar",
    checkingModels: "Comprobando modelos…",
    failed: "Falló",
  },
  pairing: {
    hostPassword: {
      title: "Contraseña de {{host}}",
      label: "Contraseña del host",
    },
    hostConfirmation: {
      title: "¿Conectar con este host?",
      description:
        "Este host podrá ejecutar código en esta app y acceder a tus otros hosts conectados. Conéctate solo si lo reconoces.",
      descriptionChanged:
        "Este enlace cambia cómo te conectas a este host. El host podrá ejecutar código en esta app y acceder a tus otros hosts conectados. Conéctate solo si lo reconoces.",
    },
    connectionMethods: {
      title: "Agregar conexión",
      direct: {
        title: "Conexión directa",
      },
      remoteSsh: {
        description: "Conéctate mediante el cliente SSH de escritorio.",
      },
      scanQr: {
        title: "Escanea el código QR",
        description: "Conexión de retransmisión cifrada.",
      },
      pasteLink: {
        description: "Conexión de retransmisión cifrada.",
      },
    },
    direct: {
      title: "Conexión directa",
      helper: "Ingrese la dirección de un servidor de Amble.",
      fields: {
        password: "Contraseña",
        connectionUri: "URI de conexión",
      },
      passwordVisibility: {
        show: "Mostrar contraseña",
        hide: "Ocultar contraseña",
      },
      errors: {
        invalidConnection: "Conexión no válida",
        failedTitle: "La conexión falló",
        timedOut: "Se agotó el tiempo de conexión. Verifique el host/porty su red.",
        refused: "Conexión rechazada. ¿El servidor se está ejecutando en esta dirección?",
        hostNotFound: "Host no encontrado. Verifique el nombre de host e inténtelo nuevamente.",
      },
    },
    remoteSsh: {
      helper: "Conéctate a un daemon de Amble en el host remoto.",
      fields: {
        password: "Contraseña del daemon",
      },
      passwordVisibility: {
        show: "Mostrar contraseña",
        hide: "Ocultar contraseña",
      },
      errors: {
        invalidTarget: "Introduce un host ssh:// válido",
      },
    },
    link: {
      errors: {
        emptyOffer: "La carga útil de la oferta está vacía",
        invalid: "Enlace de emparejamiento no válido",
      },
      alert: {
        failedTitle: "El emparejamiento falló",
      },
    },
    scan: {
      webUnavailableBody:
        'El escaneo QR no es compatible con la compilación web. Utilice "Pegar enlace" en su lugar.',
      backToSettings: "Volver a configuración",
      cameraPermissionTitle: "Permiso de cámara",
      cameraPermissionBody:
        "Permita el acceso a la cámara para escanear el código QR de emparejamiento de su demonio.",
    },
    device: {
      relayDisabled: "El relé no está habilitado. Habilite el relé para emparejar un dispositivo.",
      enableTitle: "¿Habilitar el relé?",
      enableDescription:
        "El relé permite conectar este dispositivo desde cualquier lugar. El tráfico de emparejamiento está cifrado de extremo a extremo.",
      relayDocs: "Cómo funciona el relé",
      relayDocsAccessibility: "Leer cómo funciona el relé de Amble",
      enableRelay: "Habilitar relé",
      directConnectionHint:
        "Sin relé, conéctese directamente por TCP, Tailscale u otra VPN. No se crea ningún código QR.",
      tailscaleDocsAccessibility: "Leer cómo conectarse con Tailscale",
      updateRequired: "Actualice el host para habilitar el relé desde Amble Desktop.",
      hint: "Escanee este código QR con Amble en su teléfono o copie el enlace a continuación.",
      securityWarning:
        "Trata este enlace de emparejamiento como una contraseña. Cualquiera que lo tenga puede acceder a este daemon.",
      qrUnavailable: "Código QR no disponible.",
      qrAccessibility: "Código QR de emparejamiento",
    },
  },
  rewind: {
    scopeWarning:
      "Solo se pueden restaurar las ediciones guardadas por este agente. Los comandos y otras ediciones pueden permanecer.",
    descriptions: {
      conversation: "Volver a este mensaje. Los archivos actuales se quedan como están.",
      files:
        "Restaura las ediciones de archivos registradas hasta este punto. El chat se queda como está.",
      both: "Volver a este mensaje y restaurar las ediciones de archivos registradas.",
    },
    warning: "Esta acción no se puede deshacer.",
    actions: {
      conversation: "Rebobinar conversación",
    },
    review: "Review changes",
    reviewHint: "Consulta los archivos editados antes de decidir qué conservar",
  },
  serviceUrl: {
    message: "¿Abrir {{url}}?",
  },
  downloads: {
    hostUnavailable: "El host de descarga no está disponible.",
  },
  menu: {
    backdrop: "Fondo del menú",
  },
  subagents: {
    pillLabelWorking: "{{count}} en ejecución",
  },
  panels: {
    file: {
      filePanels: {
        openWith: "Abrir con…",
        option: "{{title}} — {{owner}}",
        builtin: {
          pdf: "PDF",
          office: "Documento de Office",
          apple: "Documento de Apple",
          spreadsheet: "Hoja de cálculo",
          ebook: "Libro electrónico",
          archive: "Archivo comprimido",
          source: "Código fuente",
          video: "Vídeo",
        },
      },
      directoryMissing: "No se encontró el directorio de Workspace.",
      notFound: "No se encontró el archivo",
      editor: {
        source: "Código fuente",
        fileSize: "Tamaño {{size}}",
        lines: "{{count}} líneas",
        cursor: "Línea {{line}}, columna {{column}}",
        conflictDescription: "Se conservó el búfer local. Elige qué versión mantener.",
        reloadTitle: "¿Recargar desde el disco?",
        reloadMessage: "Se perderán tus cambios locales.",
      },
    },
    pullRequest: {
      label: "Solicitud de extracción",
      subtitle: "Detalles de la solicitud de extracción",
      emptyTitle: "Aún no hay ninguna solicitud de extracción",
      emptyDescription: "Crea una solicitud para este checkout y consulta aquí sus detalles.",
    },
    diff: {
      changesSubtitle: "Diferencias del árbol de trabajo",
      directoryMissing: "No se encontró el directorio de Workspace.",
    },
  },
  toolCallDetails: {
    output: "Producción",
  },
  turnSummary: {
    showMore: "Mostrar más",
  },
  toolCallGroup: {
    thought: "Razonó",
    editedFiles: {
      one: "editó {{count}} archivo",
      other: "editó {{count}} archivos",
    },
    commands: {
      one: "ejecutó {{count}} comando",
      other: "ejecutó {{count}} comandos",
    },
    readFiles: {
      one: "leyó {{count}} archivo",
      other: "leyó {{count}} archivos",
    },
    searches: {
      one: "buscó {{count}} vez",
      other: "buscó {{count}} veces",
    },
    otherTools: {
      one: "usó {{count}} herramienta adicional",
      other: "usó {{count}} herramientas adicionales",
    },
    paseoCalls: {
      one: "llamó an Amble {{count}} vez",
      other: "llamó an Amble {{count}} veces",
    },
  },
  contextWindow: {
    sessionCost: "Costo de la sesión {{cost}}",
  },
  review: {
    feedback: {
      "no-agents": "Abre una pestaña de agente en este espacio de trabajo para enviar comentarios.",
      disconnected: "Conéctate al host para enviar comentarios.",
      failed: "No se pudieron enviar los comentarios. Inténtalo de nuevo.",
      prompt: "Por favor, atiende esta revisión de código.",
    },
    comment: {
      add: "Agregar comentario de revisión",
      edit: "Editar comentario de revisión",
      delete: "Eliminar comentario de revisión",
      label: "Comentario de revisión",
      cancelAccessibility: "Cancelar comentario de revisión",
      saveAccessibility: "Guardar comentario de revisión",
    },
  },
  providerUsage: {
    account: {
      weeklyRemaining: "{{percent}}% restante esta semana",
      monthlyRemaining: "{{percent}}% restante este mes",
      usageFailed: "Error al cargar el uso",
      weeklyUnavailable: "Uso semanal no disponible",
      drawerLabel: "{{account}}, {{summary}}",
    },
    off: "El uso está desactivado en {{host}}.",
    options: "Configuración",
    showInSidebarHint: "Los períodos fijados aparecen al pie de la barra lateral",
    signInAgain: "Vuelve a iniciar sesión.",
    loginRejected: "Inicio de sesión rechazado (HTTP {{status}}). {{remedy}}",
    loginExpired: "La sesión caducó {{relativeTime}}. {{remedy}}",
    hostUnavailable: "Conéctate a {{host}} para ver el uso del proveedor",
    clientUnavailable: "La conexión con el host no está lista",
    labels: {
      session: "Sesión",
      codeReview: "Revisión de código",
      credits: "Créditos",
      monthlyCredits: "Créditos mensuales",
    },
    timing: {
      lastUpdated: "Última actualización {{relativeTime}}",
      resetTimePassed: "Pasó la hora de restablecimiento",
      runsOutNow: "se agota ahora",
      runsOutIn: "se agota en {{duration}}",
    },
  },
  settings: {
    loading: "Cargando configuración...",
    groups: {
      app: "Aplicación",
    },
    hostPicker: {
      switchHost: "Cambiar de anfitrión",
    },
    backToWorkspace: "Atrás",
    addHost: "Agregar anfitrión",
    sections: {
      marketplace: "Marketplace",
      diagnostics: "Diagnóstico",
      account: "Cuenta",
      billing: "Facturación",
    },
    files: {
      unavailable: "No está en un host conectado",
      empty: "Los paneles de archivo aparecen aquí cuando un plugin añade uno",
    },
    notifications: {
      playSoundHint: "Reproduce un sonido cuando llega una notificación de escritorio",
      test: "Probar notificación",
      testHint: "Envía una notificación con esta configuración",
      sentTitle: "Notificación de prueba enviada",
      sentDescription: "Amble entregó la notificación al sistema operativo.",
      sendFailedTitle: "No se pudo enviar la notificación de prueba",
      scopeHint:
        "Elige qué te interrumpe en este dispositivo. Tus otros dispositivos conservan sus propios ajustes.",
      info: "Los avisos de una conversación permanecen silenciosos mientras está visible y en primer plano. Los permisos de notificaciones del sistema siguen aplicándose.",
      permissionsLink: "Abrir permisos",
      mode: {
        title: "Notificarme sobre",
        mine: {
          label: "Solo mis prompts",
          description:
            "Solo te avisan los prompts enviados desde este dispositivo, incluidos los prompts en cola. Elige los eventos abajo.",
        },
        all: {
          label: "Toda la actividad",
          description:
            "Te avisan todos los prompts, además de terminales que requieren atención y aplicaciones que no inician. Elige los eventos abajo.",
        },
        off: {
          label: "Desactivado",
          description:
            "Desactiva los avisos de actividad en este dispositivo. Las actualizaciones, los errores y las solicitudes de permisos siguen visibles en Amble.",
        },
      },
      sound: {
        title: "Sonido y prueba",
      },
      tone: {
        section: "Sonido",
        label: "Sonido de notificación",
        systemHint: "El sonido habitual de tu dispositivo.",
        toneHint: "Amble lo reproduce, incluso en No molestar.",
        mutedHint: "Activa Reproducir sonido para oírlo.",
        system: "Sonido del sistema",
        chime: "Carillón",
        ding: "Ding",
        bell: "Campana",
        marimba: "Marimba",
        bubble: "Burbuja",
        soft: "Suave",
      },
      activeDeviceFirst: {
        title: "Notificar primero al dispositivo que estás usando",
        label: "Notificar primero al dispositivo que estás usando",
        hint: "El dispositivo usado en los últimos dos minutos recibe el aviso al momento. Los demás esperan 90 segundos y solo reciben avisos de chats sin leer. Las solicitudes de permiso y las preguntas llegan a todos los dispositivos a la vez.",
      },
      delivery: {
        title: "Estado de entrega",
        disconnected: "Vuelve a conectar este equipo para aplicar los cambios de notificaciones.",
        oldHost:
          "Actualiza el host de Amble de este equipo para usar la configuración de notificaciones.",
      },
      digest: {
        title: "Finish summaries",
        scopeHint:
          "El trabajo rutinario finalizado se agrupa en este dispositivo. Tus otros dispositivos conservan sus propios ajustes.",
        enabled: {
          label: "Group finished work",
          hint: "Combina las alertas de agentes finalizados en un solo resumen. Las solicitudes de permisos, los fallos y la atención de terminales llegan siempre de inmediato.",
        },
        interval: {
          label: "Send summary every",
          option: "Every {{minutes}} minutes",
        },
        summary: {
          title: "{{count}} completions",
          more: "+{{count}} more",
          truncated: "Se omitieron los avisos anteriores de este resumen.",
        },
      },
    },
    hostSections: {
      startup: {
        label: "Abrir Amble al iniciar",
        hint: "Abrir Amble cuando inicies sesión en este ordenador",
        loading: "Cargando la configuración de inicio...",
        saving: "Guardando...",
        development: "Disponible en la aplicación de escritorio instalada",
        approval: "Permite Amble en Ajustes del Sistema de macOS > General > Ítems de inicio",
        blocked: "Activa Amble en Configuración de Windows > Aplicaciones > Inicio",
        loadFailed:
          "No se pudo cargar la configuración de inicio. Inténtalo de nuevo. (DESKTOP_STARTUP_READ_FAILED)",
        saveFailed:
          "No se pudo cambiar la configuración de inicio. Inténtalo de nuevo. (DESKTOP_STARTUP_SAVE_FAILED)",
        retry: "Intentar de nuevo",
      },
      providerUpdates: {
        title: "Actualizaciones de las CLI de proveedores",
        label: "Actualizar automáticamente las CLI de proveedores",
        hint: "Buscar cada 5 horas e instalar actualizaciones compatibles con Amble en este ordenador. Las sesiones en curso y los comandos CLI personalizados no cambian.",
        loading: "Cargando la configuración de actualización de este ordenador…",
        saving: "Guardando…",
        offline: "Conéctate a este ordenador para cambiar las actualizaciones automáticas.",
        unavailable:
          "No se pudo cargar la configuración de actualización. Vuelve a conectarte para reintentarlo.",
        failed:
          "No se pudieron guardar las actualizaciones automáticas. Inténtalo de nuevo. (PROVIDER_AUTO_UPDATE_SAVE_FAILED)",
        lastChecked: "Última comprobación: {{time}}.",
        status: {
          updated: "Se actualizaron {{providers}}.",
          upToDate: "Todas las CLI compatibles están actualizadas.",
          noneChecked: "Ninguna CLI instalada puede informar de una actualización.",
          failed:
            "No se pudo actualizar {{provider}}. Abre Configuración > IA y agentes y actualízala allí. ({{reason}})",
          failedUnknown:
            "No se pudo actualizar una CLI de proveedor. Abre Configuración > IA y agentes e inténtalo allí.",
        },
      },
      extensions: "Extensions",
      webAccess: {
        connectionDisabled:
          "Las conexiones web están desactivadas. Activa el acceso web para usar enlaces de emparejamiento y encontrar los equipos de tu cuenta.",
        activationFailed:
          "No se pudieron activar las conexiones web. Revisa la configuración de inicio del relay en este equipo e inténtalo de nuevo.",
        on: "El acceso web está permitido. La disponibilidad del relay depende de la configuración y la conexión de este equipo.",
        off: "El acceso web está bloqueado. Las conexiones del relay de Amble a este equipo están desactivadas.",
        loading: "Cargando el acceso web…",
        failed: "No se pudo contactar con el host.",
      },
    },
    metadataGeneration: {
      title: "Generación de metadatos",
      description:
        "Elige el modelo que Amble usa para títulos de espacios de trabajo, nombres de ramas, mensajes de commit y borradores de pull requests",
      selection: "Selección de modelo",
      automatic: "Automática",
      automaticHint: "Amble elige un modelo rápido disponible",
      docs: "Documentación",
      saveError: "No se pudo actualizar la generación de metadatos",
    },
    voice: {
      offline: "Conéctate a este host para configurar la voz.",
      saveError: "No se pudo actualizar la configuración de voz",
      languagePlaceholder: "Detección automática",
      openai: {
        baseUrlHint: "Para servidores compatibles con OpenAI. Déjala vacía para usar OpenAI.",
      },
      models: {
        deleteTitle: "¿Eliminar {{label}}?",
        deleteMessage: "Esto libera {{size}}. Puedes volver a descargarlo más tarde.",
        moreLanguages: "{{languages}} y {{count}} más",
      },
      hostedSection: "Voz alojada",
      hostedNoComputer: "Conecta un equipo para ver su cuota de voz alojada.",
      hostedUnknown: "Este equipo no informa de ninguna cuota de voz alojada.",
      hostedUnlimited: "Incluido en tu plan para {{computerName}}.",
      hostedRemaining: "Quedan {{minutes}} min para {{computerName}}.",
      hostedExhausted: "No queda tiempo de voz alojada para {{computerName}}.",
    },
    general: {
      sending: "Envío",
      setup: {
        label: "Configuración inicial",
        description:
          "Vuelve a recorrer apariencia, proveedores, proyectos y emparejamiento del teléfono",
        action: "Mostrar configuración de nuevo",
      },
      browserData: {
        description:
          "Las pestañas del navegador comparten inicios de sesión y datos de sitios en Amble.",
        confirmTitle: "¿Borrar los datos del navegador?",
        confirmMessage:
          "Se cerrarán las sesiones de los sitios y se recargarán las pestañas abiertas del navegador.",
      },
      defaultSend: {
        label: "Envío predeterminado",
        descriptions: {
          interrupt:
            "Cuando el agente se está ejecutando, Enter interrumpe. Command/Ctrl+Enter pone en cola.",
          steer:
            "Cuando el agente se está ejecutando, Enter dirige el turno activo. Command/Ctrl+Enter pone en cola.",
          queue:
            "Cuando el agente se está ejecutando, Enter pone en cola. Command/Ctrl+Enter envía.",
        },
        commandEnterDescriptions: {
          interrupt:
            "Cuando el agente se está ejecutando, {{modifier}}+Enter interrumpe. Enter inserta una línea nueva.",
          steer:
            "Cuando el agente se está ejecutando, {{modifier}}+Enter dirige el turno activo. Enter inserta una línea nueva.",
          queue:
            "Cuando el agente se está ejecutando, {{modifier}}+Enter pone en cola. Enter inserta una línea nueva.",
        },
      },
      sendShortcut: {
        label: "Atajo de envío",
      },
      terminalScrollback: {
        description: "Líneas mantenidas en el búfer de terminal incorporado",
        accessibilityLabel: "Líneas del historial de terminal",
      },
      showThinking: {
        label: "Mostrar razonamiento",
        description:
          "Solicita y muestra resúmenes de razonamiento cuando sean compatibles. Se aplica a las respuestas nuevas.",
      },
      chatDisplay: {
        label: "Visualización del chat",
        description: "Cuánto del trabajo del agente muestra el chat",
      },
      language: {
        description: "Idioma de la aplicación",
        options: {
          ar: "العربية",
          es: "Español",
          fr: "Français",
          ja: "日本語",
          ko: "한국어",
          ptBR: "Português brasileiro",
          ru: "Русский",
          zhCN: "中文",
        },
      },
      syncSection: "Sincronización",
    },
    diagnostics: {
      title: "Diagnóstico",
      playbackFailed: "Error de reproducción: {{message}}",
      errorHistory: {
        quickUnresolvedCount: "Sin resolver ({{count}})",
        quickAllCount: "Todos los problemas ({{count}})",
        title: "Historial de errores",
        rowTitle: "Historial de errores por dispositivo",
        rowHint:
          "Fallos de emparejamiento, compilaciones, vistas previas, permisos y la propia app",
        emptyHint:
          "Aún no hay fallos registrados. Los problemas aparecen aquí con su hora y código.",
        open: "View",
        summary: "{{count}} recorded across {{devices}} devices",
        latest: "Most recent: {{code}} at {{time}}",
        deviceHint: "{{device}} · {{kind}} · {{count}} entries",
        entryMeta: "{{severity}} · {{state}} · {{time}}",
        copied: "Detalles del error copiados",
        copiedAll: "Historial de errores copiado",
        copyFailed: "No se pudo copiar el historial de errores",
        copyAll: "Copy redacted",
        clearDeviceLabel: "Clear",
        clearDevice: "Borrar el historial de errores de {{device}}",
        clearAll: "Borrar el historial de errores",
        filterAll: "All",
        filterDevice: "Device",
        filterCode: "Code",
        filterResolution: "Status",
        filterDate: "Date",
        severity: {
          info: "Info",
          warning: "Warning",
          error: "Error",
          fatal: "Fatal",
        },
        resolution: {
          all: "All",
          open: "Abrir",
          retrying: "Retrying",
          resolved: "Resolved",
          dismissed: "Dismissed",
          superseded: "Superseded",
        },
        range: {
          all: "Any time",
          "24h": "Last 24 hours",
          "7d": "Last 7 days",
          "30d": "Last 30 days",
        },
        action: {
          retry: "Retry",
          regrant: "Re-grant",
          restart: "Restart",
          copy: "Copy",
          resolve: "Mark resolved",
          dismiss: "Dismiss",
          reopen: "Reopen",
        },
        followUpRetry: "Vuelve a intentar la acción que falló.",
        followUpRegrant: "Vuelve a conceder el acceso en Dispositivos y acceso.",
        followUpRestart: "Reinicia la app o el servicio que falló.",
        recentTitle: "Problemas recientes",
        recentSubtitle: "Consulta y resuelve problemas de conexión y acceso.",
        quickAll: "Todos los problemas",
        quickUnresolved: "Sin resolver",
        localSource:
          "Registrado en este dispositivo. Amble no recopila registros de otros equipos.",
        scopedSource: "Solo se muestran los problemas de tus apps compartidas.",
        whatToDoNext: "Qué hacer a continuación",
        technicalDetails: "Detalles técnicos",
        techCode: "Código",
        techLocalTime: "Hora local",
        techReview: "Revisa estos detalles antes de compartirlos.",
        copyDetails: "Copiar detalles censurados",
        filtersToggle: "Filtros",
        showAll: "Mostrar los {{count}} problemas",
        occurrences: "{{count}} ocurrencias guardadas",
        historyTitle: "Historial de ocurrencias",
        historyHint:
          "Ocurrencias guardadas, de la más reciente a la más antigua. Es posible que los registros antiguos ya no se conserven.",
        moreOccurrences: "Mostrar más ocurrencias",
        techSession: "Sesión",
        techTransport: "Conexión",
        howRetry: "Cómo reintentar",
        howRegrant: "Cómo reconectar",
        howRestart: "Cómo reiniciar",
      },
    },
    about: {
      appVersion: "Versión de la aplicación",
      whatsNewHint: "Notas de versión de cada release",
      versionDiffers: "La versión difiere de este dispositivo.",
      updates: {
        installTitle: "Instalar actualización de escritorio",
        installConfirm: "Instalar actualización",
        updateTo: "Actualización a {{version}}",
        alertMessage: "No se puede abrir el cuadro de diálogo de confirmación de actualización.",
      },
    },
    appearance: {
      theme: {
        options: {
          forest: "Bosque",
          teal: "Verde azulado",
          plum: "Ciruela",
          rose: "Rosa",
        },
      },
      composerIndicator: {
        title: "Indicador del cuadro de mensaje",
        label: "Muestra",
        options: {
          "context-and-usage": "Contexto y uso",
          context: "Contexto",
          usage: "Uso",
        },
        descriptions: {
          "context-and-usage":
            "El anillo muestra cuánto contexto de la conversación se ha usado. El número muestra el uso de cuenta seleccionado.",
          context: "El anillo y el número muestran cuánto contexto de la conversación se ha usado.",
          usage: "El anillo y el número muestran el uso de cuenta seleccionado.",
        },
      },
      chatOutline: {
        title: "Navegación del chat",
        description: "Previsualiza tus instrucciones y salta a mensajes anteriores",
      },
      sidebar: {
        view: {
          unavailable:
            "La vista seleccionada no está disponible o está desactivada. Se muestra la vista predeterminada.",
        },
        header: {
          description:
            "Elige qué elementos aparecen en la parte superior de la barra lateral y en qué orden",
        },
        footer: {
          description:
            "Elige qué filas aparecen en la parte inferior de la barra lateral y en qué orden. Añadir proyecto y la fila de iconos siempre se muestran",
        },
      },
      fonts: {
        interfaceFontHint:
          "Utilizado en toda la aplicación. Déjelo vacío para el valor predeterminado del sistema.",
        interfaceSize: "Tamaño de interfaz",
        interfaceSizeHint: "Se usa en la navegación, los controles y las etiquetas",
        interfaceSizeAccessibility: "Tamaño de fuente de interfaz",
        contentSize: "Tamaño de contenido",
        contentSizeAccessibility: "Tamaño de fuente de contenido",
        codeFont: "Fuente de código",
        codeFontHint:
          "Se utiliza en código, diferencias y salida del terminal. Déjelo vacío para el valor predeterminado del sistema.",
        codeFontAccessibility: "Familia de fuentes de código",
        codeSize: "Tamaño del código",
        codeSizeHint: "Se usa en código, diferencias y la salida del terminal",
        codeSizeAccessibility: "Tamaño de fuente del código",
      },
      layout: {
        title: "Diseño",
        contentWidthHint: "Ancho máximo del chat y de los archivos Markdown en pantallas anchas",
        contentWidthAccessibility: "Ancho del contenido en píxeles",
        reset: "Restablecer",
        resetAccessibility: "Restablecer el ancho del contenido",
      },
      syntax: {
        highlightThemeHint: "Colores para el código, independientemente del tema de la aplicación.",
        previewAccessibility:
          "Vista previa en vivo de la tipografía de contenido, el tema de sintaxis y la fuente del código",
        previewContent: "Vista previa de contenido y código",
      },
    },
    shortcuts: {
      unavailableOnMobile: "Los atajos de teclado solo están disponibles en el escritorio",
      captureIndexPrompt: "Termina con un número del 1 al 9.",
      actions: {
        clearSearch: "Borrar búsqueda",
      },
      sections: {
        tabsPanes: "Pestañas y paneles",
        layout: "Diseño",
        remoteDesktop: "Escritorio remoto",
      },
      help: {
        newWorkspace: "Nuevo",
        newWorktree: "Nuevo árbol de trabajo",
        newTab: "Nueva pestaña",
        closeCurrentTab: "Cerrar pestaña actual",
        jumpToTab: "Saltar a la pestaña",
        previousTab: "Pestaña anterior",
        nextTab: "Pestaña siguiente",
        moveTabLeft: "Mover pestaña hacia la izquierda",
        moveTabRight: "Mover pestaña a la derecha",
        moveTabUp: "Mover pestaña hacia arriba",
        moveTabDown: "Mover pestaña hacia abajo",
        toggleSettings: "Alternar configuración",
        interruptAgent: "agente de interrupción",
        closeRemoteDesktop: "Cerrar escritorio remoto",
        exitRemoteDesktopFullscreen: "Salir de pantalla completa",
      },
      helpNotes: {
        showKeyboardShortcuts: "Disponible cuando el foco no está en un campo de texto o terminal.",
        closeRemoteDesktop: "Desconecta la sesión de escritorio remoto que tiene el foco.",
        exitRemoteDesktopFullscreen: "Mantiene conectada la sesión de escritorio remoto.",
      },
    },
    integrations: {
      docs: {
        openCli: "Abrir la documentación de CLI",
      },
      commandLine: {
        title: "línea de comando",
      },
      beta: "Beta",
      slack: {
        description: "Lee los hilos de Slack que enlazas",
      },
      teams: {
        description: "Lee los hilos de Microsoft Teams que enlazas",
      },
      discord: {
        description:
          "Lee mensajes de servidores de Discord y conversaciones cercanas desde un enlace",
        tokenLabel: "Bot token",
        tokenHint:
          "Crea un bot de Discord, habilita el intent Message Content e instálalo con View Channel y Read Message History. Pega su token de bot. Al guardar se almacena el token; el acceso se comprueba al leer un enlace.",
      },
      linear: {
        description:
          "Permite a los agentes leer una incidencia de Linear vinculada y sus comentarios. Es independiente de la conexión de Tareas.",
        tokenLabel: "Personal API key",
        tokenHint:
          "Crea una clave de API personal en Configuración de Linear → Seguridad y acceso con permiso de lectura para los equipos que necesites. Al guardar se almacena la clave; el acceso se comprueba al leer un enlace.",
      },
      github: {
        description:
          "Lee conversaciones de incidencias y solicitudes de extracción de GitHub desde los enlaces que compartas.",
        tokenLabel: "Personal access token",
        tokenHint:
          "Usa un token de grano fino para los repositorios que necesites, con Issues y Pull requests en solo lectura. Puede requerirse la aprobación de la organización. Esta conexión es independiente del inicio de sesión de GitHub CLI.",
      },
      notion: {
        description:
          "Lee resúmenes de proyecto y páginas de referencia de Notion desde los enlaces que compartas.",
        tokenLabel: "Token de conexión interna",
        tokenHint:
          "Crea una conexión interna de Notion con Read content habilitado y agrégala a cada página desde el menú Conexiones de la página. Pega su token aquí; solo se pueden leer las páginas compartidas.",
      },
      connection: {
        setupGuide: "Setup guide",
        openSetupGuide: "Abrir la guía de configuración de {{provider}}",
        tokenLabel: "Token de acceso",
        tokenPlaceholder: "Pega tu token de acceso",
        showToken: "Mostrar token",
        hideToken: "Ocultar token",
        tokenHint: "Pega un token que el host pueda usar para leer mensajes.",
        save: "Guardar",
        saving: "Guardando...",
        saveFailed: "No se pudo guardar el token.",
        updateHost: "Actualiza el host para gestionar las integraciones.",
      },
    },
    permissions: {
      microphone: "Micrófono",
    },
    host: {
      password: {
        guidance: "Elimina este host y vuelve a añadirlo con la contraseña que pide este daemon.",
      },
      appearance: {
        color: {
          options: {
            indigo: "Índigo",
            amber: "Ámbar",
          },
        },
      },
      badges: {
        relay: "Relé",
      },
      connections: {
        removeTitle: "Quitar conexión",
        removeMessage: "¿Quitar {{name}}? Esto no se puede deshacer.",
        removeErrorMessage: "No se puede eliminar la conexión",
        timeout: "Se acabó el tiempo",
      },
      pairDevices: {
        rowHint: "Escanee un código QR o copie un enlace para conectar su teléfono a este host",
      },
      skills: {
        sectionTitle: "Habilidades de orquestación",
        title: "Habilidades de orquestación",
        description: "Enseña a tus agentes a usar las herramientas de Amble",
        statusFailed: "No se puede comprobar el estado de las habilidades de orquestación.",
        updateFailed: "No se pueden actualizar las habilidades de orquestación.",
        uninstallFailed: "No se pueden desinstalar las habilidades de orquestación.",
        saveSelectionFailed: "No se puede guardar la selección de habilidades de orquestación.",
        updateAvailable: "Actualización disponible",
        updateTitle: "¿Actualizar las habilidades de Amble?",
        uninstallTitle: "¿Desinstalar las habilidades de Amble?",
        uninstallMessage:
          "Elimina todas las habilidades de orquestación de Amble de ~/.agents, ~/.claude, ~/.codex.",
        chooseAllHint:
          "Mantén instaladas todas las habilidades incluidas, también las que se agreguen después.",
        chooseEmpty: "Esta versión no incluye habilidades.",
        removeTitle: "¿Eliminar las habilidades deseleccionadas?",
        removeMessage:
          "{{skills}} se eliminarán de ~/.agents, ~/.claude y ~/.codex. También se elimina todo lo que hayas añadido dentro de esas carpetas de habilidades.",
        saveFailed: "No se pudo guardar tu selección de habilidades.",
        catalog: {
          title: "Habilidades",
          scope:
            "Habilidades instaladas e incluidas en {{computer}}. Las carpetas de habilidades de los proyectos quedan fuera de esta vista del equipo.",
          scopeProjects:
            "Habilidades de {{computer}} y de sus proyectos registrados. Las habilidades de un proyecto se aplican a los agentes que trabajan en él.",
          projectLabel: "Proyecto: {{project}}",
          computerLabel: "Equipo: {{computer}}",
          unsupported: "Actualiza este equipo para explorar y editar habilidades.",
          offline: "Conéctate a este equipo para ver sus habilidades.",
          offlineDraft:
            "Este equipo está desconectado. Tu borrador de habilidad sin guardar volverá cuando se reconecte.",
          ownerOnly:
            "Solo un propietario de este equipo puede explorar sus habilidades compartidas en todo el host.",
          search: "Buscar habilidades",
          refresh: "Actualizar",
          clearSearch: "Borrar la búsqueda de habilidades",
          allProviders: "Todos los agentes",
          providerFilter: "Filtrar habilidades por agente: {{provider}}",
          resultCount: "{{shown}} de {{total}} habilidades",
          resetFilters: "Borrar filtros",
          noResults: "Ninguna habilidad coincide con estos filtros.",
          loading: "Cargando habilidades…",
          loadFailed: "No se pudieron cargar las habilidades de este equipo.",
          missing: "Esta habilidad ya no está disponible en este equipo. Actualiza la lista.",
          empty: "No hay habilidades coincidentes en este equipo.",
          choose: "Elige una habilidad para leer sus instrucciones.",
          bundled: "Incluida en Amble",
          userOwned: "Del usuario",
          projectOwned: "Del proyecto",
          installed: "Instalada",
          available: "Disponible",
          instructions: "Instrucciones de la habilidad",
          files: "Archivos asociados: {{files}}",
          none: "Ninguna",
          readOnlyAccess: "Tu conexión permite leer las habilidades, pero no modificarlas.",
          managedHint:
            "Amble gestiona las instrucciones incluidas. Quita esta habilidad de los agentes o edita tu propia copia.",
          edit: "Editar instrucciones",
          reload: "Recargar la última versión",
          unsavedDraft: "Guarda o cancela tu borrador antes de elegir otra habilidad.",
          saveFailed:
            "No se pudieron guardar las instrucciones de la habilidad. Tu borrador se conserva.",
          conflict:
            "Esta habilidad cambió en el equipo. Tu borrador se conserva; Recargar la última versión lo descarta y abre la versión actual.",
          removeConflict: "Esta habilidad cambió en el equipo. Actualízala antes de eliminarla.",
          removeTitle: "¿Eliminar {{name}}?",
          removeManagedEffect:
            "Eliminar {{name}} de las carpetas de habilidades de agentes gestionadas por Amble en {{computer}}. La copia incluida en el catálogo permanece. El host confirmará cada carpeta que vaya a eliminar.",
          removeUserEffect:
            "Eliminar el archivo SKILL.md de {{name}} en {{computer}}. Sus archivos asociados permanecen en la carpeta de la habilidad.",
          removeProjectEffect:
            "Eliminar el archivo SKILL.md de {{name}} del proyecto {{project}} en {{computer}}. Sus archivos asociados permanecen en la carpeta de la habilidad.",
          removeFailed: "No se pudo eliminar la habilidad. Actualiza e inténtalo de nuevo.",
        },
      },
      orchestration: {
        title: "Orquestación",
        unavailable: "Conéctese a este host para administrar la orquestación",
        enableTools: {
          hint: "Los agentes podrán gestionar árboles de trabajo, agentes y horarios.",
        },
      },
      agents: {
        resumeOnStartup: {
          info: "Vuelve a abrir los agentes que estaban trabajando cuando se detuvo el host y envía el mensaje de reanudación. Se aplica tras reinicios normales y fallos.",
          hint: "Continuar automáticamente el trabajo interrumpido.",
          prompt: "Mensaje de reanudación",
        },
        idleRuntimeCleanup: {
          info: "Detiene el proceso del agente y conserva la conversación. Envía un mensaje para reanudarla.\n\nEl trabajo activo, las notificaciones pendientes y las comprobaciones de seguridad del proveedor impiden la limpieza.",
        },
      },
      agentProfiles: {
        unavailable: "Conéctese a este host para administrar perfiles de agente",
        unsupported: "Este host ejecuta un daemon que aún no admite perfiles de agente",
        emptyState:
          "Aún no hay perfiles. Agregue uno para iniciar agentes con un proveedor y un modelo guardados.",
        featuresLabel: "Características",
        featureCount: "{{count}} características",
        featureCountOne: "{{count}} característica",
        notesLabel: "Cuándo usarlo",
        notesPlaceholder: "Úselo para trabajo de UI: componentes, diseño y tokens de diseño.",
        removeConfirmTitle: "¿Eliminar perfil?",
        removeConfirmMessage: '¿Eliminar "{{name}}"?',
      },
      daemon: {
        repair: {
          title: "Reparar",
          hint: "Amble sigue reintentando por sí solo. Vuelve a comprobar las direcciones guardadas de este equipo y, en los equipos vinculados a la cuenta, actualiza cómo llegar a él.",
          action: "Reparar",
          repairing: "Reparando…",
          retryIn: "Reintentar en {{seconds}} s",
          connected: "Conectado mediante {{route}}.",
          connectedLatency: "Conectado mediante {{route}} ({{latency}}).",
          unknownRoute: "la dirección guardada",
          passwordRequired: "Este equipo necesita una contraseña para conectarse.",
          incorrectPassword: "No se aceptó la contraseña guardada.",
          stillOffline:
            "Sigue sin conexión. Comprueba que el equipo esté encendido y que Amble se esté ejecutando.",
          error: "Error al reparar: {{message}}",
        },
        restart: {
          hint: "Reinicia el proceso del demonio. La aplicación se volverá a conectar automáticamente",
          confirmMessage:
            "Esto reiniciará el demonio. Los agentes que se ejecutan en él seguirán funcionando; la aplicación se volverá a conectar automáticamente.",
          unableToReconnectMessage:
            "{{name}} no volvió a conectarse. Por favor verifique que se haya reiniciado.",
          unavailableMessage:
            "Este host no está conectado. Espere a que se conecte antes de reiniciar.",
          offlineTitle: "Host fuera de línea",
          offlineMessage:
            "Este anfitrión está desconectado. Amble se vuelve a conectar automáticamente; espere hasta que vuelva a estar en línea antes de reiniciar.",
          requestFailedMessage:
            "No se pudo enviar la solicitud de reinicio. Amble se vuelve a conectar automáticamente; inténtelo nuevamente una vez que el host se muestre en línea.",
          closeTerminalsHint:
            "Reinicia y además cierra todas las terminales abiertas en este host.",
          closeTerminalsConfirmMessage:
            "Esto reiniciará el daemon y cerrará todas sus terminales, terminando los programas que se ejecutan en ellas. La app se reconectará automáticamente.",
          dialogFailedMessage:
            "No se puede abrir el cuadro de diálogo de confirmación de reinicio.",
        },
        update: {
          desktopManagedHint:
            "Este daemon está administrado por Amble Desktop. Actualiza Amble Desktop en el host.",
        },
        remove: {
          confirmMessage: "¿Quitar {{name}}? Esto eliminará sus conexiones guardadas.",
        },
      },
      peerConsent: {
        sectionTitle: "Coordinación entre equipos",
        sectionHint:
          "Desactivada por defecto. Los equipos conectados pueden coordinar agentes con este host. Potencialmente peligroso: sus agentes pueden actuar aquí sin supervisión, así que conecta solo equipos que controles.",
        enableTitle: "Permitir la coordinación entre equipos",
        enableHint: "Otros equipos pueden coordinarse con este host después de que los aceptes",
        devicesTitle: "Dispositivos",
        devicesEmpty: "Aún no hay otros equipos conectados a esta app.",
        statusConnected: "Conectado",
        statusPending: "Esperando tu aceptación",
        connect: "Conectar",
        accept: "Aceptar",
        decline: "Rechazar",
        remove: "Desconectar",
        warning:
          "Potencialmente peligroso: los equipos conectados permiten que los agentes de cada uno interactúen sin supervisión. Ambos equipos deben aceptar la conexión.",
        requestToastTitle: "{{host}} quiere conectarse",
        acceptedTitle: "Conexión aceptada",
        acceptedBody: "Acepta la solicitud en {{host}} para terminar de conectar.",
        removedTitle: "Conexión eliminada",
        declined: "Solicitud de conexión rechazada.",
        acceptFailed:
          "La solicitud ya no está disponible. Pide al otro equipo que se conecte de nuevo.",
        connectFailed:
          "No se pudo contactar con {{host}}. Debe estar en línea para aceptar la solicitud.",
        saveFailed: "No se pudo actualizar la configuración de coordinación entre equipos.",
        auditTitle: "Actividad de pares",
        auditRefresh: "Actualizar",
        auditEmpty: "Aún no hay actividad de pares.",
        offline: "Este equipo está desconectado.",
        failed: "El host rechazó la solicitud.",
      },
      modelOrchestration: {
        crossHost: {
          statusOnline: "Conectado",
          statusOffline: "Desconectado",
        },
      },
      remoteDesktop: {
        apps: {
          browseTitle: "Browse apps",
          browseSearch: "Search apps...",
          browseLoading: "Buscando apps en este host...",
          browseEmpty: "No se encontraron apps instaladas en este host.",
          browseNoMatches: "Ninguna app coincide con tu búsqueda.",
          browseUnsupported: "La exploración de apps no está disponible en este host.",
          browseError: "No se pudieron listar las apps de este host.",
          browseRetry: "Retry",
        },
        liveStatus: {
          checking: "Comprobando disponibilidad de pantalla…",
          connect: "Conecta para comprobar la pantalla",
          failed: "Falló la comprobación de pantalla",
          busy: "Pantalla en uso",
          ready: "Pantalla lista para compartir",
          permission: "Se necesita permiso de pantalla",
          disconnected: "Pantalla compartida desconectada",
          noScreens: "No hay pantalla disponible",
          unsupported: "Compartir pantalla no es compatible",
          denied: "Acceso al escritorio denegado",
          unavailable: "Pantalla no disponible",
        },
      },
      cliAgents: {
        title: "CLI del proyecto",
        intro:
          "Guarda un CLI por nombre y comando, busca herramientas en este equipo o vincula trabajo a un proyecto. Los argumentos y las opciones avanzadas están disponibles en los perfiles de terminal.",
        configuredTools: "CLI guardados",
        searchTools: "Buscar CLI del proyecto",
        noToolMatches: "Ningún CLI guardado coincide con esta búsqueda.",
        noConfiguredTools: "Añade un CLI por nombre y comando, o busca uno en este equipo.",
        addProjectCli: "Añadir CLI",
        toolName: "Nombre",
        commandPrefix: "Prefijo del comando o ruta del ejecutable",
        nameRequired: "Introduce un nombre para este CLI (hasta 80 caracteres).",
        commandRequired:
          "Introduce un solo comando, como codex, o una ruta absoluta a un ejecutable. Añade los argumentos en los perfiles de terminal.",
        saveFailed: "No se pudo guardar este CLI. Tus datos se conservan; inténtalo de nuevo.",
        saving: "Guardando…",
        saveCli: "Guardar CLI",
        findTools: "Buscar CLI",
        finding: "Buscando…",
        foundTools: "Encontrados en este equipo · sin añadir",
        findScope:
          "Comprueba los comandos CLI habituales y tus perfiles guardados. Encontrado significa que el ejecutable existe; no se comprueban el inicio de sesión ni la disponibilidad para trabajar.",
        findCommand: "Buscar otro comando o ruta de ejecutable",
        checkCommand: "Buscar comando",
        addFound: "Añadir",
        addNamedCli: "Añadir {{name}}",
        noneFound:
          "No se encontraron más CLI. Puedes buscar otro comando o añadir uno manualmente.",
        findFailed:
          "La búsqueda de CLI falló. Elige Buscar CLI para reintentar, o añade un CLI manualmente.",
        findPartial: "No se pudieron comprobar algunos comandos.",
        findUnsupported:
          "Actualiza Amble en este equipo para buscar CLI. Aún puedes añadir un comando manualmente.",
        lastConnected: "Última conexión: {{time}}",
        otherConnections: "Otras conexiones CLI",
        otherConnectionsHint:
          "Los terminales de Amble abiertos y las sesiones de IA compatibles anteriormente siguen disponibles aquí.",
        allProfiles: "Todos los perfiles de terminal",
        browseTools: "CLI del proyecto",
        offline: "Este equipo está desconectado.",
        unsupported: "Este equipo aún no admite conexiones de trabajo CLI.",
        ownerOnly: "Solo el propietario del equipo puede conectar trabajo CLI.",
        connectExisting: "Conectar un agente existente",
        attachTerminal: "Vincular un terminal abierto",
        refresh: "Actualizar",
        workspace: "Elige el proyecto y el espacio de trabajo para esta acción",
        noWorkspace: "Crea un espacio de trabajo antes de conectar un agente.",
        scope: "Solo los agentes de {{project}} / {{workspace}} pueden leer este resumen.",
        detected: "Sesiones de proveedores detectadas",
        discoveryHint:
          "Las sesiones de Claude, Codex, OpenCode y Pi aparecen cuando sus proveedores exponen metadatos locales de sesión. Detectar una sesión no demuestra que su CLI esté en ejecución.",
        noneDetected: "No se detectaron sesiones sin conectar en este espacio de trabajo.",
        openTerminals: "Terminales abiertos del espacio de trabajo",
        terminalHint:
          "Elige un terminal ya abierto en este espacio de trabajo. Amble comparte tu resumen; no lee la salida del terminal ni toma el control.",
        noOpenTerminals: "No hay terminales sin conectar abiertos en este espacio de trabajo.",
        discoveryPartial:
          "No se pudo buscar en algunos proveedores. Comprueba su instalación local y actualiza.",
        profile: "Perfil de terminal",
        profileHint:
          "El perfil guardado seleccionado se inicia en este espacio de trabajo. La herramienta gestiona su inicio de sesión, opciones y permisos; un proceso de terminal no demuestra que el trabajo haya tenido éxito.",
        noProfile: "No hay ningún perfil de terminal configurado.",
        setupProvider: "Instalar este proveedor o iniciar sesión",
        installRequiredLocal:
          "Este CLI falta en el equipo seleccionado. Termina la configuración de Amble y vuelve a elegir Iniciar.",
        installRequiredRemote:
          "Este CLI falta en el equipo seleccionado. Actualiza Amble allí para habilitar la configuración gestionada y vuelve a elegir Iniciar.",
        toolMissing:
          "Esta herramienta falta en el equipo seleccionado. Comprueba su perfil de terminal guardado y su instalación, y vuelve a elegir Iniciar.",
        summary: "Resumen del trabajo compartido con este espacio de trabajo",
        summaryInputLabel: "Resumen del trabajo",
        summaryPlaceholder: "¿En qué está trabajando esta herramienta?",
        submitConnect: "Conectar y compartir trabajo",
        submitAttach: "Vincular y compartir trabajo",
        submitStart: "Iniciar y compartir trabajo",
        connected: "Trabajo conectado",
        noneConnected: "No hay trabajo CLI conectado a este equipo.",
        offlineUnavailable:
          "El trabajo conectado no está disponible mientras este equipo está desconectado.",
        offlineKnown:
          "Equipo desconectado. Se muestra el último trabajo conocido; su estado puede haber cambiado.",
        offlineStatus: "Host desconectado · último estado conocido",
        terminalOpen: "Terminal abierto; resultado de la tarea desconocido",
        terminalExited: "Terminal cerrado; resultado de la tarea desconocido",
        terminalMissing: "Terminal no disponible; resultado de la tarea desconocido",
        recent: "Activo recientemente",
        stale: "Estado desactualizado",
        providerUnavailable: "Proveedor no disponible",
        sessionMissing: "Sesión no encontrada",
        openTerminal: "Abrir terminal",
        disconnect: "Desconectar",
        disconnectTitle: "¿Desconectar el trabajo CLI ?",
        disconnectEffect:
          "¿Eliminar «{{task}}» del contexto de trabajo compartido? Esto no detiene ni controla la sesión de {{provider}} ni el terminal.",
        discoveryFailed: "La búsqueda de sesiones CLI falló. Actualiza para reintentar.",
        listFailed: "No se pudo cargar el trabajo CLI conectado.",
        refreshFailed: "No se pudo actualizar el trabajo CLI.",
        connectFailed: "La conexión del agente CLI falló.",
        connectSessionMissing:
          "Esta sesión ya no está en el espacio de trabajo seleccionado. Actualiza la lista.",
        terminalMissingError:
          "Este terminal ya no está abierto en el espacio de trabajo seleccionado. Actualiza la lista.",
        connectAlreadyConnected: "Esta sesión ya está conectada. Actualiza la lista.",
        connectAlreadyManaged:
          "Esta sesión ya es un agente de Amble y no necesita una conexión aparte.",
        connectWorkspaceUnavailable:
          "El espacio de trabajo seleccionado no está disponible. Elige uno activo.",
        launchSummaryRequired: "Añade un resumen del trabajo antes de iniciar el agente.",
        launchProfileMissing: "Este perfil de terminal ya no está disponible. Elige otro perfil.",
        launchProfileUnsupported: "Elige un perfil de terminal con nombre.",
        launchUncertain:
          "El resultado del inicio es incierto. Comprueba el trabajo conectado y el terminal del espacio de trabajo antes de reintentar.",
        disconnectFailed: "No se pudo desconectar el trabajo CLI.",
        lookupStatus: {
          found: "Encontrado",
          "not-found": "No encontrado",
          unknown: "No se pudo comprobar",
        },
      },
    },
    providers: {
      unavailable: "Conéctese a este host para ver proveedores",
      models: {
        discovered: "Detectados",
        adding: "Añadiendo...",
        noSearchMatches: "Ningún modelo coincide con tu búsqueda",
      },
      diagnostic: {
        title: "Diagnóstico",
        button: "Diagnóstico",
        copyLabel: "diagnóstico",
        copyAccessibility: "Copiar diagnóstico",
        copyFailed: "No se pudo copiar el diagnóstico",
        refreshAccessibility: "Actualizar diagnóstico",
        refreshingAccessibility: "Diagnóstico refrescante",
        running: "Ejecutando diagnóstico...",
        none: "No hay diagnóstico disponible",
        failedToFetch: "No se pudo recuperar el diagnóstico",
      },
    },
    project: {
      edit: {
        useAutomatic: "Usar automático",
      },
      readFailures: {
        missingTitle: "Este anfitrión no tiene este proyecto",
        missingSingleHost: "El anfitrión seleccionado no tiene registro de este proyecto.",
        transportFallback: "El anfitrión no respondió.",
      },
      worktree: {
        title: "Ganchos del ciclo de vida del árbol de trabajo",
        info: "Comandos que se ejecutan cuando se crea o elimina un árbol de trabajo para este proyecto",
        docsTooltip:
          "Consulte los documentos para obtener más detalles y las variables de entorno disponibles para estos comandos.",
        setup: "Configuración",
        setupAccessibility: "Comandos de configuración del árbol de trabajo",
        uncommittedDescription:
          "Los árboles de trabajo nuevos usan el script de configuración de la rama base que selecciones.",
        teardownAccessibility: "Comandos de desmontaje del árbol de trabajo",
      },
      scripts: {
        info: "Servicios de larga duración y comandos únicos que puede iniciar desde cualquier agente en este proyecto",
        empty: "Aún no hay guiones.",
        untitled: "Guión sin título",
        menuAccessibility: "Abrir menú de script",
        removeTitle: "¿Quitar guión?",
        removeMessage: "¿Quitar {{name}}?",
        removeFallbackName: "este guión",
        nameAccessibility: "Nombre del guión",
        commandAccessibility: "Comando de guión",
        newScript: "Nuevo guión",
        serviceHint: "Amble supervisa el proceso y asigna un puerto vía $AMBLE_PORT",
        actions: {
          add: "Agregar guión",
        },
      },
      metadata: {
        title: "Generación de metadatos",
        info: "Instrucciones específicas del proyecto inyectadas en los mensajes de IA que Amble utiliza para generar metadatos; úselas para hacer cumplir las convenciones de su equipo, como la denominación de ramas, el estilo de confirmación o el formato PR.",
        pullRequest: "Solicitudes de extracción",
        pullRequestPlaceholder:
          "Liderar con un resumen de un párrafo, incluir una sección de plan de prueba",
      },
      writeFailures: {
        staleTitle: "Configuración cambiada en el disco",
        staleDescription: "Vuelva a cargar para obtener el último paseo.json antes de guardar.",
        failedDescription: "Inténtelo de nuevo o vuelva a cargar la última versión desde el disco.",
      },
    },
    aiAgents: {
      choosePage: "Elegir página: {{page}}",
      subtitle: "Conecta una cuenta de modelo. Elige el agente que trabaja en tu proyecto.",
      tabs: {
        connections: "Conexiones",
        agentSoftware: "Proveedores",
        routing: "Enrutamiento",
        usage: "Uso",
      },
    },
    containers: {
      refresh: "Actualizar",
      temporaryBadge: "Temporal",
      actions: "Acciones de {{name}}",
      tabs: {
        running: "Contenedores",
        temporary: "Temporales",
        runningInfo:
          "Todos los contenedores que el motor informa en este equipo, incluidos los detenidos y los que Amble no creó.",
        temporaryInfo:
          "Contenedores desechables creados por Amble en este equipo. Se detienen y se eliminan automáticamente.",
      },
      runtime: {
        available: "{{runtime}} disponible",
        checking: "Comprobando…",
        unavailable: "No hay motor de contenedores",
        unavailableMessage: "Docker o Podman falta o está detenido en este equipo.",
        code: "Código: {{code}}",
        checkAgain: "Comprobar de nuevo",
        setupDocker: "Configurar Docker",
      },
      search: {
        placeholder: "Buscar un contenedor…",
        clear: "Borrar búsqueda",
        empty: "Ningún contenedor coincide con esta búsqueda.",
      },
      state: {
        running: "En ejecución",
      },
      health: {
        healthy: "Saludable",
        unhealthy: "No saludable",
        starting: "Iniciando comprobación de estado",
      },
      details: {
        toggle: "Mostrar detalles de {{name}}",
        id: "ID del contenedor",
        image: "Imagen",
        command: "Comando",
        size: "Tamaño",
        cpu: "CPU",
        memory: "Memoria",
        created: "Creado",
        expires: "Vence",
        ports: "Puertos",
        status: "Estado",
      },
      remaining: {
        expiresIn: "Vence en {{duration}}",
        expired: "Vencido",
      },
      remove: {
        menu: "Eliminar contenedor…",
        confirmTitle: "¿Eliminar el contenedor?",
        confirmMessage: "Esto detiene y elimina {{name}} de este equipo.",
        action: "Eliminar",
      },
      tools: {
        title: "Herramientas de {{name}}",
        logs: "Logs",
        inspect: "Inspect",
        exec: "Run command",
        files: "Browse files",
        refresh: "Refresh",
        run: "Run",
        list: "List",
        read: "Read file",
        command: "Command",
        commandPlaceholder: "Escribe un comando de shell",
        path: "Container path",
        loading: "Loading…",
        empty: "No output.",
        error:
          "La herramienta del contenedor falló. Comprueba el estado del contenedor y vuelve a intentarlo.",
        truncated: "La salida se acortó para mantener esta vista ágil.",
      },
      manage: {
        start: "Iniciar",
        stop: "Detener",
        restart: "Reiniciar",
        pause: "Pausar",
        unpause: "Reanudar",
        error: "No se pudo cambiar el contenedor. Comprueba su estado e inténtalo de nuevo.",
      },
      running: {
        empty: "No hay contenedores en ejecución.",
        loading: "Cargando contenedores en ejecución…",
        offline: "Conéctate a este equipo para ver sus contenedores en ejecución.",
        errorLoad: "No se pudo leer la lista de contenedores de este equipo. Inténtalo de nuevo.",
        errorDenied: "Este dispositivo no tiene permiso para ver los contenedores de este equipo.",
        errorUnavailable: "Docker o Podman no están instalados o no responden en este equipo.",
      },
      temporary: {
        empty: "No hay contenedores temporales.",
        offline: "Conéctate a este equipo para gestionar contenedores temporales.",
        errorLoad:
          "No se pudieron cargar los contenedores temporales. Vuelve a conectarte a este equipo e inténtalo de nuevo.",
        errorCreate: "No se pudo crear el contenedor. Comprueba la imagen y el motor del equipo.",
        errorRemove: "No se pudo eliminar el contenedor. Inténtalo de nuevo.",
        errorUnavailable: "No hay ningún motor de contenedores disponible en este equipo.",
      },
      list: {
        loading: "Cargando contenedores…",
      },
      create: {
        title: "Crear contenedor temporal",
        info: "Un entorno desechable para probar en este equipo.",
        imageHint: "Usa cualquier imagen compatible con Docker o Podman.",
        action: "Crear contenedor",
        creating: "Creando…",
      },
      form: {
        image: "Imagen",
        imageRequired: "Introduce el nombre de una imagen.",
        imageInvalid: "Usa una referencia de imagen válida.",
        name: "Nombre (opcional)",
        namePlaceholder: "amble-tmp-…",
        nameInvalid: "Usa letras, dígitos, puntos, guiones o guiones bajos.",
        ttl: "Eliminar después de",
        ttlHint: "El contenedor se detiene y se elimina por sí solo.",
        ttlOptions: {
          minutes15: "15 minutos",
          minutes60: "1 hora",
          minutes240: "4 horas",
          minutes1440: "24 horas",
        },
      },
    },
  },
  clientErrors: {
    sendToAgent: "Enviar al agente",
    sending: "Enviando...",
    copyDetails: "Copiar detalles",
    copied: "Detalles del error copiados",
    sent: "Informe de error enviado al agente",
    draftOpened: "Elige un modelo y envía el informe de error",
    unavailable: "No hay ningún agente de desarrollador disponible para recibir este error.",
    fallbackCopied: "Agente no disponible. Se copiaron los detalles del error.",
    recovery: {
      interruptedTitle: "Conexión interrumpida",
      revokedTitle: "Esta app ya no se comparte contigo",
      expiredTitle: "Esta sesión de visualización caducó",
      accessTitle: "El acceso no está disponible",
      unsupportedTitle: "Este dispositivo no admite la app",
      unavailableTitle: "La app no está disponible",
      launchFailedTitle: "La app no pudo iniciarse",
      unknownTitle: "Falló la conexión con la app",
      updateRequiredTitle: "Actualiza el host y la app para continuar",
      interruptedBody: "Tu conexión se interrumpió. Vuelve a conectarte para continuar.",
      revokedBody: "Esta app ya no se comparte contigo. Pide al propietario una invitación nueva.",
      expiredBody: "Esta sesión de visualización caducó. Pide una invitación nueva para continuar.",
      accessBody: "El acceso no está disponible. Pide al propietario una invitación nueva.",
      unsupportedBody:
        "Amble en este dispositivo no puede mostrar esta app. Actualiza Amble aquí para continuar.",
      unavailableBody:
        "La app no está disponible ahora mismo. Comprueba la conexión e inténtalo de nuevo.",
      launchFailedBody: "La app no pudo iniciarse. Comprueba el host e inténtalo de nuevo.",
      updateRequiredBody:
        "Actualiza Amble en este dispositivo y en el host, y vuelve a intentarlo.",
      unknownBody: "Algo falló al abrir la app. Comprueba la conexión e inténtalo de nuevo.",
      footerTitle: "Acceso solo para apps",
      footerBody: "Solo puedes usar apps compartidas en Amble.",
      reconnect: "Intentar reconectar",
      reconnecting: "Reconectando…",
      backToApps: "Volver a tus apps",
      useInvitation: "Usar una invitación",
    },
  },
  phoneAudit: {
    legal: {
      licenses: "Licencias de terceros",
      scope:
        "Avisos de los componentes identificados. No es un inventario completo de las dependencias incluidas.",
      loading: "Cargando avisos incluidos…",
      unavailable: "LEGAL_NOTICES_UNAVAILABLE: No se pudieron leer los avisos incluidos.",
      privacy: "Política de privacidad",
    },
  },
  installSteps: {
    title: "Configurando {{provider}}",
    retry: "Reintentar instalación",
    copy: "Copiar detalles",
    copied: "Copiado",
    cancel: "Cancelar instalación",
    keptProgress: "Los pasos completados se conservan. Reintenta para continuar.",
    continues: "Amble continuará la configuración cuando termine.",
    found:
      "npm {{npm}} encontrado (Node.js {{node}}) en {{path}}. Ya está instalado, así que Amble lo usa.",
    step: {
      computer: "Comprobando este equipo",
      runtime: "Preparando Node.js y npm",
      provider: "Instalando {{provider}}",
      verify: "Comprobando la instalación",
      connect: "Conectando {{provider}} a Amble",
      signin: "Iniciar sesión en {{provider}}",
      npm: "Comprobando si npm está instalado",
      consent: "Tu permiso para instalar Node.js y npm",
    },
    state: {
      pending: "En espera",
      active: "En curso",
      done: "Hecho",
      failed: "Error",
      cancelled: "Cancelado",
      waiting: "Necesita tu permiso",
      declined: "No instalado",
    },
    detail: {
      computer: "Comprobando si ya está instalado.",
      runtime: "Amble usa su propia copia de Node.js y npm. Las tuyas no se modifican.",
      provider: "Descargándolo e instalándolo. Puede tardar un minuto.",
      verify: "Comprobando que se inicia.",
      connect: "Añadiéndolo an Amble.",
      signin: "A continuación iniciarás sesión.",
      npm: "Buscando Node.js y npm en este equipo.",
      consent: "Amble espera tu respuesta más abajo.",
    },
    npmResult: {
      missing: "No se encontró en este equipo.",
      tooOld: "El Node.js de este equipo ({{version}}) es demasiado antiguo.",
      unusable: "Se encontró, pero Amble no pudo ejecutarlo.",
    },
    consent: {
      title: "¿Instalar Node.js y npm para {{provider}}?",
      missing: "Node.js y npm no están instalados en este equipo.",
      tooOld:
        "El Node.js de este equipo ({{version}}) es anterior a {{minimum}}, que {{provider}} necesita.",
      unusable: "Amble no pudo ejecutar el Node.js de este equipo.",
      what: "Permitir instala una copia privada en el almacenamiento de Amble. Nada más cambia en este equipo.",
      expires:
        "Si no respondes, no se instala nada y la configuración se detiene tras unos minutos.",
      allow: "Permitir",
      deny: "Ahora no",
    },
    declined: {
      title: "No se instaló nada",
      body: "Decidiste no instalar Node.js y npm, así que {{provider}} no se configuró. Para continuar por tu cuenta, instala Node.js {{minimum}} o posterior y elige Reintentar instalación.",
      expiredBody:
        "No hubo respuesta, así que no se instaló nada. Elige Reintentar instalación para empezar de nuevo.",
      commands: "Para instalar Node.js tú mismo, ejecuta uno de estos comandos:",
      copyCommands: "Copiar comandos",
      linux: "En Linux, usa tu gestor de paquetes o nodejs.org.",
    },
  },
  productHelp: {
    searchHelp: "Buscar en la ayuda de Amble",
    helpTopics: "Usar Amble",
    title: "Ayuda y soporte",
    faq: "Ayuda / Preguntas frecuentes",
    faqHint: "Cuentas, acceso y vistas previas.",
    openFaq: "Abrir preguntas frecuentes",
    closeFaq: "Cerrar preguntas frecuentes",
    accountQuestion: "¿Necesito una cuenta de Amble?",
    accountAnswer:
      "Trabaja localmente y conecta computadoras sin una cuenta de Amble. Configura el inicio de sesión o las claves del proveedor en IA y agentes, en los Ajustes de la computadora.",
    viewerQuestion: "¿Qué puede hacer alguien con acceso solo a la app?",
    viewerAnswer:
      "Usar las apps que se hayan compartido contigo. Para editar proyectos o usar el chat, pide acceso de desarrollo al propietario de la computadora.",
    previewQuestion: "¿Por qué no están disponibles la vista previa o Compartir app?",
    previewAnswer:
      "Conecta la computadora y sigue las indicaciones para configurar la vista previa o reintentarlo. Si te falta acceso, consulta al propietario de la app.",
    shareQuestion: "¿Compartir Amble comparte mi proyecto?",
    shareAnswer:
      "Comparte nuestro sitio web. Para invitar a alguien a probar tu app, usa Compartir app dentro del proyecto.",
    walkthrough: "Guía opcional",
    walkthroughHint:
      "Elige cómo trabajar, conecta un ordenador y configura agentes de programación. Puedes cerrar cuando quieras.",
    walkthroughLoadFailed: "No se pudo cargar la guía. Tus conexiones guardadas se conservan.",
    openGuide: "Abrir guía",
    offer: "¿Necesitas una guía?",
    rate: "Valorar Amble",
    rateHint: "Abre {{store}}.",
    ratingOpened: "Se solicitó abrir {{store}}. Valora Amble allí.",
    ratingFailed: "No se pudo abrir {{store}}. Reinténtalo cuando la tienda esté disponible.",
    developerNoteTitle: "Una nota del desarrollador",
    developerNote:
      "Amble lo crea un solo desarrollador que trabaja para que desarrollar webs y aplicaciones sea un poco más fácil desde cualquier lugar. Te agradecería una valoración y comentarios sobre las mejoras que te gustaría ver.",
    sendComments: "Enviar comentarios",
    feedbackFailed: "No se pudo abrir Discord. Revisa la conexión e inténtalo de nuevo.",
    share: "Compartir Amble",
    shareHint: "Comparte nuestro sitio web o copia un mensaje y su enlace.",
    shareLink: "Compartir enlace",
    copyLink: "Copiar enlace",
    copySearch: "Copiar enlace de Amble",
    shareMessage:
      "Prueba Amble para trabajar en apps con agentes de IA y ver sus vistas previas en tus dispositivos.",
    copied: "Se copiaron el mensaje y el enlace de Amble.",
    copyFailed: "No se pudo copiar. Reinténtalo o usa Compartir Amble.",
    sharingCancelled: "Se canceló la acción de compartir. No se copió nada.",
    sharingUnavailable: "No se puede compartir aquí. En Compartir Amble, elige Copiar enlace.",
    sharingOpened: "Se abrió el panel para compartir. Amble no puede confirmar la entrega.",
    sharingFailed: "No se pudo compartir. Reinténtalo o elige Copiar enlace en Compartir Amble.",
    overviewTitle: "Cómo funciona Amble",
    overviewText:
      "Tu computadora ejecuta la app. Conecta tus dispositivos para hacer y probar cambios.",
    connectTitle: "Conectar una computadora",
    connectDefault:
      "En Proyectos, elige Conectar (Añadir una computadora). El uso local no requiere una cuenta de Amble.",
    selectedComputer: "La computadora seleccionada",
    connectDeveloper: "{{computer}} está conectada. Ahora elige un proyecto en Proyectos.",
    connectViewer: "{{computer}} está conectada. Ahora elige una app compartida en Proyectos.",
    connectOffline:
      "{{computer}} no está conectada. Usa Conectar en Proyectos o los ajustes de conexión de la computadora.",
    projectTitle: "Elegir un proyecto en Proyectos",
    projectDeveloper:
      "En Proyectos, elige tu computadora y abre un proyecto al que tengas acceso, o elige Añadir un proyecto.",
    projectViewer:
      "Abre una app compartida en Proyectos. Para editar, pide acceso al proyecto al propietario de la computadora.",
    projectOffline:
      "La edición de proyectos no está disponible. Conecta la computadora y elige un proyecto en Proyectos.",
    chatTitle: "Pedir un cambio en el chat",
    chatDeveloper:
      "Describe tu cambio en el chat del proyecto. Elige un agente y un modelo, y envía el mensaje. Configura los agentes en Ajustes > IA y agentes de la computadora.",
    chatViewer:
      "El acceso solo a la app no permite pedir cambios en el chat. Pide cambios o acceso al proyecto a su propietario.",
    chatOffline: "Conecta la computadora antes de pedir un cambio en el chat.",
    previewTitle: "Probar la app en la vista previa",
    previewDeveloper:
      "Elige App / Probar esta app y luego Iniciar vista previa, si aparece. Sigue las indicaciones de configuración o reintento si hace falta. Puedes detener la app y el agente por separado.",
    previewViewer:
      "Abre una app compartida en Proyectos. Si no está disponible, pide a su propietario que la inicie o restablezca tu acceso.",
    previewOffline:
      "La vista previa no está disponible. Conecta la computadora y abre la app desde Proyectos.",
    shareAppTitle: "Compartir tu app",
    shareAppDeveloper:
      "Elige Compartir app en el proyecto, comprueba la app y el acceso solo a la app, y crea una invitación. Envía su enlace o código QR. Hay cinco minutos para canjearla; el acceso continúa después. Revoca el acceso en los controles para compartir. Si no está disponible, revisa la configuración de la vista previa y el permiso para compartir.",
    shareAppViewer:
      "Pide al propietario una invitación de Compartir app. El acceso solo a la app no permite crear invitaciones.",
    shareAppOffline:
      "Conecta la computadora y elige Compartir app en el proyecto si está disponible.",
    computerRowTitle: "Tu computadora aloja la app",
    computerRowDetail: "Los archivos del proyecto y la app permanecen en la computadora conectada.",
    phoneRowTitle: "Tu teléfono prueba el resultado",
    phoneRowDetail: "Abre y usa una vista previa de una app autorizada.",
    aiRowTitle: "Tú eliges la IA",
    aiRowDetail:
      "Elige tu proveedor de programación. Puede recibir instrucciones y contenido seleccionado del proyecto.",
    pace: "Avanza a tu ritmo.",
    back: "Atrás",
    closeGuide: "Cerrar guía",
    guideSuffix: "Guía",
    progress: "Paso {{step}} de {{total}}",
    progressAccessibility: "Paso {{step}} de {{total}}: {{label}}",
    finish: "Finalizar guía",
    next: "Siguiente paso",
    exitTitle: "¿Salir de Amble?",
    exitMessage: "Puedes retomar tu trabajo cuando vuelvas a abrir Amble.",
    exit: "Salir",
  },
  workspaceNotifications: {
    title: "Notificaciones",
    muted: "Silenciado",
    loading: "Cargando las preferencias de notificación...",
    scope: "Este espacio de trabajo en este dispositivo. La actividad sigue visible en Amble.",
    off: "Las notificaciones están desactivadas.",
    until: "Silenciado hasta las {{time}}",
    offline:
      "Vuelve a conectar este equipo para aplicar los cambios en las notificaciones push. La elección guardada ya se aplica a las alertas locales.",
    olderHost:
      "Actualiza Amble en este equipo para silenciar las notificaciones push por espacio de trabajo. Tu elección guardada solo se aplica a las alertas locales.",
    globalOff:
      "Todas las alertas de actividad están desactivadas en Ajustes. Reanudar este espacio de trabajo mantiene ese ajuste.",
    resume: "Reanudar las notificaciones",
    turnOff: "Desactivar las notificaciones",
  },
  projectContext: {
    compatibility: {
      title: "Compatibilidad del proyecto",
      scope: "Comprueba {{project}} en este espacio de trabajo.",
      explanation:
        "Consulta las instrucciones, reglas, habilidades y configuración existentes antes de continuar con otro agente.",
      scan: "Comprobar la compatibilidad del proyecto",
      scanning: "Comprobando los archivos del proyecto…",
      refresh: "Comprobar de nuevo",
      unavailable: "Conéctate a este equipo para comprobar los archivos del proyecto.",
      missingWorkspace: "Elige un espacio de trabajo para comprobar los archivos del proyecto.",
      selectedProvider: "Software de agentes seleccionado",
      providerUnknown: "Proveedor no indicado",
      providerReady: "Listo para sesiones nuevas",
      providerNotInstalled: "No instalado en este equipo",
      providerDisabled: "Desactivado en este equipo",
      providerUnavailable: "Currently unavailable",
      providerUnreported: "Preparación no indicada",
      toolsSupported:
        "Herramientas externas compatibles; la conexión y la carga no se indican aquí.",
      toolsUnsupported: "Este proveedor no indica compatibilidad con herramientas MCP externas.",
      toolsUnknown: "Compatibilidad con herramientas externas no indicada.",
      model: "Session model: {{model}}",
      mode: "Session mode: {{mode}}",
      version: "Versión instalada no indicada.",
      filesTitle: "Encontrado en este espacio de trabajo",
      found: "Encontrado · Ámbito del espacio de trabajo",
      instructions: "Instructions",
      rules: "Rules",
      skills: "Skill",
      commands: "Command",
      agents: "Definición del agente",
      configuration: "Configuration",
      shared: "Archivos de agentes compartidos",
      claude: "Claude files",
      codex: "Codex files",
      opencode: "OpenCode files",
      rowDetail: "{{kind}} · {{origin}} · {{scope}}",
      workspace: "Espacio de trabajo",
      open: "Abrir archivo",
      openNamed: "Abrir {{path}}",
      empty:
        "No se encontraron archivos de configuración compatibles en las ubicaciones comprobadas.",
      notChecked:
        "No comprobado: {{path}}. Se denegó el acceso o el directorio no estaba disponible. (COMPATIBILITY_DIRECTORY_UNAVAILABLE)",
      incomplete:
        "Esta comprobación alcanzó su límite. Puede haber otros archivos; usa Archivos para inspeccionar más.",
      stale:
        "Comprobación anterior. Comprueba de nuevo tras reconectar o volver a este espacio de trabajo.",
      loaded: "Carga en tiempo de ejecución no indicada",
      loadedHint:
        "Encontrar un archivo no confirma que esta sesión lo cargara. Las versiones del proveedor, las importaciones de instrucciones, las exclusiones y la configuración de la cuenta pueden cambiar lo que se usa.",
      boundary:
        "Solo comprueba nombres de archivo en este espacio de trabajo y en carpetas de agentes conocidas. No se inspecciona la configuración del usuario, del equipo ni de la carpeta principal. No se copia, habilita ni ejecuta nada.",
      tools: "Gestionar herramientas",
      software: "Software de agentes",
    },
    title: "Contexto del proyecto",
    references: "Referencias",
    connections: "Conexiones",
    compatibilityTab: "Compatibilidad",
    applied: "Referencias añadidas al borrador de tu conversación.",
    applyFailed:
      "No se pudieron añadir las referencias. Tus referencias guardadas siguen disponibles.",
    close: "Cerrar",
    tabHelp: {
      references:
        "Guarda notas de diseño, enlaces y referencias de archivos del proyecto en este dispositivo, y elige qué agregar a una solicitud.",
      connections:
        "Configura herramientas externas para este equipo. Gestiona la lista completa en Configuración > IA y agentes > Herramientas.",
      compatibility:
        "Comprueba las instrucciones, reglas y configuración de los agentes en este espacio de trabajo antes de usar otro agente. Los archivos encontrados no demuestran que se cargaran.",
      memory:
        "Guarda un resumen del proyecto y las decisiones revisadas, y elige qué agregar a una solicitud.",
      knowledge:
        "Selecciona documentos del proyecto, busca en su texto y agrega pasajes citados a una solicitud.",
      semantic:
        "Busca en el código del proyecto indexado por significado o texto exacto. Se requiere configurar la incrustación local y la indexación explícita.",
      inspect:
        "Inspecciona el contexto indicado y los detalles de ejecución de la conversación seleccionada. También disponible desde el medidor de contexto.",
      automation:
        "Prepara recetas de solicitud editables y presets de revisión guardados. Agregar una a una solicitud no la ejecuta.",
    },
  },
  designContext: {
    applying: "Añadiendo referencias a tu borrador…",
    title: "Referencias de diseño del proyecto",
    scope:
      "Guardadas en este dispositivo para {{project}}. Elige las referencias que quieres añadir a tu próxima petición.",
    loading: "Cargando referencias…",
    loadFailed:
      "No se pudieron leer las referencias guardadas. Vuelve a intentarlo sin cambiarlas.",
    saveFailed:
      "No se pudieron guardar las referencias. Tus cambios siguen aquí; vuelve a pulsar Guardar.",
    retry: "Reintentar",
    emptyTitle: "Aún no hay referencias",
    empty: "Mantén juntas las notas de diseño aprobadas, los enlaces y los recursos del proyecto.",
    selectionHint: "Selecciona referencias guardadas para añadirlas a tu próxima petición.",
    useAction: "Añadir a la petición",
    name: "Nombre",
    fileHint:
      "Usa una ruta relativa al proyecto, como design/logo.png. La disponibilidad y el acceso al archivo se comprueban cuando tu agente lo lee.",
    approvalHint:
      "Revisa este contenido antes de guardarlo. Las referencias guardadas solo se añaden cuando las eliges; no cambian las instrucciones del agente.",
    approve: "Aprobar esta referencia",
    approved: "Referencia aprobada",
    select: "Seleccionar {{title}}",
    deselect: "Deseleccionar {{title}}",
    selected: "Seleccionada",
    selectAction: "Seleccionar",
    edit: "Editar",
    remove: "Eliminar",
    removeTitle: "¿Eliminar la referencia de diseño?",
    removeBody:
      "Esto elimina la referencia guardada de este dispositivo. Los archivos del proyecto y los borradores de conversación existentes se conservan.",
    save: "Guardar la referencia",
    cancel: "Cancelar",
    use_one: "Añadir {{count}} referencia a la petición",
    use_other: "Añadir {{count}} referencias a la petición",
    add: {
      note: "Añadir nota",
      link: "Añadir enlace",
      file: "Añadir recurso del proyecto",
    },
    kinds: {
      note: "Nota de diseño",
      link: "Enlace de referencia",
      file: "Archivo o recurso del proyecto",
    },
    values: {
      note: "Notas de diseño",
      link: "Enlace de referencia HTTPS",
      file: "Ruta dentro de este proyecto",
    },
    errors: {
      titleRequired: "Escribe un nombre.",
      valueRequired: "Escribe el contenido de la referencia.",
      invalidLink: "Escribe un enlace HTTPS sin nombre de usuario ni contraseña integrados.",
      invalidPath: "Escribe una ruta relativa al proyecto sin segmentos de carpeta superior.",
      tooLong: "Acorta esta referencia.",
      approvalRequired: "Revisa y aprueba esta referencia antes de guardarla.",
      limitReached: "Mantén hasta 40 referencias por proyecto. Edita o elimina una existente.",
    },
  },
  activity: {
    sectionNeedsInput: "Necesita tu intervención",
    clearNotifications: "Borrar notificaciones",
    clearNotificationsFailed: "No se pudieron borrar las notificaciones. Inténtalo de nuevo.",
    sectionReady: "Listo para revisar",
    title: "Actividad",
    subtitle: "En tus equipos seleccionados",
    headline: {
      needs_one: "{{count}} necesita tu intervención",
      needs_other: "{{count}} necesitan tu intervención",
      clear: "Nada necesita tu intervención ahora",
      review_one: "{{count}} listo para revisar",
      review_other: "{{count}} listos para revisar",
      working_one: "{{count}} en curso",
      working_other: "{{count}} en curso",
      scope: "en tus equipos seleccionados",
    },
    sectionWorking: "En curso",
    loading: "Comprobando tus equipos…",
    offline: "Tu equipo seleccionado está desconectado. Mostrando lo último que viste.",
    noHosts: "Conecta un equipo para ver la actividad.",
    stale: "Este equipo está desconectado. Mostrando la última actividad conocida.",
    pending_one: "{{count}} solicitud pendiente",
    pending_other: "{{count}} solicitudes pendientes",
    tasks: "{{completed}}/{{total}} tareas",
    liveWire: {
      title: "Live Wire",
      cacheNotice:
        "Asignaciones y tareas actuales, además de eventos de coordinación en caché en este dispositivo. Abre una conversación para ver su historial completo.",
      empty: "No hay eventos de coordinación ni tareas asignadas disponibles en este ámbito.",
      open: "Abrir conversación: {{title}}",
      kind: {
        task: "Task",
        message: "Mensaje del agente",
        handoff: "Handoff",
        assignment: "Assignment",
      },
      status: {
        in_progress: "En curso",
        pending: "Pending",
        completed: "Completed",
        running: "Working",
        idle: "Idle",
        initializing: "Starting",
        error: "Failed",
        failed: "Failed",
        canceled: "Canceled",
        closed: "Closed",
        executing: "En curso",
      },
    },
    filter: {
      workspace: "Espacio de trabajo: {{name}}",
      allWorkspaces: "Todos los espacios de trabajo",
      selectedWorkspace: "Espacio de trabajo seleccionado",
      project: "Proyecto",
      allComputers: "Todos los equipos",
      noMatch: "No hay actividad coincidente",
      noMatchScope: "No hay actividad en {{computer}} para {{project}}",
      showAllComputers: "Mostrar todos los ordenadores",
      noMatchBody:
        "Aquí no hay nada para este equipo o proyecto. Borra los filtros para ver toda la actividad.",
      allProjects: "Todos los proyectos",
      clear: "Borrar filtros",
      overview: "Resumen",
      needsAttention: "Requiere atención",
      working: "En curso",
    },
    state: {
      needsInput: "Necesita tu respuesta",
      failed: "Error",
      ready: "Listo",
      running: "En curso",
    },
    action: {
      respond: "Responder",
      review: "Revisar",
      open: "Abrir",
    },
    upcoming: {
      title: "Próximos",
      manage: "Gestionar programaciones",
      empty: "No hay programaciones próximas",
    },
    empty: {
      title: "Todo al día",
      overview: "Nada requiere atención y nada está en curso. La lista de actividad está vacía.",
      needsAttention: "Nada necesita tu respuesta ahora mismo.",
      working: "Ningún agente está trabajando ahora mismo.",
    },
  },
  modelDiscovery: {
    title: "Buscar servidores en esta red",
    description:
      "Busca en este equipo y en su red local servidores de modelos que ya ejecutes. No se guarda nada automáticamente.",
    search: "Buscar en esta red",
    searchingAction: "Buscando…",
    scanAgain: "Buscar de nuevo",
    searching: "Buscando en esta red...",
    searchingHint: "Buscando Ollama, LM Studio y otros servidores de modelos locales.",
    resultsTitle: "{{count}} servidores encontrados",
    modelCount: "{{count}} modelos",
    scannedHosts: "Se comprobaron {{count}} direcciones",
    emptyTitle: "No se encontraron servidores de modelos",
    emptyDescription:
      "Asegúrate de que tu servidor de modelos esté en ejecución y de que este dispositivo esté en la misma red.",
    errorTitle: "No pudimos buscar en esta red",
    errorDescription: "Vuelve a conectarte al host e inténtalo de nuevo.",
    localScanFailed:
      "No se pudo actualizar el modelo local. Los resultados de red siguen disponibles.",
    timeoutTitle: "La búsqueda se detuvo antes de tiempo",
    timeoutDescription: "Algunos hosts no respondieron a tiempo. Inténtalo de nuevo.",
    truncated: "Se ocultaron algunos resultados para mantener la lista acotada.",
    use: "Conectar",
    useAccessibility: "Conectar con {{address}}",
    location: {
      computer: "Este equipo",
      network: "En la red",
    },
    source: {
      loopback: "este equipo",
      lan: "escaneo de red",
      "local-hostname": "nombre local",
      mdns: "mDNS",
    },
    status: {
      reachable: "Accesible",
      "authentication-required": "Se requiere inicio de sesión",
      "discovery-unavailable": "Sin catálogo",
    },
  },
  sessionLinks: {
    visibleMessages: "Mensajes visibles seleccionados",
    browserLink: "Browser link",
    chooseHint:
      "Previsualiza los mensajes visibles seleccionados antes de crear un enlace de navegador. No se sube nada durante la vista previa.",
    accessTitle: "Link access",
    accessEffect:
      "Cualquiera con el enlace puede leer y copiar esta instantánea seleccionada hasta que caduque o la revoques. Se guarda en tu cuenta de Amble y sigue disponible cuando este equipo está desconectado. Revisa otra información sensible antes de crear el enlace.",
    excluded:
      "Solo se comparten los mensajes visibles seleccionados. Las herramientas, el razonamiento, los archivos, las imágenes y el acceso al equipo quedan excluidos.",
    oneHour: "1 hour",
    oneDay: "1 day",
    sevenDays: "7 days",
    expires: "Expires {{time}}",
    open: "Abrir enlace",
    manage: "Gestiona tus enlaces",
    refresh: "Refresh links",
    notLoaded: "Los enlaces no se han cargado.",
    empty: "No active links.",
    revoke: "Revoke link",
    viewerTitle: "Shared conversation",
    viewerScope:
      "Instantánea seleccionada de solo lectura. No se concede acceso al equipo ni al proyecto.",
    loading: "Loading conversation…",
    unavailable:
      "Este enlace no es válido, caducó, fue revocado o no está disponible. Pide uno nuevo a quien lo envió o actualiza para comprobar la conexión.",
    refreshViewer: "Refresh conversation",
    partial:
      "Esta es una conversación parcial. Solo se incluyen los mensajes seleccionados por quien la envió.",
    user: "User",
    assistant: "Assistant",
    copy: "Copy link",
    create: "Create link",
    copied: "Link copied.",
    selectedPreview: "Instantánea seleccionada",
  },
  taskConnections: {
    title: "Conecta tus herramientas",
    scope:
      "Herramientas para los nuevos agentes en {{computer}}. Los agentes en ejecución conservan sus herramientas actuales.",
    allTools: "Todas las herramientas",
    configured:
      "Configurado en este equipo. La autenticación y la disponibilidad se comprueban cuando un agente se conecta.",
    review: "Revisar configuración",
    setUp: "Configurar solo lectura",
    useConnections: "Usar Conexiones",
    eligibility: "Consultar requisitos",
    guide: "Guía de configuración",
    states: {
      loading: "Cargando las herramientas de este equipo…",
      offline: "Conecta este equipo para ver sus herramientas guardadas.",
      olderHost: "Actualiza este equipo para administrar las herramientas.",
      denied: "Administrar herramientas requiere acceso a la configuración del equipo.",
      error:
        "No se pudieron cargar las herramientas. Abre Todas las herramientas para reintentarlo.",
    },
    descriptions: {
      github: "Repositorios, incidencias, solicitudes de incorporación y comprobaciones.",
      linear: "Contexto de incidencias y proyectos.",
      figma: "Contexto de diseño de archivos de Figma aprobados.",
    },
    requirements: {
      github: "Requiere un token de GitHub o un flujo de OAuth compatible con el proveedor.",
      linear:
        "Requiere una clave de API de Linear o un flujo de OAuth compatible con el proveedor.",
      figma:
        "Figma requiere un cliente MCP aprobado en su catálogo, una cuenta con los accesos necesarios y autenticación. La elegibilidad de Amble no está verificada.",
    },
  },
} as const;
