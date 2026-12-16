# Amble Helper

An opt-in product-help Bot, reached from **Ask Amble** in Help & support and as a starter in
New Bot. Neither entry makes anything until someone clicks it.

`ensureAmbleHelper` loads the device Bots store, returns the existing Bot named **Amble Helper**
when one is there, or makes it once with the ordinary New Bot fields (`next/new-bot.ts`). Deleting
the Bot removes it from the store, so the next click makes a new one. It sets no Space, computer
binding, run schedule or capability policy, and adds no connected accounts or extra tools.

`buildAmbleHelperInstructions` builds the Bot's instructions (at most 16,000 characters) from the
help content the app already ships: the help-center catalog in the current language and the
existing phone-pairing strings. It tells the Bot to answer only from that reference and to say it
does not know otherwise. The bundled `amble-help` skill's troubleshooting caution is included.

Opening runs from `openAmbleHelper` in `index.ts`: it creates or finds the Bot, lets the calling
sheet or modal close, then opens `/dots?specialist=<id>`.
