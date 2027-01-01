import { expect, test } from "vitest";
import { folderOf, folderPictures } from "./image-folder-model";

const entry = (name: string, kind = "file") => ({ name, path: `shots/${name}`, kind });

test("lists a folder's pictures in name order and finds the opened one", () => {
  const listed = [entry("10.png"), entry("2.png"), entry("notes.md"), entry("old", "directory")];

  expect(folderPictures(listed, "shots/10.png")).toEqual({
    paths: ["shots/2.png", "shots/10.png"],
    index: 1,
  });
  expect(folderOf("shots/10.png")).toBe("shots");
  expect(folderOf("10.png")).toBe(".");
});
