// إشعارات MSTRMND وقت عرض الولاء: العام (لكل البطاقات) والتلقائي (لبطاقة وحدة)، وأنهي منها وصل لزبون قبل ما يشري.
export type LogPush = {
  id: string; templateId: number; cardId: string | null; message: string; status: string;
  sentAmount: number; deliveredAmount: number; scheduledAt: string;
};
const t = (s: string) => new Date(s).getTime();

/** الإشعارات اللي انبعتت للزبون قبل الشرية: العام لو بطاقته كانت مركّبة وقتها، والتلقائي برقم بطاقته. */
export function pushesBefore(all: LogPush[], c: { serial: string | null; inst: string | null; sold_at: string }, template: number) {
  return all.filter((p) => p.status !== "new" && Number(p.sentAmount) > 0 && t(p.scheduledAt) < t(c.sold_at)
    && (p.cardId ? !!c.serial && String(p.cardId) === c.serial : Number(p.templateId) === template && !!c.inst && t(c.inst) <= t(p.scheduledAt)));
}

export function groupPushes(all: LogPush[]) {
  const broadcasts = all.filter((p) => !p.cardId).sort((a, b) => t(a.scheduledAt) - t(b.scheduledAt));
  const by = new Map<string, { message: string; n: number; waiting: number }>();
  for (const p of all.filter((x) => x.cardId)) {
    const g = by.get(p.message) ?? { message: p.message, n: 0, waiting: 0 };
    g.n++; if (p.status === "new") g.waiting++;
    by.set(p.message, g);
  }
  return { broadcasts, automatic: [...by.values()].sort((a, b) => b.n - a.n) };
}
