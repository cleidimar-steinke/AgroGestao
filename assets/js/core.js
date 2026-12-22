/* =========================================================
   AgroGestão — Core: utils, storage, cálculos, UI, backup, nuvem
   ========================================================= */
(function () {
  'use strict';
  const App = (window.App = window.App || {});
  App.views = App.views || {};
  App.actions = App.actions || {};
  App.mount = App.mount || {};
  App.uiState = App.uiState || {};
  App.filters = { safra: '', cultura: '', cultivo: '' };

  /* ---------------------------------------------------------
     Constantes de negócio
     --------------------------------------------------------- */
  App.const = {
    CULTURAS: ['Soja', 'Milho', 'Trigo', 'Mix/Cobertura', 'Feijão', 'Aveia', 'Nabo', 'Outro'],
    TIPOS_OPERACAO: ['Dessecação', 'Herbicida', 'Fungicida', 'Inseticida', 'Adubação', 'Plantio', 'Tratamento de Sementes', 'Colheita', 'Irrigação', 'Outro'],
    EMBALAGENS: ['BD', 'GL', 'SC', 'FR', 'CX', 'L', 'KG', 'UN'],
    FONTES: ['Faturamento de Safra', 'Financiamento', 'Dinheiro da Casa', 'Acerto com Pai/Terceiros', 'Barter/Troca', 'Venda', 'Outro'],
    STATUS: ['Pago', 'Pendente', 'Acertado'],
    CATEGORIAS: ['Insumos', 'Análise de Solo', 'Juros de Financiamento', 'Serviços', 'Combustível', 'Mão de Obra', 'Acerto com Terceiros', 'Venda de Produto', 'Faturamento de Safra', 'Outros'],
    LOCAIS: ['Armazém Geral', 'Silo Próprio', 'Unidade 1', 'Unidade 2', 'Outro'],
    TIPOS_PRODUTO: ['Herbicida', 'Fungicida', 'Inseticida', 'Adubação', 'Semente', 'Adjuvante', 'Biológico', 'Corretivo', 'Outro'],
    SAFRAS_SUGERIDAS: ['2025/26', '2026/27', '2024/25', '2026', '2027']
  };

  /* ---------------------------------------------------------
     Utilidades
     --------------------------------------------------------- */
  const U = (App.util = {});
  U.uid = function (prefix) {
    prefix = prefix || 'id';
    return prefix + '_' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
  };
  U.pad = (n) => String(n).padStart(2, '0');
  U.today = function () {
    const d = new Date();
    return d.getFullYear() + '-' + U.pad(d.getMonth() + 1) + '-' + U.pad(d.getDate());
  };
  U.nowISO = () => new Date().toISOString();
  U.num = function (v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    if (v === null || v === undefined || v === '') return 0;
    let s = String(v).trim().replace(/\s/g, '').replace(/R\$/gi, '');
    if (s.indexOf(',') > -1) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else if ((s.match(/\./g) || []).length > 1) {
      s = s.replace(/\./g, '');
    } else if (/^-?\d{1,3}\.\d{3}$/.test(s)) {
      s = s.replace('.', '');
    }
    const n = parseFloat(s);
    return isFinite(n) ? n : 0;
  };
  U.fmt = function (v, d) {
    const n = U.num(v);
    d = d === undefined ? 2 : d;
    return n.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
  };
  U.fmtQty = function (v) {
    const n = U.num(v);
    const d = Math.abs(n) >= 100 ? 1 : Math.abs(n) >= 10 ? 2 : 3;
    return n.toLocaleString('pt-BR', { maximumFractionDigits: d });
  };
  U.brl = function (v) {
    const n = U.num(v);
    return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  };
  U.brlCompact = function (v) {
    const n = U.num(v);
    if (Math.abs(n) >= 1000000) return 'R$ ' + U.fmt(n / 1000000, 2) + ' mi';
    if (Math.abs(n) >= 10000) return 'R$ ' + U.fmt(n / 1000, 1) + ' mil';
    return U.brl(n);
  };
  U.pct = function (v, d) { return U.fmt(v, d === undefined ? 1 : d) + '%'; };
  U.esc = function (s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  U.attr = U.esc;
  U.icon = function (name, cls) {
    const safe = String(name || 'leaf').replace(/[^a-z0-9-]/gi, '');
    return '<svg class="icon ' + (cls || '') + '" aria-hidden="true"><use href="#i-' + safe + '"></use></svg>';
  };
  U.fmtDate = function (iso) {
    if (!iso) return '—';
    const p = String(iso).slice(0, 10).split('-');
    if (p.length !== 3) return String(iso);
    return p[2] + '/' + p[1] + '/' + p[0];
  };
  U.dateShort = function (iso) {
    if (!iso) return '—';
    const p = String(iso).slice(0, 10).split('-');
    if (p.length !== 3) return String(iso);
    return p[2] + '/' + p[1];
  };
  U.monthShort = function (iso) {
    const meses = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];
    const p = String(iso || '').slice(0, 10).split('-');
    return p.length === 3 ? meses[parseInt(p[1], 10) - 1] : '';
  };
  U.norm = function (s) {
    return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
  };
  U.capitalize = (s) => String(s || '').charAt(0).toUpperCase() + String(s || '').slice(1);
  U.slug = (s) => U.norm(s).replace(/ /g, '-');
  U.culturaColor = function (c) {
    const map = { soja: '#16a34a', milho: '#f59e0b', trigo: '#d97706', 'mix cobertura': '#84cc16', feijao: '#7c3aed', aveia: '#0ea5e9', nabo: '#14b8a6' };
    return map[U.norm(c)] || '#15803d';
  };
  U.statusBadge = function (status) {
    const s = String(status || '').toLowerCase();
    let cls = 'badge-slate';
    if (s.indexOf('pago') > -1 || s.indexOf('acertado') > -1) cls = 'badge-green';
    else if (s.indexOf('pendente') > -1) cls = 'badge-amber';
    else if (s.indexOf('atras') > -1) cls = 'badge-red';
    else if (s.indexOf('receber') > -1) cls = 'badge-blue';
    return '<span class="badge ' + cls + '"><span class="dot"></span>' + U.esc(status || '—') + '</span>';
  };
  U.estoqueBadge = function (saldo) {
    return saldo > 0.0001
      ? '<span class="badge badge-green"><span class="dot"></span>Em Estoque</span>'
      : '<span class="badge badge-red"><span class="dot"></span>Zerado</span>';
  };
  U.unitFromEmbalagem = function (emb) {
    const e = String(emb || '').toUpperCase();
    if (e === 'BD' || e === 'GL' || e === 'FR' || e === 'L') return 'L';
    if (e === 'SC' || e === 'KG') return 'Kg';
    return 'un';
  };
  U.unitLabel = function (u) {
    const s = String(u || '');
    return s === 'L' ? 'L' : s === 'Kg' ? 'Kg' : s === 'un' ? 'un' : s === 'sc' ? 'sc' : s === 'ml' ? 'ml' : s === 'g' ? 'g' : s;
  };
  U.qtyUnit = function (v, unit) {
    return U.fmtQty(v) + ' ' + U.unitLabel(unit);
  };
  U.escAttr = U.esc;
  U.options = function (list, selected, placeholder) {
    let html = placeholder ? '<option value="">' + U.esc(placeholder) + '</option>' : '';
    (list || []).forEach(function (item) {
      const value = typeof item === 'object' ? item.value : item;
      const label = typeof item === 'object' ? item.label : item;
      html += '<option value="' + U.esc(value) + '"' + (String(value) === String(selected) ? ' selected' : '') + '>' + U.esc(label) + '</option>';
    });
    return html;
  };
  U.download = function (filename, content, mime) {
    const blob = content instanceof Blob ? content : new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 500);
  };
  U.csvCell = function (v) {
    if (v === null || v === undefined) return '';
    if (typeof v === 'number') return (Math.round(v * 1000) / 1000).toFixed(2).replace('.', ',');
    const s = String(v);
    if (/[";\r\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
    return s;
  };
  U.downloadCSV = function (filename, rows) {
    const csv = '\ufeff' + rows.map(function (r) { return r.map(U.csvCell).join(';'); }).join('\r\n');
    U.download(filename, csv, 'text/csv;charset=utf-8');
  };
  U.downloadXLS = function (filename, title, rows) {
    let html = '<html><head><meta charset="utf-8"><style>table{border-collapse:collapse}th,td{border:1px solid #ccc;padding:4px 7px;font-family:Arial;font-size:12px}th{background:#0b3d2e;color:#fff}h2{font-family:Arial}</style></head><body>';
    html += '<h2>' + U.esc(title) + '</h2><table>';
    (rows || []).forEach(function (row, i) {
      html += '<tr>' + row.map(function (cell) {
        const tag = i === 0 ? 'th' : 'td';
        return '<' + tag + '>' + U.esc(cell === null || cell === undefined ? '' : cell) + '</' + tag + '>';
      }).join('') + '</tr>';
    });
    html += '</table></body></html>';
    U.download(filename, '\ufeff' + html, 'application/vnd.ms-excel;charset=utf-8');
  };
  U.copy = function (text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(function () { return true; }).catch(function () { return U.copyFallback(text); });
    }
    return Promise.resolve(U.copyFallback(text));
  };
  U.copyFallback = function (text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    ta.remove();
    return ok;
  };
  U.sum = function (arr, fn) {
    return (arr || []).reduce(function (acc, item) { return acc + U.num(typeof fn === 'function' ? fn(item) : item[fn]); }, 0);
  };
  U.groupBy = function (arr, fn) {
    return (arr || []).reduce(function (map, item) {
      const key = fn(item);
      (map[key] = map[key] || []).push(item);
      return map;
    }, {});
  };
  U.byDateDesc = function (a, b) { return String(b.data || b.criadoEm || '').localeCompare(String(a.data || a.criadoEm || '')); };
  U.debounce = function (fn, wait) {
    let t;
    return function () {
      const args = arguments, ctx = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(ctx, args); }, wait || 250);
    };
  };
  U.safraSugerida = function () {
    const d = new Date();
    const y = d.getFullYear();
    if (d.getMonth() >= 6) return y + '/' + String(y + 1).slice(2);
    return (y - 1) + '/' + String(y).slice(2);
  };
  U.clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  U.readFileAsDataURL = function (file) {
    return new Promise(function (resolve, reject) {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = () => reject(r.error);
      r.readAsDataURL(file);
    });
  };
  U.readFileAsText = function (file) {
    return new Promise(function (resolve, reject) {
      const r = new FileReader();
      r.onload = () => resolve(r.result);
      r.onerror = () => reject(r.error);
      r.readAsText(file, 'utf-8');
    });
  };

  /* ---------------------------------------------------------
     Persistência: IndexedDB + LocalStorage + Nuvem Supabase
     --------------------------------------------------------- */
  const STORAGE_KEY = 'agrogestao_state_v1';
  App.STORAGE_KEY = STORAGE_KEY;
  const DB = (App.db = {
    _db: null,
    _opening: null,
    open: function () {
      const self = this;
      if (self._db) return Promise.resolve(self._db);
      if (self._opening) return self._opening;
      self._opening = new Promise(function (resolve, reject) {
        if (!('indexedDB' in window)) return reject(new Error('IndexedDB indisponível'));
        let req;
        try { req = indexedDB.open('agrogestao_db', 1); } catch (e) { return reject(e); }
        req.onupgradeneeded = function () {
          const db = req.result;
          if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
        };
        req.onsuccess = function () { self._db = req.result; resolve(self._db); };
        req.onerror = function () { reject(req.error || new Error('Falha ao abrir IndexedDB')); };
      }).catch(function (e) { self._opening = null; throw e; });
      return self._opening;
    },
    get: function (key) {
      return this.open().then(function (db) {
        return new Promise(function (resolve, reject) {
          const tx = db.transaction('kv', 'readonly');
          const req = tx.objectStore('kv').get(key);
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        });
      });
    },
    set: function (key, value) {
      return this.open().then(function (db) {
        return new Promise(function (resolve, reject) {
          const tx = db.transaction('kv', 'readwrite');
          tx.objectStore('kv').put(value, key);
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => reject(tx.error);
        });
      });
    }
  });

  App.emptyState = function (config) {
    return {
      meta: { version: 1, seeded: false, criadoEm: U.nowISO(), atualizadoEm: U.nowISO() },
      config: Object.assign({
        fazenda: 'Minha Propriedade',
        responsavel: '',
        geminiKey: '',
        geminiModel: 'gemini-2.5-flash',
        cotacaoPadrao: 0,
        funrural: 1.5,
        safraAtual: U.safraSugerida(),
        supabaseUrl: '',
        supabaseKey: '',
        supabaseFazendaId: 'fazenda-principal'
      }, config || {}),
      talhoes: [],
      cultivos: [],
      produtos: [],
      operacoes: [],
      notas: [],
      movimentos: [],
      colheitas: [],
      retiradas: [],
      financeiro: []
    };
  };

  App.normalizeState = function (s) {
    const d = App.emptyState();
    const out = Object.assign({}, d, s || {});
    out.meta = Object.assign({}, d.meta, (s && s.meta) || {});
    out.config = Object.assign({}, d.config, (s && s.config) || {});
    out.config.supabaseFazendaId = out.config.supabaseFazendaId || 'fazenda-principal';
    ['talhoes', 'cultivos', 'produtos', 'operacoes', 'notas', 'movimentos', 'colheitas', 'retiradas', 'financeiro'].forEach(function (k) {
      if (!Array.isArray(out[k])) out[k] = [];
    });
    return out;
  };

  /* ---------------------------------------------------------
     Sincronização em Nuvem (Supabase)
     --------------------------------------------------------- */
  const CLOUD_META_KEY = 'agrogestao_cloud_meta_v1';
  const SQL_TABELA = [
    'CREATE TABLE IF NOT EXISTS public.agro_sync (',
    '  fazenda_id text PRIMARY KEY,',
    '  dados jsonb NOT NULL,',
    '  updated_at timestamptz NOT NULL DEFAULT now()',
    ');',
    '',
    'ALTER TABLE public.agro_sync ENABLE ROW LEVEL SECURITY;',
    '',
    'DROP POLICY IF EXISTS "Acesso livre agro_sync" ON public.agro_sync;',
    'CREATE POLICY "Acesso livre agro_sync" ON public.agro_sync',
    '  FOR ALL TO anon, authenticated',
    '  USING (true)',
    '  WITH CHECK (true);'
  ].join('\n');

  function readCloudMeta() {
    try { return JSON.parse(localStorage.getItem(CLOUD_META_KEY) || '{}') || {}; } catch (e) { return {}; }
  }
  function writeCloudMeta(patch) {
    try {
      const cur = Object.assign(readCloudMeta(), patch || {});
      localStorage.setItem(CLOUD_META_KEY, JSON.stringify(cur));
    } catch (e) { /* ignore */ }
  }

  const cloud = (App.cloud = {
    _client: null,
    _clientSig: '',
    _pushTimer: null,
    _syncing: false,
    status: 'idle',
    lastSync: readCloudMeta().lastSync || '',
    lastError: '',
    dirty: !!readCloudMeta().dirty,
    sql: SQL_TABELA,

    isConfigured: function () {
      const cfg = App.state && App.state.config;
      return !!(cfg && (cfg.supabaseUrl || '').trim() && (cfg.supabaseKey || '').trim() && (cfg.supabaseFazendaId || '').trim());
    },

    resetClient: function () {
      this._client = null;
      this._clientSig = '';
    },

    getClient: function () {
      if (!this.isConfigured()) return null;
      if (!window.supabase || typeof window.supabase.createClient !== 'function') {
        throw new Error('Biblioteca do Supabase não carregada. Conecte-se à internet uma vez para carregar.');
      }
      const cfg = App.state.config;
      const url = cfg.supabaseUrl.trim().replace(/\/+$/, '');
      const key = cfg.supabaseKey.trim();
      const sig = url + '|' + key;
      if (!this._client || this._clientSig !== sig) {
        this._client = window.supabase.createClient(url, key, {
          auth: { persistSession: false, autoRefreshToken: false }
        });
        this._clientSig = sig;
      }
      return this._client;
    },

    updateNetBadge: function () {
      const el = document.getElementById('netStatus');
      if (!el) return;
      const online = navigator.onLine !== false;
      el.classList.toggle('offline', !online);
      if (!this.isConfigured()) {
        el.innerHTML = '<span class="dot"></span> ' + (online ? 'Offline-first · dados locais' : 'Sem internet · dados locais');
        return;
      }
      if (!online) {
        el.innerHTML = '<span class="dot"></span> Offline' + (this.dirty ? ' · aguardando sinal' : ' · dados locais');
        return;
      }
      if (this.status === 'sincronizando') {
        el.innerHTML = '<span class="dot"></span> Sincronizando nuvemâ€¦';
      } else if (this.status === 'erro') {
        el.innerHTML = '<span class="dot"></span> Nuvem com falha · salvo local';
      } else if (this.dirty) {
        el.innerHTML = '<span class="dot"></span> Enviando alterações…';
      } else {
        el.innerHTML = '<span class="dot"></span> Nuvem sincronizada';
      }
    },

    markDirty: function () {
      this.dirty = true;
      writeCloudMeta({ dirty: true });
      this.updateNetBadge();
    },

    schedulePush: function () {
      const self = this;
      if (!self.isConfigured()) return;
      self.markDirty();
      clearTimeout(self._pushTimer);
      self._pushTimer = setTimeout(function () {
        if (navigator.onLine !== false) {
          self.push({ silent: true });
        }
      }, 1500);
    },

    _sanitizedState: function () {
      const copy = JSON.parse(JSON.stringify(App.state));
      if (copy && copy.config) {
        copy.config.supabaseUrl = '';
        copy.config.supabaseKey = '';
      }
      return copy;
    },

    push: async function (opts) {
      opts = opts || {};
      if (!this.isConfigured()) return false;
      if (navigator.onLine === false) {
        this.markDirty();
        return false;
      }
      this.status = 'sincronizando';
      this.lastError = '';
      this.updateNetBadge();
      try {
        const sb = this.getClient();
        const fazendaId = App.state.config.supabaseFazendaId.trim();
        const now = (App.state.meta && App.state.meta.atualizadoEm) || U.nowISO();
        const res = await sb.from('agro_sync').upsert({
          fazenda_id: fazendaId,
          dados: this._sanitizedState(),
          updated_at: now
        }, { onConflict: 'fazenda_id' });
        if (res.error) throw new Error(res.error.message || 'Erro ao gravar no Supabase');
        this.dirty = false;
        this.status = 'ok';
        this.lastSync = U.nowISO();
        this.lastError = '';
        writeCloudMeta({ dirty: false, lastSync: this.lastSync });
        this.updateNetBadge();
        return true;
      } catch (err) {
        this.status = 'erro';
        this.lastError = err && err.message ? err.message : 'Falha ao enviar para o Supabase';
        this.updateNetBadge();
        if (!opts.silent) App.ui.toast(this.lastError, 'error');
        return false;
      }
    },

    pull: async function (opts) {
      opts = opts || {};
      if (!this.isConfigured()) return false;
      if (navigator.onLine === false) {
        if (!opts.silent) App.ui.toast('Sem internet no momento.', 'warn');
        return false;
      }
      this.status = 'sincronizando';
      this.lastError = '';
      this.updateNetBadge();
      try {
        const sb = this.getClient();
        const fazendaId = App.state.config.supabaseFazendaId.trim();
        const res = await sb.from('agro_sync').select('dados, updated_at').eq('fazenda_id', fazendaId).maybeSingle();
        if (res.error) throw new Error(res.error.message || 'Erro ao consultar o Supabase');
        if (!res.data || !res.data.dados) {
          this.status = 'ok';
          this.lastSync = U.nowISO();
          writeCloudMeta({ lastSync: this.lastSync });
          this.updateNetBadge();
          if (!opts.silent) App.ui.toast('Ainda não há dados salvos na nuvem para este código de fazenda.', 'info');
          return false;
        }
        const localCfg = Object.assign({}, App.state.config);
        const incoming = App.normalizeState(res.data.dados);
        incoming.config.supabaseUrl = localCfg.supabaseUrl;
        incoming.config.supabaseKey = localCfg.supabaseKey;
        incoming.config.supabaseFazendaId = localCfg.supabaseFazendaId;
        if (localCfg.geminiKey && !incoming.config.geminiKey) {
          incoming.config.geminiKey = localCfg.geminiKey;
        }
        App.state = incoming;
        App.persist({ skipCloud: true });
        if (App.resetUiState) App.resetUiState();
        if (App.refreshTopbar) App.refreshTopbar();
        this.dirty = false;
        this.status = 'ok';
        this.lastSync = U.nowISO();
        this.lastError = '';
        writeCloudMeta({ dirty: false, lastSync: this.lastSync });
        this.updateNetBadge();
        return true;
      } catch (err) {
        this.status = 'erro';
        this.lastError = err && err.message ? err.message : 'Falha ao ler do Supabase';
        this.updateNetBadge();
        if (!opts.silent) App.ui.toast(this.lastError, 'error');
        return false;
      }
    },

    sync: async function (opts) {
      opts = opts || {};
      if (!this.isConfigured() || this._syncing) return false;
      if (navigator.onLine === false) {
        this.updateNetBadge();
        return false;
      }
      this._syncing = true;
      this.status = 'sincronizando';
      this.lastError = '';
      this.updateNetBadge();
      try {
        const sb = this.getClient();
        const fazendaId = App.state.config.supabaseFazendaId.trim();
        const res = await sb.from('agro_sync').select('dados, updated_at').eq('fazenda_id', fazendaId).maybeSingle();
        if (res.error) throw new Error(res.error.message || 'Erro ao conectar no Supabase');

        if (!res.data || !res.data.dados) {
          const pushed = await this.push({ silent: true });
          if (pushed && !opts.silent) App.ui.toast('Conectado! Base inicial enviada para a nuvem.');
          return pushed;
        }

        const remoteTime = Date.parse(res.data.updated_at || (res.data.dados.meta && res.data.dados.meta.atualizadoEm) || 0) || 0;
        const localTime = Date.parse((App.state.meta && App.state.meta.atualizadoEm) || 0) || 0;
        const localIsSeed = !!(App.state.meta && App.state.meta.seeded);
        const remoteIsSeed = !!(res.data.dados.meta && res.data.dados.meta.seeded);

        if (this.dirty && localTime >= remoteTime && !localIsSeed) {
          const okPush = await this.push({ silent: true });
          if (okPush && !opts.silent) App.ui.toast('Alterações locais enviadas para a nuvem.');
          return okPush;
        }

        if ((localIsSeed && !remoteIsSeed) || remoteTime > localTime) {
          const localCfg = Object.assign({}, App.state.config);
          const incoming = App.normalizeState(res.data.dados);
          incoming.config.supabaseUrl = localCfg.supabaseUrl;
          incoming.config.supabaseKey = localCfg.supabaseKey;
          incoming.config.supabaseFazendaId = localCfg.supabaseFazendaId;
          if (localCfg.geminiKey && !incoming.config.geminiKey) {
            incoming.config.geminiKey = localCfg.geminiKey;
          }
          App.state = incoming;
          App.persist({ skipCloud: true });
          if (App.resetUiState) App.resetUiState();
          if (App.refreshTopbar) App.refreshTopbar();
          App.refresh();
          this.dirty = false;
          this.status = 'ok';
          this.lastSync = U.nowISO();
          writeCloudMeta({ dirty: false, lastSync: this.lastSync });
          this.updateNetBadge();
          if (!opts.silent) App.ui.toast('Dados atualizados a partir da nuvem.');
          return true;
        }

        if (localTime > remoteTime && !localIsSeed) {
          const okPush2 = await this.push({ silent: true });
          if (okPush2 && !opts.silent) App.ui.toast('Sincronizado com a nuvem.');
          return okPush2;
        }

        this.dirty = false;
        this.status = 'ok';
        this.lastSync = U.nowISO();
        writeCloudMeta({ dirty: false, lastSync: this.lastSync });
        this.updateNetBadge();
        if (!opts.silent) App.ui.toast('Tudo já está sincronizado com a nuvem.');
        return true;
      } catch (err) {
        this.status = 'erro';
        this.lastError = err && err.message ? err.message : 'Falha na sincronização';
        this.updateNetBadge();
        if (!opts.silent) App.ui.toast(this.lastError, 'error');
        return false;
      } finally {
        this._syncing = false;
      }
    }
  });

  window.addEventListener('online', function () {
    if (cloud.isConfigured() && cloud.dirty) {
      cloud.push({ silent: true });
    }
  });

  App.saveTimer = null;
  App.persist = function (opts) {
    opts = opts || {};
    if (!App.state) return;
    App.state.meta = App.state.meta || {};
    if (!opts.skipCloud) {
      App.state.meta.atualizadoEm = U.nowISO();
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(App.state));
    } catch (e) {
      console.warn('LocalStorage indisponível', e);
    }
    clearTimeout(App.saveTimer);
    App.saveTimer = setTimeout(function () {
      DB.set('state', App.state).catch(function (e) { console.warn('IndexedDB indisponível', e); });
    }, 180);
    if (!opts.skipCloud && cloud.isConfigured()) {
      cloud.schedulePush();
    }
  };

  App.loadState = function () {
    return new Promise(function (resolve) {
      let fromLS = null;
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) fromLS = JSON.parse(raw);
      } catch (e) { fromLS = null; }
      if (fromLS) return resolve(App.normalizeState(fromLS));
      DB.get('state').then(function (idbState) {
        if (idbState) return resolve(App.normalizeState(idbState));
        resolve(null);
      }).catch(function () { resolve(null); });
    });
  };

  /* ---------------------------------------------------------
     Cálculos / regras de negócio
     --------------------------------------------------------- */
  const C = (App.calc = {});
  C.get = function (collection, id) {
    return (App.state[collection] || []).find(function (x) { return x.id === id; }) || null;
  };
  C.talhao = (id) => C.get('talhoes', id);
  C.cultivo = (id) => C.get('cultivos', id);
  C.produto = (id) => C.get('produtos', id);
  C.safras = function () {
    const set = {};
    App.state.cultivos.forEach((c) => { if (c.safra) set[c.safra] = 1; });
    App.state.retiradas.forEach((r) => { if (r.safra) set[r.safra] = 1; });
    App.state.financeiro.forEach((f) => { if (f.safra) set[f.safra] = 1; });
    App.state.notas.forEach((n) => { if (n.safra) set[n.safra] = 1; });
    if (App.state.config.safraAtual) set[App.state.config.safraAtual] = 1;
    return Object.keys(set).sort().reverse();
  };
  C.culturas = function () {
    const set = {};
    App.state.cultivos.forEach((c) => { if (c.cultura) set[c.cultura] = 1; });
    App.state.retiradas.forEach((r) => { if (r.cultura) set[r.cultura] = 1; });
    return Object.keys(set).sort();
  };
  C.cultivosFiltrados = function (f) {
    f = f || App.filters;
    return App.state.cultivos.filter(function (c) {
      return (!f.safra || c.safra === f.safra) && (!f.cultura || c.cultura === f.cultura) && (!f.cultivo || c.id === f.cultivo);
    });
  };
  C.cultivoNome = function (c) {
    if (!c) return '—';
    const t = C.talhao(c.talhaoId);
    return (t ? t.nome : 'Talhão removido') + ' · ' + c.cultura + ' · ' + c.safra;
  };
  C.cultivoOpcao = function (c) {
    const t = C.talhao(c.talhaoId);
    return c.safra + ' · ' + (t ? t.nome : '?') + ' · ' + c.cultura + ' (' + U.fmt(c.area, 2) + ' ha)';
  };
  C.cultivoOptions = function (filter) {
    let list = App.state.cultivos.slice();
    if (filter && filter.safra) list = list.filter((c) => c.safra === filter.safra);
    return list.sort(function (a, b) {
      const sa = String(a.safra), sb = String(b.safra);
      if (sa !== sb) return sb.localeCompare(sa);
      return String(a.cultura).localeCompare(String(b.cultura));
    });
  };
  C.areaCultivo = function (cultivoId) {
    const c = C.cultivo(cultivoId);
    return c ? U.num(c.area) : 0;
  };
  C.areaDisponivelTalhao = function (talhaoId, safra) {
    const t = C.talhao(talhaoId);
    if (!t) return 0;
    const usado = U.sum(App.state.cultivos.filter((c) => c.talhaoId === talhaoId && c.safra === safra), 'area');
    return U.num(t.area) - usado;
  };
  C.opcoesProdutos = function () {
    return App.state.produtos.slice().sort(function (a, b) { return String(a.nome).localeCompare(String(b.nome)); });
  };
  C.estoqueProduto = function (produtoId) {
    let saldo = 0, entQty = 0, entValor = 0, saidas = 0;
    App.state.movimentos.forEach(function (m) {
      if (m.produtoId !== produtoId) return;
      const q = U.num(m.qtd);
      if (m.tipo === 'entrada') {
        saldo += q; entQty += q;
        entValor += (m.valorTotal !== undefined && m.valorTotal !== null && m.valorTotal !== '') ? U.num(m.valorTotal) : q * U.num(m.valorUnit);
      } else if (m.tipo === 'saida' || m.tipo === 'saida_avulsa') {
        saldo -= q; saidas += q;
      } else if (m.tipo === 'ajuste') {
        saldo += q;
      }
    });
    const p = C.produto(produtoId);
    const custoMedio = entQty > 0 ? entValor / entQty : (p ? U.num(p.custoMedio) : 0);
    return { saldo: saldo, custoMedio: custoMedio, entradas: entQty, saidas: saidas, valor: saldo * custoMedio };
  };
  C.embalagensRestantes = function (saldo, produto) {
    if (!produto) return null;
    const vol = U.num(produto.volumeEmb);
    if (vol <= 0) return null;
    return saldo / vol;
  };
  C.areaDisponivelProduto = function (saldo, produto) {
    if (!produto) return null;
    const dose = U.num(produto.dosePadrao);
    if (dose <= 0) return null;
    return saldo / dose;
  };
  C.dosePorHa = function (qtdBase, area) {
    return U.num(area) > 0 ? U.num(qtdBase) / U.num(area) : 0;
  };
  C.movimentosProduto = function (produtoId) {
    return App.state.movimentos.filter((m) => m.produtoId === produtoId).sort(U.byDateDesc);
  };
  C.custoTotalEstoque = function () {
    return App.state.produtos.reduce(function (acc, p) { return acc + Math.max(0, C.estoqueProduto(p.id).valor); }, 0);
  };
  C.produtosZerados = function () {
    return App.state.produtos.filter((p) => C.estoqueProduto(p.id).saldo <= 0.0001).length;
  };
  C.saldoArmazem = function () {
    const map = {};
    function key(safra, cultura, local) { return [safra || '—', cultura || '—', local || '—'].join('|'); }
    App.state.colheitas.forEach(function (h) {
      const k = key(h.safra, h.cultura, h.local);
      map[k] = map[k] || { safra: h.safra, cultura: h.cultura, local: h.local, entregue: 0, faturado: 0 };
      map[k].entregue += U.num(h.sacasLiquidas);
    });
    App.state.retiradas.forEach(function (r) {
      const k = key(r.safra, r.cultura, r.local);
      map[k] = map[k] || { safra: r.safra, cultura: r.cultura, local: r.local, entregue: 0, faturado: 0 };
      map[k].faturado += U.num(r.sacas);
    });
    return Object.keys(map).map(function (k) {
      const o = map[k];
      o.saldo = o.entregue - o.faturado;
      return o;
    }).sort(function (a, b) {
      return String(b.safra).localeCompare(String(a.safra)) || String(a.cultura).localeCompare(String(b.cultura)) || String(a.local).localeCompare(String(b.local));
    });
  };
  C.saldoLocal = function (safra, cultura, local) {
    const row = C.saldoArmazem().find((x) => x.safra === safra && x.cultura === cultura && x.local === local);
    return row ? row.saldo : 0;
  };
  C.dashboard = function (f) {
    f = f || App.filters;
    const st = App.state;
    const cultivos = C.cultivosFiltrados(f);
    const rets = st.retiradas.filter(function (r) {
      return (!f.safra || r.safra === f.safra) && (!f.cultura || r.cultura === f.cultura);
    });
    const totSacasVendidas = U.sum(rets, 'sacas');
    const totBruto = U.sum(rets, 'valorBruto');
    const totLiquido = U.sum(rets, 'valorLiquido');
    const precoMedio = totSacasVendidas > 0 ? totBruto / totSacasVendidas : U.num(st.config.cotacaoPadrao);
    const funruralRate = totBruto > 0 ? Math.max(0, 1 - totLiquido / totBruto) : U.num(st.config.funrural) / 100;

    const rows = cultivos.map(function (c) {
      const ops = st.operacoes.filter((o) => o.cultivoId === c.id);
      const custoInsumos = U.sum(ops, 'custoInsumos');
      const custoOutrosOp = U.sum(ops, 'custoOutros');
      const finCultivo = st.financeiro.filter(function (e) {
        return e.cultivoId === c.id && e.tipo === 'pagar' && e.categoria !== 'Insumos';
      });
      const custoOutros = custoOutrosOp + U.sum(finCultivo, 'valor');
      const custoTotal = custoInsumos + custoOutros;
      const area = U.num(c.area);
      const colhs = st.colheitas.filter((h) => h.cultivoId === c.id);
      const sacas = U.sum(colhs, 'sacasLiquidas');
      const produtividade = area > 0 ? sacas / area : 0;
      const custoHa = area > 0 ? custoTotal / area : 0;
      const custoScHa = precoMedio > 0 ? custoHa / precoMedio : 0;
      return {
        cultivo: c,
        talhao: C.talhao(c.talhaoId),
        safra: c.safra,
        cultura: c.cultura,
        area: area,
        custoInsumos: custoInsumos,
        custoOutros: custoOutros,
        custoTotal: custoTotal,
        custoHa: custoHa,
        custoScHa: custoScHa,
        sacas: sacas,
        produtividade: produtividade,
        faturamentoBruto: 0,
        faturamentoLiquido: 0,
        rentabilidade: 0,
        rentHa: 0
      };
    });

    const totalProduzido = U.sum(rows, 'sacas');
    rows.forEach(function (r) {
      const share = totalProduzido > 0 ? r.sacas / totalProduzido : 0;
      r.faturamentoBruto = totBruto * share;
      r.faturamentoLiquido = totLiquido * share;
      r.rentabilidade = r.faturamentoLiquido - r.custoTotal;
      r.rentHa = r.area > 0 ? r.rentabilidade / r.area : 0;
    });

    const gerais = f.cultivo ? [] : st.financeiro.filter(function (e) {
      return e.tipo === 'pagar' && e.categoria !== 'Insumos' && !e.cultivoId && (!f.safra || e.safra === f.safra);
    });
    const custoOutrosGerais = U.sum(gerais, 'valor');

    const area = U.sum(rows, 'area');
    const custoInsumos = U.sum(rows, 'custoInsumos');
    const custoOutros = U.sum(rows, 'custoOutros') + custoOutrosGerais;
    const custoTotal = custoInsumos + custoOutros;
    const sacas = U.sum(rows, 'sacas');
    const produtividade = area > 0 ? sacas / area : 0;
    const custoHa = area > 0 ? custoTotal / area : 0;
    const cotacaoMedia = precoMedio;
    const custoScHa = cotacaoMedia > 0 ? custoHa / cotacaoMedia : 0;

    const porCultura = {};
    rows.forEach(function (r) {
      const k = r.cultura || '—';
      porCultura[k] = porCultura[k] || { cultura: k, area: 0, custo: 0, insumos: 0, outros: 0, sacas: 0, faturamento: 0, rentabilidade: 0 };
      const x = porCultura[k];
      x.area += r.area; x.custo += r.custoTotal; x.insumos += r.custoInsumos; x.outros += r.custoOutros;
      x.sacas += r.sacas; x.faturamento += r.faturamentoLiquido; x.rentabilidade += r.rentabilidade;
    });

    return {
      rows: rows,
      culturas: Object.keys(porCultura).map((k) => porCultura[k]),
      gerais: custoOutrosGerais,
      totals: {
        area: area,
        custoInsumos: custoInsumos,
        custoOutros: custoOutros,
        custoTotal: custoTotal,
        custoHa: custoHa,
        custoScHa: custoScHa,
        produtividade: produtividade,
        sacas: sacas,
        faturamentoBruto: totBruto,
        faturamentoLiquido: totLiquido,
        rentabilidade: totLiquido - custoTotal,
        rentHa: area > 0 ? (totLiquido - custoTotal) / area : 0,
        cotacaoMedia: cotacaoMedia,
        funruralRate: funruralRate,
        sacasVendidas: totSacasVendidas,
        cultivos: rows.length
      }
    };
  };
  C.financeiroResumo = function (f) {
    f = f || {};
    const list = App.state.financeiro.filter(function (e) {
      return (!f.safra || e.safra === f.safra) && (!f.fonte || e.fonte === f.fonte);
    });
    const pagar = list.filter((e) => e.tipo === 'pagar');
    const receber = list.filter((e) => e.tipo === 'receber');
    const pago = U.sum(pagar.filter((e) => e.status === 'Pago' || e.status === 'Acertado'), 'valor');
    const pendente = U.sum(pagar.filter((e) => e.status === 'Pendente'), 'valor');
    const aReceber = U.sum(receber.filter((e) => e.status !== 'Pago' && e.status !== 'Acertado'), 'valor');
    const recebido = U.sum(receber.filter((e) => e.status === 'Pago' || e.status === 'Acertado'), 'valor');
    const acertos = list.filter(function (e) {
      return e.tipo === 'receber' && (e.categoria === 'Acerto com Terceiros' || e.categoria === 'Venda de Produto') && e.status !== 'Acertado';
    });
    const fontes = {};
    list.forEach(function (e) {
      const k = e.fonte || 'Outro';
      fontes[k] = fontes[k] || { fonte: k, pago: 0, pendente: 0, receber: 0, total: 0 };
      const row = fontes[k];
      if (e.tipo === 'pagar') {
        row.total += U.num(e.valor);
        if (e.status === 'Pendente') row.pendente += U.num(e.valor); else row.pago += U.num(e.valor);
      } else {
        if (e.status === 'Pago' || e.status === 'Acertado') row.pago += U.num(e.valor); else row.receber += U.num(e.valor);
      }
    });
    return {
      list: list,
      pago: pago + recebido,
      pagoDespesas: pago,
      recebido: recebido,
      pendente: pendente,
      aReceber: aReceber,
      acertos: acertos,
      acertosTotal: U.sum(acertos, 'valor'),
      fontes: Object.keys(fontes).map((k) => fontes[k]).sort((a, b) => (b.pago + b.pendente) - (a.pago + a.pendente))
    };
  };
  C.produtividadeCultivo = function (cultivoId) {
    const c = C.cultivo(cultivoId);
    if (!c) return { sacas: 0, produtividade: 0 };
    const sacas = U.sum(App.state.colheitas.filter((h) => h.cultivoId === cultivoId), 'sacasLiquidas');
    return { sacas: sacas, produtividade: U.num(c.area) > 0 ? sacas / U.num(c.area) : 0 };
  };

  /* ---------------------------------------------------------
     UI helpers (modal, toast, confirm, loading)
     --------------------------------------------------------- */
  const ui = (App.ui = {});
  ui.modal = function (opts) {
    opts = opts || {};
    ui.closeModal();
    const overlay = document.createElement('div');
    overlay.className = 'modal-backdrop';
    const wide = opts.xl ? 'modal-xl' : opts.wide ? 'modal-lg' : '';
    overlay.innerHTML =
      '<div class="modal ' + wide + '" role="dialog" aria-modal="true" aria-label="' + U.esc(opts.title || 'Janela') + '">' +
        '<div class="modal-head">' +
          '<div><h3>' + U.esc(opts.title || '') + '</h3>' + (opts.subtitle ? '<p>' + U.esc(opts.subtitle) + '</p>' : '') + '</div>' +
          '<button type="button" class="modal-close" data-close aria-label="Fechar">' + U.icon('x') + '</button>' +
        '</div>' +
        '<div class="modal-body">' + (opts.body || '') + '</div>' +
        (opts.footer ? '<div class="modal-foot">' + opts.footer + '</div>' : '') +
      '</div>';
    document.getElementById('modalRoot').appendChild(overlay);
    document.body.classList.add('modal-open');
    let closed = false;
    function close() {
      if (closed) return;
      closed = true;
      document.removeEventListener('keydown', onKey);
      if (overlay.parentNode) overlay.remove();
      if (!document.querySelector('.modal-backdrop')) document.body.classList.remove('modal-open');
      if (typeof opts.onClose === 'function') opts.onClose();
    }
    function onKey(e) { if (e.key === 'Escape') close(); }
    document.addEventListener('keydown', onKey);
    overlay.querySelectorAll('[data-close]').forEach(function (b) { b.addEventListener('click', close); });
    if (opts.closeOnBackdrop !== false) {
      overlay.addEventListener('mousedown', function (e) { if (e.target === overlay) close(); });
    }
    overlay._close = close;
    overlay._el = overlay.querySelector('.modal');
    if (typeof opts.onMount === 'function') opts.onMount(overlay, close);
    setTimeout(function () {
      const first = overlay.querySelector('.modal-body input:not([type=hidden]), .modal-body textarea, .modal-body select');
      if (first) { try { first.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
    }, 120);
    return overlay;
  };
  ui.closeModal = function () {
    document.querySelectorAll('.modal-backdrop').forEach(function (el) {
      if (el._close) el._close(); else el.remove();
    });
    document.body.classList.remove('modal-open');
  };
  ui.confirm = function (opts) {
    opts = opts || {};
    return new Promise(function (resolve) {
      let done = false;
      const finish = function (val) { if (done) return; done = true; resolve(val); };
      ui.modal({
        title: opts.title || 'Confirmar ação',
        body: '<div class="notice ' + (opts.danger ? 'notice-warn' : 'notice-info') + '">' + U.icon(opts.danger ? 'trash' : 'check') + '<div>' + (opts.message || 'Tem certeza?') + '</div></div>',
        footer: '<button type="button" class="btn btn-outline" data-close>Cancelar</button>' +
          '<button type="button" class="btn ' + (opts.danger ? 'btn-danger' : 'btn-primary') + '" data-confirm>' + U.esc(opts.confirmText || 'Confirmar') + '</button>',
        onMount: function (ov, close) {
          ov.querySelector('[data-confirm]').addEventListener('click', function () { finish(true); close(); });
          ov.addEventListener('click', function (e) { if (e.target.closest('[data-close]')) finish(false); });
        },
        onClose: function () { finish(false); }
      });
    });
  };
  ui.toast = function (message, type) {
    const root = document.getElementById('toastRoot');
    const el = document.createElement('div');
    el.className = 'toast ' + (type || 'success');
    el.innerHTML = U.icon(type === 'error' ? 'x' : type === 'warn' ? 'sun' : type === 'info' ? 'cloud' : 'check') + '<div>' + U.esc(message) + '</div>';
    root.appendChild(el);
    setTimeout(function () {
      el.style.transition = 'opacity .25s, transform .25s';
      el.style.opacity = '0';
      el.style.transform = 'translateY(6px)';
      setTimeout(function () { el.remove(); }, 280);
    }, type === 'error' ? 6000 : 4200);
  };
  ui.loading = function (show, text) {
    const el = document.getElementById('loadingOverlay');
    if (!el) return;
    document.getElementById('loadingText').textContent = text || 'Processando…';
    el.classList.toggle('hidden', !show);
  };
  ui.pageHead = function (eyebrow, title, sub, actions) {
    return '<div class="page-head"><div><div class="eyebrow">' + U.esc(eyebrow) + '</div><h1 class="page-title">' + U.esc(title) + '</h1>' +
      (sub ? '<p class="page-sub">' + sub + '</p>' : '') + '</div>' +
      (actions ? '<div class="page-actions">' + actions + '</div>' : '') + '</div>';
  };
  ui.empty = function (title, text, actionHtml, icon) {
    return '<div class="empty-state"><div class="empty-icon">' + U.icon(icon || 'leaf') + '</div><h3>' + U.esc(title) + '</h3><p>' + U.esc(text || '') + '</p>' + (actionHtml || '') + '</div>';
  };
  ui.cardEmpty = function (title, text, actionHtml, icon) {
    return '<div class="card">' + ui.empty(title, text, actionHtml, icon) + '</div>';
  };
  ui.field = function (label, inputHtml, hint) {
    return '<label class="field"><span class="label">' + label + '</span>' + inputHtml + (hint ? '<span class="hint">' + hint + '</span>' : '') + '</label>';
  };
  ui.totalSacasFmt = function (v) { return U.fmt(v, 1) + ' sc'; };
  ui.dash = function (v) { return v === null || v === undefined || v === '' ? '<span class="text-muted">—</span>' : U.esc(v); };

  /* ---------------------------------------------------------
     Backup JSON
     --------------------------------------------------------- */
  App.exportBackup = function () {
    const payload = {
      app: 'AgroGestão',
      version: 1,
      exportadoEm: U.nowISO(),
      state: App.state
    };
    const data = JSON.stringify(payload, null, 2);
    U.download('agrogestao-backup-' + U.today() + '.json', data, 'application/json;charset=utf-8');
    ui.toast('Backup exportado com sucesso.');
  };
  App.importBackup = function (file) {
    if (!file) return;
    U.readFileAsText(file).then(function (text) {
      let parsed;
      try { parsed = JSON.parse(text); } catch (e) { throw new Error('Arquivo JSON inválido.'); }
      const state = parsed && parsed.state ? parsed.state : parsed;
      if (!state || typeof state !== 'object' || !Array.isArray(state.talhoes)) {
        throw new Error('Este arquivo não parece ser um backup válido do AgroGestão.');
      }
      return ui.confirm({
        title: 'Importar backup',
        message: 'Isso vai <strong>substituir todos os dados atuais</strong> pelos dados do backup (' +
          (state.talhoes.length) + ' talhões, ' + (state.cultivos ? state.cultivos.length : 0) + ' cultivos). Deseja continuar?',
        confirmText: 'Substituir dados',
        danger: true
      }).then(function (ok) {
        if (!ok) return;
        App.state = App.normalizeState(state);
        App.persist();
        if (App.resetUiState) App.resetUiState();
        if (App.refreshTopbar) App.refreshTopbar();
        App.refresh();
        ui.toast('Backup importado.');
      });
    }).catch(function (e) {
      ui.toast(e.message || 'Falha ao importar backup.', 'error');
    });
  };

  document.addEventListener('DOMContentLoaded', function () {
    const backupInput = document.getElementById('backupInput');
    if (backupInput) {
      backupInput.addEventListener('change', function () {
        if (this.files && this.files[0]) App.importBackup(this.files[0]);
        this.value = '';
      });
    }
  });
})();