// شريط حساب التجربة (Staff): موظف عادي بصلاحيات موظف بالضبط، يبدّل فرعه من هنا باش المالك يشوف
// اللي يشوفه موظف في أي فرع من غير ما يدخل على حساباتهم. يظهر بس للحساب المعلّم is_preview.
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";

const BRANCHES: [string, string][] = [
  ["f6f83474-7f79-4a25-8c13-fa2ac2b9c7d9", "حي الأندلس"],
  ["98496b7a-6a0a-4360-8bdf-350f25666b12", "القادسية"],
  ["2ac024a6-bdac-4de8-88aa-54f86bc8c7af", "الجرابة"],
  ["1a113553-602b-433f-abaf-d4230bd70fa0", "النوفليين"],
];

export default function PreviewBranchBar() {
  const { user, profile } = useAuth();
  const [busy, setBusy] = useState(false);
  if (!user || !profile?.is_preview) return null;
  const pick = async (id: string) => {
    if (id === profile.branch_id || busy) return;
    setBusy(true);
    const { error } = await supabase.from("profiles").update({ branch_id: id }).eq("id", user.id);
    if (error) { setBusy(false); toast.error(error.message); return; }
    window.location.reload(); // كل الصفحات تقرا الفرع من الحساب — إعادة التحميل أضمن من تحديث كل شي
  };
  return (
    <div className="mb-3 rounded-xl border border-primary/40 bg-primary/10 p-2.5 print:hidden">
      <p className="mb-1.5 text-xs font-bold">حساب تجربة: تشوف بالضبط اللي يشوفه موظف في فرع —</p>
      <div className="flex gap-1.5 overflow-x-auto [scrollbar-width:none]">
        {BRANCHES.map(([id, name]) => (
          <button key={id} type="button" disabled={busy} onClick={() => pick(id)}
            className={`shrink-0 rounded-full border px-3 py-1.5 text-xs ${profile.branch_id === id ? "border-primary bg-primary text-primary-foreground font-bold" : "border-border bg-background"}`}>
            {name}
          </button>
        ))}
      </div>
    </div>
  );
}
