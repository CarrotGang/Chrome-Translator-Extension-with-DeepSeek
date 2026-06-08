export type Provider = "deepseek";
export type TargetLanguage = "zh-CN";
export type PageMode = "bilingual";

export interface ExtensionSettings {
  apiKey: string;
  provider: Provider;
  baseUrl: string;
  model: string;
  targetLanguage: TargetLanguage;
  pageMode: PageMode;
  selectionEnabled: boolean;
  cacheEnabled: boolean;
}

export interface PublicSettings extends Omit<ExtensionSettings, "apiKey"> {
  apiKeyConfigured: boolean;
}

export interface TextItem {
  id: string;
  text: string;
}

export interface PageTranslationItem {
  id: string;
  translation: string;
}

export interface PageTranslationResponse {
  items: PageTranslationItem[];
}

export interface SelectionTranslationResponse {
  translation: string;
  detectedLanguage: string;
}

export interface WordLookupResponse {
  translation: string;
  ipaUS: string;
  ipaUK: string;
  partOfSpeech: string;
}

export interface RuntimeSuccess<T> {
  ok: true;
  data: T;
}

export interface RuntimeFailure {
  ok: false;
  error: {
    code: string;
    message: string;
  };
}

export type RuntimeResponse<T> = RuntimeSuccess<T> | RuntimeFailure;

export type RuntimeMessage =
  | { type: "TRANSLATE_PAGE"; items?: TextItem[] }
  | { type: "RESTORE_PAGE" }
  | { type: "TRANSLATE_SELECTION"; text: string }
  | { type: "LOOKUP_WORD"; word: string }
  | { type: "GET_SETTINGS" }
  | { type: "SAVE_SETTINGS"; settings: Partial<ExtensionSettings> };
