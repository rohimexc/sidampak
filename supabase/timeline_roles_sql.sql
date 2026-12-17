-- =====================================================================
-- Tambah target peran Mentor & DPL pada TimelineKegiatan
-- Jalankan SQL ini sekali di Supabase Dashboard -> SQL Editor.
-- =====================================================================

ALTER TABLE public."TimelineKegiatan"
  ADD COLUMN IF NOT EXISTS "TampilDiMentor" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "TampilDiDPL" boolean NOT NULL DEFAULT false;
