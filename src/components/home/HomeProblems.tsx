// في الرئيسية (المدير العام والمشرفين): أهم المشاكل المفتوحة — العاجلة واللي تحتاج متابعة — ورابط للقائمة كاملة.
import { Link } from "react-router-dom";
import { AlertTriangle, ChevronLeft } from "lucide-react";
import { Card } from "@/components/ui/card";
import { useAuth } from "@/hooks/useAuth";
import { ProblemRow, useProblems } from "@/pages/Problems";

export default function HomeProblems() {
  const { data } = useProblems();
  const isAdmin = useAuth().roles.includes("admin");
  // المدير العام عنده شريط MSTRMND فوق الصفحة (MstrmndDownBanner)، فما نكرروش نفس التنبيه هنا.
  const all = (data ?? []).filter((p) => !(isAdmin && p.key === "mstrmnd"));
  const top = all.filter((p) => p.level !== "info").slice(0, 4);
  if (!all.length) return null;
  return (
    <Card className="space-y-2 p-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 font-bold"><AlertTriangle className="size-4 text-destructive" />مشاكل تحتاج تدخّل</h2>
        <Link to="/problems" className="flex items-center text-xs text-primary">الكل ({all.length})<ChevronLeft className="size-3.5" /></Link>
      </div>
      {top.length ? top.map((p) => <ProblemRow key={p.key} p={p} />) : <p className="text-xs text-muted-foreground">ما فيش حاجة عاجلة — فيه {all.length} ملاحظة للتحسين.</p>}
    </Card>
  );
}
