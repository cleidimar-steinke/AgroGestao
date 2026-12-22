/* =========================================================
   AgroGestão — Caderno de campo / Operações
   ========================================================= */
(function () {
  'use strict';
  const App = window.App;
  const U = App.util;
  const C = App.calc;
  const P = App.parser;

  const PAGE_SIZE = 10;
  let campoPage = 1;
  let lastFilterSig = '';

  /* Estado local do filtro adicional de busca por Talhão / Safra / Cultura */
  const talhaoSearch = {
    safra: '',
    cultura: '',
    talhaoId: '',
    ativo: false
  };

  /* Formatação inteligente de dose/ha: < 1 L/ha -> mL/ha inteiro; < 1 Kg/ha -> g/ha inteiro */
  function fmtDoseHa(qtdBase, area, baseUnit) {
    if (P && typeof P.fmtDoseHa === 'function') {
      return P.fmtDoseHa(qtdBase, area, baseUnit);
    }
    const a = U.num(area);
    const q = U.num(qtdBase);
    if (!(a > 0)) return '—';
    const dose = q / a;
    if (baseUnit === 'sem') {
      return U.fmtQty(dose / 1000) + ' mil sem/ha';
    }
    if (baseUnit === 'L') {
      if (dose > 0 && dose < 1) {
        return Math.round(dose * 1000) + ' mL/ha';
      }
      return U.fmtQty(dose) + ' L/ha';
    }
    if (baseUnit === 'Kg') {
      if (dose > 0 && dose < 1) {
        return Math.round(dose * 1000) + ' g/ha';
      }
      return U.fmtQty(dose) + ' Kg/ha';
    }
    return U.fmtQty(dose) + ' ' + U.unitLabel(baseUnit || 'un') + '/ha';
  }

  /* Prioridade estrita:
     1. Safra -> 2. Cultura -> 3. Cultivo / Talhão
     Se o filtro adicional de Talhão estiver ativo, aplica-o especificamente. */
  function opsFiltradas() {
    const f = App.filters;
    let ops = App.state.operacoes.slice();

    if (talhaoSearch.ativo && (talhaoSearch.safra || talhaoSearch.cultura || talhaoSearch.talhaoId)) {
      if (talhaoSearch.safra) {
        ops = ops.filter(function (o) {
          const c = C.cultivo(o.cultivoId);
          const safraOp = o.safra || (c ? c.safra : '');
          return safraOp === talhaoSearch.safra;
        });
      }
      if (talhaoSearch.cultura) {
        ops = ops.filter(function (o) {
          const c = C.cultivo(o.cultivoId);
          return c && c.cultura === talhaoSearch.cultura;
        });
      }
      if (talhaoSearch.talhaoId) {
        ops = ops.filter(function (o) {
          const c = C.cultivo(o.cultivoId);
          return c && c.talhaoId === talhaoSearch.talhaoId;
        });
      }
      return ops.sort(U.byDateDesc);
    }

    // 1º: Safra
    if (f.safra) {
      ops = ops.filter(function (o) {
        const c = C.cultivo(o.cultivoId);
        const safraOp = o.safra || (c ? c.safra : '');
        return safraOp === f.safra;
      });
    }

    // 2º: Cultura
    if (f.cultura) {
      ops = ops.filter(function (o) {
        const c = C.cultivo(o.cultivoId);
        return c && c.cultura === f.cultura;
      });
    }

    // 3º: Cultivo / Talhão
    if (f.cultivo) {
      ops = ops.filter(function (o) {
        return o.cultivoId === f.cultivo;
      });
    }

    return ops.sort(U.byDateDesc);
  }

  /* Calcula área manejada única por cultivo/safra (evita somar 8,1 + 8,1 no mesmo talhão/safra) */
  function calcularAreaUnica(ops) {
    const porCultivo = {};
    ops.forEach(function (op) {
      const area = U.num(op.areaAplicada);
      if (area <= 0) return;
      const key = op.cultivoId || ('sem_' + (op.safra || ''));
      if (!porCultivo[key] || area > porCultivo[key]) {
        porCultivo[key] = area;
      }
    });
    return Object.keys(porCultivo).reduce(function (acc, k) {
      return acc + porCultivo[k];
    }, 0);
  }

  function categorizarItem(item, op) {
    const prod = item.produtoId ? C.produto(item.produtoId) : null;
    let cat = (prod && prod.tipo) ? prod.tipo : (op.tipo || 'Outros');
    const nomeNorm = U.norm(item.nome || '');
    const opTipoNorm = U.norm(op.tipo || '');

    if (cat === 'Adjuvante' && /oleo|óleo|agris|joint/.test(nomeNorm)) {
      cat = 'Óleo';
    } else if (cat === 'Adubação' && /ureia/.test(nomeNorm)) {
      cat = 'Ureia';
    } else if (cat === 'Herbicida' && /dessec|pre/.test(opTipoNorm)) {
      cat = 'Herbicida em pré';
    } else if (cat === 'Herbicida') {
      cat = 'Herbicida em pós';
    } else if (/ts\b|tratamento/.test(opTipoNorm) && (cat === 'Inseticida' || cat === 'Fungicida')) {
      cat = cat + ' TS';
    }
    return cat;
  }

  /* Agrupa custos das operações filtradas por categoria (total e R$/ha) */
  function agruparCustosOperacoes(ops) {
    const grupos = {};
    const areaUnica = calcularAreaUnica(ops);
    ops.forEach(function (op) {
      (op.produtos || []).forEach(function (item) {
        const custo = U.num(item.custo);
        if (custo <= 0) return;
        const cat = categorizarItem(item, op);
        grupos[cat] = (grupos[cat] || 0) + custo;
      });
      if (U.num(op.custoOutros) > 0) {
        grupos['Outros custos'] = (grupos['Outros custos'] || 0) + U.num(op.custoOutros);
      }
    });

    return Object.keys(grupos)
      .map(function (k) {
        const val = Math.round(grupos[k] * 100) / 100;
        const valHa = areaUnica > 0 ? Math.round((val / areaUnica) * 100) / 100 : 0;
        return { label: k, valor: val, valorHa: valHa };
      })
      .filter(function (x) { return x.valor > 0; })
      .sort(function (a, b) { return b.valor - a.valor; });
  }

  /* Monta bloco comparativo R$/ha EXCLUSIVO para UMA única cultura ao longo das safras */
  function gerarBlocoComparativoCultura(culturaNome) {
    if (!culturaNome) return null;

    const opsCultura = App.state.operacoes.filter(function (o) {
      const c = C.cultivo(o.cultivoId);
      return c && c.cultura === culturaNome;
    });
    if (!opsCultura.length) return null;

    const safrasSet = {};
    opsCultura.forEach(function (o) {
      const c = C.cultivo(o.cultivoId);
      const s = o.safra || (c ? c.safra : '');
      if (s) safrasSet[s] = true;
    });
    const safras = Object.keys(safrasSet).sort(function (a, b) {
      return String(a).localeCompare(String(b));
    });
    if (!safras.length) return null;

    const areaPorSafra = {};
    const talhoesPorSafra = {};
    const totalPorSafra = {};
    const matriz = {};
    const totalPorCategoria = {};

    safras.forEach(function (s) {
      const opsSafra = opsCultura.filter(function (o) {
        const c = C.cultivo(o.cultivoId);
        return (o.safra || (c ? c.safra : '')) === s;
      });
      areaPorSafra[s] = calcularAreaUnica(opsSafra);
      totalPorSafra[s] = 0;

      const tNames = {};
      opsSafra.forEach(function (o) {
        const c = C.cultivo(o.cultivoId);
        const t = c ? C.talhao(c.talhaoId) : null;
        if (t && t.nome) tNames[t.nome] = true;
      });
      talhoesPorSafra[s] = Object.keys(tNames).join(', ');

      opsSafra.forEach(function (op) {
        (op.produtos || []).forEach(function (item) {
          const custo = U.num(item.custo);
          if (custo <= 0) return;
          const cat = categorizarItem(item, op);
          if (!matriz[cat]) matriz[cat] = {};
          matriz[cat][s] = (matriz[cat][s] || 0) + custo;
          totalPorCategoria[cat] = (totalPorCategoria[cat] || 0) + custo;
          totalPorSafra[s] += custo;
        });
        if (U.num(op.custoOutros) > 0) {
          const cat = 'Outros custos';
          const co = U.num(op.custoOutros);
          if (!matriz[cat]) matriz[cat] = {};
          matriz[cat][s] = (matriz[cat][s] || 0) + co;
          totalPorCategoria[cat] = (totalPorCategoria[cat] || 0) + co;
          totalPorSafra[s] += co;
        }
      });
    });

    const categorias = Object.keys(matriz).sort(function (a, b) {
      return (totalPorCategoria[b] || 0) - (totalPorCategoria[a] || 0);
    });

    return {
      cultura: culturaNome,
      safras: safras,
      categorias: categorias,
      matriz: matriz,
      areaPorSafra: areaPorSafra,
      talhoesPorSafra: talhoesPorSafra,
      totalPorSafra: totalPorSafra
    };
  }

  function gerarComparativosPorCultura() {
    const f = App.filters;
    const cultivoSel = f.cultivo ? C.cultivo(f.cultivo) : null;
    const culturaAlvo = f.cultura || (cultivoSel ? cultivoSel.cultura : '');

    if (culturaAlvo) {
      const bloco = gerarBlocoComparativoCultura(culturaAlvo);
      return bloco ? [bloco] : [];
    }

    const culturasSet = {};
    App.state.operacoes.forEach(function (o) {
      const c = C.cultivo(o.cultivoId);
      if (c && c.cultura) culturasSet[c.cultura] = true;
    });
    return Object.keys(culturasSet)
      .sort(function (a, b) { return String(a).localeCompare(String(b)); })
      .map(function (cult) { return gerarBlocoComparativoCultura(cult); })
      .filter(Boolean);
  }

  const PIE_COLORS = [
    '#e06655', '#d9d9d9', '#6aa84f', '#76c7d0', '#6d9eeb', '#f6923d',
    '#f1c232', '#cc4125', '#38761d', '#e69138', '#3c78d8', '#8e7cc3'
  ];

  function renderTabelaComparativaBloco(compTable) {
    if (!compTable || !compTable.categorias.length) return '';
    const hasVariation = compTable.safras.length >= 2;
    const thSafras = compTable.safras.map(function (s) {
      const areaS = compTable.areaPorSafra[s] || 0;
      const talhaoS = compTable.talhoesPorSafra[s] || '';
      const subInfo = (talhaoS ? talhaoS + ' · ' : '') + U.fmt(areaS, 2) + ' ha';
      return '<th class="num">' + U.esc(s) + '<br><span style="font-weight:500;text-transform:none;letter-spacing:0;color:var(--muted)">(' + U.esc(subInfo) + ')</span></th>';
    }).join('');
    const thVar = hasVariation
      ? '<th class="num">Variação<br><span style="font-weight:500;text-transform:none;letter-spacing:0;color:var(--muted)">(' + U.esc(compTable.safras[compTable.safras.length - 2]) + ' → ' + U.esc(compTable.safras[compTable.safras.length - 1]) + ')</span></th>'
      : '';

    const rowsHtml = compTable.categorias.map(function (cat, idx) {
      const color = PIE_COLORS[idx % PIE_COLORS.length];
      const valsHa = compTable.safras.map(function (s) {
        const areaS = compTable.areaPorSafra[s] || 0;
        const totCat = (compTable.matriz[cat] && compTable.matriz[cat][s]) || 0;
        return areaS > 0 ? totCat / areaS : 0;
      });

      const tds = valsHa.map(function (vHa) {
        return '<td class="num">' + (vHa > 0 ? U.brl(vHa) + '/ha' : '<span class="text-muted">—</span>') + '</td>';
      }).join('');

      let tdVar = '';
      if (hasVariation) {
        const prev = valsHa[valsHa.length - 2];
        const curr = valsHa[valsHa.length - 1];
        if (prev > 0 && curr > 0) {
          const diffPct = ((curr - prev) / prev) * 100;
          const diffAbs = curr - prev;
          const cls = diffPct > 0.5 ? 'text-danger' : (diffPct < -0.5 ? 'text-success' : 'text-muted');
          const sinal = diffPct > 0 ? '+' : '';
          tdVar = '<td class="num ' + cls + '" style="font-weight:700">' +
            sinal + U.fmt(diffPct, 1) + '% <small style="font-weight:500">(' + sinal + U.brl(diffAbs) + ')</small>' +
          '</td>';
        } else if (curr > 0 && prev === 0) {
          tdVar = '<td class="num"><span class="badge badge-blue">Novo</span></td>';
        } else if (prev > 0 && curr === 0) {
          tdVar = '<td class="num"><span class="badge badge-slate">Não usado</span></td>';
        } else {
          tdVar = '<td class="num text-muted">—</td>';
        }
      }

      return '<tr>' +
        '<td><span style="display:inline-flex;align-items:center;gap:8px;font-weight:650;color:var(--slate-800)">' +
          '<span style="width:10px;height:10px;border-radius:3px;background:' + color + ';display:inline-block;flex:0 0 auto"></span>' +
          U.esc(cat) +
        '</span></td>' +
        tds + tdVar +
      '</tr>';
    }).join('');

    const totalHaPorSafra = compTable.safras.map(function (s) {
      const areaS = compTable.areaPorSafra[s] || 0;
      const totS = compTable.totalPorSafra[s] || 0;
      return areaS > 0 ? totS / areaS : 0;
    });

    const totalTds = totalHaPorSafra.map(function (vHa) {
      return '<td class="num">' + U.brl(vHa) + '/ha</td>';
    }).join('');

    let totalVarTd = '';
    if (hasVariation) {
      const prevT = totalHaPorSafra[totalHaPorSafra.length - 2];
      const currT = totalHaPorSafra[totalHaPorSafra.length - 1];
      if (prevT > 0 && currT > 0) {
        const diffPctT = ((currT - prevT) / prevT) * 100;
        const diffAbsT = currT - prevT;
        const clsT = diffPctT > 0.5 ? 'text-danger' : (diffPctT < -0.5 ? 'text-success' : 'text-muted');
        const sinalT = diffPctT > 0 ? '+' : '';
        totalVarTd = '<td class="num ' + clsT + '">' +
          sinalT + U.fmt(diffPctT, 1) + '% (' + sinalT + U.brl(diffAbsT) + ')' +
        '</td>';
      } else {
        totalVarTd = '<td class="num text-muted">—</td>';
      }
    }

    return '<div style="margin-top:22px;padding-top:18px;border-top:1px solid var(--border)">' +
      '<div class="table-title">' +
        '<div>' +
          '<div class="card-title" style="font-size:14.5px">' + U.icon('layers') + ' Evolução de custo por hectare (R$/ha) — Cultura: ' + U.esc(compTable.cultura) + '</div>' +
          '<div class="card-sub">Comparativo exclusivo de <strong>' + U.esc(compTable.cultura) + '</strong> entre safras (independente do talhão da rotação)' +
            (compTable.safras.length === 1 ? ' · Apenas 1 safra registrada até o momento para esta cultura.' : '') +
          '</div>' +
        '</div>' +
        '<span class="badge badge-green">' + compTable.safras.length + ' safra(s) de ' + U.esc(compTable.cultura) + '</span>' +
      '</div>' +
      '<div class="table-wrap">' +
        '<table class="data mini-table">' +
          '<thead><tr><th>Categoria de insumo (' + U.esc(compTable.cultura) + ')</th>' + thSafras + thVar + '</tr></thead>' +
          '<tbody>' + rowsHtml + '</tbody>' +
          '<tfoot><tr class="total-row"><td>Custo total / ha (' + U.esc(compTable.cultura) + ')</td>' + totalTds + totalVarTd + '</tr></tfoot>' +
        '</table>' +
      '</div>' +
    '</div>';
  }

  function renderCostPieCanvas(canvas, ops, titulo) {
    if (!canvas) return;
    const dados = agruparCustosOperacoes(ops);
    if (!dados.length) return;

    const total = dados.reduce(function (a, d) { return a + d.valor; }, 0);
    const areaUnica = calcularAreaUnica(ops);
    const totalHa = areaUnica > 0 ? total / areaUnica : 0;
    if (total <= 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = 960;
    const H = 440;
    canvas.width = W * dpr;
    canvas.height = H * dpr;

    const ctx = canvas.getContext('2d');
    ctx.save();
    ctx.scale(dpr, dpr);

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = '#0f241b';
    ctx.font = '700 17px Inter, Segoe UI, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(titulo || 'Divisão de custos (R$/ha)', W / 2, 32);

    const cx = W / 2;
    const cy = 236;
    const radius = 152;

    let startAngle = -Math.PI / 2;
    const slices = dados.map(function (d, idx) {
      const frac = d.valor / total;
      const sweep = frac * Math.PI * 2;
      const midAngle = startAngle + sweep / 2;
      const color = PIE_COLORS[idx % PIE_COLORS.length];
      const item = {
        label: d.label,
        valor: d.valor,
        valorHa: d.valorHa,
        pct: frac * 100,
        startAngle: startAngle,
        endAngle: startAngle + sweep,
        midAngle: midAngle,
        color: color
      };
      startAngle += sweep;
      return item;
    });

    slices.forEach(function (s) {
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, radius, s.startAngle, s.endAngle);
      ctx.closePath();
      ctx.fillStyle = s.color;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
    });

    const rightLabels = [];
    const leftLabels = [];
    slices.forEach(function (s) {
      const cos = Math.cos(s.midAngle);
      const sin = Math.sin(s.midAngle);
      const entry = {
        slice: s,
        anchorX: cx + cos * (radius * 0.88),
        anchorY: cy + sin * (radius * 0.88),
        elbowY: cy + sin * (radius + 22),
        y: cy + sin * (radius + 22)
      };
      if (cos >= 0) rightLabels.push(entry);
      else leftLabels.push(entry);
    });

    function resolveOverlap(list) {
      list.sort(function (a, b) { return a.y - b.y; });
      const minGap = 36;
      const topLimit = 62;
      const bottomLimit = H - 24;
      for (let i = 1; i < list.length; i++) {
        if (list[i].y - list[i - 1].y < minGap) {
          list[i].y = list[i - 1].y + minGap;
        }
      }
      if (list.length && list[list.length - 1].y > bottomLimit) {
        const shift = list[list.length - 1].y - bottomLimit;
        list.forEach(function (it) { it.y -= shift; });
      }
      if (list.length && list[0].y < topLimit) {
        list[0].y = topLimit;
        for (let i = 1; i < list.length; i++) {
          if (list[i].y - list[i - 1].y < minGap) {
            list[i].y = list[i - 1].y + minGap;
          }
        }
      }
    }

    resolveOverlap(rightLabels);
    resolveOverlap(leftLabels);

    const marginX = 36;

    function drawSideLabels(list, isRight) {
      list.forEach(function (it) {
        const s = it.slice;
        const endX = isRight ? W - marginX : marginX;
        const elbowX = isRight
          ? Math.max(cx + radius + 24, cx + Math.cos(s.midAngle) * (radius + 24))
          : Math.min(cx - radius - 24, cx + Math.cos(s.midAngle) * (radius + 24));

        ctx.beginPath();
        ctx.moveTo(it.anchorX, it.anchorY);
        ctx.lineTo(elbowX, it.y);
        ctx.lineTo(endX, it.y);
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 1.1;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(it.anchorX, it.anchorY, 2.5, 0, Math.PI * 2);
        ctx.fillStyle = '#475569';
        ctx.fill();

        ctx.textAlign = isRight ? 'right' : 'left';
        ctx.fillStyle = '#1e293b';
        ctx.font = '650 12.5px Inter, Segoe UI, system-ui, sans-serif';
        ctx.fillText(s.label, endX, it.y - 4);

        ctx.fillStyle = '#64748b';
        ctx.font = '500 11.5px Inter, Segoe UI, system-ui, sans-serif';
        const valDisplay = areaUnica > 0 ? (U.brl(s.valorHa) + '/ha') : U.brl(s.valor);
        const pctStr = U.fmt(s.pct, 1) + '% · ' + valDisplay;
        ctx.fillText(pctStr, endX, it.y + 13);
      });
    }

    drawSideLabels(rightLabels, true);
    drawSideLabels(leftLabels, false);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#64748b';
    ctx.font = '600 11.5px Inter, Segoe UI, system-ui, sans-serif';
    const rodape = areaUnica > 0
      ? ('Custo médio: ' + U.brl(totalHa) + '/ha')
      : ('Total geral: ' + U.brl(total));
    ctx.fillText(rodape, W / 2, H - 12);

    ctx.restore();
  }

  /* Helpers preservados em namespace compartilhado para reutilização futura em Talhões e Safras (lavouras.js) */
  App.campoAnalytics = {
    PIE_COLORS: PIE_COLORS,
    calcularAreaUnica: calcularAreaUnica,
    categorizarItem: categorizarItem,
    agruparCustosOperacoes: agruparCustosOperacoes,
    gerarBlocoComparativoCultura: gerarBlocoComparativoCultura,
    gerarComparativosPorCultura: gerarComparativosPorCultura,
    renderTabelaComparativaBloco: renderTabelaComparativaBloco,
    renderCostPieCanvas: renderCostPieCanvas
  };

  function formatPillProduto(p, areaOp) {
    const prod = p.produtoId ? C.produto(p.produtoId) : null;
    const ativos = prod && prod.ativos ? prod.ativos : '';
    const area = U.num(areaOp);
    const base = U.num(p.qtdBase !== undefined ? p.qtdBase : p.qtd);
    const baseUn = p.baseUnidade || (prod ? prod.unidade : p.unidade) || '';

    let doseTexto = '';
    let totalTooltip = '';
    if (baseUn === 'sem') {
      doseTexto = area > 0
        ? fmtDoseHa(base, area, 'sem')
        : (P && P.fmtSementes ? P.fmtSementes(base) : U.fmtQty(base) + ' sem');
      totalTooltip = 'Total aplicado: ' + (P && P.fmtSementes ? P.fmtSementes(base) : U.fmtQty(base) + ' sem');
    } else {
      doseTexto = area > 0
        ? fmtDoseHa(base, area, baseUn)
        : (U.fmtQty(p.qtd) + ' ' + U.unitLabel(p.unidade));
      totalTooltip = 'Total aplicado: ' + U.fmtQty(p.qtd) + ' ' + U.unitLabel(p.unidade);
    }

    return '<span class="prod-pill prod-pill-detail" title="' + U.esc(totalTooltip) + '">' +
      '<span class="prod-pill-top">' +
        '<span class="prod-pill-name">' + U.esc(p.nome) + '</span> ' +
        '<strong>' + U.esc(doseTexto) + '</strong>' +
      '</span>' +
      (ativos ? '<span class="prod-pill-active">' + U.esc(ativos) + '</span>' : '') +
    '</span>';
  }

  function renderPagination(totalItems, currentPage, totalPages) {
    if (totalPages <= 1) return '';

    const startItem = (currentPage - 1) * PAGE_SIZE + 1;
    const endItem = Math.min(currentPage * PAGE_SIZE, totalItems);

    const pages = [];
    if (totalPages <= 7) {
      for (let i = 1; i <= totalPages; i++) pages.push(i);
    } else {
      pages.push(1);
      let left = Math.max(2, currentPage - 1);
      let right = Math.min(totalPages - 1, currentPage + 1);
      if (currentPage <= 3) right = 4;
      if (currentPage >= totalPages - 2) left = totalPages - 3;
      if (left > 2) pages.push('…');
      for (let i = left; i <= right; i++) pages.push(i);
      if (right < totalPages - 1) pages.push('…');
      pages.push(totalPages);
    }

    const tabsHtml = pages.map(function (p) {
      if (p === '…') {
        return '<span style="padding:0 6px;color:var(--muted);font-weight:600;user-select:none">…</span>';
      }
      const active = p === currentPage;
      return '<button type="button" class="btn ' + (active ? 'btn-primary' : 'btn-outline') + ' btn-sm" ' +
        'data-action="campoIrPagina" data-page="' + p + '"' +
        (active ? ' aria-current="page"' : '') +
        ' style="min-width:36px;justify-content:center">' + p + '</button>';
    }).join('');

    const prevDisabled = currentPage <= 1 ? ' disabled style="opacity:0.5;pointer-events:none"' : '';
    const nextDisabled = currentPage >= totalPages ? ' disabled style="opacity:0.5;pointer-events:none"' : '';

    return '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;margin-top:16px;padding:12px 16px;background:#ffffff;border:1px solid var(--border);border-radius:14px">' +
      '<span style="font-size:12.5px;color:var(--muted);font-weight:500">Mostrando <strong>' + startItem + '–' + endItem + '</strong> de <strong>' + totalItems + '</strong> aplicações</span>' +
      '<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap" role="navigation" aria-label="Paginação do histórico">' +
        '<button type="button" class="btn btn-outline btn-sm" data-action="campoIrPagina" data-page="' + (currentPage - 1) + '"' + prevDisabled + '>Anterior</button>' +
        tabsHtml +
        '<button type="button" class="btn btn-outline btn-sm" data-action="campoIrPagina" data-page="' + (currentPage + 1) + '"' + nextDisabled + '>Próximo</button>' +
      '</div>' +
    '</div>';
  }

  App.views.campo = function () {
    const f = App.filters;

    // 1. Filtra culturas estritamente pela Safra selecionada
    const culturasDisp = f.safra
      ? Array.from(new Set(App.state.cultivos.filter(function (c) { return c.safra === f.safra; }).map(function (c) { return c.cultura; })))
      : C.culturas();

    if (f.cultura && culturasDisp.indexOf(f.cultura) === -1) {
      f.cultura = '';
    }

    // 2. Filtra Cultivo/Talhão estritamente por Safra AND Cultura
    const fCultivos = App.state.cultivos.filter(function (c) {
      if (f.safra && c.safra !== f.safra) return false;
      if (f.cultura && c.cultura !== f.cultura) return false;
      return true;
    }).sort(function (a, b) {
      return String(b.safra).localeCompare(String(a.safra)) || String(a.cultura).localeCompare(String(b.cultura));
    });

    if (f.cultivo && !fCultivos.some(function (c) { return c.id === f.cultivo; })) {
      f.cultivo = '';
    }

    // Opções do filtro adicional de busca por Talhão específico
    const culturasBuscaDisp = talhaoSearch.safra
      ? Array.from(new Set(App.state.cultivos.filter(function (c) { return c.safra === talhaoSearch.safra; }).map(function (c) { return c.cultura; })))
      : C.culturas();

    if (talhaoSearch.cultura && culturasBuscaDisp.indexOf(talhaoSearch.cultura) === -1) {
      talhaoSearch.cultura = '';
    }

    const talhoesLista = (App.state.talhoes || []).slice().sort(function (a, b) {
      return String(a.nome || '').localeCompare(String(b.nome || ''));
    });

    if (talhaoSearch.talhaoId && !talhoesLista.some(function (t) { return t.id === talhaoSearch.talhaoId; })) {
      talhaoSearch.talhaoId = '';
    }

    // Reinicia para a página 1 sempre que os filtros mudarem
    const filterSig = [
      f.safra || '',
      f.cultura || '',
      f.cultivo || '',
      talhaoSearch.ativo ? '1' : '0',
      talhaoSearch.safra || '',
      talhaoSearch.cultura || '',
      talhaoSearch.talhaoId || ''
    ].join('|');

    if (filterSig !== lastFilterSig) {
      campoPage = 1;
      lastFilterSig = filterSig;
    }

    const ops = opsFiltradas();
    const totalOps = ops.length;
    const totalPages = Math.max(1, Math.ceil(totalOps / PAGE_SIZE));
    if (campoPage > totalPages) campoPage = totalPages;
    if (campoPage < 1) campoPage = 1;

    const startIdx = (campoPage - 1) * PAGE_SIZE;
    const opsPagina = ops.slice(startIdx, startIdx + PAGE_SIZE);

    const hasMainFilter = !!(f.safra || f.cultura || f.cultivo);
    const hasTalhaoSearchFilter = !!(talhaoSearch.ativo && (talhaoSearch.safra || talhaoSearch.cultura || talhaoSearch.talhaoId));
    const hasAnyFilter = hasMainFilter || hasTalhaoSearchFilter;

    const labelTodosCultivos = f.cultura
      ? 'Todos os talhões de ' + f.cultura + (f.safra ? ' (' + f.safra + ')' : '')
      : (f.safra ? 'Todos os cultivos de ' + f.safra : 'Todos os cultivos');

    const gridRowStyle = 'display:grid;grid-template-columns:minmax(150px,1fr) minmax(150px,1fr) minmax(200px,1.25fr) 336px;align-items:end;gap:12px';
    const btnGroupStyle = 'display:grid;grid-template-columns:1fr 1fr;gap:8px;width:100%';
    const btnCellStyle = 'width:100%;justify-content:center;white-space:nowrap';

    const filters =
      '<div class="filters" style="' + gridRowStyle + '">' +
        '<label class="filter-field" style="min-width:0"><span class="filter-label">Safra</span><select class="select" style="width:100%" data-change="setFilter" data-filter="safra">' + U.options(C.safras(), f.safra, 'Todas as safras') + '</select></label>' +
        '<label class="filter-field" style="min-width:0"><span class="filter-label">Cultura</span><select class="select" style="width:100%" data-change="setFilter" data-filter="cultura">' + U.options(culturasDisp, f.cultura, 'Todas as culturas') + '</select></label>' +
        '<label class="filter-field" style="min-width:0"><span class="filter-label">Cultivo / Talhão</span><select class="select" style="width:100%" data-change="setFilter" data-filter="cultivo"><option value="">' + U.esc(labelTodosCultivos) + '</option>' +
          fCultivos.map(function (c) { return '<option value="' + c.id + '"' + (c.id === f.cultivo ? ' selected' : '') + '>' + U.esc(C.cultivoOpcao(c)) + '</option>'; }).join('') +
        '</select></label>' +
        '<div style="' + btnGroupStyle + '">' +
          '<button type="button" class="btn btn-primary" style="' + btnCellStyle + '" data-action="novaOperacao">' + U.icon('plus') + ' Nova operação</button>' +
          '<button type="button" class="btn btn-outline" style="' + btnCellStyle + '" data-action="novaOperacao" data-paste="1">' + U.icon('copy', 'icon-sm') + ' Colar anotação</button>' +
        '</div>' +
      '</div>';

    const talhaoFilterBar =
      '<div class="filters" style="margin-top:12px;' + gridRowStyle + ';background:#fdf6ef;border:1px solid #e6c6a8;box-shadow:0 2px 10px rgba(154,82,23,0.06)">' +
        '<label class="filter-field" style="min-width:0"><span class="filter-label" style="color:#8a4712">Safra (talhão)</span><select class="select" id="campoBuscaSafra" style="width:100%;border-color:#dfc0a3">' + U.options(C.safras(), talhaoSearch.safra, 'Todas as safras') + '</select></label>' +
        '<label class="filter-field" style="min-width:0"><span class="filter-label" style="color:#8a4712">Cultura (talhão)</span><select class="select" id="campoBuscaCultura" style="width:100%;border-color:#dfc0a3">' + U.options(culturasBuscaDisp, talhaoSearch.cultura, 'Todas as culturas') + '</select></label>' +
        '<label class="filter-field" style="min-width:0"><span class="filter-label" style="color:#8a4712">Talhão específico</span><select class="select" id="campoBuscaTalhao" style="width:100%;border-color:#dfc0a3"><option value="">Selecione um talhão…</option>' +
          talhoesLista.map(function (t) {
            const areaTxt = t.area ? ' (' + U.fmt(t.area, 2) + ' ha)' : '';
            return '<option value="' + t.id + '"' + (t.id === talhaoSearch.talhaoId ? ' selected' : '') + '>' + U.esc((t.nome || 'Talhão') + areaTxt) + '</option>';
          }).join('') +
        '</select></label>' +
        '<div style="' + btnGroupStyle + '">' +
          '<button type="button" class="btn btn-primary" style="' + btnCellStyle + ';background:#c4621a;border-color:#c4621a;color:#ffffff" data-action="verOperacoesTalhao">' + U.icon('search', 'icon-sm') + ' Ver operações</button>' +
          '<button type="button" class="btn btn-outline" style="' + btnCellStyle + ';background:#ffffff;border-color:#d8b493;color:#7c3e0e" data-action="limparFiltrosCampo">' + U.icon('x', 'icon-sm') + ' Limpar filtros</button>' +
        '</div>' +
      '</div>';

    // Contexto discreto do filtro selecionado acima do histórico
    let contextoBar = '';
    if (hasTalhaoSearchFilter) {
      const partes = [];
      if (talhaoSearch.talhaoId) {
        const tBusca = C.talhao(talhaoSearch.talhaoId);
        if (tBusca) partes.push('Talhão <strong>' + U.esc(tBusca.nome) + '</strong>');
      }
      if (talhaoSearch.safra) partes.push('Safra <strong>' + U.esc(talhaoSearch.safra) + '</strong>');
      if (talhaoSearch.cultura) partes.push('Cultura <strong>' + U.esc(talhaoSearch.cultura) + '</strong>');
      contextoBar = '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-top:14px;padding:8px 14px;background:#f4f8f5;border:1px solid #dce8df;border-radius:10px;font-size:13px;color:var(--slate-700)">' +
        '<span>Exibindo aplicações específicas de: ' + partes.join(' · ') + '</span>' +
        '<span class="badge badge-green">' + totalOps + ' aplicação(ões) encontrada(s)</span>' +
      '</div>';
    } else if (hasMainFilter) {
      const partes = [];
      if (f.safra) partes.push('Safra <strong>' + U.esc(f.safra) + '</strong>');
      if (f.cultura) partes.push('Cultura <strong>' + U.esc(f.cultura) + '</strong>');
      if (f.cultivo) {
        const cSel = C.cultivo(f.cultivo);
        const tSel = cSel ? C.talhao(cSel.talhaoId) : null;
        if (tSel) partes.push('Talhão <strong>' + U.esc(tSel.nome) + '</strong>');
      }
      contextoBar = '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-top:14px;padding:8px 14px;background:#f4f8f5;border:1px solid #dce8df;border-radius:10px;font-size:13px;color:var(--slate-700)">' +
        '<span>Filtrando histórico por: ' + partes.join(' · ') + '</span>' +
        '<span class="badge badge-green">' + totalOps + ' aplicação(ões) encontrada(s)</span>' +
      '</div>';
    }

    let listHtml = '';
    if (!ops.length) {
      listHtml = App.ui.cardEmpty(
        'Nenhuma aplicação neste filtro',
        hasAnyFilter
          ? 'Não há manejos registrados para a seleção atual.'
          : 'Nenhuma operação registrada no caderno de campo ainda.',
        (hasAnyFilter
          ? '<button type="button" class="btn btn-outline" data-action="limparFiltrosCampo">' + U.icon('x', 'icon-sm') + ' Limpar filtros</button> '
          : '') +
        '<button class="btn btn-primary" data-action="novaOperacao">' + U.icon('plus') + ' Nova operação</button>',
        'clipboard'
      );
    } else {
      listHtml = '<div class="timeline">' + opsPagina.map(function (op) {
        const c = C.cultivo(op.cultivoId);
        const t = c ? C.talhao(c.talhaoId) : null;
        const custoOp = U.num(op.custoInsumos) + U.num(op.custoOutros);
        const custoHa = U.num(op.areaAplicada) > 0 ? custoOp / U.num(op.areaAplicada) : 0;
        return '<div class="op-card">' +
          '<div class="op-head">' +
            '<div class="op-date"><strong>' + U.esc(String(op.data).slice(8, 10) || '—') + '</strong><span>' + U.esc(U.monthShort(op.data)) + '</span></div>' +
            '<div class="op-title"><strong>' + U.esc(op.tipo) + '</strong><span>' + (t ? U.esc(t.nome) : 'Talhão') + ' · ' + (c ? U.esc(c.cultura + ' · ' + c.safra) : '—') + '</span></div>' +
            '<div class="op-cost"><strong>' + U.brl(custoOp) + '</strong><span>' + U.fmt(op.areaAplicada, 2) + ' ha · ' + U.brl(custoHa) + '/ha</span></div>' +
          '</div>' +
          '<div class="op-products">' +
            (op.produtos || []).map(function (p) {
              return formatPillProduto(p, op.areaAplicada);
            }).join('') +
            (op.obs ? '<span class="prod-pill" title="' + U.esc(op.obs) + '">' + U.icon('edit', 'icon-sm') + ' ' + U.esc(op.obs.length > 42 ? op.obs.slice(0, 42) + '…' : op.obs) + '</span>' : '') +
          '</div>' +
          '<div class="op-foot">' +
            '<span class="meta">' + (op.produtos || []).length + ' produto(s) · aplicado em ' + U.fmt(op.areaAplicada, 2) + ' ha' + (op.custoOutros ? ' · outros ' + U.brl(op.custoOutros) : '') + '</span>' +
            '<span class="actions">' +
              '<button class="btn btn-outline btn-sm" data-action="editarOperacao" data-id="' + op.id + '">' + U.icon('edit', 'icon-sm') + ' Editar</button>' +
              '<button class="btn btn-outline btn-sm" data-action="copiarOperacao" data-id="' + op.id + '">' + U.icon('copy', 'icon-sm') + ' WhatsApp</button>' +
              '<button class="btn-icon danger" data-action="excluirOperacao" data-id="' + op.id + '" title="Excluir operação">' + U.icon('trash', 'icon-sm') + '</button>' +
            '</span>' +
          '</div>' +
        '</div>';
      }).join('') + '</div>' + renderPagination(totalOps, campoPage, totalPages);
    }

    return App.ui.pageHead(
      'Diário da lavoura',
      'Caderno de campo',
      'Lance manejos com área individual editável. Cole a anotação do WhatsApp e confira tudo antes de dar baixa no estoque.',
      ''
    ) + filters + talhaoFilterBar + contextoBar + '<div class="mt-4"></div>' + listHtml;
  };

  App.mount.campo = function () {
    const selSafra = document.getElementById('campoBuscaSafra');
    const selCultura = document.getElementById('campoBuscaCultura');
    const selTalhao = document.getElementById('campoBuscaTalhao');

    if (selSafra) {
      selSafra.addEventListener('change', function () {
        talhaoSearch.safra = selSafra.value;
        campoPage = 1;
        App.refresh();
      });
    }
    if (selCultura) {
      selCultura.addEventListener('change', function () {
        talhaoSearch.cultura = selCultura.value;
        campoPage = 1;
        App.refresh();
      });
    }
    if (selTalhao) {
      selTalhao.addEventListener('change', function () {
        talhaoSearch.talhaoId = selTalhao.value;
        campoPage = 1;
        App.refresh();
      });
    }
  };

  /* =========================================================
     Modal Nova / Editar Operação
     ========================================================= */
  function abrirOperacaoModal(opts) {
    opts = opts || {};
    const st = App.state;
    const editingOp = opts.op || null;

    if (!st.cultivos.length) {
      App.ui.toast('Inicie um cultivo antes de lançar operações.', 'error');
      return;
    }
    const f = App.filters;
    let cultivoDefault = editingOp ? editingOp.cultivoId : (talhaoSearch.ativo && talhaoSearch.talhaoId
      ? (C.cultivoOptions({ talhaoId: talhaoSearch.talhaoId, safra: talhaoSearch.safra, cultura: talhaoSearch.cultura })[0] || {}).id || f.cultivo
      : f.cultivo);
    if (!cultivoDefault) {
      const cands = C.cultivoOptions({ safra: f.safra, cultura: f.cultura });
      cultivoDefault = cands.length ? cands[0].id : st.cultivos[0].id;
    }
    const cultivoObj = C.cultivo(cultivoDefault);
    const areaDefault = editingOp ? U.num(editingOp.areaAplicada) : (cultivoObj ? cultivoObj.area : 0);
    const dataDefault = editingOp ? editingOp.data : U.today();
    const outrosDefault = editingOp ? U.fmt(editingOp.custoOutros || 0, 2) : '0,00';
    const obsDefault = editingOp ? (editingOp.obs || '') : '';

    const tipos = App.const.TIPOS_OPERACAO.slice();
    if (tipos.indexOf('Manejo') === -1) tipos.push('Manejo');
    const tipoDefault = editingOp ? editingOp.tipo : (opts.tipo || 'Dessecação');
    if (tipoDefault && tipos.indexOf(tipoDefault) === -1) tipos.push(tipoDefault);

    const modal = App.ui.modal({
      title: editingOp ? 'Editar operação / manejo' : 'Nova operação / manejo',
      subtitle: editingOp
        ? 'Altere data, área, produtos ou doses. O estoque será recalculado automaticamente.'
        : 'A área já vem do cultivo, mas pode ser alterada apenas nesta operação.',
      xl: true,
      body:
        '<form id="opForm">' +
          (!editingOp
            ? '<div class="paste-box">' +
                '<h4>' + U.icon('copy') + ' Colar anotação rápida <span style="font-weight:500;color:var(--muted)">(estilo WhatsApp)</span></h4>' +
                '<p>Uma linha por produto, com quantidade e unidade. Ex.: “160 ml baruc”, “3.5L finale”, “65 mil sem/ha milho”.</p>' +
                '<textarea class="textarea" id="opPaste" placeholder="Dessecação talhão 1&#10;160 ml baruc&#10;3.5L finale&#10;8L preciso xk&#10;1.6L joint"></textarea>' +
                '<div class="paste-row">' +
                  '<button type="button" class="btn btn-lime" id="interpretarBtn">' + U.icon('sparkles') + ' Interpretar texto</button>' +
                  '<span class="hint">O sistema identifica o manejo, o talhão, os produtos no estoque e converte mL/g/sc/sementes automaticamente.</span>' +
                '</div>' +
                '<div id="opParserWarn" class="mt-2"></div>' +
              '</div>'
            : '') +
          '<div class="grid-3">' +
            App.ui.field('Data <span class="req">*</span>', '<input class="input" type="date" name="data" required value="' + U.esc(dataDefault) + '">') +
            App.ui.field('Tipo de manejo', '<select class="select" name="tipo">' + U.options(tipos, tipoDefault) + '</select>') +
            App.ui.field('Cultivo / talhão <span class="req">*</span>', '<select class="select" name="cultivoId">' +
              C.cultivoOptions().map(function (c) { return '<option value="' + c.id + '"' + (c.id === cultivoDefault ? ' selected' : '') + '>' + U.esc(C.cultivoOpcao(c)) + '</option>'; }).join('') +
            '</select>') +
          '</div>' +
          '<div class="grid-2">' +
            App.ui.field('Área aplicada nesta operação (ha) <span class="req">*</span>', '<input class="input input-money" name="area" id="opArea" required inputmode="decimal" value="' + U.fmt(areaDefault, 2) + '">', 'Editável: ex. aplicar em apenas 5 ha de um cultivo de 10 ha.') +
            App.ui.field('Outro custo da operação (R$)', '<input class="input input-money" name="custoOutros" id="opCustoOutros" inputmode="decimal" value="' + U.esc(outrosDefault) + '">', 'Serviço, hora de máquina, análise etc.') +
          '</div>' +
          '<div id="opAreaHint" class="notice notice-slate" style="margin-bottom:14px"></div>' +
          '<div class="card-title" style="font-size:13px;margin-bottom:8px">' + U.icon('droplet') + ' Produtos e doses</div>' +
          '<div class="products-editor">' +
            '<div class="prod-edit-row-head"><span>Produto</span><span>Qtd.</span><span>Unid.</span><span class="right">Dose/ha · custo</span><span></span><span></span></div>' +
            '<div id="opProducts"></div>' +
            '<div style="padding:8px 10px;border-top:1px solid #eef3ee;background:#fbfdfb"><button type="button" class="btn btn-outline btn-sm" id="addOpRow">' + U.icon('plus', 'icon-sm') + ' Adicionar produto</button></div>' +
          '</div>' +
          '<div id="opStockWarn" class="mt-2"></div>' +
          App.ui.field('Observações', '<textarea class="textarea" name="obs" rows="2" style="min-height:64px" placeholder="Condições de aplicação, receita, responsável…">' + U.esc(obsDefault) + '</textarea>') +
        '</form>',
      footer:
        '<div class="total">Custo estimado <strong id="opTotal">R$ 0,00</strong></div>' +
        '<button class="btn btn-outline" data-close>Cancelar</button>' +
        '<button class="btn btn-primary" type="submit" form="opForm">' + U.icon('check') + (editingOp ? ' Salvar alterações' : ' Confirmar e baixar estoque') + '</button>',
      onMount: function (ov, close) {
        const form = ov.querySelector('#opForm');
        const editor = ov.querySelector('#opProducts');
        const warnBox = ov.querySelector('#opStockWarn');
        const parseWarn = ov.querySelector('#opParserWarn');
        const totalEl = ov.querySelector('#opTotal');
        const areaHint = ov.querySelector('#opAreaHint');
        let rowSeq = 0;

        function atualizaAreaHint() {
          const c = C.cultivo(form.cultivoId.value);
          areaHint.innerHTML = c
            ? U.icon('layers') + '<div>Área congelada do cultivo: <strong>' + U.fmt(c.area, 2) + ' ha</strong> · ' + U.esc(C.cultivoOpcao(c)) + '. A área desta operação pode ser menor.</div>'
            : 'Selecione o cultivo.';
        }

        function unidadeOptions(produto, selected) {
          const units = P.unitOptionsFor(produto);
          return units.map(function (u) { return '<option value="' + u + '"' + (u === selected ? ' selected' : '') + '>' + U.esc(U.unitLabel(u)) + '</option>'; }).join('');
        }

        function defaultUnitFor(prod) {
          if (!prod) return 'L';
          return prod.unidade === 'sem' ? 'mil sem' : prod.unidade;
        }

        function makeRow(data) {
          data = data || {};
          const p = data.produtoId ? C.produto(data.produtoId) : null;
          let initQtd = data.qtd;
          let initUnit = data.unidade || defaultUnitFor(p);
          if (p && p.unidade === 'sem' && initUnit === 'sem' && U.num(initQtd) >= 1000) {
            initQtd = U.num(initQtd) / 1000;
            initUnit = 'mil sem';
          }

          const div = document.createElement('div');
          div.className = 'prod-edit-row';
          div.dataset.row = 'r' + (++rowSeq);
          const opts = '<option value="">' + (data.nome && !p ? U.esc('⚠ ' + data.nome.slice(0, 26)) : 'Selecione o produto…') + '</option>' +
            C.opcoesProdutos().map(function (prod) {
              return '<option value="' + prod.id + '"' + (p && p.id === prod.id ? ' selected' : '') + '>' + U.esc(prod.nome) + '</option>';
            }).join('');
          div.innerHTML =
            '<select class="select" data-produto>' + opts + '</select>' +
            '<input class="input" data-qtd inputmode="decimal" placeholder="0" value="' + (initQtd !== undefined ? U.fmtQty(initQtd) : '') + '">' +
            '<select class="select" data-unidade>' + unidadeOptions(p, initUnit) + '</select>' +
            '<div class="dose">—</div>' +
            '<div class="row-cost">R$ 0,00</div>' +
            '<button type="button" class="remove-row" data-remove title="Remover">' + U.icon('trash', 'icon-sm') + '</button>';
          editor.appendChild(div);

          const prodSel = div.querySelector('[data-produto]');
          const unitSel = div.querySelector('[data-unidade]');
          const qtdInp = div.querySelector('[data-qtd]');
          prodSel.addEventListener('change', function () {
            const prod = C.produto(prodSel.value);
            unitSel.innerHTML = unidadeOptions(prod, defaultUnitFor(prod));
            recalc();
          });
          unitSel.addEventListener('change', recalc);
          qtdInp.addEventListener('input', recalc);
          div.querySelector('[data-remove]').addEventListener('click', function () {
            div.remove();
            recalc();
          });
          return div;
        }

        function recalc() {
          const area = U.num(form.area.value);
          let total = 0;
          const semEstoque = [];
          editor.querySelectorAll('.prod-edit-row').forEach(function (row) {
            const prod = C.produto(row.querySelector('[data-produto]').value);
            const qtd = U.num(row.querySelector('[data-qtd]').value);
            const unit = row.querySelector('[data-unidade]').value;
            const costEl = row.querySelector('.row-cost');
            const doseEl = row.querySelector('.dose');
            if (!prod || qtd <= 0) {
              costEl.textContent = 'R$ 0,00';
              doseEl.textContent = '—';
              return;
            }
            const conv = P.toBase(qtd, unit, prod);
            const custo = conv.qtd * U.num(prod.custoMedio);
            total += custo;

            if (prod.unidade === 'sem') {
              const sacas = U.num(prod.volumeEmb) > 0 ? conv.qtd / U.num(prod.volumeEmb) : 0;
              const embTag = prod.embalagem === 'BG' ? 'bg' : 'sc';
              doseEl.innerHTML = fmtDoseHa(conv.qtd, area, 'sem') + '<small>' + U.fmt(sacas, 2) + ' ' + embTag + ' · ' + U.brl(custo) + '</small>';
              doseEl.title = (P && P.fmtSementes ? P.fmtSementes(conv.qtd) : U.fmtQty(conv.qtd) + ' sem') + ' totais';
            } else {
              doseEl.innerHTML = fmtDoseHa(conv.qtd, area, prod.unidade) + '<small>' + U.brl(custo) + '</small>';
              doseEl.title = U.fmtQty(conv.qtd) + ' ' + U.unitLabel(prod.unidade) + ' totais';
            }
            costEl.textContent = U.brl(custo);

            let saldo = C.estoqueProduto(prod.id).saldo;
            if (editingOp) {
              const prev = (editingOp.produtos || []).filter((x) => x.produtoId === prod.id);
              saldo += prev.reduce((acc, x) => acc + U.num(x.qtdBase || x.qtd), 0);
            }
            if (conv.qtd > saldo + 0.0001) {
              if (prod.unidade === 'sem' && P && P.fmtSementes) {
                semEstoque.push(prod.nome + ': precisa ' + P.fmtSementes(conv.qtd) + ', saldo ' + P.fmtSementes(saldo));
              } else {
                semEstoque.push(prod.nome + ': precisa ' + U.fmtQty(conv.qtd) + ' ' + U.unitLabel(prod.unidade) + ', saldo ' + U.fmtQty(saldo) + ' ' + U.unitLabel(prod.unidade));
              }
            }
          });
          total += U.num(form.custoOutros.value);
          totalEl.textContent = U.brl(total);
          warnBox.innerHTML = semEstoque.length
            ? '<div class="notice notice-warn">' + U.icon('box') + '<div><strong>Estoque insuficiente:</strong> ' + semEstoque.map(U.esc).join(' · ') + '. Você ainda pode lançar, mas o saldo ficará negativo.</div></div>'
            : '';
        }

        function rebuildRows(produtos) {
          editor.innerHTML = '';
          if (!produtos || !produtos.length) { makeRow(); }
          else {
            produtos.forEach(function (p) {
              makeRow({ produtoId: p.produtoId, nome: p.nome, qtd: p.qtd, unidade: p.unidade });
            });
          }
          recalc();
        }

        atualizaAreaHint();
        rebuildRows(editingOp ? editingOp.produtos : (opts.produtos || null));

        form.cultivoId.addEventListener('change', function () {
          const c = C.cultivo(form.cultivoId.value);
          if (c) form.area.value = U.fmt(c.area, 2);
          atualizaAreaHint();
          recalc();
        });
        form.area.addEventListener('input', recalc);
        form.custoOutros.addEventListener('input', recalc);
        ov.querySelector('#addOpRow').addEventListener('click', function () { makeRow(); recalc(); });

        const interpBtn = ov.querySelector('#interpretarBtn');
        if (interpBtn) {
          interpBtn.addEventListener('click', function () {
            const texto = ov.querySelector('#opPaste').value;
            if (!texto.trim()) return App.ui.toast('Cole a anotação antes de interpretar.', 'warn');
            const res = P.interpretar(texto);
            if (res.tipo) {
              if (!Array.from(form.tipo.options).some((o) => o.value === res.tipo)) {
                const opt = document.createElement('option');
                opt.value = res.tipo; opt.textContent = res.tipo;
                form.tipo.appendChild(opt);
              }
              form.tipo.value = res.tipo;
            }
            if (res.cultivoId) {
              form.cultivoId.value = res.cultivoId;
              if (res.area) form.area.value = U.fmt(res.area, 2);
            }
            atualizaAreaHint();
            rebuildRows(res.produtos);
            parseWarn.innerHTML = res.avisos.length
              ? '<div class="notice notice-warn">' + U.icon('sparkles') + '<div>' + res.avisos.map(U.esc).join('<br>') + '</div></div>'
              : (res.produtos.length ? '<div class="notice notice-success">' + U.icon('check') + '<div>' + res.produtos.length + ' produto(s) interpretado(s). Confira quantidades, produtos e área antes de confirmar.</div></div>' : '');
            App.ui.toast(res.produtos.length + ' produto(s) encontrados. Revise a conferência.', res.desconhecidos.length ? 'warn' : 'success');
            form.area.scrollIntoView({ behavior: 'smooth', block: 'center' });
          });
        }

        form.addEventListener('submit', function (e) {
          e.preventDefault();
          const data = form.data.value;
          const tipo = form.tipo.value;
          const cultivoId = form.cultivoId.value;
          const c = C.cultivo(cultivoId);
          const area = U.num(form.area.value);
          const custoOutros = U.num(form.custoOutros.value);
          if (!data) return App.ui.toast('Informe a data.', 'error');
          if (!c) return App.ui.toast('Selecione o cultivo.', 'error');
          if (area <= 0) return App.ui.toast('Informe a área aplicada.', 'error');
          const rows = Array.from(editor.querySelectorAll('.prod-edit-row'));
          const produtos = [];
          let invalido = false;
          rows.forEach(function (row) {
            const prodId = row.querySelector('[data-produto]').value;
            const qtd = U.num(row.querySelector('[data-qtd]').value);
            const unit = row.querySelector('[data-unidade]').value;
            if (!prodId) {
              if (qtd > 0) invalido = true;
              return;
            }
            const prod = C.produto(prodId);
            if (!prod || qtd <= 0) { invalido = true; return; }
            const conv = P.toBase(qtd, unit, prod);
            const custoUnit = U.num(prod.custoMedio);
            produtos.push({
              produtoId: prod.id,
              nome: prod.nome,
              qtd: qtd,
              unidade: unit,
              qtdBase: conv.qtd,
              baseUnidade: prod.unidade,
              custoUnit: custoUnit,
              custo: Math.round(conv.qtd * custoUnit * 100) / 100
            });
          });
          if (invalido) return App.ui.toast('Há produto com quantidade zerada ou produto não selecionado. Ajuste a tabela.', 'error');
          if (!produtos.length) return App.ui.toast('Adicione pelo menos um produto à operação.', 'error');

          const talhao = C.talhao(c.talhaoId);
          const opId = editingOp ? editingOp.id : U.uid('op');
          const opPayload = {
            id: opId,
            cultivoId: cultivoId,
            safra: c.safra,
            data: data,
            tipo: tipo,
            areaAplicada: area,
            produtos: produtos,
            custoInsumos: Math.round(U.sum(produtos, 'custo') * 100) / 100,
            custoOutros: custoOutros,
            obs: form.obs.value.trim(),
            criadoEm: editingOp ? editingOp.criadoEm : U.nowISO()
          };

          if (editingOp) {
            const idx = App.state.operacoes.findIndex((o) => o.id === editingOp.id);
            if (idx > -1) App.state.operacoes[idx] = opPayload;
            App.state.movimentos = App.state.movimentos.filter((m) => !(m.refId === opId && (m.tipo === 'saida' || m.tipo === 'saida_avulsa')));
          } else {
            App.state.operacoes.push(opPayload);
            campoPage = 1;
          }

          produtos.forEach(function (p) {
            App.state.movimentos.push({
              id: U.uid('mov'),
              data: data,
              produtoId: p.produtoId,
              tipo: 'saida',
              qtd: p.qtdBase,
              unidade: p.baseUnidade,
              valorUnit: p.custoUnit,
              valorTotal: p.custo,
              refId: opId,
              descricao: tipo + ' · ' + (talhao ? talhao.nome : 'Talhão'),
              criadoEm: U.nowISO()
            });
          });
          App.persist();
          close();
          App.refresh();
          App.ui.toast(editingOp ? 'Operação atualizada e estoque recalculado.' : 'Operação lançada e estoque baixado.');
        });
      }
    });

    if (opts.paste && !editingOp) {
      setTimeout(function () {
        const ta = modal.querySelector('#opPaste');
        if (ta) ta.focus();
      }, 200);
    }
    return modal;
  }

  /* ---------------- Ações ---------------- */
  App.actions.verOperacoesTalhao = function () {
    const selSafra = document.getElementById('campoBuscaSafra');
    const selCultura = document.getElementById('campoBuscaCultura');
    const selTalhao = document.getElementById('campoBuscaTalhao');

    talhaoSearch.safra = selSafra ? selSafra.value : '';
    talhaoSearch.cultura = selCultura ? selCultura.value : '';
    talhaoSearch.talhaoId = selTalhao ? selTalhao.value : '';
    talhaoSearch.ativo = !!(talhaoSearch.safra || talhaoSearch.cultura || talhaoSearch.talhaoId);
    campoPage = 1;
    App.refresh();
  };
  App.actions.limparFiltrosCampo = function () {
    App.filters.safra = '';
    App.filters.cultura = '';
    App.filters.cultivo = '';
    talhaoSearch.safra = '';
    talhaoSearch.cultura = '';
    talhaoSearch.talhaoId = '';
    talhaoSearch.ativo = false;
    campoPage = 1;
    App.refresh();
  };
  App.actions.campoIrPagina = function (el) {
    const p = parseInt(el && el.dataset ? el.dataset.page : '1', 10);
    if (!isNaN(p) && p >= 1) {
      campoPage = p;
      App.refresh();
      const topEl = document.querySelector('.filters');
      if (topEl && topEl.scrollIntoView) {
        topEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  };
  App.actions.novaOperacao = function (el) {
    abrirOperacaoModal({ paste: !!(el && el.dataset && el.dataset.paste) });
  };
  App.actions.editarOperacao = function (el) {
    const op = App.state.operacoes.find((o) => o.id === el.dataset.id);
    if (!op) return;
    abrirOperacaoModal({ op: op });
  };
  App.actions.copiarOperacao = function (el) {
    const op = App.state.operacoes.find((o) => o.id === el.dataset.id);
    if (!op) return;
    const txt = P.resumoOperacao(op);
    Promise.resolve(U.copy(txt)).then(function (ok) {
      App.ui.toast(ok ? 'Resumo copiado para o WhatsApp.' : 'Não foi possível copiar automaticamente.', ok ? 'success' : 'error');
    });
  };
  App.actions.excluirOperacao = async function (el) {
    const op = App.state.operacoes.find((o) => o.id === el.dataset.id);
    if (!op) return;
    const ok = await App.ui.confirm({
      title: 'Excluir operação',
      message: 'Excluir <strong>' + U.esc(op.tipo) + '</strong> de ' + U.fmtDate(op.data) + '? A baixa de estoque vinculada será estornada.',
      confirmText: 'Excluir e estornar',
      danger: true
    });
    if (!ok) return;
    App.state.operacoes = App.state.operacoes.filter((o) => o.id !== op.id);
    App.state.movimentos = App.state.movimentos.filter((m) => !(m.refId === op.id && (m.tipo === 'saida' || m.tipo === 'saida_avulsa')));
    App.persist();
    App.refresh();
    App.ui.toast('Operação excluída e estoque estornado.');
  };
})();
