/* eslint-disable @typescript-eslint/no-explicit-any -- فحص مؤقت، ينحذف بعد التحويل */
// فحص قراءة بس لمفتاح MSTRMND (السر MSTRMND_API_KEY) قبل ما نحوّلو الربط عليه — ما يكتب شي في MSTRMND.
// يرجّع أسامي الحقول وأعداد بس (بلا أسامي ولا أرقام زباين): البطاقات ومصدر تركيبها (utmSource = QR الفرع b01…)،
// القوالب، وأحداث الـ webhooks ونموذج كل حدث (هل فيه الفرع والموظف؟).
// يطلب x-cron-key نفس الربط (من mstrmnd_sync_settings).
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { compareRows, tplFrom } from "../_shared/mstrmnd-cards.ts";

const API = "https://api.digitalwallet.cards";
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body, null, 1), { status, headers: { "Content-Type": "application/json" } });

// شكل القيمة بلا القيمة نفسها: الحقول الشخصية تتخفى، والباقي يرجع نوعه بس (والنصوص القصيرة غير الشخصية كما هي).
const PERSONAL = /name|phone|email|birth|surname|address|hash|link|token|key|code|serial|value|custom/i;
function shape(v: unknown, k = "", depth = 0): unknown {
  if (v === null || v === undefined) return null;
  if (Array.isArray(v)) return v.length ? [shape(v[0], k, depth + 1), `…${v.length}`] : [];
  if (typeof v === "object") {
    if (PERSONAL.test(k) && depth > 0) return "<hidden>";
    if (depth > 4) return "{…}";
    return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([kk, vv]) => [kk, shape(vv, kk, depth + 1)]));
  }
  if (PERSONAL.test(k)) return `<${typeof v}>`;
  if (typeof v === "string") return v.length <= 40 ? v : `<string ${v.length}>`;
  return v;
}

// ?action=mirror (مرة وحدة، لين الربط يتحوّل للمفتاح): البطاقات اللي طلعت من «بطاقة جديدة» بعد ما دخول الحساب
// مات (8/12 22:50 UTC) ما تنسختش لـ mstrmnd_customers، فما تبانش في صفحة الولاء. يقراها بالمفتاح ويحطها في النسخة
// بنفس حقول الربط. قراءة بس من MSTRMND. يرجّع أعداد ومفتاح دولة الرقم بس (بلا أسامي ولا أرقام).
type Get = (path: string) => Promise<{ status: number; body: any }>;
const nn = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number(v));
const secs = (iso: unknown) => {
  const t = iso ? Date.parse(String(iso)) : NaN;
  return Number.isFinite(t) ? Math.floor(t / 1000) : null;
};
const cc = (p: unknown) => {
  const d = String(p ?? "");
  return d.startsWith("+218") ? "+218" : d.startsWith("+90") ? "+90" : d ? `${d.slice(0, 3)}… (${d.replace(/\D/g, "").length})` : null;
};
async function mirrorMissing(get: Get, s: { template_id: number; stamp_template_id: number | null }, write: boolean, refresh: boolean) {
  const { data: iss } = await db.from("mstrmnd_issued_cards").select("serial, phone9")
    .gt("created_at", "2026-12-08T22:50:00Z").not("serial", "is", null);
  const { data: have } = await db.from("mstrmnd_customers").select("phone9").in("phone9", (iss ?? []).map((x) => x.phone9));
  const known = new Set((have ?? []).map((h) => h.phone9));
  let serials = [...new Set<string>((iss ?? []).filter((x) => !known.has(x.phone9)).map((x) => String(x.serial)))];
  // refresh=1: يعاود يقرا البطاقات اللي نسخناها بالمفتاح (عندها serial) بعد ما تنزادلها الشريات.
  if (refresh) {
    const { data: rows } = await db.from("mstrmnd_customers").select("cards");
    serials = (rows ?? []).flatMap((r: any) => (r.cards ?? []).filter((k: any) => k.serial && Number(k.template_id) === s.template_id).map((k: any) => String(k.serial)));
  }

  const tpl = await get(`/api/v2/templates/${s.template_id}`);
  const ranges = ((tpl.body?.data?.mechanics?.ranges ?? []) as any[])
    .map((x) => ({ name: String(x.name ?? ""), pct: Number(x.discountPercent) || 0, threshold: Number(x.threshold) || 0 }))
    .sort((a, b) => a.threshold - b.threshold);
  const st = s.stamp_template_id ? await get(`/api/v2/templates/${s.stamp_template_id}`) : null;
  const spr = Number(st?.body?.data?.mechanics?.stampsForReward ?? 0) || 0;

  const summary = (k: any) => {
    const b = k.balance ?? {};
    const isStamp = Number(k.templateId) === s.stamp_template_id;
    const cents = nn(b.discountAmount), pct = nn(b.discountPercentage);
    const purchases = cents == null ? null : cents / 100; // المفتاح يرجّع مجموع الشريات بالقرش (×100)
    let level: string | null = null, toNext: number | null = null;
    if (!isStamp && purchases != null && ranges.length) {
      const cur = ranges.find((r) => pct != null && r.pct === pct) ?? [...ranges].reverse().find((r) => purchases >= r.threshold) ?? ranges[0];
      const next = ranges.find((r) => r.threshold > cur.threshold);
      level = cur.name;
      toNext = next ? Math.max(0, next.threshold - purchases) : null;
    }
    const left = nn(b.stampsBeforeReward);
    return {
      template_id: Number(k.templateId), card_id: Number(String(k.id).replace(/\D/g, "")), serial: String(k.id), status: k.status ?? null,
      expires: secs(k.expiresAt), level, discount_pct: pct, to_next: toNext,
      visits: nn(k.countVisits) ?? 0, stamps_total: nn(b.numberStampsTotal) ?? 0,
      stamps_now: isStamp && spr && left != null ? Math.max(0, spr - left) : null,
      rewards_unused: nn(b.numberRewardsUnused) ?? 0, rewards_received: nn(k.totalRewardsRedeemed) ?? 0,
      balance: nn(b.balance), last_money_at: null, purchases, card_created: secs(k.createdAt), utm: k.utmSource ?? null,
    };
  };

  const done: unknown[] = [];
  for (const serial of serials) {
    const card = await get(`/api/v2/cards/${encodeURIComponent(serial)}`);
    const cid = card.body?.data?.customerId ?? card.body?.data?.customer?.id;
    if (card.status !== 200 || !cid) { done.push({ card: card.status, customer: null }); continue; }
    const cust = await get(`/api/v2/customers/${encodeURIComponent(cid)}`);
    const c = cust.body?.data;
    if (cust.status !== 200 || !c) { done.push({ card: 200, customer: cust.status }); continue; }
    const all = await get(`/api/v2/cards?customerId=${encodeURIComponent(cid)}&itemsPerPage=100`);
    const cards = [];
    for (const k of (all.body?.data ?? []) as any[]) {
      const one = await get(`/api/v2/cards/${encodeURIComponent(k.id)}`);
      cards.push(summary(one.status === 200 && one.body?.data ? one.body.data : k));
    }
    const { data: before } = await db.from("mstrmnd_customers").select("id").eq("id", String(cid)).maybeSingle();
    const row = {
      id: String(cid),
      full_name: [c.firstName, c.surname].filter(Boolean).join(" ").trim() || null,
      phone9: String(c.phone ?? "").replace(/\D/g, "").slice(-9) || null,
      created_at: c.createdAt ? new Date(c.createdAt).toISOString() : null,
      cards, synced_at: new Date().toISOString(),
    };
    const { error } = !write ? { error: { message: "dry" } } : before && !refresh ? { error: { message: "already in mirror, left as is" } } : await db.from("mstrmnd_customers").upsert(row);
    done.push({ customer: 200, phone_country: cc(c.phone), cards: cards.map((k) => ({ template: k.template_id, level: k.level, pct: k.discount_pct, purchases: k.purchases, utm: k.utm })), saved: !error, err: error?.message ?? null });
  }

  // للتحويل: أرقام زباين المفتاح هي نفسها أرقام النسخة القديمة؟
  const sample = await get(`/api/v2/customers?itemsPerPage=50&page=1`);
  const ids = ((sample.body?.data ?? []) as any[]).map((c) => String(c.id));
  const { data: same } = await db.from("mstrmnd_customers").select("id").in("id", ids);
  return { missing: serials.length, done, id_check: { sampled: ids.length, same_id_in_mirror: (same ?? []).length, example_id_len: ids[0]?.length ?? null } };
}

Deno.serve(async (req) => {
  const { data: s } = await db.from("mstrmnd_sync_settings").select("cron_key, template_id, stamp_template_id").eq("id", 1).single();
  if (!s || req.headers.get("x-cron-key") !== s.cron_key) return json({ error: "forbidden" }, 403);
  const key = Deno.env.get("MSTRMND_API_KEY")?.trim();
  if (!key) return json({ key_set: false });

  const get = async (path: string) => {
    const r = await fetch(`${API}${path}`, { headers: { Accept: "application/json", "X-API-Key": key } });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  const out: Record<string, unknown> = { key_set: true };

  // ?action=share_key: يحط المفتاح في mstrmnd_auth.api_key لدوال قاعدة البيانات (شريات الأعضاء الجدد، مراجعة البطاقات)،
  // نفس اللي يديره الربط الجديد في أول دورة. ما يرجّعش المفتاح.
  if (new URL(req.url).searchParams.get("action") === "share_key") {
    const { data: a } = await db.from("mstrmnd_auth").select("api_key").eq("id", 1).maybeSingle();
    if (a?.api_key === key) return json({ ok: true, changed: false });
    const { error } = a ? await db.from("mstrmnd_auth").update({ api_key: key }).eq("id", 1) : await db.from("mstrmnd_auth").insert({ id: 1, api_key: key });
    return json({ ok: !error, changed: !error, error: error?.message ?? null });
  }
  // ?action=unit_test&serial=…: يزيد دينار واحد للبطاقة وينقصه وقتها، باش نعرفو add-point يقرا النقاط بالدينار ولا بالقرش
  // (المفتاح يرجّع مجموع الشريات بالقرش ×100، والقالب بالين). يرجّع مجموع الشريات قبل وبعد الزيادة وبعد الإلغاء بس.
  if (new URL(req.url).searchParams.get("action") === "unit_test") {
    const serial = String(new URL(req.url).searchParams.get("serial") ?? "");
    if (!/^\d+-\d+-\d+$/.test(serial)) return json({ error: "serial" }, 400);
    const total = async () => (await get(`/api/v2/cards/${encodeURIComponent(serial)}`)).body?.data?.balance?.discountAmount ?? null;
    const post = async (op: string, comment: string) => {
      const r = await fetch(`${API}/api/v2/cards/${encodeURIComponent(serial)}/${op}`, {
        method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json", "X-API-Key": key },
        body: JSON.stringify({ points: 1, comment, purchaseSum: null }),
      });
      return r.status;
    };
    const before = await total();
    const add = await post("add-point", "تجربة 1 د.ل (تنلغى توا)");
    const afterAdd = await total();
    const sub = add < 300 ? await post("subtract-point", "إلغاء التجربة") : null;
    const final = await total();
    return json({ before, add, after_add: afterAdd, sub, final, delta: afterAdd != null && before != null ? afterAdd - before : null });
  }
  // ?action=compare: نفس مقارنة الربط الجديد (الملف المشترك) بلا كتابة.
  if (new URL(req.url).searchParams.get("action") === "compare") {
    const all = async (path: string) => {
      const out: any[] = [];
      for (let page = 1; page <= 20; page++) {
        const r = await get(`/api/v2${path}?itemsPerPage=1000&page=${page}`);
        if (r.status !== 200) throw new Error(`${path} ${r.status}`);
        out.push(...(r.body?.data ?? []));
        if ((r.body?.data ?? []).length < 1000) break;
      }
      return out;
    };
    const lt = await get(`/api/v2/templates/${s.template_id}`);
    const sp = s.stamp_template_id ? await get(`/api/v2/templates/${s.stamp_template_id}`) : null;
    const t = tplFrom(lt.body?.data, sp?.body?.data, s.stamp_template_id ?? null);
    const { data: mirror } = await db.from("mstrmnd_customers").select("id, cards");
    const prev = new Map<string, any[]>((mirror ?? []).map((m: any) => [m.id, m.cards ?? []]));
    const { data: rm } = await db.from("mstrmnd_card_removals").select("card_id").eq("ok", true);
    const gone = new Set<number | string>((rm ?? []).map((x: any) => Number(x.card_id)));
    return json({ levels: t.ranges, stamps_for_reward: t.spr, ...compareRows(await all("/customers"), await all("/cards"), prev, t, gone) });
  }
  if (new URL(req.url).searchParams.get("action") === "mirror") return json(await mirrorMissing(get, s, new URL(req.url).searchParams.get("write") === "1", new URL(req.url).searchParams.get("refresh") === "1"));

  const cards = await get(`/api/v2/cards?itemsPerPage=500&page=1`);
  const list: Record<string, unknown>[] = cards.body?.data ?? [];
  const utm: Record<string, number> = {};
  for (const k of list) utm[String(k.utmSource ?? "∅")] = (utm[String(k.utmSource ?? "∅")] ?? 0) + 1;
  out.cards = { status: cards.status, on_page: list.length, meta: cards.body?.meta ?? null, utm_sources: utm, first: shape(list[0]) };
  if (list[0]?.id) {
    const one = await get(`/api/v2/cards/${list[0].id}`);
    out.card_one = { status: one.status, data: shape(one.body?.data) };
  }

  const cust = await get(`/api/v2/customers?itemsPerPage=5&page=1`);
  out.customers = { status: cust.status, meta: cust.body?.meta ?? null, first: shape(cust.body?.data?.[0]) };

  for (const id of [s.template_id, s.stamp_template_id].filter(Boolean)) {
    const t = await get(`/api/v2/templates/${id}`);
    out[`template_${id}`] = { status: t.status, type: t.body?.data?.type ?? null, mechanics: shape(t.body?.data?.mechanics) };
  }

  const ev = await get(`/api/automation/webhooks`);
  // أسامي الأحداث نفسها مش بيانات زباين: ترجع كاملة لو صغيرة.
  out.webhook_events = { status: ev.status, body: JSON.stringify(ev.body ?? null).length < 4000 ? ev.body : shape(ev.body) };
  for (const e of ["CardBalanceUpdatedEvent", "CardIssuedEvent"]) {
    const x = await get(`/api/automation/webhooks/${e}`);
    out[`sample_${e}`] = { status: x.status, body: shape(x.body) };
  }
  const subs = await get(`/api/v2/webhooks`);
  out.webhook_subscriptions = { status: subs.status, count: Array.isArray(subs.body?.data) ? subs.body.data.length : null };
  return json(out);
});
