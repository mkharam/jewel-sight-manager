// QR بطاقة الولاء لكل فرع: الرابط فيه الفرع (utm_source=b05)، وMSTRMND يسجّله في «Card installed» — فالزبون ينحسب
// لفرعه من أول ما يركّب البطاقة، حتى قبل الفاتورة (mstrmnd_customer_branches_all → qr).
// BranchQr: في «لوحة الولاء» قدام الزبون. BranchQrPrint: QR كل فرع للطباعة (ستيكر على الكاونتر).
import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { QRCodeSVG } from "qrcode.react";
import { Download, Printer } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { sb } from "@/lib/amarsoft";
import { WALLET_CARDS, cardInstallUrl } from "@/lib/loyalty";

const LOYALTY = WALLET_CARDS.find((x) => x.key === "loyalty")!;
export const branchQrUrl = (code: string) => cardInstallUrl(LOYALTY.hash, code);

/** QR الفرع في اللوحة — ويسجّل إنه ظاهر في الفرع (نفس «بطاقة جديدة»). */
export function BranchQr({ code, name }: { code: string; name?: string | null }) {
  useEffect(() => {
    const ping = () => { if (document.visibilityState === "visible") sb.rpc("loyalty_qr_shown", { p_branch: code }).then(() => undefined, () => undefined); };
    ping();
    const t = setInterval(ping, 120_000);
    return () => clearInterval(t);
  }, [code]);
  return (
    <Card className="flex flex-col items-center gap-2 p-4 text-center">
      <p className="font-bold">ما عندكش بطاقة الولاء؟ امسح وركّبها</p>
      <div className="rounded-xl bg-white p-3"><QRCodeSVG value={branchQrUrl(code)} size={200} /></div>
      <p className="text-xs text-muted-foreground">كل شرية تنحسبلك، وتطلع برونزي ثم فضي ثم ذهبي بخصم أكبر{name ? ` · ${name}` : ""}</p>
    </Card>
  );
}

type Branch = { code: string; name: string };

function PrintCard({ b }: { b: Branch }) {
  const ref = useRef<HTMLDivElement>(null);
  const download = () => {
    const svg = ref.current?.querySelector("svg");
    if (!svg) return;
    const blob = new Blob([new XMLSerializer().serializeToString(svg)], { type: "image/svg+xml" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `qr-loyalty-${b.code}.svg`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  return (
    <Card className="flex flex-col items-center gap-2 p-4 text-center break-inside-avoid">
      <p className="text-lg font-bold">{b.name}</p>
      <div ref={ref} className="rounded-xl bg-white p-3"><QRCodeSVG value={branchQrUrl(b.code)} size={240} includeMargin /></div>
      <p className="text-sm font-semibold">امسح وركّب بطاقة الولاء</p>
      <p dir="ltr" className="break-all text-[10px] text-muted-foreground">{branchQrUrl(b.code)}</p>
      <Button size="sm" variant="outline" className="print:hidden" onClick={download}><Download className="size-4 me-1" /> تحميل للطباعة</Button>
    </Card>
  );
}

/** QR كل فرع (الفروع اللي متاحة للمستخدم) — يتطبع ويتلصق في المحل. */
export function BranchQrPrint() {
  const { data: branches } = useQuery({
    queryKey: ["loyalty-counter-branches"],
    queryFn: async () => {
      const { data, error } = await sb.rpc("loyalty_counter_branches");
      if (error) throw error;
      return (data ?? []) as Branch[];
    },
  });
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <p className="text-sm text-muted-foreground">
          كل فرع QR خاص بيه: الزبون اللي يركّب البطاقة منه ينحسب للفرع من أول لحظة، حتى قبل الفاتورة.
          شيلوا أي QR قديم عام من المحلات.
        </p>
        <Button size="sm" onClick={() => window.print()}><Printer className="size-4 me-1" /> اطبع</Button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {(branches ?? []).map((b) => <PrintCard key={b.code} b={b} />)}
      </div>
    </div>
  );
}
