# Reviewed profile compare-and-set

Compose SharedConfigurationService with the existing synchronous DaemonConfigStore.
Existing session owner authorizes daemon.manage before dispatch; the service also
checks authorization before serializing/parsing or reading config. It accepts only
the strict sharedAgentProfilesImport marker with a full-profile revision and a
bounded portable list. Compare and patch have no await gap. Existing local advanced
fields survive retained profile IDs; incoming fields cannot introduce executable
configuration. Only agentProfiles is patched.

Registration/capability/public response decoration belong to the shared session
owner; exact wiring and evidence are in the implementation record.
