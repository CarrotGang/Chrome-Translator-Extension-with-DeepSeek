import { describe, expect, it } from "vitest";
import { cacheKey, getCachedValue, hashText, setCachedValue } from "./cache";

describe("cache", () => {
  it("creates stable text hashes", () => {
    expect(hashText("hello")).toBe(hashText("hello"));
    expect(hashText("hello")).not.toBe(hashText("world"));
  });

  it("stores and reads cached values", async () => {
    const key = cacheKey("selection", "zh-CN", "hello");
    await setCachedValue(key, { translation: "你好" });

    await expect(getCachedValue(key)).resolves.toEqual({ translation: "你好" });
  });
});
