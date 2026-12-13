/** Bundled product guidance. Reading it never needs a host or an inference service. */
export const helpCenterEnglish = {
  browseTopics: "Browse topics",
  allTopics: "All topics",
  expandAll: "Expand answers",
  collapseAll: "Collapse answers",
  articleCount: "Articles: {{count}}",
  results: "Results: {{count}}",
  noResultsHint:
    "Try a feature or action, such as connect, preview, model or publish.",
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
    bot: {
      title: "Start a Bot specialist conversation",
      text: "Bots are Amble's always-on agents: give a task to an agent and it splits up the work and handles it automatically in the background. The Bots page is also Amble's specialist and document view. A specialist keeps its identity, instructions and authorized references separate from the task you type.",
      steps: [
        "Open Bots from the main navigation, then choose a specialist in BOTS. Its landing composer uses the selected computer and the available model/profile choices.",
        "Use the specialist row's plus or inline New chat to start that specialist's next conversation draft. The plus beside the BOTS heading creates a new specialist and opens its settings instead.",
        "Give a new or unnamed specialist a name in its settings before starting a chat. Review its instructions, model and reference choices without discarding the current draft.",
        "Type the request and Send explicitly. Suggested prompts and prepared page requests are drafts until you send them. Recent chats returns to existing conversations.",
      ],
      recovery:
        "If the selected model, computer or grant is unavailable, follow its setup or access guidance. Switching specialists preserves drafts and does not stop work already running on the host.",
    },
    "bot-settings": {
      title: "Configure a specialist and its tools",
      text: "Specialist settings define guidance and preferred destinations. Device preferences are not host permissions, and choosing a model does not run it.",
      steps: [
        "Open the specialist's settings to edit its name, instructions, authorized Spaces and default destination. Check the selected specialist before saving.",
        "Choose an available direct model/profile for that specialist. Review the first-prompt grant request when creating its canonical conversation.",
        "In Bots' Tools controls, inspect registered tools and their separate Enabled and Ask first decisions. Manage registered tools opens the selected computer's existing Tools settings.",
      ],
      recovery:
        "Managed tool support depends on the provider and current host session. A saved switch or discovered tool does not prove enforcement or establish an event subscription. Ordinary provider shell, network and desktop permissions retain their own controls.",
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
    tools: {
      title: "Choose Tools or Workspace Tools",
      text: "Tools & prompts holds computer-scoped MCP tools, Amble Tools and agent instructions. Native Workspace Tools are a separate workspace screen.",
      steps: [
        "Open Settings > selected computer > Tools & prompts. Add or edit saved tools, paste a config, or test a saved tool connection.",
        "Below the saved tools, Amble Tools holds cross-computer access, agent instructions, browser tools, computer use, metadata prompts and skills. For GitHub or Linear read-only setup and saved tool UIs, open the computer's Connections page and review configuration, provider support and trust before saving.",
        "Use Workspace Tools for native Tasks, Board, Environments and Cleanup where the host supports them. Select a permitted workspace explicitly; this selection does not change your active workspace.",
        "Workspace Tools Add opens its existing connection, status or recipe form; it does not save, run a command or grant access.",
      ],
      recovery:
        "Agent MCP configuration does not establish a native Jira/Linear connection. Offline, denied and unsupported hosts have different recovery; use the status shown by the actual feature.",
    },
    tasks: {
      title: "Use Jira or Linear Tasks",
      text: "Native Tasks uses the selected computer's saved Jira or Linear connections. It is separate from an agent's read-only MCP setup, and provider project/team selection remains inside Tasks.",
      steps: [
        "Open Workspace Tools > Tasks where offered. Use Add to open the existing native connection form, then complete its explicit configuration and save flow.",
        "When the online host and your management/write access qualify and a native Jira or Linear source is configured, open Tasks from the workspace + menu or New tab panel in either Interface mode.",
        "Choose the source and provider project/team in Tasks. Read the issue list and details, then review any create, edit, transition or issue-linked workspace action before submitting.",
        "For a pending or uncertain provider operation, inspect the retained operation journal and recovery. Do not create duplicate issues or connections to replace an unknown outcome.",
      ],
      recovery:
        "Sources are currently computer-scoped; Amble does not infer a project-to-tracker connection from the current workspace. If Tasks is absent, check native source metadata, host capability, connection and permissions.",
    },
    board: {
      title: "Plan work with the workspace Board",
      text: "Board tracks manual project planning state. A card's status or progress note does not prove that an agent, script, test or linked task has completed.",
      steps: [
        "Open Workspace Tools > Workspace board for the intended workspace/project. Use Add to focus the existing Add status form when you want a new column.",
        "Use a card's status, Move up/Move down, progress note and Open controls. Unassigned keeps its stored progress note when a card has no status column.",
        "Use the explicit Rename, Move left/right or Delete column actions. Deleting a non-empty status requires selecting a replacement status.",
        "If supported, enable Link task updates, then Check linked tasks. Choose a transition and confirm its review before Update linked task; changing a board column alone does not perform that provider transition.",
      ],
      recovery:
        "On a revision conflict, keep your local note and review the refreshed host snapshot before saving again. A failed linked-task update leaves the board status unchanged.",
    },
    environments: {
      title: "Review and run a workspace environment recipe",
      text: "Environments manages an explicit workspace recipe and its runtime. It requires the current host capability and management/write authority; merely opening the panel provisions nothing.",
      steps: [
        "Open Workspace Tools > Development environment for the intended computer, project and workspace. Add reveals the existing recipe editor.",
        "Edit and validate the actual JSON recipe, save through its owner and request a command review. Editing invalidates the old review; invalid JSON cannot submit an earlier valid recipe.",
        "Read the exact reviewed command and use Run reviewed command only when you intend its effect. Review itself runs nothing.",
        "Use the explicit Connect or Open environment workspace actions after a confirmed runtime result. Saved Amble connections and SSH authentication/host-key review retain their existing owners.",
      ],
      recovery:
        "For a lost response, Refresh and inspect the runtime. Retry reviewed command delivery reuses the original review/operation identity when offered; Destroy retains its destructive confirmation. Do not launch a replacement Create automatically.",
    },
    cleanup: {
      title: "Review workspace cleanup",
      text: "Workspace cleanup scans and reviews candidates through its existing host owner. A candidate listing is not permission to archive or remove active work.",
      steps: [
        "Open Workspace Tools > Workspace cleanup for the intended project. Check the current computer, project and protection reasons.",
        "Run the offered scan, inspect the candidate details and select only the work you intend to clean up.",
        "Review the exact proposed effects and complete the existing archive confirmation. Keep active work, drafts and protected resources with their existing owners.",
      ],
      recovery:
        "If scope, access or candidate state changes, refresh and review again. Cleanup has an Open action rather than an Add form, and is not an automatic merge or branch-deletion workflow.",
    },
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
      text: "Projects is the place to find projects and shared apps. Activity helps you return to work that needs attention. Settings distinguishes this device from a selected computer.",
      steps: [
        "Use Projects search and its computer or project filters to find work. If a saved item is missing, check the filters and archived-work view before creating another project.",
        "Open a workspace's conversation, app or supporting tab. In Simplified, open Developer Tools for advanced workspace controls; Full keeps more controls visible.",
        "On a phone, use the main menu to return to Projects and the workspace's Files or tools actions for supporting views. The app preview has its own return to Agent.",
        "Use the ? menu for Help, release notes, diagnostics and issue reporting. Keyboard shortcuts appear on devices that support them.",
      ],
      recovery:
        "Switching a view does not mean stopping its work. Use the app, agent or terminal's own stop action when you intend to end it.",
    },
    interface: {
      title: "Choose Simplified or Full",
      text: "Settings > Appearance > Interface changes how much workspace detail is shown on this device. It does not grant development access or change the connected computer's permissions.",
      steps: [
        "Choose Simplified to move from Projects through conversation, preview and sharing, with developer tools available through a disclosure.",
        "Choose Full for the denser workspace and its visible supporting tools. Both presentations use the same host-supported publishing destinations.",
        "Use Appearance and Layout to adjust the interface, content width and pane preferences. Saved choices belong to their existing settings controls.",
      ],
      recovery:
        "A missing action may require a connected computer, an applicable capability or permission. Changing Interface cannot supply those requirements.",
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
      title: "Open or leave the optional walkthrough",
      text: "The walkthrough is an optional introduction and setup guide. It is available from Help and from Settings > Support > About > Open guide.",
      steps: [
        "Choose Optional walkthrough below when you want guidance. The first Projects session may also offer Need a walkthrough?. Showing that offer does not open the guide.",
        "Read the lessons at your own pace. Connection, permissions, computer naming and agent setup use their existing controls when applicable.",
        "Choose Skip to video to reach the final lesson if offered. Video playback is explicit, and written instructions remain available.",
        "Choose Close guide to leave, or Open Amble at the end to return through normal Projects or selected-work startup.",
      ],
      recovery:
        "If the guide cannot load, use its Retry or Close guide action. Closing does not undo setup choices you explicitly saved.",
    },
    connect: {
      title: "Connect a computer",
      text: "Connect the computer that owns the project or app you want to use. A saved computer entry is separate from a currently working connection.",
      steps: [
        "In Projects, choose Connect or Add a computer. Pick one of the connection methods available on this device.",
        "Follow that method's pairing, address or invitation flow. Confirm the intended computer before accepting a pairing or access request.",
        "After connecting, choose an allowed project or shared app. Pairing alone does not grant project editing, terminals or whole-desktop control.",
      ],
      recovery:
        "If the computer is offline, open Amble there and check its connection settings and network. Keep the saved connection while investigating; a temporary disconnect does not require deleting it.",
    },
    "connection-methods": {
      title: "Choose a connection method",
      text: "The Connect flow offers the methods supported by your device and the selected computer. Availability can differ between desktop, phone and browser.",
      steps: [
        "For a nearby computer, use the offered local-network discovery or direct address flow. Keep both devices on a network that allows them to reach one another.",
        "For an invitation, open the supplied link or scan its QR code and complete the displayed confirmation. Invitations grant only the access described by their owner.",
        "For an account computer, sign into the intended account and select the computers to pair. A pairing failure stays available for retry.",
        "Use an advanced socket, pipe or SSH option only when the current device offers it and you have the correct destination. These are connection methods, not permission grants.",
      ],
      recovery:
        "An unsupported discovery method is different from a search that found no computers. Follow the displayed limitation and choose another supported method.",
    },
    reconnect: {
      title: "Reconnect an offline computer",
      text: "An offline computer cannot supply fresh project data, app video or agent replies. Saved entries may still show their last known information.",
      steps: [
        "Check the computer name and connection status in Projects or the selected computer's Settings > Connections.",
        "Make sure Amble is running on the computer, it is awake, and both ends have network access. Reconnect using the saved connection's available action.",
        "If a network, address or relay path changed, review the saved connection details. Use the error's retry or connection guidance before creating another pairing.",
        "When reconnected, refresh the affected view and confirm its status. A recovered connection does not by itself prove that a stopped preview or failed task restarted.",
      ],
      recovery:
        "If access was revoked, reconnecting cannot restore it. Ask the computer or app owner for the appropriate new access.",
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
    chat: {
      title: "Ask an agent for a change",
      text: "The selected computer runs the coding agent and supplies the available providers and models. A prompt may share selected project content with that provider.",
      steps: [
        "Open the intended project's conversation. Describe the result you want, the relevant context and any constraints.",
        "Choose an available agent, model and task mode. Configure missing providers in the selected computer's Settings > AI & Agents.",
        "Review attachments and project context, then send explicitly. Respond to any permission or approval request through its displayed controls.",
        "Read the final response, inspect the changed files and try the affected app behavior. A completed agent turn is not a passing test or a published release.",
      ],
      recovery:
        "For a failed request, keep the conversation and diagnostic details. Check provider readiness, model availability, connection and quota before retrying.",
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
        "In Full, use Routing for Providers & keys, Models & routes, Activity and Settings. Preserve explicit selections when enabling additional models.",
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
      title: "Follow subagent work",
      text: "Subagents shows children created by the current chat, including cross-computer children. It is not a directory of every agent on every computer.",
      steps: [
        "Open Subagents in the current conversation and select a child to read its work. Offline computers are omitted from this list.",
        "Use the parent conversation to send follow-up work through the existing assignment owner instead of creating an unrelated duplicate assignment.",
        "Choose Close for a child's open conversation pane when you only want to change the layout. Choose Archive for a managed child when you intend to archive it, and follow the running-work confirmation.",
      ],
      recovery:
        "For an offline computer, use its saved connection and recovery controls. Closing a child conversation pane does not cancel the child's ongoing work.",
    },
    usage: {
      title: "Understand usage and quotas",
      text: "Usage reports depend on the connected provider and account service. Missing reports, balances and remaining request counts describe different things.",
      steps: [
        "Open Usage from the sidebar or the selected computer's AI & Agents settings. Check which account, provider and reporting period the displayed value describes.",
        "Compare a plan or allowance shown in Settings with the usage reported for the same account and period before you change providers or models.",
        "For a quota or authentication error, follow the existing account or provider recovery. A failed request can have a different admission outcome from a completed one.",
      ],
      recovery:
        "For unavailable reports, reconnect or use the provider's supported account controls. Never infer remaining allowance from an old conversation or an unconfigured service.",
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
    publish: {
      title: "Publish an app or create a local build",
      text: "Publishing prepares a release for a supported destination. A preview link, shared-app invitation and published store or web release are different outcomes.",
      steps: [
        "Open the Explorer sidebar from the workspace header and choose the Publish tab. Simplified and Full offer the same destinations supported by the host.",
        "Check the project, computer, selected source and destination. Use Local for an available local build workflow, or choose the supported store, desktop, web or custom destination you intend.",
        "Complete the destination's missing setup, review the release effect and confirm its explicit publish or build action. Saved drafts and destination configuration remain with that workflow.",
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
      title: "Understand remote viewing limits",
      text: "Remote viewing can be subject to account, traffic and time limits. Read the allowance and recovery reported by the connected host and service.",
      steps: [
        "Check whether the session uses local/IPC, direct LAN or a remote path. The current Free policy reserves unlimited time for local/IPC and direct LAN viewing.",
        "Where the updated remote allowance is active, Free includes 30 minutes per account per UTC month for remote app previews. Simultaneous sessions add their time, and the host must sign in. Remote desktop away from the local network needs Premium or above, while local and direct LAN desktop stay unlimited.",
        "Paid tiers remove that Free time cap while retaining their other quotas. Check the actual account plan and service availability in the existing membership controls.",
      ],
      recovery:
        "An exhausted viewing allowance ends viewing, not pairing, messaging or running agent work. An older host or an unactivated service may report different availability; follow its actual status.",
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
      text: "Changes shows the selected workspace's working or staged changes. A conflict requires inspecting the exact versions before resolving it.",
      steps: [
        "Open Changes from Explorer or the GitHub surface and select the relevant file and working/staged side.",
        "Read the diff before staging, discarding or applying a resolution. Use line or hunk actions only when the current host supports and offers them.",
        "For a conflict, inspect the available versions in the conflict editor and save the intended resolution. Keep the existing overwrite and destructive confirmations.",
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
    plugins: {
      title: "Manage plugins and extensions",
      text: "Executable Plugins and catalog-only Extensions are distinct. A listing, preview or illustration does not establish that code has been installed or can run on this platform.",
      steps: [
        "Open the selected computer's Plugins or Extensions settings for the capability you intend to manage.",
        "Review the source, trust, compatibility and platform requirements before using a supported install or enable action.",
        "Open an installed plugin's settings through its existing entry. Use its owner controls to disable or remove it, keeping any retained preferences described by that feature.",
      ],
      recovery:
        "Native store clients can restrict downloaded executable extensions. Follow the actual platform limitation instead of treating a catalog card as an installation path.",
    },
    marketplace: {
      title: "Browse Marketplace apps and templates",
      text: "Marketplace provides catalog metadata, previews and the installation or source actions supported by the current platform. A preview is separate from your own project.",
      steps: [
        "Open Marketplace and use its search and catalog controls to find an app or template. Read its source and platform information.",
        "Use the available preview to inspect the example. Use a supported add, download or source action when you intend to create your own copy.",
        "For project creation, choose the intended computer and destination and complete the existing validation. Then configure and start that project's preview through its normal owner.",
      ],
      recovery:
        "If catalog data or images cannot load, check connectivity and the reported state. A visible offline listing does not prove that its remote preview or download is currently available.",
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
    noResultsHint:
      "جرّب اسم ميزة أو إجراء، مثل الاتصال أو المعاينة أو النموذج أو النشر.",
    recovery: "إذا احتجت إلى مساعدة",
    englishDetails:
      "الأدلة التفصيلية متاحة حاليًا بالإنجليزية. تبقى الإجابات المترجمة الحالية متاحة.",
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
    noResultsHint:
      "Prueba una función o acción, como conectar, vista previa, modelo o publicar.",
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
    noResultsHint:
      "Essayez une fonction ou une action : connexion, aperçu, modèle ou publication.",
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
    noResultsHint:
      "接続、プレビュー、モデル、公開など、機能や操作を検索してください。",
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
    noResultsHint:
      "연결, 미리 보기, 모델, 게시와 같은 기능이나 작업을 검색하세요.",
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
    noResultsHint:
      "Tente um recurso ou ação, como conectar, prévia, modelo ou publicar.",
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
  de: {
    browseTopics: "Themen durchsuchen",
    allTopics: "Alle Themen",
    expandAll: "Erweitern Sie die Antworten",
    collapseAll: "Antworten einklappen",
    articleCount: "Artikel: {{count}}",
    results: "Ergebnisse: {{count}}",
    noResultsHint:
      "Probieren Sie eine Funktion oder Aktion aus, z. B. Verbinden, Vorschau, Modellieren oder Veröffentlichen.",
    recovery: "Wenn Sie Hilfe benötigen",
    englishDetails:
      "Ausführliche Anleitungen sind derzeit auf Englisch verfügbar. Vorhandene übersetzte Antworten bleiben verfügbar.",
    categories: {
      start: "Erste Schritte",
      connections: "Computer und Zugang",
      projects: "Projekte & Arbeitsbereiche",
      agents: "KI und Agenten",
      bot: "Bots & Spaces",
      apps: "Vorschauen, Teilen und Veröffentlichen",
      files: "Dateien, Git und Terminals",
      activity: "Aktivität und Zeitpläne",
      settings: "Einstellungen und Add-ons",
      recovery: "Fehlerbehebung und Support",
    },
  },
  id: {
    browseTopics: "Telusuri topik",
    allTopics: "Semua topik",
    expandAll: "Perluas jawaban",
    collapseAll: "Ciutkan jawaban",
    articleCount: "Artikel: {{count}}",
    results: "Hasil: {{count}}",
    noResultsHint:
      "Coba fitur atau tindakan, seperti menghubungkan, mempratinjau, membuat model, atau mempublikasikan.",
    recovery: "Jika Anda memerlukan bantuan",
    englishDetails:
      "Panduan lengkap saat ini tersedia dalam bahasa Inggris. Jawaban terjemahan yang sudah ada tetap tersedia.",
    categories: {
      start: "Memulai",
      connections: "Komputer & akses",
      projects: "Proyek & ruang kerja",
      agents: "AI & Agen",
      bot: "Bots & Spaces",
      apps: "Pratinjau, berbagi & penerbitan",
      files: "File, Git & terminal",
      activity: "Aktivitas & jadwal",
      settings: "Pengaturan & add-on",
      recovery: "Pemecahan masalah & dukungan",
    },
  },
  it: {
    browseTopics: "Sfoglia gli argomenti",
    allTopics: "Tutti gli argomenti",
    expandAll: "Espandi le risposte",
    collapseAll: "Comprimi le risposte",
    articleCount: "Articoli: {{count}}",
    results: "Risultati: {{count}}",
    noResultsHint:
      "Prova una funzionalità o un'azione, ad esempio connetti, visualizza in anteprima, modella o pubblica.",
    recovery: "Se hai bisogno di aiuto",
    englishDetails:
      "Le guide dettagliate sono attualmente in inglese. Le risposte tradotte esistenti rimangono disponibili.",
    categories: {
      start: "Iniziare",
      connections: "Computer e accesso",
      projects: "Progetti e spazi di lavoro",
      agents: "IA e agenti",
      bot: "Bots e Spaces",
      apps: "Anteprime, condivisione e pubblicazione",
      files: "File, Git e terminali",
      activity: "Attività e orari",
      settings: "Impostazioni e componenti aggiuntivi",
      recovery: "Risoluzione dei problemi e supporto",
    },
  },
  pl: {
    browseTopics: "Przeglądaj tematy",
    allTopics: "Wszystkie tematy",
    expandAll: "Rozwiń odpowiedzi",
    collapseAll: "Zwiń odpowiedzi",
    articleCount: "Artykuły: {{count}}",
    results: "Wyniki: {{count}}",
    noResultsHint:
      "Wypróbuj funkcję lub działanie, takie jak łączenie, podgląd, modelowanie lub publikowanie.",
    recovery: "Jeśli potrzebujesz pomocy",
    englishDetails:
      "Szczegółowe przewodniki są obecnie w języku angielskim. Istniejące przetłumaczone odpowiedzi pozostają dostępne.",
    categories: {
      start: "Pierwsze kroki",
      connections: "Komputery i dostęp",
      projects: "Projekty i przestrzenie robocze",
      agents: "Sztuczna inteligencja i agenci",
      bot: "Bots i Spaces",
      apps: "Podglądy, udostępnianie i publikowanie",
      files: "Pliki, Git i terminale",
      activity: "Aktywność i harmonogramy",
      settings: "Ustawienia i dodatki",
      recovery: "Rozwiązywanie problemów i wsparcie",
    },
  },
  tr: {
    browseTopics: "Konulara göz atın",
    allTopics: "Tüm konular",
    expandAll: "Yanıtları genişlet",
    collapseAll: "Yanıtları daralt",
    articleCount: "Makaleler: {{count}}",
    results: "Sonuçlar: {{count}}",
    noResultsHint:
      "Bağlanma, önizleme, modelleme veya yayınlama gibi bir özelliği veya eylemi deneyin.",
    recovery: "Yardıma ihtiyacınız varsa",
    englishDetails:
      "Ayrıntılı kılavuzlar şu anda İngilizcedir. Mevcut çevrilmiş yanıtlar mevcut olmaya devam edecektir.",
    categories: {
      start: "Başlarken",
      connections: "Bilgisayarlar ve erişim",
      projects: "Projeler ve çalışma alanları",
      agents: "Yapay Zeka ve Aracılar",
      bot: "Bots ve Spaces",
      apps: "Önizlemeler, paylaşım ve yayınlama",
      files: "Dosyalar, Git ve terminaller",
      activity: "Etkinlik ve programlar",
      settings: "Ayarlar ve eklentiler",
      recovery: "Sorun giderme ve destek",
    },
  },
  "zh-TW": {
    browseTopics: "瀏覽主題",
    allTopics: "所有主題",
    expandAll: "展開答案",
    collapseAll: "折疊答案",
    articleCount: "文章：{{count}}",
    results: "結果：{{count}}",
    noResultsHint: "嘗試一項功能或操作，例如連接、預覽、建模或發布。",
    recovery: "如果您需要協助",
    englishDetails: "詳細指南目前為英文版。現有的翻譯答案仍然可用。",
    categories: {
      start: "入門",
      connections: "電腦和存取",
      projects: "專案和工作空間",
      agents: "人工智慧與代理",
      bot: "Bots & Spaces",
      apps: "預覽、分享和發布",
      files: "文件、Git 和終端",
      activity: "活動及行程",
      settings: "設定和附加元件",
      recovery: "故障排除和支持",
    },
  },
} as const;

/** Keep detailed English guidance explicit while preserving localized navigation. */
export function helpCenterForLocale(locale: keyof typeof translatedChrome) {
  return { ...helpCenterEnglish, ...translatedChrome[locale] };
}
