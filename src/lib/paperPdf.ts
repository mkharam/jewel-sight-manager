// ورق الاجتماع PDF من التليفون: الآيفون ما يطبعش من التطبيق المثبّت على الشاشة (window.print ما يدير شي)،
// فنصوّروا الصفحة نفسها (بعرض ورقة A4 بالعرض، وبقواعد الطباعة — .paper-mode في index.css) ونقسموها صفحات
// بلا ما نقصّوا سطر ولا صف جدول في النص، ونطلعوها ملف PDF يتشارك (طباعة، حفظ، واتساب).
// المكتبات تتحمّل وقت الضغط بس (مش مع الصفحة).

export type Iv = [number, number];

/** عرض الورقة (px) — نفس عرض الطباعة تقريباً. */
export const PAPER_W = 1100;
/** A4 بالعرض بهوامش 8 مم: 281×194 مم. */
const PAGE_MM = { w: 297, h: 210, m: 8 };
export const PAPER_H = Math.floor((PAPER_W * (PAGE_MM.h - 2 * PAGE_MM.m)) / (PAGE_MM.w - 2 * PAGE_MM.m));

function merge(ivs: Iv[]): Iv[] {
  const s = ivs.filter(([a, b]) => b - a > 0.5).sort((x, y) => x[0] - y[0]);
  const out: Iv[] = [];
  for (const [a, b] of s) {
    const last = out[out.length - 1];
    if (last && a < last[1] - 0.5) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

/**
 * وين نقطعوا الصفحات: كل صفحة لين PAPER_H، والقطع ما يجيش في نص سطر ولا صف (hard)، ويحاول ما يقسمش صندوق صغير
 * (soft). القسم اللي يبدا في صفحة جديدة (forced) يبدا في صفحة جديدة.
 */
export function cutPages(total: number, pageH: number, hard: Iv[], soft: Iv[], forced: number[]): Iv[] {
  const H = merge(hard), A = merge([...hard, ...soft]);
  const inside = (m: Iv[], y: number) => m.find(([a, b]) => a < y && y < b);
  const fs = [...new Set(forced)].sort((a, b) => a - b);
  const pages: Iv[] = [];
  let y0 = 0;
  while (y0 < total - 1) {
    const limit = Math.min(y0 + pageH, total);
    const f = fs.find((x) => x > y0 + 20 && x <= limit && x < total - 1);
    let cut = limit;
    if (f != null) cut = f;
    else if (limit < total) {
      const a = inside(A, limit);
      if (a && a[0] > y0 + pageH * 0.3) cut = a[0];
      else {
        const h = inside(H, limit);
        if (h && h[0] > y0 + pageH * 0.15) cut = h[0];
      }
    }
    pages.push([y0, cut]);
    y0 = cut;
  }
  return pages;
}

/** يقيس السطور والصفوف والصناديق في الورقة (بالنسبة لأولها). */
function measure(root: HTMLElement) {
  const top = root.getBoundingClientRect().top;
  const hard: Iv[] = [], soft: Iv[] = [], forced: number[] = [];
  const rel = (r: DOMRect): Iv => [r.top - top, r.bottom - top];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (!n.textContent?.trim()) continue;
    range.selectNodeContents(n);
    for (const r of Array.from(range.getClientRects())) if (r.height > 0) hard.push(rel(r));
  }
  root.querySelectorAll("tr, img, svg, input, select, button").forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.height > 0) hard.push(rel(r));
  });
  root.querySelectorAll<HTMLElement>("[class*='print:break-inside-avoid']").forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.height > 0 && r.height < PAPER_H * 0.95) soft.push(rel(r));
  });
  root.querySelectorAll<HTMLElement>("[class*='print:break-before-page']").forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.height > 0) forced.push(r.top - top - 6);
  });
  return { total: root.scrollHeight, hard, soft, forced };
}

const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));

/**
 * يطلّع ملف PDF من العنصر (لازم يكون فيه .paper-mode وقتها). onStep: «صفحة 3 من 12».
 * الصور تتصوّر قطع (كل قطعة كم صفحة) باش ما تعديش حد حجم الصورة في الآيفون.
 */
export async function buildPaperPdf(root: HTMLElement, fileName: string, onStep?: (t: string) => void): Promise<File> {
  const [{ domToCanvas }, { jsPDF }] = await Promise.all([import("modern-screenshot"), import("jspdf")]);
  await document.fonts?.ready;
  await nextFrame();
  const m = measure(root);
  const pages = cutPages(m.total, PAPER_H, m.hard, m.soft, m.forced);
  const scale = 2;
  // حد مساحة الصورة في الآيفون ~16.7 مليون نقطة: 2200 عرض → ~3,600px طول لكل قطعة.
  const maxStrip = Math.floor(16_000_000 / (PAPER_W * scale * scale)) - 50;
  const strips: { y0: number; y1: number; pages: Iv[] }[] = [];
  for (const p of pages) {
    const s = strips[strips.length - 1];
    if (s && p[1] - s.y0 <= maxStrip) { s.y1 = p[1]; s.pages.push(p); } else strips.push({ y0: p[0], y1: p[1], pages: [p] });
  }
  const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4", compress: true });
  const cw = PAGE_MM.w - 2 * PAGE_MM.m;
  let n = 0;
  for (const s of strips) {
    onStep?.(`يصوّر الصفحة ${n + 1} من ${pages.length}…`);
    const strip = await domToCanvas(root, {
      scale, backgroundColor: "#ffffff", width: PAPER_W, height: Math.ceil(s.y1 - s.y0),
      style: { transform: `translateY(${-s.y0}px)`, margin: "0" },
    });
    for (const [y0, y1] of s.pages) {
      const h = y1 - y0;
      const c = document.createElement("canvas");
      c.width = PAPER_W * scale; c.height = Math.ceil(h * scale);
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(strip, 0, Math.round((y0 - s.y0) * scale), c.width, c.height, 0, 0, c.width, c.height);
      if (n > 0) pdf.addPage("a4", "landscape");
      pdf.addImage(c.toDataURL("image/jpeg", 0.85), "JPEG", PAGE_MM.m, PAGE_MM.m, cw, (h / PAPER_W) * cw, undefined, "FAST");
      pdf.setFontSize(8);
      pdf.text(`${n + 1} / ${pages.length}`, PAGE_MM.w / 2, PAGE_MM.h - 3, { align: "center" });
      c.width = 0; c.height = 0;
      n++;
    }
    strip.width = 0; strip.height = 0;
  }
  onStep?.("يجهّز الملف…");
  return new File([pdf.output("blob")], fileName, { type: "application/pdf" });
}
