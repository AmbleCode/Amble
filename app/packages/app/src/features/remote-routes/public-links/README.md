# Public links

The host local owner bridge controls per-service public links. A running service in the workspace scripts menu opens a sheet that shows the grant state and copies a fresh single-use redemption URL. The computer's page shows the persisted migration notice. Both appear only in the desktop app on that computer. Paired clients cannot invoke these controls; the host proxy enforces the grant independently of this UI.

Before enabling access, the owner chooses Until I stop sharing (the default), one
hour, one day, one week, or custom hours. Invalid/partial custom values prevent
submission; the selected duration becomes the existing host `expiresAt` timestamp.
Enabled rows show the saved expiry. Stop retains its existing host revocation.
Each copied invitation works once within five minutes. **Copy new invitation**
replaces an expired or used invitation without shortening accepted access or changing
the saved service expiry. The confirmation and copy notice distinguish these lifetimes.
