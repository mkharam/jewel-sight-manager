import { describe, expect, it } from "vitest";
import { outreachPhone, yearText } from "@/lib/yearEnd";

const r = { full_name: "سالم علي", total_ld: 60_000, has_card: false, branch_code: "05", branch_name: "النوفليين" };
describe("حملة نهاية السنة", () => {
  it("بلا بطاقة: هدية برابط فرعه، وباقيله للفضي، ورقم الفرع", () => {
    const t = yearText(r, "0911234567");
    expect(t).toContain("مرحبا سالم");
    expect(t).toContain("utm_source=b05");
    expect(t).toContain("باقيلك 10,000");
    expect(t).toContain("فرع النوفليين: 0911234567");
  });
  it("عنده بطاقة: بلا رابط؛ وبلا رقم فرع الرسالة تقعد كاملة", () => {
    const t = yearText({ ...r, has_card: true, total_ld: 120_000 });
    expect(t).not.toContain("http");
    expect(t).toContain("الذهبية: خصم 5%");
    expect(t).toContain("نستنوك في فرع النوفليين.");
  });
  it("الرقم: ليبي بـ218، والأجنبي بمفتاحه، والناقص ما ينبعتش", () => {
    expect(outreachPhone("0911234567")).toBe("218911234567");
    expect(outreachPhone("218911234567")).toBe("218911234567");
    expect(outreachPhone("905321234567")).toBe("905321234567");
    expect(outreachPhone("05321234567")).toBe("905321234567");
    expect(outreachPhone("0212345678")).toBeNull();
  });
});
