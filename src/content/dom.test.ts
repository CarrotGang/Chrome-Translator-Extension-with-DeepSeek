import { describe, expect, it } from "vitest";
import {
  collectTranslatableBlocks,
  isSingleEnglishWord,
  normalizeText,
  shouldTranslatePageText
} from "./dom";

describe("content DOM helpers", () => {
  it("normalizes repeated whitespace", () => {
    expect(normalizeText(" hello\n\n  world ")).toBe("hello world");
  });

  it("detects single English words", () => {
    expect(isSingleEnglishWord("translator")).toBe(true);
    expect(isSingleEnglishWord("two words")).toBe(false);
    expect(isSingleEnglishWord("中文")).toBe(false);
  });

  it("only sends Latin-letter page text to full-page translation", () => {
    expect(shouldTranslatePageText("123456")).toBe(false);
    expect(shouldTranslatePageText("这是中文内容")).toBe(false);
    expect(shouldTranslatePageText("这是中文内容 2026")).toBe(false);
    expect(shouldTranslatePageText("CUDA 12 improves performance")).toBe(true);
  });

  it("collects visible paragraph-level blocks while skipping controls, code, and extension nodes", () => {
    document.body.innerHTML = `
      <main>
        <p>Hello <a href="#">world</a> from a paragraph</p>
        <p style="display: none">Hidden text</p>
        <code>const nope = true</code>
        <input value="Skip me" />
        <div data-ai-translator-translation="true">Injected translation</div>
        <article><p>Readable article text</p></article>
      </main>
    `;

    const entries = collectTranslatableBlocks(document.body);
    expect(entries.map((entry) => entry.text)).toEqual([
      "Hello world from a paragraph",
      "Readable article text"
    ]);
    expect(entries.map((entry) => entry.placement)).toEqual(["after", "after"]);
  });

  it("falls back to card-like regions instead of translating individual inline spans", () => {
    document.body.innerHTML = `
      <main>
        <div class="card">
          <span>GPU memory bandwidth</span>
          <span>determines how quickly kernels can read data.</span>
        </div>
      </main>
    `;

    const entries = collectTranslatableBlocks(document.body);
    expect(entries).toHaveLength(1);
    expect(entries[0].text).toBe(
      "GPU memory bandwidth determines how quickly kernels can read data."
    );
  });

  it("appends translations inside list items and table cells", () => {
    document.body.innerHTML = `
      <ul><li>First readable list item</li></ul>
      <table><tbody><tr><td>Table cell explanation text</td></tr></tbody></table>
    `;

    const entries = collectTranslatableBlocks(document.body);
    expect(entries.map((entry) => entry.placement)).toEqual(["append", "append"]);
  });

  it("skips Chinese, Chinese plus numbers, and numeric-only full-page blocks", () => {
    document.body.innerHTML = `
      <main>
        <p>123456</p>
        <p>这是中文段落</p>
        <p>这是中文段落 2026</p>
        <p>GPU kernels improved by 25% in 2026.</p>
      </main>
    `;

    const entries = collectTranslatableBlocks(document.body);
    expect(entries.map((entry) => entry.text)).toEqual([
      "GPU kernels improved by 25% in 2026."
    ]);
  });
});
