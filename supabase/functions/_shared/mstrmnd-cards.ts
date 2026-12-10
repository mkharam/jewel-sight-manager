/* eslint-disable @typescript-eslint/no-explicit-any -- بيانات MSTRMND بلا أنواع */
// قراءة بطاقات MSTRMND من مفتاح الـ API (api/v2) بنفس حقول نسخة mstrmnd_customers اللي تقراها صفحة الولاء.
// النسخة نفسها (customerRow) والمقارنة مع النسخة الحالية (compareRows، mstrmnd-link?action=compare) يحسبو بنفس الطريقة.

export const phone9 = (p: unknown) => String(p ?? "").replace(/\D/g, "").slice(-9);
export const secs = (iso: unknown) => {
  const t = iso ? Date.parse(String(iso)) : NaN;
  return Number.isFinite(t) ? Math.floor(t / 1000) : null;
};
export const nn = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number(v));

// مستويات بطاقة الخصم (اسم المستوى ونسبته ومن كم يبدا) وكم ختم للهدية، من القوالب.
export type Tpl = { stampTpl: number | null; spr: number; ranges: { name: string; pct: number; threshold: number }[]; at: number };
export function tplFrom(loyalty: any, stamp: any, stampTpl: number | null): Tpl {
  const ranges = ((loyalty?.mechanics?.ranges ?? []) as any[])
    .map((x) => ({ name: String(x.name ?? ""), pct: Number(x.discountPercent) || 0, threshold: Number(x.threshold) || 0 }))
    .sort((a, b) => a.threshold - b.threshold);
  return { stampTpl, spr: Number(stamp?.mechanics?.stampsForReward ?? 0) || 0, ranges, at: Date.now() };
}

// رقم البطاقة في البرنامج (card_id): الرقم الداخلي القديم لو البطاقة كانت في النسخة قبل المفتاح (نفس القالب، ولا نفس
// التسلسلي بعد أول نسخة بالمفتاح)، وإلا أرقام التسلسلي — أطول بواجد من الأرقام الداخلية (8 أرقام) فما يتلخبطوش.
export function cardNum(k: any, prev: any[] | undefined) {
  const serial = String(k.id);
  const old = (prev ?? []).find((p: any) => (p.serial ? p.serial === serial : Number(p.template_id) === Number(k.templateId)));
  return old ? Number(old.card_id) : Number(serial.replace(/\D/g, ""));
}

// ملخص البطاقة اللي تحتاجه صفحة «بطاقات الزبائن»، بنفس حقول النسخة القديمة (+ serial و utm).
// قائمة البطاقات ما ترجعش الزيارات والهدايا المستلمة ووقت آخر شرية: تقعد من النسخة اللي قبل لين نقراو البطاقة وحدها.
export function cardSummary(k: any, id: number, t: Tpl, prev?: any) {
  const b = k.balance ?? {};
  const isStamp = Number(k.templateId) === t.stampTpl;
  // مجموع شرياته على البطاقة (المستوى منه): discountAmount في بطاقة الخصم. المفتاح يرجّعه بالقرش (×100):
  // 5,200 د.ل تجي 520000 (تأكدنا بالمقارنة مع النسخة القديمة 10/12).
  const cents = nn(b.discountAmount);
  const purchases = cents == null ? null : cents / 100;
  const pct = nn(b.discountPercentage);
  let level: string | null = null, toNext: number | null = null;
  if (!isStamp && purchases != null && t.ranges.length) {
    const cur = t.ranges.find((r) => pct != null && r.pct === pct) ?? [...t.ranges].reverse().find((r) => purchases >= r.threshold) ?? t.ranges[0];
    const next = t.ranges.find((r) => r.threshold > cur.threshold);
    level = cur.name;
    toNext = next ? Math.max(0, next.threshold - purchases) : null;
  }
  const left = nn(b.stampsBeforeReward);
  return {
    template_id: Number(k.templateId), card_id: id, serial: String(k.id), status: k.status ?? null,
    expires: secs(k.expiresAt), level, discount_pct: pct, to_next: toNext,
    visits: nn(k.countVisits) ?? prev?.visits ?? 0, stamps_total: nn(b.numberStampsTotal) ?? prev?.stamps_total ?? 0,
    stamps_now: isStamp && t.spr ? (left != null ? Math.max(0, t.spr - left) : prev?.stamps_now ?? null) : null,
    rewards_unused: nn(b.numberRewardsUnused) ?? 0, rewards_received: nn(k.totalRewardsRedeemed) ?? prev?.rewards_received ?? 0,
    balance: nn(b.balance), last_money_at: prev?.last_money_at ?? null,
    purchases, card_created: secs(k.createdAt), utm: k.utmSource ?? null,
  };
}

// اسم الزبون ورقمه ووقت تسجيله، نفس الشكل في نسخة mstrmnd_customers.
export function customerBase(c: any) {
  return {
    full_name: String(c.fullName ?? [c.firstName, c.surname].filter(Boolean).join(" ")).trim() || null,
    phone9: phone9(c.phone) || null,
    created_at: c.createdAt ? new Date(Number.isFinite(Number(c.createdAt)) ? Number(c.createdAt) * 1000 : c.createdAt).toISOString() : null,
  };
}

// صف الزبون في النسخة من بياناته وبطاقاته (بلا البطاقات اللي الإدارة حذفتها، بالرقم ولا بالتسلسلي).
export function customerRow(c: any, ks: any[], t: Tpl, prev: any[] | undefined, gone: Set<number | string>) {
  const cards = ks.map((k) => ({ k, id: cardNum(k, prev) })).filter((x) => !gone.has(x.id) && !gone.has(String(x.k.id)))
    .map(({ k, id }) => cardSummary(k, id, t, (prev ?? []).find((p: any) => Number(p.card_id) === id)));
  return { id: String(c.id), ...customerBase(c), cards, synced_at: new Date().toISOString() };
}

// مقارنة النسخة بالمفتاح بالنسخة الحالية، بلا كتابة: أعداد وأمثلة بلا أسامي ولا أرقام.
export function compareRows(people: any[], all: any[], prev: Map<string, any[]>, t: Tpl, gone: Set<number | string>) {
  const byC = new Map<string, any[]>();
  for (const k of all) byC.set(String(k.customerId), [...(byC.get(String(k.customerId)) ?? []), k]);
  const st: Record<string, any> = {
    v2_customers: people.length, v2_cards: all.length, mirror_customers: prev.size,
    new_customers: 0, cards_matched: 0, cards_new: 0, cards_dropped: 0, diff: {}, status_v2: {}, status_mirror: {}, examples: [],
  };
  const fields = ["level", "discount_pct", "purchases", "to_next", "stamps_now", "stamps_total", "rewards_unused", "status", "expires", "card_created"];
  const count = (o: Record<string, number>, k: unknown) => (o[String(k)] = (o[String(k)] ?? 0) + 1);
  const ids = new Set(people.map((c: any) => String(c.id)));
  for (const c of people) {
    const id = String(c.id);
    const old = prev.get(id);
    const row = customerRow(c, byC.get(id) ?? [], t, old, gone);
    if (!old) { st.new_customers++; continue; }
    st.cards_dropped += old.filter((o: any) => !row.cards.some((k) => k.card_id === Number(o.card_id))).length;
    for (const k of row.cards) {
      count(st.status_v2, k.status);
      const o = old.find((x: any) => Number(x.card_id) === k.card_id);
      if (!o) { st.cards_new++; continue; }
      st.cards_matched++;
      count(st.status_mirror, o.status);
      for (const f of fields) {
        const a = (o as any)[f] ?? null, b = (k as any)[f] ?? null;
        const same = typeof a === "number" || typeof b === "number" ? Math.abs(Number(a) - Number(b)) < 0.01 : a === b;
        if (same) continue;
        count(st.diff, f);
        if (st.examples.length < 15) st.examples.push({ template: k.template_id, field: f, mirror: a, key: b });
      }
    }
  }
  st.missing_from_v2 = [...prev.keys()].filter((id) => !ids.has(id)).length;
  return st;
}
