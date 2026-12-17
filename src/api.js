// =====================================================================
// api.js — Layer komunikasi ke Google Apps Script Web App (SIDAMPAK)
// + Cache layer (stale-while-revalidate) untuk pengalaman instan.
// =====================================================================

import { supabase } from './supabaseClient';

export const API_BASE_URL = 'https://script.google.com/macros/s/AKfycbwpLDhR3clI_ECVI2IYoV2PQe95p9PeVK7HYQk5Y7U_tV-ly7fSeh121K01byy0M1R3/exec';
export const VAPID_PUBLIC_KEY = 'BBO_RmU7KHyUynhobcVw0mLcMa3Qb-NMRZSt_OBejAHdRA7jniKL9wUVoy7pMlVcfZFAZ2YKqI_Kmx3h1stNUV8';

// ---------------------------------------------------------------------
// Fetch dasar
// ---------------------------------------------------------------------
async function apiGet(action, params = {}) {
  const query = new URLSearchParams({ action, ...params }).toString();
  const res = await fetch(`${API_BASE_URL}?${query}`, { method: 'GET' });
  if (!res.ok) throw new Error(`Server error: ${res.status}`);
  const json = await res.json();
  if (!json.ok) throw new Error(json.message || 'Permintaan gagal.');
  return json.data;
}

async function apiPost(action, payload = {}) {
  const res = await fetch(API_BASE_URL, {
    method: 'POST',
    body: JSON.stringify({ action, ...payload }),
  });
  if (!res.ok) throw new Error(`Server error: ${res.status}`);
  const json = await res.json();
  if (!json.ok) throw new Error(json.message || 'Permintaan gagal.');
  return json.data;
}

export const DAILY_WRITE_WARNING =
  'Batas layanan penyimpanan SIDAMPAK hari ini sudah tercapai. Periksa status data sebelum mencoba lagi setelah layanan tersedia.';

async function writeLogbookOrLaporan(action, payload) {
  try {
    return await apiPost(action, payload);
  } catch (error) {
    const message = String(error.message || '');
    if (/url\s*fetch/i.test(message) && /for one day|in one day|daily|hari yang sama|harian/i.test(message)) {
      throw new Error(DAILY_WRITE_WARNING);
    }
    throw error;
  }
}

async function readMahasiswa(nim, jenis, password = session.getPassword()) {
  if (!password) throw new Error('Sesi mahasiswa belum aktif di tab ini. Silakan login ulang.');

  const { data, error } = await supabase.rpc('sidampak_baca_mahasiswa', {
    p_nim: nim,
    p_password: password,
    p_jenis: jenis,
  });
  if (error?.code === '28000') {
    throw new Error(jenis === 'login' ? 'NIM atau kata sandi salah.' : 'Sesi mahasiswa tidak valid. Silakan login ulang.');
  }
  if (error) throw new Error('Gagal memuat ' + jenis + ' dari Supabase.');
  return data;
}

function parseLogbookArray(value) {
  try {
    const parsed = typeof value === 'string' ? JSON.parse(value) : value;
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function reviewerRequest(action, payload) {
  const { data, error } = await supabase.functions.invoke('sidampak-reviewer', {
    body: { action, ...payload },
  });
  if (error) throw new Error('Gagal menghubungi layanan reviewer.');
  if (!data?.ok) throw new Error(data?.message || 'Permintaan reviewer gagal.');
  return data.data;
}

async function adminRequest(action, payload) {
  let lastResult = await supabase.functions.invoke('sidampak-admin', {
    body: { action, ...payload },
  });
  // Retry 1x jika terjadi gangguan transport/jaringan sesaat (mis. ERR_QUIC_PROTOCOL_ERROR)
  if (lastResult.error) {
    await new Promise((r) => setTimeout(r, 300));
    lastResult = await supabase.functions.invoke('sidampak-admin', {
      body: { action, ...payload },
    });
  }
  const { data, error } = lastResult;
  if (error) throw new Error('Gagal menghubungi layanan admin.');
  if (!data?.ok) throw new Error(data?.message || 'Permintaan admin gagal.');
  return data.data;
}

// ---------------------------------------------------------------------
// WARM-UP GAS — Google Apps Script "dingin" (belum ada instance aktif
// untuk Web App ini) bisa butuh beberapa detik ekstra HANYA untuk start,
// di atas waktu eksekusi aksi sesungguhnya. ping() TIDAK menyentuh
// Spreadsheet sama sekali (lihat handlePing_ di Api.gs) -- tujuannya
// murni supaya instance GAS sudah "panas" SAAT pengguna menekan tombol
// Mulai Sesi/Submit, bukan baru dipanggil tepat saat itu.
//
// Sengaja TIDAK pakai await/throw ke pemanggil -- ini optimisasi
// best-effort. Kalau gagal (offline, dsb), tidak masalah; aksi
// sesungguhnya (login/save) tetap berjalan normal seperti biasa,
// hanya tanpa keuntungan warm-up.
// ---------------------------------------------------------------------
export function pingServer() {
  apiGet('ping').catch(() => {});
}

// ---------------------------------------------------------------------
// CACHE LAYER (localStorage) — "stale-while-revalidate".
//
// Tujuan: tampilan pertama instan (dari cache, kalau ada), TANPA pernah
// menyembunyikan kebenaran dari server. Begitu fetch fresh selesai, cache
// & UI selalu ditimpa dengan data server. Tidak ada keputusan penting
// (submit, approve, dst) yang pernah dibaca dari cache -- cache HANYA
// dipakai untuk render awal yang lebih cepat sebelum data asli datang.
//
// Setiap entry cache punya timestamp supaya bisa di-expire kalau terlalu
// basi (mencegah menampilkan data yang sudah usang berbulan-bulan).
// ---------------------------------------------------------------------
const CACHE_PREFIX = 'sidampak_cache_';

function cacheGet(key, maxAgeMs) {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + key);
    if (!raw) return null;
    const entry = JSON.parse(raw);
    if (!entry || typeof entry.t !== 'number') return null;
    if (maxAgeMs && Date.now() - entry.t > maxAgeMs) return null;
    return entry.v;
  } catch (e) {
    return null;
  }
}

function cacheSet(key, value) {
  try {
    localStorage.setItem(CACHE_PREFIX + key, JSON.stringify({ t: Date.now(), v: value }));
  } catch (e) {
    // localStorage penuh/disabled -- abaikan, cache hanya optimisasi
  }
}

function cacheClear(key) {
  try {
    localStorage.removeItem(CACHE_PREFIX + key);
  } catch (e) {
    // no-op
  }
}

function cacheClearPrefix(prefix) {
  try {
    const toRemove = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(CACHE_PREFIX + prefix)) toRemove.push(k);
    }
    toRemove.forEach(k => localStorage.removeItem(k));
  } catch (e) {
    // no-op
  }
}

/**
 * swr(key, fetcher, { onCacheHit, maxAgeMs }) -> Promise<data terbaru>
 *
 * Pola: kalau ada cache valid, panggil onCacheHit(cachedData) SEGERA
 * (synchronous-ish, lewat microtask) supaya UI bisa render instan, lalu
 * tetap lanjut fetch ke server di background. Promise yang dikembalikan
 * SELALU resolve dengan data fresh dari server (bukan cache), supaya
 * pemanggil yang butuh data pasti-terbaru (mis. sebelum submit) tetap aman.
 */
async function swr(key, fetcher, { onCacheHit, maxAgeMs = 5 * 60 * 1000, skipIfFresh = false } = {}) {
  const cached = cacheGet(key, maxAgeMs);
  if (cached !== null) {
    if (onCacheHit) {
      // Beri render instan ke UI sebelum menunggu network.
      onCacheHit(cached);
    }
    if (skipIfFresh) return cached;
  }
  const fresh = await fetcher();
  cacheSet(key, fresh);
  return fresh;
}

// ---------------------------------------------------------------------
// API publik
// ---------------------------------------------------------------------
export const api = {
  login: (nim, password) => readMahasiswa(nim, 'login', password),
  register: (payload) => apiPost('register', payload),
  clearStudentCache: (nim) => {
    if (!nim) return;
    cacheClear(`profile_${nim}`);
    cacheClear(`profil123_${nim}`);
    cacheClear(`logbooks_${nim}`);
    cacheClear(`laporan_${nim}`);
  },
  // Lupa Sandi -- link reset dikirim ke WA yang sudah terdaftar (lihat
  // handleRequestPasswordReset_/handleResetPassword_ di Api.gs, dan
  // password_reset.sql untuk rate-limit + token sekali pakainya).
  requestPasswordReset: (nim) => apiPost('requestPasswordReset', { nim }),
  resetPassword: (token, newPassword) => apiPost('resetPassword', { token, newPassword }),

  // --- PROFIL ---
  // getProfile menerima opsi onCacheHit supaya pemanggil bisa render
  // dashboard dari cache dulu, lalu otomatis diperbarui saat data fresh tiba.
  getProfile: (nim, opts = {}) =>
    swr(`profile_${nim}`, () => readMahasiswa(nim, 'profil'), {
      onCacheHit: opts.onCacheHit,
      maxAgeMs: 2 * 60 * 1000, // 2 menit
      skipIfFresh: true,
    }),
  saveProfile: async (payload) => {
    // Server (handleSaveProfile_) sekarang langsung mengembalikan profil
    // LENGKAP terbaru (bentuk sama dengan getProfile) di response save
    // ini -- TIDAK perlu lagi memanggil getProfile setelahnya. Itu
    // menghapus satu round-trip penuh ke GAS, yang sebelumnya jadi
    // alasan utama "simpan profil" terasa lama (2x latency GAS berurutan).
    const freshProfile = await apiPost('saveProfile', payload);
    // Isi cache langsung dengan hasil fresh ini supaya pemuatan
    // berikutnya (refresh halaman, dsb) tetap instan & akurat tanpa
    // perlu menunggu getProfile terpisah lagi.
    cacheSet(`profile_${payload.nim}`, freshProfile);
    return freshProfile;
  },

  // --- PROFIL Bagian 4: Dokumen Pendukung ---
  // SEKARANG diunggah SATU PER SATU begitu mahasiswa memilih file (lihat
  // handleDocUpload di ProfileSetupView, App.jsx), BUKAN lagi digabung
  // sebagai payload base64 di dalam api.saveProfile. Backend (action
  // 'uploadDokumen' -> handleUploadDokumen_ di Api.gs) langsung meng-
  // upload ke Drive DAN mempersist link-nya ke database dalam satu
  // request kecil -- kalau gagal, HANYA dokumen ini yang gagal, tidak
  // menyeret dokumen lain atau field profil lain yang sudah tersimpan.
  //
  // payload: { nim, docType, fileName, mimeType, fileData(base64) }
  // return : { docType, url }
  uploadDokumen: async (payload) => {
    const result = await apiPost('uploadDokumen', payload);
    cacheClear(`profile_${payload.nim}`);
    return result;
  },

  // --- PROFIL Bagian 1-3 -- LANGSUNG ke Supabase lewat RPC (lihat
  // supabase_profil_rpc.sql) -- TIDAK lewat Apps Script sama sekali.
  // Bagian 4 (berkas PDF) SEKARANG pakai api.uploadDokumen di atas
  // (satu file per panggilan, bukan lagi lewat api.saveProfile).
  //
  // Semua fungsi ini butuh `password` mentah mahasiswa (disimpan
  // sementara di sessionStorage lewat session.savePassword saat login
  // -- lihat objek `session` di bawah) supaya RPC bisa memverifikasi
  // NIM+Password SEBELUM membaca/menulis apa pun. Kalau password tidak
  // tersedia (mis. sesi lama sebelum tab ditutup), fungsi ini melempar
  // error -- pemanggil (ProfileSetupView) wajib menampilkan pesan minta
  // login ulang, BUKAN diam-diam gagal.
  getProfilBagian123: async (nim, password) => {
    if (!password) throw new Error('Sesi sudah tidak aktif, silakan login ulang untuk memuat Bagian 1-3.');
    return swr(`profil123_${nim}`, async () => {
      const { data, error } = await supabase.rpc('get_profil_bagian123', { p_nim: nim, p_password: password });
      if (error) throw new Error(error.message || 'Gagal memuat profil dari Supabase.');
      return data; // null kalau NIM belum py baris Mahasiswa (harusnya tidak terjadi, NIM dibuat saat register)
    }, {
      maxAgeMs: 2 * 60 * 1000,
      skipIfFresh: true,
    });
  },

  saveProfilStep1: async (nim, password, data) => {
    if (!password) throw new Error('Sesi sudah tidak aktif, silakan login ulang sebelum menyimpan.');
    const { error } = await supabase.rpc('save_profil_step1', {
      p_nim: nim,
      p_password: password,
      p_nama: data.nama,
      p_wa: data.wa,
      p_email: data.email,
      p_prodi: data.prodi,
      p_fakultas: data.fakultas,
      p_jenis_program: data.jenisProgram,
      p_nama_program: data.namaProgram,
      p_mitra: data.mitra,
      p_lokasi: data.lokasi,
      p_tgl_awal: data.tglAwal,
      p_tgl_akhir: data.tglAkhir,
    });
    if (error) throw new Error(error.message || 'Gagal menyimpan Bagian 1.');
    cacheClear(`profil123_${nim}`);
    cacheClear(`profile_${nim}`);
    return true;
  },

  saveProfilStep2: async (nim, password, mataKuliah) => {
    if (!password) throw new Error('Sesi sudah tidak aktif, silakan login ulang sebelum menyimpan.');
    // Buang field lokal 'id' (dibuat generateId() di UI) -- backend
    // yang menerbitkan ID sendiri (gen_random_uuid()) saat insert.
    const cleaned = (mataKuliah || []).map(({ kode, nama, sks }) => ({ kode, nama, sks }));
    const { error } = await supabase.rpc('save_profil_step2', {
      p_nim: nim,
      p_password: password,
      p_matkul: cleaned,
    });
    if (error) throw new Error(error.message || 'Gagal menyimpan Bagian 2.');
    cacheClear(`profil123_${nim}`);
    cacheClear(`profile_${nim}`);
    return true;
  },

  saveProfilStep3: async (nim, password, data) => {
    if (!password) throw new Error('Sesi sudah tidak aktif, silakan login ulang sebelum menyimpan.');
    const { error } = await supabase.rpc('save_profil_step3', {
      p_nim: nim,
      p_password: password,
      p_mentor_nama: data.mentorNama,
      p_mentor_jabatan: data.mentorJabatan,
      p_mentor_wa: data.mentorWa,
      p_mentor_email: data.mentorEmail,
      p_dpl_nuptk: data.dplNuptk,
      p_dpl_wa: data.dplWa,
      p_dpl_email: data.dplEmail,
    });
    if (error) throw new Error(error.message || 'Gagal menyimpan Bagian 3.');
    cacheClear(`profil123_${nim}`);
    cacheClear(`profile_${nim}`);
    let forwarded = { updatedLogbooks: 0, updatedLaporan: 0 };
    if (!String(data.mentorNama || '').trim() && !String(data.mentorEmail || '').trim()) {
      const res = await reviewerRequest('forwardPendingMentorToDpl', { nim }).catch(() => null);
      if (res) {
        forwarded = res;
        if ((res.updatedLogbooks || 0) + (res.updatedLaporan || 0) > 0) {
          cacheClear(`logbooks_${nim}`);
          cacheClear(`laporan_${nim}`);
        }
      }
    }
    return {
      ok: true,
      forwardedLogbooks: forwarded.updatedLogbooks || 0,
      forwardedLaporan: forwarded.updatedLaporan || 0,
    };
  },

  // --- LOGBOOK ---
  getLogbooks: (nim, opts = {}) =>
    swr(`logbooks_${nim}`, async () => {
      const rows = await readMahasiswa(nim, 'logbook');
      return rows.map((row) => ({
        ...row,
        kegiatan: row.kegiatan ? String(row.kegiatan).split('|') : [],
        pemetaanMk: parseLogbookArray(row.pemetaanMk),
        foto: parseLogbookArray(row.foto),
      }));
    }, {
      onCacheHit: opts.onCacheHit,
      maxAgeMs: 2 * 60 * 1000, // 2 menit
      skipIfFresh: true,
    }),
  saveLogbook: async (payload) => {
    // Kompresi foto baru (data:image) sebelum dikirim ke GAS/Drive agar
    // upload di jaringan seluler jauh lebih cepat dan tidak timeout.
    const compressedFoto = Array.isArray(payload?.foto) && payload.foto.length > 0
      ? await compressFotoArray(payload.foto, UPLOAD_IMAGE_MAX_DIMENSION, UPLOAD_IMAGE_QUALITY)
      : payload?.foto;
    const freshLogbooks = await writeLogbookOrLaporan('saveLogbook', { ...payload, foto: compressedFoto });
    cacheSet(`logbooks_${payload.nim}`, freshLogbooks);
    if (payload?.status && payload.status !== 'Draf') {
      reviewerRequest('notifyReviewerPush', { nim: payload.nim, type: 'logbook', status: payload.status }).catch(() => {});
    }
    return freshLogbooks;
  },
  deleteLogbook: async (payload) => {
    // Sama seperti saveLogbook -- server mengembalikan list terbaru
    // setelah penghapusan, langsung dipakai tanpa fetch ulang.
    const freshLogbooks = await writeLogbookOrLaporan('deleteLogbook', payload);
    cacheSet(`logbooks_${payload.nim}`, freshLogbooks);
    return freshLogbooks;
  },

  // --- LAPORAN ---
  getLaporan: (nim, opts = {}) =>
    swr(`laporan_${nim}`, () => readMahasiswa(nim, 'laporan'), {
      onCacheHit: opts.onCacheHit,
      maxAgeMs: 2 * 60 * 1000, // 2 menit
      skipIfFresh: true,
    }),
  saveLaporan: async (payload) => {
    // Server (handleSaveLaporan_) sekarang langsung mengembalikan object
    // laporan LENGKAP terbaru (bentuk sama dengan getLaporan, termasuk
    // fileLink final dari Drive) -- tidak perlu getLaporan lagi sesudahnya.
    const freshLaporan = await writeLogbookOrLaporan('saveLaporan', payload);
    cacheSet(`laporan_${payload.nim}`, freshLaporan);
    if (payload?.status && payload.status !== 'Belum Disubmit' && payload.status !== 'Draf') {
      reviewerRequest('notifyReviewerPush', { nim: payload.nim, type: 'laporan', status: payload.status }).catch(() => {});
    }
    return freshLaporan;
  },
  deleteLaporan: async (payload) => {
    const result = await writeLogbookOrLaporan('deleteLaporan', payload);
    cacheClear(`laporan_${payload.nim}`);
    return result;
  },

  // --- TIMELINE KEGIATAN (Mahasiswa / Mentor / DPL: baca langsung ke Supabase, cache 15 menit) ---
  getTimeline: (opts = {}) => {
    const role = ['mahasiswa', 'mentor', 'dpl'].includes(opts.role) ? opts.role : 'mahasiswa';
    const filterCol = role === 'mentor' ? 'TampilDiMentor' : role === 'dpl' ? 'TampilDiDPL' : 'Aktif';
    return swr(`timelineKegiatan_${role}`, async () => {
      const { data, error } = await supabase
        .from('TimelineKegiatan')
        .select('ID,Judul,Deskripsi,TanggalMulai,TanggalSelesai,Kategori,Aktif,TampilDiMentor,TampilDiDPL')
        .eq(filterCol, true)
        .order('TanggalMulai', { ascending: true, nullsFirst: false })
        .order('TanggalSelesai', { ascending: true, nullsFirst: false });
      if (error) return [];
      return (data || []).map((r) => ({
        id: r.ID,
        judul: r.Judul || '',
        deskripsi: r.Deskripsi || '',
        tanggalMulai: r.TanggalMulai || '',
        tanggalSelesai: r.TanggalSelesai || '',
        kategori: r.Kategori || 'agenda',
      }));
    }, {
      onCacheHit: opts.onCacheHit,
      maxAgeMs: 15 * 60 * 1000,
      skipIfFresh: true,
    });
  },

  // --- PUSAT BANTUAN & PANDUAN (Mahasiswa & Reviewer: baca langsung ke Supabase, cache 15 menit) ---
  getPanduan: (opts = {}) =>
    swr('panduanBantuan', async () => {
      const { data, error } = await supabase
        .from('PanduanBantuan')
        .select('Konten')
        .eq('ID', 'pusat_bantuan_default')
        .maybeSingle();
      if (error || !data?.Konten) return null;
      return data.Konten;
    }, {
      onCacheHit: opts.onCacheHit,
      maxAgeMs: 15 * 60 * 1000,
      skipIfFresh: true,
    }),

  // --- MASTER DATA --- (Fakultas/Prodi/JenisProgram jarang berubah -> cache lama aman)
  //
  // SEKARANG query LANGSUNG ke Supabase (anon key + RLS baca-publik --
  // lihat enable_public_read_rls.sql), TIDAK lagi lewat GAS sama sekali
  // untuk fungsi ini -- lebih cepat (skip 1 lapis HTTP + cold start GAS)
  // dan tidak ikut menghabiskan kuota urlfetch harian GAS. handleGetMasterData_
  // di Api.gs TETAP ada di backend (tidak dihapus, sekadar tidak lagi
  // dipanggil dari sini) -- aman dibiarkan sebagai fallback/dipakai
  // konsumen lain kalau ada.
  //
  // jenisProgram TIDAK datang dari tabel manapun (dulu pun hardcode di
  // Api.gs) -- disalin persis di sini, konsisten dengan PROGRAM_LIST_FALLBACK
  // di App.jsx.
  getMasterData: (opts = {}) =>
    swr('masterData', async () => {
      const [fakultasRes, prodiRes, taRes] = await Promise.all([
        supabase.from('Fakultas').select('NamaFakultas').order('NamaFakultas'),
        supabase.from('Prodi').select('NamaProdi, NamaFakultas').order('NamaProdi'),
        supabase.from('TahunAjaran').select('*').eq('StatusAktif', 'Aktif').limit(1),
      ]);
      if (fakultasRes.error) throw new Error(fakultasRes.error.message);
      if (prodiRes.error) throw new Error(prodiRes.error.message);
      if (taRes.error) throw new Error(taRes.error.message);

      return {
        fakultas: (fakultasRes.data || []).map((r) => r.NamaFakultas),
        prodi: (prodiRes.data || []).map((r) => ({ nama: r.NamaProdi, fakultas: r.NamaFakultas })),
        jenisProgram: [
          'Kampus Mengajar Berdampak', 'Magang Berdampak', 'Studi Independen Berdampak',
          'Pertukaran Mahasiswa Berdampak', 'Bina Desa Berdampak', 'Kewirausahaan Berdampak', 'Penelitian Berdampak',
          'Proyek Kemanusiaan Berdampak',
        ],
        tahunAjaranAktif: (taRes.data && taRes.data.length > 0) ? taRes.data[0] : null,
      };
    }, {
      onCacheHit: opts.onCacheHit,
      maxAgeMs: 24 * 60 * 60 * 1000, // 24 jam
      skipIfFresh: true,
    }),

  // Saran (datalist) Nama Program & Nama Mitra di ProfileSetupView,
  // diambil dari nilai yang sudah pernah diisi mahasiswa lain (tabel
  // Program). Sama seperti getMasterData, ini cache lama (24 jam) aman
  // dipakai -- daftar program/mitra tidak berubah drastis tiap hari, dan
  // ini cuma SARAN (datalist), bukan validasi, jadi tidak kritis fresh.
  getProgramSuggestions: (opts = {}) =>
    swr('programSuggestions', () => apiGet('getProgramSuggestions'), {
      onCacheHit: opts.onCacheHit,
      maxAgeMs: 24 * 60 * 60 * 1000, // 24 jam
      skipIfFresh: true,
    }),

  // Daftar referensi Dosen (tabel Supabase "datadosen") untuk
  // SearchableSelect "Nama Lengkap & Gelar" di form DPL, ProfileSetupView
  // step 3. Query LANGSUNG ke Supabase (anon key + RLS baca-publik) --
  // TIDAK lagi lewat GAS. Cache lama (24 jam) aman -- daftar dosen
  // universitas tidak berubah drastis harian.
  //
  // Ikut mengambil wa & email -- dipakai ProfileSetupView untuk
  // OTOMATIS mengisi No. WhatsApp & Email DPL begitu mahasiswa memilih
  // nama dosennya (field tetap bisa diubah manual sesudahnya, ini cuma
  // isian awal, bukan dikunci/disabled).
  //
  // PENTING: nama kolom di tabel ini snake_case huruf kecil (nuptk,
  // nama_dosen, wa, email) -- BEDA dari konvensi PascalCase yang dipakai
  // tabel lain di project ini (NUPTK, Nama). Sesuaikan di sini kalau
  // skema tabel berubah lagi nanti.
  // Pencarian & paginasi server-side untuk tabel Supabase "datadosen"
  // agar tidak menarik ribuan baris sekaligus ke browser.
  searchDosen: async (query = '', { limit = 20, offset = 0 } = {}) => {
    const clean = String(query || '').trim().replace(/[,()%*]/g, ' ');
    let req = supabase
      .from('datadosen')
      .select('id, nama_dosen, nuptk, wa, email')
      .order('nama_dosen');
    if (clean) {
      req = req.or(`nama_dosen.ilike.%${clean}%,nuptk.ilike.%${clean}%`);
    }
    const { data, error } = await req.range(offset, offset + limit - 1);
    if (error) throw new Error(error.message);
    return (data || []).map((r) => ({ id: r.id, nama: r.nama_dosen, nuptk: r.nuptk, wa: r.wa, email: r.email }));
  },
  getDosenList: (opts = {}) =>
    swr('dosenList', async () => {
      // PENTING: Supabase/PostgREST membatasi SELECT ke maksimal 1000 baris
      // per request secara default. Kalau datadosen sudah >1000 baris dan
      // kita cuma .select().order() tanpa .range(), baris di luar 1000
      // pertama (urut nama_dosen) akan DIAM-DIAM hilang dari hasil --
      // muncul sebagai "data tidak ditemukan" di form mahasiswa walau
      // datanya ada di DB. Di bawah ini kita loop pakai .range() sampai
      // semua baris terambil.
      const PAGE_SIZE = 1000;
      let allRows = [];
      let from = 0;
      while (true) {
        const { data, error } = await supabase
          .from('datadosen')
          .select('id, nama_dosen, nuptk, wa, email')
          .order('nama_dosen')
          .range(from, from + PAGE_SIZE - 1);
        if (error) throw new Error(error.message);
        allRows = allRows.concat(data || []);
        if (!data || data.length < PAGE_SIZE) break; // halaman terakhir
        from += PAGE_SIZE;
      }
      return allRows.map((r) => ({ id: r.id, nama: r.nama_dosen, nuptk: r.nuptk, wa: r.wa, email: r.email }));
    }, {
      onCacheHit: opts.onCacheHit,
      maxAgeMs: 24 * 60 * 60 * 1000, // 24 jam
      skipIfFresh: true,
    }),
  // --- Kelola data dosen referensi (KHUSUS Admin Fakultas) --- Baca
  // (getDosenList di atas) langsung ke Supabase; tulis (tambah/edit)
  // WAJIB lewat GAS supaya ada validasi & otorisasi role. Setiap aksi
  // tulis membersihkan cache 'dosenList' supaya daftar (dipakai BERSAMA
  // oleh form profil mahasiswa) langsung ter-refresh. TIDAK ada fungsi
  // hapus -- disengaja, tidak dibutuhkan.
  adminFakultasAddDosen: async (token, { nama, nuptk, wa, email }) => {
    const result = await adminRequest('adminFakultasAddDosen', { token, nama, nuptk, wa, email });
    cacheClearPrefix('dosenList');
    return result;
  },
  adminFakultasUpdateDosenReferensi: async (token, { id, nama, nuptk, wa, email }) => {
    const result = await adminRequest('adminFakultasUpdateDosenReferensi', { token, id, nama, nuptk, wa, email });
    cacheClearPrefix('dosenList');
    return result;
  },

  // --- REVIEWER ---
  getReviewerQueue: (token, opts = {}) =>
    swr(`reviewerQueue_${token}`, () => reviewerRequest('getReviewerQueue', { token }), {
      onCacheHit: opts.onCacheHit,
      maxAgeMs: 2 * 60 * 1000,
      skipIfFresh: true,
    }),
  getMahasiswaDetailForReviewer: (nim, token, opts = {}) =>
    swr(`reviewerDetail_${token}_${nim}`, () => reviewerRequest('getMahasiswaDetailForReviewer', { nim, token }), {
      onCacheHit: opts.onCacheHit,
      maxAgeMs: 2 * 60 * 1000,
      skipIfFresh: true,
    }),
  clearReviewerCache: (token) => {
    if (!token) return;
    cacheClearPrefix(`reviewerQueue_${token}`);
    cacheClearPrefix(`reviewerDetail_${token}`);
  },
  reviewApprove: async (type, id, token, pemetaanMk = null) => {
    const payload = { type, id, token };
    if (Array.isArray(pemetaanMk)) payload.pemetaanMk = pemetaanMk;
    const result = await reviewerRequest('reviewApprove', payload);
    cacheClearPrefix(`reviewerQueue_${token}`);
    cacheClearPrefix(`reviewerDetail_${token}`);
    return result;
  },
  reviewUpdateLogbookMk: async (id, token, pemetaanMk) => {
    const result = await reviewerRequest('updateLogbookMkDpl', { id, token, pemetaanMk });
    cacheClearPrefix(`reviewerQueue_${token}`);
    cacheClearPrefix(`reviewerDetail_${token}`);
    return result;
  },
  reviewBulkApprove: async (logbookIds, laporanIds, token) => {
    const result = await reviewerRequest('reviewBulkApprove', { logbookIds, laporanIds, token });
    cacheClearPrefix(`reviewerQueue_${token}`);
    cacheClearPrefix(`reviewerDetail_${token}`);
    return result;
  },
  reviewRevisi: async (type, id, catatan, token) => {
    const result = await reviewerRequest('reviewRevisi', { type, id, catatan, token });
    cacheClearPrefix(`reviewerQueue_${token}`);
    cacheClearPrefix(`reviewerDetail_${token}`);
    return result;
  },
  reviewerSubscribePush: (token, subscription) =>
    reviewerRequest('subscribePush', { token, subscription }),
  reviewerUnsubscribePush: (token, endpoint) =>
    reviewerRequest('unsubscribePush', { token, endpoint }),
  reviewerTestPush: (token) =>
    reviewerRequest('testPush', { token }),
  studentSubscribePush: (nim, subscription) =>
    reviewerRequest('subscribeStudentPush', { nim, subscription }),
  studentUnsubscribePush: (nim, endpoint) =>
    reviewerRequest('unsubscribeStudentPush', { nim, endpoint }),
  studentTestPush: (nim) =>
    reviewerRequest('testStudentPush', { nim }),

  // Reminder WhatsApp ke Mentor & DPL (lihat handleSendReminder_ di
  // Api.gs) -- server yang benar-benar mengirim lewat gateway WA &
  // mencatat cooldown, BUKAN simulasi seperti versi sebelumnya.
  sendReminder: (nim, targetRole = 'auto') => apiPost('sendReminder', { nim, targetRole }),

  // ---------------------------------------------------------------------
  // --- ADMIN FAKULTAS / KOPRODI ---
  // Token magic-link (tanpa login), lihat AdminFakultas.gs.
  // ---------------------------------------------------------------------
  getAdminFakultasData: (token, tahunAjaranId, opts = {}) =>
    swr(`adminFakultas_${token}_${tahunAjaranId || 'all'}`, () =>
      adminRequest('getAdminFakultasData', { token, tahunAjaranId: tahunAjaranId || '' }), {
      onCacheHit: opts.onCacheHit,
      maxAgeMs: 10 * 60 * 1000,
      skipIfFresh: true,
    }),

  // Dipakai BERSAMA oleh AdminFakultasView.jsx (Koprodi/Admin Fakultas)
  // dan AdminUniversitasView.jsx (Admin Universitas) -- backend-nya
  // (sidampak-admin Edge Function) menerima ketiga jenis token.
  getMahasiswaDetailForAdmin: (nim, token) =>
    adminRequest('getMahasiswaDetailForAdmin', { nim, token }),

  // Koprodi ATAU Admin Fakultas mengedit Nama & WA akun MEREKA SENDIRI.
  // Membersihkan cache adminFakultas_ supaya header "Halo, {nama}"
  // langsung ter-refresh saat data di-load ulang.
  adminSelfUpdateProfile: async (token, { nama, wa }) => {
    const result = await adminRequest('adminSelfUpdateProfile', { token, nama, wa });
    cacheClearPrefix(`adminFakultas_${token}`);
    return result;
  },

  // --- Manajemen Koprodi oleh Admin Fakultas (BUKAN Admin Universitas)
  // -- backend menolak kalau token bukan role admin_fakultas. ---
  adminFakultasGetKoprodiList: (token, opts = {}) =>
    swr(`adminFakultasKoprodiList_${token}`, () => adminRequest('adminFakultasGetKoprodiList', { token }), {
      onCacheHit: opts.onCacheHit,
      maxAgeMs: 5 * 60 * 1000,
      skipIfFresh: true,
    }),
  adminFakultasUpdateKoprodi: async (token, { id, nama, wa }) => {
    const result = await adminRequest('adminFakultasUpdateKoprodi', { token, id, nama, wa });
    cacheClearPrefix('adminFakultasKoprodiList_');
    return result;
  },

  // ---------------------------------------------------------------------
  // --- ADMIN UNIVERSITAS ---
  // Login sungguhan (email + password lewat Supabase Auth) + whitelist
  // tabel "AdminUniversitas", lihat SuperAdmin.gs. Semua fungsi di bawah
  // ini butuh token hasil adminUniversitasLogin, BUKAN token URL seperti
  // Koprodi/Admin Fakultas.
  //
  // CACHE: dipakai untuk data yang JARANG berubah atau yang boleh sedikit
  // basi sebentar (stale-while-revalidate -- tab yang sudah pernah dibuka
  // tampil INSTAN dari cache, lalu diam-diam diperbarui di belakang).
  // Setiap aksi TULIS (generate/cabut akses, edit mahasiswa/mentor/dosen,
  // ubah status massal, CRUD master data) membersihkan cache yang
  // relevan supaya tidak pernah menampilkan data basi setelah Anda
  // sendiri yang mengubahnya.
  // ---------------------------------------------------------------------
  adminUniversitasLogin: (email, password) =>
    adminRequest('adminUniversitasLogin', { email, password }),

  // Agregasi Tab Ringkasan langsung dari PostgreSQL RPC (hemat Egress, tidak
  // menarik ribuan baris mahasiswa mentah).
  getSuperAdminRingkasan: (token, opts = {}) =>
    swr(`superAdminRingkasan_${token}`, () => adminRequest('getSuperAdminRingkasan', { token }), {
      onCacheHit: opts.onCacheHit,
      maxAgeMs: 5 * 60 * 1000,
      skipIfFresh: true,
    }),

  // Data mahasiswa (list utama) -- sering berubah (status logbook/
  // laporan), jadi cache PENDEK (5 menit) dengan stale-while-revalidate:
  // buka tab yang sama lagi -> tampil instan dari cache, sambil diam-diam
  // ambil versi terbaru di belakang layar.
  //
  // PAGINASI SERVER-SIDE OPSIONAL -- lihat handleGetSuperAdminData_ di
  // SuperAdmin.gs. Kirim `page` untuk mode paginasi (dipakai tab Data
  // Mahasiswa, response jadi { mahasiswa, page, pageSize, totalMahasiswa,
  // totalPages, ... }); JANGAN kirim `page` sama sekali untuk mode lama
  // tanpa paginasi (dipakai tab Ringkasan lewat loadRingkasan -- BUTUH
  // semua mahasiswa sekaligus untuk hitung total/rekap, jangan diubah
  // jadi mode paginasi). `search` (opsional, mode paginasi saja) mencari
  // nama/NIM DI SERVER supaya tetap menjangkau seluruh universitas
  // walau datanya dipaginasi per halaman.
  getSuperAdminData: (token, { tahunAjaranId, fakultas, prodi, search, statusFilter, onlyAtRisk, onlyMitraKosong, page, pageSize } = {}, opts = {}) =>
    swr(`superAdminData_${token}_${tahunAjaranId || 'all'}_${fakultas || 'all'}_${prodi || 'all'}_${search || 'none'}_${statusFilter || 'all'}_${onlyAtRisk ? 1 : 0}_${onlyMitraKosong ? 1 : 0}_p${page || 0}_${pageSize || 0}`, () =>
      adminRequest('getSuperAdminData', {
        token,
        tahunAjaranId: tahunAjaranId || '',
        fakultas: fakultas || '',
        prodi: prodi || '',
        search: search || '',
        statusFilter: statusFilter || '',
        onlyAtRisk: !!onlyAtRisk,
        onlyMitraKosong: !!onlyMitraKosong,
        page: page || '',
        pageSize: pageSize || '',
      }), {
      onCacheHit: opts.onCacheHit,
      maxAgeMs: 5 * 60 * 1000,
      skipIfFresh: true,
    }),

  // Versi RINGAN dari getSuperAdminData -- HANYA daftar Tahun Ajaran &
  // Fakultas, TANPA menarik data mahasiswa sama sekali. WAJIB dipakai
  // di tempat yang cuma butuh isi dropdown filter (Master Data, Logbook
  // & Laporan) -- jangan pernah panggil getSuperAdminData({}) hanya
  // untuk ini. Cache PANJANG (24 jam, sama seperti getMasterData) --
  // Fakultas/Tahun Ajaran jarang sekali berubah.
  getSuperAdminMeta: (token, opts = {}) =>
    swr(`superAdminMeta_${token}`, () => adminRequest('getSuperAdminMeta', { token }), {
      onCacheHit: opts.onCacheHit,
      maxAgeMs: 24 * 60 * 60 * 1000,
      skipIfFresh: true,
    }),

  // --- Master Data: Fakultas ---
  // Semua CRUD master data membersihkan cache meta & data sekaligus --
  // dropdown Fakultas/Prodi dan daftar mahasiswa (yang menampilkan nama
  // fakultas/prodi) sama-sama harus segar setelah master data diubah.
  superAdminAddFakultas: async (token, namaFakultas) => {
    const result = await adminRequest('superAdminAddFakultas', { token, namaFakultas });
    cacheClearPrefix('superAdminMeta_');
    cacheClearPrefix('superAdminData_');
    return result;
  },
  superAdminUpdateFakultas: async (token, id, namaFakultas) => {
    const result = await adminRequest('superAdminUpdateFakultas', { token, id, namaFakultas });
    cacheClearPrefix('superAdminMeta_');
    cacheClearPrefix('superAdminData_');
    return result;
  },
  superAdminDeleteFakultas: async (token, id) => {
    const result = await adminRequest('superAdminDeleteFakultas', { token, id });
    cacheClearPrefix('superAdminMeta_');
    cacheClearPrefix('superAdminData_');
    return result;
  },

  // --- Master Data: Prodi ---
  superAdminAddProdi: async (token, namaProdi, namaFakultas) => {
    const result = await adminRequest('superAdminAddProdi', { token, namaProdi, namaFakultas });
    cacheClearPrefix('superAdminMeta_');
    cacheClearPrefix('superAdminData_');
    return result;
  },
  superAdminUpdateProdi: async (token, id, namaProdi, namaFakultas) => {
    const result = await adminRequest('superAdminUpdateProdi', { token, id, namaProdi, namaFakultas });
    cacheClearPrefix('superAdminMeta_');
    cacheClearPrefix('superAdminData_');
    return result;
  },
  superAdminDeleteProdi: async (token, id) => {
    const result = await adminRequest('superAdminDeleteProdi', { token, id });
    cacheClearPrefix('superAdminMeta_');
    cacheClearPrefix('superAdminData_');
    return result;
  },

  // --- Master Data: Tahun Ajaran ---
  superAdminAddTahunAjaran: async (token, namaTahunAjaran) => {
    const result = await adminRequest('superAdminAddTahunAjaran', { token, namaTahunAjaran });
    cacheClearPrefix('superAdminMeta_');
    cacheClearPrefix('superAdminData_');
    return result;
  },
  superAdminSetTahunAjaranAktif: async (token, id) => {
    const result = await adminRequest('superAdminSetTahunAjaranAktif', { token, id });
    cacheClearPrefix('superAdminMeta_');
    cacheClearPrefix('superAdminData_');
    return result;
  },
  superAdminDeleteTahunAjaran: async (token, id) => {
    const result = await adminRequest('superAdminDeleteTahunAjaran', { token, id });
    cacheClearPrefix('superAdminMeta_');
    cacheClearPrefix('superAdminData_');
    return result;
  },

  // --- Master Data: Timeline Kegiatan & Pengumuman ---
  superAdminGetTimelineList: (token, opts = {}) =>
    swr(`superAdminTimeline_${token}`, () => adminRequest('superAdminGetTimelineList', { token }), {
      onCacheHit: opts.onCacheHit,
      maxAgeMs: 5 * 60 * 1000,
      skipIfFresh: true,
    }),
  superAdminSaveTimeline: async (token, payload) => {
    const result = await adminRequest('superAdminSaveTimeline', { token, ...payload });
    cacheClearPrefix('superAdminTimeline_');
    cacheClearPrefix('timelineKegiatan');
    return result;
  },
  superAdminDeleteTimeline: async (token, id) => {
    const result = await adminRequest('superAdminDeleteTimeline', { token, id });
    cacheClearPrefix('superAdminTimeline_');
    cacheClearPrefix('timelineKegiatan');
    return result;
  },
  superAdminGetPanduan: (token) =>
    adminRequest('superAdminGetPanduan', { token }),
  superAdminSavePanduan: async (token, konten) => {
    const result = await adminRequest('superAdminSavePanduan', { token, konten });
    cacheClear('panduanBantuan');
    return result;
  },

  // --- Manajemen Akses Koprodi / Admin Fakultas ---
  // Daftar akses cuma berubah saat generate/cabut/isi WA -- cache
  // sedang (10 menit), dibersihkan otomatis oleh ketiga aksi tsb.
  superAdminGetAdminAkses: (token, opts = {}) =>
    swr(`superAdminAkses_${token}`, () => adminRequest('superAdminGetAdminAkses', { token }), {
      onCacheHit: opts.onCacheHit,
      maxAgeMs: 10 * 60 * 1000,
      skipIfFresh: true,
    }),
  superAdminGenerateAdminAkses: async (token, { nama, role, scope, wa }) => {
    const result = await adminRequest('superAdminGenerateAdminAkses', { token, nama, role, scope, wa });
    cacheClearPrefix('superAdminAkses_');
    return result;
  },
  superAdminRevokeAdminAkses: async (token, id) => {
    const result = await adminRequest('superAdminRevokeAdminAkses', { token, id });
    cacheClearPrefix('superAdminAkses_');
    return result;
  },
  // Membangun ulang link akses yang SUDAH ADA (token tidak pernah
  // disimpan, jadi ini menandatangani ulang payload yang sama persis --
  // hasilnya identik, bukan token baru). TIDAK di-cache -- setiap tombol
  // "Kirim WA" harus dapat status terbaru (kalau akses baru saja
  // dicabut, harus langsung tahu, bukan dari cache yang mengira masih aktif).
  superAdminGetAdminAksesLink: (token, id) =>
    adminRequest('superAdminGetAdminAksesLink', { token, id }),
  // Mengisi/mengganti nomor WA satu baris AdminAkses (dipakai saat
  // "Kirim WA" diklik tapi nomornya belum pernah diisi).
  superAdminUpdateAdminAksesWa: async (token, id, wa) => {
    const result = await adminRequest('superAdminUpdateAdminAksesWa', { token, id, wa });
    cacheClearPrefix('superAdminAkses_');
    return result;
  },

  // --- Manajemen Data: Mahasiswa / Mentor / Dosen (EDIT saja, TIDAK
  // ada fungsi hapus -- lihat catatan di SuperAdmin.gs) ---
  // Membersihkan cache getSuperAdminData -- listing mahasiswa menampilkan
  // nama/WA/prodi/fakultas/nama mentor/nama DPL yang baru saja diedit.
  superAdminUpdateMahasiswa: async (token, { nim, nama, wa, email, prodi, fakultas }) => {
    const result = await adminRequest('superAdminUpdateMahasiswa', { token, nim, nama, wa, email, prodi, fakultas });
    cacheClearPrefix('superAdminData_');
    cacheClearPrefix('superAdminRingkasan_');
    return result;
  },
  // Reset password (VERSI ACAK) TIDAK perlu bersihkan cache apa pun --
  // password tidak pernah ditampilkan di listing mana pun, hanya sekali
  // di layar hasil.
  superAdminResetMahasiswaPassword: (token, nim) =>
    adminRequest('superAdminResetMahasiswaPassword', { token, nim }),
  // Reset password VERSI MANUAL -- admin mengetik sendiri NIM + password
  // baru (bukan digenerate acak seperti fungsi di atas). Dipakai tab
  // "Reset Sandi" di AdminUniversitasView.jsx. Backend
  // (handleSuperAdminUpdateEntities di sidampak-admin) menyimpan
  // password APA ADANYA (plaintext, konsisten dengan skema kolom
  // Mahasiswa.Password yang sudah ada) -- sama seperti fungsi reset
  // acak di atas, TIDAK perlu bersihkan cache apa pun.
  superAdminSetMahasiswaPassword: (token, nim, newPassword) =>
    adminRequest('superAdminSetMahasiswaPassword', { token, nim, newPassword }),
  superAdminUpdateMentor: async (token, { email, nama, jabatan, wa, namaMitra }) => {
    const result = await adminRequest('superAdminUpdateMentor', { token, email, nama, jabatan, wa, namaMitra });
    cacheClearPrefix('superAdminData_');
    return result;
  },
  superAdminUpdateDosen: async (token, { nuptk, nama, jabatan, wa, email }) => {
    const result = await adminRequest('superAdminUpdateDosen', { token, nuptk, nama, jabatan, wa, email });
    cacheClearPrefix('superAdminData_');
    cacheClearPrefix('superAdminDplList_');
    cacheClearPrefix('superAdminRingkasan_');
    return result;
  },

  // --- Manajemen DPL (tab tersendiri, terpisah dari edit-lewat-detail-
  // mahasiswa di atas) ---
  // Daftar semua DPL + jumlah bimbingan -- cache sedang (10 menit),
  // dibersihkan otomatis oleh superAdminUpdateDosen di atas.
  superAdminGetDplList: (token, opts = {}) =>
    swr(`superAdminDplList_${token}`, () => adminRequest('superAdminGetDplList', { token }), {
      onCacheHit: opts.onCacheHit,
      maxAgeMs: 10 * 60 * 1000,
      skipIfFresh: true,
    }),
  // Link reviewer DPL -- TIDAK di-cache, sama seperti
  // superAdminGetAdminAksesLink (harus selalu versi terbaru sebelum
  // dikirim WA). CATATAN: link ini deterministik terhadap NUPTK+salt
  // saat ini (buildDplToken_ di backend) -- memanggil ini berkali-kali
  // TANPA rotate menghasilkan link yang SAMA, bukan link baru.
  superAdminGetDplReviewerLink: (token, nuptk) =>
    adminRequest('superAdminGetDplReviewerLink', { token, nuptk }),
  // "Ganti" token -- BEDA dari fungsi di atas: ini benar-benar mencabut
  // SEMUA link lama DPL tsb (ganti TokenSalt-nya di backend) dan
  // mengembalikan link BARU. Butuh kolom "TokenSalt" di tabel Dosen --
  // lihat catatan di handleSuperAdminRotateDplToken_ (SuperAdmin.gs).
  superAdminRotateDplToken: (token, nuptk) =>
    adminRequest('superAdminRotateDplToken', { token, nuptk }),

  // --- Manajemen Logbook & Laporan lintas universitas (ubah status
  // massal -- dipilih satu-satu ATAU seluruh hasil filter) ---
  //
  // PAGINASI SERVER-SIDE -- lihat handleGetSuperAdminLogbookList_/
  // handleGetSuperAdminLaporanList_ di SuperAdmin.gs untuk penjelasan
  // lengkap. Sebelumnya fungsi ini menarik SEMUA logbook/laporan yang
  // cocok filter sekaligus (bisa memicu error "Limit Exceeded: URL
  // Fetch URL Length" di GAS untuk fakultas besar) -- sekarang server
  // hanya mengembalikan SATU HALAMAN mahasiswa (maks 50, lihat
  // ADMIN_LIST_MAX_PAGE_SIZE_) beserta logbook/laporan mereka.
  // Response bentuknya SEKARANG { items, page, pageSize, totalMahasiswa,
  // totalPages } -- BUKAN array polos seperti sebelumnya.
  //
  // Cache key ikut menyertakan page/pageSize supaya tiap halaman
  // dicache terpisah (pindah halaman lalu balik lagi -> instan dari
  // cache). Cache PENDEK (2 menit) -- status logbook/laporan berubah
  // cukup sering (approve Mentor/DPL berjalan di luar kendali Admin
  // Universitas).
  getSuperAdminLogbookList: (token, { tahunAjaranId, fakultas, prodi, nim, status, page, pageSize } = {}, opts = {}) =>
    swr(`superAdminLogbook_${token}_${tahunAjaranId || 'all'}_${fakultas || 'all'}_${prodi || 'all'}_${nim || 'all'}_${status || 'all'}_p${page || 1}_${pageSize || 20}`, () =>
      adminRequest('getSuperAdminLogbookList', {
        token,
        tahunAjaranId: tahunAjaranId || '',
        fakultas: fakultas || '',
        prodi: prodi || '',
        nim: nim || '',
        status: status || '',
        page: page || 1,
        pageSize: pageSize || 20,
      }), {
      onCacheHit: opts.onCacheHit,
      maxAgeMs: 5 * 60 * 1000,
      skipIfFresh: true,
    }),
  getSuperAdminLaporanList: (token, { tahunAjaranId, fakultas, prodi, nim, status, page, pageSize } = {}, opts = {}) =>
    swr(`superAdminLaporan_${token}_${tahunAjaranId || 'all'}_${fakultas || 'all'}_${prodi || 'all'}_${nim || 'all'}_${status || 'all'}_p${page || 1}_${pageSize || 20}`, () =>
      adminRequest('getSuperAdminLaporanList', {
        token,
        tahunAjaranId: tahunAjaranId || '',
        fakultas: fakultas || '',
        prodi: prodi || '',
        nim: nim || '',
        status: status || '',
        page: page || 1,
        pageSize: pageSize || 20,
      }), {
      onCacheHit: opts.onCacheHit,
      maxAgeMs: 5 * 60 * 1000,
      skipIfFresh: true,
    }),
  // Hapus cache admin berdasarkan prefix saat admin menekan tombol Muat Ulang manual.
  clearAdminCache: (prefix) => {
    if (prefix) cacheClearPrefix(prefix);
  },
  // Bulk update mengubah status BANYAK logbook/laporan -- bersihkan
  // cache list logbook/laporan DAN getSuperAdminData (listing mahasiswa
  // menampilkan jumlah logbook per status & progres yang ikut berubah).
  superAdminBulkUpdateStatus: async (token, { type, ids, status, catatan }) => {
    const result = await adminRequest('superAdminBulkUpdateStatus', { token, type, ids, status, catatan });
    cacheClearPrefix('superAdminLogbook_');
    cacheClearPrefix('superAdminLaporan_');
    cacheClearPrefix('superAdminData_');
    cacheClearPrefix('superAdminRingkasan_');
    return result;
  },
};

// ---------------------------------------------------------------------
// DRAF LOGBOOK LOKAL (localStorage) — TIDAK menyentuh server sama sekali.
//
// Hanya untuk logbook BARU (belum pernah ada di server / belum punya
// riwayat status server). Begitu logbook sudah pernah disubmit (sudah
// ada di tabel Logbook server), "Simpan Draf" pada logbook itu kembali
// ke jalur normal (update ke server) -- bukan lewat modul ini.
//
// Bisa menyimpan BANYAK draf sekaligus per mahasiswa, disimpan sebagai
// daftar (array) di bawah satu key per-NIM.
// ---------------------------------------------------------------------
// ---------------------------------------------------------------------
// KOMPRESI GAMBAR — khusus untuk draf lokal (localStorage punya kuota
// kecil, ~5-10MB per origin). Foto kamera HP modern (2-5MB per file)
// dengan cepat melebihi kuota begitu ada 2-4 foto dalam satu draf,
// menyebabkan localStorage.setItem gagal diam-diam (QuotaExceededError)
// dan draf yang tersimpan jadi versi lama/sebagian (bug "cuma 1 foto
// yang tersimpan").
//
// Solusi: kompres (resize + turunkan kualitas JPEG) SEBELUM disimpan ke
// localStorage. Foto ASLI (tanpa kompresi) tetap dipakai saat submit ke
// server -- kompresi ini HANYA memengaruhi apa yang disimpan sebagai draf
// lokal, tidak pernah memengaruhi data yang akhirnya diupload ke Drive.
// ---------------------------------------------------------------------
const DRAFT_IMAGE_MAX_DIMENSION = 1280;
const DRAFT_IMAGE_QUALITY = 0.7;
const UPLOAD_IMAGE_MAX_DIMENSION = 1600;
const UPLOAD_IMAGE_QUALITY = 0.8;

function compressImageDataUrl(dataUrl, maxDim = DRAFT_IMAGE_MAX_DIMENSION, quality = DRAFT_IMAGE_QUALITY) {
  return new Promise((resolve) => {
    // Bukan gambar (mis. sudah link Drive, atau format tak terduga) -> lewati apa adanya.
    if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image')) {
      resolve(dataUrl);
      return;
    }
    try {
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        try {
          resolve(canvas.toDataURL('image/jpeg', quality));
        } catch (e) {
          resolve(dataUrl); // gagal encode -> fallback ke aslinya
        }
      };
      img.onerror = () => resolve(dataUrl); // gagal decode -> fallback ke aslinya
      img.src = dataUrl;
    } catch (e) {
      resolve(dataUrl);
    }
  });
}

async function compressFotoArray(fotoArray, maxDim = DRAFT_IMAGE_MAX_DIMENSION, quality = DRAFT_IMAGE_QUALITY) {
  if (!Array.isArray(fotoArray) || fotoArray.length === 0) return fotoArray || [];
  return Promise.all(fotoArray.map(item => compressImageDataUrl(item, maxDim, quality)));
}

const DRAFT_PREFIX = 'sidampak_drafts_';

function draftKey(nim) {
  return DRAFT_PREFIX + nim;
}

export const localDrafts = {
  // Mengembalikan array draf milik nim ini, terbaru lebih dulu.
  list(nim) {
    try {
      const raw = localStorage.getItem(draftKey(nim));
      if (!raw) return [];
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr : [];
    } catch (e) {
      return [];
    }
  },

  // Simpan satu draf (insert baru atau update kalau localDraftId sudah ada).
  // ASYNC karena foto dikompresi dulu sebelum disimpan (lihat catatan
  // kompresi gambar di atas). Melempar error kalau localStorage tetap
  // gagal menyimpan SETELAH dikompresi (mis. kuota benar-benar penuh oleh
  // draf lain), supaya pemanggil bisa memberi tahu pengguna -- TIDAK
  // pernah menelan kegagalan secara diam-diam seperti versi sebelumnya.
  async save(nim, draftData) {
    const all = localDrafts.list(nim);
    const localDraftId = draftData.localDraftId || ('DRAFT-' + Date.now().toString(36) + Math.random().toString(36).substring(2, 6));

    const compressedFoto = await compressFotoArray(draftData.foto);
    const entry = { ...draftData, foto: compressedFoto, localDraftId, isLocalDraft: true, savedAt: Date.now() };

    const idx = all.findIndex(d => d.localDraftId === localDraftId);
    let updated;
    if (idx >= 0) {
      updated = [...all];
      updated[idx] = entry;
    } else {
      updated = [entry, ...all];
    }

    try {
      localStorage.setItem(draftKey(nim), JSON.stringify(updated));
    } catch (e) {
      // Kuota localStorage tetap terlampaui walau sudah dikompresi --
      // kemungkinan ada banyak draf lain yang menumpuk. Lempar error
      // eksplisit, JANGAN ditelan, supaya pengguna tahu draf TIDAK
      // tersimpan dan bisa mengambil tindakan (hapus draf lama, dst).
      throw new Error('Gagal menyimpan draf: penyimpanan perangkat penuh. Coba hapus draf lama atau kurangi jumlah foto.');
    }
    return entry;
  },

  // Hapus satu draf (dipakai setelah draf berhasil disubmit ke server,
  // atau saat pengguna menghapusnya manual).
  remove(nim, localDraftId) {
    const all = localDrafts.list(nim);
    const updated = all.filter(d => d.localDraftId !== localDraftId);
    try {
      localStorage.setItem(draftKey(nim), JSON.stringify(updated));
    } catch (e) {
      // no-op
    }
  },
};


const SESSION_KEY = 'sidampak_session';
const SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

// ---------------------------------------------------------------------
// THEME (light/dark mode) — preferensi disimpan permanen di localStorage.
// Default mengikuti preferensi sistem/OS (prefers-color-scheme) saat
// belum pernah dipilih sebelumnya.
// ---------------------------------------------------------------------
const THEME_KEY = 'sidampak_theme';

export const theme = {
  // 'light' | 'dark' -- mengembalikan pilihan tersimpan, atau mengikuti
  // preferensi sistem kalau pengguna belum pernah memilih secara eksplisit.
  getInitial() {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === 'light' || saved === 'dark') return saved;
    } catch (e) {
      // localStorage disabled -- lanjut ke fallback sistem
    }
    if (typeof window !== 'undefined' && window.matchMedia) {
      return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    return 'light';
  },

  save(mode) {
    try {
      localStorage.setItem(THEME_KEY, mode);
    } catch (e) {
      // no-op -- preferensi hanya berlaku untuk sesi ini
    }
  },
};

// Key SESSION_PASSWORD_KEY sengaja disimpan di sessionStorage (BUKAN
// localStorage seperti SESSION_KEY di atas) -- sessionStorage otomatis
// hilang saat tab/browser ditutup, tidak ikut ke perangkat lain, dan
// tidak bertahan selama 7 hari seperti sesi login biasa. Ini dipakai
// KHUSUS supaya ProfileSetupView bisa memanggil RPC Supabase Bagian 1-3
// (lihat api.saveProfilStep1/2/3 & getProfilBagian123 di atas), yang
// perlu password mentah untuk verifikasi NIM+Password di server
// (aplikasi ini tidak pakai Supabase Auth). Trade-off keamanan yang
// disengaja & disepakati -- password TIDAK pernah disimpan permanen.
const SESSION_PASSWORD_KEY = 'sidampak_session_pwd';

export const session = {
  save(nim, nama) {
    localStorage.setItem(SESSION_KEY, JSON.stringify({
      nim, nama, loggedInAt: Date.now(),
    }));
  },

  getValid() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      if (!data.nim || !data.loggedInAt) return null;
      const age = Date.now() - data.loggedInAt;
      if (age > SESSION_MAX_AGE_MS) return null;
      return data;
    } catch (e) {
      return null;
    }
  },

  // Dipanggil SEKALI tepat setelah login berhasil (lihat handleLogin di
  // App.jsx). Disimpan di sessionStorage, bukan state React biasa,
  // supaya tetap ada kalau pengguna reload halaman di tab yang sama
  // (state React hilang saat reload, sessionStorage tidak).
  savePassword(password) {
    try {
      sessionStorage.setItem(SESSION_PASSWORD_KEY, password);
    } catch (e) {
      // sessionStorage disabled -- fitur simpan-langsung-Supabase di
      // ProfileSetupView otomatis akan minta login ulang saat dipakai.
    }
  },

  getPassword() {
    try {
      return sessionStorage.getItem(SESSION_PASSWORD_KEY) || '';
    } catch (e) {
      return '';
    }
  },

  clear() {
    localStorage.removeItem(SESSION_KEY);
    try {
      sessionStorage.removeItem(SESSION_PASSWORD_KEY);
    } catch (e) {
      // no-op
    }
    // Sekalian bersihkan semua cache data DAN draf lokal milik sesi
    // sebelumnya supaya user lain yang login di perangkat yang sama
    // tidak sempat melihat sepintas data/draf bekas milik akun sebelumnya.
    try {
      const toRemove = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && (k.startsWith(CACHE_PREFIX) || k.startsWith(DRAFT_PREFIX))) toRemove.push(k);
      }
      toRemove.forEach(k => localStorage.removeItem(k));
    } catch (e) {
      // no-op
    }
  },
};