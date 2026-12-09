// «الموظفين» للمدير العام: كل شي على الموظفين في صفحة وحدة —
//  • المقارنة: الفروع جنب بعض، وموظفين كل فرع مع بعض (المبيعات، الربح فوق الذهب، تسجيل الزبون، التقييم).
//  • أرقام البائعين: تفاصيل أرقام أمارسوفت والنقاط من 100.
//  • تسجيل الزبائن: كل فرع وكل بائع يكتب اسم ورقم الزبون في الفاتورة ولا لا (كانت خانة في «أمارسوفت»).
//  • تقرير الشهر: كل شي يتقيّم على الفروع والموظفين لشهر (نسخ، واتساب، Excel، طباعة).
//  • التقييم: اللوحة والاستمارات.  • الحضور: البصمة والغياب والخصم.  • المتصدرون.  • الحسابات: حسابات الموظفين وصلاحياتهم.
// كانت «التقييم» و«الموظفون» صفحتين منفصلتين؛ روابطهم القديمة تفتح على خانتها هنا (راجع App.tsx).
import { lazy } from "react";
import PageTabs, { type PageTab } from "@/components/PageTabs";

const TeamCompare = lazy(() => import("@/components/team/TeamCompare"));
const MonthReport = lazy(() => import("@/components/team/MonthReport"));
const MeetingBoard = lazy(() => import("@/components/team/MeetingBoard"));
const StaffEval = lazy(() => import("@/pages/StaffEval"));
const CustomerCapture = lazy(() => import("@/components/amarsoft/CustomerCapture"));
const Evaluations = lazy(() => import("@/pages/Evaluations"));
const Leaderboard = lazy(() => import("@/pages/Leaderboard"));
const Staff = lazy(() => import("@/pages/Staff"));
const Attendance = lazy(() => import("@/components/team/Attendance"));

// الأساسي قدام (المقارنة، للاجتماع، التقييم، الحضور)؛ الباقي تحت «أكثر» باش الشريط يقعد خفيف.
const TABS: PageTab[] = [
  { key: "compare", label: "المقارنة", render: () => <TeamCompare />,
    hint: "الفروع جنب بعض، وموظفين كل فرع مع بعض: المبيعات، الربح فوق الذهب، تسجيل الزبون، والتقييم." },
  { key: "meeting", label: "للاجتماع", render: () => <MeetingBoard />,
    hint: "تتعرض قدام الموظفين: بلا فلوس ولا أوزان لكل موظف — يسجّل الزبون، الولاء، زباين راجعين، ونوع البيع. المشرفين لحالهم." },
  { key: "evaluations", label: "التقييم", render: () => <Evaluations />,
    hint: "المشرف يقيّم موظفينه كل يوم، والموظفين مشرفهم مرتين في الشهر. التقييم الذاتي لوحده للمقارنة." },
  { key: "attendance", label: "الحضور", render: () => <Attendance />,
    hint: "من جهاز البصمة في كل فرع: الحضور والغياب والتأخير والخصم — واللي ما بصمش لكن عنده فواتير يبان «حضر بلا بصمة»." },
  { key: "report", label: "تقرير الشهر", more: true, render: () => <MonthReport />,
    hint: "كل شي يتقيّم على الفروع والموظفين لشهر في صفحة وحدة — تنسخها ولا تبعتها ولا تحمّلها Excel ولا تطبعها." },
  { key: "numbers", label: "أرقام البائعين", more: true, render: () => <StaffEval />,
    hint: "من فواتير أمارسوفت: الوزن، السعر فوق الذهب، الخصم، الزبائن، والنقاط من 100." },
  { key: "customers", label: "تسجيل الزبائن", more: true, render: () => <CustomerCapture />,
    hint: "كل فرع وكل بائع: يسجّل اسم ورقم الزبون في الفاتورة ولا لا." },
  { key: "leaderboard", label: "المتصدرون", more: true, render: () => <Leaderboard />,
    hint: "الترتيب بالوزن — نفس اللي يشوفه الموظفين (بلا أرقام عندهم)." },
  { key: "accounts", label: "الحسابات", more: true, render: () => <Staff />,
    hint: "حسابات الموظفين في التطبيق: الصلاحيات، الفروع، النشاط، والأجهزة." },
];

export default function TeamHub() {
  return <PageTabs tabs={TABS} />;
}
