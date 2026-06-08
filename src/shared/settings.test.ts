import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, mergeSettings, saveSettings, toPublicSettings } from "./settings";

describe("settings", () => {
  it("merges stored settings with safe defaults", () => {
    const settings = mergeSettings({
      apiKey: "abc",
      model: "custom-model",
      selectionEnabled: false
    });

    expect(settings).toEqual({
      ...DEFAULT_SETTINGS,
      apiKey: "abc",
      model: "custom-model",
      selectionEnabled: false
    });
  });

  it("does not expose the raw API key in public settings", () => {
    const publicSettings = toPublicSettings({
      ...DEFAULT_SETTINGS,
      apiKey: "secret"
    });

    expect(publicSettings.apiKeyConfigured).toBe(true);
    expect("apiKey" in publicSettings).toBe(false);
  });

  it("trims user supplied API settings before saving", async () => {
    const saved = await saveSettings({
      apiKey: "  sk-test  ",
      baseUrl: "https://api.deepseek.com/chat/completions/",
      model: " deepseek-v4-flash "
    });

    expect(saved.apiKey).toBe("sk-test");
    expect(saved.baseUrl).toBe("https://api.deepseek.com/chat/completions");
    expect(saved.model).toBe("deepseek-v4-flash");
  });
});
