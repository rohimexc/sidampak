/**
 * ===================================================================
 * SIDAMPAK - Sistem Informasi Dokumentasi Aktivitas Kampus Berdampak
 * Universitas Tadulako
 * ===================================================================
 * Utils.gs
 * Helper umum yang dipakai di seluruh project: ID generator, response
 * JSON, konfigurasi, token reviewer (magic link Mentor/DPL), dan
 * gateway WhatsApp.
 *
 * LAPISAN DATA (sheetToObjects_/findRowByColumn_/appendObjectRow_/
 * updateObjectRow_/deleteRow_/clearSheetCache_/getCachedSheet_) SUDAH
 * DIPINDAH SELURUHNYA ke Supabase.gs sejak migrasi ke Supabase --
 * SENGAJA TIDAK didefinisikan lagi di sini. Sebelumnya file ini
 * (versi Sheets API lama) mendefinisikan ulang fungsi dengan nama
 * PERSIS SAMA seperti Supabase.gs -- di satu project Apps Script, dua
 * definisi dengan nama sama membuat SALAH SATU menang secara diam-diam
 * tergantung urutan file (function declaration terakhir yang dimuat
 * yang berlaku untuk SELURUH project), berpotensi membalikkan sebagian
 * baca/tulis kembali ke Sheets API tanpa error yang jelas. Fungsi
 * "getCachedSheet_" di Supabase.gs sengaja throw error kalau terpanggil
 * -- itu jebakan untuk pemanggilan versi Sheets lama yang belum
 * dipindah; kalau error itu muncul di log, artinya ada bagian kode lain
 * yang masih memanggil API Sheets langsung dan perlu dipindah ke pola
 * Supabase (deleteRow_/updateObjectRow_/dst), BUKAN ditambal balik ke
 * sini.
 * ===================================================================
 */

// ID Spreadsheet & Folder Root Drive disimpan di Script Properties
// supaya tidak hardcode dan mudah dipindah environment (dev/prod).
function getConfig_(key) {
  const props = PropertiesService.getScriptProperties();
  const val = props.getProperty(key);
  if (!val) {
    throw new Error('Konfigurasi "' + key + '" belum diset. Jalankan runProvisioning() dulu.');
  }
  return val;
}

function setConfig_(key, value) {
  PropertiesService.getScriptProperties().setProperty(key, value);
}

// Generator ID unik: PREFIX-timestampBase36-random4
function generateId_(prefix) {
  const ts = Date.now().toString(36).toUpperCase();
  const rnd = Math.random().toString(36).substring(2, 6).toUpperCase();
  return (prefix ? prefix + '-' : '') + ts + rnd;
}

// Format tanggal konsisten ke "yyyy-MM-dd" pada timezone WITA (+08:00)
function todayWita_() {
  return Utilities.formatDate(new Date(), 'Asia/Makassar', 'yyyy-MM-dd');
}

function nowIso_() {
  return new Date().toISOString();
}

// Bungkus hasil jadi JSON ContentService, dipakai oleh semua endpoint API.
function jsonResponse_(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function successResponse_(data, message) {
  return jsonResponse_({ ok: true, message: message || '', data: data });
}

function errorResponse_(message, code) {
  return jsonResponse_({ ok: false, message: message || 'Terjadi kesalahan.', code: code || 'ERROR' });
}

// ---------------------------------------------------------------------
// TOKEN REVIEWER (Magic Link Mentor/DPL)
//
// Format token: base64( "mentor:" + email + ":" + salt + ":" + signature )
//           atau base64( "dpl:" + nuptk + ":" + salt + ":" + signature )
// di mana signature = HMAC-SHA256("mentor:"+email+":"+salt atau
// "dpl:"+nuptk+":"+salt, REVIEWER_TOKEN_SECRET), di-encode base64.
//
// "salt" diambil dari kolom "TokenSalt" di baris Mentor/Dosen yang
// bersangkutan (default '' kalau belum pernah di-generate/kolom belum
// ada) -- INI yang memungkinkan SATU Mentor/DPL di-cabut aksesnya tanpa
// mematikan token semua orang lain, lihat rotateDplToken_/
// rotateMentorToken_ di bawah. Token LAMA (format sebelum ada salt,
// 3 bagian: role:identifier:signature) TETAP diterima demi kompatibilitas
// mundur -- diperlakukan sebagai salt=''.
//
// REVIEWER_TOKEN_SECRET HANYA ada di Script Properties (server), TIDAK
// PERNAH di kode atau di frontend -- lihat setupReviewerTokenSecret_ di
// bawah. Tanpa tahu secret ini, mustahil menyusun signature yang valid
// hanya dari menebak NUPTK atau email seseorang.
//
// Kalau ingin mematikan SEMUA token Mentor+DPL sekaligus (bukan cuma
// satu orang), ganti REVIEWER_TOKEN_SECRET di Script Properties --
// SEMUA token lama (siapa pun, berapa pun saltnya) otomatis tidak valid.
// Untuk mencabut SATU orang saja, pakai rotateDplToken_/
// rotateMentorToken_ (ganti TokenSalt orang itu saja), BUKAN mengganti
// secret global ini.
//
// SEMUA fungsi di bawah ini memanggil findRowByColumn_/updateObjectRow_
// -- yang SEKARANG disediakan oleh Supabase.gs (lihat catatan di atas),
// bukan didefinisikan lagi di sini.
// ---------------------------------------------------------------------

/**
 * Jalankan SATU KALI secara manual dari editor Apps Script untuk
 * menyimpan secret penandatanganan token reviewer ke Script Properties.
 * SETELAH berhasil dijalankan sekali, hapus/kosongkan string secret di
 * bawah ini dan simpan ulang -- Script Properties sudah menyimpannya
 * secara permanen di sisi Google, tidak perlu lagi ada di kode sumber.
 *
 * Isi STRING_SECRET_DI_BAWAH dengan teks acak yang panjang & rahasia
 * (mis. hasil generate dari https://generate-secret.vercel.app/32 atau
 * sejenisnya) SEBELUM menjalankan fungsi ini.
 */
function setupReviewerTokenSecret_() {
  setConfig_('REVIEWER_TOKEN_SECRET', 'SUDAH_DIJALANKAN_LIHAT_GIT_HISTORY_KALAU_PERLU_RESET');
  Logger.log('REVIEWER_TOKEN_SECRET tersimpan. Sekarang hapus string secret dari kode ini.');
}

function getReviewerTokenSecret_() {
  return getConfig_('REVIEWER_TOKEN_SECRET');
}

/**
 * Hitung signature HMAC-SHA256 (base64) untuk satu payload string,
 * menggunakan REVIEWER_TOKEN_SECRET. Dipakai SAAT MEMBUAT token (build)
 * maupun SAAT MEMVALIDASI token (parse) -- payload yang sama + secret
 * yang sama harus selalu menghasilkan signature yang sama persis.
 */
function signReviewerPayload_(payload) {
  const secret = getReviewerTokenSecret_();
  const rawSignatureBytes = Utilities.computeHmacSha256Signature(payload, secret);
  return Utilities.base64Encode(rawSignatureBytes);
}

/**
 * Payload token SEKARANG menyertakan "salt" per-Mentor/per-DPL (dari
 * kolom "TokenSalt" di baris Mentor/Dosen masing-masing, default ''
 * kalau kolom belum ada/belum pernah di-generate). Ini yang memungkinkan
 * SATU Mentor/DPL di-cabut aksesnya TANPA mematikan token semua orang
 * lain -- lihat rotateDplToken_/rotateMentorToken_ di bawah untuk cara
 * "mengganti" token satu orang.
 *
 * SETUP WAJIB supaya fitur ganti-token per-orang berfungsi: tambah
 * kolom "TokenSalt" di tabel "Mentor" dan "Dosen" (Supabase). Kalau
 * kolom ini BELUM ada, fitur ganti-token TETAP TIDAK ERROR, tapi juga
 * TIDAK BEREFEK -- salt akan selalu terbaca kosong, sama dengan token
 * lama, jadi tidak ada yang benar-benar tercabut (lihat rotateDplToken_).
 */
function buildMentorToken_(email) {
  const trimmedEmail = String(email).trim();
  const found = findRowByColumn_('Mentor', 'Email', trimmedEmail);
  const salt = (found && found.rowData.TokenSalt) ? String(found.rowData.TokenSalt) : '';
  const payload = 'mentor:' + trimmedEmail + ':' + salt;
  const signature = signReviewerPayload_(payload);
  return Utilities.base64EncodeWebSafe(payload + ':' + signature);
}

function buildDplToken_(nuptk) {
  const trimmedNuptk = String(nuptk).trim();
  const found = findRowByColumn_('Dosen', 'NUPTK', trimmedNuptk);
  const salt = (found && found.rowData.TokenSalt) ? String(found.rowData.TokenSalt) : '';
  const payload = 'dpl:' + trimmedNuptk + ':' + salt;
  const signature = signReviewerPayload_(payload);
  return Utilities.base64EncodeWebSafe(payload + ':' + signature);
}

/**
 * "Mengganti" (cabut + terbitkan ulang) token reviewer SATU DPL --
 * mengganti TokenSalt-nya jadi nilai acak baru. SEMUA link lama yang
 * sudah beredar untuk DPL ini (baik format lama tanpa salt, maupun
 * salt versi sebelumnya) LANGSUNG berhenti berfungsi sejak panggilan
 * berikutnya, karena parseReviewerToken_ membandingkan salt di dalam
 * token dengan TokenSalt TERKINI di baris Dosen -- beda sedikit saja
 * langsung ditolak. Mengembalikan TOKEN BARU yang otomatis sudah
 * cocok dengan salt baru ini (siap dipakai buildReviewerMagicLink_).
 *
 * Dipanggil dari handleSuperAdminRotateDplToken_ (SuperAdmin.gs).
 */
function rotateDplToken_(nuptk) {
  const found = findRowByColumn_('Dosen', 'NUPTK', nuptk);
  if (!found) throw new Error('Dosen dengan NUPTK ini tidak ditemukan.');
  const newSalt = generateId_('SALT');
  updateObjectRow_('Dosen', found.rowNumber, { TokenSalt: newSalt });
  return buildDplToken_(nuptk);
}

/**
 * Versi Mentor dari rotateDplToken_ di atas -- disediakan untuk
 * konsistensi/simetri, BELUM ada tombolnya di UI Admin Universitas
 * (yang diminta baru untuk DPL). Bisa dipakai kapan saja lewat handler
 * baru bergaya handleSuperAdminRotateDplToken_ kalau suatu saat
 * dibutuhkan juga untuk Mentor.
 */
function rotateMentorToken_(email) {
  const found = findRowByColumn_('Mentor', 'Email', email);
  if (!found) throw new Error('Mentor dengan email ini tidak ditemukan.');
  const newSalt = generateId_('SALT');
  updateObjectRow_('Mentor', found.rowNumber, { TokenSalt: newSalt });
  return buildMentorToken_(email);
}

/**
 * Parse & validasi token reviewer. Mengembalikan salah satu:
 *   { valid: true, role: 'mentor', email, mentor: {...rowData} }
 *   { valid: true, role: 'dpl', nuptk, dosen: {...rowData} }
 *   { valid: false, reason: '...' }
 *
 * "Valid" berarti SEMUA dari ini benar:
 *   1. Token bisa di-decode & formatnya sesuai (3 bagian format lama
 *      TANPA salt, atau 4 bagian format baru DENGAN salt).
 *   2. Signature di dalam token COCOK dengan hasil hitung ulang
 *      HMAC(payload, REVIEWER_TOKEN_SECRET) saat ini -- INI yang
 *      mencegah token dipalsukan/disusun sendiri tanpa tahu secret.
 *   3. Identitasnya (email/NUPTK) memang ditemukan di tabel Mentor/Dosen.
 *   4. Salt di dalam token COCOK dengan TokenSalt TERKINI di baris
 *      Mentor/Dosen tsb -- INI yang membuat rotateDplToken_/
 *      rotateMentorToken_ benar-benar mencabut link lama (poin 1-3 bisa
 *      saja tetap valid secara tanda tangan, tapi ditolak di sini kalau
 *      saltnya sudah tidak sama dengan yang terkini).
 */
function parseReviewerToken_(token) {
  if (!token || typeof token !== 'string') {
    return { valid: false, reason: 'Token tidak ada.' };
  }

  let decoded;
  try {
    decoded = decodeBase64WebSafeToString_(token);
  } catch (e) {
    return { valid: false, reason: 'Token tidak bisa dibaca (format salah).' };
  }

  // Format LAMA (sebelum ada salt): "role:identifier:signature" (3 bagian).
  // Format BARU (dengan salt): "role:identifier:salt:signature" (4 bagian).
  // Keduanya diterima -- format lama diperlakukan sebagai salt=''.
  const parts = decoded.split(':');
  let role, identifier, salt, signature, payload;

  if (parts.length === 3) {
    role = parts[0];
    identifier = parts[1];
    signature = parts[2];
    salt = '';
    payload = role + ':' + identifier;
  } else if (parts.length === 4) {
    role = parts[0];
    identifier = parts[1];
    salt = parts[2];
    signature = parts[3];
    payload = role + ':' + identifier + ':' + salt;
  } else {
    return { valid: false, reason: 'Format token tidak dikenali.' };
  }

  const expectedSignature = signReviewerPayload_(payload);
  if (signature !== expectedSignature) {
    return { valid: false, reason: 'Tanda tangan token tidak valid (token dipalsukan atau secret sudah diganti).' };
  }

  if (role === 'mentor') {
    const mentorFound = findRowByColumn_('Mentor', 'Email', identifier);
    if (!mentorFound) return { valid: false, reason: 'Mentor dengan email pada token tidak ditemukan.' };
    const currentSalt = mentorFound.rowData.TokenSalt ? String(mentorFound.rowData.TokenSalt) : '';
    if (salt !== currentSalt) {
      return { valid: false, reason: 'Link ini sudah tidak berlaku -- link baru sudah diterbitkan. Minta link terbaru ke Admin Universitas.' };
    }
    return { valid: true, role: 'mentor', email: identifier, mentor: mentorFound.rowData };
  }

  if (role === 'dpl') {
    const dosenFound = findRowByColumn_('Dosen', 'NUPTK', identifier);
    if (!dosenFound) return { valid: false, reason: 'Dosen dengan NUPTK pada token tidak ditemukan.' };
    const currentSalt = dosenFound.rowData.TokenSalt ? String(dosenFound.rowData.TokenSalt) : '';
    if (salt !== currentSalt) {
      return { valid: false, reason: 'Link ini sudah tidak berlaku -- link baru sudah diterbitkan. Minta link terbaru ke Admin Universitas.' };
    }
    return { valid: true, role: 'dpl', nuptk: identifier, dosen: dosenFound.rowData };
  }

  return { valid: false, reason: 'Role token tidak dikenali.' };
}

/**
 * Decode base64 web-safe (RFC 4648 §5, dipakai Utilities.base64EncodeWebSafe)
 * menjadi string biasa. GAS tidak punya base64DecodeWebSafe yang langsung
 * mengembalikan string, jadi konversi byte[] -> string dilakukan manual.
 */
function decodeBase64WebSafeToString_(b64) {
  const bytes = Utilities.base64DecodeWebSafe(b64);
  return bytes.map(function (b) { return String.fromCharCode((b + 256) % 256); }).join('');
}

// Parse body POST (JSON) dengan aman.
function parsePostBody_(e) {
  if (!e || !e.postData || !e.postData.contents) return {};
  try {
    return JSON.parse(e.postData.contents);
  } catch (err) {
    throw new Error('Body request bukan JSON yang valid.');
  }
}

// ---------------------------------------------------------------------
// WHATSAPP GATEWAY (dipakai untuk reminder mahasiswa -> Mentor/DPL,
// WHATSAPP GATEWAY
const WHATSAPP_API_BASE_ = 'https://ai.appsheetindonesia.my.id/send-message';
const WHATSAPP_SENDER_ = '6285111355918';
const WHATSAPP_FOOTER_ = 'PMM UNTAD';

function sendWhatsApp_(nomor, message) {
  try {
    const apiKey = PropertiesService.getScriptProperties()
      .getProperty('WHATSAPP_API_KEY');

    if (!apiKey || !apiKey.trim()) {
      return {
        success: false,
        error: 'WHATSAPP_API_KEY belum diisi di Script Properties.'
      };
    }

    let cleanNumber = String(nomor || '').replace(/\D/g, '');
    if (cleanNumber.indexOf('0') === 0) cleanNumber = '62' + cleanNumber.slice(1);
    else if (cleanNumber.indexOf('8') === 0) cleanNumber = '62' + cleanNumber;
    if (cleanNumber.length < 9) {
      return {
        success: false,
        error: 'Nomor WhatsApp tujuan tidak valid.'
      };
    }

    const params = {
      api_key: apiKey.trim(),
      sender: WHATSAPP_SENDER_,
      number: cleanNumber,
      message: message,
      footer: WHATSAPP_FOOTER_
    };

    const query = Object.keys(params).map(function (key) {
      return key + '=' + encodeURIComponent(params[key]);
    }).join('&');

    const url = WHATSAPP_API_BASE_ + '?' + query;

    if (url.length > 2082) {
      return {
        success: false,
        error: 'Pesan terlalu panjang untuk gateway WhatsApp.'
      };
    }

    const response = UrlFetchApp.fetch(url, {
      method: 'get',
      escaping: false,
      followRedirects: false,
      muteHttpExceptions: true
    });

    const code = response.getResponseCode();
    if (code < 200 || code >= 300) {
      Logger.log('Alasan dari gateway: ' + response.getContentText());
      return {
        success: false,
        error: 'Gateway WA merespons status HTTP ' + code + '.'
      };
    }

    let result;
    try {
      result = JSON.parse(response.getContentText());
    } catch (_) {
      return { success: true };
    }

    if (result === false || (result && (
      result.status === false || result.success === false
    ))) {
      return {
        success: false,
        error: 'Gateway WA menolak pengiriman pesan.'
      };
    }

    return { success: true };
  } catch (_) {
    return {
      success: false,
      error: 'Gagal menghubungi gateway WhatsApp.'
    };
  }
}

function cekIzinEmailReminder() {
  Logger.log(MailApp.getRemainingDailyQuota());
}

function tesWhatsAppReminder() {
  const hasil = sendWhatsApp_('6282252009575', 'Tes reminder SIDAMPAK');
  Logger.log(JSON.stringify(hasil));
}

function jalankanSetupSekaliSaja() {
  setupReviewerTokenSecret_();
}