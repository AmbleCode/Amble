# Editing input focus

Native focus events lag behind imperative commands. Keep explicit blur intent across
an editor reset so clearing a sent message cannot reopen the keyboard from stale
`isFocused()` state. Blur must retain unsent text; submission owns draft clearing.
The existing keyboard controller closes the native keyboard, including paste inputs.

The public outside-tap hook is mounted on the compact app surface. It observes touch
events without claiming the responder, and preserves scrolling, long presses, input
selection and focus transferred to another field. Browsers keep their ordinary click
focus handling. Both Send and Queue use the composer's existing blur-on-submit option.

Native adapter tests exercise delayed focus and draft preservation. Browser touch
fixtures cover event propagation through a real view and pressable. Installed iOS and
Android keyboard animation still requires native build/device acceptance.
