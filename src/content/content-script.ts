import {
  collectTranslatableBlocks,
  isSingleEnglishWord,
  normalizeText,
  type TextBlockEntry
} from "./dom";
import type {
  PageTranslationResponse,
  PublicSettings,
  RuntimeMessage,
  RuntimeResponse,
  SelectionTranslationResponse,
  TextItem,
  WordLookupResponse
} from "../shared/types";

interface TranslationState {
  entries: TextBlockEntry[];
  insertedElements: HTMLElement[];
  selectionEnabled: boolean;
  pageTranslating: boolean;
  pageTranslated: boolean;
  lastSelectionText: string;
  lastSelectionRect: DOMRect | null;
}

const state: TranslationState = {
  entries: [],
  insertedElements: [],
  selectionEnabled: true,
  pageTranslating: false,
  pageTranslated: false,
  lastSelectionText: "",
  lastSelectionRect: null
};

const PAGE_STYLE_ID = "ai-translator-page-style";
const UI_ROOT_ID = "ai-translator-shadow-host";
const SHADOW_STYLE_ID = "ai-translator-shadow-style";
const MAX_SELECTION_LENGTH = 1_000;
const CONTENT_SCRIPT_READY_KEY = "__aiTranslatorContentScriptReady";
const CONTENT_SCRIPT_READY_VERSION = "2026-06-08-block-ui-v4";

const contentScriptRegistry = globalThis as typeof globalThis & {
  [CONTENT_SCRIPT_READY_KEY]?: string;
};

function isSuccess<T>(
  response: RuntimeResponse<T> | undefined
): response is { ok: true; data: T } {
  return Boolean(response?.ok);
}

function isWordLookupResponse(
  result: SelectionTranslationResponse | WordLookupResponse
): result is WordLookupResponse {
  return "ipaUS" in result || "ipaUK" in result || "partOfSpeech" in result;
}

async function sendRuntimeMessage<T>(message: RuntimeMessage): Promise<T> {
  const response = (await chrome.runtime.sendMessage(message)) as RuntimeResponse<T>;

  if (!isSuccess(response)) {
    throw new Error(response?.error.message ?? "请求失败，请稍后重试。");
  }

  return response.data;
}

function ensurePageStyles(): void {
  let style = document.getElementById(PAGE_STYLE_ID) as HTMLStyleElement | null;
  if (!style) {
    style = document.createElement("style");
    style.id = PAGE_STYLE_ID;
    document.documentElement.appendChild(style);
  }

  style.textContent = `
    [data-ai-translator-translation="true"] {
      display: block !important;
      box-sizing: border-box !important;
      clear: both !important;
      max-width: min(760px, 100%) !important;
      margin: 0.6em 0 0.9em !important;
      padding: 10px 12px 11px !important;
      color: #172026 !important;
      background: rgba(248, 252, 251, 0.98) !important;
      border: 1px solid rgba(20, 184, 166, 0.28) !important;
      border-left: 3px solid #0f766e !important;
      border-radius: 8px !important;
      box-shadow: 0 6px 18px rgba(15, 23, 42, 0.08) !important;
      font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif !important;
      font-size: 14px !important;
      font-style: normal !important;
      font-weight: 400 !important;
      letter-spacing: 0 !important;
      line-height: 1.68 !important;
      overflow-wrap: anywhere !important;
      text-align: left !important;
      white-space: pre-wrap !important;
    }

    [data-ai-translator-translation="true"][data-ai-translator-placement="append"] {
      margin-top: 0.5em !important;
      margin-bottom: 0.25em !important;
    }

    [data-ai-translator-body="true"] {
      display: block !important;
    }
  `;
}

function createShadowRoot(): ShadowRoot {
  const existing = document.getElementById(UI_ROOT_ID);
  if (existing?.shadowRoot) {
    syncShadowStyles(existing.shadowRoot);
    return existing.shadowRoot;
  }

  const host = document.createElement("div");
  host.id = UI_ROOT_ID;
  host.dataset.aiTranslatorRoot = "true";
  document.documentElement.appendChild(host);

  const shadow = host.attachShadow({ mode: "open" });
  syncShadowStyles(shadow);
  return shadow;
}

function syncShadowStyles(shadow: ShadowRoot): void {
  let style = shadow.querySelector<HTMLStyleElement>(`#${SHADOW_STYLE_ID}`);
  if (!style) {
    shadow.querySelectorAll("style").forEach((oldStyle) => oldStyle.remove());
    style = document.createElement("style");
    style.id = SHADOW_STYLE_ID;
    shadow.prepend(style);
  }

  style.textContent = `
    :host {
      all: initial;
      color-scheme: light;
      font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }

    .toast,
    .bubble {
      position: fixed;
      z-index: 2147483647;
      box-sizing: border-box;
      color: #172026;
      background: #ffffff;
      border: 1px solid rgba(23, 32, 38, 0.12);
      border-radius: 8px;
      box-shadow: 0 18px 45px rgba(15, 23, 42, 0.18);
      font-family: inherit;
      letter-spacing: 0;
    }

    .toast {
      right: 18px;
      top: 18px;
      max-width: min(360px, calc(100vw - 36px));
      padding: 12px 14px;
      border-left: 4px solid #0ea5e9;
      font-size: 13px;
      line-height: 1.5;
    }

    .toast[data-tone="error"] {
      border-left-color: #ef4444;
    }

    .toast[data-tone="success"] {
      border-left-color: #16a34a;
    }

    .toast-row {
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .spinner {
      width: 14px;
      height: 14px;
      border: 2px solid rgba(14, 165, 233, 0.22);
      border-top-color: #0284c7;
      border-radius: 999px;
      animation: spin 0.82s linear infinite;
      flex: 0 0 auto;
    }

    .bubble {
      width: min(340px, calc(100vw - 24px));
      padding: 12px;
      font-size: 13px;
      line-height: 1.55;
    }

    .bubble-title {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 7px;
      color: #536471;
      font-size: 12px;
    }

    .bubble-word {
      font-weight: 700;
      color: #111827;
      overflow-wrap: anywhere;
    }

    .bubble-ipa {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin: 6px 0 7px;
      color: #475569;
      font-size: 12px;
    }

    .bubble-body {
      color: #172026;
      overflow-wrap: anywhere;
      white-space: pre-wrap;
    }

    .bubble-actions {
      display: flex;
      justify-content: flex-end;
      gap: 6px;
      margin-top: 10px;
    }

    .bubble-button {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 32px;
      height: 30px;
      border: 1px solid rgba(15, 23, 42, 0.12);
      border-radius: 7px;
      background: #f8fafc;
      color: #0f172a;
      cursor: pointer;
      font-family: inherit;
      font-size: 12px;
      line-height: 1;
    }

    .bubble-button:hover {
      background: #eef6ff;
      border-color: rgba(14, 116, 144, 0.26);
    }

    .page-translate-button {
      position: fixed;
      right: 16px;
      top: 52%;
      z-index: 2147483646;
      box-sizing: border-box;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 40px;
      height: 40px;
      padding: 0;
      border: 1px solid rgba(15, 118, 110, 0.32);
      border-radius: 999px;
      background: #0f766e;
      color: #ffffff;
      box-shadow: 0 12px 26px rgba(15, 23, 42, 0.22);
      cursor: pointer;
      font-family: inherit;
      font-size: 14px;
      font-weight: 800;
      line-height: 1;
      letter-spacing: 0;
      transform: translateY(-50%);
      transition:
        background 0.18s ease,
        box-shadow 0.18s ease,
        transform 0.18s ease;
    }

    .page-translate-button:hover {
      background: #115e59;
      box-shadow: 0 14px 32px rgba(15, 23, 42, 0.28);
      transform: translateY(-50%) translateX(-1px);
    }

    .page-translate-button[data-translated="true"] {
      background: #334155;
      border-color: rgba(51, 65, 85, 0.28);
    }

    .page-translate-button[data-translated="true"]:hover {
      background: #1e293b;
    }

    .page-translate-button:disabled {
      cursor: wait;
      opacity: 0.76;
    }

    .page-translate-button[data-busy="true"]::before {
      content: "";
      width: 16px;
      height: 16px;
      border: 2px solid rgba(255, 255, 255, 0.38);
      border-top-color: #ffffff;
      border-radius: 999px;
      animation: spin 0.82s linear infinite;
    }

    .page-translate-button[data-busy="true"] .page-translate-label {
      display: none;
    }

    .close {
      width: 26px;
      min-width: 26px;
      height: 26px;
      border: 0;
      background: transparent;
      color: #64748b;
    }

    @keyframes spin {
      to {
        transform: rotate(360deg);
      }
    }

    @media (max-width: 640px) {
      .page-translate-button {
        right: 14px;
        top: auto;
        bottom: 84px;
        width: 38px;
        height: 38px;
        border-radius: 999px;
        transform: none;
      }

      .page-translate-button:hover {
        transform: translateY(-2px);
      }
    }
  `;
}

function syncFloatingTranslateButtonState(): void {
  const button = createShadowRoot().querySelector<HTMLButtonElement>(
    ".page-translate-button"
  );

  if (!button) {
    return;
  }

  const label = button.querySelector<HTMLElement>(".page-translate-label");
  button.disabled = state.pageTranslating;
  button.dataset.busy = String(state.pageTranslating);
  button.dataset.translated = String(state.pageTranslated);
  button.title = state.pageTranslating
    ? "正在翻译页面"
    : state.pageTranslated
      ? "恢复原文"
      : "翻译整个页面";

  if (label) {
    label.textContent = state.pageTranslated ? "原" : "译";
  }
}

function ensureFloatingTranslateButton(): void {
  const shadow = createShadowRoot();
  shadow.querySelector(".page-translate-button")?.remove();

  const button = document.createElement("button");
  button.className = "page-translate-button";
  button.type = "button";
  button.dataset.busy = "false";
  button.dataset.translated = "false";

  const label = document.createElement("span");
  label.className = "page-translate-label";
  label.textContent = "译";
  button.appendChild(label);

  button.addEventListener("click", () => {
    if (state.pageTranslating) {
      return;
    }

    if (state.pageTranslated) {
      restorePage();
      return;
    }

    translatePage().catch((error: unknown) => {
      showToast(error instanceof Error ? error.message : "页面翻译失败。", "error");
    });
  });

  shadow.appendChild(button);
  syncFloatingTranslateButtonState();
}

function showToast(message: string, tone: "info" | "success" | "error" = "info"): void {
  const shadow = createShadowRoot();
  shadow.querySelector(".toast")?.remove();

  const toast = document.createElement("div");
  toast.className = "toast";
  toast.dataset.tone = tone;

  const row = document.createElement("div");
  row.className = "toast-row";
  if (tone === "info") {
    const spinner = document.createElement("span");
    spinner.className = "spinner";
    row.appendChild(spinner);
  }

  const text = document.createElement("span");
  text.textContent = message;
  row.appendChild(text);
  toast.appendChild(row);
  shadow.appendChild(toast);

  if (tone !== "info") {
    window.setTimeout(() => toast.remove(), 4_500);
  }
}

function removeBubble(): void {
  createShadowRoot().querySelector(".bubble")?.remove();
}

function placeBubble(element: HTMLElement, rect: DOMRect | null): void {
  const margin = 12;
  const bubbleWidth = Math.min(340, window.innerWidth - margin * 2);
  const maxLeft = Math.max(margin, window.innerWidth - margin - bubbleWidth);
  const fallbackTop = Math.min(120, window.innerHeight - 80);
  const top = rect ? rect.bottom + margin : fallbackTop;
  const left = rect ? rect.left : margin;

  const safeLeft = Math.min(Math.max(margin, left), maxLeft);
  const safeTop = Math.min(Math.max(margin, top), window.innerHeight - margin - 80);

  element.style.left = `${safeLeft}px`;
  element.style.top = `${safeTop}px`;
}

function showLoadingBubble(text: string, rect: DOMRect | null): void {
  const shadow = createShadowRoot();
  removeBubble();

  const bubble = document.createElement("div");
  bubble.className = "bubble";
  placeBubble(bubble, rect);

  const title = document.createElement("div");
  title.className = "bubble-title";

  const word = document.createElement("span");
  word.className = "bubble-word";
  word.textContent = text;

  const close = document.createElement("button");
  close.className = "bubble-button close";
  close.type = "button";
  close.textContent = "×";
  close.title = "关闭";
  close.addEventListener("click", removeBubble);

  title.append(word, close);

  const body = document.createElement("div");
  body.className = "toast-row";
  const spinner = document.createElement("span");
  spinner.className = "spinner";
  const loading = document.createElement("span");
  loading.textContent = "正在翻译";
  body.append(spinner, loading);

  bubble.append(title, body);
  shadow.appendChild(bubble);
}

function showSelectionResult(
  sourceText: string,
  result: SelectionTranslationResponse | WordLookupResponse,
  rect: DOMRect | null
): void {
  const shadow = createShadowRoot();
  removeBubble();

  const bubble = document.createElement("div");
  bubble.className = "bubble";
  placeBubble(bubble, rect);

  const title = document.createElement("div");
  title.className = "bubble-title";

  const source = document.createElement("span");
  source.className = "bubble-word";
  source.textContent = sourceText;

  const close = document.createElement("button");
  close.className = "bubble-button close";
  close.type = "button";
  close.textContent = "×";
  close.title = "关闭";
  close.addEventListener("click", removeBubble);

  title.append(source, close);
  bubble.appendChild(title);

  if (isWordLookupResponse(result)) {
    const ipa = document.createElement("div");
    ipa.className = "bubble-ipa";
    if (result.ipaUS) {
      const us = document.createElement("span");
      us.textContent = `US ${result.ipaUS}`;
      ipa.appendChild(us);
    }
    if (result.ipaUK) {
      const uk = document.createElement("span");
      uk.textContent = `UK ${result.ipaUK}`;
      ipa.appendChild(uk);
    }
    if (result.partOfSpeech) {
      const pos = document.createElement("span");
      pos.textContent = result.partOfSpeech;
      ipa.appendChild(pos);
    }
    bubble.appendChild(ipa);
  }

  const body = document.createElement("div");
  body.className = "bubble-body";
  body.textContent = result.translation;
  bubble.appendChild(body);

  const actions = document.createElement("div");
  actions.className = "bubble-actions";

  if ("speechSynthesis" in window && isSingleEnglishWord(sourceText)) {
    const speak = document.createElement("button");
    speak.className = "bubble-button";
    speak.type = "button";
    speak.textContent = "朗读";
    speak.title = "朗读单词";
    speak.addEventListener("click", () => {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(sourceText);
      utterance.lang = "en-US";
      window.speechSynthesis.speak(utterance);
    });
    actions.appendChild(speak);
  }

  const options = document.createElement("button");
  options.className = "bubble-button";
  options.type = "button";
  options.textContent = "设置";
  options.title = "打开设置";
  options.addEventListener("click", () => chrome.runtime.openOptionsPage());
  actions.appendChild(options);

  bubble.appendChild(actions);
  shadow.appendChild(bubble);
}

function showSelectionError(message: string, rect: DOMRect | null): void {
  const shadow = createShadowRoot();
  removeBubble();

  const bubble = document.createElement("div");
  bubble.className = "bubble";
  placeBubble(bubble, rect);

  const body = document.createElement("div");
  body.className = "bubble-body";
  body.textContent = message;
  bubble.appendChild(body);

  const actions = document.createElement("div");
  actions.className = "bubble-actions";

  const options = document.createElement("button");
  options.className = "bubble-button";
  options.type = "button";
  options.textContent = "设置";
  options.addEventListener("click", () => chrome.runtime.openOptionsPage());

  const close = document.createElement("button");
  close.className = "bubble-button";
  close.type = "button";
  close.textContent = "关闭";
  close.addEventListener("click", removeBubble);

  actions.append(options, close);
  bubble.appendChild(actions);
  shadow.appendChild(bubble);
}

function restorePage(options: { silent?: boolean } = {}): void {
  for (const element of state.insertedElements) {
    element.remove();
  }

  state.entries = [];
  state.insertedElements = [];
  state.pageTranslated = false;
  syncFloatingTranslateButtonState();

  if (!options.silent) {
    showToast("已恢复原文", "success");
  }
}

function createTranslationElement(
  translation: string,
  placement: TextBlockEntry["placement"]
): HTMLElement {
  const wrapper = document.createElement("aside");
  wrapper.dataset.aiTranslatorTranslation = "true";
  wrapper.dataset.aiTranslatorPlacement = placement;
  wrapper.setAttribute("aria-label", "AI translation");

  const body = document.createElement("span");
  body.dataset.aiTranslatorBody = "true";
  body.textContent = translation;

  wrapper.appendChild(body);
  return wrapper;
}

function insertTranslations(entries: TextBlockEntry[], result: PageTranslationResponse): number {
  const translations = new Map(
    result.items.map((item) => [item.id, normalizeText(item.translation)])
  );
  let inserted = 0;

  ensurePageStyles();

  for (const entry of entries) {
    const translation = translations.get(entry.id);
    if (!translation) {
      continue;
    }

    const wrapper = createTranslationElement(translation, entry.placement);
    if (entry.placement === "append") {
      entry.element.appendChild(wrapper);
    } else {
      entry.element.insertAdjacentElement("afterend", wrapper);
    }

    state.insertedElements.push(wrapper);
    inserted += 1;
  }

  return inserted;
}

async function translatePage(): Promise<void> {
  if (state.pageTranslating) {
    showToast("页面正在翻译中");
    return;
  }

  state.pageTranslating = true;
  syncFloatingTranslateButtonState();

  try {
    restorePage({ silent: true });

    const entries = collectTranslatableBlocks(document.body);
    if (entries.length === 0) {
      showToast("当前页面没有可翻译文本", "error");
      return;
    }

    state.entries = entries;
    showToast(`正在翻译 ${entries.length} 段文本`);

    const items: TextItem[] = entries.map(({ id, text }) => ({ id, text }));
    const result = await sendRuntimeMessage<PageTranslationResponse>({
      type: "TRANSLATE_PAGE",
      items
    });

    const inserted = insertTranslations(entries, result);
    state.pageTranslated = inserted > 0;
    showToast(`已插入 ${inserted} 段翻译`, "success");
  } finally {
    state.pageTranslating = false;
    syncFloatingTranslateButtonState();
  }
}

async function translateSelectionText(text: string, rect: DOMRect | null): Promise<void> {
  const normalized = normalizeText(text).slice(0, MAX_SELECTION_LENGTH);
  if (!normalized) {
    return;
  }

  showLoadingBubble(normalized, rect);

  try {
    const result = isSingleEnglishWord(normalized)
      ? await sendRuntimeMessage<WordLookupResponse>({
          type: "LOOKUP_WORD",
          word: normalized
        })
      : await sendRuntimeMessage<SelectionTranslationResponse>({
          type: "TRANSLATE_SELECTION",
          text: normalized
        });

    showSelectionResult(normalized, result, rect);
  } catch (error) {
    showSelectionError(
      error instanceof Error ? error.message : "翻译失败，请稍后重试。",
      rect
    );
  }
}

function currentSelection(): { text: string; rect: DOMRect | null } {
  const selection = window.getSelection();
  const text = normalizeText(selection?.toString() ?? "");

  if (!selection || selection.rangeCount === 0 || !text) {
    return { text: "", rect: null };
  }

  const rect = selection.getRangeAt(0).getBoundingClientRect();
  return {
    text,
    rect: rect.width || rect.height ? rect : null
  };
}

function handleSelectionChanged(): void {
  if (!state.selectionEnabled) {
    return;
  }

  window.setTimeout(() => {
    const { text, rect } = currentSelection();

    if (
      !text ||
      text.length > MAX_SELECTION_LENGTH ||
      text === state.lastSelectionText ||
      text.startsWith("http")
    ) {
      return;
    }

    state.lastSelectionText = text;
    state.lastSelectionRect = rect;
    void translateSelectionText(text, rect);
  }, 160);
}

async function loadPublicSettings(): Promise<void> {
  try {
    const settings = await sendRuntimeMessage<PublicSettings>({ type: "GET_SETTINGS" });
    state.selectionEnabled = settings.selectionEnabled;
  } catch {
    state.selectionEnabled = true;
  }
}

if (contentScriptRegistry[CONTENT_SCRIPT_READY_KEY] !== CONTENT_SCRIPT_READY_VERSION) {
  contentScriptRegistry[CONTENT_SCRIPT_READY_KEY] = CONTENT_SCRIPT_READY_VERSION;

  ensureFloatingTranslateButton();
  void loadPublicSettings();

  document.addEventListener("mouseup", handleSelectionChanged);
  document.addEventListener("keyup", (event) => {
    if (event.key === "Shift" || event.key.startsWith("Arrow")) {
      handleSelectionChanged();
    }
  });
  document.addEventListener("mousedown", (event) => {
    const path = event.composedPath();
    const clickedInsideBubble = path.some(
      (item) => item instanceof HTMLElement && item.id === UI_ROOT_ID
    );

    if (!clickedInsideBubble) {
      removeBubble();
    }
  });

  chrome.runtime.onMessage.addListener((message: RuntimeMessage) => {
    if (message.type === "TRANSLATE_PAGE" && !message.items) {
      translatePage().catch((error: unknown) => {
        showToast(error instanceof Error ? error.message : "页面翻译失败。", "error");
      });
      return;
    }

    if (message.type === "RESTORE_PAGE") {
      restorePage();
      return;
    }

    if (message.type === "TRANSLATE_SELECTION" && message.text) {
      void translateSelectionText(message.text, state.lastSelectionRect);
    }
  });
}
