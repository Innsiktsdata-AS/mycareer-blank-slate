import { expect, test } from "vitest";
import type { DialogInput, DialogItem } from "../application-package/contract";
import { dialogSaveSourceVersion, sameDialogInput } from "../application-package/dialog-drafts";

const first: DialogInput = {
  key: "q_q5",
  target: "question",
  targetId: "q5",
  intent: "add",
  replacesFactId: null,
  text: "Ku",
  disposition: "answered",
};
const acknowledged: DialogItem = {
  ...first,
  sourceVersion: 1,
  proposal: null,
  acceptedHash: null,
  history: [],
};

test("typing during the first autosave uses the acknowledged version for the next save", () => {
  const continued = { ...first, text: "Kun noen få kurs" };
  expect(sameDialogInput(acknowledged, continued)).toBe(false);
  expect(dialogSaveSourceVersion(acknowledged, first, 0)).toBe(1);
  const nextAcknowledged = { ...acknowledged, ...continued, sourceVersion: 2 };
  expect(dialogSaveSourceVersion(nextAcknowledged, continued, 0)).toBe(2);
});

test("a different remote edit does not silently advance the local draft's version", () => {
  const remote = { ...acknowledged, text: "Et annet svar", sourceVersion: 2 };
  expect(dialogSaveSourceVersion(remote, first, 0)).toBe(0);
  expect(dialogSaveSourceVersion(undefined, undefined, undefined)).toBe(0);
});
