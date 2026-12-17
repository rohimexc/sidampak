import { arrayValue, buildSummary } from "./summary.js";
import {
  savePushSubscription, removePushSubscription, sendPushToReviewer, notifyNextReviewerForNim,
  saveStudentPushSubscription, removeStudentPushSubscription, sendPushToStudent,
} from "./push.js";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};

const reviewerRoles = {
  mentor: { table: "Mentor", key: "Email", relation: "MentorEmail", pending: "Menunggu Persetujuan Mentor" },
  dpl: { table: "Dosen", key: "NUPTK", relation: "DosenNUPTK", pending: "Menunggu Persetujuan DPL" },
};

const fields = {
  Mahasiswa: "NIM,Nama,Prodi,WhatsApp",
  Logbook: "ID,NIM,Tanggal,Kegiatan,Durasi,Deskripsi,PemetaanMatkul,FotoLinks,Status,CatatanRevisi",
  Laporan: "ID,NIM,Tanggal,NamaFile,FileLink,Status",
  DokumenPendukung: "ID,NIM,LinkSkDpl",
  MkRekognisi: "ID,NIM,ProgramID,KodeMK,NamaMatakuliah,SKS",
  MahasiswaProgram: "ID,NIM,ProgramID,Mitra,TanggalMulaiTugas,TanggalSelesaiTugas",
  Pembimbing: "NIM",
  Program: "ID,JenisProgram,NamaProgram",
};

class ReviewerError extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
  }
}

function result(response) {
  if (response.error) throw new Error("Operasi database gagal.", { cause: response.error });
  return response.data;
}

async function readRows(db, table, filter, selectFields = fields[table]) {
  const order = table === "Mahasiswa" ? "NIM" : "ID";
  const rows = [];
  const size = 1000;
  for (let offset = 0; ; offset += size) {
    const page = result(await filter(db.from(table).select(selectFields))
      .order(order).range(offset, offset + size - 1));
    rows.push(...page);
    if (page.length < size) return rows;
  }
}

async function readStudents(db, table, nims, selectFields = fields[table], extraFilter = null) {
  const rows = [];
  for (let i = 0; i < nims.length; i += 50) {
    const batch = nims.slice(i, i + 50);
    rows.push(...await readRows(db, table, (query) => {
      const q = query.in("NIM", batch);
      return extraFilter ? extraFilter(q) : q;
    }, selectFields));
  }
  return rows;
}

function decodeBase64(value) {
  return Uint8Array.from(atob(value.replace(/-/g, "+").replace(/_/g, "/")), (part) => part.charCodeAt(0));
}

async function authenticate(db, key, token) {
  const invalid = () => new ReviewerError("Link reviewer tidak valid atau sudah tidak berlaku.", "INVALID_TOKEN");
  if (typeof token !== "string" || token.length > 2048) throw invalid();
  let parts, signature;
  try {
    parts = new TextDecoder("utf-8", { fatal: true }).decode(decodeBase64(token)).split(":");
    signature = decodeBase64(parts.pop());
  } catch {
    throw invalid();
  }
  const [role, identifier, salt = ""] = parts;
  if ((role !== "mentor" && role !== "dpl") || !identifier || ![2, 3].includes(parts.length)) {
    throw invalid();
  }
  const verified = await crypto.subtle.verify("HMAC", await key, signature, new TextEncoder().encode(parts.join(":")));
  if (!verified) throw invalid();

  const config = reviewerRoles[role];
  const account = result(await db.from(config.table).select("Nama,TokenSalt")
    .eq(config.key, identifier).maybeSingle());
  if (!account || String(account.TokenSalt || "") !== salt) throw invalid();
  return { role, identifier, config, nama: account.Nama || "" };
}

function toLogbook(row) {
  return {
    id: row.ID, tanggal: row.Tanggal,
    kegiatan: row.Kegiatan ? String(row.Kegiatan).split("|") : [],
    durasi: row.Durasi, deskripsi: row.Deskripsi, status: row.Status,
    pemetaanMk: arrayValue(row.PemetaanMatkul), foto: arrayValue(row.FotoLinks),
    catatanRevisi: row.CatatanRevisi || "",
  };
}

function toLaporan(row) {
  return { id: row.ID, tanggal: row.Tanggal, fileName: row.NamaFile, fileLink: row.FileLink, status: row.Status };
}

async function queue(db, reviewer) {
  const { role, identifier, config, nama } = reviewer;
  const relations = await readRows(db, "Pembimbing", (q) => q.eq(config.relation, identifier));
  const nims = [...new Set(relations.map((row) => row.NIM))];
  const [students, logSummaryRows, pendingLogRows, reports, documents, courses, assignments] = await Promise.all([
    readStudents(db, "Mahasiswa", nims),
    readStudents(db, "Logbook", nims, "ID,NIM,Status,PemetaanMatkul"),
    readStudents(db, "Logbook", nims, fields.Logbook, (q) => q.eq("Status", config.pending)),
    ...["Laporan", "DokumenPendukung", "MkRekognisi", "MahasiswaProgram"]
      .map((table) => readStudents(db, table, nims)),
  ]);
  const programIds = [...new Set(assignments.map((row) => row.ProgramID).filter(Boolean))];
  const programs = [];
  for (let i = 0; i < programIds.length; i += 50) {
    programs.push(...await readRows(db, "Program", (q) => q.in("ID", programIds.slice(i, i + 50))));
  }
  const studentByNim = new Map(students.map((row) => [row.NIM, { nama: row.Nama, nim: row.NIM }]));
  const courseNames = new Map(courses.map((row) => [JSON.stringify([row.NIM, row.KodeMK]), row.NamaMatakuliah]));
  const coursesByNim = new Map();
  const activeProgramByNim = new Map();
  assignments.forEach((row) => {
    if (row.NIM && row.ProgramID) activeProgramByNim.set(row.NIM, row.ProgramID);
  });
  courses.forEach((row) => {
    if (!row.NIM) return;
    const activePid = activeProgramByNim.get(row.NIM);
    if (activePid && row.ProgramID && row.ProgramID !== activePid) return;
    const list = coursesByNim.get(row.NIM) || [];
    list.push({ id: row.ID, kode: row.KodeMK, nama: row.NamaMatakuliah, sks: row.SKS });
    coursesByNim.set(row.NIM, list);
  });
  const pending = (row) => row.Status === config.pending;
  return {
    reviewer: role === "mentor" ? { role, nama, email: identifier } : { role, nama, nuptk: identifier },
    mahasiswa: buildSummary(students, logSummaryRows, reports, documents, assignments, courses, programs),
    pendingLogs: pendingLogRows.map((row) => {
      const log = toLogbook(row);
      log.pemetaanMk = log.pemetaanMk.map(({ kodeMk, jam }) => ({
        kodeMk, jam, nama: courseNames.get(JSON.stringify([row.NIM, kodeMk])) || kodeMk,
      }));
      return {
        ...log,
        nim: row.NIM,
        mahasiswa: studentByNim.get(row.NIM) ?? null,
        mataKuliah: coursesByNim.get(row.NIM) || [],
      };
    }),
    pendingLaporan: reports.filter(pending).map((row) => ({
      ...toLaporan(row), nim: row.NIM, mahasiswa: studentByNim.get(row.NIM) ?? null,
    })),
  };
}

async function requireAssignment(db, reviewer, nim) {
  const rows = result(await db.from("Pembimbing").select("NIM").eq("NIM", nim)
    .eq(reviewer.config.relation, reviewer.identifier).limit(1));
  if (!rows.length) throw new ReviewerError("Mahasiswa ini bukan bimbingan Anda.", "FORBIDDEN");
}

async function detail(db, reviewer, nim) {
  if (typeof nim !== "string" || !nim.trim()) throw new ReviewerError("NIM wajib diisi.", "VALIDATION");
  await requireAssignment(db, reviewer, nim);
  const student = result(await db.from("Mahasiswa").select("NIM,Nama,Prodi").eq("NIM", nim).maybeSingle());
  if (!student) throw new ReviewerError("Mahasiswa tidak ditemukan.", "NOT_FOUND");
  const [logs, reports, assignments, courses] = await Promise.all(
    ["Logbook", "Laporan", "MahasiswaProgram", "MkRekognisi"]
      .map((table) => readRows(db, table, (q) => q.eq("NIM", nim))),
  );
  const programId = assignments.at(-1)?.ProgramID;
  return {
    mahasiswa: { nim: student.NIM, nama: student.Nama, prodi: student.Prodi },
    mataKuliah: courses.filter((row) => !programId || row.ProgramID === programId).map((row) => ({
      id: row.ID, kode: row.KodeMK, nama: row.NamaMatakuliah, sks: row.SKS,
    })),
    logbooks: logs.map(toLogbook).sort((a, b) => new Date(b.tanggal) - new Date(a.tanggal)),
    laporan: reports.map(toLaporan),
  };
}

async function review(db, reviewer, { action, type, id, catatan, pemetaanMk }) {
  if (!["laporan", "logbook"].includes(type) ||
      !(typeof id === "string" && id.trim() || typeof id === "number" && Number.isSafeInteger(id))) {
    throw new ReviewerError("Jenis atau ID data tidak valid.", "VALIDATION");
  }
  const revisi = action === "reviewRevisi";
  if (revisi && (typeof catatan !== "string" || !catatan.trim())) {
    throw new ReviewerError("Catatan revisi tidak boleh kosong.", "VALIDATION");
  }
  const table = type === "laporan" ? "Laporan" : "Logbook";
  const selectCols = type === "logbook" ? "ID,NIM,Status,Durasi,PemetaanMatkul" : "ID,NIM,Status";
  const row = result(await db.from(table).select(selectCols).eq("ID", id).maybeSingle());
  if (!row) throw new ReviewerError("Data tidak ditemukan.", "NOT_FOUND");
  await requireAssignment(db, reviewer, row.NIM);
  const mentor = reviewer.role === "mentor";
  if (!revisi && row.Status !== reviewer.config.pending) {
    throw new ReviewerError("Status saat ini tidak memerlukan persetujuan Anda.", "FORBIDDEN");
  }
  const patch = {
    Status: revisi ? (mentor ? "Revisi Mentor" : "Revisi DPL")
      : (mentor ? reviewerRoles.dpl.pending : "Disetujui"),
    DiperbaruiPada: new Date().toISOString(),
  };
  if (revisi) patch.CatatanRevisi = catatan;
  let updatedPemetaan = null;
  if (!revisi && !mentor && type === "logbook" && Array.isArray(pemetaanMk)) {
    const cleaned = pemetaanMk
      .map((item) => ({ kodeMk: String(item?.kodeMk || "").trim(), jam: Number(item?.jam) || 0 }))
      .filter((item) => item.kodeMk && item.jam > 0);
    const totalJam = cleaned.reduce((sum, item) => sum + item.jam, 0);
    const durasi = Number(row.Durasi) || 0;
    if (totalJam !== durasi) {
      throw new ReviewerError(`Total jam pemetaan (${totalJam} jam) harus sama dengan durasi logbook (${durasi} jam).`, "VALIDATION");
    }
    const validCourses = await readRows(db, "MkRekognisi", (q) => q.eq("NIM", row.NIM), "KodeMK");
    const validCodes = new Set(validCourses.map((c) => c.KodeMK));
    if (validCodes.size > 0 && cleaned.some((item) => !validCodes.has(item.kodeMk))) {
      throw new ReviewerError("Terdapat kode mata kuliah yang tidak terdaftar pada profil mahasiswa.", "VALIDATION");
    }
    patch.PemetaanMatkul = typeof row.PemetaanMatkul === "string" ? JSON.stringify(cleaned) : cleaned;
    updatedPemetaan = cleaned;
  }
  let update = db.from(table).update(patch).eq("ID", row.ID).eq("NIM", row.NIM);
  update = row.Status === null ? update.is("Status", null) : update.eq("Status", row.Status);
  const saved = result(await update.select("ID").maybeSingle());
  if (!saved) throw new ReviewerError("Status sudah berubah. Muat ulang dan coba lagi.", "CONFLICT");
  if (!revisi && mentor) {
    // Teruskan notifikasi Web Push ke DPL di latar belakang
    notifyNextReviewerForNim(db, { nim: row.NIM, type, targetRole: "dpl" }).catch(() => {});
  }
  const itemLabel = type === "laporan" ? "Laporan Akhir" : "Logbook";
  const studentTitle = revisi
    ? `${itemLabel} Perlu Revisi`
    : mentor
      ? `${itemLabel} Disetujui Mentor`
      : `${itemLabel} Disetujui`;
  const studentBody = revisi
    ? `${mentor ? "Mentor" : "DPL"} meminta revisi: "${String(catatan).trim().slice(0, 90)}"`
    : mentor
      ? `${itemLabel} Anda telah disetujui Mentor dan diteruskan ke DPL.`
      : `${itemLabel} Anda telah resmi disetujui oleh DPL.`;
  sendPushToStudent(db, {
    nim: row.NIM,
    title: studentTitle,
    body: studentBody,
    url: "/",
    tag: `sidampak-student-${type}-${row.NIM}`,
  }).catch(() => {});
  return { id: saved.ID, status: patch.Status, ...(updatedPemetaan ? { pemetaanMk: updatedPemetaan } : {}) };
}

async function updateLogbookMkDpl(db, reviewer, { id, pemetaanMk }) {
  if (reviewer.role !== "dpl") {
    throw new ReviewerError("Hanya DPL yang dapat mengubah pemetaan mata kuliah.", "FORBIDDEN");
  }
  if (!(typeof id === "string" && id.trim() || typeof id === "number" && Number.isSafeInteger(id))) {
    throw new ReviewerError("ID logbook tidak valid.", "VALIDATION");
  }
  if (!Array.isArray(pemetaanMk)) {
    throw new ReviewerError("Data pemetaan mata kuliah wajib diisi.", "VALIDATION");
  }
  const row = result(await db.from("Logbook").select("ID,NIM,Status,Durasi,PemetaanMatkul").eq("ID", id).maybeSingle());
  if (!row) throw new ReviewerError("Logbook tidak ditemukan.", "NOT_FOUND");
  await requireAssignment(db, reviewer, row.NIM);
  if (row.Status !== "Disetujui") {
    throw new ReviewerError("Pemetaan langsung hanya untuk logbook berstatus Disetujui.", "FORBIDDEN");
  }

  const cleaned = pemetaanMk
    .map((item) => ({ kodeMk: String(item?.kodeMk || "").trim(), jam: Number(item?.jam) || 0 }))
    .filter((item) => item.kodeMk && item.jam > 0);
  const totalJam = cleaned.reduce((sum, item) => sum + item.jam, 0);
  const durasi = Number(row.Durasi) || 0;
  if (totalJam !== durasi) {
    throw new ReviewerError(`Total jam pemetaan (${totalJam} jam) harus sama dengan durasi logbook (${durasi} jam).`, "VALIDATION");
  }
  const validCourses = await readRows(db, "MkRekognisi", (q) => q.eq("NIM", row.NIM), "KodeMK");
  const validCodes = new Set(validCourses.map((c) => c.KodeMK));
  if (validCodes.size > 0 && cleaned.some((item) => !validCodes.has(item.kodeMk))) {
    throw new ReviewerError("Terdapat kode mata kuliah yang tidak terdaftar pada profil mahasiswa.", "VALIDATION");
  }

  const stored = typeof row.PemetaanMatkul === "string" ? JSON.stringify(cleaned) : cleaned;
  const saved = result(
    await db
      .from("Logbook")
      .update({ PemetaanMatkul: stored, DiperbaruiPada: new Date().toISOString() })
      .eq("ID", row.ID)
      .eq("NIM", row.NIM)
      .select("ID")
      .maybeSingle(),
  );
  if (!saved) throw new ReviewerError("Gagal memperbarui pemetaan mata kuliah.", "EXCEPTION");
  return { id: saved.ID, status: row.Status, pemetaanMk: cleaned };
}

async function forwardPendingMentorToDpl(db, nim) {
  const cleanNim = String(nim || "").trim();
  if (!cleanNim) throw new ReviewerError("NIM wajib diisi.", "VALIDATION");
  const pb = result(await db.from("Pembimbing").select("MentorEmail,DosenNUPTK").eq("NIM", cleanNim).maybeSingle());
  if (!pb || !pb.DosenNUPTK) {
    return { updatedLogbooks: 0, updatedLaporan: 0 };
  }
  if (pb.MentorEmail && String(pb.MentorEmail).trim() !== "") {
    return { updatedLogbooks: 0, updatedLaporan: 0 };
  }

  const now = new Date().toISOString();
  const patch = { Status: "Menunggu Persetujuan DPL", DiperbaruiPada: now };
  const [lbRows, lapRows] = await Promise.all([
    db.from("Logbook").update(patch).eq("NIM", cleanNim).eq("Status", "Menunggu Persetujuan Mentor").select("ID"),
    db.from("Laporan").update(patch).eq("NIM", cleanNim).eq("Status", "Menunggu Persetujuan Mentor").select("ID"),
  ]);
  const updatedLogbooks = (lbRows?.data || []).length;
  const updatedLaporan = (lapRows?.data || []).length;

  if (updatedLogbooks > 0 || updatedLaporan > 0) {
    notifyNextReviewerForNim(db, {
      nim: cleanNim,
      type: updatedLaporan > 0 ? "laporan" : "logbook",
      targetRole: "dpl",
    }).catch(() => {});
  }
  return { updatedLogbooks, updatedLaporan };
}

async function bulkApprove(db, reviewer, { logbookIds = [], laporanIds = [] }) {
  const lbIds = Array.isArray(logbookIds) ? logbookIds.filter(Boolean) : [];
  const lapIds = Array.isArray(laporanIds) ? laporanIds.filter(Boolean) : [];
  if (lbIds.length === 0 && lapIds.length === 0) {
    throw new ReviewerError("Tidak ada item yang dipilih.", "VALIDATION");
  }

  const relations = await readRows(db, "Pembimbing", (q) => q.eq(reviewer.config.relation, reviewer.identifier));
  const allowedNims = relations.map((r) => r.NIM).filter(Boolean);
  if (allowedNims.length === 0) {
    throw new ReviewerError("Tidak ada mahasiswa bimbingan terdaftar.", "FORBIDDEN");
  }

  const nextStatus = reviewer.role === "mentor" ? reviewerRoles.dpl.pending : "Disetujui";
  const patch = { Status: nextStatus, DiperbaruiPada: new Date().toISOString() };

  const approveBatch = async (table, ids) => {
    const approved = [];
    for (let i = 0; i < ids.length; i += 100) {
      const batch = ids.slice(i, i + 100);
      const saved = result(
        await db
          .from(table)
          .update(patch)
          .in("ID", batch)
          .in("NIM", allowedNims)
          .eq("Status", reviewer.config.pending)
          .select("ID"),
      );
      (saved || []).forEach((r) => approved.push(r.ID));
    }
    return approved;
  };

  const [approvedLogbookIds, approvedLaporanIds] = await Promise.all([
    approveBatch("Logbook", lbIds),
    approveBatch("Laporan", lapIds),
  ]);

  if (approvedLogbookIds.length > 0 || approvedLaporanIds.length > 0) {
    const nimCounts = new Map();
    if (approvedLogbookIds.length > 0) {
      const lbNims = await readRows(db, "Logbook", (q) => q.in("ID", approvedLogbookIds), "NIM");
      lbNims.forEach((r) => {
        if (!r.NIM) return;
        nimCounts.set(r.NIM, (nimCounts.get(r.NIM) || 0) + 1);
      });
    }
    if (approvedLaporanIds.length > 0) {
      const lapNims = await readRows(db, "Laporan", (q) => q.in("ID", approvedLaporanIds), "NIM");
      lapNims.forEach((r) => {
        if (!r.NIM) return;
        nimCounts.set(r.NIM, (nimCounts.get(r.NIM) || 0) + 1);
      });
    }
    const isMentor = reviewer.role === "mentor";
    Promise.allSettled([
      ...(isMentor
        ? Array.from(nimCounts.keys()).map((nim) =>
            notifyNextReviewerForNim(db, { nim, type: approvedLaporanIds.length > 0 ? "laporan" : "logbook", targetRole: "dpl" })
          )
        : []),
      ...Array.from(nimCounts.entries()).map(([nim, cnt]) =>
        sendPushToStudent(db, {
          nim,
          title: isMentor ? `${cnt} Dokumen Disetujui Mentor` : `${cnt} Dokumen Disetujui`,
          body: isMentor
            ? `${cnt} logbook/laporan Anda disetujui Mentor dan diteruskan ke DPL.`
            : `${cnt} logbook/laporan Anda telah resmi disetujui oleh DPL.`,
          url: "/",
          tag: `sidampak-student-bulk-${nim}`,
        })
      ),
    ]).catch(() => {});
  }

  return {
    successCount: approvedLogbookIds.length + approvedLaporanIds.length,
    nextStatus,
    approvedLogbookIds,
    approvedLaporanIds,
  };
}

export function createReviewerHandler(db, secret) {
  let key;
  function response(value, status = 200) {
    return Response.json(value, { status, headers: cors });
  }
  return async function handle(request) {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (request.method !== "POST") return response({ ok: false, message: "Gunakan POST." }, 405);
    try {
      const body = await request.json().catch(() => null);
      const allowedActions = [
        "getReviewerQueue", "getMahasiswaDetailForReviewer", "reviewApprove", "reviewRevisi", "reviewBulkApprove",
        "updateLogbookMkDpl", "forwardPendingMentorToDpl",
        "subscribePush", "unsubscribePush", "testPush", "notifyReviewerPush",
        "subscribeStudentPush", "unsubscribeStudentPush", "testStudentPush",
      ];
      if (!body || !allowedActions.includes(body.action)) {
        throw new ReviewerError("Aksi reviewer tidak dikenali.", "VALIDATION");
      }
      if (body.action === "forwardPendingMentorToDpl") {
        const res = await forwardPendingMentorToDpl(db, body.nim);
        return response({ ok: true, data: res });
      }
      if (body.action === "subscribeStudentPush") {
        const res = await saveStudentPushSubscription(db, body.nim, body.subscription, request.headers.get("user-agent") || "");
        return response({ ok: true, data: res });
      }
      if (body.action === "unsubscribeStudentPush") {
        const res = await removeStudentPushSubscription(db, body.nim, body.endpoint);
        return response({ ok: true, data: res });
      }
      if (body.action === "testStudentPush") {
        const res = await sendPushToStudent(db, {
          nim: body.nim,
          title: "Notifikasi Mahasiswa Aktif!",
          body: "Anda akan menerima notifikasi di perangkat ini setiap kali Logbook atau Laporan direview.",
          url: "/",
          tag: `sidampak-student-test-${body.nim || ""}`,
        });
        return response({ ok: true, data: res });
      }
      if (body.action === "notifyReviewerPush") {
        const targetRole = body.status === "Menunggu Persetujuan DPL" ? "dpl" : "mentor";
        const pushRes = await notifyNextReviewerForNim(db, {
          nim: body.nim,
          type: body.type === "laporan" ? "laporan" : "logbook",
          targetRole,
        });
        return response({ ok: true, data: pushRes });
      }
      if (!secret) throw new Error("REVIEWER_TOKEN_SECRET belum disetel.");
      key ??= crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
      const reviewer = await authenticate(db, key, body.token);
      let data;
      switch (body.action) {
        case "getReviewerQueue": data = await queue(db, reviewer); break;
        case "getMahasiswaDetailForReviewer": data = await detail(db, reviewer, body.nim); break;
        case "reviewBulkApprove": data = await bulkApprove(db, reviewer, body); break;
        case "updateLogbookMkDpl": data = await updateLogbookMkDpl(db, reviewer, body); break;
        case "subscribePush": data = await savePushSubscription(db, reviewer, body.subscription, request.headers.get("user-agent") || ""); break;
        case "unsubscribePush": data = await removePushSubscription(db, reviewer, body.endpoint); break;
        case "testPush":
          data = await sendPushToReviewer(db, {
            role: reviewer.role,
            identifier: reviewer.identifier,
            title: "Notifikasi Reviewer Aktif!",
            body: `Halo ${reviewer.nama || "Reviewer"}, notifikasi akan muncul di perangkat ini setiap ada logbook/laporan menunggu review.`,
            url: "/reviewer.html",
            tag: "sidampak-test-push",
          });
          break;
        default: data = await review(db, reviewer, body);
      }
      return response({ ok: true, data });
    } catch (error) {
      if (error instanceof ReviewerError) {
        return response({ ok: false, message: error.message, code: error.code });
      }
      console.error(error.message, error.cause?.code || "");
      return response({ ok: false, message: "Layanan reviewer gagal memproses permintaan.", code: "EXCEPTION" });
    }
  };
}
