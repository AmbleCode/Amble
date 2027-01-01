/** Bundled product guidance. Reading it never needs a host or an inference service. */
export const helpCenterEnglish = {
  browseTopics: "Browse topics",
  allTopics: "All topics",
  expandAll: "Expand answers",
  collapseAll: "Collapse answers",
  articleCount: "Articles: {{count}}",
  results: "Results: {{count}}",
  noResultsHint: "Try a feature or action, such as connect, preview, model or publish.",
  recovery: "If you need help",
  englishDetails:
    "Detailed guides are currently in English. Existing translated answers remain available.",
  categories: {
    start: "Getting started",
    connections: "Computers & access",
    projects: "Projects & workspaces",
    agents: "AI & Agents",
    bot: "Bots & Spaces",
    apps: "Previews, sharing & publishing",
    files: "Files, Git & terminals",
    activity: "Activity & schedules",
    settings: "Settings & add-ons",
    recovery: "Troubleshooting & support",
  },
  articles: {
    overview: {
      title: "How Amble works",
      text: "Amble connects project work, AI conversations and live apps. A computer hosts the files and processes; a connected device shows the work its owner has allowed you to use.",
      steps: [
        "Start in Projects. Choose a computer, then a project or a shared app. Check the computer name before opening or changing work.",
        "Open a workspace to keep a conversation and its supporting views together. On desktop, the app and conversation can appear beside each other; compact layouts provide a way to switch between them.",
        "Ask an agent for a change, use a terminal, or start an app preview. These are separate actions: opening a project or reading Help does not start an agent or app.",
        "Review the result before sharing an invitation or publishing a release. A running process alone does not establish that an app works.",
      ],
      recovery:
        "New to Amble? Open the optional walkthrough below. You can close it and return to your work; explicit setup choices are handled by their existing settings.",
    },
    navigation: {
      title: "Find your way around Amble",
      text: "Projects is home for projects and shared apps. Activity shows work that needs attention, and Settings separates this device from each connected computer.",
      steps: [
        "Use Projects search and filters to find work. If something is missing, check the computer filter, Archived in the Projects header and archived work before creating another copy.",
        "Open a workspace's conversation, app or supporting tab. Use the header and workspace menus for previews, scripts, Share app and other actions.",
        "On a phone, the sidebar floats at the bottom with Home, Bots and More. More opens search, settings, help and other pages not shown in the bar.",
        "Use the ? menu for Help & support, release notes, diagnostics and GitHub. Shared chats you joined appear under Shared in the sidebar while they are live.",
      ],
      recovery:
        "Switching a view does not stop its work. Use the app, agent or terminal's own Stop action when you intend to end it.",
    },
    interface: {
      title: "Change appearance and layout",
      text: "Settings > Appearance changes how Amble looks on this device: theme, fonts, text sizes, content width and where status pills sit.",
      steps: [
        "Open Settings > Appearance and choose a theme such as Light, Dark, System or a named theme.",
        "Adjust interface, content and code fonts and sizes. Use the preview to check reading size before you keep it.",
        "In Layout, change content width and choose whether pills sit above the message box or at the top of the chat.",
      ],
      recovery:
        "Appearance only changes this device. A missing control or one that needs a connected computer stays unavailable; connect the computer or check its settings instead.",
    },
    account: {
      title: "Do I need an Amble account?",
      text: "Local work and existing direct computer connections can be used without an Amble account. An Amble account and an AI provider account serve different purposes.",
      steps: [
        "On a fresh installation, use the available sign-in options or choose Continue without an account. You can return to account settings later.",
        "Manage your Amble account in Settings > Account. After email sign-in, select the computers you intend to pair and use Pair and continue, or Continue without a new pairing.",
        "Set up a coding provider's sign-in or key in the selected computer's AI & Agents settings. Signing into Amble does not sign into every AI provider.",
      ],
      recovery:
        "Account-backed services can have their own sign-in and plan requirements. If account service is unavailable, use supported local work and the recovery shown by that service.",
    },
    walkthrough: {
      title: "Open the setup walkthrough",
      text: "The setup walkthrough is a full-window guide for this computer. It covers appearance, device name, providers, projects, orchestration, plugins and smartphone pairing on desktop.",
      steps: [
        "On a fresh desktop install, setup can open automatically when there are no projects. Reopen it from Help & support > Optional walkthrough or Settings > Support > About > Open guide.",
        "Name this device or computer when asked, or choose Keep current name. The name is how other devices see it when connecting.",
        "Move through the steps with Continue, or choose Skip setup to close it. On desktop, open the step counter to jump to any step.",
        "Choose Finish on the last step or close setup with its close button. Saved choices stay, and skipping setup does not undo them.",
      ],
      recovery:
        "If setup cannot load, use Retry or close it. Skipping setup leaves your saved connections and projects unchanged, and you can reopen it later from Help or About.",
    },
    phone: {
      title: "Use Amble on your phone",
      text: "The phone app connects to your computers and adds phone-only controls. Its sidebar floats at the bottom with Home, Bots and More.",
      steps: [
        "Open Home or Bots to switch between computers and agents. Use More for search, settings, help and the pages not shown in the floating bar.",
        "Use the camera to scan a pairing QR code or attach photos. Quote a message to reply to it, and copy a picture from chat when offered.",
        "Open Settings > This device > General and turn on App lock to require Face ID, fingerprint or passcode after a minute away.",
        "On supported phones, add the Amble widget for shortcuts and follow an agent's reply from the Lock Screen or Dynamic Island with Live Activity.",
      ],
      recovery:
        "If the phone cannot connect, check that Amble is running on the computer, both devices have network access and the pairing is still allowed. Signing in again does not restore access that the owner revoked.",
    },
    desktop: {
      title: "Use the desktop app in the tray",
      text: "On desktop, Amble can keep running when its window is closed and offer Quick Ask from any app.",
      steps: [
        "In the selected computer's Settings, turn on Keep running when the window is closed. Amble stays in the tray or menu bar so notifications still arrive; quit from its icon.",
        "Set or change the Quick Ask shortcut in the same desktop settings. Press it anywhere to ask a question; Enter asks and Esc closes the box.",
        "Reopen Amble from its tray or menu bar icon. Windows you moved reopen where you left them.",
      ],
      recovery:
        "If Quick Ask does not open, another app may use the shortcut; choose another one in settings. If the tray icon is missing, check whether keeping Amble running was turned off.",
    },
    connect: {
      title: "Connect a computer",
      text: "Connect the computer that owns the project or app you want to use. A saved computer entry is separate from a currently working connection.",
      steps: [
        "In Projects, choose Connect or Add a computer. Pick a connection method that this device and the computer support.",
        "Local network and Tailscale connections work on Free. Connecting through Amble's hosted relay needs Premium or above.",
        "Follow that method's pairing, address or invitation flow. Confirm the intended computer before accepting a pairing or access request.",
        "After connecting, choose an allowed project or shared app. Pairing alone does not grant project editing, terminals or whole-desktop control.",
      ],
      recovery:
        "If the computer is offline, open Amble there and check its connection settings and network. Keep the saved connection while investigating; a temporary disconnect does not require deleting it.",
    },
    "connection-methods": {
      title: "Choose a connection method",
      text: "The Connect flow offers methods supported by your device and the selected computer. Local network and Tailscale work on Free; Amble's hosted relay is paid-only.",
      steps: [
        "For a nearby computer, use local-network discovery or its direct address. Both devices need to be on a network that lets them reach each other.",
        "For an invitation, open the link or scan its QR code and confirm the computer. An invitation grants only the access its owner described.",
        "For a remote computer through Amble's hosted relay, the computer needs Premium or above and must be signed in to its account. On Free, use the local network, Tailscale or your own connection.",
        "Use advanced socket, pipe or SSH options only when offered and you know the destination. These are connection methods, not permission grants.",
      ],
      recovery:
        "An unsupported discovery method is different from a search that found no computers. Check the plan, network and computer capability, then choose another supported method.",
    },
    reconnect: {
      title: "Reconnect an offline computer",
      text: "An offline computer cannot supply fresh project data, app video or agent replies. Saved entries may still show their last known information.",
      steps: [
        "Check the computer name and connection status in Projects or the selected computer's Settings > Overview.",
        "Make sure Amble is running on the computer and both ends have network access. If the computer is asleep on the same local network, you can wake it after Allow remote wake is turned on there.",
        "On the computer, have someone with Full Access open Settings > Overview and turn on Allow remote wake. It works only on the same local network, with both ends signed in to an Amble account.",
        "If a network, address or relay path changed, review the saved connection. Use the error's retry or connection guidance before creating another pairing.",
        "When reconnected, refresh the affected view and confirm its status. A recovered connection does not prove a stopped preview or failed task restarted.",
      ],
      recovery:
        "If access was revoked, reconnecting cannot restore it. Ask the computer or app owner for new access. Relay connections also need a paid plan on the computer.",
    },
    "remote-wake": {
      title: "Wake a sleeping computer",
      text: "Allow remote wake lets a device on the same local network wake a sleeping computer. It is off until someone with Full Access turns it on.",
      steps: [
        "On the computer, open Settings > Overview and turn on Allow remote wake. The computer must be signed in to an Amble account.",
        "Keep the device you wake from on the same local network, signed in to the same Amble account. Wake does not work over the internet or another network.",
        "In Projects, select the saved computer and choose Wake, then wait for it to reconnect. A sent wake packet does not prove the computer is awake yet.",
      ],
      recovery:
        "If Wake fails, check the computer is powered and its network adapter is enabled, or wake it by hand and reconnect. You may need to update Amble on the computer for Allow remote wake to appear.",
    },
    viewer: {
      title: "What can an App-only viewer do?",
      text: "App-only access lets you use explicitly shared apps. It does not provide source files, agents, terminals, host settings or whole-desktop access.",
      steps: [
        "Open a shared app from Projects or redeem the owner's Share app invitation.",
        "Use the app's available input and navigation controls. App-only access does not include source files, agents, terminals, host settings or whole-desktop access.",
        "If you need to edit a project or use agent chat, ask the computer owner for development access to that project.",
      ],
      recovery:
        "If the app disappears or access is denied, ask its owner to check sharing and preview availability. Interface changes and another pairing do not widen an app-only grant.",
    },
    access: {
      title: "Understand owner, developer and app access",
      text: "Connection, pairing and authorization are separate. The computer owns access decisions, including which projects and shared apps a device can use.",
      steps: [
        "Check that you are connected to the intended computer and using the intended project or shared app.",
        "For development work, have the owner grant the required access to the explicit project. An allowed project does not authorize every folder on the computer.",
        "Manage invitations and device access in their existing sharing and trusted-device controls. Confirm the scope before creating or accepting an invitation.",
        "When removing access, use the grant owner's revoke action. Revocation ends affected sessions; it is different from simply closing a view on your device.",
      ],
      recovery:
        "For a denied action, ask the owner to review the required grant. Never paste tokens or private invitation details into a public issue.",
    },
    project: {
      title: "Choose or add a project",
      text: "A project identifies the source and app on a particular computer. A workspace is a place to work within that project.",
      steps: [
        "In Projects, select the computer and a project you are allowed to use. Check both names before editing.",
        "Choose Add a project to use the folder, clone or import methods offered by that computer. Select the intended destination and follow validation before confirming.",
        "Open the project and choose an existing workspace, or start a new one. Existing projects, folders and workspaces are separate choices.",
      ],
      recovery:
        "For a missing project, check computer and Projects filters, archived work and connection status. For missing permission, ask the computer owner instead of moving files outside the approved project.",
    },
    workspace: {
      title: "Use conversations and supporting workspace views",
      text: "A workspace keeps its conversation and supporting views together. Its project, computer and worktree determine which files and processes the actions affect.",
      steps: [
        "Open the workspace from Projects. Check its computer, project and branch or worktree context before asking for changes.",
        "Use the workspace's existing tab or tools menu to open Files, Changes, a terminal, preview or an available plugin panel.",
        "On a wide screen, arrange supporting views beside the conversation. On compact screens, switch views and use their return controls to get back.",
        "Before closing or stopping anything, distinguish a conversation pane from its running agent, and a terminal tab from its process. Follow the displayed confirmation when work is active.",
      ],
      recovery:
        "If a view belongs to another computer or workspace, return to the intended workspace before continuing. Do not interpret a visible old view as freshly loaded data.",
    },
    "workspace-start": {
      title: "Start with Chat, Preview or Terminal",
      text: "The New screen separates choosing a starting mode from launching it. Selecting a mode or terminal profile does not send a message or start a process.",
      steps: [
        "Choose the intended computer and project on the New screen, then open the start selector.",
        "Choose Chat to use the composer, Preview to use the preview start action, or a Terminal entry to use the default terminal or a configured CLI profile.",
        "For terminal profile changes, choose Manage profiles at the bottom of the Terminal section. Profiles belong to the selected computer.",
        "Review the selected target and use the mode's explicit primary action. Setup and permission errors remain with that action's existing owner.",
      ],
      recovery:
        "If a mode is unavailable, check the selected host's capabilities and required setup. Keep an unfinished composer draft while resolving configuration.",
    },
    archive: {
      title: "Close or archive work",
      text: "Closing a pane, archiving work and deleting project files have different effects. Use the action that matches what you intend to stop or remove.",
      steps: [
        "Use Close to remove an open conversation pane when you want to change the layout. Ongoing agent work and its drafts retain their existing owner.",
        "Use Archive from the workspace or managed child's menu to move it out of the active list. Follow any running-agent confirmation before accepting.",
        "Open archived work from Projects to find retained work. Check the correct computer and filters if it is not immediately visible.",
      ],
      recovery:
        "Read destructive confirmations carefully. Archiving is not a Git merge, a filesystem backup or permission to delete a branch or project directory.",
    },
    "project-tasks": {
      title: "Add a project's own scripts and tasks",
      text: "Project settings can list tasks found in the project, such as package scripts, Make, Just or Task entries, so you can add them as scripts without typing commands.",
      steps: [
        "Open the project's Project settings and find Scripts. Choose Add to see tasks and scripts found in the project, then pick the one you want.",
        "Review the command and name, choose whether it runs as a service, then save the project settings.",
        "Run saved scripts from the Scripts menu in the workspace header. A service can show a local link; plain scripts print in a terminal.",
      ],
      recovery:
        "If a task is missing, check the project folder has a recognizable task file and refresh. A task found in files is not run until you add it and start it.",
    },
    chat: {
      title: "Ask an agent for a change",
      text: "The selected computer runs the coding agent and supplies the available providers and models. A prompt may share selected project content with that provider.",
      steps: [
        "Open the intended project's conversation. Describe the result you want, the relevant context and any constraints.",
        "Choose an available agent, model and task mode. Configure missing providers in the selected computer's Settings > AI & Agents.",
        "Review attachments and project context, then send explicitly. A message sent while the agent is busy can wait in the queue; drag queued messages to reorder them.",
        "Read the final response, inspect changed files and try the app. Formulas show in chat and Markdown, sent images appear on your devices, and a completed turn is not a passing test.",
      ],
      recovery:
        "For a failed request, keep the conversation and diagnostic details. Check provider readiness, model availability, connection and quota before retrying. A chat's history loads from the computer's saved copy first.",
    },
    "queued-messages": {
      title: "Queue and reorder messages",
      text: "When an agent is busy, you can send a message to the queue. Queued messages are kept on the computer, so they survive a reload and appear on your other devices.",
      steps: [
        "Send a message while an agent is working and choose to queue it if asked. It waits in the message area until the turn ends.",
        "Drag a queued message to change its order, or open its menu to edit, send it now or cancel it. Changes apply on the computer and show on your devices.",
        "Use Steer or Interrupt instead when you want the current turn to react sooner. Queue simply waits for the turn to finish.",
      ],
      recovery:
        "If a queued message disappears, check the computer is connected and the chat still exists. A dropped queued message is reported in the chat; copy the text before stopping or clearing work.",
    },
    ai: {
      title: "Choose AI software and model connections",
      text: "Coding software, model connections and routing are related but distinct settings. An installed agent still needs a usable model connection.",
      steps: [
        "Open the selected computer's Settings > AI & Agents. Use Agent software to inspect supported tools and profiles.",
        "Use Connections for provider accounts or keys. Follow the provider's sign-in or key setup; keep credentials out of chat, screenshots and public reports.",
        "Return to the composer and choose an available agent and model. Use Usage to inspect the reports that the provider actually supplies.",
      ],
      recovery:
        "A catalog listing or saved credential does not prove that inference is ready. Follow the reported authentication, installation, capability or service error.",
    },
    models: {
      title: "Find models and routing settings",
      text: "The composer shows models made available by the selected computer and provider. Advanced Routing controls belong to the existing AI & Agents settings.",
      steps: [
        "Open the model selector and search the available list. Check the selected provider, model and any supported reasoning or mode options before sending.",
        "For a missing model, check its provider connection and enabled model selection. A name appearing in a catalog does not establish access under your account.",
        "Open Settings > selected computer > AI & Agents > Routing for Providers & keys, Models & routes, Activity and Settings. Preserve explicit selections when enabling additional models.",
      ],
      recovery:
        "If a route or model fails, use its actual error and setup controls. Do not retry by adding duplicate saved keys or posting stored credentials.",
    },
    permissions: {
      title: "Respond to agent approvals and permissions",
      text: "An agent may request approval before a protected action. Reading a request, changing presentation or pairing a device does not approve that action.",
      steps: [
        "Read the requested action, project and computer scope. Inspect any command or affected files provided by the approval surface.",
        "Approve only when the described operation matches your intent, or deny it and explain the needed change in the conversation.",
        "Use the existing settings owner for persistent permission changes. A one-time approval and a saved policy can have different scope.",
      ],
      recovery:
        "If a permission is unavailable to your device, ask the computer owner. A hidden control or a running agent is not evidence of authorization.",
    },
    "task-modes": {
      title: "Choose a task mode",
      text: "Task modes change how Amble organizes an agent request. Model availability, approvals, configured limits and host permissions still apply.",
      steps: [
        "Open the task mode menu beside the composer and choose a mode supported by the current computer and agent.",
        "Use Multitask when you want useful subtasks delegated to subagents. It attempts delegation on later requests too, honors an explicit worker count and reuses existing assignments for follow-ups.",
        "If delegation is blocked, inspect the reported tool, permission or capacity limit and the confirmed worker count. Requested workers and running workers are different.",
        "Manager is part of the app and has its own page and conversations. It does not grant execution or provider permissions.",
      ],
      recovery:
        "Saved choices and existing conversations are retained. The host still decides capability, permission and approval.",
    },
    subagents: {
      title: "Follow subagent work and replies",
      text: "Subagents shows children created by the current chat, including cross-computer children. It is not a directory of every agent on every computer.",
      steps: [
        "Open Subagents in the current conversation and select a child to read its work. Offline computers are omitted from this list.",
        "Use the parent conversation to send follow-up work through the existing assignment owner instead of creating an unrelated duplicate assignment.",
        "Choose Close for a child's open conversation pane when you only want to change the layout. Choose Archive for a managed child when you intend to archive it, and follow the running-work confirmation.",
        "In Settings > selected computer > AI & Agents > Orchestration, set Subagent replies: Always steer (the default) joins the running turn and keeps trying until it can, Steer joins the running turn, Interrupt restarts it with the reply, and Queue waits for the turn to end.",
      ],
      recovery:
        "For an offline computer, use its saved connection and recovery controls. Closing a child conversation pane does not cancel the child's ongoing work.",
    },
    usage: {
      title: "Understand usage and quotas",
      text: "Usage reports depend on the connected provider and account service. Drag providers and accounts into the order you want; pins keep important cards first.",
      steps: [
        "Open Usage from the sidebar or the selected computer's Settings > AI & Agents > Usage. Check which account, provider and reporting period the value describes.",
        "Drag a provider or account card by its handle to reorder cards. The saved order belongs to this device and applies to the cards shown here.",
        "Compare a plan or allowance shown in Settings with the usage reported for the same account and period before changing providers or models.",
      ],
      recovery:
        "For unavailable reports, reconnect or use the provider's supported account controls. Never infer remaining allowance from an old conversation or an unconfigured service.",
    },
    memory: {
      title: "Turn memory on or off",
      text: "Regular chats do not remember anything by default. Bots keep their own memory. Five memory switches live in the Bots memories page, with each computer named when there are several.",
      steps: [
        "Open Bots and choose Memories & research in the footer. There is no separate Memory settings page.",
        "Find the Memory section for each computer and switch on only what you want: Agent notes, About you, Ask before saving, Review chats and Search past chats.",
        "For Bots, open a Bot's Memories & research to read, add, edit, pin or remove its memories. A Bot's memory is separate. With Amble permissions on, you approve its proposals before they are saved.",
        "Turn a switch off to stop that use; saved memories stay until you remove them, and turning memory on later does not capture past chats.",
      ],
      recovery:
        "If memories are unavailable, the computer may be offline or running an older Amble. Connect and update it, then look under Bots > Memories & research. A saved memory is not used until a new chat starts.",
    },
    "agent-preview": {
      title: "Watch an agent use a browser or app preview",
      text: "While an agent works, a live picture can appear above the message box for the browser it is driving or the app it is controlling. Agents can also open, view and try app previews.",
      steps: [
        "Let the agent work in a chat. When it uses a browser or computer app, a live picture appears above the message box; choose Hide to remove it until the run ends.",
        "Press the picture or Open tab for a browser; for a computer app choose Watch in Remote Desktop. Watching starts in View only, and Take control stops the agent first.",
        "To ask about something on your screen, turn on Ask about your screen in Settings > selected computer > Tools & prompts, choose a shortcut and list apps it should never read.",
      ],
      recovery:
        "If no live picture appears, the computer may be offline, too old, or the agent is not using a supported preview or computer tool. Update Amble on that computer or follow the error shown in chat. You review what Ask about your screen sends before it is sent.",
    },
    "browser-safety": {
      title: "Browser and app safety for agents",
      text: "Amble asks before an agent's browser action spends money, sends or deletes, and password managers ask before each saved login is used.",
      steps: [
        "Open Settings > selected computer > Tools & prompts and choose whether the browser asks for buying, sending and deleting, asks for every press, or never asks.",
        "Sites you allow with Always allow appear in the Allowed sites list; remove one to make Amble ask again. Turned-off browser tools cannot be used by agents.",
        "Under Settings > selected computer > Connections, Password managers shows detected 1Password or Bitwarden. Unlock one there; Amble asks before each saved login and the agent never sees the password.",
        "Agents can call web services with keys saved on the computer without seeing the key. Review what each connection allows and keep change actions off until you allow them.",
      ],
      recovery:
        "If a prompt is missing or an action is refused, check the computer and agent it came from, the tool switch and the connection status. Never paste keys or passwords into chat; enter them only in the provider's own field.",
    },
    bot: {
      title: "Start a Bot conversation",
      text: "Bots are Amble's always-on agents for a project or long-running work. Bots has a list of your Bots, their chats, Spaces, projects and scheduled work.",
      steps: [
        "Open Bots from the main navigation. Choose New bot, give it a name and look, and choose the computer it runs on. The Bot list sits beside its chat on desktop and in the Bots tab on a phone.",
        "Open a Bot to see its home and message box. Use its chat header for New chat, Call, Watch computer or the Bot panel. A Bot can only send after it has a name.",
        "Use the footer for Chats, Scheduled & activity and Memories & research, with Spaces and Bots settings under More. Each Bot's status icon shows if it is working, needs you or is idle.",
        "Type a request and press Send. Suggested prompts and prepared page requests stay drafts until you send them; a Bot's memory and skills stay separate from your regular chats.",
      ],
      recovery:
        "If a Bot cannot start, check the selected computer is online, its model is available and access is allowed. Switching Bots keeps drafts and does not stop work already running on a computer.",
    },
    "bot-settings": {
      title: "Configure a Bot and its tools",
      text: "A Bot's settings live in its panel and in Settings > selected computer > Bots. They hold its name, look, instructions, abilities, connections, computer, model and schedules.",
      steps: [
        "Open the Bot's chat and choose the Bot panel button, then Settings, or open Settings > selected computer > Bots and pick the Bot.",
        "Edit its profile, role and instructions, look and voice. Under Abilities choose capability switches, computer rules, connections and knowledge; under Sharing and work choose Spaces, projects and sharing.",
        "Under Runs on choose the computer, model or profile it uses. Use the Bot's chat header for New chat, Call and Watch; changes save through their own controls.",
      ],
      recovery:
        "If a setting is unavailable, the computer may be offline, older or lack permission. Bots use the connections set on the computer they run on; allowed tools still ask first and change actions stay off until you allow them.",
    },
    spaces: {
      title: "Organize Spaces and pages",
      text: "Spaces organize Bots pages and their hierarchy. Local notes are device data and remain independent of cloud sign-in; they are not automatically shared with a computer.",
      steps: [
        "Open Spaces in Bots and select a Space. Use its existing search, sort and grid/list controls to find a page, or create a page in the intended hierarchy.",
        "Open a page in the focused editor. Edit its rich content or source using the available controls, and preserve any save or conflict warning before leaving.",
        "Use a page conversation when you want an agent to work with that page. Review the selected references and prepared request before sending.",
        "Use the page's Markdown export or Bots settings' reviewed device-copy backup/import when you need a copy. Imported device data does not convey host access.",
      ],
      recovery:
        "If saving fails, keep the editor open and use its retry, export or conflict recovery. A visible local page is not proof that a computer has received it.",
    },
    "bot-pages": {
      title: "Link a Space and share a page",
      text: "Linking a Space creates empty Space metadata on the selected computer. Only an explicit Share transfers a page; local drafts and computer versions can then differ.",
      steps: [
        "Use the Space's computer-linking action and verify the intended computer and Space. Connection and current access are required for host actions.",
        "Choose the page's Share action explicitly when you want that page transferred. Review the page and any read/write grant through the existing owner.",
        "When device and computer versions conflict, open the comparison, inspect both drafts and confirm the intended version. Keep the exact revision and Space association shown by the review.",
        "Review agent page proposals before approving changes. A lost or timed-out review response must be inspected through its retained recovery identity rather than replayed as a new edit.",
      ],
      recovery:
        "Refresh preserves dirty local drafts. An offline or denied read is not evidence that a shared page was deleted. Reconnect or ask the owner, then inspect current versions before overwriting.",
    },
    "bot-knowledge": {
      title: "Review memories and learning proposals",
      text: "Bots' Memories & research utility shows authorized knowledge for the selected conversation. Memories and learning preferences are ceilings; the host owns actual access and execution.",
      steps: [
        "Open Memories & research and select the intended computer, conversation and specialist. Check the exact context before reading or editing a memory.",
        "Use explicit memory edit, save or recall actions. Recall prepares an unsent request; it does not silently send a prompt.",
        "Review captured learning evidence and the immutable proposal before approving a memory or skill. Opening a project brief or skill import review does not save or install it.",
        "Use the existing Save, Preview and Apply controls in the destination owner. Publishing an approved skill is a separate reviewed action from collecting evidence.",
      ],
      recovery:
        "For stale revisions, access loss or an uncertain write, preserve the draft and inspect current host state before retrying. Enabling learning later does not retroactively enroll earlier conversation history.",
    },
    "bot-research": {
      title: "Run or prepare Bots research",
      text: "Research keeps the question, cited source records, limitations and actual outcome with the selected conversation. Opening Research starts no model, search service or monitoring.",
      steps: [
        "Open Memories & research > Research. Enter the question and review any public queries, source URLs and memory opt-in.",
        "Where the dedicated runner is supported, select its eligible research model and an existing registered search service. This choice is independent of the specialist's ordinary chat model.",
        "Use Run explicitly, or Prepare in chat to stage an unsent request through the existing conversation. Manage search service opens the host's normal Tools configuration owner.",
        "Read the captured brief, source titles/URLs/excerpts, limitations and partial, failed or cancelled outcome. Source references are reported evidence, not an independent guarantee that every claim is correct.",
      ],
      recovery:
        "If native search is unavailable, use the offered explicit public URLs or setup guidance. Tool discovery alone does not create an ongoing event subscription or monitoring service. Unknown outcomes are inspected, not automatically rerun on another model.",
    },
    "bot-call": {
      title: "Call a Bot or watch its computer",
      text: "A Bot's chat has Call and Watch buttons. Calls use the speech voice set up on the computer that runs the Bot; Amble's hosted voice has been removed.",
      steps: [
        "Open the Bot's chat and choose Call to start a live voice call. Choose New chat when you want a fresh conversation instead.",
        "If the voice is installed only on this device or the computer cannot speak it live, the call uses the computer's own voice and tells you so.",
        "Voice and dictation use the speech model or your own provider key on the connected computer. Amble does not offer hosted voice.",
      ],
      recovery:
        "If Call is unavailable, check the computer is connected and its voice setup is ready in Settings > Voice. Update Amble on the computer if the button is not offered; text chat still works.",
    },
    triggers: {
      title: "Wake a Bot from an event",
      text: "Event triggers let GitHub, Linear, Sentry or a webhook wake a Bot when something happens. Each trigger belongs to one Bot and runs on its computer.",
      steps: [
        "Open the Bot's settings and find Event triggers, then choose New event trigger.",
        "Give it a name and instruction, choose when it wakes (look only, or act with approvals) and choose the source: webhook, GitHub, Linear or Sentry.",
        "For GitHub, Linear or Sentry add the signing secret and choose events and optional filters. Choose who can start it; events from anyone else are ignored.",
        "Choose how long it stays on and save. Webhook details show once when created; keep them private, and pause or delete the trigger here when done.",
      ],
      recovery:
        "If events do nothing, check the trigger is on and not expired, the secret matches at the sender and the chosen people include the sender. Triggers need the computer online and signed in to the account.",
    },
    preview: {
      title: "Start and use an app preview",
      text: "A preview runs the project's configured app on its computer and lets an authorized device interact with it. Agent and app lifecycles are independent.",
      steps: [
        "Open the intended project or workspace, choose its App or preview action, and use Start preview when offered.",
        "Follow missing setup guidance to review the app's start commands and target. Starting a process does not guarantee that the app has become ready.",
        "Use the app when the preview reports it is available. On desktop, preview startup can place the app and its startup terminals beside the conversation.",
        "Stop the app with its preview controls or stop the agent with its conversation controls, according to which work you intend to end.",
      ],
      recovery:
        "For a failed start, inspect the startup terminal and the error's retry or setup guidance. App-only viewers should ask the owner to start or repair the shared app.",
    },
    "preview-controls": {
      title: "Navigate app and preview controls",
      text: "Preview presentation, app navigation and process controls have separate effects. Keep the return path to your workspace visible when changing presentation.",
      steps: [
        "Use the App and Agent controls to move between the app and its conversation. Select apps on mobile from Projects or the launcher.",
        "Open preview management through its wrench icon for the current app's available actions. Use the existing start, stop or target controls only when you intend those effects.",
        "If browser Back and Forward controls are available, enable them through preview options. Showing navigation controls does not require restarting the app.",
        "On native app previews, use the available Workspace tools, screenshot and activity controls. App-only access retains its restricted controls.",
      ],
      recovery:
        "If input or content stops updating, check preview connection and access status before reloading. Avoid discarding unsaved input in the app while investigating.",
    },
    sharing: {
      title: "Share an app invitation",
      text: "Share app creates App-only access to the resolved app. It is different from publishing a release or sharing the Amble website.",
      steps: [
        "Choose Share app in the project. Check the computer, app and App-only scope before creating an invitation.",
        "Create the invitation explicitly, then send its link or QR code. The recipient has five minutes to redeem it; that window is not the lifetime of granted access.",
        "Keep the host and app available for the recipient. Review shared devices and remove access through the existing sharing controls when needed.",
      ],
      recovery:
        "For an unavailable Share app action, check preview readiness, computer connection and sharing permission. For an expired invitation, create a new one explicitly.",
    },
    "shared-content": {
      title: "Share content with someone",
      text: "Share lends this chat, a live app, a published build or a finished Video Editor video to other people. A chat link is view only or can send messages; video is watch only; app and build access is App-only.",
      steps: [
        "Press Share in the workspace header (or open the ⋯ menu on a compact screen and choose Share). Review who has access and what is available to share.",
        "Choose the app, build or video, then create an invitation or QR code for the person or device. Links are single use and expire in five minutes.",
        "Watch the paired devices list and revoke a device to remove its access. Remove or end sharing when you no longer want it.",
      ],
      recovery:
        "If Share is unavailable, the computer may be offline, not support the feature or lack a plan for shared links. Update Amble on the computer or check its connection and permissions.",
    },
    "shared-chats": {
      title: "Share or join a chat",
      text: "Sharing a chat creates a link others can open in Amble to read the chat and, if allowed, send messages to its agent. Links live in the sidebar under Shared while active.",
      steps: [
        "Open the chat's menu and choose Share this chat. Read the warning, choose access (View only or Can send) and how long the link lasts, then create it.",
        "Send the link privately. Recipients open it under Add computer > Join a shared chat in Amble, or in a browser; up to eight people can join at once.",
        "Track joined people in the share panel and choose Stop sharing when done. Closing or archiving the chat also ends sharing.",
      ],
      recovery:
        "Sharing a chat needs a paid plan on that computer and may need local network or remote access turned on. If a guest cannot join, check the link has not expired and the computer is online and allows access.",
    },
    publish: {
      title: "Publish an app or create a local build",
      text: "Publishing prepares a release for a supported destination. A preview link, shared-app invitation and published store or web release are different outcomes.",
      steps: [
        "Open the Explorer sidebar from the workspace header and choose the Publish tab. The same destinations appear for every supported computer.",
        "Check the project, computer, selected source and destination. Use Local for an available local build workflow, or choose the supported store, desktop, web or custom destination you intend.",
        "Complete the destination's missing setup, review the release effect and confirm its explicit publish or build action. A setup assistant can show missing requirements before you publish.",
        "After completion, inspect the resulting artifact or destination. A command finishing or returning a URL does not by itself verify public availability.",
      ],
      recovery:
        "If the result is unknown, inspect the existing release status and recovery before retrying. Preserve confirmations and publishing permission requirements.",
    },
    "remote-desktop": {
      title: "View or control a remote desktop",
      text: "Remote Desktop is separate from an app preview. It uses the computer's existing access and OS permissions; app-only sharing does not authorize the desktop.",
      steps: [
        "Open the selected computer's remote desktop entry if offered, select the intended screen, and follow the access and permission guidance.",
        "The viewer takes control when the computer allows it. Choose View only to watch without sending input. Control, quality, audio and screen selection retain their separate controls.",
        "Use Full screen for a larger view. On a phone, swipe inward from either side edge to restore hidden controls; on a browser use its fullscreen exit or your configured shortcut.",
        "Use Disconnect when finished. Review Keyboard shortcuts for current close/fullscreen bindings instead of assuming a fixed key combination.",
      ],
      recovery:
        "For a denied or blank capture, check host screen-capture/input permission and session status. Whole-desktop control does not expand other project or agent permissions.",
    },
    "remote-allowance": {
      title: "Understand remote viewing plans and limits",
      text: "Viewing apps on your local network has no time limit. Remote app previews and remote desktop away from your local network use Amble's paid relay and need Premium or above.",
      steps: [
        "Free and signed-out computers work on the local network and direct LAN, with no time limit. Amble's hosted relay is paid-only, so Free cannot connect through it.",
        "Away from the local network, remote app previews and desktop need Amble Premium or above, and the computer must be signed in to its account. Check the plan in Account and usage in Settings.",
        "Paid plans share monthly relay and backup-video allowances across the account. Data resets on the first of each month at 00:00 UTC; heavy traffic can reach a separate request limit first.",
      ],
      recovery:
        "If remote viewing is unavailable, connect from the same local network or check the computer's sign-in and plan. An exhausted allowance ends viewing, not pairing, messaging or agent work.",
    },
    files: {
      title: "Browse and edit project files",
      text: "Files and Explorer show content within the selected project's authorized scope. Check the workspace and worktree before editing.",
      steps: [
        "Open Files or Explorer through the workspace's tools or tab controls. Select a supported file to view it or use its available editor.",
        "Save through the editor's existing action. Keep unsaved drafts when switching supporting views or changing the layout.",
        "If a file changed outside your editor, compare the versions and choose Reload or Overwrite deliberately. Overwrite can replace the external change.",
      ],
      recovery:
        "For an unavailable file, check connection, authorization and the selected source. A feature folder or a visible filename is not permission to access paths outside the approved project.",
    },
    changes: {
      title: "Review changes and conflicts",
      text: "Changes shows the selected workspace's working or staged changes. It also tracks review progress and suggested replacements without changing files.",
      steps: [
        "Open Changes from Explorer or the GitHub panel and select the relevant file and working or staged side.",
        "Read the diff before staging, discarding or applying a resolution. Use Mark reviewed to track progress; a review mark clears when the file changes.",
        "To suggest a change, turn a line comment into a replacement with replacement code and a note, then save the suggestion. It does not change files, and a suggestion becomes outdated when the code moves on.",
        "For a conflict, inspect the available versions in the conflict editor and save the resolution. Keep the existing overwrite and destructive confirmations.",
      ],
      recovery:
        "If a diff is stale, refresh the selected repository view and check its source. A refresh is not necessarily a fetch from the Git remote.",
    },
    github: {
      title: "Use GitHub, branches and worktrees",
      text: "The GitHub surface leads with edited files in the current worktree. It uses the existing repository, staging and host permission owners.",
      steps: [
        "Open GitHub and check the current computer, project, worktree and branch. Use Changes for working/staged files, then stage the files you intend to include.",
        "Review the staged set and commit message before using the manual commit action. That workflow commits the staged index; other generated commit actions can have a different scope.",
        "Use the worktree picker for registered workspaces in this project, and Current branch for guarded branch switching. Follow any stash or restore prompt before switching with changes.",
        "Use History, Worktrees and PR/MR for their respective views. Open Git tools for advanced branch, stash, remote and other supported operations.",
      ],
      recovery:
        "On an older host without the native Git tools capability, follow update guidance or Open Changes in Explorer. Do not delete a worktree or branch merely to fix a display problem.",
    },
    terminal: {
      title: "Open a terminal or CLI profile",
      text: "A terminal runs on the selected computer in its approved workspace context. Closing its view and ending its process are separate decisions.",
      steps: [
        "Open Terminal from the New screen or the workspace's tools/tab menu. Choose the default terminal or a configured profile, then use the explicit launch action.",
        "Manage profiles in the selected computer's Settings > Terminals. Review the profile and target before running commands.",
        "Check both terminal connection state and process state. Reconnecting a terminal view does not prove that a command succeeded.",
        "Use the existing stop or close controls when finished and follow the active-process confirmation.",
      ],
      recovery:
        "For startup errors, inspect the terminal's actual error and profile configuration. Terminal appearance is an optional extension; the terminal and profiles remain built in.",
    },
    activity: {
      title: "Find work that needs attention",
      text: "Activity groups real work by attention and progress, such as Needs your input, Ready to review and Working. App processes and agent attention are different signals.",
      steps: [
        "Open Activity and check the computer/project scope and filters.",
        "Select the corresponding conversation to read or respond. Merely opening Activity does not acknowledge every item.",
        "Review the result or answer the actual approval/input request in that conversation. A running status does not guarantee a healthy app or passing verification.",
      ],
      recovery:
        "If a status seems stale, check the host connection and the conversation's latest data. Preserve running work while diagnosing a missing update.",
    },
    schedules: {
      title: "Create or manage a schedule",
      text: "Schedules run configured tasks for a project on a computer. They depend on the existing host, provider and permission requirements.",
      steps: [
        "Open Schedules and create or edit an entry. Select Host before Project when a computer selection is needed, then describe the task.",
        "Review repeat, time and time zone. For custom cron, keep the exact expression and stored time zone; daylight-saving transitions can affect local execution times.",
        "Choose the available agent, model and advanced options, then save explicitly. Use the existing Run, Pause, Edit or Delete action for a saved schedule.",
      ],
      recovery:
        "For a missed or failed run, inspect that schedule's status, computer connectivity and provider readiness. Do not invent a replacement cadence while troubleshooting.",
    },
    notifications: {
      title: "Set up notifications on this device",
      text: "Notification preferences describe how this device should alert you. OS permission and computer delivery availability still determine whether an external alert can arrive.",
      steps: [
        "Open Settings > Notifications on the receiving device and choose a supported notification mode.",
        "Review OS permission or delivery limitations separately from your selected preference. Activity can remain visible inside Amble even when external alerts are unavailable.",
        "Use the available sound and test controls to check this device's supported path. Recheck the selected computer's connection if delivery depends on it.",
      ],
      recovery:
        "A selected mode or successful local test does not prove that an offline computer can deliver a later alert. Follow the reported permission and connection guidance.",
    },
    "settings-search": {
      title: "Find a setting and check its scope",
      text: "Settings separates this device, your account, a selected computer and project configuration. Similar-looking names can affect different scopes.",
      steps: [
        "Open Settings and search for the feature or control you need. Select the result to reveal its actual destination, including a collapsed advanced group when applicable.",
        "Check the device or computer name before editing. A device-local alias and a computer-wide name are different settings.",
        "Use the existing Save, Apply or immediate-save behavior shown by that owner. Invalid input must be corrected before submission; keep drafts when opening disclosures.",
      ],
      recovery:
        "For a missing setting, check platform support, connection, access and Interface disclosure. Account service availability does not determine whether local preferences can be used.",
    },
    tools: {
      title: "Choose Tools & prompts or Amble Tools",
      text: "Tools & prompts in a computer's Settings holds saved MCP tools, Amble Tools, instructions and usage limits. App connections live on the computer's Connections page.",
      steps: [
        "Open Settings > selected computer > Tools & prompts. Add or edit saved tools, paste a config, or use Test a saved tool connection.",
        "Below saved tools, Amble Tools holds cross-computer access, browser tools, computer use, metadata, instructions and skills. Open Connections for app connections (Premium) and read-only GitHub or Linear setup.",
        "Use Ask about your screen here on the desktop app: turn it on, pick a shortcut and list apps it should never read. You review what will be sent before it is sent.",
      ],
      recovery:
        "A saved tool or discovered app does not prove access or sign-in. Offline, denied and unsupported computers show different recovery; follow the status shown by the actual control.",
    },
    connections: {
      title: "Connect apps in Connections",
      text: "Settings > selected computer > Connections connects apps such as Google, Microsoft, Slack, GitHub, Linear, Notion and Figma so agents can read from them. Connections needs Amble Premium or above.",
      steps: [
        "Open Settings > selected computer > Connections. Below Premium the catalog is hidden; apps already connected stay listed so you can disconnect them.",
        "Choose an app and finish its sign-in or key form. Google apps are not one-click: set up your own Google Cloud OAuth client (client ID and secret) or use a key where offered.",
        "Under Password managers, unlock 1Password or Bitwarden to let agents ask before using saved logins. Every app action asks first, and change actions stay off until you allow them.",
      ],
      recovery:
        "This page is for app accounts; AI & Agents > Connections is for model providers. If an app is unavailable, check the computer's connection and plan, or update Amble on that computer. Read-only GitHub and Linear tool setup also appears here.",
    },
    plugins: {
      title: "Manage plugins and extensions",
      text: "Plugins and extensions add tools or screens. The selected computer's Settings > Plugins has Installed and Browse tabs; a listing does not mean code is installed.",
      steps: [
        "Open Settings > selected computer > Plugins. Use Installed to see what is installed on that computer and Browse to add more.",
        "On the Installed tab, turn an installed plugin off and on again with its switch. Removing a plugin keeps saved preferences where that feature says so.",
        "On a phone or a build with native restrictions, catalog entries may be downloads only or unavailable. Follow the platform's trust and compatibility guidance.",
      ],
      recovery:
        "If a plugin is missing, check the selected computer and its connection or update Amble there. A catalog card or preview is not an installation.",
    },
    "terminal-appearance": {
      title: "Customize terminal appearance",
      text: "Terminal Appearance is an optional extension for fonts, colors, preview and reviewed Ghostty import. Terminal workspaces, profiles and process control stay built in.",
      steps: [
        "If the supported extension is installed, open Settings > selected computer > Plugins > Terminal Appearance, or its Command Center action.",
        "Edit fonts and colors, inspect the preview and save through the extension's controls. For Ghostty import, choose a file and review the proposed values before applying.",
        "Use Reset deliberately when you want to clear the appearance overrides. Removing the extension preserves saved device-local overrides.",
      ],
      recovery:
        "If the extension is absent or unsupported, ordinary terminals still work. Use the plugin trust, compatibility and platform guidance for installation problems.",
    },
    website: {
      title: "Share Amble or rate the app",
      text: "Share Amble shares the public Amble website. It does not share your project, files or an app invitation.",
      steps: [
        "Open Settings > Support > About and choose Share Amble.",
        "Choose Share link to open the device's sharing service, or Copy link for the prepared message and website link. Opening the menu performs neither action.",
        "On supported Android or iOS devices, use Rate Amble to open the indicated store. Rating remains optional.",
      ],
      recovery:
        "If sharing is unavailable, choose Copy link. Opening a share sheet does not confirm delivery; use Share app in the project to invite someone to an app instead.",
    },
    sync: {
      title: "Sync your sidebar lists",
      text: "Pins and list order can follow you between your own computers and devices. Settings > This device > General has Sync chat and workspace lists, on by default.",
      steps: [
        "Open Settings > This device > General and find Sync chat and workspace lists. It is on by default and can be turned off for this device.",
        "Pinned chats, projects and list order sync only between your own computers and devices signed in to your account. They are not shared with other people.",
        "Turning sync off keeps the current lists on this device and does not affect your other devices. A local save warning means changes stay here until storage is available.",
      ],
      recovery:
        "If sync says unavailable, check that your computer is connected and updated and that this device is signed in. Lists keep working on this device; reconnect and try again later.",
    },
    unavailable: {
      title: "Why is preview or Share app unavailable?",
      text: "Preview and sharing depend on computer connection, app readiness, supported capability and the appropriate access. Each requirement has its own recovery.",
      steps: [
        "Check the selected computer is connected and that you are opening the intended app or project.",
        "For owners or developers, open preview setup and inspect startup errors or missing app commands. For App-only access, ask the app owner to start it.",
        "For Share app, check sharing permission and the resolved app. Creating a new invitation does not repair a failed app start.",
      ],
      recovery:
        "Use the specific error's setup or retry action. For denied or revoked access, contact the owner; for an offline computer, reconnect it first.",
    },
    "provider-recovery": {
      title: "Fix an unavailable agent or model",
      text: "Agent software, account authentication, model availability and host connectivity can fail independently. Use the reported failure to choose the next step.",
      steps: [
        "Keep the failed conversation and read its error. Confirm the intended computer is connected.",
        "In that computer's AI & Agents settings, check agent software readiness and the selected provider connection. Complete the offered sign-in or key recovery explicitly.",
        "Check model access and usage limits. Choose another already available model only if that matches your intent, then retry the request explicitly.",
      ],
      recovery:
        "If a provider reports an outage or quota limit, repeated identical retries may not help. Record the redacted error and time for support; never disclose keys or sign-in tokens.",
    },
    diagnostics: {
      title: "Collect diagnostics safely",
      text: "Diagnostics describes the current app and connection state for troubleshooting. Opening Help does not run diagnostics automatically.",
      steps: [
        "Choose Diagnostics below or from the ? menu. Settings also retains its diagnostics controls.",
        "Read the report and its app/computer version and connection context. Use the explicit Copy diagnostic control if you intend to share it.",
        "Review copied text and screenshots before posting. Remove private project content, credentials and invitation details from your report.",
      ],
      recovery:
        "A diagnostic report is evidence, not an automatic repair. Follow its actual guidance or attach the reviewed report to a clear issue description.",
    },
    "issue-report": {
      title: "Report a problem or request help",
      text: "The ? menu's GitHub issue action opens Amble's issue-reporting destination. Public issues are suitable for reproducible product problems, not secrets or private project files.",
      steps: [
        "First look for the relevant guide and the error's own recovery. Keep the current work and record what you expected and what actually happened.",
        "Collect the Amble app version, affected computer version, device/platform and a short sequence that reproduces the problem. Include a diagnostic code when one is shown.",
        "Choose the GitHub issue action below or in the ? menu. Review the destination's existing reports, then use the appropriate issue form.",
        "Share only reviewed diagnostics and screenshots. Mention whether the problem concerns local work, a remote computer, a shared app or a published release.",
      ],
      recovery:
        "GitHub may ask you to sign in. Reporting a problem does not grant support access to your computer or project, and this Help center does not start an AI support conversation.",
    },
    updates: {
      title: "Check versions, updates and release notes",
      text: "The app on your device and the host on a connected computer can have different versions. A newer feature may require a newer host without changing existing saved connections.",
      steps: [
        "Use ? > What's new to read release notes. Check this app's version in Settings > Support > About.",
        "Use the ? menu's connected-computer version hints or that computer's settings to identify its host version. Offline status is different from an unknown installed version.",
        "Follow the existing update notification or update controls for the affected platform. Save work and follow any restart or installer guidance before applying an update.",
      ],
      recovery:
        "For a capability marked unavailable on an older host, use the supported fallback or update that host. Do not delete pairings or saved connections as an update step unless an explicit migration requires it.",
    },
  },
} as const;

const translatedChrome = {
  ar: {
    browseTopics: "تصفّح المواضيع",
    allTopics: "كل المواضيع",
    expandAll: "توسيع الإجابات",
    collapseAll: "طي الإجابات",
    articleCount: "المقالات: {{count}}",
    results: "النتائج: {{count}}",
    noResultsHint: "جرّب اسم ميزة أو إجراء، مثل الاتصال أو المعاينة أو النموذج أو النشر.",
    recovery: "إذا احتجت إلى مساعدة",
    englishDetails: "الأدلة التفصيلية متاحة حاليًا بالإنجليزية. تبقى الإجابات المترجمة الحالية متاحة.",
    categories: {
      bot: "Bots وSpaces",
      start: "بدء الاستخدام",
      connections: "أجهزة الكمبيوتر والوصول",
      projects: "المشاريع ومساحات العمل",
      agents: "الذكاء الاصطناعي والوكلاء",
      apps: "المعاينة والمشاركة والنشر",
      files: "الملفات وGit والطرفيات",
      activity: "النشاط والجداول",
      settings: "الإعدادات والإضافات",
      recovery: "استكشاف الأخطاء والدعم",
    },
  },
  es: {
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
  },
  fr: {
    browseTopics: "Parcourir les thèmes",
    allTopics: "Tous les thèmes",
    expandAll: "Développer les réponses",
    collapseAll: "Réduire les réponses",
    articleCount: "Articles : {{count}}",
    results: "Résultats : {{count}}",
    noResultsHint: "Essayez une fonction ou une action : connexion, aperçu, modèle ou publication.",
    recovery: "Si vous avez besoin d’aide",
    englishDetails:
      "Les guides détaillés sont actuellement en anglais. Les réponses déjà traduites restent disponibles.",
    categories: {
      bot: "Bots et Spaces",
      start: "Premiers pas",
      connections: "Ordinateurs et accès",
      projects: "Projets et espaces de travail",
      agents: "IA et agents",
      apps: "Aperçus, partage et publication",
      files: "Fichiers, Git et terminaux",
      activity: "Activité et planifications",
      settings: "Paramètres et modules",
      recovery: "Dépannage et assistance",
    },
  },
  ja: {
    browseTopics: "トピックを探す",
    allTopics: "すべてのトピック",
    expandAll: "回答を展開",
    collapseAll: "回答を折りたたむ",
    articleCount: "記事数：{{count}}",
    results: "検索結果：{{count}}",
    noResultsHint: "接続、プレビュー、モデル、公開など、機能や操作を検索してください。",
    recovery: "サポートが必要な場合",
    englishDetails:
      "詳細ガイドは現在英語で提供されています。既存の翻訳済み回答も引き続き利用できます。",
    categories: {
      bot: "BotsとSpaces",
      start: "はじめに",
      connections: "コンピュータとアクセス",
      projects: "プロジェクトとワークスペース",
      agents: "AIとエージェント",
      apps: "プレビュー、共有、公開",
      files: "ファイル、Git、ターミナル",
      activity: "アクティビティとスケジュール",
      settings: "設定とアドオン",
      recovery: "トラブルシューティングとサポート",
    },
  },
  ko: {
    browseTopics: "주제 찾아보기",
    allTopics: "모든 주제",
    expandAll: "답변 펼치기",
    collapseAll: "답변 접기",
    articleCount: "문서 수: {{count}}",
    results: "결과 수: {{count}}",
    noResultsHint: "연결, 미리 보기, 모델, 게시와 같은 기능이나 작업을 검색하세요.",
    recovery: "도움이 필요한 경우",
    englishDetails:
      "상세 가이드는 현재 영어로 제공됩니다. 기존에 번역된 답변도 계속 사용할 수 있습니다.",
    categories: {
      bot: "Bots 및 Spaces",
      start: "시작하기",
      connections: "컴퓨터 및 접근",
      projects: "프로젝트 및 작업 공간",
      agents: "AI 및 에이전트",
      apps: "미리 보기, 공유 및 게시",
      files: "파일, Git 및 터미널",
      activity: "활동 및 일정",
      settings: "설정 및 추가 기능",
      recovery: "문제 해결 및 지원",
    },
  },
  "pt-BR": {
    browseTopics: "Explorar tópicos",
    allTopics: "Todos os tópicos",
    expandAll: "Expandir respostas",
    collapseAll: "Recolher respostas",
    articleCount: "Artigos: {{count}}",
    results: "Resultados: {{count}}",
    noResultsHint: "Tente um recurso ou ação, como conectar, prévia, modelo ou publicar.",
    recovery: "Se precisar de ajuda",
    englishDetails:
      "Os guias detalhados estão em inglês no momento. As respostas já traduzidas continuam disponíveis.",
    categories: {
      bot: "Bots e Spaces",
      start: "Primeiros passos",
      connections: "Computadores e acesso",
      projects: "Projetos e espaços de trabalho",
      agents: "IA e agentes",
      apps: "Prévias, compartilhamento e publicação",
      files: "Arquivos, Git e terminais",
      activity: "Atividade e agendamentos",
      settings: "Configurações e complementos",
      recovery: "Solução de problemas e suporte",
    },
  },
  ru: {
    browseTopics: "Обзор тем",
    allTopics: "Все темы",
    expandAll: "Развернуть ответы",
    collapseAll: "Свернуть ответы",
    articleCount: "Статьи: {{count}}",
    results: "Результаты: {{count}}",
    noResultsHint:
      "Попробуйте название функции или действия: подключение, предпросмотр, модель или публикация.",
    recovery: "Если нужна помощь",
    englishDetails:
      "Подробные руководства пока доступны на английском. Существующие переведённые ответы сохранены.",
    categories: {
      bot: "Bots и Spaces",
      start: "Начало работы",
      connections: "Компьютеры и доступ",
      projects: "Проекты и рабочие пространства",
      agents: "ИИ и агенты",
      apps: "Предпросмотр, доступ и публикация",
      files: "Файлы, Git и терминалы",
      activity: "Активность и расписания",
      settings: "Настройки и дополнения",
      recovery: "Устранение неполадок и поддержка",
    },
  },
  uk: {
    browseTopics: "Переглянути теми",
    allTopics: "Усі теми",
    expandAll: "Розгорнути відповіді",
    collapseAll: "Згорнути відповіді",
    articleCount: "Статті: {{count}}",
    results: "Результати: {{count}}",
    noResultsHint:
      "Спробуйте назву функції чи дії: підключення, попередній перегляд, модель або публікація.",
    recovery: "Якщо потрібна допомога",
    englishDetails:
      "Докладні посібники наразі доступні англійською. Наявні перекладені відповіді залишаються доступними.",
    categories: {
      bot: "Bots і Spaces",
      start: "Початок роботи",
      connections: "Комп’ютери й доступ",
      projects: "Проєкти й робочі простори",
      agents: "ШІ й агенти",
      apps: "Перегляд, поширення й публікація",
      files: "Файли, Git і термінали",
      activity: "Активність і розклади",
      settings: "Налаштування й доповнення",
      recovery: "Усунення несправностей і підтримка",
    },
  },
  "zh-CN": {
    browseTopics: "浏览主题",
    allTopics: "所有主题",
    expandAll: "展开回答",
    collapseAll: "收起回答",
    articleCount: "文章数：{{count}}",
    results: "结果数：{{count}}",
    noResultsHint: "尝试搜索功能或操作，例如连接、预览、模型或发布。",
    recovery: "如果需要帮助",
    englishDetails: "详细指南目前以英语提供。现有的翻译回答仍然可用。",
    categories: {
      bot: "Bots与Spaces",
      start: "开始使用",
      connections: "计算机与访问权限",
      projects: "项目与工作区",
      agents: "AI与代理",
      apps: "预览、共享与发布",
      files: "文件、Git与终端",
      activity: "活动与计划",
      settings: "设置与附加功能",
      recovery: "故障排除与支持",
    },
  },
} as const;

/** Keep detailed English guidance explicit while preserving localized navigation. */
export function helpCenterForLocale(locale: keyof typeof translatedChrome) {
  return { ...helpCenterEnglish, ...translatedChrome[locale] };
}
