/**
 * ===================================================================
 * SIDAMPAK - SuperAdmin.gs
 * ===================================================================
 * Portal Admin Universitas -- akses PENUH lintas fakultas/prodi, plus
 * manajemen data master (Fakultas, Prodi, Tahun Ajaran) dan manajemen
 * akses Koprodi/Admin Fakultas (generate & CABUT link).
 *
 * BEDA UTAMA dari Koprodi/Admin Fakultas/Reviewer:
 * - LOGIN sungguhan (email + password), BUKAN magic link tanpa login.
 *   Password diverifikasi lewat SUPABASE AUTH (bukan tabel Mahasiswa).
 * - Setelah password Supabase Auth benar, WAJIB juga terdaftar di
 *   tabel whitelist "AdminUniversitas" -- supaya akun Supabase Auth
 *   mana pun TIDAK otomatis dapat akses Admin Universitas hanya karena
 *   berhasil login (defense in depth: 2 lapis pengecekan).
 * - Token PUNYA masa berlaku (12 jam) DAN dicek ulang ke whitelist di
 *   setiap request (lihat verifySuperAdminToken_) -- akun yang dicabut
 *   dari whitelist langsung kehilangan akses tanpa menunggu token
 *   "expired" sendiri.
 *
 * ===================================================================
 * SETUP WAJIB SEBELUM FITUR INI BISA DIPAKAI:
 * ===================================================================
 * 1. Buat tabel "AdminUniversitas" di Supabase (SQL terpisah).
 *
 * 2. Buat akun login di Supabase Dashboard > Authentication > Users >
 *    Add User (isi email + password). INI SATU-SATUNYA cara membuat
 *    akun Admin Universitas -- sengaja TIDAK ada form "Daftar" di web
 *    untuk level akses setinggi ini.
 *
 * 3. Salin "User UID" akun yang baru dibuat dari Dashboard tsb, lalu
 *    tambahkan baris di tabel "AdminUniversitas":
 *      ID (= User UID persis), Nama, Email
 *
 * 4. setupAdminTokenSecret_() -- SAMA dengan yang sudah dipakai admin
 *    fakultas/koprodi (lihat AdminFakultas.gs), TIDAK perlu secret
 *    terpisah. Kalau sudah pernah dijalankan sebelumnya, lewati.
 *
 * 5. Tambahkan case baru di doGet()/doPost() pada Api.gs (lihat daftar
 *    lengkap di komentar paling bawah file ini).
 *
 * 6. Tambahkan fungsi-fungsi baru di api.js sisi React (lihat catatan
 *    di akhir AdminUniversitasView.jsx).
 * ===================================================================
 */

const SUPER_ADMIN_TOKEN_TTL_MS_ = 12 * 60 * 60 * 1000; // 12 jam -- WAJIB login ulang, beda dari link koprodi/admin fakultas yang memang didesain tanpa expiry waktu (hanya dicabut manual).

// ===================================================================
// LOGIN
// ===================================================================

/**
 * POST { action: 'adminUniversitasLogin', email, password }
 */
function handleAdminUniversitasLogin_(body) {
  const email = body.email ? String(body.email).trim() : '';
  const password = body.password ? String(body.password) : '';
  if (!email || !password) return errorResponse_('Email dan kata sandi wajib diisi.', 'VALIDATION');

  const cfg = getSupabaseConfig_();
  const res = UrlFetchApp.fetch(cfg.url + '/auth/v1/token?grant_type=password', {
    method: 'post',
    headers: { apikey: cfg.key, 'Content-Type': 'application/json' },
    payload: JSON.stringify({ email: email, password: password }),
    muteHttpExceptions: true
  });
  const code = res.getResponseCode();
  let data = null;
  try { data = JSON.parse(res.getContentText()); } catch (e) { data = null; }

  if (code >= 400 || !data || !data.user) {
    const msg = (data && (data.error_description || data.msg)) || 'Email atau kata sandi salah.';
    return errorResponse_(msg, 'INVALID_CREDENTIALS');
  }

  const authUserId = data.user.id;
  const authEmail = data.user.email;

  // Lapis kedua: password Supabase Auth benar TIDAK CUKUP -- wajib juga
  // ada di whitelist "AdminUniversitas". Ini yang mencegah akun Supabase
  // Auth lain (kalau suatu saat ada) otomatis dapat akses level ini.
  const whitelisted = findRowByColumn_('AdminUniversitas', 'ID', authUserId);
  if (!whitelisted) {
    return errorResponse_('Akun ini belum diberi akses Admin Universitas. Hubungi pengelola sistem.', 'FORBIDDEN');
  }

  const namaAdmin = whitelisted.rowData.Nama || authEmail;
  const token = buildAdminToken_({
    role: 'admin_universitas',
    scope: 'Universitas Tadulako',
    nama: namaAdmin,
    id: authUserId,
    exp: Date.now() + SUPER_ADMIN_TOKEN_TTL_MS_
  });

  return successResponse_({ token: token, nama: namaAdmin, email: authEmail }, 'Login berhasil.');
}

/**
 * Verifikasi token Admin Universitas: tanda tangan valid, role cocok,
 * BELUM kedaluwarsa (field exp, khusus role ini), DAN masih terdaftar
 * di whitelist "AdminUniversitas" SAAT INI JUGA (bukan cuma saat token
 * dibuat) -- supaya penghapusan whitelist langsung berlaku.
 */
function verifySuperAdminToken_(token) {
  const info = parseAdminToken_(token);
  if (!info.valid) return info;
  if (info.role !== 'admin_universitas') {
    return { valid: false, reason: 'Token ini bukan token Admin Universitas.' };
  }

  let payload;
  try {
    payload = JSON.parse(base64UrlDecode_(token.split('.')[0]));
  } catch (e) {
    return { valid: false, reason: 'Token rusak.' };
  }
  if (payload.exp && Date.now() > payload.exp) {
    return { valid: false, reason: 'Sesi sudah berakhir, silakan login ulang.' };
  }

  const whitelisted = findRowByColumn_('AdminUniversitas', 'ID', info.id);
  if (!whitelisted) {
    return { valid: false, reason: 'Akses Admin Universitas untuk akun ini sudah dicabut.' };
  }

  return { valid: true, role: 'admin_universitas', nama: whitelisted.rowData.Nama || info.nama, id: info.id };
}

/**
 * Verifier gabungan: coba sebagai token Admin Universitas dulu (scope
 * bebas), baru sebagai token Koprodi/Admin Fakultas (scope terbatas +
 * bisa dicabut). Dipakai handleGetMahasiswaDetailForAdmin_ di
 * AdminFakultas.gs supaya satu endpoint detail mahasiswa bisa diakses
 * ketiga role tanpa cabang kode terpisah di sana.
 */
function verifyAnyAdminToken_(token) {
  const parsed = parseAdminToken_(token);
  if (!parsed.valid) return parsed;
  if (parsed.role === 'admin_universitas') return verifySuperAdminToken_(token);
  return verifyAdminAksesToken_(token);
}

/**
 * GET ?action=getSuperAdminMeta&token=...
 *
 * Versi RINGAN dari getSuperAdminData -- HANYA daftar Tahun Ajaran dan
 * Fakultas, TANPA menyentuh tabel Mahasiswa/Logbook/Laporan/dst sama
 * sekali. Dipakai tempat yang cuma butuh isi dropdown filter (Master
 * Data, Logbook & Laporan) supaya TIDAK menembak endpoint universitas
 * penuh (getSuperAdminData) yang jauh lebih berat -- itu memuat dan
 * meng-agregasi progres SETIAP mahasiswa se-universitas lewat 6 tabel
 * berbeda, dipecah per-80-NIM (lihat sheetToObjectsByNimChunked_ di
 * AdminFakultas.gs). Untuk universitas dengan ribuan mahasiswa, itu bisa
 * berarti ratusan request Supabase dalam SATU pemanggilan -- sangat
 * lambat kalau dipanggil berulang cuma untuk isi dropdown.
 */
function handleGetSuperAdminMeta_(params) {
  const tokenInfo = verifySuperAdminToken_(params.token);
  if (!tokenInfo.valid) return errorResponse_('Sesi tidak valid: ' + tokenInfo.reason, 'INVALID_TOKEN');

  return successResponse_({
    tahunAjaranAktifId: getActiveTahunAjaranId_(),
    tahunAjaranList: sheetToObjects_('TahunAjaran').map(function (r) { return { id: r.ID, label: r.NamaTahunAjaran, aktif: r.StatusAktif === 'Aktif' }; }),
    fakultasOptions: sheetToObjects_('Fakultas').map(function (r) { return r.NamaFakultas; }).sort(function (a, b) { return a.localeCompare(b, 'id'); })
  });
}

/**
 * GET ?action=getSuperAdminRingkasan&token=...
 * Mengambil agregasi Tab Ringkasan langsung dari PostgreSQL RPC
 * (get_super_admin_ringkasan) sehingga tidak menarik ribuan baris
 * mentah dari Supabase.
 */
function handleGetSuperAdminRingkasan_(params) {
  const tokenInfo = verifySuperAdminToken_(params.token);
  if (!tokenInfo.valid) return errorResponse_('Sesi tidak valid: ' + tokenInfo.reason, 'INVALID_TOKEN');

  const data = callSupabaseRpc_('get_super_admin_ringkasan', {});
  return successResponse_(data || {});
}

// ===================================================================
// HANDLER: DATA MAHASISWA LINTAS UNIVERSITAS (tanpa batas scope)
// ===================================================================

/**
 * GET ?action=getSuperAdminData&token=...&tahunAjaranId=...&fakultas=...&prodi=...&search=...&page=...&pageSize=...
 *
 * DUA JALUR, dipilih berdasarkan ADA/TIDAKNYA parameter `page`:
 *
 * 1. TANPA `page` (mode LAMA, TIDAK BERUBAH sama sekali dari sebelum
 *    paginasi ini ada) -- menarik SEMUA mahasiswa yang cocok filter
 *    sekaligus. WAJIB dipertahankan apa adanya karena dipakai tab
 *    Ringkasan (RingkasanTab, lewat loadRingkasan di komponen utama
 *    AdminUniversitasView.jsx) yang BUTUH data SEMUA mahasiswa
 *    sekaligus untuk menghitung total & rekap per fakultas/per DPL --
 *    memaginasi mode itu akan membuat semua angka statistiknya salah
 *    (cuma menghitung satu halaman, bukan se-universitas).
 *
 * 2. DENGAN `page` (mode BARU, dipakai KHUSUS tab Data Mahasiswa) --
 *    paginasi server-side di level Mahasiswa, sama polanya dengan
 *    handleGetSuperAdminLogbookList_/handleGetSuperAdminLaporanList_.
 *    `search` (opsional) memfilter nama/NIM lewat orIlikeFilter_,
 *    dieksekusi DI SERVER supaya pencarian tetap menjangkau seluruh
 *    universitas walau datanya dipaginasi.
 *
 *    fakultasOptions/prodiOptions di mode ini SEKARANG diambil
 *    LANGSUNG dari tabel master Fakultas/Prodi (bukan diturunkan dari
 *    baris mahasiswa yang kebetulan ada di halaman ini) -- supaya
 *    dropdown filter selalu menampilkan SEMUA fakultas/prodi
 *    se-universitas, terlepas dari isi halaman yang sedang dilihat.
 */
function handleGetSuperAdminData_(params) {
  const tokenInfo = verifySuperAdminToken_(params.token);
  if (!tokenInfo.valid) {
    return errorResponse_('Sesi tidak valid: ' + tokenInfo.reason, 'INVALID_TOKEN');
  }

  const mhsFilters = [];
  if (params.tahunAjaranId) mhsFilters.push(eqFilter_('TahunAjaranID', params.tahunAjaranId));
  if (params.fakultas) mhsFilters.push(eqFilter_('Fakultas', params.fakultas));
  if (params.prodi) mhsFilters.push(eqFilter_('Prodi', params.prodi));

  const tahunAjaranList = sheetToObjects_('TahunAjaran').map(function (r) { return { id: r.ID, label: r.NamaTahunAjaran, aktif: r.StatusAktif === 'Aktif' }; });

  // --- MODE 2: PAGINASI (page diisi eksplisit) ---
  if (params.page) {
    if (params.search) mhsFilters.push(orIlikeFilter_(['Nama', 'NIM'], params.search));

    const page = Math.max(1, parseInt(params.page, 10) || 1);
    const pageSize = Math.min(ADMIN_LIST_MAX_PAGE_SIZE_, Math.max(1, parseInt(params.pageSize, 10) || 20));

    const fakultasOptionsFull = sheetToObjects_('Fakultas').map(function (r) { return r.NamaFakultas; })
      .sort(function (a, b) { return a.localeCompare(b, 'id'); });
    const prodiOptionsFull = sheetToObjects_('Prodi').map(function (r) { return { nama: r.NamaProdi, fakultas: r.NamaFakultas }; })
      .sort(function (a, b) { return a.nama.localeCompare(b.nama, 'id'); });

    const mhsPage = sheetToObjectsPaginatedRaw_('Mahasiswa', mhsFilters, 'NIM.asc', page, pageSize);
    const totalPages = Math.max(1, Math.ceil(mhsPage.totalCount / pageSize));
    const summary = mhsPage.rows.length > 0 ? buildMahasiswaSummaryList_(mhsPage.rows) : { mahasiswa: [] };

    return successResponse_({
      admin: { nama: tokenInfo.nama },
      tahunAjaranAktifId: getActiveTahunAjaranId_(),
      tahunAjaranList: tahunAjaranList,
      fakultasOptions: fakultasOptionsFull,
      prodiOptions: prodiOptionsFull,
      mahasiswa: summary.mahasiswa,
      page: page,
      pageSize: pageSize,
      totalMahasiswa: mhsPage.totalCount,
      totalPages: totalPages
    });
  }

  // --- MODE 1: LAMA (tanpa page) -- IDENTIK dengan versi sebelum
  // paginasi ini ditambahkan, dipakai tab Ringkasan. ---
  const mahasiswaRows = mhsFilters.length > 0
    ? sheetToObjectsFiltered_('Mahasiswa', mhsFilters)
    : sheetToObjects_('Mahasiswa');

  const summary = buildMahasiswaSummaryList_(mahasiswaRows);

  const fakultasSet = {};
  mahasiswaRows.forEach(function (m) { if (m.Fakultas) fakultasSet[m.Fakultas] = true; });

  return successResponse_({
    admin: { nama: tokenInfo.nama },
    tahunAjaranAktifId: getActiveTahunAjaranId_(),
    tahunAjaranList: tahunAjaranList,
    fakultasOptions: Object.keys(fakultasSet).sort(function (a, b) { return a.localeCompare(b, 'id'); }),
    prodiOptions: summary.prodiOptions,
    mahasiswa: summary.mahasiswa
  });
}

// ===================================================================
// MANAJEMEN MASTER DATA -- Fakultas
// ===================================================================

function handleSuperAdminAddFakultas_(body) {
  const tokenInfo = verifySuperAdminToken_(body.token);
  if (!tokenInfo.valid) return errorResponse_('Sesi tidak valid: ' + tokenInfo.reason, 'INVALID_TOKEN');

  const nama = body.namaFakultas ? String(body.namaFakultas).trim() : '';
  if (!nama) return errorResponse_('Nama fakultas wajib diisi.', 'VALIDATION');

  const existing = sheetToObjectsFiltered_('Fakultas', [eqFilter_('NamaFakultas', nama)]);
  if (existing.length > 0) return errorResponse_('Fakultas dengan nama ini sudah ada.', 'ALREADY_EXISTS');

  const id = generateId_('FAK');
  appendObjectRow_('Fakultas', { ID: id, NamaFakultas: nama, DibuatPada: nowIso_() });
  return successResponse_(sheetToObjects_('Fakultas'), 'Fakultas berhasil ditambahkan.');
}

function handleSuperAdminUpdateFakultas_(body) {
  const tokenInfo = verifySuperAdminToken_(body.token);
  if (!tokenInfo.valid) return errorResponse_('Sesi tidak valid: ' + tokenInfo.reason, 'INVALID_TOKEN');

  const nama = body.namaFakultas ? String(body.namaFakultas).trim() : '';
  if (!body.id || !nama) return errorResponse_('ID dan nama fakultas wajib diisi.', 'VALIDATION');

  const found = findRowByColumn_('Fakultas', 'ID', body.id);
  if (!found) return errorResponse_('Fakultas tidak ditemukan.', 'NOT_FOUND');

  updateObjectRow_('Fakultas', found.rowNumber, { NamaFakultas: nama, DiperbaruiPada: nowIso_() });
  return successResponse_(sheetToObjects_('Fakultas'), 'Fakultas berhasil diperbarui.');
}

/**
 * PERINGATAN: menghapus Fakultas TIDAK mengubah data mahasiswa yang
 * sudah memakai nama fakultas ini (kolom Mahasiswa.Fakultas tetap teks
 * lama, tidak ter-cascade). Dipertahankan sengaja -- mencegah mahasiswa
 * "kehilangan" fakultasnya secara tidak sengaja hanya karena entri
 * master data dihapus. Cek dulu tidak ada mahasiswa aktif yang memakai
 * fakultas ini sebelum menghapus.
 */
function handleSuperAdminDeleteFakultas_(body) {
  const tokenInfo = verifySuperAdminToken_(body.token);
  if (!tokenInfo.valid) return errorResponse_('Sesi tidak valid: ' + tokenInfo.reason, 'INVALID_TOKEN');
  if (!body.id) return errorResponse_('ID wajib diisi.', 'VALIDATION');

  const found = findRowByColumn_('Fakultas', 'ID', body.id);
  if (!found) return errorResponse_('Fakultas tidak ditemukan.', 'NOT_FOUND');

  const stillUsed = sheetToObjectsFiltered_('Mahasiswa', [eqFilter_('Fakultas', found.rowData.NamaFakultas)]);
  if (stillUsed.length > 0) {
    return errorResponse_('Masih ada ' + stillUsed.length + ' mahasiswa terdaftar di fakultas ini. Pindahkan/perbarui data mereka dulu sebelum menghapus.', 'FORBIDDEN');
  }

  deleteRow_('Fakultas', found.rowNumber);
  return successResponse_(sheetToObjects_('Fakultas'), 'Fakultas berhasil dihapus.');
}

// ===================================================================
// MANAJEMEN MASTER DATA -- Prodi
// ===================================================================

function handleSuperAdminAddProdi_(body) {
  const tokenInfo = verifySuperAdminToken_(body.token);
  if (!tokenInfo.valid) return errorResponse_('Sesi tidak valid: ' + tokenInfo.reason, 'INVALID_TOKEN');

  const nama = body.namaProdi ? String(body.namaProdi).trim() : '';
  const fakultas = body.namaFakultas ? String(body.namaFakultas).trim() : '';
  if (!nama || !fakultas) return errorResponse_('Nama prodi dan fakultas induk wajib diisi.', 'VALIDATION');

  const id = generateId_('PRO');
  appendObjectRow_('Prodi', { ID: id, NamaProdi: nama, NamaFakultas: fakultas, DibuatPada: nowIso_() });
  return successResponse_(sheetToObjects_('Prodi'), 'Program studi berhasil ditambahkan.');
}

function handleSuperAdminUpdateProdi_(body) {
  const tokenInfo = verifySuperAdminToken_(body.token);
  if (!tokenInfo.valid) return errorResponse_('Sesi tidak valid: ' + tokenInfo.reason, 'INVALID_TOKEN');

  const nama = body.namaProdi ? String(body.namaProdi).trim() : '';
  const fakultas = body.namaFakultas ? String(body.namaFakultas).trim() : '';
  if (!body.id || !nama || !fakultas) return errorResponse_('ID, nama prodi, dan fakultas induk wajib diisi.', 'VALIDATION');

  const found = findRowByColumn_('Prodi', 'ID', body.id);
  if (!found) return errorResponse_('Program studi tidak ditemukan.', 'NOT_FOUND');

  updateObjectRow_('Prodi', found.rowNumber, { NamaProdi: nama, NamaFakultas: fakultas, DiperbaruiPada: nowIso_() });
  return successResponse_(sheetToObjects_('Prodi'), 'Program studi berhasil diperbarui.');
}

function handleSuperAdminDeleteProdi_(body) {
  const tokenInfo = verifySuperAdminToken_(body.token);
  if (!tokenInfo.valid) return errorResponse_('Sesi tidak valid: ' + tokenInfo.reason, 'INVALID_TOKEN');
  if (!body.id) return errorResponse_('ID wajib diisi.', 'VALIDATION');

  const found = findRowByColumn_('Prodi', 'ID', body.id);
  if (!found) return errorResponse_('Program studi tidak ditemukan.', 'NOT_FOUND');

  const stillUsed = sheetToObjectsFiltered_('Mahasiswa', [eqFilter_('Prodi', found.rowData.NamaProdi)]);
  if (stillUsed.length > 0) {
    return errorResponse_('Masih ada ' + stillUsed.length + ' mahasiswa terdaftar di prodi ini. Pindahkan/perbarui data mereka dulu sebelum menghapus.', 'FORBIDDEN');
  }

  deleteRow_('Prodi', found.rowNumber);
  return successResponse_(sheetToObjects_('Prodi'), 'Program studi berhasil dihapus.');
}

// ===================================================================
// MANAJEMEN MASTER DATA -- Tahun Ajaran
// ===================================================================

function handleSuperAdminAddTahunAjaran_(body) {
  const tokenInfo = verifySuperAdminToken_(body.token);
  if (!tokenInfo.valid) return errorResponse_('Sesi tidak valid: ' + tokenInfo.reason, 'INVALID_TOKEN');

  const nama = body.namaTahunAjaran ? String(body.namaTahunAjaran).trim() : '';
  if (!nama) return errorResponse_('Nama tahun ajaran wajib diisi.', 'VALIDATION');

  const id = generateId_('TA');
  appendObjectRow_('TahunAjaran', { ID: id, NamaTahunAjaran: nama, StatusAktif: 'Tidak Aktif', DibuatPada: nowIso_() });
  return successResponse_(sheetToObjects_('TahunAjaran'), 'Tahun ajaran berhasil ditambahkan.');
}

/**
 * Set SATU tahun ajaran jadi aktif -- otomatis menonaktifkan semua yang
 * lain, supaya tidak pernah ada 2 tahun ajaran aktif sekaligus (yang
 * akan membuat getActiveTahunAjaranId_ ambigu, lihat catatan di Api.gs).
 */
function handleSuperAdminSetTahunAjaranAktif_(body) {
  const tokenInfo = verifySuperAdminToken_(body.token);
  if (!tokenInfo.valid) return errorResponse_('Sesi tidak valid: ' + tokenInfo.reason, 'INVALID_TOKEN');
  if (!body.id) return errorResponse_('ID wajib diisi.', 'VALIDATION');

  const target = findRowByColumn_('TahunAjaran', 'ID', body.id);
  if (!target) return errorResponse_('Tahun ajaran tidak ditemukan.', 'NOT_FOUND');

  const all = sheetToObjects_('TahunAjaran');
  all.forEach(function (r) {
    if (r.StatusAktif === 'Aktif' && r.ID !== body.id) {
      updateObjectRow_('TahunAjaran', r.ID, { StatusAktif: 'Tidak Aktif' });
    }
  });
  updateObjectRow_('TahunAjaran', body.id, { StatusAktif: 'Aktif' });

  return successResponse_(sheetToObjects_('TahunAjaran'), 'Tahun ajaran aktif berhasil diperbarui.');
}

function handleSuperAdminDeleteTahunAjaran_(body) {
  const tokenInfo = verifySuperAdminToken_(body.token);
  if (!tokenInfo.valid) return errorResponse_('Sesi tidak valid: ' + tokenInfo.reason, 'INVALID_TOKEN');
  if (!body.id) return errorResponse_('ID wajib diisi.', 'VALIDATION');

  const found = findRowByColumn_('TahunAjaran', 'ID', body.id);
  if (!found) return errorResponse_('Tahun ajaran tidak ditemukan.', 'NOT_FOUND');

  const stillUsed = sheetToObjectsFiltered_('Mahasiswa', [eqFilter_('TahunAjaranID', body.id)]);
  if (stillUsed.length > 0) {
    return errorResponse_('Masih ada ' + stillUsed.length + ' mahasiswa terdaftar di tahun ajaran ini. Tidak bisa dihapus.', 'FORBIDDEN');
  }

  deleteRow_('TahunAjaran', found.rowNumber);
  return successResponse_(sheetToObjects_('TahunAjaran'), 'Tahun ajaran berhasil dihapus.');
}

// ===================================================================
// MANAJEMEN AKSES KOPRODI / ADMIN FAKULTAS
// ===================================================================

/**
 * GET ?action=superAdminGetAdminAkses&token=...
 * Daftar SEMUA baris AdminAkses yang masih ada (yang sudah dihapus
 * otomatis tidak muncul lagi -- dan otomatis sudah tidak bisa dipakai
 * juga, lihat verifyAdminAksesToken_ di AdminFakultas.gs).
 */
function handleSuperAdminGetAdminAkses_(params) {
  const tokenInfo = verifySuperAdminToken_(params.token);
  if (!tokenInfo.valid) return errorResponse_('Sesi tidak valid: ' + tokenInfo.reason, 'INVALID_TOKEN');

  const rows = sheetToObjects_('AdminAkses').map(function (r) {
    return { id: r.ID, nama: r.Nama, role: r.Role, scope: r.Scope, wa: r.WhatsApp, dibuatPada: r.DibuatPada };
  });
  return successResponse_(rows);
}

/**
 * POST { action: 'superAdminGenerateAdminAkses', token, nama, role, scope, wa? }
 * Versi callable-dari-web dari generateAdminAccessLink_() -- perbedaan:
 * fungsi asli ditulis untuk dijalankan manual dari editor (memakai
 * Logger.log), sedangkan ini mengembalikan link-nya langsung di response
 * JSON supaya bisa ditampilkan & disalin dari UI Admin Universitas.
 */
function handleSuperAdminGenerateAdminAkses_(body) {
  const tokenInfo = verifySuperAdminToken_(body.token);
  if (!tokenInfo.valid) return errorResponse_('Sesi tidak valid: ' + tokenInfo.reason, 'INVALID_TOKEN');

  const nama = body.nama ? String(body.nama).trim() : '';
  const role = body.role;
  const scope = body.scope ? String(body.scope).trim() : '';
  const wa = body.wa ? String(body.wa).trim() : '';

  if (role !== 'koprodi' && role !== 'admin_fakultas') {
    return errorResponse_('Role harus "koprodi" atau "admin_fakultas".', 'VALIDATION');
  }
  if (!nama || !scope) {
    return errorResponse_('Nama dan scope (prodi/fakultas) wajib diisi.', 'VALIDATION');
  }

  const link = generateAdminAccessLink_(nama, role, scope, wa);
  return successResponse_({ link: link }, 'Akses berhasil dibuat.');
}

/**
 * POST { action: 'superAdminRevokeAdminAkses', token, id }
 * Menghapus baris AdminAkses -- token yang sudah dibagikan untuk baris
 * ini LANGSUNG berhenti berfungsi sejak request berikutnya (lihat
 * verifyAdminAksesToken_ di AdminFakultas.gs).
 */
function handleSuperAdminRevokeAdminAkses_(body) {
  const tokenInfo = verifySuperAdminToken_(body.token);
  if (!tokenInfo.valid) return errorResponse_('Sesi tidak valid: ' + tokenInfo.reason, 'INVALID_TOKEN');
  if (!body.id) return errorResponse_('ID wajib diisi.', 'VALIDATION');

  const found = findRowByColumn_('AdminAkses', 'ID', body.id);
  if (!found) return errorResponse_('Akses tidak ditemukan (mungkin sudah dicabut sebelumnya).', 'NOT_FOUND');

  deleteRow_('AdminAkses', found.rowNumber);
  return successResponse_(null, 'Akses berhasil dicabut. Link yang sudah dibagikan tidak akan berfungsi lagi.');
}

// ===================================================================
// MANAJEMEN DATA -- EDIT Mahasiswa / Mentor / Dosen (Admin Universitas
// SAJA -- Koprodi/Admin Fakultas TETAP read-only seperti sebelumnya).
//
// SENGAJA TIDAK ADA fungsi hapus mahasiswa/mentor/dosen di sini --
// hanya EDIT. Penghapusan identitas mahasiswa berisiko merusak
// integritas data terkait (Logbook, Laporan, MahasiswaProgram, dst
// semua berelasi lewat NIM sebagai nilai, bukan foreign key
// berjenjang dengan cascade yang aman) -- kalau suatu saat memang
// dibutuhkan, itu harus jadi keputusan terpisah dengan pengaman
// tersendiri, bukan ditambahkan diam-diam di sini.
// ===================================================================

/**
 * POST { action: 'superAdminUpdateMahasiswa', token, nim, nama, wa, email, prodi, fakultas }
 * NIM SENGAJA tidak bisa diubah lewat sini -- itu kunci yang direferensi
 * Logbook/Laporan/MahasiswaProgram/Pembimbing/MkRekognisi/DokumenPendukung
 * sebagai NILAI (bukan foreign key formal), mengubahnya akan membuat
 * semua data lama mahasiswa itu "nyasar" dan lepas dari profilnya.
 */
function handleSuperAdminUpdateMahasiswa_(body) {
  const tokenInfo = verifySuperAdminToken_(body.token);
  if (!tokenInfo.valid) return errorResponse_('Sesi tidak valid: ' + tokenInfo.reason, 'INVALID_TOKEN');

  const nim = body.nim;
  if (!nim) return errorResponse_('NIM wajib diisi.', 'VALIDATION');

  const found = findRowByColumn_('Mahasiswa', 'NIM', nim);
  if (!found) return errorResponse_('Mahasiswa tidak ditemukan.', 'NOT_FOUND');

  const payload = { DiperbaruiPada: nowIso_() };
  if (body.nama !== undefined) payload.Nama = String(body.nama).trim();
  if (body.wa !== undefined) payload.WhatsApp = String(body.wa).trim();
  if (body.email !== undefined) payload.Email = String(body.email).trim();
  if (body.prodi !== undefined) payload.Prodi = String(body.prodi).trim();
  if (body.fakultas !== undefined) payload.Fakultas = String(body.fakultas).trim();

  updateObjectRow_('Mahasiswa', found.rowNumber, payload);

  const freshProfile = buildProfileObject_(nim); // reuse dari Api.gs, sudah ada
  return successResponse_(freshProfile, 'Data mahasiswa berhasil diperbarui.');
}

/**
 * POST { action: 'superAdminResetMahasiswaPassword', token, nim }
 * Membuat password acak baru & langsung menyimpannya (menimpa yang
 * lama). Password baru HANYA muncul SATU KALI di response ini -- tidak
 * pernah dicatat/di-log di mana pun -- jadi Admin Universitas WAJIB
 * langsung menyalin/mengirimkannya ke mahasiswa saat itu juga.
 */
function handleSuperAdminResetMahasiswaPassword_(body) {
  const tokenInfo = verifySuperAdminToken_(body.token);
  if (!tokenInfo.valid) return errorResponse_('Sesi tidak valid: ' + tokenInfo.reason, 'INVALID_TOKEN');

  const nim = body.nim;
  if (!nim) return errorResponse_('NIM wajib diisi.', 'VALIDATION');

  const found = findRowByColumn_('Mahasiswa', 'NIM', nim);
  if (!found) return errorResponse_('Mahasiswa tidak ditemukan.', 'NOT_FOUND');

  const newPassword = generateId_('PWD').substring(0, 8);
  updateObjectRow_('Mahasiswa', found.rowNumber, { Password: newPassword, DiperbaruiPada: nowIso_() });

  return successResponse_({ nim: nim, newPassword: newPassword }, 'Kata sandi berhasil direset.');
}

/**
 * POST { action: 'superAdminSetMahasiswaPassword', token, nim, newPassword }
 * Versi MANUAL dari reset password -- Admin Universitas menentukan
 * SENDIRI kata sandi barunya (bukan digenerate acak seperti
 * handleSuperAdminResetMahasiswaPassword_ di atas). Sama seperti fungsi
 * itu, kata sandi baru langsung menimpa yang lama & TIDAK di-hash
 * (kolom Mahasiswa.Password memang disimpan plaintext, konsisten
 * dengan skema yang sudah ada) -- jangan tambahkan hashing di sini
 * sendirian tanpa juga mengubah handleLogin_, atau mahasiswa tidak
 * akan bisa login lagi.
 */
function handleSuperAdminSetMahasiswaPassword_(body) {
  const tokenInfo = verifySuperAdminToken_(body.token);
  if (!tokenInfo.valid) return errorResponse_('Sesi tidak valid: ' + tokenInfo.reason, 'INVALID_TOKEN');

  const nim = body.nim;
  const newPassword = body.newPassword ? String(body.newPassword) : '';

  if (!nim) return errorResponse_('NIM wajib diisi.', 'VALIDATION');
  if (!newPassword || newPassword.length < 6) {
    return errorResponse_('Kata sandi baru minimal 6 karakter.', 'VALIDATION');
  }

  const found = findRowByColumn_('Mahasiswa', 'NIM', nim);
  if (!found) return errorResponse_('Mahasiswa dengan NIM "' + nim + '" tidak ditemukan.', 'NOT_FOUND');

  updateObjectRow_('Mahasiswa', found.rowNumber, { Password: newPassword, DiperbaruiPada: nowIso_() });

  return successResponse_({ nim: nim }, 'Kata sandi berhasil diubah.');
}

/**
 * POST { action: 'superAdminUpdateMentor', token, email, nama, jabatan, wa, namaMitra }
 * Email SENGAJA tidak bisa diubah lewat sini -- itu primary key tabel
 * Mentor (lihat TABLE_PK_ di Supabase.gs) yang direferensi tabel
 * Pembimbing. Mengubahnya = membuat baris Mentor baru secara efektif,
 * bukan mengedit yang lama; kalau memang gantinya email, buat entri
 * baru lewat alur saveProfile mahasiswa seperti biasa.
 */
function handleSuperAdminUpdateMentor_(body) {
  const tokenInfo = verifySuperAdminToken_(body.token);
  if (!tokenInfo.valid) return errorResponse_('Sesi tidak valid: ' + tokenInfo.reason, 'INVALID_TOKEN');

  const email = body.email;
  if (!email) return errorResponse_('Email mentor wajib diisi.', 'VALIDATION');

  const found = findRowByColumn_('Mentor', 'Email', email);
  if (!found) return errorResponse_('Mentor tidak ditemukan.', 'NOT_FOUND');

  const payload = { DiperbaruiPada: nowIso_() };
  if (body.nama !== undefined) payload.Nama = String(body.nama).trim();
  if (body.jabatan !== undefined) payload.Jabatan = String(body.jabatan).trim();
  if (body.wa !== undefined) payload.WhatsApp = String(body.wa).trim();
  if (body.namaMitra !== undefined) payload.NamaMitra = String(body.namaMitra).trim();

  updateObjectRow_('Mentor', found.rowNumber, payload);
  const updated = findRowByColumn_('Mentor', 'Email', email);
  return successResponse_(updated.rowData, 'Data mentor berhasil diperbarui.');
}

/**
 * POST { action: 'superAdminUpdateDosen', token, nuptk, nama, jabatan, wa, email }
 * NUPTK SENGAJA tidak bisa diubah -- primary key tabel Dosen yang
 * direferensi tabel Pembimbing (sama alasannya dengan Mentor.Email di
 * atas). "email" di sini adalah email KONTAK dosen (kolom biasa),
 * BEDA dari NUPTK yang jadi kunci -- boleh diedit bebas.
 */
function handleSuperAdminUpdateDosen_(body) {
  const tokenInfo = verifySuperAdminToken_(body.token);
  if (!tokenInfo.valid) return errorResponse_('Sesi tidak valid: ' + tokenInfo.reason, 'INVALID_TOKEN');

  const nuptk = body.nuptk;
  if (!nuptk) return errorResponse_('NUPTK dosen wajib diisi.', 'VALIDATION');

  const found = findRowByColumn_('Dosen', 'NUPTK', nuptk);
  if (!found) return errorResponse_('Dosen tidak ditemukan.', 'NOT_FOUND');

  const payload = { DiperbaruiPada: nowIso_() };
  if (body.nama !== undefined) payload.Nama = String(body.nama).trim();
  if (body.jabatan !== undefined) payload.Jabatan = String(body.jabatan).trim();
  if (body.wa !== undefined) payload.WhatsApp = String(body.wa).trim();
  if (body.email !== undefined) payload.Email = String(body.email).trim();

  updateObjectRow_('Dosen', found.rowNumber, payload);
  const updated = findRowByColumn_('Dosen', 'NUPTK', nuptk);
  return successResponse_(updated.rowData, 'Data dosen (DPL) berhasil diperbarui.');
}

/**
 * GET/POST { token, id }
 * Membangun ULANG link akses untuk 1 baris AdminAkses yang SUDAH ADA
 * (bukan bikin baru). Berguna karena token TIDAK PERNAH disimpan --
 * satu-satunya cara "mengambil lagi" link yang sudah pernah dibuat
 * adalah menandatangani ulang payload yang SAMA PERSIS (role, scope,
 * nama, id), yang menghasilkan token IDENTIK (HMAC deterministik untuk
 * input yang sama) -- bukan token baru yang berbeda, jadi aman dipakai
 * berkali-kali kapan pun tanpa membuat token lama jadi basi.
 */
function handleSuperAdminGetAdminAksesLink_(params) {
  const tokenInfo = verifySuperAdminToken_(params.token);
  if (!tokenInfo.valid) return errorResponse_('Sesi tidak valid: ' + tokenInfo.reason, 'INVALID_TOKEN');
  if (!params.id) return errorResponse_('ID wajib diisi.', 'VALIDATION');

  const found = findRowByColumn_('AdminAkses', 'ID', params.id);
  if (!found) return errorResponse_('Akses tidak ditemukan (mungkin sudah dicabut).', 'NOT_FOUND');

  const r = found.rowData;
  const rebuiltToken = buildAdminToken_({ role: r.Role, scope: r.Scope, nama: r.Nama, id: r.ID });
  const link = FRONTEND_ADMIN_BASE_URL_ + '?token=' + encodeURIComponent(rebuiltToken);

  return successResponse_({ id: r.ID, nama: r.Nama, role: r.Role, scope: r.Scope, wa: r.WhatsApp, link: link });
}

// ===================================================================
// MANAJEMEN LOGBOOK & LAPORAN LINTAS UNIVERSITAS -- lihat, filter, dan
// UBAH STATUS SECARA MASSAL (dipilih satu-satu ATAU seluruh hasil
// filter sekaligus). Admin Universitas SAJA -- ini kewenangan yang
// jauh lebih besar dari approve/revisi biasa (Mentor/DPL/Reviewer),
// dipakai untuk membereskan kasus macet (mis. Mentor tidak responsif
// berminggu-minggu) atau koreksi massal di akhir semester.
// ===================================================================

const LOGBOOK_LAPORAN_ALLOWED_STATUS_ = [
  'Draf', 'Menunggu Persetujuan Mentor', 'Menunggu Persetujuan DPL', 'Revisi Mentor', 'Revisi DPL', 'Disetujui'
];

// Batas atas pageSize -- MENJAMIN IN-filter NIM ke tabel Logbook/Laporan
// di bawah selalu kecil (maks angka ini dikali ~15 karakter per NIM),
// berapa pun angka yang diminta frontend. Ini pengaman terakhir supaya
// bug "Limit Exceeded: URL Fetch URL Length" tidak bisa muncul lagi
// lewat jalur mana pun (mis. frontend nakal/lama yang belum diupdate
// kirim pageSize besar).
const ADMIN_LIST_MAX_PAGE_SIZE_ = 50;

/**
 * GET ?action=getSuperAdminLogbookList&token=...&tahunAjaranId=...&fakultas=...&prodi=...&nim=...&status=...&page=...&pageSize=...
 *
 * PAGINASI DI LEVEL MAHASISWA (bukan di level baris Logbook) -- ini
 * kunci supaya request tetap kecil berapa pun jumlah mahasiswa yang
 * cocok dengan filter fakultas/prodi/tahun ajaran. SEBELUMNYA: semua
 * mahasiswa yang cocok filter ditarik sekaligus, lalu Logbook-nya
 * ditarik lewat IN-filter NIM yang di-chunk (sheetToObjectsByNimChunked_)
 * -- untuk fakultas besar, satu chunk NIM saja (apalagi setelah
 * NIM_CHUNK_SIZE_ dinaikkan ke 200 demi hemat kuota urlfetch) bisa
 * membuat URL request ke Supabase melebihi batas UrlFetchApp Apps
 * Script ("Limit Exceeded: URL Fetch URL Length").
 *
 * SEKARANG: hanya `pageSize` (maks ADMIN_LIST_MAX_PAGE_SIZE_) mahasiswa
 * yang diambil per halaman lewat sheetToObjectsPaginatedRaw_ (lihat
 * Supabase.gs), sehingga IN-filter NIM ke Logbook di bawah PASTI kecil
 * (maks pageSize NIM sekaligus, tidak perlu chunking sama sekali).
 *
 * KONSEKUENSI SEMANTIK yang perlu diketahui pemanggil (frontend):
 * "totalPages"/"page" di sini mengacu ke HALAMAN MAHASISWA, bukan
 * halaman baris Logbook individual -- satu halaman bisa berisi lebih
 * atau kurang dari `pageSize` baris logbook tergantung berapa banyak
 * logbook yang sudah diisi tiap mahasiswa di halaman itu. Filter
 * `status` diterapkan SETELAH data logbook halaman itu ditarik (jadi
 * halaman bisa terlihat "kosong" kalau kebetulan tidak ada logbook
 * berstatus itu di antara mahasiswa pada halaman tsb -- itu normal,
 * bukan bug, coba halaman berikutnya).
 */
function handleGetSuperAdminLogbookList_(params) {
  const tokenInfo = verifySuperAdminToken_(params.token);
  if (!tokenInfo.valid) return errorResponse_('Sesi tidak valid: ' + tokenInfo.reason, 'INVALID_TOKEN');

  const page = Math.max(1, parseInt(params.page, 10) || 1);
  const pageSize = Math.min(ADMIN_LIST_MAX_PAGE_SIZE_, Math.max(1, parseInt(params.pageSize, 10) || 20));

  const mhsFilters = [];
  if (params.tahunAjaranId) mhsFilters.push(eqFilter_('TahunAjaranID', params.tahunAjaranId));
  if (params.fakultas) mhsFilters.push(eqFilter_('Fakultas', params.fakultas));
  if (params.prodi) mhsFilters.push(eqFilter_('Prodi', params.prodi));
  if (params.nim) mhsFilters.push(eqFilter_('NIM', params.nim));

  const mhsPage = sheetToObjectsPaginatedRaw_('Mahasiswa', mhsFilters, 'NIM.asc', page, pageSize);
  const totalPages = Math.max(1, Math.ceil(mhsPage.totalCount / pageSize));

  if (mhsPage.rows.length === 0) {
    return successResponse_({ items: [], page: page, pageSize: pageSize, totalMahasiswa: mhsPage.totalCount, totalPages: totalPages });
  }

  const mhsByNim = {};
  mhsPage.rows.forEach(function (m) { mhsByNim[m.NIM] = m; });
  const nimList = mhsPage.rows.map(function (m) { return m.NIM; });

  // nimList di sini SUDAH DIJAMIN <= ADMIN_LIST_MAX_PAGE_SIZE_ (maks 50)
  // -- aman langsung jadi SATU IN-filter, tidak perlu chunking.
  let logbookRows = sheetToObjectsFiltered_('Logbook', [inFilter_('NIM', nimList)]);
  if (params.status) logbookRows = logbookRows.filter(function (r) { return r.Status === params.status; });

  const result = logbookRows.map(function (r) {
    const obj = rowToLogbookObject_(r); // reuse dari Api.gs
    const m = mhsByNim[r.NIM];
    obj.nim = r.NIM;
    obj.mahasiswaNama = m ? m.Nama : '';
    obj.prodi = m ? m.Prodi : '';
    obj.fakultas = m ? m.Fakultas : '';
    return obj;
  }).sort(function (a, b) { return new Date(b.tanggal) - new Date(a.tanggal); });

  return successResponse_({
    items: result,
    page: page,
    pageSize: pageSize,
    totalMahasiswa: mhsPage.totalCount,
    totalPages: totalPages
  });
}

/**
 * GET ?action=getSuperAdminLaporanList&token=...&tahunAjaranId=...&fakultas=...&prodi=...&nim=...&status=...&page=...&pageSize=...
 * Sama polanya persis dengan handleGetSuperAdminLogbookList_ di atas --
 * lihat komentar di sana untuk penjelasan lengkap kenapa paginasi ini
 * dilakukan di level Mahasiswa, bukan di level baris Laporan.
 */
function handleGetSuperAdminLaporanList_(params) {
  const tokenInfo = verifySuperAdminToken_(params.token);
  if (!tokenInfo.valid) return errorResponse_('Sesi tidak valid: ' + tokenInfo.reason, 'INVALID_TOKEN');

  const page = Math.max(1, parseInt(params.page, 10) || 1);
  const pageSize = Math.min(ADMIN_LIST_MAX_PAGE_SIZE_, Math.max(1, parseInt(params.pageSize, 10) || 20));

  const mhsFilters = [];
  if (params.tahunAjaranId) mhsFilters.push(eqFilter_('TahunAjaranID', params.tahunAjaranId));
  if (params.fakultas) mhsFilters.push(eqFilter_('Fakultas', params.fakultas));
  if (params.prodi) mhsFilters.push(eqFilter_('Prodi', params.prodi));
  if (params.nim) mhsFilters.push(eqFilter_('NIM', params.nim));

  const mhsPage = sheetToObjectsPaginatedRaw_('Mahasiswa', mhsFilters, 'NIM.asc', page, pageSize);
  const totalPages = Math.max(1, Math.ceil(mhsPage.totalCount / pageSize));

  if (mhsPage.rows.length === 0) {
    return successResponse_({ items: [], page: page, pageSize: pageSize, totalMahasiswa: mhsPage.totalCount, totalPages: totalPages });
  }

  const mhsByNim = {};
  mhsPage.rows.forEach(function (m) { mhsByNim[m.NIM] = m; });
  const nimList = mhsPage.rows.map(function (m) { return m.NIM; });

  let laporanRows = sheetToObjectsFiltered_('Laporan', [inFilter_('NIM', nimList)]);
  if (params.status) laporanRows = laporanRows.filter(function (r) { return r.Status === params.status; });

  const result = laporanRows.map(function (r) {
    const m = mhsByNim[r.NIM];
    return {
      id: r.ID, nim: r.NIM, tanggal: r.Tanggal, fileName: r.NamaFile, fileLink: r.FileLink,
      status: r.Status, catatanRevisi: r.CatatanRevisi || '',
      mahasiswaNama: m ? m.Nama : '', prodi: m ? m.Prodi : '', fakultas: m ? m.Fakultas : ''
    };
  }).sort(function (a, b) { return new Date(b.tanggal) - new Date(a.tanggal); });

  return successResponse_({
    items: result,
    page: page,
    pageSize: pageSize,
    totalMahasiswa: mhsPage.totalCount,
    totalPages: totalPages
  });
}

/**
 * POST { action: 'superAdminBulkUpdateStatus', token, type: 'logbook'|'laporan', ids: [...], status, catatan? }
 * Mengubah status BANYAK logbook/laporan sekaligus -- dari mahasiswa
 * mana pun, terlepas dari Mentor/DPL-nya (beda dari reviewApprove/
 * reviewRevisi yang dibatasi hanya utk bimbingan sendiri).
 *
 * catatan WAJIB diisi kalau status baru adalah salah satu status
 * "Revisi ..." (supaya mahasiswa tahu apa yang perlu diperbaiki, sama
 * seperti alur Mentor/DPL biasa). Untuk status lain, catatan lama
 * (kalau ada) DIBERSIHKAN -- supaya tidak ada catatan revisi basi
 * nyangkut di logbook yang sudah tidak berstatus revisi lagi.
 *
 * TIDAK ATOMIK -- kalau salah satu ID gagal (mis. sudah dihapus
 * mahasiswa di tengah proses), item lain TETAP diproses; ringkasan
 * berapa yang berhasil/gagal dikembalikan di response supaya UI bisa
 * menampilkannya apa adanya, bukan berpura-pura semua-atau-tidak-sama-
 * sekali.
 */
function handleSuperAdminBulkUpdateStatus_(body) {
  const tokenInfo = verifySuperAdminToken_(body.token);
  if (!tokenInfo.valid) return errorResponse_('Sesi tidak valid: ' + tokenInfo.reason, 'INVALID_TOKEN');

  const ids = Array.isArray(body.ids) ? body.ids : [];
  if (ids.length === 0) return errorResponse_('Tidak ada item yang dipilih.', 'VALIDATION');

  if (LOGBOOK_LAPORAN_ALLOWED_STATUS_.indexOf(body.status) === -1) {
    return errorResponse_('Status tidak dikenali.', 'VALIDATION');
  }

  const isRevisi = body.status.indexOf('Revisi') === 0;
  if (isRevisi && (!body.catatan || !String(body.catatan).trim())) {
    return errorResponse_('Catatan revisi wajib diisi untuk status "' + body.status + '".', 'VALIDATION');
  }

  const sheetName = body.type === 'laporan' ? 'Laporan' : 'Logbook';
  let successCount = 0;
  const failedIds = [];

  ids.forEach(function (id) {
    const found = findRowByColumn_(sheetName, 'ID', id);
    if (!found) { failedIds.push(id); return; }

    const payload = { Status: body.status, DiperbaruiPada: nowIso_() };
    payload.CatatanRevisi = isRevisi ? String(body.catatan).trim() : '';

    updateObjectRow_(sheetName, found.rowNumber, payload);
    successCount++;
  });

  const label = body.type === 'laporan' ? 'Laporan' : 'Logbook';
  return successResponse_(
    { successCount: successCount, total: ids.length, failedIds: failedIds },
    successCount + ' dari ' + ids.length + ' ' + label + ' berhasil diubah ke status "' + body.status + '".'
  );
}

/**
 * POST { action: 'superAdminUpdateAdminAksesWa', token, id, wa }
 * Mengisi/mengganti nomor WA milik satu baris AdminAkses -- dipakai
 * saat Admin Universitas klik "Kirim WA" pada akses yang dulu dibuat
 * TANPA nomor WA (mis. dari batch generateAllAdminAccessLinks_ yang
 * hanya nomor pertamanya terisi). Setelah tersimpan, nomor ini
 * langsung tersedia untuk "Kirim WA" saat itu juga maupun di lain waktu.
 */
function handleSuperAdminUpdateAdminAksesWa_(body) {
  const tokenInfo = verifySuperAdminToken_(body.token);
  if (!tokenInfo.valid) return errorResponse_('Sesi tidak valid: ' + tokenInfo.reason, 'INVALID_TOKEN');

  const wa = body.wa ? String(body.wa).trim() : '';
  if (!body.id || !wa) return errorResponse_('ID dan nomor WhatsApp wajib diisi.', 'VALIDATION');

  const found = findRowByColumn_('AdminAkses', 'ID', body.id);
  if (!found) return errorResponse_('Akses tidak ditemukan.', 'NOT_FOUND');

  updateObjectRow_('AdminAkses', found.rowNumber, { WhatsApp: wa });

  const updated = findRowByColumn_('AdminAkses', 'ID', body.id);
  const r = updated.rowData;
  const rebuiltToken = buildAdminToken_({ role: r.Role, scope: r.Scope, nama: r.Nama, id: r.ID });
  const link = FRONTEND_ADMIN_BASE_URL_ + '?token=' + encodeURIComponent(rebuiltToken);

  return successResponse_({ id: r.ID, nama: r.Nama, role: r.Role, scope: r.Scope, wa: r.WhatsApp, link: link }, 'Nomor WhatsApp berhasil disimpan.');
}

// ===================================================================
// MANAJEMEN DPL -- daftar, edit WA/Email, kirim ulang link reviewer.
//
// PENTING soal "ganti token": buildDplToken_ (di Utils.gs, sudah ada
// sebelumnya -- dipakai juga oleh handleSendReminder_) bersifat
// DETERMINISTIK terhadap NUPTK. Memanggilnya lagi menghasilkan token
// yang SAMA PERSIS, BUKAN token baru -- jadi fungsi di bawah ini
// hanya "kirim ULANG link yang sama", BUKAN mencabut/mengganti link
// lama. Revocation sungguhan (link lama benar-benar berhenti berfungsi)
// butuh perubahan di parseReviewerToken_/buildDplToken_ sendiri
// (menambahkan semacam versi/salt yang dicek saat verifikasi) -- itu
// TIDAK dilakukan di sini karena isi Utils.gs (tempat fungsi itu
// didefinisikan) belum pernah dibagikan, dan sembarangan menebak
// bentuknya berisiko merusak login Reviewer yang sudah berjalan.
// ===================================================================

/**
 * GET ?action=superAdminGetDplList&token=...
 * Daftar semua DPL + jumlah mahasiswa bimbingan masing-masing (lewat
 * tabel pivot Pembimbing).
 */
function handleSuperAdminGetDplList_(params) {
  const tokenInfo = verifySuperAdminToken_(params.token);
  if (!tokenInfo.valid) return errorResponse_('Sesi tidak valid: ' + tokenInfo.reason, 'INVALID_TOKEN');

  const dosenRows = sheetToObjects_('Dosen');
  const pembimbingRows = sheetToObjects_('Pembimbing');

  const countByNuptk = {};
  pembimbingRows.forEach(function (r) {
    if (r.DosenNUPTK) countByNuptk[r.DosenNUPTK] = (countByNuptk[r.DosenNUPTK] || 0) + 1;
  });

  const result = dosenRows.map(function (d) {
    return {
      nuptk: d.NUPTK,
      nama: d.Nama,
      jabatan: d.Jabatan,
      wa: d.WhatsApp,
      email: d.Email,
      jumlahBimbingan: countByNuptk[d.NUPTK] || 0
    };
  }).sort(function (a, b) { return (a.nama || '').localeCompare(b.nama || '', 'id'); });

  return successResponse_(result);
}

/**
 * GET ?action=superAdminGetDplReviewerLink&token=...&nuptk=...
 * Membangun ULANG link reviewer DPL yang SUDAH ADA (buildDplToken_ +
 * buildReviewerMagicLink_ -- keduanya SUDAH ADA di Api.gs, dipakai
 * juga oleh handleSendReminder_). Karena deterministik, link ini SAMA
 * dengan yang sudah pernah dikirim mahasiswa lewat tombol "Reminder"
 * -- bukan link baru, cuma dikirim ulang dari sisi Admin Universitas
 * (berguna kalau DPL kehilangan pesan lamanya).
 */
function handleSuperAdminGetDplReviewerLink_(params) {
  const tokenInfo = verifySuperAdminToken_(params.token);
  if (!tokenInfo.valid) return errorResponse_('Sesi tidak valid: ' + tokenInfo.reason, 'INVALID_TOKEN');

  const nuptk = params.nuptk;
  if (!nuptk) return errorResponse_('NUPTK wajib diisi.', 'VALIDATION');

  const found = findRowByColumn_('Dosen', 'NUPTK', nuptk);
  if (!found) return errorResponse_('Dosen tidak ditemukan.', 'NOT_FOUND');

  const reviewerToken = buildDplToken_(nuptk);
  const link = buildReviewerMagicLink_(reviewerToken);

  return successResponse_({
    nuptk: nuptk,
    nama: found.rowData.Nama,
    wa: found.rowData.WhatsApp,
    link: link
  });
}

/**
 * POST { action: 'superAdminRotateDplToken', token, nuptk }
 *
 * "Ganti" token reviewer DPL -- BEDA dari handleSuperAdminGetDplReviewerLink_
 * di atas (yang cuma kirim ULANG link lama tanpa perubahan apa pun).
 * Ini benar-benar MENCABUT semua link lama DPL tsb (lewat rotateDplToken_
 * di Utils.gs, yang mengganti TokenSalt-nya) dan langsung mengembalikan
 * link BARU yang siap dikirim.
 *
 * SETUP WAJIB sebelum fitur ini benar-benar mencabut apa pun: kolom
 * "TokenSalt" harus sudah ada di sheet/tabel "Dosen". Tanpa kolom itu,
 * panggilan ini TIDAK ERROR tapi juga TIDAK BEREFEK -- link "baru" yang
 * dihasilkan akan identik dengan yang lama (lihat catatan di
 * rotateDplToken_).
 */
function handleSuperAdminRotateDplToken_(body) {
  const tokenInfo = verifySuperAdminToken_(body.token);
  if (!tokenInfo.valid) return errorResponse_('Sesi tidak valid: ' + tokenInfo.reason, 'INVALID_TOKEN');
  if (!body.nuptk) return errorResponse_('NUPTK wajib diisi.', 'VALIDATION');

  const found = findRowByColumn_('Dosen', 'NUPTK', body.nuptk);
  if (!found) return errorResponse_('Dosen tidak ditemukan.', 'NOT_FOUND');

  let newLink;
  try {
    newLink = buildReviewerMagicLink_(rotateDplToken_(body.nuptk));
  } catch (e) {
    return errorResponse_(e.message, 'ERROR');
  }

  return successResponse_(
    { nuptk: body.nuptk, nama: found.rowData.Nama, wa: found.rowData.WhatsApp, link: newLink },
    'Token berhasil diganti. Link lama DPL ini sudah tidak berfungsi.'
  );
}

// ===================================================================
// DAFTAR ACTION YANG WAJIB DITAMBAHKAN KE Api.gs
// ===================================================================
//
// doPost -- tambahkan case berikut (SEBELUM baris `default:`), KALAU
// belum pernah ditambahkan sebelumnya (mis. saat fitur "Reset Sandi
// Manual" ditambahkan):
//
//   case 'superAdminSetMahasiswaPassword':
//     return respond_(handleSuperAdminSetMahasiswaPassword_(body));
//
// Semua action lain di daftar ini (termasuk getSuperAdminLogbookList/
// getSuperAdminLaporanList) SUDAH ADA sejak sebelumnya dan TIDAK butuh
// perubahan routing apa pun -- perubahan paginasi hanya menambahkan
// PARAMETER opsional page/pageSize yang dibaca lewat e.parameter
// seperti biasa, tanda tangan action-nya sendiri tidak berubah.
//
// doGet -- tidak ada case baru yang perlu ditambahkan untuk perubahan
// paginasi ini.
//
// ===================================================================