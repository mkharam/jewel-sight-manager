// أول إيموجي في النص اللي كتبه (من كيبورد التليفون) — الحروف والأرقام ما تنقبلش.
const EMOJI_RE =
  /\p{Regional_Indicator}{2}|[#*0-9]\uFE0F?\u20E3|\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})*(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})*)*/u;
export function firstEmoji(text: string): string | null {
  const m = text.match(EMOJI_RE);
  return m && m[0].length <= 16 ? m[0] : null;
}
