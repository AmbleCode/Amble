const { phoneDataFlags, HEALTH_PACKAGES } = require("./plugins/with-phone-data");

// Apple Health's native code is linked only into builds made with LYRE_PHONE_HEALTH=1.
const unlinked = phoneDataFlags(process.env).health ? [] : HEALTH_PACKAGES;

module.exports = {
  dependencies: Object.fromEntries(
    unlinked.map((name) => [name, { platforms: { ios: null, android: null } }]),
  ),
};
