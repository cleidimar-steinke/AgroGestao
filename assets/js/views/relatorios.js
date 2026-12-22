/* =========================================================
   AgroGestão — Relatórios (PDF/Excel) e gráficos
   ========================================================= */
(function () {
  'use strict';
  const App = window.App;
  const U = App.util;
  const C = App.calc;

  const R = (App.reports = {});

  R.dashboard = function () {
    const d = C.dashboard(App.filters);
    const rows = [['Safra', 'Talhão', 'Cultura', 'Área (ha)', 'Custo insumos (R$)', 'Outros custos (R$)', 'Custo total (R$)', 'Custo/ha (R$)', 'Custo (sc/ha)', 'Produtividade (sc/ha)', 'Sacas colhidas', 'Faturamento bruto (R$)', 'Faturamento líquido (R$)', 'Rentabilidade (R$)', 'Rentabilidade/ha (R$)']];
    d.rows.forEach(function (r) {
      rows.push([r.safra, r.talhao ? r.talhao.nome : '', r.cultura, r.area, r.custoInsumos, r.custoOutros, r.custoTotal, r.custoHa, r.custoScHa, r.produtividade, r.sacas,
        r.faturamentoBruto, r.faturamentoLiquido, r.rentabilidade, r.rentHa]);
    });
    const t = d.totals;
    rows.push(['TOTAL', '', '', t.area, t.custoInsumos, t.custoOutros, t.custoTotal, t.custoHa, t.custoScHa, t.produtividade, t.sacas, t.faturamentoBruto, t.faturamentoLiquido, t.rentabilidade, t.rentHa]);
    return { title: 'Dashboard consolidado por cultivo', rows: rows };
  };

  R.talhoes = function () {
    const rows = [['Talhão', 'Área física (ha)', 'Safra', 'Cultura', 'Área do cultivo (ha)', 'Início', 'Status', 'Observação']];
    App.state.talhoes.forEach(function (t) {
      const cults = App.state.cultivos.filter((c) => c.talhaoId === t.id);
      if (!cults.length) rows.push([t.nome, t.area, '', '', '', '', 'Sem cultivo', t.obs || '']);
      cults.forEach(function (c) {
        rows.push([t.nome, t.area, c.safra, c.cultura, c.area, c.dataInicio, c.status === 'encerrado' ? 'Encerrado' : 'Ativo', c.obs || '']);
      });
    });
    return { title: 'Talhões e cultivos por safra', rows: rows };
  };

  R.operacoes = function () {
    const rows = [['Data', 'Safra', 'Talhão', 'Cultura', 'Tipo', 'Área aplicada (ha)', 'Produtos', 'Custo insumos (R$)', 'Outros custos (R$)', 'Custo total (R$)', 'Custo/ha (R$)', 'Observação']];
    App.state.operacoes.slice().sort(U.byDateDesc).forEach(function (o) {
      const c = C.cultivo(o.cultivoId);
      const t = c ? C.talhao(c.talhaoId) : null;
      const prods = (o.produtos || []).map((p) => p.nome + ' ' + U.fmtQty(p.qtd) + ' ' + U.unitLabel(p.unidade)).join(' | ');
      const custoTotal = U.num(o.custoInsumos) + U.num(o.custoOutros);
      rows.push([o.data, o.safra || (c ? c.safra : ''), t ? t.nome : '', c ? c.cultura : '', o.tipo, o.areaAplicada, prods, o.custoInsumos, o.custoOutros, custoTotal, U.num(o.areaAplicada) > 0 ? custoTotal / U.num(o.areaAplicada) : 0, o.obs || '']);
    });
    return { title: 'Caderno de campo — operações', rows: rows };
  };

  R.estoque = function () {
    const rows = [['Produto', 'Tipo', 'Ativos', 'Concentração', 'Formulação', 'Embalagem', 'Volume/emb.', 'Unidade', 'Saldo', 'Embalagens restantes', 'Dose padrão/ha', 'Área disponível (ha)', 'Custo médio (R$)', 'Valor em estoque (R$)', 'Status']];
    App.state.produtos.slice().sort((a, b) => String(a.nome).localeCompare(String(b.nome))).forEach(function (p) {
      const e = C.estoqueProduto(p.id);
      const emb = C.embalagensRestantes(e.saldo, p);
      const area = C.areaDisponivelProduto(e.saldo, p);
      rows.push([p.nome, p.tipo, p.ativos, p.concentracao, p.formulacao, p.embalagem, p.volumeEmb, p.unidade, e.saldo, emb === null ? '' : emb, p.dosePadrao, area === null ? '' : area, e.custoMedio, Math.max(0, e.valor), e.saldo > 0.0001 ? 'Em Estoque' : 'Zerado']);
    });
    return { title: 'Estoque atual', rows: rows };
  };

  R.notas = function () {
    const rows = [['Nº NF', 'Data', 'Fornecedor', 'Origem', 'Fonte', 'Vencimento', 'Safra', 'Itens', 'Total (R$)']];
    App.state.notas.slice().sort(U.byDateDesc).forEach(function (n) {
      const origem = n.origem === 'ia' ? 'IA (foto/PDF)' : n.origem === 'xml' ? 'XML NF-e' : 'Manual';
      rows.push([n.numero, n.data, n.fornecedor, origem, n.fonte, n.vencimento, n.safra, (n.itens || []).length, n.total]);
    });
    return { title: 'Notas fiscais de compra', rows: rows };
  };

  R.notasItens = function () {
    const rows = [['Nº NF', 'Data', 'Fornecedor', 'Produto', 'Tipo', 'Ativos', 'Embalagem', 'Volume/emb.', 'Unidades', 'Qtd total', 'Unidade', 'Valor unit. (R$)', 'Valor total (R$)']];
    App.state.notas.forEach(function (n) {
      (n.itens || []).forEach(function (i) {
        rows.push([n.numero, n.data, n.fornecedor, i.nome, i.tipo, i.ativos, i.embalagem, i.volumeEmb, i.unidades, i.qtdTotal, i.unidade, i.valorUnit, i.valorTotal]);
      });
    });
    return { title: 'Itens das notas de compra', rows: rows };
  };

  R.colheitas = function () {
    const rows = [['Data', 'Safra', 'Cultura', 'Talhão', 'Local', 'Peso bruto (kg)', 'Umidade (%)', 'Impureza (%)', 'PH', 'Triguilho (%)', 'Descontos (kg)', 'Sacas brutas', 'Sacas líquidas', 'Produtividade (sc/ha)', 'Observação']];
    App.state.colheitas.slice().sort(U.byDateDesc).forEach(function (h) {
      const c = C.cultivo(h.cultivoId);
      const t = c ? C.talhao(c.talhaoId) : null;
      const prod = c && U.num(c.area) > 0 ? U.num(h.sacasLiquidas) / U.num(c.area) : 0;
      rows.push([h.data, h.safra, h.cultura, t ? t.nome : '', h.local, h.pesoBruto, h.umidade, h.impureza, h.ph, h.triguilho, h.descontosKg, h.sacasBrutas, h.sacasLiquidas, prod, h.obs || '']);
    });
    return { title: 'Colheitas', rows: rows };
  };

  R.faturamento = function () {
    const rows = [['Data', 'Safra', 'Cultura', 'Local', 'Sacas', 'Cotação (R$/sc)', 'Valor bruto (R$)', 'Funrural (%)', 'Valor líquido (R$)', 'Status', 'Observação']];
    App.state.retiradas.slice().sort(U.byDateDesc).forEach(function (r) {
      rows.push([r.data, r.safra, r.cultura, r.local, r.sacas, r.cotacao, r.valorBruto, r.funrural, r.valorLiquido, r.status, r.obs || '']);
    });
    return { title: 'Faturamento de grãos', rows: rows };
  };

  R.armazem = function () {
    const rows = [['Safra', 'Cultura', 'Local', 'Entregue (sc)', 'Faturado (sc)', 'Saldo (sc)']];
    C.saldoArmazem().forEach(function (r) {
      rows.push([r.safra, r.cultura, r.local, r.entregue, r.faturado, r.saldo]);
    });
    return { title: 'Saldo de armazém por local', rows: rows };
  };

  R.financeiro = function () {
    const rows = [['Data', 'Descrição', 'Tipo', 'Categoria', 'Fonte', 'Valor (R$)', 'Status', 'Safra', 'Vencimento', 'Cultivo', 'Origem']];
    App.state.financeiro.slice().sort(U.byDateDesc).forEach(function (e) {
      const c = e.cultivoId ? C.cultivo(e.cultivoId) : null;
      const origem = e.refTipo === 'nota' ? 'NF' : e.refTipo === 'retirada' ? 'Faturamento' : e.refTipo === 'saida' ? 'Saída de estoque' : 'Manual';
      rows.push([e.data, e.descricao, e.tipo === 'receber' ? 'A receber' : 'A pagar', e.categoria, e.fonte, e.valor, e.status, e.safra, e.vencimento, c ? C.cultivoNome(c) : '', origem]);
    });
    return { title: 'Financeiro', rows: rows };
  };

  R.produtos = function () {
    const rows = [['Produto', 'Tipo', 'Ativos', 'Concentração', 'Formulação', 'Embalagem', 'Volume/emb.', 'Unidade', 'Dose padrão/ha', 'Custo médio (R$)']];
    App.state.produtos.forEach(function (p) {
      const e = C.estoqueProduto(p.id);
      rows.push([p.nome, p.tipo, p.ativos, p.concentracao, p.formulacao, p.embalagem, p.volumeEmb, p.unidade, p.dosePadrao, e.custoMedio]);
    });
    return { title: 'Catálogo de produtos', rows: rows };
  };

  const CARDS = [
    { rel: 'dashboard', title: 'Dashboard consolidado', desc: 'Área, custos, produtividade, faturamento e rentabilidade por cultivo — respeita os filtros do dashboard.', icon: 'chart' },
    { rel: 'operacoes', title: 'Operações / caderno de campo', desc: 'Todos os manejos, produtos, doses, áreas aplicadas e custos.', icon: 'clipboard' },
    { rel: 'estoque', title: 'Estoque atual', desc: 'Saldo, embalagens restantes, dose padrão, área disponível e valor em estoque.', icon: 'box' },
    { rel: 'colheitas', title: 'Colheitas', desc: 'Peso bruto, umidade, impureza, descontos, sacas líquidas e sc/ha.', icon: 'wheat' },
    { rel: 'armazem', title: 'Saldo de armazém', desc: 'Sacas entregues, faturadas e saldo por safra, cultura e local.', icon: 'box' },
    { rel: 'faturamento', title: 'Faturamento de grãos', desc: 'Retiradas, cotações, funrural, valores brutos e líquidos.', icon: 'wallet' },
    { rel: 'financeiro', title: 'Financeiro completo', desc: 'Pagamentos, recebimentos, fontes, status e acertos.', icon: 'wallet' },
    { rel: 'notas', title: 'Notas de compra', desc: 'Cabeçalho das notas, fornecedores, fontes, vencimentos e totais.', icon: 'receipt' },
    { rel: 'notasItens', title: 'Itens das notas', desc: 'Produto a produto: embalagem, unidades, quantidade e custo.', icon: 'receipt' },
    { rel: 'talhoes', title: 'Talhões e cultivos', desc: 'Estrutura física, áreas e divisão dos cultivos por safra.', icon: 'layers' },
    { rel: 'produtos', title: 'Catálogo de produtos', desc: 'Dados técnicos, embalagens e doses padrão cadastradas.', icon: 'droplet' }
  ];

  function obterIconeAbaSuperior() {
    const link = document.querySelector('link[rel="icon"], link[rel="shortcut icon"]');
    if (link && link.href) return link.href;
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#0b3d2e"/><path d="M32 14c-8 8-12 16-12 24a12 12 0 0 0 24 0c0-8-4-16-12-24z" fill="#84cc16"/><path d="M32 22v26" stroke="#0b3d2e" stroke-width="3" stroke-linecap="round"/></svg>';
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  function formatarCelulaRelatorio(v) {
    if (v === null || v === undefined) return '';
    if (typeof v === 'number') {
      return Number.isInteger(v) ? String(v) : v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }
    return String(v);
  }

  function gerarRelatorioPDF(title, rows) {
    const iconHref = obterIconeAbaSuperior();
    const thead = rows.length
      ? '<thead><tr>' + rows[0].map((c) => '<th>' + U.esc(c) + '</th>').join('') + '</tr></thead>'
      : '';
    const tbody = rows.length > 1
      ? '<tbody>' + rows.slice(1).map((r) => '<tr>' + r.map((c) => '<td>' + U.esc(formatarCelulaRelatorio(c)) + '</td>').join('') + '</tr>').join('') + '</tbody>'
      : '';

    const html =
      '<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>' + U.esc(title) + '</title>' +
      '<style>' +
        '@page { size: landscape; margin: 12mm; }' +
        'body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; padding: 16px; }' +
        '.rep-header { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; border-bottom: 2px solid #0b3d2e; padding-bottom: 10px; margin-bottom: 14px; }' +
        '.rep-icon { width: 42px; height: 42px; border-radius: 8px; object-fit: contain; }' +
        '.rep-soft { font-size: 13px; color: #0b3d2e; font-weight: 600; }' +
        '.rep-dev { font-size: 11px; color: #64748b; }' +
        '.rep-title { font-size: 20px; font-weight: 700; color: #0f172a; margin-left: 6px; }' +
        'table { width: 100%; border-collapse: collapse; font-size: 10px; }' +
        'th, td { border: 1px solid #cbd5e1; padding: 5px 6px; text-align: center; vertical-align: middle; }' +
        'th { background: #0b3d2e; color: #ffffff; font-weight: 700; }' +
        'tr:nth-child(even) td { background: #f8fafc; }' +
      '</style></head><body>' +
      '<div class="rep-header">' +
        '<img src="' + U.esc(iconHref) + '" class="rep-icon" alt="AgroGestão" />' +
        '<span class="rep-soft">Gerado pelo Software AgroGestão</span>' +
        '<span class="rep-dev">Desenvolvido por Cleidimar Steinke, 2026.</span>' +
        '<span class="rep-title">' + U.esc(title) + '</span>' +
      '</div>' +
      '<table>' + thead + tbody + '</table>' +
      '<script>window.onload = function () { setTimeout(function () { window.print(); }, 250); };<\/script>' +
      '</body></html>';

    const win = window.open('', '_blank');
    if (!win) {
      App.ui.toast('Permita pop-ups no navegador para gerar o PDF.', 'error');
      return;
    }
    win.document.open();
    win.document.write(html);
    win.document.close();
  }

  function gerarRelatorioExcel(filename, title, rows) {
    const iconHref = obterIconeAbaSuperior();
    const cols = rows.length ? rows[0].length : 1;
    const thead = rows.length
      ? '<thead><tr>' + rows[0].map((c) => '<th style="background:#0b3d2e;color:#ffffff;font-weight:bold;border:1px solid #cbd5e1;padding:6px;text-align:center;vertical-align:middle">' + U.esc(c) + '</th>').join('') + '</tr></thead>'
      : '';
    const tbody = rows.length > 1
      ? '<tbody>' + rows.slice(1).map((r) => '<tr>' + r.map((c) => '<td style="border:1px solid #cbd5e1;padding:5px;text-align:center;vertical-align:middle">' + U.esc(formatarCelulaRelatorio(c)) + '</td>').join('') + '</tr>').join('') + '</tbody>'
      : '';

    const html =
      '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">' +
      '<head><meta charset="utf-8"></head><body>' +
      '<table>' +
        '<tr><td colspan="' + cols + '" style="padding:10px 6px;border-bottom:2px solid #0b3d2e">' +
          '<img src="' + U.esc(iconHref) + '" width="33" height="33" style="vertical-align:middle;margin-right:8px" />' +
          '<span style="font-size:13px;color:#0b3d2e;font-weight:600;vertical-align:middle">Gerado pelo Software AgroGestão</span> &nbsp; ' +
          '<span style="font-size:11px;color:#64748b;vertical-align:middle">Desenvolvido por Cleidimar Steinke, 2027.</span> &nbsp; ' +
          '<strong style="font-size:19px;color:#0f172a;vertical-align:middle">' + U.esc(title) + '</strong>' +
        '</td></tr>' +
        thead + tbody +
      '</table></body></html>';

    const blob = new Blob(['\ufeff' + html], { type: 'application/vnd.ms-excel;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 100);
  }

  App.views.relatorios = function () {
    const d = C.dashboard(App.filters);
    const counts = {
      operacoes: App.state.operacoes.length,
      estoque: App.state.produtos.length,
      colheitas: App.state.colheitas.length,
      faturamento: App.state.retiradas.length,
      financeiro: App.state.financeiro.length,
      notas: App.state.notas.length,
      talhoes: App.state.cultivos.length,
      produtos: App.state.produtos.length,
      armazem: C.saldoArmazem().length,
      notasItens: App.state.notas.reduce((a, n) => a + (n.itens || []).length, 0),
      dashboard: d.rows.length
    };

    const cards = CARDS.map(function (c) {
      return '<div class="report-card">' +
        '<h4>' + U.icon(c.icon) + U.esc(c.title) + '</h4>' +
        '<p>' + U.esc(c.desc) + '</p>' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-top:2px"><span class="badge badge-slate">' + (counts[c.rel] || 0) + ' registro(s)</span></div>' +
        '<div class="report-actions">' +
          '<button class="btn btn-outline btn-sm" data-action="exportarRelatorio" data-rel="' + c.rel + '" data-fmt="pdf">' + U.icon('receipt', 'icon-sm') + ' PDF</button>' +
          '<button class="btn btn-outline btn-sm" data-action="exportarRelatorio" data-rel="' + c.rel + '" data-fmt="xls">' + U.icon('download', 'icon-sm') + ' Excel</button>' +
        '</div>' +
      '</div>';
    }).join('');

    return App.ui.pageHead(
      'Dados e exportações',
      'Relatórios e gráficos',
      'Exporte qualquer base em PDF ou Excel e visualize os indicadores da lavoura. Os arquivos são gerados no seu dispositivo.',
      '<button class="btn btn-outline" data-action="imprimirRelatorio">' + U.icon('receipt') + ' Imprimir</button>' +
      '<button class="btn btn-primary" data-action="exportBackup">' + U.icon('download') + ' Backup JSON</button>'
    ) +

    '<div class="kpi-grid">' +
      '<div class="kpi"><div class="kpi-label">' + U.icon('layers') + ' Cultivos analisados</div><div class="kpi-value">' + d.rows.length + '</div><div class="kpi-foot">' + U.fmt(d.totals.area, 2) + ' ha</div></div>' +
      '<div class="kpi highlight"><div class="kpi-label">' + U.icon('wallet') + ' Custo total</div><div class="kpi-value">' + U.brl(d.totals.custoTotal) + '</div><div class="kpi-foot">' + U.brl(d.totals.custoHa) + '/ha</div></div>' +
      '<div class="kpi lime"><div class="kpi-label">' + U.icon('trend') + ' Rentabilidade</div><div class="kpi-value">' + U.brl(d.totals.rentabilidade) + '</div><div class="kpi-foot">' + U.brl(d.totals.rentHa) + '/ha</div></div>' +
    '</div>' +

    '<div class="section-head"><div><div class="section-title">' + U.icon('chart') + ' Gráficos comparativos</div><div class="section-sub">Custo por hectare, produtividade e rentabilidade na seleção atual.</div></div></div>' +
    '<div class="chart-grid-2">' +
      '<div class="card"><div class="card-head"><div><div class="card-title">Custo por hectare por cultivo</div><div class="card-sub">Insumos + outros custos ÷ área congelada</div></div></div><div class="card-body"><div class="chart-box"><canvas id="chartRelCusto"></canvas></div></div></div>' +
      '<div class="card"><div class="card-head"><div><div class="card-title">Produtividade por cultivo</div><div class="card-sub">Sacas líquidas por hectare</div></div></div><div class="card-body"><div class="chart-box"><canvas id="chartRelProd"></canvas></div></div></div>' +
    '</div>' +
    '<div class="card" style="margin-top:14px"><div class="card-head"><div><div class="card-title">Rentabilidade por cultivo</div><div class="card-sub">Faturamento líquido − custo total (R$)</div></div></div><div class="card-body"><div class="chart-box" style="height:230px"><canvas id="chartRelRent"></canvas></div></div></div>' +

    '<div class="section-head"><div><div class="section-title">' + U.icon('download') + ' Exportar relatórios</div><div class="section-sub">PDF pronto para impressão/salvamento; Excel (.xls) preserva o formato da tabela.</div></div></div>' +
    '<div class="report-grid">' + cards + '</div>' +
    '<div class="notice notice-slate" style="margin-top:16px">' + U.icon('cloud') + '<div>Os arquivos são baixados diretamente do navegador, sem enviar dados para servidores. Para migrar de celular ou computador, use <strong>Exportar Backup (JSON)</strong> e depois <strong>Importar Backup</strong>.</div></div>';
  };

  App.mount.relatorios = function () {
    const d = C.dashboard(App.filters);

    const custo = d.rows.map(function (r) {
      return { label: [r.talhao ? r.talhao.nome : '', r.cultura, r.safra].filter(Boolean).join(' · '), value: r.custoHa, color: '#115e43' };
    });
    App.charts.hbar('chartRelCusto', custo, { format: U.brlCompact, labelWidth: 195, empty: 'Sem custos lançados.' });

    const prod = d.rows.map(function (r) {
      return { label: [r.talhao ? r.talhao.nome : '', r.cultura, r.safra].filter(Boolean).join(' · '), value: r.produtividade, color: U.culturaColor(r.cultura) };
    });
    App.charts.hbar('chartRelProd', prod, { format: (v) => U.fmt(v, 1) + ' sc/ha', labelWidth: 195, empty: 'Sem produtividade registrada.' });

    const rows = d.rows.map(function (r) {
      return {
        label: [r.talhao ? r.talhao.nome : '', r.cultura, r.safra].filter(Boolean).join(' · '),
        value: r.rentabilidade,
        color: r.rentabilidade >= 0 ? '#15803d' : '#dc2626'
      };
    });
    App.charts.hbar('chartRelRent', rows, { format: U.brlCompact, labelWidth: 195, empty: 'Sem cultivos no filtro.' });
  };

  /* ---------------- Ações ---------------- */
  App.actions.exportarRelatorio = function (el) {
    const rel = el.dataset.rel || 'dashboard';
    const fmt = el.dataset.fmt || 'pdf';
    const builder = R[rel];
    if (!builder) return App.ui.toast('Relatório não encontrado.', 'error');
    const data = builder();
    const base = 'agrogestao_' + rel + '_' + U.today();
    if (fmt === 'xls') {
      gerarRelatorioExcel(base + '.xls', data.title, data.rows);
      App.ui.toast('Relatório Excel gerado.');
    } else {
      gerarRelatorioPDF(data.title, data.rows);
      App.ui.toast('Relatório PDF pronto para salvar/imprimir.');
    }
  };
  App.actions.imprimirRelatorio = function () { window.print(); };
})();
