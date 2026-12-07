// اتلغى: «كاتب الفواتير» صار يدخل بحساب البرنامج العادي ويجيب البيعات من rpc/phone_sale_feed مباشرة
// (scripts/amarsoft-typer). الدالة هذي تقعد ترجّع 410 لين تنمسح من لوحة Supabase.
Deno.serve(() =>
  new Response(JSON.stringify({ error: "gone: log in with the app account and call rest/v1/rpc/phone_sale_feed" }), {
    status: 410, headers: { "Content-Type": "application/json" },
  }));
