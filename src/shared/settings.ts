import type { ExtensionSettings, PublicSettings } from "./types";

const SETTINGS_KEY = "settings";

export const DEFAULT_SETTINGS: ExtensionSettings = {
  apiKey: "",
  provider: "deepseek",
  baseUrl: "https://api.deepseek.com/chat/completions",
  model: "deepseek-v4-flash",
  targetLanguage: "zh-CN",
  pageMode: "bilingual",
  selectionEnabled: true,
  cacheEnabled: true
};

export function mergeSettings(
  stored?: Partial<ExtensionSettings> | null
): ExtensionSettings {
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    provider: "deepseek",
    targetLanguage: "zh-CN",
    pageMode: "bilingual"
  };
}

export function toPublicSettings(settings: ExtensionSettings): PublicSettings {
  const { apiKey: _apiKey, ...publicSettings } = settings;
  return {
    ...publicSettings,
    apiKeyConfigured: settings.apiKey.trim().length > 0
  };
}

export async function getSettings(): Promise<ExtensionSettings> {
  const result = await chrome.storage.local.get(SETTINGS_KEY);
  return mergeSettings(result[SETTINGS_KEY] as Partial<ExtensionSettings> | undefined);
}

export async function saveSettings(
  patch: Partial<ExtensionSettings>
): Promise<ExtensionSettings> {
  const current = await getSettings();
  const next = mergeSettings({
    ...current,
    ...patch,
    apiKey: typeof patch.apiKey === "string" ? patch.apiKey.trim() : current.apiKey,
    baseUrl:
      typeof patch.baseUrl === "string"
        ? patch.baseUrl.trim().replace(/\/+$/, "")
        : current.baseUrl,
    model: typeof patch.model === "string" ? patch.model.trim() : current.model,
    selectionEnabled:
      typeof patch.selectionEnabled === "boolean"
        ? patch.selectionEnabled
        : current.selectionEnabled,
    cacheEnabled:
      typeof patch.cacheEnabled === "boolean"
        ? patch.cacheEnabled
        : current.cacheEnabled
  });

  await chrome.storage.local.set({ [SETTINGS_KEY]: next });
  return next;
}
