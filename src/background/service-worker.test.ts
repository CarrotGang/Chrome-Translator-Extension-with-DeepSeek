import { describe, expect, it } from "vitest";
import { isContentScriptSender, isExtensionPageSender } from "./service-worker";

describe("service worker sender detection", () => {
  it("allows extension options pages even when Chrome reports a tab", () => {
    const sender = {
      tab: { id: 12 },
      url: "chrome-extension://test-extension/options.html"
    } as chrome.runtime.MessageSender;

    expect(isExtensionPageSender(sender)).toBe(true);
    expect(isContentScriptSender(sender)).toBe(false);
  });

  it("treats normal web page senders as content scripts", () => {
    const sender = {
      tab: { id: 12 },
      url: "https://example.com/article"
    } as chrome.runtime.MessageSender;

    expect(isExtensionPageSender(sender)).toBe(false);
    expect(isContentScriptSender(sender)).toBe(true);
  });
});
