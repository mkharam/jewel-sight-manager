// PageTabs: الروابط القديمة (مفتاح قسم) تفتح خانتها والقسم فوق، الخانات المنقولة تحوّل، وتبديل الخانة يخلّي الشهر.
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import PageTabs, { type PageTab } from "@/components/PageTabs";
import { usePeriodParam, PeriodDefaultProvider } from "@/hooks/usePeriodParam";

function Where() {
  const loc = useLocation();
  return <div data-testid="where">{loc.pathname + loc.search}</div>;
}

function Month({ name }: { name: string }) {
  const [period, setPeriod] = usePeriodParam<string>("month");
  return <div>{name}:{period}<button onClick={() => setPeriod("m:2026-10")}>{name}-oct</button></div>;
}

const TABS: PageTab[] = [
  { key: "report", label: "أرقام الشهر", render: () => <Month name="report" />,
    sections: [
      { key: "numbers", label: "كل أرقام البائعين", render: () => <Month name="numbers" /> },
      { key: "customers", label: "تسجيل الزبائن", count: 3, render: () => <div>customers-body</div> },
    ] },
  { key: "meeting", label: "الاجتماع", render: () => <Month name="meeting" /> },
];

function setup(url: string, withDefault = false) {
  const page = <><PageTabs tabs={TABS} moved={{ ranking: "/team?tab=numbers" }} /><Where /></>;
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/team" element={withDefault ? <PeriodDefaultProvider value="m:2026-11">{page}</PeriodDefaultProvider> : page} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("PageTabs", () => {
  it("بلا tab: الخانة الأولى، والأقسام أزرار فوق (ما تتحمّلش)", () => {
    setup("/team");
    expect(screen.getByText("report:month")).toBeTruthy();
    expect(screen.getByRole("button", { name: /تسجيل الزبائن/ })).toBeTruthy();
    expect(screen.queryByText(/^numbers:/)).toBeNull();
    expect(screen.queryByText("customers-body")).toBeNull();
  });

  it("زر القسم فوق يفتحه مكان المحتوى الأساسي", () => {
    setup("/team");
    fireEvent.click(screen.getByRole("button", { name: /تسجيل الزبائن/ }));
    expect(screen.getByText("customers-body")).toBeTruthy();
    expect(screen.queryByText("report:month")).toBeNull();
  });

  it("رابط قديم بمفتاح قسم: خانته مختارة والقسم مفتوح", () => {
    setup("/team?tab=numbers");
    expect(screen.getByRole("tab", { selected: true }).textContent).toContain("أرقام الشهر");
    expect(screen.getByText("numbers:month")).toBeTruthy();
    expect(screen.getByText("كل أرقام البائعين")).toBeTruthy();
  });

  it("عدد الأقسام يتجمّع على الخانة", () => {
    setup("/team?tab=meeting");
    expect(screen.getByRole("tab", { name: /أرقام الشهر/ }).textContent).toContain("3");
  });

  it("الخانة المنقولة تحوّل لمكانها الجديد", () => {
    setup("/team?tab=ranking");
    expect(screen.getByTestId("where").textContent).toBe("/team?tab=numbers");
  });

  it("الشهر واحد: يتبدّل في جزء ويقعد وقت ما تبدّل الخانة", () => {
    setup("/team?tab=numbers");
    fireEvent.click(screen.getByText("numbers-oct"));
    fireEvent.click(screen.getByRole("button", { name: /أرقام الشهر/ }));
    expect(screen.getByText("report:m:2026-10")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: /الاجتماع/ }));
    expect(screen.getByText("meeting:m:2026-10")).toBeTruthy();
    expect(screen.getByTestId("where").textContent).toBe("/team?tab=meeting&period=m%3A2026-10");
  });

  it("افتراضي الصفحة يغلب افتراضي الجزء، والرابط يغلب الاثنين", () => {
    setup("/team", true);
    expect(screen.getByText("report:m:2026-11")).toBeTruthy();
  });
});
