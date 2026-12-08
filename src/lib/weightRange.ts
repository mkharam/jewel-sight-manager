// البحث بالوزن في الفواتير: المدير يكتب الوزن «تقريباً» (الزبون يتفكّره بالتقريب) — ±3%، ونص جرام على الأقل.
export function weightRange(v: string): { min: number; max: number } | null {
  const w = Number(v.replace(/,/g, ".").replace(/[^\d.]/g, ""));
  if (!(w > 0)) return null;
  const tol = Math.max(0.5, w * 0.03);
  return { min: Math.round((w - tol) * 100) / 100, max: Math.round((w + tol) * 100) / 100 };
}
