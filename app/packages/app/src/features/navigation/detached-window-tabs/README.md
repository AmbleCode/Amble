# Detached window tabs

A detached window shows only what was moved into it. Other windows do not open those tabs
again on their own while it is open.

| What                                | Chats                                                        | Terminals                        |
| ----------------------------------- | ------------------------------------------------------------ | -------------------------------- |
| The detached window opens no others | `account-list-sync` (host chats, account pins), tab snapshot | `useTerminalAutoOpenFilter`      |
| The window they left keeps them out | the layout store's moved set                                 | `useTerminalAutoOpenFilter`      |
| After the detached window is closed | return at the next main-window start (recovery)              | open again when a window focuses |

This feature owns the terminal side. It reads the layout copy each detached window already
keeps for [recovery](../../workspace-tabs/README.md), so there is no second saved list to go
stale. `holdTerminalsDuringMove` covers the time before the receiving window has stored a tab.

A chat or terminal **created** inside a detached window can still open in the main window.

Verification: `terminals.test.tsx` substitutes Electron window IPC. It does not prove
behavior across real desktop windows.
