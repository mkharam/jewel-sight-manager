// «كاتب الفواتير» في كمبيوتر المحل (scripts/amarsoft-typer): يجيب بيعات التلفون اللي تستنى فاتورة أمارسوفت في فرعه،
// ويعلّم البيعة اللي انكتبت. الكمبيوتر يدخل بمفتاحه (x-device-key) — الإدارة تطلّعه من صفحة «بيع من التلفون»،
// وهنا نقارنوا بصمته (sha256) بس. المفتاح يشوف فرعه بس، ويتلغى من نفس الصفحة.
//   GET  ?action=pending        → { branch, device, now, salesmen[], sales[] } (المبالغ بالدينار)
//   POST ?action=typed {id, undo?} → { ok }   (undo: الموظف ما حفظش الفاتورة — ترجع «ما انكتبتش»)
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });

async function sha256Hex(text: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

Deno.serve(async (req) => {
  const key = (req.headers.get("x-device-key") ?? "").trim();
  if (!/^psd_[0-9a-f]{48}$/.test(key)) return json(401, { error: "missing or malformed x-device-key" });
  const hash = await sha256Hex(key);
  const action = new URL(req.url).searchParams.get("action") ?? "pending";
  try {
    if (action === "pending" && req.method === "GET") {
      const { data, error } = await db.rpc("phone_sale_feed", { p_key_hash: hash });
      if (error) return json(error.message.includes("bad key") ? 401 : 500, { error: error.message.includes("bad key") ? "bad key" : error.message });
      return json(200, data);
    }
    if (action === "typed" && req.method === "POST") {
      const b = await req.json().catch(() => ({}));
      const id = String(b.id ?? "");
      if (!/^[0-9a-f-]{36}$/.test(id)) return json(400, { error: "id" });
      const { data, error } = await db.rpc("phone_sale_mark_typed", { p_key_hash: hash, p_id: id, p_undo: !!b.undo });
      if (error) return json(error.message.includes("bad key") ? 401 : 500, { error: error.message.includes("bad key") ? "bad key" : error.message });
      return json(data ? 200 : 404, { ok: !!data });
    }
    return json(400, { error: "use GET ?action=pending or POST ?action=typed" });
  } catch (e) {
    return json(500, { error: String((e as Error).message) });
  }
});
