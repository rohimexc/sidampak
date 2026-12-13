const REVIEWER_MS_PER_DAY_ = 86400000;

function dateOnly(value) {
  if (!value) return null;
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return Date.parse(value);
  }
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? Math.floor((time + 8 * 3600000) / REVIEWER_MS_PER_DAY_) * REVIEWER_MS_PER_DAY_ : null;
}

export function arrayValue(value) {
  try {
    const result = typeof value === 'string' ? JSON.parse(value) : value;
    return Array.isArray(result) ? result : [];
  } catch {
    return [];
  }
}

export function buildSummary(mahasiswaList, logbookRows, laporanRows, dokumenRows, mpRows, mkRows, programRows) {
  const programById = {};
  programRows.forEach(function (r) { programById[r.ID] = r; });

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

  const dokumenByNim = {};
  (dokumenRows || []).forEach(function (r) { dokumenByNim[r.NIM] = r; });

  const today = dateOnly(new Date());

  return mahasiswaList.map(function (m) {
    const nim = m.NIM;
    const mp = mpByNim[nim] || null;
    const programId = mp ? mp.ProgramID : '';
    const mataKuliahRows = (mkByNim[nim] || []).filter(function (mk) {
      return !programId || mk.ProgramID === programId;
    });
    const logbooksForNim = logbooksByNim[nim] || [];
    const program = programId ? programById[programId] : null;

    const jamPerKodeMk = {};
    logbooksForNim.forEach(function (lb) {
      if (lb.Status === 'Draf') return;
      const pemetaan = arrayValue(lb.PemetaanMatkul);
      const seenInLogbook = {};
      pemetaan.forEach(function (p) {
        const kode = p.kodeMk;
        if (!kode || seenInLogbook[kode]) return;
        seenInLogbook[kode] = true;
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

    let timePercentage = null;
    const start = mp ? dateOnly(mp.TanggalMulaiTugas) : null;
    const end = mp ? dateOnly(mp.TanggalSelesaiTugas) : null;
    if (start !== null && end !== null) {
      const totalSpan = Math.round((end - start) / REVIEWER_MS_PER_DAY_);
      if (totalSpan > 0) {
        const elapsed = Math.max(0, Math.min(totalSpan, Math.round((today - start) / REVIEWER_MS_PER_DAY_)));
        timePercentage = Math.min(100, Math.max(0, Math.round((elapsed / totalSpan) * 100)));
      }
    }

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

