/**
 * ===================================================================
 * SIDAMPAK - AdminFakultas.gs
 * ===================================================================
 * Backend untuk Portal Koprodi & Admin Fakultas (lihat AdminFakultasView.jsx
 * di sisi React). Mengikuti pola yang SAMA dengan ReviewerView/Api.gs:
 * akses lewat magic link bertoken, TANPA sistem login terpisah.
 *
 * SCOPE AKSES:
 * - Koprodi         -> hanya mahasiswa dengan Prodi === scope token
 * - Admin Fakultas  -> hanya mahasiswa dengan Fakultas === scope token
 *   (mencakup SEMUA prodi di fakultas itu -- filter per-prodi tambahan
 *   tersedia di frontend, dari data yang sudah di-scope di server ini)
 *
 * DATA YANG DIKEMBALIKAN per mahasiswa MENCAKUP SEMUA yang relevan buat
 * Koprodi/Admin Fakultas: identitas & kontak, penugasan program, kontak
 * Mentor/DPL, breakdown progres per-matakuliah (bukan cuma total), status
 * & jumlah logbook per kategori, status+link Laporan Akhir, link 5
 * dokumen pendukung + kelengkapannya, dan indikator "Perlu Perhatian"
 * (progres jam tertinggal dari progres waktu penugasan).
 *
 * SETUP YANG WAJIB DILAKUKAN SEBELUM FITUR INI BISA DIPAKAI:
 *
 * 1. Tambah 1 sheet baru bernama "AdminAkses" dengan header (row 1):
 *      ID | Nama | Role | Scope | WhatsApp | DibuatPada
 *    - Role: "koprodi" atau "admin_fakultas"
 *    - Scope: HARUS PERSIS SAMA dengan nilai di kolom Prodi/Fakultas
 *      tabel Mahasiswa (typo = hasil filter kosong).
 *    Sheet ini hanya arsip -- token yang sebenarnya self-contained &
 *    ditandatangani, tidak dibaca ulang dari sheet ini saat verifikasi.
 *
 * 2. Jalankan setupAdminTokenSecret_() SATU KALI dari editor Apps
 *    Script. JANGAN dijalankan ulang setelah link dibagikan -- itu
 *    akan membuat semua link lama langsung tidak valid.
 *
 * 3. Untuk membuat link akses baru, jalankan generateAdminAccessLink_()
 *    dari editor (lihat contoh di dekat definisinya).
 *
 * 4. Tambahkan 2 case baru di doGet() pada Api.gs:
 *      case 'getAdminFakultasData':
 *        return handleGetAdminFakultasData_(e.parameter);
 *      case 'getMahasiswaDetailForAdmin':
 *        return handleGetMahasiswaDetailForAdmin_(e.parameter);
 *
 * 5. Tambahkan 2 fungsi baru di api.js sisi React (lihat catatan di
 *    akhir AdminFakultasView.jsx).
 * ===================================================================
 */

// ===================================================================
// TOKEN: build & parse (HMAC-SHA256, self-contained)
// ===================================================================

const ADMIN_TOKEN_SECRET_PROPERTY_ = 'ADMIN_TOKEN_SECRET';

function setupAdminTokenSecret_() {
  const existing = PropertiesService.getScriptProperties().getProperty(ADMIN_TOKEN_SECRET_PROPERTY_);
  if (existing) {
    Logger.log('ADMIN_TOKEN_SECRET sudah pernah di-setup sebelumnya. Tidak diubah (supaya link lama tidak rusak).');
    return;
  }
  const secret = Utilities.getUuid() + Utilities.getUuid();
  PropertiesService.getScriptProperties().setProperty(ADMIN_TOKEN_SECRET_PROPERTY_, secret);
  Logger.log('ADMIN_TOKEN_SECRET berhasil dibuat.');
}

function getAdminTokenSecret_() {
  const secret = PropertiesService.getScriptProperties().getProperty(ADMIN_TOKEN_SECRET_PROPERTY_);
  if (!secret) {
    throw new Error('ADMIN_TOKEN_SECRET belum di-setup. Jalankan setupAdminTokenSecret_() dari editor terlebih dahulu.');
  }
  return secret;
}

function base64UrlEncode_(str) {
  return Utilities.base64EncodeWebSafe(Utilities.newBlob(str).getBytes()).replace(/=+$/, '');
}

function base64UrlDecode_(str) {
  return Utilities.newBlob(Utilities.base64DecodeWebSafe(str)).getDataAsString();
}

function buildAdminToken_(payload) {
  const payloadJson = JSON.stringify(payload);
  const payloadPart = base64UrlEncode_(payloadJson);
  const secret = getAdminTokenSecret_();
  const signatureBytes = Utilities.computeHmacSha256Signature(payloadPart, secret);
  const signaturePart = Utilities.base64EncodeWebSafe(signatureBytes).replace(/=+$/, '');
  return payloadPart + '.' + signaturePart;
}

function parseAdminToken_(token) {
  if (!token || typeof token !== 'string') {
    return { valid: false, reason: 'Token kosong.' };
  }
  const parts = token.split('.');
  if (parts.length !== 2) {
    return { valid: false, reason: 'Format token tidak valid.' };
  }
  const payloadPart = parts[0];
  const signaturePart = parts[1];

  let secret;
  try {
    secret = getAdminTokenSecret_();
  } catch (e) {
    return { valid: false, reason: e.message };
  }

  const expectedSigBytes = Utilities.computeHmacSha256Signature(payloadPart, secret);
  const expectedSig = Utilities.base64EncodeWebSafe(expectedSigBytes).replace(/=+$/, '');
  if (expectedSig !== signaturePart) {
    return { valid: false, reason: 'Tanda tangan token tidak cocok (link mungkin sudah diubah/tidak sah).' };
  }

  let payload;
  try {
    payload = JSON.parse(base64UrlDecode_(payloadPart));
  } catch (e) {
    return { valid: false, reason: 'Isi token tidak bisa dibaca.' };
  }

  if (!payload || !payload.role || !payload.scope) {
    return { valid: false, reason: 'Isi token tidak lengkap.' };
  }
  if (payload.role !== 'koprodi' && payload.role !== 'admin_fakultas' && payload.role !== 'admin_universitas') {
    return { valid: false, reason: 'Role token tidak dikenali.' };
  }

  return {
    valid: true,
    role: payload.role,
    scope: payload.scope,
    nama: payload.nama || '',
    id: payload.id || ''
  };
}

// ===================================================================
// GENERATE LINK (dijalankan MANUAL dari editor -- tidak diekspos publik)
// ===================================================================

/**
 * Contoh:
 *   generateAdminAccessLink_('Bapak Andi, S.Kom., M.Kom.', 'koprodi', 'Teknik Informatika', '6281234567890');
 *   generateAdminAccessLink_('Ibu Sri, S.T., M.T.', 'admin_fakultas', 'Fakultas Teknik', '6281234567891');
 */
function generateAdminAccessLink_(nama, role, scope, wa) {
  if (role !== 'koprodi' && role !== 'admin_fakultas') {
    throw new Error('role harus "koprodi" atau "admin_fakultas".');
  }
  if (!scope) {
    throw new Error('scope (nama prodi/fakultas) wajib diisi.');
  }

  const id = generateId_('ADM');
  const now = nowIso_();

  appendObjectRow_('AdminAkses', {
    ID: id,
    Nama: nama || '',
    Role: role,
    Scope: scope,
    WhatsApp: wa || '',
    DibuatPada: now
  });

  const token = buildAdminToken_({ role: role, scope: scope, nama: nama || '', id: id });
  const link = FRONTEND_ADMIN_BASE_URL_ + '?token=' + encodeURIComponent(token);

  Logger.log('Link akses untuk ' + nama + ' (' + role + ' / ' + scope + '):');
  Logger.log(link);

  if (wa) {
    const message = 'Halo ' + nama + ',\n\n' +
      'Anda diberi akses ke Portal ' + (role === 'koprodi' ? 'Koordinator Program Studi' : 'Admin Fakultas') +
      ' SIDAMPAK untuk ' + scope + '.\n\n' +
      'Silakan buka tautan berikut untuk memantau data mahasiswa (tanpa perlu login):\n' + link + '\n\n' +
      'Simpan tautan ini baik-baik, jangan dibagikan ke pihak lain.';
    sendWhatsApp_(wa, message);
  }

  return link;
}

// Sesuaikan path ini dengan cara Anda men-deploy AdminFakultasEntry
// (mis. Vite multi-page -> /admin.html, atau route SPA -> /admin).
const FRONTEND_ADMIN_BASE_URL_ = 'https://sidampak.my.id/admin.html';

// ===================================================================
// HELPER: progres waktu penugasan (sama persis logikanya dengan
// overallProgress di DashboardView.jsx, supaya angka yang dilihat
// Koprodi/Admin Fakultas KONSISTEN dengan yang dilihat mahasiswa)
// ===================================================================
function computeTimeProgress_(tglAwal, tglAkhir) {
  if (!tglAwal || !tglAkhir) return { timePercentage: null, daysRemaining: null };
  const start = new Date(tglAwal);
  const end = new Date(tglAkhir);
  const today = new Date();
  start.setHours(0, 0, 0, 0);
  end.setHours(0, 0, 0, 0);
  today.setHours(0, 0, 0, 0);

  const msPerDay = 24 * 60 * 60 * 1000;
  const totalSpan = Math.round((end - start) / msPerDay);
  if (totalSpan <= 0 || isNaN(totalSpan)) return { timePercentage: null, daysRemaining: null };

  const elapsed = Math.max(0, Math.min(totalSpan, Math.round((today - start) / msPerDay)));
  const timePercentage = Math.min(100, Math.max(0, Math.round((elapsed / totalSpan) * 100)));
  const daysRemaining = Math.max(0, totalSpan - elapsed);
  return { timePercentage: timePercentage, daysRemaining: daysRemaining };
}

// ===================================================================
// HELPER: baca banyak baris berdasarkan daftar NIM, DIPECAH per batch.
//
// Kenapa ini perlu: sheetToObjectsFiltered_(table, [inFilter_('NIM', nimList)])
// aman dipakai untuk Sheets (filter di memori Apps Script), TAPI di
// backend Supabase (Supabase.gs), inFilter_ membangun bagian dari URL
// request ke PostgREST -- "NIM=in.(nim1,nim2,...)". Kalau nimList berisi
// ratusan NIM (fakultas besar), URL-nya bisa melebihi batas panjang yang
// didukung UrlFetchApp dan request GAGAL TOTAL, bukan cuma lambat.
//
// Solusi: pecah nimList jadi potongan kecil, query terpisah per potongan,
// gabungkan hasilnya. Aman dipakai baik di atas Sheets maupun Supabase.
// ===================================================================
// Batas panjang URL UrlFetchApp di Google Apps Script adalah ~2.048 karakter.
// Karena itu chunking TIDAK boleh hanya mengandalkan jumlah NIM (200 NIM x
// 11 karakter sudah >2.300 karakter dan memicu "Batas Terlampaui: Panjang
// URL Pengambilan URL"). Kita batasi berdasarkan panjang karakter filter
// aktual (maks 1.350 karakter) dan maks 100 NIM per batch agar selalu aman.
const NIM_CHUNK_SIZE_ = 100;
const NIM_FILTER_MAX_CHARS_ = 1350;

function sheetToObjectsByNimChunked_(table, nimList) {
  if (!nimList || nimList.length === 0) return [];
  const seen = {};
  const uniqueNims = [];
  nimList.forEach(function (n) {
    const s = String(n || '');
    if (s && !seen[s]) {
      seen[s] = true;
      uniqueNims.push(s);
    }
  });
  if (uniqueNims.length === 0) return [];

  let allRows = [];
  let chunk = [];
  let chunkLen = 0;

  for (let i = 0; i < uniqueNims.length; i++) {
    const nim = uniqueNims[i];
    const encodedLen = encodeURIComponent(nim).length + (chunk.length > 0 ? 1 : 0);
    if (chunk.length > 0 && (chunk.length >= NIM_CHUNK_SIZE_ || chunkLen + encodedLen > NIM_FILTER_MAX_CHARS_)) {
      const rows = sheetToObjectsFiltered_(table, [inFilter_('NIM', chunk)]);
      allRows = allRows.concat(rows);
      chunk = [];
      chunkLen = 0;
    }
    chunk.push(nim);
    chunkLen += encodeURIComponent(nim).length + (chunk.length > 1 ? 1 : 0);
  }
  if (chunk.length > 0) {
    const rows = sheetToObjectsFiltered_(table, [inFilter_('NIM', chunk)]);
    allRows = allRows.concat(rows);
  }
  return allRows;
}

// ===================================================================
// REVOCATION -- token koprodi/admin_fakultas TIDAK LAGI cukup valid
// secara tanda tangan saja (buildAdminToken_/parseAdminToken_ di atas
// tetap stateless untuk EFISIENSI verifikasi), tapi setiap kali dipakai
// untuk mengambil data, WAJIB juga masih ADA baris "AdminAkses" dengan
// ID yang sama. Kalau baris itu dihapus (mis. oleh Admin Universitas
// lewat SuperAdmin.gs), token lama otomatis berhenti berfungsi sejak
// permintaan berikutnya -- tanpa perlu mengganti ADMIN_TOKEN_SECRET
// (yang akan mematikan SEMUA link sekaligus, bukan cuma satu).
// ===================================================================
function verifyAdminAksesToken_(token) {
  const info = parseAdminToken_(token);
  if (!info.valid) return info;
  if (info.role !== 'koprodi' && info.role !== 'admin_fakultas') {
    return { valid: false, reason: 'Role token tidak sesuai untuk portal ini.' };
  }
  const stillActive = findRowByColumn_('AdminAkses', 'ID', info.id);
  if (!stillActive) {
    return { valid: false, reason: 'Akses ini sudah dicabut oleh Admin Universitas.' };
  }
  return info;
}

// ===================================================================
// HANDLER: DAFTAR MAHASISWA DALAM SCOPE (list + rangkuman untuk export)
// ===================================================================

/**
 * GET ?action=getAdminFakultasData&token=...&tahunAjaranId=...
 * tahunAjaranId boleh dikosongkan -> semua tahun ajaran ditampilkan.
 */
function handleGetAdminFakultasData_(params) {
  const tokenInfo = verifyAdminAksesToken_(params.token);
  if (!tokenInfo.valid) {
    return errorResponse_('Link akses tidak valid atau sudah tidak berlaku: ' + tokenInfo.reason, 'INVALID_TOKEN');
  }

  const tahunAjaranId = params.tahunAjaranId || '';
  const scopeColumn = tokenInfo.role === 'koprodi' ? 'Prodi' : 'Fakultas';

  const mhsFilters = [eqFilter_(scopeColumn, tokenInfo.scope)];
  if (tahunAjaranId) mhsFilters.push(eqFilter_('TahunAjaranID', tahunAjaranId));
  const mahasiswaRows = sheetToObjectsFiltered_('Mahasiswa', mhsFilters);

  const summary = buildMahasiswaSummaryList_(mahasiswaRows);

  // Nama & WA diambil FRESH dari baris AdminAkses (bukan dari isi token,
  // yang dibekukan sejak link dibuat) -- supaya setelah admin mengedit
  // namanya sendiri (adminSelfUpdateProfile), header "Halo, {nama}"
  // langsung menampilkan versi terbaru tanpa perlu link baru.
  const akunFound = findRowByColumn_('AdminAkses', 'ID', tokenInfo.id);
  const namaTerkini = akunFound ? (akunFound.rowData.Nama || tokenInfo.nama) : tokenInfo.nama;
  const waTerkini = akunFound ? akunFound.rowData.WhatsApp : '';

  return successResponse_({
    scope: { role: tokenInfo.role, nama: namaTerkini, wa: waTerkini, scopeName: tokenInfo.scope },
    tahunAjaranAktifId: getActiveTahunAjaranId_(),
    tahunAjaranList: sheetToObjects_('TahunAjaran').map(function (r) { return { id: r.ID, label: r.NamaTahunAjaran }; }),
    prodiOptions: summary.prodiOptions,
    mahasiswa: summary.mahasiswa
  });
}

/**
 * INTI agregasi data mahasiswa (progres jam per-matkul, jumlah logbook
 * per status, kelengkapan dokumen, indikator "Perlu Perhatian", dst) --
 * diekstrak dari handleGetAdminFakultasData_ supaya bisa dipakai ULANG
 * oleh handleGetSuperAdminData_ (Admin Universitas, SuperAdmin.gs) TANPA
 * duplikasi ~150 baris logic yang sama. Menerima daftar baris Mahasiswa
 * yang SUDAH difilter oleh pemanggil (scope Koprodi/Fakultas, ATAU tanpa
 * filter sama sekali untuk Admin Universitas) -- fungsi ini sendiri
 * tidak tahu dan tidak peduli soal scope/otorisasi, murni agregasi data.
 *
 * Mengembalikan { mahasiswa: [...], prodiOptions: [...] }.
 */
function buildMahasiswaSummaryList_(mahasiswaRows) {
  if (mahasiswaRows.length === 0) {
    return { mahasiswa: [], prodiOptions: [] };
  }

  const nimList = mahasiswaRows.map(function (m) { return m.NIM; });

  // --- Muat semua tabel terkait sekaligus, dipecah per batch NIM ---
  // (lihat catatan sheetToObjectsByNimChunked_ di atas -- WAJIB dipecah
  // supaya aman dipakai di atas backend Supabase untuk fakultas besar)
  const mpRows = sheetToObjectsByNimChunked_('MahasiswaProgram', nimList);
  const mkRows = sheetToObjectsByNimChunked_('MkRekognisi', nimList);
  const logbookRows = sheetToObjectsByNimChunked_('Logbook', nimList);
  const laporanRows = sheetToObjectsByNimChunked_('Laporan', nimList);
  const pembimbingRows = sheetToObjectsByNimChunked_('Pembimbing', nimList);
  const dokumenRows = sheetToObjectsByNimChunked_('DokumenPendukung', nimList);
  const programRows = sheetToObjects_('Program');
  const mentorRows = sheetToObjects_('Mentor');
  const dosenRows = sheetToObjects_('Dosen');

  const programById = {};
  programRows.forEach(function (p) { programById[p.ID] = p; });
  const mentorByEmail = {};
  mentorRows.forEach(function (m) { mentorByEmail[m.Email] = m; });
  const dosenByNuptk = {};
  dosenRows.forEach(function (d) { dosenByNuptk[d.NUPTK] = d; });

  const mpByNim = {};
  mpRows.forEach(function (r) { mpByNim[r.NIM] = r; }); // baris terakhir menang
  const pembimbingByNim = {};
  pembimbingRows.forEach(function (r) { pembimbingByNim[r.NIM] = r; });
  const laporanByNim = {};
  laporanRows.forEach(function (r) { laporanByNim[r.NIM] = r; });
  const dokumenByNim = {};
  dokumenRows.forEach(function (r) { dokumenByNim[r.NIM] = r; }); // simplifikasi: baris terakhir per NIM

  // Jam tercapai PER MATAKULIAH (bukan cuma total), dari PemetaanMatkul
  // logbook yang statusnya BUKAN 'Draf' -- pola identik dgn mkProgress
  // di DashboardView.jsx supaya angkanya konsisten.
  const hoursByMkId = {};
  const logbookCountByNim = {}; // { total, disetujui, pending, revisi, draft }
  const lastLogbookDateByNim = {};

  logbookRows.forEach(function (r) {
    const status = r.Status || '';
    const nim = r.NIM;

    if (!logbookCountByNim[nim]) {
      logbookCountByNim[nim] = { total: 0, disetujui: 0, pending: 0, revisi: 0, draft: 0 };
    }
    logbookCountByNim[nim].total += 1;
    if (status === 'Disetujui') logbookCountByNim[nim].disetujui += 1;
    else if (status.indexOf('Menunggu') === 0) logbookCountByNim[nim].pending += 1;
    else if (status.indexOf('Revisi') === 0) logbookCountByNim[nim].revisi += 1;
    else if (status === 'Draf') logbookCountByNim[nim].draft += 1;

    if (r.Tanggal) {
      const prevDate = lastLogbookDateByNim[nim];
      if (!prevDate || new Date(r.Tanggal) > new Date(prevDate)) {
        lastLogbookDateByNim[nim] = r.Tanggal;
      }
    }

    if (status !== 'Draf') {
      let pemetaan = [];
      try { pemetaan = r.PemetaanMatkul ? JSON.parse(r.PemetaanMatkul) : []; } catch (e) { pemetaan = []; }
      pemetaan.forEach(function (p) {
        const jam = Number(p.jam) || 0;
        hoursByMkId[p.mkId] = (hoursByMkId[p.mkId] || 0) + jam;
      });
    }
  });

  const mkByNim = {};
  mkRows.forEach(function (r) {
    if (!mkByNim[r.NIM]) mkByNim[r.NIM] = [];
    mkByNim[r.NIM].push(r);
  });

  const prodiSet = {};

  const mahasiswa = mahasiswaRows.map(function (m) {
    const nim = m.NIM;
    prodiSet[m.Prodi] = true;

    const mp = mpByNim[nim] || null;
    const program = mp && mp.ProgramID ? programById[mp.ProgramID] : null;
    const pembimbing = pembimbingByNim[nim] || null;
    const mentor = pembimbing && pembimbing.MentorEmail ? mentorByEmail[pembimbing.MentorEmail] : null;
    const dosen = pembimbing && pembimbing.DosenNUPTK ? dosenByNuptk[pembimbing.DosenNUPTK] : null;
    const laporan = laporanByNim[nim] || null;
    const dokumen = dokumenByNim[nim] || null;

    const mkListRaw = mkByNim[nim] || [];
    const mataKuliah = mkListRaw.map(function (mk) {
      const targetHours = (parseInt(mk.SKS, 10) || 0) * 45;
      const currentHours = hoursByMkId[mk.ID] || 0;
      const percentage = targetHours > 0 ? Math.min(100, Math.round((currentHours / targetHours) * 100)) : 0;
      return { id: mk.ID, kode: mk.KodeMK, nama: mk.NamaMatakuliah, sks: mk.SKS, targetHours: targetHours, currentHours: currentHours, percentage: percentage };
    });
    const targetHours = mataKuliah.reduce(function (acc, mk) { return acc + mk.targetHours; }, 0);
    const currentHours = mataKuliah.reduce(function (acc, mk) { return acc + mk.currentHours; }, 0);
    const progressPercentage = targetHours > 0 ? Math.min(100, Math.round((currentHours / targetHours) * 100)) : 0;

    const timeProgress = computeTimeProgress_(mp ? mp.TanggalMulaiTugas : '', mp ? mp.TanggalSelesaiTugas : '');
    const isAtRisk = timeProgress.timePercentage !== null && progressPercentage < timeProgress.timePercentage;

    const dokumenJenis = ['suratTugas', 'skDpl', 'kerjasama', 'rps', 'krs'];
    const dokumenKolom = { suratTugas: 'LinkSuratTugas', skDpl: 'LinkSkDpl', kerjasama: 'LinkKerjasama', rps: 'LinkRps', krs: 'LinkKrs' };
    const dokumenObj = {};
    let dokumenLengkap = 0;
    dokumenJenis.forEach(function (jenis) {
      const val = dokumen ? (dokumen[dokumenKolom[jenis]] || '') : '';
      dokumenObj[jenis] = val;
      if (val) dokumenLengkap += 1;
    });

    return {
      nim: nim,
      nama: m.Nama,
      wa: m.WhatsApp,
      email: m.Email,
      prodi: m.Prodi,
      fakultas: m.Fakultas,
      jenisProgram: program ? program.JenisProgram : '',
      namaProgram: program ? program.NamaProgram : '',
      mitra: mp ? mp.Mitra : '',
      lokasi: mp ? mp.Lokasi : '',
      tglAwal: mp ? mp.TanggalMulaiTugas : '',
      tglAkhir: mp ? mp.TanggalSelesaiTugas : '',
      mentorNama: mentor ? mentor.Nama : '',
      mentorWa: mentor ? mentor.WhatsApp : '',
      mentorEmail: mentor ? mentor.Email : '',
      dplNama: dosen ? dosen.Nama : '',
      dplNuptk: dosen ? dosen.NUPTK : '',
      dplWa: dosen ? dosen.WhatsApp : '',
      dplEmail: dosen ? dosen.Email : '',
      mataKuliah: mataKuliah,
      targetHours: targetHours,
      currentHours: currentHours,
      progressPercentage: progressPercentage,
      timePercentage: timeProgress.timePercentage,
      daysRemaining: timeProgress.daysRemaining,
      isAtRisk: isAtRisk,
      logbookCount: logbookCountByNim[nim] || { total: 0, disetujui: 0, pending: 0, revisi: 0, draft: 0 },
      lastLogbookDate: lastLogbookDateByNim[nim] || '',
      statusLaporan: laporan ? laporan.Status : 'Belum Disubmit',
      laporanFileLink: laporan ? laporan.FileLink : '',
      dokumen: dokumenObj,
      dokumenLengkap: dokumenLengkap
    };
  });

  return {
    mahasiswa: mahasiswa,
    prodiOptions: Object.keys(prodiSet).sort(function (a, b) { return a.localeCompare(b, 'id'); })
  };
}

// ===================================================================
// HANDLER: DETAIL 1 MAHASISWA (drill-down, dipanggil saat kartu di-tap)
// ===================================================================

/**
 * GET ?action=getMahasiswaDetailForAdmin&nim=...&token=...
 * Reuse buildProfileObject_/buildLogbooksList_/buildLaporanObject_ yang
 * SUDAH ADA di Api.gs (satu project Apps Script = shared global scope
 * antar file .gs, jadi ini aman dipanggil dari sini).
 */
function handleGetMahasiswaDetailForAdmin_(params) {
  const nim = params.nim;
  if (!nim) return errorResponse_('NIM wajib diisi.', 'VALIDATION');

  const tokenInfo = verifyAnyAdminToken_(params.token);
  if (!tokenInfo.valid) {
    return errorResponse_('Link akses tidak valid atau sudah tidak berlaku: ' + tokenInfo.reason, 'INVALID_TOKEN');
  }

  const mhsFound = findRowByColumn_('Mahasiswa', 'NIM', nim);
  if (!mhsFound) return errorResponse_('Mahasiswa tidak ditemukan.', 'NOT_FOUND');

  // Admin Universitas tidak dibatasi scope apa pun -- bisa lihat semua
  // mahasiswa. Koprodi/Admin Fakultas tetap dibatasi seperti sebelumnya.
  if (tokenInfo.role !== 'admin_universitas') {
    const scopeValue = tokenInfo.role === 'koprodi' ? mhsFound.rowData.Prodi : mhsFound.rowData.Fakultas;
    if (scopeValue !== tokenInfo.scope) {
      return errorResponse_('Mahasiswa ini di luar cakupan akses Anda.', 'FORBIDDEN');
    }
  }

  const profile = buildProfileObject_(nim);
  const logbooks = buildLogbooksList_(nim);
  const laporan = buildLaporanObject_(nim);

  const mkProgress = (profile.mataKuliah || []).map(function (mk) {
    const targetHours = (parseInt(mk.sks, 10) || 0) * 45;
    const currentHours = logbooks.reduce(function (total, lb) {
      if (lb.status === 'Draf') return total;
      const mapped = (lb.pemetaanMk || []).find(function (p) { return p.mkId === mk.id; });
      return total + (mapped ? Number(mapped.jam) : 0);
    }, 0);
    const percentage = targetHours > 0 ? Math.min(100, Math.round((currentHours / targetHours) * 100)) : 0;
    return { id: mk.id, kode: mk.kode, nama: mk.nama, sks: mk.sks, targetHours: targetHours, currentHours: currentHours, percentage: percentage };
  });

  return successResponse_({
    profile: profile,
    mkProgress: mkProgress,
    logbooks: logbooks,
    laporan: laporan
  });
}

// ===================================================================
// EDIT PROFIL SENDIRI (Koprodi & Admin Fakultas) + MANAJEMEN KOPRODI
// OLEH ADMIN FAKULTAS
// ===================================================================

/**
 * POST { action: 'adminSelfUpdateProfile', token, nama, wa }
 *
 * Koprodi ATAU Admin Fakultas mengedit Nama & WhatsApp akun MEREKA
 * SENDIRI. ID baris yang diedit diambil dari tokenInfo.id (hasil parse
 * token), BUKAN dari body -- supaya endpoint ini secara struktural
 * TIDAK BISA dipakai untuk mengedit akun orang lain, apa pun yang
 * dikirim di body.
 */
function handleAdminSelfUpdateProfile_(body) {
  const tokenInfo = verifyAdminAksesToken_(body.token);
  if (!tokenInfo.valid) {
    return errorResponse_('Link akses tidak valid atau sudah tidak berlaku: ' + tokenInfo.reason, 'INVALID_TOKEN');
  }

  const nama = body.nama ? String(body.nama).trim() : '';
  if (!nama) return errorResponse_('Nama wajib diisi.', 'VALIDATION');

  const found = findRowByColumn_('AdminAkses', 'ID', tokenInfo.id);
  if (!found) return errorResponse_('Akun tidak ditemukan.', 'NOT_FOUND');

  const payload = { Nama: nama };
  if (body.wa !== undefined) payload.WhatsApp = String(body.wa).trim();

  updateObjectRow_('AdminAkses', found.rowNumber, payload);

  const updated = findRowByColumn_('AdminAkses', 'ID', tokenInfo.id);
  return successResponse_(
    { id: tokenInfo.id, nama: updated.rowData.Nama, wa: updated.rowData.WhatsApp },
    'Profil berhasil diperbarui.'
  );
}

/**
 * GET ?action=adminFakultasGetKoprodiList&token=...
 *
 * Daftar akun Koprodi (AdminAkses role='koprodi') yang program studinya
 * (Scope) berada DI BAWAH fakultas token ini -- dicocokkan lewat tabel
 * "Prodi" (NamaProdi -> NamaFakultas), BUKAN dengan menebak pola nama.
 * HANYA role admin_fakultas yang boleh memanggil ini; Koprodi tidak
 * berwenang melihat daftar Koprodi lain.
 */
function handleAdminFakultasGetKoprodiList_(params) {
  const tokenInfo = verifyAdminAksesToken_(params.token);
  if (!tokenInfo.valid) {
    return errorResponse_('Link akses tidak valid atau sudah tidak berlaku: ' + tokenInfo.reason, 'INVALID_TOKEN');
  }
  if (tokenInfo.role !== 'admin_fakultas') {
    return errorResponse_('Hanya Admin Fakultas yang bisa melihat daftar Koprodi.', 'FORBIDDEN');
  }

  const prodiRows = sheetToObjectsFiltered_('Prodi', [eqFilter_('NamaFakultas', tokenInfo.scope)]);
  const prodiNamesInFakultas = {};
  prodiRows.forEach(function (p) { prodiNamesInFakultas[p.NamaProdi] = true; });

  const allKoprodi = sheetToObjectsFiltered_('AdminAkses', [eqFilter_('Role', 'koprodi')]);
  const scoped = allKoprodi.filter(function (r) { return prodiNamesInFakultas[r.Scope]; });

  const result = scoped.map(function (r) {
    return { id: r.ID, nama: r.Nama, prodi: r.Scope, wa: r.WhatsApp, dibuatPada: r.DibuatPada };
  }).sort(function (a, b) { return (a.nama || '').localeCompare(b.nama || '', 'id'); });

  return successResponse_(result);
}

/**
 * POST { action: 'adminFakultasUpdateKoprodi', token, id, nama, wa }
 *
 * Admin Fakultas mengedit Nama & WA SATU akun Koprodi -- DIVERIFIKASI
 * ULANG di sini bahwa Koprodi tsb memang berada di bawah fakultas token
 * ini (lewat tabel Prodi), supaya Admin Fakultas A tidak bisa mengedit
 * Koprodi milik Fakultas B hanya dengan menebak/mengetahui ID-nya.
 */
function handleAdminFakultasUpdateKoprodi_(body) {
  const tokenInfo = verifyAdminAksesToken_(body.token);
  if (!tokenInfo.valid) {
    return errorResponse_('Link akses tidak valid atau sudah tidak berlaku: ' + tokenInfo.reason, 'INVALID_TOKEN');
  }
  if (tokenInfo.role !== 'admin_fakultas') {
    return errorResponse_('Hanya Admin Fakultas yang bisa mengedit data Koprodi.', 'FORBIDDEN');
  }
  if (!body.id) return errorResponse_('ID Koprodi wajib diisi.', 'VALIDATION');

  const found = findRowByColumn_('AdminAkses', 'ID', body.id);
  if (!found) return errorResponse_('Akun Koprodi tidak ditemukan.', 'NOT_FOUND');
  if (found.rowData.Role !== 'koprodi') {
    return errorResponse_('Akun ini bukan akun Koprodi.', 'FORBIDDEN');
  }

  const prodiMatch = sheetToObjectsFiltered_('Prodi', [
    eqFilter_('NamaProdi', found.rowData.Scope),
    eqFilter_('NamaFakultas', tokenInfo.scope)
  ]);
  if (prodiMatch.length === 0) {
    return errorResponse_('Koprodi ini bukan bagian dari fakultas Anda.', 'FORBIDDEN');
  }

  const nama = body.nama ? String(body.nama).trim() : '';
  if (!nama) return errorResponse_('Nama wajib diisi.', 'VALIDATION');

  const payload = { Nama: nama };
  if (body.wa !== undefined) payload.WhatsApp = String(body.wa).trim();

  updateObjectRow_('AdminAkses', found.rowNumber, payload);

  const updated = findRowByColumn_('AdminAkses', 'ID', body.id);
  return successResponse_(
    { id: body.id, nama: updated.rowData.Nama, wa: updated.rowData.WhatsApp, prodi: updated.rowData.Scope },
    'Data Koprodi berhasil diperbarui.'
  );
}

// ===================================================================
// KELOLA DATA DOSEN (tabel referensi "datadosen") -- KHUSUS Admin
// Fakultas. BEDA dari tabel "Dosen" (operasional, terisi otomatis
// begitu mahasiswa memilih DPL saat saveProfile) -- "datadosen" murni
// daftar referensi untuk pencarian nama di form profil mahasiswa,
// TIDAK direferensikan tabel lain manapun sebagai foreign key, jadi
// NUPTK di sini AMAN diedit bebas (beda dari NUPTK di tabel "Dosen"
// yang jadi kunci relasi Pembimbing).
//
// Baca (list) TIDAK lewat sini -- frontend membaca "datadosen" LANGSUNG
// dari Supabase pakai anon key (lihat supabaseClient.js/api.js,
// RLS baca-publik di enable_public_read_rls.sql). Cuma tulis (tambah/
// edit) yang lewat GAS, supaya ada validasi & kontrol otorisasi (hanya
// admin_fakultas) sebelum data berubah. SENGAJA TIDAK ADA fungsi hapus.
// ===================================================================

/**
 * POST { action: 'adminFakultasAddDosen', token, nama, nuptk, wa?, email? }
 */
function handleAdminFakultasAddDosen_(body) {
  const tokenInfo = verifyAdminAksesToken_(body.token);
  if (!tokenInfo.valid) {
    return errorResponse_('Link akses tidak valid atau sudah tidak berlaku: ' + tokenInfo.reason, 'INVALID_TOKEN');
  }
  if (tokenInfo.role !== 'admin_fakultas') {
    return errorResponse_('Hanya Admin Fakultas yang bisa menambah data dosen.', 'FORBIDDEN');
  }

  const nama = body.nama ? String(body.nama).trim() : '';
  const nuptk = body.nuptk ? String(body.nuptk).trim() : '';
  if (!nama || !nuptk) return errorResponse_('Nama dan NUPTK wajib diisi.', 'VALIDATION');

  const existing = findRowByColumn_('datadosen', 'nuptk', nuptk);
  if (existing) return errorResponse_('NUPTK ini sudah terdaftar di data dosen.', 'ALREADY_EXISTS');

  appendObjectRow_('datadosen', {
    nuptk: nuptk,
    nama_dosen: nama,
    wa: body.wa ? String(body.wa).trim() : '',
    email: body.email ? String(body.email).trim() : ''
  });

  return successResponse_(null, 'Data dosen berhasil ditambahkan.');
}

/**
 * POST { action: 'adminFakultasUpdateDosenReferensi', token, id, nama, nuptk, wa?, email? }
 */
function handleAdminFakultasUpdateDosenReferensi_(body) {
  const tokenInfo = verifyAdminAksesToken_(body.token);
  if (!tokenInfo.valid) {
    return errorResponse_('Link akses tidak valid atau sudah tidak berlaku: ' + tokenInfo.reason, 'INVALID_TOKEN');
  }
  if (tokenInfo.role !== 'admin_fakultas') {
    return errorResponse_('Hanya Admin Fakultas yang bisa mengedit data dosen.', 'FORBIDDEN');
  }
  if (!body.id) return errorResponse_('ID wajib diisi.', 'VALIDATION');

  const found = findRowByColumn_('datadosen', 'id', body.id);
  if (!found) return errorResponse_('Data dosen tidak ditemukan.', 'NOT_FOUND');

  const nama = body.nama ? String(body.nama).trim() : '';
  const nuptk = body.nuptk ? String(body.nuptk).trim() : '';
  if (!nama || !nuptk) return errorResponse_('Nama dan NUPTK wajib diisi.', 'VALIDATION');

  // Kalau NUPTK diubah, pastikan tidak bentrok dengan baris LAIN yang
  // sudah pakai NUPTK itu (selain baris ini sendiri).
  if (nuptk !== found.rowData.nuptk) {
    const clash = findRowByColumn_('datadosen', 'nuptk', nuptk);
    if (clash) return errorResponse_('NUPTK ini sudah dipakai data dosen lain.', 'ALREADY_EXISTS');
  }

  updateObjectRow_('datadosen', found.rowNumber, {
    nama_dosen: nama,
    nuptk: nuptk,
    wa: body.wa !== undefined ? String(body.wa).trim() : found.rowData.wa,
    email: body.email !== undefined ? String(body.email).trim() : found.rowData.email
  });

  return successResponse_(null, 'Data dosen berhasil diperbarui.');
}

// ===================================================================
// DAFTAR ACTION YANG WAJIB DITAMBAHKAN KE Api.gs
// ===================================================================
//
// doPost -- tambahkan case berikut (SEBELUM baris `default:`):
//
//   case 'adminSelfUpdateProfile':
//     return handleAdminSelfUpdateProfile_(body);
//   case 'adminFakultasUpdateKoprodi':
//     return handleAdminFakultasUpdateKoprodi_(body);
//   case 'adminFakultasAddDosen':
//     return handleAdminFakultasAddDosen_(body);
//   case 'adminFakultasUpdateDosenReferensi':
//     return handleAdminFakultasUpdateDosenReferensi_(body);
//
// doGet -- tambahkan case berikut (SEBELUM baris `default:`):
//
//   case 'adminFakultasGetKoprodiList':
//     return handleAdminFakultasGetKoprodiList_(e.parameter);
//
// ===================================================================