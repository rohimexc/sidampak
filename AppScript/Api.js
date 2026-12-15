/**
 * ===================================================================
 * SIDAMPAK - Api.gs
 * ===================================================================
 * Web App endpoint (doGet/doPost) yang dipanggil dari React, sebagai
 * pengganti localStorage pada App.jsx (SIDAMPAK).
 *
 * Cara deploy:
 *   1. Jalankan runProvisioning() sekali dari editor.
 *   2. Deploy > New deployment > Web app.
 *      - Execute as: Me
 *      - Who has access: Anyone (atau "Anyone with Google Account")
 *   3. Salin Web App URL ke React (ganti semua pemanggilan `db.*`).
 *
 * Konvensi request:
 *   GET  ?action=xxx&...param        -> baca data
 *   POST { action: "xxx", ...payload } (JSON body) -> tulis/ubah data
 *
 * Semua response berbentuk: { ok: boolean, message, data } / { ok:false, message, code }
 *
 * ===================================================================
 * CATATAN PERFORMA (penting dibaca sebelum mengubah handler save*):
 * ===================================================================
 * Setiap save* (saveProfile/saveLogbook/saveLaporan) SEKARANG langsung
 * mengembalikan data lengkap (bentuk sama persis dengan get* yang
 * berpasangan), bukan cuma {id} minimal seperti sebelumnya. Tujuannya
 * supaya React TIDAK perlu memanggil get* lagi setelah save* sukses --
 * itu menghapus satu round-trip HTTP penuh ke Web App (yang masing-
 * masing bisa 1-3 detik kalau instance GAS sedang "dingin").
 *
 * Caranya: handler save* memanggil ulang fungsi handle Get_ yang sama
 * (reuse logic, bukan duplikasi) di akhir, SETELAH semua tulis selesai.
 * Karena sheetToObjects_/findRowByColumn_ sudah di-cache per-request
 * (lihat Utils.gs) dan otomatis di-invalidate setiap kali ada tulisan,
 * panggilan handleGetX_ tambahan ini TIDAK menyebabkan baca Sheets API
 * ekstra untuk sheet yang sudah dibaca/ditulis sebelumnya dalam request
 * yang sama -- hanya menambah sedikit overhead CPU (murah), bukan I/O.
 * ===================================================================
 *
 * ===================================================================
 * CATATAN KANAL EMAIL (ditambahkan bersamaan dengan Lupa Sandi & Reminder
 * lewat Email -- lihat "EMAIL" section di bawah):
 * ===================================================================
 * WA kadang diblokir/error di sisi gateway, jadi Lupa Sandi & Reminder
 * SEKARANG mencoba kanal WA *dan* Email SECARA INDEPENDEN (bukan salah
 * satu jadi fallback dari yang lain) -- kalau mahasiswa/mentor/DPL
 * punya keduanya, keduanya dicoba; sukses kalau SALAH SATU terkirim.
 *
 * Cooldown-nya JUGA dicek per kanal secara terpisah (WA vs Email tidak
 * saling memblokir), memakai RPC cooldown yang SAMA dengan yang sudah
 * ada untuk WA (check_password_reset_request_cooldown/mark_password_
 * reset_requested untuk Lupa Sandi, check_reminder_cooldown/mark_
 * reminder_sent untuk Reminder) -- RPC-RPC itu cuma menyimpan STRING
 * KEY generik (parameter p_wa), tidak memvalidasi format nomor telepon,
 * jadi aman dipakai ulang untuk email SELAMA key-nya diberi prefix
 * "email:" (lihat buildEmailCooldownKey_) supaya ruang key alamat
 * email tidak pernah tabrakan dengan ruang key nomor WA.
 *
 * MailApp.sendEmail() mengirim ATAS NAMA akun Google yang MEMILIKI &
 * menjalankan Apps Script project ini (bukan akun yang mengakses web
 * app) -- pastikan project sudah di-deploy "Execute as: Me" dari akun
 * Gmail resmi (mis. mbkm.untad@gmail.com) sebelum production.
 * ===================================================================
 *
 * ===================================================================
 * PATCH BATCH COOLDOWN (reminder & lupa sandi) — ditambahkan supaya
 * handleSendReminder_ dan handleRequestPasswordReset_ TIDAK lagi
 * memanggil 1 RPC Supabase per channel (WA & Email Mentor/DPL bisa
 * sampai 4 channel = sampai 8 RPC + fetch WA per klik tombol reminder).
 * Sekarang cooldown SEMUA channel dicek/ditandai dalam SATU RPC batch
 * (check_reminder_cooldown_batch/mark_reminder_sent_batch untuk
 * reminder, check_password_reset_request_cooldown_batch/mark_password_
 * reset_requested_batch untuk lupa sandi) -- lihat
 * reminder-cooldown-batch.sql untuk definisi RPC-nya di Supabase, dan
 * bagian "SUPABASE REST HELPER" di bawah untuk implementasi GAS-nya.
 * Fungsi single lama (checkReminderCooldown_, markReminderSent_,
 * checkPasswordResetRequestCooldown_, markPasswordResetRequested_)
 * SENGAJA dibiarkan tetap ada (tidak dipakai lagi oleh handler di atas,
 * tapi aman kalau ada pemanggil lain).
 * ===================================================================
 *
 * ===================================================================
 * PATCH DOKUMEN PENDUKUNG (baca komentar di getDokumenPendukungForMahasiswa_/
 * handleUploadDokumen_/saveDokumenPendukung_): pencarian baris tabel
 * DokumenPendukung SEKARANG murni per NIM (satu baris per mahasiswa),
 * TIDAK LAGI ikut mensyaratkan ProgramID cocok. Sebelumnya, karena
 * Bagian 1-3 profil sekarang disimpan langsung ke Supabase lewat RPC
 * (bukan lagi lewat handleSaveProfile_/api.saveProfile di sini),
 * tabel MahasiswaProgram (sumber ProgramID) tidak pernah lagi terisi
 * untuk mahasiswa yang mendaftar/mengisi profil lewat alur baru --
 * ProgramID yang dihitung saat upload dan saat baca profil bisa tidak
 * konsisten, menyebabkan dokumen yang sudah pernah diunggah "hilang"
 * (sistem menganggap belum ada, padahal ada di baris lain) begitu
 * mahasiswa login lagi di sesi berikutnya.
 * ===================================================================
 */

function doGet(e) {
  try {
    const action = e.parameter.action;
    switch (action) {
      case 'ping':
        return handlePing_();
      case 'login':
        return handleLogin_(e.parameter);
      case 'getProfile':
        return handleGetProfile_(e.parameter);
      case 'getLogbooks':
        return handleGetLogbooks_(e.parameter);
      case 'getLaporan':
        return handleGetLaporan_(e.parameter);
      case 'getMasterData':
        return handleGetMasterData_();
      case 'getProgramSuggestions':
        return handleGetProgramSuggestions_();
      case 'getReviewerQueue':
        return handleGetReviewerQueue_(e.parameter);
      case 'getMahasiswaDetailForReviewer':
        return handleGetMahasiswaDetailForReviewer_(e.parameter);
      case 'getAdminFakultasData':
        return handleGetAdminFakultasData_(e.parameter);
      case 'getMahasiswaDetailForAdmin':
        return handleGetMahasiswaDetailForAdmin_(e.parameter);
      case 'getSuperAdminData':
        return handleGetSuperAdminData_(e.parameter);
      case 'getSuperAdminRingkasan':
        return handleGetSuperAdminRingkasan_(e.parameter);
      case 'getSuperAdminMeta':
        return handleGetSuperAdminMeta_(e.parameter);
      case 'superAdminGetAdminAkses':
        return handleSuperAdminGetAdminAkses_(e.parameter);
      case 'superAdminGetAdminAksesLink':
        return handleSuperAdminGetAdminAksesLink_(e.parameter);
      case 'getSuperAdminLogbookList':
        return handleGetSuperAdminLogbookList_(e.parameter);
      case 'getSuperAdminLaporanList':
        return handleGetSuperAdminLaporanList_(e.parameter);
      case 'superAdminGetDplList':
        return handleSuperAdminGetDplList_(e.parameter);
      case 'superAdminGetDplReviewerLink':
        return handleSuperAdminGetDplReviewerLink_(e.parameter);
      case 'adminFakultasGetKoprodiList':
        return handleAdminFakultasGetKoprodiList_(e.parameter);
      default:
        return errorResponse_('Action GET tidak dikenali: ' + action, 'UNKNOWN_ACTION');
    }
  } catch (err) {
    return errorResponse_(err.message, 'EXCEPTION');
  }
}

function doPost(e) {
  try {
    const body = parsePostBody_(e);
    const action = body.action;
    switch (action) {
      case 'register':
        return handleRegister_(body);
      case 'requestPasswordReset':
        return handleRequestPasswordReset_(body);
      case 'resetPassword':
        return handleResetPassword_(body);
      case 'saveProfile':
        return handleSaveProfile_(body);
      case 'uploadDokumen':                       //  <-- BARU
        return handleUploadDokumen_(body);
      case 'saveLogbook':
        return handleSaveLogbook_(body);
      case 'deleteLogbook':
        return handleDeleteLogbook_(body);
      case 'saveLaporan':
        return handleSaveLaporan_(body);
      case 'deleteLaporan':
        return handleDeleteLaporan_(body);
      case 'reviewApprove':
        return handleReviewApprove_(body);
      case 'reviewRevisi':
        return handleReviewRevisi_(body);
      case 'sendReminder':
        return handleSendReminder_(body);
      case 'adminUniversitasLogin':
        return handleAdminUniversitasLogin_(body);
      case 'superAdminAddFakultas':
        return handleSuperAdminAddFakultas_(body);
      case 'superAdminUpdateFakultas':
        return handleSuperAdminUpdateFakultas_(body);
      case 'superAdminDeleteFakultas':
        return handleSuperAdminDeleteFakultas_(body);
      case 'superAdminAddProdi':
        return handleSuperAdminAddProdi_(body);
      case 'superAdminUpdateProdi':
        return handleSuperAdminUpdateProdi_(body);
      case 'superAdminDeleteProdi':
        return handleSuperAdminDeleteProdi_(body);
      case 'superAdminAddTahunAjaran':
        return handleSuperAdminAddTahunAjaran_(body);
      case 'superAdminSetTahunAjaranAktif':
        return handleSuperAdminSetTahunAjaranAktif_(body);
      case 'superAdminDeleteTahunAjaran':
        return handleSuperAdminDeleteTahunAjaran_(body);
      case 'superAdminGenerateAdminAkses':
        return handleSuperAdminGenerateAdminAkses_(body);
      case 'superAdminRevokeAdminAkses':
        return handleSuperAdminRevokeAdminAkses_(body);
      case 'superAdminUpdateMahasiswa':
        return handleSuperAdminUpdateMahasiswa_(body);
      case 'superAdminResetMahasiswaPassword':
        return handleSuperAdminResetMahasiswaPassword_(body);
      case 'superAdminSetMahasiswaPassword':
        return handleSuperAdminSetMahasiswaPassword_(body);
      case 'superAdminUpdateMentor':
        return handleSuperAdminUpdateMentor_(body);
      case 'superAdminUpdateDosen':
        return handleSuperAdminUpdateDosen_(body);
      case 'superAdminBulkUpdateStatus':
        return handleSuperAdminBulkUpdateStatus_(body);
      case 'superAdminUpdateAdminAksesWa':
        return handleSuperAdminUpdateAdminAksesWa_(body);
      case 'superAdminRotateDplToken':
        return handleSuperAdminRotateDplToken_(body);
      case 'adminSelfUpdateProfile':
        return handleAdminSelfUpdateProfile_(body);
      case 'adminFakultasUpdateKoprodi':
        return handleAdminFakultasUpdateKoprodi_(body);
      case 'adminFakultasAddDosen':
        return handleAdminFakultasAddDosen_(body);
      case 'adminFakultasUpdateDosenReferensi':
        return handleAdminFakultasUpdateDosenReferensi_(body);
      default:
        return errorResponse_('Action POST tidak dikenali: ' + action, 'UNKNOWN_ACTION');
    }
  } catch (err) {
    return errorResponse_(err.message, 'EXCEPTION');
  }
}

// ===================================================================
// WARM-UP (lihat catatan "GAS cold start" di api.js sisi React)
// ===================================================================

function handlePing_() {
  return successResponse_({ pong: true, t: Date.now() });
}

// ===================================================================
// AUTH
// ===================================================================

function handleLogin_(params) {
  const nim = params.nim;
  const password = params.password;
  if (!nim || !password) return errorResponse_('NIM dan Kata Sandi wajib diisi.', 'VALIDATION');

  const found = findRowByColumn_('Mahasiswa', 'NIM', nim);
  if (!found) return errorResponse_('NIM tidak terdaftar di program Kampus Berdampak.', 'NOT_FOUND');
  if (String(found.rowData.Password) !== String(password)) {
    return errorResponse_('Kata sandi salah.', 'INVALID_PASSWORD');
  }

  return successResponse_({ nim: found.rowData.NIM, nama: found.rowData.Nama }, 'Login berhasil.');
}

function handleRegister_(body) {
  const nim = body.nim ? String(body.nim).trim() : '';
  const nama = body.nama ? String(body.nama).trim() : '';
  const password = body.password ? String(body.password) : '';

  if (!nim || !nama || !password) {
    return errorResponse_('NIM, Nama, dan Kata Sandi wajib diisi.', 'VALIDATION');
  }
  if (password.length < 6) {
    return errorResponse_('Kata sandi minimal 6 karakter.', 'VALIDATION');
  }

  const existing = findRowByColumn_('Mahasiswa', 'NIM', nim);
  if (existing) {
    return errorResponse_('NIM ini sudah terdaftar. Silakan masuk dengan akun yang sudah ada.', 'ALREADY_EXISTS');
  }

  const now = nowIso_();
  appendObjectRow_('Mahasiswa', {
    NIM: nim,
    Nama: nama,
    WhatsApp: body.wa || '',
    Email: body.email || '',
    Prodi: '',
    Fakultas: '',
    Password: password,
    TahunAjaranID: getActiveTahunAjaranId_(),
    DibuatPada: now,
    DiperbaruiPada: now
  });

  return successResponse_({ nim: nim, nama: nama }, 'Akun berhasil dibuat.');
}

// ===================================================================
// EMAIL (via MailApp -- akun Gmail yang menjalankan Apps Script ini)
// ===================================================================
// Dipakai sebagai kanal ALTERNATIF ke WhatsApp untuk Lupa Sandi &
// Reminder Mentor/DPL. Lihat "CATATAN KANAL EMAIL" di kepala file.

function sendEmail_(to, subject, htmlBody) {
  try {
    MailApp.sendEmail({
      to: to,
      subject: subject,
      htmlBody: htmlBody,
      name: 'SIDAMPAK - Kampus Berdampak Untad'
    });
    return { success: true };
  } catch (err) {
    Logger.log('sendEmail_ error: ' + err);
    return { success: false, error: err.message };
  }
}

function escapeHtml_(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Prefix "email:" supaya ruang key cooldown alamat email TIDAK
 * tabrakan dengan nomor WA -- RPC check_*_cooldown/mark_*_ di Supabase
 * cuma menyimpan string key generik (param p_wa), tidak memvalidasi
 * format nomor telepon, jadi aman dipakai ulang untuk email asalkan
 * key-nya dibedakan dari nomor WA asli.
 */
function buildEmailCooldownKey_(email) {
  return 'email:' + String(email).trim().toLowerCase();
}

// ===================================================================
// LUPA SANDI (reset lewat link WhatsApp dan/atau Email)
// ===================================================================
//
// Rate-limit permintaan (5 menit/kanal) & token reset sekali pakai
// (15 menit) DISIMPAN & DIVALIDASI di Supabase, lewat RPC yang sama
// polanya dengan reminder cooldown -- lihat password_reset.sql dan
// callSupabaseRpc_ (di bagian REMINDER WHATSAPP di bawah).
//
// PENTING: kalau NIM tidak ditemukan, pesan errornya EKSPLISIT "NIM
// tidak ditemukan" (bukan pesan generik) -- ini keputusan produk yang
// disengaja, BUKAN oversight keamanan.
//
// SEKARANG mencoba kanal WA *dan* Email SECARA INDEPENDEN (lihat
// "CATATAN KANAL EMAIL" di kepala file) -- sukses kalau SALAH SATU
// kanal yang tersedia berhasil terkirim.
//
// PATCH BATCH COOLDOWN: cooldown SEMUA channel (WA & Email) dicek
// dalam SATU RPC (checkPasswordResetRequestCooldownBatch_), dan
// channel yang sukses terkirim ditandai dalam SATU RPC juga
// (markPasswordResetRequestedBatch_) -- lihat definisi kedua fungsi
// ini di bagian "SUPABASE REST HELPER" di bawah.
// ===================================================================

function handleRequestPasswordReset_(body) {
  const nim = body.nim ? String(body.nim).trim() : '';
  if (!nim) return errorResponse_('NIM wajib diisi.', 'VALIDATION');

  const mhsFound = findRowByColumn_('Mahasiswa', 'NIM', nim);
  if (!mhsFound) {
    return errorResponse_('NIM tidak ditemukan.', 'NOT_FOUND');
  }

  const wa = mhsFound.rowData.WhatsApp;
  const email = mhsFound.rowData.Email;

  if (!wa && !email) {
    return errorResponse_('Nomor WhatsApp maupun Email belum terdaftar untuk NIM ini. Hubungi admin untuk bantuan reset kata sandi.', 'VALIDATION');
  }

  // Bangun daftar channel (SAMA seperti sebelumnya), tapi cooldown-nya
  // dicek SEKALIGUS lewat satu RPC batch di bawah -- bukan satu-satu.
  const channels = [];
  if (wa) channels.push({ type: 'wa', target: wa, cooldownKey: wa });
  if (email) channels.push({ type: 'email', target: email, cooldownKey: buildEmailCooldownKey_(email) });

  const cooldownMap = checkPasswordResetRequestCooldownBatch_(
    channels.map(function (c) { return c.cooldownKey; })
  );
  channels.forEach(function (c) { c.cooldown = cooldownMap[c.cooldownKey]; });

  const availableChannels = channels.filter(function (c) { return c.cooldown && c.cooldown.allowed; });
  if (availableChannels.length === 0) {
    const sisaMenitList = channels
      .map(function (c) { return c.cooldown && c.cooldown.sisaMenit; })
      .filter(function (m) { return m; });
    const sisaMenit = sisaMenitList.length ? Math.min.apply(null, sisaMenitList) : null;
    return errorResponse_(
      'Anda baru saja meminta link reset' + (sisaMenit ? ', coba lagi sekitar ' + sisaMenit + ' menit lagi.' : '.'),
      'COOLDOWN'
    );
  }

  let token;
  try {
    token = createPasswordResetToken_(nim);
  } catch (err) {
    Logger.log('createPasswordResetToken_ error: ' + err);
    return errorResponse_('Gagal membuat link reset. Coba lagi sebentar lagi.', 'EXCEPTION');
  }

  const resetLink = buildPasswordResetLink_(token);

  const results = availableChannels.map(function (c) {
    if (c.type === 'wa') {
      const message = buildPasswordResetMessage_(mhsFound.rowData.Nama, resetLink);
      const sendResult = sendWhatsApp_(c.target, message);
      return { type: 'wa', cooldownKey: c.cooldownKey, success: sendResult.success, error: sendResult.error };
    }
    const html = buildPasswordResetEmailHtml_(mhsFound.rowData.Nama, resetLink);
    const sendResult = sendEmail_(c.target, 'Reset Kata Sandi SIDAMPAK', html);
    return { type: 'email', cooldownKey: c.cooldownKey, success: sendResult.success, error: sendResult.error };
  });

  const successResults = results.filter(function (r) { return r.success; });

  // -- SATU RPC untuk menandai SEMUA channel yang sukses terkirim --
  if (successResults.length > 0) {
    markPasswordResetRequestedBatch_(successResults.map(function (r) { return r.cooldownKey; }));
  }

  const anySuccess = successResults.length > 0;
  if (!anySuccess) {
    const detail = results.map(function (r) { return r.type + ': ' + r.error; }).join(' | ');
    return errorResponse_('Gagal mengirim link reset lewat semua kanal yang tersedia. ' + detail, 'SEND_FAILED');
  }

  const sentVia = successResults.map(function (r) { return r.type === 'wa' ? 'WhatsApp' : 'Email'; });
  const finalMessage = 'Link reset kata sandi sudah dikirim lewat ' + sentVia.join(' & ') + '. Link berlaku 15 menit, cek sekarang.';

  // PENTING: pesan JUGA dibungkus ke dalam `data` (bukan cuma di level
  // atas response), karena apiPost() di sisi frontend (api.js) HANYA
  // mengembalikan `json.data` ke pemanggil -- field `message` di level
  // atas response DIBUANG begitu saja. Tanpa ini, LoginView.jsx yang
  // membaca `result.message` akan mendapat `result` = null (karena data
  // sebelumnya memang null) dan meledak "Cannot read properties of null
  // (reading 'message')" -- padahal pengiriman WA/Email-nya sendiri
  // sudah SUKSES di server. Lihat juga sentVia di atas: pesannya sudah
  // otomatis menyebut kanal mana yang berhasil (WhatsApp/Email/keduanya).
  return successResponse_({ message: finalMessage, sentVia: sentVia }, finalMessage);
}

function handleResetPassword_(body) {
  const token = body.token ? String(body.token).trim() : '';
  const newPassword = body.newPassword ? String(body.newPassword) : '';

  if (!token) return errorResponse_('Link reset tidak valid.', 'VALIDATION');
  if (!newPassword || newPassword.length < 6) {
    return errorResponse_('Kata sandi baru minimal 6 karakter.', 'VALIDATION');
  }

  let consumeResult;
  try {
    consumeResult = consumePasswordResetToken_(token);
  } catch (err) {
    Logger.log('consumePasswordResetToken_ error: ' + err);
    return errorResponse_('Gagal memverifikasi link reset. Coba lagi sebentar lagi.', 'EXCEPTION');
  }

  if (!consumeResult || !consumeResult.valid) {
    const reason = consumeResult ? consumeResult.reason : 'TIDAK_DIKETAHUI';
    const pesan = reason === 'TOKEN_KADALUARSA'
      ? 'Link reset ini sudah kadaluarsa (berlaku 15 menit). Silakan minta link baru dari halaman Login.'
      : reason === 'TOKEN_SUDAH_DIPAKAI'
        ? 'Link reset ini sudah pernah dipakai. Silakan minta link baru kalau masih perlu ganti kata sandi.'
        : 'Link reset tidak valid. Silakan minta link baru dari halaman Login.';
    return errorResponse_(pesan, 'INVALID_TOKEN');
  }

  const nim = consumeResult.nim;
  const mhsFound = findRowByColumn_('Mahasiswa', 'NIM', nim);
  if (!mhsFound) {
    return errorResponse_('Akun mahasiswa untuk link ini sudah tidak ditemukan.', 'NOT_FOUND');
  }

  updateObjectRow_('Mahasiswa', mhsFound.rowNumber, {
    Password: newPassword,
    DiperbaruiPada: nowIso_()
  });

  return successResponse_({ nim: nim }, 'Kata sandi berhasil diubah. Silakan masuk dengan kata sandi baru Anda.');
}

function buildPasswordResetLink_(token) {
  return FRONTEND_BASE_URL_ + '/?resetToken=' + encodeURIComponent(token);
}

function buildPasswordResetMessage_(nama, resetLink) {
  return 'Halo ' + (nama || 'Mahasiswa') + ',\n\n' +
    'Kami menerima permintaan reset kata sandi akun SIDAMPAK Anda.\n\n' +
    'Silakan klik tautan berikut untuk mengatur kata sandi baru (berlaku 15 menit):\n' + resetLink + '\n\n' +
    'Kalau Anda tidak merasa meminta ini, abaikan saja pesan ini -- kata sandi Anda tidak akan berubah.';
}

function buildPasswordResetEmailHtml_(nama, resetLink) {
  return '<p>Halo ' + escapeHtml_(nama || 'Mahasiswa') + ',</p>' +
    '<p>Kami menerima permintaan reset kata sandi akun SIDAMPAK Anda.</p>' +
    '<p><a href="' + resetLink + '">Klik di sini untuk mengatur kata sandi baru</a> (tautan berlaku 15 menit).</p>' +
    '<p>Kalau Anda tidak merasa meminta ini, abaikan saja email ini &mdash; kata sandi Anda tidak akan berubah.</p>';
}

// ===================================================================
// PROFIL MAHASISWA
// ===================================================================

function handleGetProfile_(params) {
  const nim = params.nim;
  if (!nim) return errorResponse_('NIM wajib diisi.', 'VALIDATION');

  const profile = buildProfileObject_(nim);
  if (!profile) return successResponse_(null, 'Profil belum dibuat.');
  return successResponse_(profile);
}

function buildProfileObject_(nim) {
  const mhsFound = findRowByColumn_('Mahasiswa', 'NIM', nim);
  if (!mhsFound) return null;
  const mhs = mhsFound.rowData;

  const mpRows = sheetToObjectsFiltered_('MahasiswaProgram', [eqFilter_('NIM', nim)]);
  let mpRow = null;
  let program = null;
  let programId = '';
  if (mpRows.length > 0) {
    mpRow = mpRows[mpRows.length - 1];
    programId = mpRow.ProgramID;
    const programRow = findRowByColumn_('Program', 'ID', programId);
    program = programRow ? programRow.rowData : null;
  }
  const tahunAjaranId = mhs.TahunAjaranID || getActiveTahunAjaranId_();

  const pembimbingFound = findRowByColumn_('Pembimbing', 'NIM', nim);
  let mentor = null, dosen = null;
  if (pembimbingFound) {
    if (pembimbingFound.rowData.MentorEmail) {
      const mentorFound = findRowByColumn_('Mentor', 'Email', pembimbingFound.rowData.MentorEmail);
      mentor = mentorFound ? mentorFound.rowData : null;
    }
    if (pembimbingFound.rowData.DosenNUPTK) {
      const dosenFound = findRowByColumn_('Dosen', 'NUPTK', pembimbingFound.rowData.DosenNUPTK);
      dosen = dosenFound ? dosenFound.rowData : null;
    }
  }

  return {
    nim: mhs.NIM,
    nama: mhs.Nama,
    wa: mhs.WhatsApp,
    email: mhs.Email,
    prodi: mhs.Prodi,
    fakultas: mhs.Fakultas,
    programId: programId,
    tahunAjaranId: tahunAjaranId,
    jenisProgram: program ? program.JenisProgram : '',
    namaProgram: program ? program.NamaProgram : '',
    mitra: mpRow ? mpRow.Mitra : '',
    lokasi: mpRow ? mpRow.Lokasi : '',
    tglAwal: mpRow ? mpRow.TanggalMulaiTugas : '',
    tglAkhir: mpRow ? mpRow.TanggalSelesaiTugas : '',
    mataKuliah: getMkRekognisiForMahasiswa_(nim, programId),
    mentorNama: mentor ? mentor.Nama : '',
    mentorJabatan: mentor ? mentor.Jabatan : '',
    mentorWa: mentor ? mentor.WhatsApp : '',
    mentorEmail: mentor ? mentor.Email : '',
    dplNama: dosen ? dosen.Nama : '',
    dplNuptk: dosen ? dosen.NUPTK : '',
    dplJabatan: dosen ? dosen.Jabatan : '',
    dplWa: dosen ? dosen.WhatsApp : '',
    dplEmail: dosen ? dosen.Email : '',
    dokumen: getDokumenPendukungForMahasiswa_(nim, tahunAjaranId)
  };
}

function getMkRekognisiForMahasiswa_(nim, programId) {
  const filters = [eqFilter_('NIM', nim)];
  if (programId) filters.push(eqFilter_('ProgramID', programId));
  return sheetToObjectsFiltered_('MkRekognisi', filters)
    .map(function (r) {
      return { id: r.ID, kode: r.KodeMK, nama: r.NamaMatakuliah, sks: r.SKS };
    });
}

// =====================================================================
// PATCH DOKUMEN PENDUKUNG: pencarian baris SEKARANG cocok berdasarkan
// NIM + TahunAjaranID (BUKAN lagi ProgramID, dan BUKAN NIM saja).
// Alasan pakai TahunAjaranID (bukan ProgramID): satu mahasiswa BISA
// mengikuti lebih dari satu program MBKM di tahun ajaran yang berbeda
// (mis. tahun lalu ikut program A, tahun ini program B) -- tapi dalam
// SATU tahun ajaran yang sama, mahasiswa dipastikan hanya mengikuti
// SATU program. Jadi NIM+TahunAjaranID sudah cukup unik untuk
// menentukan "penugasan MBKM mahasiswa ini di tahun ajaran ini",
// tanpa perlu bergantung pada ProgramID yang rapuh (lihat catatan
// panjang di kepala file soal MahasiswaProgram yang tidak lagi
// terisi konsisten sejak Bagian 1-3 pindah ke RPC Supabase).
//
// TahunAjaranID yang dipakai adalah TahunAjaranID MILIK MAHASISWA itu
// sendiri (kolom Mahasiswa.TahunAjaranID, diset SEKALI saat registrasi
// -- lihat handleRegister_), BUKAN "tahun ajaran aktif global saat
// ini". Kalau dipakai yang aktif global, begitu admin mengaktifkan
// tahun ajaran baru di antara sesi upload & sesi baca berikutnya,
// kunci pencocokan berubah lagi dan bug yang sama (dokumen "hilang")
// muncul lagi -- persis masalah ProgramID sebelumnya. TahunAjaranID
// per-mahasiswa stabil: sekali diset saat registrasi, tidak berubah
// lagi lewat alur yang sekarang dipakai frontend.
//
// SEMUA baris yang cocok NIM+TahunAjaranID digabung (bukan cuma ambil
// "baris terakhir") -- jaga-jaga kalau ada peninggalan baris duplikat
// dari bug versi lama, supaya dokumen yang sempat "kepencar" ke
// beberapa baris tetap tampil semua.
//
// sheetToObjects_ (BUKAN sheetToObjectsFiltered_) sengaja dipakai
// karena SELALU diurutkan "ID.asc" secara eksplisit di Supabase.gs --
// deterministik antar panggilan.
// =====================================================================

function getDokumenPendukungForMahasiswa_(nim, tahunAjaranId) {
  const defaultDokumen = { kerjasama: '', rps: '', krs: '', suratTugas: '', skDpl: '' };

  const all = sheetToObjects_('DokumenPendukung').filter(function (r) {
    if (r.NIM !== nim) return false;
    // Kalau tahunAjaranId tidak diketahui (kasus langka), fallback
    // ambil SEMUA baris milik NIM ini -- lebih baik tampil (mungkin
    // gabungan lintas tahun) daripada kosong sama sekali.
    if (tahunAjaranId) return r.TahunAjaranID === tahunAjaranId;
    return true;
  });
  if (all.length === 0) return defaultDokumen;

  // Gabungkan SEMUA baris yang cocok -- baris dengan ID lebih besar
  // (lebih baru, karena generateId_ berbasis timestamp, dan
  // sheetToObjects_ sudah terurut ID.asc) menimpa baris lebih lama
  // untuk kolom yang SAMA-SAMA terisi, tapi kolom yang HANYA terisi
  // di baris lama tetap ikut muncul -- tidak hilang begitu saja.
  const merged = { LinkSuratTugas: '', LinkSkDpl: '', LinkKerjasama: '', LinkRps: '', LinkKrs: '' };
  all.forEach(function (row) {
    if (row.LinkSuratTugas) merged.LinkSuratTugas = row.LinkSuratTugas;
    if (row.LinkSkDpl) merged.LinkSkDpl = row.LinkSkDpl;
    if (row.LinkKerjasama) merged.LinkKerjasama = row.LinkKerjasama;
    if (row.LinkRps) merged.LinkRps = row.LinkRps;
    if (row.LinkKrs) merged.LinkKrs = row.LinkKrs;
  });

  return {
    suratTugas: merged.LinkSuratTugas || '',
    skDpl: merged.LinkSkDpl || '',
    kerjasama: merged.LinkKerjasama || '',
    rps: merged.LinkRps || '',
    krs: merged.LinkKrs || ''
  };
}

function handleSaveProfile_(body) {
  const nim = body.nim;
  if (!nim) return errorResponse_('NIM wajib diisi.', 'VALIDATION');

  const now = nowIso_();
  const tahunAjaranId = body.tahunAjaranId || getActiveTahunAjaranId_();

  const mhsFound = findRowByColumn_('Mahasiswa', 'NIM', nim);
  const mhsPayload = {
    NIM: nim,
    Nama: body.nama || '',
    WhatsApp: body.wa || '',
    Email: body.email || '',
    Prodi: body.prodi || '',
    Fakultas: body.fakultas || '',
    TahunAjaranID: tahunAjaranId,
    DiperbaruiPada: now
  };
  if (mhsFound) {
    updateObjectRow_('Mahasiswa', mhsFound.rowNumber, mhsPayload);
  } else {
    mhsPayload.Password = body.password || generateId_('PWD').substring(0, 8);
    mhsPayload.DibuatPada = now;
    appendObjectRow_('Mahasiswa', mhsPayload);
  }

  let programId = '';
  if (body.namaProgram || body.jenisProgram) {
    programId = upsertProgramDefinition_(body.namaProgram, body.jenisProgram, now);
    upsertMahasiswaProgramAssignment_(nim, programId, body, tahunAjaranId, now);
  } else {
    const mpRows = sheetToObjects_('MahasiswaProgram').filter(function (r) { return r.NIM === nim; });
    if (mpRows.length > 0) programId = mpRows[mpRows.length - 1].ProgramID;
  }

  if (Array.isArray(body.mataKuliah)) {
    replaceMkRekognisi_(nim, programId, tahunAjaranId, body.mataKuliah);
  }

  if (body.dokumen) {
    saveDokumenPendukung_(nim, body.namaMahasiswa || body.nama, tahunAjaranId, programId, body.dokumen, now);
  }

  if (body.mentorEmail) {
    upsertMentor_(body.mentorEmail, body.mentorNama, body.mentorJabatan, body.mentorWa, body.mitra, now);
  }
  if (body.dplNuptk) {
    upsertDosen_(body.dplNuptk, body.dplNama, body.dplJabatan, body.dplWa, body.dplEmail, now);
  }

  upsertPembimbing_(nim, body.mentorEmail, body.dplNuptk, tahunAjaranId, now);

  const freshProfile = buildProfileObject_(nim);
  return successResponse_(freshProfile, 'Profil berhasil disimpan.');
}

function handleUploadDokumen_(body) {
  const nim = body.nim;
  const docType = body.docType;
  const fileName = body.fileName || (docType + '.pdf');
  const mimeType = body.mimeType || 'application/pdf';
  const fileData = body.fileData;

  if (!nim) return errorResponse_('NIM wajib diisi.', 'VALIDATION');

  const ALLOWED_DOC_TYPES = ['kerjasama', 'rps', 'krs', 'suratTugas', 'skDpl'];
  if (ALLOWED_DOC_TYPES.indexOf(docType) === -1) {
    return errorResponse_('Jenis dokumen tidak dikenali: ' + docType, 'VALIDATION');
  }
  if (!fileData || String(fileData).indexOf('data:') !== 0) {
    return errorResponse_('Data file tidak valid.', 'VALIDATION');
  }
  if (mimeType !== 'application/pdf') {
    return errorResponse_('Hanya format PDF yang diizinkan.', 'VALIDATION');
  }

  // Validasi ukuran di server juga -- jangan cuma percaya validasi
  // client. base64 di belakang koma "data:...;base64,XXXX".
  const base64Part = String(fileData).split(',')[1] || '';
  // 4 karakter base64 = 3 byte asli (perkiraan cepat, cukup akurat
  // untuk validasi batas atas 5MB, tidak perlu decode penuh dulu).
  const approxBytes = Math.floor(base64Part.length * 0.75);
  if (approxBytes > 5 * 1024 * 1024) {
    return errorResponse_('Ukuran file maksimal 5MB.', 'VALIDATION');
  }

  const mhsFound = findRowByColumn_('Mahasiswa', 'NIM', nim);
  if (!mhsFound) return errorResponse_('NIM tidak ditemukan.', 'NOT_FOUND');

  // ProgramID/TahunAjaranID TETAP dihitung & ditulis sebagai metadata
  // di baris (berguna untuk pelaporan/rekap), TAPI TIDAK LAGI dipakai
  // untuk MENCARI baris mana yang harus ditimpa -- lihat catatan PATCH
  // di kepala file dan di getDokumenPendukungForMahasiswa_.
  const mpRows = sheetToObjectsFiltered_('MahasiswaProgram', [eqFilter_('NIM', nim)]);
  const programId = mpRows.length > 0 ? mpRows[mpRows.length - 1].ProgramID : '';
  const tahunAjaranId = mhsFound.rowData.TahunAjaranID || getActiveTahunAjaranId_();

  let url;
  try {
    url = uploadDokumenPendukung_(
      nim, mhsFound.rowData.Nama, getTahunAjaranNama_(tahunAjaranId), docType, fileData, fileName
    );
  } catch (err) {
    Logger.log('handleUploadDokumen_ upload error: ' + err);
    return errorResponse_('Gagal mengunggah file ke Drive: ' + err.message, 'EXCEPTION');
  }

  const kolomMap = {
    suratTugas: 'LinkSuratTugas',
    skDpl: 'LinkSkDpl',
    kerjasama: 'LinkKerjasama',
    rps: 'LinkRps',
    krs: 'LinkKrs'
  };
  const kolom = kolomMap[docType];
  const now = nowIso_();

  // PATCH: cari baris milik NIM+TahunAjaranID ini (BUKAN lagi
  // ProgramID, BUKAN NIM saja) -- lihat catatan panjang di kepala
  // file dan di getDokumenPendukungForMahasiswa_. sheetToObjects_
  // (bukan filtered) supaya urutannya deterministik (ID.asc, lihat
  // Supabase.gs), jadi "all[all.length - 1]" konsisten = baris
  // paling baru dibuat untuk tahun ajaran ini.
  const all = sheetToObjects_('DokumenPendukung')
    .filter(function (r) { return r.NIM === nim && r.TahunAjaranID === tahunAjaranId; });
  const existing = all.length > 0 ? all[all.length - 1] : null;

  if (existing) {
    const payload = {};
    payload[kolom] = url;
    // ProgramID ikut disegarkan supaya metadata baris ini mengikuti
    // penugasan TERKINI mahasiswa -- TIDAK dipakai untuk mencari
    // baris mana yang dipakai, cuma dicatat. TahunAjaranID SENGAJA
    // tidak diubah (itu bagian dari kunci pencarian baris ini).
    payload.ProgramID = programId || existing.ProgramID || '';
    payload.DiperbaruiPada = now;
    updateObjectRow_('DokumenPendukung', existing.ID, payload);
  } else {
    const payload = {
      ID: generateId_('DOK'),
      NIM: nim,
      ProgramID: programId || '',
      TahunAjaranID: tahunAjaranId || '',
      DibuatPada: now,
      DiperbaruiPada: now
    };
    payload[kolom] = url;
    appendObjectRow_('DokumenPendukung', payload);
  }

  return successResponse_({ docType: docType, url: url }, fileName + ' berhasil diunggah.');
}


function getActiveTahunAjaranId_() {
  const list = sheetToObjectsFiltered_('TahunAjaran', [eqFilter_('StatusAktif', 'Aktif')]);
  return list.length > 0 ? list[0].ID : '';
}

function upsertProgramDefinition_(namaProgram, jenisProgram, now) {
  const existing = sheetToObjectsFiltered_('Program', [
    eqFilter_('NamaProgram', namaProgram || ''),
    eqFilter_('JenisProgram', jenisProgram || '')
  ]);
  if (existing.length > 0) return existing[0].ID;

  const newId = generateId_('PRG');
  appendObjectRow_('Program', {
    ID: newId,
    NamaProgram: namaProgram || '',
    JenisProgram: jenisProgram || '',
    DibuatPada: now
  });
  return newId;
}

function upsertMahasiswaProgramAssignment_(nim, programId, body, tahunAjaranId, now) {
  const mpRows = sheetToObjectsFiltered_('MahasiswaProgram', [eqFilter_('NIM', nim)]);
  const existing = mpRows.length > 0 ? mpRows[mpRows.length - 1] : null;

  const payload = {
    NIM: nim,
    ProgramID: programId,
    Mitra: body.mitra || '',
    Lokasi: body.lokasi || '',
    TanggalMulaiTugas: body.tglAwal || '',
    TanggalSelesaiTugas: body.tglAkhir || '',
    TahunAjaranID: tahunAjaranId
  };

  if (existing) {
    updateObjectRow_('MahasiswaProgram', existing.ID, payload);
  } else {
    payload.ID = generateId_('MP');
    payload.DibuatPada = now;
    appendObjectRow_('MahasiswaProgram', payload);
  }
}

function replaceMkRekognisi_(nim, programId, tahunAjaranId, mataKuliahList) {
  const all = sheetToObjectsFiltered_('MkRekognisi', [eqFilter_('NIM', nim), eqFilter_('ProgramID', programId)]);
  const now = nowIso_();

  const existingIds = {};
  all.forEach(function (r) {
    if (r.NIM === nim && r.ProgramID === programId) existingIds[r.ID] = true;
  });

  const idsToDelete = all
    .filter(function (r) { return r.NIM === nim && r.ProgramID === programId; })
    .map(function (r) { return r.ID; });
  idsToDelete.forEach(function (id) { deleteRow_('MkRekognisi', id); });

  mataKuliahList.forEach(function (mk) {
    const idToUse = (mk.id && existingIds[mk.id]) ? mk.id : generateId_('MK');
    appendObjectRow_('MkRekognisi', {
      ID: idToUse,
      NIM: nim,
      ProgramID: programId || '',
      KodeMK: mk.kode || '',
      NamaMatakuliah: mk.nama || '',
      SKS: mk.sks || '',
      TahunAjaranID: tahunAjaranId || '',
      DibuatPada: now,
      DiperbaruiPada: now
    });
  });
}

// PATCH: pencarian baris SEKARANG cocok berdasarkan NIM+TahunAjaranID
// (BUKAN lagi ProgramID) -- sama pola dengan handleUploadDokumen_ dan
// getDokumenPendukungForMahasiswa_ di atas. Jalur ini dipanggil dari
// handleSaveProfile_ (jalur lama, saat ini tidak lagi dipakai frontend
// karena Bagian 4 sudah lewat handleUploadDokumen_ satu-satu -- tetap
// disamakan polanya untuk jaga-jaga kalau suatu saat dipakai lagi).
function saveDokumenPendukung_(nim, namaMahasiswa, tahunAjaranId, programId, dokumen, now) {
  const jenisList = ['suratTugas', 'skDpl', 'kerjasama', 'rps', 'krs'];
  const kolomMap = {
    suratTugas: 'LinkSuratTugas',
    skDpl: 'LinkSkDpl',
    kerjasama: 'LinkKerjasama',
    rps: 'LinkRps',
    krs: 'LinkKrs'
  };

  const all = sheetToObjects_('DokumenPendukung')
    .filter(function (r) { return r.NIM === nim && r.TahunAjaranID === tahunAjaranId; });
  const existing = all.length > 0 ? all[all.length - 1] : null;

  const payload = {};
  jenisList.forEach(function (jenis) {
    const value = dokumen[jenis];
    const kolom = kolomMap[jenis];
    if (!value) {
      if (existing) payload[kolom] = existing[kolom] || '';
      return;
    }
    if (String(value).indexOf('data:') === 0) {
      payload[kolom] = uploadDokumenPendukung_(nim, namaMahasiswa, getTahunAjaranNama_(tahunAjaranId), jenis, value, jenis + '.pdf');
    } else {
      payload[kolom] = value;
    }
  });

  payload.DiperbaruiPada = now;

  if (existing) {
    payload.ProgramID = programId || existing.ProgramID || '';
    updateObjectRow_('DokumenPendukung', existing.ID, payload);
  } else {
    payload.ID = generateId_('DOK');
    payload.NIM = nim;
    payload.ProgramID = programId || '';
    payload.TahunAjaranID = tahunAjaranId || '';
    payload.DibuatPada = now;
    appendObjectRow_('DokumenPendukung', payload);
  }
}

function getTahunAjaranNama_(tahunAjaranId) {
  if (!tahunAjaranId) return '';
  const found = findRowByColumn_('TahunAjaran', 'ID', tahunAjaranId);
  return found ? found.rowData.NamaTahunAjaran : '';
}

function upsertMentor_(email, nama, jabatan, wa, namaMitra, now) {
  const found = findRowByColumn_('Mentor', 'Email', email);
  const payload = {
    Nama: nama || '', Jabatan: jabatan || '', WhatsApp: wa || '',
    NamaMitra: namaMitra || '', DiperbaruiPada: now
  };
  if (found) {
    updateObjectRow_('Mentor', found.rowNumber, payload);
  } else {
    payload.Email = email;
    payload.DibuatPada = now;
    appendObjectRow_('Mentor', payload);
  }
}

function upsertDosen_(nuptk, nama, jabatan, wa, email, now) {
  const found = findRowByColumn_('Dosen', 'NUPTK', nuptk);
  const payload = {
    Nama: nama || '', Jabatan: jabatan || '', WhatsApp: wa || '',
    Email: email || '', DiperbaruiPada: now
  };
  if (found) {
    updateObjectRow_('Dosen', found.rowNumber, payload);
  } else {
    payload.NUPTK = nuptk;
    payload.DibuatPada = now;
    appendObjectRow_('Dosen', payload);
  }
}

function upsertPembimbing_(nim, mentorEmail, dosenNuptk, tahunAjaranId, now) {
  const found = findRowByColumn_('Pembimbing', 'NIM', nim);
  const payload = {
    MentorEmail: mentorEmail || '',
    DosenNUPTK: dosenNuptk || '',
    TahunAjaranID: tahunAjaranId || '',
    DiperbaruiPada: now
  };
  if (found) {
    updateObjectRow_('Pembimbing', found.rowNumber, payload);
  } else {
    payload.ID = generateId_('PBM');
    payload.NIM = nim;
    payload.DibuatPada = now;
    appendObjectRow_('Pembimbing', payload);
  }
}

// ===================================================================
// LOGBOOK
// ===================================================================

function handleGetLogbooks_(params) {
  const nim = params.nim;
  if (!nim) return errorResponse_('NIM wajib diisi.', 'VALIDATION');

  return successResponse_(buildLogbooksList_(nim));
}

function buildLogbooksList_(nim) {
  const rows = sheetToObjectsFiltered_('Logbook', [eqFilter_('NIM', nim)]);
  return rows.map(rowToLogbookObject_).sort(function (a, b) {
    return new Date(b.tanggal) - new Date(a.tanggal);
  });
}

function rowToLogbookObject_(row) {
  let pemetaanMk = [];
  try { pemetaanMk = row.PemetaanMatkul ? JSON.parse(row.PemetaanMatkul) : []; } catch (e) { pemetaanMk = []; }

  let fotoLinks = [];
  try { fotoLinks = row.FotoLinks ? JSON.parse(row.FotoLinks) : []; } catch (e) { fotoLinks = []; }

  return {
    id: row.ID,
    tanggal: row.Tanggal,
    kegiatan: row.Kegiatan ? String(row.Kegiatan).split('|') : [],
    durasi: row.Durasi,
    deskripsi: row.Deskripsi,
    pemetaanMk: pemetaanMk,
    foto: fotoLinks,
    status: row.Status,
    catatanRevisi: row.CatatanRevisi || ''
  };
}

function handleSaveLogbook_(body) {
  const nim = body.nim;
  if (!nim) return errorResponse_('NIM wajib diisi.', 'VALIDATION');

  const now = nowIso_();
  const isEdit = !!body.id;
  const logbookId = body.id || generateId_('LB');

  const fotoInput = Array.isArray(body.foto) ? body.foto : [];
  const fotoBase64 = fotoInput.filter(function (f) { return String(f).indexOf('data:') === 0; });
  const fotoLinkLama = fotoInput.filter(function (f) { return String(f).indexOf('data:') !== 0; });

  let fotoLinksFinal = fotoLinkLama;
  let fotoFolderId = '';

  if (fotoBase64.length > 0) {
    const uploadResult = uploadLogbookFotos_(
      nim, body.namaMahasiswa, body.tahunAjaran, logbookId, fotoBase64
    );
    fotoFolderId = uploadResult.folderId;
    fotoLinksFinal = fotoLinkLama.concat(uploadResult.links);
  }

  const payload = {
    NIM: nim,
    Tanggal: body.tanggal || todayWita_(),
    Kegiatan: Array.isArray(body.kegiatan) ? body.kegiatan.join('|') : (body.kegiatan || ''),
    Durasi: body.durasi || 0,
    Deskripsi: body.deskripsi || '',
    PemetaanMatkul: JSON.stringify(body.pemetaanMk || []),
    FotoLinks: JSON.stringify(fotoLinksFinal),
    Status: body.status || 'Draf',
    CatatanRevisi: body.catatanRevisi || '',
    DiperbaruiPada: now
  };
  if (fotoFolderId) payload.FotoFolderID = fotoFolderId;

  if (isEdit) {
    const found = findRowByColumn_('Logbook', 'ID', logbookId);
    if (found) {
      updateObjectRow_('Logbook', found.rowNumber, payload);
    } else {
      payload.ID = logbookId;
      payload.DibuatPada = now;
      appendObjectRow_('Logbook', payload);
    }
  } else {
    payload.ID = logbookId;
    payload.DibuatPada = now;
    appendObjectRow_('Logbook', payload);
  }

  const freshLogbooks = buildLogbooksList_(nim);
  return successResponse_(freshLogbooks, 'Logbook berhasil disimpan.');
}

function handleDeleteLogbook_(body) {
  const found = findRowByColumn_('Logbook', 'ID', body.id);

  if (!found) {
    // SEMENTARA dikembalikan jadi error keras (BUKAN idempotent lagi) --
    // ternyata findRowByColumn_ pernah gagal menemukan baris yang
    // SUNGGUH masih ada, dan kalau itu dianggap "sudah terhapus" begitu
    // saja, hasilnya lebih parah: mahasiswa mengira logbook-nya sudah
    // hilang (toast sukses, hilang dari layar) padahal sebenarnya masih
    // ada di server -- baru ketahuan pas refresh/buka di HP lain.
    //
    // Log diagnostik di bawah ini untuk melacak akar masalahnya: apakah
    // ID yang dikirim benar-benar tidak ada di sheet, atau ada tapi
    // findRowByColumn_/sheetToObjects_ gagal menemukannya (mis. masalah
    // cache, tipe data, atau whitespace tersembunyi pada ID).
    try {
      const semuaId = sheetToObjectsFiltered_('Logbook', [eqFilter_('NIM', body.nim)])
        .map(function (r) { return r.ID; });
      Logger.log('handleDeleteLogbook_ NOT FOUND -- dicari: "' + body.id + '" (nim=' + body.nim + '). ' +
        'ID yang ADA untuk NIM ini sekarang: ' + JSON.stringify(semuaId));
    } catch (diagErr) {
      Logger.log('handleDeleteLogbook_ gagal ambil log diagnostik: ' + diagErr);
    }

    return errorResponse_('Logbook tidak ditemukan.', 'NOT_FOUND');
  }

  // Beda kasus dari "sudah terhapus": ID-nya ADA tapi kepunyaan NIM
  // lain -- ini pelanggaran otorisasi, jangan diperlakukan sebagai
  // sukses diam-diam.
  if (found.rowData.NIM !== body.nim) {
    return errorResponse_('Logbook ini bukan milik Anda.', 'FORBIDDEN');
  }

  deleteRow_('Logbook', found.rowNumber);
  deleteLogbookFolder_(body.nim, body.namaMahasiswa, body.tahunAjaran, body.id);

  const freshLogbooks = buildLogbooksList_(body.nim);
  return successResponse_(freshLogbooks, 'Logbook berhasil dihapus.');
}

// ===================================================================
// LAPORAN AKHIR
// ===================================================================

function handleGetLaporan_(params) {
  const nim = params.nim;
  if (!nim) return errorResponse_('NIM wajib diisi.', 'VALIDATION');

  return successResponse_(buildLaporanObject_(nim));
}

function buildLaporanObject_(nim) {
  const found = findRowByColumn_('Laporan', 'NIM', nim);
  if (!found) return null;

  const row = found.rowData;
  return {
    id: row.ID,
    tanggal: row.Tanggal,
    fileName: row.NamaFile,
    fileLink: row.FileLink,
    status: row.Status,
    catatanRevisi: row.CatatanRevisi || ''
  };
}

function handleSaveLaporan_(body) {
  const nim = body.nim;
  if (!nim) return errorResponse_('NIM wajib diisi.', 'VALIDATION');

  const now = nowIso_();
  const found = findRowByColumn_('Laporan', 'NIM', nim);
  const laporanId = (found && found.rowData.ID) || generateId_('LAP');

  let fileId = found ? found.rowData.FileID : '';
  let fileLink = found ? found.rowData.FileLink : '';

  if (body.fileData && String(body.fileData).indexOf('data:') === 0) {
    const uploadResult = uploadLaporanFile_(
      nim, body.namaMahasiswa, body.tahunAjaran, laporanId, body.fileData, body.fileName
    );
    fileId = uploadResult.fileId;
    fileLink = uploadResult.fileLink;
  }

  const payload = {
    NIM: nim,
    Tanggal: body.tanggal || todayWita_(),
    NamaFile: body.fileName || '',
    FileID: fileId,
    FileLink: fileLink,
    Status: body.status || 'Menunggu Persetujuan Mentor',
    DiperbaruiPada: now
  };

  if (found) {
    updateObjectRow_('Laporan', found.rowNumber, payload);
  } else {
    payload.ID = laporanId;
    payload.CatatanRevisi = '';
    payload.DibuatPada = now;
    appendObjectRow_('Laporan', payload);
  }

  const freshLaporan = buildLaporanObject_(nim);
  return successResponse_(freshLaporan, 'Laporan Akhir berhasil disimpan.');
}

function handleDeleteLaporan_(body) {
  const found = findRowByColumn_('Laporan', 'NIM', body.nim);
  if (!found) return errorResponse_('Laporan tidak ditemukan.', 'NOT_FOUND');

  deleteRow_('Laporan', found.rowNumber);
  return successResponse_(null, 'Laporan berhasil dihapus.');
}

// ===================================================================
// MASTER DATA
// ===================================================================

function handleGetMasterData_() {
  const fakultas = sheetToObjects_('Fakultas').map(function (r) { return r.NamaFakultas; });
  const prodi = sheetToObjects_('Prodi').map(function (r) { return { nama: r.NamaProdi, fakultas: r.NamaFakultas }; });
  const tahunAjaranAktif = sheetToObjects_('TahunAjaran').filter(function (r) { return r.StatusAktif === 'Aktif'; });

  const jenisProgram = [
    'Kampus Mengajar Berdampak', 'Magang Berdampak', 'Studi Independen Berdampak',
    'Pertukaran Mahasiswa Berdampak', 'Bina Desa Berdampak', 'Kewirausahaan Berdampak',
    'Proyek Kemanusiaan Berdampak'
  ];

  return successResponse_({
    fakultas: fakultas,
    prodi: prodi,
    jenisProgram: jenisProgram,
    tahunAjaranAktif: tahunAjaranAktif.length > 0 ? tahunAjaranAktif[0] : null
  });
}

function handleGetProgramSuggestions_() {
  const rows = sheetToObjects_('Program');

  const namaProgram = distinctNonEmptySorted_(rows.map(function (r) { return r.NamaProgram; }));
  const mitra = distinctNonEmptySorted_(rows.map(function (r) { return r.Mitra; }));

  return successResponse_({
    namaProgram: namaProgram,
    mitra: mitra
  });
}

function distinctNonEmptySorted_(values) {
  const seen = {};
  const result = [];
  values.forEach(function (v) {
    const trimmed = v ? String(v).trim() : '';
    if (!trimmed || seen[trimmed]) return;
    seen[trimmed] = true;
    result.push(trimmed);
  });
  result.sort(function (a, b) { return a.localeCompare(b, 'id'); });
  return result;
}

// ===================================================================
// REVIEWER (Magic Link Mentor/DPL)
// ===================================================================

// Dipisah dari handleGetReviewerQueue_ (bukan bagian dari
// sheetToObjects_/Utils.gs) -- konversi tanggal ke "tengah malam lokal"
// yang aman terhadap: (a) nilai kosong, (b) Date object bawaan
// SpreadsheetApp (kolom bertipe Date otomatis jadi objek Date), dan
// (c) string tanggal biasa. Dipakai HANYA untuk perhitungan progres
// waktu penugasan reviewer, bukan util tanggal umum aplikasi.
function reviewerDateOnly_(val) {
  if (!val) return null;
  const d = (val instanceof Date) ? val : new Date(val);
  if (isNaN(d.getTime())) return null;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

const REVIEWER_MS_PER_DAY_ = 24 * 60 * 60 * 1000;

// Membangun daftar ringkas mahasiswa bimbingan berikut data progres
// yang dipakai di tab "Mahasiswa" ReviewerView.jsx (search, export
// Excel, badge & pesan WA "Perlu Perhatian"). Field yang dihasilkan
// sengaja mengikuti kontrak yang sama dengan yang dipakai
// AdminFakultasView.jsx (progressPercentage, timePercentage, isAtRisk,
// currentHours, targetHours, wa, mitra, logbookCount) supaya frontend
// konsisten di semua portal.
//
// Ditambahkan (untuk export Excel reviewer -- lihat handleExportExcel
// di ReviewerView.jsx): jenisProgram/namaProgram (join ke sheet
// Program), mataKuliah lengkap dengan percentage per matkul,
// laporanFileLink, dan dokumen.skDpl.
function reviewerBuildMahasiswaRingkas_(mahasiswaList, logbookRows, laporanRows, dokumenRows, nimInFilter) {
  const nimList = mahasiswaList.map(function (m) { return m.NIM; });
  if (nimList.length === 0) return [];

  const mpRows = sheetToObjectsFiltered_('MahasiswaProgram', [nimInFilter]);
  const mkRows = sheetToObjectsFiltered_('MkRekognisi', [nimInFilter]);
  const programRows = sheetToObjects_('Program');

  const programById = {};
  programRows.forEach(function (r) { programById[r.ID] = r; });

  // Assignment penugasan TERAKHIR per NIM -- pola sama dengan
  // buildProfileObject_ (mpRows[mpRows.length - 1] per NIM). Karena
  // sheetToObjectsFiltered_ mengembalikan baris sesuai urutan sheet
  // (kronologis), overwrite berurutan otomatis menyisakan baris
  // terakhir per NIM.
  const mpByNim = {};
  mpRows.forEach(function (r) { mpByNim[r.NIM] = r; });

  const mkByNim = {};
  mkRows.forEach(function (r) {
    if (!mkByNim[r.NIM]) mkByNim[r.NIM] = [];
    mkByNim[r.NIM].push(r);
  });

  const logbooksByNim = {};
  logbookRows.forEach(function (r) {
    if (!logbooksByNim[r.NIM]) logbooksByNim[r.NIM] = [];
    logbooksByNim[r.NIM].push(r);
  });

  const laporanByNim = {};
  laporanRows.forEach(function (r) { laporanByNim[r.NIM] = r; });

  // Dokumen pendukung TERAKHIR per NIM -- sama polanya dengan mpByNim
  // (overwrite berurutan menyisakan baris terakhir per NIM).
  const dokumenByNim = {};
  (dokumenRows || []).forEach(function (r) { dokumenByNim[r.NIM] = r; });

  const today = reviewerDateOnly_(new Date());

  return mahasiswaList.map(function (m) {
    const nim = m.NIM;
    const mp = mpByNim[nim] || null;
    const mataKuliahRows = mkByNim[nim] || [];
    const logbooksForNim = logbooksByNim[nim] || [];
    const programId = mp ? mp.ProgramID : '';
    const program = programId ? programById[programId] : null;

    // Total jam per KodeMK (gabungan semua logbook BUKAN Draf) --
    // JSON.parse tiap logbook cuma sekali di sini, lalu dipakai untuk
    // semua matkul, bukan di-parse ulang per matkul.
    const jamPerKodeMk = {};
    logbooksForNim.forEach(function (lb) {
      if (lb.Status === 'Draf') return;
      let pemetaan = [];
      try { pemetaan = lb.PemetaanMatkul ? JSON.parse(lb.PemetaanMatkul) : []; } catch (e) { pemetaan = []; }
      pemetaan.forEach(function (p) {
        const kode = p.kodeMk;
        if (!kode) return;
        jamPerKodeMk[kode] = (jamPerKodeMk[kode] || 0) + (Number(p.jam) || 0);
      });
    });

    let targetHours = 0;
    let currentHours = 0;
    const mataKuliah = mataKuliahRows.map(function (mk) {
      const mkTargetHours = (parseInt(mk.SKS, 10) || 0) * 45;
      const mkCurrentHours = jamPerKodeMk[mk.KodeMK] || 0;
      const mkPercentage = mkTargetHours > 0
        ? Math.min(100, Math.round((mkCurrentHours / mkTargetHours) * 100))
        : 0;

      targetHours += mkTargetHours;
      currentHours += mkCurrentHours;

      return {
        kode: mk.KodeMK,
        nama: mk.NamaMatakuliah,
        sks: mk.SKS,
        targetHours: mkTargetHours,
        currentHours: mkCurrentHours,
        percentage: mkPercentage
      };
    });

    const progressPercentage = targetHours > 0
      ? Math.min(100, Math.round((currentHours / targetHours) * 100))
      : 0;

    // Progres waktu penugasan (tglAwal -> tglAkhir vs hari ini), sama
    // logikanya dengan overallProgress di App.jsx (Dashboard Mahasiswa).
    let timePercentage = null;
    const start = mp ? reviewerDateOnly_(mp.TanggalMulaiTugas) : null;
    const end = mp ? reviewerDateOnly_(mp.TanggalSelesaiTugas) : null;
    if (start && end) {
      const totalSpan = Math.round((end - start) / REVIEWER_MS_PER_DAY_);
      if (totalSpan > 0) {
        const elapsed = Math.max(0, Math.min(totalSpan, Math.round((today - start) / REVIEWER_MS_PER_DAY_)));
        timePercentage = Math.min(100, Math.max(0, Math.round((elapsed / totalSpan) * 100)));
      }
    }

    // "Perlu Perhatian" hanya bisa dinilai kalau ada target jam DAN
    // progres waktu (butuh matkul rekognisi + tanggal penugasan
    // terisi) -- tanpa itu, isAtRisk sengaja false (bukan dianggap
    // aman, tapi memang belum bisa dinilai).
    const isAtRisk = (targetHours > 0 && timePercentage !== null)
      ? (progressPercentage < timePercentage)
      : false;

    const logbookCount = {
      total: logbooksForNim.length,
      disetujui: logbooksForNim.filter(function (r) { return r.Status === 'Disetujui'; }).length,
      pending: logbooksForNim.filter(function (r) {
        return r.Status === 'Menunggu Persetujuan Mentor' || r.Status === 'Menunggu Persetujuan DPL';
      }).length,
      revisi: logbooksForNim.filter(function (r) {
        return r.Status === 'Revisi Mentor' || r.Status === 'Revisi DPL';
      }).length,
      draft: logbooksForNim.filter(function (r) { return r.Status === 'Draf'; }).length
    };

    const laporan = laporanByNim[nim];
    const dokumenRow = dokumenByNim[nim];

    return {
      id: nim,
      nim: nim,
      nama: m.Nama,
      prodi: m.Prodi,
      wa: m.WhatsApp || '',
      mitra: mp ? mp.Mitra : '',
      jenisProgram: program ? program.JenisProgram : '',
      namaProgram: program ? program.NamaProgram : '',
      tglAwal: mp ? mp.TanggalMulaiTugas : '',
      tglAkhir: mp ? mp.TanggalSelesaiTugas : '',
      mataKuliah: mataKuliah,
      currentHours: currentHours,
      targetHours: targetHours,
      progressPercentage: progressPercentage,
      timePercentage: timePercentage,
      isAtRisk: isAtRisk,
      logbookCount: logbookCount,
      statusLaporan: laporan ? laporan.Status : 'Belum Disubmit',
      laporanFileLink: laporan ? laporan.FileLink : '',
      dokumen: {
        skDpl: dokumenRow ? (dokumenRow.LinkSkDpl || '') : ''
      }
    };
  });
}

function handleGetReviewerQueue_(params) {
  const tokenInfo = parseReviewerToken_(params.token);
  if (!tokenInfo.valid) {
    return errorResponse_('Link reviewer tidak valid atau sudah tidak berlaku: ' + tokenInfo.reason, 'INVALID_TOKEN');
  }

  const nimList = getNimListForReviewerToken_(tokenInfo);
  const nimSet = {};
  nimList.forEach(function (n) { nimSet[n] = true; });

  let mahasiswaList = [], logbookRows = [], laporanRows = [], dokumenRows = [], mkRows = [];
  if (nimList.length > 0) {
    mahasiswaList = sheetToObjectsByNimChunked_('Mahasiswa', nimList);
    logbookRows = sheetToObjectsByNimChunked_('Logbook', nimList);
    laporanRows = sheetToObjectsByNimChunked_('Laporan', nimList);
    dokumenRows = sheetToObjectsByNimChunked_('DokumenPendukung', nimList);
    mkRows = sheetToObjectsByNimChunked_('MkRekognisi', nimList);
  }

  const mhsByNim = {};
  mahasiswaList.forEach(function (m) { mhsByNim[m.NIM] = m; });

  // PATCH PEMETAAN MK DI ANTREAN REVIEW: sebelumnya nama matakuliah dari
  // pemetaanMk logbook HANYA tersedia di halaman Detail Mahasiswa (lewat
  // getMahasiswaDetailForReviewer, yang membawa daftar mataKuliah mahasiswa
  // itu). Di tab Antrean Review, pemetaanMk cuma berisi { kodeMk, jam } --
  // reviewer tidak tahu itu kode matkul apa tanpa buka detail dulu.
  //
  // Lookup di bawah ini: key "<NIM>||<KodeMK>" -> NamaMatakuliah, dibangun
  // dari mkRows (SEMUA mahasiswa dalam antrean reviewer ini, bukan cuma 1
  // NIM) supaya bisa dipakai untuk logbook siapa saja di pendingLogs.
  const mkNamaByKey_ = {};
  mkRows.forEach(function (r) {
    mkNamaByKey_[r.NIM + '||' + r.KodeMK] = r.NamaMatakuliah;
  });

  const pendingLogs = logbookRows
    .filter(function (r) {
      if (tokenInfo.role === 'mentor') return r.Status === 'Menunggu Persetujuan Mentor';
      return r.Status === 'Menunggu Persetujuan DPL';
    })
    .map(function (r) {
      const obj = rowToLogbookObject_(r);
      obj.nim = r.NIM;
      obj.mahasiswa = mhsByNim[r.NIM] ? { nama: mhsByNim[r.NIM].Nama, nim: r.NIM } : null;
      // Tempel nama MK + jam ke tiap entri pemetaanMk (fallback ke kode
      // MK mentah kalau baris MkRekognisi-nya tidak ketemu -- mis. mahasiswa
      // sudah ganti/hapus matkul itu setelah logbook ini dibuat, supaya
      // reviewer tetap lihat sesuatu yang bermakna, bukan kosong).
      obj.pemetaanMk = (obj.pemetaanMk || []).map(function (p) {
        const nama = mkNamaByKey_[r.NIM + '||' + p.kodeMk];
        return { kodeMk: p.kodeMk, jam: p.jam, nama: nama || p.kodeMk };
      });
      return obj;
    });

  const pendingLaporan = laporanRows
    .filter(function (r) {
      if (tokenInfo.role === 'mentor') return r.Status === 'Menunggu Persetujuan Mentor';
      return r.Status === 'Menunggu Persetujuan DPL';
    })
    .map(function (r) {
      return {
        id: r.ID, nim: r.NIM, tanggal: r.Tanggal, fileName: r.NamaFile,
        fileLink: r.FileLink, status: r.Status,
        mahasiswa: mhsByNim[r.NIM] ? { nama: mhsByNim[r.NIM].Nama, nim: r.NIM } : null
      };
    });

  const mahasiswaRingkas = nimInFilter
    ? reviewerBuildMahasiswaRingkas_(mahasiswaList, logbookRows, laporanRows, dokumenRows, nimInFilter)
    : [];

  return successResponse_({
    reviewer: buildReviewerIdentity_(tokenInfo),
    mahasiswa: mahasiswaRingkas,
    pendingLogs: pendingLogs,
    pendingLaporan: pendingLaporan
  });
}

function getNimListForReviewerToken_(tokenInfo) {
  if (tokenInfo.role === 'mentor') {
    return sheetToObjectsFiltered_('Pembimbing', [eqFilter_('MentorEmail', tokenInfo.email)])
      .map(function (r) { return r.NIM; });
  }
  return sheetToObjectsFiltered_('Pembimbing', [eqFilter_('DosenNUPTK', tokenInfo.nuptk)])
    .map(function (r) { return r.NIM; });
}

function buildReviewerIdentity_(tokenInfo) {
  if (tokenInfo.role === 'mentor') {
    return { role: 'mentor', nama: tokenInfo.mentor.Nama || '', email: tokenInfo.email };
  }
  return { role: 'dpl', nama: tokenInfo.dosen.Nama || '', nuptk: tokenInfo.nuptk };
}

function handleGetMahasiswaDetailForReviewer_(params) {
  const nim = params.nim;
  if (!nim) return errorResponse_('NIM wajib diisi.', 'VALIDATION');

  const tokenInfo = parseReviewerToken_(params.token);
  if (!tokenInfo.valid) {
    return errorResponse_('Link reviewer tidak valid atau sudah tidak berlaku: ' + tokenInfo.reason, 'INVALID_TOKEN');
  }

  const allowedNimList = getNimListForReviewerToken_(tokenInfo);
  if (allowedNimList.indexOf(nim) === -1) {
    return errorResponse_('Mahasiswa ini bukan bimbingan Anda.', 'FORBIDDEN');
  }

  const mhsFound = findRowByColumn_('Mahasiswa', 'NIM', nim);
  if (!mhsFound) return errorResponse_('Mahasiswa tidak ditemukan.', 'NOT_FOUND');

  const logbooks = sheetToObjectsFiltered_('Logbook', [eqFilter_('NIM', nim)])
    .map(rowToLogbookObject_)
    .sort(function (a, b) { return new Date(b.tanggal) - new Date(a.tanggal); });

  const laporanRows = sheetToObjectsFiltered_('Laporan', [eqFilter_('NIM', nim)]);
  const laporan = laporanRows.map(function (r) {
    return { id: r.ID, tanggal: r.Tanggal, fileName: r.NamaFile, fileLink: r.FileLink, status: r.Status };
  });

  const mpRows = sheetToObjectsFiltered_('MahasiswaProgram', [eqFilter_('NIM', nim)]);
  const programId = mpRows.length > 0 ? mpRows[mpRows.length - 1].ProgramID : '';
  const mataKuliah = getMkRekognisiForMahasiswa_(nim, programId);

  return successResponse_({
    mahasiswa: { nim: mhsFound.rowData.NIM, nama: mhsFound.rowData.Nama, prodi: mhsFound.rowData.Prodi },
    mataKuliah: mataKuliah,
    logbooks: logbooks,
    laporan: laporan
  });
}

function handleReviewApprove_(body) {
  const tokenInfo = parseReviewerToken_(body.token);
  if (!tokenInfo.valid) {
    return errorResponse_('Link reviewer tidak valid atau sudah tidak berlaku: ' + tokenInfo.reason, 'INVALID_TOKEN');
  }

  const sheetName = body.type === 'laporan' ? 'Laporan' : 'Logbook';
  const found = findRowByColumn_(sheetName, 'ID', body.id);
  if (!found) return errorResponse_('Data tidak ditemukan.', 'NOT_FOUND');

  const allowedNimList = getNimListForReviewerToken_(tokenInfo);
  if (allowedNimList.indexOf(found.rowData.NIM) === -1) {
    return errorResponse_('Data ini bukan milik mahasiswa bimbingan Anda.', 'FORBIDDEN');
  }

  const currentStatus = found.rowData.Status;
  const label = body.type === 'laporan' ? 'Laporan' : 'Logbook';

  if (tokenInfo.role === 'mentor') {
    if (currentStatus !== 'Menunggu Persetujuan Mentor') {
      return errorResponse_(
        'Status saat ini adalah "' + currentStatus + '". Tidak memerlukan persetujuan Mentor.',
        'FORBIDDEN'
      );
    }
    updateObjectRow_(sheetName, found.rowNumber, {
      Status: 'Menunggu Persetujuan DPL',
      DiperbaruiPada: nowIso_()
    });
    return successResponse_(
      { id: body.id },
      label + ' disetujui Mentor. Menunggu persetujuan DPL.'
    );
  }

  if (currentStatus !== 'Menunggu Persetujuan DPL') {
    return errorResponse_(
      currentStatus === 'Menunggu Persetujuan Mentor'
        ? label + ' belum disetujui Mentor. Silakan tunggu Mentor mereview terlebih dahulu.'
        : 'Status saat ini adalah "' + currentStatus + '". Tidak memerlukan persetujuan DPL.',
      'FORBIDDEN'
    );
  }
  updateObjectRow_(sheetName, found.rowNumber, {
    Status: 'Disetujui',
    DiperbaruiPada: nowIso_()
  });
  return successResponse_({ id: body.id }, label + ' disetujui.');
}

function handleReviewRevisi_(body) {
  if (!body.catatan || !String(body.catatan).trim()) {
    return errorResponse_('Catatan revisi tidak boleh kosong.', 'VALIDATION');
  }

  const tokenInfo = parseReviewerToken_(body.token);
  if (!tokenInfo.valid) {
    return errorResponse_('Link reviewer tidak valid atau sudah tidak berlaku: ' + tokenInfo.reason, 'INVALID_TOKEN');
  }

  const sheetName = body.type === 'laporan' ? 'Laporan' : 'Logbook';
  const found = findRowByColumn_(sheetName, 'ID', body.id);
  if (!found) return errorResponse_('Data tidak ditemukan.', 'NOT_FOUND');

  const allowedNimList = getNimListForReviewerToken_(tokenInfo);
  if (allowedNimList.indexOf(found.rowData.NIM) === -1) {
    return errorResponse_('Data ini bukan milik mahasiswa bimbingan Anda.', 'FORBIDDEN');
  }

  const revisiStatus = tokenInfo.role === 'mentor' ? 'Revisi Mentor' : 'Revisi DPL';

  updateObjectRow_(sheetName, found.rowNumber, {
    Status: revisiStatus,
    CatatanRevisi: body.catatan,
    DiperbaruiPada: nowIso_()
  });
  return successResponse_(
    { id: body.id },
    'Dikembalikan untuk revisi oleh ' + (tokenInfo.role === 'mentor' ? 'Mentor' : 'DPL') + '.'
  );
}

// ===================================================================
// SUPABASE REST HELPER -- dipakai KHUSUS untuk cooldown reminder per
// nomor WA (lihat reminder_cooldown.sql: check_reminder_cooldown &
// mark_reminder_sent). Bukan pengganti sheetToObjects_/dkk di atas --
// itu tetap dipakai untuk semua tabel lain seperti biasa.
//
// WAJIB: isi SUPABASE_URL & SUPABASE_SERVICE_KEY di Script
// Properties (Project Settings > Script Properties di editor Apps
// Script) -- JANGAN hardcode service_role key langsung di source code
// ini, key itu setara akses penuh ke seluruh database (bypass RLS).
// ===================================================================

function callSupabaseRpc_(fnName, payload) {
  const props = PropertiesService.getScriptProperties();
  const supabaseUrl = props.getProperty('SUPABASE_URL');
  const serviceKey = props.getProperty('SUPABASE_SERVICE_KEY');

  if (!supabaseUrl || !serviceKey) {
    throw new Error('SUPABASE_URL / SUPABASE_SERVICE_KEY belum diisi di Script Properties.');
  }

  const res = UrlFetchApp.fetch(supabaseUrl.replace(/\/+$/, '') + '/rest/v1/rpc/' + fnName, {
    method: 'post',
    contentType: 'application/json',
    headers: {
      apikey: serviceKey,
      Authorization: 'Bearer ' + serviceKey
    },
    payload: JSON.stringify(payload || {}),
    muteHttpExceptions: true
  });

  const code = res.getResponseCode();
  const text = res.getContentText();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch (e) { json = null; }

  if (code < 200 || code >= 300) {
    const msg = (json && (json.message || json.hint || json.error)) || text || ('HTTP ' + code);
    throw new Error('Supabase RPC ' + fnName + ' gagal: ' + msg);
  }
  return json;
}

/**
 * Cek apakah nomor WA/kanal ini boleh dikirimi reminder sekarang
 * (cooldown 3x24 jam / 72 jam, lintas mahasiswa -- lihat
 * reminder_cooldown.sql). "wa" di sini bisa berupa nomor WA ASLI atau
 * key email berprefix "email:" (lihat buildEmailCooldownKey_) --
 * RPC-nya generik, cuma menyimpan string key.
 *
 * GAGAL-AMAN: kalau Supabase/Script Properties bermasalah, kembalikan
 * { allowed: true, degraded: true } -- lebih baik sesekali reminder
 * terkirim dobel daripada mahasiswa SAMA SEKALI tidak bisa mengirim
 * reminder gara-gara Supabase sedang gangguan.
 *
 * SUPERSEDED: TIDAK lagi dipanggil oleh handleSendReminder_ (lihat
 * checkReminderCooldownBatch_ di bawah) -- dibiarkan ada kalau ada
 * pemanggil lain.
 */
function checkReminderCooldown_(wa) {
  if (!wa) return { allowed: false, reason: 'KEY_KOSONG' };
  try {
    return callSupabaseRpc_('check_reminder_cooldown', { p_wa: wa, p_cooldown_hours: 72 });
  } catch (err) {
    Logger.log('checkReminderCooldown_ error: ' + err);
    return { allowed: true, degraded: true };
  }
}

/**
 * Tandai nomor WA/kanal ini baru saja dikirimi reminder -- panggil
 * SETELAH pengiriman benar-benar sukses (bukan sebelumnya), supaya
 * kalau pengiriman gagal, kanal itu TIDAK ikut ter-cooldown untuk
 * pesan yang sebenarnya tidak terkirim. Gagal diam-diam (tidak
 * melempar error) -- ini catatan pendukung, bukan bagian kritis alur
 * pengiriman.
 *
 * SUPERSEDED: TIDAK lagi dipanggil oleh handleSendReminder_ (lihat
 * markReminderSentBatch_ di bawah) -- dibiarkan ada kalau ada
 * pemanggil lain.
 */
function markReminderSent_(wa) {
  if (!wa) return;
  try {
    callSupabaseRpc_('mark_reminder_sent', { p_wa: wa });
  } catch (err) {
    Logger.log('markReminderSent_ error: ' + err);
  }
}

// ---------------------------------------------------------------------
// PATCH BATCH COOLDOWN: REMINDER -- lihat reminder-cooldown-batch.sql
// untuk definisi RPC check_reminder_cooldown_batch/
// mark_reminder_sent_batch di Supabase. Ini yang SEKARANG dipanggil
// oleh handleSendReminder_ (bukan lagi checkReminderCooldown_/
// markReminderSent_ satu-satu per channel di atas).
// ---------------------------------------------------------------------

/**
 * Cek cooldown reminder untuk BANYAK channel (nomor WA / key email
 * berprefix "email:") dalam SATU panggilan RPC.
 *
 * @param {string[]} waList - daftar channel key, TIDAK boleh ada
 *   duplikat kosong/undefined (filter dulu sebelum memanggil).
 * @return {Object} map { "<key>": { allowed: bool, sisaJam?: number, degraded?: bool } }
 *
 * GAGAL-AMAN (sama seperti versi single lama): kalau Supabase/Script
 * Properties bermasalah, SEMUA channel dianggap allowed=true dengan
 * flag degraded=true -- lebih baik sesekali reminder terkirim dobel
 * daripada mahasiswa sama sekali tidak bisa mengirim reminder gara-gara
 * Supabase sedang gangguan.
 */
function checkReminderCooldownBatch_(waList) {
  if (!waList || waList.length === 0) return {};
  try {
    const result = callSupabaseRpc_('check_reminder_cooldown_batch', {
      p_wa_list: waList,
      p_cooldown_hours: 72
    });
    return result || {};
  } catch (err) {
    Logger.log('checkReminderCooldownBatch_ error: ' + err);
    const fallback = {};
    waList.forEach(function (key) {
      fallback[key] = { allowed: true, degraded: true };
    });
    return fallback;
  }
}

/**
 * Tandai BANYAK channel sekaligus sebagai baru saja dikirimi reminder.
 * Panggil SETELAH pengiriman ke channel-channel tsb sukses (bukan
 * sebelumnya) -- channel yang gagal terkirim JANGAN ikut disertakan di
 * sini. Gagal diam-diam (tidak melempar error) -- catatan pendukung,
 * bukan bagian kritis alur pengiriman.
 *
 * @param {string[]} waList - daftar channel key yang BERHASIL terkirim
 */
function markReminderSentBatch_(waList) {
  if (!waList || waList.length === 0) return;
  try {
    callSupabaseRpc_('mark_reminder_sent_batch', { p_wa_list: waList });
  } catch (err) {
    Logger.log('markReminderSentBatch_ error: ' + err);
  }
}

// --- LUPA SANDI -- lihat password_reset.sql untuk definisi RPC-nya.

/**
 * Cek apakah kanal ini (nomor WA ASLI atau key email berprefix
 * "email:") boleh diminta link reset lagi (5 menit). TIDAK gagal-aman
 * seperti reminder -- kalau Supabase bermasalah, permintaan reset
 * DITOLAK (bukan diloloskan), karena token reset lebih sensitif
 * daripada sekadar pesan reminder.
 *
 * SUPERSEDED: TIDAK lagi dipanggil oleh handleRequestPasswordReset_
 * (lihat checkPasswordResetRequestCooldownBatch_ di bawah) --
 * dibiarkan ada kalau ada pemanggil lain.
 */
function checkPasswordResetRequestCooldown_(wa) {
  return callSupabaseRpc_('check_password_reset_request_cooldown', { p_wa: wa, p_cooldown_minutes: 5 });
}

/**
 * SUPERSEDED: TIDAK lagi dipanggil oleh handleRequestPasswordReset_
 * (lihat markPasswordResetRequestedBatch_ di bawah) -- dibiarkan ada
 * kalau ada pemanggil lain.
 */
function markPasswordResetRequested_(wa) {
  try {
    callSupabaseRpc_('mark_password_reset_requested', { p_wa: wa });
  } catch (err) {
    Logger.log('markPasswordResetRequested_ error: ' + err);
  }
}

// ---------------------------------------------------------------------
// PATCH BATCH COOLDOWN: LUPA SANDI -- lihat reminder-cooldown-batch.sql
// untuk definisi RPC check_password_reset_request_cooldown_batch/
// mark_password_reset_requested_batch di Supabase. Ini yang SEKARANG
// dipanggil oleh handleRequestPasswordReset_.
// ---------------------------------------------------------------------

/**
 * Cek cooldown lupa-sandi untuk BANYAK channel dalam SATU panggilan RPC.
 *
 * TIDAK gagal-aman seperti reminder -- kalau Supabase bermasalah, SEMUA
 * channel DITOLAK (allowed=false, degraded=true), karena token reset
 * lebih sensitif daripada sekadar pesan reminder. Ini SAMA PERSIS
 * dengan perilaku catch block di handleRequestPasswordReset_ versi lama.
 *
 * @param {string[]} waList
 * @return {Object} map { "<key>": { allowed: bool, sisaMenit?: number, degraded?: bool } }
 */
function checkPasswordResetRequestCooldownBatch_(waList) {
  if (!waList || waList.length === 0) return {};
  try {
    const result = callSupabaseRpc_('check_password_reset_request_cooldown_batch', {
      p_wa_list: waList,
      p_cooldown_minutes: 5
    });
    return result || {};
  } catch (err) {
    Logger.log('checkPasswordResetRequestCooldownBatch_ error: ' + err);
    const fallback = {};
    waList.forEach(function (key) {
      fallback[key] = { allowed: false, degraded: true };
    });
    return fallback;
  }
}

function markPasswordResetRequestedBatch_(waList) {
  if (!waList || waList.length === 0) return;
  try {
    callSupabaseRpc_('mark_password_reset_requested_batch', { p_wa_list: waList });
  } catch (err) {
    Logger.log('markPasswordResetRequestedBatch_ error: ' + err);
  }
}

function createPasswordResetToken_(nim) {
  return callSupabaseRpc_('create_password_reset_token', { p_nim: nim, p_ttl_minutes: 15 });
}

function consumePasswordResetToken_(token) {
  return callSupabaseRpc_('consume_password_reset_token', { p_token: token });
}

// ===================================================================
// REMINDER (mahasiswa -> Mentor & DPL, lewat WhatsApp dan/atau Email)
// ===================================================================
//
// Cooldown 3x24 jam / 72 jam, LINTAS MAHASISWA -- lewat Supabase
// (reminder_cooldown.sql), BUKAN lagi per-NIM lewat kolom
// "Pembimbing"."TerakhirReminder" (yang dulu membatasi 12 jam HANYA
// untuk mahasiswa yang sama, jadi kalau 1 DPL membimbing banyak
// mahasiswa, kanalnya bisa di-reminder berkali-kali dalam sehari oleh
// mahasiswa berbeda-beda).
//
// SEKARANG cooldown dicek PER KANAL (nomor WA vs alamat Email masing-
// masing independen) -- lihat "CATATAN KANAL EMAIL" di kepala file.
//
// Kolom Pembimbing.TerakhirReminder TETAP diisi (lewat
// recordReminderSent_) sebagai catatan "kapan mahasiswa ini terakhir
// menekan tombol reminder" -- TIDAK LAGI dipakai untuk memblokir
// pengiriman.
//
// PATCH BATCH COOLDOWN: cooldown SEMUA channel (sampai 4: Mentor WA,
// Mentor Email, DPL WA, DPL Email) dicek dalam SATU RPC
// (checkReminderCooldownBatch_), dan channel yang sukses terkirim
// ditandai dalam SATU RPC juga (markReminderSentBatch_) -- menggantikan
// pola lama "1 RPC cek + 1 RPC tandai per channel" yang bisa sampai 8
// panggilan RPC per klik tombol.
// ===================================================================

function formatWitaDateTime_(dateObj) {
  const wita = new Date(dateObj.getTime() + 8 * 60 * 60 * 1000);
  const bulan = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  const tgl = wita.getUTCDate();
  const bln = bulan[wita.getUTCMonth()];
  const thn = wita.getUTCFullYear();
  const jam = String(wita.getUTCHours()).padStart(2, '0');
  const mnt = String(wita.getUTCMinutes()).padStart(2, '0');
  return tgl + ' ' + bln + ' ' + thn + ' pukul ' + jam + '.' + mnt + ' WITA';
}

function handleSendReminder_(body) {
  const nim = body.nim;
  if (!nim) return errorResponse_('NIM wajib diisi.', 'VALIDATION');

  const mhsFound = findRowByColumn_('Mahasiswa', 'NIM', nim);
  if (!mhsFound) return errorResponse_('Profil mahasiswa belum ditemukan.', 'NOT_FOUND');
  const mahasiswaNama = mhsFound.rowData.Nama || nim;
  const mhsEmailNorm = normalizeEmailForCompare_(mhsFound.rowData.Email);
  const mhsWaNorm = normalizeWaForCompare_(mhsFound.rowData.WhatsApp);

  const pembimbingFound = findRowByColumn_('Pembimbing', 'NIM', nim);
  const mentorEmail = pembimbingFound ? (pembimbingFound.rowData.MentorEmail || '') : '';
  const dplNuptk = pembimbingFound ? (pembimbingFound.rowData.DosenNUPTK || '') : '';

  const mentorFound = mentorEmail ? findRowByColumn_('Mentor', 'Email', mentorEmail) : null;
  const dosenFound = dplNuptk ? findRowByColumn_('Dosen', 'NUPTK', dplNuptk) : null;

  const targetMode = body.targetRole || 'auto'; // 'auto' | 'mentor' | 'dpl' | 'all'
  const logbookRows = sheetToObjectsFiltered_('Logbook', [eqFilter_('NIM', nim)]);
  const laporanRows = sheetToObjectsFiltered_('Laporan', [eqFilter_('NIM', nim)]);

  const pendingMentorCount = logbookRows.filter(function (r) { return r.Status === 'Menunggu Persetujuan Mentor'; }).length +
    laporanRows.filter(function (r) { return r.Status === 'Menunggu Persetujuan Mentor'; }).length;
  const pendingDplCount = logbookRows.filter(function (r) { return r.Status === 'Menunggu Persetujuan DPL'; }).length +
    laporanRows.filter(function (r) { return r.Status === 'Menunggu Persetujuan DPL'; }).length;

  const includeMentor = targetMode === 'mentor' || targetMode === 'all' || (targetMode === 'auto' && pendingMentorCount > 0);
  const includeDpl = targetMode === 'dpl' || targetMode === 'all' || (targetMode === 'auto' && pendingDplCount > 0);

  if (targetMode === 'auto' && pendingMentorCount === 0 && pendingDplCount === 0) {
    return successResponse_({
      results: [],
      noPending: true,
      anySuccess: false,
      allSkipped: false,
      message: 'Saat ini belum ada logbook atau laporan yang berstatus Menunggu Persetujuan Mentor maupun DPL.'
    });
  }

  // Keamanan: cegah kebocoran tautan review jika kontak Mentor/DPL sama dengan Mahasiswa.
  if (includeMentor && mentorEmail) {
    const mentorWaRaw = (mentorFound && mentorFound.rowData.WhatsApp) || '';
    if ((mhsEmailNorm && normalizeEmailForCompare_(mentorEmail) === mhsEmailNorm) ||
        (mhsWaNorm && normalizeWaForCompare_(mentorWaRaw) === mhsWaNorm)) {
      return errorResponse_(
        'Keamanan: Email atau nomor WhatsApp Mentor sama dengan data pribadi Mahasiswa. Silakan perbaiki di Profil sebelum mengirim reminder.',
        'CONFLICT'
      );
    }
  }
  if (includeDpl && dplNuptk) {
    const dplWaRaw = (dosenFound && dosenFound.rowData.WhatsApp) || '';
    const dplEmailRaw = (dosenFound && dosenFound.rowData.Email) || '';
    if ((mhsEmailNorm && normalizeEmailForCompare_(dplEmailRaw) === mhsEmailNorm) ||
        (mhsWaNorm && normalizeWaForCompare_(dplWaRaw) === mhsWaNorm)) {
      return errorResponse_(
        'Keamanan: Email atau nomor WhatsApp DPL sama dengan data pribadi Mahasiswa. Silakan perbaiki data profil atau hubungi admin.',
        'CONFLICT'
      );
    }
  }

  const channels = [];
  if (includeMentor && mentorEmail) {
    const mentorToken = buildMentorToken_(mentorEmail);
    const mentorNama = (mentorFound && mentorFound.rowData.Nama) || 'Mentor';
    const mentorWa = (mentorFound && mentorFound.rowData.WhatsApp) || '';
    if (mentorWa) {
      channels.push({ role: 'Mentor', nama: mentorNama, type: 'wa', target: mentorWa, token: mentorToken });
    }
    channels.push({ role: 'Mentor', nama: mentorNama, type: 'email', target: mentorEmail, token: mentorToken });
  }
  if (includeDpl && dplNuptk) {
    const dplToken = buildDplToken_(dplNuptk);
    const dplNama = (dosenFound && dosenFound.rowData.Nama) || 'Dosen Pembimbing Lapangan';
    const dplWa = (dosenFound && dosenFound.rowData.WhatsApp) || '';
    const dplEmail = (dosenFound && dosenFound.rowData.Email) || '';
    if (dplWa) {
      channels.push({ role: 'DPL', nama: dplNama, type: 'wa', target: dplWa, token: dplToken });
    }
    if (dplEmail) {
      channels.push({ role: 'DPL', nama: dplNama, type: 'email', target: dplEmail, token: dplToken });
    }
  }

  if (channels.length === 0) {
    return errorResponse_('Nomor WhatsApp/Email & identitas (email Mentor / NUPTK DPL) belum lengkap di profil.', 'VALIDATION');
  }

  channels.forEach(function (ch) {
    ch.cooldownKey = ch.type === 'wa' ? ch.target : buildEmailCooldownKey_(ch.target);
  });

  const cooldownKeys = channels.map(function (ch) { return ch.cooldownKey; });
  const cooldownMap = checkReminderCooldownBatch_(cooldownKeys);
  const now = new Date();
  const next72h = new Date(now.getTime() + 72 * 60 * 60 * 1000);

  const results = channels.map(function (ch) {
    const cooldown = cooldownMap[ch.cooldownKey] || { allowed: true, degraded: true };
    const channelLabel = ch.type === 'wa' ? 'WhatsApp' : 'Email';

    if (!cooldown.allowed) {
      const nextAllowed = cooldown.sisaJam ? new Date(now.getTime() + Number(cooldown.sisaJam) * 60 * 60 * 1000) : null;
      return {
        role: ch.role, nama: ch.nama, type: ch.type, target: ch.target,
        cooldownKey: ch.cooldownKey,
        success: false, skipped: true, sisaJam: cooldown.sisaJam || null,
        nextAllowedAt: nextAllowed ? nextAllowed.toISOString() : null,
        nextAllowedLabel: nextAllowed ? formatWitaDateTime_(nextAllowed) : null,
        error: channelLabel + ' ' + ch.role + ' sudah dikirimi reminder dalam 3×24 jam terakhir' +
          (nextAllowed ? '. Dapat dikirim lagi pada ' + formatWitaDateTime_(nextAllowed) + '.' : '.')
      };
    }

    const magicLink = buildReviewerMagicLink_(ch.token);
    let sendResult;
    if (ch.type === 'wa') {
      if (!canSendDailyWa_()) {
        return {
          role: ch.role, nama: ch.nama, type: ch.type, target: ch.target,
          cooldownKey: ch.cooldownKey,
          success: false, skipped: true, dailyLimitReached: true,
          error: 'Kuota aman harian WhatsApp bot (maks. ' + WA_DAILY_LIMIT_ + ' pesan/hari) telah habis untuk hari ini. Pengiriman dialihkan ke Email atau silakan coba lagi besok.'
        };
      }
      const message = buildReminderMessage_(ch.nama, mahasiswaNama, nim, magicLink);
      sendResult = sendWhatsApp_(ch.target, message);
      if (sendResult.success) {
        incrementDailyWaCount_();
      }
    } else {
      const html = buildReminderEmailHtml_(ch.nama, mahasiswaNama, nim, magicLink);
      sendResult = sendEmail_(ch.target, 'Logbook Menunggu Review - SIDAMPAK', html);
    }

    return {
      role: ch.role, nama: ch.nama, type: ch.type, target: ch.target,
      cooldownKey: ch.cooldownKey,
      success: sendResult.success,
      skipped: false,
      sentAt: sendResult.success ? now.toISOString() : null,
      sentAtLabel: sendResult.success ? formatWitaDateTime_(now) : null,
      nextAllowedAt: sendResult.success ? next72h.toISOString() : null,
      nextAllowedLabel: sendResult.success ? formatWitaDateTime_(next72h) : null,
      error: sendResult.error || null
    };
  });

  const successResults = results.filter(function (r) { return r.success; });
  if (successResults.length > 0) {
    markReminderSentBatch_(successResults.map(function (r) { return r.cooldownKey; }));
    recordReminderSent_(nim, pembimbingFound);
  }

  const anySuccess = successResults.length > 0;
  const allSkipped = results.every(function (r) { return r.skipped; });
  const dailyLimitReached = results.some(function (r) { return r.dailyLimitReached; });
  const failedResults = results.filter(function (r) { return !r.success && !r.skipped; });
  const cooldownSkipped = results.filter(function (r) { return r.skipped && !r.dailyLimitReached; });

  let message = '';
  if (anySuccess) {
    message = 'Reminder berhasil dikirim melalui ' +
      successResults.map(function (r) { return (r.type === 'wa' ? 'WhatsApp' : 'Email') + ' (' + r.role + ')'; }).join(', ') +
      ' pada ' + formatWitaDateTime_(now) + '. Pengiriman ulang dapat dilakukan setelah 3×24 jam, yaitu pada ' + formatWitaDateTime_(next72h) + '.';
  } else if (allSkipped && dailyLimitReached && cooldownSkipped.length === 0) {
    message = 'Kuota harian WhatsApp bot (' + WA_DAILY_LIMIT_ + ' pesan/hari) telah habis untuk hari ini. Silakan coba lagi besok.';
  } else if (allSkipped) {
    message = 'Semua tujuan sudah dikirimi reminder dalam 3×24 jam terakhir.';
  } else {
    message = 'Pengiriman reminder gagal. Layanan WhatsApp atau Email sedang bermasalah atau alamat/nomor tujuan tidak valid.';
  }

  if (failedResults.length > 0 && anySuccess) {
    message += ' Sebagian gagal dikirim (' + failedResults.map(function (r) { return r.role + ' ' + (r.type === 'wa' ? 'WhatsApp' : 'Email'); }).join(', ') + ').';
  }
  if (dailyLimitReached && anySuccess) {
    message += ' Pengiriman WhatsApp tidak dilakukan karena kuota harian bot (' + WA_DAILY_LIMIT_ + ' pesan/hari) hari ini sudah habis (terkirim via Email).';
  }
  if (cooldownSkipped.length > 0 && anySuccess) {
    message += ' Sebagian dilewati karena masih masa jeda 3×24 jam.';
  }

  return successResponse_({
    results: results,
    anySuccess: anySuccess,
    allSkipped: allSkipped,
    dailyLimitReached: dailyLimitReached,
    sentAt: now.toISOString(),
    sentAtLabel: formatWitaDateTime_(now),
    message: message
  }, message);
}

const FRONTEND_BASE_URL_ = 'https://sidampak.my.id';

function buildReviewerMagicLink_(token) {
  return FRONTEND_BASE_URL_ + '/?token=' + encodeURIComponent(token);
}

const WA_DAILY_LIMIT_ = 50;

function getTodayWitaDateKey_() {
  return Utilities.formatDate(new Date(), 'Asia/Makassar', 'yyyy-MM-dd');
}

function canSendDailyWa_() {
  try {
    const key = 'WA_DAILY_QUOTA_' + getTodayWitaDateKey_();
    const val = Number(PropertiesService.getScriptProperties().getProperty(key) || '0');
    return val < WA_DAILY_LIMIT_;
  } catch (e) {
    return true;
  }
}

function incrementDailyWaCount_() {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(3000);
    const props = PropertiesService.getScriptProperties();
    const key = 'WA_DAILY_QUOTA_' + getTodayWitaDateKey_();
    const current = Number(props.getProperty(key) || '0');
    props.setProperty(key, String(current + 1));
  } catch (e) {
    Logger.log('incrementDailyWaCount_ error: ' + e);
  } finally {
    try { lock.releaseLock(); } catch (ignore) {}
  }
}

function normalizeEmailForCompare_(email) {
  return String(email || '').trim().toLowerCase();
}

function normalizeWaForCompare_(wa) {
  let digits = String(wa || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.indexOf('0') === 0) digits = '62' + digits.slice(1);
  else if (digits.indexOf('8') === 0) digits = '62' + digits;
  return digits;
}

function buildReminderMessage_(targetNama, mahasiswaNama, nim, magicLink) {
  const mhsLabel = '*' + mahasiswaNama + '* (' + nim + ')';
  const templates = [
    'Halo Bapak/Ibu ' + targetNama + ',\n\nMahasiswa bimbingan Anda, ' + mhsLabel + ' memiliki Logbook MBKM Kampus Berdampak yang menunggu untuk direview.\n\nSilakan klik tautan aman berikut untuk meninjau tanpa perlu login:\n' + magicLink + '\n\nTerima kasih.',
    'Selamat pagi/siang Bapak/Ibu ' + targetNama + '.\n\nIzin menginformasikan bahwa mahasiswa bimbingan ' + mhsLabel + ' telah mengirim logbook kegiatan MBKM untuk ditinjau.\n\nAkses peninjauan (tanpa login):\n' + magicLink + '\n\nAtas perhatiannya kami ucapkan terima kasih.',
    'Yth. Bapak/Ibu ' + targetNama + ',\n\nTerdapat entri Logbook MBKM Kampus Berdampak dari ' + mhsLabel + ' yang saat ini menunggu persetujuan Bapak/Ibu.\n\nTautan review langsung:\n' + magicLink + '\n\nTerima kasih atas bimbingannya.',
    'Assalamu\'alaikum/Salam sejahtera Bapak/Ibu ' + targetNama + '.\n\nMahasiswa bimbingan atas nama ' + mhsLabel + ' baru saja mengajukan logbook MBKM untuk direview.\n\nSilakan buka tautan berikut untuk melakukan peninjauan:\n' + magicLink + '\n\nHormat kami, Tim SIDAMPAK.',
    'Halo Bapak/Ibu ' + targetNama + '.\n\nMohon kesediaan Bapak/Ibu untuk meninjau aktivitas logbook MBKM dari mahasiswa bimbingan ' + mhsLabel + '.\n\nLink review (otomatis masuk tanpa login):\n' + magicLink + '\n\nTerima kasih banyak.',
    'Permisi Bapak/Ibu ' + targetNama + ',\n\nKami sampaikan pengingat peninjauan Logbook MBKM milik mahasiswa ' + mhsLabel + '.\n\nTautan akses reviewer:\n' + magicLink + '\n\nTerima kasih atas kerja samanya.',
    'Kepada Yth. Bapak/Ibu ' + targetNama + ',\n\nAda aktivitas Logbook Kampus Berdampak dari ' + mhsLabel + ' yang perlu persetujuan Bapak/Ibu.\n\nKlik tautan aman di bawah ini untuk melihat detailnya:\n' + magicLink + '\n\nTerima kasih.',
    'Salam hormat Bapak/Ibu ' + targetNama + '.\n\nLogbook MBKM mahasiswa bimbingan ' + mhsLabel + ' sudah siap untuk diperiksa dan disetujui.\n\nSilakan lanjutkan melalui tautan berikut:\n' + magicLink + '\n\nTerima kasih.',
    'Halo Bapak/Ibu ' + targetNama + ',\n\nPengingat review: mahasiswa ' + mhsLabel + ' sedang menunggu tanggapan Bapak/Ibu pada Logbook MBKM.\n\nTinjau langsung lewat tautan ini:\n' + magicLink + '\n\nSemoga sehat selalu, terima kasih.',
    'Yth. Bapak/Ibu ' + targetNama + '.\n\nDimohon berkenan meninjau logbook/laporan MBKM dari mahasiswa bimbingan ' + mhsLabel + '.\n\nLink review tanpa login:\n' + magicLink + '\n\nTerima kasih atas waktunya.'
  ];
  const idx = Math.floor(Math.random() * templates.length);
  return templates[idx];
}

function buildReminderEmailHtml_(targetNama, mahasiswaNama, nim, magicLink) {
  return '<p>Halo Bapak/Ibu ' + escapeHtml_(targetNama) + ',</p>' +
    '<p>Mahasiswa bimbingan Anda, <strong>' + escapeHtml_(mahasiswaNama) + '</strong> (' + escapeHtml_(nim) + ') memiliki Logbook MBKM Kampus Berdampak yang menunggu untuk direview.</p>' +
    '<p><a href="' + magicLink + '">Klik di sini untuk meninjau</a> (tanpa perlu login).</p>' +
    '<p>Terima kasih.</p>';
}

function recordReminderSent_(nim, pembimbingFound) {
  const now = nowIso_();
  if (pembimbingFound) {
    updateObjectRow_('Pembimbing', pembimbingFound.rowNumber, { TerakhirReminder: now });
  } else {
    appendObjectRow_('Pembimbing', {
      ID: generateId_('PBM'),
      NIM: nim,
      TerakhirReminder: now,
      DibuatPada: now
    });
  }
}