// ============ KONFIGURASI ============
const API_URL = 'https://script.google.com/macros/s/AKfycbzGGgrc4uss7J661uaqu2fgOkiap6u97z4v5q8s_Ds9nfuO-p2CgCmCDEYK6FPnqa8x/exec';

const BULAN_NAMA = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
const QTY_MAX_WARNING = 9999;

// ============ STATE ============
let session = null;
let masukItems = [];
let keluarItems = [];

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
  const el = document.getElementById('loadingOverlay');
  el.hidden = !show;
  el.style.display = show ? 'flex' : 'none';
}
function toast(msg, isError) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.className = 'toast' + (isError ? ' error' : '');
  el.hidden = false;
  el.style.display = 'block';
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { el.hidden = true; el.style.display = 'none'; }, isError ? 3500 : 4500);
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

// ============ HISTORI NAMA (untuk saran isian, disimpan lokal per lokasi) ============
function historyKey(field) {
  return 'lg_hist_' + session.kodeLokasi + '_' + field;
}
function getHistory(field) {
  try {
    return JSON.parse(localStorage.getItem(historyKey(field)) || '[]');
  } catch (e) { return []; }
}
function saveToHistory(field, value) {
  if (!value) return;
  let list = getHistory(field);
  list = list.filter(v => v !== value);
  list.unshift(value);
  if (list.length > 15) list = list.slice(0, 15);
  localStorage.setItem(historyKey(field), JSON.stringify(list));
}
function populateDatalist(datalistId, field) {
  const dl = document.getElementById(datalistId);
  if (!dl) return;
  dl.innerHTML = getHistory(field).map(v => `<option value="${escapeHtml(v)}"></option>`).join('');
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
}

// ============ ROUTING ============
function showView(name) {
  document.querySelectorAll('.view').forEach(v => { v.hidden = true; v.style.display = 'none'; });
  const el = document.getElementById('view-' + name);
  el.hidden = false;
  el.style.display = '';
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
  }).catch(() => { showLoading(false); errEl.textContent = 'Gagal terhubung ke server. Cek sinyal lalu coba lagi.'; errEl.hidden = false; });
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
    el.innerHTML = buildDataTable(
      ['Kode', 'Nama Barang', 'Type', 'Spesifikasi', 'Ukuran', 'Merk', 'UOM', 'Kategori', 'Sub Kategori', 'Keterangan'],
      list.map(b => [b.kode, b.namaBarang, b.type, b.spesifikasi, b.ukuran, b.merk, b.uom, b.kategori, b.subKategori, b.keterangan])
    );
  });
}

function buildDataTable(headers, rows) {
  const thead = '<tr>' + headers.map(h => `<th>${h}</th>`).join('') + '</tr>';
  const tbody = rows.map(r => '<tr>' + r.map(c => `<td>${c !== undefined && c !== null ? c : ''}</td>`).join('') + '</tr>').join('');
  return `<table class="data-table"><thead>${thead}</thead><tbody>${tbody}</tbody></table>`;
}

// ============ AUTOCOMPLETE TABEL (Pemasukan / Pengeluaran) ============
function setupAutocompleteTable(inputId, wrapId, onSelect) {
  const input = document.getElementById(inputId);
  const wrap = document.getElementById(wrapId);
  input.addEventListener('input', debounce(() => {
    const q = input.value.trim();
    if (!q) { wrap.hidden = true; wrap.innerHTML = ''; return; }
    apiGet('getBarang', { q }).then(list => {
      if (list.length === 0) { wrap.hidden = true; wrap.innerHTML = ''; return; }
      wrap.innerHTML = buildDataTable(
        ['Kode', 'Nama Barang', 'Type', 'Spesifikasi', 'Ukuran', 'UOM'],
        list.map(b => [b.kode, b.namaBarang, b.type, b.spesifikasi, b.ukuran, b.uom])
      );
      wrap.hidden = false;
      wrap.querySelectorAll('tbody tr').forEach((tr, idx) => {
        tr.addEventListener('click', () => {
          onSelect(list[idx]);
          input.value = '';
          wrap.hidden = true;
          wrap.innerHTML = '';
        });
      });
    });
  }, 250));
}

setupAutocompleteTable('masukBarangSearch', 'masukAutocomplete', barang => addItemToDraft(masukItems, 'masukItemList', barang));
setupAutocompleteTable('keluarBarangSearch', 'keluarAutocomplete', barang => addItemToDraft(keluarItems, 'keluarItemList', barang));

// ============ DRAFT ITEM TABLE (shared logic) ============
function addItemToDraft(items, elId, barang) {
  const existing = items.find(it => it.kodeBarang === barang.kode);
  if (existing) {
    existing.qty += 1;
  } else {
    items.push({
      kodeBarang: barang.kode,
      namaBarang: barang.namaBarang,
      type: barang.type,
      spesifikasi: barang.spesifikasi,
      ukuran: barang.ukuran,
      uom: barang.uom,
      qty: 1
    });
  }
  renderDraftTable(items, elId);
}

function renderDraftTable(items, elId) {
  const el = document.getElementById(elId);
  if (items.length === 0) { el.innerHTML = '<p class="hint">Belum ada item — cari barang di atas untuk menambahkan</p>'; return; }

  const rows = items.map((it, idx) => `
    <tr>
      <td>${idx + 1}</td>
      <td>${it.kodeBarang}</td>
      <td>${it.namaBarang || ''}</td>
      <td>${it.type || ''}</td>
      <td>${it.spesifikasi || ''}</td>
      <td>${it.ukuran || ''}</td>
      <td><input type="number" min="1" class="qty-input" data-idx="${idx}" value="${it.qty}"></td>
      <td>${it.uom || ''}</td>
      <td><button class="btn-hapus-row" data-idx="${idx}">Hapus</button></td>
    </tr>
  `).join('');

  el.innerHTML = `<table class="data-table"><thead><tr>
      <th>No</th><th>Kode</th><th>Nama Barang</th><th>Type</th><th>Spesifikasi</th><th>Ukuran</th><th>Qty</th><th>UOM</th><th></th>
    </tr></thead><tbody>${rows}</tbody></table>`;

  el.querySelectorAll('.qty-input').forEach(inp => {
    inp.addEventListener('change', () => {
      const idx = Number(inp.getAttribute('data-idx'));
      let val = Number(inp.value);
      if (!val || val <= 0) { toast('Qty harus lebih dari 0', true); val = 1; }
      if (val > QTY_MAX_WARNING) { toast('Qty terlihat sangat besar, mohon dicek kembali', true); }
      items[idx].qty = val;
      inp.value = val;
    });
  });
  el.querySelectorAll('.btn-hapus-row').forEach(btn => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.getAttribute('data-idx'));
      items.splice(idx, 1);
      renderDraftTable(items, elId);
    });
  });
}

// ============ PEMASUKAN ============
let fotoMasuk = { nota: null, barang: null };

function resetMasukForm() {
  masukItems = [];
  fotoMasuk = { nota: null, barang: null };
  document.getElementById('masukBarangSearch').value = '';
  document.getElementById('masukDiterimaOleh').value = '';
  document.getElementById('masukDiterimaDari').value = '';
  document.getElementById('masukKeterangan').value = '';
  document.getElementById('masukFotoNota').value = '';
  document.getElementById('masukFotoBarang').value = '';
  document.getElementById('masukFotoNotaPreview').hidden = true;
  document.getElementById('masukFotoBarangPreview').hidden = true;
  document.getElementById('btnSimpanMasuk').disabled = true;
  renderDraftTable(masukItems, 'masukItemList');
  populateDatalist('dlDiterimaOleh', 'diterimaOleh');
  populateDatalist('dlDiterimaDari', 'diterimaDari');
}

document.getElementById('masukFotoNota').addEventListener('change', e => handleFoto(e, 'masuk', 'nota'));
document.getElementById('masukFotoBarang').addEventListener('change', e => handleFoto(e, 'masuk', 'barang'));

document.getElementById('btnSimpanMasuk').addEventListener('click', () => {
  if (masukItems.length === 0) { toast('Belum ada item diinput', true); return; }
  openConfirmModal('IN', masukItems, () => submitMasuk());
});

function submitMasuk() {
  const diterimaOleh = document.getElementById('masukDiterimaOleh').value;
  const diterimaDari = document.getElementById('masukDiterimaDari').value;
  const body = {
    tipe: 'IN',
    kodeLokasi: session.kodeLokasi,
    namaUser: session.namaUser,
    items: masukItems.map(it => ({ kodeBarang: it.kodeBarang, qty: it.qty })),
    diterimaOleh: diterimaOleh,
    diterimaDari: diterimaDari,
    keterangan: document.getElementById('masukKeterangan').value,
    fotoNotaBase64: fotoMasuk.nota,
    fotoBarangBase64: fotoMasuk.barang
  };
  showLoading(true);
  document.getElementById('btnSimpanMasuk').disabled = true;
  apiPost('simpanTransaksi', body).then(res => {
    showLoading(false);
    if (res.success) {
      saveToHistory('diterimaOleh', diterimaOleh);
      saveToHistory('diterimaDari', diterimaDari);
      toast('Tersimpan: ' + res.nomorNota);
      showView('menu');
    } else {
      toast(res.message || 'Gagal menyimpan', true);
      document.getElementById('btnSimpanMasuk').disabled = false;
    }
  }).catch(() => { showLoading(false); toast('Gagal terhubung ke server. Cek sinyal lalu coba lagi.', true); document.getElementById('btnSimpanMasuk').disabled = false; });
}

// ============ PENGELUARAN ============
let fotoKeluar = { nota: null, barang: null };

function resetKeluarForm() {
  keluarItems = [];
  fotoKeluar = { nota: null, barang: null };
  document.getElementById('keluarBarangSearch').value = '';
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
  renderDraftTable(keluarItems, 'keluarItemList');
  populateDatalist('dlDiambilOleh', 'diambilOleh');
  populateDatalist('dlDiserahkanOleh', 'diserahkanOleh');
  populateDatalist('dlNamaProject', 'namaProject');
}

document.getElementById('keluarFotoNota').addEventListener('change', e => handleFoto(e, 'keluar', 'nota'));
document.getElementById('keluarFotoBarang').addEventListener('change', e => handleFoto(e, 'keluar', 'barang'));

document.getElementById('btnSimpanKeluar').addEventListener('click', () => {
  if (keluarItems.length === 0) { toast('Belum ada item diinput', true); return; }
  const warnEl = document.getElementById('keluarStokWarning');
  warnEl.hidden = true;

  showLoading(true);
  apiPost('checkStokCukup', { kodeLokasi: session.kodeLokasi, items: keluarItems.map(it => ({ kodeBarang: it.kodeBarang, qty: it.qty })) }).then(cek => {
    showLoading(false);
    if (!cek.semuaCukup) {
      const kurang = cek.detail.filter(d => !d.cukup)
        .map(d => `${d.kodeBarang} (tersedia: ${d.stokTersedia}, diminta: ${d.qtyDiminta})`).join(', ');
      warnEl.textContent = 'Stok tidak cukup untuk: ' + kurang + '. Silakan input Pemasukan penyesuaian dahulu.';
      warnEl.hidden = false;
      return;
    }
    openConfirmModal('OUT', keluarItems, () => submitKeluar());
  }).catch(() => { showLoading(false); toast('Gagal terhubung ke server. Cek sinyal lalu coba lagi.', true); });
});

function submitKeluar() {
  const diambilOleh = document.getElementById('keluarDiambilOleh').value;
  const diserahkanOleh = document.getElementById('keluarDiserahkanOleh').value;
  const namaProject = document.getElementById('keluarNamaProject').value;
  const body = {
    tipe: 'OUT',
    kodeLokasi: session.kodeLokasi,
    namaUser: session.namaUser,
    items: keluarItems.map(it => ({ kodeBarang: it.kodeBarang, qty: it.qty })),
    diambilOleh: diambilOleh,
    diserahkanOleh: diserahkanOleh,
    namaProject: namaProject,
    keterangan: document.getElementById('keluarKeterangan').value,
    fotoNotaBase64: fotoKeluar.nota,
    fotoBarangBase64: fotoKeluar.barang
  };
  showLoading(true);
  document.getElementById('btnSimpanKeluar').disabled = true;
  apiPost('simpanTransaksi', body).then(res => {
    showLoading(false);
    if (res.success) {
      saveToHistory('diambilOleh', diambilOleh);
      saveToHistory('diserahkanOleh', diserahkanOleh);
      saveToHistory('namaProject', namaProject);
      toast('Tersimpan: ' + res.nomorNota);
      showView('menu');
    } else {
      document.getElementById('keluarStokWarning').textContent = res.message || 'Gagal menyimpan';
      document.getElementById('keluarStokWarning').hidden = false;
      document.getElementById('btnSimpanKeluar').disabled = false;
    }
  }).catch(() => { showLoading(false); toast('Gagal terhubung ke server. Cek sinyal lalu coba lagi.', true); document.getElementById('btnSimpanKeluar').disabled = false; });
}

// ============ MODAL KONFIRMASI ============
function openConfirmModal(tipe, items, onConfirm) {
  const modal = document.getElementById('confirmModal');
  const body = document.getElementById('confirmModalBody');
  const totalQty = items.reduce((a, b) => a + b.qty, 0);
  const rows = items.map(it => `<tr><td>${it.kodeBarang} — ${it.namaBarang || ''}</td><td style="text-align:right">${it.qty} ${it.uom || ''}</td></tr>`).join('');
  body.innerHTML = `
    <p>${tipe === 'IN' ? 'Simpan Pemasukan' : 'Simpan Pengeluaran'} ${items.length} item (total qty: ${totalQty})?<br>Nomor Nota akan dibuat otomatis dan tidak bisa diedit dari aplikasi.</p>
    <table>${rows}</table>
  `;
  modal.hidden = false;
  modal.style.display = 'flex';

  const okBtn = document.getElementById('btnConfirmOk');
  const cancelBtn = document.getElementById('btnConfirmCancel');
  const closeModal = () => { modal.hidden = true; modal.style.display = 'none'; };

  const okHandler = () => { closeModal(); onConfirm(); cleanup(); };
  const cancelHandler = () => { closeModal(); cleanup(); };
  function cleanup() {
    okBtn.removeEventListener('click', okHandler);
    cancelBtn.removeEventListener('click', cancelHandler);
  }
  okBtn.addEventListener('click', okHandler);
  cancelBtn.addEventListener('click', cancelHandler);
}

// ============ FOTO: kompresi + preview (kamera atau galeri) ============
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
  Promise.all([
    apiGet('getStok', { kodeLokasi: session.kodeLokasi }),
    apiGet('getMinStok', { kodeLokasi: session.kodeLokasi })
  ]).then(([list, minStokList]) => {
    const q = document.getElementById('stokSearch').value.toLowerCase();
    const filtered = q ? list.filter(b =>
      b.kodeBarang.toLowerCase().includes(q) || String(b.namaBarang).toLowerCase().includes(q)
    ) : list;
    const el = document.getElementById('stokList');
    if (filtered.length === 0) { el.innerHTML = '<p class="hint">Tidak ada data</p>'; return; }

    const minMap = {};
    minStokList.forEach(m => { minMap[m.kodeBarang] = m.batasMinimum; });

    const rows = filtered.map(b => {
      const min = minMap[b.kodeBarang];
      let statusBadge = '<span class="badge">-</span>';
      if (min !== undefined) {
        if (b.stokLokasi <= 0) statusBadge = '<span class="badge badge-empty">Habis</span>';
        else if (b.stokLokasi <= min) statusBadge = '<span class="badge badge-low">Rendah</span>';
        else statusBadge = '<span class="badge badge-ok">Aman</span>';
      }
      return [b.kodeBarang, b.namaBarang, b.spek, b.ukuran, b.uom, b.stokLokasi, statusBadge];
    });

    el.innerHTML = buildDataTable(['Kode', 'Nama Barang', 'Spek', 'Ukuran', 'UOM', 'Stok', 'Status'], rows);
  });
}

function loadReorderList() {
  apiGet('getDashboardReorder', { kodeLokasi: session.kodeLokasi }).then(list => {
    const el = document.getElementById('reorderList');
    if (list.length === 0) { el.innerHTML = '<p class="hint">Tidak ada barang yang perlu di-order ulang</p>'; return; }
    const rows = list.map(b => [
      b.kodeBarang, b.namaBarang, b.stokSekarang, b.batasMinimum,
      b.stokSekarang <= 0 ? '<span class="badge badge-empty">Habis</span>' : '<span class="badge badge-low">Rendah</span>'
    ]);
    el.innerHTML = buildDataTable(['Kode', 'Nama Barang', 'Stok Sekarang', 'Batas Minimum', 'Status'], rows);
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
  const headers = tipe === 'IN'
    ? ['Nomor Nota', 'Tanggal', 'Kode Barang', 'Nama Barang', 'Qty', 'Diterima Oleh', 'Diterima Dari', 'Keterangan']
    : ['Nomor Nota', 'Tanggal', 'Kode Barang', 'Nama Barang', 'Qty', 'Diambil Oleh', 'Diserahkan Oleh', 'Nama Project', 'Keterangan'];
  const rows = list.map(r => headers.map(h => r[h]));
  el.innerHTML = buildDataTable(headers, rows);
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
    toast('PDF berhasil dibuat: ' + res.filename);
  }).catch(() => { showLoading(false); toast('Gagal terhubung ke server. Cek sinyal lalu coba lagi.', true); });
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
