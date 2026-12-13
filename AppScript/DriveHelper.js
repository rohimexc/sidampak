/**
 * ===================================================================
 * SIDAMPAK - DriveHelper.gs
 * ===================================================================
 * Mengelola struktur folder Drive:
 *
 *   SIDAMPAK - Dokumentasi /
 *     <Nama Tahun Ajaran> /
 *       <NIM> - <Nama Mahasiswa> /
 *         Logbook /
 *           <ID Logbook> /
 *             foto-1.jpg, foto-2.jpg, foto-3.jpg, foto-4.jpg
 *         Laporan /
 *           <ID Laporan>.pdf
 *
 * Foto dikirim dari React sebagai base64 data URL (sama seperti format
 * yang dipakai LogbookFormView.jsx: "data:image/jpeg;base64,...."),
 * di-decode di sini lalu disimpan sebagai file asli di Drive.
 * ===================================================================
 */

function getRootFolder_() {
  return DriveApp.getFolderById(getConfig_('DRIVE_ROOT_FOLDER_ID'));
}

function getOrCreateChildFolder_(parentFolder, name) {
  const it = parentFolder.getFoldersByName(name);
  if (it.hasNext()) return it.next();
  return parentFolder.createFolder(name);
}

/**
 * Folder mahasiswa: SIDAMPAK - Dokumentasi / <TahunAjaran> / <NIM> - <Nama>
 */
function getMahasiswaFolder_(nim, namaMahasiswa, namaTahunAjaran) {
  const root = getRootFolder_();
  const tahunFolder = getOrCreateChildFolder_(root, namaTahunAjaran || 'Tanpa Tahun Ajaran');
  const folderName = nim + ' - ' + (namaMahasiswa || 'Tanpa Nama');
  return getOrCreateChildFolder_(tahunFolder, folderName);
}

function getLogbookFolder_(nim, namaMahasiswa, namaTahunAjaran, logbookId) {
  const mhsFolder = getMahasiswaFolder_(nim, namaMahasiswa, namaTahunAjaran);
  const logbookRoot = getOrCreateChildFolder_(mhsFolder, 'Logbook');
  return getOrCreateChildFolder_(logbookRoot, logbookId);
}

function getLaporanFolder_(nim, namaMahasiswa, namaTahunAjaran) {
  const mhsFolder = getMahasiswaFolder_(nim, namaMahasiswa, namaTahunAjaran);
  return getOrCreateChildFolder_(mhsFolder, 'Laporan');
}

function getDokumenPendukungFolder_(nim, namaMahasiswa, namaTahunAjaran) {
  const mhsFolder = getMahasiswaFolder_(nim, namaMahasiswa, namaTahunAjaran);
  return getOrCreateChildFolder_(mhsFolder, 'Dokumen Pendukung');
}

/**
 * Decode data URL "data:image/jpeg;base64,xxxx" jadi Blob siap simpan.
 */
function dataUrlToBlob_(dataUrl, fallbackName) {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) throw new Error('Format data URL foto tidak valid.');
  const mimeType = match[1];
  const base64Data = match[2];
  const bytes = Utilities.base64Decode(base64Data);
  const ext = mimeType.split('/')[1] || 'jpg';
  const fileName = (fallbackName || 'foto') + '.' + ext;
  return Utilities.newBlob(bytes, mimeType, fileName);
}

/**
 * Upload maksimal 4 foto (data URL base64) ke folder logbook tertentu.
 * Mengembalikan { folderId, links: [url1, url2, ...] }
 *
 * @param {string} nim
 * @param {string} namaMahasiswa
 * @param {string} namaTahunAjaran
 * @param {string} logbookId
 * @param {string[]} fotoDataUrls - array data URL base64, maks 4 item
 */
function uploadLogbookFotos_(nim, namaMahasiswa, namaTahunAjaran, logbookId, fotoDataUrls) {
  if (!fotoDataUrls || fotoDataUrls.length === 0) {
    return { folderId: '', links: [] };
  }
  if (fotoDataUrls.length > 4) {
    throw new Error('Maksimal 4 foto dokumentasi diperbolehkan.');
  }

  const folder = getLogbookFolder_(nim, namaMahasiswa, namaTahunAjaran, logbookId);

  // Bersihkan foto lama di folder ini dulu (kasus edit logbook & ganti foto)
  const existingFiles = folder.getFiles();
  while (existingFiles.hasNext()) {
    existingFiles.next().setTrashed(true);
  }

  const links = fotoDataUrls.map(function (dataUrl, idx) {
    const blob = dataUrlToBlob_(dataUrl, 'foto-' + (idx + 1));
    const file = folder.createFile(blob);
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    return file.getUrl();
  });

  return { folderId: folder.getId(), links: links };
}

/**
 * Upload satu file Laporan Akhir (PDF, base64) ke folder Laporan mahasiswa.
 * Mengembalikan { fileId, fileLink }
 */
function uploadLaporanFile_(nim, namaMahasiswa, namaTahunAjaran, laporanId, fileDataUrl, namaFileAsli) {
  const folder = getLaporanFolder_(nim, namaMahasiswa, namaTahunAjaran);

  const match = fileDataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) throw new Error('Format data URL file laporan tidak valid.');
  const mimeType = match[1];
  const base64Data = match[2];
  const bytes = Utilities.base64Decode(base64Data);
  const fileName = laporanId + '_' + (namaFileAsli || 'laporan.pdf');
  const blob = Utilities.newBlob(bytes, mimeType, fileName);

  const file = folder.createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

  return { fileId: file.getId(), fileLink: file.getUrl() };
}

/**
 * Upload satu file dokumen pendukung (PDF, base64) ke folder "Dokumen
 * Pendukung" milik mahasiswa, untuk salah satu dari 5 jenis tetap:
 * suratTugas | skDpl | kerjasama | rps | krs.
 * Mengembalikan URL file di Drive. File lama dengan jenis yang sama
 * (kalau ada) dipindah ke trash dulu supaya tidak menumpuk saat re-upload.
 *
 * @param {string} jenis - salah satu: 'suratTugas','skDpl','kerjasama','rps','krs'
 */
function uploadDokumenPendukung_(nim, namaMahasiswa, namaTahunAjaran, jenis, fileDataUrl, namaFileAsli) {
  const folder = getDokumenPendukungFolder_(nim, namaMahasiswa, namaTahunAjaran);

  const match = fileDataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) throw new Error('Format data URL dokumen "' + jenis + '" tidak valid.');
  const mimeType = match[1];
  const base64Data = match[2];
  const bytes = Utilities.base64Decode(base64Data);

  // Hapus file lama berjenis sama (prefix nama file = nama jenis) agar tidak dobel
  const existingFiles = folder.getFilesByName(jenis + '_' + (namaFileAsli || 'dokumen.pdf'));
  // Pencarian by exact name bisa meleset kalau nama file asli berubah,
  // jadi sisir semua file di folder yang prefix-nya sama dengan jenis ini.
  const allFiles = folder.getFiles();
  while (allFiles.hasNext()) {
    const f = allFiles.next();
    if (f.getName().indexOf(jenis + '_') === 0) {
      f.setTrashed(true);
    }
  }

  const fileName = jenis + '_' + (namaFileAsli || 'dokumen.pdf');
  const blob = Utilities.newBlob(bytes, mimeType, fileName);
  const file = folder.createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

  return file.getUrl();
}


function deleteLogbookFolder_(nim, namaMahasiswa, namaTahunAjaran, logbookId) {
  try {
    const mhsFolder = getMahasiswaFolder_(nim, namaMahasiswa, namaTahunAjaran);
    const logbookRootIt = mhsFolder.getFoldersByName('Logbook');
    if (!logbookRootIt.hasNext()) return;
    const logbookRoot = logbookRootIt.next();
    const targetIt = logbookRoot.getFoldersByName(logbookId);
    if (targetIt.hasNext()) {
      targetIt.next().setTrashed(true);
    }
  } catch (e) {
    // Folder mungkin sudah tidak ada, aman untuk diabaikan
    Logger.log('deleteLogbookFolder_ warning: ' + e.message);
  }
}