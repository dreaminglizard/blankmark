import type { Extension, Range } from "@codemirror/state";
import { StateField } from "@codemirror/state";
import {
  Decoration,
  type DecorationSet,
  EditorView,
  type PluginValue,
  ViewPlugin,
  type ViewUpdate,
} from "@codemirror/view";
import { ANSWER_CLASS } from "../constants";
import { scanMarkers } from "../../packages/core/src/scanner";
import type { MarkerRange } from "../../packages/core/src/types";

interface MarkerIndex {
  decorations: DecorationSet;
  markers: MarkerRange[];
}

function markerClass(marker: MarkerRange): string {
  return `${ANSWER_CLASS} blankmark-marker-${marker.kind}`;
}

function buildIndex(text: string): MarkerIndex {
  const markers = scanMarkers(text).markers;
  const ranges: Range<Decoration>[] = [];
  for (const marker of markers) {
    if (marker.contentFrom >= marker.contentTo) continue;
    ranges.push(
      Decoration.mark({
        class: markerClass(marker),
        attributes: { "data-blankmark-kind": marker.kind },
      }).range(marker.contentFrom, marker.contentTo),
    );
  }
  return { decorations: Decoration.set(ranges, true), markers };
}

const markerIndexField = StateField.define<MarkerIndex>({
  create(state) {
    return buildIndex(state.doc.toString());
  },
  update(value, transaction) {
    if (!transaction.docChanged) return value;
    return buildIndex(transaction.state.doc.toString());
  },
  provide(field) {
    return EditorView.decorations.from(field, (value) => value.decorations);
  },
});

function backgroundRoots(container: HTMLElement): HTMLElement[] {
  const candidates = Array.from(
    container.querySelectorAll<HTMLElement>(
      'mjx-container[style*="background"], mjx-container [style*="background"]',
    ),
  );
  return candidates.filter((candidate) => {
    let parent = candidate.parentElement;
    while (parent && parent !== container) {
      if (parent.matches('[style*="background"]')) return false;
      if (parent.tagName.toLowerCase() === "mjx-container") break;
      parent = parent.parentElement;
    }
    return true;
  });
}

function annotateRenderedText(container: HTMLElement): void {
  for (const element of container.querySelectorAll<HTMLElement>(
    "mark, .magic-pen, .cm-highlight",
  )) {
    element.classList.add(ANSWER_CLASS, "blankmark-rendered-text");
    if (element.classList.contains("magic-pen")) {
      element.classList.add("blankmark-marker-magic-pen");
    } else {
      element.classList.add("blankmark-marker-text");
    }
  }
}

class MathWidgetAnnotator implements PluginValue {
  private observer: MutationObserver;
  private frame: number | null = null;

  constructor(private view: EditorView) {
    this.observer = new MutationObserver(() => this.schedule());
    this.observer.observe(view.dom, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["style"],
    });
    this.schedule();
  }

  update(update: ViewUpdate): void {
    if (update.docChanged || update.viewportChanged || update.geometryChanged) {
      this.schedule();
    }
  }

  destroy(): void {
    this.observer.disconnect();
    if (this.frame !== null) {
      this.view.dom.ownerDocument.defaultView?.cancelAnimationFrame(this.frame);
    }
    this.view.dom
      .querySelectorAll(".blankmark-math-rendered")
      .forEach((element) =>
        element.classList.remove(ANSWER_CLASS, "blankmark-math-rendered"),
      );
    this.view.dom
      .querySelectorAll(".blankmark-rendered-text")
      .forEach((element) =>
        element.classList.remove(
          ANSWER_CLASS,
          "blankmark-rendered-text",
          "blankmark-marker-text",
          "blankmark-marker-magic-pen",
        ),
      );
  }

  private schedule(): void {
    if (this.frame !== null) return;
    const win = this.view.dom.ownerDocument.defaultView;
    if (!win) return;
    this.frame = win.requestAnimationFrame(() => {
      this.frame = null;
      this.annotate();
    });
  }

  private annotate(): void {
    const index = this.view.state.field(markerIndexField);
    const bbox = index.markers.filter((marker) => marker.kind === "bbox");
    const visibleBbox = bbox.filter((marker) =>
      this.view.visibleRanges.some(
        (visible) => visible.from < marker.to && visible.to > marker.from,
      ),
    );
    annotateRenderedText(this.view.dom);
    const roots = backgroundRoots(this.view.dom);
    for (const old of this.view.dom.querySelectorAll<HTMLElement>(
      ".blankmark-math-rendered",
    )) {
      old.classList.remove(
        ANSWER_CLASS,
        "blankmark-math-rendered",
        "blankmark-marker-bbox",
      );
    }
    const unmatched: HTMLElement[] = [];
    for (const root of roots) {
      let offset: number | null = null;
      try {
        offset = this.view.posAtDOM(root, 0);
      } catch {
        offset = null;
      }
      const matched =
        offset !== null && bbox.some((marker) => marker.from <= offset! && marker.to >= offset!);
      if (matched) this.mark(root);
      else unmatched.push(root);
    }
    const alreadyMarked = roots.length - unmatched.length;
    const remainingMarkers = visibleBbox.length - alreadyMarked;
    if (remainingMarkers > 0 && remainingMarkers === unmatched.length) {
      for (const root of unmatched) this.mark(root);
    }
  }

  private mark(element: HTMLElement): void {
    element.classList.add(
      ANSWER_CLASS,
      "blankmark-math-rendered",
      "blankmark-marker-bbox",
    );
  }
}

const mathWidgetPlugin = ViewPlugin.fromClass(MathWidgetAnnotator);

export function createConcealExtension(): Extension {
  return [markerIndexField, mathWidgetPlugin];
}
