-- تفاعلات (إيموجي) على رسائل محادثة الموظفين: كل موظف يحط إيموجي على أي رسالة ويشيله بضغطة ثانية.
CREATE TABLE public.staff_message_reactions (
  message_id uuid NOT NULL REFERENCES public.staff_messages(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  emoji text NOT NULL CHECK (char_length(emoji) BETWEEN 1 AND 16),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (message_id, user_id, emoji)
);
GRANT SELECT, INSERT, DELETE ON public.staff_message_reactions TO authenticated;
GRANT ALL ON public.staff_message_reactions TO service_role;
ALTER TABLE public.staff_message_reactions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth read staff reactions" ON public.staff_message_reactions FOR SELECT TO authenticated USING (true);
CREATE POLICY "own insert staff reactions" ON public.staff_message_reactions FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
CREATE POLICY "own delete staff reactions" ON public.staff_message_reactions FOR DELETE TO authenticated USING (user_id = auth.uid());
CREATE INDEX idx_staff_reactions_user ON public.staff_message_reactions(user_id);

ALTER TABLE public.staff_message_reactions REPLICA IDENTITY FULL;
ALTER PUBLICATION supabase_realtime ADD TABLE public.staff_message_reactions;
