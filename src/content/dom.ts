import type { TextItem } from "../shared/types";

export interface TextBlockEntry extends TextItem {
  element: HTMLElement;
  placement: "after" | "append";
}

const SKIPPED_TAGS = new Set([
  "SCRIPT",
  "STYLE",
  "NOSCRIPT",
  "TEXTAREA",
  "INPUT",
  "SELECT",
  "OPTION",
  "BUTTON",
  "CODE",
  "PRE",
  "KBD",
  "SAMP",
  "SVG",
  "CANVAS",
  "VIDEO",
  "AUDIO"
]);

const TEXT_BLOCK_SELECTOR = [
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "p",
  "li",
  "blockquote",
  "figcaption",
  "caption",
  "summary",
  "dt",
  "dd",
  "td",
  "th"
].join(",");

const REGION_SELECTOR = [
  "article",
  "section",
  "main",
  "aside",
  "div"
].join(",");

const APPEND_TRANSLATION_TAGS = new Set(["LI", "TD", "TH", "DD", "DT"]);
const MAX_TEXT_ITEMS = 140;
const MAX_TEXT_LENGTH = 2_400;
const MIN_REGION_CHARS = 28;
const MIN_REGION_WORDS = 4;

export function normalizeText(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function isSkippedElement(element: Element): boolean {
  return (
    SKIPPED_TAGS.has(element.tagName) ||
    element.closest("[data-ai-translator-root], [data-ai-translator-translation]") !== null ||
    (element instanceof HTMLElement && element.isContentEditable)
  );
}

function hasSkippedAncestor(node: Node): boolean {
  let current = node.parentElement;

  while (current) {
    if (isSkippedElement(current)) {
      return true;
    }

    current = current.parentElement;
  }

  return false;
}

function isElementHidden(element: Element): boolean {
  if (element.hasAttribute("hidden") || element.getAttribute("aria-hidden") === "true") {
    return true;
  }

  const style = window.getComputedStyle(element);
  return style.display === "none" || style.visibility === "hidden" || style.opacity === "0";
}

function isVisibleElement(element: Element): boolean {
  let current: Element | null = element;

  while (current) {
    if (isElementHidden(current)) {
      return false;
    }

    current = current.parentElement;
  }

  return true;
}

function isVisibleTextNode(node: Text): boolean {
  const parent = node.parentElement;
  if (!parent) {
    return false;
  }

  return isVisibleElement(parent);
}

function isMeaningfulText(text: string): boolean {
  if (text.length < 2) {
    return false;
  }

  return /[\p{L}\p{N}]/u.test(text);
}

function wordCount(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

function isMeaningfulRegionText(text: string): boolean {
  return text.length >= MIN_REGION_CHARS || wordCount(text) >= MIN_REGION_WORDS;
}

export function shouldTranslatePageText(text: string): boolean {
  const normalized = normalizeText(text);
  return /[A-Za-z]/.test(normalized);
}

function visibleTextFromElement(element: Element): string {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  const parts: string[] = [];

  while (true) {
    const current = walker.nextNode();
    if (!current) {
      break;
    }

    const textNode = current as Text;
    if (hasSkippedAncestor(textNode) || !isVisibleTextNode(textNode)) {
      continue;
    }

    const normalized = normalizeText(textNode.textContent ?? "");
    if (isMeaningfulText(normalized)) {
      parts.push(normalized);
    }
  }

  return normalizeText(parts.join(" "));
}

function hasMeaningfulTextBlockDescendant(element: Element): boolean {
  return Array.from(element.querySelectorAll(TEXT_BLOCK_SELECTOR)).some((child) => {
    if (child === element || hasSkippedAncestor(child) || !isVisibleElement(child)) {
      return false;
    }

    return isMeaningfulText(visibleTextFromElement(child));
  });
}

function hasAcceptedRelation(
  element: HTMLElement,
  accepted: TextBlockEntry[]
): boolean {
  return accepted.some(
    (entry) => entry.element.contains(element) || element.contains(entry.element)
  );
}

function createEntry(
  element: HTMLElement,
  index: number,
  text: string
): TextBlockEntry {
  return {
    id: `t-${index}`,
    element,
    text: text.length > MAX_TEXT_LENGTH ? `${text.slice(0, MAX_TEXT_LENGTH)}...` : text,
    placement: APPEND_TRANSLATION_TAGS.has(element.tagName) ? "append" : "after"
  };
}

function sortEntriesByDomOrder(entries: TextBlockEntry[]): TextBlockEntry[] {
  return [...entries].sort((left, right) => {
    const position = left.element.compareDocumentPosition(right.element);
    return position & Node.DOCUMENT_POSITION_PRECEDING ? 1 : -1;
  });
}

export function collectTranslatableBlocks(
  root: ParentNode = document.body
): TextBlockEntry[] {
  const accepted: TextBlockEntry[] = [];
  let index = 0;

  const textBlocks = Array.from(root.querySelectorAll(TEXT_BLOCK_SELECTOR));
  for (const element of textBlocks) {
    if (
      accepted.length >= MAX_TEXT_ITEMS ||
      !(element instanceof HTMLElement) ||
      isSkippedElement(element) ||
      hasSkippedAncestor(element) ||
      !isVisibleElement(element) ||
      hasMeaningfulTextBlockDescendant(element) ||
      hasAcceptedRelation(element, accepted)
    ) {
      continue;
    }

    const text = visibleTextFromElement(element);
    if (!isMeaningfulText(text) || !shouldTranslatePageText(text)) {
      continue;
    }

    index += 1;
    accepted.push(createEntry(element, index, text));
  }

  const regions = Array.from(root.querySelectorAll(REGION_SELECTOR)).reverse();
  for (const element of regions) {
    if (
      accepted.length >= MAX_TEXT_ITEMS ||
      !(element instanceof HTMLElement) ||
      isSkippedElement(element) ||
      hasSkippedAncestor(element) ||
      !isVisibleElement(element) ||
      hasMeaningfulTextBlockDescendant(element) ||
      hasAcceptedRelation(element, accepted)
    ) {
      continue;
    }

    const text = visibleTextFromElement(element);
    if (!isMeaningfulRegionText(text) || !shouldTranslatePageText(text)) {
      continue;
    }

    index += 1;
    accepted.push(createEntry(element, index, text));
  }

  return sortEntriesByDomOrder(accepted).map((entry, sortedIndex) => ({
    ...entry,
    id: `t-${sortedIndex + 1}`
  }));
}

export function isSingleEnglishWord(text: string): boolean {
  return /^[A-Za-z][A-Za-z'-]{0,48}$/.test(text.trim());
}
