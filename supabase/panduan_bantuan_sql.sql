-- =====================================================================
-- Tabel Pusat Bantuan & Panduan Dinamis (PanduanBantuan)
-- Jalankan SQL ini di Supabase Dashboard -> SQL Editor.
--
-- Tujuan:
-- 1. SuperAdmin dapat mengedit isi Tab "Status Logbook & Laporan" dan
--    "Panduan Pelaporan & Nilai" secara dinamis tanpa ubah kode.
-- 2. Mahasiswa & Reviewer membaca langsung via Supabase (cache SWR 15 menit).
-- =====================================================================

CREATE TABLE IF NOT EXISTS public."PanduanBantuan" (
  "ID" text PRIMARY KEY,
  "Konten" jsonb NOT NULL DEFAULT '{}'::jsonb,
  "DiperbaruiPada" timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public."PanduanBantuan" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public read panduan" ON public."PanduanBantuan";
CREATE POLICY "Allow public read panduan"
  ON public."PanduanBantuan"
  FOR SELECT
  TO anon, authenticated
  USING (true);

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT SELECT ON TABLE public."PanduanBantuan" TO anon, authenticated;
GRANT ALL ON TABLE public."PanduanBantuan" TO service_role;

-- Seed data awal panduan saat ini agar langsung tersimpan di database
-- dan bisa diedit langsung lewat Supabase Table Editor maupun menu SuperAdmin.
INSERT INTO public."PanduanBantuan" ("ID", "Konten")
VALUES (
  'default',
  $json$
{
  "statusItems": [
    {
      "no": 1,
      "badges": ["Draf"],
      "desc": "Logbook atau Laporan masih dalam tahap pengerjaan.",
      "points": [
        "Hanya dapat dilihat oleh Mahasiswa.",
        "Belum dapat dilihat oleh Mentor maupun DPL."
      ]
    },
    {
      "no": 2,
      "badges": ["Menunggu Persetujuan Mentor"],
      "desc": "Logbook atau Laporan telah dikirim dan sedang menunggu persetujuan dari Mentor.",
      "points": [
        "Akan muncul di sisi Mentor pada tab Antrean Review.",
        "Mentor juga dapat melihat Logbook atau Laporan mahasiswa tertentu melalui tab Mahasiswa, kemudian memilih mahasiswa bimbingannya."
      ]
    },
    {
      "no": 3,
      "badges": ["Menunggu Persetujuan DPL"],
      "desc": "Logbook atau Laporan telah melalui tahap persetujuan Mentor dan sedang menunggu persetujuan dari DPL.",
      "points": [
        "Akan muncul di sisi DPL pada tab Antrean Review.",
        "DPL juga dapat melihat Logbook atau Laporan mahasiswa tertentu melalui tab Mahasiswa, kemudian memilih mahasiswa bimbingannya."
      ]
    },
    {
      "no": 4,
      "badges": ["Disetujui"],
      "desc": "Logbook atau Laporan telah selesai melalui seluruh proses persetujuan.",
      "points": [
        "Sudah disetujui oleh Mentor dan DPL.",
        "Tidak ada tindakan lebih lanjut yang perlu dilakukan."
      ]
    },
    {
      "no": 5,
      "badges": ["Revisi Mentor", "Revisi DPL"],
      "desc": "Logbook atau Laporan perlu diperbaiki berdasarkan masukan dari Mentor atau DPL.",
      "points": [
        "Data yang berstatus Revisi akan hilang dari Antrean Review.",
        "Logbook atau Laporan akan kembali ke sisi Mahasiswa untuk diperbaiki dan dikirim ulang."
      ]
    }
  ],
  "catatanStatus": [
    {
      "title": "1. Jika Mahasiswa Tidak Mengisi Data Mentor",
      "body": "Jika Mahasiswa mengosongkan data Mentor pada profil, maka Logbook dan Laporan tidak akan melalui tahap verifikasi Mentor. Alurnya langsung menuju tahap verifikasi DPL."
    },
    {
      "title": "2. Pengisian Logbook Harian",
      "body": "Mahasiswa dapat memilih salah satu cara berikut:",
      "bullets": [
        "Opsi 1: Membuat 1 Logbook yang berisi beberapa kegiatan dalam satu hari.",
        "Opsi 2: Membuat beberapa Logbook, dengan setiap Logbook berisi 1 kegiatan."
      ],
      "tip": "💡 Saran: Gunakan Opsi 1 untuk menghemat penggunaan penyimpanan sistem dan mempermudah rekapitulasi."
    },
    {
      "title": "3. Pengiriman Reminder / Simpan Tautan",
      "body": "Mahasiswa dapat menggunakan tombol Reminder di Dashboard (maksimal 1 kali per 3 × 24 jam per pembimbing), sedangkan Reviewer selalu menggunakan tautan (Magic Link) yang sama untuk meninjau antrean."
    }
  ],
  "panduanHeader": "PANDUAN PELAPORAN HASIL PELAKSANAAN DAN PENGINPUTAN NILAI PROGRAM KAMPUS BERDAMPAK/MBKM",
  "panduanBagian1Judul": "1. Pelaporan Hasil Pelaksanaan Program oleh Mahasiswa",
  "panduanBagian1Intro": "Mahasiswa wajib melaporkan hasil pelaksanaan Program Kampus Berdampak/MBKM kepada Program Studi, baik secara daring (online) maupun luring (tatap muka). Pada fakultas yang memiliki Pengelola PMM Fakultas, pelaporan dan pengumpulan dokumen dapat dikoordinasikan melalui pengelola tersebut untuk selanjutnya disampaikan kepada Program Studi. Sementara itu, pada fakultas yang tidak memiliki Pengelola PMM Fakultas, pelaporan dan pengumpulan dokumen dilakukan langsung kepada Program Studi. Adapun dokumen administrasi yang perlu disiapkan mahasiswa meliputi:",
  "panduanBagian1Poin": [
    "Kartu Rencana Studi (KRS) MBKM yang diunduh dari sistem SIGA-8 dalam format PDF atau cetak.",
    "Logbook dan Laporan Akhir yang telah berstatus Disetujui dan diunduh dari sistem SIDAMPAK dalam format PDF atau cetak.",
    "Persyaratan tambahan lainnya (jika ada) yang ditetapkan oleh masing-masing Program Studi atau Fakultas."
  ],
  "panduanPenilaianJudul": "2. Penyerahan Hasil Penilaian kepada Program Studi",
  "panduanPenilaianIntro": "Penyerahan hasil penilaian mahasiswa dilakukan melalui mekanisme berikut:",
  "panduanPenilaianPoin": [
    "Pada fakultas yang memiliki Pengelola PMM Fakultas, hasil penilaian mahasiswa yang telah dihimpun oleh pengelola disampaikan kepada Program Studi untuk selanjutnya diteruskan kepada Dosen Penanggung Jawab (DPJ) Mata Kuliah MBKM.",
    "Pada fakultas yang tidak memiliki Pengelola PMM Fakultas, penghimpunan hasil penilaian dan koordinasi penyerahan nilai dilakukan langsung oleh Program Studi.",
    "Program Studi memastikan hasil penilaian diteruskan kepada DPJ Mata Kuliah MBKM yang telah ditetapkan melalui pemetaan oleh Operator Program Studi pada sistem SIGA-8."
  ],
  "panduanBagian2Judul": "3. Penginputan Nilai oleh Dosen Penanggung Jawab Mata Kuliah (DPJ MK) MBKM",
  "panduanBagian2Intro": "Penginputan nilai MBKM ke dalam sistem SIGA-8 dilakukan oleh Dosen Penanggung Jawab (DPJ) Mata Kuliah MBKM. DPJ umumnya merupakan Koordinator Program Studi (Koprodi) atau dosen lain yang ditetapkan oleh Program Studi melalui pemetaan yang dilakukan oleh Operator Program Studi pada sistem SIGA-8.",
  "panduanBagian2Langkah": [
    "Login ke sistem SIGA-8 menggunakan akun dosen yang telah ditetapkan sebagai DPJ Mata Kuliah MBKM.",
    "Pilih menu Jadwal Ajar.",
    "Masukkan periode akademik 20261, kemudian klik tombol Pick.",
    "Pilih mata kuliah dengan label MBKM.",
    "Cari dan pilih mahasiswa yang akan diberikan nilai.",
    "Masukkan nilai mahasiswa, kemudian klik Simpan."
  ],
  "panduanCatatanJudul": "4. Catatan dan Ketentuan",
  "panduanCatatanPoin": [
    "Waktu penginputan nilai melalui SIGA-8 mengikuti jadwal dan ketentuan dalam Kalender Akademik Universitas Tadulako yang berlaku.",
    "Alur dan mekanisme rekognisi kegiatan MBKM mengikuti kebijakan dan ketentuan masing-masing Program Studi. Oleh karena itu, mahasiswa diharapkan melakukan konfirmasi terlebih dahulu kepada Koordinator Program Studi terkait persyaratan, mekanisme, dan ketentuan rekognisi yang berlaku sebelum proses rekognisi dilaksanakan.",
    "Mahasiswa yang masa penugasan atau pelaksanaan Program Kampus Berdampak/MBKM-nya melewati batas waktu Kalender Akademik tetap perlu memperoleh penginputan nilai melalui SIGA-8. Proses penginputan dilakukan dengan mengikuti jadwal dan ketentuan penginputan nilai yang berlaku serta berkoordinasi dengan pihak terkait apabila diperlukan.",
    "Apabila Program Studi memerlukan akses akun SIDAMPAK untuk melihat dan memeriksa Logbook serta Laporan Akhir mahasiswa, Program Studi dapat menghubungi Admin MBKM melalui WhatsApp di nomor 085111355918 untuk memperoleh informasi dan bantuan terkait akses akun."
  ]
}
$json$::jsonb
)
ON CONFLICT ("ID") DO UPDATE
  SET "Konten" = EXCLUDED."Konten",
      "DiperbaruiPada" = now();
