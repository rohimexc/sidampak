import { arrayValue, buildMahasiswaSummaryList } from "./summary.js";

const SUPER_ADMIN_TOKEN_TTL_MS = 12 * 60 * 60 * 1000;
const ADMIN_LIST_MAX_PAGE_SIZE = 50;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};

class AdminError extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
  }
}

function result(response) {
  if (response.error) throw new Error("Operasi database gagal.", { cause: response.error });
  return response.data;
}

async function readRows(db, table, filter = (q) => q, selectFields = "*") {
  const order = table === "Mahasiswa" ? "NIM" : (table === "Dosen" ? "NUPTK" : (table === "Mentor" ? "Email" : "ID"));
  const rows = [];
  const size = 1000;
  for (let offset = 0; ; offset += size) {
    const page = result(
      await filter(db.from(table).select(selectFields)).order(order).range(offset, offset + size - 1),
    );
    rows.push(...(page || []));
    if (!page || page.length < size) return rows;
  }
}

const MAHASISWA_COLS = "NIM,Nama,WhatsApp,Email,Prodi,Fakultas,TahunAjaranID";

async function readByKeys(db, table, column, values, selectFields = "*") {
  if (!values || values.length === 0) return [];
  const unique = [...new Set(values.map((v) => String(v || "").trim()).filter(Boolean))];
  if (unique.length === 0) return [];
  const batches = [];
  for (let i = 0; i < unique.length; i += 100) {
    batches.push(unique.slice(i, i + 100));
  }
  const rows = [];
  // Jalankan maks 4 batch secara paralel agar jauh lebih cepat daripada loop sekuensial
  for (let i = 0; i < batches.length; i += 4) {
    const chunk = batches.slice(i, i + 4);
    const results = await Promise.all(
      chunk.map((batch) => readRows(db, table, (q) => q.in(column, batch), selectFields)),
    );
    results.forEach((r) => rows.push(...r));
  }
  return rows;
}

async function readByNims(db, table, nims, selectFields = "*") {
  return readByKeys(db, table, "NIM", nims, selectFields);
}

function base64UrlDecodeToBytes(value) {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (value.length % 4)) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function base64UrlEncodeBytes(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function buildAdminToken(key, payload) {
  const payloadBytes = new TextEncoder().encode(JSON.stringify(payload));
  const payloadPart = base64UrlEncodeBytes(payloadBytes);
  const sigBuffer = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payloadPart));
  const sigPart = base64UrlEncodeBytes(new Uint8Array(sigBuffer));
  return `${payloadPart}.${sigPart}`;
}

async function buildDplMagicLink(reviewerKey, nuptk, salt) {
  const payload = `dpl:${String(nuptk).trim()}:${String(salt || "")}`;
  const sigBuffer = await crypto.subtle.sign("HMAC", reviewerKey, new TextEncoder().encode(payload));
  const sigPart = base64UrlEncodeBytes(new Uint8Array(sigBuffer));
  const token = base64UrlEncodeBytes(new TextEncoder().encode(`${payload}:${sigPart}`));
  return `https://sidampak.my.id/?token=${encodeURIComponent(token)}`;
}

async function parseAdminToken(key, token) {
  if (!token || typeof token !== "string") {
    throw new AdminError("Token kosong.", "INVALID_TOKEN");
  }
  const parts = token.split(".");
  if (parts.length !== 2) {
    throw new AdminError("Format token tidak valid.", "INVALID_TOKEN");
  }
  const [payloadPart, signaturePart] = parts;
  let sigBytes;
  try {
    sigBytes = base64UrlDecodeToBytes(signaturePart);
  } catch {
    throw new AdminError("Format tanda tangan token tidak valid.", "INVALID_TOKEN");
  }
  const verified = await crypto.subtle.verify("HMAC", key, sigBytes, new TextEncoder().encode(payloadPart));
  if (!verified) {
    throw new AdminError("Tanda tangan token tidak cocok (link mungkin sudah diubah/tidak sah).", "INVALID_TOKEN");
  }
  let payload;
  try {
    const jsonText = new TextDecoder("utf-8", { fatal: true }).decode(base64UrlDecodeToBytes(payloadPart));
    payload = JSON.parse(jsonText);
  } catch {
    throw new AdminError("Isi token tidak bisa dibaca.", "INVALID_TOKEN");
  }
  if (!payload || !payload.role || !payload.scope) {
    throw new AdminError("Isi token tidak lengkap.", "INVALID_TOKEN");
  }
  if (!["koprodi", "admin_fakultas", "admin_universitas"].includes(payload.role)) {
    throw new AdminError("Role token tidak dikenali.", "INVALID_TOKEN");
  }
  return payload;
}

async function verifyAdminAksesToken(db, key, token) {
  const payload = await parseAdminToken(key, token);
  if (payload.role !== "koprodi" && payload.role !== "admin_fakultas") {
    throw new AdminError("Token ini bukan token Koprodi/Admin Fakultas.", "INVALID_TOKEN");
  }
  if (!payload.id) {
    throw new AdminError("Token versi lama tanpa ID tidak lagi didukung.", "INVALID_TOKEN");
  }
  const row = result(await db.from("AdminAkses").select("ID,Nama,Role,Scope,WhatsApp").eq("ID", payload.id).maybeSingle());
  if (!row) {
    throw new AdminError("Akses tautan ini sudah dicabut oleh Admin Universitas.", "INVALID_TOKEN");
  }
  return {
    role: row.Role || payload.role,
    scope: row.Scope || payload.scope,
    nama: row.Nama || payload.nama || "",
    wa: row.WhatsApp || "",
    id: row.ID,
  };
}

async function verifySuperAdminToken(db, key, token) {
  const payload = await parseAdminToken(key, token);
  if (payload.role !== "admin_universitas") {
    throw new AdminError("Token ini bukan token Admin Universitas.", "INVALID_TOKEN");
  }
  if (payload.exp && Date.now() > payload.exp) {
    throw new AdminError("Sesi sudah berakhir, silakan login ulang.", "INVALID_TOKEN");
  }
  const row = result(await db.from("AdminUniversitas").select("ID,Nama").eq("ID", payload.id).maybeSingle());
  if (!row) {
    throw new AdminError("Akses Admin Universitas untuk akun ini sudah dicabut.", "INVALID_TOKEN");
  }
  return {
    role: "admin_universitas",
    scope: "Universitas Tadulako",
    nama: row.Nama || payload.nama || "",
    id: row.ID,
  };
}

async function verifyAnyAdminToken(db, key, token) {
  const payload = await parseAdminToken(key, token);
  if (payload.role === "admin_universitas") {
    return verifySuperAdminToken(db, key, token);
  }
  return verifyAdminAksesToken(db, key, token);
}

async function getActiveTahunAjaranId(db) {
  const row = result(await db.from("TahunAjaran").select("ID").eq("StatusAktif", "Aktif").limit(1).maybeSingle());
  return row ? row.ID : "";
}

async function fetchSummaryInputsForMahasiswa(db, mahasiswaRows) {
  const nims = mahasiswaRows.map((m) => m.NIM);
  if (nims.length === 0) {
    return buildMahasiswaSummaryList([], {
      mpRows: [], mkRows: [], logbookRows: [], laporanRows: [],
      pembimbingRows: [], dokumenRows: [], programRows: [], mentorRows: [], dosenRows: [],
    });
  }

  const [mpRows, mkRows, logbookRows, laporanRows, pembimbingRows, dokumenRows] = await Promise.all([
    readByNims(db, "MahasiswaProgram", nims, "ID,NIM,ProgramID,Mitra,Lokasi,TanggalMulaiTugas,TanggalSelesaiTugas"),
    readByNims(db, "MkRekognisi", nims, "ID,NIM,ProgramID,KodeMK,NamaMatakuliah,SKS"),
    readByNims(db, "Logbook", nims, "ID,NIM,Tanggal,Status,PemetaanMatkul"),
    readByNims(db, "Laporan", nims, "ID,NIM,FileLink,Status"),
    readByNims(db, "Pembimbing", nims, "ID,NIM,MentorEmail,DosenNUPTK"),
    readByNims(db, "DokumenPendukung", nims, "ID,NIM,TahunAjaranID,LinkSuratTugas,LinkSkDpl,LinkKerjasama,LinkRps,LinkKrs"),
  ]);

  const programIds = mpRows.map((r) => r.ProgramID).filter(Boolean);
  const mentorEmails = pembimbingRows.map((r) => r.MentorEmail).filter(Boolean);
  const dosenNuptks = pembimbingRows.map((r) => r.DosenNUPTK).filter(Boolean);

  const [programRows, mentorRows, dosenRows] = await Promise.all([
    readByKeys(db, "Program", "ID", programIds, "ID,JenisProgram,NamaProgram"),
    readByKeys(db, "Mentor", "Email", mentorEmails, "Email,Nama,WhatsApp"),
    readByKeys(db, "Dosen", "NUPTK", dosenNuptks, "NUPTK,Nama,WhatsApp,Email"),
  ]);

  return buildMahasiswaSummaryList(mahasiswaRows, {
    mpRows,
    mkRows,
    logbookRows,
    laporanRows,
    pembimbingRows,
    dokumenRows,
    programRows,
    mentorRows,
    dosenRows,
  });
}

function toLogbookObject(row) {
  return {
    id: row.ID,
    tanggal: row.Tanggal,
    kegiatan: row.Kegiatan ? String(row.Kegiatan).split("|") : [],
    durasi: row.Durasi,
    deskripsi: row.Deskripsi,
    pemetaanMk: arrayValue(row.PemetaanMatkul),
    foto: arrayValue(row.FotoLinks),
    status: row.Status,
    catatanRevisi: row.CatatanRevisi || "",
  };
}

async function handleLogin(db, key, supabaseUrl, anonKey, body) {
  const email = body.email ? String(body.email).trim() : "";
  const password = body.password ? String(body.password) : "";
  if (!email || !password) throw new AdminError("Email dan kata sandi wajib diisi.", "VALIDATION");

  const res = await fetch(`${supabaseUrl.replace(/\/+$/, "")}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: anonKey, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data || !data.user) {
    const msg = (data && (data.error_description || data.msg)) || "Email atau kata sandi salah.";
    throw new AdminError(msg, "INVALID_CREDENTIALS");
  }

  const authUserId = data.user.id;
  const authEmail = data.user.email;
  const whitelisted = result(await db.from("AdminUniversitas").select("ID,Nama").eq("ID", authUserId).maybeSingle());
  if (!whitelisted) {
    throw new AdminError("Akun ini belum diberi akses Admin Universitas. Hubungi pengelola sistem.", "FORBIDDEN");
  }

  const namaAdmin = whitelisted.Nama || authEmail;
  const token = await buildAdminToken(key, {
    role: "admin_universitas",
    scope: "Universitas Tadulako",
    nama: namaAdmin,
    id: authUserId,
    exp: Date.now() + SUPER_ADMIN_TOKEN_TTL_MS,
  });

  return { token, nama: namaAdmin, email: authEmail };
}

async function handleGetAdminFakultasData(db, key, body) {
  const tokenInfo = await verifyAdminAksesToken(db, key, body.token);
  const scopeColumn = tokenInfo.role === "koprodi" ? "Prodi" : "Fakultas";

  const tahunAjaranRows = await readRows(db, "TahunAjaran", (q) => q, "ID,NamaTahunAjaran,StatusAktif");
  const activeTa = tahunAjaranRows.find((r) => r.StatusAktif === "Aktif");
  const tahunAjaranAktifId = activeTa ? activeTa.ID : "";
  const effectiveTahunId = body.tahunAjaranId || tahunAjaranAktifId || "";

  const baseMeta = {
    scope: { role: tokenInfo.role, nama: tokenInfo.nama, wa: tokenInfo.wa, scopeName: tokenInfo.scope },
    tahunAjaranAktifId,
    selectedTahunId: effectiveTahunId,
    tahunAjaranList: tahunAjaranRows.map((r) => ({ id: r.ID, label: r.NamaTahunAjaran })),
  };

  // Jalur cepat: 1 query RPC PostgreSQL (get_admin_fakultas_summary)
  const { data: rpcData, error: rpcError } = await db.rpc("get_admin_fakultas_summary", {
    p_role: tokenInfo.role,
    p_scope: tokenInfo.scope,
    p_tahun_ajaran_id: effectiveTahunId,
  });
  if (!rpcError && rpcData && Array.isArray(rpcData.mahasiswa)) {
    return {
      ...baseMeta,
      prodiOptions: rpcData.prodiOptions || [],
      mahasiswa: rpcData.mahasiswa,
    };
  }
  if (rpcError) {
    console.warn("RPC get_admin_fakultas_summary fallback:", rpcError.message || rpcError.code || "");
  }

  // Fallback jika RPC belum dijalankan di SQL Editor (tetap lebih cepat karena readByKeys sudah paralel)
  const mahasiswaRows = await readRows(
    db,
    "Mahasiswa",
    (q) => {
      let query = q.eq(scopeColumn, tokenInfo.scope);
      if (effectiveTahunId) query = query.eq("TahunAjaranID", effectiveTahunId);
      return query;
    },
    MAHASISWA_COLS,
  );

  const summary = await fetchSummaryInputsForMahasiswa(db, mahasiswaRows);
  return {
    ...baseMeta,
    prodiOptions: summary.prodiOptions,
    mahasiswa: summary.mahasiswa,
  };
}

async function handleGetMahasiswaDetailForAdmin(db, key, body) {
  const nim = body.nim;
  if (!nim) throw new AdminError("NIM wajib diisi.", "VALIDATION");
  const tokenInfo = await verifyAnyAdminToken(db, key, body.token);

  const mhs = result(await db.from("Mahasiswa").select(MAHASISWA_COLS).eq("NIM", nim).maybeSingle());
  if (!mhs) throw new AdminError("Mahasiswa tidak ditemukan.", "NOT_FOUND");

  if (tokenInfo.role !== "admin_universitas") {
    const scopeValue = tokenInfo.role === "koprodi" ? mhs.Prodi : mhs.Fakultas;
    if (scopeValue !== tokenInfo.scope) {
      throw new AdminError("Mahasiswa ini di luar cakupan akses Anda.", "FORBIDDEN");
    }
  }

  const [mpRows, pbRow, logbookRows, laporanRow, docRows] = await Promise.all([
    readRows(db, "MahasiswaProgram", (q) => q.eq("NIM", nim), "ID,NIM,ProgramID,Mitra,Lokasi,TanggalMulaiTugas,TanggalSelesaiTugas"),
    db.from("Pembimbing").select("MentorEmail,DosenNUPTK").eq("NIM", nim).limit(1).maybeSingle().then(result),
    readRows(db, "Logbook", (q) => q.eq("NIM", nim), "ID,Tanggal,Kegiatan,Durasi,Deskripsi,PemetaanMatkul,FotoLinks,Status,CatatanRevisi"),
    db.from("Laporan").select("ID,Tanggal,NamaFile,FileLink,Status").eq("NIM", nim).limit(1).maybeSingle().then(result),
    readRows(db, "DokumenPendukung", (q) => q.eq("NIM", nim), "ID,TahunAjaranID,LinkSuratTugas,LinkSkDpl,LinkKerjasama,LinkRps,LinkKrs"),
  ]);

  const mpRow = mpRows.at(-1) || null;
  const programId = mpRow ? mpRow.ProgramID : "";
  const tahunAjaranId = mhs.TahunAjaranID || "";

  const [program, mkRows, mentor, dosen] = await Promise.all([
    programId ? db.from("Program").select("ID,JenisProgram,NamaProgram").eq("ID", programId).maybeSingle().then(result) : null,
    readRows(db, "MkRekognisi", (q) => {
      let query = q.eq("NIM", nim);
      if (programId) query = query.eq("ProgramID", programId);
      return query;
    }, "ID,KodeMK,NamaMatakuliah,SKS"),
    pbRow?.MentorEmail ? db.from("Mentor").select("Nama,Jabatan,WhatsApp,Email").eq("Email", pbRow.MentorEmail).maybeSingle().then(result) : null,
    pbRow?.DosenNUPTK ? db.from("Dosen").select("Nama,NUPTK,Jabatan,WhatsApp,Email").eq("NUPTK", pbRow.DosenNUPTK).maybeSingle().then(result) : null,
  ]);

  const docMatch = docRows.find((d) => !tahunAjaranId || d.TahunAjaranID === tahunAjaranId) || docRows.at(-1) || null;
  const dokumen = {
    suratTugas: docMatch?.LinkSuratTugas || "",
    skDpl: docMatch?.LinkSkDpl || "",
    kerjasama: docMatch?.LinkKerjasama || "",
    rps: docMatch?.LinkRps || "",
    krs: docMatch?.LinkKrs || "",
  };

  const mataKuliah = mkRows.map((r) => ({ id: r.ID, kode: r.KodeMK, nama: r.NamaMatakuliah, sks: r.SKS }));
  const profile = {
    nim: mhs.NIM,
    nama: mhs.Nama,
    wa: mhs.WhatsApp,
    email: mhs.Email,
    prodi: mhs.Prodi,
    fakultas: mhs.Fakultas,
    programId,
    tahunAjaranId,
    jenisProgram: program ? program.JenisProgram : "",
    namaProgram: program ? program.NamaProgram : "",
    mitra: mpRow ? mpRow.Mitra : "",
    lokasi: mpRow ? mpRow.Lokasi : "",
    tglAwal: mpRow ? mpRow.TanggalMulaiTugas : "",
    tglAkhir: mpRow ? mpRow.TanggalSelesaiTugas : "",
    mataKuliah,
    mentorNama: mentor ? mentor.Nama : "",
    mentorJabatan: mentor ? mentor.Jabatan : "",
    mentorWa: mentor ? mentor.WhatsApp : "",
    mentorEmail: mentor ? mentor.Email : "",
    dplNama: dosen ? dosen.Nama : "",
    dplNuptk: dosen ? dosen.NUPTK : "",
    dplJabatan: dosen ? dosen.Jabatan : "",
    dplWa: dosen ? dosen.WhatsApp : "",
    dplEmail: dosen ? dosen.Email : "",
    dokumen,
  };

  const logbooks = logbookRows.map(toLogbookObject).sort((a, b) => new Date(b.tanggal) - new Date(a.tanggal));
  const laporan = laporanRow
    ? {
        id: laporanRow.ID,
        tanggal: laporanRow.Tanggal,
        fileName: laporanRow.NamaFile,
        fileLink: laporanRow.FileLink,
        status: laporanRow.Status,
        catatanRevisi: laporanRow.CatatanRevisi || "",
      }
    : null;

  const mkProgress = mataKuliah.map((mk) => {
    const targetHours = (parseInt(mk.sks, 10) || 0) * 45;
    const currentHours = logbooks.reduce((total, lb) => {
      if (lb.status === "Draf") return total;
      const mapped = (lb.pemetaanMk || []).find((p) => (p.kodeMk && p.kodeMk === mk.kode) || (p.mkId && p.mkId === mk.id));
      return total + (mapped ? Number(mapped.jam) || 0 : 0);
    }, 0);
    const percentage = targetHours > 0 ? Math.min(100, Math.round((currentHours / targetHours) * 100)) : 0;
    return { id: mk.id, kode: mk.kode, nama: mk.nama, sks: mk.sks, targetHours, currentHours, percentage };
  });

  return { profile, mkProgress, logbooks, laporan };
}

async function handleAdminFakultasGetKoprodiList(db, key, body) {
  const tokenInfo = await verifyAdminAksesToken(db, key, body.token);
  if (tokenInfo.role !== "admin_fakultas") {
    throw new AdminError("Hanya Admin Fakultas yang bisa melihat daftar Koprodi.", "FORBIDDEN");
  }
  const [prodiRows, allKoprodi] = await Promise.all([
    readRows(db, "Prodi", (q) => q.eq("NamaFakultas", tokenInfo.scope), "NamaProdi"),
    readRows(db, "AdminAkses", (q) => q.eq("Role", "koprodi"), "ID,Nama,Scope,WhatsApp,DibuatPada"),
  ]);
  const prodiSet = new Set(prodiRows.map((p) => p.NamaProdi));
  return allKoprodi
    .filter((r) => prodiSet.has(r.Scope))
    .map((r) => ({ id: r.ID, nama: r.Nama, prodi: r.Scope, wa: r.WhatsApp, dibuatPada: r.DibuatPada }))
    .sort((a, b) => (a.nama || "").localeCompare(b.nama || "", "id"));
}

function aggregateRingkasanFromList(mahasiswaList) {
  const total = mahasiswaList.length;
  const laporanDisetujui = mahasiswaList.filter((m) => m.statusLaporan === "Disetujui").length;
  const logbookPending = mahasiswaList.reduce((acc, m) => acc + (m.logbookCount?.pending || 0), 0);
  const perluPerhatian = mahasiswaList.filter((m) => m.isAtRisk).length;
  const dplSet = new Set(mahasiswaList.filter((m) => m.dplNuptk).map((m) => m.dplNuptk));
  const fakultasSet = new Set(mahasiswaList.map((m) => m.fakultas).filter(Boolean));

  const fakMap = {};
  const jpMap = {};
  const dplFakMap = {};

  mahasiswaList.forEach((m) => {
    const fak = m.fakultas || "Tanpa Fakultas";
    const jp = m.jenisProgram || "Belum Ditentukan";
    const nuptk = m.dplNuptk || "Belum Ditentukan";
    const dplNama = m.dplNuptk ? (m.dplNama || "Tanpa Nama") : "Belum Ditentukan";
    const prog = m.progressPercentage || 0;

    if (!fakMap[fak]) fakMap[fak] = { fakultas: fak, jumlah: 0, laporanDisetujui: 0, perluPerhatian: 0, totalProgress: 0 };
    fakMap[fak].jumlah += 1;
    if (m.statusLaporan === "Disetujui") fakMap[fak].laporanDisetujui += 1;
    if (m.isAtRisk) fakMap[fak].perluPerhatian += 1;
    fakMap[fak].totalProgress += prog;

    if (!jpMap[jp]) jpMap[jp] = { jenisProgram: jp, jumlah: 0, laporanDisetujui: 0, perluPerhatian: 0, totalProgress: 0 };
    jpMap[jp].jumlah += 1;
    if (m.statusLaporan === "Disetujui") jpMap[jp].laporanDisetujui += 1;
    if (m.isAtRisk) jpMap[jp].perluPerhatian += 1;
    jpMap[jp].totalProgress += prog;

    const dplKey = `${fak}||${nuptk}`;
    if (!dplFakMap[dplKey]) {
      dplFakMap[dplKey] = { fakultas: fak, nuptk, nama: dplNama, jumlah: 0, laporanDisetujui: 0, perluPerhatian: 0, totalProgress: 0 };
    }
    dplFakMap[dplKey].jumlah += 1;
    if (m.statusLaporan === "Disetujui") dplFakMap[dplKey].laporanDisetujui += 1;
    if (m.isAtRisk) dplFakMap[dplKey].perluPerhatian += 1;
    dplFakMap[dplKey].totalProgress += prog;
  });

  return {
    summary: { total, laporanDisetujui, logbookPending, perluPerhatian, dplTerlibat: dplSet.size },
    fakultasOptions: [...fakultasSet].sort((a, b) => a.localeCompare(b, "id")),
    rekapFakultas: Object.values(fakMap)
      .map((r) => ({ ...r, avgProgress: r.jumlah > 0 ? Math.round(r.totalProgress / r.jumlah) : 0 }))
      .sort((a, b) => b.jumlah - a.jumlah),
    rekapJenisProgram: Object.values(jpMap)
      .map((r) => ({ ...r, avgProgress: r.jumlah > 0 ? Math.round(r.totalProgress / r.jumlah) : 0 }))
      .sort((a, b) => b.jumlah - a.jumlah),
    rekapDplByFakultas: Object.values(dplFakMap),
  };
}

async function handleGetSuperAdminRingkasan(db, key, body) {
  await verifySuperAdminToken(db, key, body.token);
  const { data, error } = await db.rpc("get_super_admin_ringkasan");
  if (!error && data && data.summary) {
    return data;
  }
  if (error) {
    console.warn("RPC get_super_admin_ringkasan fallback:", error.message || error.code || "");
  }
  const mahasiswaRows = await readRows(db, "Mahasiswa", (q) => q, MAHASISWA_COLS);
  const summary = await fetchSummaryInputsForMahasiswa(db, mahasiswaRows);
  return aggregateRingkasanFromList(summary.mahasiswa);
}

async function handleGetSuperAdminMeta(db, key, body) {
  await verifySuperAdminToken(db, key, body.token);
  const [taRows, fakRows, tahunAjaranAktifId] = await Promise.all([
    readRows(db, "TahunAjaran", (q) => q, "ID,NamaTahunAjaran,StatusAktif"),
    readRows(db, "Fakultas", (q) => q, "NamaFakultas"),
    getActiveTahunAjaranId(db),
  ]);
  return {
    tahunAjaranAktifId,
    tahunAjaranList: taRows.map((r) => ({ id: r.ID, label: r.NamaTahunAjaran, aktif: r.StatusAktif === "Aktif" })),
    fakultasOptions: fakRows.map((r) => r.NamaFakultas).sort((a, b) => a.localeCompare(b, "id")),
  };
}

function applyMahasiswaFilters(query, { tahunAjaranId, fakultas, prodi, nim, search }) {
  let q = query;
  if (tahunAjaranId) q = q.eq("TahunAjaranID", tahunAjaranId);
  if (fakultas) q = q.eq("Fakultas", fakultas);
  if (prodi) q = q.eq("Prodi", prodi);
  if (nim) q = q.eq("NIM", nim);
  if (search) {
    const clean = String(search).trim().replace(/[,()%*]/g, " ");
    if (clean) q = q.or(`Nama.ilike.%${clean}%,NIM.ilike.%${clean}%`);
  }
  return q;
}

async function handleGetSuperAdminData(db, key, body) {
  const tokenInfo = await verifySuperAdminToken(db, key, body.token);
  const [taRows, tahunAjaranAktifId] = await Promise.all([
    readRows(db, "TahunAjaran", (q) => q, "ID,NamaTahunAjaran,StatusAktif"),
    getActiveTahunAjaranId(db),
  ]);
  const tahunAjaranList = taRows.map((r) => ({ id: r.ID, label: r.NamaTahunAjaran, aktif: r.StatusAktif === "Aktif" }));

  if (body.page) {
    const page = Math.max(1, parseInt(body.page, 10) || 1);
    const pageSize = Math.min(ADMIN_LIST_MAX_PAGE_SIZE, Math.max(1, parseInt(body.pageSize, 10) || 20));
    const offset = (page - 1) * pageSize;

    const statusFilter = body.statusFilter && body.statusFilter !== "semua" ? String(body.statusFilter) : "";
    const onlyAtRisk = body.onlyAtRisk === true || body.onlyAtRisk === "true";
    const onlyMitraKosong = body.onlyMitraKosong === true || body.onlyMitraKosong === "true";
    const hasPostFilter = Boolean(statusFilter || onlyAtRisk || onlyMitraKosong);

    const [fakRows, prodiRows] = await Promise.all([
      readRows(db, "Fakultas", (q) => q, "NamaFakultas"),
      readRows(db, "Prodi", (q) => q, "NamaProdi,NamaFakultas"),
    ]);

    let pagedMahasiswa = [];
    let totalCount = 0;

    if (hasPostFilter) {
      const allMatchingRows = await readRows(db, "Mahasiswa", (q) => applyMahasiswaFilters(q, body), MAHASISWA_COLS);
      const fullSummary = allMatchingRows.length > 0 ? await fetchSummaryInputsForMahasiswa(db, allMatchingRows) : { mahasiswa: [] };
      let filtered = fullSummary.mahasiswa;
      if (statusFilter) filtered = filtered.filter((m) => m.statusLaporan === statusFilter);
      if (onlyAtRisk) filtered = filtered.filter((m) => m.isAtRisk);
      if (onlyMitraKosong) filtered = filtered.filter((m) => !m.mitra);
      totalCount = filtered.length;
      pagedMahasiswa = filtered.slice(offset, offset + pageSize);
    } else {
      const mhsRes = await applyMahasiswaFilters(db.from("Mahasiswa").select(MAHASISWA_COLS, { count: "exact" }), body)
        .order("NIM", { ascending: true })
        .range(offset, offset + pageSize - 1);
      if (mhsRes.error) throw new Error("Gagal memuat mahasiswa.", { cause: mhsRes.error });
      const rows = mhsRes.data || [];
      totalCount = mhsRes.count ?? rows.length;
      const summary = rows.length > 0 ? await fetchSummaryInputsForMahasiswa(db, rows) : { mahasiswa: [] };
      pagedMahasiswa = summary.mahasiswa;
    }

    const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

    return {
      admin: { nama: tokenInfo.nama },
      tahunAjaranAktifId,
      tahunAjaranList,
      fakultasOptions: fakRows.map((r) => r.NamaFakultas).sort((a, b) => a.localeCompare(b, "id")),
      prodiOptions: prodiRows
        .map((r) => ({ nama: r.NamaProdi, fakultas: r.NamaFakultas }))
        .sort((a, b) => a.nama.localeCompare(b.nama, "id")),
      mahasiswa: pagedMahasiswa,
      page,
      pageSize,
      totalMahasiswa: totalCount,
      totalPages,
    };
  }

  const mahasiswaRows = await readRows(db, "Mahasiswa", (q) => applyMahasiswaFilters(q, body), MAHASISWA_COLS);
  const summary = await fetchSummaryInputsForMahasiswa(db, mahasiswaRows);
  const fakultasSet = [...new Set(mahasiswaRows.map((m) => m.Fakultas).filter(Boolean))].sort((a, b) => a.localeCompare(b, "id"));

  return {
    admin: { nama: tokenInfo.nama },
    tahunAjaranAktifId,
    tahunAjaranList,
    fakultasOptions: fakultasSet,
    prodiOptions: summary.prodiOptions,
    mahasiswa: summary.mahasiswa,
  };
}

async function handleGetSuperAdminItemList(db, key, body, kind) {
  await verifySuperAdminToken(db, key, body.token);
  const page = Math.max(1, parseInt(body.page, 10) || 1);
  const pageSize = Math.min(ADMIN_LIST_MAX_PAGE_SIZE, Math.max(1, parseInt(body.pageSize, 10) || 20));
  const offset = (page - 1) * pageSize;

  const mhsRes = await applyMahasiswaFilters(db.from("Mahasiswa").select("NIM,Nama,Prodi,Fakultas", { count: "exact" }), body)
    .order("NIM", { ascending: true })
    .range(offset, offset + pageSize - 1);
  if (mhsRes.error) throw new Error("Gagal memuat mahasiswa.", { cause: mhsRes.error });

  const mhsRows = mhsRes.data || [];
  const totalCount = mhsRes.count ?? mhsRows.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  if (mhsRows.length === 0) {
    return { items: [], page, pageSize, totalMahasiswa: totalCount, totalPages };
  }

  const mhsByNim = new Map(mhsRows.map((m) => [m.NIM, m]));
  const nimList = mhsRows.map((m) => m.NIM);
  const table = kind === "logbook" ? "Logbook" : "Laporan";
  let rows = await readRows(db, table, (q) => {
    let query = q.in("NIM", nimList);
    if (body.status) query = query.eq("Status", body.status);
    return query;
  });

  const items = rows.map((r) => {
    const m = mhsByNim.get(r.NIM);
    if (kind === "logbook") {
      return {
        ...toLogbookObject(r),
        nim: r.NIM,
        mahasiswaNama: m ? m.Nama : "",
        prodi: m ? m.Prodi : "",
        fakultas: m ? m.Fakultas : "",
      };
    }
    return {
      id: r.ID,
      nim: r.NIM,
      tanggal: r.Tanggal,
      fileName: r.NamaFile,
      fileLink: r.FileLink,
      status: r.Status,
      catatanRevisi: r.CatatanRevisi || "",
      mahasiswaNama: m ? m.Nama : "",
      prodi: m ? m.Prodi : "",
      fakultas: m ? m.Fakultas : "",
    };
  }).sort((a, b) => new Date(b.tanggal) - new Date(a.tanggal));

  return { items, page, pageSize, totalMahasiswa: totalCount, totalPages };
}

async function handleSuperAdminGetDplList(db, key, body) {
  await verifySuperAdminToken(db, key, body.token);
  const [dosenRows, pembimbingRows] = await Promise.all([
    readRows(db, "Dosen", (q) => q, "NUPTK,Nama,Jabatan,WhatsApp,Email"),
    readRows(db, "Pembimbing", (q) => q, "DosenNUPTK"),
  ]);
  const countByNuptk = {};
  pembimbingRows.forEach((r) => {
    if (r.DosenNUPTK) countByNuptk[r.DosenNUPTK] = (countByNuptk[r.DosenNUPTK] || 0) + 1;
  });
  return dosenRows
    .map((d) => ({
      nuptk: d.NUPTK,
      nama: d.Nama,
      jabatan: d.Jabatan,
      wa: d.WhatsApp,
      email: d.Email,
      jumlahBimbingan: countByNuptk[d.NUPTK] || 0,
    }))
    .sort((a, b) => (a.nama || "").localeCompare(b.nama || "", "id"));
}

async function handleSuperAdminGetAdminAkses(db, key, body) {
  await verifySuperAdminToken(db, key, body.token);
  const rows = await readRows(db, "AdminAkses", (q) => q, "ID,Nama,Role,Scope,WhatsApp,DibuatPada");
  return rows.map((r) => ({
    id: r.ID,
    nama: r.Nama,
    role: r.Role,
    scope: r.Scope,
    wa: r.WhatsApp,
    dibuatPada: r.DibuatPada,
  }));
}

function generateId(prefix) {
  const ts = Date.now().toString(36).toUpperCase();
  const rnd = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `${prefix ? prefix + "-" : ""}${ts}${rnd}`;
}

const ALLOWED_STATUS = [
  "Draf",
  "Menunggu Persetujuan Mentor",
  "Menunggu Persetujuan DPL",
  "Revisi Mentor",
  "Revisi DPL",
  "Disetujui",
];

async function handleAdminSelfUpdateProfile(db, key, body) {
  const tokenInfo = await verifyAdminAksesToken(db, key, body.token);
  const nama = body.nama ? String(body.nama).trim() : "";
  if (!nama) throw new AdminError("Nama wajib diisi.", "VALIDATION");
  const patch = { Nama: nama };
  if (body.wa !== undefined) patch.WhatsApp = String(body.wa).trim();
  const updated = result(
    await db.from("AdminAkses").update(patch).eq("ID", tokenInfo.id).select("ID,Nama,WhatsApp").maybeSingle(),
  );
  if (!updated) throw new AdminError("Akun tidak ditemukan.", "NOT_FOUND");
  return { id: updated.ID, nama: updated.Nama, wa: updated.WhatsApp };
}

async function handleAdminFakultasUpdateKoprodi(db, key, body) {
  const tokenInfo = await verifyAdminAksesToken(db, key, body.token);
  if (tokenInfo.role !== "admin_fakultas") {
    throw new AdminError("Hanya Admin Fakultas yang bisa mengedit data Koprodi.", "FORBIDDEN");
  }
  if (!body.id) throw new AdminError("ID Koprodi wajib diisi.", "VALIDATION");
  const found = result(await db.from("AdminAkses").select("ID,Role,Scope").eq("ID", body.id).maybeSingle());
  if (!found) throw new AdminError("Akun Koprodi tidak ditemukan.", "NOT_FOUND");
  if (found.Role !== "koprodi") throw new AdminError("Akun ini bukan akun Koprodi.", "FORBIDDEN");

  const prodiMatch = result(
    await db.from("Prodi").select("ID").eq("NamaProdi", found.Scope).eq("NamaFakultas", tokenInfo.scope).limit(1),
  );
  if (!prodiMatch || prodiMatch.length === 0) {
    throw new AdminError("Koprodi ini bukan bagian dari fakultas Anda.", "FORBIDDEN");
  }
  const nama = body.nama ? String(body.nama).trim() : "";
  if (!nama) throw new AdminError("Nama wajib diisi.", "VALIDATION");
  const patch = { Nama: nama };
  if (body.wa !== undefined) patch.WhatsApp = String(body.wa).trim();
  const updated = result(
    await db.from("AdminAkses").update(patch).eq("ID", body.id).select("ID,Nama,WhatsApp,Scope").single(),
  );
  return { id: updated.ID, nama: updated.Nama, wa: updated.WhatsApp, prodi: updated.Scope };
}

async function handleAdminFakultasAddDosen(db, key, body) {
  const tokenInfo = await verifyAdminAksesToken(db, key, body.token);
  if (tokenInfo.role !== "admin_fakultas") {
    throw new AdminError("Hanya Admin Fakultas yang bisa menambah data dosen.", "FORBIDDEN");
  }
  const nama = body.nama ? String(body.nama).trim() : "";
  const nuptk = body.nuptk ? String(body.nuptk).trim() : "";
  if (!nama || !nuptk) throw new AdminError("Nama dan NUPTK wajib diisi.", "VALIDATION");
  const existing = result(await db.from("datadosen").select("id").eq("nuptk", nuptk).limit(1));
  if (existing && existing.length > 0) {
    throw new AdminError("NUPTK ini sudah terdaftar di data dosen.", "ALREADY_EXISTS");
  }
  result(await db.from("datadosen").insert({
    nuptk,
    nama_dosen: nama,
    wa: body.wa ? String(body.wa).trim() : "",
    email: body.email ? String(body.email).trim() : "",
  }));
  return null;
}

async function handleAdminFakultasUpdateDosenReferensi(db, key, body) {
  const tokenInfo = await verifyAdminAksesToken(db, key, body.token);
  if (tokenInfo.role !== "admin_fakultas") {
    throw new AdminError("Hanya Admin Fakultas yang bisa mengedit data dosen.", "FORBIDDEN");
  }
  if (!body.id) throw new AdminError("ID wajib diisi.", "VALIDATION");
  const found = result(await db.from("datadosen").select("id,nuptk,wa,email").eq("id", body.id).maybeSingle());
  if (!found) throw new AdminError("Data dosen tidak ditemukan.", "NOT_FOUND");
  const nama = body.nama ? String(body.nama).trim() : "";
  const nuptk = body.nuptk ? String(body.nuptk).trim() : "";
  if (!nama || !nuptk) throw new AdminError("Nama dan NUPTK wajib diisi.", "VALIDATION");
  if (nuptk !== found.nuptk) {
    const clash = result(await db.from("datadosen").select("id").eq("nuptk", nuptk).limit(1));
    if (clash && clash.length > 0) {
      throw new AdminError("NUPTK ini sudah dipakai data dosen lain.", "ALREADY_EXISTS");
    }
  }
  result(await db.from("datadosen").update({
    nama_dosen: nama,
    nuptk,
    wa: body.wa !== undefined ? String(body.wa).trim() : found.wa,
    email: body.email !== undefined ? String(body.email).trim() : found.email,
  }).eq("id", body.id));
  return null;
}

async function handleSuperAdminBulkUpdateStatus(db, key, body) {
  await verifySuperAdminToken(db, key, body.token);
  const ids = Array.isArray(body.ids) ? body.ids.filter(Boolean) : [];
  if (ids.length === 0) throw new AdminError("Tidak ada item yang dipilih.", "VALIDATION");
  if (!ALLOWED_STATUS.includes(body.status)) {
    throw new AdminError("Status tidak dikenali.", "VALIDATION");
  }
  const isRevisi = String(body.status).startsWith("Revisi");
  if (isRevisi && (!body.catatan || !String(body.catatan).trim())) {
    throw new AdminError(`Catatan revisi wajib diisi untuk status "${body.status}".`, "VALIDATION");
  }
  const table = body.type === "laporan" ? "Laporan" : "Logbook";
  const patch = {
    Status: body.status,
    CatatanRevisi: isRevisi ? String(body.catatan).trim() : "",
    DiperbaruiPada: new Date().toISOString(),
  };

  const updatedIds = new Set();
  for (let i = 0; i < ids.length; i += 100) {
    const batch = ids.slice(i, i + 100);
    const saved = result(await db.from(table).update(patch).in("ID", batch).select("ID"));
    (saved || []).forEach((r) => updatedIds.add(String(r.ID)));
  }
  const failedIds = ids.filter((id) => !updatedIds.has(String(id)));
  return { successCount: updatedIds.size, total: ids.length, failedIds };
}

async function handleMasterCrud(db, key, body, action) {
  await verifySuperAdminToken(db, key, body.token);
  const now = new Date().toISOString();

  if (action === "superAdminAddFakultas") {
    const nama = body.namaFakultas ? String(body.namaFakultas).trim() : "";
    if (!nama) throw new AdminError("Nama fakultas wajib diisi.", "VALIDATION");
    const existing = result(await db.from("Fakultas").select("ID").eq("NamaFakultas", nama).limit(1));
    if (existing && existing.length > 0) throw new AdminError("Fakultas dengan nama ini sudah ada.", "ALREADY_EXISTS");
    result(await db.from("Fakultas").insert({ ID: generateId("FAK"), NamaFakultas: nama, DibuatPada: now }));
    return await readRows(db, "Fakultas");
  }
  if (action === "superAdminUpdateFakultas") {
    const nama = body.namaFakultas ? String(body.namaFakultas).trim() : "";
    if (!body.id || !nama) throw new AdminError("ID dan nama fakultas wajib diisi.", "VALIDATION");
    const updated = result(await db.from("Fakultas").update({ NamaFakultas: nama, DiperbaruiPada: now }).eq("ID", body.id).select("ID"));
    if (!updated || updated.length === 0) throw new AdminError("Fakultas tidak ditemukan.", "NOT_FOUND");
    return await readRows(db, "Fakultas");
  }
  if (action === "superAdminDeleteFakultas") {
    if (!body.id) throw new AdminError("ID wajib diisi.", "VALIDATION");
    const found = result(await db.from("Fakultas").select("ID,NamaFakultas").eq("ID", body.id).maybeSingle());
    if (!found) throw new AdminError("Fakultas tidak ditemukan.", "NOT_FOUND");
    const used = result(await db.from("Mahasiswa").select("NIM", { count: "exact", head: true }).eq("Fakultas", found.NamaFakultas));
    if (used === null) {
      const check = await db.from("Mahasiswa").select("NIM", { count: "exact", head: true }).eq("Fakultas", found.NamaFakultas);
      if ((check.count || 0) > 0) {
        throw new AdminError(`Masih ada ${check.count} mahasiswa terdaftar di fakultas ini.`, "FORBIDDEN");
      }
    }
    result(await db.from("Fakultas").delete().eq("ID", body.id));
    return await readRows(db, "Fakultas");
  }
  if (action === "superAdminAddProdi") {
    const nama = body.namaProdi ? String(body.namaProdi).trim() : "";
    const fakultas = body.namaFakultas ? String(body.namaFakultas).trim() : "";
    if (!nama || !fakultas) throw new AdminError("Nama prodi dan fakultas induk wajib diisi.", "VALIDATION");
    result(await db.from("Prodi").insert({ ID: generateId("PRO"), NamaProdi: nama, NamaFakultas: fakultas, DibuatPada: now }));
    return await readRows(db, "Prodi");
  }
  if (action === "superAdminUpdateProdi") {
    const nama = body.namaProdi ? String(body.namaProdi).trim() : "";
    const fakultas = body.namaFakultas ? String(body.namaFakultas).trim() : "";
    if (!body.id || !nama || !fakultas) throw new AdminError("ID, nama prodi, dan fakultas wajib diisi.", "VALIDATION");
    const updated = result(await db.from("Prodi").update({ NamaProdi: nama, NamaFakultas: fakultas, DiperbaruiPada: now }).eq("ID", body.id).select("ID"));
    if (!updated || updated.length === 0) throw new AdminError("Program studi tidak ditemukan.", "NOT_FOUND");
    return await readRows(db, "Prodi");
  }
  if (action === "superAdminDeleteProdi") {
    if (!body.id) throw new AdminError("ID wajib diisi.", "VALIDATION");
    const found = result(await db.from("Prodi").select("ID,NamaProdi").eq("ID", body.id).maybeSingle());
    if (!found) throw new AdminError("Program studi tidak ditemukan.", "NOT_FOUND");
    const check = await db.from("Mahasiswa").select("NIM", { count: "exact", head: true }).eq("Prodi", found.NamaProdi);
    if ((check.count || 0) > 0) {
      throw new AdminError(`Masih ada ${check.count} mahasiswa terdaftar di prodi ini.`, "FORBIDDEN");
    }
    result(await db.from("Prodi").delete().eq("ID", body.id));
    return await readRows(db, "Prodi");
  }
  if (action === "superAdminAddTahunAjaran") {
    const nama = body.namaTahunAjaran ? String(body.namaTahunAjaran).trim() : "";
    if (!nama) throw new AdminError("Nama tahun ajaran wajib diisi.", "VALIDATION");
    result(await db.from("TahunAjaran").insert({ ID: generateId("TA"), NamaTahunAjaran: nama, StatusAktif: "Tidak Aktif", DibuatPada: now }));
    return await readRows(db, "TahunAjaran");
  }
  if (action === "superAdminSetTahunAjaranAktif") {
    if (!body.id) throw new AdminError("ID tahun ajaran wajib diisi.", "VALIDATION");
    const found = result(await db.from("TahunAjaran").select("ID").eq("ID", body.id).maybeSingle());
    if (!found) throw new AdminError("Tahun ajaran tidak ditemukan.", "NOT_FOUND");
    result(await db.from("TahunAjaran").update({ StatusAktif: "Tidak Aktif", DiperbaruiPada: now }).neq("ID", body.id));
    result(await db.from("TahunAjaran").update({ StatusAktif: "Aktif", DiperbaruiPada: now }).eq("ID", body.id));
    return await readRows(db, "TahunAjaran");
  }
  if (action === "superAdminDeleteTahunAjaran") {
    if (!body.id) throw new AdminError("ID wajib diisi.", "VALIDATION");
    const found = result(await db.from("TahunAjaran").select("ID,StatusAktif").eq("ID", body.id).maybeSingle());
    if (!found) throw new AdminError("Tahun ajaran tidak ditemukan.", "NOT_FOUND");
    if (found.StatusAktif === "Aktif") throw new AdminError("Tahun ajaran yang sedang aktif tidak boleh dihapus.", "FORBIDDEN");
    const check = await db.from("Mahasiswa").select("NIM", { count: "exact", head: true }).eq("TahunAjaranID", body.id);
    if ((check.count || 0) > 0) {
      throw new AdminError(`Masih ada ${check.count} mahasiswa di tahun ajaran ini.`, "FORBIDDEN");
    }
    result(await db.from("TahunAjaran").delete().eq("ID", body.id));
    return await readRows(db, "TahunAjaran");
  }
}

async function handleSuperAdminUpdateEntities(db, key, body, action, getReviewerKey) {
  await verifySuperAdminToken(db, key, body.token);
  const now = new Date().toISOString();

  if (action === "superAdminGenerateAdminAkses") {
    const nama = body.nama ? String(body.nama).trim() : "";
    const role = body.role;
    const scope = body.scope ? String(body.scope).trim() : "";
    const wa = body.wa ? String(body.wa).trim() : "";
    if (role !== "koprodi" && role !== "admin_fakultas") {
      throw new AdminError('Role harus "koprodi" atau "admin_fakultas".', "VALIDATION");
    }
    if (!nama || !scope) {
      throw new AdminError("Nama dan scope (prodi/fakultas) wajib diisi.", "VALIDATION");
    }
    const id = `ADM_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
    result(await db.from("AdminAkses").insert({
      ID: id,
      Nama: nama,
      Role: role,
      Scope: scope,
      WhatsApp: wa,
      DibuatPada: now,
    }));
    const token = await buildAdminToken(key, { role, scope, nama, id });
    const link = `https://sidampak.my.id/admin.html?token=${encodeURIComponent(token)}`;
    return { id, link };
  }
  if (action === "superAdminGetAdminAksesLink") {
    if (!body.id) throw new AdminError("ID wajib diisi.", "VALIDATION");
    const r = result(await db.from("AdminAkses").select("ID,Nama,Role,Scope,WhatsApp").eq("ID", body.id).maybeSingle());
    if (!r) throw new AdminError("Akses tidak ditemukan (mungkin sudah dicabut).", "NOT_FOUND");
    const token = await buildAdminToken(key, { role: r.Role, scope: r.Scope, nama: r.Nama, id: r.ID });
    const link = `https://sidampak.my.id/admin.html?token=${encodeURIComponent(token)}`;
    return { id: r.ID, nama: r.Nama, role: r.Role, scope: r.Scope, wa: r.WhatsApp, link };
  }
  if (action === "superAdminGetDplReviewerLink") {
    const nuptk = String(body.nuptk || "").trim();
    if (!nuptk) throw new AdminError("NUPTK wajib diisi.", "VALIDATION");
    const d = result(await db.from("Dosen").select("NUPTK,Nama,WhatsApp,TokenSalt").eq("NUPTK", nuptk).maybeSingle());
    if (!d) throw new AdminError("Dosen tidak ditemukan.", "NOT_FOUND");
    const reviewerKey = await getReviewerKey();
    const link = await buildDplMagicLink(reviewerKey, d.NUPTK, d.TokenSalt || "");
    return { nuptk: d.NUPTK, nama: d.Nama, wa: d.WhatsApp, link };
  }
  if (action === "superAdminRotateDplToken") {
    const nuptk = String(body.nuptk || "").trim();
    if (!nuptk) throw new AdminError("NUPTK wajib diisi.", "VALIDATION");
    const newSalt = `SALT_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
    const d = result(
      await db.from("Dosen").update({ TokenSalt: newSalt, DiperbaruiPada: now }).eq("NUPTK", nuptk).select("NUPTK,Nama,WhatsApp,TokenSalt").maybeSingle(),
    );
    if (!d) throw new AdminError("Dosen tidak ditemukan.", "NOT_FOUND");
    const reviewerKey = await getReviewerKey();
    const link = await buildDplMagicLink(reviewerKey, d.NUPTK, d.TokenSalt || "");
    return { nuptk: d.NUPTK, nama: d.Nama, wa: d.WhatsApp, link };
  }
  if (action === "superAdminRevokeAdminAkses") {
    if (!body.id) throw new AdminError("ID akses wajib diisi.", "VALIDATION");
    const deleted = result(await db.from("AdminAkses").delete().eq("ID", body.id).select("ID"));
    if (!deleted || deleted.length === 0) throw new AdminError("Akses tidak ditemukan.", "NOT_FOUND");
    return null;
  }
  if (action === "superAdminUpdateAdminAksesWa") {
    const wa = body.wa ? String(body.wa).trim() : "";
    if (!body.id || !wa) throw new AdminError("ID dan nomor WhatsApp wajib diisi.", "VALIDATION");
    const updated = result(await db.from("AdminAkses").update({ WhatsApp: wa }).eq("ID", body.id).select("ID,WhatsApp").maybeSingle());
    if (!updated) throw new AdminError("Akses tidak ditemukan.", "NOT_FOUND");
    return { id: updated.ID, wa: updated.WhatsApp };
  }
  if (action === "superAdminUpdateMahasiswa") {
    if (!body.nim) throw new AdminError("NIM wajib diisi.", "VALIDATION");
    const patch = { DiperbaruiPada: now };
    if (body.nama !== undefined) patch.Nama = String(body.nama).trim();
    if (body.wa !== undefined) patch.WhatsApp = String(body.wa).trim();
    if (body.email !== undefined) patch.Email = String(body.email).trim();
    if (body.prodi !== undefined) patch.Prodi = String(body.prodi).trim();
    if (body.fakultas !== undefined) patch.Fakultas = String(body.fakultas).trim();
    const updated = result(await db.from("Mahasiswa").update(patch).eq("NIM", body.nim).select("*").maybeSingle());
    if (!updated) throw new AdminError("Mahasiswa tidak ditemukan.", "NOT_FOUND");
    return updated;
  }
  if (action === "superAdminUpdateMentor") {
    if (!body.email) throw new AdminError("Email mentor wajib diisi.", "VALIDATION");
    const patch = { DiperbaruiPada: now };
    if (body.nama !== undefined) patch.Nama = String(body.nama).trim();
    if (body.jabatan !== undefined) patch.Jabatan = String(body.jabatan).trim();
    if (body.wa !== undefined) patch.WhatsApp = String(body.wa).trim();
    if (body.namaMitra !== undefined) patch.NamaMitra = String(body.namaMitra).trim();
    const updated = result(await db.from("Mentor").update(patch).eq("Email", body.email).select("*").maybeSingle());
    if (!updated) throw new AdminError("Mentor tidak ditemukan.", "NOT_FOUND");
    return updated;
  }
  if (action === "superAdminUpdateDosen") {
    if (!body.nuptk) throw new AdminError("NUPTK dosen wajib diisi.", "VALIDATION");
    const patch = { DiperbaruiPada: now };
    if (body.nama !== undefined) patch.Nama = String(body.nama).trim();
    if (body.jabatan !== undefined) patch.Jabatan = String(body.jabatan).trim();
    if (body.wa !== undefined) patch.WhatsApp = String(body.wa).trim();
    if (body.email !== undefined) patch.Email = String(body.email).trim();
    const updated = result(await db.from("Dosen").update(patch).eq("NUPTK", body.nuptk).select("*").maybeSingle());
    if (!updated) throw new AdminError("Dosen tidak ditemukan.", "NOT_FOUND");
    return updated;
  }
  if (action === "superAdminResetMahasiswaPassword") {
    const nim = String(body.nim || "").trim();
    if (!nim) throw new AdminError("NIM wajib diisi.", "VALIDATION");
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
    const bytes = new Uint8Array(8);
    crypto.getRandomValues(bytes);
    const newPassword = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
    const updated = result(
      await db.from("Mahasiswa").update({ Password: newPassword, DiperbaruiPada: now }).eq("NIM", nim).select("NIM").maybeSingle(),
    );
    if (!updated) throw new AdminError("Mahasiswa tidak ditemukan.", "NOT_FOUND");
    return { nim: updated.NIM, newPassword };
  }
  if (action === "superAdminSetMahasiswaPassword") {
    const nim = String(body.nim || "").trim();
    const newPassword = body.newPassword ? String(body.newPassword) : "";
    if (!nim) throw new AdminError("NIM wajib diisi.", "VALIDATION");
    if (!newPassword || newPassword.length < 6) {
      throw new AdminError("Kata sandi baru minimal 6 karakter.", "VALIDATION");
    }
    const updated = result(
      await db.from("Mahasiswa").update({ Password: newPassword, DiperbaruiPada: now }).eq("NIM", nim).select("NIM").maybeSingle(),
    );
    if (!updated) throw new AdminError(`Mahasiswa dengan NIM "${nim}" tidak ditemukan.`, "NOT_FOUND");
    return { nim: updated.NIM };
  }
  if (action === "superAdminGetTimelineList") {
    const rows = result(
      await db
        .from("TimelineKegiatan")
        .select("ID,Judul,Deskripsi,TanggalMulai,TanggalSelesai,Kategori,Aktif,TampilDiMentor,TampilDiDPL,DibuatPada,DiperbaruiPada")
        .order("TanggalMulai", { ascending: true, nullsFirst: false })
        .order("TanggalSelesai", { ascending: true, nullsFirst: false })
        .order("DibuatPada", { ascending: true }),
    );
    return (rows || []).map((r) => ({
      id: r.ID,
      judul: r.Judul || "",
      deskripsi: r.Deskripsi || "",
      tanggalMulai: r.TanggalMulai || "",
      tanggalSelesai: r.TanggalSelesai || "",
      kategori: r.Kategori || "agenda",
      aktif: r.Aktif === true,
      tampilDiMentor: r.TampilDiMentor === true,
      tampilDiDPL: r.TampilDiDPL === true,
    }));
  }
  if (action === "superAdminSaveTimeline") {
    const id = body.id ? String(body.id).trim() : "";
    const judul = body.judul ? String(body.judul).trim() : "";
    const deskripsi = body.deskripsi ? String(body.deskripsi).trim() : "";
    const tanggalMulai = body.tanggalMulai ? String(body.tanggalMulai).trim() : null;
    const tanggalSelesai = body.tanggalSelesai ? String(body.tanggalSelesai).trim() : null;
    const kategori = ["agenda", "penting", "pengingat"].includes(body.kategori) ? body.kategori : "agenda";
    const aktif = body.aktif !== false;
    const tampilDiMentor = body.tampilDiMentor === true;
    const tampilDiDPL = body.tampilDiDPL === true;

    if (!judul) throw new AdminError("Judul agenda/pengumuman wajib diisi.", "VALIDATION");
    if (tanggalMulai && tanggalSelesai && tanggalSelesai < tanggalMulai) {
      throw new AdminError("Tanggal selesai tidak boleh lebih awal dari tanggal mulai.", "VALIDATION");
    }
    const finalMulai = tanggalMulai || tanggalSelesai || null;
    const finalSelesai = tanggalMulai && tanggalSelesai ? tanggalSelesai : null;

    if (id) {
      const updated = result(
        await db
          .from("TimelineKegiatan")
          .update({
            Judul: judul,
            Deskripsi: deskripsi,
            TanggalMulai: finalMulai,
            TanggalSelesai: finalSelesai,
            Kategori: kategori,
            Aktif: aktif,
            TampilDiMentor: tampilDiMentor,
            TampilDiDPL: tampilDiDPL,
            DiperbaruiPada: now,
          })
          .eq("ID", id)
          .select("ID")
          .maybeSingle(),
      );
      if (!updated) throw new AdminError("Item timeline tidak ditemukan.", "NOT_FOUND");
      return { id: updated.ID };
    }

    const newId = `TML_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
    result(
      await db.from("TimelineKegiatan").insert({
        ID: newId,
        Judul: judul,
        Deskripsi: deskripsi,
        TanggalMulai: finalMulai,
        TanggalSelesai: finalSelesai,
        Kategori: kategori,
        Aktif: aktif,
        TampilDiMentor: tampilDiMentor,
        TampilDiDPL: tampilDiDPL,
        DibuatPada: now,
        DiperbaruiPada: now,
      }),
    );
    return { id: newId };
  }
  if (action === "superAdminDeleteTimeline") {
    if (!body.id) throw new AdminError("ID timeline wajib diisi.", "VALIDATION");
    const deleted = result(await db.from("TimelineKegiatan").delete().eq("ID", body.id).select("ID"));
    if (!deleted || deleted.length === 0) throw new AdminError("Item timeline tidak ditemukan.", "NOT_FOUND");
    return null;
  }
  if (action === "superAdminGetPanduan") {
    const { data, error } = await db
      .from("PanduanBantuan")
      .select("ID,Konten,DiperbaruiPada")
      .eq("ID", "pusat_bantuan_default")
      .maybeSingle();
    if (error) {
      console.warn("superAdminGetPanduan:", error.message || "");
      return null;
    }
    return data ? { id: data.ID, konten: data.Konten || null, updatedAt: data.DiperbaruiPada } : null;
  }
  if (action === "superAdminSavePanduan") {
    const konten = body.konten && typeof body.konten === "object" ? body.konten : null;
    if (!konten) throw new AdminError("Konten panduan tidak valid.", "VALIDATION");
    result(
      await db.from("PanduanBantuan").upsert({
        ID: "pusat_bantuan_default",
        Konten: konten,
        DiperbaruiPada: now,
      }),
    );
    return { id: "pusat_bantuan_default", updatedAt: now };
  }
}

export function createAdminHandler(db, secret, supabaseUrl, anonKey, reviewerSecret) {
  let keyPromise;
  let reviewerKeyPromise;
  async function getReviewerKey() {
    if (!reviewerSecret) throw new Error("REVIEWER_TOKEN_SECRET belum disetel.");
    reviewerKeyPromise ??= crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(reviewerSecret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    return await reviewerKeyPromise;
  }
  function response(value, status = 200) {
    return Response.json(value, { status, headers: cors });
  }
  return async function handle(request) {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (request.method !== "POST") return response({ ok: false, message: "Gunakan POST." }, 405);
    try {
      const body = await request.json().catch(() => null);
      if (!body || !body.action) {
        throw new AdminError("Aksi admin tidak dikenali.", "VALIDATION");
      }
      if (!secret) throw new Error("ADMIN_TOKEN_SECRET belum disetel.");
      keyPromise ??= crypto.subtle.importKey(
        "raw",
        new TextEncoder().encode(secret),
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["verify", "sign"],
      );
      const key = await keyPromise;
      let data;
      switch (body.action) {
        case "adminUniversitasLogin":
          data = await handleLogin(db, key, supabaseUrl, anonKey, body);
          break;
        case "getAdminFakultasData":
          data = await handleGetAdminFakultasData(db, key, body);
          break;
        case "getMahasiswaDetailForAdmin":
          data = await handleGetMahasiswaDetailForAdmin(db, key, body);
          break;
        case "adminFakultasGetKoprodiList":
          data = await handleAdminFakultasGetKoprodiList(db, key, body);
          break;
        case "adminSelfUpdateProfile":
          data = await handleAdminSelfUpdateProfile(db, key, body);
          break;
        case "adminFakultasUpdateKoprodi":
          data = await handleAdminFakultasUpdateKoprodi(db, key, body);
          break;
        case "adminFakultasAddDosen":
          data = await handleAdminFakultasAddDosen(db, key, body);
          break;
        case "adminFakultasUpdateDosenReferensi":
          data = await handleAdminFakultasUpdateDosenReferensi(db, key, body);
          break;
        case "getSuperAdminRingkasan":
          data = await handleGetSuperAdminRingkasan(db, key, body);
          break;
        case "getSuperAdminMeta":
          data = await handleGetSuperAdminMeta(db, key, body);
          break;
        case "getSuperAdminData":
          data = await handleGetSuperAdminData(db, key, body);
          break;
        case "getSuperAdminLogbookList":
          data = await handleGetSuperAdminItemList(db, key, body, "logbook");
          break;
        case "getSuperAdminLaporanList":
          data = await handleGetSuperAdminItemList(db, key, body, "laporan");
          break;
        case "superAdminGetDplList":
          data = await handleSuperAdminGetDplList(db, key, body);
          break;
        case "superAdminGetAdminAkses":
          data = await handleSuperAdminGetAdminAkses(db, key, body);
          break;
        case "superAdminBulkUpdateStatus":
          data = await handleSuperAdminBulkUpdateStatus(db, key, body);
          break;
        case "superAdminAddFakultas":
        case "superAdminUpdateFakultas":
        case "superAdminDeleteFakultas":
        case "superAdminAddProdi":
        case "superAdminUpdateProdi":
        case "superAdminDeleteProdi":
        case "superAdminAddTahunAjaran":
        case "superAdminSetTahunAjaranAktif":
        case "superAdminDeleteTahunAjaran":
          data = await handleMasterCrud(db, key, body, body.action);
          break;
        case "superAdminGenerateAdminAkses":
        case "superAdminGetAdminAksesLink":
        case "superAdminGetDplReviewerLink":
        case "superAdminRotateDplToken":
        case "superAdminRevokeAdminAkses":
        case "superAdminUpdateAdminAksesWa":
        case "superAdminUpdateMahasiswa":
        case "superAdminUpdateMentor":
        case "superAdminUpdateDosen":
        case "superAdminResetMahasiswaPassword":
        case "superAdminSetMahasiswaPassword":
        case "superAdminGetTimelineList":
        case "superAdminSaveTimeline":
        case "superAdminDeleteTimeline":
        case "superAdminGetPanduan":
        case "superAdminSavePanduan":
          data = await handleSuperAdminUpdateEntities(db, key, body, body.action, getReviewerKey);
          break;
        default:
          throw new AdminError("Aksi admin tidak dikenali: " + body.action, "VALIDATION");
      }
      return response({ ok: true, data });
    } catch (error) {
      if (error instanceof AdminError) {
        return response({ ok: false, message: error.message, code: error.code });
      }
      console.error(error.message, error.cause?.code || "", error.cause?.message || "");
      return response({
        ok: false,
        message: "Layanan admin gagal memproses permintaan.",
        code: "EXCEPTION",
        detail: error.cause?.message || error.message,
      });
    }
  };
}
