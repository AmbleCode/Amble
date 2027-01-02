// `--relay`: carries bytes between Amble (stdin and stdout) and the service pipe. It runs
// as the signed-in user and holds no key. Node cannot limit what a pipe server may do with
// the caller's identity, so Amble opens the pipe only through this.
#pragma once

namespace amble::elevated {
int runRelay();
}
