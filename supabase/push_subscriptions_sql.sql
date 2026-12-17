-- =====================================================================
-- Tabel Langganan Web Push Notification Reviewer (ReviewerPushSubscription)
-- Jalankan SQL ini sekali di Supabase Dashboard -> SQL Editor.
-- =====================================================================

CREATE TABLE IF NOT EXISTS public."ReviewerPushSubscription" (
  "ID" text PRIMARY KEY,
  "Role" text NOT NULL CHECK ("Role" IN ('mentor', 'dpl')),
  "Identifier" text NOT NULL,
  "Endpoint" text NOT NULL UNIQUE,
  "P256dh" text NOT NULL,
  "Auth" text NOT NULL,
  "UserAgent" text,
  "DiperbaruiPada" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_reviewer_push_target
  ON public."ReviewerPushSubscription" ("Role", "Identifier");

ALTER TABLE public."ReviewerPushSubscription" ENABLE ROW LEVEL SECURITY;

GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL ON TABLE public."ReviewerPushSubscription" TO service_role;

-- =====================================================================
-- Tabel Langganan Web Push Notification Mahasiswa (StudentPushSubscription)
-- =====================================================================

CREATE TABLE IF NOT EXISTS public."StudentPushSubscription" (
  "ID" text PRIMARY KEY,
  "NIM" text NOT NULL,
  "Endpoint" text NOT NULL UNIQUE,
  "P256dh" text NOT NULL,
  "Auth" text NOT NULL,
  "UserAgent" text,
  "DiperbaruiPada" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_student_push_nim
  ON public."StudentPushSubscription" ("NIM");

ALTER TABLE public."StudentPushSubscription" ENABLE ROW LEVEL SECURITY;

GRANT ALL ON TABLE public."StudentPushSubscription" TO service_role;
