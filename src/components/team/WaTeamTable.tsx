// «سرعة الرد» — جدول واحد للكل: كل فرع وتحته موظفينه (ردودهم وطلباتهم)، والإدارة، واللي يسألوا.
// كل واحد مقارنة بعادته (الشهور اللي فاتت) باش ما يتظلمش حد على شهر واحد، وفيه «كل الوقت».
// الحسبة في lib/waReplies.ts (waMonths / waRows).
import { Fragment, useMemo, useState, type ReactNode } from "react";
import { Card } from "@/components/ui/card";
import {
  fmtMin, vsUsual, waBranchName, waDays, waLevel,
  type WaBranchStat, type WaMonth, type WaResult, type WaRow, type WaStat,
} from "@/lib/waReplies";

const SHORT = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
const monShort = (ym: string) => SHORT[Number(ym.slice(5, 7)) - 1];
const monLong = (ym: string) => `${monShort(ym)} ${ym.slice(0, 4)}`;
const LEVEL_CLS = { ok: "text-emerald-600", amber: "text-amber-600", red: "text-red-600", none: "text-muted-foreground" } as const;
const pctCls = (s: WaStat) => LEVEL_CLS[waLevel(s)];
const r0 = (x: number) => Math.round(x);

export type WaScope = "period" | "all";
type SortKey = "rep" | "req" | "vs" | "share" | "med" | "total";

/** شارة الفرق على العادة: ↓69% أحمر، ↑25% أخضر، «زي عادته». */
function VsBadge({ pct }: { pct: number | null }) {
  if (pct == null) return null;
  if (Math.abs(pct) < 15) return <span className="block text-[10px] text-muted-foreground">زي عادته</span>;
  return <span className={`block text-[10px] font-bold ${pct < 0 ? "text-red-600" : "text-emerald-600"}`} dir="ltr">{pct < 0 ? "↓" : "↑"}{Math.abs(pct)}%</span>;
}

/** أعمدة صغيرة لكل شهر (القديم يسار) — الشهر المختار ملوّن. */
function Bars({ xs, sel, muted }: { xs: { mon: string; v: number; off?: boolean }[]; sel?: string | null; muted?: boolean }) {
  const max = Math.max(1, ...xs.map((x) => x.v));
  return (
    <div dir="ltr" className="mx-auto flex h-6 w-full max-w-[5.5rem] items-end justify-center gap-px">
      {xs.map((x) => (
        <span key={x.mon} title={`${monLong(x.mon)}: ${x.off ? "ما كانش في القروب" : x.v}`}
          className={`min-w-[3px] flex-1 rounded-t-sm ${x.off ? "bg-muted" : x.mon === sel ? "bg-primary" : muted ? "bg-muted-foreground/25" : "bg-muted-foreground/45"}`}
          style={{ height: `${x.off ? 6 : Math.max(x.v ? 10 : 4, (x.v / max) * 100)}%` }} />
      ))}
    </div>
  );
}

const sub = (x: ReactNode, cls = "text-muted-foreground") => <span className={`block text-[10px] font-normal ${cls}`}>{x}</span>;

type Col = {
  key: string; label: string; wide?: boolean; name?: boolean;
  /** خانة الموظف/اللي يسأل. */
  cell: (r: WaRow) => ReactNode;
  /** خانة الفرع (السطر اللي فوق موظفينه). */
  head?: (b: WaBranchStat) => ReactNode;
  sort?: SortKey;
};

export default function WaTeamTable({ cur, all, months, rowsNow, rowsAll, sel, label, scope, setScope, settings }: {
  /** الفترة المختارة (نفس حسبة الفروع). */ cur: WaResult;
  /** كل الوقت (كل الشهور مع بعض). */ all: WaResult;
  months: WaMonth[]; rowsNow: WaRow[]; rowsAll: WaRow[];
  /** الشهر المختار (YYYY-MM). */ sel: string;
  label: string; scope: WaScope; setScope: (s: WaScope) => void;
  settings?: { day_start: number; day_end: number };
}) {
  const isAll = scope === "all";
  const res = isAll ? all : cur;
  const rows = isAll ? rowsAll : rowsNow;
  const [sort, setSort] = useState<SortKey>("rep");
  const [dir, setDir] = useState<1 | -1>(-1);
  const [grouped, setGrouped] = useState(true);
  const [open, setOpen] = useState<string | null>(null);

  // الشهور اللي تبان في الأعمدة الصغيرة: آخر 6 لين الشهر المختار — ولا كل الشهور (آخر 12) في «كل الوقت».
  const shown = useMemo(() => (isAll ? months.slice(-12) : months.filter((m) => m.mon <= sel).slice(-6)), [months, isAll, sel]);
  const days = waDays(res);

  /** نسبة رد الفرع في العادة (الشهور اللي قبل). */
  const brUsual = useMemo(() => {
    const out = new Map<string, number>();
    for (const b of cur.branches) {
      const prior = months.filter((m) => m.mon < sel).map((m) => m.result.branches.find((x) => x.code === b.code)).filter(Boolean) as WaBranchStat[];
      const asked = prior.reduce((a, x) => a + x.asked, 0), replied = prior.reduce((a, x) => a + x.replied, 0);
      if (asked >= 10) out.set(b.code, Math.round((replied / asked) * 100));
    }
    return out;
  }, [cur, months, sel]);
  const brMonths = (code: string) => shown.map((m) => {
    const b = m.result.branches.find((x) => x.code === code);
    return { mon: m.mon, v: b?.pct ?? 0, off: !b?.asked };
  });
  const allBr = (code: string) => all.branches.find((b) => b.code === code);
  const totalOf = (r: WaRow) => (r.staff || r.boss ? r.months.reduce((a, m) => a + m.rep, 0) : r.months.reduce((a, m) => a + m.req, 0));

  const val = (r: WaRow, k: SortKey): number | null => {
    switch (k) {
      case "rep": return r.staff || r.boss ? r.now.rep : null;
      case "req": return r.now.req;
      case "vs": return r.staff ? vsUsual(r.now.rep, r.usual?.rep) : null;
      case "share": return r.staff ? r.now.share : null;
      case "med": return r.staff || r.boss ? r.now.med : r.now.reqFirst;
      case "total": return totalOf(r);
    }
  };
  const cmp = (a: WaRow, b: WaRow) => {
    const x = val(a, sort), y = val(b, sort);
    if (x == null || y == null) { if (x != null) return -1; if (y != null) return 1; }
    else if (x !== y) return (x - y) * dir;
    return b.now.req - a.now.req || a.name.localeCompare(b.name, "ar");
  };
  const pick = (k: SortKey) => {
    if (k === sort) setDir((d) => (d === 1 ? -1 : 1));
    else { setSort(k); setDir(k === "med" || k === "vs" ? 1 : -1); }
  };

  const nameSub = (r: WaRow) => {
    const where = r.staff ? waBranchName(r.code) : r.mgmt ? "إدارة" : "يسأل";
    return <>{r.boss ? sub(`إدارة · في ${waBranchName(r.code)} — ردوده لوحدها`) : !grouped && sub(where)}{r.here === false && !isAll && sub("🌴 ما كتب حتى رسالة", "text-amber-600")}{r.staff && !r.usual && !isAll && sub("جديد — ما عندهش عادة")}</>;
  };

  const cols: Col[] = [
    { key: "name", label: "الاسم", name: true,
      cell: (r) => <><span className="font-semibold">{r.mgmt ? "⭐ " : ""}{r.name}</span>{nameSub(r)}</>,
      head: (b) => <span className="font-bold">🏪 {waBranchName(b.code)}</span> },
    { key: "req", label: "طلب", sort: "req",
      cell: (r) => <>{r.now.req ? <span className="font-semibold">{r.now.req}</span> : <span className="text-muted-foreground">—</span>}
        {r.now.reqNone ? sub(`بلا رد ${r.now.reqNone}`, "font-bold text-red-600")
          : r.usual && r.usual.req >= 1 ? sub(isAll ? `${r0(r.usual.perMonthReq)} بالشهر` : `عادته ${r0(r.usual.req)}`) : null}</>,
      head: (b) => <>{b.asked}{b.missed ? sub(`فوّت ${b.missed}`, "font-bold text-red-600") : null}</> },
    { key: "rep", label: "رد", sort: "rep",
      cell: (r) => (r.staff ? <span className={`font-bold ${r.now.rep === 0 && r.here !== false ? "text-red-600" : ""}`}>{r.now.rep}</span>
        : r.boss ? <>{r.now.rep}{sub("لوحدها")}</> : <span className="text-muted-foreground">—</span>),
      head: (b) => <span className={`font-bold ${pctCls(b)}`}>{b.pct}%{sub(`${b.replied}/${b.asked}`)}</span> },
    isAll
      ? { key: "vs", label: "في الشهر",
          cell: (r) => (r.staff && r.usual ? <>{r0(r.usual.perMonth)}{sub("رد")}</> : <span className="text-muted-foreground">—</span>),
          head: () => null }
      : { key: "vs", label: "عادته", sort: "vs",
          cell: (r) => (r.staff && r.usual ? <>{r0(r.usual.rep)}<VsBadge pct={vsUsual(r.now.rep, r.usual.rep)} /></> : <span className="text-muted-foreground">—</span>),
          head: (b) => { const u = brUsual.get(b.code); return u == null ? null : <>{u}%{u !== b.pct && sub(<span dir="ltr">{b.pct > u ? "↑" : "↓"}{Math.abs(b.pct - u)}</span>, b.pct >= u ? "font-bold text-emerald-600" : "font-bold text-red-600")}</>; } },
    { key: "share", label: "حصته من فرعه", sort: "share",
      cell: (r) => (r.staff && r.now.share != null ? <>{r.now.share}%{!isAll && r.usual?.share != null ? sub(`عادته ${r.usual.share}%`) : null}</> : <span className="text-muted-foreground">—</span>),
      head: (b) => (b.mgmt.asked ? <span className={pctCls(b.mgmt)}>⭐{b.mgmt.pct}%{sub(`الإدارة${b.mgmt.replied ? ` · ${fmtMin(b.mgmt.median)}` : ""}`)}</span> : null) },
    { key: "med", label: "الوقت", sort: "med",
      cell: (r) => (r.staff || (r.boss && r.now.rep)
        ? <><span className={(r.now.med ?? 0) > 30 ? "text-red-600" : ""}>{fmtMin(r.now.med)}</span>{r.now.rep ? sub(`10د ${r.now.u10}%`) : null}</>
        : r.now.reqFirst != null ? <>{fmtMin(r.now.reqFirst)}{sub("أول رد")}</> : <span className="text-muted-foreground">—</span>),
      head: (b) => <>{fmtMin(b.median)}{b.replied ? sub(`10د ${b.under10}%`) : null}</> },
    { key: "bars", label: isAll ? "كل شهر" : "آخر الشهور",
      cell: (r) => <Bars sel={isAll ? null : sel} muted={!r.staff}
        xs={r.months.filter((m) => shown.some((s) => s.mon === m.mon)).map((m) => ({ mon: m.mon, v: r.staff || r.boss ? m.rep : m.req, off: !m.active }))} />,
      head: (b) => <Bars sel={isAll ? null : sel} xs={brMonths(b.code)} /> },
    { key: "found", label: "موجود · انباع · لا", wide: true,
      cell: (r) => (r.staff || r.boss
        ? <><span className="text-emerald-600">{r.now.found}</span> · <span className="text-amber-600">{r.now.sold}</span> · {r.now.no}</>
        : r.now.req ? <>{sub("لقوها", "")}<span className="text-emerald-600">{r.now.reqFound}</span></> : null) },
    ...(isAll ? [] : [{ key: "total", label: "كل الوقت", wide: true, sort: "total" as SortKey,
      cell: (r: WaRow) => <>{totalOf(r)}{sub(r.staff ? (r.usual ? `${r0(r.usual.perMonth)} بالشهر` : "رد") : r.boss ? "رد" : "طلب")}</>,
      head: (b: WaBranchStat) => { const a = allBr(b.code); return a ? <>{a.pct}%{sub(`${a.replied}/${a.asked}`)}</> : null; } }]),
  ];
  const tdCls = (c: Col) => `${c.wide ? "hidden md:table-cell " : ""}${c.name ? "break-words text-right" : "text-center"} px-0.5 py-1.5 align-top`;

  const codes = res.branches.map((b) => b.code);
  type Group = { key: string; branch?: WaBranchStat; title?: string; rows: WaRow[] };
  const groups: Group[] = grouped
    ? ([
      ...codes.map((c) => ({ key: c, branch: res.branches.find((b) => b.code === c), rows: rows.filter((r) => r.staff && r.code === c) })),
      { key: "nocode", title: "موظفين بلا فرع", rows: rows.filter((r) => r.staff && !r.code) },
      { key: "mgmt", title: "⭐ الإدارة — يوصلوهم طلبات الزباين", rows: rows.filter((r) => !r.staff && r.mgmt) },
      { key: "ask", title: "يسألوا (مش من الفروع)", rows: rows.filter((r) => !r.staff && !r.mgmt) },
    ] as Group[]).filter((g) => g.branch || g.rows.length)
    : [{ key: "all", rows }];

  const goScope = (x: WaScope) => { setScope(x); if (x === "all" && (sort === "vs" || sort === "total")) { setSort("rep"); setDir(-1); } };
  const chip = (on: boolean) => `rounded-full border px-2.5 py-1 text-xs font-semibold ${on ? "border-primary bg-primary text-primary-foreground" : "bg-card"}`;
  const first = months[0]?.mon;
  return (
    <Card className="min-w-0 space-y-2 p-3">
      <h2 className="font-bold">الكل في جدول واحد — اللي يطلبوا واللي يردوا</h2>
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" className={chip(!isAll)} onClick={() => goScope("period")}>{label}</button>
        <button type="button" className={chip(isAll)} onClick={() => goScope("all")}>كل الوقت{first ? ` (من ${monLong(first)})` : ""}</button>
        <span className="mx-1 h-5 border-r" />
        <button type="button" className={chip(grouped)} onClick={() => setGrouped(true)}>بالفروع</button>
        <button type="button" className={chip(!grouped)} onClick={() => setGrouped(false)}>الكل مرتّب</button>
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">
        {res.requests.length} طلب في وقت الدوام{settings ? ` (${settings.day_start}:00–${settings.day_end}:00)` : ""} في {days} يوم، منهم <b>{res.requests.filter((r) => r.mgmt).length} من الإدارة</b>{res.outside ? ` (و${res.outside} برّا الدوام ما انحسبوش)` : ""}.
        {" "}سطر الفرع 🏪: <b>طلب</b> = الطلبات اللي مطلوب منه يرد عليها، <b>رد</b> = نسبة رده، <b>⭐</b> = رده على طلبات الإدارة.
        {" "}<b>رد</b>: كم مرة كان هو أول واحد رد من فرعه. <b>عادته</b>: كم يرد في العادة على قد أيام الفترة هذي، من الشهور اللي قبلها اللي كان فيها في القروب (الإجازة ما تنحسبش) — لو نازل واجد على عادته شوفوا السبب قبل ما تحاسبوه.
        {" "}<b>حصته من فرعه</b>: من ردود فرعه كم منها هو — لو الفرع فيه ناس أكثر تنقص طبيعي. لو الموضوع تم (فرع لقاها ولا اللي سأل قفّله) اللي ما ردش ما ينحسبش عليه.
        {" "}<b>اضغط على أي اسم تشوف شهوره كلها.</b>
      </p>
      <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
        رتّب حسب
        <select value={sort} onChange={(e) => pick(e.target.value as SortKey)} className="h-8 rounded-md border border-input bg-background px-1 text-xs text-foreground">
          {cols.filter((c) => c.sort).map((c) => <option key={c.key} value={c.sort}>{c.label}</option>)}
        </select>
        <button type="button" onClick={() => setDir((d) => (d === 1 ? -1 : 1))} className="h-8 rounded-md border px-2 text-xs text-foreground">
          {dir === 1 ? "↑ من الصغير" : "↓ من الكبير"}
        </button>
      </label>
      <table className="w-full table-fixed text-[11px] sm:text-sm">
        <thead>
          <tr className="text-[10px] text-muted-foreground sm:text-xs">
            {cols.map((c) => (
              <th key={c.key} className={`${c.wide ? "hidden md:table-cell " : ""}${c.name ? "w-[27%] text-right sm:w-[24%]" : "text-center"} px-0.5 py-1 align-bottom font-semibold leading-tight`}>
                {c.sort ? (
                  <button type="button" onClick={() => pick(c.sort!)} className={`w-full ${c.name ? "text-right" : "text-center"} ${sort === c.sort ? "text-primary" : ""}`}>
                    {c.label}{sort === c.sort ? (dir === 1 ? " ↑" : " ↓") : ""}
                  </button>
                ) : c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {groups.map((g) => (
            <Fragment key={g.key}>
              {g.branch ? (
                <tr className="border-t-2 border-primary/30 bg-primary/5 tabular-nums">
                  {cols.map((c) => <td key={c.key} className={tdCls(c)}>{c.head?.(g.branch!)}</td>)}
                </tr>
              ) : g.title ? (
                <tr className="border-t-2 border-primary/30 bg-muted/40">
                  <td colSpan={cols.length} className="px-1 py-1.5 text-right text-xs font-bold">{g.title}</td>
                </tr>
              ) : null}
              {[...g.rows].sort(cmp).map((r, i) => {
                const isOpen = open === r.name;
                return (
                  <Fragment key={r.name}>
                    <tr className={`cursor-pointer border-t tabular-nums active:bg-muted/40 ${isOpen ? "bg-muted/30" : ""}`} onClick={() => setOpen(isOpen ? null : r.name)}>
                      {cols.map((c) => (
                        <td key={c.key} className={tdCls(c)}>
                          {c.name && !grouped ? <span className="text-[10px] text-muted-foreground">{i + 1}. </span> : null}{c.cell(r)}
                        </td>
                      ))}
                    </tr>
                    {isOpen && <tr><td colSpan={cols.length} className="p-0"><Details r={r} months={months} isAll={isAll} label={label} days={days} /></td></tr>}
                  </Fragment>
                );
              })}
            </Fragment>
          ))}
        </tbody>
      </table>
    </Card>
  );
}

/** تفاصيل واحد: أرقام الفترة كلها بالكلام، وعادته، وكل شهر لوحده. */
function Details({ r, months, isAll, label, days }: { r: WaRow; months: WaMonth[]; isAll: boolean; label: string; days: number }) {
  const n = r.now, u = r.usual;
  const when = isAll ? "كل الوقت" : label;
  const vs = vsUsual(n.rep, u?.rep);
  return (
    <div className="space-y-1.5 bg-muted/30 p-2 text-xs leading-relaxed">
      {r.here === false && !isAll && <p className="font-semibold text-amber-700">ما كتب حتى رسالة في القروب في الفترة هذي — غالباً غايب ولا في إجازة، فما يتحاسبش عليها.</p>}
      {r.boss && (
        <p>
          <b>{when}:</b> رد على {n.rep} طلب كإدارة — ردوده ما تنحسبش لـ{waBranchName(r.code)} ولا تاخذ من الموظفين (لو رد هو بس، الطلب ما ينحسبش على الفرع لا له ولا عليه).
          {n.rep ? ` موجود ${n.found} · انباع ${n.sold} · مش موجود ${n.no}. وقته ${fmtMin(n.med)}.` : ""}
        </p>
      )}
      {r.staff && (
        <p>
          <b>{when}:</b> رد على {n.rep} طلب (أول واحد من {waBranchName(r.code)}){n.share != null ? `، يعني ${n.share}% من ردود فرعه` : ""}.
          {n.rep ? ` موجود ${n.found} · انباع ${n.sold} · مش موجود ${n.no}. وقته ${fmtMin(n.med)}، وفي 10 دقايق ${n.u10}%.` : ""}
        </p>
      )}
      {r.staff && u && !isAll && (
        <p>
          <b>عادته</b> (من {u.months} شهر قبل): حوالي {r0(u.rep)} رد على قد {days} يوم ({r0(u.perMonth)} في الشهر الكامل){u.share != null ? `، وحصته ${u.share}% من ردود فرعه` : ""}.
          {vs != null && Math.abs(vs) >= 15 && <b className={vs < 0 ? "text-red-600" : "text-emerald-600"}> {vs < 0 ? `أقل من عادته بـ ${-vs}%` : `أحسن من عادته بـ ${vs}%`}.</b>}
        </p>
      )}
      {r.staff && !u && !isAll && <p className="text-muted-foreground">ما عندهش شهور قبل كفاية في القروب باش نقارنوه بعادته.</p>}
      {n.req > 0 && (
        <p>
          <b>طلباته:</b> {n.req} طلب — لقوها في {n.reqFound}، ما حد رد على {n.reqNone}، تقضى {n.reqFull}%{n.reqFirst != null ? `، وأول رد بعد ${fmtMin(n.reqFirst)}` : ""}.
          {!isAll && u && u.req >= 1 ? ` عادته حوالي ${r0(u.req)} طلب على قد الفترة.` : ""}
        </p>
      )}
      <table className="w-full max-w-md text-center tabular-nums">
        <thead><tr className="text-[10px] text-muted-foreground"><th className="text-right">الشهر</th>{(r.staff || r.boss) && <><th>رد</th><th>حصته</th><th>الوقت</th></>}<th>طلب</th><th>أيام</th></tr></thead>
        <tbody>
          {[...r.months].reverse().map((m) => (
            <tr key={m.mon} className="border-t">
              <td className="text-right">{monLong(m.mon)}</td>
              {!m.active ? <td colSpan={r.staff || r.boss ? 4 : 1} className="text-muted-foreground">ما كتبش في القروب</td> : (<>
                {(r.staff || r.boss) && <><td className={m.rep ? "font-semibold" : "text-red-600"}>{m.rep}</td><td>{m.share != null ? `${m.share}%` : "—"}</td><td>{fmtMin(m.med)}</td></>}
                <td>{m.req || "—"}</td>
              </>)}
              <td className="text-muted-foreground">{m.days}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {months.length > 0 && <p className="text-[10px] text-muted-foreground">«أيام» = أيام فيها طلبات في القروب (الشهر الناقص يتقاس على قده).</p>}
    </div>
  );
}
