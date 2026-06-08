import { cacheKey, getCachedValue, setCachedValue } from "./cache";
import { UserVisibleError } from "./errors";
import type {
  ExtensionSettings,
  PageTranslationResponse,
  SelectionTranslationResponse,
  TextItem,
  WordLookupResponse
} from "../shared/types";

interface DeepSeekChoice {
  message?: {
    content?: string | null;
  };
}

interface DeepSeekResponse {
  choices?: DeepSeekChoice[];
  error?: {
    message?: string;
  };
}

const REQUEST_TIMEOUT_MS = 45_000;
const PAGE_BATCH_ITEM_LIMIT = 24;
const PAGE_BATCH_CHAR_LIMIT = 3_600;

export function parseJsonContent<T>(content: string): T {
  const trimmed = content.trim();

  try {
    return JSON.parse(trimmed) as T;
  } catch {
    const match = trimmed.match(/\{[\s\S]*\}/);
    if (!match) {
      throw new UserVisibleError(
        "INVALID_AI_RESPONSE",
        "AI 返回了无法解析的内容。"
      );
    }

    return JSON.parse(match[0]) as T;
  }
}

function ensureConfigured(settings: ExtensionSettings): void {
  if (!settings.apiKey.trim()) {
    throw new UserVisibleError("NO_API_KEY", "请先在扩展设置中填写 DeepSeek API Key。");
  }

  if (!settings.baseUrl.trim()) {
    throw new UserVisibleError("INVALID_SETTINGS", "请填写 DeepSeek API Endpoint。");
  }

  if (!settings.model.trim()) {
    throw new UserVisibleError("INVALID_SETTINGS", "请填写 DeepSeek 模型名称。");
  }
}

async function requestJson<T>(
  settings: ExtensionSettings,
  messages: Array<{ role: "system" | "user"; content: string }>,
  maxTokens: number
): Promise<T> {
  ensureConfigured(settings);

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(settings.baseUrl, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${settings.apiKey}`
      },
      body: JSON.stringify({
        model: settings.model,
        messages,
        response_format: { type: "json_object" },
        thinking: { type: "disabled" },
        temperature: 0.2,
        max_tokens: maxTokens
      })
    });

    const raw = (await response.json().catch(() => ({}))) as DeepSeekResponse;

    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        throw new UserVisibleError("AUTH_FAILED", "API Key 无效或没有访问权限。");
      }

      if (response.status === 429) {
        throw new UserVisibleError("RATE_LIMITED", "请求过于频繁，请稍后再试。");
      }

      throw new UserVisibleError(
        "API_ERROR",
        raw.error?.message ?? `DeepSeek 请求失败，状态码 ${response.status}。`
      );
    }

    const content = raw.choices?.[0]?.message?.content;
    if (!content) {
      throw new UserVisibleError("EMPTY_AI_RESPONSE", "AI 没有返回可用内容。");
    }

    return parseJsonContent<T>(content);
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new UserVisibleError("REQUEST_TIMEOUT", "请求超时，请稍后重试。");
    }

    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}

function chunkPageItems(items: TextItem[]): TextItem[][] {
  const batches: TextItem[][] = [];
  let current: TextItem[] = [];
  let charCount = 0;

  for (const item of items) {
    const nextCount = charCount + item.text.length;
    const shouldStartNext =
      current.length >= PAGE_BATCH_ITEM_LIMIT || nextCount > PAGE_BATCH_CHAR_LIMIT;

    if (current.length > 0 && shouldStartNext) {
      batches.push(current);
      current = [];
      charCount = 0;
    }

    current.push(item);
    charCount += item.text.length;
  }

  if (current.length > 0) {
    batches.push(current);
  }

  return batches;
}

export async function translatePageItems(
  settings: ExtensionSettings,
  items: TextItem[]
): Promise<PageTranslationResponse> {
  if (items.length === 0) {
    return { items: [] };
  }

  const translations = [];
  const batches = chunkPageItems(items);

  for (const batch of batches) {
    const joinedText = batch.map((item) => `${item.id}\n${item.text}`).join("\n\n");
    const key = cacheKey("page", settings.targetLanguage, joinedText);

    if (settings.cacheEnabled) {
      const cached = await getCachedValue<PageTranslationResponse>(key);
      if (cached) {
        translations.push(...cached.items);
        continue;
      }
    }

    const result = await requestJson<PageTranslationResponse>(
      settings,
      [
        {
          role: "system",
          content:
            "You are a precise translation engine. Return only valid JSON. Translate English text into Simplified Chinese. Preserve existing Chinese, numbers, dates, versions, percentages, units, URLs, code-like tokens, and placeholders exactly. Do not include Markdown."
        },
        {
          role: "user",
          content: `Return exactly {"items":[{"id":"...","translation":"..."}]}. Translate each item's text while preserving the id. Items JSON: ${JSON.stringify(batch)}`
        }
      ],
      3_000
    );

    if (!Array.isArray(result.items)) {
      throw new UserVisibleError("INVALID_AI_RESPONSE", "AI 返回的页面翻译结构不完整。");
    }

    const validResult = {
      items: result.items
        .filter((item) => typeof item.id === "string")
        .map((item) => ({
          id: item.id,
          translation: String(item.translation ?? "")
        }))
    };

    if (settings.cacheEnabled) {
      await setCachedValue(key, validResult);
    }

    translations.push(...validResult.items);
  }

  return { items: translations };
}

export async function translateSelection(
  settings: ExtensionSettings,
  text: string
): Promise<SelectionTranslationResponse> {
  const normalized = text.trim();
  const key = cacheKey("selection", settings.targetLanguage, normalized);

  if (settings.cacheEnabled) {
    const cached = await getCachedValue<SelectionTranslationResponse>(key);
    if (cached) {
      return cached;
    }
  }

  const result = await requestJson<SelectionTranslationResponse>(
    settings,
    [
      {
        role: "system",
        content:
          "You are a concise translation engine. Return only valid JSON. Translate selected text into Simplified Chinese."
      },
      {
        role: "user",
        content: `Return exactly {"translation":"...","detectedLanguage":"..."}. Text: ${JSON.stringify(normalized)}`
      }
    ],
    700
  );

  if (typeof result.translation !== "string") {
    throw new UserVisibleError("INVALID_AI_RESPONSE", "AI 返回的划词翻译结构不完整。");
  }

  const validResult = {
    translation: String(result.translation ?? ""),
    detectedLanguage: String(result.detectedLanguage ?? "")
  };

  if (settings.cacheEnabled) {
    await setCachedValue(key, validResult);
  }

  return validResult;
}

export async function lookupWord(
  settings: ExtensionSettings,
  word: string
): Promise<WordLookupResponse> {
  const normalized = word.trim();
  const key = cacheKey("word", settings.targetLanguage, normalized.toLowerCase());

  if (settings.cacheEnabled) {
    const cached = await getCachedValue<WordLookupResponse>(key);
    if (cached) {
      return cached;
    }
  }

  const result = await requestJson<WordLookupResponse>(
    settings,
    [
      {
        role: "system",
        content:
          "You are an English dictionary and translation engine. Return only valid JSON. Provide IPA in slash notation when available."
      },
      {
        role: "user",
        content: `Return exactly {"translation":"简短中文释义","ipaUS":"/.../","ipaUK":"/.../","partOfSpeech":"..."}. English word: ${JSON.stringify(normalized)}`
      }
    ],
    500
  );

  if (typeof result.translation !== "string") {
    throw new UserVisibleError("INVALID_AI_RESPONSE", "AI 返回的单词查询结构不完整。");
  }

  const validResult = {
    translation: String(result.translation ?? ""),
    ipaUS: String(result.ipaUS ?? ""),
    ipaUK: String(result.ipaUK ?? ""),
    partOfSpeech: String(result.partOfSpeech ?? "")
  };

  if (settings.cacheEnabled) {
    await setCachedValue(key, validResult);
  }

  return validResult;
}
