import {
  CheckCircle2,
  KeyRound,
  Languages,
  Loader2,
  Save,
  ServerCog
} from "lucide-react";
import { useEffect, useState } from "react";
import { DEFAULT_SETTINGS } from "../shared/settings";
import type {
  ExtensionSettings,
  RuntimeMessage,
  RuntimeResponse,
  SelectionTranslationResponse
} from "../shared/types";

type NoticeKind = "idle" | "success" | "error";

interface Notice {
  kind: NoticeKind;
  text: string;
}

function isSuccess<T>(
  response: RuntimeResponse<T> | undefined
): response is { ok: true; data: T } {
  return Boolean(response?.ok);
}

async function sendRuntimeMessage<T>(message: RuntimeMessage): Promise<T> {
  const response = (await chrome.runtime.sendMessage(message)) as RuntimeResponse<T>;

  if (!isSuccess(response)) {
    throw new Error(response?.error.message ?? "请求失败。");
  }

  return response.data;
}

export function OptionsApp() {
  const [settings, setSettings] = useState<ExtensionSettings>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [notice, setNotice] = useState<Notice>({
    kind: "idle",
    text: ""
  });

  useEffect(() => {
    sendRuntimeMessage<ExtensionSettings>({ type: "GET_SETTINGS" })
      .then(setSettings)
      .catch((error) =>
        setNotice({
          kind: "error",
          text: error instanceof Error ? error.message : "读取设置失败。"
        })
      )
      .finally(() => setLoading(false));
  }, []);

  function updateSettings(patch: Partial<ExtensionSettings>) {
    setSettings((current) => ({ ...current, ...patch }));
  }

  async function save() {
    setSaving(true);
    setNotice({ kind: "idle", text: "" });

    try {
      const saved = await sendRuntimeMessage<ExtensionSettings>({
        type: "SAVE_SETTINGS",
        settings
      });
      setSettings(saved);
      setNotice({ kind: "success", text: "设置已保存" });
    } catch (error) {
      setNotice({
        kind: "error",
        text: error instanceof Error ? error.message : "保存失败。"
      });
    } finally {
      setSaving(false);
    }
  }

  async function saveAndTest() {
    setTesting(true);
    setNotice({ kind: "idle", text: "" });

    try {
      const saved = await sendRuntimeMessage<ExtensionSettings>({
        type: "SAVE_SETTINGS",
        settings
      });
      setSettings(saved);

      const result = await sendRuntimeMessage<SelectionTranslationResponse>({
        type: "TRANSLATE_SELECTION",
        text: "Hello, world."
      });
      setNotice({ kind: "success", text: `连接正常：${result.translation}` });
    } catch (error) {
      setNotice({
        kind: "error",
        text: error instanceof Error ? error.message : "连接测试失败。"
      });
    } finally {
      setTesting(false);
    }
  }

  return (
    <main className="options-shell">
      <header className="options-header">
        <div>
          <p className="eyebrow">Chrome MV3</p>
          <h1>AI 双语翻译助手设置</h1>
        </div>
        <span className="header-badge">
          <Languages aria-hidden="true" size={18} />
          简体中文
        </span>
      </header>

      <section className="settings-panel" aria-busy={loading}>
        <div className="section-title">
          <KeyRound aria-hidden="true" size={19} />
          <h2>DeepSeek API</h2>
        </div>

        <label className="field">
          <span>API Key</span>
          <input
            type="password"
            value={settings.apiKey}
            autoComplete="off"
            placeholder="sk-..."
            onChange={(event) => updateSettings({ apiKey: event.target.value })}
          />
        </label>

        <label className="field">
          <span>API Endpoint</span>
          <input
            type="url"
            value={settings.baseUrl}
            onChange={(event) => updateSettings({ baseUrl: event.target.value })}
          />
        </label>

        <label className="field">
          <span>Model</span>
          <input
            type="text"
            value={settings.model}
            onChange={(event) => updateSettings({ model: event.target.value })}
          />
        </label>
      </section>

      <section className="settings-panel">
        <div className="section-title">
          <ServerCog aria-hidden="true" size={19} />
          <h2>行为</h2>
        </div>

        <label className="toggle-row">
          <span>
            <strong>划词翻译</strong>
            <small>选中文字后显示浮窗</small>
          </span>
          <input
            type="checkbox"
            checked={settings.selectionEnabled}
            onChange={(event) => updateSettings({ selectionEnabled: event.target.checked })}
          />
        </label>

        <label className="toggle-row">
          <span>
            <strong>翻译缓存</strong>
            <small>减少重复请求</small>
          </span>
          <input
            type="checkbox"
            checked={settings.cacheEnabled}
            onChange={(event) => updateSettings({ cacheEnabled: event.target.checked })}
          />
        </label>
      </section>

      <div className="button-row">
        <button className="save-button" type="button" disabled={saving} onClick={save}>
          {saving ? <Loader2 className="spin" aria-hidden="true" size={18} /> : <Save aria-hidden="true" size={18} />}
          保存
        </button>
        <button className="test-button" type="button" disabled={testing} onClick={saveAndTest}>
          {testing ? <Loader2 className="spin" aria-hidden="true" size={18} /> : <CheckCircle2 aria-hidden="true" size={18} />}
          保存并测试
        </button>
      </div>

      {notice.text ? (
        <p className="notice" data-kind={notice.kind}>
          {notice.text}
        </p>
      ) : null}
    </main>
  );
}
