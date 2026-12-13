const fs = require("node:fs");
const path = require("node:path");
const {
  createRunOncePlugin,
  withAndroidManifest,
  withPodfile,
  withSettingsGradle,
  withXcodeProject,
  AndroidConfig,
} = require("expo/config-plugins");

// What the phone shares with agents. Added only when LYRE_PHONE_DATA=1; Apple Health only when
// LYRE_PHONE_HEALTH=1 as well (it needs the HealthKit entitlement), and place rules only when
// LYRE_PHONE_PLACE_RULES=1 (background location). Without a flag, its libraries are not linked,
// and its permissions and purpose strings are not declared.

const GROUP = "AmblePhoneData";
const INTENT_SOURCE = "AmbleAskScreenIntent.swift";

/** Libraries Expo's prebuild would configure by itself just because they are installed. */
const AUTO_PLUGINS = [
  "expo-calendar",
  "expo-contacts",
  "expo-location",
  "expo-media-library",
  "expo-task-manager",
];

const DATA_MODULES = [
  "expo-calendar",
  "expo-contacts",
  "expo-intent-launcher",
  "expo-location",
  "expo-media-library",
];
const PLACE_MODULES = ["expo-task-manager", "unimodules-app-loader"];
const HEALTH_PACKAGES = ["@kingstinct/react-native-healthkit", "@react-native-healthkit/core"];

function phoneDataFlags(env) {
  const data = env.LYRE_PHONE_DATA === "1" && env.PASEO_FDROID_BUILD !== "1";
  return {
    data,
    health: data && env.LYRE_PHONE_HEALTH === "1",
    placeRules: data && env.LYRE_PHONE_PLACE_RULES === "1",
  };
}

function excludedModules(flags) {
  return [...(flags.data ? [] : DATA_MODULES), ...(flags.placeRules ? [] : PLACE_MODULES)];
}

const PURPOSES = {
  calendar:
    "Allow $(PRODUCT_NAME) to read and change events for the computers you share them with.",
  reminders:
    "Allow $(PRODUCT_NAME) to read and change reminders for the computers you share them with.",
  contacts: "Allow $(PRODUCT_NAME) to share the people you pick with your computers.",
  photos: "Allow $(PRODUCT_NAME) to find photos you let your computers ask for.",
  location:
    "Allow $(PRODUCT_NAME) to use your location for app previews you approve and for computers you share it with.",
  places: "Allow $(PRODUCT_NAME) to remind you about your place rules when you arrive or leave.",
  healthRead:
    "Allow $(PRODUCT_NAME) to share the Health data you choose with your computers. It is sent to the agent that asks.",
};

/** The library plugins to run for the chosen flags, with Amble's own purpose strings. */
function libraryPlugins(flags) {
  if (!flags.data) return [];
  return [
    [
      "expo-calendar",
      { calendarPermission: PURPOSES.calendar, remindersPermission: PURPOSES.reminders },
    ],
    ["expo-contacts", { contactsPermission: PURPOSES.contacts }],
    [
      "expo-media-library",
      {
        photosPermission: PURPOSES.photos,
        savePhotosPermission: false,
        granularPermissions: ["photo"],
      },
    ],
    [
      "expo-location",
      {
        locationWhenInUsePermission: PURPOSES.location,
        motionUsagePermission: false,
        isAndroidForegroundServiceEnabled: false,
        ...(flags.placeRules
          ? {
              locationAlwaysAndWhenInUsePermission: PURPOSES.places,
              isIosBackgroundLocationEnabled: true,
              isAndroidBackgroundLocationEnabled: true,
            }
          : { locationAlwaysAndWhenInUsePermission: false, locationAlwaysPermission: false }),
      },
    ],
    ...(flags.health
      ? [
          [
            "@kingstinct/react-native-healthkit",
            {
              NSHealthShareUsageDescription: PURPOSES.healthRead,
              NSHealthUpdateUsageDescription: false,
              background: false,
            },
          ],
        ]
      : []),
  ];
}

/** Marks a library's plugin as already run, so prebuild does not add its permissions. */
function skipAutoPlugin(config, name) {
  return createRunOncePlugin((value) => value, name)(config);
}

function excludeFromPodfile(contents, modules) {
  if (modules.length === 0 || contents.includes("# Amble phone data")) return contents;
  const call = /use_expo_modules!(?![(\w])/;
  if (!call.test(contents)) throw new Error("Could not exclude phone data libraries in Podfile");
  const list = modules.map((name) => `'${name}'`).join(", ");
  return contents.replace(call, `use_expo_modules!(exclude: [${list}]) # Amble phone data`);
}

function excludeFromSettingsGradle(contents, modules) {
  if (modules.length === 0 || contents.includes("// Amble phone data")) return contents;
  const call = "expoAutolinking.useExpoModules()";
  if (!contents.includes(call)) {
    throw new Error("Could not exclude phone data libraries in settings.gradle");
  }
  const list = modules.map((name) => `"${name}"`).join(", ");
  return contents.replace(
    call,
    `// Amble phone data\nexpoAutolinking.exclude = [${list}]\n${call}`,
  );
}

function writeSources(iosRoot, appRoot) {
  fs.mkdirSync(path.join(iosRoot, GROUP), { recursive: true });
  fs.copyFileSync(
    path.join(appRoot, "ios-phone-data", INTENT_SOURCE),
    path.join(iosRoot, GROUP, INTENT_SOURCE),
  );
}

function addSources(project) {
  const groups = project.hash.project.objects.PBXGroup;
  const exists = Object.values(groups).some((value) => value?.name === GROUP);
  if (exists) return project;
  const group = project.addPbxGroup([], GROUP, GROUP);
  project.addToPbxGroup(group.uuid, project.getFirstProject().firstProject.mainGroup);
  project.addSourceFile(INTENT_SOURCE, { target: project.getFirstTarget().uuid }, group.uuid);
  return project;
}

function withAskScreenIntent(config) {
  return withXcodeProject(config, (mod) => {
    writeSources(mod.modRequest.platformProjectRoot, mod.modRequest.projectRoot);
    addSources(mod.modResults);
    return mod;
  });
}

function withExclusions(config, modules) {
  if (modules.length === 0) return config;
  const withPods = withPodfile(config, (mod) => {
    mod.modResults.contents = excludeFromPodfile(mod.modResults.contents, modules);
    return mod;
  });
  return withSettingsGradle(withPods, (mod) => {
    mod.modResults.contents = excludeFromSettingsGradle(mod.modResults.contents, modules);
    return mod;
  });
}

module.exports = function withPhoneData(config, flags) {
  let next = config;
  for (const name of AUTO_PLUGINS) {
    const used = name === "expo-task-manager" ? flags.placeRules : flags.data;
    if (!used) next = skipAutoPlugin(next, name);
  }
  next = withExclusions(next, excludedModules(flags));
  if (!flags.data) return next;
  next = withAskScreenIntent(next);
  return withAndroidManifest(next, (mod) => {
    AndroidConfig.Permissions.ensurePermissions(mod.modResults, [
      "com.android.alarm.permission.SET_ALARM",
    ]);
    return mod;
  });
};
Object.assign(module.exports, {
  phoneDataFlags,
  libraryPlugins,
  excludedModules,
  excludeFromPodfile,
  excludeFromSettingsGradle,
  HEALTH_PACKAGES,
});
