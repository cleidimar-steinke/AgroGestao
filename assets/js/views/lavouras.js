/* =========================================================
   AgroGestão — Talhões físicos e cultivos por safra
   ========================================================= */
(function () {
  'use strict';
  const App = window.App;
  const U = App.util;
  const C = App.calc;

  function scopeList(list) {
    if (window.AgroAuth && typeof window.AgroAuth.filterScoped === 'function') {
      return window.AgroAuth.filterScoped(list);
    }
    return Array.isArray(list) ? list : [];
  }

  function tagOwner(record) {
    if (window.AgroAuth && typeof window.AgroAuth.tagRecord === 'function') {
      return window.AgroAuth.tagRecord(record);
    }
    return record;
  }

  function ownerNote(record) {
    if (window.AgroAuth && typeof window.AgroAuth.renderOwnerNote === 'function') {
      return window.AgroAuth.renderOwnerNote(record);
    }
    return '';
  }

  function safrasParaDatalist() {
    const set = {};
    C.safras().concat(App.const.SAFRAS_SUGERIDAS).forEach(function (s) { if (s) set[s] = 1; });
    return Object.keys(set).sort().reverse();
  }

  function statusCultivo(c) {
    const colhs = scopeList(App.state.colheitas).filter((h) => h.cultivoId === c.id);
    if (colhs.length) return '<span class="badge badge-green"><span class="dot"></span>Colhido</span>';
    if (c.status === 'encerrado') return '<span class="badge badge-slate">Encerrado</span>';
    return '<span class="badge badge-amber"><span class="dot"></span>Em andamento</span>';
  }

  function obterColheitasCultivo(cultivoId) {
    return scopeList(App.state.colheitas || [])
      .filter(function (h) { return h.cultivoId === cultivoId; })
      .sort(U.byDateDesc);
  }

  function obterOperacoesCultivo(cultivoId) {
    return scopeList(App.state.operacoes || [])
      .filter(function (o) { return o.cultivoId === cultivoId; })
      .sort(U.byDateDesc);
  }

  function totalSacasColheita(h) {
    if (!h) return 0;
    if (h.sacasLiquidas !== undefined) return U.num(h.sacasLiquidas);
    if (h.sacas !== undefined) return U.num(h.sacas);
    if (h.qtdSacas !== undefined) return U.num(h.qtdSacas);
    const kg = U.num(h.pesoLiquido || h.kgLiquido || h.peso || h.qtdKg || 0);
    return kg > 0 ? kg / 60 : 0;
  }

  function resumoProdutividadeBadge(c) {
    const colhs = obterColheitasCultivo(c.id);
    if (!colhs.length) {
      return '<span class="cultivo-area" style="color:var(--muted);font-weight:600">Em cultivo</span>';
    }
    const totSacas = colhs.reduce(function (acc, h) { return acc + totalSacasColheita(h); }, 0);
    const areaBase = U.num(c.area) > 0 ? U.num(c.area) : U.sum(colhs, 'areaColhida');
    const scHa = areaBase > 0 ? totSacas / areaBase : 0;
    return '<span class="cultivo-area" title="' + U.esc(U.fmt(totSacas, 1) + ' sc em ' + U.fmt(areaBase, 2) + ' ha') + '">' + U.fmt(scHa, 1) + ' sc/ha</span>';
  }

  /* ---------------- Modal Histórico Completo do Cultivo ---------------- */
  function abrirHistoricoCultivo(cultivoId) {
    const c = C.cultivo(cultivoId);
    if (!c) return;
    const t = C.talhao(c.talhaoId);
    const ops = obterOperacoesCultivo(c.id);
    const colhs = obterColheitasCultivo(c.id);

    const custoTotal = ops.reduce(function (acc, op) {
      return acc + U.num(op.custoInsumos) + U.num(op.custoOutros);
    }, 0);
    const areaCultivo = U.num(c.area);
    const custoHa = areaCultivo > 0 ? custoTotal / areaCultivo : 0;

    const totalSacas = colhs.reduce(function (acc, h) { return acc + totalSacasColheita(h); }, 0);
    const areaColhida = colhs.reduce(function (acc, h) { return acc + U.num(h.areaColhida || 0); }, 0);
    const areaProd = areaCultivo > 0 ? areaCultivo : areaColhida;
    const prodHa = (colhs.length && areaProd > 0) ? (totalSacas / areaProd) : 0;

    const cultivaresHtml = (Array.isArray(c.cultivares) && c.cultivares.length)
      ? '<div class="notice notice-slate" style="flex-direction:column;align-items:stretch;gap:6px">' +
          '<div style="font-size:12px;font-weight:700;color:var(--slate-800)">Cultivares / híbridos nesta área:</div>' +
          '<div style="display:flex;flex-wrap:wrap;gap:6px">' +
            c.cultivares.map(function (cv) {
              const txt = (cv.nome ? cv.nome + ' · ' : '') + U.fmt(cv.area, 2) + ' ha' + (cv.obs ? ' (' + cv.obs + ')' : '');
              return '<span class="prod-pill" style="font-size:11.5px;padding:4px 9px">' + U.esc(txt) + '</span>';
            }).join('') +
          '</div>' +
        '</div>'
      : '';

    const opsHtml = ops.length
      ? '<div class="timeline" style="gap:8px">' + ops.map(function (op) {
          const custoOp = U.num(op.custoInsumos) + U.num(op.custoOutros);
          const custoOpHa = U.num(op.areaAplicada) > 0 ? custoOp / U.num(op.areaAplicada) : 0;
          const prodsTxt = (op.produtos || []).map(function (p) {
            return '<span class="prod-pill" style="font-size:11.5px;padding:3px 8px"><strong>' + U.esc(p.nome) + '</strong> · ' + U.fmtQty(p.qtd) + ' ' + U.esc(U.unitLabel(p.unidade)) + '</span>';
          }).join('');
          return '<div class="op-card" style="padding:10px 12px">' +
            '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">' +
              '<div>' +
                '<strong style="color:var(--slate-800);font-size:13.5px">' + U.esc(op.tipo) + '</strong>' +
                '<span style="margin-left:8px;font-size:12px;color:var(--muted)">' + U.esc(U.fmtDate(op.data)) + ' · ' + U.fmt(op.areaAplicada, 2) + ' ha</span>' +
              '</div>' +
              '<div style="text-align:right">' +
                '<strong style="color:var(--forest-800);font-size:13.5px">' + U.brl(custoOp) + '</strong>' +
                '<span style="display:block;font-size:11.5px;color:var(--muted)">' + U.brl(custoOpHa) + '/ha</span>' +
              '</div>' +
            '</div>' +
            (prodsTxt ? '<div class="op-products" style="margin-top:6px">' + prodsTxt + '</div>' : '') +
            (op.obs ? '<div style="margin-top:5px;font-size:11.5px;color:var(--muted)">' + U.esc(op.obs) + '</div>' : '') +
          '</div>';
        }).join('') + '</div>'
      : '<div class="notice notice-slate">' + U.icon('clipboard') + '<div>Nenhuma operação de manejo registrada para este cultivo ainda.</div></div>';

    const colhsHtml = colhs.length
      ? '<div class="table-wrap"><table class="data mini-table">' +
          '<thead><tr><th>Data</th><th>Romaneio</th><th class="num">Sacas entregues (líq.)</th></tr></thead>' +
          '<tbody>' + colhs.map(function (h) {
            const sc = totalSacasColheita(h);
            const romLabel = h.romaneio || h.numeroRomaneio || h.destino || h.armazem || h.obs || ('Romaneio #' + String(h.id || '').slice(-4));
            return '<tr>' +
              '<td>' + U.esc(U.fmtDate(h.data)) + '</td>' +
              '<td>' +
                '<a href="#colheita" data-action="irParaRomaneioColheita" data-id="' + U.esc(h.id || '') + '" data-cultivo="' + U.esc(c.id || '') + '" data-close ' +
                   'style="color:var(--forest-800);font-weight:700;text-decoration:underline;text-underline-offset:3px;display:inline-flex;align-items:center;gap:4px">' +
                  U.esc(romLabel) + ' ' + U.icon('arrow', 'icon-sm') +
                '</a>' +
              '</td>' +
              '<td class="num"><strong>' + U.fmt(sc, 2) + ' sc</strong></td>' +
            '</tr>';
          }).join('') + '</tbody>' +
        '</table></div>'
      : '<div class="notice notice-slate">' + U.icon('wheat') + '<div>Nenhuma colheita registrada ainda — status: <strong>Em cultivo</strong>.</div></div>';

    const temCustosGrafico = ops.some(function (op) {
      return (op.produtos || []).some(function (p) { return U.num(p.custo) > 0; }) || U.num(op.custoOutros) > 0;
    });

    const graficoHtml = temCustosGrafico
      ? '<div style="position:relative;margin-top:18px;padding:14px;background:#ffffff;border:1px solid var(--border);border-radius:14px">' +
          '<button type="button" id="btnExportarGraficoHist" title="Exportar gráfico em alta resolução (PNG)" ' +
            'style="position:absolute;top:12px;right:12px;z-index:2;display:inline-flex;align-items:center;gap:6px;padding:6px 11px;border-radius:10px;border:1px solid #d5e2da;background:#f7fbf8;color:#114b32;font-size:11.5px;font-weight:700;cursor:pointer;box-shadow:0 2px 6px rgba(15,36,27,0.06)">' +
            '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">' +
              '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path>' +
              '<circle cx="12" cy="13" r="4"></circle>' +
            '</svg>' +
            '<span>Exportar PNG</span>' +
          '</button>' +
          '<canvas id="cultivoHistPieCanvas" style="width:100%;height:auto;display:block"></canvas>' +
        '</div>'
      : '';

    App.ui.modal({
      title: 'Histórico do cultivo · ' + c.cultura + ' (' + c.safra + ')',
      subtitle: (t ? t.nome + ' · ' : '') + 'Área congelada: ' + U.fmt(c.area, 2) + ' ha',
      xl: true,
      body:
        '<div style="display:flex;flex-direction:column;gap:16px">' +
          cultivaresHtml +
          '<div>' +
            '<div class="card-title" style="font-size:13.5px;margin-bottom:8px">' + U.icon('droplet') + ' Operações realizadas (' + ops.length + ')</div>' +
            opsHtml +
          '</div>' +
          '<div>' +
            '<div class="card-title" style="font-size:13.5px;margin-bottom:8px">' + U.icon('wheat') + ' Colheitas (' + colhs.length + ')</div>' +
            colhsHtml +
          '</div>' +
          '<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:24px;padding:16px 24px 16px 12%;background:#f4f8f5;border:1px solid #dce8df;border-radius:14px">' +
            '<div style="display:flex;flex-direction:column;justify-content:center">' +
              '<div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.6px;color:var(--muted)">Custo por hectare</div>' +
              '<div style="font-size:22px;font-weight:800;color:var(--forest-800);margin-top:2px">' + U.brl(custoHa) + '<small style="font-size:13px;font-weight:600">/ha</small></div>' +
              '<div style="font-size:12px;color:var(--muted);margin-top:2px">Total acumulado: ' + U.brl(custoTotal) + '</div>' +
            '</div>' +
            '<div style="display:flex;flex-direction:column;justify-content:center;padding-left:10%">' +
              '<div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.6px;color:var(--muted)">Produtividade por hectare</div>' +
              '<div style="font-size:22px;font-weight:800;color:var(--forest-800);margin-top:2px">' +
                (colhs.length ? (U.fmt(prodHa, 1) + '<small style="font-size:13px;font-weight:600"> sc/ha</small>') : 'Em cultivo') +
              '</div>' +
              '<div style="font-size:12px;color:var(--muted);margin-top:2px">' +
                (colhs.length ? ('Total colhido: ' + U.fmt(totalSacas, 1) + ' sc') : 'Aguardando lançamento de colheita') +
              '</div>' +
            '</div>' +
          '</div>' +
          graficoHtml +
        '</div>',
      footer:
        '<button type="button" class="btn btn-outline" data-action="abrirCultivoCampo" data-id="' + c.id + '" data-close>' + U.icon('clipboard', 'icon-sm') + ' Ir para Caderno de campo</button>' +
        '<button type="button" class="btn btn-primary" data-close>Fechar</button>',
      onMount: function (ov) {
        const canvas = ov.querySelector('#cultivoHistPieCanvas');
        if (canvas && App.campoAnalytics && typeof App.campoAnalytics.renderCostPieCanvas === 'function') {
          const tituloGraf = 'Divisão de custos (R$/ha) — ' + c.cultura + ' · Safra ' + c.safra + (t ? ' (' + t.nome + ')' : '');
          App.campoAnalytics.renderCostPieCanvas(canvas, ops, tituloGraf);
        }
        const btnExport = ov.querySelector('#btnExportarGraficoHist');
        if (btnExport && canvas) {
          btnExport.addEventListener('click', function () {
            const hiCanvas = document.createElement('canvas');
            const scale = 3;
            hiCanvas.width = 960 * scale;
            hiCanvas.height = 440 * scale;
            const origDpr = window.devicePixelRatio;
            try {
              Object.defineProperty(window, 'devicePixelRatio', { value: scale, configurable: true });
              const tituloGraf = 'Divisão de custos (R$/ha) — ' + c.cultura + ' · Safra ' + c.safra + (t ? ' (' + t.nome + ')' : '');
              App.campoAnalytics.renderCostPieCanvas(hiCanvas, ops, tituloGraf);
            } finally {
              Object.defineProperty(window, 'devicePixelRatio', { value: origDpr, configurable: true });
            }
            const link = document.createElement('a');
            const nomeSlug = (c.cultura + '_' + c.safra + (t ? '_' + t.nome : '')).replace(/[^a-zA-Z0-9_-]+/g, '_');
            link.download = 'custos_' + nomeSlug + '.png';
            link.href = hiCanvas.toDataURL('image/png', 1.0);
            link.click();
            App.ui.toast('Gráfico exportado em alta resolução.');
          });
        }
      }
    });
  }

  App.views.lavouras = function () {
    const st = App.state;
    const safraRef = App.uiState.lavourasSafra || st.config.safraAtual || C.safras()[0] || '';
    const talhoesVisiveis = scopeList(st.talhoes);
    const cultivosVisiveis = scopeList(st.cultivos);
    const areaFisica = U.sum(talhoesVisiveis, 'area');

    const topActionsAndKpis =
      '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px;align-items:stretch">' +
        '<button type="button" class="btn btn-outline" data-action="novoTalhao" style="min-height:84px;height:100%;border-radius:16px;font-size:15px;font-weight:700;justify-content:center;gap:10px;background:#ffffff;box-shadow:0 2px 8px rgba(15,36,27,0.04)">' +
          U.icon('plus') + ' Novo talhão' +
        '</button>' +
        '<button type="button" class="btn btn-primary" data-action="iniciarCultivo" style="min-height:84px;height:100%;border-radius:16px;font-size:15px;font-weight:700;justify-content:center;gap:10px;box-shadow:0 4px 12px rgba(17,75,50,0.16)">' +
          U.icon('wheat') + ' Iniciar cultivo / safra' +
        '</button>' +
        '<div class="kpi" style="min-height:84px;padding:14px 18px;display:flex;flex-direction:column;justify-content:center;margin:0">' +
          '<div class="kpi-label">' + U.icon('layers') + ' Talhões físicos</div>' +
          '<div class="kpi-value" style="margin-top:4px">' + talhoesVisiveis.length + '</div>' +
        '</div>' +
        '<div class="kpi highlight" style="min-height:84px;padding:14px 18px;display:flex;flex-direction:column;justify-content:center;margin:0">' +
          '<div class="kpi-label">' + U.icon('sun') + ' Área cultivada</div>' +
          '<div class="kpi-value" style="margin-top:4px">' + U.fmt(areaFisica, 2) + ' <small>ha</small></div>' +
        '</div>' +
      '</div>';

    let body = '';
    if (!talhoesVisiveis.length) {
      body = '<div class="card mt-4">' + App.ui.empty(
        'Nenhum talhão cadastrado',
        'Cadastre as glebas físicas da propriedade com a área de referência. Depois inicie os cultivos de cada safra.',
        '<button class="btn btn-primary" data-action="novoTalhao">' + U.icon('plus') + ' Cadastrar talhão</button>',
        'layers'
      ) + '</div>';
    } else {
      const cards = talhoesVisiveis.map(function (t) {
        const cults = cultivosVisiveis.filter((c) => c.talhaoId === t.id);
        const grouped = {};
        cults.forEach(function (c) { (grouped[c.safra] = grouped[c.safra] || []).push(c); });
        const safras = Object.keys(grouped).sort().reverse();
        const usadosRef = U.sum(cults.filter((c) => c.safra === safraRef), 'area');
        const barSegs = cults.filter((c) => c.safra === safraRef).map(function (c) {
          const pct = U.num(t.area) > 0 ? Math.min(100, U.num(c.area) / U.num(t.area) * 100) : 0;
          return '<span style="width:' + pct + '%;background:' + U.culturaColor(c.cultura) + '" title="' + U.esc(c.cultura + ' · ' + U.fmt(c.area, 2) + ' ha') + '"></span>';
        }).join('');
        const grupos = safras.length ? safras.map(function (s) {
          return '<div style="margin-top:4px"><div style="font-size:9px;letter-spacing:.7px;text-transform:uppercase;font-weight:750;color:#8a9a90;padding:2px 2px">Safra ' + U.esc(s) + '</div>' +
            grouped[s].map(function (c) {
              return '<div class="cultivo-row" style="margin-top:4px">' +
                '<span class="cultivo-dot" style="background:' + U.culturaColor(c.cultura) + '"></span>' +
                '<div class="cultivo-info"><strong>' + U.esc(c.cultura) + '</strong><span>' + statusCultivo(c) + '</span>' + ownerNote(c) + '</div>' +
                resumoProdutividadeBadge(c) +
                '<button class="btn-icon" style="width:28px;height:28px;min-height:28px;padding:0;display:inline-flex;align-items:center;justify-content:center;line-height:0" title="Ver histórico do cultivo" data-action="verHistoricoCultivo" data-id="' + c.id + '">' + U.icon('clipboard', 'icon-sm') + '</button>' +
                '<button class="btn-icon danger" style="width:28px;height:28px;min-height:28px;padding:0;display:inline-flex;align-items:center;justify-content:center;line-height:0" title="Excluir cultivo" data-action="excluirCultivo" data-id="' + c.id + '">' + U.icon('trash', 'icon-sm') + '</button>' +
              '</div>';
            }).join('') + '</div>';
        }).join('') : '<div class="hint" style="padding:8px 4px">Nenhum cultivo iniciado. Use “+ Cultivo” para começar.</div>';

        return '<div class="talhao-card">' +
          '<div class="talhao-head">' +
            '<div><div class="talhao-name">' + U.esc(t.nome) + '</div><div class="talhao-meta">' + (t.obs ? U.esc(t.obs) : 'Talhão físico') + '</div>' + ownerNote(t) + '</div>' +
            '<div class="talhao-area"><strong>' + U.fmt(t.area, 2) + '</strong><span>hectares</span></div>' +
          '</div>' +
          '<div class="talhao-body">' +
            '<div style="display:flex;justify-content:space-between;font-size:10px;color:var(--muted);font-weight:650"><span>Ocupação em ' + U.esc(safraRef || '—') + '</span><span>' + U.fmt(usadosRef, 2) + ' / ' + U.fmt(t.area, 2) + ' ha</span></div>' +
            '<div class="area-bar">' + (barSegs || '<span style="width:0"></span>') + '</div>' +
            grupos +
          '</div>' +
          '<div class="talhao-actions">' +
            '<button class="btn btn-outline btn-sm" data-action="iniciarCultivo" data-id="' + t.id + '">' + U.icon('plus', 'icon-sm') + ' Cultivo</button>' +
            '<button class="btn btn-outline btn-sm" data-action="editarTalhao" data-id="' + t.id + '">' + U.icon('edit', 'icon-sm') + ' Editar</button>' +
            '<button class="btn btn-ghost btn-sm" data-action="excluirTalhao" data-id="' + t.id + '" title="Excluir talhão" style="flex:0 0 auto;color:#b91c1c">' + U.icon('trash', 'icon-sm') + '</button>' +
          '</div>' +
        '</div>';
      }).join('');

      body = '<div class="section-head"><div><div class="section-title">' + U.icon('layers') + ' Talhões e cultivos</div><div class="section-sub">A área do talhão é apenas referência. A área de cada cultivo fica congelada no momento em que a safra é iniciada.</div></div>' +
        '<label class="filter-field" style="max-width:210px"><span class="filter-label">Safra em destaque</span><select class="select" data-change="setLavourasSafra">' +
          U.options(C.safras(), safraRef, 'Todas as safras') + '</select></label></div>' +
        '<div class="talhao-grid">' + cards + '</div>';
    }

    return App.ui.pageHead(
      'Estrutura da lavoura',
      'Talhões e safras',
      'Cadastre as glebas físicas e divida cada talhão entre cultivos na mesma safra, com área congelada para o fechamento.',
      ''
    ) + '<datalist id="safrasList">' + safrasParaDatalist().map((s) => '<option value="' + U.esc(s) + '">').join('') + '</datalist>' +
    topActionsAndKpis + '<div class="mt-4"></div>' + body;
  };

  /* ---------------- Modal talhão ---------------- */
  function abrirFormTalhao(talhao) {
    const isEdit = !!talhao;
    App.ui.modal({
      title: isEdit ? 'Editar talhão' : 'Novo talhão físico',
      subtitle: isEdit ? 'A alteração de área não recalcula cultivos ou manejos já lançados.' : 'Gleba física de referência para os cultivos.',
      body:
        '<form id="talhaoForm">' +
          App.ui.field('Nome do talhão <span class="req">*</span>', '<input class="input" name="nome" required maxlength="80" placeholder="Ex.: Frente casa" value="' + U.esc(talhao ? talhao.nome : '') + '">') +
          '<div class="grid-2">' +
            App.ui.field('Área total de referência (ha) <span class="req">*</span>', '<input class="input input-money" name="area" required inputmode="decimal" placeholder="0,00" value="' + (talhao ? U.fmt(talhao.area, 2) : '') + '">') +
            App.ui.field('Observações', '<input class="input" name="obs" placeholder="Solo, acesso, histórico…" value="' + U.esc(talhao ? talhao.obs : '') + '">') +
          '</div>' +
          (isEdit ? '<div class="notice notice-warn">' + U.icon('calendar') + '<div><strong>Histórico imutável.</strong> Alterar a área do talhão não altera a área dos cultivos já iniciados nem a dos manejos passados.</div></div>' : '') +
        '</form>',
      footer:
        '<button class="btn btn-outline" data-close>Cancelar</button>' +
        '<button class="btn btn-primary" type="submit" form="talhaoForm">' + U.icon('check') + ' ' + (isEdit ? 'Salvar alterações' : 'Cadastrar talhão') + '</button>',
      onMount: function (ov, close) {
        ov.querySelector('#talhaoForm').addEventListener('submit', function (e) {
          e.preventDefault();
          const nome = this.nome.value.trim();
          const area = U.num(this.area.value);
          if (!nome) return App.ui.toast('Informe o nome do talhão.', 'error');
          if (area <= 0) return App.ui.toast('Informe uma área maior que zero.', 'error');
          if (isEdit) {
            talhao.nome = nome;
            talhao.area = area;
            talhao.obs = this.obs.value.trim();
            App.ui.toast('Talhão atualizado. Histórico preservado.');
          } else {
            App.state.talhoes.push(tagOwner({ id: U.uid('tal'), nome: nome, area: area, obs: this.obs.value.trim(), criadoEm: U.today() }));
            App.ui.toast('Talhão cadastrado.');
          }
          App.persist();
          close();
          App.refresh();
        });
      }
    });
  }

  /* ---------------- Modal iniciar cultivo ---------------- */
  function abrirFormCultivo(presetTalhaoId) {
    const st = App.state;
    const talhoesVisiveis = scopeList(st.talhoes);
    const cultivosVisiveis = scopeList(st.cultivos);
    if (!talhoesVisiveis.length) return App.ui.toast('Cadastre um talhão antes de iniciar um cultivo.', 'error');

    const safraAtual = st.config.safraAtual || C.safras()[0] || U.safraSugerida();

    // 1. Talhões em ordem alfabética, iniciando em "-- Selecionar --" quando não houver preset
    const talhoesOrd = talhoesVisiveis.slice().sort(function (a, b) {
      return String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR');
    });
    const talhaoSelecionado = presetTalhaoId || '';

    const talhaoOptions =
      '<option value=""' + (!talhaoSelecionado ? ' selected' : '') + '>-- Selecionar --</option>' +
      talhoesOrd.map(function (t) {
        return '<option value="' + t.id + '"' + (t.id === talhaoSelecionado ? ' selected' : '') + '>' +
          U.esc(t.nome) + ' — ' + U.fmt(t.area, 2) + ' ha' +
        '</option>';
      }).join('');

    App.ui.modal({
      title: 'Iniciar cultivo / safra',
      subtitle: 'A área destinada será gravada e congelada para o fechamento desta safra.',
      body:
        '<form id="cultivoForm">' +
          '<div class="grid-2">' +
            App.ui.field('Safra <span class="req">*</span>', '<input class="input" name="safra" list="safrasList" required placeholder="Ex.: 2025/26" value="' + U.esc(safraAtual) + '">', 'Você pode digitar qualquer identificação de safra.') +
            App.ui.field('Talhão físico <span class="req">*</span>', '<select class="select" name="talhaoId" required>' + talhaoOptions + '</select>') +
          '</div>' +
          '<div class="grid-2">' +
            App.ui.field('Cultura <span class="req">*</span>', '<select class="select" name="cultura">' + U.options(App.const.CULTURAS, 'Soja') + '</select>') +
            App.ui.field('Data de início', '<input class="input" type="date" name="dataInicio" value="' + U.today() + '">') +
          '</div>' +
          '<div style="margin-top:10px">' +
            '<div style="display:grid;grid-template-columns:1.25fr 0.7fr 1.25fr 38px;gap:8px;align-items:center;font-size:12px;font-weight:700;color:var(--slate-800);margin-bottom:6px">' +
              '<span>Cultivar / híbrido</span>' +
              '<span>Área (ha) <span class="req">*</span></span>' +
              '<span>Observações</span>' +
              '<span></span>' +
            '</div>' +
            '<div id="ncCultivaresList" style="display:flex;flex-direction:column;gap:8px"></div>' +
          '</div>' +
          '<div id="cultivoAreaHint" class="notice notice-info" style="margin-top:12px"></div>' +
          '<div class="notice notice-slate" style="margin-top:10px">' + U.icon('layers') + '<div>Todas as cultivares abaixo ficam registradas <strong>juntas neste cultivo</strong>, mantendo o mesmo manejo. Se precisar de aplicação extra em parte da área, informe na aba Operações.</div></div>' +
        '</form>',
      footer:
        '<button class="btn btn-outline" data-close>Cancelar</button>' +
        '<button class="btn btn-primary" type="submit" form="cultivoForm">' + U.icon('wheat') + ' Iniciar cultivo</button>',
      onMount: function (ov, close) {
        const form = ov.querySelector('#cultivoForm');
        const hint = ov.querySelector('#cultivoAreaHint');
        const listEl = ov.querySelector('#ncCultivaresList');

        function getAreaInfo() {
          const t = talhoesVisiveis.find(function (x) { return x.id === form.talhaoId.value; });
          const safra = form.safra.value.trim() || '—';
          if (!t) return { talhao: null, safra: safra, usados: 0, disp: 0 };
          const usados = U.sum(cultivosVisiveis.filter(function (c) { return c.talhaoId === t.id && c.safra === safra; }), 'area');
          const disp = Math.max(0, U.num(t.area) - usados);
          return { talhao: t, safra: safra, usados: usados, disp: disp };
        }

        function getSomaAtual() {
          return Array.from(listEl.querySelectorAll('.nc-area')).reduce(function (acc, inp) {
            return acc + U.num(inp.value);
          }, 0);
        }

        function atualizaHint() {
          const info = getAreaInfo();
          if (!info.talhao) {
            hint.innerHTML = U.icon('layers') + '<div>Selecione um talhão físico para calcular automaticamente a área disponível.</div>';
            return;
          }
          const alocando = getSomaAtual();
          const restante = info.disp - alocando;
          hint.innerHTML = U.icon('layers') +
            '<div><strong>' + U.esc(info.talhao.nome) + '</strong> tem ' + U.fmt(info.talhao.area, 2) + ' ha. ' +
            'Já destinados em ' + U.esc(info.safra) + ': <strong>' + U.fmt(info.usados, 2) + ' ha</strong>. ' +
            'Disponível: <strong>' + U.fmt(info.disp, 2) + ' ha</strong>. ' +
            'Restante após linhas acima: <strong style="color:' + (restante < -0.001 ? '#dc2626' : '#15803d') + '">' + U.fmt(restante, 2) + ' ha</strong>.</div>';
        }

        function addRow(areaInicial) {
          const isFirst = listEl.children.length === 0;
          const row = document.createElement('div');
          row.className = 'nc-row';
          row.style.cssText = 'display:grid;grid-template-columns:1.25fr 0.7fr 1.25fr 38px;gap:8px;align-items:center';
          row.innerHTML =
            '<input type="text" class="input nc-cultivar" placeholder="Ex.: Cultivar / semente" />' +
            '<input type="text" inputmode="decimal" class="input input-money nc-area" placeholder="0,00" value="' + (areaInicial > 0 ? U.fmt(areaInicial, 2) : '') + '" required />' +
            '<input type="text" class="input nc-obs" placeholder="Ciclo, cabeceira…" />' +
            (isFirst
              ? '<button type="button" class="btn btn-outline nc-add" title="Adicionar +" aria-label="Adicionar +" style="height:40px;min-height:40px;padding:0;font-size:18px;font-weight:700;display:inline-flex;align-items:center;justify-content:center">+</button>'
              : '<button type="button" class="btn btn-outline nc-rem" title="Remover" aria-label="Remover" style="height:40px;min-height:40px;padding:0;font-size:18px;color:#b91c1c;display:inline-flex;align-items:center;justify-content:center">−</button>'
            );
          listEl.appendChild(row);

          row.querySelector('.nc-area').addEventListener('input', atualizaHint);
          const btnAdd = row.querySelector('.nc-add');
          if (btnAdd) {
            btnAdd.addEventListener('click', function () {
              const info = getAreaInfo();
              const restante = info.talhao ? Math.max(0, info.disp - getSomaAtual()) : 0;
              addRow(restante);
              atualizaHint();
              const inputs = listEl.querySelectorAll('.nc-cultivar');
              if (inputs.length) inputs[inputs.length - 1].focus();
            });
          }
          const btnRem = row.querySelector('.nc-rem');
          if (btnRem) {
            btnRem.addEventListener('click', function () {
              row.remove();
              atualizaHint();
            });
          }
        }

        const initialInfo = getAreaInfo();
        addRow(initialInfo.talhao ? initialInfo.disp : 0);

        form.talhaoId.addEventListener('change', function () {
          const info = getAreaInfo();
          const firstArea = listEl.querySelector('.nc-area');
          if (listEl.children.length === 1 && firstArea) {
            firstArea.value = info.talhao && info.disp > 0 ? U.fmt(info.disp, 2) : '';
          }
          atualizaHint();
        });
        form.safra.addEventListener('change', atualizaHint);
        form.safra.addEventListener('input', atualizaHint);
        atualizaHint();

        form.addEventListener('submit', function (e) {
          e.preventDefault();
          const safra = form.safra.value.trim();
          const talhao = talhoesVisiveis.find(function (x) { return x.id === form.talhaoId.value; });
          const cultura = form.cultura.value;
          if (!safra) return App.ui.toast('Informe a safra.', 'error');
          if (!talhao) return App.ui.toast('Selecione o talhão físico.', 'error');

          const cultivares = Array.from(listEl.querySelectorAll('.nc-row')).map(function (r) {
            return {
              nome: r.querySelector('.nc-cultivar').value.trim(),
              area: U.num(r.querySelector('.nc-area').value),
              obs: r.querySelector('.nc-obs').value.trim()
            };
          }).filter(function (cv) { return cv.area > 0; });

          if (!cultivares.length) return App.ui.toast('Informe a área de pelo menos uma cultivar.', 'error');

          const areaTotal = cultivares.reduce(function (acc, cv) { return acc + cv.area; }, 0);
          if (areaTotal > U.num(talhao.area) + 0.0001) {
            App.ui.toast('A soma das áreas (' + U.fmt(areaTotal, 2) + ' ha) não pode ser maior que a área total do talhão (' + U.fmt(talhao.area, 2) + ' ha).', 'error');
            return;
          }

          const obsResumo = cultivares.map(function (cv) {
            const label = cv.nome ? cv.nome + ' (' + U.fmt(cv.area, 2) + ' ha)' : U.fmt(cv.area, 2) + ' ha';
            return cv.obs ? label + ' · ' + cv.obs : label;
          }).join('; ');

          st.cultivos.push(tagOwner({
            id: U.uid('cul'),
            safra: safra,
            talhaoId: talhao.id,
            cultura: cultura,
            area: areaTotal,
            cultivares: cultivares,
            dataInicio: form.dataInicio.value || U.today(),
            status: 'ativo',
            obs: obsResumo,
            criadoEm: U.nowISO()
          }));
          App.persist();
          close();
          App.actions.limparFiltros(false);
          App.refresh();
          App.ui.toast('Cultivo iniciado: ' + cultura + ' · ' + U.fmt(areaTotal, 2) + ' ha · safra ' + safra + '.');
        });
      }
    });
  }

  /* ---------------- Ações ---------------- */
  App.actions.irParaRomaneioColheita = function (el) {
    const colheitaId = el && el.dataset ? el.dataset.id : '';
    const cultivoId = el && el.dataset ? el.dataset.cultivo : '';
    if (cultivoId) App.filters.cultivo = cultivoId;
    if (colheitaId) App.uiState.destaqueColheitaId = colheitaId;
    if (typeof App.go === 'function') App.go('colheita');
    else if (typeof App.navigate === 'function') App.navigate('colheita');
    else {
      window.location.hash = '#colheita';
      App.refresh();
    }
  };
  App.actions.verHistoricoCultivo = function (el) {
    if (el && el.dataset && el.dataset.id) {
      abrirHistoricoCultivo(el.dataset.id);
    }
  };
  App.actions.novoTalhao = function () { abrirFormTalhao(null); };
  App.actions.editarTalhao = function (el) {
    const t = C.talhao(el.dataset.id);
    if (t) abrirFormTalhao(t);
  };
  App.actions.excluirTalhao = async function (el) {
    const t = C.talhao(el.dataset.id);
    if (!t) return;
    const cults = App.state.cultivos.filter((c) => c.talhaoId === t.id);
    if (cults.length) {
      App.ui.toast('Este talhão possui ' + cults.length + ' cultivo(s). Exclua os cultivos primeiro para preservar o histórico.', 'error');
      return;
    }
    const ok = await App.ui.confirm({
      title: 'Excluir talhão',
      message: 'Excluir o talhão <strong>' + U.esc(t.nome) + '</strong>? Esta ação não afeta outros dados.',
      confirmText: 'Excluir',
      danger: true
    });
    if (!ok) return;
    App.state.talhoes = App.state.talhoes.filter((x) => x.id !== t.id);
    App.persist();
    App.refresh();
    App.ui.toast('Talhão excluído.');
  };
  App.actions.iniciarCultivo = function (el) {
    abrirFormCultivo(el && el.dataset ? el.dataset.id : null);
  };
  App.actions.excluirCultivo = async function (el) {
    const c = C.cultivo(el.dataset.id);
    if (!c) return;
    const ops = App.state.operacoes.filter((o) => o.cultivoId === c.id);
    const colhs = App.state.colheitas.filter((h) => h.cultivoId === c.id);
    if (ops.length || colhs.length) {
      App.ui.toast('Este cultivo possui ' + ops.length + ' operação(ões) e ' + colhs.length + ' colheita(s). Exclua os lançamentos antes para manter o histórico consistente.', 'error');
      return;
    }
    const ok = await App.ui.confirm({
      title: 'Excluir cultivo',
      message: 'Excluir o cultivo <strong>' + U.esc(C.cultivoNome(c)) + '</strong> com área de ' + U.fmt(c.area, 2) + ' ha?',
      confirmText: 'Excluir cultivo',
      danger: true
    });
    if (!ok) return;
    App.state.cultivos = App.state.cultivos.filter((x) => x.id !== c.id);
    if (App.filters.cultivo === c.id) App.filters.cultivo = '';
    App.persist();
    App.refresh();
    App.ui.toast('Cultivo excluído.');
  };
  App.actions.setLavourasSafra = function (el) {
    App.uiState.lavourasSafra = el.value;
    App.refresh();
  };
})();
