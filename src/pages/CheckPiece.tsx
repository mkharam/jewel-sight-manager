// «شيّك قطعة» (/check): لكل الموظفين — قبل ما تبيع قطعة، ولا لما أمارسوفت يقول «No Stock Available».
// الإدارة والمشرفين والمدراء يتحوّلوا لـ «المخزون والجرد» (خانة «شيّك وجرد»، ولا «كل الناقص» تحت «المشاكل»)
// باش التشييك والجرد والمشاكل يكونوا في مكان واحد.
import { Navigate, useSearchParams } from "react-router-dom";
import PieceCheck from "@/components/stock/PieceCheck";
import { useAuth, isManagerOrAdmin } from "@/hooks/useAuth";

export default function CheckPiece() {
  const [params] = useSearchParams();
  const { roles } = useAuth();
  const tag = params.get("tag") ?? "";
  if (isManagerOrAdmin(roles)) {
    const n = new URLSearchParams({ tab: params.get("tab") === "missing" ? "gaps" : "check" });
    if (tag) n.set("tag", tag);
    return <Navigate to={`/stock?${n}`} replace />;
  }
  return (
    <div className="mx-auto max-w-xl">
      <PieceCheck initialTag={tag} />
    </div>
  );
}
