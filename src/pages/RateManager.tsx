// «قيّم مشرفك»: الموظف يفتحها من التطبيق بحسابه — نفس استمارة التقييم (مشرف فرعه بس، مرتين في
// الشهر؛ «قيّم نفسك» ملغية — SELF_EVAL_ENABLED)، لكن نعرفوه من حسابه فما يختارش اسمه. ما يشوفش أي تقييم عليه (لا من مشرفه ولا غيره)، وتقييمه
// لمشرفه سري — ما يشوفه إلا الإدارة.
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";
import EvaluationForm from "@/components/EvaluationForm";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

export default function RateManager() {
  const { data, isLoading, error } = useQuery({
    queryKey: ["eval-my-access"],
    queryFn: async () => {
      const { data, error } = await db.rpc("eval_my_access");
      if (error) throw error;
      return (data ?? null) as { token: string; staff_id: string } | null;
    },
  });
  if (isLoading) return <div className="flex justify-center py-12"><Loader2 className="size-6 animate-spin text-primary" /></div>;
  if (error) return <Card className="p-4 text-sm text-destructive">ما قدرناش نفتحوا التقييم: {(error as Error).message}</Card>;
  if (!data) return <Card className="p-4 text-sm">حسابك مش مربوط بالتقييم — كلّم الإدارة.</Card>;
  return (
    <div className="mx-auto max-w-xl space-y-3">
      <Card className="p-3 text-sm">
        قيّم مشرف فرعك. <b>تقييمك لمشرفك سري</b>: ما يشوفه إلا الإدارة.
      </Card>
      <EvaluationForm token={data.token} meId={data.staff_id} />
    </div>
  );
}
