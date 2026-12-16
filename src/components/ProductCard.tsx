import { Link } from "react-router-dom";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useIncompleteSets } from "@/components/SetPartsCard";
import RetryImg from "@/components/RetryImg";
import SellDialog from "@/components/SellDialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Checkbox } from "@/components/ui/checkbox";
import { ImageIcon, MapPin, MoreVertical, Check, Barcode, Tag, Download } from "lucide-react";
import type { LatestQuote } from "@/hooks/useLatestQuotes";
import { useGoldPrices } from "@/hooks/useGoldPrices";
import { businessToday, daysBetween } from "@/lib/dates";
import { priceForPiece, PRICE_GAP_LABEL } from "@/lib/pricing";
import { usePriceVisibleFor } from "@/hooks/useAppSettings";
import { PRODUCT_STATUS, formatCurrency, formatWeight, getThumbUrl, getImageUrl, ProductStatus } from "@/lib/constants";
import { GOLD_COLORS } from "@/lib/luxury";
import { supabase } from "@/integrations/supabase/client";
import { invalidateInventoryAndSales } from "@/lib/queryInvalidation";
import { sharePhotos, supabaseImageUrl } from "@/lib/sharePhotos";
import { toast } from "sonner";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { isLead, useAuth } from "@/hooks/useAuth";

export interface ProductCardData {
  id: string;
  name: string;
  sku?: string | null;
  barcode_value?: string | null;
  karat: string | null;
  gold_color?: string | null;
  weight_grams: number | null;
  ring_size: string | null;
  sale_price: number | null;
  promo_price: number | null;
  /** عدد القطع المتطابقة المتوفرة — يُعرض "×N" على البطاقة حين يزيد عن 1. */
  quantity?: number;
  status: ProductStatus;
  branch_id?: string | null;
  branch?: { name: string } | null;
  category?: { name: string } | null;
  images?: { storage_path: string; thumb_path?: string | null; is_primary: boolean }[];
}

interface ProductCardProps {
  product: ProductCardData;
  selectable?: boolean;
  selected?: boolean;
  onToggleSelect?: (id: string) => void;
  onStatusChanged?: () => void;
  /** مستوى تطابق البحث بالصورة وأسبابه — شارة على الصورة وأسباب قصيرة تحت الاسم يقرؤها الموظف
   *  للزبون مباشرة ("نفس لون الذهب"). النسبة المئوية لم تعد تعني شيئاً: الدرجة نسبية للمخزون. */
  match?: PhotoMatchInfo;
  /** آخر سعر أُعطي لزبون في هذه القطعة (راجع useLatestQuotes) — يُعرض حين لا سعر بيع مثبّت. */
  lastQuote?: LatestQuote | null;
  /** شبكة كثيفة على التلفون (3 قطع في السطر): الصورة هي الأساس، وتحتها الاسم والعيار والوزن والسعر بخط صغير. */
  dense?: boolean;
}

export type PhotoMatchTier = "exact" | "very_close" | "similar_look" | "same_attributes" | "might_like";
/** weightNote: وزن القطعة مقارنة بالقطع المشابهة لها في نفس نتائج البحث ("أخف بـ 25%"). */
export type PhotoMatchInfo = { tier: PhotoMatchTier; reasons: string[]; weightNote?: { text: string; tone: "light" | "heavy" | "same" } };

export const MATCH_TIER_META: Record<PhotoMatchTier, { label: string; badge: string }> = {
  exact: { label: "🎯 مطابقة", badge: "bg-green-600 text-white" },
  very_close: { label: "✨ قريبة جداً", badge: "bg-gold-gradient text-primary-foreground" },
  similar_look: { label: "👀 شكل مشابه", badge: "bg-sky-600 text-white" },
  same_attributes: { label: "🎨 نفس الأوصاف", badge: "bg-black/70 text-white" },
  might_like: { label: "💡 ممكن تعجبه", badge: "bg-rose-600 text-white" },
};

const QUICK_STATUSES: ProductStatus[] = ["available", "reserved", "sold"];

export default function ProductCard({
  product,
  selectable,
  selected,
  match,
  lastQuote,
  onToggleSelect,
  onStatusChanged,
  dense,
}: ProductCardProps) {
  // شارة «ناقص» للطاقم اللي بيعت منه قطعة (راجع SetPartsCard).
  const { data: incompleteSets } = useIncompleteSets();
  const incomplete = incompleteSets?.get(product.id);
  const primary = product.images?.find((i) => i.is_primary) ?? product.images?.[0];
  const imgUrl = getThumbUrl(primary);
  const status = PRODUCT_STATUS[product.status];
  const [pending, setPending] = useState<ProductStatus | null>(null);
  const qc = useQueryClient();
  const { roles, profile } = useAuth();
  // سعر اليوم محسوباً من وزن القطعة وعيارها — الاستعلام مشترك ومخزَّن فلا يتكرّر لكل بطاقة.
  // الأسعار قد يُطفئها المالك حتى لا تظهر على الشاشة أمام الزبون. راجع usePricesVisible.
  const { data: goldPrices } = useGoldPrices();
  const computed = priceForPiece(product, goldPrices);
  const pricesVisible = usePriceVisibleFor(product.promo_price ?? product.sale_price ?? computed.price?.total ?? null);
  const todayPrice = pricesVisible ? computed.price : null;
  const priceCls = dense ? "text-sm font-bold text-primary leading-tight" : "text-base font-bold text-primary leading-tight";
  // السعر المحسوب من سعر ذهب عمره أكثر من يومين ما يتسمّاش «سعر اليوم».
  const goldOld = Array.from(goldPrices?.values() ?? []).some((r) => daysBetween(r.effective_date, businessToday()) > 2);
  const priceGap = pricesVisible ? computed.gap : null;
  const isAdmin = isLead(roles);
  const isManager = roles.includes("manager");
  // تغيير الحالة السريع تعديل — يقتصر على المدير العام أو المشرف على قطع فرعه فقط.
  const canEditStatus = isAdmin || (isManager && product.branch_id === profile?.branch_id);

  const [sellOpen, setSellOpen] = useState(false);

  const quickSetStatus = async (next: ProductStatus) => {
    if (next === product.status) return;
    // "مبيع" يفتح نافذة البيع بدل تغيير الحالة فقط: التغيير المباشر كان يجعل القطعة مبيعة
    // بلا سجل بيع (بلا سعر ولا بائع) فلا تظهر في المبيعات ولا التقارير.
    if (next === "sold") {
      setSellOpen(true);
      return;
    }
    setPending(next);
    try {
      const { error } = await supabase.from("products").update({ status: next }).eq("id", product.id);
      if (error) throw error;
      toast.success(`تم التحديث إلى: ${PRODUCT_STATUS[next].label}`);
      // البطاقة تظهر في أكثر من شاشة (بحث/إدارة قطع/ملخّص جلسة التصوير)، وكل شاشة كانت
      // تُمرّر onStatusChanged خاصاً بها أو لا تُمرّره أصلاً — فنُبطل المفاتيح المشتركة هنا
      // مرة واحدة بدل الاعتماد على كل مستدعٍ أن يتذكّر ذلك.
      invalidateInventoryAndSales(qc);
      onStatusChanged?.();
    } catch (e: any) {
      toast.error(e.message ?? "تعذّر تحديث الحالة");
    } finally {
      setPending(null);
    }
  };

  const inner = (
    <>
      <div className="aspect-square bg-gold-soft relative overflow-hidden">
        {imgUrl ? (
          <RetryImg
            src={imgUrl}
            fallbackSrc={primary ? getImageUrl(primary.storage_path) : null}
            alt={product.name}
            className="w-full h-full object-contain group-hover:scale-105 transition-transform duration-300"
            loading="lazy"
            decoding="async"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-muted-foreground">
            <ImageIcon className="size-12 opacity-30" />
          </div>
        )}
        {/* حفظ صور القطعة ولا بعثها للزبون (كل صورها، أصلية مش المصغّرة). */}
        {!!product.images?.length && !selectable && (
          <button type="button" aria-label="حفظ الصورة ولا ابعتها للزبون"
            onClick={(e) => { e.preventDefault(); e.stopPropagation(); void sharePhotos((product.images ?? []).map((im) => ({ url: getImageUrl(im.storage_path)!, alt: supabaseImageUrl(im.storage_path), name: product.name }))); }}
            className="absolute bottom-1.5 start-1.5 z-10 flex size-9 items-center justify-center rounded-full bg-background/85 shadow-sm backdrop-blur hover:bg-background">
            <Download className="size-4" />
          </button>
        )}
        {/* الصورة نظيفة قدر الإمكان: الحالة تطلع بس لما القطعة مش متوفرة (المتوفر هو العادي)،
            والعيار والوزن تحت الصورة مش فوقها. */}
        {incomplete && (
          <Badge className={`absolute ${dense ? "bottom-1 left-1 text-[9px] px-1 py-0" : "bottom-2 left-2 text-[11px]"} bg-amber-500 text-white border-0 shadow-md`}>
            ناقص {incomplete.sold_parts}/{incomplete.total_parts}
          </Badge>
        )}
        {product.status !== "available" && (
          <Badge className={`absolute ${dense ? "top-1 right-1 text-[9px] px-1 py-0" : "top-2 right-2 text-[11px]"} ${status.color} border-0 shadow-md`}>
            {status.label}
          </Badge>
        )}
        {/* شارة نسبة تشابه البحث بالصورة — أسفل يمين الصورة تحديداً كي لا تتراكب أبداً
            مع شارتي الحالة (أعلى يمين) والعيار (أعلى يسار). */}
        {match && (
          <span className={`absolute z-10 font-bold rounded-md backdrop-blur shadow ${dense ? "bottom-1 right-1 text-[9px] px-1 py-0" : "bottom-2 right-2 text-[10px] px-1.5 py-0.5"} ${MATCH_TIER_META[match.tier].badge}`}>
            {MATCH_TIER_META[match.tier].label}
          </span>
        )}
        {selectable && (
          <div className="absolute inset-0 bg-black/0 group-hover:bg-black/5 transition-colors" />
        )}
      </div>
      <div className={dense ? "p-1.5 space-y-0.5" : "p-3 space-y-1.5"}>
        <div className="flex items-center gap-1.5">
          <h3 className={`font-semibold line-clamp-1 flex-1 ${dense ? "text-[11px] leading-tight" : "text-sm"}`}>{product.name}</h3>
          {(product.quantity ?? 1) > 1 && (
            <span className="shrink-0 px-1.5 py-0.5 rounded-md bg-primary/12 text-primary text-[11px] font-bold tabular-nums" title="الكمية المتوفرة">
              ×{product.quantity}
            </span>
          )}
        </div>
        {match && !dense && match.reasons.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {match.reasons.slice(0, 3).map((r) => (
              <span key={r} className="text-[10px] leading-tight px-1.5 py-0.5 rounded-full bg-primary/10 text-primary font-medium">
                {r}
              </span>
            ))}
          </div>
        )}
        {/* رقم القطعة والباركود على الشاشات الأوسع بس — على التلفون يزحموا البطاقة، وهم في صفحة القطعة. */}
        {product.sku && (
          <p className="hidden sm:block text-[11px] font-mono text-primary/80 truncate tracking-wide" dir="ltr">
            {product.sku}
          </p>
        )}
        {product.barcode_value && (
          <p className="hidden sm:flex items-center gap-1 text-[10px] font-mono text-muted-foreground truncate tracking-wide" dir="ltr">
            <Barcode className="size-3 shrink-0" />
            {product.barcode_value}
          </p>
        )}
        <div className={`flex items-center flex-wrap text-muted-foreground ${dense ? "gap-1 text-[10px] leading-tight" : "gap-1.5 text-xs"}`}>
          {(product.karat || product.gold_color) && (
            <span data-karat-badge className="font-semibold text-foreground">
              {[product.karat, GOLD_COLORS.find((c) => c.value === product.gold_color)?.label].filter(Boolean).join(" · ")}
            </span>
          )}
          {product.weight_grams != null
            ? <span>{(product.karat || product.gold_color) ? "· " : ""}{formatWeight(product.weight_grams)}</span>
            : <span className="text-destructive font-semibold">بلا وزن</span>}
          {match?.weightNote && (
            <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${match.weightNote.tone === "light" ? "bg-sky-500/15 text-sky-700 dark:text-sky-300" : match.weightNote.tone === "heavy" ? "bg-amber-500/15 text-amber-700 dark:text-amber-300" : "bg-muted text-muted-foreground"}`}>
              {match.weightNote.text}
            </span>
          )}
          {product.ring_size && <span>· مقاس {product.ring_size}</span>}
        </div>
        <div className={dense ? "pt-1 border-t border-border/60 mt-0.5 space-y-0.5" : "flex items-end justify-between pt-1.5 border-t border-border/60 mt-1"}>
          <div className="min-w-0">
            {/* تسعيرة القطعة (مثبّتة أو محسوبة من سعر الذهب) تخضع لمفتاح المالك، أما
                «آخر سعر» فيبقى ظاهراً دائماً: هو ما أُعطي لزبون فعلاً لا تسعيرة المتجر،
                وهو ما يمنع موظفاً من إعطاء رقم يخالف زميله في فرع آخر. */}
            {pricesVisible && product.promo_price ? (
              <>
                <p className="text-xs text-muted-foreground line-through">{formatCurrency(product.sale_price)}</p>
                <p className={priceCls}>{formatCurrency(product.promo_price)}</p>
              </>
            ) : pricesVisible && product.sale_price != null ? (
              <p className={priceCls}>{formatCurrency(product.sale_price)}</p>
            ) : todayPrice ? (
              <>
                {goldOld
                  ? <p className="text-[10px] text-amber-600 dark:text-amber-400 font-bold leading-none">بسعر ذهب قديم</p>
                  : <p className="text-[10px] text-muted-foreground leading-none">سعر اليوم</p>}
                <p className={priceCls}>{formatCurrency(todayPrice.total)}</p>
              </>
            ) : lastQuote ? (
              <>
                <p className="text-[10px] text-muted-foreground flex items-center gap-0.5 leading-none">
                  <Tag className="size-2.5" /> آخر سعر
                  {lastQuote.branch_name && <span className="truncate">· {lastQuote.branch_name}</span>}
                </p>
                <p className={priceCls}>{formatCurrency(lastQuote.price)}</p>
              </>
            ) : pricesVisible ? (
              <p className="text-xs text-muted-foreground">{priceGap ? PRICE_GAP_LABEL[priceGap] : "لم يُسعَّر بعد"}</p>
            ) : null}
          </div>
          {/* القطعة بلا فرع تترك الخانة فارغة فيبدو الأمر عطلاً — والموظف يُسأل «وين
              القطعة؟» فلا يجد جواباً. نقولها صراحةً: وصلت ولم تُوزَّع على محل بعد. */}
          {product.branch?.name ? (
            <div className={`flex items-center gap-0.5 text-muted-foreground ${dense ? "text-[9px] truncate" : "text-[11px]"}`}>
              <MapPin className={dense ? "size-2.5 shrink-0" : "size-3"} />
              <span className="truncate">{dense ? product.branch.name.replace(/^\d+\s*-\s*/, "") : product.branch.name}</span>
            </div>
          ) : (
            <div className={`flex items-center gap-0.5 text-muted-foreground/70 ${dense ? "text-[9px]" : "text-[11px]"}`}>
              <MapPin className={dense ? "size-2.5" : "size-3"} />
              لم تُوزَّع
            </div>
          )}
        </div>
      </div>
    </>
  );

  return (
    <Card
      className={
        "overflow-hidden hover:shadow-elevated transition-all hover:-translate-y-0.5 group relative " +
        (selected ? "ring-2 ring-primary" : "")
      }
    >
      {selectable ? (
        <button
          type="button"
          onClick={() => onToggleSelect?.(product.id)}
          className="block w-full text-right"
        >
          {inner}
        </button>
      ) : (
        <Link to={`/products/${product.id}`} className="block">
          {inner}
        </Link>
      )}

      {/* Selection checkbox — top-left when selectable */}
      {selectable && (
        <div className="absolute top-2 left-2 z-10 size-6 rounded-md bg-card/95 backdrop-blur shadow-md flex items-center justify-center pointer-events-none">
          <Checkbox checked={!!selected} className="size-4" />
        </div>
      )}

      {/* Quick-actions row (hidden in selectable mode to keep interaction simple) */}
      {!selectable && (
        <>
          {/* Quick status menu — زاوية الصورة العلوية اليسرى (كان فوق اسم الفرع والسعر ويغطيهم) —
              المدير/المشرف على فرعه فقط */}
          {canEditStatus && (
          <div
            className={`absolute z-10 ${dense ? "top-1 left-1" : "top-2 left-2"}`}
            onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}
          >
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  size="icon"
                  variant="secondary"
                  className={`${dense ? "size-6" : "size-8"} rounded-full bg-card/90 backdrop-blur shadow-md`}
                  aria-label="تغيير الحالة سريعاً"
                  disabled={pending !== null}
                >
                  <MoreVertical className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
                <DropdownMenuLabel className="text-xs">تغيير الحالة</DropdownMenuLabel>
                <DropdownMenuSeparator />
                {QUICK_STATUSES.map((s) => (
                  <DropdownMenuItem
                    key={s}
                    onSelect={() => quickSetStatus(s)}
                    disabled={pending !== null}
                    className="cursor-pointer"
                  >
                    <span className="flex-1">{PRODUCT_STATUS[s].label}</span>
                    {product.status === s && <Check className="size-3.5 text-primary" />}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            <SellDialog
              product={product}
              suggestedPrice={todayPrice?.total ?? null}
              open={sellOpen}
              onOpenChange={setSellOpen}
              hideTrigger
            />
          </div>
          )}
        </>
      )}
    </Card>
  );
}
