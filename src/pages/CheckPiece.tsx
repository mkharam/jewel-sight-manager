// «شيّك قطعة» (/check): لكل الموظفين — قبل ما تبيع قطعة، ولا لما أمارسوفت يقول «No Stock Available».
import { useSearchParams } from "react-router-dom";
import PieceCheck from "@/components/stock/PieceCheck";

export default function CheckPiece() {
  const [params] = useSearchParams();
  return (
    <div className="mx-auto max-w-xl">
      <PieceCheck initialTag={params.get("tag") ?? ""} />
    </div>
  );
}
