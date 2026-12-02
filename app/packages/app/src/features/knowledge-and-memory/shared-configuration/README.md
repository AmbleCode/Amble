# Shared agent profiles

Public `SharedConfigurationAction` is composed by the existing Agent Profiles
Settings owner using its profile snapshot. Portable v1 JSON keeps base/incoming
arrays for explicit three-way review. Copying and saving are separate explicit
actions. Notes are reviewed text; advanced feature settings and credentials are
excluded. No imported commands, provider resumes, installation or agent starts.

Imports require the host's sharedAgentProfilesCas capability plus owner-only
revision metadata on existing config responses. The transport uses existing
authorized config RPCs and the existing cache owner, with no whole-list fallback.
Stale/denied saves require fresh review and preserve the pasted draft.

See docs/implementation/shared-configuration-20261003.md for bounds, root wiring,
behavior retention and scoped evidence.
