// بطاقة "مبيعاتي" — كل موظف يشوف أداءه الشخصي (عدد القطع + القيمة) بدون حاجة يسأل
// المدير، عكس لوحة الصدارة في Staff.tsx اللي مقصورة على المدير العام. تعتمد على سياسة
// RLS "read own sales" (sold_by = auth.uid()) فيبقى كل موظف يشوف مبيعاته هو فقط.
import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Card } from "@/components/ui/card";
import { ImagePlus, TrendingUp } from "lucide-react";
import { formatCurrency, periodSpanISO, PERIOD_LABEL_SHORT, type Period } from "@/lib/constants";
import MonthPicker from "@/components/MonthPicker";
import type { MonthPeriod } from "@/lib/amarsoft";

export default function MySalesCard() {
  const { user, roles } = useAuth();
  // القيمة المالية للمبيعات معلومة إدارية — الموظف يشوف عدد القطع اللي باعها (تحفيز/تتبّع
  // ذاتي) بس مش قيمتها بالدينار؛ المدير والمدير العام يشوفوا الاتنين زي لوحة الصدارة.
  const canSeeValue = roles.includes("admin") || roles.includes("manager");
  const [period, setPeriod] = useState<Period | MonthPeriod>("today");

  // react-query لا useEffect يدوي: البطاقة بهذا تدخل ضمن الكاش المشترك، فتتحدّث تلقائياً
  // فور تسجيل أي بيع (راجع invalidateInventoryAndSales) بدل أن تبقى على رقمها القديم حتى
  // إعادة تحميل الصفحة. keepPreviousData يمنع وميض "—" عند تبديل الفترة أو إعادة الجلب.
  const { data: stats } = useQuery({
    queryKey: ["my-sales", user?.id, period],
    enabled: !!user,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const { since, until } = periodSpanISO(period);
      // تصوير البضاعة وإدخالها شغل حقيقي للموظف لم يكن يظهر له في أي مكان — يراه الآن
      // بجانب مبيعاته. المؤرشف مستبعد كي لا تُحسب دفعات الاختبار.
      const [salesRes, addedRes] = await Promise.all([
        supabase
          .from("sales")
          .select("final_price")
          .eq("sold_by", user!.id)
          .gte("sold_at", since).lt("sold_at", until)
          .is("returned_at", null),
        supabase
          .from("products")
          .select("id", { count: "exact", head: true })
          .eq("created_by", user!.id)
          .gte("created_at", since).lt("created_at", until)
          .neq("status", "archived"),
      ]);
      if (salesRes.error) throw salesRes.error;
      const rows = salesRes.data ?? [];
      return {
        count: rows.length,
        total: rows.reduce((s, r) => s + (Number(r.final_price) || 0), 0),
        added: addedRes.count ?? 0,
      };
    },
  });

  if (!user) return null;

  // سطر واحد لا ثلاثة: البطاقة معلومة مساعدة لا الغرض الأساسي من الشاشة، وكانت تدفع
  // أول صف قطع خارج الشاشة على الهاتف. العنوان والرقم ومبدّل الفترة كلهم في صف واحد.
  return (
    <Card className="px-3 py-2 bg-gold-soft border-primary/20 flex items-center justify-between gap-2 flex-wrap">
      <p className="text-sm font-semibold flex items-center gap-1.5">
        <TrendingUp className="size-4 text-primary shrink-0" />
        مبيعاتي
        <span className="font-bold mr-1">{stats?.count ?? "—"}</span>
        <span className="text-xs text-muted-foreground">قطعة</span>
        {canSeeValue && stats && (
          <span className="text-primary font-bold text-xs mr-1">· {formatCurrency(stats.total)}</span>
        )}
        {!!stats?.added && (
          <span className="text-xs text-muted-foreground flex items-center gap-1 mr-1">
            <ImagePlus className="size-3.5 text-primary" />
            <span className="font-bold text-foreground">{stats.added}</span> أضفتها
          </span>
        )}
      </p>
      <div className="flex rounded-lg border overflow-hidden shrink-0">
        {(Object.keys(PERIOD_LABEL_SHORT) as Period[]).map((p) => (
          <button
            key={p}
            onClick={() => setPeriod(p)}
            className={`px-2 h-7 text-[11px] font-semibold transition-colors ${
              period === p ? "bg-primary text-primary-foreground" : "bg-background text-muted-foreground"
            }`}
          >
            {PERIOD_LABEL_SHORT[p]}
          </button>
        ))}
      </div>
      <div className="w-full"><MonthPicker value={period} onChange={(m) => setPeriod(m as MonthPeriod)} n={6} /></div>
    </Card>
  );
}
