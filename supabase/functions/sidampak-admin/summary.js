const MS_PER_DAY = 86400000;

function dateOnly(value) {
  if (!value) return null;
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return Date.parse(value);
  }
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? Math.floor((time + 8 * 3600000) / MS_PER_DAY) * MS_PER_DAY : null;
}

export function arrayValue(value) {
  try {
    const parsed = typeof value === "string" ? JSON.parse(value) : value;
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function computeTimeProgress(tglAwal, tglAkhir) {
  const start = dateOnly(tglAwal);
  const end = dateOnly(tglAkhir);
  if (start === null || end === null) {
    return { timePercentage: null, daysRemaining: null };
  }
  const totalSpan = Math.round((end - start) / MS_PER_DAY);
  if (totalSpan <= 0) {
    return { timePercentage: null, daysRemaining: null };
  }
  const today = dateOnly(new Date());
  const elapsed = Math.max(0, Math.min(totalSpan, Math.round((today - start) / MS_PER_DAY)));
  const timePercentage = Math.min(100, Math.max(0, Math.round((elapsed / totalSpan) * 100)));
  const daysRemaining = Math.max(0, Math.round((end - today) / MS_PER_DAY));
  return { timePercentage, daysRemaining };
}

export function buildMahasiswaSummaryList(
  mahasiswaRows,
  { mpRows, mkRows, logbookRows, laporanRows, pembimbingRows, dokumenRows, programRows, mentorRows, dosenRows },
) {
  if (!mahasiswaRows || mahasiswaRows.length === 0) {
    return { mahasiswa: [], prodiOptions: [] };
  }

  const programById = {};
  (programRows || []).forEach((p) => { programById[p.ID] = p; });
  const mentorByEmail = {};
  (mentorRows || []).forEach((m) => { mentorByEmail[m.Email] = m; });
  const dosenByNuptk = {};
  (dosenRows || []).forEach((d) => { dosenByNuptk[d.NUPTK] = d; });

  const mpByNim = {};
  (mpRows || []).forEach((r) => { mpByNim[r.NIM] = r; });
  const pembimbingByNim = {};
  (pembimbingRows || []).forEach((r) => { pembimbingByNim[r.NIM] = r; });
  const laporanByNim = {};
  (laporanRows || []).forEach((r) => { laporanByNim[r.NIM] = r; });
  const dokumenByNim = {};
  (dokumenRows || []).forEach((r) => { dokumenByNim[r.NIM] = r; });

  const hoursByMkId = {};
  const hoursByNimKode = {};
  const logbookCountByNim = {};
  const lastLogbookDateByNim = {};

  (logbookRows || []).forEach((r) => {
    const status = r.Status || "";
    const nim = r.NIM;

    if (!logbookCountByNim[nim]) {
      logbookCountByNim[nim] = { total: 0, disetujui: 0, pending: 0, revisi: 0, draft: 0 };
    }
    logbookCountByNim[nim].total += 1;
    if (status === "Disetujui") logbookCountByNim[nim].disetujui += 1;
    else if (status.startsWith("Menunggu")) logbookCountByNim[nim].pending += 1;
    else if (status.startsWith("Revisi")) logbookCountByNim[nim].revisi += 1;
    else if (status === "Draf") logbookCountByNim[nim].draft += 1;

    if (r.Tanggal) {
      const prevDate = lastLogbookDateByNim[nim];
      if (!prevDate || new Date(r.Tanggal) > new Date(prevDate)) {
        lastLogbookDateByNim[nim] = r.Tanggal;
      }
    }

    if (status !== "Draf") {
      const pemetaan = arrayValue(r.PemetaanMatkul);
      const seenKode = {};
      pemetaan.forEach((p) => {
        const jam = Number(p.jam) || 0;
        if (p.mkId) hoursByMkId[p.mkId] = (hoursByMkId[p.mkId] || 0) + jam;
        if (p.kodeMk && !seenKode[p.kodeMk]) {
          seenKode[p.kodeMk] = true;
          const key = `${nim}||${p.kodeMk}`;
          hoursByNimKode[key] = (hoursByNimKode[key] || 0) + jam;
        }
      });
    }
  });

  const mkByNim = {};
  (mkRows || []).forEach((r) => {
    if (!mkByNim[r.NIM]) mkByNim[r.NIM] = [];
    mkByNim[r.NIM].push(r);
  });

  const prodiSet = {};

  const mahasiswa = mahasiswaRows.map((m) => {
    const nim = m.NIM;
    if (m.Prodi) prodiSet[m.Prodi] = true;

    const mp = mpByNim[nim] || null;
    const programId = mp ? mp.ProgramID : "";
    const program = programId ? programById[programId] : null;
    const pembimbing = pembimbingByNim[nim] || null;
    const mentor = pembimbing && pembimbing.MentorEmail ? mentorByEmail[pembimbing.MentorEmail] : null;
    const dosen = pembimbing && pembimbing.DosenNUPTK ? dosenByNuptk[pembimbing.DosenNUPTK] : null;
    const laporan = laporanByNim[nim] || null;
    const dokumen = dokumenByNim[nim] || null;

    const mkListRaw = (mkByNim[nim] || []).filter((mk) => !programId || mk.ProgramID === programId);
    const mataKuliah = mkListRaw.map((mk) => {
      const targetHours = (parseInt(mk.SKS, 10) || 0) * 45;
      const byKode = hoursByNimKode[`${nim}||${mk.KodeMK}`];
      const currentHours = byKode !== undefined ? byKode : (hoursByMkId[mk.ID] || 0);
      const percentage = targetHours > 0 ? Math.min(100, Math.round((currentHours / targetHours) * 100)) : 0;
      return {
        id: mk.ID,
        kode: mk.KodeMK,
        nama: mk.NamaMatakuliah,
        sks: mk.SKS,
        targetHours,
        currentHours,
        percentage,
      };
    });

    const targetHours = mataKuliah.reduce((acc, mk) => acc + mk.targetHours, 0);
    const currentHours = mataKuliah.reduce((acc, mk) => acc + mk.currentHours, 0);
    const progressPercentage = targetHours > 0 ? Math.min(100, Math.round((currentHours / targetHours) * 100)) : 0;

    const timeProgress = computeTimeProgress(mp ? mp.TanggalMulaiTugas : "", mp ? mp.TanggalSelesaiTugas : "");
    const isAtRisk = timeProgress.timePercentage !== null && progressPercentage < timeProgress.timePercentage;

    const dokumenJenis = ["suratTugas", "skDpl", "kerjasama", "rps", "krs"];
    const dokumenKolom = {
      suratTugas: "LinkSuratTugas",
      skDpl: "LinkSkDpl",
      kerjasama: "LinkKerjasama",
      rps: "LinkRps",
      krs: "LinkKrs",
    };
    const dokumenObj = {};
    let dokumenLengkap = 0;
    dokumenJenis.forEach((jenis) => {
      const val = dokumen ? (dokumen[dokumenKolom[jenis]] || "") : "";
      dokumenObj[jenis] = val;
      if (val) dokumenLengkap += 1;
    });

    return {
      nim,
      nama: m.Nama,
      wa: m.WhatsApp,
      email: m.Email,
      prodi: m.Prodi,
      fakultas: m.Fakultas,
      jenisProgram: program ? program.JenisProgram : "",
      namaProgram: program ? program.NamaProgram : "",
      mitra: mp ? mp.Mitra : "",
      lokasi: mp ? mp.Lokasi : "",
      tglAwal: mp ? mp.TanggalMulaiTugas : "",
      tglAkhir: mp ? mp.TanggalSelesaiTugas : "",
      mentorNama: mentor ? mentor.Nama : "",
      mentorWa: mentor ? mentor.WhatsApp : "",
      mentorEmail: mentor ? mentor.Email : "",
      dplNama: dosen ? dosen.Nama : "",
      dplNuptk: dosen ? dosen.NUPTK : "",
      dplWa: dosen ? dosen.WhatsApp : "",
      dplEmail: dosen ? dosen.Email : "",
      mataKuliah,
      targetHours,
      currentHours,
      progressPercentage,
      timePercentage: timeProgress.timePercentage,
      daysRemaining: timeProgress.daysRemaining,
      isAtRisk,
      logbookCount: logbookCountByNim[nim] || { total: 0, disetujui: 0, pending: 0, revisi: 0, draft: 0 },
      lastLogbookDate: lastLogbookDateByNim[nim] || "",
      statusLaporan: laporan ? laporan.Status : "Belum Disubmit",
      laporanFileLink: laporan ? laporan.FileLink : "",
      dokumen: dokumenObj,
      dokumenLengkap,
    };
  });

  const prodiOptions = Object.keys(prodiSet).sort((a, b) => a.localeCompare(b, "id"));
  return { mahasiswa, prodiOptions };
}
