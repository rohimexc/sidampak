export const DEFAULT_PANDUAN_CONTENT = {
  statusItems: [
    {
      no: 1,
      badges: ['Draf'],
      desc: 'Logbook atau Laporan masih dalam tahap pengerjaan.',
      points: [
        'Hanya dapat dilihat oleh Mahasiswa.',
        'Belum dapat dilihat oleh Mentor maupun DPL.',
      ],
    },
    {
      no: 2,
      badges: ['Menunggu Persetujuan Mentor'],
      desc: 'Logbook atau Laporan telah dikirim dan sedang menunggu persetujuan dari Mentor.',
      points: [
        'Akan muncul di sisi Mentor pada tab Antrean Review.',
        'Mentor juga dapat melihat Logbook atau Laporan mahasiswa tertentu melalui tab Mahasiswa, kemudian memilih mahasiswa bimbingannya.',
      ],
    },
    {
      no: 3,
      badges: ['Menunggu Persetujuan DPL'],
      desc: 'Logbook atau Laporan telah melalui tahap persetujuan Mentor dan sedang menunggu persetujuan dari DPL.',
      points: [
        'Akan muncul di sisi DPL pada tab Antrean Review.',
        'DPL juga dapat melihat Logbook atau Laporan mahasiswa tertentu melalui tab Mahasiswa, kemudian memilih mahasiswa bimbingannya.',
      ],
    },
    {
      no: 4,
      badges: ['Disetujui'],
      desc: 'Logbook atau Laporan telah selesai melalui seluruh proses persetujuan.',
      points: [
        'Sudah disetujui oleh Mentor dan DPL.',
        'Tidak ada tindakan lebih lanjut yang perlu dilakukan.',
      ],
    },
    {
      no: 5,
      badges: ['Revisi Mentor', 'Revisi DPL'],
      desc: 'Logbook atau Laporan perlu diperbaiki berdasarkan masukan dari Mentor atau DPL.',
      points: [
        'Data yang berstatus Revisi akan hilang dari Antrean Review.',
        'Logbook atau Laporan akan kembali ke sisi Mahasiswa untuk diperbaiki dan dikirim ulang.',
      ],
    },
  ],
  catatanStatus: [
    {
      title: '1. Jika Mahasiswa Tidak Mengisi Data Mentor',
      body: 'Jika Mahasiswa mengosongkan data Mentor pada profil, maka Logbook dan Laporan tidak akan melalui tahap verifikasi Mentor. Alurnya langsung menuju tahap verifikasi DPL.',
    },
    {
      title: '2. Pengisian Logbook Harian',
      body: 'Mahasiswa dapat memilih salah satu cara berikut:',
      bullets: [
        'Opsi 1: Membuat 1 Logbook yang berisi beberapa kegiatan dalam satu hari.',
        'Opsi 2: Membuat beberapa Logbook, dengan setiap Logbook berisi 1 kegiatan.',
      ],
      tip: '💡 Saran: Gunakan Opsi 1 untuk menghemat penggunaan penyimpanan sistem dan mempermudah rekapitulasi.',
    },
    {
      title: '3. Pengiriman Reminder / Simpan Tautan',
      body: 'Mahasiswa dapat menggunakan tombol Reminder di Dashboard (maksimal 1 kali per 3 × 24 jam per pembimbing), sedangkan Reviewer selalu menggunakan tautan (Magic Link) yang sama untuk meninjau antrean.',
    },
  ],
  panduanHeader: 'PANDUAN PELAPORAN HASIL PELAKSANAAN DAN PENGINPUTAN NILAI PROGRAM KAMPUS BERDAMPAK/MBKM',
  panduanBagian1Judul: '1. Pelaporan Hasil Pelaksanaan Program oleh Mahasiswa',
  panduanBagian1Intro: 'Mahasiswa wajib melaporkan hasil pelaksanaan Program Kampus Berdampak/MBKM kepada Program Studi, baik secara daring (online) maupun luring (tatap muka). Pada fakultas yang memiliki Pengelola PMM Fakultas, pelaporan dan pengumpulan dokumen dapat dikoordinasikan melalui pengelola tersebut untuk selanjutnya disampaikan kepada Program Studi. Sementara itu, pada fakultas yang tidak memiliki Pengelola PMM Fakultas, pelaporan dan pengumpulan dokumen dilakukan langsung kepada Program Studi. Adapun dokumen administrasi yang perlu disiapkan mahasiswa meliputi:',
  panduanBagian1Poin: [
    'Kartu Rencana Studi (KRS) MBKM yang diunduh dari sistem SIGA-8 dalam format PDF atau cetak.',
    'Logbook dan Laporan Akhir yang telah berstatus Disetujui dan diunduh dari sistem SIDAMPAK dalam format PDF atau cetak.',
    'Persyaratan tambahan lainnya (jika ada) yang ditetapkan oleh masing-masing Program Studi atau Fakultas.',
  ],
  panduanPenilaianJudul: '2. Penyerahan Hasil Penilaian kepada Program Studi',
  panduanPenilaianIntro: 'Penyerahan hasil penilaian mahasiswa dilakukan melalui mekanisme berikut:',
  panduanPenilaianPoin: [
    'Pada fakultas yang memiliki Pengelola PMM Fakultas, hasil penilaian mahasiswa yang telah dihimpun oleh pengelola disampaikan kepada Program Studi untuk selanjutnya diteruskan kepada Dosen Penanggung Jawab (DPJ) Mata Kuliah MBKM.',
    'Pada fakultas yang tidak memiliki Pengelola PMM Fakultas, penghimpunan hasil penilaian dan koordinasi penyerahan nilai dilakukan langsung oleh Program Studi.',
    'Program Studi memastikan hasil penilaian diteruskan kepada DPJ Mata Kuliah MBKM yang telah ditetapkan melalui pemetaan oleh Operator Program Studi pada sistem SIGA-8.',
  ],
  panduanBagian2Judul: '3. Penginputan Nilai oleh Dosen Penanggung Jawab Mata Kuliah (DPJ MK) MBKM',
  panduanBagian2Intro: 'Penginputan nilai MBKM ke dalam sistem SIGA-8 dilakukan oleh Dosen Penanggung Jawab (DPJ) Mata Kuliah MBKM. DPJ umumnya merupakan Koordinator Program Studi (Koprodi) atau dosen lain yang ditetapkan oleh Program Studi melalui pemetaan yang dilakukan oleh Operator Program Studi pada sistem SIGA-8.',
  panduanBagian2Langkah: [
    'Login ke sistem SIGA-8 menggunakan akun dosen yang telah ditetapkan sebagai DPJ Mata Kuliah MBKM.',
    'Pilih menu Jadwal Ajar.',
    'Masukkan periode akademik 20261, kemudian klik tombol Pick.',
    'Pilih mata kuliah dengan label MBKM.',
    'Cari dan pilih mahasiswa yang akan diberikan nilai.',
    'Masukkan nilai mahasiswa, kemudian klik Simpan.',
  ],
  panduanCatatanJudul: '4. Catatan dan Ketentuan',
  panduanCatatanPoin: [
    'Waktu penginputan nilai melalui SIGA-8 mengikuti jadwal dan ketentuan dalam Kalender Akademik Universitas Tadulako yang berlaku.',
    'Alur dan mekanisme rekognisi kegiatan MBKM mengikuti kebijakan dan ketentuan masing-masing Program Studi. Oleh karena itu, mahasiswa diharapkan melakukan konfirmasi terlebih dahulu kepada Koordinator Program Studi terkait persyaratan, mekanisme, dan ketentuan rekognisi yang berlaku sebelum proses rekognisi dilaksanakan.',
    'Mahasiswa yang masa penugasan atau pelaksanaan Program Kampus Berdampak/MBKM-nya melewati batas waktu Kalender Akademik tetap perlu memperoleh penginputan nilai melalui SIGA-8. Proses penginputan dilakukan dengan mengikuti jadwal dan ketentuan penginputan nilai yang berlaku serta berkoordinasi dengan pihak terkait apabila diperlukan.',
    'Apabila Program Studi memerlukan akses akun SIDAMPAK untuk melihat dan memeriksa Logbook serta Laporan Akhir mahasiswa, Program Studi dapat menghubungi Admin MBKM melalui WhatsApp di nomor 085111355918 untuk memperoleh informasi dan bantuan terkait akses akun.',
  ],
};

export function mergePanduanContent(raw) {
  if (!raw || typeof raw !== 'object') return DEFAULT_PANDUAN_CONTENT;
  return {
    ...DEFAULT_PANDUAN_CONTENT,
    ...raw,
    statusItems: Array.isArray(raw.statusItems) && raw.statusItems.length > 0 ? raw.statusItems : DEFAULT_PANDUAN_CONTENT.statusItems,
    catatanStatus: Array.isArray(raw.catatanStatus) && raw.catatanStatus.length > 0 ? raw.catatanStatus : DEFAULT_PANDUAN_CONTENT.catatanStatus,
    panduanBagian1Poin: Array.isArray(raw.panduanBagian1Poin) && raw.panduanBagian1Poin.length > 0 ? raw.panduanBagian1Poin : DEFAULT_PANDUAN_CONTENT.panduanBagian1Poin,
    panduanPenilaianPoin: Array.isArray(raw.panduanPenilaianPoin) && raw.panduanPenilaianPoin.length > 0 ? raw.panduanPenilaianPoin : DEFAULT_PANDUAN_CONTENT.panduanPenilaianPoin,
    panduanBagian2Langkah: Array.isArray(raw.panduanBagian2Langkah) && raw.panduanBagian2Langkah.length > 0 ? raw.panduanBagian2Langkah : DEFAULT_PANDUAN_CONTENT.panduanBagian2Langkah,
    panduanCatatanPoin: Array.isArray(raw.panduanCatatanPoin) && raw.panduanCatatanPoin.length > 0 ? raw.panduanCatatanPoin : DEFAULT_PANDUAN_CONTENT.panduanCatatanPoin,
  };
}

const esc = (v) =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

export function downloadPanduanPdf(content) {
  const c = mergePanduanContent(content);
  const statusHtml = c.statusItems
    .map(
      (item) => `
      <div class="card">
        <div class="row">
          <span class="num">${esc(item.no)}</span>
          ${(item.badges || []).map((b) => `<span class="badge">${esc(b)}</span>`).join(' ')}
        </div>
        <p class="desc">${esc(item.desc)}</p>
        <ul>${(item.points || []).map((p) => `<li>${esc(p)}</li>`).join('')}</ul>
      </div>`,
    )
    .join('');

  const catatanStatusHtml = c.catatanStatus
    .map(
      (ct) => `
      <div class="note-item">
        <h4>${esc(ct.title)}</h4>
        <p>${esc(ct.body)}</p>
        ${ct.bullets?.length ? `<ul>${ct.bullets.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>` : ''}
        ${ct.tip ? `<div class="tip">${esc(ct.tip)}</div>` : ''}
      </div>`,
    )
    .join('');

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Pusat Bantuan & Panduan - SIDAMPAK UNTAD</title>
  <style>
    @page { size: portrait; margin: 16mm; }
    body { font-family: Arial, sans-serif; color: #0f172a; font-size: 11.5px; line-height: 1.55; margin: 0; }
    .hero { background: #1e1b4b; color: #fff; padding: 14px 18px; border-radius: 10px; margin-bottom: 16px; }
    .hero small { display: block; font-size: 9px; letter-spacing: 1px; text-transform: uppercase; color: #a5b4fc; margin-bottom: 4px; }
    .hero h1 { margin: 0; font-size: 14px; line-height: 1.35; }
    h2 { font-size: 13px; border-bottom: 2px solid #e2e8f0; padding-bottom: 4px; margin: 18px 0 10px; color: #1e293b; }
    h3 { font-size: 12px; margin: 12px 0 6px; color: #0f172a; }
    h4 { font-size: 11.5px; margin: 8px 0 4px; color: #0f172a; }
    p { margin: 0 0 6px; }
    ul, ol { margin: 4px 0 8px; padding-left: 20px; }
    li { margin-bottom: 4px; }
    .card { border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 12px; margin-bottom: 8px; break-inside: avoid; }
    .row { margin-bottom: 4px; }
    .num { display: inline-block; width: 18px; height: 18px; line-height: 18px; text-align: center; border-radius: 50%; background: #0f172a; color: #fff; font-size: 10px; font-weight: bold; margin-right: 6px; }
    .badge { display: inline-block; background: #eef2ff; color: #3730a3; border: 1px solid #c7d2fe; padding: 2px 7px; border-radius: 4px; font-size: 9.5px; font-weight: bold; text-transform: uppercase; margin-right: 4px; }
    .desc { font-weight: bold; }
    .tip { background: #eef2ff; border: 1px solid #c7d2fe; padding: 8px 10px; border-radius: 6px; color: #3730a3; font-weight: bold; margin-top: 6px; }
    .box-amber { background: #fffbeb; border: 1px solid #fde68a; border-radius: 8px; padding: 12px 14px; margin-top: 10px; break-inside: avoid; }
    .page-break { page-break-before: always; }
  </style>
</head>
<body>
  <div class="hero">
    <small>SIDAMPAK • Universitas Tadulako</small>
    <h1>${esc(c.panduanHeader)}</h1>
  </div>

  <h3>${esc(c.panduanBagian1Judul)}</h3>
  <p>${esc(c.panduanBagian1Intro)}</p>
  <ol>${c.panduanBagian1Poin.map((p) => `<li>${esc(p)}</li>`).join('')}</ol>

  <h3>${esc(c.panduanPenilaianJudul)}</h3>
  <p>${esc(c.panduanPenilaianIntro)}</p>
  <ol>${(c.panduanPenilaianPoin || []).map((p) => `<li>${esc(p)}</li>`).join('')}</ol>

  <h3>${esc(c.panduanBagian2Judul)}</h3>
  <p>${esc(c.panduanBagian2Intro)}</p>
  <p><strong>Langkah-langkah penginputan nilai:</strong></p>
  <ol>${c.panduanBagian2Langkah.map((p) => `<li>${esc(p)}</li>`).join('')}</ol>

  <div class="box-amber">
    <h3 style="margin-top:0">${esc(c.panduanCatatanJudul)}</h3>
    <ol style="margin-bottom:0">${c.panduanCatatanPoin.map((p) => `<li>${esc(p)}</li>`).join('')}</ol>
  </div>

  <div class="page-break"></div>
  <h2>Status Logbook dan Laporan</h2>
  ${statusHtml}

  <h2>Catatan Penting</h2>
  ${catatanStatusHtml}
</body>
</html>`;

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.setAttribute('aria-hidden', 'true');
  document.body.appendChild(iframe);

  const doc = iframe.contentDocument || iframe.contentWindow?.document;
  if (doc && iframe.contentWindow) {
    doc.open();
    doc.write(html);
    doc.close();
    setTimeout(() => {
      iframe.contentWindow.focus();
      iframe.contentWindow.print();
      setTimeout(() => {
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      }, 60000);
    }, 200);
  } else {
    if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    const w = window.open('', '', 'height=800,width=900');
    if (w) {
      w.document.write(html);
      w.document.close();
      w.focus();
      w.print();
    }
  }
}
