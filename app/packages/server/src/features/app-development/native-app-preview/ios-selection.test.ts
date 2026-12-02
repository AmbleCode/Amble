import { expect, test } from "vitest";
import { selectIosSharedScheme, type IosSelectionFileGateway } from "./ios-selection.js";

const scheme = (name = "CounterApp", configuration = "Debug") =>
  `<?xml version="1.0"?><Scheme><BuildActionEntries><BuildActionEntry><BuildableReference BuildableIdentifier="primary" BuildableName="${name}.app" BlueprintName="${name}"/></BuildActionEntry></BuildActionEntries><LaunchAction buildConfiguration="${configuration}"><BuildableProductRunnable><BuildableReference BuildableIdentifier="primary" BuildableName="${name}.app" BlueprintName="${name}"/></BuildableProductRunnable></LaunchAction><ProfileAction buildConfiguration="Debug"><BuildableReference BuildableIdentifier="primary" BuildableName="${name}.app" BlueprintName="${name}"/></ProfileAction></Scheme>`;
function files(entries: Record<string, string>): IosSelectionFileGateway {
  return {
    listContainers: async (_root, container) => [container],
    list: async (_root, directory) =>
      Object.keys(entries)
        .filter((key) => key.startsWith(`${directory}/`))
        .map((key) => key.slice(directory.length + 1)),
    read: async (_root, file) => entries[file] ?? "",
  };
}

test("selects a shared Debug scheme and never reads outside the container", async () => {
  const result = await selectIosSharedScheme(
    files({ "CounterApp.xcodeproj/xcshareddata/xcschemes/CounterApp.xcscheme": scheme() }),
    { projectRoot: "/project", projectPath: "CounterApp.xcodeproj" },
  );
  expect(result).toMatchObject({
    scheme: "CounterApp",
    configuration: "Debug",
    buildableName: "CounterApp.app",
  });
});

test("rejects unsafe paths, entities, non-Debug and ambiguous schemes", async () => {
  await expect(
    selectIosSharedScheme(files({}), {
      projectRoot: "/project",
      projectPath: "../../Other.xcodeproj",
    }),
  ).rejects.toMatchObject({ code: "NATIVE_IOS_SELECTION_INVALID" });
  await expect(
    selectIosSharedScheme(
      files({ "Demo.xcodeproj/xcshareddata/xcschemes/Demo.xcscheme": scheme("Demo", "Release") }),
      { projectRoot: "/project", projectPath: "Demo.xcodeproj" },
    ),
  ).rejects.toMatchObject({ code: "NATIVE_IOS_SELECTION_UNAVAILABLE" });
  await expect(
    selectIosSharedScheme(
      files({
        "Demo.xcodeproj/xcshareddata/xcschemes/A.xcscheme": scheme("A"),
        "Demo.xcodeproj/xcshareddata/xcschemes/B.xcscheme": scheme("B"),
      }),
      { projectRoot: "/project", projectPath: "Demo.xcodeproj" },
    ),
  ).rejects.toMatchObject({ code: "NATIVE_IOS_SELECTION_AMBIGUOUS" });
  await expect(
    selectIosSharedScheme(
      files({
        "Demo.xcodeproj/xcshareddata/xcschemes/A.xcscheme": scheme().replace(
          "CounterApp",
          "A&amp;B",
        ),
      }),
      { projectRoot: "/project", projectPath: "Demo.xcodeproj" },
    ),
  ).rejects.toMatchObject({ code: "NATIVE_IOS_SELECTION_UNAVAILABLE" });
});

test("accepts ordinary spaces in shared scheme names and rejects malformed comment spoofing", async () => {
  const spaced = "Demo.xcodeproj/xcshareddata/xcschemes/My App.xcscheme";
  const result = await selectIosSharedScheme(files({ [spaced]: scheme("My App") }), {
    projectRoot: "/project",
    projectPath: "Demo.xcodeproj",
    scheme: "My App",
  });
  expect(result.scheme).toBe("My App");
  const malformed =
    '<Scheme><!-- <LaunchAction buildConfiguration="Debug"></LaunchAction> --><LaunchAction buildConfiguration="Debug"><BuildableProductRunnable><BuildableReference BuildableIdentifier="primary" BuildableName="Demo.app"/></BuildableProductRunnable></LaunchAction>';
  await expect(
    selectIosSharedScheme(
      files({ "Demo.xcodeproj/xcshareddata/xcschemes/Demo.xcscheme": malformed }),
      { projectRoot: "/project", projectPath: "Demo.xcodeproj" },
    ),
  ).rejects.toMatchObject({ code: "NATIVE_IOS_SELECTION_UNAVAILABLE" });
});

test("sanitizes gateway errors and snapshots the requested scheme", async () => {
  const gateway = files({ "Demo.xcodeproj/xcshareddata/xcschemes/Demo.xcscheme": scheme("Demo") });
  gateway.listContainers = async (_root, _path) => {
    request.scheme = "Changed";
    throw new Error("SECRET path");
  };
  const request = { projectRoot: "/project", projectPath: "Demo.xcodeproj", scheme: "Demo" };
  const error = await selectIosSharedScheme(gateway, request).catch((value: unknown) => value);
  expect(error).toMatchObject({ code: "NATIVE_IOS_SELECTION_UNAVAILABLE" });
  expect(String(error)).not.toContain("SECRET");
});

test("snapshots gateway methods before listContainers can replace them", async () => {
  const gateway = files({ "Demo.xcodeproj/xcshareddata/xcschemes/Demo.xcscheme": scheme("Demo") });
  const originalList = gateway.list;
  gateway.listContainers = async (_root, _path) => {
    gateway.list = async () => {
      throw new Error("replaced");
    };
    return ["Demo.xcodeproj"];
  };
  const result = await selectIosSharedScheme(gateway, {
    projectRoot: "/project",
    projectPath: "Demo.xcodeproj",
  });
  expect(result.scheme).toBe("Demo");
  expect(gateway.list).not.toBe(originalList);
});

test("bounds returned containers and rejects traversal", async () => {
  const gateway = files({});
  gateway.listContainers = async () => ["../../escape.xcodeproj"];
  await expect(
    selectIosSharedScheme(gateway, { projectRoot: "/project", projectPath: "Demo.xcworkspace" }),
  ).rejects.toMatchObject({ code: "NATIVE_IOS_SELECTION_INVALID" });
  gateway.listContainers = async () =>
    Array.from({ length: 65 }, (_, index) => `Demo${index}.xcodeproj`);
  await expect(
    selectIosSharedScheme(gateway, { projectRoot: "/project", projectPath: "Demo.xcworkspace" }),
  ).rejects.toMatchObject({ code: "NATIVE_IOS_SELECTION_INVALID" });
});

test("bounds raw scheme directory entries before filtering", async () => {
  const gateway = files({});
  gateway.list = async () => Array.from({ length: 129 }, (_, index) => `entry-${index}.xcscheme`);
  await expect(
    selectIosSharedScheme(gateway, { projectRoot: "/project", projectPath: "Demo.xcodeproj" }),
  ).rejects.toMatchObject({ code: "NATIVE_IOS_SELECTION_INVALID" });
});

test("rejects duplicate XML attributes and rogue text", async () => {
  const duplicate = scheme().replace(
    '<LaunchAction buildConfiguration="Debug">',
    '<LaunchAction buildConfiguration="Debug" buildConfiguration="Debug">',
  );
  const text = scheme().replace("<Scheme>", "<Scheme>spoof");
  await expect(
    selectIosSharedScheme(
      files({ "Demo.xcodeproj/xcshareddata/xcschemes/Demo.xcscheme": duplicate }),
      { projectRoot: "/project", projectPath: "Demo.xcodeproj" },
    ),
  ).rejects.toMatchObject({ code: "NATIVE_IOS_SELECTION_UNAVAILABLE" });
  await expect(
    selectIosSharedScheme(files({ "Demo.xcodeproj/xcshareddata/xcschemes/Demo.xcscheme": text }), {
      projectRoot: "/project",
      projectPath: "Demo.xcodeproj",
    }),
  ).rejects.toMatchObject({ code: "NATIVE_IOS_SELECTION_UNAVAILABLE" });
});
