/** Railway keeps account and directory links in its own host-local CLI configuration. */
export const railwayWebCommands = {
  auth: ["whoami", "--json"],
  login: ["login"],
  link: ["link"],
  status: ["status", "--json"],
};
