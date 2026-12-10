// الربط مع MSTRMND (api.digitalwallet.cards) بحساب الماسح «ربط تطبيق مخرّم».
// الدخول بكلمة السر يطلب reCAPTCHA، فما ندخلوش من هنا: صاحب المحل يدخل مرة بيده لتطبيق الماسح
// وينسخ refresh_token للسر MSTRMND_REFRESH_TOKEN، وهنا نجددو بـ /auth/refresh (نفس اللي يديره الماسح).
// الرمز الجديد يتحفظ في جدول mstrmnd_auth لأن MSTRMND ممكن يبدّل رمز التجديد مع كل تجديد.
//
// ?action=ping → يجدد الدخول لو يلزم ويقرا عدد البطاقات بس. ما يكتب شي في MSTRMND.
// ?action=sync (يطلب x-cron-key) → فواتير أمارسوفت الجديدة اللي فيها رقم زبون عنده بطاقة ولاء: البيع يتزاد
//   على البطاقة (add-point، نفس الماسح لبطاقة الخصم)، والمرتجع والفاتورة المحذوفة ينقصوا (subtract-point)،
//   والمرتجع اللي ينحذف يرجع. MSTRMND ما ردّش (5xx) → تتعاود؛ الاتصال طاح وسط الكتابة → نقراو البطاقة قبل ما نعاودو.
//   الوضع من mstrmnd_sync_settings.mode: dry يسجّل شن كان بيبعت بلا كتابة، live يكتب فعلاً.
//   وبطاقة الأختام (stamp_template_id): ختم على كل فاتورة بيع (add-stamp)، وينقص لو الفاتورة انحذفت.
//   وكل نص ساعة ينسخ زبائن MSTRMND وبطاقاتهم (mstrmnd_customers) وعملياتهم (mstrmnd_transactions) لصفحة الولاء.
//   الفاتورة اللي توصل من أمارسوفت تشغّله فوراً (mstrmnd_kick من قاعدة البيانات)، والـ cron كل 10 دقايق احتياط.
//   قفل (mstrmnd_link_acquire) يمنع تشغيلتين مع بعض، باش ما تتزادش نفس الفاتورة مرتين.
// ?action=issue → يطلّع بطاقة ولاء للزبون بحساب مدير الفرع (تحت).
// ?action=live → يحدّث في النسخة وقتها الزباين اللي تبدّلت بطاقاتهم (لشاشة «بطاقة جديدة»). قراءة بس.
// card_fix في الإعدادات → يصلّح رقم زبون على بطاقته (طلب مرة وحدة، تحت).
// ?action=remove → الإدارة تحذف بطاقة (نفس «حذف البطاقة» في لوحة MSTRMND)، وتتسجّل في mstrmnd_card_removals.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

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
const phone9 = (p: unknown) => String(p ?? "").replace(/\D/g, "").slice(-9);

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
type Settings = { mode: "dry" | "live"; template_id: number; stamp_template_id: number | null; mirror_at: string | null; align_currency?: boolean; currency_target?: number | null; touch_templates?: number[] | null };

// عدّادات MSTRMND تجي أحياناً {prev, current}.
const num = (v: any) => Number(v && typeof v === "object" ? v.current : v ?? 0) || 0;

// ملخص البطاقة اللي تحتاجه صفحة «بطاقات الزبائن».
function cardSummary(k: any, stampsPerReward: number) {
  const stamps = num(k.countStampsTotal), rewards = num(k.countRewardsTotal);
  return {
    template_id: Number(k.userTemplateId), card_id: Number(k.id), status: k.status ?? null,
    expires: k.cardExpiryDate > 86400 ? k.cardExpiryDate : null,
    level: k.discountCardLevelName ?? null, discount_pct: k.discountPercentage != null ? Number(k.discountPercentage) : null,
    to_next: k.toNextLevelOfDiscountCard != null ? Number(k.toNextLevelOfDiscountCard) : null,
    visits: num(k.countVisits), stamps_total: stamps,
    stamps_now: stampsPerReward ? Math.max(0, stamps - rewards * stampsPerReward) : null,
    rewards_unused: num(k.countRewardsTotalUnused), rewards_received: num(k.countRewardsTotalReceived),
    balance: k.balance != null ? Number(k.balance) : null, last_money_at: k.lastMoneySpentDate > 86400 ? k.lastMoneySpentDate : null,
    // مجموع شرياته على البطاقة (المستوى منه)، ووقت ما طلّع البطاقة: صفحة الفواتير تعرف منهم مستواه وقت كل فاتورة.
    // (discountAmount في بطاقة الخصم = مجموع الشريات؛ pointsEarned يجي ديما 0.)
    purchases: k.discountAmount != null ? num(k.discountAmount) : null,
    card_created: k.createdAt > 86400 ? Number(k.createdAt) : null,
  };
}

// اسم الزبون ورقمه ووقت تسجيله، نفس الشكل في نسخة mstrmnd_customers.
function customerBase(c: any) {
  return {
    full_name: String(c.fullName ?? [c.firstName, c.surname].filter(Boolean).join(" ")).trim() || null,
    phone9: phone9(c.phone) || null,
    created_at: c.createdAt ? new Date(Number.isFinite(Number(c.createdAt)) ? Number(c.createdAt) * 1000 : c.createdAt).toISOString() : null,
  };
}

// قالب بطاقة الأختام وكم ختم للهدية (يلزم لـ stamps_now)، محفوظ عشر دقايق.
let stampCache: { tpl: number | null; n: number; at: number } | null = null;
async function stampInfo(token: string) {
  if (stampCache && Date.now() - stampCache.at < 10 * 60_000) return stampCache;
  const { data: s } = await db.from("mstrmnd_sync_settings").select("template_id, stamp_template_id").eq("id", 1).single();
  const n = Number((await api(`/user_templates/${s?.stamp_template_id ?? s?.template_id}`, token)).body?.stampsNumber ?? 0) || 0;
  stampCache = { tpl: s?.stamp_template_id ?? null, n, at: Date.now() };
  return stampCache;
}

// البطاقات اللي الإدارة حذفتها: لو MSTRMND لسه يرجّعها في القائمة، ما تتنسخش وما تنكتبلهاش نقاط.
let removedCache: { ids: Set<number>; at: number } | null = null;
async function removedCards() {
  if (removedCache && Date.now() - removedCache.at < 60_000) return removedCache.ids;
  const { data } = await db.from("mstrmnd_card_removals").select("card_id").eq("ok", true);
  removedCache = { ids: new Set((data ?? []).map((x: any) => Number(x.card_id))), at: Date.now() };
  return removedCache.ids;
}

// يحدّث زبون واحد في النسخة توا (بدل ما يستنى نسخة النص ساعة). known: بطاقاته لو جبناها من قبل.
async function mirrorOne(customerId: string, token: string, known?: any[]) {
  const c = await api(`/customers/${customerId}`, token);
  if (c.status !== 200 || !c.body) throw new Error(`customer ${c.status}`);
  let ks = known;
  if (!ks) {
    const r = await api(`/customers/${customerId}/cards`, token);
    if (r.status !== 200) throw new Error(`cards ${r.status}`);
    ks = list(r.body).map(attrs);
  }
  const st = await stampInfo(token);
  const gone = await removedCards();
  const row = {
    id: customerId, ...customerBase(attrs(c.body)),
    cards: ks.filter((k: any) => !gone.has(Number(k.id))).map((k: any) => cardSummary(k, Number(k.userTemplateId) === st.tpl ? st.n : 0)),
    synced_at: new Date().toISOString(),
  };
  const { error } = await db.from("mstrmnd_customers").upsert(row);
  if (error) throw new Error(`mirror: ${error.message}`);
  return row;
}

async function sync(s: Settings) {
  const { mode } = s;
  const { token } = await accessToken();

  // زبائن MSTRMND برقم الهاتف (آخر 9 أرقام)، وبطاقاتهم نجيبوها وقت نحتاجوها بس.
  const people: any[] = [];
  const customers = new Map<string, string>();
  for (let page = 1; page < 20; page++) {
    const r = await api(`/customers?itemsPerPage=500&page=${page}`, token);
    // لو القائمة ما جاتش، نوقفو هنا بدل ما نسجّلو كل الفواتير «بلا زبون» ونخسروها.
    if (r.status !== 200) throw new Error(`customers ${r.status}`);
    const rows = list(r.body).map((c: any) => ({ ...attrs(c), _id: String(c.id ?? attrs(c).id) }));
    people.push(...rows);
    for (const c of rows) if (phone9(c.phone).length === 9) customers.set(phone9(c.phone), c._id);
    if (rows.length < 500) break;
  }
  const cardsOf = new Map<string, any[]>();
  const gone = await removedCards();
  async function cards(customerId: string) {
    if (!cardsOf.has(customerId)) {
      const r = await api(`/customers/${customerId}/cards`, token);
      if (r.status !== 200) throw new Error(`cards ${r.status}`);
      cardsOf.set(customerId, list(r.body).map(attrs).filter((k: any) => !gone.has(Number(k.id))));
    }
    return cardsOf.get(customerId)!;
  }
  const cardFor = async (customerId: string, templateId: number) =>
    (await cards(customerId)).find((k: any) => Number(k.userTemplateId) === templateId) ?? null;

  // كتابة في MSTRMND: نقاط بطاقة الخصم (قيمة الفاتورة) أو ختم بطاقة الأختام.
  //   transient: MSTRMND ما ردّش (5xx/429)، ولا الاتصال طاح وتأكدنا من البطاقة إنها ما وصلتش → تتعاود في الدورة الجاية.
  //   unsure: الاتصال طاح وما قدرناش نتأكدو → ما نعاودوهاش (ممكن وصلت وتتزاد مرتين)، وتبان في الصفحة باش يتأكدو.
  type Wrote = { status: number | null; ok: boolean; err: string | null; transient?: boolean; unsure?: boolean };
  // حساب مدير الفرع للكتابة؛ لو ما عندهش سر ولا تجديده فشل، نكتبو بالحساب الرئيسي باش الربط ما يوقفش.
  const branchTokens = new Map<string, string | null>();
  async function tokenFor(branch: string) {
    if (!branchTokens.has(branch)) {
      branchTokens.set(branch, await accessToken(branch, true).then((t) => t?.token ?? null).catch(() => null));
    }
    return branchTokens.get(branch) ?? token;
  }

  async function write(branch: string, customerId: string | null, cardId: number, kind: "point" | "stamp", action: "add" | "subtract",
                       amount: number, comment: string, purchase: number | null): Promise<Wrote> {
    if (mode === "dry") return { status: null, ok: true, err: null };
    const writeToken = await tokenFor(branch);
    const body = kind === "point"
      ? { sourceType: 1, points: amount, comment, purchaseSum: action === "add" ? purchase : null }
      : { sourceType: 1, stamps: amount, comment, purchaseSum: action === "add" ? purchase : null };
    // أرقام البطاقة قبل الكتابة: لو الاتصال طاح وسطها، نقارنوها بعدها ونعرفو هل MSTRMND خداها.
    const mark = async () => {
      const k = customerId ? (await cards(customerId)).find((x: any) => Number(x.id) === cardId) : null;
      // add-point/subtract-point يبدّلو discountAmount (مجموع الشريات)؛ أي رقم تبدّل = وصلت.
      return k ? (kind === "point"
        ? `${num(k.discountAmount)}/${num(k.countVisits)}/${k.lastMoneySpentDate ?? ""}`
        : `${num(k.countStampsTotal)}/${num(k.countRewardsTotal)}/${num(k.countRewardsTotalUnused)}`) : null;
    };
    const before = await mark().catch(() => null);
    try {
      let r = await api(`/cards/${cardId}/${action}-${kind}`, writeToken, { method: "POST", body: JSON.stringify(body) });
      // المدير ما عندهش صلاحية (401/403): الطلب ما تنفّذش، نعاودوه بالحساب الرئيسي.
      if ((r.status === 401 || r.status === 403) && writeToken !== token) {
        branchTokens.set(branch, null);
        r = await api(`/cards/${cardId}/${action}-${kind}`, token, { method: "POST", body: JSON.stringify(body) });
      }
      const ok = r.status >= 200 && r.status < 300;
      return {
        status: r.status, ok, err: ok ? null : String(r.body?.detail ?? r.body?.message ?? r.status).slice(0, 200),
        transient: r.status >= 500 || r.status === 429,
      };
    } catch (e) {
      const msg = String((e as Error).message).slice(0, 120);
      if (before != null) {
        try {
          cardsOf.delete(customerId!);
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
      const card = customerId ? await cardFor(customerId, p.templateId) : null;
      if (!ld) Object.assign(row, { status: "skipped", reason: "zero_amount" });
      else if (p.kind === "stamp" && isReturn) Object.assign(row, { status: "skipped", reason: "return_no_stamp" });
      else if (!customerId) Object.assign(row, { status: "skipped", reason: "no_mstrmnd_customer" });
      else if (!card) Object.assign(row, { status: "skipped", reason: p.kind === "point" ? "no_loyalty_card" : "no_stamp_card", mstrmnd_customer_id: customerId });
      else {
        const w = await write(inv.branch_code, customerId, Number(card.id), p.kind, action, amount, `أمارسوفت ${inv.branch_code}-${inv.invoice_no}`, ld);
        // MSTRMND ما ردّش: ما نسجّلوش حاجة، فالفاتورة تتعاود في الدورة الجاية.
        if (w.transient) { bump(`${p.kind}_retry`); continue; }
        // البطاقة تبدّلت: النسخة اللي تحت تقرا الأرقام الجديدة بدل اللي قبل الإرسال.
        if (w.ok && mode === "live") { cardsOf.delete(customerId); touched.add(customerId); }
        Object.assign(row, {
          mstrmnd_customer_id: customerId, card_id: Number(card.id), http_status: w.status,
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
    const w = await write(r.branch_code, r.mstrmnd_customer_id, r.card_id, kind, undo, r.amount_ld,
      `حذف ${r.action === "subtract" ? "مرتجع" : "فاتورة"} أمارسوفت ${r.branch_code}-${r.invoice_no}`, undo === "add" ? r.amount_ld : null);
    if (w.transient) { bump(`${kind}_reverse_retry`); continue; }   // يقعد sent ويتعاود
    if (w.ok && mode === "live") { cardsOf.clear(); wroteAll = true; }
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
    const w = await write(r.branch_code, r.mstrmnd_customer_id, r.card_id, "point", delta > 0 ? "add" : "subtract", Math.abs(delta),
      `تعديل فاتورة أمارسوفت ${r.branch_code}-${r.invoice_no}`, delta > 0 ? Math.abs(delta) : null);
    // ما تأكدناش: نسجّلو المبلغ الجديد باش الفرق ما يتزادش مرتين، والسبب يقول يشوفو البطاقة.
    if (w.ok || w.unsure) {
      cardsOf.clear(); wroteAll = true;
      await db.from("mstrmnd_sync").update({
        amount_ld: r.ld_now, reason: w.unsure ? w.err : `تعدّلت: كانت ${r.amount_ld}`, http_status: w.status, updated_at: now(),
      }).eq("invoice_id", r.invoice_id).eq("mode", mode).eq("template_id", r.template_id);
    }
    bump(w.ok ? "point_adjusted" : w.unsure ? "point_adjust_unsure" : "point_adjust_error");
  }

  // 3) نسخة زبائن MSTRMND وبطاقاتهم للصفحة: الكل كل نص ساعة، واللي تبدّلت بطاقاتهم توا في نفس اللحظة.
  const tplStamps = async () => Number((await api(`/user_templates/${s.stamp_template_id ?? s.template_id}`, token)).body?.stampsNumber ?? 0) || 0;
  const mirrorRow = async (c: any, stampsPerReward: number) => ({
    id: c._id, ...customerBase(c),
    cards: (await cards(c._id)).map((k: any) => cardSummary(k, Number(k.userTemplateId) === s.stamp_template_id ? stampsPerReward : 0)),
    synced_at: now(),
  });
  let mirrored: boolean | "touched" = false;
  if (!wroteAll && touched.size && !(!s.mirror_at || Date.now() - new Date(s.mirror_at).getTime() > 30 * 60_000)) {
    const spr = await tplStamps();
    const rows = [];
    for (const c of people) if (touched.has(c._id)) rows.push(await mirrorRow(c, spr));
    if (rows.length) await db.from("mstrmnd_customers").upsert(rows);
    mirrored = "touched";
  } else if (wroteAll || touched.size || !s.mirror_at || Date.now() - new Date(s.mirror_at).getTime() > 30 * 60_000) {
    const spr = await tplStamps();
    const rows = [];
    for (const c of people) rows.push(await mirrorRow(c, spr));
    if (rows.length) {
      await db.from("mstrmnd_customers").upsert(rows);
      await db.from("mstrmnd_customers").delete().not("id", "in", `(${rows.map((r) => `"${r.id}"`).join(",")})`);
    }
    // عمليات MSTRMND (المسح بالفرع، التركيب، الأختام...) لتقرير الفروع. وقت MSTRMND بتوقيت طرابلس (+02:00).
    for (let page = 1; page <= 5; page++) {
      const t = await api(`/transactions?itemsPerPage=1000&page=${page}`, token);
      if (t.status !== 200) break;
      const txs = list(t.body).map(attrs).filter((x: any) => x?.id).map((x: any) => ({
        id: Number(x.id), customer_id: x.customerId ?? null, template_id: x.templateId != null ? Number(x.templateId) : null,
        operation: String(x.operationName ?? "").trim(), amount: x.amount !== "" && x.amount != null ? Number(x.amount) : null,
        purchase_sum: x.purchaseSum != null ? Number(x.purchaseSum) / 1000 : null, location: String(x.location ?? "").trim() || null,
        manager: String(x.managerName ?? "").trim() || null, device: x.device || null, utm: x.utmSource || null,
        reversed: Boolean(x.reversed), created_at: x.createdAt ? new Date(String(x.createdAt).replace(" ", "T") + "+02:00").toISOString() : null,
      }));
      if (txs.length) await db.from("mstrmnd_transactions").upsert(txs);
      if (txs.length < 1000) break;
    }
    await db.from("mstrmnd_sync_settings").update({ mirror_at: now() }).eq("id", 1);
    mirrored = true;
  }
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
    await mirrorOne(String(custRef), token).catch((e) => { out.mirror = String((e as Error).message); });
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
  const { token } = await accessToken();
  for (const wait of [3_000, 5_000, 10_000]) {
    await new Promise((r) => setTimeout(r, wait));
    for (const id of ids) await mirrorOne(id, token).catch(() => undefined);
  }
}
const background = (p: Promise<unknown>) => {
  const run = p.catch(() => undefined);
  try { (globalThis as any).EdgeRuntime?.waitUntil?.(run); } catch { /* يكمّل عادي */ }
};

// ?action=issue (POST {branch, name, phone}، بدخول الموظف): يطلّع بطاقة الولاء بحساب مدير الفرع باش تتسجّل في MSTRMND بفرعه،
// ويرجّع رابط التركيب (getpass) للـ QR. الرقم اللي عنده بطاقة: MSTRMND يرجّع نفس البطاقة بلا تكرار.
// branch فاضي = «من الإدارة» (للي يشوف كل الفروع بس): بالحساب الرئيسي وبلا فرع، فما تنحسبش لحتى فرع في البطاقات اللي طلّعها.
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

  const { data: before } = await db.from("mstrmnd_customers").select("id").eq("phone9", p9).limit(1);
  const mgr = office ? null : await accessToken(branch, true).catch(() => null);
  const token = mgr?.token ?? (await accessToken()).token;
  const r = await api("/cards/issue", token, {
    method: "POST",
    body: JSON.stringify({ templateId: LOYALTY.templateId, fields: [{ id: LOYALTY.nameField, value: name }, { id: LOYALTY.phoneField, value: cp.e164 }] }),
  });
  if (r.status >= 300) return [{ error: `MSTRMND ${r.status}`, detail: r.body?.detail ?? r.body?.message ?? null }, 502];
  const serial = r.body?.serialNumber ?? null;
  await db.from("mstrmnd_issued_cards").insert({
    branch_code: office ? null : branch, phone9: p9, full_name: name, serial, existed: !!before?.length, issued_by: u.user.id, via_manager: !!mgr,
  });

  // رابط التركيب: نلقاو الزبون برقمه ونجيبو cardholderHash لبطاقة الولاء.
  let url: string | null = null;
  const main = (await accessToken()).token;
  let customerId: string | null = before?.[0]?.id ?? null;
  for (let page = 1; !customerId && page < 20; page++) {
    const c = await api(`/customers?itemsPerPage=500&page=${page}`, main);
    const rows = list(c.body).map((x: any) => ({ ...attrs(x), _id: String(x.id ?? attrs(x).id) }));
    customerId = rows.find((x: any) => phone9(x.phone) === p9)?._id ?? null;
    if (rows.length < 500) break;
  }
  if (customerId) {
    const r = await api(`/customers/${customerId}/cards`, main);
    const ks = r.status === 200 ? list(r.body).map(attrs) : [];
    const k = ks.find((x: any) => Number(x.userTemplateId) === LOYALTY.templateId);
    if (k?.templateHash && k?.cardholderHash) url = `https://app.mstrmnd.agency/getpass/${k.templateHash}/${k.cardholderHash}`;
    // البطاقة تبان في البرنامج وقتها (بطاقات Wallet، الزبائن...) بدل ما تستنى نسخة النص ساعة.
    if (r.status === 200) await mirrorOne(customerId, main, ks).catch(() => undefined);
    background(upgradeNow([customerId]));
  }
  return [{ ok: true, serial, existed: !!before?.length, via_manager: !!mgr, office, url, customer_id: customerId }];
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

  const { token } = await accessToken();
  const people: any[] = [];
  for (let page = 1; page < 20; page++) {
    const r = await api(`/customers?itemsPerPage=500&page=${page}`, token);
    if (r.status !== 200) throw new Error(`customers ${r.status}`);
    const rows = list(r.body);
    people.push(...rows);
    if (rows.length < 500) break;
  }
  const sig = (xs: { id: unknown; status: unknown }[]) => xs.map((k) => `${k.id}:${k.status}`).sort().join(",");
  const { data: mirror } = await db.from("mstrmnd_customers").select("id, cards");
  const have = new Map((mirror ?? []).map((m: any) => [m.id, sig((m.cards ?? []).map((k: any) => ({ id: k.card_id, status: k.status })))]));
  const gone = await removedCards();
  const changed = people
    .map((c: any) => ({ id: String(c.id ?? attrs(c).id), cards: (attrs(c).cards ?? []).filter((k: any) => !gone.has(Number(k.id))) }))
    .filter((c) => have.get(c.id) !== sig(c.cards.map((k: any) => ({ id: k.id, status: k.status }))))
    .slice(0, 15);
  let updated = 0;
  for (const c of changed) {
    if (await mirrorOne(c.id, token).then(() => true, () => false)) updated++;
  }
  // زبون جديد (طلّع البطاقة بروحه بالـ QR): شرياته القديمة تنضاف لبطاقته توا، باش ياخذ مستواه من أول شرية.
  if (changed.length) {
    const { data: done } = await db.from("mstrmnd_member_backfill").select("customer_id").in("customer_id", changed.map((c) => c.id));
    const seen = new Set((done ?? []).map((d: any) => d.customer_id));
    const fresh = changed.filter((c) => !seen.has(c.id)).map((c) => c.id);
    if (fresh.length) background(upgradeNow(fresh));
  }
  return [{ ok: true, customers: people.length, updated }];
}

// ?action=remove (POST {card_id, reason}، الإدارة بس): يحذف البطاقة من MSTRMND — نفس زر «حذف البطاقة» في لوحتهم
// (POST /cards/{id}/remove): تروح من تليفون الزبون ومن البرنامج، ونقاطها وأختامها معاها. يتسجّل مين حذفها وشن كان عليها.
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
  const { token } = await accessToken();
  // البطاقة مش في MSTRMND (انحذفت من لوحتهم ولا ما وصلتش): ما فيش شي نحذفوه غادي — تنشال من البرنامج بس.
  const found = await api(`/cards/${cardId}`, token);
  const missing = found.status === 404 || found.status === 410;
  const r = missing ? found : await api(`/cards/${cardId}/remove`, token, { method: "POST" });
  const ok = missing || (r.status >= 200 && r.status < 300);
  await db.from("mstrmnd_card_removals").insert({
    card_id: cardId, customer_id: c.id, template_id: k?.template_id ?? null, full_name: c.full_name, phone9: c.phone9,
    level: k?.level ?? null, purchases: k?.purchases ?? null, stamps: k?.stamps_now ?? null,
    reason: missing ? [reason, "ما كانتش في MSTRMND"].filter(Boolean).join(" — ") : reason, removed_by: u.user.id,
    http_status: r.status, ok,
  });
  if (!ok) return [{ error: `MSTRMND ${r.status}`, detail: r.body?.detail ?? r.body?.message ?? null }, 502];
  removedCache = null;
  // تنشال من النسخة وقتها (حتى لو MSTRMND ما ردّش على الزبون نفسه)، وبعدها نعاودو ننسخوه.
  await db.from("mstrmnd_customers").update({ cards: (c.cards ?? []).filter((x: any) => Number(x.card_id) !== cardId) }).eq("id", c.id);
  if (Number(k?.template_id) === LOYALTY.templateId) await db.from("mstrmnd_member_backfill").delete().eq("customer_id", c.id);
  await mirrorOne(c.id, token).catch(() => undefined);
  return [{ ok: true, card_id: cardId, customer: c.full_name, missing }];
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const action = new URL(req.url).searchParams.get("action");
  try {
    if (action === "ping") {
      // ?branch=01 → يجرّب حساب مدير الفرع بدل الرئيسي (قراءة بس).
      const { token, refreshed } = await accessToken(new URL(req.url).searchParams.get("branch") ?? undefined);
      const t = await api("/user_templates/brief", token);
      const me = await api("/users/me", token);
      return json({
        ok: t.status === 200, refreshed, templates: list(t.body).length,
        account: { isManager: me.body?.isManager ?? null, name: me.body?.name ?? me.body?.fullName ?? null },
      });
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
        if (s.align_currency || s.currency_target) {
          const res = await alignCurrency(s.template_id, s.currency_target).catch((e) => ({ error: String((e as Error).message) }));
          await db.from("mstrmnd_sync_settings")
            .update({ align_currency: false, currency_target: null, align_result: { at: new Date().toISOString(), ...res } }).eq("id", 1);
        }
        if (s.touch_templates?.length) {
          const res = await touchTemplates(s.touch_templates).catch((e) => ({ error: String((e as Error).message) }));
          await db.from("mstrmnd_sync_settings").update({ touch_templates: null, touch_result: { at: new Date().toISOString(), ...res } }).eq("id", 1);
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
        throw e;
      }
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
