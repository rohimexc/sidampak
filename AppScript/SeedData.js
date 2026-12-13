/**
 * ===================================================================
 * SIDAMPAK - SeedData.gs
 * ===================================================================
 * OPSIONAL. Jalankan runSeedMasterData() SATU KALI setelah runProvisioning()
 * kalau ingin sheet Fakultas, Prodi, dan TahunAjaran langsung terisi
 * data referensi UNTAD (sumber: FAKULTAS_LIST & PRODI_LIST pada App.jsx
 * versi lama), bukan dimulai dari kosong.
 *
 * Aman dijalankan berulang: data yang namanya sudah ada tidak diduplikasi.
 * ===================================================================
 */

const FAKULTAS_SEED_ = [
  'Fakultas Keguruan dan Ilmu Pendidikan',
  'Fakultas Ilmu Sosial dan Ilmu Politik',
  'Fakultas Ekonomi dan Bisnis',
  'Fakultas Hukum',
  'Fakultas Pertanian',
  'Fakultas Teknik',
  'Fakultas Matematika dan Ilmu Pengetahuan Alam',
  'Fakultas Kehutanan',
  'Fakultas Peternakan dan Perikanan',
  'Fakultas Kesehatan Masyarakat',
  'Fakultas Kedokteran'
];

// Pemetaan Prodi -> Fakultas (mengikuti pengelompokan resmi prodi UNTAD).
// Silakan koreksi pemetaan ini langsung di Sheet "Prodi" kalau ada yang kurang tepat.
const PRODI_SEED_ = [
  ['Pendidikan Bahasa Indonesia', 'Fakultas Keguruan dan Ilmu Pendidikan'],
  ['Pendidikan Bahasa Inggris', 'Fakultas Keguruan dan Ilmu Pendidikan'],
  ['Bimbingan dan Konseling', 'Fakultas Keguruan dan Ilmu Pendidikan'],
  ['Pendidikan Guru Sekolah Dasar', 'Fakultas Keguruan dan Ilmu Pendidikan'],
  ['Pendidikan Anak Usia Dini', 'Fakultas Keguruan dan Ilmu Pendidikan'],
  ['Pendidikan Jasmani, Kesehatan dan Rekreasi', 'Fakultas Keguruan dan Ilmu Pendidikan'],
  ['Pendidikan Pancasila dan Kewarganegaraan', 'Fakultas Keguruan dan Ilmu Pendidikan'],
  ['Pendidikan Sejarah', 'Fakultas Keguruan dan Ilmu Pendidikan'],
  ['Pendidikan Geografi', 'Fakultas Keguruan dan Ilmu Pendidikan'],
  ['Pendidikan Fisika', 'Fakultas Keguruan dan Ilmu Pendidikan'],
  ['Pendidikan Kimia', 'Fakultas Keguruan dan Ilmu Pendidikan'],
  ['Pendidikan Matematika', 'Fakultas Keguruan dan Ilmu Pendidikan'],
  ['Pendidikan Biologi', 'Fakultas Keguruan dan Ilmu Pendidikan'],
  ['Pendidikan IPS', 'Fakultas Keguruan dan Ilmu Pendidikan'],
  ['Ilmu Administrasi Publik', 'Fakultas Ilmu Sosial dan Ilmu Politik'],
  ['Ilmu Pemerintahan', 'Fakultas Ilmu Sosial dan Ilmu Politik'],
  ['Sosiologi', 'Fakultas Ilmu Sosial dan Ilmu Politik'],
  ['Antropologi', 'Fakultas Ilmu Sosial dan Ilmu Politik'],
  ['Ilmu Komunikasi', 'Fakultas Ilmu Sosial dan Ilmu Politik'],
  ['Ilmu Ekonomi Pembangunan', 'Fakultas Ekonomi dan Bisnis'],
  ['Manajemen', 'Fakultas Ekonomi dan Bisnis'],
  ['Akuntansi Sektor Publik', 'Fakultas Ekonomi dan Bisnis'],
  ['Akuntansi', 'Fakultas Ekonomi dan Bisnis'],
  ['Ilmu Hukum', 'Fakultas Hukum'],
  ['Agroteknologi', 'Fakultas Pertanian'],
  ['Agribisnis', 'Fakultas Pertanian'],
  ['Teknik Sipil', 'Fakultas Teknik'],
  ['Arsitektur', 'Fakultas Teknik'],
  ['Teknik Mesin', 'Fakultas Teknik'],
  ['Teknik Rekayasa Kelistrikan', 'Fakultas Teknik'],
  ['Teknik Elektro', 'Fakultas Teknik'],
  ['Teknik Informatika', 'Fakultas Teknik'],
  ['Teknik Geologi', 'Fakultas Teknik'],
  ['Perencanaan Wilayah dan Kota', 'Fakultas Teknik'],
  ['Sistem Informasi', 'Fakultas Teknik'],
  ['Fisika', 'Fakultas Matematika dan Ilmu Pengetahuan Alam'],
  ['Matematika', 'Fakultas Matematika dan Ilmu Pengetahuan Alam'],
  ['Statistika', 'Fakultas Matematika dan Ilmu Pengetahuan Alam'],
  ['Kimia', 'Fakultas Matematika dan Ilmu Pengetahuan Alam'],
  ['Biologi', 'Fakultas Matematika dan Ilmu Pengetahuan Alam'],
  ['Farmasi', 'Fakultas Matematika dan Ilmu Pengetahuan Alam'],
  ['Teknik Geofisika', 'Fakultas Matematika dan Ilmu Pengetahuan Alam'],
  ['Kehutanan', 'Fakultas Kehutanan'],
  ['Konservasi Hutan', 'Fakultas Kehutanan'],
  ['Pendidikan Dokter', 'Fakultas Kedokteran'],
  ['Peternakan', 'Fakultas Peternakan dan Perikanan'],
  ['Akuakultur', 'Fakultas Peternakan dan Perikanan'],
  ['Sumber Daya Akuatik', 'Fakultas Peternakan dan Perikanan'],
  ['Kesehatan Masyarakat', 'Fakultas Kesehatan Masyarakat'],
  ['Gizi', 'Fakultas Kesehatan Masyarakat']
];

function runSeedMasterData() {
  seedFakultas_();
  seedProdi_();
  seedTahunAjaranAktif_();
  Logger.log('Seed master data selesai.');
}

function seedFakultas_() {
  const existingNames = sheetToObjects_('Fakultas').map(function (r) { return r.NamaFakultas; });
  const now = nowIso_();
  FAKULTAS_SEED_.forEach(function (nama) {
    if (existingNames.indexOf(nama) !== -1) return;
    appendObjectRow_('Fakultas', { ID: generateId_('FAK'), NamaFakultas: nama, DibuatPada: now });
  });
}

function seedProdi_() {
  const existingNames = sheetToObjects_('Prodi').map(function (r) { return r.NamaProdi; });
  const now = nowIso_();
  PRODI_SEED_.forEach(function (pair) {
    const nama = pair[0], fakultas = pair[1];
    if (existingNames.indexOf(nama) !== -1) return;
    appendObjectRow_('Prodi', { ID: generateId_('PRD'), NamaProdi: nama, NamaFakultas: fakultas, DibuatPada: now });
  });
}

/**
 * Membuat satu Tahun Ajaran aktif default kalau belum ada sama sekali,
 * supaya saveProfile pertama kali punya TahunAjaranID untuk dirujuk.
 * Sesuaikan tanggal/nama sebelum dipakai produksi.
 */
function seedTahunAjaranAktif_() {
  const existing = sheetToObjects_('TahunAjaran');
  if (existing.length > 0) return;

  appendObjectRow_('TahunAjaran', {
    ID: generateId_('TA'),
    NamaTahunAjaran: '2026/2027 Ganjil',
    TanggalMulai: '2026-08-01',
    TanggalSelesai: '2027-01-31',
    StatusAktif: 'Aktif',
    DibuatPada: nowIso_()
  });
}