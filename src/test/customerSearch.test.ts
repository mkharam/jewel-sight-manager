// البحث على زبون نسي الاسم ولا الرقم اللي سجّل بيه.
import { describe, expect, it } from "vitest";
import { levelKey, matchCustomer, normAr, phoneText } from "@/lib/customerSearch";

const c = { full_name: "عبدالرحمن البلعزي", phone9: "912345678", names: ["عبد الرحمن بلعزي", "أم عبدو"] };
describe("matchCustomer", () => {
  it("جزء من الاسم بأي كتابة", () => {
    expect(matchCustomer("عبد الرحمن", c)).toBe(true);
    expect(matchCustomer("بلعزي", c)).toBe(true);
    expect(matchCustomer("ام عبدو", c)).toBe(true); // أ/ا، ومن أسماء الفواتير
    expect(matchCustomer("الرحمن عبد", c)).toBe(true); // الكلمات بأي ترتيب
    expect(matchCustomer("محمد", c)).toBe(false);
  });
  it("كم رقم من التليفون، مع 0 ولا 218 ولا أرقام عربية", () => {
    expect(matchCustomer("345", c)).toBe(true);
    expect(matchCustomer("0912", c)).toBe(true);
    expect(matchCustomer("+218 91 234", c)).toBe(true);
    expect(matchCustomer("٣٤٥٦", c)).toBe(true);
    expect(matchCustomer("999", c)).toBe(false);
    expect(matchCustomer("3", c)).toBe(false); // رقم واحد بس ما يكفيش
  });
  it("اسم ورقم مع بعض", () => {
    expect(matchCustomer("عبدو 678", c)).toBe(true);
    expect(matchCustomer("عبدو 111", c)).toBe(false);
  });
  it("الكتابة: ة/ه، ى/ي، التشكيل", () => {
    expect(normAr("فاطمةُ مصطفى")).toBe("فاطمه مصطفي");
    expect(matchCustomer("فاطمه", { full_name: "فاطمة", phone9: null })).toBe(true);
  });
  it("الرقم والمستوى في العرض", () => {
    expect(phoneText("912345678")).toBe("091 234 5678");
    expect(levelKey("فضي ")).toBe("silver");
    expect(levelKey("ذهبي")).toBe("gold");
    expect(levelKey("برونزي")).toBe("bronze");
  });
});
