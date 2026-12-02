#pragma once

#include <guiddef.h>
#include <stdint.h>

// The caller serializes access with the connector mutex. A failed departure
// calls Orphan(), reserving the OS connector without granting a recycled file
// object permission to operate on it.
class AmbleOwnerLease {
public:
    void Claim(const GUID& token, uintptr_t file) {
        m_token = token;
        m_file = file;
    }

    bool Matches(const GUID& token, uintptr_t file) const {
        return file != 0 && m_file == file && IsEqualGUID(m_token, token);
    }

    bool HeldBy(uintptr_t file) const {
        return file != 0 && m_file == file;
    }

    void Orphan() { m_file = 0; }

    void Clear() {
        m_file = 0;
        m_token = {};
    }

private:
    GUID m_token = {};
    uintptr_t m_file = 0;
};
