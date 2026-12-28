// «المخزون والجرد»: 3 خانات —
//   المخزون: شن موجود في كل فرع (أمارسوفت)، وتحته تقرير التطبيق الشهري.
//   شيّك وجرد: كل اللي تشيّك بيه في صفحة وحدة — شيّك قطعة، والجرد بالباركود، وجرد قطع التطبيق.
//   المشاكل: قطع مختفية، موجودة و No Stock، كل الناقص (حسب حركات أمارسوفت)، والجرد بالصور.
// الروابط القديمة (?tab=scan، appcount، photos، /check للإدارة…) تفتح على قسمها.
import { lazy } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { sb } from "@/lib/amarsoft";
import PageTabs, { type PageTab } from "@/components/PageTabs";
import { useAuth } from "@/hooks/useAuth";

const PosStock = lazy(() => import("@/pages/PosStock"));
const PosCount = lazy(() => import("@/pages/PosCount"));
const StockTake = lazy(() => import("@/pages/StockTake"));
const Reports = lazy(() => import("@/pages/Reports"));
const PieceCheck = lazy(() => import("@/components/stock/PieceCheck"));
const MissingPieces = lazy(() => import("@/components/stock/MissingPieces"));
const MovementReport = lazy(() => import("@/components/stock/MovementReport"));
const NoStockPresent = lazy(() => import("@/components/stock/NoStockPresent"));
const BranchPhotoInventory = lazy(() => import("@/components/stock/BranchPhotoInventory"));

export default function StockHub() {
  const { roles } = useAuth();
  const [params] = useSearchParams();
  const isAdmin = roles.includes("admin");
  const canApp = isAdmin || roles.includes("supervisor");
  // قطع اختفت آخر يومين + بلاغات الموظفين المفتوحة — رقم أحمر على خانة «المشاكل».
  const { data: recent } = useQuery({
    queryKey: ["stock-issues-recent"],
    refetchInterval: 5 * 60_000,
    queryFn: async () => ((await sb.rpc("stock_issues_recent")).data ?? null) as { vanished: number; reports: number } | null,
  });
  const tag = params.get("tag") ?? "";
  const tabs: PageTab[] = [
    { key: "amarsoft", label: "المخزون", render: () => <PosStock />,
      hint: "القطع الموجودة في كل فرع حسب أمارسوفت، بالنوع والعيار والوزن.",
      sections: isAdmin ? [{ key: "app", label: "تقرير مخزون التطبيق الشهري", render: () => <Reports />,
        hint: "مخزون التطبيق، الحركة، والتحويلات شهر بشهر." }] : undefined },
    { key: "check", label: "شيّك وجرد", render: () => <div className="mx-auto max-w-xl"><PieceCheck key={tag} initialTag={tag} /></div>,
      hint: "اكتب ولا امسح باركود قطعة — يقولك وين هي وليش ما تتباعش لو فيها مشكلة.",
      sections: [
        { key: "scan", label: "الجرد بالباركود", render: () => <PosCount />,
          hint: "امسح ليبل كل قطعة في الفرع — يقارنها فوراً بمخزون أمارسوفت ويوريك الناقص والزايد." },
        ...(canApp ? [{ key: "appcount", label: "جرد قطع التطبيق", render: () => <StockTake />,
          hint: "جرد القطع المسجّلة في التطبيق واحدة واحدة: موجودة ولا ناقصة." }] : []),
      ] },
    { key: "missing", label: "المشاكل", render: () => <MissingPieces />, count: (recent?.vanished ?? 0) + (recent?.reports ?? 0) || undefined,
      hint: "قطع مختفية: في المحل لكن أمارسوفت يقول «No Stock» — السبب، مين مسح مستندها، وبلاغات الموظفين.",
      sections: [
        { key: "nostock", label: "موجودة و No Stock", render: () => <NoStockPresent />,
          hint: "قطع في المحل (مسجّلة، ولا انمسحت في جرد، ولا عليها بلاغ) وأمارسوفت يقول «No Stock Available» — السبب والحل." },
        { key: "gaps", label: "كل الناقص", render: () => <div className="mx-auto max-w-xl"><MovementReport /></div>,
          hint: "قطع الفرع حسب حركاتها في أمارسوفت اللي مش مسجّلة في التطبيق، والمسجّلة اللي طلعت." },
        ...(canApp ? [{ key: "photos", label: "القطع المصوّرة", render: () => <BranchPhotoInventory />,
          hint: "لكل فرع: القطع المصوّرة مقارنة بأمارسوفت، المشاكل بصورها وسببها، وحسابات أمارسوفت." }] : []),
      ] },
  ];
  return <PageTabs tabs={tabs} />;
}
