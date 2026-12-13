import { sb } from "@/lib/amarsoft";

export type IssuedCard = { serial: string | null; existed: boolean; via_manager: boolean; office?: boolean; url: string | null };

/** يطلّع بطاقة ولاء في MSTRMND (الدالة mstrmnd-link) — من «بطاقة جديدة» ومن «بيع من التلفون». branch null = «من الإدارة». */
export async function issueLoyaltyCard(branch: string | null, name: string, phone: string): Promise<IssuedCard | { error: string }> {
  const { data, error } = await sb.functions.invoke("mstrmnd-link?action=issue", { body: { branch, name, phone } });
  if (error || !data?.ok) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const msg = (await (error as any)?.context?.json?.().catch(() => null))?.error ?? data?.error ?? "ما قدرتش نطلّع البطاقة";
    return { error: String(msg) };
  }
  return data as IssuedCard;
}
