// «بطاقة عن بعد»: الزبونة مش في المحل — نكتبوا اسمها ورقمها، تطلع البطاقة في MSTRMND (نفس «بطاقة جديدة»)،
// وتنفتح رسالة واتساب جاهزة بطريقة حلوة فيها رابط إضافة البطاقة للموبايل. الرسالة تتبعت بيدك (ما فيش إرسال آلي).
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Copy, Loader2, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { sb } from "@/lib/amarsoft";
import { cardPhone } from "@/lib/loyalty";
import { issueLoyaltyCard } from "@/lib/loyaltyIssue";

type Branch = { code: string; name: string; mine: boolean };
const OFFICE = "office";

const firstName = (n: string) => n.trim().split(/\s+/)[0] ?? "";
export function remoteMessage(name: string, url: string) {
  const f = firstName(name);
  return `مرحبا${f ? ` ${f}` : ""} 💚\n`
    + `أهلاً بيك في عائلة مجوهرات مخرّم ✨\n\n`
    + `جهّزنالك بطاقة الولاء متاعك 🎁\n`
    + `• كل شرية تنحسبلك\n• تطلع برونزي ثم فضي ثم ذهبي، بخصم لين 5%\n• شرياتك القديمة محسوبة\n\n`
    + `اضغط على الرابط وضيف البطاقة لموبايلك (Apple Wallet ولا Google Wallet) — ثواني بس:\n${url}\n\n`
    + `نستنوك في أقرب فرع 🌹`;
}

export default function RemoteCard() {
  const { data: branches } = useQuery({
    queryKey: ["loyalty-counter-branches"],
    queryFn: async () => {
      const { data, error } = await sb.rpc("loyalty_counter_branches");
      if (error) throw error;
      return (data ?? []) as Branch[];
    },
  });
  const [picked, setPicked] = useState<string | null>(null);
  const branch = picked ?? branches?.find((b) => b.mine)?.code ?? (branches?.length === 1 ? branches[0].code : null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ url: string; name: string; e164: string; existed: boolean } | null>(null);

  const checked = phone.replace(/\D/g, "").length >= 9 ? cardPhone(phone) : null;
  const ok = !!name.trim() && !!checked && !("error" in checked) && !!branch;

  const submit = async () => {
    if (!checked || "error" in checked || !branch) return;
    setBusy(true);
    const r = await issueLoyaltyCard(branch === OFFICE ? null : branch, name, phone);
    setBusy(false);
    if ("error" in r) { toast.error(r.error); return; }
    if (!r.url) { toast.error("البطاقة طلعت، لكن رابطها مازال ما بانش — جرّب بعد شوية من «بطاقات Wallet»"); return; }
    setDone({ url: r.url, name: name.trim(), e164: checked.e164, existed: r.existed });
  };

  if (done) {
    const text = remoteMessage(done.name, done.url);
    const wa = `https://wa.me/${done.e164.replace(/\D/g, "")}?text=${encodeURIComponent(text)}`;
    return (
      <Card className="space-y-3 p-4">
        <p className="font-bold">{done.existed ? "عندها بطاقة من قبل — الرابط جاهز" : "طلعت البطاقة ✓"} · {done.name} <span dir="ltr" className="text-xs text-muted-foreground">{done.e164}</span></p>
        <p className="whitespace-pre-line rounded-xl border bg-emerald-50 p-3 text-sm leading-relaxed text-emerald-950 dark:bg-emerald-950/40 dark:text-emerald-50">{text}</p>
        <div className="grid grid-cols-2 gap-2">
          <Button asChild className="bg-emerald-600 text-white hover:bg-emerald-700"><a href={wa} target="_blank" rel="noreferrer"><MessageCircle className="me-1 size-4" /> ابعت في واتساب</a></Button>
          <Button variant="outline" onClick={async () => { try { await navigator.clipboard.writeText(text); toast.success("تم نسخ الرسالة"); } catch { toast.error("ما قدرتش ننسخ"); } }}>
            <Copy className="me-1 size-4" /> انسخ الرسالة
          </Button>
        </div>
        <Button variant="ghost" size="sm" className="w-full" onClick={() => { setDone(null); setName(""); setPhone(""); }}>زبونة ثانية</Button>
      </Card>
    );
  }

  return (
    <Card className="space-y-2 p-4">
      <p className="font-bold">بطاقة ولاء عن بعد</p>
      <p className="text-xs text-muted-foreground">الزبونة مش في المحل: اكتب اسمها ورقمها، تطلع البطاقة، وتنفتحلك رسالة واتساب جاهزة فيها رابط الإضافة للموبايل.</p>
      {(branches?.length ?? 0) > 1 && (
        <div className="flex flex-wrap gap-1.5">
          {branches!.map((b) => (
            <button key={b.code} onClick={() => setPicked(b.code)}
              className={`rounded-full border px-2.5 py-1 text-xs ${branch === b.code ? "border-primary bg-primary text-primary-foreground" : ""}`}>{b.name}</button>
          ))}
          <button onClick={() => setPicked(OFFICE)}
            className={`rounded-full border border-dashed px-2.5 py-1 text-xs ${branch === OFFICE ? "border-primary bg-primary text-primary-foreground" : ""}`}>من الإدارة</button>
        </div>
      )}
      <input className="w-full rounded-md border bg-background px-3 py-2.5 text-sm" placeholder="الاسم" value={name} onChange={(e) => setName(e.target.value)} />
      <input className="w-full rounded-md border bg-background px-3 py-2.5 text-sm" placeholder="رقم الموبايل 09xxxxxxxx (أجنبي: +90…)" dir="ltr" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
      {checked && "error" in checked && <p className="text-xs text-destructive">{checked.error}</p>}
      <Button className="h-11 w-full" disabled={busy || !ok} onClick={submit}>
        {busy ? <Loader2 className="size-4 animate-spin" /> : "طلّع البطاقة وجهّز الرسالة"}
      </Button>
    </Card>
  );
}
