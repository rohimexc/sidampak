/**
 * ===================================================================
 * SIDAMPAK - Supabase.gs
 * ===================================================================
 * Pengganti bagian "lapisan Sheets" di Utils.gs lama. Fungsi-fungsi di
 * bawah ini punya NAMA & SIGNATURE SAMA PERSIS dengan versi Sheets-nya:
 *
 *    sheetToObjects_(table)
 *    findRowByColumn_(table, column, value) -> { rowNumber, rowData } | null
 *    appendObjectRow_(table, obj)
 *    updateObjectRow_(table, rowNumber, payload)
 *    deleteRow_(table, rowNumber)
 *    clearSheetCache_(table)
 *
 * ...supaya SELURUH logic bisnis di Api.gs (upsert profil, rekognisi
 * MK, dokumen pendukung, reviewer, dst) TIDAK PERLU diubah sama sekali.
 * "rowNumber" sekarang secara semantik adalah NILAI PRIMARY KEY (mis.
 * NIM, ID, Email, NUPTK) — bukan lagi nomor baris literal — tapi karena
 * Api.gs selalu memperlakukannya sebagai token opaque (diterima dari
 * findRowByColumn_, lalu dioper balik ke updateObjectRow_/deleteRow_),
 * penggantian ini transparan.
 *
 * SATU pengecualian: fungsi replaceMkRekognisi_ di Api.gs memanggil
 * getCachedSheet_() + sheet.deleteRow() secara LANGSUNG (bukan lewat
 * deleteRow_()), karena itu API asli Google Sheets. Ini TIDAK bisa
 * diterjemahkan otomatis — lihat 03_PATCH_Api.gs.md untuk versi yang
 * sudah disesuaikan (tinggal copy-paste, hanya 1 fungsi).
 *
 * SETUP (jalankan SEKALI dari editor Apps Script):
 *   setupSupabaseCredentials_('https://xxxxx.supabase.co', 'SERVICE_ROLE_KEY_DISINI');
 *
 * PENTING: pakai service_role key (bukan anon key) supaya bisa
 * baca/tulis penuh tanpa policy RLS. Key ini HANYA boleh ada di sini
 * (Script Properties, server-side) — JANGAN PERNAH ditaruh di kode
 * React/frontend.
 *
 * ===================================================================
 * CATATAN PERFORMA/KUOTA (ditambahkan setelah insiden "Layanan terlalu
 * sering diminta di hari yang sama: urlfetch" -- kuota harian
 * UrlFetchApp akun Google habis)
 * ===================================================================
 * SETIAP baca (sheetToObjects_/sheetToObjectsFiltered_) = SATU
 * panggilan UrlFetchApp ke PostgREST Supabase. Untuk endpoint yang
 * mengagregasi banyak mahasiswa (mis. getSuperAdminData tanpa filter,
 * getAdminFakultasData untuk fakultas besar), satu request HTTP dari
 * React bisa memicu PULUHAN panggilan urlfetch sekaligus (6 tabel x
 * beberapa chunk NIM). Dikalikan banyak pengguna dalam sehari, kuota
 * harian (~20.000 untuk akun Gmail biasa, lebih tinggi untuk Google
 * Workspace) bisa habis.
 *
 * DUA mitigasi diterapkan di bawah:
 * 1. Cache LINTAS-REQUEST lewat CacheService (lihat supabaseRequestCached_)
 *    -- BEDA dari __sbCache_ yang cuma hidup selama SATU eksekusi.
 *    CacheService adalah layanan internal Google yang TIDAK memakai
 *    UrlFetchApp sama sekali -- jadi cache hit di sini benar-benar
 *    memotong kuota, bukan cuma mempercepat. TTL pendek (lihat
 *    CROSS_REQUEST_CACHE_TTL_SEC_) supaya data tidak pernah basi lama.
 * 2. NIM_CHUNK_SIZE_ di AdminFakultas.gs diperbesar (80 -> 200) supaya
 *    query yang mengagregasi banyak mahasiswa butuh lebih sedikit
 *    chunk, artinya lebih sedikit panggilan urlfetch per request.
 *
 * ---------------------------------------------------------------------
 * PERBAIKAN (bug "data basi sampai 5 menit setelah tulis, termasuk
 * item yang baru dihapus 'muncul lagi'"):
 * ---------------------------------------------------------------------
 * clearSheetCache_ SEBELUMNYA cuma menghapus __sbCache_ (cache
 * per-eksekusi) -- TIDAK PERNAH menyentuh entri CacheService (cache
 * lintas-request) yang dibuat supabaseRequestCached_. Akibatnya, SETIAP
 * tulisan (create/update/delete) diikuti baca APA PUN yang kebetulan
 * masih kena entri CacheService lama (dari request/pengguna/perangkat
 * LAIN sekalipun, sampai 5 menit ke belakang) akan mengembalikan data
 * SEBELUM tulisan itu terjadi -- termasuk item yang baru saja dihapus
 * kelihatan "masih ada"/"muncul lagi".
 *
 * Sekarang dipakai skema VERSIONED CACHE KEY per tabel: setiap
 * clearSheetCache_(table) menaikkan angka versi tabel itu di
 * CacheService (bumpTableCacheVersion_). Versi ini ikut dianyam ke
 * dalam cache key setiap baca (cacheKeyForRead_) -- begitu versi naik,
 * SEMUA entri CacheService lama untuk tabel itu otomatis tidak pernah
 * ke-hit lagi (kadaluarsa dengan sendirinya lewat TTL, tidak perlu
 * dihapus satu-satu -- memang tidak mungkin dienumerasi lintas
 * eksekusi, seperti dicatat di komentar supabaseRequestCached_).
 *
 * ---------------------------------------------------------------------
 * PERBAIKAN (bug "Limit Exceeded: URL Fetch URL Length" di tab Logbook
 * & Laporan Admin Universitas):
 * ---------------------------------------------------------------------
 * handleGetSuperAdminLogbookList_/handleGetSuperAdminLaporanList_ (di
 * SuperAdmin.gs) SEBELUMNYA menarik SEMUA mahasiswa yang cocok filter
 * fakultas/prodi/tahun ajaran sekaligus, lalu membangun SATU (atau
 * beberapa chunk) filter "NIM=in.(nim1,nim2,...)" untuk semuanya --
 * untuk fakultas besar, filter IN(...) itu SENDIRI (bahkan sudah
 * di-chunk) bisa melebihi batas panjang URL yang diizinkan
 * UrlFetchApp.
 *
 * Fungsi sheetToObjectsPaginatedRaw_ di bawah ini menambahkan PAGINASI
 * SERVER-SIDE asli (OFFSET/LIMIT lewat header Range PostgREST, TOTAL
 * lewat header Content-Range) yang dipakai kedua handler di atas untuk
 * memaginasi di level MAHASISWA (bukan di level baris Logbook/Laporan)
 * -- lihat komentar lengkap di SuperAdmin.gs. Karena jumlah mahasiswa
 * per halaman dibatasi (ADMIN_LIST_MAX_PAGE_SIZE_ = 50 di SuperAdmin.gs),
 * IN-filter NIM ke Logbook/Laporan sesudahnya PASTI kecil, tidak
 * pernah kena limit URL lagi berapa pun total mahasiswa yang cocok
 * filter.
 * ===================================================================
 */

// ---------------------------------------------------------------------
// KONFIGURASI
// ---------------------------------------------------------------------
function setupSupabaseCredentials_(url, serviceRoleKey) {
  PropertiesService.getScriptProperties().setProperties({
    SUPABASE_URL: url.replace(/\/+$/, ''), // buang trailing slash kalau ada
    SUPABASE_SERVICE_KEY: serviceRoleKey
  });
  Logger.log('Kredensial Supabase tersimpan.');
}

function getSupabaseConfig_() {
  const props = PropertiesService.getScriptProperties();
  const url = props.getProperty('SUPABASE_URL');
  const key = props.getProperty('SUPABASE_SERVICE_KEY');
  if (!url || !key) {
    throw new Error('Supabase belum dikonfigurasi. Jalankan setupSupabaseCredentials_(url, serviceRoleKey) dari editor terlebih dahulu.');
  }
  return { url: url, key: key };
}

// ---------------------------------------------------------------------
// PEMETAAN PRIMARY KEY per tabel (dipakai findRowByColumn_/update/delete)
// ---------------------------------------------------------------------
const TABLE_PK_ = {
  Mahasiswa: 'NIM',
  Program: 'ID',
  MahasiswaProgram: 'ID',
  MkRekognisi: 'ID',
  DokumenPendukung: 'ID',
  Mentor: 'Email',
  Dosen: 'NUPTK',
  Pembimbing: 'ID',
  Logbook: 'ID',
  Laporan: 'ID',
  Fakultas: 'ID',   // <-- diubah dari 'NamaFakultas'
  Prodi: 'ID',      // <-- diubah dari 'NamaProdi'
  TahunAjaran: 'ID',
  datadosen: 'id'   // <-- BEDA konvensi: huruf kecil, tabel referensi dosen (bukan tabel "Dosen" operasional)
};

function getPrimaryKeyColumn_(table) {
  return TABLE_PK_[table] || 'ID';
}

// ---------------------------------------------------------------------
// REQUEST DASAR ke PostgREST (REST API bawaan Supabase) -- SELALU
// memakai UrlFetchApp, SELALU masuk hitungan kuota urlfetch/hari. Untuk
// GET, PREFER memanggil lewat supabaseRequestCached_ (di bawah) alih-
// alih fungsi ini langsung, supaya bisa memotong kuota lewat CacheService.
// ---------------------------------------------------------------------
function supabaseRequest_(method, table, options) {
  options = options || {};
  const cfg = getSupabaseConfig_();

  let url = cfg.url + '/rest/v1/' + encodeURIComponent(table);
  const query = [];
  query.push('select=' + encodeURIComponent(options.select || '*'));
  if (options.filters) options.filters.forEach(function (f) { query.push(f); });
  if (options.order) query.push('order=' + encodeURIComponent(options.order));
  if (query.length) url += '?' + query.join('&');

  const params = {
    method: method,
    headers: {
      apikey: cfg.key,
      Authorization: 'Bearer ' + cfg.key,
      'Content-Type': 'application/json',
      Prefer: options.prefer || 'return=representation'
    },
    muteHttpExceptions: true
  };
  if (options.body !== undefined) params.payload = JSON.stringify(options.body);

  const res = UrlFetchApp.fetch(url, params);
  const code = res.getResponseCode();
  const text = res.getContentText();

  if (code >= 400) {
    throw new Error('Supabase error (' + code + ') pada tabel "' + table + '": ' + text);
  }
  return text ? JSON.parse(text) : null;
}

// ---------------------------------------------------------------------
// VERSI CACHE per tabel (CacheService) -- lihat catatan "PERBAIKAN" di
// kepala file. Dipakai untuk membuat SEMUA cache key GET lama untuk
// suatu tabel "tidak pernah ke-hit lagi" begitu tabel itu ditulis,
// tanpa perlu tahu/enumerasi kombinasi filter apa saja yang pernah
// di-cache (CacheService tidak punya operasi semacam itu).
// ---------------------------------------------------------------------
function getTableCacheVersion_(table) {
  const cache = CacheService.getScriptCache();
  let v = null;
  try { v = cache.get('sbver_' + table); } catch (e) { v = null; }
  return v ? parseInt(v, 10) : 0;
}

function bumpTableCacheVersion_(table) {
  const cache = CacheService.getScriptCache();
  const next = getTableCacheVersion_(table) + 1;
  try {
    // TTL maksimum CacheService (6 jam) -- jauh lebih panjang dari
    // CROSS_REQUEST_CACHE_TTL_SEC_ (5 menit) yang dipakai entri data,
    // supaya angka versi ini TIDAK PERNAH kadaluarsa/reset ke 0 lebih
    // cepat daripada entri cache lama yang sedang coba di-"kalahkan"
    // sudah kadaluarsa duluan lewat TTL-nya sendiri.
    cache.put('sbver_' + table, String(next), 21600);
  } catch (e) {
    // Gagal menaikkan versi (CacheService bermasalah) TIDAK BOLEH
    // menggagalkan operasi tulis yang sesungguhnya -- data di Supabase
    // sudah benar, ini cuma lapisan cache. Cache lama untuk tabel ini
    // paling lama basi CROSS_REQUEST_CACHE_TTL_SEC_ (5 menit) seperti
    // sebelum ada mekanisme versi ini, bukan basi permanen.
  }
  return next;
}

// ---------------------------------------------------------------------
// CACHE LINTAS-REQUEST (CacheService) -- lihat "CATATAN PERFORMA/KUOTA"
// di kepala file. HANYA dipakai untuk GET (baca) -- tulis (POST/PATCH/
// DELETE) TIDAK PERNAH lewat sini, selalu langsung ke supabaseRequest_.
//
// TTL sengaja PENDEK (lihat CROSS_REQUEST_CACHE_TTL_SEC_) sebagai
// pengaman kedua -- pengaman UTAMA terhadap data basi sekarang skema
// versi per tabel di atas (bumpTableCacheVersion_/getTableCacheVersion_),
// dipanggil setiap ada tulisan lewat clearSheetCache_.
// ---------------------------------------------------------------------
const CROSS_REQUEST_CACHE_TTL_SEC_ = 5 * 60; // 5 menit
const CACHE_VALUE_MAX_BYTES_ = 95000; // CacheService membatasi ~100KB per key

// GANTI seluruh fungsi cacheKeyForRead_ di Supabase.gs dengan versi ini.
//
// SEBAB BUG LAMA: substring(0,40) pada base64EncodeWebSafe() memotong
// hasil encoding, BUKAN meng-hash-nya. Base64 dari string yang punya
// prefix sama panjang (mis. "Mahasiswa|v0|*|NIM=eq.") baru mulai
// merefleksikan bagian yang BEDA (NIM-nya) di akhir output -- dan bagian
// itu justru yang kepotong oleh substring(0,40). Akibatnya dua NIM yang
// mirip di depan tapi beda di ekor (G20118043 vs G20118044 -- sangat
// umum karena NIM biasanya berurutan) bisa menghasilkan cache key YANG
// SAMA, menyebabkan satu mahasiswa membaca data cache milik mahasiswa
// lain (login "sandi salah" palsu, "NIM tidak ditemukan" palsu, atau
// "NIM sudah terdaftar" palsu saat register).
//
// PERBAIKAN: pakai MD5 digest (Utilities.computeDigest) -- hash asli
// yang merepresentasikan SELURUH isi raw string, bukan cuma awalannya.
// Perbedaan sekecil apa pun di raw (termasuk di bagian akhir) akan
// menghasilkan hash yang benar-benar berbeda.
function cacheKeyForRead_(table, options) {
  const version = getTableCacheVersion_(table);
  const raw = table + '|v' + version + '|' + (options.select || '*') + '|' + (options.filters || []).join('&') + '|' + (options.order || '');

  const digestBytes = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, raw, Utilities.Charset.UTF_8);
  const hex = digestBytes.map(function (b) {
    // Byte di Apps Script bisa signed (-128..127) -- geser ke 0..255
    // dulu sebelum dikonversi ke hex, kalau tidak angka negatif akan
    // menghasilkan string hex yang salah/pendek.
    const unsigned = (b < 0) ? b + 256 : b;
    const h = unsigned.toString(16);
    return h.length === 1 ? '0' + h : h;
  }).join('');

  return 'sb_' + hex; // 32 karakter hex, jauh di bawah batas ~250 char CacheService, dan SELALU unik per raw yang berbeda
}

/**
 * Versi GET yang dicache lintas-request lewat CacheService. Dipakai
 * OLEH sheetToObjects_/sheetToObjectsFiltered_ di bawah -- jangan
 * dipanggil langsung dari Api.gs/AdminFakultas.gs/SuperAdmin.gs, itu
 * tetap harus lewat sheetToObjects_/sheetToObjectsFiltered_ seperti
 * biasa (supaya __sbCache_ per-request tetap konsisten).
 */
function supabaseRequestCached_(table, options) {
  const key = cacheKeyForRead_(table, options);
  const cache = CacheService.getScriptCache();

  let cached = null;
  try { cached = cache.get(key); } catch (e) { cached = null; } // CacheService gagal TIDAK BOLEH menggagalkan request

  if (cached !== null) {
    try {
      return JSON.parse(cached);
    } catch (e) {
      // Cache korup/tidak valid -- abaikan, lanjut fetch asli di bawah.
    }
  }

  const result = supabaseRequest_('GET', table, options);

  try {
    const serialized = JSON.stringify(result);
    if (serialized.length < CACHE_VALUE_MAX_BYTES_) {
      cache.put(key, serialized, CROSS_REQUEST_CACHE_TTL_SEC_);
    }
    // Hasil yang lebih besar dari batas TIDAK di-cache (bukan error) --
    // tetap dikembalikan apa adanya, cuma tidak menghemat kuota untuk
    // baca berikutnya. Ini WAJAR untuk endpoint universitas-penuh yang
    // memang datanya besar.
  } catch (e) {
    // Gagal menyimpan ke cache (mis. kuota CacheService penuh) TIDAK
    // BOLEH menggagalkan request -- data yang sudah didapat tetap valid.
  }

  return result;
}

// ---------------------------------------------------------------------
// CACHE PER-REQUEST — sama seperti versi Sheets: sekali dibaca dalam
// satu eksekusi doGet/doPost, dipakai ulang; otomatis invalid begitu
// ada tulisan (append/update/delete) ke tabel yang sama.
// ---------------------------------------------------------------------
var __sbCache_ = {};

function sheetToObjects_(table) {
  if (Object.prototype.hasOwnProperty.call(__sbCache_, table)) {
    return __sbCache_[table];
  }
  const rows = supabaseRequestCached_(table, { select: '*', order: getPrimaryKeyColumn_(table) + '.asc' }) || [];
  __sbCache_[table] = rows;
  return rows;
}

function clearSheetCache_(table) {
  Object.keys(__sbCache_).forEach(function (key) {
    if (key === table || key.indexOf(table + '::') === 0) {
      delete __sbCache_[key];
    }
  });
  // PENTING -- lihat catatan "PERBAIKAN" di kepala file. Tanpa baris
  // ini, cache lintas-request (CacheService) TIDAK PERNAH ikut
  // ter-invalidate saat ada tulisan, sehingga baca berikutnya oleh
  // SIAPA PUN (request/perangkat/pengguna manapun) bisa menampilkan
  // data basi sampai 5 menit -- termasuk baris yang baru saja dihapus
  // kelihatan "muncul lagi".
  bumpTableCacheVersion_(table);
}

/**
 * Sengaja dibuat melempar error kalau dipanggil — Supabase tidak punya
 * "objek Sheet" literal. Satu-satunya pemanggil lama (replaceMkRekognisi_
 * di Api.gs) sudah digantikan versi baru yang memakai deleteRow_, lihat
 * 03_PATCH_Api.gs.md. Kalau error ini muncul, berarti ada pemanggilan
 * getCachedSheet_ lain yang belum dipatch.
 */
function getCachedSheet_(table) {
  throw new Error('getCachedSheet_("' + table + '") tidak didukung di backend Supabase — gunakan deleteRow_/updateObjectRow_ sebagai gantinya.');
}

// ---------------------------------------------------------------------
// CRUD — signature identik dengan versi Sheets lama
// ---------------------------------------------------------------------

/**
 * findRowByColumn_(table, column, value)
 * -> { rowNumber, rowData } | null
 * "rowNumber" di sini adalah NILAI PRIMARY KEY tabel tsb (opaque token
 * untuk update/delete berikutnya), bukan literal nomor baris.
 */
function findRowByColumn_(table, column, value) {
  const rows = sheetToObjectsFiltered_(table, [eqFilter_(column, value)]);
  if (rows.length === 0) return null;
  const pkCol = getPrimaryKeyColumn_(table);
  return { rowNumber: rows[0][pkCol], rowData: rows[0] };
}

// Tulis (append/update/delete) SELALU langsung ke supabaseRequest_ --
// TIDAK PERNAH lewat cache CacheService (yang cuma untuk GET).
function appendObjectRow_(table, obj) {
  supabaseRequest_('POST', table, { body: [obj], prefer: 'return=minimal' });
  clearSheetCache_(table);
}

function updateObjectRow_(table, rowNumber, payload) {
  const pkCol = getPrimaryKeyColumn_(table);
  supabaseRequest_('PATCH', table, {
    filters: [pkCol + '=eq.' + encodeURIComponent(rowNumber)],
    body: payload,
    prefer: 'return=minimal'
  });
  clearSheetCache_(table);
}

function deleteRow_(table, rowNumber) {
  const pkCol = getPrimaryKeyColumn_(table);
  supabaseRequest_('DELETE', table, {
    filters: [pkCol + '=eq.' + encodeURIComponent(rowNumber)],
    prefer: 'return=minimal'
  });
  clearSheetCache_(table);
}

/**
 * Sisipkan/perbarui (upsert) banyak baris sekaligus berdasarkan primary
 * key tabel. Beda dari appendObjectRow_ (dipakai aplikasi, sengaja
 * strict insert-only), fungsi ini dipakai KHUSUS oleh Migration.gs
 * supaya migrasi idempotent -- aman dijalankan ulang kapan saja tanpa
 * error "duplicate key" untuk tabel yang sebagian datanya sudah masuk.
 */
function supabaseUpsertBatch_(table, rows) {
  if (!rows || rows.length === 0) return;
  supabaseRequest_('POST', table, {
    body: rows,
    prefer: 'resolution=merge-duplicates,return=minimal'
  });
  clearSheetCache_(table);
}

// ---------------------------------------------------------------------
// Tes cepat setelah setup — jalankan manual dari editor untuk pastikan
// koneksi & kredensial benar sebelum deploy ulang Web App.
// ---------------------------------------------------------------------
function testSupabaseConnection() {
  const result = sheetToObjects_('TahunAjaran');
  Logger.log('Berhasil konek. Jumlah baris TahunAjaran: ' + result.length);
  return result;
}

/**
 * Ambil baris dari Supabase dengan FILTER DI SISI SERVER (bukan
 * download semua lalu filter di Apps Script). Jauh lebih cepat untuk
 * tabel yang terus tumbuh (Logbook, MkRekognisi, MahasiswaProgram,
 * DokumenPendukung) karena hanya baris relevan yang ditransfer.
 *
 * filters: array string PostgREST, mis. ['NIM=eq.G20118043'] atau
 * ['NIM=eq.G20118043', 'ProgramID=eq.PRG-XXXX']. Gunakan helper
 * eqFilter_(column, value) di bawah supaya value ter-encode aman.
 *
 * Di-cache per-request seperti sheetToObjects_ (key dibedakan per
 * kombinasi tabel+filter), DAN SEKARANG JUGA lintas-request lewat
 * CacheService (lihat supabaseRequestCached_) -- otomatis invalid
 * dalam satu request begitu ada tulisan ke tabel tsb (clearSheetCache_),
 * dan otomatis kedaluwarsa lintas-request setelah CROSS_REQUEST_CACHE_TTL_SEC_
 * ATAU segera setelah versi tabel naik (bumpTableCacheVersion_), mana
 * yang lebih dulu.
 */
function sheetToObjectsFiltered_(table, filters) {
  const key = table + '::' + (filters || []).join('&');
  if (Object.prototype.hasOwnProperty.call(__sbCache_, key)) {
    return __sbCache_[key];
  }
  const rows = supabaseRequestCached_(table, { select: '*', filters: filters }) || [];
  __sbCache_[key] = rows;
  return rows;
}

/** Helper: bangun satu filter "kolom=eq.nilai" dengan encoding aman. */
function eqFilter_(column, value) {
  return column + '=eq.' + encodeURIComponent(value === undefined || value === null ? '' : value);
}

/** Helper: filter "kolom IN (v1,v2,...)" untuk ambil banyak nilai sekaligus. */
function inFilter_(column, values) {
  return column + '=in.(' + values.map(function (v) { return encodeURIComponent(v); }).join(',') + ')';
}

/**
 * Helper: filter OR ilike (case-insensitive "mengandung teks") di
 * beberapa kolom sekaligus -- dipakai kotak pencarian nama/NIM di
 * tab Data Mahasiswa Admin Universitas, supaya pencarian tetap
 * menjangkau SELURUH universitas (dieksekusi di server lewat
 * PostgREST), bukan cuma menyaring baris yang KEBETULAN sudah termuat
 * di halaman saat ini seperti pencarian client-side biasa.
 *
 * PostgREST memakai '*' sebagai singkatan URL-safe untuk '%' pada
 * operator ilike -- JANGAN encodeURIComponent tanda '*' itu sendiri
 * (akan merusak sintaksnya), hanya teks pencarian di dalamnya yang
 * di-encode.
 */
function orIlikeFilter_(columns, term) {
  // Buang karakter yang bermakna khusus dalam sintaks filter PostgREST
  // (tanda kurung & koma memisahkan kondisi OR) -- mencegah teks
  // pencarian yang kebetulan mengandung karakter ini merusak filter.
  const cleaned = String(term).replace(/[(),*]/g, '').trim();
  const parts = columns.map(function (col) {
    return col + '.ilike.*' + encodeURIComponent(cleaned) + '*';
  });
  return 'or=(' + parts.join(',') + ')';
}

// ---------------------------------------------------------------------
// PAGINASI SERVER-SIDE -- lihat catatan "PERBAIKAN (bug Limit Exceeded:
// URL Fetch URL Length)" di kepala file untuk latar belakang lengkap.
// ---------------------------------------------------------------------

/**
 * Ambil baris dari Supabase dengan FILTER + PAGINASI server-side
 * (OFFSET/LIMIT lewat header Range PostgREST) DAN total jumlah baris
 * yang cocok dengan filter (lewat header Content-Range, diminta via
 * Prefer: count=exact).
 *
 * BEDA dari sheetToObjectsFiltered_ (yang menarik SEMUA baris cocok
 * sekaligus dalam satu request, berpotensi kena "Limit Exceeded: URL
 * Fetch URL Length" kalau filternya sendiri panjang -- mis. IN-filter
 * NIM untuk ratusan mahasiswa) -- fungsi ini HANYA menarik `pageSize`
 * baris untuk halaman `page` (1-indexed). Request jadi berukuran
 * TETAP kecil, TIDAK PEDULI seberapa besar tabelnya atau seberapa
 * banyak baris yang cocok dengan filter.
 *
 * SENGAJA TIDAK di-cache (baik __sbCache_ maupun CacheService) --
 * kombinasi page/pageSize/filter yang berbeda-beda jarang ke-hit ulang
 * (tidak ekonomis untuk di-cache), dan endpoint admin di sini memang
 * sudah didesain selalu-fresh (lihat komentar getMahasiswaDetailForAdmin
 * di api.js, alasan yang sama).
 *
 * Return: { rows: [...], totalCount: number }
 * totalCount = jumlah TOTAL baris yang cocok dengan filter (bukan
 * cuma yang ada di halaman ini) -- dipakai frontend untuk menghitung
 * jumlah halaman.
 */
function sheetToObjectsPaginatedRaw_(table, filters, order, page, pageSize) {
  const cfg = getSupabaseConfig_();

  let url = cfg.url + '/rest/v1/' + encodeURIComponent(table);
  const query = ['select=' + encodeURIComponent('*')];
  (filters || []).forEach(function (f) { query.push(f); });
  if (order) query.push('order=' + encodeURIComponent(order));
  url += '?' + query.join('&');

  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  const params = {
    method: 'GET',
    headers: {
      apikey: cfg.key,
      Authorization: 'Bearer ' + cfg.key,
      'Content-Type': 'application/json',
      // count=exact membuat PostgREST menghitung TOTAL baris yang cocok
      // dengan filter (bukan cuma yang dikembalikan di halaman ini) dan
      // menaruhnya di header response Content-Range.
      Prefer: 'count=exact',
      Range: from + '-' + to,
      'Range-Unit': 'items'
    },
    muteHttpExceptions: true
  };

  const res = UrlFetchApp.fetch(url, params);
  const code = res.getResponseCode();
  const text = res.getContentText();

  // PostgREST membalas 206 (Partial Content) untuk request paginasi
  // yang berhasil -- BUKAN 200. Jangan anggap itu error.
  if (code >= 400) {
    throw new Error('Supabase error (' + code + ') pada tabel "' + table + '": ' + text);
  }

  const rows = text ? JSON.parse(text) : [];

  // Header Content-Range formatnya "0-19/243" (ada hasil) atau "*/0"
  // (tabel/filter kosong). Kalau header tidak terbaca karena alasan
  // apa pun, fallback ke rows.length supaya paginasi tetap berfungsi
  // (walau totalPages jadi tidak akurat) daripada melempar error.
  let totalCount = rows.length;
  try {
    const headers = res.getAllHeaders();
    const contentRange = headers['Content-Range'] || headers['content-range'];
    if (contentRange && contentRange.indexOf('/') !== -1) {
      const totalPart = contentRange.split('/')[1];
      if (totalPart && totalPart !== '*') totalCount = parseInt(totalPart, 10);
    }
  } catch (e) {
    // no-op -- fallback di atas sudah cukup
  }

  return { rows: rows, totalCount: totalCount };
}