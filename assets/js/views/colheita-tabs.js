/* =========================================================
   AgroGestão — Sub-abas de Colheita, Armazém e Faturamento
   ========================================================= */
(function () {
  'use strict';
  const App = window.App;
  const U = App.util;
  const C = App.calc;

  function renderColheitas(colheitas, totalSacas) {
    if (!colheitas.length) {
      return App.ui.cardEmpty('Nenhuma colheita encontrada', 'Ajuste os filtros acima ou registre uma nova carga de colheita.', '<button class="btn btn-primary" data-action="novaColheita">' + U.icon('plus') + ' Registrar colheita</button>', 'wheat');
    }
    const porCultivo = {};
    colheitas.forEach((h) => {
      const key = h.cultivoId || (h._safra + '|' + h._cultura);
      if (!porCultivo[key]) {
        const c = C.cultivo(h.cultivoId);
        const t = c ? C.talhao(c.talhaoId) : null;
        porCultivo[key] = {
          talhao: t ? t.nome : '—',
          cultura: h._cultura || (c ? c.cultura : '—'),
          safra: h._safra || (c ? c.safra : '—'),
          area: c ? U.num(c.area || c.areaHa) : 0,
          cargas: 0,
          sacas: 0
        };
      }
      porCultivo[key].cargas += 1;
      porCultivo[key].sacas += h._sacas;
    });

    const grupos = Object.values(porCultivo);
    const culturasUnicas = Array.from(new Set(colheitas.map((h) => h._cultura).filter(Boolean)));
    const areaUnica = Array.from(new Set(colheitas.map((h) => h.cultivoId).filter(Boolean))).reduce((acc, id) => {
      const c = C.cultivo(id);
      return acc + (c ? U.num(c.area || c.areaHa) : 0);
    }, 0);
    const prodTotal = (culturasUnicas.length === 1 && areaUnica > 0) ? (totalSacas / areaUnica) : null;

    const resumoHtml = '<div style="display:flex;flex-wrap:wrap;gap:8px;padding:10px 16px 0">' +
      grupos.map((g) => {
        const p = g.area > 0 ? g.sacas / g.area : 0;
        return '<div style="background:#f0fdf4;border:1px solid #bbf7d0;border-radius:10px;padding:6px 11px;font-size:11.5px;display:flex;align-items:center;gap:8px">' +
          '<strong>' + U.esc(g.talhao) + '</strong>' +
          '<span class="text-muted">' + U.esc(g.cultura) + ' · ' + U.esc(g.safra) + ' (' + g.cargas + ' carga' + (g.cargas > 1 ? 's' : '') + ')</span>' +
          '<span style="color:#0b3d2e;font-weight:700">' + U.fmt(g.sacas, 1) + ' sc</span>' +
          (p > 0 ? '<span class="badge badge-green">' + U.fmt(p, 1) + ' sc/ha</span>' : '') +
        '</div>';
      }).join('') + '</div>';

    return '<div class="card"><div class="table-title" style="padding:14px 16px 0"><div><div class="card-title">' + U.icon('wheat') + ' Registros de colheita</div><div class="card-sub">Pesos, classificação e sacas líquidas consolidadas por talhão/safra.</div></div></div>' +
      resumoHtml +
      '<div class="table-wrap" style="padding:12px"><table class="data">' +
      '<thead><tr><th>Data</th><th>Cultivo / safra</th><th>Local</th><th class="num">PS Líquido</th><th class="num">Umidade</th><th class="num">Impureza</th><th class="num">Descontos</th><th class="num">Sacas líquidas</th><th class="num">sc/ha</th><th></th></tr></thead><tbody>' +
      colheitas.map((h) => {
        const c = C.cultivo(h.cultivoId);
        const t = c ? C.talhao(c.talhaoId) : null;
        const area = c ? U.num(c.area || c.areaHa) : 0;
        const prod = area > 0 ? h._sacas / area : 0;
        const descKg = U.num(h.descontosKg !== undefined ? h.descontosKg : h.descontoKg);
        return '<tr>' +
          '<td class="nowrap">' + U.fmtDate(h.data) + (h.romaneio ? '<div class="text-muted" style="font-size:10px">Rom. ' + U.esc(h.romaneio) + '</div>' : '') + '</td>' +
          '<td><strong>' + U.esc(t ? t.nome : '—') + '</strong><div class="text-muted" style="font-size:10.5px">' + U.esc(h._cultura || '—') + ' · ' + U.esc(h._safra || '—') + '</div></td>' +
          '<td>' + U.esc(h.local) + '</td>' +
          '<td class="num">' + U.fmt(h._peso, 0) + ' kg</td>' +
          '<td class="num">' + U.fmt(h.umidade, 1) + '%</td>' +
          '<td class="num">' + U.fmt(h.impureza, 1) + '%</td>' +
          '<td class="num">' + U.fmt(descKg, 0) + ' kg</td>' +
          '<td class="num"><strong>' + U.fmt(h._sacas, 1) + ' sc</strong></td>' +
          '<td class="num">' + (prod > 0 ? U.fmt(prod, 1) : '—') + '</td>' +
          '<td><div class="row-actions" style="display:flex;align-items:center;justify-content:center;gap:6px">' +
            '<button class="btn-icon" style="display:inline-flex;align-items:center;justify-content:center;padding:0" data-action="editarColheita" data-id="' + h.id + '" title="Editar">' + U.icon('edit') + '</button>' +
            '<button class="btn-icon danger" style="display:inline-flex;align-items:center;justify-content:center;padding:0" data-action="excluirColheita" data-id="' + h.id + '" title="Excluir">' + U.icon('trash') + '</button>' +
          '</div></td>' +
        '</tr>';
      }).join('') +
      '</tbody><tfoot><tr><td colspan="3">Total' + (prodTotal !== null ? ' (' + U.fmt(areaUnica, 2) + ' ha)' : '') + '</td>' +
        '<td class="num">' + U.fmt(colheitas.reduce((a, h) => a + h._peso, 0), 0) + ' kg</td><td colspan="2"></td>' +
        '<td class="num">' + U.fmt(colheitas.reduce((a, h) => a + U.num(h.descontosKg !== undefined ? h.descontosKg : h.descontoKg), 0), 0) + ' kg</td>' +
        '<td class="num"><strong>' + U.fmt(totalSacas, 1) + ' sc</strong></td>' +
        '<td class="num"><strong>' + (prodTotal !== null ? U.fmt(prodTotal, 1) : '—') + '</strong></td><td></td></tr></tfoot></table></div></div>';
  }

  function renderArmazem(armazem, saldoTotal) {
    if (!armazem.length) {
      return App.ui.cardEmpty('Nenhum saldo de armazém', 'O saldo por cultura e local aparece após registrar colheitas ou depósitos em casa.', '<button class="btn btn-primary" data-action="novaColheita">' + U.icon('plus') + ' Registrar colheita</button>', 'box');
    }
    return '<div class="card"><div class="card-head"><div><div class="card-title">' + U.icon('box') + ' Volumes em estoque por cultura e local</div><div class="card-sub">Total entregue menos sacas faturadas — atualizado automaticamente a cada carga ou venda.</div></div></div>' +
      '<div class="card-body"><div class="table-wrap"><table class="data">' +
      '<thead><tr><th>Safra</th><th>Cultura</th><th>Local</th><th class="num">Total em sc</th><th class="num">Sc faturados</th><th class="num">Sc restantes</th><th>Progresso</th><th></th></tr></thead><tbody>' +
      armazem.map((r) => {
        const pct = r.entregue > 0 ? Math.min(100, (r.faturado / r.entregue) * 100) : 0;
        const neg = r.saldo < -0.01;
        return '<tr>' +
          '<td><strong>' + U.esc(r.safra) + '</strong></td>' +
          '<td><span class="badge badge-lime">' + U.esc(r.cultura) + '</span></td>' +
          '<td><strong>' + U.esc(r.local) + '</strong></td>' +
          '<td class="num">' + U.fmt(r.entregue, 1) + ' sc</td>' +
          '<td class="num">' + U.fmt(r.faturado, 1) + ' sc</td>' +
          '<td class="num"><span style="display:inline-block;padding:3px 9px;border-radius:8px;font-weight:700;background:' + (neg ? '#fef2f2;color:#dc2626' : '#dcfce7;color:#065f46') + '">' + U.fmt(r.saldo, 1) + ' sc</span></td>' +
          '<td><div class="progress" style="width:90px"><span style="width:' + pct + '%"></span></div><span class="text-muted" style="font-size:10px">' + U.fmt(pct, 0) + '% faturado</span></td>' +
          '<td><button class="btn btn-outline btn-sm" data-action="novoFaturamento" data-safra="' + U.esc(r.safra) + '" data-cultura="' + U.esc(r.cultura) + '" data-local="' + U.esc(r.local) + '">' + U.icon('wallet', 'icon-sm') + ' Faturar</button></td>' +
        '</tr>';
      }).join('') +
      '</tbody><tfoot><tr><td colspan="3">Total</td><td class="num">' + U.fmt(U.sum(armazem, 'entregue'), 1) + ' sc</td><td class="num">' + U.fmt(U.sum(armazem, 'faturado'), 1) + ' sc</td><td class="num"><strong>' + U.fmt(saldoTotal, 1) + ' sc</strong></td><td colspan="2"></td></tr></tfoot></table></div></div></div>';
  }

  function renderFaturamento(retiradas, receita) {
    if (!retiradas.length) {
      return App.ui.cardEmpty('Nenhum faturamento lançado', 'Registre a retirada de sacas com cotação, funrural (1,5% padrão) e destino do recurso.', '<button class="btn btn-primary" data-action="novoFaturamento">' + U.icon('plus') + ' Faturar sacas</button>', 'wallet');
    }
    const totalSacasFat = U.sum(retiradas, 'sacas');
    const cotMediaLiq = totalSacasFat > 0 ? receita / totalSacasFat : 0;
    return '<div class="card"><div class="table-title" style="padding:14px 16px 0"><div><div class="card-title">' + U.icon('wallet') + ' Retirada / Faturamento de grãos</div><div class="card-sub">Funrural pré-preenchido em 1,5% (editável) e destino do recurso em janela discreta.</div></div></div>' +
      '<div class="table-wrap" style="padding:12px"><table class="data">' +
      '<thead><tr><th>Data</th><th>Safra / cultura</th><th>Local</th><th class="num">Cotação</th><th class="num">Sc faturados</th><th class="num">Bruto</th><th class="num">Funrural</th><th class="num">Valor líquido</th><th>Destino / Obs.</th><th></th></tr></thead><tbody>' +
      retiradas.map((r) => {
        const fnPct = r.funruralPct !== undefined ? U.num(r.funruralPct) : U.num(r.funrural);
        const obsTxt = String(r.obs || r.observacao || '').trim();
        return '<tr>' +
          '<td class="nowrap">' + U.fmtDate(r.data) + '</td>' +
          '<td><strong>' + U.esc(r.safra) + '</strong><div class="text-muted" style="font-size:10.5px">' + U.esc(r.cultura) + '</div></td>' +
          '<td>' + U.esc(r.local) + '</td>' +
          '<td class="num">' + U.brl(r.cotacao || r.precoSaca) + '</td>' +
          '<td class="num">' + U.fmt(r.sacas, 1) + ' sc</td>' +
          '<td class="num">' + U.brl(r.valorBruto) + '</td>' +
          '<td class="num">' + U.fmt(fnPct, 2) + '%</td>' +
          '<td class="num"><strong>' + U.brl(r.valorLiquido) + '</strong></td>' +
          '<td><div style="display:flex;align-items:center;gap:6px">' + (obsTxt
            ? '<button type="button" class="btn btn-outline btn-sm" data-action="verObsFaturamento" data-id="' + r.id + '" title="Ver destino / observação">Ver nota</button>'
            : '<span class="text-muted" style="font-size:11px">—</span>') +
            (r.notaUrl ? '<a href="' + U.esc(r.notaUrl) + '" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm" title="Abrir DANFE / NF-e">NF-e</a>' : '') +
          '</div></td>' +
          '<td><div class="row-actions" style="display:flex;align-items:center;justify-content:center;gap:6px">' +
            '<button class="btn-icon" style="display:inline-flex;align-items:center;justify-content:center;padding:0" data-action="editarRetirada" data-id="' + r.id + '" title="Editar">' + U.icon('edit') + '</button>' +
            '<button class="btn-icon danger" style="display:inline-flex;align-items:center;justify-content:center;padding:0" data-action="excluirRetirada" data-id="' + r.id + '" title="Excluir">' + U.icon('trash') + '</button>' +
          '</div></td>' +
        '</tr>';
      }).join('') +
      '</tbody><tfoot><tr><td colspan="4">Total' + (cotMediaLiq > 0 ? ' · Média líq.: ' + U.brl(cotMediaLiq) + '/sc' : '') + '</td>' +
        '<td class="num">' + U.fmt(totalSacasFat, 1) + ' sc</td>' +
        '<td class="num">' + U.brl(U.sum(retiradas, 'valorBruto')) + '</td><td></td>' +
        '<td class="num"><strong>' + U.brl(receita) + '</strong></td><td colspan="2"></td></tr></tfoot></table></div></div>';
  }

  window.App = window.App || {};
  App.colheitaTabs = {
    renderColheitas: renderColheitas,
    renderArmazem: renderArmazem,
    renderFaturamento: renderFaturamento
  };
})();
