import { describe, expect, it } from "vitest";
import { firstEmoji } from "@/lib/emoji";

describe("firstEmoji", () => {
  it("takes any emoji, including joined ones and flags", () => {
    expect(firstEmoji("🔥")).toBe("🔥");
    expect(firstEmoji(" 👨‍👩‍👧 ")).toBe("👨‍👩‍👧");
    expect(firstEmoji("🇱🇾")).toBe("🇱🇾");
    expect(firstEmoji("👍🏽")).toBe("👍🏽");
    expect(firstEmoji("ok 💯")).toBe("💯");
  });
  it("refuses plain text", () => {
    expect(firstEmoji("هلا")).toBeNull();
    expect(firstEmoji("123")).toBeNull();
    expect(firstEmoji("")).toBeNull();
  });
});
