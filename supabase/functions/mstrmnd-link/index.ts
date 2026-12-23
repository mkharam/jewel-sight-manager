/* eslint-disable @typescript-eslint/no-explicit-any -- بيانات MSTRMND بلا أنواع */
// الربط مع MSTRMND (api.digitalwallet.cards) بمفتاح الـ API (السر MSTRMND_API_KEY، من Settings في MSTRMND).
// المفتاح ما ينتهيش. قبل كان بدخول الحساب (refresh_token)، والدخول يموت بعد 30 يوم مهما جددناه (وقف 8/12/2026).
// المفتاح يعرّف البطاقة برقمها التسلسلي (k.id = "349348-640-403"). البرنامج يقعد يعرّفها بـ card_id: الرقم الداخلي
// القديم لو كانت عندنا قبل المفتاح، وإلا أرقام التسلسلي (cardNum تحت). التسلسلي يتحفظ جنبه (serial).
// الدخول القديم (accessToken) يقعد بس للطلبات النادرة اللي المفتاح ما يديرهاش: card_fix، align_currency، touch_templates.
//
// ?action=ping → يقرا القوالب بالمفتاح. ما يكتب شي في MSTRMND.
// ?action=sync (يطلب x-cron-key) → فواتير أمارسوفت الجديدة اللي فيها رقم زبون عنده بطاقة ولاء: البيع يتزاد
//   على البطاقة (add-point، نفس الماسح لبطاقة الخصم)، والمرتجع والفاتورة المحذوفة ينقصوا (subtract-point)،
//   والمرتجع اللي ينحذف يرجع. MSTRMND ما ردّش (5xx) → تتعاود؛ الاتصال طاح وسط الكتابة → نقراو البطاقة قبل ما نعاودو.
//   الوضع من mstrmnd_sync_settings.mode: dry يسجّل شن كان بيبعت بلا كتابة، live يكتب فعلاً.
//   وبطاقة الأختام (stamp_template_id): ختم على كل فاتورة بيع (add-stamp)، وينقص لو الفاتورة انحذفت.
//   وكل نص ساعة ينسخ زبائن MSTRMND وبطاقاتهم (mstrmnd_customers) لصفحة الولاء. عمليات الموظفين (mstrmnd_transactions)
//   توصل بالـ webhook (الدالة mstrmnd-webhook) مش من هنا.
//   الفاتورة اللي توصل من أمارسوفت تشغّله فوراً (mstrmnd_kick من قاعدة البيانات)، والـ cron كل 10 دقايق احتياط.
//   قفل (mstrmnd_link_acquire) يمنع تشغيلتين مع بعض، باش ما تتزادش نفس الفاتورة مرتين.
//   ويحط المفتاح في mstrmnd_auth.api_key لدوال قاعدة البيانات اللي تكتب في MSTRMND (مراجعة البطاقات، الأعضاء الجدد).
// ?action=subscribe (يطلب x-cron-key) → يسجّل اشتراك الـ webhook في MSTRMND (مرة وحدة؛ يبان في Settings → Webhooks).
// ?action=compare (يطلب x-cron-key) → يقارن النسخة بالمفتاح بالنسخة الحالية، بلا كتابة.
// ?action=issue → يطلّع بطاقة ولاء للزبون (تحت).
// ?action=live → يحدّث في النسخة وقتها الزباين اللي تبدّلت بطاقاتهم (لشاشة «بطاقة جديدة»). قراءة بس.
// card_fix في الإعدادات → يصلّح رقم زبون على بطاقته (طلب مرة وحدة، بالدخول القديم، تحت).
// ?action=remove → الإدارة تحذف بطاقة (نفس «حذف البطاقة» في لوحة MSTRMND)، وتتسجّل في mstrmnd_card_removals.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { type Tpl, cardNum, compareRows, customerBase, customerRow, phone9, tplFrom } from "../_shared/mstrmnd-cards.ts";

const API = "https://api.digitalwallet.cards";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

async function sha256(s: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(d)).map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 16);
}

// تاريخ انتهاء الـ JWT من داخله (exp)، بلا ما نتحققو من التوقيع — يكفي باش نعرفو متى نجددو.
function jwtExp(token: string): Date | null {
  try {
    const p = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return p.exp ? new Date(p.exp * 1000) : null;
  } catch {
    return null;
  }
}

type Auth = { refresh_token: string | null; access_token: string | null; access_expires_at: string | null; seed_hash: string | null };

// السر ممكن يكون refresh_token بروحه، أو قيمة «tokens» كاملة من المتصفح ({"refresh_token": …, "token": …}).
function seedToken(raw: string) {
  const s = raw.trim().replace(/^['"]|['"]$/g, "");
  if (!s.startsWith("{")) return s;
  try {
    return String(JSON.parse(s).refresh_token ?? "");
  } catch {
    return "";
  }
}

// branch (مثلاً "01"): حساب مدير الفرع من السر MSTRMND_TOKEN_01، باش العملية تتسجّل في MSTRMND بفرعه ومديره.
// صفه في mstrmnd_auth رقمه 1000+الفرع. الفرع اللي ما عندهش سر يرجّع null ويخدم بالحساب الرئيسي (id 1).
async function accessToken(branch?: string): Promise<{ token: string; refreshed: boolean }>;
async function accessToken(branch: string | undefined, optional: true): Promise<{ token: string; refreshed: boolean } | null>;
async function accessToken(branch?: string, optional = false): Promise<{ token: string; refreshed: boolean } | null> {
  const id = branch ? 1000 + Number(branch) : 1;
  const secret = branch ? `MSTRMND_TOKEN_${branch}` : "MSTRMND_REFRESH_TOKEN";
  const seed = seedToken(Deno.env.get(secret) ?? "");
  const seedHash = seed ? await sha256(seed) : null;
  const { data } = await db.from("mstrmnd_auth").select("*").eq("id", id).maybeSingle();
  let row = (data ?? { refresh_token: null, access_token: null, access_expires_at: null, seed_hash: null }) as Auth;
  // فرع بلا سر ولا دخول محفوظ في الجدول → الحساب الرئيسي. (الدخول المحفوظ يكفي حتى بلا سر — مثلاً لما تصلّح
  // دخول فرع اتحط تحت رقم غلط بنقله في الجدول.)
  if (optional && !seed && !row.refresh_token) return null;

  // سر جديد (أول مرة، أو صاحب المحل دخل من جديد وحط رمز جديد) → نبداو منه.
  if (seedHash && seedHash !== row.seed_hash) {
    row = { refresh_token: seed, access_token: null, access_expires_at: null, seed_hash: seedHash };
  }
  if (!row.refresh_token) throw new Error(`no refresh token: set ${secret}`);

  const exp = row.access_expires_at ? new Date(row.access_expires_at) : null;
  if (row.access_token && exp && exp.getTime() - Date.now() > 60_000) return { token: row.access_token, refreshed: false };

  const r = await fetch(`${API}/auth/refresh`, {
    method: "POST",
    headers: { accept: "application/vnd.api+json", "content-type": "application/json" },
    body: JSON.stringify({ refresh_token: row.refresh_token }),
  });
  const body = await r.json().catch(() => null);
  const token = body?.token ?? body?.data?.token ?? body?.data?.attributes?.token;
  if (!r.ok || !token) {
    // تشغيلة ثانية (الربط، «بطاقة جديدة»...) جددت في نفس اللحظة وMSTRMND بدّل رمز التجديد: نخدمو بالرمز الجديد
    // اللي حفظته، وما نكتبوش فوقه الرمز القديم (كان يقطع الربط لين صاحب المحل يدخل من جديد).
    const { data: cur } = await db.from("mstrmnd_auth").select("*").eq("id", id).maybeSingle();
    const curExp = cur?.access_expires_at ? new Date(cur.access_expires_at) : null;
    if (cur?.refresh_token && cur.refresh_token !== row.refresh_token && cur.seed_hash === row.seed_hash) {
      if (cur.access_token && curExp && curExp.getTime() - Date.now() > 60_000) return { token: cur.access_token, refreshed: false };
      throw new Error(`refresh failed ${r.status} (rotated by another run)`);
    }
    await db.from("mstrmnd_auth").upsert({ id, ...row, last_error: `refresh ${r.status}`, updated_at: new Date().toISOString() });
    throw new Error(`refresh failed ${r.status}`);
  }
  const newRefresh = body?.refresh_token ?? body?.data?.refresh_token ?? row.refresh_token;
  await db.from("mstrmnd_auth").upsert({
    id, refresh_token: newRefresh, access_token: token, access_expires_at: jwtExp(token)?.toISOString() ?? null,
    seed_hash: row.seed_hash, last_error: null, updated_at: new Date().toISOString(),
  });
  return { token, refreshed: true };
}

async function api(path: string, token: string, init: RequestInit = {}) {
  const r = await fetch(`${API}${path}`, {
    ...init,
    headers: { Accept: "application/json", Authorization: `Bearer ${token}`, ...(init.body ? { "Content-Type": "application/json" } : {}), ...init.headers },
  });
  const body = await r.json().catch(() => null);
  return { status: r.status, body };
}

const list = (b: any) => (Array.isArray(b) ? b : b?.data ?? b?.["hydra:member"] ?? []);
const attrs = (x: any) => x?.attributes ?? x;

// رقم البطاقة بالشكل الدولي: ليبي 09x… → +2189…، تركي +90 5… ولا 05xxxxxxxxx → +905…، غيره بمفتاح الدولة.
// نفس cardPhone في src/lib/loyalty.ts (فيها التجارب). قبل كان كل رقم يتسجّل +218 وآخر 9 أرقام، فالتركي يطلع غلط.
function cardPhone(raw: string): { e164: string; phone9: string } | { error: string } {
  const d = raw.replace(/\D/g, "");
  const intl = raw.trim().startsWith("+") || d.startsWith("00");
  let n = intl ? d.replace(/^00/, "") : d;
  if (!intl && /^05\d{9}$/.test(d)) n = `90${d.slice(1)}`;
  else if (!intl || n.startsWith("218")) {
    const local = (intl ? n.slice(3) : d).replace(/^(218|0)/, "");
    if (!/^9[1-6]\d{7}$/.test(local)) return { error: "الرقم الليبي لازم 09x xxx xxxx. لو أجنبي اكتبه بمفتاح دولته (مثلاً +90 5xx xxx xx xx)" };
    n = `218${local}`;
  }
  if (n.startsWith("90") && !/^905\d{9}$/.test(n)) return { error: "الرقم التركي لازم +90 5xx xxx xx xx (10 أرقام بعد 90)" };
  if (n.length < 8 || n.length > 15) return { error: "الرقم الأجنبي ناقص ولا زايد" };
  return { e164: `+${n}`, phone9: n.slice(-9) };
}

type Candidate = { id: number; branch_code: string; kind: string; invoice_no: string; net_dirhams: number; sold_at: string; phone9: string };
type Settings = { mode: "dry" | "live"; template_id: number; stamp_template_id: number | null; mirror_at: string | null; align_currency?: boolean; currency_target?: number | null; touch_templates?: number[] | null; tpl_peek?: number[] | null; tpl_currency?: { id: number; currency: number } | null };

// ── المفتاح ──
const apiKey = () => Deno.env.get("MSTRMND_API_KEY")?.trim() ?? "";
async function v2(path: string, init: RequestInit = {}) {
  const key = apiKey();
  if (!key) throw new Error("no api key: set MSTRMND_API_KEY");
  const r = await fetch(`${API}/api/v2${path}`, {
    ...init,
    headers: { Accept: "application/json", "X-API-Key": key, ...(init.body ? { "Content-Type": "application/json" } : {}), ...init.headers },
  });
  // رد مش JSON (زي صفحة «Service is blocked»): نقعدو بالنص باش السبب يوصل لـ last_error بدل رقم بس.
  const text = await r.text().catch(() => "");
  let body: any = null;
  try { body = JSON.parse(text); } catch { if (r.status >= 300 && text) body = { detail: text.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim() }; }
  return { status: r.status, body };
}
const v2err = (r: { status: number; body: any }) => String(r.body?.detail ?? r.body?.message ?? (typeof r.body?.error === "string" ? r.body.error : null) ?? r.body?.title ?? r.status).slice(0, 200);
// كل صفحات القائمة (customers، cards…).
async function v2All(path: string) {
  const out: any[] = [];
  for (let page = 1; page <= 20; page++) {
    const r = await v2(`${path}${path.includes("?") ? "&" : "?"}itemsPerPage=1000&page=${page}`);
    // لو القائمة ما جاتش، نوقفو هنا بدل ما نسجّلو كل الفواتير «بلا زبون» ونخسروها.
    if (r.status !== 200) throw new Error(`${path.split("?")[0]} ${r.status}: ${v2err(r)}`);
    const rows: any[] = r.body?.data ?? [];
    out.push(...rows);
    if (rows.length < 1000) break;
  }
  return out;
}

// مستويات بطاقة الخصم (اسم المستوى ونسبته ومن كم يبدا) وكم ختم للهدية، من القوالب. محفوظة عشر دقايق.
let tplCache: Tpl | null = null;
async function templates(): Promise<Tpl> {
  if (tplCache && Date.now() - tplCache.at < 10 * 60_000) return tplCache;
  const { data: s } = await db.from("mstrmnd_sync_settings").select("template_id, stamp_template_id").eq("id", 1).single();
  const d = await v2(`/templates/${s?.template_id}`);
  if (d.status !== 200) throw new Error(`template ${d.status}: ${v2err(d)}`);
  const st = s?.stamp_template_id ? await v2(`/templates/${s.stamp_template_id}`) : null;
  tplCache = tplFrom(d.body?.data, st?.body?.data, s?.stamp_template_id ?? null);
  return tplCache;
}

// بطاقات كل زبون في النسخة الحالية (للرقم الداخلي القديم وللحاجات اللي القائمة ما ترجعهاش).
async function prevCards(ids?: string[]) {
  const q = db.from("mstrmnd_customers").select("id, cards");
  const { data } = ids ? await q.in("id", ids) : await q;
  return new Map<string, any[]>((data ?? []).map((m: any) => [m.id, m.cards ?? []]));
}

// البطاقة وحدها (فيها الزيارات والهدايا اللي القائمة ما ترجعهاش)؛ لو ما جاتش نقعدو بنسخة القائمة.
async function cardDetail(k: any) {
  const r = await v2(`/cards/${encodeURIComponent(k.id)}`).catch(() => null);
  return r?.status === 200 && r.body?.data ? r.body.data : k;
}

// البطاقات اللي الإدارة حذفتها: لو MSTRMND لسه يرجّعها في القائمة، ما تتنسخش وما تنكتبلهاش نقاط.
let removedCache: { ids: Set<number | string>; at: number } | null = null;
async function removedCards() {
  if (removedCache && Date.now() - removedCache.at < 60_000) return removedCache.ids;
  const { data } = await db.from("mstrmnd_card_removals").select("card_id, serial").eq("ok", true);
  removedCache = { ids: new Set((data ?? []).flatMap((x: any) => (x.serial ? [Number(x.card_id), String(x.serial)] : [Number(x.card_id)]))), at: Date.now() };
  return removedCache.ids;
}

// يحدّث زبون واحد في النسخة توا (بدل ما يستنى نسخة النص ساعة)، وكل بطاقة يقراها وحدها (فيها الزيارات).
async function mirrorOne(customerId: string) {
  const c = await v2(`/customers/${encodeURIComponent(customerId)}`);
  if (c.status !== 200 || !c.body?.data) throw new Error(`customer ${c.status}`);
  const ks = [];
  for (const k of await v2All(`/cards?customerId=${encodeURIComponent(customerId)}`)) ks.push(await cardDetail(k));
  const row = customerRow(c.body.data, ks, await templates(), (await prevCards([customerId])).get(customerId), await removedCards());
  const { error } = await db.from("mstrmnd_customers").upsert(row);
  if (error) throw new Error(`mirror: ${error.message}`);
  return row;
}

async function sync(s: Settings) {
  const { mode } = s;
  const t = await templates();
  const gone = await removedCards();

  // زبائن MSTRMND برقم الهاتف (آخر 9 أرقام)، وكل البطاقات في طلب واحد مقسومة على الزباين.
  const people = (await v2All("/customers")).map((c: any) => ({ ...c, _id: String(c.id) }));
  const customers = new Map<string, string>();
  for (const c of people) if (phone9(c.phone).length === 9) customers.set(phone9(c.phone), c._id);
  const prev = await prevCards();
  const cardsOf = new Map<string, any[]>();
  const load = async () => {
    cardsOf.clear();
    for (const k of await v2All("/cards")) {
      const cid = String(k.customerId);
      const num = cardNum(k, prev.get(cid));
      if (gone.has(num) || gone.has(String(k.id))) continue;
      cardsOf.set(cid, [...(cardsOf.get(cid) ?? []), { ...k, _num: num }]);
    }
  };
  await load();
  const cards = (customerId: string) => cardsOf.get(customerId) ?? [];
  const cardFor = (customerId: string, templateId: number) => cards(customerId).find((k: any) => Number(k.templateId) === templateId) ?? null;
  // البطاقة برقمها في البرنامج (للفواتير اللي تبعتت قبل): عند نفس الزبون، ولا في الكل لو الزبون مش معروف.
  const serialOf = (customerId: string | null, num: number) => {
    const pool = customerId ? cards(customerId) : [...cardsOf.values()].flat();
    return pool.find((k: any) => k._num === Number(num))?.id ?? null;
  };

  // كتابة في MSTRMND: نقاط بطاقة الخصم (قيمة الفاتورة) أو ختم بطاقة الأختام.
  //   transient: MSTRMND ما ردّش (5xx/429)، ولا الاتصال طاح وتأكدنا من البطاقة إنها ما وصلتش → تتعاود في الدورة الجاية.
  //   unsure: الاتصال طاح وما قدرناش نتأكدو → ما نعاودوهاش (ممكن وصلت وتتزاد مرتين)، وتبان في الصفحة باش يتأكدو.
  // المفتاح يكتب باسم الحساب كله (مش مدير الفرع)؛ فرع الفاتورة محفوظ عندنا في mstrmnd_sync وتقارير الفروع تاخذه منها.
  type Wrote = { status: number | null; ok: boolean; err: string | null; transient?: boolean; unsure?: boolean };
  async function write(serial: string | null, kind: "point" | "stamp", action: "add" | "subtract",
                       amount: number, comment: string, purchase: number | null): Promise<Wrote> {
    if (mode === "dry") return { status: null, ok: true, err: null };
    if (!serial) return { status: null, ok: false, err: "البطاقة مش موجودة في MSTRMND (انحذفت؟)" };
    const path = `/cards/${encodeURIComponent(serial)}`;
    const body = kind === "point"
      ? { points: amount, comment, purchaseSum: action === "add" ? purchase : null }
      : { stamps: amount, comment, purchaseSum: action === "add" ? purchase : null };
    // أرقام البطاقة قبل الكتابة: لو الاتصال طاح وسطها، نقارنوها بعدها ونعرفو هل MSTRMND خداها.
    const mark = async () => {
      const r = await v2(path);
      const k = r.status === 200 ? r.body?.data : null;
      if (!k) return null;
      const b = k.balance ?? {};
      // add-point/subtract-point يبدّلو discountAmount (مجموع الشريات)؛ أي رقم تبدّل = وصلت.
      return kind === "point" ? `${b.discountAmount}/${k.countVisits}` : `${b.numberStampsTotal}/${b.numberRewardsUnused}/${b.stampsBeforeReward}`;
    };
    const before = await mark().catch(() => null);
    try {
      const r = await v2(`${path}/${action}-${kind}`, { method: "POST", body: JSON.stringify(body) });
      const ok = r.status >= 200 && r.status < 300;
      return { status: r.status, ok, err: ok ? null : v2err(r), transient: r.status >= 500 || r.status === 429 };
    } catch (e) {
      const msg = String((e as Error).message).slice(0, 120);
      if (before != null) {
        try {
          const after = await mark();
          if (after != null) return after !== before ? { status: null, ok: true, err: null } : { status: null, ok: false, err: msg, transient: true };
        } catch { /* ما قدرناش نقراو البطاقة */ }
      }
      return { status: null, ok: false, err: `انقطع الاتصال وما تأكدناش: شوف البطاقة قبل ما تزيدها (${msg})`, unsure: true };
    }
  }

  const counts: Record<string, number> = {};
  const bump = (k: string) => (counts[k] = (counts[k] ?? 0) + 1);
  const now = () => new Date().toISOString();
  // اللي بعتنالهم حاجة ننسخو بطاقاتهم في نفس التشغيل باش الصفحة تتحدّث طول؛ الحذف والتعديل (نادرين) ينسخو الكل.
  const touched = new Set<string>();
  let wroteAll = false;

  // 1) الفواتير الجديدة، لكل بطاقة على حدة.
  const programs: { templateId: number; kind: "point" | "stamp" }[] = [{ templateId: s.template_id, kind: "point" }];
  if (s.stamp_template_id) programs.push({ templateId: s.stamp_template_id, kind: "stamp" });
  for (const p of programs) {
    const { data: cand, error } = await db.rpc("mstrmnd_sync_candidates_t", { p_mode: mode, p_template: p.templateId, p_limit: 50 });
    if (error) throw new Error(`candidates: ${error.message}`);
    for (const inv of (cand ?? []) as Candidate[]) {
      const isReturn = inv.kind === "return" || inv.net_dirhams < 0;
      const ld = Math.round(Math.abs(inv.net_dirhams) / 1000);
      // الختم على البيع بس؛ المرتجع ما ينقصش ختم (الختم ينقص بس لو الفاتورة نفسها انحذفت).
      const action = isReturn ? "subtract" : "add";
      const amount = p.kind === "point" ? ld : 1;
      const row: Record<string, unknown> = { invoice_id: inv.id, mode, template_id: p.templateId, action, amount_ld: p.kind === "point" ? ld : 1, updated_at: now() };
      const customerId = customers.get(inv.phone9);
      const card = customerId ? cardFor(customerId, p.templateId) : null;
      if (!ld) Object.assign(row, { status: "skipped", reason: "zero_amount" });
      else if (p.kind === "stamp" && isReturn) Object.assign(row, { status: "skipped", reason: "return_no_stamp" });
      else if (!customerId) Object.assign(row, { status: "skipped", reason: "no_mstrmnd_customer" });
      else if (!card) Object.assign(row, { status: "skipped", reason: p.kind === "point" ? "no_loyalty_card" : "no_stamp_card", mstrmnd_customer_id: customerId });
      else {
        const w = await write(String(card.id), p.kind, action, amount, `أمارسوفت ${inv.branch_code}-${inv.invoice_no}`, ld);
        // MSTRMND ما ردّش: ما نسجّلوش حاجة، فالفاتورة تتعاود في الدورة الجاية.
        if (w.transient) { bump(`${p.kind}_retry`); continue; }
        // البطاقة تبدّلت: النسخة اللي تحت تقرا الأرقام الجديدة بدل اللي قبل الإرسال.
        if (w.ok && mode === "live") touched.add(customerId);
        Object.assign(row, {
          mstrmnd_customer_id: customerId, card_id: card._num, card_serial: String(card.id), http_status: w.status,
          status: mode === "dry" ? "would_send" : w.ok ? "sent" : "error", reason: w.err,
        });
      }
      await db.from("mstrmnd_sync").upsert(row);
      bump(`${p.kind}_${row.status}`);
    }
  }

  // 2) فواتير تبعتت وبعدها انحذفت في أمارسوفت → ننقصوها من نفس البطاقة، والمرتجع المحذوف يرجع للبطاقة.
  const { data: rev } = await db.rpc("mstrmnd_sync_reversals_t", { p_mode: mode });
  for (const r of (rev ?? []) as {
    invoice_id: number; template_id: number; amount_ld: number; card_id: number; branch_code: string; invoice_no: string;
    action: string; mstrmnd_customer_id: string | null;
  }[]) {
    const kind = r.template_id === s.stamp_template_id ? "stamp" : "point";
    const undo = r.action === "subtract" ? "add" : "subtract";
    const w = await write(serialOf(r.mstrmnd_customer_id, r.card_id), kind, undo, r.amount_ld,
      `حذف ${r.action === "subtract" ? "مرتجع" : "فاتورة"} أمارسوفت ${r.branch_code}-${r.invoice_no}`, undo === "add" ? r.amount_ld : null);
    if (w.transient) { bump(`${kind}_reverse_retry`); continue; }   // يقعد sent ويتعاود
    if (w.ok && mode === "live") wroteAll = true;
    // ما تأكدناش إنها تنقصت: ما نعاودوهاش (ممكن تنقص مرتين)، وتبان «error» باش يشوفو البطاقة.
    const status = mode === "dry" ? "would_reverse" : w.ok ? "reversed" : w.unsure ? "error" : "sent";
    await db.from("mstrmnd_sync").update({ status, reason: w.err, http_status: w.status, updated_at: now() })
      .eq("invoice_id", r.invoice_id).eq("mode", mode).eq("template_id", r.template_id);
    bump(mode === "dry" || w.ok ? `${kind}_${status}` : `${kind}_reverse_error`);
  }

  // 2ب) فاتورة تبعتت وبعدها الموظف عدّل قيمتها → الفرق بس يتزاد ولا ينقص (المرتجع بالعكس).
  //     لو الكتابة فشلت، amount_ld يبقى قديم وتتعاود في التشغيلة الجاية.
  const { data: adj } = await db.rpc("mstrmnd_sync_adjustments_t", { p_mode: mode });
  for (const r of (adj ?? []) as {
    invoice_id: number; template_id: number; card_id: number; action: string; amount_ld: number; ld_now: number;
    branch_code: string; invoice_no: string; mstrmnd_customer_id: string | null;
  }[]) {
    if (mode !== "live") break;
    const delta = (r.ld_now - r.amount_ld) * (r.action === "subtract" ? -1 : 1);
    const w = await write(serialOf(r.mstrmnd_customer_id, r.card_id), "point", delta > 0 ? "add" : "subtract", Math.abs(delta),
      `تعديل فاتورة أمارسوفت ${r.branch_code}-${r.invoice_no}`, delta > 0 ? Math.abs(delta) : null);
    // ما تأكدناش: نسجّلو المبلغ الجديد باش الفرق ما يتزادش مرتين، والسبب يقول يشوفو البطاقة.
    if (w.ok || w.unsure) {
      wroteAll = true;
      await db.from("mstrmnd_sync").update({
        amount_ld: r.ld_now, reason: w.unsure ? w.err : `تعدّلت: كانت ${r.amount_ld}`, http_status: w.status, updated_at: now(),
      }).eq("invoice_id", r.invoice_id).eq("mode", mode).eq("template_id", r.template_id);
    }
    bump(w.ok ? "point_adjusted" : w.unsure ? "point_adjust_unsure" : "point_adjust_error");
  }

  // 3) نسخة زبائن MSTRMND وبطاقاتهم للصفحة: الكل كل نص ساعة (من القائمة)، واللي تبدّلت بطاقاتهم توا (كل بطاقة وحدها):
  //    اللي بعتنالهم شرية، واللي وصلنا عليهم حدث من MSTRMND (مسح، ختم، تركيب) في آخر ربع ساعة.
  const due = wroteAll || !s.mirror_at || Date.now() - new Date(s.mirror_at).getTime() > 30 * 60_000;
  const { data: ev } = await db.from("mstrmnd_events").select("customer_id")
    .gt("received_at", new Date(Date.now() - 15 * 60_000).toISOString()).not("customer_id", "is", null);
  for (const e of ev ?? []) touched.add(String(e.customer_id));
  let mirrored: boolean | number = false;
  if (due) {
    if (wroteAll || touched.size) await load();
    const rows = people.map((c: any) => customerRow(c, cards(c._id), t, prev.get(c._id), gone));
    if (rows.length) {
      const { error } = await db.from("mstrmnd_customers").upsert(rows);
      if (error) throw new Error(`mirror: ${error.message}`);
      await db.from("mstrmnd_customers").delete().not("id", "in", `(${rows.map((r) => `"${r.id}"`).join(",")})`);
    }
    await db.from("mstrmnd_sync_settings").update({ mirror_at: now() }).eq("id", 1);
    mirrored = true;
  }
  // القائمة ما فيهاش الزيارات والهدايا المستلمة: اللي تبدّلوا نقراو بطاقاتهم وحدها (20 على الأكثر في الدورة).
  let n = 0;
  for (const id of [...touched].slice(0, 20)) if (await mirrorOne(id).then(() => true, () => false)) n++;
  if (!due) mirrored = n;
  return { mode, customers: customers.size, mirrored, ...counts };
}

// align_currency (طلب مرة وحدة من الإدارة، يتنفّذ في أول تشغيلة للربط): عملة الحساب الرئيسي ومدراء الفروع تولّي نفس عملة
// قالب بطاقة الولاء. MSTRMND صار يكتب «للمستوى التالي» بعملة الحساب، والدينار فيه 3 أرقام بعد الفاصلة (70,000.000).
// نبعتو نفس بيانات الحساب اللي تبعتها لوحة MSTRMND (PUT /users/me) ونبدّلو العملة بس، وبعدها نقراوها نتأكدو.
// currency_target: عملة معيّنة بدل عملة القالب (مثلاً نرجّعو الدينار 146).
const ALIGN_BRANCHES = ["01", "02", "03", "05"];
async function alignCurrency(templateId: number, target?: number | null) {
  const main = (await accessToken()).token;
  let cur = Number(target) || 0;
  if (!cur) {
    const tpl = await api(`/user_templates/${templateId}`, main);
    cur = Number(tpl.body?.currencyId);
    if (tpl.status !== 200 || !cur) return { error: `template ${tpl.status}` };
  }
  const out: Record<string, unknown> = { currency: cur };
  const accounts: [string, string | null][] = [["main", main]];
  for (const b of ALIGN_BRANCHES) accounts.push([b, (await accessToken(b, true).catch(() => null))?.token ?? null]);
  for (const [who, token] of accounts) {
    if (!token) { out[who] = "no login"; continue; }
    const me = await api("/users/me", token);
    const u = me.body ?? {};
    if (me.status !== 200) { out[who] = `me ${me.status}`; continue; }
    if (Number(u.currencyId) === cur) { out[who] = "already"; continue; }
    const st = u.settings ?? {};
    const body = {
      companyName: u.companyName ?? "", contacts: st.contacts ?? "", countryCode: st.countryCode ?? "", currencyId: cur,
      dateFormat: st.dateFormat ?? "", email: u.email ?? "", isTaxCollection: u.isTaxCollection,
      isTrialSubscriptionRequired: u.isTrialSubscriptionRequired, language: st.language ?? "", name: u.name ?? "",
      phone: u.phone ? `+${String(u.phone).replace(/\D/g, "")}` : "", surname: u.surname ?? "", timezone: st.timezone ?? "",
      ...(u.membershipStripeTaxRateId ? { membershipStripeTaxRateId: u.membershipStripeTaxRateId } : {}),
    };
    const r = await api("/users/me", token, { method: "PUT", body: JSON.stringify(body) });
    const after = await api("/users/me", token);
    out[who] = {
      status: r.status, from: u.currencyId, now: after.body?.currencyId ?? null,
      err: r.status >= 300 ? String(r.body?.detail ?? r.body?.title ?? r.body?.message ?? "").slice(0, 200) : null,
    };
  }
  return out;
}

// touch_templates (طلب مرة وحدة): MSTRMND يبعت نسخة جديدة من البطاقة للتليفونات بس لما القالب ولا إعدادات الحساب يتبدّلو،
// مش لما بيانات الزبون تتبدّل. نزيدو «.» لعنوان الخانة الأولى في القالب ونرجّعوه زي ما كان، باش كل بطاقات القالب
// تاخذ الإعدادات الحالية (مثلاً بعد ما MSTRMND طفّو «Powered by» تحت الباركود). وبعدها نتأكدو إن العنوان رجع زي ما كان.
async function touchTemplates(ids: number[]) {
  const { token } = await accessToken();
  const patch = (id: number, body: unknown) => api(`/user_templates/${id}`, token, {
    method: "PATCH", body: JSON.stringify(body), headers: { "Content-Type": "application/merge-patch+json" },
  });
  const out: Record<string, unknown> = {};
  for (const id of ids) {
    const t = await api(`/user_templates/${id}`, token);
    const text = t.body?.customField1Text;
    if (t.status !== 200 || typeof text !== "string" || !text) { out[id] = `skip ${t.status}`; continue; }
    const a = await patch(id, { customField1Text: `${text}.` });
    await new Promise((r) => setTimeout(r, 3000));
    const b = await patch(id, { customField1Text: text });
    const after = await api(`/user_templates/${id}`, token);
    const err = (x: { status: number; body: any }) => (x.status >= 300 ? String(x.body?.detail ?? x.body?.title ?? x.status).slice(0, 200) : null);
    out[id] = {
      first: a.status, back: b.status, same: after.body?.customField1Text === text,
      edited: after.body?.lastEdited ?? null, err: err(a) ?? err(b),
    };
  }
  return out;
}

// tpl_peek (طلب مرة وحدة، قراية بس): نقراو القالب كامل من لوحة MSTRMND باش نعرفو شن يطلّع العملة في بطاقة (مثلاً الهدايا).
async function peekTemplates(ids: number[]) {
  // بالمفتاح (v2): الدخول القديم مات.
  const out: Record<string, unknown> = {};
  for (const id of ids) {
    const t = await v2(`/templates/${id}`);
    out[id] = t.status === 200 ? t.body : `status ${t.status}`;
  }
  return out;
}

// tpl_currency (طلب مرة وحدة من الإدارة): عملة قالب واحد بس (مثلاً بطاقة الهدايا ترجع للدينار 146)، بالمفتاح.
// نبدّلو localization.currencyId بس ونخلّو الباقي زي ما هو، وبعدها نقراو القالب نتأكدو.
async function setTplCurrency(f: { id: number; currency: number }) {
  const t = await v2(`/templates/${f.id}`);
  const loc = t.body?.data?.localization;
  if (t.status !== 200 || !loc) return { error: `read ${t.status}` };
  const body = JSON.stringify({ localization: { ...loc, currencyId: Number(f.currency) } });
  let r = await v2(`/templates/${f.id}`, { method: "PATCH", body, headers: { "Content-Type": "application/merge-patch+json" } });
  if (r.status === 405 || r.status === 415) r = await v2(`/templates/${f.id}`, { method: "PUT", body });
  const after = await v2(`/templates/${f.id}`);
  return {
    id: f.id, from: loc.currencyId, status: r.status, now: after.body?.data?.localization?.currencyId ?? null,
    err: r.status >= 300 ? String(r.body?.detail ?? r.body?.title ?? r.body?.message ?? r.status).slice(0, 300) : null,
  };
}

// card_fix (طلب مرة وحدة من الإدارة): رقم الزبون اتسجّل غلط على بطاقته (مثلاً تركي اتسجّل +218) → نصلّحوه على نفس البطاقة
// بلا ما الزبون يمسح QR من جديد. نلقاو البطاقة برقمها التسلسلي، ونكتبو الرقم الجديد (write) بس لو الرقم القديم آخره expect9،
// وبعدها ننسخوه للبرنامج وتنضاف شرياته القديمة. بلا write: نقراو بس ونسجّلو شن لقينا.
async function fixCard(f: { serial: string; phone: string; expect9: string; write?: boolean }) {
  const { token } = await accessToken();
  const cut = (x: unknown) => JSON.stringify(x ?? null).slice(0, 1500);
  const out: Record<string, unknown> = { serial: f.serial, write: !!f.write };
  const cp = cardPhone(String(f.phone ?? ""));
  if ("error" in cp) return { ...out, error: cp.error };
  const serialOf = (k: any) => String(k?.serialNumber ?? k?.serial ?? k?.number ?? "");
  let card: any = null;
  for (const q of [`/cards?serialNumber=${encodeURIComponent(f.serial)}`, `/cards?search=${encodeURIComponent(f.serial)}`]) {
    const r = await api(q, token);
    out[q] = { status: r.status, n: list(r.body).length };
    card = list(r.body).map(attrs).find((k: any) => serialOf(k) === f.serial) ?? null;
    if (card) break;
  }
  for (let page = 1; !card && page <= 10; page++) {
    const r = await api(`/cards?itemsPerPage=500&page=${page}`, token);
    if (r.status !== 200) { out.scan = `cards ${r.status}`; break; }
    const rows = list(r.body).map(attrs);
    card = rows.find((k: any) => serialOf(k) === f.serial) ?? null;
    out.scan = { pages: page, sample: rows[0] ? Object.keys(rows[0]).slice(0, 40) : [] };
    if (rows.length < 500) break;
  }
  if (!card) return { ...out, found: false };
  const cardId = Number(card.id);
  const full = await api(`/cards/${cardId}`, token);
  out.card = cut(full.body ?? card);
  const k = attrs(full.body) ?? card;
  const custRef = k.customerId ?? k.customer?.id ?? (typeof k.customer === "string" ? k.customer.split("/").pop() : null);
  out.customer_id = custRef ?? null;
  if (!custRef) return { ...out, found: true, error: "no customer on card" };
  const c = await api(`/customers/${custRef}`, token);
  const cust = attrs(c.body) ?? {};
  out.customer = { status: c.status, phone: cust.phone ?? null, name: cust.fullName ?? null };
  const old9 = phone9(cust.phone);
  if (!f.write) return { ...out, found: true, would_set: cp.e164, old_matches: old9 === f.expect9 };
  if (old9 !== f.expect9 && old9 !== cp.phone9) return { ...out, found: true, error: `old phone mismatch (${old9})` };
  if (old9 !== cp.phone9) {
    const r = await api(`/customers/${custRef}`, token, {
      method: "PATCH", body: JSON.stringify({ phone: cp.e164 }), headers: { "Content-Type": "application/merge-patch+json" },
    });
    out.patch = { status: r.status, err: r.status >= 300 ? cut(r.body?.detail ?? r.body?.title ?? r.body) : null };
  }
  const after = await api(`/customers/${custRef}`, token);
  out.after = attrs(after.body)?.phone ?? null;
  if (phone9(out.after) === cp.phone9) {
    await mirrorOne(String(custRef)).catch((e) => { out.mirror = String((e as Error).message); });
    background(upgradeNow([String(custRef)]));
    out.ok = true;
  }
  return out;
}

// البطاقة الجديدة تاخذ مستواها وقتها: شرياته القديمة برقمه تنضاف للبطاقة توا (mstrmnd_backfill_new_members — نفس
// اللي يدور كل شوية، بنفس الحماية من التكرار)، وبعد ثواني ننسخوا البطاقة من جديد باش المستوى الجديد (ذهبي 5%) يبان
// في البرنامج. يخدم في الخلفية: الموظف ياخذ الـ QR وقتها بلا ما يستنى.
async function upgradeNow(ids: string[]) {
  const { data: n, error } = await db.rpc("mstrmnd_backfill_new_members");
  if (error || !n) return;
  for (const wait of [3_000, 5_000, 10_000]) {
    await new Promise((r) => setTimeout(r, wait));
    for (const id of ids) await mirrorOne(id).catch(() => undefined);
  }
}
const background = (p: Promise<unknown>) => {
  const run = p.catch(() => undefined);
  try { (globalThis as any).EdgeRuntime?.waitUntil?.(run); } catch { /* يكمّل عادي */ }
};

// ?action=issue (POST {branch, name, phone}، بدخول الموظف): يطلّع بطاقة الولاء بالمفتاح ويرجّع رابط التركيب للـ QR.
// الزبون يتلقى برقمه (ولا يتزاد في MSTRMND لو جديد)؛ لو عنده بطاقة ولاء، نرجّعو نفسها بلا تكرار.
// الفرع يتسجّل عندنا (mstrmnd_issued_cards) وتقارير الفروع تاخذه منها — المفتاح ما يكتبش باسم مدير الفرع.
// branch فاضي = «من الإدارة» (للي يشوف كل الفروع بس): بلا فرع، فما تنحسبش لحتى فرع في البطاقات اللي طلّعها.
const LOYALTY = { templateId: 908119, nameField: 4027964, phoneField: 4027965 };
async function issue(req: Request): Promise<[unknown, number?]> {
  if (req.method !== "POST") return [{ error: "POST only" }, 405];
  const auth = req.headers.get("authorization") ?? "";
  const asUser = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
  const { data: u } = await asUser.auth.getUser();
  if (!u?.user) return [{ error: "login" }, 401];
  const b = await req.json().catch(() => ({}));
  const name = String(b.name ?? "").trim(), cp = cardPhone(String(b.phone ?? "")), branch = String(b.branch ?? "");
  if (!name) return [{ error: "الاسم لازم" }, 400];
  if ("error" in cp) return [{ error: cp.error }, 400];
  const p9 = cp.phone9;
  const office = !branch;
  const { data: allowed } = await asUser.rpc("loyalty_counter_branches");
  const mine: any[] = allowed ?? [];
  if (office ? mine.length < 2 : !mine.some((x: any) => x.code === branch)) {
    return [{ error: office ? "«من الإدارة» للمشرفين والإدارة بس" : "الفرع مش متاحلك" }, 403];
  }

  // الزبون: برقمه في MSTRMND (يرجّع الأرقام بلا +، فندوّرو بالشكلين)، ولا من النسخة، ولا نزيدوه برقمه الدولي (+218…).
  const { data: mirrored } = await db.from("mstrmnd_customers").select("id").eq("phone9", p9).limit(1);
  let customerId: string | null = mirrored?.[0]?.id ?? null;
  for (const q of [cp.e164.slice(1), cp.e164]) {
    if (customerId) break;
    const found = await v2(`/customers?phone=${encodeURIComponent(q)}&itemsPerPage=5`);
    customerId = ((found.body?.data ?? []) as any[]).find((c) => phone9(c.phone) === p9)?.id ?? null;
  }
  if (!customerId) {
    const c = await v2("/customers", { method: "POST", body: JSON.stringify({ firstName: name, phone: cp.e164 }) });
    if (c.status >= 300 || !c.body?.data?.id) return [{ error: `MSTRMND ${c.status}`, detail: v2err(c) }, 502];
    customerId = String(c.body.data.id);
  }
  const has = await v2(`/cards?customerId=${encodeURIComponent(customerId)}&templateId=${LOYALTY.templateId}&itemsPerPage=5`);
  let card: any = ((has.body?.data ?? []) as any[])[0] ?? null;
  const existed = !!card;
  if (!card) {
    const r = await v2("/cards", {
      method: "POST",
      body: JSON.stringify({
        templateId: LOYALTY.templateId, customerId,
        customFields: [{ id: LOYALTY.nameField, value: name }, { id: LOYALTY.phoneField, value: cp.e164 }],
      }),
    });
    if (r.status >= 300 || !r.body?.data?.id) return [{ error: `MSTRMND ${r.status}`, detail: v2err(r) }, 502];
    card = r.body.data;
  }
  const serial = String(card.id);
  await db.from("mstrmnd_issued_cards").insert({
    branch_code: office ? null : branch, phone9: p9, full_name: name, serial, existed, issued_by: u.user.id, via_manager: false,
  });
  const url = card.installLink ?? card.directInstallLink?.universal ?? null;
  // البطاقة تبان في البرنامج وقتها (بطاقات Wallet، الزبائن...) بدل ما تستنى نسخة النص ساعة.
  await mirrorOne(customerId).catch(() => undefined);
  background(upgradeNow([customerId]));
  return [{ ok: true, serial, existed, via_manager: false, office, url, customer_id: customerId }];
}

// ?action=live (بدخول الموظف): «بطاقة جديدة» تناديه كل كم ثانية. يجيب قائمة زبائن MSTRMND (فيها حالة كل بطاقة)
// ويحدّث في النسخة بس اللي جدّ ولا تبدّلت بطاقاته (طلعت، انضافت للتليفون، انمسحت)، باش البطاقة تبان وقتها
// ونعرفو متى الزبون ضافها لتليفونه. مرة كل 5 ثواني على الأكثر مهما كانت الشاشات المفتوحة. قراءة بس من MSTRMND.
async function live(req: Request): Promise<[unknown, number?]> {
  const auth = req.headers.get("authorization") ?? "";
  const asUser = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
  const { data: u } = await asUser.auth.getUser();
  if (!u?.user) return [{ error: "login" }, 401];
  const { data: allowed } = await asUser.rpc("loyalty_counter_branches");
  if (!(allowed ?? []).length) return [{ error: "forbidden" }, 403];

  const cutoff = new Date(Date.now() - 5_000).toISOString();
  const { data: claimed } = await db.from("mstrmnd_sync_settings").update({ live_at: new Date().toISOString() })
    .eq("id", 1).or(`live_at.is.null,live_at.lt.${cutoff}`).select("id");
  if (!claimed?.length) return [{ ok: true, skipped: true }];

  // كل البطاقات (صفحتين تقريباً) مقسومة على الزباين، ونقارنو حالة كل بطاقة بالنسخة.
  const all = await v2All("/cards");
  const byCustomer = new Map<string, any[]>();
  for (const k of all) byCustomer.set(String(k.customerId), [...(byCustomer.get(String(k.customerId)) ?? []), k]);
  const sig = (xs: { t: unknown; status: unknown }[]) => xs.map((k) => `${k.t}:${k.status}`).sort().join(",");
  const { data: mirror } = await db.from("mstrmnd_customers").select("id, cards");
  const have = new Map((mirror ?? []).map((m: any) => [m.id, sig((m.cards ?? []).map((k: any) => ({ t: k.template_id, status: k.status })))]));
  const gone = await removedCards();
  const changed = [...byCustomer.entries()]
    .map(([id, ks]) => ({ id, cards: ks.filter((k: any) => !gone.has(String(k.id))) }))
    .filter((c) => have.get(c.id) !== sig(c.cards.map((k: any) => ({ t: k.templateId, status: k.status }))))
    .slice(0, 15);
  let updated = 0;
  for (const c of changed) {
    if (await mirrorOne(c.id).then(() => true, () => false)) updated++;
  }
  // زبون جديد (طلّع البطاقة بروحه بالـ QR): شرياته القديمة تنضاف لبطاقته توا، باش ياخذ مستواه من أول شرية.
  if (changed.length) {
    const { data: done } = await db.from("mstrmnd_member_backfill").select("customer_id").in("customer_id", changed.map((c) => c.id));
    const seen = new Set((done ?? []).map((d: any) => d.customer_id));
    const fresh = changed.filter((c) => !seen.has(c.id)).map((c) => c.id);
    if (fresh.length) background(upgradeNow(fresh));
  }
  return [{ ok: true, customers: byCustomer.size, updated }];
}

// ?action=remove (POST {card_id, reason}، الإدارة بس): يحذف البطاقة من MSTRMND — نفس زر «حذف البطاقة» في لوحتهم
// (DELETE /api/v2/cards/{serial}): تروح من تليفون الزبون ومن البرنامج، ونقاطها وأختامها معاها. يتسجّل مين حذفها وشن كان عليها.
// بطاقة الولاء: لو الزبون طلّع بطاقة جديدة بعدها، شرياته القديمة تنضاف ليها من أول (mstrmnd_backfill_new_members).
async function removeCard(req: Request): Promise<[unknown, number?]> {
  if (req.method !== "POST") return [{ error: "POST only" }, 405];
  const auth = req.headers.get("authorization") ?? "";
  const asUser = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
  const { data: u } = await asUser.auth.getUser();
  if (!u?.user) return [{ error: "login" }, 401];
  const { data: roles } = await db.from("user_roles").select("role").eq("user_id", u.user.id);
  if (!(roles ?? []).some((r: any) => r.role === "admin")) return [{ error: "حذف البطاقات للإدارة بس" }, 403];
  const b = await req.json().catch(() => ({}));
  const cardId = Number(b.card_id);
  const reason = String(b.reason ?? "").trim().slice(0, 300) || null;
  if (!Number.isSafeInteger(cardId) || cardId <= 0) return [{ error: "رقم البطاقة غلط" }, 400];
  // .contains() بمصفوفة يبعتها مصفوفة Postgres ({…}) مش JSON — فنبعتو الشرط JSON بيدنا.
  const { data: owners } = await db.from("mstrmnd_customers").select("id, full_name, phone9, cards")
    .filter("cards", "cs", JSON.stringify([{ card_id: cardId }])).limit(1);
  const c: any = owners?.[0];
  if (!c) return [{ error: "البطاقة مش موجودة في البرنامج" }, 404];
  const k = (c.cards ?? []).find((x: any) => Number(x.card_id) === cardId);
  // رقمها التسلسلي من النسخة؛ النسخة القديمة (قبل المفتاح) ما فيهاش: نلقوها في بطاقات الزبون بالقالب.
  let serial: string | null = k?.serial ?? null;
  if (!serial) {
    const r = await v2(`/cards?customerId=${encodeURIComponent(c.id)}&templateId=${Number(k?.template_id)}&itemsPerPage=5`);
    serial = ((r.body?.data ?? []) as any[])[0]?.id ?? null;
  }
  // البطاقة مش في MSTRMND (انحذفت من لوحتهم ولا ما وصلتش): ما فيش شي نحذفوه غادي — تنشال من البرنامج بس.
  const found = serial ? await v2(`/cards/${encodeURIComponent(serial)}`) : { status: 404, body: null };
  const missing = found.status === 404 || found.status === 410;
  const r = missing ? found : await v2(`/cards/${encodeURIComponent(serial!)}`, { method: "DELETE" });
  const ok = missing || (r.status >= 200 && r.status < 300);
  await db.from("mstrmnd_card_removals").insert({
    card_id: cardId, serial, customer_id: c.id, template_id: k?.template_id ?? null, full_name: c.full_name, phone9: c.phone9,
    level: k?.level ?? null, purchases: k?.purchases ?? null, stamps: k?.stamps_now ?? null,
    reason: missing ? [reason, "ما كانتش في MSTRMND"].filter(Boolean).join(" — ") : reason, removed_by: u.user.id,
    http_status: r.status, ok,
  });
  if (!ok) return [{ error: `MSTRMND ${r.status}`, detail: v2err(r) }, 502];
  removedCache = null;
  // تنشال من النسخة وقتها، وبعدها نعاودو ننسخوا الزبون.
  await db.from("mstrmnd_customers").update({ cards: (c.cards ?? []).filter((x: any) => Number(x.card_id) !== cardId) }).eq("id", c.id);
  if (Number(k?.template_id) === LOYALTY.templateId) await db.from("mstrmnd_member_backfill").delete().eq("customer_id", c.id);
  await mirrorOne(c.id).catch(() => undefined);
  return [{ ok: true, card_id: cardId, customer: c.full_name, missing }];
}

// ?action=compare (يطلب x-cron-key): يبني النسخة بالمفتاح ويقارنها بالنسخة الحالية بلا ما يكتب شي.
// أعداد وأمثلة بلا أسامي ولا أرقام: للتأكد قبل ما الربط يتحوّل (المستوى، النسبة، مجموع الشريات، للمستوى التالي، الأختام).
async function compare() {
  return compareRows(await v2All("/customers"), await v2All("/cards"), await prevCards(), await templates(), await removedCards());
}

// المفتاح لدوال قاعدة البيانات اللي تكتب في MSTRMND (مراجعة البطاقات، شريات الأعضاء الجدد): نحطوه لو تبدّل بس.
async function shareKey() {
  const key = apiKey();
  if (!key) throw new Error("no api key: set MSTRMND_API_KEY");
  const { data } = await db.from("mstrmnd_auth").select("api_key").eq("id", 1).maybeSingle();
  if (data?.api_key === key) return;
  const { error } = data ? await db.from("mstrmnd_auth").update({ api_key: key }).eq("id", 1) : await db.from("mstrmnd_auth").insert({ id: 1, api_key: key });
  if (error) throw new Error(`api key: ${error.message}`);
}

// اشتراك الـ webhook: MSTRMND يبعت أحداث البطاقات (مسح، ختم، تركيب، حذف…) لـ mstrmnd-webhook. ما يتكررش لو موجود.
const HOOK_EVENTS = [
  "CardScannedEvent", "CardBalanceUpdatedEvent", "CardInstalledEvent", "CardIssuedEvent", "CardRemovedEvent",
  "CardExpiredEvent", "CouponRedeemedEvent", "CustomerCreatedEvent",
];
async function subscribe() {
  const url = `${Deno.env.get("SUPABASE_URL")}/functions/v1/mstrmnd-webhook`;
  const cur = await v2("/webhooks");
  if (cur.status !== 200) return { error: `webhooks ${cur.status}`, detail: v2err(cur) };
  const mine = ((cur.body?.data ?? []) as any[]).find((w) => w.url === url);
  if (mine) return { ok: true, existed: true, id: mine.id ?? null, events: mine.events ?? null };
  const r = await v2("/webhooks", { method: "POST", body: JSON.stringify({ url, events: HOOK_EVENTS }) });
  return r.status < 300 ? { ok: true, id: r.body?.data?.id ?? null, events: HOOK_EVENTS } : { error: `MSTRMND ${r.status}`, detail: v2err(r) };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const action = new URL(req.url).searchParams.get("action");
  try {
    if (action === "ping") {
      const t = await v2("/templates?itemsPerPage=50");
      return json({ ok: t.status === 200, templates: (t.body?.data ?? []).length });
    }
    if (action === "compare") {
      const { data: s } = await db.from("mstrmnd_sync_settings").select("cron_key").eq("id", 1).single();
      if (!s || req.headers.get("x-cron-key") !== s.cron_key) return json({ error: "forbidden" }, 403);
      return json(await compare());
    }
    if (action === "subscribe") {
      const { data: s } = await db.from("mstrmnd_sync_settings").select("cron_key").eq("id", 1).single();
      if (!s || req.headers.get("x-cron-key") !== s.cron_key) return json({ error: "forbidden" }, 403);
      const res = await subscribe();
      await db.from("mstrmnd_sync_settings").update({ webhook_result: { at: new Date().toISOString(), ...res } }).eq("id", 1);
      return json(res);
    }
    if (action === "sync") {
      const { data: s } = await db.from("mstrmnd_sync_settings").select("*").eq("id", 1).single();
      if (!s || req.headers.get("x-cron-key") !== s.cron_key) return json({ error: "forbidden" }, 403);
      if (s.mode === "off") return json({ mode: "off" });
      // الربط شغال توا: طلبنا منه دورة زيادة بعد ما يكمّل، وهي اللي تاخذ الفاتورة الجديدة.
      const { data: got, error: lockErr } = await db.rpc("mstrmnd_link_acquire", { p_seconds: 150 });
      if (lockErr) throw new Error(`lock: ${lockErr.message}`);
      if (!got) return json({ queued: true });
      let result: Record<string, unknown> = {};
      try {
        await shareKey();
        if (s.align_currency || s.currency_target) {
          const res = await alignCurrency(s.template_id, s.currency_target).catch((e) => ({ error: String((e as Error).message) }));
          await db.from("mstrmnd_sync_settings")
            .update({ align_currency: false, currency_target: null, align_result: { at: new Date().toISOString(), ...res } }).eq("id", 1);
        }
        if (s.touch_templates?.length) {
          const res = await touchTemplates(s.touch_templates).catch((e) => ({ error: String((e as Error).message) }));
          await db.from("mstrmnd_sync_settings").update({ touch_templates: null, touch_result: { at: new Date().toISOString(), ...res } }).eq("id", 1);
        }
        if (s.tpl_peek?.length) {
          const res = await peekTemplates(s.tpl_peek).catch((e) => ({ error: String((e as Error).message) }));
          await db.from("mstrmnd_sync_settings").update({ tpl_peek: null, tpl_peek_result: { at: new Date().toISOString(), ...res } }).eq("id", 1);
        }
        if (s.tpl_currency?.id) {
          const res = await setTplCurrency(s.tpl_currency).catch((e) => ({ error: String((e as Error).message) }));
          await db.from("mstrmnd_sync_settings").update({ tpl_currency: null, tpl_currency_result: { at: new Date().toISOString(), ...res } }).eq("id", 1);
        }
        if (s.card_fix?.serial) {
          const res = await fixCard(s.card_fix).catch((e) => ({ error: String((e as Error).message) }));
          await db.from("mstrmnd_sync_settings").update({ card_fix: null, card_fix_result: { at: new Date().toISOString(), ...res } }).eq("id", 1);
        }
        for (let round = 1; ; round++) {
          const { data: cur } = await db.from("mstrmnd_sync_settings").select("*").eq("id", 1).single();
          result = { ...(await sync(cur as Settings)), round };
          await db.from("mstrmnd_sync_settings").update({ last_run_at: new Date().toISOString(), last_result: result }).eq("id", 1);
          const { data: again } = await db.rpc("mstrmnd_link_release", { p_keep: round < 5 });
          if (!again) break;
        }
      } catch (e) {
        await db.rpc("mstrmnd_link_release", { p_keep: false });
        // الشريط الأحمر عند الإدارة يقرا هذا (mstrmnd_link_status).
        await db.from("mstrmnd_sync_settings").update({ last_error: String((e as Error).message).slice(0, 300), last_error_at: new Date().toISOString() }).eq("id", 1);
        throw e;
      }
      await db.from("mstrmnd_sync_settings").update({ last_error: null }).eq("id", 1);
      return json(result);
    }
    if (action === "issue") return json(...(await issue(req)));
    if (action === "live") return json(...(await live(req)));
    if (action === "remove") return json(...(await removeCard(req)));
    return json({ error: "unknown action" }, 400);
  } catch (e) {
    return json({ ok: false, error: String((e as Error).message) }, 500);
  }
});
