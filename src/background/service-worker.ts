import {
  getSettings,
  saveSettings,
  toPublicSettings
} from "../shared/settings";
import { failure, success } from "../shared/messages";
import type { RuntimeMessage, RuntimeResponse } from "../shared/types";
import { lookupWord, translatePageItems, translateSelection } from "./deepseek";
import { normalizeError, UserVisibleError } from "./errors";

const CONTEXT_MENU_TRANSLATE = "ai-translator-translate-selection";

export function isExtensionPageSender(sender: chrome.runtime.MessageSender): boolean {
  const senderUrl = sender.url ?? sender.origin ?? "";
  return senderUrl.startsWith(chrome.runtime.getURL(""));
}

export function isContentScriptSender(sender: chrome.runtime.MessageSender): boolean {
  return Boolean(sender.tab) && !isExtensionPageSender(sender);
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: CONTEXT_MENU_TRANSLATE,
      title: "翻译选中文本",
      contexts: ["selection"]
    });
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== CONTEXT_MENU_TRANSLATE || !tab?.id || !info.selectionText) {
    return;
  }

  chrome.tabs.sendMessage(tab.id, {
    type: "TRANSLATE_SELECTION",
    text: info.selectionText
  } satisfies RuntimeMessage);
});

async function handleMessage(
  message: RuntimeMessage,
  sender: chrome.runtime.MessageSender
): Promise<RuntimeResponse<unknown>> {
  switch (message.type) {
    case "GET_SETTINGS": {
      const settings = await getSettings();
      return success(isContentScriptSender(sender) ? toPublicSettings(settings) : settings);
    }

    case "SAVE_SETTINGS": {
      if (isContentScriptSender(sender)) {
        throw new UserVisibleError("FORBIDDEN", "网页不能修改扩展设置。");
      }

      const settings = await saveSettings(message.settings);
      return success(settings);
    }

    case "TRANSLATE_PAGE": {
      if (!message.items) {
        throw new UserVisibleError("INVALID_REQUEST", "缺少页面文本。");
      }

      const settings = await getSettings();
      return success(await translatePageItems(settings, message.items));
    }

    case "TRANSLATE_SELECTION": {
      const settings = await getSettings();
      return success(await translateSelection(settings, message.text));
    }

    case "LOOKUP_WORD": {
      const settings = await getSettings();
      return success(await lookupWord(settings, message.word));
    }

    case "RESTORE_PAGE":
      return success({ restored: true });

    default:
      return failure("UNKNOWN_MESSAGE", "未知请求。");
  }
}

chrome.runtime.onMessage.addListener((message: RuntimeMessage, sender, sendResponse) => {
  handleMessage(message, sender)
    .then(sendResponse)
    .catch((error: unknown) => {
      const normalized = normalizeError(error);
      sendResponse(failure(normalized.code, normalized.message));
    });

  return true;
});
