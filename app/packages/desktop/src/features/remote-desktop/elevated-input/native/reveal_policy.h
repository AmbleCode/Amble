// Windows' sign-in screen has a button that shows the typed password, and a picture of the
// lock screen would carry it. Lock screen access therefore turns that button off by policy
// while it is on, and puts back what was there before. Pure: no Windows calls.
#pragma once
#include <string>

namespace amble::elevated {

// The saved previous value: "absent", "0" or "1". Anything else is not one of ours.
inline bool parsePreviousReveal(const std::string& text, bool& present, unsigned& value) {
  present = text != "absent\n";
  value = text == "1\n" ? 1 : 0;
  return text == "absent\n" || text == "0\n" || text == "1\n";
}
inline std::string formatPreviousReveal(bool present, unsigned value) {
  return !present ? "absent\n" : value ? "1\n" : "0\n";
}

}  // namespace amble::elevated
