// البحث على زبون بأي حاجة يتفكّرها: جزء من الاسم (بأي كتابة: أ/ا، ة/ه، ى/ي، «عبد الرحمن»/«عبدالرحمن»)،
// ولا كم رقم من تليفونه (بلا 0 ولا 218 في الأول)، ولا اسم تاني تسجّل بيه في الفواتير. بلا واجهة، تنجرّب لوحدها.

export const normAr = (s: string) => s
  .normalize("NFKC")
  .replace(/[ً-ْٰـ]/g, "")
  .replace(/[أإآٱ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/ؤ/g, "و").replace(/ئ/g, "ي")
  .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0))
  .toLowerCase().replace(/\s+/g, " ").trim();

export type Searchable = { full_name: string | null; phone9: string | null; names?: string[] | null };

/** الزبون يطلع لو كل كلمة في البحث لقيناها (في اسمه ولا أسماء فواتيره)، ولا الأرقام جزء من تليفونه. */
export function matchCustomer(q: string, c: Searchable): boolean {
  const n = normAr(q);
  if (!n) return true;
  const phone = c.phone9 ?? "";
  if (/^[\d\s+()-]+$/.test(n)) {
    const d = n.replace(/\D/g, "").replace(/^(00218|218|0)/, "");
    return d.length >= 2 && phone.includes(d);
  }
  const hay = normAr([c.full_name ?? "", ...(c.names ?? [])].join(" | "));
  const flat = hay.replace(/ /g, "");
  if (flat.includes(n.replace(/ /g, ""))) return true;
  return n.split(" ").every((w) => (/^\d+$/.test(w) ? phone.includes(w.replace(/^0/, "")) : hay.includes(w) || flat.includes(w.replace(/^ال/, ""))));
}

/** «091 234 5678». */
export const phoneText = (p9: string | null | undefined) => (p9 && p9.length === 9 ? `0${p9.slice(0, 2)} ${p9.slice(2, 5)} ${p9.slice(5)}` : "—");

/** مستوى البطاقة من اسمه في MSTRMND («فضي » فيها فراغ). */
export const levelKey = (l: string | null | undefined): "gold" | "silver" | "bronze" | null =>
  !l ? null : /ذهب/.test(l) ? "gold" : /فض/.test(l) ? "silver" : "bronze";
