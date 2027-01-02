# Backup and restore

One JSON file (`format: "amble-backup"`, `version: 1`, at most 4 MiB) for one computer's:

- memory: the owner's `Agent notes` and `About you` entries (not Bots' memory or chats);
- presets: agent profiles, with their launch choices, system prompt and notes, and only the
  boolean and number provider settings;
- skills: the person's own computer skills in the shared, Claude, Codex and Gemini skill folders,
  as text files. Amble's own and library skills, linked folders and project skills are left out.

No account, key or token is read. Items whose text looks like a credential, and skills holding a
key or `.env` file or a non-text file, are left out and listed.

Restore treats the file as untrusted. A first request previews; a second adds the chosen ids.
Nothing existing is replaced: a memory entry that is there, a preset with the same id or name, or a
skill folder with the same name is skipped. Skill paths must stay inside their folder; skill guard
findings leave the skill unselected. Both requests need `daemon.manage` and owner transfer rights.
