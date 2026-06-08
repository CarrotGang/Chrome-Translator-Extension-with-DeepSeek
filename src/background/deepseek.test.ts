import { describe, expect, it } from "vitest";
import { UserVisibleError } from "./errors";
import { parseJsonContent } from "./deepseek";

describe("deepseek helpers", () => {
  it("parses direct JSON content", () => {
    expect(parseJsonContent<{ translation: string }>('{"translation":"你好"}')).toEqual({
      translation: "你好"
    });
  });

  it("parses JSON when the model wraps it with text", () => {
    expect(
      parseJsonContent<{ translation: string }>('result:\n{"translation":"你好"}')
    ).toEqual({ translation: "你好" });
  });

  it("throws a user visible error for non-JSON content", () => {
    expect(() => parseJsonContent("not json")).toThrow(UserVisibleError);
  });
});
