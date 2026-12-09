// «الموظفين» للمدير العام — 5 خانات، وكل اللي يعاود نفس الأرقام صار «تفاصيل أكثر» تحت خانته:
//  • أرقام الشهر: تقرير الشهر (الخلاصة، الفروع، المشرفين، الموظفين، كرت لكل واحد) — وتحته: ترتيب الفروع والموظفين
//    بأي مقياس (كان في «المحلات»)، المقارنة مع التقييم، كل أرقام البائعين، وتسجيل الزبائن.
//  • الاجتماع: اللي يتعرض قدام الموظفين — وتحته: اللي يشوفوه الموظفين في تليفوناتهم (المتصدرون).
//  • الحضور: البصمة والغياب والخصم — وتحته: سرعة الرد في قروب الواتساب (كانت في «المحلات»).
//  • التقييم: اللوحة والاستمارات.  • الحسابات: حسابات الموظفين وصلاحياتهم.
// الشهر واحد للصفحة كلها (?period=): يبدا على الشهر الحالي من أول يوم (الشهر اللي فات زر في اختيار الشهر)،
// وأي جزء تختار فيه شهر الباقيين يمشوا عليه.
// الروابط القديمة (?tab=compare، numbers، customers، leaderboard…) تفتح خانتها والقسم مفتوح فوق (PageTabs).
import { lazy } from "react";
import PageTabs, { type PageTab } from "@/components/PageTabs";
import { PeriodDefaultProvider, currentMonth } from "@/hooks/usePeriodParam";

const TeamCompare = lazy(() => import("@/components/team/TeamCompare"));
const MonthReport = lazy(() => import("@/components/team/MonthReport"));
const MeetingBoard = lazy(() => import("@/components/team/MeetingBoard"));
const BranchStaffBoard = lazy(() => import("@/components/team/BranchStaffBoard"));
const StaffEval = lazy(() => import("@/pages/StaffEval"));
const CustomerCapture = lazy(() => import("@/components/amarsoft/CustomerCapture"));
const Evaluations = lazy(() => import("@/pages/Evaluations"));
const Leaderboard = lazy(() => import("@/pages/Leaderboard"));
const Staff = lazy(() => import("@/pages/Staff"));
const Attendance = lazy(() => import("@/components/team/Attendance"));
const WhatsAppReplies = lazy(() => import("@/components/team/WhatsAppReplies"));

const TABS: PageTab[] = [
  { key: "report", label: "أرقام الشهر", render: () => <MonthReport />,
    hint: "الشهر كامل: الخلاصة والتغيير عن الشهر اللي فات، الأحسن والأضعف، الفروع، وكرت لكل موظف.",
    sections: [
      { key: "ranking", label: "ترتيب الفروع والموظفين", render: () => <BranchStaffBoard />,
        hint: "كل فرع بنقاطه وتحته موظفينه — رتّب بالنقاط ولا الوزن ولا السعر ولا أي مقياس." },
      { key: "compare", label: "المقارنة مع التقييم", render: () => <TeamCompare />,
        hint: "الفروع جنب بعض وموظفين كل فرع في سطر: المبيعات، الربح فوق الذهب، تسجيل الزبون، والتقييم." },
      { key: "numbers", label: "كل أرقام البائعين", render: () => <StaffEval />,
        hint: "بالتفصيل: المبيعات، الأسعار، الزبائن، البضاعة، أوقات البيع، وكيف تنحسب النقاط من 100." },
      { key: "customers", label: "تسجيل الزبائن", render: () => <CustomerCapture />,
        hint: "كل فرع وكل بائع: يكتب اسم ورقم الزبون في الفاتورة ولا لا." },
    ] },
  { key: "meeting", label: "الاجتماع", render: () => <MeetingBoard />,
    hint: "يتعرض قدام الموظفين: الجوايز أول، وبعدها الترتيب والجداول (أعداد بلا فلوس لكل موظف).",
    sections: [
      { key: "leaderboard", label: "اللي يشوفوه الموظفين في تليفوناتهم", render: () => <Leaderboard />,
        hint: "لوحة المتصدرين: الترتيب بالوزن بكلام بسيط، بلا أرقام." },
    ] },
  { key: "attendance", label: "الحضور", render: () => <Attendance />,
    hint: "من جهاز البصمة في كل فرع: الحضور والغياب والتأخير والخصم — واللي ما بصمش وعنده فواتير يبان «حضر بلا بصمة».",
    sections: [
      { key: "replies", label: "سرعة الرد في الواتساب", render: () => <WhatsAppReplies />,
        hint: "قروب الواتساب: كل فرع وكل موظف كم طلب رد عليه وفي كم دقيقة — ارفع ملف «تصدير الدردشة»." },
    ] },
  { key: "evaluations", label: "التقييم", render: () => <Evaluations />,
    hint: "المشرف يقيّم موظفينه كل يوم، والموظفين مشرفهم مرتين في الشهر. التقييم الذاتي لوحده للمقارنة." },
  { key: "accounts", label: "الحسابات", render: () => <Staff />,
    hint: "حسابات الموظفين في التطبيق: الصلاحيات، الفروع، النشاط، والأجهزة." },
];

export default function TeamHub() {
  return (
    <PeriodDefaultProvider value={currentMonth()}>
      <PageTabs tabs={TABS} />
    </PeriodDefaultProvider>
  );
}
