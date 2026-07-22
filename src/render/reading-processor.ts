import {
  MarkdownRenderChild,
  type MarkdownPostProcessor,
  type MarkdownPostProcessorContext,
} from "obsidian";
import { ANSWER_CLASS } from "../constants";
import { scanMarkers } from "../../packages/core/src/scanner";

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

function annotateStaticMarkers(container: HTMLElement): void {
  for (const mark of container.querySelectorAll<HTMLElement>("mark")) {
    mark.classList.add(ANSWER_CLASS, "blankmark-marker-text");
  }
  for (const magic of container.querySelectorAll<HTMLElement>(".magic-pen")) {
    magic.classList.add(ANSWER_CLASS, "blankmark-marker-magic-pen");
  }
}

class ReadingSectionChild extends MarkdownRenderChild {
  private observer: MutationObserver | null = null;
  private frame: number | null = null;
  private bboxCount: number;

  constructor(
    containerEl: HTMLElement,
    sourceText: string,
  ) {
    super(containerEl);
    this.bboxCount = scanMarkers(sourceText).markers.filter(
      (marker) => marker.kind === "bbox",
    ).length;
  }

  onload(): void {
    this.annotate();
    if (this.bboxCount === 0) return;
    this.observer = new MutationObserver(() => this.schedule());
    this.observer.observe(this.containerEl, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["style"],
    });
  }

  onunload(): void {
    this.observer?.disconnect();
    const win = this.containerEl.ownerDocument.defaultView;
    if (this.frame !== null) win?.cancelAnimationFrame(this.frame);
  }

  private schedule(): void {
    if (this.frame !== null) return;
    const win = this.containerEl.ownerDocument.defaultView;
    if (!win) return;
    this.frame = win.requestAnimationFrame(() => {
      this.frame = null;
      this.annotate();
    });
  }

  private annotate(): void {
    annotateStaticMarkers(this.containerEl);
    if (this.bboxCount === 0) return;
    const roots = backgroundRoots(this.containerEl);
    if (roots.length !== this.bboxCount) return;
    for (const root of roots) {
      root.classList.add(
        ANSWER_CLASS,
        "blankmark-marker-bbox",
        "blankmark-math-rendered",
      );
    }
  }
}

export function createReadingProcessor(): MarkdownPostProcessor {
  return (element: HTMLElement, context: MarkdownPostProcessorContext) => {
    const info = context.getSectionInfo(element);
    const child = new ReadingSectionChild(element, info?.text ?? "");
    context.addChild(child);
  };
}
