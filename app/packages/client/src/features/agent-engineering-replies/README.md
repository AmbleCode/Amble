# Agent engineering reply identities

This public entry provides pure comparisons against the parsed request retained
before the SDK transport await. The client still owns feature negotiation,
correlation, envelope scope/action checks, timeout and protocol validation.
These helpers add no authorization or service owner. Existing SDK tests exercise
mutated requests, wrong nested scope/IDs, old hosts and correlation end to end.
