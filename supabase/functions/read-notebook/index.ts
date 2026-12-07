// «الكراسة»: يقرا صورة صفحة من كراسة الفرع (مكتوبة بخط اليد) ويطلّع سطورها: مصروف، سداد دين، دين جديد، بيع، غيره —
// بالمبلغ والاسم والملاحظة. النتيجة تتحفظ في notebook_pages.ai، والمدير يراجعها ويسجّلها (ما تتسجّلش وحدها).
// Body: { page_id }. لازم مستخدم مسجّل؛ والصفحة لازم يقدر يقراها (المدير العام ولا المشرف العام).
// مستقلة (ما تستوردش _shared/lovable-ai.ts) — نفس مفتاح وموديلات Gemini اللي يستعملها التطبيق.
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";

const MODELS = ["gemini-3.6-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-flash-latest"];

const SCHEMA = {
  type: "OBJECT",
  properties: {
    date_text: { type: "STRING", nullable: true },
    lines: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          kind: { type: "STRING" },
          amount: { type: "NUMBER", nullable: true },
          name: { type: "STRING", nullable: true },
          phone: { type: "STRING", nullable: true },
          note: { type: "STRING", nullable: true },
          raw: { type: "STRING" },
          doubt: { type: "STRING", nullable: true },
        },
        propertyOrdering: ["kind", "amount", "name", "phone", "note", "raw", "doubt"],
      },
    },
    totals: {
      type: "OBJECT",
      nullable: true,
      properties: {
        opening: { type: "NUMBER", nullable: true },
        income: { type: "NUMBER", nullable: true },
        out: { type: "NUMBER", nullable: true },
        balance: { type: "NUMBER", nullable: true },
      },
      propertyOrdering: ["opening", "income", "out", "balance"],
    },
    unclear: { type: "STRING", nullable: true },
  },
  propertyOrdering: ["date_text", "lines", "totals", "unclear"],
};

const PROMPT =
  `أنت تقرا صفحة من «كراسة» محل ذهب في ليبيا، مكتوبة بخط اليد بالعربي (وأحياناً أرقام هندية ١٢٣ ولا إنجليزية 123).\n` +
  `الصفحة غالباً فيها عمودين: «الواصل» (الفلوس اللي دخلت: الرصيد اللي قبل، والبيعات) و«السحب» (الفلوس اللي طلعت: المصروفات،\n` +
  `والسحب الخاص لناس بأسماءهم، ودفعات). وتحت فيها مجاميع: الإجمالي، السحب، المتبقي، المعدود.\n` +
  `أعد JSON فقط: {"date_text":null,"lines":[{"kind":"expense","amount":0,"name":null,"phone":null,"note":null,"raw":"...","doubt":null}],` +
  `"totals":{"opening":null,"income":null,"out":null,"balance":null},"unclear":null}\n\n` +
  `لكل سطر مكتوب في الصفحة سطر في lines بنفس الترتيب (عمود الواصل الأول، بعدها عمود السحب):\n` +
  `- kind: واحد من:\n` +
  `  · "expense" مصروف المحل (أكل، فطور، غداء، قهوة، مواصلات، نقل، إيجار سيارة، عمال، بنزين، كهرباء، تصوير، اشتراك، تنظيف، صيانة، أكياس، علب، مرتب…).\n` +
  `  · "personal" سحب خاص لشخص (مكتوب اسم شخص ومعاه كلمة «خاص»، ولا سلفة لشخص بالاسم). name = اسم الشخص.\n` +
  `  · "payment" زبون دفع فلوس على دينه (دفع، سدد، استلمنا، قسط، من حساب).\n` +
  `  · "debt" دين جديد على زبون (عليه، باقي، دين، آجل، ما دفعش).\n` +
  `  · "sale" بيعة في عمود الواصل (وزن، رقم قطعة، نوعها، والمبلغ). حط الوزن ورقم القطعة في note.\n` +
  `  · "other" أي حاجة ثانية: الرصيد اللي قبل، المجاميع (الإجمالي، السحب، المتبقي، المعدود)، التاريخ، ملاحظة.\n` +
  `- amount: المبلغ بالدينار كرقم (حوّل الأرقام الهندية). لو المبلغ مش مقروء أبداً خليه null.\n` +
  `- name: اسم الزبون ولا الشخص، ولا وصف المصروف (مثلاً "غداء"). null لو مافيش.\n` +
  `- phone: رقم تليفون لو مكتوب، وإلا null.\n` +
  `- note: أي تفصيل زيادة (رقم فاتورة، وزن، رقم قطعة…)، وإلا null.\n` +
  `- raw: السطر كما هو مكتوب بالضبط قدر ما تقدر.\n` +
  `- doubt: null لو السطر واضح تماماً. لو أي حاجة فيه مش واضحة (رقم ممكن يكون غير، كلمة ما تنقراش، شخبطة، رقم فوق رقم)\n` +
  `  اكتب بالليبي شن بالضبط مش واضح وشن الاحتمالات، مثلاً: "الرقم ممكن 710 ولا 2710" ولا "الاسم مش واضح". لا تخبّي الشك.\n` +
  `- totals: الأرقام المكتوبة في المجاميع كما هي: opening الرصيد اللي قبل، income الإجمالي، out مجموع السحب الكامل\n` +
  `  (لو مكتوب السحب وبعده سطر زيادة، out هو الرقم النهائي)، balance المتبقي ولا المعدود. null للي مش مكتوب.\n` +
  `- راجع روحك: مجموع سطور السحب (expense + personal + غيرها في عمود السحب) لازم يساوي out. لو ما يساويش،\n` +
  `  دوّر على السطر اللي قريته غلط، صلّحه لو الصورة تسمح، وإلا اكتب في doubt متاعه إن المجموع ما يطابقش.\n` +
  `- date_text: التاريخ لو مكتوب في الصفحة كما هو، وإلا null.\n` +
  `- unclear: ملاحظة عامة على الصفحة لو فيه حاجة (جزء مقطوع، صورة ضبابية)، وإلا null.\n` +
  `اقرا اللي مكتوب فعلاً بس. ما تزيدش سطور مش موجودة.`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const auth = req.headers.get("Authorization") ?? "";
    const url = Deno.env.get("SUPABASE_URL")!;
    const user = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
    const { data: u } = await user.auth.getUser();
    if (!u?.user) return json({ error: "سجّل الدخول" }, 401);
    const { data: ok } = await user.rpc("is_admin_or_supervisor", { _user_id: u.user.id });
    if (!ok) return json({ error: "للمدير العام والمشرف العام بس" }, 403);

    const { page_id } = await req.json();
    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: page, error: pe } = await admin.from("notebook_pages").select("id, image_path").eq("id", page_id).single();
    if (pe || !page) return json({ error: "الصفحة مش موجودة" }, 404);
    const { data: file, error: fe } = await admin.storage.from("notebook").download(page.image_path);
    if (fe || !file) return json({ error: "ما قدرناش نجيبو الصورة" }, 404);
    const bytes = new Uint8Array(await file.arrayBuffer());
    let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    const b64 = btoa(bin);
    const mime = file.type || "image/jpeg";

    const raw = (Deno.env.get("GOOGLE_API_KEY") ?? Deno.env.get("GEMINI_API_KEY") ?? "").trim().replace(/^["']|["']$/g, "");
    if (!raw) return json({ error: "مفتاح Gemini مش معدّ" }, 500);
    let result: unknown = null, used = "", lastErr = "";
    for (const model of MODELS) {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-goog-api-key": raw },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: PROMPT }] },
          contents: [{ role: "user", parts: [{ text: "اقرا صفحة الكراسة هذي وأعد JSON فقط." }, { inlineData: { mimeType: mime, data: b64 } }] }],
          generationConfig: { responseMimeType: "application/json", responseSchema: SCHEMA, temperature: 0.1 },
        }),
      });
      if (!res.ok) { lastErr = `${model} ${res.status}`; if (res.status === 401 || res.status === 403) break; continue; }
      const data = await res.json();
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
      try { result = JSON.parse(text); } catch { const m = text.match(/\{[\s\S]*\}/); result = m ? JSON.parse(m[0]) : null; }
      if (result) { used = model; break; }
    }
    if (!result) return json({ error: "الذكاء الاصطناعي مشغول — جرّب بعد شوية", detail: lastErr, retryable: true }, 200);
    const ai = { ...(result as Record<string, unknown>), model: used };
    await admin.from("notebook_pages").update({ ai, ai_at: new Date().toISOString() }).eq("id", page.id);
    return json({ ai });
  } catch (e) {
    return json({ error: (e as Error).message }, 500);
  }
});

function json(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}
