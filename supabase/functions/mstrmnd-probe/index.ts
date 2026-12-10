// فحص قراءة بس لمفتاح MSTRMND (السر MSTRMND_API_KEY) قبل ما نحوّلو الربط عليه — ما يكتب شي في MSTRMND.
// يرجّع أسامي الحقول وأعداد بس (بلا أسامي ولا أرقام زباين): البطاقات ومصدر تركيبها (utmSource = QR الفرع b01…)،
// القوالب، وأحداث الـ webhooks ونموذج كل حدث (هل فيه الفرع والموظف؟).
// يطلب x-cron-key نفس الربط (من mstrmnd_sync_settings).
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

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
