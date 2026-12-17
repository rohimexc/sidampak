import webpush from "npm:web-push@3.6.7";

let vapidConfigured = false;
function ensureVapidConfigured() {
  if (vapidConfigured) return true;
  const pub = Deno.env.get("VAPID_PUBLIC_KEY");
  const priv = Deno.env.get("VAPID_PRIVATE_KEY");
  const sub = Deno.env.get("VAPID_SUBJECT") || "mailto:sidampak@untad.ac.id";
  if (!pub || !priv) return false;
  webpush.setVapidDetails(sub, pub, priv);
  vapidConfigured = true;
  return true;
}

async function hashEndpoint(endpoint) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(endpoint));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}

export async function savePushSubscription(db, reviewer, sub, userAgent = "") {
  const endpoint = typeof sub?.endpoint === "string" ? sub.endpoint.trim() : "";
  const p256dh = typeof sub?.keys?.p256dh === "string" ? sub.keys.p256dh.trim() : "";
  const auth = typeof sub?.keys?.auth === "string" ? sub.keys.auth.trim() : "";
  if (!endpoint || !p256dh || !auth) {
    throw new Error("Data langganan notifikasi tidak lengkap.");
  }
  const id = await hashEndpoint(endpoint);
  const identifier = reviewer.role === "mentor"
    ? String(reviewer.identifier || "").trim().toLowerCase()
    : String(reviewer.identifier || "").trim();

  const { error } = await db
    .from("ReviewerPushSubscription")
    .upsert({
      ID: id,
      Role: reviewer.role,
      Identifier: identifier,
      Endpoint: endpoint,
      P256dh: p256dh,
      Auth: auth,
      UserAgent: String(userAgent || "").slice(0, 250),
      DiperbaruiPada: new Date().toISOString(),
    }, { onConflict: "Endpoint" });

  if (error) throw new Error(error.message || "Gagal menyimpan langganan notifikasi.");
  return { subscribed: true };
}

export async function removePushSubscription(db, reviewer, endpoint) {
  const ep = typeof endpoint === "string" ? endpoint.trim() : "";
  if (!ep) return { unsubscribed: true };
  const identifier = reviewer.role === "mentor"
    ? String(reviewer.identifier || "").trim().toLowerCase()
    : String(reviewer.identifier || "").trim();

  await db
    .from("ReviewerPushSubscription")
    .delete()
    .eq("Role", reviewer.role)
    .eq("Identifier", identifier)
    .eq("Endpoint", ep);

  return { unsubscribed: true };
}

export async function sendPushToReviewer(db, { role, identifier, title, body, url = "/reviewer.html", tag = "sidampak-review", badgeCount = 1 }) {
  if (!ensureVapidConfigured()) return { sent: 0, skipped: "VAPID_NOT_CONFIGURED" };
  const normId = role === "mentor"
    ? String(identifier || "").trim().toLowerCase()
    : String(identifier || "").trim();
  if (!normId) return { sent: 0 };

  const { data: rows, error } = await db
    .from("ReviewerPushSubscription")
    .select("ID,Endpoint,P256dh,Auth")
    .eq("Role", role)
    .eq("Identifier", normId);

  if (error || !rows || rows.length === 0) return { sent: 0 };

  const payload = JSON.stringify({
    title: title || "SIDAMPAK - Menunggu Review",
    body: body || "Ada logbook atau laporan baru yang menunggu persetujuan Anda.",
    url,
    tag,
    badgeCount,
  });

  let sent = 0;
  const expiredEndpoints = [];

  await Promise.allSettled(
    rows.map(async (row) => {
      try {
        await webpush.sendNotification(
          { endpoint: row.Endpoint, keys: { p256dh: row.P256dh, auth: row.Auth } },
          payload,
          { TTL: 86400 },
        );
        sent += 1;
      } catch (err) {
        const status = err?.statusCode || err?.status;
        if (status === 404 || status === 410) {
          expiredEndpoints.push(row.Endpoint);
        } else {
          console.error("WebPush send failed:", status || err?.message || err);
        }
      }
    }),
  );

  if (expiredEndpoints.length > 0) {
    await db.from("ReviewerPushSubscription").delete().in("Endpoint", expiredEndpoints);
  }

  return { sent, cleaned: expiredEndpoints.length };
}

export async function notifyNextReviewerForNim(db, { nim, type, targetRole }) {
  const cleanNim = String(nim || "").trim();
  if (!cleanNim || !["mentor", "dpl"].includes(targetRole)) return { sent: 0 };

  const [{ data: pb }, { data: mhs }] = await Promise.all([
    db.from("Pembimbing").select("MentorEmail,DosenNUPTK").eq("NIM", cleanNim).maybeSingle(),
    db.from("Mahasiswa").select("Nama").eq("NIM", cleanNim).maybeSingle(),
  ]);
  if (!pb) return { sent: 0 };

  const identifier = targetRole === "mentor" ? pb.MentorEmail : pb.DosenNUPTK;
  if (!identifier) return { sent: 0 };

  const nama = mhs?.Nama || cleanNim;
  const itemLabel = type === "laporan" ? "Laporan Akhir" : "Logbook";
  const stageLabel = targetRole === "dpl" ? "Menunggu Persetujuan DPL" : "Menunggu Persetujuan Mentor";

  return sendPushToReviewer(db, {
    role: targetRole,
    identifier,
    title: `${itemLabel} Menunggu Review`,
    body: `${nama} (${cleanNim}) — ${itemLabel} berstatus ${stageLabel}. Ketuk untuk meninjau.`,
    url: "/reviewer.html",
    tag: `sidampak-pending-${targetRole}-${cleanNim}`,
  });
}

export async function saveStudentPushSubscription(db, nim, sub, userAgent = "") {
  const cleanNim = String(nim || "").trim();
  const endpoint = typeof sub?.endpoint === "string" ? sub.endpoint.trim() : "";
  const p256dh = typeof sub?.keys?.p256dh === "string" ? sub.keys.p256dh.trim() : "";
  const auth = typeof sub?.keys?.auth === "string" ? sub.keys.auth.trim() : "";
  if (!cleanNim || !endpoint || !p256dh || !auth) {
    throw new Error("Data langganan notifikasi mahasiswa tidak lengkap.");
  }
  const { data: mhs } = await db.from("Mahasiswa").select("NIM").eq("NIM", cleanNim).maybeSingle();
  if (!mhs) throw new Error("Mahasiswa tidak ditemukan.");

  const id = await hashEndpoint(endpoint);
  const { error } = await db
    .from("StudentPushSubscription")
    .upsert({
      ID: id,
      NIM: cleanNim,
      Endpoint: endpoint,
      P256dh: p256dh,
      Auth: auth,
      UserAgent: String(userAgent || "").slice(0, 250),
      DiperbaruiPada: new Date().toISOString(),
    }, { onConflict: "Endpoint" });

  if (error) throw new Error(error.message || "Gagal menyimpan langganan notifikasi.");
  return { subscribed: true };
}

export async function removeStudentPushSubscription(db, nim, endpoint) {
  const cleanNim = String(nim || "").trim();
  const ep = typeof endpoint === "string" ? endpoint.trim() : "";
  if (!cleanNim || !ep) return { unsubscribed: true };
  await db
    .from("StudentPushSubscription")
    .delete()
    .eq("NIM", cleanNim)
    .eq("Endpoint", ep);
  return { unsubscribed: true };
}

export async function sendPushToStudent(db, { nim, title, body, url = "/", tag = "sidampak-student-update" }) {
  if (!ensureVapidConfigured()) return { sent: 0, skipped: "VAPID_NOT_CONFIGURED" };
  const cleanNim = String(nim || "").trim();
  if (!cleanNim) return { sent: 0 };

  const { data: rows, error } = await db
    .from("StudentPushSubscription")
    .select("ID,Endpoint,P256dh,Auth")
    .eq("NIM", cleanNim);

  if (error || !rows || rows.length === 0) return { sent: 0 };

  const payload = JSON.stringify({
    title: title || "SIDAMPAK - Pembaruan Review",
    body: body || "Ada pembaruan status pada Logbook atau Laporan Akhir Anda.",
    url,
    tag,
  });

  let sent = 0;
  const expiredEndpoints = [];

  await Promise.allSettled(
    rows.map(async (row) => {
      try {
        await webpush.sendNotification(
          { endpoint: row.Endpoint, keys: { p256dh: row.P256dh, auth: row.Auth } },
          payload,
          { TTL: 86400 },
        );
        sent += 1;
      } catch (err) {
        const status = err?.statusCode || err?.status;
        if (status === 404 || status === 410) {
          expiredEndpoints.push(row.Endpoint);
        } else {
          console.error("Student WebPush send failed:", status || err?.message || err);
        }
      }
    }),
  );

  if (expiredEndpoints.length > 0) {
    await db.from("StudentPushSubscription").delete().in("Endpoint", expiredEndpoints);
  }

  return { sent, cleaned: expiredEndpoints.length };
}
