// إشعار لأصحاب بطاقات الولاء (MSTRMND POST /api/v2/pushes): رسالة توصل لتليفون كل زبون ركّب البطاقة في المحفظة.
// ما تبدّلش تصميم البطاقة ولا تحتاج «نشر». للإدارة بس (user_roles = admin).
// { op: "list" }: القوالب اللي عليها بطاقات الزباين، وكم بطاقة مركبة، وآخر 20 إشعار (كم انبعت وكم وصل).
// { op: "send", message, templates: [id…], phone? }: بالرقم = تجربة على بطاقة وحدة قبل ما تبعت للكل.
//   at (ISO، اختياري): مجدول لوقته (لين 14 يوم قدام) بدل توا.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const API = "https://api.digitalwallet.cards";
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

async function v2(path: string, init: RequestInit = {}) {
  const key = Deno.env.get("MSTRMND_API_KEY")?.trim() ?? "";
  if (!key) throw new Error("no api key: set MSTRMND_API_KEY");
  const r = await fetch(`${API}/api/v2${path}`, {
    ...init,
    headers: { Accept: "application/json", "X-API-Key": key, ...(init.body ? { "Content-Type": "application/json" } : {}), ...init.headers },
  });
  return { status: r.status, body: await r.json().catch(() => null) };
}
// deno-lint-ignore no-explicit-any
const v2err = (r: { status: number; body: any }) => String(r.body?.detail ?? r.body?.message ?? r.body?.title ?? r.status).slice(0, 200);

// الأرقام العربية (٠-٩ و ۰-۹) ← إنجليزية، قبل ما نشيلو اللي مش أرقام.
const digits = (v: unknown) => String(v ?? "").replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) & 0xf)).replace(/\D/g, "");
const bad = (error: string, extra: Record<string, unknown> = {}) => { console.log("400", error, JSON.stringify(extra)); return json({ error, ...extra }, 400); };

// v2 يعرف البطاقة بالتسلسلي (663547-898-807) مش بالرقم القديم card_id — بالرقم يرجّع «Card not found».
type Card = { phone9: string | null; id: string; serial: string | null; tpl: number; status: string };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  try {
    const auth = req.headers.get("authorization") ?? "";
    const asUser = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
    const { data: u } = await asUser.auth.getUser();
    if (!u?.user) return json({ error: "login" }, 401);
    const { data: roles } = await db.from("user_roles").select("role").eq("user_id", u.user.id);
    if (!(roles ?? []).some((r: { role: string }) => r.role === "admin")) return json({ error: "الإشعارات للإدارة بس" }, 403);

    const b = await req.json().catch(() => ({}));
    const { data: cust } = await db.from("mstrmnd_customers").select("phone9, cards").limit(10000);
    // deno-lint-ignore no-explicit-any
    const cards: Card[] = ((cust ?? []) as { phone9: string | null; cards: any[] | null }[])
      .flatMap((c) => (c.cards ?? []).map((k) => ({ phone9: c.phone9, id: String(k.card_id), serial: k.serial ? String(k.serial) : null, tpl: Number(k.template_id), status: String(k.status) })));

    if (b.op === "list") {
      const ids = [...new Set(cards.map((k) => k.tpl))].filter((n) => n > 0).sort();
      const templates = [];
      for (const id of ids) {
        const t = await v2(`/templates/${id}`);
        templates.push({
          id, name: t.body?.data?.name ?? null,
          installed: cards.filter((k) => k.tpl === id && k.status === "installed").length,
          all: cards.filter((k) => k.tpl === id && k.status !== "deleted").length,
        });
      }
      const list = await v2("/pushes?itemsPerPage=20&page=1");
      return json({ ok: true, templates, pushes: list.status === 200 ? list.body?.data ?? [] : [], pushes_error: list.status === 200 ? null : v2err(list) });
    }
    // { op: "log", from, to }: كل إشعارات فترة (عرض الولاء) بوقت إرسالها. المجدول ينصنع قبل وقته، فنرجعو 14 يوم قبل.
    if (b.op === "log") {
      const from = Date.parse(String(b.from ?? "")), to = Date.parse(String(b.to ?? ""));
      if (!from || !to || to < from) return bad("from/to?");
      // deno-lint-ignore no-explicit-any
      const seen = new Map<string, any>();
      let complete = false;
      for (let page = 1; page <= 15; page++) {
        const r = await v2(`/pushes?itemsPerPage=100&page=${page}`);
        if (r.status !== 200) return bad(`MSTRMND: ${v2err(r)}`);
        const rows = r.body?.data ?? [];
        const before = seen.size;
        for (const p of rows) seen.set(String(p.id), p);
        if (!rows.length || seen.size === before || Date.parse(rows[rows.length - 1].createdAt) < from - 14 * 86_400_000) { complete = true; break; }
      }
      const pushes = [...seen.values()].map((p) => ({
        id: String(p.id), templateId: p.templateId, cardId: p.cardId ? String(p.cardId) : null, message: p.message, status: p.status,
        sentAmount: p.sentAmount, deliveredAmount: p.deliveredAmount, scheduledAt: p.scheduledAt ?? p.createdAt,
      })).filter((p) => { const t = Date.parse(p.scheduledAt); return t >= from && t < to; });
      return json({ ok: true, pushes, complete });
    }
    if (b.op !== "send") return bad("op?");

    const message = String(b.message ?? "").trim();
    if (message.length < 5 || message.length > 500) return bad(`الرسالة لازم من 5 لـ 500 حرف (توا ${message.length})`);
    const tpls = ((b.templates ?? []) as unknown[]).map(Number).filter((n) => cards.some((k) => k.tpl === n));
    if (!tpls.length) return bad("اختار قالب واحد على الأقل", { got: b.templates ?? null });
    const at = b.at ? Date.parse(String(b.at)) : null;
    if (b.at && (!at || at < Date.now() + 60_000 || at > Date.now() + 14 * 86_400_000)) return bad("وقت الجدولة لازم يكون قدام، ولين 14 يوم بس");
    const sched = at ? { scheduledAt: `${new Date(at).toISOString().slice(0, 19)}+00:00` } : {};
    const out: { templateId: number; ok: boolean; err: string | null; push: unknown; test?: boolean }[] = [];
    if (b.phone) {
      const p9 = digits(b.phone).slice(-9);
      const all = cards.filter((k) => k.phone9 === p9);
      const mine = all.filter((k) => k.status === "installed" && tpls.includes(k.tpl));
      if (!mine.length) {
        return bad(all.length
          ? `الرقم ${p9}: بطاقاته (${all.map((k) => `${k.tpl} ${k.status}`).join("، ")}) مش مركبة ولا مش في القوالب المختارة`
          : `الرقم ${p9} ما عندهش بطاقة عندنا`, { tpls });
      }
      for (const k of mine) {
        if (!k.serial) { out.push({ templateId: k.tpl, test: true, ok: false, err: "البطاقة ما عندهاش رقم تسلسلي عندنا (تحتاج مزامنة)", push: null }); continue; }
        const r = await v2("/pushes", { method: "POST", body: JSON.stringify({ message, templateId: k.tpl, cardId: k.serial, ...sched }) });
        out.push({ templateId: k.tpl, test: true, ok: r.status < 300, err: r.status < 300 ? null : v2err(r), push: r.body?.data ?? null });
      }
    } else {
      for (const t of tpls) {
        const r = await v2("/pushes", { method: "POST", body: JSON.stringify({ message, templateId: t, ...sched }) });
        out.push({ templateId: t, ok: r.status < 300, err: r.status < 300 ? null : v2err(r), push: r.body?.data ?? null });
      }
    }
    return json({ ok: out.every((x) => x.ok), results: out });
  } catch (e) {
    return json({ ok: false, error: String((e as Error).message) }, 500);
  }
});
