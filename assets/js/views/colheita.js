/* =========================================================
   AgroGestão — Colheita, armazém e faturamento de grãos (View)
   ========================================================= */
(function () {
  'use strict';
  const App = window.App;
  const U = App.util;
  const C = App.calc;

  const PRINCIPAIS = ['Soja', 'Milho', 'Trigo'];

  function normCult(c) {
    const s = String(c || '').trim().toLowerCase();
    if (!s) return '';
    if (s === 'soja' || s.indexOf('soja') === 0) return 'Soja';
    if (s === 'milho' || s.indexOf('milho') === 0) return 'Milho';
    if (s === 'trigo' || s.indexOf('trigo') === 0) return 'Trigo';
    return String(c || '').trim();
  }

  function isPrincipal(c) {
    return PRINCIPAIS.includes(normCult(c));
  }

  function tabAtiva() {
    return App.uiState.tabColheita || 'colheitas';
  }

  function getFilters() {
    App.uiState.colheitaFilters = App.uiState.colheitaFilters || { safra: '', cultura: '', outrosCultura: '', local: '' };
    if (App.uiState.colheitaFilters.outrosCultura === undefined) App.uiState.colheitaFilters.outrosCultura = '';
    return App.uiState.colheitaFilters;
  }

  function getSacas(h) {
    return U.num(h.sacasLiquidas !== undefined ? h.sacasLiquidas : h.sacas);
  }

  function getPeso(h) {
    return U.num(h.pesoBruto !== undefined ? h.pesoBruto : h.pesoKg);
  }

  function resolveCultura(h) {
    if (h.cultura) return normCult(h.cultura);
    const c = C.cultivo(h.cultivoId);
    return c ? normCult(c.cultura) : '';
  }

  function resolveSafra(h) {
    if (h.safra) return String(h.safra).trim();
    const c = C.cultivo(h.cultivoId);
    return c ? String(c.safra || '').trim() : '';
  }

  function listarRetiradas(st) {
    const map = new Map();
    (st.retiradas || []).forEach((r) => map.set(r.id, r));
    (st.vendas || []).forEach((v) => {
      if (!map.has(v.id)) map.set(v.id, v);
    });
    return Array.from(map.values()).sort(U.byDateDesc);
  }

  function calcularSaldos(colheitas, retiradas) {
    const grupos = {};
    function ensure(safra, cultura, local) {
      const s = safra || '—';
      const c = normCult(cultura) || '—';
      const l = local || '—';
      const key = s + '||' + c + '||' + l;
      if (!grupos[key]) {
        grupos[key] = { safra: s, cultura: c, local: l, entregue: 0, faturado: 0, saldo: 0, cargas: 0, vendas: 0 };
      }
      return grupos[key];
    }
    colheitas.forEach((h) => {
      const g = ensure(h._safra, h._cultura, h.local);
      g.entregue += h._sacas;
      g.cargas += 1;
    });
    retiradas.forEach((r) => {
      const g = ensure(r.safra, r.cultura, r.local);
      g.faturado += U.num(r.sacas);
      g.vendas += 1;
    });
    return Object.values(grupos).map((g) => {
      g.saldo = g.entregue - g.faturado;
      return g;
    }).sort((a, b) => (b.safra || '').localeCompare(a.safra || '') || (a.cultura || '').localeCompare(b.cultura || '') || (a.local || '').localeCompare(b.local || ''));
  }

  function matchCulturaFiltro(cult, f) {
    const cNorm = normCult(cult);
    if (!f.cultura) return true;
    if (f.cultura === '__OUTROS__') {
      if (isPrincipal(cNorm)) return false;
      if (f.outrosCultura) return cNorm === f.outrosCultura;
      return true;
    }
    return cNorm === f.cultura;
  }

  App.views.colheita = function () {
    const st = App.state;
    const f = getFilters();

    const allColheitas = (st.colheitas || []).map((h) => Object.assign({}, h, {
      _cultura: resolveCultura(h),
      _safra: resolveSafra(h),
      _sacas: getSacas(h),
      _peso: getPeso(h)
    })).sort(U.byDateDesc);

    const allRetiradas = listarRetiradas(st);
    const allArmazem = calcularSaldos(allColheitas, allRetiradas);

    const safrasOpts = Array.from(new Set([
      ...C.safras(),
      ...allColheitas.map((h) => h._safra),
      ...allRetiradas.map((r) => r.safra),
      ...(st.cultivos || []).map((c) => c.safra)
    ].map((s) => String(s || '').trim()).filter(Boolean)));
    if (f.safra && !safrasOpts.includes(f.safra)) f.safra = '';

    const culturasBase = Array.from(new Set([
      ...allColheitas.filter((h) => !f.safra || h._safra === f.safra).map((h) => h._cultura),
      ...allRetiradas.filter((r) => !f.safra || r.safra === f.safra).map((r) => normCult(r.cultura)),
      ...(st.cultivos || []).filter((c) => !f.safra || String(c.safra || '').trim() === f.safra).map((c) => normCult(c.cultura))
    ].filter(Boolean)));

    const outrasCulturasOpts = culturasBase.filter((c) => !isPrincipal(c));
    if (f.outrosCultura && !outrasCulturasOpts.includes(f.outrosCultura)) f.outrosCultura = '';
    if (f.cultura && f.cultura !== '__OUTROS__' && !culturasBase.includes(f.cultura)) f.cultura = '';
    if (f.cultura === '__OUTROS__' && !outrasCulturasOpts.length) {
      f.cultura = '';
      f.outrosCultura = '';
    }

    const locaisOpts = Array.from(new Set([
      ...allColheitas.filter((h) => (!f.safra || h._safra === f.safra) && matchCulturaFiltro(h._cultura, f)).map((h) => h.local),
      ...allRetiradas.filter((r) => (!f.safra || r.safra === f.safra) && matchCulturaFiltro(r.cultura, f)).map((r) => r.local)
    ].filter(Boolean)));
    if (f.local && !locaisOpts.includes(f.local)) f.local = '';

    const colheitas = allColheitas.filter((h) => (!f.safra || h._safra === f.safra) && matchCulturaFiltro(h._cultura, f) && (!f.local || h.local === f.local));
    const armazem = allArmazem.filter((r) => (!f.safra || r.safra === f.safra) && matchCulturaFiltro(r.cultura, f) && (!f.local || r.local === f.local));
    const retiradas = allRetiradas.filter((r) => (!f.safra || r.safra === f.safra) && matchCulturaFiltro(r.cultura, f) && (!f.local || r.local === f.local));

    const tab = tabAtiva();
    const totalSacas = colheitas.reduce((acc, h) => acc + h._sacas, 0);
    const saldoTotal = U.sum(armazem, 'saldo');
    const receita = U.sum(retiradas, 'valorLiquido');

    const cards =
      '<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-bottom:14px">' +
        '<button type="button" data-action="setColheitaTab" data-tab="colheitas" class="kpi ' + (tab === 'colheitas' ? 'highlight' : '') + '" style="text-align:left;cursor:pointer;transition:all .15s;' + (tab === 'colheitas' ? 'border:2px solid #0b3d2e;' : '') + '">' +
          '<div class="kpi-label">' + U.icon('wheat') + ' Colheitas</div>' +
          '<div class="kpi-value" style="font-size:21px">' + U.fmt(totalSacas, 1) + ' <small>sc</small></div>' +
          '<div class="kpi-foot">' + (colheitas.length ? colheitas.length + ' carga(s) no filtro' : 'Nenhuma carga no filtro') + '</div>' +
        '</button>' +
        '<button type="button" data-action="setColheitaTab" data-tab="armazem" class="kpi ' + (tab === 'armazem' ? 'lime' : '') + '" style="text-align:left;cursor:pointer;transition:all .15s;' + (tab === 'armazem' ? 'border:2px solid #0b3d2e;' : '') + '">' +
          '<div class="kpi-label">' + U.icon('box') + ' Armazém / saldo</div>' +
          '<div class="kpi-value" style="font-size:21px;' + (saldoTotal < -0.01 ? 'color:#dc2626;' : '') + '">' + U.fmt(saldoTotal, 1) + ' <small>sc</small></div>' +
          '<div class="kpi-foot">Disponível para faturar</div>' +
        '</button>' +
        '<button type="button" data-action="setColheitaTab" data-tab="faturamento" class="kpi ' + (tab === 'faturamento' ? 'highlight' : '') + '" style="text-align:left;cursor:pointer;transition:all .15s;' + (tab === 'faturamento' ? 'border:2px solid #0b3d2e;' : '') + '">' +
          '<div class="kpi-label">' + U.icon('wallet') + ' Faturamento</div>' +
          '<div class="kpi-value" style="font-size:21px">' + U.brl(receita) + '</div>' +
          '<div class="kpi-foot">' + U.fmt(U.sum(retiradas, 'sacas'), 1) + ' sc faturadas</div>' +
        '</button>' +
      '</div>';

    const abasPrincipais = PRINCIPAIS.map((c) => {
      const ativo = f.cultura === c;
      return '<button type="button" data-action="setColheitaCultura" data-cultura="' + U.esc(c) + '" class="btn btn-sm ' + (ativo ? 'btn-primary' : 'btn-outline') + '">' + U.esc(c) + '</button>';
    }).join('');

    const abaOutros = outrasCulturasOpts.length
      ? '<button type="button" data-action="setColheitaCultura" data-cultura="__OUTROS__" class="btn btn-sm ' + (f.cultura === '__OUTROS__' ? 'btn-primary' : 'btn-outline') + '">' +
          (f.cultura === '__OUTROS__' && f.outrosCultura ? 'Outros (' + U.esc(f.outrosCultura) + ')' : 'Outros') +
        '</button>'
      : '';

    const seletorOutros = (f.cultura === '__OUTROS__' && outrasCulturasOpts.length)
      ? '<select class="select" data-col-filter="outrosCultura" style="min-width:155px;height:36px"><option value="">Todas as outras</option>' +
          outrasCulturasOpts.map((c) => '<option value="' + U.esc(c) + '"' + (f.outrosCultura === c ? ' selected' : '') + '>' + U.esc(c) + '</option>').join('') +
        '</select>'
      : '';

    const abasCultura =
      '<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px">' +
        '<div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center">' +
          '<button type="button" data-action="setColheitaCultura" data-cultura="" class="btn btn-sm ' + (!f.cultura ? 'btn-primary' : 'btn-outline') + '">Todas as culturas</button>' +
          abasPrincipais +
          abaOutros +
          seletorOutros +
        '</div>' +
        '<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center">' +
          '<select class="select" data-col-filter="safra" style="min-width:155px;height:36px"><option value="">Todas as safras</option>' +
            safrasOpts.map((s) => '<option value="' + U.esc(s) + '"' + (f.safra === s ? ' selected' : '') + '>' + U.esc(s) + '</option>').join('') +
          '</select>' +
          '<select class="select" data-col-filter="local" style="min-width:165px;height:36px"><option value="">Todos os locais</option>' +
            locaisOpts.map((l) => '<option value="' + U.esc(l) + '"' + (f.local === l ? ' selected' : '') + '>' + U.esc(l) + '</option>').join('') +
          '</select>' +
          ((f.safra || f.cultura || f.local) ? '<button type="button" class="btn btn-outline btn-sm" data-action="limparColheitaFiltros" style="height:36px">Limpar</button>' : '') +
        '</div>' +
      '</div>';

    let conteudo = '';
    if (tab === 'colheitas') {
      conteudo = App.colheitaTabs.renderColheitas(colheitas, totalSacas);
    } else if (tab === 'armazem') {
      conteudo = App.colheitaTabs.renderArmazem(armazem, saldoTotal);
    } else {
      conteudo = App.colheitaTabs.renderFaturamento(retiradas, receita);
    }

    return App.ui.pageHead(
      'Da lavoura ao caixa',
      'Colheita e vendas',
      'Controle o que foi colhido, onde está armazenado e quanto já foi faturado — por cultura, safra e local.',
      '<button class="btn btn-outline" data-action="novoFaturamento">' + U.icon('wallet') + ' Faturar grãos</button>' +
      '<button class="btn btn-primary" data-action="novaColheita">' + U.icon('plus') + ' Nova colheita</button>'
    ) + cards + abasCultura + conteudo;
  };

  App.mount.colheita = function () {
    document.querySelectorAll('[data-col-filter]').forEach((sel) => {
      sel.addEventListener('change', function () {
        const f = getFilters();
        const key = sel.dataset.colFilter;
        f[key] = sel.value;
        if (key === 'safra') { f.local = ''; f.outrosCultura = ''; }
        if (key === 'outrosCultura') f.local = '';
        App.refresh();
      });
    });
  };

  App.actions.setColheitaTab = function (el) {
    App.uiState.tabColheita = el.dataset.tab;
    App.refresh();
  };
  App.actions.setColheitaCultura = function (el) {
    const f = getFilters();
    const prox = el.dataset.cultura || '';
    if (f.cultura !== prox) {
      f.cultura = prox;
      if (prox !== '__OUTROS__') f.outrosCultura = '';
      f.local = '';
    }
    App.refresh();
  };
  App.actions.limparColheitaFiltros = function () {
    App.uiState.colheitaFilters = { safra: '', cultura: '', outrosCultura: '', local: '' };
    App.refresh();
  };
  App.actions.novaColheita = function () {
    if (App.colheitaModals) App.colheitaModals.abrirColheita(null);
  };
  App.actions.editarColheita = function (el) {
    if (App.colheitaModals) App.colheitaModals.abrirColheita(el.dataset.id);
  };
  App.actions.excluirColheita = async function (el) {
    const h = App.state.colheitas.find((x) => x.id === el.dataset.id);
    if (!h) return;
    const ok = await App.ui.confirm({
      title: 'Excluir colheita',
      message: 'Excluir a colheita de <strong>' + U.fmt(getSacas(h), 1) + ' sc</strong> em ' + U.esc(h.local) + ' (' + U.fmtDate(h.data) + ')?',
      confirmText: 'Excluir',
      danger: true
    });
    if (!ok) return;
    App.state.colheitas = App.state.colheitas.filter((x) => x.id !== h.id);
    App.persist();
    App.refresh();
    App.ui.toast('Colheita excluída.');
  };
  App.actions.novoFaturamento = function (el) {
    if (App.colheitaModals) {
      App.colheitaModals.abrirFaturamento(null, el && el.dataset ? {
        safra: el.dataset.safra,
        cultura: el.dataset.cultura,
        local: el.dataset.local
      } : {});
    }
  };
  App.actions.editarRetirada = function (el) {
    if (App.colheitaModals) App.colheitaModals.abrirFaturamento(el.dataset.id);
  };
  App.actions.verObsFaturamento = function (el) {
    const lista = listarRetiradas(App.state);
    const r = lista.find((x) => x.id === el.dataset.id);
    if (!r || !App.colheitaModals || !App.colheitaModals.abrirObsFaturamento) return;
    App.colheitaModals.abrirObsFaturamento(r);
  };
  App.actions.excluirRetirada = async function (el) {
    const lista = listarRetiradas(App.state);
    const r = lista.find((x) => x.id === el.dataset.id);
    if (!r) return;
    const ok = await App.ui.confirm({
      title: 'Excluir faturamento',
      message: 'Excluir o faturamento de <strong>' + U.fmt(r.sacas, 1) + ' sc</strong> de ' + U.esc(r.cultura) + ' em ' + U.esc(r.local) + '?',
      confirmText: 'Excluir',
      danger: true
    });
    if (!ok) return;
    App.state.retiradas = (App.state.retiradas || []).filter((x) => x.id !== r.id);
    App.state.vendas = (App.state.vendas || []).filter((x) => x.id !== r.id);
    App.state.financeiro = (App.state.financeiro || []).filter((f) => !(f.refTipo === 'retirada' && f.refId === r.id));
    App.persist();
    App.refresh();
    App.ui.toast('Faturamento excluído.');
  };
})();
