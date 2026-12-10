import { describe, expect, it } from "vitest";
import { cardPhone } from "@/lib/loyalty";

describe("cardPhone", () => {
  it("ليبي", () => {
    expect(cardPhone("0912345678")).toEqual({ e164: "+218912345678", phone9: "912345678" });
    expect(cardPhone("+218 91 234 5678")).toEqual({ e164: "+218912345678", phone9: "912345678" });
    expect(cardPhone("00218912345678")).toEqual({ e164: "+218912345678", phone9: "912345678" });
    expect(cardPhone("912345678")).toEqual({ e164: "+218912345678", phone9: "912345678" });
  });
  it("تركي", () => {
    expect(cardPhone("+90 534 019 59 31")).toEqual({ e164: "+905340195931", phone9: "340195931" });
    expect(cardPhone("05340195931")).toEqual({ e164: "+905340195931", phone9: "340195931" });
    expect(cardPhone("00905340195931")).toEqual({ e164: "+905340195931", phone9: "340195931" });
  });
  it("غلط", () => {
    expect("error" in cardPhone("0340195931")).toBe(true);
    expect("error" in cardPhone("+90340195931")).toBe(true);
    expect("error" in cardPhone("0812345678")).toBe(true);
  });
  it("أجنبي ثاني", () => {
    expect(cardPhone("+20 100 123 4567")).toEqual({ e164: "+201001234567", phone9: "001234567" });
  });
});
