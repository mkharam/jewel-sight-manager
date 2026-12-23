// شريط أحمر للمدير العام فوق كل الصفحات: ربط MSTRMND واقف — من امتى، شن متأثر، وشن يدير.
// صار 22–23 ديسمبر 2026: الحساب توقف ليلة كاملة وما حد درى. ما يتخبّاش بالـ×: يروح وحده بعد أول دورة ناجحة.
import { AlertTriangle } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useMstrmndStatus } from "@/hooks/useMstrmndStatus";
import { formatTripoli } from "@/lib/amarsoft";
import { OUTAGE_ACTION, OUTAGE_AFFECTED, OUTAGE_TITLE } from "@/lib/mstrmndHealth";

export default function MstrmndDownBanner() {
  const { roles } = useAuth();
  const isAdmin = roles.includes("admin");
  const { health } = useMstrmndStatus(isAdmin);
  if (!isAdmin || health.state !== "down") return null;
  return (
    <div role="alert" className="mb-2 flex items-start gap-2 rounded-lg border border-destructive/50 bg-destructive/10 p-2.5 text-xs">
      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" />
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="text-sm font-bold text-destructive">
          {OUTAGE_TITLE[health.kind]}{health.since ? ` — آخر مرة خدم: ${formatTripoli(health.since)}` : ""}
        </p>
        <p><b>المتأثر:</b> {OUTAGE_AFFECTED}</p>
        <p><b>شن تدير:</b> {OUTAGE_ACTION[health.kind]}</p>
        {health.error && (
          <details>
            <summary className="cursor-pointer text-muted-foreground">رسالة الخطأ</summary>
            <p dir="ltr" className="break-words text-start text-muted-foreground">{health.error}</p>
          </details>
        )}
      </div>
    </div>
  );
}
