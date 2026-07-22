import { Notice, type Editor } from "obsidian";
import {
  buildTransform,
  offsetToPosition,
  type TransformCommand,
} from "../../packages/core/src/transform";
import type { Locale } from "../constants";
import { transformErrorMessage } from "../i18n";

export function applyEditorTransform(
  editor: Editor,
  command: TransformCommand,
  markerColor: string,
  locale: Locale,
): boolean {
  const text = editor.getValue();
  const selections = editor.listSelections().map((selection) => ({
    anchor: editor.posToOffset(selection.anchor),
    head: editor.posToOffset(selection.head),
  }));
  const result = buildTransform(text, selections, command, { markerColor });
  if (!result.ok) {
    new Notice(transformErrorMessage(locale, result.code));
    return false;
  }

  editor.transaction(
    {
      changes: result.changes.map((change) => ({
        from: editor.offsetToPos(change.from),
        to: editor.offsetToPos(change.to),
        text: change.insert,
      })),
      selections: result.selections.map((selection) => ({
        from: offsetToPosition(result.output, selection.anchor),
        to: offsetToPosition(result.output, selection.head),
      })),
    },
    "blankmark",
  );
  editor.focus();
  return true;
}
