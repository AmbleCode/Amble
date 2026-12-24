#include <windows.h>
#include <cassert>
#include <cstddef>
#include "RustDeskIddDriver/AmbleOwnerLease.h"
#include "RustDeskIddDriver/Public.h"

static_assert(IOCTL_AMBLE_IDD_PLUG_IN != IOCTL_CHANGER_IDD_PLUG_IN);
static_assert(IOCTL_AMBLE_IDD_PLUG_OUT_OWNED != IOCTL_CHANGER_IDD_PLUG_OUT);
static_assert(IOCTL_AMBLE_IDD_UPDATE_MODE_OWNED != IOCTL_CHANGER_IDD_UPDATE_MONITOR_MODE);
static_assert(sizeof(CtlPlugIn) == 24);
static_assert(sizeof(CtlPlugOutOwned) == 20);
static_assert(sizeof(CtlOwnedMonitorModes) == 36);
static_assert(offsetof(CtlOwnedMonitorModes, Modes) == 24);

int main() {
    const GUID first = {0x70000001, 0x1111, 0x2222, {1, 2, 3, 4, 5, 6, 7, 8}};
    const GUID second = {0x70000002, 0x1111, 0x2222, {1, 2, 3, 4, 5, 6, 7, 8}};
    AmbleOwnerLease lease;
    lease.Claim(first, 11);
    assert(lease.Matches(first, 11));
    assert(!lease.Matches(first, 12));
    assert(!lease.Matches(second, 11));
    lease.Orphan();
    assert(!lease.Matches(first, 11));
    assert(!lease.HeldBy(11));
    lease.Claim(second, 12);
    assert(lease.Matches(second, 12));
    lease.Clear();
    assert(!lease.Matches(second, 12));
    return 0;
}
