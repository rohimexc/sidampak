// Jalankan eksporSembilanFileGS dari editor Apps Script.
// Tambahkan scope script.projects.readonly, script.external_request, dan drive
// ke oauthScopes di appsscript.json. Pertahankan scope yang sudah dipakai.
function eksporSembilanFileGS() {
  const target = [
    'Provisioning', 'SeedData', 'DriveHelper', 'Api', 'Utils',
    'Migration', 'Supabase', 'AdminFakultas', 'SuperAdmin'
  ];

  const scriptId = ScriptApp.getScriptId();
  const url = 'https://script.googleapis.com/v1/projects/' +
    encodeURIComponent(scriptId) + '/content';

  const response = UrlFetchApp.fetch(url, {
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
    muteHttpExceptions: true
  });

  const status = response.getResponseCode();
  if (status !== 200) {
    let message = response.getContentText();
    try {
      message = JSON.parse(message).error.message;
    } catch (error) {
      // Pertahankan pesan asli jika respons bukan error JSON dari Google.
    }
    throw new Error('Apps Script API (HTTP ' + status + '): ' + message);
  }

  const files = JSON.parse(response.getContentText()).files;
  const scripts = new Map(
    files.filter(file => file.type === 'SERVER_JS')
      .map(file => [file.name, file.source])
  );

  const missing = target.filter(name => typeof scripts.get(name) !== 'string');
  if (missing.length) {
    throw new Error('File tidak ditemukan: ' +
      missing.map(name => name + '.gs').join(', '));
  }

  const blobs = target.map(name =>
    Utilities.newBlob(scripts.get(name), 'text/plain', name + '.gs')
  );
  const timestamp = Utilities.formatDate(
    new Date(), Session.getScriptTimeZone(), 'yyyyMMdd-HHmmss'
  );
  const archive = DriveApp.createFile(
    Utilities.zip(blobs, 'Backup-AppsScript-' + timestamp + '.zip')
  );

  const link = archive.getUrl();
  console.log('ZIP berisi ' + blobs.length + ' file. Buka untuk mengunduh: ' + link);
  return link;
}
