// حفظ صور البضاعة ولا بعثها للزبون: على التلفون قائمة مشاركة وحدة فيها الصور كلها (واتساب، «حفظ الصور» في الاستوديو)،
// وعلى الكمبيوتر تتنزّل وحدة وحدة.
// آيفون (سفاري وتطبيق الويب): قائمة المشاركة لازم تنفتح من ضغطة مباشرة، وتنزيل الصور ياخذ وقت ويضيّع الضغطة —
// فنجهّزوا الصور الأول، وبعدها زر «شارك / احفظ» يفتح القائمة من ضغطة جديدة.
import { toast } from "sonner";

export type PhotoFile = { url: string; name: string; /** رابط ثاني لو الأول ما جاش (Supabase مباشرة). */ alt?: string | null };

const safe = (s: string) => s.replace(/[^\w\u0600-\u06FF-]+/g, "_").slice(0, 60) || "صورة";
const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

async function getBlob(p: PhotoFile): Promise<Blob> {
  for (const u of [p.url, p.alt].filter(Boolean) as string[]) {
    try {
      const r = await fetch(u, { cache: "no-store" });
      if (r.ok) return await r.blob();
    } catch { /* الرابط اللي بعده */ }
  }
  throw new Error("fetch");
}

function download(files: File[]) {
  for (const f of files) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(f);
    a.download = f.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
}

export async function sharePhotos(list: PhotoFile[]) {
  if (!list.length) { toast.error("ما فيش صور"); return; }
  const id = toast.loading(list.length > 1 ? `نجهّز ${list.length} صور…` : "نجهّز الصورة…");
  let files: File[];
  try {
    files = await Promise.all(list.map(async (p, i) => {
      const blob = await getBlob(p);
      const ext = blob.type.includes("png") ? "png" : blob.type.includes("webp") ? "webp" : "jpg";
      return new File([blob], `${safe(p.name)}${list.length > 1 ? `-${i + 1}` : ""}.${ext}`, { type: blob.type || "image/jpeg" });
    }));
  } catch {
    toast.error("ما قدرتش نجيب الصور — شيّك على النت وجرّب ثاني", { id });
    return;
  }
  const canShare = !!navigator.canShare?.({ files });
  const share = () => navigator.share({ files }).catch((e: Error) => {
    if (e?.name !== "AbortError") toast.error(`ما انفتحتش المشاركة (${e?.name ?? "خطأ"}) — جرّب صور أقل`);
  });
  if (canShare && isIOS()) {
    toast.success(files.length > 1 ? `${files.length} صور جاهزة` : "الصورة جاهزة", {
      id, duration: 20000,
      action: { label: "شارك / احفظ", onClick: () => { void share(); } },
    });
    return;
  }
  toast.dismiss(id);
  if (canShare) { await share(); return; }
  if (isIOS()) {
    for (const p of list) window.open(p.url, "_blank");
    toast.message("اضغط على الصورة مطوّل واختار «حفظ في الصور»");
    return;
  }
  download(files);
}

/** رابط Supabase المباشر للصورة (احتياط لو رابط R2 ما جاش). */
export const supabaseImageUrl = (path: string) => `${import.meta.env.VITE_SUPABASE_URL}/storage/v1/object/public/product-images/${path}`;
