/**
 * ===================================================================
 * SIDAMPAK - Migration.gs (v2)
 * ===================================================================
 * MENGGANTIKAN isi 04_Migration.gs sebelumnya secara penuh.
 *
 * Perubahan dari v1:
 *  1. Pakai supabaseUpsertBatch_ (bukan insert strict) -- aman
 *     dijalankan ulang kapan saja, termasuk untuk tabel yang sebagian
 *     datanya sudah sukses masuk sebelumnya (TahunAjaran, Fakultas,
 *     Prodi, Mahasiswa).
 *  2. 'Program' dan 'MahasiswaProgram' DIKELUARKAN dari loop generik
 *     dan ditangani khusus oleh migrateProgramAndAssignments_(),
 *     karena datanya perlu dipisah/diformat ulang: kolom Mitra/Lokasi/
 *     Tanggal yang tadinya nyampur di sheet "Program" (dan menyebabkan
 *     duplicate ID -- satu Program dipakai lebih dari satu Mitra)
 *     dipindahkan ke MahasiswaProgram, sesuai model baru.
 *
 * PRASYARAT sebelum menjalankan file ini:
 *  - 08_PATCH_schema_program_model.sql sudah dijalankan di Supabase.
 *  - 09_PATCH_Supabase_upsert.gs.md sudah ditempel ke Supabase.gs.
 *  - 10_PATCH_Api_ProgramModel.gs.md sudah ditempel ke Api.gs.
 * ===================================================================
 */

const MIGRATION_TABLE_ORDER_ = [
  'TahunAjaran',
  'Fakultas',
  'Prodi',
  'Mahasiswa',
  // 'Program' dan 'MahasiswaProgram' SENGAJA tidak di sini -- lihat
  // migrateProgramAndAssignments_ di bawah.
  'MkRekognisi',
  'DokumenPendukung',
  'Mentor',
  'Dosen',
  'Pembimbing',
  'Logbook',
  'Laporan'
];

function migrateAllSheetsToSupabase() {
  migrateProgramAndAssignments_();
  MIGRATION_TABLE_ORDER_.forEach(migrateOneSheetToSupabase_);
  Logger.log('=== Migrasi selesai untuk semua tabel. ===');
}

// ---------------------------------------------------------------------
// Migrasi generik (tabel yang strukturnya 1:1 dengan sheet asal)
// ---------------------------------------------------------------------
function migrateOneSheetToSupabase_(sheetName) {
  const ss = SpreadsheetApp.openById('1Sl4K3fAVLkEvmmOkyvu72okcNzTVyTQnQUEIkrxgylY');
  const sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    Logger.log('[LEWATI] Sheet tidak ditemukan: ' + sheetName);
    return;
  }

  const rows = readSheetAsObjects_(sheet, getPrimaryKeyColumn_(sheetName));
  if (rows.length === 0) {
    Logger.log('[LEWATI] Tidak ada baris valid di: ' + sheetName);
    return;
  }

  chunkedUpsert_(sheetName, rows);
  Logger.log('[OK] ' + sheetName + ': ' + rows.length + ' baris berhasil dimigrasikan.');
}

// ---------------------------------------------------------------------
// Migrasi khusus: Program (definisi, dedup) + MahasiswaProgram
// (penugasan, diperkaya dengan Mitra/Lokasi/Tanggal dari sheet Program lama)
// ---------------------------------------------------------------------
function migrateProgramAndAssignments_() {
  const ss = SpreadsheetApp.openById('1Sl4K3fAVLkEvmmOkyvu72okcNzTVyTQnQUEIkrxgylY');
  const programSheet = ss.getSheetByName('Program');
  const pivotSheet = ss.getSheetByName('MahasiswaProgram');
  if (!programSheet || !pivotSheet) {
    Logger.log('[LEWATI] Sheet Program/MahasiswaProgram tidak ditemukan.');
    return;
  }

  const programRows = readSheetAsObjects_(programSheet, 'ID');
  const pivotRows = readSheetAsObjects_(pivotSheet, 'ID');

  // Kelompokkan baris Program lama per ID untuk mendeteksi duplikat.
  const byId = {};
  programRows.forEach(function (r) {
    if (!byId[r.ID]) byId[r.ID] = [];
    byId[r.ID].push(r);
  });

  Object.keys(byId).forEach(function (id) {
    if (byId[id].length > 1) {
      const mitraList = byId[id].map(function (r) { return r.Mitra || '(kosong)'; }).join(' | ');
      Logger.log('[PERLU DITINJAU MANUAL] ProgramID "' + id + '" punya ' + byId[id].length +
        ' baris dengan Mitra berbeda: ' + mitraList +
        ' -- diambil representatif PERTAMA untuk data Program, dan mitra pertama juga dipakai sebagai fallback enrichment.');
    }
  });

  // 1) Program: hanya kolom definisi, dedup per ID (ambil baris pertama).
  const programDeduped = Object.keys(byId).map(function (id) {
    const first = byId[id][0];
    return {
      ID: id,
      NamaProgram: first.NamaProgram || '',
      JenisProgram: first.JenisProgram || '',
      DibuatPada: first.DibuatPada || nowIso_()
    };
  });
  chunkedUpsert_('Program', programDeduped);
  Logger.log('[OK] Program: ' + programDeduped.length + ' definisi program unik berhasil dimigrasikan.');

  // 2) MahasiswaProgram: pivot asli + enrichment Mitra/Lokasi/Tanggal.
  //    CATATAN: kalau ProgramID tsb ternyata duplikat (>1 mitra), enrichment
  //    di sini memakai baris PERTAMA sebagai representatif -- untuk kasus
  //    yang di-flag "[PERLU DITINJAU MANUAL]" di atas, cek manual apakah
  //    mitra yang terisi sudah benar untuk mahasiswa yang bersangkutan.
  const enrichedPivot = pivotRows
    .filter(function (r) { return r.ID && r.NIM; })
    .map(function (r) {
      const src = byId[r.ProgramID] ? byId[r.ProgramID][0] : null;
      return {
        ID: r.ID,
        NIM: r.NIM,
        ProgramID: r.ProgramID,
        Mitra: src ? (src.Mitra || '') : '',
        Lokasi: src ? (src.Lokasi || '') : '',
        TanggalMulaiTugas: src ? (src.TanggalMulaiTugas || '') : '',
        TanggalSelesaiTugas: src ? (src.TanggalSelesaiTugas || '') : '',
        TahunAjaranID: src ? (src.TahunAjaranID || '') : '',
        DibuatPada: r.DibuatPada || nowIso_()
      };
    });
  chunkedUpsert_('MahasiswaProgram', enrichedPivot);
  Logger.log('[OK] MahasiswaProgram: ' + enrichedPivot.length + ' baris penugasan berhasil dimigrasikan.');
}

// ---------------------------------------------------------------------
// Helper bersama
// ---------------------------------------------------------------------

/**
 * Baca satu sheet jadi array of object berdasarkan header row 1,
 * membuang baris yang primary key-nya kosong (baris kosong di akhir sheet).
 */
function readSheetAsObjects_(sheet, pkCol) {
  const values = sheet.getDataRange().getValues();
  if (values.length < 2) return [];
  const headers = values[0];

  return values.slice(1)
    .map(function (row) {
      const obj = {};
      headers.forEach(function (h, i) {
        if (!h) return;
        let v = row[i];
        if (v instanceof Date) v = v.toISOString();
        obj[h] = (v === '' || v === null || v === undefined) ? null : v;
      });
      return obj;
    })
    .filter(function (obj) {
      return obj[pkCol] !== null && obj[pkCol] !== undefined && String(obj[pkCol]).trim() !== '';
    });
}

/** Kirim upsert per-batch supaya tidak melebihi batas payload UrlFetchApp. */
function chunkedUpsert_(table, rows) {
  const BATCH_SIZE = 200;
  for (let i = 0; i < rows.length; i += BATCH_SIZE) {
    supabaseUpsertBatch_(table, rows.slice(i, i + BATCH_SIZE));
  }
}

/**
 * Opsional: kosongkan satu tabel Supabase (HATI-HATI, hapus semua baris).
 */
function wipeSupabaseTable_(tableName) {
  const pkCol = getPrimaryKeyColumn_(tableName);
  supabaseRequest_('DELETE', tableName, {
    filters: [pkCol + '=neq.__TIDAK_MUNGKIN_ADA_NILAI_INI__'],
    prefer: 'return=minimal'
  });
  clearSheetCache_(tableName);
  Logger.log('Tabel "' + tableName + '" di Supabase sudah dikosongkan.');
}