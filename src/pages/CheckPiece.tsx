// «شيّك قطعة» (/check): لكل الموظفين — قبل ما تبيع قطعة، ولا لما أمارسوفت يقول «No Stock Available».
// للإدارة والمشرفين والمدراء خانة ثانية «كل الناقص»: قطع الفرع حسب حركاتها في أمارسوفت اللي مش مسجّلة في التطبيق.
import { lazy, Suspense } from "react";
import { useSearchParams } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import PieceCheck from "@/components/stock/PieceCheck";
import { useAuth } from "@/hooks/useAuth";

const MovementReport = lazy(() => import("@/components/stock/MovementReport"));

export default function CheckPiece() {
  const [params, setParams] = useSearchParams();
  const { roles } = useAuth();
  const canReport = roles.includes("admin") || roles.includes("supervisor") || roles.includes("manager");
  const tab = canReport && params.get("tab") === "missing" ? "missing" : "check";
  const setTab = (t: "check" | "missing") => setParams(t === "missing" ? { tab: "missing" } : {}, { replace: true });
  return (
    <div className="mx-auto max-w-xl space-y-3">
      {canReport && (
        <div className="grid grid-cols-2 gap-1.5">
          <Button variant={tab === "check" ? "default" : "outline"} onClick={() => setTab("check")}>شيّك قطعة</Button>
          <Button variant={tab === "missing" ? "default" : "outline"} onClick={() => setTab("missing")}>كل الناقص</Button>
        </div>
      )}
      {tab === "missing" ? (
        <Suspense fallback={<div className="flex justify-center py-12"><Loader2 className="size-6 animate-spin text-primary" /></div>}>
          <MovementReport />
        </Suspense>
      ) : (
        <PieceCheck initialTag={params.get("tag") ?? ""} />
      )}
    </div>
  );
}
