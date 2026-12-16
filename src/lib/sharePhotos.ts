// حفظ صور البضاعة ولا بعثها للزبون: على التلفون قائمة مشاركة وحدة فيها الصور كلها (واتساب، «حفظ الصور» في الاستوديو)،
// وعلى الكمبيوتر تتنزّل وحدة وحدة.
import { toast } from "sonner";

export type PhotoFile = { url: string; name: string };

const safe = (s: string) => s.replace(/[^\w\u0600-\u06FF-]+/g, "_").slice(0, 60) || "صورة";

export async function sharePhotos(list: PhotoFile[]) {
  if (!list.length) { toast.error("ما فيش صور"); return; }
  try {
    const files = await Promise.all(list.map(async (p, i) => {
      const blob = await (await fetch(p.url)).blob();
      const ext = blob.type.includes("png") ? "png" : blob.type.includes("webp") ? "webp" : "jpg";
      return new File([blob], `${safe(p.name)}${list.length > 1 ? `-${i + 1}` : ""}.${ext}`, { type: blob.type || "image/jpeg" });
    }));
    if (navigator.canShare?.({ files })) {
      try { await navigator.share({ files }); }
      catch (e) {
        // آيفون (سفاري وتطبيق الويب): لازم المشاركة تبدا من ضغطة مباشرة، وتنزيل الصور ضيّع الضغطة —
        // نجهّزوها ونطلّعوا زر «شارك» يفتح القائمة من ضغطة جديدة.
        if ((e as Error)?.name === "NotAllowedError") {
          toast.success(files.length > 1 ? `${files.length} صور جاهزة` : "الصورة جاهزة", {
            duration: 15000,
            action: { label: "شارك / احفظ", onClick: () => { navigator.share({ files }).catch(() => undefined); } },
          });
          return;
        }
        throw e;
      }
      return;
    }
    // ما فيش مشاركة ملفات: على آيفون التنزيل ما يخدمش في تطبيق الويب — نفتحوا الصورة وتضغط عليها مطوّل «حفظ».
    if (/iPhone|iPad|iPod/.test(navigator.userAgent)) {
      for (const p of list) window.open(p.url, "_blank");
      toast.message("اضغط على الصورة مطوّل واختار «حفظ في الصور»");
      return;
    }
    for (const f of files) {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(f);
      a.download = f.name;
      a.click();
      URL.revokeObjectURL(a.href);
    }
  } catch (e) {
    if ((e as Error)?.name !== "AbortError") toast.error("ما قدرتش نحفظ الصور");
  }
}
