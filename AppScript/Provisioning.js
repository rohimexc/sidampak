/**
 * ===================================================================
 * SIDAMPAK - Provisioning.gs
 * ===================================================================
 * Jalankan runProvisioning() SEKALI dari editor Apps Script untuk:
 *   1. Membuat Spreadsheet database baru (atau pakai yang sudah ada)
 *   2. Membuat seluruh Sheet + header + data validation
 *   3. Membuat folder root Drive untuk dokumentasi
 *   4. Menyimpan SPREADSHEET_ID & DRIVE_ROOT_FOLDER_ID ke Script Properties
 *
 * Struktur Sheet (14 tabel):
 *   1. TahunAjaran
 *   2. Mahasiswa
 *   3. Prodi
 *   4. Fakultas
 *   5. Program
 *   6. MahasiswaProgram      (pivot: Mahasiswa terlibat di Program)
 *   7. Kegiatan
 *   8. Dosen
 *   9. Mentor
 *  10. Pembimbing            (1 baris = 1 mahasiswa, kolom Mentor & Dosen langsung)
 *  11. Logbook
 *  12. Laporan
 *  13. MkRekognisi           (matakuliah rekognisi per mahasiswa per program)
 *  14. DokumenPendukung      (5 link dokumen tetap per mahasiswa per program)
 * ===================================================================
 */

const SHEET_DEFS_ = [
  {
    name: 'TahunAjaran',
    headers: ['ID', 'NamaTahunAjaran', 'TanggalMulai', 'TanggalSelesai', 'StatusAktif', 'DibuatPada'],
    validations: [
      { col: 'StatusAktif', list: ['Aktif', 'Tidak Aktif'] }
    ]
  },
  {
    name: 'Prodi',
    headers: ['ID', 'NamaProdi', 'NamaFakultas', 'DibuatPada'],
    validations: []
  },
  {
    name: 'Fakultas',
    headers: ['ID', 'NamaFakultas', 'DibuatPada'],
    validations: []
  },
  {
    name: 'Mahasiswa',
    // NIM = kunci unik
    headers: [
      'NIM', 'Nama', 'WhatsApp', 'Email', 'Prodi', 'Fakultas',
      'Password', 'TahunAjaranID', 'DibuatPada', 'DiperbaruiPada'
    ],
    validations: []
  },
  {
    name: 'Program',
    headers: [
      'ID', 'NamaProgram', 'JenisProgram', 'Mitra', 'Lokasi',
      'TanggalMulaiTugas', 'TanggalSelesaiTugas', 'TahunAjaranID', 'DibuatPada'
    ],
    validations: [
      {
        col: 'JenisProgram',
        list: [
          'Kampus Mengajar Berdampak', 'Magang Berdampak', 'Studi Independen Berdampak',
          'Pertukaran Mahasiswa Berdampak', 'Bina Desa Berdampak', 'Kewirausahaan Berdampak',
          'Proyek Kemanusiaan Berdampak'
        ]
      }
    ]
  },
  {
    name: 'MahasiswaProgram',
    headers: ['ID', 'NIM', 'ProgramID', 'DibuatPada'],
    validations: []
  },
  {
    name: 'Kegiatan',
    headers: ['ID', 'NamaKegiatan', 'ProgramID', 'DibuatPada'],
    validations: []
  },
  {
    name: 'Dosen',
    // NUPTK = kunci unik
    headers: ['NUPTK', 'Nama', 'Jabatan', 'WhatsApp', 'Email', 'DibuatPada', 'DiperbaruiPada'],
    validations: []
  },
  {
    name: 'Mentor',
    // Email = kunci unik
    headers: ['Email', 'Nama', 'Jabatan', 'WhatsApp', 'NamaMitra', 'DibuatPada', 'DiperbaruiPada'],
    validations: []
  },
  {
    name: 'Pembimbing',
    // 1 baris = 1 mahasiswa. Relasi 1:1:1 per tahun ajaran.
    headers: ['ID', 'NIM', 'MentorEmail', 'DosenNUPTK', 'TahunAjaranID', 'DibuatPada', 'DiperbaruiPada'],
    validations: []
  },
  {
    name: 'Logbook',
    headers: [
      'ID', 'NIM', 'Tanggal', 'Kegiatan', 'Durasi', 'Deskripsi',
      'PemetaanMatkul', 'FotoFolderID', 'FotoLinks', 'Status', 'CatatanRevisi',
      'DibuatPada', 'DiperbaruiPada'
    ],
    validations: [
      {
        col: 'Status',
        list: [
          'Draf', 'Menunggu Persetujuan Mentor', 'Menunggu Persetujuan DPL',
          'Revisi Mentor', 'Revisi DPL', 'Disetujui'
        ]
      }
    ]
  },
  {
    name: 'Laporan',
    headers: [
      'ID', 'NIM', 'Tanggal', 'NamaFile', 'FileID', 'FileLink',
      'Status', 'CatatanRevisi', 'DibuatPada', 'DiperbaruiPada'
    ],
    validations: [
      {
        col: 'Status',
        list: [
          'Belum Disubmit', 'Menunggu Persetujuan Mentor', 'Menunggu Persetujuan DPL',
          'Revisi Mentor', 'Revisi DPL', 'Disetujui'
        ]
      }
    ]
  },
  {
    name: 'MkRekognisi',
    // Daftar matakuliah rekognisi per mahasiswa per program (step 2 ProfileSetupView).
    headers: [
      'ID', 'NIM', 'ProgramID', 'KodeMK', 'NamaMatakuliah', 'SKS',
      'TahunAjaranID', 'DibuatPada', 'DiperbaruiPada'
    ],
    validations: []
  },
  {
    name: 'DokumenPendukung',
    // 1 baris = 1 mahasiswa per program per tahun ajaran. 5 kolom link tetap
    // sesuai 5 jenis dokumen di step 4 ProfileSetupView (Surat Tugas, SK DPL,
    // Kerjasama Mitra-Prodi, RPS, KRS SIGA-8).
    headers: [
      'ID', 'NIM', 'ProgramID', 'TahunAjaranID',
      'LinkSuratTugas', 'LinkSkDpl', 'LinkKerjasama', 'LinkRps', 'LinkKrs',
      'DibuatPada', 'DiperbaruiPada'
    ],
    validations: []
  }
];

/**
 * Entry point utama provisioning. Aman dijalankan berulang kali:
 * sheet yang sudah ada tidak akan ditimpa datanya, hanya dipastikan
 * header & validasinya benar.
 */
function runProvisioning() {
  const ss = getOrCreateSpreadsheet_();
  setConfig_('SPREADSHEET_ID', ss.getId());

  SHEET_DEFS_.forEach(function (def) {
    const sheet = getOrCreateSheet_(ss, def.name);
    ensureHeaders_(sheet, def.headers);
    applyValidations_(sheet, def.headers, def.validations);
    sheet.setFrozenRows(1);
  });

  // Hapus sheet bawaan "Sheet1" kalau masih kosong & belum terpakai
  const defaultSheet = ss.getSheetByName('Sheet1');
  if (defaultSheet && ss.getSheets().length > 1) {
    ss.deleteSheet(defaultSheet);
  }

  const rootFolder = getOrCreateDriveRootFolder_();
  setConfig_('DRIVE_ROOT_FOLDER_ID', rootFolder.getId());

  Logger.log('Provisioning selesai.');
  Logger.log('SPREADSHEET_ID: ' + ss.getId());
  Logger.log('SPREADSHEET_URL: ' + ss.getUrl());
  Logger.log('DRIVE_ROOT_FOLDER_ID: ' + rootFolder.getId());
  Logger.log('DRIVE_ROOT_FOLDER_URL: ' + rootFolder.getUrl());

  return {
    spreadsheetId: ss.getId(),
    spreadsheetUrl: ss.getUrl(),
    driveRootFolderId: rootFolder.getId(),
    driveRootFolderUrl: rootFolder.getUrl()
  };
}

function getOrCreateSpreadsheet_() {
  const props = PropertiesService.getScriptProperties();
  const existingId = props.getProperty('SPREADSHEET_ID');
  if (existingId) {
    try {
      return SpreadsheetApp.openById(existingId);
    } catch (e) {
      // ID tersimpan tapi file tidak ditemukan/terhapus -> buat baru
    }
  }
  const ss = SpreadsheetApp.create('SIDAMPAK - Database Kampus Berdampak UNTAD');
  return ss;
}

function getOrCreateSheet_(ss, name) {
  let sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
  }
  return sheet;
}

function ensureHeaders_(sheet, headers) {
  const currentHeaders = sheet.getRange(1, 1, 1, Math.max(headers.length, sheet.getLastColumn() || 1)).getValues()[0];
  const needsWrite = headers.some(function (h, i) { return currentHeaders[i] !== h; });
  if (needsWrite) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.getRange(1, 1, 1, headers.length)
      .setFontWeight('bold')
      .setBackground('#1e293b')
      .setFontColor('#ffffff');
  }
  // Auto-resize kolom biar enak dibaca
  for (let i = 1; i <= headers.length; i++) {
    sheet.autoResizeColumn(i);
  }
}

function applyValidations_(sheet, headers, validations) {
  if (!validations || validations.length === 0) return;
  const maxRows = 2000; // batas wajar untuk validasi dropdown
  validations.forEach(function (v) {
    const colIndex = headers.indexOf(v.col);
    if (colIndex === -1) return;
    const rule = SpreadsheetApp.newDataValidation()
      .requireValueInList(v.list, true)
      .setAllowInvalid(false)
      .build();
    sheet.getRange(2, colIndex + 1, maxRows, 1).setDataValidation(rule);
  });
}

/**
 * Folder root Drive: "SIDAMPAK - Dokumentasi"
 * Struktur turunannya (dibuat on-demand oleh DriveHelper.gs saat logbook disimpan):
 *   SIDAMPAK - Dokumentasi /
 *     <Nama Tahun Ajaran> /
 *       <NIM - Nama Mahasiswa> /
 *         <ID Logbook> /
 *           foto1.jpg, foto2.jpg, ...
 */
function getOrCreateDriveRootFolder_() {
  const rootName = 'SIDAMPAK - Dokumentasi';
  const existingId = PropertiesService.getScriptProperties().getProperty('DRIVE_ROOT_FOLDER_ID');
  if (existingId) {
    try {
      return DriveApp.getFolderById(existingId);
    } catch (e) {
      // lanjut cari/bikin baru
    }
  }
  const it = DriveApp.getFoldersByName(rootName);
  if (it.hasNext()) return it.next();
  return DriveApp.createFolder(rootName);
}

/**
 * Helper opsional: reset SEMUA data (kecuali header) - dipakai saat testing.
 * TIDAK dipanggil otomatis, jalankan manual dari editor kalau perlu.
 */
function resetAllData_DANGEROUS() {
  const ss = getSpreadsheet_();
  SHEET_DEFS_.forEach(function (def) {
    const sheet = ss.getSheetByName(def.name);
    if (!sheet) return;
    const lastRow = sheet.getLastRow();
    if (lastRow > 1) {
      sheet.deleteRows(2, lastRow - 1);
    }
  });
  Logger.log('Semua data baris (selain header) telah dihapus.');
}