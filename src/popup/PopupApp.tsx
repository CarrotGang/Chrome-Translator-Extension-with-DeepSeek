import { Languages, RotateCcw, Settings, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import type { ExtensionSettings, RuntimeMessage, RuntimeResponse } from "../shared/types";

type StatusKind = "idle" | "success" | "error";

interface Status {
  kind: StatusKind;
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

async function sendActiveTabMessage(message: RuntimeMessage): Promise<void> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

  if (!tab?.id || !tab.url?.startsWith("http")) {
    throw new Error("当前页面不支持注入翻译脚本。");
  }

  try {
    await chrome.tabs.sendMessage(tab.id, message);
  } catch {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ["assets/content.js"]
    });
    await chrome.tabs.sendMessage(tab.id, message);
  }
}

export function PopupApp() {
  const [apiConfigured, setApiConfigured] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Status>({
    kind: "idle",
    text: "准备就绪"
  });

  useEffect(() => {
    sendRuntimeMessage<ExtensionSettings>({ type: "GET_SETTINGS" })
      .then((settings) => setApiConfigured(settings.apiKey.trim().length > 0))
      .catch(() => setApiConfigured(false));
  }, []);

  async function handleTranslatePage() {
    setBusy(true);
    setStatus({ kind: "idle", text: "正在发送翻译请求" });

    try {
      await sendActiveTabMessage({ type: "TRANSLATE_PAGE" });
      setStatus({ kind: "success", text: "翻译已开始，请查看页面右上角状态" });
    } catch (error) {
      setStatus({
        kind: "error",
        text: error instanceof Error ? error.message : "页面翻译启动失败。"
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleRestorePage() {
    setBusy(true);

    try {
      await sendActiveTabMessage({ type: "RESTORE_PAGE" });
      setStatus({ kind: "success", text: "已发送恢复请求" });
    } catch (error) {
      setStatus({
        kind: "error",
        text: error instanceof Error ? error.message : "恢复失败。"
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="popup-shell">
      <header className="popup-header">
        <div>
          <p className="eyebrow">DeepSeek</p>
          <h1>AI 双语翻译助手</h1>
        </div>
        <button
          className="icon-button"
          type="button"
          title="打开设置"
          onClick={() => chrome.runtime.openOptionsPage()}
        >
          <Settings aria-hidden="true" size={18} />
        </button>
      </header>

      <section className="status-panel" data-kind={apiConfigured ? "ready" : "warning"}>
        <ShieldCheck aria-hidden="true" size={18} />
        <span>{apiConfigured ? "API Key 已配置" : "请先配置 API Key"}</span>
      </section>

      <div className="actions">
        <button
          className="primary-action"
          type="button"
          disabled={busy}
          onClick={handleTranslatePage}
        >
          <Languages aria-hidden="true" size={18} />
          <span>翻译页面</span>
        </button>
        <button
          className="secondary-action"
          type="button"
          disabled={busy}
          onClick={handleRestorePage}
        >
          <RotateCcw aria-hidden="true" size={17} />
          <span>恢复原文</span>
        </button>
      </div>

      <p className="status-line" data-kind={status.kind}>
        {status.text}
      </p>
    </main>
  );
}
