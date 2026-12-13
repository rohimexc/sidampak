-- =====================================================================
-- RPC Agregasi Ringkasan Admin Universitas (get_super_admin_ringkasan)
-- Jalankan SQL ini di Supabase Dashboard -> SQL Editor (project baru).
--
-- Tujuan: Menghitung seluruh angka statistik Tab Ringkasan langsung di
-- PostgreSQL (COUNT, SUM, GROUP BY) agar Google Apps Script / Edge Function
-- tidak perlu menarik ribuan baris mentah dari 9 tabel sekaligus.
-- =====================================================================

CREATE OR REPLACE FUNCTION public.get_super_admin_ringkasan()
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
SET statement_timeout = '30s'
AS $$
WITH
mp_latest AS (
  SELECT DISTINCT ON ("NIM")
    "NIM",
    "ProgramID",
    "TanggalMulaiTugas",
    "TanggalSelesaiTugas"
  FROM "MahasiswaProgram"
  ORDER BY "NIM", "ID" DESC
),
laporan_latest AS (
  SELECT DISTINCT ON ("NIM")
    "NIM",
    "Status"
  FROM "Laporan"
  ORDER BY "NIM", "ID" DESC
),
pembimbing_latest AS (
  SELECT DISTINCT ON ("NIM")
    "NIM",
    "DosenNUPTK"
  FROM "Pembimbing"
  ORDER BY "NIM", "ID" DESC
),
mk_active AS (
  SELECT
    mk."ID"::text AS mk_id,
    mk."NIM",
    mk."KodeMK",
    COALESCE(NULLIF(regexp_replace(mk."SKS"::text, '[^0-9]', '', 'g'), ''), '0')::int AS sks
  FROM "MkRekognisi" mk
  LEFT JOIN mp_latest mp ON mp."NIM" = mk."NIM"
  WHERE mp."ProgramID" IS NULL OR mk."ProgramID" = mp."ProgramID"
),
mk_target AS (
  SELECT
    "NIM",
    SUM(sks * 45) AS target_hours
  FROM mk_active
  GROUP BY "NIM"
),
logbook_pemetaan_agg AS (
  SELECT
    lb."NIM",
    elem->>'kodeMk' AS kode_mk,
    elem->>'mkId' AS mk_id,
    SUM(
      CASE
        WHEN NULLIF(trim(elem->>'jam'), '') ~ '^[0-9]+(\.[0-9]+)?$'
        THEN (trim(elem->>'jam'))::numeric
        ELSE 0
      END
    ) AS jam
  FROM "Logbook" lb
  CROSS JOIN LATERAL jsonb_array_elements(
    CASE
      WHEN lb."PemetaanMatkul" IS NOT NULL
       AND trim(lb."PemetaanMatkul"::text) LIKE '[%'
      THEN lb."PemetaanMatkul"::text::jsonb
      ELSE '[]'::jsonb
    END
  ) AS elem
  WHERE COALESCE(lb."Status", '') <> 'Draf'
  GROUP BY lb."NIM", elem->>'kodeMk', elem->>'mkId'
),
mk_current AS (
  SELECT
    mk."NIM",
    SUM(lp.jam) AS current_hours
  FROM mk_active mk
  JOIN logbook_pemetaan_agg lp
    ON lp."NIM" = mk."NIM"
   AND (
     (lp.kode_mk IS NOT NULL AND lp.kode_mk = mk."KodeMK")
     OR (lp.kode_mk IS NULL AND lp.mk_id IS NOT NULL AND lp.mk_id = mk.mk_id)
   )
  GROUP BY mk."NIM"
),
logbook_pending_total AS (
  SELECT COUNT(*)::int AS cnt
  FROM "Logbook"
  WHERE "Status" IN ('Menunggu Persetujuan Mentor', 'Menunggu Persetujuan DPL')
),
mhs_enriched AS (
  SELECT
    m."NIM" AS nim,
    COALESCE(NULLIF(trim(m."Fakultas"), ''), 'Tanpa Fakultas') AS fakultas,
    COALESCE(NULLIF(trim(p."JenisProgram"), ''), 'Belum Ditentukan') AS jenis_program,
    COALESCE(NULLIF(trim(pb."DosenNUPTK"), ''), '') AS dpl_nuptk,
    COALESCE(NULLIF(trim(d."Nama"), ''), 'Tanpa Nama') AS dpl_nama,
    COALESCE(lap."Status", 'Belum Disubmit') AS status_laporan,
    COALESCE(mt.target_hours, 0) AS target_hours,
    CASE
      WHEN COALESCE(mt.target_hours, 0) > 0
      THEN LEAST(100, ROUND((COALESCE(mc.current_hours, 0) / mt.target_hours) * 100))::int
      ELSE 0
    END AS progress_pct,
    CASE
      WHEN NULLIF(trim(mp."TanggalMulaiTugas"::text), '') ~ '^\d{4}-\d{2}-\d{2}'
       AND NULLIF(trim(mp."TanggalSelesaiTugas"::text), '') ~ '^\d{4}-\d{2}-\d{2}'
       AND (left(trim(mp."TanggalSelesaiTugas"::text), 10)::date - left(trim(mp."TanggalMulaiTugas"::text), 10)::date) > 0
      THEN LEAST(
        100,
        GREATEST(
          0,
          ROUND(
            (
              LEAST(
                (left(trim(mp."TanggalSelesaiTugas"::text), 10)::date - left(trim(mp."TanggalMulaiTugas"::text), 10)::date),
                GREATEST(0, ((NOW() AT TIME ZONE 'Asia/Makassar')::date - left(trim(mp."TanggalMulaiTugas"::text), 10)::date))
              )::numeric
              / (left(trim(mp."TanggalSelesaiTugas"::text), 10)::date - left(trim(mp."TanggalMulaiTugas"::text), 10)::date)
            ) * 100
          )
        )
      )::int
      ELSE NULL
    END AS time_pct
  FROM "Mahasiswa" m
  LEFT JOIN mp_latest mp ON mp."NIM" = m."NIM"
  LEFT JOIN "Program" p ON p."ID" = mp."ProgramID"
  LEFT JOIN laporan_latest lap ON lap."NIM" = m."NIM"
  LEFT JOIN pembimbing_latest pb ON pb."NIM" = m."NIM"
  LEFT JOIN "Dosen" d ON d."NUPTK" = pb."DosenNUPTK"
  LEFT JOIN mk_target mt ON mt."NIM" = m."NIM"
  LEFT JOIN mk_current mc ON mc."NIM" = m."NIM"
),
mhs_final AS (
  SELECT
    *,
    (time_pct IS NOT NULL AND progress_pct < time_pct) AS is_at_risk
  FROM mhs_enriched
)
SELECT jsonb_build_object(
  'summary', jsonb_build_object(
    'total', (SELECT COUNT(*)::int FROM mhs_final),
    'laporanDisetujui', (SELECT COUNT(*) FILTER (WHERE status_laporan = 'Disetujui')::int FROM mhs_final),
    'logbookPending', (SELECT cnt FROM logbook_pending_total),
    'perluPerhatian', (SELECT COUNT(*) FILTER (WHERE is_at_risk)::int FROM mhs_final),
    'dplTerlibat', (SELECT COUNT(DISTINCT dpl_nuptk) FILTER (WHERE dpl_nuptk <> '')::int FROM mhs_final)
  ),
  'fakultasOptions', COALESCE(
    (SELECT jsonb_agg(DISTINCT fakultas ORDER BY fakultas) FROM mhs_final WHERE fakultas <> 'Tanpa Fakultas'),
    '[]'::jsonb
  ),
  'rekapFakultas', COALESCE(
    (
      SELECT jsonb_agg(row_to_json(t)::jsonb ORDER BY t.jumlah DESC)
      FROM (
        SELECT
          fakultas,
          COUNT(*)::int AS jumlah,
          COUNT(*) FILTER (WHERE status_laporan = 'Disetujui')::int AS "laporanDisetujui",
          COUNT(*) FILTER (WHERE is_at_risk)::int AS "perluPerhatian",
          ROUND(AVG(progress_pct))::int AS "avgProgress"
        FROM mhs_final
        GROUP BY fakultas
      ) t
    ),
    '[]'::jsonb
  ),
  'rekapJenisProgram', COALESCE(
    (
      SELECT jsonb_agg(row_to_json(t)::jsonb ORDER BY t.jumlah DESC)
      FROM (
        SELECT
          jenis_program AS "jenisProgram",
          COUNT(*)::int AS jumlah,
          COUNT(*) FILTER (WHERE status_laporan = 'Disetujui')::int AS "laporanDisetujui",
          COUNT(*) FILTER (WHERE is_at_risk)::int AS "perluPerhatian",
          ROUND(AVG(progress_pct))::int AS "avgProgress"
        FROM mhs_final
        GROUP BY jenis_program
      ) t
    ),
    '[]'::jsonb
  ),
  'rekapDplByFakultas', COALESCE(
    (
      SELECT jsonb_agg(row_to_json(t)::jsonb)
      FROM (
        SELECT
          fakultas,
          CASE WHEN dpl_nuptk <> '' THEN dpl_nuptk ELSE 'Belum Ditentukan' END AS nuptk,
          CASE WHEN dpl_nuptk <> '' THEN dpl_nama ELSE 'Belum Ditentukan' END AS nama,
          COUNT(*)::int AS jumlah,
          COUNT(*) FILTER (WHERE status_laporan = 'Disetujui')::int AS "laporanDisetujui",
          COUNT(*) FILTER (WHERE is_at_risk)::int AS "perluPerhatian",
          SUM(progress_pct)::int AS "totalProgress"
        FROM mhs_final
        GROUP BY
          fakultas,
          CASE WHEN dpl_nuptk <> '' THEN dpl_nuptk ELSE 'Belum Ditentukan' END,
          CASE WHEN dpl_nuptk <> '' THEN dpl_nama ELSE 'Belum Ditentukan' END
      ) t
    ),
    '[]'::jsonb
  )
);
$$;

REVOKE ALL ON FUNCTION public.get_super_admin_ringkasan() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_super_admin_ringkasan() TO service_role;
