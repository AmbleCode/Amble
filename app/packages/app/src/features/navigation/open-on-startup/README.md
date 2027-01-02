# Open Amble on startup

`index.ts` exports `OpenOnStartupSettingsSection`. Computer Settings > Overview
composes its row into `HostOptionsCard` using the existing SettingsRow and Switch.
Only Electron's local computer renders the control. Browser, phone and remote host
pages do not call the desktop startup commands.

The row reads the OS setting on mount and whenever the Amble window regains focus, so
a change made in the OS's own startup settings shows on return. The switch stays disabled
during the first load and saving and shows the returned state after
a save. Errors retain safe diagnostic copy and refresh native state without
retrying a write. Load failure has an explicit read-only retry. Changing computers
unmounts the local mutation observer; a late failure cannot appear on another host.

Installed Windows and macOS builds are supported. Development displays an
availability explanation; Linux omits the row. OS approval/blocking is separate
from enabled. Startup is explicit opt-in; opening Overview never registers Amble.

Native registration belongs to desktop `features/navigation/open-on-startup/index.ts` and its
trusted desktop command bus. It is separate from daemon management, keep-running
preferences, account settings and paired-host permissions. No pairing/protocol,
desktop-settings JSON or saved preferences change.

See the [retention and verification record](../../../../../../docs/releases/history/2026-10-07-open-on-startup.md).
