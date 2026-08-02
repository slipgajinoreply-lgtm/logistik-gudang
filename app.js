// ============ KONFIGURASI ============
// Ganti dengan URL Web App hasil Deploy Apps Script (Deploy > New deployment > Web app)
const API_URL = 'https://script.google.com/macros/s/AKfycbzGGgrc4uss7J661uaqu2fgOkiap6u97z4v5q8s_Ds9nfuO-p2CgCmCDEYK6FPnqa8x/exec';

const BULAN_NAMA = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];

// ============ STATE ============
let session = null; // { kodeLokasi, namaLokasi, namaUser }
let masukItems = [];
let keluarItems = [];
let selectedBarangMasuk = null;
let selectedBarangKeluar = null;
let fotoMasuk = { nota: null, barang: null };
let fotoKeluar = { nota: null, barang: null };

// ============ API HELPERS ============
function apiGet(action, params) {
  const qs = new URLSearchParams(Object.assign({ action }, params || {})).toString();
  return fetch(API_URL + '?' + qs).then(r => r.json());
}
function apiPost(action, body, retry) {
  return fetch(API_URL, {
    method: 'POST',
    body: JSON.stringify(Object.assign({ action }, body))
  }).then(r => r.json())
    .catch(err => {
      if (!retry) return apiPost(action, body, true);
      throw err;
    });
}

function showLoading(show) {
  document.getElementById('loadingOverlay').hidden = !show;
}
function toast(msg, isError) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.className = 'toast' + (isError ? ' error' : '');
  el.hidden = false;
  setTimeout(() => { el.hidden = true; }, 3000);
}

// ============ SESSION ============
function saveSession(s) {
  session = s;
  sessionStorage.setItem('lg_session', JSON.stringify(s));
}
function loadSession() {
  const raw = sessionStorage.getItem('lg_session');
  if (raw) session = JSON.parse(raw);
  return session;
}
function clearSession() {
  session = null;
  sessionStorage.removeItem('lg_session');
}

// ============ ROUTING ============
function showView(name) {
  document.querySelectorAll('.view').forEach(v => v.hidden = true);
  document.getElementById('view-' + name).hidden = false;
  window.scrollTo(0, 0);
}

document.querySelectorAll('[data-view]').forEach(btn => {
  btn.addEventListener('click', () => {
    const v = btn.getAttribute('data-view');
    showView(v);
    onEnterView(v);
  });
});
document.querySelectorAll('[data-back]').forEach(btn => {
  btn.addEventListener('click', () => showView('menu'));
});

function onEnterView(v) {
  if (v === 'barang') loadBarangView();
  if (v === 'stok') loadStokView();
  if (v === 'riwayat') loadRiwayatView();
  if (v === 'export') loadExportView();
  if (v === 'masuk') resetMasukForm();
  if (v === 'keluar') resetKeluarForm();
}

// ============ TABS ============
document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const tab = btn.getAttribute('data-tab');
    const group = btn.parentElement;
    group.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    const panels = group.nextElementSibling.parentElement.querySelectorAll('.tab-panel');
    // panel siblings share same parent .content
    document.querySelectorAll('.tab-panel').forEach(p => {
      if (p.closest('.content') === btn.closest('.content')) {
        p.hidden = (p.id !== 'tab-' + tab);
      }
    });
  });
});

// ============ LOGIN ============
function initLogin() {
  showLoading(true);
  apiGet('getLokasiList').then(list => {
    showLoading(false);
    const sel = document.getElementById('loginLokasi');
    sel.innerHTML = list.map(l => `<option value="${l.kode}">${l.nama}</option>`).join('');
  }).catch(() => showLoading(false));
}

document.getElementById('btnLogin').addEventListener('click', () => {
  const kodeLokasi = document.getElementById('loginLokasi').value;
  const pin = document.getElementById('loginPin').value;
  const errEl = document.getElementById('loginError');
  errEl.hidden = true;

  if (!pin) { errEl.textContent = 'PIN wajib diisi'; errEl.hidden = false; return; }

  showLoading(true);
  apiPost('login', { kodeLokasi, pin }).then(res => {
    showLoading(false);
    if (res.success) {
      saveSession(res);
      enterApp();
    } else {
      errEl.textContent = res.message || 'Login gagal';
      errEl.hidden = false;
    }
  }).catch(() => { showLoading(false); errEl.textContent = 'Gagal terhubung ke server'; errEl.hidden = false; });
});

document.getElementById('btnLogout').addEventListener('click', () => {
  clearSession();
  showView('login');
  document.getElementById('loginPin').value = '';
});

function enterApp() {
  document.getElementById('menuLokasiNama').textContent = session.namaLokasi;
  document.getElementById('menuUserNama').textContent = session.namaUser || '';
  showView('menu');
}

// ============ DATABASE BARANG ============
let kategoriData = [];

function loadBarangView() {
  if (kategoriData.length === 0) {
    apiGet('getKategoriList').then(data => {
      kategoriData = data;
      const selK = document.getElementById('filterKategori');
      selK.innerHTML = '<option value="">Semua Kategori</option>' +
        data.map(k => `<option value="${k.kategori}">${k.kategori}</option>`).join('');
    });
  }
  searchBarangList();
}

document.getElementById('barangSearch').addEventListener('input', debounce(searchBarangList, 300));
document.getElementById('filterKategori').addEventListener('change', () => {
  const kat = document.getElementById('filterKategori').value;
  const selSub = document.getElementById('filterSubKategori');
  const found = kategoriData.find(k => k.kategori === kat);
  selSub.innerHTML = '<option value="">Semua Sub Kategori</option>' +
    (found ? found.subKategori.map(s => `<option value="${s}">${s}</option>`).join('') : '');
  searchBarangList();
});
document.getElementById('filterSubKategori').addEventListener('change', searchBarangList);

function searchBarangList() {
  const q = document.getElementById('barangSearch').value;
  const kategori = document.getElementById('filterKategori').value;
  const subKategori = document.getElementById('filterSubKategori').value;
  apiGet('getBarang', { q, kategori, subKategori }).then(list => {
    const el = document.getElementById('barangList');
    if (list.length === 0) { el.innerHTML = '<p class="hint">Tidak ada barang ditemukan</p>'; return; }
    el.innerHTML = list.map(b => `
      <div class="list-item">
        <div class="list-item-row">
          <span class="list-item-title">${b.kode} — ${b.namaBarang}</span>
        </div>
        <div class="list-item-sub">${b.type || ''} ${b.ukuran || ''} ${b.merk || ''} · ${b.uom || ''}</div>
        <div class="list-item-sub">${b.kategori || ''}${b.subKategori ? ' / ' + b.subKategori : ''}</div>
      </div>
    `).join('');
  });
}

// ============ AUTOCOMPLETE (Pemasukan / Pengeluaran) ============
function setupAutocomplete(inputId, listId, kodeFieldId, onSelect) {
  const input = document.getElementById(inputId);
  const listEl = document.getElementById(listId);
  input.addEventListener('input', debounce(() => {
    const q = input.value.trim();
    if (!q) { listEl.hidden = true; return; }
    apiGet('getBarang', { q }).then(list => {
      if (list.length === 0) { listEl.hidden = true; return; }
      listEl.innerHTML = list.map(b => `
        <div class="autocomplete-item" data-kode="${b.kode}">
          <b>${b.kode}</b> — ${b.namaBarang} (${b.uom || ''})
        </div>
      `).join('');
      listEl.hidden = false;
      listEl.querySelectorAll('.autocomplete-item').forEach(item => {
        item.addEventListener('click', () => {
          const kode = item.getAttribute('data-kode');
          const barang = list.find(b => b.kode === kode);
          document.getElementById(kodeFieldId).value = kode;
          input.value = kode + ' — ' + barang.namaBarang;
          listEl.hidden = true;
          onSelect(barang);
        });
      });
    });
  }, 250));
}

setupAutocomplete('masukBarangSearch', 'masukAutocomplete', 'masukKodeBarang', b => selectedBarangMasuk = b);
setupAutocomplete('keluarBarangSearch', 'keluarAutocomplete', 'keluarKodeBarang', b => selectedBarangKeluar = b);

// ============ PEMASUKAN ============
function resetMasukForm() {
  masukItems = [];
  fotoMasuk = { nota: null, barang: null };
  selectedBarangMasuk = null;
  document.getElementById('masukBarangSearch').value = '';
  document.getElementById('masukKodeBarang').value = '';
  document.getElementById('masukQty').value = '';
  document.getElementById('masukDiterimaOleh').value = '';
  document.getElementById('masukDiterimaDari').value = '';
  document.getElementById('masukKeterangan').value = '';
  document.getElementById('masukFotoNota').value = '';
  document.getElementById('masukFotoBarang').value = '';
  document.getElementById('masukFotoNotaPreview').hidden = true;
  document.getElementById('masukFotoBarangPreview').hidden = true;
  document.getElementById('btnSimpanMasuk').disabled = true;
  renderItemList('masukItemList', masukItems, 'masuk');
}

document.getElementById('btnTambahItemMasuk').addEventListener('click', () => {
  const kode = document.getElementById('masukKodeBarang').value;
  const qty = Number(document.getElementById('masukQty').value);
  if (!kode) { toast('Pilih barang terlebih dahulu', true); return; }
  if (!qty || qty <= 0) { toast('Qty harus lebih dari 0', true); return; }
  masukItems.push({ kodeBarang: kode, namaBarang: selectedBarangMasuk ? selectedBarangMasuk.namaBarang : '', qty });
  renderItemList('masukItemList', masukItems, 'masuk');
  document.getElementById('masukBarangSearch').value = '';
  document.getElementById('masukKodeBarang').value = '';
  document.getElementById('masukQty').value = '';
});

document.getElementById('masukFotoNota').addEventListener('change', e => handleFoto(e, 'masuk', 'nota'));
document.getElementById('masukFotoBarang').addEventListener('change', e => handleFoto(e, 'masuk', 'barang'));

document.getElementById('btnSimpanMasuk').addEventListener('click', () => {
  if (masukItems.length === 0) { toast('Belum ada item diinput', true); return; }
  const body = {
    tipe: 'IN',
    kodeLokasi: session.kodeLokasi,
    namaUser: session.namaUser,
    items: masukItems,
    diterimaOleh: document.getElementById('masukDiterimaOleh').value,
    diterimaDari: document.getElementById('masukDiterimaDari').value,
    keterangan: document.getElementById('masukKeterangan').value,
    fotoNotaBase64: fotoMasuk.nota,
    fotoBarangBase64: fotoMasuk.barang
  };
  showLoading(true);
  apiPost('simpanTransaksi', body).then(res => {
    showLoading(false);
    if (res.success) {
      toast('Tersimpan: ' + res.nomorNota);
      showView('menu');
    } else {
      toast(res.message || 'Gagal menyimpan', true);
    }
  }).catch(() => { showLoading(false); toast('Gagal terhubung ke server', true); });
});

// ============ PENGELUARAN ============
function resetKeluarForm() {
  keluarItems = [];
  fotoKeluar = { nota: null, barang: null };
  selectedBarangKeluar = null;
  document.getElementById('keluarBarangSearch').value = '';
  document.getElementById('keluarKodeBarang').value = '';
  document.getElementById('keluarQty').value = '';
  document.getElementById('keluarDiambilOleh').value = '';
  document.getElementById('keluarDiserahkanOleh').value = '';
  document.getElementById('keluarNamaProject').value = '';
  document.getElementById('keluarKeterangan').value = '';
  document.getElementById('keluarFotoNota').value = '';
  document.getElementById('keluarFotoBarang').value = '';
  document.getElementById('keluarFotoNotaPreview').hidden = true;
  document.getElementById('keluarFotoBarangPreview').hidden = true;
  document.getElementById('btnSimpanKeluar').disabled = true;
  document.getElementById('keluarStokWarning').hidden = true;
  renderItemList('keluarItemList', keluarItems, 'keluar');
}

document.getElementById('btnTambahItemKeluar').addEventListener('click', () => {
  const kode = document.getElementById('keluarKodeBarang').value;
  const qty = Number(document.getElementById('keluarQty').value);
  if (!kode) { toast('Pilih barang terlebih dahulu', true); return; }
  if (!qty || qty <= 0) { toast('Qty harus lebih dari 0', true); return; }
  keluarItems.push({ kodeBarang: kode, namaBarang: selectedBarangKeluar ? selectedBarangKeluar.namaBarang : '', qty });
  renderItemList('keluarItemList', keluarItems, 'keluar');
  document.getElementById('keluarBarangSearch').value = '';
  document.getElementById('keluarKodeBarang').value = '';
  document.getElementById('keluarQty').value = '';
});

document.getElementById('keluarFotoNota').addEventListener('change', e => handleFoto(e, 'keluar', 'nota'));
document.getElementById('keluarFotoBarang').addEventListener('change', e => handleFoto(e, 'keluar', 'barang'));

document.getElementById('btnSimpanKeluar').addEventListener('click', () => {
  if (keluarItems.length === 0) { toast('Belum ada item diinput', true); return; }
  const warnEl = document.getElementById('keluarStokWarning');
  warnEl.hidden = true;

  showLoading(true);
  apiPost('checkStokCukup', { kodeLokasi: session.kodeLokasi, items: keluarItems }).then(cek => {
    if (!cek.semuaCukup) {
      showLoading(false);
      const kurang = cek.detail.filter(d => !d.cukup)
        .map(d => `${d.kodeBarang} (tersedia: ${d.stokTersedia}, diminta: ${d.qtyDiminta})`).join(', ');
      warnEl.textContent = 'Stok tidak cukup untuk: ' + kurang + '. Silakan input Pemasukan penyesuaian dahulu.';
      warnEl.hidden = false;
      return;
    }

    const body = {
      tipe: 'OUT',
      kodeLokasi: session.kodeLokasi,
      namaUser: session.namaUser,
      items: keluarItems,
      diambilOleh: document.getElementById('keluarDiambilOleh').value,
      diserahkanOleh: document.getElementById('keluarDiserahkanOleh').value,
      namaProject: document.getElementById('keluarNamaProject').value,
      keterangan: document.getElementById('keluarKeterangan').value,
      fotoNotaBase64: fotoKeluar.nota,
      fotoBarangBase64: fotoKeluar.barang
    };
    apiPost('simpanTransaksi', body).then(res => {
      showLoading(false);
      if (res.success) {
        toast('Tersimpan: ' + res.nomorNota);
        showView('menu');
      } else {
        warnEl.textContent = res.message || 'Gagal menyimpan';
        warnEl.hidden = false;
      }
    }).catch(() => { showLoading(false); toast('Gagal terhubung ke server', true); });
  }).catch(() => { showLoading(false); toast('Gagal terhubung ke server', true); });
});

// ============ ITEM LIST RENDER (shared) ============
function renderItemList(elId, items, formPrefix) {
  const el = document.getElementById(elId);
  if (items.length === 0) { el.innerHTML = ''; return; }
  el.innerHTML = items.map((it, idx) => `
    <div class="item-row">
      <span>${it.kodeBarang} — ${it.namaBarang || ''} × ${it.qty}</span>
      <button data-idx="${idx}">Hapus</button>
    </div>
  `).join('');
  el.querySelectorAll('button[data-idx]').forEach(btn => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.getAttribute('data-idx'));
      items.splice(idx, 1);
      renderItemList(elId, items, formPrefix);
    });
  });
}

// ============ FOTO: kompresi + preview ============
function handleFoto(event, formPrefix, jenis) {
  const file = event.target.files[0];
  if (!file) return;
  compressImage(file, 1200, 0.75).then(base64 => {
    if (formPrefix === 'masuk') fotoMasuk[jenis] = base64;
    else fotoKeluar[jenis] = base64;

    const previewId = formPrefix + 'Foto' + (jenis === 'nota' ? 'Nota' : 'Barang') + 'Preview';
    const preview = document.getElementById(previewId);
    preview.src = base64;
    preview.hidden = false;

    updateSimpanButtonState(formPrefix);
  });
}

function updateSimpanButtonState(formPrefix) {
  if (formPrefix === 'masuk') {
    document.getElementById('btnSimpanMasuk').disabled = !(fotoMasuk.nota && fotoMasuk.barang);
  } else {
    document.getElementById('btnSimpanKeluar').disabled = !(fotoKeluar.nota && fotoKeluar.barang);
  }
}

function compressImage(file, maxDimension, quality) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = e => {
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        if (width > height && width > maxDimension) {
          height = Math.round(height * (maxDimension / width));
          width = maxDimension;
        } else if (height > maxDimension) {
          width = Math.round(width * (maxDimension / height));
          height = maxDimension;
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        canvas.getContext('2d').drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = reject;
      img.src = e.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

// ============ SISA STOK / DASHBOARD ============
function loadStokView() {
  loadStokList();
  loadReorderList();
}

document.getElementById('stokSearch').addEventListener('input', debounce(loadStokList, 300));

function loadStokList() {
  apiGet('getStok', { kodeLokasi: session.kodeLokasi }).then(list => {
    const q = document.getElementById('stokSearch').value.toLowerCase();
    const filtered = q ? list.filter(b =>
      b.kodeBarang.toLowerCase().includes(q) || String(b.namaBarang).toLowerCase().includes(q)
    ) : list;
    const el = document.getElementById('stokList');
    if (filtered.length === 0) { el.innerHTML = '<p class="hint">Tidak ada data</p>'; return; }
    el.innerHTML = filtered.map(b => `
      <div class="list-item">
        <div class="list-item-row">
          <span class="list-item-title">${b.kodeBarang} — ${b.namaBarang}</span>
          <span class="badge">${b.stokLokasi} ${b.uom || ''}</span>
        </div>
        <div class="list-item-sub">${b.spek || ''} ${b.ukuran || ''}</div>
      </div>
    `).join('');
  });
}

function loadReorderList() {
  apiGet('getDashboardReorder', { kodeLokasi: session.kodeLokasi }).then(list => {
    const el = document.getElementById('reorderList');
    if (list.length === 0) { el.innerHTML = '<p class="hint">Tidak ada barang yang perlu di-order ulang</p>'; return; }
    el.innerHTML = list.map(b => `
      <div class="list-item">
        <div class="list-item-row">
          <span class="list-item-title">${b.kodeBarang} — ${b.namaBarang}</span>
          <span class="badge badge-danger">Stok: ${b.stokSekarang}</span>
        </div>
        <div class="list-item-sub">Batas minimum: ${b.batasMinimum}</div>
      </div>
    `).join('');
  });
}

// ============ RIWAYAT ============
function loadRiwayatView() {
  apiGet('getRiwayat', { kodeLokasi: session.kodeLokasi, tipe: 'IN' }).then(list => {
    renderRiwayat('riwayatInList', list, 'IN');
  });
  apiGet('getRiwayat', { kodeLokasi: session.kodeLokasi, tipe: 'OUT' }).then(list => {
    renderRiwayat('riwayatOutList', list, 'OUT');
  });
}

function renderRiwayat(elId, list, tipe) {
  const el = document.getElementById(elId);
  if (list.length === 0) { el.innerHTML = '<p class="hint">Belum ada transaksi</p>'; return; }
  el.innerHTML = list.map(r => `
    <div class="list-item">
      <div class="list-item-row">
        <span class="list-item-title">${r['Nomor Nota']}</span>
        <span class="badge">${r['Tanggal']}</span>
      </div>
      <div class="list-item-sub">${r['Kode Barang']} — ${r['Nama Barang']} × ${r['Qty']}</div>
      <div class="list-item-sub">${tipe === 'IN' ? 'Dari: ' + r['Diterima Dari'] : 'Project: ' + r['Nama Project']}</div>
    </div>
  `).join('');
}

// ============ EXPORT BULANAN ============
function loadExportView() {
  const selBulan = document.getElementById('exportBulan');
  if (selBulan.options.length === 0) {
    selBulan.innerHTML = BULAN_NAMA.map((b, i) => `<option value="${i + 1}">${b}</option>`).join('');
    const now = new Date();
    selBulan.value = now.getMonth() + 1;
    document.getElementById('exportTahun').value = now.getFullYear();
  }
}

document.getElementById('btnExportPdf').addEventListener('click', () => {
  const bulan = document.getElementById('exportBulan').value;
  const tahun = document.getElementById('exportTahun').value;
  showLoading(true);
  apiGet('exportRekonsiliasi', { kodeLokasi: session.kodeLokasi, bulan, tahun }).then(res => {
    showLoading(false);
    if (!res.success) { toast('Gagal membuat PDF', true); return; }
    const link = document.createElement('a');
    link.href = 'data:application/pdf;base64,' + res.base64;
    link.download = res.filename;
    link.click();
  }).catch(() => { showLoading(false); toast('Gagal terhubung ke server', true); });
});

// ============ UTIL ============
function debounce(fn, delay) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delay);
  };
}

// ============ INIT ============
(function init() {
  if (loadSession()) {
    enterApp();
  } else {
    initLogin();
  }
})();
