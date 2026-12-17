-- =====================================================================
-- Tabel Timeline Kegiatan & Pengumuman Dinamis (TimelineKegiatan)
-- Jalankan SQL ini di Supabase Dashboard -> SQL Editor.
--
-- Tujuan:
-- 1. SuperAdmin dapat menambah, mengubah, mengaktifkan/menonaktifkan
--    agenda atau pengumuman dengan rentang tanggal (TanggalMulai -
--    TanggalSelesai).
-- 2. Mahasiswa membaca langsung baris yang Aktif = true via Supabase
--    (hemat kuota urlfetch GAS, tanpa Edge Function untuk baca).
-- =====================================================================

CREATE TABLE IF NOT EXISTS public."TimelineKegiatan" (
  "ID" text PRIMARY KEY,
  "Judul" text NOT NULL,
  "Deskripsi" text NOT NULL DEFAULT '',
  "TanggalMulai" date NULL,
  "TanggalSelesai" date NULL,
  "Kategori" text NOT NULL DEFAULT 'agenda',
  "Aktif" boolean NOT NULL DEFAULT true,
  "DibuatPada" timestamptz NOT NULL DEFAULT now(),
  "DiperbaruiPada" timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_timeline_aktif_tanggal
  ON public."TimelineKegiatan" ("Aktif", "TanggalMulai" ASC, "TanggalSelesai" ASC);

ALTER TABLE public."TimelineKegiatan" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public read active timeline" ON public."TimelineKegiatan";
CREATE POLICY "Allow public read active timeline"
  ON public."TimelineKegiatan"
  FOR SELECT
  TO anon, authenticated
  USING ("Aktif" = true OR "TampilDiMentor" = true OR "TampilDiDPL" = true);

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT SELECT ON TABLE public."TimelineKegiatan" TO anon, authenticated;
GRANT ALL ON TABLE public."TimelineKegiatan" TO service_role;
