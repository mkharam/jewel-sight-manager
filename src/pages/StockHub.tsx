// «المخزون والجرد»: شن موجود في كل فرع (أمارسوفت)، والجرد بمسح الباركود، وجرد قطع التطبيق، وتقرير
// التطبيق الشهري — 3 خانات: المخزون (وتحته تقرير التطبيق)، قطع مختفية، والجرد (وتحته جرد قطع التطبيق والجرد بالصور).
// /count القديم يفتح على خانته.
import { lazy } from "react";
import { useQuery } from "@tanstack/react-query";
import { sb } from "@/lib/amarsoft";
import PageTabs, { type PageTab } from "@/components/PageTabs";
import { useAuth } from "@/hooks/useAuth";

const PosStock = lazy(() => import("@/pages/PosStock"));
const PosCount = lazy(() => import("@/pages/PosCount"));
const StockTake = lazy(() => import("@/pages/StockTake"));
const Reports = lazy(() => import("@/pages/Reports"));
const MissingPieces = lazy(() => import("@/components/stock/MissingPieces"));
const BranchPhotoInventory = lazy(() => import("@/components/stock/BranchPhotoInventory"));

export default function StockHub() {
  const { roles } = useAuth();
  const isAdmin = roles.includes("admin");
  const canApp = isAdmin || roles.includes("supervisor");
  // قطع اختفت آخر يومين + بلاغات الموظفين المفتوحة — رقم أحمر على خانة «قطع مختفية».
  const { data: recent } = useQuery({
    queryKey: ["stock-issues-recent"],
    refetchInterval: 5 * 60_000,
    queryFn: async () => ((await sb.rpc("stock_issues_recent")).data ?? null) as { vanished: number; reports: number } | null,
  });
  // 3 خانات؛ جرد قطع التطبيق وتقرير التطبيق صاروا «تفاصيل أكثر» تحت خانتهم.
  const tabs: PageTab[] = [
    { key: "amarsoft", label: "المخزون", render: () => <PosStock />,
      hint: "القطع الموجودة في كل فرع حسب أمارسوفت، بالنوع والعيار والوزن.",
      sections: isAdmin ? [{ key: "app", label: "تقرير مخزون التطبيق الشهري", render: () => <Reports />,
        hint: "مخزون التطبيق، الحركة، والتحويلات شهر بشهر." }] : undefined },
    { key: "missing", label: "قطع مختفية", render: () => <MissingPieces />, count: (recent?.vanished ?? 0) + (recent?.reports ?? 0) || undefined,
      hint: "قطع في المحل لكن أمارسوفت يقول «No Stock» — السبب، مين مسح مستندها، وبلاغات الموظفين." },
    { key: "scan", label: "الجرد", render: () => <PosCount />,
      hint: "امسح ليبل كل قطعة في الفرع — يقارنها فوراً بمخزون أمارسوفت ويوريك الناقص والزايد.",
      sections: canApp ? [{ key: "appcount", label: "جرد قطع التطبيق", render: () => <StockTake />,
        hint: "جرد القطع المسجّلة في التطبيق واحدة واحدة: موجودة ولا ناقصة." },
        { key: "photos", label: "جرد بالصور", render: () => <BranchPhotoInventory />,
          hint: "لكل فرع: القطع المصوّرة مقارنة بأمارسوفت، المشاكل بصورها وسببها، وحسابات أمارسوفت." }] : undefined },
  ];
  return <PageTabs tabs={tabs} />;
}
