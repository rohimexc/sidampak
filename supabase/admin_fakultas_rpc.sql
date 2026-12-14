-- =====================================================================
-- RPC Ringkasan Admin Fakultas / Prodi (get_admin_fakultas_summary)
-- Jalankan SQL ini di Supabase Dashboard -> SQL Editor.
--
-- Tujuan: Menghitung seluruh data ringkasan mahasiswa untuk 1 Fakultas
-- atau 1 Prodi dalam SATU query SQL (JOIN + GROUP BY + jsonb_agg)
-- langsung di PostgreSQL, sehingga Edge Function `sidampak-admin` tidak
-- perlu menjalankan 50+ query PostgREST maupun menarik ribuan baris
-- Logbook mentah keluar dari database.
-- =====================================================================

CREATE OR REPLACE FUNCTION public.get_admin_fakultas_summary(
  p_role text,
  p_scope text,
  p_tahun_ajaran_id text DEFAULT ''
)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
SET statement_timeout = '30s'
AS $$
WITH
scoped_mhs AS (
  SELECT
    "NIM",
    "Nama",
    "WhatsApp",
    "Email",
    "Prodi",
    "Fakultas",
    "TahunAjaranID"
  FROM "Mahasiswa"
  WHERE (
    (p_role = 'koprodi' AND "Prodi" = p_scope)
    OR (p_role <> 'koprodi' AND "Fakultas" = p_scope)
  )
  AND (COALESCE(p_tahun_ajaran_id, '') = '' OR "TahunAjaranID" = p_tahun_ajaran_id)
),
mp_latest AS (
  SELECT DISTINCT ON (mp."NIM")
    mp."NIM",
    mp."ProgramID",
    mp."Mitra",
    mp."Lokasi",
    mp."TanggalMulaiTugas",
    mp."TanggalSelesaiTugas"
  FROM "MahasiswaProgram" mp
  JOIN scoped_mhs m ON m."NIM" = mp."NIM"
  ORDER BY mp."NIM", mp."ID" DESC
),
pembimbing_latest AS (
  SELECT DISTINCT ON (pb."NIM")
    pb."NIM",
    pb."MentorEmail",
    pb."DosenNUPTK"
  FROM "Pembimbing" pb
  JOIN scoped_mhs m ON m."NIM" = pb."NIM"
  ORDER BY pb."NIM", pb."ID" DESC
),
laporan_latest AS (
  SELECT DISTINCT ON (lap."NIM")
    lap."NIM",
    lap."Status",
    lap."FileLink"
  FROM "Laporan" lap
  JOIN scoped_mhs m ON m."NIM" = lap."NIM"
  ORDER BY lap."NIM", lap."ID" DESC
),
dokumen_latest AS (
  SELECT DISTINCT ON (doc."NIM")
    doc."NIM",
    COALESCE(doc."LinkSuratTugas", '') AS surat_tugas,
    COALESCE(doc."LinkSkDpl", '') AS sk_dpl,
    COALESCE(doc."LinkKerjasama", '') AS kerjasama,
    COALESCE(doc."LinkRps", '') AS rps,
    COALESCE(doc."LinkKrs", '') AS krs
  FROM "DokumenPendukung" doc
  JOIN scoped_mhs m ON m."NIM" = doc."NIM"
  ORDER BY doc."NIM", doc."ID" DESC
),
scoped_logbook AS (
  SELECT
    lb."ID",
    lb."NIM",
    lb."Tanggal",
    COALESCE(lb."Status", '') AS status,
    lb."PemetaanMatkul"
  FROM "Logbook" lb
  JOIN scoped_mhs m ON m."NIM" = lb."NIM"
),
logbook_stats AS (
  SELECT
    "NIM",
    COUNT(*)::int AS total,
    COUNT(*) FILTER (WHERE status = 'Disetujui')::int AS disetujui,
    COUNT(*) FILTER (WHERE status LIKE 'Menunggu%')::int AS pending,
    COUNT(*) FILTER (WHERE status LIKE 'Revisi%')::int AS revisi,
    COUNT(*) FILTER (WHERE status = 'Draf')::int AS draft,
    MAX("Tanggal") AS last_date
  FROM scoped_logbook
  GROUP BY "NIM"
),
logbook_elems AS (
  SELECT
    lb."ID" AS lb_id,
    lb."NIM",
    NULLIF(trim(elem->>'kodeMk'), '') AS kode_mk,
    NULLIF(trim(elem->>'mkId'), '') AS mk_id,
    CASE
      WHEN NULLIF(trim(elem->>'jam'), '') ~ '^[0-9]+(\.[0-9]+)?$'
      THEN (trim(elem->>'jam'))::numeric
      ELSE 0::numeric
    END AS jam
  FROM scoped_logbook lb
  CROSS JOIN LATERAL jsonb_array_elements(
    CASE
      WHEN lb."PemetaanMatkul" IS NOT NULL
       AND trim(lb."PemetaanMatkul"::text) LIKE '[%'
      THEN lb."PemetaanMatkul"::text::jsonb
      ELSE '[]'::jsonb
    END
  ) AS elem
  WHERE lb.status <> 'Draf'
),
hours_by_kode AS (
  SELECT
    "NIM",
    kode_mk,
    SUM(jam) AS total_jam
  FROM (
    SELECT DISTINCT ON (lb_id, kode_mk)
      "NIM",
      kode_mk,
      jam
    FROM logbook_elems
    WHERE kode_mk IS NOT NULL
    ORDER BY lb_id, kode_mk
  ) dedup
  GROUP BY "NIM", kode_mk
),
hours_by_mkid AS (
  SELECT
    mk_id,
    SUM(jam) AS total_jam
  FROM logbook_elems
  WHERE mk_id IS NOT NULL
  GROUP BY mk_id
),
mk_active AS (
  SELECT
    mk."ID",
    mk."NIM",
    mk."KodeMK",
    mk."NamaMatakuliah",
    mk."SKS",
    COALESCE(NULLIF(regexp_replace(mk."SKS"::text, '[^0-9]', '', 'g'), ''), '0')::int AS sks_int
  FROM "MkRekognisi" mk
  JOIN scoped_mhs m ON m."NIM" = mk."NIM"
  LEFT JOIN mp_latest mp ON mp."NIM" = mk."NIM"
  WHERE mp."ProgramID" IS NULL OR mk."ProgramID" = mp."ProgramID"
),
mk_enriched AS (
  SELECT
    mk."NIM",
    mk."ID",
    mk."KodeMK",
    mk."NamaMatakuliah",
    mk."SKS",
    (mk.sks_int * 45) AS target_hours,
    COALESCE(hk.total_jam, hi.total_jam, 0)::numeric AS current_hours,
    CASE
      WHEN (mk.sks_int * 45) > 0
      THEN LEAST(100, ROUND((COALESCE(hk.total_jam, hi.total_jam, 0)::numeric / (mk.sks_int * 45)) * 100))::int
      ELSE 0
    END AS pct
  FROM mk_active mk
  LEFT JOIN hours_by_kode hk ON hk."NIM" = mk."NIM" AND hk.kode_mk = mk."KodeMK"
  LEFT JOIN hours_by_mkid hi ON hi.mk_id = mk."ID"::text
),
mk_agg AS (
  SELECT
    "NIM",
    COALESCE(SUM(target_hours), 0)::int AS total_target,
    COALESCE(SUM(current_hours), 0)::numeric AS total_current,
    jsonb_agg(
      jsonb_build_object(
        'id', "ID",
        'kode', "KodeMK",
        'nama', "NamaMatakuliah",
        'sks', "SKS",
        'targetHours', target_hours,
        'currentHours', current_hours,
        'percentage', pct
      )
      ORDER BY "ID"
    ) AS mk_list
  FROM mk_enriched
  GROUP BY "NIM"
),
mhs_computed AS (
  SELECT
    m."NIM" AS nim,
    m."Nama" AS nama,
    m."WhatsApp" AS wa,
    m."Email" AS email,
    m."Prodi" AS prodi,
    m."Fakultas" AS fakultas,
    COALESCE(p."JenisProgram", '') AS jenis_program,
    COALESCE(p."NamaProgram", '') AS nama_program,
    COALESCE(mp."Mitra", '') AS mitra,
    COALESCE(mp."Lokasi", '') AS lokasi,
    COALESCE(mp."TanggalMulaiTugas"::text, '') AS tgl_awal,
    COALESCE(mp."TanggalSelesaiTugas"::text, '') AS tgl_akhir,
    COALESCE(mt."Nama", '') AS mentor_nama,
    COALESCE(mt."WhatsApp", '') AS mentor_wa,
    COALESCE(mt."Email", '') AS mentor_email,
    COALESCE(ds."Nama", '') AS dpl_nama,
    COALESCE(ds."NUPTK", '') AS dpl_nuptk,
    COALESCE(ds."WhatsApp", '') AS dpl_wa,
    COALESCE(ds."Email", '') AS dpl_email,
    COALESCE(mka.mk_list, '[]'::jsonb) AS mata_kuliah,
    COALESCE(mka.total_target, 0)::int AS target_hours,
    COALESCE(mka.total_current, 0)::numeric AS current_hours,
    CASE
      WHEN COALESCE(mka.total_target, 0) > 0
      THEN LEAST(100, ROUND((COALESCE(mka.total_current, 0) / mka.total_target) * 100))::int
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
    END AS time_pct,
    CASE
      WHEN NULLIF(trim(mp."TanggalMulaiTugas"::text), '') ~ '^\d{4}-\d{2}-\d{2}'
       AND NULLIF(trim(mp."TanggalSelesaiTugas"::text), '') ~ '^\d{4}-\d{2}-\d{2}'
       AND (left(trim(mp."TanggalSelesaiTugas"::text), 10)::date - left(trim(mp."TanggalMulaiTugas"::text), 10)::date) > 0
      THEN GREATEST(0, (left(trim(mp."TanggalSelesaiTugas"::text), 10)::date - (NOW() AT TIME ZONE 'Asia/Makassar')::date))::int
      ELSE NULL
    END AS days_remaining,
    jsonb_build_object(
      'total', COALESCE(ls.total, 0),
      'disetujui', COALESCE(ls.disetujui, 0),
      'pending', COALESCE(ls.pending, 0),
      'revisi', COALESCE(ls.revisi, 0),
      'draft', COALESCE(ls.draft, 0)
    ) AS logbook_count,
    COALESCE(ls.last_date::text, '') AS last_logbook_date,
    COALESCE(lap."Status", 'Belum Disubmit') AS status_laporan,
    COALESCE(lap."FileLink", '') AS laporan_file_link,
    jsonb_build_object(
      'suratTugas', COALESCE(doc.surat_tugas, ''),
      'skDpl', COALESCE(doc.sk_dpl, ''),
      'kerjasama', COALESCE(doc.kerjasama, ''),
      'rps', COALESCE(doc.rps, ''),
      'krs', COALESCE(doc.krs, '')
    ) AS dokumen,
    (
      (CASE WHEN COALESCE(doc.surat_tugas, '') <> '' THEN 1 ELSE 0 END) +
      (CASE WHEN COALESCE(doc.sk_dpl, '') <> '' THEN 1 ELSE 0 END) +
      (CASE WHEN COALESCE(doc.kerjasama, '') <> '' THEN 1 ELSE 0 END) +
      (CASE WHEN COALESCE(doc.rps, '') <> '' THEN 1 ELSE 0 END) +
      (CASE WHEN COALESCE(doc.krs, '') <> '' THEN 1 ELSE 0 END)
    )::int AS dokumen_lengkap
  FROM scoped_mhs m
  LEFT JOIN mp_latest mp ON mp."NIM" = m."NIM"
  LEFT JOIN "Program" p ON p."ID" = mp."ProgramID"
  LEFT JOIN pembimbing_latest pb ON pb."NIM" = m."NIM"
  LEFT JOIN "Mentor" mt ON mt."Email" = pb."MentorEmail"
  LEFT JOIN "Dosen" ds ON ds."NUPTK" = pb."DosenNUPTK"
  LEFT JOIN laporan_latest lap ON lap."NIM" = m."NIM"
  LEFT JOIN dokumen_latest doc ON doc."NIM" = m."NIM"
  LEFT JOIN logbook_stats ls ON ls."NIM" = m."NIM"
  LEFT JOIN mk_agg mka ON mka."NIM" = m."NIM"
)
SELECT jsonb_build_object(
  'prodiOptions', COALESCE(
    (SELECT jsonb_agg(DISTINCT prodi ORDER BY prodi) FROM mhs_computed WHERE COALESCE(prodi, '') <> ''),
    '[]'::jsonb
  ),
  'mahasiswa', COALESCE(
    (
      SELECT jsonb_agg(
        jsonb_build_object(
          'nim', mc.nim,
          'nama', mc.nama,
          'wa', mc.wa,
          'email', mc.email,
          'prodi', mc.prodi,
          'fakultas', mc.fakultas,
          'jenisProgram', mc.jenis_program,
          'namaProgram', mc.nama_program,
          'mitra', mc.mitra,
          'lokasi', mc.lokasi,
          'tglAwal', mc.tgl_awal,
          'tglAkhir', mc.tgl_akhir,
          'mentorNama', mc.mentor_nama,
          'mentorWa', mc.mentor_wa,
          'mentorEmail', mc.mentor_email,
          'dplNama', mc.dpl_nama,
          'dplNuptk', mc.dpl_nuptk,
          'dplWa', mc.dpl_wa,
          'dplEmail', mc.dpl_email,
          'mataKuliah', mc.mata_kuliah,
          'targetHours', mc.target_hours,
          'currentHours', mc.current_hours,
          'progressPercentage', mc.progress_pct,
          'timePercentage', mc.time_pct,
          'daysRemaining', mc.days_remaining,
          'isAtRisk', (mc.time_pct IS NOT NULL AND mc.progress_pct < mc.time_pct),
          'logbookCount', mc.logbook_count,
          'lastLogbookDate', mc.last_logbook_date,
          'statusLaporan', mc.status_laporan,
          'laporanFileLink', mc.laporan_file_link,
          'dokumen', mc.dokumen,
          'dokumenLengkap', mc.dokumen_lengkap
        )
        ORDER BY mc.nim ASC
      )
      FROM mhs_computed mc
    ),
    '[]'::jsonb
  )
);
$$;

REVOKE ALL ON FUNCTION public.get_admin_fakultas_summary(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_admin_fakultas_summary(text, text, text) TO service_role;
