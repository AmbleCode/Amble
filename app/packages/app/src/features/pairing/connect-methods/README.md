# Connect methods

The Add connection methods listed beside Relay in "Ways to connect", on a computer's settings page
and in the first-time setup's phone step. Each row opens the Add host flow (`@/hosts/add-host`) at
that method, so scanning, searching, sign-in and pairing stay with their owners there.

| Row               | Shown when                                            |
| ----------------- | ----------------------------------------------------- |
| Scan QR code      | The device can open a camera and has one              |
| Nearby Search     | Native apps and the desktop app                       |
| Paste link        | Always                                                |
| Direct connection | Always (a host and port, or a connection URI)         |
| Remote SSH        | The desktop app                                       |
| Your computers    | Always; the sheet asks a signed-out person to sign in |

Relay pairs another device with the computer on screen. These rows add a computer to the device
you are using. They grant nothing: each flow keeps its own checks.

**Your own VPN (Tailscale and others)** is the one row about the computer on screen. It shows only
on the desktop app's own computer, and opens that computer's existing local network controls
(`pair-device/connection-settings.tsx`), where the owner chooses the VPN adapter and turns overlay
reconnect on. The row turns nothing on and opens no listener.
