import { useEffect, useMemo, useState } from "react";
import { Navigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { isManagerOrAdmin, useAuth } from "@/hooks/useAuth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Coins, Save, AlertTriangle, Eye, EyeOff, CheckCircle2 } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { useShowPricesSetting, usePriceRangeSetting } from "@/hooks/useAppSettings";
import { KARAT_OPTIONS, formatCurrency, formatDate, normalizeDecimalInput } from "@/lib/constants";
import { businessToday } from "@/lib/dates";
import GoldSpotSuggestion from "@/components/GoldSpotSuggestion";
import { suggestedPrice } from "@/lib/luxury";
import { toast } from "sonner";

// عيارات المتجر تُؤخذ من KARAT_OPTIONS كبقية الشاشات — كانت هنا قائمة مستقلة تضيف
// ٢٢K و٢٤K وهما غير موجودين في المحل، فسُجّل سعر ٢٢K بالخطأ وبقيت قطع ٢١K بلا سعر.
const KARATS = KARAT_OPTIONS;

type PriceForm = { price: string; transfer: string; making: string };
const EMPTY_FORM: PriceForm = { price: "", transfer: "", making: "" };

export default function GoldPrice() {
  const { user, roles, rolesLoading } = useAuth();
  const qc = useQueryClient();
  // الصفحة يشوفها المدير العام والمشرفين، لكن قاعدة البيانات تقبل كتابة السعر من الإدارة بس
  // (سياسة gold_prices) — فالخانات تتقفل لغيرها بدل ما يكتب ويطلعله خطأ.
  const canEdit = isManagerOrAdmin(roles);
  const canWrite = roles.includes("admin");
  const [form, setForm] = useState<Record<string, PriceForm>>({});
  const [weight, setWeight] = useState("");
  const [calcKarat, setCalcKarat] = useState("21K");

  const { data: prices = [] } = useQuery({
    queryKey: ["gold-prices"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("gold_prices")
        .select("*, staff:profiles(full_name)")
        .order("effective_date", { ascending: false })
        .limit(60);
      if (error) throw error;
      return data ?? [];
    },
  });

  // آخر سعر لكل عيار
  const latest = useMemo(() => {
    const map = new Map<string, any>();
    for (const p of prices as any[]) if (!map.has(p.karat)) map.set(p.karat, p);
    return map;
  }, [prices]);

  useEffect(() => {
    document.title = "تسعير الذهب اليومي | مخرّم";
  }, []);

  // كل الخطّافات قبل أي return — كانت بعد «rolesLoading» فيتغيّر عددها بين رسمة ورسمة.
  // العيارات الموجودة فعلاً على بضاعة نشطة — لا قائمة ثابتة: ما يهمّ هو ما في الدرج.
  const { data: stockKarats } = useQuery({
    queryKey: ["stock-karats"],
    queryFn: async () => {
      const { data } = await supabase
        .from("products")
        .select("karat")
        .neq("status", "archived")
        .not("karat", "is", null);
      const counts = new Map<string, number>();
      for (const r of (data ?? []) as any[]) counts.set(r.karat, (counts.get(r.karat) ?? 0) + 1);
      return counts;
    },
  });

  const { enabled: pricesShown, setEnabled: setPricesShown, saving: savingSetting } = useShowPricesSetting();

  const { range, setRange, saving: savingRange } = usePriceRangeSetting();
  const [rangeOn, setRangeOn] = useState(false);
  const [rangeMin, setRangeMin] = useState("");
  const [rangeMax, setRangeMax] = useState("");
  useEffect(() => {
    setRangeOn(range.enabled);
    setRangeMin(range.min == null ? "" : String(range.min));
    setRangeMax(range.max == null ? "" : String(range.max));
  }, [range.enabled, range.min, range.max]);

  const setField = (karat: string, field: keyof PriceForm, value: string) =>
    setForm((f) => ({ ...f, [karat]: { ...EMPTY_FORM, ...f[karat], [field]: value } }));

  // الحوالة فوق الكاش بنفس فرق آخر سعر (عادة 50) — لو خانة الحوالة فاضية.
  const transferGap = (karat: string) => {
    const cur = latest.get(karat);
    const gap = cur?.transfer_price != null ? Number(cur.transfer_price) - Number(cur.price_per_gram) : NaN;
    return gap > 0 ? gap : 50;
  };

  // سعر اليوم يتكتب فوق صف نفس اليوم (العيار + التاريخ ما يتكرروش): الحساب التلقائي يسجّل
  // سعر اليوم الساعة 9:30، فكان «حفظ» يفشل بعدها بخطأ تكرار. source = 'manual' = سعر
  // ثبّته المدير — الحساب التلقائي ما يغطيهش لو تشغّل مرة ثانية.
  const writeToday = async (karat: string, cash: number, transfer: number, making: number) => {
    const { error } = await supabase.from("gold_prices").upsert(
      {
        karat,
        price_per_gram: cash,
        transfer_price: transfer,
        making_charge: making,
        effective_date: businessToday(),
        updated_by: user?.id ?? null,
        source: "manual",
      },
      { onConflict: "karat,effective_date" },
    );
    if (error) {
      toast.error(error.message);
      return false;
    }
    qc.invalidateQueries({ queryKey: ["gold-prices"] });
    qc.invalidateQueries({ queryKey: ["gold-prices-current"] });
    return true;
  };

  const save = async (karat: string) => {
    const row = form[karat];
    const cash = Number(row?.price);
    if (!row?.price || !(cash > 0)) return toast.error("اكتب سعر الجرام كاش");
    const transfer = row.transfer ? Number(row.transfer) : cash + transferGap(karat);
    if (!(transfer >= cash)) return toast.error("سعر الحوالة لازم يكون مثل الكاش أو أكثر");
    if (!(await writeToday(karat, cash, transfer, Number(row.making || 0)))) return;
    toast.success(`تم حفظ سعر ${karat}: ${formatCurrency(cash)} كاش · ${formatCurrency(transfer)} حوالة`);
    setForm((f) => ({ ...f, [karat]: EMPTY_FORM }));
  };

  // السعر صحيح؟ يتثبّت بضغطة بدل إعادة كتابته — سواء آخر سعر من يوم سابق أو اللي حسبه النظام
  // اليوم. فيبقى السجلّ صادقاً بأن أحداً راجعه اليوم، ويختفي تنبيه «لم يُحدَّث».
  const confirmToday = async (karat: string) => {
    const cur = latest.get(karat);
    if (!cur) return;
    const cash = Number(cur.price_per_gram);
    const transfer = cur.transfer_price != null ? Number(cur.transfer_price) : cash + transferGap(karat);
    if (await writeToday(karat, cash, transfer, Number(cur.making_charge ?? 0))) {
      toast.success(`تم تثبيت سعر ${karat} لليوم`);
    }
  };

  if (rolesLoading) return null;
  if (!canEdit) return <Navigate to="/" replace />;

  const today = businessToday();
  const calcRow = latest.get(calcKarat);
  const unpricedKarats = Array.from(stockKarats?.entries() ?? [])
    .filter(([k]) => !latest.get(k))
    .map(([karat, pieces]) => ({ karat, pieces }));

  const saveRange = (enabled: boolean) => {
    const min = rangeMin.trim() === "" ? null : Number(rangeMin);
    const max = rangeMax.trim() === "" ? null : Number(rangeMax);
    if ((min != null && isNaN(min)) || (max != null && isNaN(max)) || (min != null && max != null && min > max)) {
      toast.error("نطاق غير صحيح — تأكد أن الحد الأدنى أقل من الأعلى");
      return;
    }
    void setRange({ enabled, min, max })
      .then(() => toast.success(enabled ? "تم حفظ نطاق الأسعار" : "أُلغي تحديد النطاق"))
      .catch((e: any) => toast.error(e.message ?? "تعذّر حفظ الإعداد"));
  };

  const suggestion = suggestedPrice(Number(weight) || null, calcRow?.price_per_gram ?? null);

  return (
    <div className="space-y-4 max-w-4xl mx-auto">
      {/* داخل «الذهب والسوق» على الهاتف: اسم الخانة ووصفها فوق — العنوان والوصف هنا مكررين. */}
      <header className="hub-title flex items-center gap-3">
        <div className="hub-title size-10 rounded-xl bg-gold-gradient flex items-center justify-center shadow-gold">
          <Coins className="size-5 text-primary-foreground" />
        </div>
        <div>
          <h1 className="hub-title text-xl font-extrabold text-gold-gradient">تسعير الذهب اليومي</h1>
          <p className="text-xs text-muted-foreground">سعر الجرام كاش وحوالة والمصنعية لكل عيار — يستخدمها الموظفون لحساب السعر المقترح.</p>
        </div>
      </header>

      {/* الترتيب: سعر اليوم أول حاجة (هو اللي يتحدّث كل يوم)، بعده اقتراح السوق والحاسبة،
          ومفاتيح «شن يشوف الموظف» تحت لأنها تتبدّل نادراً. */}
      {/* عيار عليه بضاعة ولا سعر غرام له = قطع لا يمكن تسعيرها إطلاقاً، ولا شيء كان
          يُنبّه إلى ذلك: سُجّل سعر ٢٢K بينما بضاعة المتجر ١٨K و٢١K. */}
      {unpricedKarats.length > 0 && (
        <Card className="p-3 border-warning/40 bg-warning/10">
          <p className="text-sm font-semibold flex items-center gap-2">
            <AlertTriangle className="size-4 text-warning-foreground shrink-0" />
            عيارات عليها بضاعة بلا سعر غرام
          </p>
          <p className="text-xs text-muted-foreground mt-1">
            {unpricedKarats.map((u) => `${u.karat} (${u.pieces} قطعة)`).join(" · ")} — لن يظهر لها سعر
            للموظفين حتى تُدخل سعر غرامها هنا.
          </p>
        </Card>
      )}

      <div className="grid sm:grid-cols-2 gap-3">
        {KARATS.map((k) => {
          const cur = latest.get(k);
          const f = form[k] ?? EMPTY_FORM;
          const curTransfer = cur?.transfer_price != null ? Number(cur.transfer_price) : null;
          const isToday = cur?.effective_date === today;
          const pinned = isToday && cur?.source === "manual";
          const transferHint = f.price && Number(f.price) > 0 ? String(Number(f.price) + transferGap(k)) : "";
          return (
            <Card key={k} id={`karat-${k}`} className="scroll-mt-24">
              <CardHeader className="pb-2">
                <CardTitle className="text-base flex items-start justify-between gap-2">
                  <span>{k}</span>
                  <span className="text-sm font-normal text-muted-foreground text-left">
                    {cur ? (
                      <>
                        {formatCurrency(cur.price_per_gram)} كاش
                        {curTransfer != null && <> · {formatCurrency(curTransfer)} حوالة</>}
                      </>
                    ) : "لا سعر بعد"}
                  </span>
                </CardTitle>
                {cur && (
                  <p className="text-xs text-muted-foreground">
                    {pinned
                      ? <span className="inline-flex items-center gap-1 text-primary"><CheckCircle2 className="size-3.5" />مثبّت لليوم</span>
                      : isToday
                        ? "محسوب تلقائياً اليوم — ثبّته لو هو نفس سعر المحاسب، أو اكتب السعر الصحيح."
                        : `آخر سعر بتاريخ ${formatDate(cur.effective_date)} — لم يُحدَّث اليوم.`}
                  </p>
                )}
              </CardHeader>
              <CardContent className="space-y-2">
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <Label className="text-xs">كاش / غ</Label>
                    <Input inputMode="decimal" dir="ltr" disabled={!canWrite} value={f.price}
                      onChange={(e) => setField(k, "price", normalizeDecimalInput(e.target.value))} />
                  </div>
                  <div>
                    <Label className="text-xs">حوالة / غ</Label>
                    <Input inputMode="decimal" dir="ltr" disabled={!canWrite} value={f.transfer} placeholder={transferHint}
                      onChange={(e) => setField(k, "transfer", normalizeDecimalInput(e.target.value))} />
                  </div>
                  <div>
                    <Label className="text-xs">المصنعية / غ</Label>
                    <Input inputMode="decimal" dir="ltr" disabled={!canWrite} value={f.making}
                      onChange={(e) => setField(k, "making", normalizeDecimalInput(e.target.value))} />
                  </div>
                </div>
                {canWrite ? (
                  <>
                    <Button size="sm" className="w-full" onClick={() => save(k)}>
                      <Save className="size-4 ml-1" /> حفظ سعر اليوم
                    </Button>
                    {cur && !pinned && (
                      <Button size="sm" variant="outline" className="w-full" onClick={() => confirmToday(k)}>
                        {isToday ? "ثبّت سعر اليوم" : "السعر لم يتغيّر — أكّد سعر اليوم"} ({formatCurrency(cur.price_per_gram)}
                        {curTransfer != null && <> / {formatCurrency(curTransfer)}</>})
                      </Button>
                    )}
                  </>
                ) : (
                  <p className="text-xs text-muted-foreground text-center">تعديل السعر للإدارة فقط.</p>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      <GoldSpotSuggestion
        onUse={(karat, price) => {
          setField(karat, "price", String(price));
          // بطاقة العيار صارت فوق الاقتراح — نطلعوله باش يشوف الرقم وينزل «حفظ».
          document.getElementById(`karat-${karat}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
          toast.info(`حطّينا ${formatCurrency(price)} في خانة ${karat} — راجعه واضغط «حفظ سعر اليوم»`);
        }}
      />

      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-base">حاسبة السعر المقترح</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs">الوزن (غ)</Label>
              <Input inputMode="decimal" dir="ltr" value={weight} onChange={(e) => setWeight(normalizeDecimalInput(e.target.value))} />
            </div>
            <div>
              <Label className="text-xs">العيار</Label>
              <div className="flex gap-1 mt-1">
                {KARATS.map((k) => (
                  <Button key={k} type="button" size="sm" variant={calcKarat === k ? "default" : "secondary"} onClick={() => setCalcKarat(k)}>
                    {k}
                  </Button>
                ))}
              </div>
            </div>
          </div>
          <p className="text-sm">
            السعر المقترح:{" "}
            <span className="text-xl font-extrabold text-primary">
              {suggestion != null ? formatCurrency(suggestion) : "—"}
            </span>
          </p>
        </CardContent>
      </Card>

      <p className="pt-1 text-xs font-bold text-muted-foreground">شن يشوف الموظفون</p>
      {/* مفتاح المالك: الزبون يقف بجانب الموظف وقد يرى شاشته، فليس دائماً مرغوباً أن
          يظهر سعر كل قطعة في الكتالوق. حين يُطفأ يبقى سعر الغرام وحده ظاهراً للموظف في
          صفحته الرئيسية ويبقى تسجيل السعر لزبون متاحاً. المالك يرى الأسعار دائماً. */}
      <Card className="p-3 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold flex items-center gap-2">
            {pricesShown ? <Eye className="size-4 text-primary" /> : <EyeOff className="size-4 text-muted-foreground" />}
            تسعيرة البضاعة التلقائية
          </p>
          <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
            {pricesShown
              ? "الموظفون يرون سعر كل قطعة محسوباً من وزنها وسعر غرامها."
              : "مطفأة — الموظف لا يرى تسعيرة القطع. يبقى يرى سعر الغرام في صفحته الرئيسية، ويرى أي سعر سجّله زميل لزبون. أنت ترى التسعيرة دائماً."}
          </p>
        </div>
        <Switch
          checked={pricesShown}
          disabled={savingSetting}
          onCheckedChange={(v) => {
            void setPricesShown(v)
              .then(() => toast.success(v ? "التسعيرة التلقائية مفعّلة للموظفين" : "التسعيرة التلقائية مطفأة"))
              .catch((e: any) => toast.error(e.message ?? "تعذّر حفظ الإعداد"));
          }}
          aria-label="تسعيرة البضاعة التلقائية"
        />
      </Card>

      <Card className="p-3 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold">عرض أسعار نطاق معيّن فقط</p>
            <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
              {rangeOn
                ? "الموظف يرى سعر القطعة فقط إن وقع ضمن النطاق أدناه، وغيرها تظهر بلا سعر. أنت ترى كل الأسعار دائماً."
                : "مطفأ — تُعرض الأسعار بلا تحديد نطاق (حسب مفتاح التسعيرة أعلاه)."}
            </p>
          </div>
          <Switch
            checked={rangeOn}
            disabled={savingRange}
            onCheckedChange={(v) => {
              setRangeOn(v);
              saveRange(v);
            }}
            aria-label="عرض أسعار نطاق معيّن فقط"
          />
        </div>
        {rangeOn && (
          <div className="flex items-end gap-2 flex-wrap">
            <div>
              <Label className="text-xs">من</Label>
              <Input type="text" inputMode="numeric" dir="ltr" className="w-32" value={rangeMin} onChange={(e) => setRangeMin(normalizeDecimalInput(e.target.value))} placeholder="بلا حد أدنى" />
            </div>
            <div>
              <Label className="text-xs">إلى</Label>
              <Input type="text" inputMode="numeric" dir="ltr" className="w-32" value={rangeMax} onChange={(e) => setRangeMax(normalizeDecimalInput(e.target.value))} placeholder="بلا حد أعلى" />
            </div>
            <Button size="sm" disabled={savingRange} onClick={() => saveRange(true)}>حفظ النطاق</Button>
          </div>
        )}
      </Card>

      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-base">سجل التسعير</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto max-sm:px-3">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>العيار</TableHead>
                <TableHead className="text-center">كاش</TableHead>
                <TableHead className="text-center">حوالة</TableHead>
                <TableHead className="text-center">المصنعية</TableHead>
                <TableHead className="text-center">التاريخ</TableHead>
                <TableHead>بواسطة</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(prices as any[]).map((p) => (
                <TableRow key={p.id}>
                  <TableCell className="font-semibold">{p.karat}</TableCell>
                  <TableCell className="text-center font-mono">{formatCurrency(p.price_per_gram)}</TableCell>
                  <TableCell className="text-center font-mono">{p.transfer_price != null ? formatCurrency(p.transfer_price) : "—"}</TableCell>
                  <TableCell className="text-center font-mono">{formatCurrency(p.making_charge)}</TableCell>
                  <TableCell className="text-center">{formatDate(p.created_at)}</TableCell>
                  <TableCell>{p.staff?.full_name ?? (p.source === "auto" ? "تلقائي" : "—")}</TableCell>
                </TableRow>
              ))}
              {prices.length === 0 && (
                <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground py-8">لا يوجد سجل بعد</TableCell></TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
