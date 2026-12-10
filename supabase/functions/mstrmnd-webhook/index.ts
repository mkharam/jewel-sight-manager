/* eslint-disable @typescript-eslint/no-explicit-any -- أحداث MSTRMND بلا أنواع */
// أحداث MSTRMND (webhook): MSTRMND يبعت هنا كل ما بطاقة تتمسح ولا يتبدّل رصيدها ولا تتركّب ولا تنحذف.
// الاشتراك يتسجّل مرة وحدة من mstrmnd-link?action=subscribe. التوقيع X-Signature = hmac_sha256(الجسم، مفتاح الـ API)،
// فاللي ما عندهش المفتاح ما يقدرش يبعت أحداث مزوّرة. ما يرجّع حتى بيانات.
// * كل حدث يتحفظ في mstrmnd_events بلا بيانات الزبون (الاسم والرقم والخانات، روابط بطاقته، ومكانه)، والربط ينسخ بطاقة الزبون في دورته الجاية.
// * تركيب البطاقة (CardInstalledEvent) يتزاد لـ mstrmnd_transactions كـ «Card installed» بمصدره (utm: qr ولا direct)
//   برقم سالب (−رقم الحدث)، نفس الصف اللي كان يجي من نسخة العمليات قبل.
// * المسح والختم: يتحفظو في mstrmnd_events بس لين نشوفو أول حدث حقيقي فيه الموظف ولا الفرع (user)، وبعدها نربطوهم بتقرير الفروع.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
// custom_fields فيها اسم الزبون ورقمه، والروابط تركّب بطاقته في أي تليفون.
const PERSONAL = /phone|name|email|birth|surname|address|custom_fields|link|latitude|longitude/i;

async function hmacHex(key: string, body: string) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(body)));
  return [...sig].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function same(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
const at = (v: unknown) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  const t = Number.isFinite(n) ? new Date(n > 1e12 ? n : n * 1000) : new Date(String(v));
  return Number.isNaN(t.getTime()) ? null : t.toISOString();
};

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("POST only", { status: 405 });
  const key = Deno.env.get("MSTRMND_API_KEY")?.trim();
  if (!key) return new Response("not ready", { status: 503 });
  const raw = await req.text();
  const sig = (req.headers.get("x-signature") ?? "").trim().toLowerCase();
  if (!sig || !same(sig, await hmacHex(key, raw))) return new Response("bad signature", { status: 401 });

  let b: any;
  try { b = JSON.parse(raw); } catch { return new Response("bad json", { status: 400 }); }
  if (b?.is_sandbox) return new Response("ok");
  const event = String(b?.event ?? "").slice(0, 80);
  const d = (b?.data && typeof b.data === "object" ? b.data : {}) as Record<string, any>;
  const payload = Object.fromEntries(Object.entries(d).filter(([k]) => !PERSONAL.test(k)));

  const row = {
    event, serial: d.serial_number ?? null, customer_id: d.cardholder_id ?? null,
    template_id: d.template_id != null ? Number(d.template_id) : null, utm: d.utm_source ?? null, user: d.user ?? null,
    purchase_sum: d.operationPurchaseSum != null ? Number(d.operationPurchaseSum) : null,
    comment: d.operationComment ?? null, at: at(d.timestamp ?? b?.timestamp), payload,
    tx_operation: event === "CardInstalledEvent" ? "Card installed" : null,
  };
  const { data: saved, error } = await db.from("mstrmnd_events").insert(row).select("id").single();
  // MSTRMND يعاود يبعت الحدث لو ما رجّعناش 2xx.
  if (error) return new Response("db error", { status: 500 });

  if (row.tx_operation && row.customer_id) {
    await db.from("mstrmnd_transactions").upsert({
      id: -Number(saved.id), customer_id: row.customer_id, template_id: row.template_id, operation: row.tx_operation,
      amount: null, purchase_sum: null, location: null, manager: null, device: d.device_type ?? null, utm: row.utm,
      reversed: false, created_at: row.at ?? new Date().toISOString(),
    });
  }
  return new Response("ok");
});
