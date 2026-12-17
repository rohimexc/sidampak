-- =====================================================================
-- Tambah target peran Mentor & DPL pada TimelineKegiatan
-- Jalankan SQL ini sekali di Supabase Dashboard -> SQL Editor.
-- =====================================================================

ALTER TABLE public."TimelineKegiatan"
  ADD COLUMN IF NOT EXISTS "TampilDiMentor" boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "TampilDiDPL" boolean NOT NULL DEFAULT false;

-- Perbarui policy RLS agar baris yang hanya aktif untuk Mentor/DPL
-- (ketika Mahasiswa tidak dicentang / Aktif = false) tetap bisa dibaca.
DROP POLICY IF EXISTS "Allow public read active timeline" ON public."TimelineKegiatan";
CREATE POLICY "Allow public read active timeline"
  ON public."TimelineKegiatan"
  FOR SELECT
  TO anon, authenticated
  USING ("Aktif" = true OR "TampilDiMentor" = true OR "TampilDiDPL" = true);
