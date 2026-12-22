/* =========================================================
   AgroGestão — Financeiro (Contas a pagar, Valor em caixa, Renda por cultivo)
   ========================================================= */
(function () {
  'use strict';
  const App = window.App;
  const U = App.util;
  const C = App.calc;

  const DESTINOS_CAIXA = ['Dinheiro físico', 'Itaú', 'Sicredi', 'Banco do Brasil'];
  const BENEFICIARIOS_CAIXA = ['Wellington', 'Cleidimar', 'Casa'];

  function filtro() {
    if (!App.uiState.finFiltro) {
      App.uiState.finFiltro = { safra: '', fonte: '', status: '' };
    }
    return App.uiState.finFiltro;
  }

  function abaAtiva() {
    return App.uiState.finAba || 'pagar';
  }

  function daysUntil(dateStr) {
    if (!dateStr) return null;
    const parts = String(dateStr).slice(0, 10).split('-');
    if (parts.length !== 3) return null;
    const alvo = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    const now = new Date();
    const hoje = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    return Math.round((alvo.getTime() - hoje.getTime()) / 86400000);
  }

  function alertaVencimento(entry) {
    if (!entry || entry.status === 'Pago' || entry.status === 'Acertado') {
      return '<span class="text-muted" style="font-size:11px">—</span>';
    }
    const dias = daysUntil(entry.vencimento || entry.data);
    if (dias === null || Number.isNaN(dias)) {
      return '<span class="text-muted" style="font-size:11px">Sem venc.</span>';
    }
    if (dias <= 0) {
      return '<span title="Vencido (' + Math.abs(dias) + 'd)" style="display:inline-flex;align-items:center;gap:5px;padding:2px 8px;border-radius:999px;background:#fef2f2;color:#dc2626;font-weight:700;font-size:11px">▲! Vencido</span>';
    }
    if (dias <= 7) {
      return '<span title="Vence em ' + dias + ' dia(s)" style="display:inline-flex;align-items:center;gap:5px;padding:2px 8px;border-radius:999px;background:#fff7ed;color:#ea580c;font-weight:700;font-size:11px">▲! ' + dias + 'd</span>';
    }
    if (dias <= 30) {
      return '<span title="Vence em ' + dias + ' dia(s)" style="display:inline-flex;align-items:center;gap:5px;padding:2px 8px;border-radius:999px;background:#fefce8;color:#ca8a04;font-weight:700;font-size:11px">▲! ' + dias + 'd</span>';
    }
    return '<span style="color:#475569;font-size:11px">Em ' + dias + 'd</span>';
  }

  function listarRetiradasUnificadas(st) {
    const map = new Map();
    (st.retiradas || []).forEach((r) => map.set(r.id, r));
    (st.vendas || []).forEach((v) => {
      if (!map.has(v.id)) map.set(v.id, v);
    });
    return Array.from(map.values()).sort(U.byDateDesc);
  }

  function coletarFontesUsadas(st) {
    const set = new Set();
    (st.financeiro || []).forEach((e) => {
      const fn = String(e.fonte || '').trim();
      if (fn) set.add(fn);
    });
    listarRetiradasUnificadas(st).forEach((r) => {
      const fn = String(r.fonte || '').trim();
      if (fn) set.add(fn);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }

  function encontrarNotaDaConta(entry) {
    const notas = App.state.notas || [];
    if (!notas.length || !entry) return null;

    if (entry.refId) {
      const byId = notas.find((n) => n.id === entry.refId);
      if (byId) return byId;
    }

    const desc = String(entry.descricao || '');
    const mNf = desc.match(/NF\s*(?:n[º°o.]*\s*)?([0-9A-Za-z/-]+)/i);
    const numNf = mNf && mNf[1] && !/^s\/?n$/i.test(mNf[1]) ? mNf[1].replace(/^0+/, '') : '';
    const dataRef = String(entry.data || '').slice(0, 10);

    if (numNf) {
      const cands = notas.filter((n) => String(n.numero || '').trim().replace(/^0+/, '') === numNf);
      if (cands.length === 1) return cands[0];
      if (cands.length > 1) {
        const exato = cands.find((n) => String(n.data || '').slice(0, 10) === dataRef);
        return exato || cands[0];
      }
    }

    if (dataRef && U.num(entry.valor) > 0) {
      const porDataValor = notas.find((n) =>
        String(n.data || '').slice(0, 10) === dataRef &&
        Math.abs(U.num(n.total) - U.num(entry.valor)) < 0.05
      );
      if (porDataValor) return porDataValor;
    }

    return null;
  }

  function fmtCustoUnitNota(custo, unidade) {
    if (unidade === 'sem') {
      return U.brl(U.num(custo) * 1000) + '/mil sem';
    }
    return U.brl(custo) + '/' + U.unitLabel(unidade);
  }

  function abrirDetalheNotaModal(nota) {
    if (!nota) {
      App.ui.toast('Nota fiscal não encontrada no histórico de Compras.', 'warn');
      return;
    }
    const itens = nota.itens || [];
    App.ui.modal({
      title: 'Nota Fiscal ' + (nota.numero ? 'Nº ' + nota.numero : 'S/N') + ' — ' + (nota.fornecedor || 'Fornecedor'),
      subtitle: 'Emissão: ' + U.fmtDate(nota.data) +
        (nota.vencimento ? ' · Vencimento: ' + U.fmtDate(nota.vencimento) : '') +
        (nota.fonte ? ' · Fonte: ' + nota.fonte : ''),
      wide: true,
      body:
        '<div class="table-wrap"><table class="data">' +
          '<thead><tr><th>Produto</th><th>Embalagem</th><th class="num">Qtd.</th><th class="num">Unitário</th><th class="num">Total</th></tr></thead>' +
          '<tbody>' +
            itens.map(function (it) {
              const unit = it.unidade || 'un';
              const qtdTxt = unit === 'sem'
                ? (U.fmt(it.qtdTotal, 0) + ' sem')
                : (U.fmtQty(it.qtdTotal) + ' ' + U.unitLabel(unit));
              const embTxt = (it.embalagem || 'UN') + ' · ' +
                (unit === 'sem' ? (U.fmt(it.volumeEmb, 0) + ' sem') : (U.fmt(it.volumeEmb, 2) + ' ' + U.unitLabel(unit)));
              return '<tr>' +
                '<td><strong>' + U.esc(it.nome) + '</strong>' + (it.ativos ? '<div class="text-muted" style="font-size:11px">' + U.esc(it.ativos) + '</div>' : '') + '</td>' +
                '<td class="nowrap">' + U.esc(embTxt) + '</td>' +
                '<td class="num nowrap">' + U.esc(qtdTxt) + '</td>' +
                '<td class="num nowrap">' + U.esc(fmtCustoUnitNota(it.valorUnit, unit)) + '</td>' +
                '<td class="num nowrap"><strong>' + U.brl(it.valorTotal) + '</strong></td>' +
              '</tr>';
            }).join('') +
          '</tbody>' +
        '</table></div>' +
        (nota.obs ? '<div class="notice notice-slate mt-3">' + U.esc(nota.obs) + '</div>' : ''),
      footer:
        '<div class="total">Total da nota <strong>' + U.brl(nota.total) + '</strong></div>' +
        '<button type="button" class="btn btn-outline" id="btnIrParaComprasFin">' + U.icon('arrow', 'icon-sm') + ' Ir para Compras</button>' +
        '<button type="button" class="btn btn-primary" data-close>Fechar</button>',
      onMount: function (ov, close) {
        const btn = ov.querySelector('#btnIrParaComprasFin');
        if (btn) {
          btn.addEventListener('click', function () {
            if (typeof close === 'function') close();
            document.querySelectorAll('.modal-overlay').forEach((el) => el.remove());
            if (typeof App.go === 'function') {
              App.go('compras');
            } else if (typeof App.navigate === 'function') {
              App.navigate('compras');
            } else if (App.router && typeof App.router.go === 'function') {
              App.router.go('compras');
            } else {
              const nav = document.querySelector('[data-view="compras"], [data-page="compras"], [data-route="compras"], [data-nav="compras"], a[href="#compras"]');
              if (nav) nav.click();
              else window.location.hash = '#compras';
            }
          });
        }
      }
    });
  }

  function abrirDetalheFaturaModal(ret) {
    if (!ret) {
      App.ui.toast('Fatura não encontrada.', 'warn');
      return;
    }
    const bruto = U.num(ret.valorBruto) || (U.num(ret.sacas) * U.num(ret.cotacao || ret.precoSaca));
    const liquido = U.num(ret.valorLiquido);
    const descontos = bruto > 0 && liquido > 0 ? Math.max(0, bruto - liquido) : U.num(ret.descontos);
    const cotacao = U.num(ret.cotacao || ret.precoSaca);

    const linhas = [
      ['Data', U.fmtDate(ret.data)],
      ['Safra', ret.safra || '—'],
      ['Cultura', ret.cultura || '—'],
      ['Local / Comprador', ret.local || ret.comprador || ret.cooperativa || '—'],
      ['Sacas', U.fmt(ret.sacas, 2) + ' sc'],
      ['Cotação / Preço por saca', cotacao > 0 ? U.brl(cotacao) + '/sc' : '—'],
      ['Valor bruto', bruto > 0 ? U.brl(bruto) : '—'],
      ['Descontos / Taxas', descontos > 0 ? U.brl(descontos) : 'R$ 0,00'],
      ['Valor líquido', U.brl(liquido)],
      ['Destino (dinheiro / banco)', ret.destinoCaixa || 'Itaú'],
      ['Para quem', ret.beneficiarioCaixa || 'Casa'],
      ['Fonte', ret.fonte || '—'],
      ['Observações', ret.obs || '—']
    ];

    App.ui.modal({
      title: 'Detalhes da Fatura — ' + (ret.safra || 'Safra') + (ret.cultura ? ' · ' + ret.cultura : ''),
      subtitle: 'Faturamento de grãos registrado em ' + U.fmtDate(ret.data),
      wide: true,
      body:
        '<div class="grid-3" style="margin-bottom:12px">' +
          '<div class="stock-stat"><span>Sacas</span><strong>' + U.fmt(ret.sacas, 2) + ' sc</strong></div>' +
          '<div class="stock-stat"><span>Valor bruto</span><strong>' + U.brl(bruto || liquido) + '</strong></div>' +
          '<div class="stock-stat"><span>Valor líquido</span><strong style="color:#065f46">' + U.brl(liquido) + '</strong></div>' +
        '</div>' +
        '<div class="table-wrap"><table class="data">' +
          '<tbody>' +
            linhas.map((pair) => (
              '<tr>' +
                '<th style="width:220px;text-align:left;background:#f8fafc">' + U.esc(pair[0]) + '</th>' +
                '<td>' + U.esc(String(pair[1])) + '</td>' +
              '</tr>'
            )).join('') +
          '</tbody>' +
        '</table></div>',
      footer:
        '<button type="button" class="btn btn-outline" id="btnIrParaFaturaFin">' + U.icon('arrow', 'icon-sm') + ' Ir para Fatura</button>' +
        '<button type="button" class="btn btn-primary" data-close>Fechar</button>',
      onMount: function (ov, close) {
        const btn = ov.querySelector('#btnIrParaFaturaFin');
        if (btn) {
          btn.addEventListener('click', function () {
            if (typeof close === 'function') close();
            document.querySelectorAll('.modal-overlay').forEach((el) => el.remove());
            if (App.uiState) App.uiState.colheitaAba = 'fatura';
            if (typeof App.go === 'function') {
              App.go('colheita');
            } else if (typeof App.navigate === 'function') {
              App.navigate('colheita');
            } else if (App.router && typeof App.router.go === 'function') {
              App.router.go('colheita');
            } else {
              const nav = document.querySelector('[data-view="colheita"], [data-page="colheita"], [data-route="colheita"], [data-nav="colheita"], a[href="#colheita"]');
              if (nav) nav.click();
              else window.location.hash = '#colheita';
            }
          });
        }
      }
    });
  }

  function calcularRendaPorCultivo(st, safraFiltro) {
    const cultivos = (st.cultivos || []).filter((c) => !safraFiltro || String(c.safra || '').trim() === safraFiltro);
    const colheitas = st.colheitas || [];
    const retiradas = listarRetiradasUnificadas(st);
    const ops = st.operacoes || st.manejos || [];
    const fin = st.financeiro || [];

    const grupos = {};
    cultivos.forEach((c) => {
      const safra = String(c.safra || '').trim() || '—';
      const cultura = String(c.cultura || '').trim() || '—';
      const key = safra + '||' + cultura;
      if (!grupos[key]) {
        grupos[key] = {
          anoSafra: safra,
          cultura: cultura,
          areaHa: 0,
          faturamentoBruto: 0,
          custoTotal: 0,
          sistemas: new Set()
        };
      }
      grupos[key].areaHa += U.num(c.area || c.areaHa);
      if (c.sistema || c.manejo) grupos[key].sistemas.add(String(c.sistema || c.manejo).trim());
    });

    function ensureGrupo(safra, cultura) {
      const s = String(safra || '').trim() || '—';
      const cu = String(cultura || '').trim() || '—';
      const key = s + '||' + cu;
      if (!grupos[key]) {
        grupos[key] = {
          anoSafra: s,
          cultura: cu,
          areaHa: 0,
          faturamentoBruto: 0,
          custoTotal: 0,
          sistemas: new Set()
        };
      }
      return grupos[key];
    }

    retiradas.forEach((r) => {
      const s = String(r.safra || '').trim();
      if (safraFiltro && s !== safraFiltro) return;
      const g = ensureGrupo(s, r.cultura);
      const bruto = U.num(r.valorBruto) || (U.num(r.sacas) * U.num(r.cotacao || r.precoSaca));
      g.faturamentoBruto += bruto;
    });

    colheitas.forEach((h) => {
      const c = C.cultivo ? C.cultivo(h.cultivoId) : null;
      const s = String(h.safra || (c && c.safra) || '').trim();
      if (safraFiltro && s !== safraFiltro) return;
      const cu = String(h.cultura || (c && c.cultura) || '').trim();
      const g = ensureGrupo(s, cu);
      if (g.areaHa <= 0 && c) g.areaHa += U.num(c.area || c.areaHa);
      if (g.faturamentoBruto <= 0) {
        const sacas = U.num(h.sacasLiquidas !== undefined ? h.sacasLiquidas : h.sacas);
        const cot = U.num(h.cotacao);
        if (sacas > 0 && cot > 0) g.faturamentoBruto += sacas * cot;
      }
    });

    ops.forEach((op) => {
      const c = C.cultivo ? C.cultivo(op.cultivoId) : null;
      const s = String(op.safra || (c && c.safra) || '').trim();
      if (safraFiltro && s !== safraFiltro) return;
      const cu = String(op.cultura || (c && c.cultura) || '').trim();
      if (!cu) return;
      const g = ensureGrupo(s, cu);
      g.custoTotal += U.num(op.custoTotal || op.valorTotal || op.custo);
      if (op.sistema) g.sistemas.add(String(op.sistema).trim());
    });

    fin.forEach((e) => {
      if (e.tipo !== 'pagar' || !e.cultivoId) return;
      const c = C.cultivo ? C.cultivo(e.cultivoId) : null;
      if (!c) return;
      const s = String(c.safra || '').trim();
      if (safraFiltro && s !== safraFiltro) return;
      const g = ensureGrupo(s, c.cultura);
      if (e.refTipo !== 'saida' && e.refTipo !== 'nota') {
        g.custoTotal += U.num(e.valor);
      }
    });

    return Object.values(grupos).map((g) => {
      const custoHa = g.areaHa > 0 ? g.custoTotal / g.areaHa : 0;
      const rentTotal = g.faturamentoBruto - g.custoTotal;
      const rentHa = g.areaHa > 0 ? rentTotal / g.areaHa : 0;
      return {
        anoSafra: g.anoSafra,
        cultura: g.cultura,
        areaHa: g.areaHa,
        faturamentoBruto: g.faturamentoBruto,
        custoTotal: g.custoTotal,
        custoHa: custoHa,
        rentTotal: rentTotal,
        rentHa: rentHa,
        sistema: Array.from(g.sistemas).join(', ') || '—'
      };
    }).sort((a, b) => (b.anoSafra || '').localeCompare(a.anoSafra || '') || (a.cultura || '').localeCompare(b.cultura || ''));
  }

  App.views.financeiro = function () {
    const st = App.state;
    const f = filtro();
    const aba = abaAtiva();

    const fontesUsadas = coletarFontesUsadas(st);
    const resumo = C.financeiroResumo({ safra: f.safra, fonte: f.fonte });
    let contasPagar = (resumo.list || []).filter((e) => e.tipo === 'pagar');
    if (f.status) contasPagar = contasPagar.filter((e) => e.status === f.status);
    contasPagar.sort(U.byDateDesc);

    const pendentesAberto = contasPagar.filter((e) => e.status !== 'Pago' && e.status !== 'Acertado');
    const totalPagarAberto = U.sum(pendentesAberto, 'valor');

    const retiradas = listarRetiradasUnificadas(st).filter((r) =>
      (!f.safra || String(r.safra || '').trim() === f.safra) &&
      (!f.fonte || String(r.fonte || '').trim() === f.fonte)
    );
    const totalFaturadoLiquido = U.sum(retiradas, 'valorLiquido');
    const recebidosCaixa = (resumo.list || []).filter((e) => e.tipo === 'receber' && (e.status === 'Pago' || e.status === 'Recebido' || e.status === 'Acertado'));
    const valorEmCaixa = f.fonte ? totalFaturadoLiquido : (totalFaturadoLiquido > 0 ? totalFaturadoLiquido : U.sum(recebidosCaixa, 'valor'));

    const rendas = calcularRendaPorCultivo(st, f.safra);
    const rentabilidadeSoma = U.sum(rendas, 'rentTotal');
    const areaTotalRenda = U.sum(rendas, 'areaHa');
    const mediaPonderadaHa = areaTotalRenda > 0 ? (rentabilidadeSoma / areaTotalRenda) : 0;
    const cultivosComRenda = rendas.filter((r) => Math.abs(r.rentTotal) > 0.009 || r.faturamentoBruto > 0).length;

    const cards =
      '<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-bottom:14px">' +
        '<button type="button" data-action="setFinAba" data-aba="pagar" class="kpi ' + (aba === 'pagar' ? 'warn' : '') + '" style="text-align:left;cursor:pointer;transition:all .15s;' + (aba === 'pagar' ? 'border:2px solid #b45309;' : '') + '">' +
          '<div class="kpi-label">' + U.icon('receipt') + ' Contas a pagar</div>' +
          '<div class="kpi-value" style="font-size:21px">' + U.brl(totalPagarAberto) + '</div>' +
          '<div class="kpi-foot">' + pendentesAberto.length + ' conta(s) / nota(s) pendente(s)</div>' +
        '</button>' +
        '<button type="button" data-action="setFinAba" data-aba="caixa" class="kpi ' + (aba === 'caixa' ? 'lime' : '') + '" style="text-align:left;cursor:pointer;transition:all .15s;' + (aba === 'caixa' ? 'border:2px solid #0b3d2e;' : '') + '">' +
          '<div class="kpi-label">' + U.icon('wallet') + ' Valor em caixa</div>' +
          '<div class="kpi-value" style="font-size:21px">' + U.brl(valorEmCaixa) + '</div>' +
          '<div class="kpi-foot">Originado do faturamento de grãos</div>' +
        '</button>' +
        '<button type="button" data-action="setFinAba" data-aba="renda" class="kpi ' + (aba === 'renda' ? 'highlight' : '') + '" style="text-align:left;cursor:pointer;transition:all .15s;' + (aba === 'renda' ? 'border:2px solid #0b3d2e;' : '') + '">' +
          '<div class="kpi-label">' + U.icon('trend') + ' Renda por cultivo</div>' +
          '<div class="kpi-value" style="font-size:21px">' + U.brl(mediaPonderadaHa) + ' <small>/ha</small></div>' +
          '<div class="kpi-foot">Média por ha em ' + cultivosComRenda + ' cultivos</div>' +
        '</button>' +
      '</div>';

    const filtrosCompactos =
      '<div class="card" style="padding:10px 12px;margin-bottom:14px">' +
        '<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr)) auto;gap:8px;align-items:center">' +
          '<select class="select" style="height:36px;font-size:12.5px" data-change="setFinFilter" data-filter="safra">' + U.options(C.safras(), f.safra, 'Safra') + '</select>' +
          '<select class="select" style="height:36px;font-size:12.5px" data-change="setFinFilter" data-filter="fonte">' + U.options(fontesUsadas, f.fonte, 'Fonte') + '</select>' +
          '<select class="select" style="height:36px;font-size:12.5px" data-change="setFinFilter" data-filter="status">' + U.options(App.const.STATUS, f.status, 'Status') + '</select>' +
          '<button type="button" class="btn btn-outline btn-sm" style="height:36px" data-action="exportarRelatorio" data-rel="financeiro">' + U.icon('download', 'icon-sm') + ' Exportar</button>' +
        '</div>' +
      '</div>';

    let detalheHtml = '';

    if (aba === 'pagar') {
      detalheHtml =
        '<div class="card">' +
          '<div class="card-head" style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">' +
            '<div>' +
              '<div class="card-title">' + U.icon('receipt') + ' Contas a pagar e vencimentos das notas</div>' +
              '<div class="card-sub">Alertas: ▲! amarelo (≤ 30d), laranja (≤ 7d) e vermelho (vencido).</div>' +
            '</div>' +
            '<button type="button" class="btn btn-primary btn-sm" data-action="novoLancamento">' + U.icon('plus', 'icon-sm') + ' Adicionar conta / custeio</button>' +
          '</div>' +
          (contasPagar.length
            ? '<div class="table-wrap" style="padding:12px"><table class="data">' +
                '<thead><tr><th>Vencimento</th><th>Alerta</th><th>Descrição / NF</th><th>Categoria</th><th>Fonte</th><th class="num">Valor</th><th>Status</th><th></th></tr></thead><tbody>' +
                contasPagar.map((e) => {
                  const linked = !!e.refTipo;
                  const temNota = !!encontrarNotaDaConta(e);
                  return '<tr>' +
                    '<td class="nowrap"><strong>' + U.fmtDate(e.vencimento || e.data) + '</strong>' + (e.safra ? '<div class="text-muted" style="font-size:10px">' + U.esc(e.safra) + '</div>' : '') + '</td>' +
                    '<td class="nowrap">' + alertaVencimento(e) + '</td>' +
                    '<td><strong>' + U.esc(e.descricao) + '</strong>' + (e.refTipo === 'nota' ? ' <span class="badge badge-slate">NF</span>' : '') + '</td>' +
                    '<td>' + U.esc(e.categoria || '—') + '</td>' +
                    '<td>' + U.esc(e.fonte || '—') + '</td>' +
                    '<td class="num"><strong>' + U.brl(e.valor) + '</strong></td>' +
                    '<td><select class="select status-select" data-change="setFinStatus" data-id="' + e.id + '">' + U.options(App.const.STATUS, e.status) + '</select></td>' +
                    '<td class="nowrap"><div class="row-actions" style="justify-content:flex-end;gap:4px">' +
                      (!linked ? '<button class="btn-icon" data-action="editarLancamento" data-id="' + e.id + '" title="Editar">' + U.icon('edit') + '</button>' : '') +
                      (!linked ? '<button class="btn-icon danger" data-action="excluirLancamento" data-id="' + e.id + '" title="Excluir">' + U.icon('trash') + '</button>' : '') +
                      (temNota ? '<button type="button" class="btn btn-outline btn-sm" data-action="verNotaFin" data-id="' + e.id + '" title="Ver detalhes da nota">Nota</button>' : '') +
                    '</div></td>' +
                  '</tr>';
                }).join('') +
                '</tbody><tfoot><tr><td colspan="5">Total</td><td class="num"><strong>' + U.brl(U.sum(contasPagar, 'valor')) + '</strong></td><td colspan="2"></td></tr></tfoot></table></div>'
            : App.ui.cardEmpty('Nenhuma conta a pagar', 'Adicione uma conta (como custeio) ou lance notas em Compras / NF-e.', '<button type="button" class="btn btn-primary" data-action="novoLancamento">' + U.icon('plus') + ' Adicionar conta / custeio</button>', 'receipt')) +
        '</div>';
    } else if (aba === 'caixa') {
      detalheHtml =
        '<div class="card">' +
          '<div class="card-head" style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">' +
            '<div>' +
              '<div class="card-title">' + U.icon('wallet') + ' Valor em caixa — origem, destino e quem recebeu</div>' +
              '<div class="card-sub">Faturamento de grãos vinculado ao destino (dinheiro físico ou banco) e responsável/beneficiário.</div>' +
            '</div>' +
            '<button type="button" class="btn btn-outline btn-sm" data-action="novoLancamento">' + U.icon('plus', 'icon-sm') + ' Lançar movimentação</button>' +
          '</div>' +
          (retiradas.length
            ? '<div class="table-wrap" style="padding:12px"><table class="data">' +
                '<thead><tr><th>Data</th><th>Safra / Cultura</th><th class="num">Sacas</th><th class="num">Valor líquido</th><th>Destino (dinheiro / banco)</th><th>Para quem</th><th></th></tr></thead><tbody>' +
                retiradas.map((r) => {
                  const destAtual = r.destinoCaixa || 'Itaú';
                  const quemAtual = r.beneficiarioCaixa || 'Casa';
                  return '<tr>' +
                    '<td class="nowrap">' + U.fmtDate(r.data) + '</td>' +
                    '<td><strong>' + U.esc(r.safra || '—') + '</strong> · ' + U.esc(r.cultura || '—') + (r.local ? '<div class="text-muted" style="font-size:10px">' + U.esc(r.local) + '</div>' : '') + '</td>' +
                    '<td class="num">' + U.fmt(r.sacas, 1) + ' sc</td>' +
                    '<td class="num money-pos"><strong>' + U.brl(r.valorLiquido) + '</strong></td>' +
                    '<td><select class="select" style="height:32px;font-size:12px" data-change="setCaixaDestino" data-id="' + r.id + '">' +
                      DESTINOS_CAIXA.map((d) => '<option value="' + U.esc(d) + '"' + (destAtual === d ? ' selected' : '') + '>' + U.esc(d) + '</option>').join('') +
                    '</select></td>' +
                    '<td><select class="select" style="height:32px;font-size:12px" data-change="setCaixaQuem" data-id="' + r.id + '">' +
                      BENEFICIARIOS_CAIXA.map((q) => '<option value="' + U.esc(q) + '"' + (quemAtual === q ? ' selected' : '') + '>' + U.esc(q) + '</option>').join('') +
                    '</select></td>' +
                    '<td class="nowrap" style="text-align:right"><button type="button" class="btn btn-outline btn-sm" data-action="verFaturaCaixa" data-id="' + r.id + '" title="Ver dados da fatura">Fatura</button></td>' +
                  '</tr>';
                }).join('') +
                '</tbody><tfoot><tr><td colspan="3">Total em caixa</td><td class="num money-pos"><strong>' + U.brl(valorEmCaixa) + '</strong></td><td colspan="3"></td></tr></tfoot></table></div>'
            : App.ui.cardEmpty('Nenhum faturamento no caixa', 'Registre faturamentos em Colheita e vendas ou ajuste os filtros acima.', '', 'wallet')) +
        '</div>';
    } else {
      detalheHtml =
        '<div class="card">' +
          '<div class="card-head" style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">' +
            '<div>' +
              '<div class="card-title">' + U.icon('trend') + ' Renda por cultivo e sistema de manejo</div>' +
              '<div class="card-sub">Comparativo automático por safra e cultura (ex.: Trigo + Soja vs. Milho + Soja safrinha).</div>' +
            '</div>' +
            '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">' +
              '<button type="button" class="btn btn-outline btn-sm" data-action="exportarRelatorio" data-rel="financeiro">' + U.icon('download', 'icon-sm') + ' Exportar</button>' +
              '<button type="button" class="btn btn-primary btn-sm" data-action="abrirCompararCultivos">' + U.icon('chart', 'icon-sm') + ' Comparar cultivos</button>' +
            '</div>' +
          '</div>' +
          (rendas.length
            ? '<div class="table-wrap" style="padding:12px"><table class="data">' +
                '<thead><tr><th>Ano safra</th><th>Cultura</th><th>Sistema</th><th class="num">Área (ha)</th><th class="num">Faturamento bruto (R$)</th><th class="num">Custo Total (R$)</th><th class="num">Custo Total (R$/ha)</th><th class="num">Rentabilidade total (R$)</th><th class="num">Rentabilidade por ha (R$)</th></tr></thead><tbody>' +
                rendas.map((row) => {
                  const pos = row.rentHa >= 0;
                  return '<tr>' +
                    '<td><strong>' + U.esc(row.anoSafra) + '</strong></td>' +
                    '<td><span class="badge badge-lime">' + U.esc(row.cultura) + '</span></td>' +
                    '<td style="font-size:11.5px;color:#475569">' + U.esc(row.sistema) + '</td>' +
                    '<td class="num">' + U.fmt(row.areaHa, 1) + '</td>' +
                    '<td class="num money-pos">' + U.brl(row.faturamentoBruto) + '</td>' +
                    '<td class="num">' + U.brl(row.custoTotal) + '</td>' +
                    '<td class="num">' + U.brl(row.custoHa) + '</td>' +
                    '<td class="num"><strong style="color:' + (pos ? '#065f46' : '#dc2626') + '">' + U.brl(row.rentTotal) + '</strong></td>' +
                    '<td class="num"><strong style="color:' + (pos ? '#065f46' : '#dc2626') + '">' + U.brl(row.rentHa) + '</strong></td>' +
                  '</tr>';
                }).join('') +
                '</tbody><tfoot><tr><td colspan="3">Total</td>' +
                  '<td class="num">' + U.fmt(U.sum(rendas, 'areaHa'), 1) + '</td>' +
                  '<td class="num">' + U.brl(U.sum(rendas, 'faturamentoBruto')) + '</td>' +
                  '<td class="num">' + U.brl(U.sum(rendas, 'custoTotal')) + '</td>' +
                  '<td></td>' +
                  '<td class="num"><strong>' + U.brl(rentabilidadeSoma) + '</strong></td>' +
                  '<td></td></tr></tfoot></table></div>'
            : App.ui.cardEmpty('Sem dados de renda por cultivo', 'Cadastre cultivos, operações de campo e colheitas/faturamentos para comparar a rentabilidade.', '', 'trend')) +
        '</div>';
    }

    return App.ui.pageHead(
      'Caixa e acertos',
      'Financeiro',
      'Pagamentos, Recebimentos e Caixa.',
      '<button class="btn btn-primary" data-action="novoLancamento">' + U.icon('plus') + ' Novo lançamento</button>'
    ) + cards + filtrosCompactos + detalheHtml;
  };

  function abrirLancamento(entry) {
    const isEdit = !!entry;
    const st = App.state;
    const hoje = U.today();
    const categoriasBase = Array.from(new Set([...(App.const.CATEGORIAS || []), 'Custeio']));

    App.ui.modal({
      title: isEdit ? 'Editar lançamento' : 'Novo lançamento / conta',
      subtitle: 'Contas a pagar (custeio, juros, serviços) ou movimentações.',
      body:
        '<form id="finForm">' +
          '<div class="grid-2">' +
            App.ui.field('Tipo', '<select class="select" name="tipo">' + U.options([{ value: 'pagar', label: 'A pagar (despesa / custeio)' }, { value: 'receber', label: 'A receber (receita)' }], entry ? entry.tipo : 'pagar') + '</select>') +
            App.ui.field('Valor (R$) <span class="req">*</span>', '<input class="input input-money" name="valor" inputmode="decimal" required value="' + (entry ? U.fmt(entry.valor, 2) : '') + '" placeholder="0,00">') +
          '</div>' +
          App.ui.field('Descrição <span class="req">*</span>', '<input class="input" name="descricao" required value="' + U.esc(entry ? entry.descricao : '') + '" placeholder="Ex.: Custeio safra, juros, serviço…">') +
          '<div class="grid-2">' +
            App.ui.field('Categoria', '<select class="select" name="categoria">' + U.options(categoriasBase, entry ? entry.categoria : 'Custeio') + '</select>') +
            App.ui.field('Fonte / pagador', '<select class="select" name="fonte">' + U.options(App.const.FONTES, entry ? entry.fonte : 'Dinheiro da Casa') + '</select>') +
          '</div>' +
          '<div class="grid-3">' +
            App.ui.field('Data', '<input class="input" type="date" name="data" value="' + (entry ? entry.data : hoje) + '">') +
            App.ui.field('Vencimento', '<input class="input" type="date" name="vencimento" value="' + (entry && entry.vencimento ? entry.vencimento : hoje) + '">') +
            App.ui.field('Status', '<select class="select" name="status">' + U.options(App.const.STATUS, entry ? entry.status : 'Pendente') + '</select>') +
          '</div>' +
          '<div class="grid-2">' +
            App.ui.field('Safra', '<select class="select" name="safra"><option value="">Sem safra</option>' + U.options(C.safras(), entry ? entry.safra : st.config.safraAtual) + '</select>') +
            App.ui.field('Vincular ao cultivo (opcional)', '<select class="select" name="cultivoId"><option value="">Custo geral da safra</option>' + C.cultivoOptions().map((c) => '<option value="' + c.id + '"' + (entry && entry.cultivoId === c.id ? ' selected' : '') + '>' + U.esc(C.cultivoOpcao(c)) + '</option>').join('') + '</select>') +
          '</div>' +
        '</form>',
      footer:
        '<button class="btn btn-outline" data-close>Cancelar</button>' +
        '<button class="btn btn-primary" type="submit" form="finForm">' + U.icon('check') + ' Salvar</button>',
      onMount: function (ov, close) {
        const form = ov.querySelector('#finForm');
        form.addEventListener('submit', function (e) {
          e.preventDefault();
          const desc = form.descricao.value.trim();
          const valor = U.num(form.valor.value);
          if (!desc) return App.ui.toast('Informe a descrição.', 'error');
          if (valor <= 0) return App.ui.toast('Informe um valor maior que zero.', 'error');
          const dados = {
            data: form.data.value || hoje,
            descricao: desc,
            categoria: form.categoria.value,
            fonte: form.fonte.value,
            valor: valor,
            tipo: form.tipo.value,
            status: form.status.value,
            safra: form.safra.value,
            cultivoId: form.cultivoId.value,
            vencimento: form.vencimento.value
          };
          if (isEdit) Object.assign(entry, dados);
          else App.state.financeiro.push(Object.assign({ id: U.uid('fin'), criadoEm: U.nowISO() }, dados));
          App.persist();
          close();
          App.refresh();
          App.ui.toast(isEdit ? 'Lançamento atualizado.' : 'Lançamento salvo.');
        });
      }
    });
  }

  function atualizarCampoRetirada(id, campo, valor) {
    [App.state.retiradas, App.state.vendas].forEach((arr) => {
      if (!Array.isArray(arr)) return;
      const item = arr.find((x) => x.id === id);
      if (item) item[campo] = valor;
    });
    App.persist();
    App.refresh();
    App.ui.toast('Atualizado.');
  }

  App.actions.setFinAba = function (el) {
    App.uiState.finAba = el.dataset.aba || 'pagar';
    App.refresh();
  };
  App.actions.setFinFilter = function (el) {
    filtro()[el.dataset.filter] = el.value;
    App.refresh();
  };
  App.actions.setCaixaDestino = function (el) {
    atualizarCampoRetirada(el.dataset.id, 'destinoCaixa', el.value);
  };
  App.actions.setCaixaQuem = function (el) {
    atualizarCampoRetirada(el.dataset.id, 'beneficiarioCaixa', el.value);
  };
  App.actions.novoLancamento = function () {
    abrirLancamento(null);
  };
  App.actions.editarLancamento = function (el) {
    const entry = App.state.financeiro.find((x) => x.id === el.dataset.id);
    if (entry) abrirLancamento(entry);
  };
  App.actions.setFinStatus = function (el) {
    const entry = App.state.financeiro.find((x) => x.id === el.dataset.id);
    if (!entry) return;
    entry.status = el.value;
    App.persist();
    App.refresh();
    App.ui.toast('Status atualizado.');
  };
  App.actions.verNotaFin = function (el) {
    const entry = App.state.financeiro.find((x) => x.id === el.dataset.id);
    if (!entry) return;
    abrirDetalheNotaModal(encontrarNotaDaConta(entry));
  };
  App.actions.verFaturaCaixa = function (el) {
    const ret = listarRetiradasUnificadas(App.state).find((x) => x.id === el.dataset.id);
    abrirDetalheFaturaModal(ret);
  };
  App.actions.excluirLancamento = async function (el) {
    const entry = App.state.financeiro.find((x) => x.id === el.dataset.id);
    if (!entry) return;
    if (entry.refTipo) {
      App.ui.toast('Este lançamento está vinculado. Exclua na origem.', 'error');
      return;
    }
    const ok = await App.ui.confirm({
      title: 'Excluir lançamento',
      message: 'Excluir <strong>' + U.esc(entry.descricao) + '</strong> no valor de ' + U.brl(entry.valor) + '?',
      confirmText: 'Excluir',
      danger: true
    });
    if (!ok) return;
    App.state.financeiro = App.state.financeiro.filter((x) => x.id !== entry.id);
    App.persist();
    App.refresh();
    App.ui.toast('Lançamento excluído.');
  };

  function listarCultivosDetalhados(st, safraFiltro) {
    const cultivos = (st.cultivos || []).filter((c) => !safraFiltro || String(c.safra || '').trim() === safraFiltro);
    const talhoes = st.talhoes || [];
    const colheitas = st.colheitas || [];
    const retiradas = listarRetiradasUnificadas(st);
    const ops = st.operacoes || st.manejos || [];
    const fin = st.financeiro || [];

    const resultado = [];
    const chavesVistas = new Set();

    cultivos.forEach((c, i) => {
      const t = talhoes.find((x) => x.id === c.talhaoId);
      const talhaoNome = (t && t.nome) || c.talhaoNome || '';
      const cultura = String(c.cultura || '').trim() || 'Cultura';
      const safra = String(c.safra || '').trim() || '—';
      const areaHa = U.num(c.area || c.areaHa);
      const labelCurto = [cultura, safra !== '—' ? safra : '', talhaoNome].filter(Boolean).join(' ');

      let bruto = 0;
      retiradas.forEach((r) => {
        const sR = String(r.safra || '').trim();
        const cuR = String(r.cultura || '').trim().toLowerCase();
        const matchId = r.cultivoId && c.id && r.cultivoId === c.id;
        if (matchId || (sR === safra && cuR === cultura.toLowerCase())) {
          bruto += U.num(r.valorBruto) || (U.num(r.sacas) * U.num(r.cotacao || r.precoSaca));
        }
      });

      if (bruto <= 0) {
        colheitas.forEach((h) => {
          const sH = String(h.safra || safra).trim();
          const cuH = String(h.cultura || cultura).trim().toLowerCase();
          if ((h.cultivoId && h.cultivoId === c.id) || (sH === safra && cuH === cultura.toLowerCase())) {
            const sacas = U.num(h.sacasLiquidas !== undefined ? h.sacasLiquidas : h.sacas);
            const cot = U.num(h.cotacao);
            if (sacas > 0 && cot > 0) bruto += sacas * cot;
          }
        });
      }

      let custo = 0;
      ops.forEach((op) => {
        const sOp = String(op.safra || safra).trim();
        const cuOp = String(op.cultura || cultura).trim().toLowerCase();
        if ((op.cultivoId && op.cultivoId === c.id) || (sOp === safra && cuOp === cultura.toLowerCase())) {
          custo += U.num(op.custoTotal || op.valorTotal || op.custo);
        }
      });

      fin.forEach((e) => {
        if (e.tipo === 'pagar' && e.cultivoId && e.cultivoId === c.id && e.refTipo !== 'saida' && e.refTipo !== 'nota') {
          custo += U.num(e.valor);
        }
      });

      const rentTotal = bruto - custo;
      const rentHa = areaHa > 0 ? rentTotal / areaHa : 0;

      chavesVistas.add(safra.toLowerCase() + '||' + cultura.toLowerCase());
      resultado.push({
        id: c.id || ('cult_' + i),
        labelCurto: labelCurto,
        safra: safra,
        cultura: cultura,
        talhaoNome: talhaoNome,
        areaHa: areaHa,
        faturamentoBruto: bruto,
        custoTotal: custo,
        rentTotal: rentTotal,
        rentHa: rentHa
      });
    });

    const extras = {};
    function regExtra(safraRaw, culturaRaw) {
      const s = String(safraRaw || '').trim();
      const cu = String(culturaRaw || '').trim();
      if (!s || !cu) return null;
      if (safraFiltro && s !== safraFiltro) return null;
      const chave = s.toLowerCase() + '||' + cu.toLowerCase();
      if (chavesVistas.has(chave)) return null;
      if (!extras[chave]) {
        extras[chave] = {
          id: 'extra||' + s + '||' + cu,
          labelCurto: cu + ' ' + s,
          safra: s,
          cultura: cu,
          talhaoNome: '',
          areaHa: 0,
          faturamentoBruto: 0,
          custoTotal: 0,
          rentTotal: 0,
          rentHa: 0
        };
      }
      return extras[chave];
    }

    retiradas.forEach((r) => {
      const ex = regExtra(r.safra, r.cultura);
      if (!ex) return;
      ex.faturamentoBruto += U.num(r.valorBruto) || (U.num(r.sacas) * U.num(r.cotacao || r.precoSaca));
    });

    colheitas.forEach((h) => {
      const c = C.cultivo ? C.cultivo(h.cultivoId) : null;
      const ex = regExtra(h.safra || (c && c.safra), h.cultura || (c && c.cultura));
      if (!ex) return;
      if (ex.areaHa <= 0 && c) ex.areaHa = U.num(c.area || c.areaHa);
      if (ex.faturamentoBruto <= 0) {
        const sacas = U.num(h.sacasLiquidas !== undefined ? h.sacasLiquidas : h.sacas);
        const cot = U.num(h.cotacao);
        if (sacas > 0 && cot > 0) ex.faturamentoBruto += sacas * cot;
      }
    });

    ops.forEach((op) => {
      const c = C.cultivo ? C.cultivo(op.cultivoId) : null;
      const ex = regExtra(op.safra || (c && c.safra), op.cultura || (c && c.cultura));
      if (!ex) return;
      ex.custoTotal += U.num(op.custoTotal || op.valorTotal || op.custo);
    });

    Object.values(extras).forEach((ex) => {
      ex.rentTotal = ex.faturamentoBruto - ex.custoTotal;
      ex.rentHa = ex.areaHa > 0 ? ex.rentTotal / ex.areaHa : 0;
      resultado.push(ex);
    });

    return resultado;
  }

  function consolidarSistema(itens) {
    const bruto = U.sum(itens, 'faturamentoBruto');
    const custo = U.sum(itens, 'custoTotal');
    const rentTotal = bruto - custo;
    const areaHa = U.sum(itens, 'areaHa');
    const somaRentHa = U.sum(itens, 'rentHa');
    const nomes = itens.map((x) => x.labelCurto).join(' + ');
    return {
      nomes: nomes,
      bruto: bruto,
      custo: custo,
      rentTotal: rentTotal,
      areaHa: areaHa,
      somaRentHa: somaRentHa
    };
  }

  function calcularEscalaMaxColuna(val1, val2) {
    const maior = Math.max(val1, val2, 0);
    if (maior <= 0) return 1000;
    const brutoTopo = maior * 1.18;
    const mag = Math.pow(10, Math.floor(Math.log10(brutoTopo)));
    const step = mag / 2;
    return Math.ceil(brutoTopo / step) * step;
  }

  function renderGraficoSistemas(sis1, sis2) {
    if (!sis1.itens.length && !sis2.itens.length) {
      return '<div style="padding:18px;text-align:center;color:#64748b;background:#f8fafc;border:1px dashed #cbd5e1;border-radius:12px;font-size:12.5px">Adicione cultivos nos dois sistemas acima para comparar a renda por hectare.</div>';
    }

    const c1 = consolidarSistema(sis1.itens);
    const c2 = consolidarSistema(sis2.itens);

    const somaPos1 = sis1.itens.reduce((acc, it) => acc + Math.max(0, it.rentHa), 0);
    const somaPos2 = sis2.itens.reduce((acc, it) => acc + Math.max(0, it.rentHa), 0);
    const escalaMax = calcularEscalaMaxColuna(somaPos1, somaPos2);

    const palette1 = ['#0f766e', '#14b8a6', '#0d9488', '#2dd4bf', '#115e59'];
    const palette2 = ['#d97706', '#f59e0b', '#b45309', '#fbbf24', '#92400e'];

    const diffHa = c1.somaRentHa - c2.somaRentHa;
    const vencedorTxt = Math.abs(diffHa) < 0.01
      ? 'Empate na renda por hectare'
      : (diffHa > 0
          ? 'Sistema de cultivo 1 leva vantagem de +' + U.brl(diffHa) + '/ha'
          : 'Sistema de cultivo 2 leva vantagem de +' + U.brl(Math.abs(diffHa)) + '/ha');

    function renderColunaEmpilhada(titulo, itens, paleta, totalHa) {
      const segmentos = itens.map((it, idx) => {
        const val = Math.max(0, it.rentHa);
        const pctAltura = escalaMax > 0 ? (val / escalaMax) * 100 : 0;
        const cor = paleta[idx % paleta.length];
        return (
          '<div title="' + U.esc(it.labelCurto + ': ' + U.brl(it.rentHa) + '/ha') + '" style="width:100%;height:' + pctAltura.toFixed(2) + '%;min-height:' + (val > 0 ? '24px' : '0') + ';background:' + cor + ';color:#ffffff;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:2px 6px;box-sizing:border-box;border-top:1px solid rgba(255,255,255,0.35);font-size:11px;line-height:1.2;text-align:center;overflow:hidden">' +
            (val > 0
              ? '<strong style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%">' + U.esc(it.labelCurto) + '</strong>' +
                '<span style="font-size:10.5px;opacity:0.95">' + U.brl(it.rentHa) + '/ha</span>'
              : '') +
          '</div>'
        );
      }).join('');

      const legendaItens = itens.length
        ? itens.map((it, idx) => {
            const cor = paleta[idx % paleta.length];
            return (
              '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:11.5px;padding:3px 0;border-bottom:1px dashed #e2e8f0">' +
                '<span style="display:inline-flex;align-items:center;gap:6px;color:#334155"><span style="width:10px;height:10px;border-radius:2px;background:' + cor + ';display:inline-block;flex-shrink:0"></span>' + U.esc(it.labelCurto) + '</span>' +
                '<strong style="color:' + (it.rentHa >= 0 ? '#0f172a' : '#dc2626') + '">' + U.brl(it.rentHa) + '/ha</strong>' +
              '</div>'
            );
          }).join('')
        : '<div style="font-size:11.5px;color:#94a3b8;padding:4px 0">Nenhum cultivo selecionado</div>';

      return (
        '<div style="display:flex;flex-direction:column;align-items:center;background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:12px">' +
          '<div style="font-size:13px;font-weight:800;color:' + paleta[0] + ';margin-bottom:2px">' + U.esc(titulo) + '</div>' +
          '<div style="font-size:14px;font-weight:800;color:#0f172a;margin-bottom:10px">' + U.brl(totalHa) + ' <small style="font-weight:600;color:#475569">/ha</small></div>' +
          '<div style="position:relative;width:130px;height:210px;background:#e2e8f0;border-radius:10px;overflow:hidden;display:flex;flex-direction:column-reverse;border:1px solid #cbd5e1">' +
            segmentos +
          '</div>' +
          '<div style="width:100%;margin-top:10px">' + legendaItens + '</div>' +
        '</div>'
      );
    }

    const ticks = [escalaMax, escalaMax * 0.75, escalaMax * 0.5, escalaMax * 0.25, 0];

    return (
      '<div style="border:1px solid #e2e8f0;border-radius:12px;padding:14px;background:#ffffff">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px">' +
          '<div style="font-size:13px;font-weight:700;color:#0f172a">Comparativo de renda por hectare (R$/ha)</div>' +
          '<span style="font-size:12px;font-weight:700;padding:3px 10px;border-radius:999px;background:#ecfdf5;color:#065f46;border:1px solid #a7f3d0">' + U.esc(vencedorTxt) + '</span>' +
        '</div>' +

        '<div style="display:grid;grid-template-columns:auto 1fr 1fr;gap:12px;align-items:stretch">' +
          '<div style="display:flex;flex-direction:column;justify-content:space-between;padding:42px 4px 58px 0;font-size:10.5px;color:#64748b;text-align:right;user-select:none">' +
            ticks.map((t) => '<span>' + U.brl(t) + '</span>').join('') +
          '</div>' +
          renderColunaEmpilhada('Sistema de cultivo 1', sis1.itens, palette1, c1.somaRentHa) +
          renderColunaEmpilhada('Sistema de cultivo 2', sis2.itens, palette2, c2.somaRentHa) +
        '</div>' +
      '</div>'
    );
  }

  function renderColunaSistema(slotNum, itensSelecionados, catalogo, aberto) {
    const cons = consolidarSistema(itensSelecionados);
    const disponiveis = catalogo.filter((item) => !itensSelecionados.some((sel) => sel.id === item.id));
    const corBorda = slotNum === 1 ? '#0f766e' : '#d97706';

    const chipsHtml = itensSelecionados.length
      ? '<div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px">' +
          itensSelecionados.map((item) => (
            '<div style="position:relative;padding:6px 22px 6px 10px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;font-size:11.5px;font-weight:600;color:#0f172a">' +
              '<button type="button" class="btn-rm-sis-item" data-slot="' + slotNum + '" data-id="' + U.esc(item.id) + '" title="Excluir" style="position:absolute;top:3px;right:5px;border:none;background:transparent;color:#dc2626;font-weight:800;font-size:13px;line-height:1;cursor:pointer;padding:0">×</button>' +
              U.esc(item.labelCurto) +
            '</div>'
          )).join('') +
        '</div>'
      : '';

    const listaSuspensaHtml = aberto
      ? '<div style="border:1px solid #cbd5e1;border-radius:10px;background:#ffffff;padding:6px;margin-bottom:8px;max-height:165px;overflow-y:auto">' +
          (disponiveis.length
            ? disponiveis.map((item) => (
                '<button type="button" class="btn-add-sis-item" data-slot="' + slotNum + '" data-id="' + U.esc(item.id) + '" style="display:flex;justify-content:space-between;align-items:center;width:100%;text-align:left;padding:6px 8px;border:none;border-bottom:1px solid #f1f5f9;background:transparent;cursor:pointer;font-size:12px;color:#0f172a">' +
                  '<span><strong>' + U.esc(item.labelCurto) + '</strong> <small style="color:#64748b">(' + U.brl(item.rentHa) + '/ha)</small></span>' +
                  '<span style="color:#0f766e;font-weight:600">+ Adicionar</span>' +
                '</button>'
              )).join('')
            : '<div style="font-size:11.5px;color:#64748b;padding:6px">Todos os cultivos disponíveis já foram adicionados.</div>') +
        '</div>'
      : '';

    return (
      '<div style="border:1.5px solid ' + corBorda + ';border-radius:12px;padding:10px;background:#ffffff">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:8px">' +
          '<button type="button" class="kpi btn-toggle-sis-lista" data-slot="' + slotNum + '" style="flex:1;text-align:left;cursor:pointer;padding:10px 12px;margin:0">' +
            '<div class="kpi-label" style="margin-bottom:2px">Sistema de cultivo ' + slotNum + '</div>' +
            '<div class="kpi-value" style="font-size:16px">' + U.brl(cons.somaRentHa) + ' <small>/ha</small></div>' +
            '<div class="kpi-foot" style="font-size:11px">' + (itensSelecionados.length ? itensSelecionados.length + ' cultivo(s) · clique p/ lista' : 'Clique para escolher cultivos') + '</div>' +
          '</button>' +
          '<button type="button" class="btn btn-outline btn-sm btn-limpar-sis" data-slot="' + slotNum + '" title="Limpar seleção" style="height:34px;padding:0 8px;font-size:11px;white-space:nowrap">× Limpar seleção</button>' +
        '</div>' +
        chipsHtml +
        listaSuspensaHtml +
      '</div>'
    );
  }

  function abrirModalCompararCultivos() {
    const st = App.state;
    const f = filtro();
    const catalogo = listarCultivosDetalhados(st, f.safra);

    if (!catalogo.length) {
      App.ui.toast('Sem cultivos cadastrados para comparar.', 'error');
      return;
    }

    let ids1 = catalogo.slice(0, 1).map((x) => x.id);
    let ids2 = catalogo.slice(1, 2).map((x) => x.id);
    let aberto1 = false;
    let aberto2 = false;

    App.ui.modal({
      title: 'Comparar cultivos',
      subtitle: 'Selecione os sistemas de cultivo para comparar a renda por hectare.',
      wide: true,
      body:
        '<div id="compCultivosBox" style="width:min(60vw,740px);max-width:100%;margin:0 auto">' +
          '<div style="font-size:13px;font-weight:700;color:#0f172a;margin-bottom:10px">Selecione os sistemas de cultivo:</div>' +
          '<div id="gridDoisSistemas" style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin-bottom:14px"></div>' +
          '<div id="areaGraficoComparativo"></div>' +
        '</div>',
      footer: '<button class="btn btn-primary" data-close>Fechar</button>',
      onMount: function (ov) {
        const gridEl = ov.querySelector('#gridDoisSistemas');
        const grafEl = ov.querySelector('#areaGraficoComparativo');

        function renderTudo() {
          const sel1 = ids1.map((id) => catalogo.find((c) => c.id === id)).filter(Boolean);
          const sel2 = ids2.map((id) => catalogo.find((c) => c.id === id)).filter(Boolean);

          gridEl.innerHTML =
            renderColunaSistema(1, sel1, catalogo, aberto1) +
            renderColunaSistema(2, sel2, catalogo, aberto2);

          grafEl.innerHTML = renderGraficoSistemas({ itens: sel1 }, { itens: sel2 });

          gridEl.querySelectorAll('.btn-toggle-sis-lista').forEach((btn) => {
            btn.addEventListener('click', function () {
              const s = Number(btn.dataset.slot);
              if (s === 1) aberto1 = !aberto1;
              else aberto2 = !aberto2;
              renderTudo();
            });
          });

          gridEl.querySelectorAll('.btn-add-sis-item').forEach((btn) => {
            btn.addEventListener('click', function () {
              const s = Number(btn.dataset.slot);
              const id = btn.dataset.id;
              if (s === 1 && !ids1.includes(id)) ids1.push(id);
              if (s === 2 && !ids2.includes(id)) ids2.push(id);
              renderTudo();
            });
          });

          gridEl.querySelectorAll('.btn-rm-sis-item').forEach((btn) => {
            btn.addEventListener('click', function (ev) {
              ev.stopPropagation();
              const s = Number(btn.dataset.slot);
              const id = btn.dataset.id;
              if (s === 1) ids1 = ids1.filter((x) => x !== id);
              else ids2 = ids2.filter((x) => x !== id);
              renderTudo();
            });
          });

          gridEl.querySelectorAll('.btn-limpar-sis').forEach((btn) => {
            btn.addEventListener('click', function () {
              const s = Number(btn.dataset.slot);
              if (s === 1) ids1 = [];
              else ids2 = [];
              renderTudo();
            });
          });
        }

        renderTudo();
      }
    });
  }

  App.actions.abrirCompararCultivos = function () {
    abrirModalCompararCultivos();
  };
})();
