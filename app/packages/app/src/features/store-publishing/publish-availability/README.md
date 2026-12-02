# Publish availability

`useStorePublishAvailability` and `hasPublishPermission` answer one question: may this
connection publish this workspace? It needs the host's publishing grant (`publish.manage`, or
`daemon.manage` on hosts that predate the separate rule, and `publishAllowed` not withdrawn)
plus one supported destination (store, web or local publish).

It is deliberately light. The launcher, the Explorer tab strip and the workspace screen use it
to decide whether the **Publish** tab is offered, without loading the Publish flow owned by
`@/features/store-publishing/store-publish`. It grants nothing: the host enforces publishing on every request.
