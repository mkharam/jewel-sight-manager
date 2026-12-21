// جرد أمارسوفت: امسح وسم كل قطعة في الفرع (بالكاميرا أو قارئ الباركود) فيظهر فوراً هل هي من
// مخزون الفرع في أمارسوفت، وكم بقي، وما هي القطع الناقصة والزائدة.
import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, CheckCircle2, ClipboardCheck, Loader2, X, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useConfirm } from "@/components/ConfirmDialogProvider";
import ScanBoxOverlay from "@/components/ScanBoxOverlay";
import { useBoxedBarcodeScanner } from "@/lib/useBoxedBarcodeScanner";
import { sb, formatGrams, formatTripoli, branchLabel } from "@/lib/amarsoft";
import { isLead, useAuth } from "@/hooks/useAuth";

type Count = { id: string; branch_code: string; started_at: string; closed_at: string | null; scans?: number };
// Why a piece differs: Amarsoft's own errors (moved but not taken out, zero with no sale) are not lost goods.
const countNote = (r: Result) => {
  if (r.note === "also_in") return ` · في أمارسوفت في ${branchLabel(r.other_branch ?? "")} برضو (تنقلت؟)`;
  if (r.note === "zero_no_sale")
    return r.result === "extra" ? " · أمارسوفت يقول وزنها صفر بلا بيع" : " · رصيدها في أمارسوفت صفر لكن ما انباعتش";
  if (r.result !== "extra") return "";
  if (r.note === "sold") return ` · مباعة ${r.sold_on ?? ""}`;
  if (r.note === "other_branch") return ` · في أمارسوفت في ${branchLabel(r.other_branch ?? "")}`;
  return " · مش في أمارسوفت";
};

type Result = { tag: string; result: "found" | "missing" | "extra"; type_name: string | null; karat: string | null; grams: number | null; in_branch: string | null; sold_on: string | null; scanned_at: string | null;
  note: "also_in" | "zero_no_sale" | "other_branch" | "sold" | "not_in_amarsoft" | null; other_branch: string | null };
type Branch = { code: string; branch_id: string | null; name: string };

export default function PosCount() {
  const qc = useQueryClient();
  const confirm = useConfirm();
  const { roles, profile } = useAuth();
  const lead = isLead(roles);
  const [branch, setBranch] = useState("");
  const [picked, setPicked] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [manual, setManual] = useState("");
  const [camera, setCamera] = useState(false);
  const [last, setLast] = useState<{ tag: string; ok: boolean; text: string } | null>(null);
  const [list, setList] = useState<"missing" | "extra" | "found">("missing");

  const branches = useQuery({
    queryKey: ["amarsoft-branch-map-names"],
    queryFn: async () => {
      const { data, error } = await sb.from("amarsoft_branch_map").select("code, branch_id, branches(name)").order("code");
      if (error) throw error;
      return (data ?? []).map((b: { code: string; branch_id: string | null; branches: { name: string } | null }) => ({ code: b.code, branch_id: b.branch_id, name: b.branches?.name ?? b.code })) as Branch[];
    },
  });
  const branchName = (c: string) => branchLabel(c);
  const myCode = branches.data?.find((b) => b.branch_id && b.branch_id === profile?.branch_id)?.code ?? null;
  useEffect(() => { if (!branch && myCode) setBranch(myCode); }, [branch, myCode]);

  // كل جرد مفتوح، مع عدد القطع اللي انمسحت فيه. قبل كان التطبيق يدخل على آخر جرد مفتوح مهما كان فرعه،
  // فجرد قديم لفرع ثاني (مثلاً القادسية من 4/11) كان ياكل مسح فرع ثاني.
  const open = useQuery({
    queryKey: ["amarsoft-open-counts"],
    queryFn: async () => {
      const { data, error } = await sb.from("amarsoft_counts").select("*").is("closed_at", null).order("started_at", { ascending: false });
      if (error) throw error;
      const counts = (data ?? []) as Count[];
      const sizes = await Promise.all(counts.map(async (c) =>
        (await sb.from("amarsoft_count_scans").select("tag", { count: "exact", head: true }).eq("count_id", c.id)).count ?? 0));
      return counts.map((c, i) => ({ ...c, scans: sizes[i] }));
    },
  });
  const openCounts = open.data ?? [];
  // الجرد اللي نخدمو عليه: اللي اخترته، ولا جرد فرعك المفتوح. ما ندخلوش على جرد فرع ثاني من غير ما تختاره.
  const count = picking ? null
    : openCounts.find((c) => c.id === picked) ?? (myCode ? openCounts.find((c) => c.branch_code === myCode) : undefined) ?? null;
  const ageDays = count ? Math.floor((Date.now() - new Date(count.started_at).getTime()) / 86400000) : 0;

  const result = useQuery({
    queryKey: ["amarsoft-count-result", count?.id],
    enabled: !!count,
    queryFn: async () => {
      const { data, error } = await sb.rpc("amarsoft_count_result", { p_count_id: count!.id });
      if (error) throw error;
      return (data ?? []) as Result[];
    },
  });
  const stats = useMemo(() => {
    const r = result.data ?? [];
    const found = r.filter((x) => x.result === "found");
    const missing = r.filter((x) => x.result === "missing");
    const extra = r.filter((x) => x.result === "extra");
    return { found, missing, extra, expected: found.length + missing.length };
  }, [result.data]);

  const pickCount = (id: string) => { setPicked(id); setPicking(false); setLast(null); };
  const start = useMutation({
    mutationFn: async () => {
      // لو للفرع هذا جرد مفتوح، نكمّلو فيه بدل ما نفتحو ثاني.
      const existing = openCounts.find((c) => c.branch_code === branch);
      if (existing) return existing.id;
      const { data, error } = await sb.from("amarsoft_counts").insert({ branch_code: branch }).select("id").single();
      if (error) throw error;
      return (data as { id: string }).id;
    },
    onSuccess: (id) => { pickCount(id); qc.invalidateQueries({ queryKey: ["amarsoft-open-counts"] }); },
    onError: (e: Error) => toast.error(e.message),
  });

  const busy = useRef(false);
  const scan = async (raw: string) => {
    const tag = raw.replace(/\D/g, "");
    if (!count || tag.length < 6 || busy.current) return;
    busy.current = true;
    try {
      const { error } = await sb.from("amarsoft_count_scans").upsert({ count_id: count.id, tag }, { onConflict: "count_id,tag", ignoreDuplicates: true });
      if (error) throw error;
      const { data } = await result.refetch();
      const row = (data ?? []).find((x) => x.tag === tag);
      const ok = row?.result === "found";
      const text = ok
        ? `${row?.type_name ?? ""} · ${row?.karat ?? ""}K · ${formatGrams(row?.grams)}`
        : row?.sold_on ? `مباعة في أمارسوفت ${row.sold_on}` : row?.in_branch ? `من فرع ${branchName(row.in_branch)}` : "غير موجودة في أمارسوفت";
      setLast({ tag, ok, text });
      if (navigator.vibrate) navigator.vibrate(ok ? 30 : [80, 60, 80]);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      busy.current = false;
    }
  };

  const closeCount = async (c: Count, missing?: number, extra?: number) => {
    const ok = await confirm({
      title: `إنهاء جرد ${branchName(c.branch_code)}؟`,
      description: missing === undefined ? `بدأ ${formatTripoli(c.started_at)}` : `ناقصة ${missing} · زائدة ${extra}`,
      confirmLabel: "إنهاء",
    });
    if (!ok) return;
    const { error } = await sb.from("amarsoft_counts").update({ closed_at: new Date().toISOString() }).eq("id", c.id);
    if (error) return toast.error(error.message);
    toast.success("انتهى الجرد");
    setLast(null);
    if (picked === c.id) setPicked(null);
    qc.invalidateQueries({ queryKey: ["amarsoft-open-counts"] });
  };

  if (open.isLoading) return <div className="flex justify-center py-16"><Loader2 className="size-6 animate-spin text-primary" /></div>;

  if (!count) {
    const others = openCounts;
    return (
      <div className="max-w-md mx-auto space-y-4">
        <h1 className="hub-title text-2xl font-bold flex items-center gap-2"><ClipboardCheck className="size-7 text-primary" />جرد أمارسوفت</h1>
        {others.length > 0 && (
          <Card className="p-3 space-y-2">
            <p className="font-bold">جرد مفتوح</p>
            {others.map((c) => {
              const days = Math.floor((Date.now() - new Date(c.started_at).getTime()) / 86400000);
              return (
                <div key={c.id} className="flex items-center justify-between gap-2 rounded-lg border p-2">
                  <div className="min-w-0">
                    <p className="font-semibold">{branchName(c.branch_code)}</p>
                    <p className={`text-xs ${days >= 2 ? "text-amber-700" : "text-muted-foreground"}`}>
                      بدأ {formatTripoli(c.started_at)} · {c.scans} قطعة{days >= 2 && ` · مفتوح من ${days} يوم`}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <Button size="sm" onClick={() => pickCount(c.id)}>كمّل</Button>
                    {lead && <Button size="sm" variant="outline" onClick={() => closeCount(c)}>سكّر</Button>}
                  </div>
                </div>
              );
            })}
          </Card>
        )}
        <p className="text-base text-muted-foreground">اختر الفرع اللي أنت فيه توا ثم امسح وسم كل قطعة. يقارن التطبيق مع مخزون الفرع في أمارسوفت.</p>
        <Select value={branch} onValueChange={setBranch}>
          <SelectTrigger className="h-14 text-lg"><SelectValue placeholder="اختر الفرع" /></SelectTrigger>
          <SelectContent>{branches.data?.map((b) => <SelectItem key={b.code} value={b.code} className="text-lg">{branchLabel(b.code)}</SelectItem>)}</SelectContent>
        </Select>
        <Button size="lg" className="w-full h-16 text-xl" disabled={!branch || start.isPending} onClick={() => start.mutate()}>
          {openCounts.some((c) => c.branch_code === branch) ? "كمّل جرد الفرع هذا" : "ابدأ الجرد"}
        </Button>
      </div>
    );
  }

  const shown = list === "missing" ? stats.missing : list === "extra" ? stats.extra : stats.found;
  return (
    <div className="max-w-md mx-auto space-y-3">
      <div className="flex items-center justify-between">
        <div className="min-w-0">
          <h1 className="text-xl font-bold">جرد {branchName(count.branch_code)}</h1>
          <button type="button" className="text-xs text-primary underline" onClick={() => { setPicking(true); setLast(null); }}>مش الفرع هذا؟ بدّل</button>
        </div>
        <Button variant="outline" onClick={() => closeCount(count, stats.missing.length, stats.extra.length)}>إنهاء الجرد</Button>
      </div>
      {ageDays >= 2 && (
        <Card className="p-3 text-sm border-amber-300 bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          الجرد هذا مفتوح من {ageDays} يوم ({formatTripoli(count.started_at)}). لو أنت مش في {branchName(count.branch_code)} توا، بدّل الفرع — ولو جرد قديم سكّره وابدأ جديد.
        </Card>
      )}

      <Card className="p-4 text-center bg-gold-soft border-primary/30">
        <div className="text-4xl font-bold text-primary">{stats.found.length} <span className="text-xl text-muted-foreground">/ {stats.expected}</span></div>
        <div className="text-sm text-muted-foreground mt-1">قطعة مُسحت من مخزون الفرع</div>
      </Card>

      {last && (
        <Card className={`p-4 flex items-center gap-3 ${last.ok ? "border-status-available bg-status-available/10" : "border-destructive bg-destructive/10"}`}>
          {last.ok ? <CheckCircle2 className="size-9 text-status-available shrink-0" /> : <XCircle className="size-9 text-destructive shrink-0" />}
          <div className="min-w-0">
            <div className="text-lg font-bold" dir="ltr" style={{ textAlign: "right" }}>{last.tag}</div>
            <div className="text-sm">{last.text}</div>
          </div>
        </Card>
      )}

      <Button size="lg" className="w-full h-16 text-xl" onClick={() => setCamera(true)}><Camera className="size-6 ml-2" />امسح بالكاميرا</Button>
      <form onSubmit={(e) => { e.preventDefault(); void scan(manual); setManual(""); }} className="flex gap-2">
        <Input value={manual} onChange={(e) => setManual(e.target.value)} placeholder="أو اكتب رقم الوسم / قارئ الباركود" inputMode="numeric" dir="ltr" className="h-14 text-lg" autoFocus />
        <Button type="submit" size="lg" className="h-14">إضافة</Button>
      </form>

      <div className="grid grid-cols-3 gap-1.5">
        <Button size="lg" variant={list === "missing" ? "destructive" : "outline"} onClick={() => setList("missing")}>ناقصة {stats.missing.length}</Button>
        <Button size="lg" variant={list === "extra" ? "default" : "outline"} onClick={() => setList("extra")}>زائدة {stats.extra.length}</Button>
        <Button size="lg" variant={list === "found" ? "default" : "outline"} onClick={() => setList("found")}>موجودة {stats.found.length}</Button>
      </div>
      <Card className="divide-y">
        {shown.slice(0, 300).map((r) => (
          <div key={`${r.result}-${r.tag}`} className="flex justify-between gap-2 p-3 text-sm">
            <span className="font-mono font-bold" dir="ltr">{r.tag}</span>
            <span className="text-muted-foreground truncate">
              {r.type_name ?? "—"} · {r.karat ?? "?"}K · {formatGrams(r.grams)}
              {countNote(r)}
            </span>
          </div>
        ))}
        {!shown.length && <p className="p-4 text-center text-sm text-muted-foreground">لا شيء</p>}
      </Card>
      <p className="text-xs text-muted-foreground text-center">بدأ {formatTripoli(count.started_at)}</p>

      {camera && <CameraScanner onClose={() => setCamera(false)} onScan={scan} />}
    </div>
  );
}

function CameraScanner({ onClose, onScan }: { onClose: () => void; onScan: (tag: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);
  const lastTag = useRef<{ tag: string; at: number } | null>(null);

  useEffect(() => {
    let stream: MediaStream | null = null;
    navigator.mediaDevices?.getUserMedia({ video: { facingMode: "environment" }, audio: false })
      .then((s) => {
        stream = s;
        if (videoRef.current) { videoRef.current.srcObject = s; void videoRef.current.play(); setReady(true); }
      })
      .catch(() => { toast.error("تعذّر فتح الكاميرا"); onClose(); });
    return () => stream?.getTracks().forEach((t) => t.stop());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // نفس الوسم أمام الكاميرا لا يُحسب مرتين خلال 3 ثوانٍ.
  useBoxedBarcodeScanner(videoRef, ready, (text) => {
    const now = Date.now();
    if (lastTag.current && lastTag.current.tag === text && now - lastTag.current.at < 3000) return;
    lastTag.current = { tag: text, at: now };
    onScan(text);
  });

  return (
    <div className="fixed inset-0 z-50 bg-black flex flex-col">
      <div className="relative flex-1 overflow-hidden">
        <video ref={videoRef} playsInline muted className="w-full h-full object-contain" />
        <ScanBoxOverlay active={false} />
      </div>
      <Button size="lg" variant="secondary" className="m-4 h-16 text-xl safe-area-pb" onClick={onClose}><X className="size-6 ml-2" />إغلاق الكاميرا</Button>
    </div>
  );
}
