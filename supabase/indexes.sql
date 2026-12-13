-- =====================================================================
-- Index PostgreSQL untuk SIDAMPAK (Percepatan Query & Anti-Timeout)
-- Jalankan SQL ini di Supabase Dashboard -> SQL Editor (project baru).
-- Aman dijalankan berulang kali (IF NOT EXISTS).
-- =====================================================================

-- 1. Index pada NIM (+ ID DESC untuk DISTINCT ON / order terbaru)
CREATE INDEX IF NOT EXISTS idx_logbook_nim_id ON public."Logbook" ("NIM", "ID" DESC);
CREATE INDEX IF NOT EXISTS idx_logbook_status ON public."Logbook" ("Status");
CREATE INDEX IF NOT EXISTS idx_laporan_nim_id ON public."Laporan" ("NIM", "ID" DESC);
CREATE INDEX IF NOT EXISTS idx_mkrekognisi_nim_prog ON public."MkRekognisi" ("NIM", "ProgramID");
CREATE INDEX IF NOT EXISTS idx_mhsprogram_nim_id ON public."MahasiswaProgram" ("NIM", "ID" DESC);
CREATE INDEX IF NOT EXISTS idx_pembimbing_nim_id ON public."Pembimbing" ("NIM", "ID" DESC);
CREATE INDEX IF NOT EXISTS idx_dokumen_nim_id ON public."DokumenPendukung" ("NIM", "ID" DESC);

-- 2. Index untuk query Reviewer (Mentor & DPL)
CREATE INDEX IF NOT EXISTS idx_pembimbing_dosen ON public."Pembimbing" ("DosenNUPTK");
CREATE INDEX IF NOT EXISTS idx_pembimbing_mentor ON public."Pembimbing" ("MentorEmail");

-- 3. Index untuk filter Admin Universitas & Admin Fakultas
CREATE INDEX IF NOT EXISTS idx_mahasiswa_ta ON public."Mahasiswa" ("TahunAjaranID");
CREATE INDEX IF NOT EXISTS idx_mahasiswa_fakultas_prodi ON public."Mahasiswa" ("Fakultas", "Prodi");

-- 4. Index Trigram (GIN) untuk pencarian .ilike('%kata%') pada Mahasiswa & datadosen
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS idx_mahasiswa_nama_trgm ON public."Mahasiswa" USING gin ("Nama" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_mahasiswa_nim_trgm ON public."Mahasiswa" USING gin ("NIM" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_datadosen_nama_trgm ON public."datadosen" USING gin (nama_dosen gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_datadosen_nuptk_trgm ON public."datadosen" USING gin (nuptk gin_trgm_ops);
