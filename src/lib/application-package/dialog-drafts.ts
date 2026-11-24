import type { DialogInput, DialogItem } from "./contract";

export function sameDialogInput(a: DialogInput, b: DialogInput) {
  return (
    a.key === b.key &&
    a.target === b.target &&
    a.targetId === b.targetId &&
    a.intent === b.intent &&
    a.replacesFactId === b.replacesFactId &&
    a.text === b.text &&
    a.disposition === b.disposition
  );
}

export function dialogSaveSourceVersion(
  stored: DialogItem | undefined,
  lastSent: DialogInput | undefined,
  baseVersion: number | undefined,
) {
  // The user can keep typing while autosave is in flight. Advance the base only
  // when the server acknowledges that exact write, not an unrelated remote edit.
  if (stored && lastSent && sameDialogInput(stored, lastSent)) return stored.sourceVersion;
  return baseVersion ?? stored?.sourceVersion ?? 0;
}
