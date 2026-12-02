# Cross-host tools plan policy

`index.ts` exports the release policy, `createCrossHostToolAccess` and the bounded
source-access response. V1 keeps `CROSS_HOST_TOOLS_REQUIRE_PAID = false`. A future
release can set it true to require the initiating host's verified paid plan.
Workers and model lenders may be Free; existing role/project grants still apply.

Bootstrap injects the same policy into the source agent bridge. Authenticated
sessions use the verified host-tier reader for orchestration preflight and model
borrowing. Lease changes retire pending bridge output and borrowed routes without
altering saved connections, providers or worker lifecycles.

See [activation, compatibility and validation](../../../../../../docs/implementation/cross-host-paid-policy-20261013.md).
