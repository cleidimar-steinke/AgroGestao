/* =========================================================
   AgroGestão — Estoque, Cadastro de Produtos e Extrato Rastreável
   - Valor em estoque físico calculado por PEPS/FIFO (compras restantes)
   - 2 KPIs compactos e centralizados (Valor em estoque + Produtos Disponíveis)
   - Barra de filtros com Buscar + Limpar filtros
   - Saldos pequenos em mL e g (< 1 L -> mL, < 1 Kg -> g)
   - Suporte a múltiplas embalagens no mesmo produto (ex.: GL 5 L + BD 20 L)
   - Extrato com links clicáveis para a NF de entrada (via refId ou nº/fornecedor/data) e para o Manejo de saída
   ========================================================= */
(function () {
  'use strict';
  const App = window.App;
  const U = App.util;
  const C = App.calc;
  const P = App.parser;

  function embalagensList() {
    const base = (App.const && Array.isArray(App.const.EMBALAGENS))
      ? App.const.EMBALAGENS.slice()
      : ['BD', 'GL', 'SC', 'FR', 'CX', 'L', 'KG', 'UN'];
    if (base.indexOf('BG') === -1) {
      const scIdx = base.indexOf('SC');
      if (scIdx > -1) base.splice(scIdx + 1, 0, 'BG');
      else base.push('BG');
    }
    return base;
  }

  function isServicoOuNaoFisico(p) {
    if (!p) return true;
    const n = U.norm((p.nome || '') + ' ' + (p.tipo || ''));
    return /analise de solo|an[aá]lise de solo|servico|serviço|frete|taxa|consultoria/.test(n);
  }

  /* Localiza a Nota Fiscal correspondente a um movimento de entrada (por refId ou fallback por nº/fornecedor/data) */
  function encontrarNotaDoMovimento(mov, prod) {
    const notas = App.state.notas || [];
    if (!notas.length) return null;

    if (mov.refId) {
      const byId = notas.find(function (n) { return n.id === mov.refId; });
      if (byId) return byId;
    }

    const desc = String(mov.descricao || '');
    const mNf = desc.match(/NF\s*(?:n[º°o.]*\s*)?([0-9A-Za-z/-]+)/i);
    const numNf = mNf && mNf[1] && !/^s\/?n$/i.test(mNf[1]) ? mNf[1].replace(/^0+/, '') : '';
    const partes = desc.split('·').map(function (s) { return s.trim(); });
    const fornDesc = partes.length > 1 ? U.norm(partes[1]) : '';
    const dataMov = String(mov.data || '').slice(0, 10);

    // 1. Tenta casar número da NF + data ou fornecedor
    if (numNf) {
      const cands = notas.filter(function (n) {
        const nNum = String(n.numero || '').trim().replace(/^0+/, '');
        return nNum && nNum === numNf;
      });
      if (cands.length === 1) return cands[0];
      if (cands.length > 1) {
        const exato = cands.find(function (n) {
          return String(n.data || '').slice(0, 10) === dataMov ||
                 (fornDesc && U.norm(n.fornecedor).indexOf(fornDesc) > -1);
        });
        if (exato) return exato;
        return cands[0];
      }
    }

    // 2. Fallback por data + fornecedor + item do produto dentro da nota
    if (dataMov) {
      const porData = notas.filter(function (n) {
        return String(n.data || '').slice(0, 10) === dataMov;
      });
      if (porData.length) {
        const comItem = porData.find(function (n) {
          const matchForn = !fornDesc || U.norm(n.fornecedor).indexOf(fornDesc) > -1 || fornDesc.indexOf(U.norm(n.fornecedor)) > -1;
          const matchProd = !prod || (n.itens || []).some(function (it) {
            return it.produtoId === prod.id || U.norm(it.nome) === U.norm(prod.nome);
          });
          return matchForn && matchProd;
        });
        if (comItem) return comItem;
        if (fornDesc) {
          const porForn = porData.find(function (n) {
            return U.norm(n.fornecedor).indexOf(fornDesc) > -1;
          });
          if (porForn) return porForn;
        }
      }
    }

    return null;
  }

  /* Detecta todas as embalagens distintas usadas nas notas de compra deste produto */
  function embalagensDoProduto(p) {
    const map = {};
    function addEmb(emb, vol) {
      const e = String(emb || p.embalagem || 'UN').toUpperCase();
      const v = U.num(vol);
      if (!(v > 0)) return;
      const key = e + ':' + v;
      if (!map[key]) map[key] = { embalagem: e, volume: v };
    }

    (App.state.notas || []).forEach(function (n) {
      (n.itens || []).forEach(function (it) {
        if (it.produtoId === p.id || U.norm(it.nome) === U.norm(p.nome)) {
          addEmb(it.embalagem, it.volumeEmb);
        }
      });
    });

    const list = Object.keys(map).map(function (k) { return map[k]; });
    if (!list.length) {
      addEmb(p.embalagem, p.volumeEmb);
      return Object.keys(map).map(function (k) { return map[k]; });
    }
    list.sort(function (a, b) { return a.volume - b.volume; });
    return list;
  }

  /* Calcula valor físico restante em galpão via PEPS/FIFO */
  function calcularEstoqueFisicoPEPS(p) {
    const est = C.estoqueProduto(p.id);
    const saldo = U.num(est.saldo);
    if (saldo <= 0.0001 || isServicoOuNaoFisico(p)) {
      return { saldo: saldo, valorFisico: 0, custoUnitRef: U.num(est.custoMedio) };
    }

    const entradas = App.state.movimentos
      .filter(function (m) { return m.produtoId === p.id && m.tipo === 'entrada' && U.num(m.qtd) > 0; })
      .slice()
      .sort(function (a, b) {
        return String(b.data || '').localeCompare(String(a.data || '')) ||
               String(b.criadoEm || '').localeCompare(String(a.criadoEm || ''));
      });

    let restante = saldo;
    let valorAcumulado = 0;

    for (let i = 0; i < entradas.length && restante > 0.0001; i++) {
      const ent = entradas[i];
      const qtdEnt = U.num(ent.qtd);
      const unitEnt = U.num(ent.valorUnit) > 0
        ? U.num(ent.valorUnit)
        : (qtdEnt > 0 ? U.num(ent.valorTotal) / qtdEnt : U.num(est.custoMedio));

      const tomado = Math.min(restante, qtdEnt);
      valorAcumulado += tomado * unitEnt;
      restante -= tomado;
    }

    if (restante > 0.0001) {
      valorAcumulado += restante * U.num(est.custoMedio);
    }

    const custoUnitRef = saldo > 0 ? (valorAcumulado / saldo) : U.num(est.custoMedio);
    return {
      saldo: saldo,
      valorFisico: Math.round(valorAcumulado * 100) / 100,
      custoUnitRef: custoUnitRef
    };
  }

  function fmtSaldo(qtd, unidade) {
    const q = U.num(qtd);
    if (unidade === 'sem') {
      return (P && P.fmtSementes) ? P.fmtSementes(q) : (U.fmt(q, 0) + ' sem');
    }
    const abs = Math.abs(q);
    if (unidade === 'L' && abs > 0.0001 && abs < 1) {
      return Math.round(q * 1000) + ' mL';
    }
    if (unidade === 'Kg' && abs > 0.0001 && abs < 1) {
      return Math.round(q * 1000) + ' g';
    }
    return U.fmtQty(q) + ' ' + U.unitLabel(unidade);
  }

  function fmtCustoUnit(custo, unidade) {
    if (unidade === 'sem') {
      return U.brl(U.num(custo) * 1000) + '/mil sem';
    }
    return U.brl(custo) + '/' + U.unitLabel(unidade);
  }

  function fmtEmbalagemInfo(p, embs) {
    embs = embs || embalagensDoProduto(p);
    if (embs.length > 1) {
      const partes = embs.map(function (e) {
        const vTxt = p.unidade === 'sem'
          ? ((P && P.fmtSementes) ? P.fmtSementes(e.volume) : U.fmt(e.volume, 0))
          : (U.fmtQty(e.volume) + ' ' + U.unitLabel(p.unidade));
        return U.esc(e.embalagem) + ' ' + U.esc(vTxt);
      });
      return '<span class="badge badge-slate" title="Produto comprado em mais de um tamanho de embalagem">Mista (' + partes.join(' / ') + ')</span>';
    }
    const e = embs[0] || { embalagem: p.embalagem, volume: p.volumeEmb };
    if (p.unidade === 'sem') {
      const volTxt = (P && P.fmtSementes) ? P.fmtSementes(e.volume) : (U.fmt(e.volume, 0) + ' sem');
      return U.esc(e.embalagem) + ' · ' + U.esc(volTxt);
    }
    return U.esc(e.embalagem) + ' · ' + U.fmt(e.volume, 2) + ' ' + U.esc(U.unitLabel(p.unidade));
  }

  function embalagensDisponiveisTxt(p, saldo, embs) {
    embs = embs || embalagensDoProduto(p);
    if (embs.length > 1) {
      return '<span title="Produto com embalagens mistas — veja o detalhamento no Extrato">—</span>';
    }
    const e = embs[0] || { embalagem: p.embalagem, volume: p.volumeEmb };
    const vol = U.num(e.volume);
    if (!(vol > 0)) return '—';
    const qtdEmb = saldo / vol;
    const label = e.embalagem === 'BG' ? 'bag(s)' : (e.embalagem === 'SC' ? 'sc' : U.esc(e.embalagem));
    return U.fmt(qtdEmb, 2) + ' ' + label;
  }

  function fmtDosePillOperacao(item, areaOp) {
    const prod = item.produtoId ? C.produto(item.produtoId) : null;
    const area = U.num(areaOp);
    const base = U.num(item.qtdBase !== undefined ? item.qtdBase : item.qtd);
    const baseUn = item.baseUnidade || (prod ? prod.unidade : item.unidade) || '';
    const dose = area > 0 ? base / area : 0;

    if (baseUn === 'sem') {
      return area > 0
        ? (U.fmtQty(dose / 1000) + ' mil sem/ha')
        : fmtSaldo(base, 'sem');
    }
    if (area > 0) {
      if (baseUn === 'L' && dose > 0 && dose < 1) return Math.round(dose * 1000) + ' mL/ha';
      if (baseUn === 'Kg' && dose > 0 && dose < 1) return Math.round(dose * 1000) + ' g/ha';
      return U.fmtQty(dose) + ' ' + U.unitLabel(baseUn) + '/ha';
    }
    return fmtSaldo(item.qtd, item.unidade);
  }

  App.views.estoque = function () {
    const f = App.filters;
    const search = U.norm(f.estoqueBusca || '');
    const tipoFilter = f.estoqueTipo || '';
    const apenasSaldo = !!f.estoqueApenasSaldo;

    const todos = App.state.produtos.slice().sort(function (a, b) {
      return String(a.nome || '').localeCompare(String(b.nome || ''));
    });

    const enriquecidos = todos.map(function (p) {
      const peps = calcularEstoqueFisicoPEPS(p);
      const embs = embalagensDoProduto(p);
      return { prod: p, est: peps, embs: embs };
    });

    const filtrados = enriquecidos.filter(function (item) {
      const p = item.prod;
      if (tipoFilter && p.tipo !== tipoFilter) return false;
      if (apenasSaldo && (item.est.saldo <= 0.0001 || isServicoOuNaoFisico(p))) return false;
      if (search) {
        const hay = U.norm([p.nome, p.tipo, p.ativos, p.formulacao].join(' '));
        if (hay.indexOf(search) === -1) return false;
      }
      return true;
    });

    const valorTotal = enriquecidos.reduce(function (acc, item) {
      return acc + item.est.valorFisico;
    }, 0);
    const fisicos = enriquecidos.filter(function (i) { return !isServicoOuNaoFisico(i.prod); });
    const comSaldo = fisicos.filter(function (i) { return i.est.saldo > 0.0001; }).length;

    const kpis =
      '<div style="display:flex;justify-content:center;margin-bottom:4px">' +
        '<div class="kpi-grid kpi-grid-compact" style="grid-template-columns:repeat(2,minmax(220px,290px));width:auto;max-width:100%">' +
          '<div class="kpi highlight"><div class="kpi-label">' + U.icon('wallet') + ' Valor em estoque</div><div class="kpi-value">' + U.brl(valorTotal) + '</div><div class="kpi-foot">Saldo físico pelas compras restantes</div></div>' +
          '<div class="kpi"><div class="kpi-label">' + U.icon('box') + ' Produtos disponíveis</div><div class="kpi-value">' + comSaldo + ' <small>/ ' + fisicos.length + '</small></div><div class="kpi-foot">Itens físicos disponíveis no deposito</div></div>' +
        '</div>' +
      '</div>';

    const filters =
      '<div class="filters">' +
        '<label class="filter-field" style="flex:2;min-width:210px"><span class="filter-label">Buscar produto ou ativo</span><input class="input" id="estoqueBuscaInput" placeholder="Ex.: Semente, Evolution, Cletodim…" value="' + U.esc(f.estoqueBusca || '') + '" data-input="setFilter" data-filter="estoqueBusca"></label>' +
        '<label class="filter-field"><span class="filter-label">Categoria</span><select class="select" data-change="setFilter" data-filter="estoqueTipo">' + U.options(App.const.TIPOS_PRODUTO, tipoFilter, 'Todas as categorias') + '</select></label>' +
        '<label class="filter-field" style="justify-content:flex-end"><span class="filter-label">Exibição</span><label style="display:flex;align-items:center;gap:6px;height:38px;font-size:12.5px;cursor:pointer;white-space:nowrap"><input type="checkbox" id="estoqueApenasSaldoChk" ' + (apenasSaldo ? 'checked' : '') + ' data-change="toggleFilter" data-filter="estoqueApenasSaldo"> Exibir apenas produtos em estoque</label></label>' +
        '<button type="button" class="btn btn-primary" data-action="buscarEstoque">' + U.icon('search', 'icon-sm') + ' Buscar</button>' +
        '<button type="button" class="btn btn-outline" data-action="limparFiltrosEstoque">' + U.icon('x', 'icon-sm') + ' Limpar filtros</button>' +
      '</div>';

    let bodyHtml = '';
    if (!filtrados.length) {
      bodyHtml = App.ui.cardEmpty(
        'Nenhum produto encontrado',
        todos.length ? 'Ajuste os filtros de busca ou categoria para visualizar os itens.' : 'Cadastre um produto manualmente ou importe uma NF-e em Compras.',
        '<button class="btn btn-primary" data-action="novoProduto">' + U.icon('plus') + ' Cadastrar produto</button>',
        'box'
      );
    } else {
      bodyHtml = '<div class="card"><div class="table-wrap"><table class="data">' +
        '<thead><tr><th>Produto / Ativos</th><th>Tipo</th><th>Embalagem</th><th class="num">Saldo</th><th class="num">Embalagens</th><th class="num">Custo unit.</th><th class="num">Valor total</th><th></th></tr></thead>' +
        '<tbody>' + filtrados.map(function (item) {
          const p = item.prod;
          const est = item.est;
          const neg = est.saldo < -0.0001;
          const zero = Math.abs(est.saldo) <= 0.0001;
          const sub = [p.ativos, p.concentracao, p.formulacao].filter(Boolean).join(' · ');
          const iconBtnStyle = 'display:inline-flex;align-items:center;justify-content:center;padding:0';
          return '<tr>' +
            '<td><strong>' + U.esc(p.nome) + '</strong>' + (sub ? '<div class="text-muted" style="font-size:11px">' + U.esc(sub) + '</div>' : '') + '</td>' +
            '<td><span class="badge ' + (p.tipo === 'Semente' ? 'badge-green' : 'badge-slate') + '">' + U.esc(p.tipo || 'Outro') + '</span></td>' +
            '<td class="nowrap">' + fmtEmbalagemInfo(p, item.embs) + '</td>' +
            '<td class="num nowrap" style="' + (neg ? 'color:#b91c1c;font-weight:700' : (zero ? 'color:var(--muted)' : 'font-weight:700')) + '">' + U.esc(fmtSaldo(est.saldo, p.unidade)) + '</td>' +
            '<td class="num nowrap text-muted">' + embalagensDisponiveisTxt(p, est.saldo, item.embs) + '</td>' +
            '<td class="num nowrap">' + U.esc(fmtCustoUnit(est.custoUnitRef, p.unidade)) + '</td>' +
            '<td class="num nowrap"><strong>' + U.brl(est.valorFisico) + '</strong></td>' +
            '<td><div class="row-actions">' +
              '<button class="btn-icon" style="' + iconBtnStyle + '" title="Extrato" data-action="verKardex" data-id="' + p.id + '">' + U.icon('clipboard', 'icon-sm') + '</button>' +
              '<button class="btn-icon" style="' + iconBtnStyle + '" title="Editar produto" data-action="editarProduto" data-id="' + p.id + '">' + U.icon('edit', 'icon-sm') + '</button>' +
              '<button class="btn-icon danger" style="' + iconBtnStyle + '" title="Excluir produto" data-action="excluirProduto" data-id="' + p.id + '">' + U.icon('trash', 'icon-sm') + '</button>' +
            '</div></td>' +
          '</tr>';
        }).join('') + '</tbody></table></div>' +
        '<div class="card-foot"><div class="table-note">O valor total considera o saldo físico restante pelas compras correspondentes (PEPS). Clique no ícone de caderneta para abrir o <strong>Extrato</strong> rastreável.</div></div></div>';
    }

    return App.ui.pageHead(
      'Controle de insumos',
      'Estoque e produtos',
      'Acompanhe saldos físicos, embalagens disponíveis, custo unitário e extrato rastreável de entradas e aplicações.',
      '<button class="btn btn-outline" data-action="saidaAvulsa">' + U.icon('arrow') + ' Ajuste / saída avulsa</button>' +
      '<button class="btn btn-primary" data-action="novoProduto">' + U.icon('plus') + ' Novo produto</button>'
    ) + kpis + '<div class="mt-4"></div>' + filters + bodyHtml;
  };

  /* =========================================================
     Modal Detalhe da Nota Fiscal (aberto a partir do Extrato)
     ========================================================= */
  function abrirDetalheNotaModal(nota) {
    if (!nota) {
      App.ui.toast('Nota fiscal não encontrada no histórico.', 'warn');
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
                ? fmtSaldo(it.qtdTotal, 'sem')
                : (U.fmtQty(it.qtdTotal) + ' ' + U.unitLabel(unit));
              const embTxt = (it.embalagem || 'UN') + ' · ' +
                (unit === 'sem' ? fmtSaldo(it.volumeEmb, 'sem') : (U.fmt(it.volumeEmb, 2) + ' ' + U.unitLabel(unit)));
              return '<tr>' +
                '<td><strong>' + U.esc(it.nome) + '</strong>' + (it.ativos ? '<div class="text-muted" style="font-size:11px">' + U.esc(it.ativos) + '</div>' : '') + '</td>' +
                '<td class="nowrap">' + U.esc(embTxt) + '</td>' +
                '<td class="num nowrap">' + U.esc(qtdTxt) + '</td>' +
                '<td class="num nowrap">' + U.esc(fmtCustoUnit(it.valorUnit, unit)) + '</td>' +
                '<td class="num nowrap"><strong>' + U.brl(it.valorTotal) + '</strong></td>' +
              '</tr>';
            }).join('') +
          '</tbody>' +
        '</table></div>' +
        (nota.obs ? '<div class="notice notice-slate mt-3">' + U.esc(nota.obs) + '</div>' : ''),
      footer:
        '<div class="total">Total da nota <strong>' + U.brl(nota.total) + '</strong></div>' +
        '<button type="button" class="btn btn-outline" id="btnIrParaCompras">' + U.icon('arrow', 'icon-sm') + ' Ir para Compras</button>' +
        '<button type="button" class="btn btn-primary" data-close>Fechar</button>',
      onMount: function (ov) {
        const btn = ov.querySelector('#btnIrParaCompras');
        if (btn) {
          btn.addEventListener('click', function () {
            document.querySelectorAll('.modal-overlay').forEach(function (el) { el.remove(); });
            if (typeof App.go === 'function') App.go('compras');
          });
        }
      }
    });
  }

  /* =========================================================
     Modal Detalhe da Operação / Manejo (aberto a partir do Extrato)
     ========================================================= */
  function abrirDetalheOperacaoModal(opId) {
    const op = (App.state.operacoes || []).find(function (o) { return o.id === opId; });
    if (!op) {
      App.ui.toast('Operação não encontrada no Caderno de Campo.', 'warn');
      return;
    }
    const c = C.cultivo(op.cultivoId);
    const t = c ? C.talhao(c.talhaoId) : null;
    const custoOp = U.num(op.custoInsumos) + U.num(op.custoOutros);
    const custoHa = U.num(op.areaAplicada) > 0 ? custoOp / U.num(op.areaAplicada) : 0;

    const pillsHtml = (op.produtos || []).map(function (item) {
      const prod = item.produtoId ? C.produto(item.produtoId) : null;
      const ativos = prod && prod.ativos ? prod.ativos : '';
      const doseTxt = fmtDosePillOperacao(item, op.areaAplicada);
      return '<span class="prod-pill prod-pill-detail">' +
        '<span class="prod-pill-top">' +
          '<span class="prod-pill-name">' + U.esc(item.nome) + '</span> ' +
          '<strong>' + U.esc(doseTxt) + '</strong>' +
        '</span>' +
        (ativos ? '<span class="prod-pill-active">' + U.esc(ativos) + '</span>' : '') +
      '</span>';
    }).join('');

    App.ui.modal({
      title: 'Detalhes da aplicação — ' + (op.tipo || 'Manejo'),
      subtitle: (t ? t.nome : 'Talhão') + ' · ' + (c ? c.cultura + ' · Safra ' + c.safra : '—') + ' · ' + U.fmtDate(op.data),
      wide: true,
      body:
        '<div class="op-card" style="margin:0;box-shadow:none">' +
          '<div class="op-head">' +
            '<div class="op-date"><strong>' + U.esc(String(op.data).slice(8, 10) || '—') + '</strong><span>' + U.esc(U.monthShort(op.data)) + '</span></div>' +
            '<div class="op-title"><strong>' + U.esc(op.tipo) + '</strong><span>' + (t ? U.esc(t.nome) : 'Talhão') + ' · ' + (c ? U.esc(c.cultura + ' · ' + c.safra) : '—') + '</span></div>' +
            '<div class="op-cost"><strong>' + U.brl(custoOp) + '</strong><span>' + U.fmt(op.areaAplicada, 2) + ' ha · ' + U.brl(custoHa) + '/ha</span></div>' +
          '</div>' +
          '<div class="op-products">' +
            pillsHtml +
            (op.obs ? '<span class="prod-pill">' + U.icon('edit', 'icon-sm') + ' ' + U.esc(op.obs) + '</span>' : '') +
          '</div>' +
          '<div class="op-foot">' +
            '<span class="meta">' + (op.produtos || []).length + ' produto(s) · aplicado em ' + U.fmt(op.areaAplicada, 2) + ' ha' + (op.custoOutros ? ' · outros ' + U.brl(op.custoOutros) : '') + '</span>' +
          '</div>' +
        '</div>',
      footer:
        '<button type="button" class="btn btn-outline" id="btnIrParaCampo">' + U.icon('arrow', 'icon-sm') + ' Ir para Caderno de Campo</button>' +
        '<button type="button" class="btn btn-primary" data-close>Fechar</button>',
      onMount: function (ov) {
        const btn = ov.querySelector('#btnIrParaCampo');
        if (btn) {
          btn.addEventListener('click', function () {
            document.querySelectorAll('.modal-overlay').forEach(function (el) { el.remove(); });
            if (c) {
              App.filters.safra = c.safra || '';
              App.filters.cultura = c.cultura || '';
              App.filters.cultivo = c.id || '';
            }
            if (typeof App.go === 'function') App.go('campo');
          });
        }
      }
    });
  }

  /* =========================================================
     Modal Cadastro / Edição de Produto
     ========================================================= */
  function abrirProdutoModal(prod) {
    const isEdit = !!prod;
    prod = prod || {
      nome: '',
      tipo: 'Herbicida',
      ativos: '',
      concentracao: '',
      formulacao: '',
      embalagem: 'BD',
      volumeEmb: 20,
      unidade: 'L',
      dosePadrao: 0
    };
    const embOptions = embalagensList();
    const volStr = prod.unidade === 'sem' ? U.fmt(prod.volumeEmb, 0) : U.fmt(prod.volumeEmb, 2);

    App.ui.modal({
      title: isEdit ? 'Editar produto' : 'Novo produto no estoque',
      subtitle: 'Defina a embalagem padrão e a unidade-base (L, Kg, un ou sem).',
      wide: true,
      body:
        '<form id="prodForm">' +
          '<div class="grid-2">' +
            App.ui.field('Nome comercial <span class="req">*</span>', '<input class="input" name="nome" required placeholder="Ex.: Milho DKB 230 PRO3, Soja Brasmax, Baruc S…" value="' + U.esc(prod.nome) + '">') +
            App.ui.field('Categoria / Tipo', '<select class="select" name="tipo">' + U.options(App.const.TIPOS_PRODUTO, prod.tipo || 'Herbicida') + '</select>') +
          '</div>' +
          '<div id="prodSeedPresets" style="margin-bottom:12px"></div>' +
          '<div class="grid-3">' +
            App.ui.field('Embalagem padrão', '<select class="select" name="embalagem">' + U.options(embOptions, prod.embalagem || 'BD') + '</select>') +
            App.ui.field('Unidade-base do estoque', '<select class="select" name="unidade">' + U.options(['L', 'Kg', 'un', 'sem'], prod.unidade || 'L') + '</select>', 'Use <strong>sem</strong> para sementes vendidas por contagem.') +
            App.ui.field('Volume / qtd. por embalagem <span class="req">*</span>', '<input class="input input-money" name="volumeEmb" required inputmode="decimal" value="' + volStr + '">', '<span id="prodVolHint">Ex.: 20 (L/Kg) ou 60.000 / 200.000 / 5.000.000 (sem).</span>') +
          '</div>' +
          '<div class="grid-3">' +
            App.ui.field('Princípio(s) ativo(s)', '<input class="input" name="ativos" placeholder="Ex.: Cletodim, Glifosato…" value="' + U.esc(prod.ativos || '') + '">') +
            App.ui.field('Concentração', '<input class="input" name="concentracao" placeholder="Ex.: 240 g/L" value="' + U.esc(prod.concentracao || '') + '">') +
            App.ui.field('Formulação', '<input class="input" name="formulacao" placeholder="Ex.: EC, SC, WG…" value="' + U.esc(prod.formulacao || '') + '">') +
          '</div>' +
        '</form>',
      footer:
        '<button class="btn btn-outline" data-close>Cancelar</button>' +
        '<button class="btn btn-primary" type="submit" form="prodForm">' + U.icon('check') + (isEdit ? ' Salvar alterações' : ' Cadastrar produto') + '</button>',
      onMount: function (ov, close) {
        const form = ov.querySelector('#prodForm');
        const presetsBox = ov.querySelector('#prodSeedPresets');

        function renderPresets() {
          const isSemente = form.tipo.value === 'Semente' || /semente|milho|soja|trigo|aveia|nabo|centeio|azevem|cobertura/.test(U.norm(form.nome.value));
          if (!isSemente) {
            presetsBox.innerHTML = '';
            return;
          }
          const presets = [
            { label: 'Milho 60k sem', emb: 'SC', unit: 'sem', vol: 60000 },
            { label: 'Milho 80k sem', emb: 'SC', unit: 'sem', vol: 80000 },
            { label: 'Milho 20k (bonif.)', emb: 'SC', unit: 'sem', vol: 20000 },
            { label: 'Milho 30k (bonif.)', emb: 'SC', unit: 'sem', vol: 30000 },
            { label: 'Soja 125k sem', emb: 'SC', unit: 'sem', vol: 125000 },
            { label: 'Soja 150k sem', emb: 'SC', unit: 'sem', vol: 150000 },
            { label: 'Soja 200k sem', emb: 'SC', unit: 'sem', vol: 200000 },
            { label: 'Soja Bag 5M sem', emb: 'BG', unit: 'sem', vol: 5000000 },
            { label: 'Saca 40 Kg', emb: 'SC', unit: 'Kg', vol: 40 },
            { label: 'Saca 50 Kg', emb: 'SC', unit: 'Kg', vol: 50 },
            { label: 'Saca 60 Kg', emb: 'SC', unit: 'Kg', vol: 60 }
          ];
          presetsBox.innerHTML =
            '<div class="notice notice-info" style="padding:8px 10px">' + U.icon('sparkles') +
              '<div><div style="font-size:11.5px;margin-bottom:6px"><strong>Atalhos rápidos de embalagem para sementes:</strong></div>' +
              '<div style="display:flex;flex-wrap:wrap;gap:5px">' +
              presets.map(function (pr) {
                return '<button type="button" class="badge badge-green" style="cursor:pointer;border:1px solid #86efac;padding:3px 7px;font-size:11px" ' +
                  'data-p-emb="' + pr.emb + '" data-p-unit="' + pr.unit + '" data-p-vol="' + pr.vol + '">' + U.esc(pr.label) + '</button>';
              }).join('') +
              '</div></div></div>';

          presetsBox.querySelectorAll('[data-p-vol]').forEach(function (btn) {
            btn.addEventListener('click', function () {
              form.embalagem.value = btn.dataset.pEmb;
              form.unidade.value = btn.dataset.pUnit;
              const v = Number(btn.dataset.pVol);
              form.volumeEmb.value = btn.dataset.pUnit === 'sem' ? U.fmt(v, 0) : U.fmt(v, 2);
            });
          });
        }

        renderPresets();
        form.tipo.addEventListener('change', renderPresets);
        form.nome.addEventListener('input', function () {
          if (!isEdit && P && P.guessTipoProduto) {
            const g = P.guessTipoProduto(form.nome.value);
            if (g && g !== 'Outro') form.tipo.value = g;
          }
          renderPresets();
        });
        form.embalagem.addEventListener('change', function () {
          if (form.unidade.value !== 'sem') {
            form.unidade.value = form.embalagem.value === 'BG' ? 'Kg' : U.unitFromEmbalagem(form.embalagem.value);
          }
        });

        form.addEventListener('submit', function (e) {
          e.preventDefault();
          const nome = form.nome.value.trim();
          const vol = U.num(form.volumeEmb.value);
          if (!nome) return App.ui.toast('Informe o nome do produto.', 'error');
          if (vol <= 0) return App.ui.toast('O volume/quantidade por embalagem deve ser maior que zero.', 'error');

          if (isEdit) {
            prod.nome = nome;
            prod.tipo = form.tipo.value;
            prod.embalagem = form.embalagem.value;
            prod.unidade = form.unidade.value;
            prod.volumeEmb = vol;
            prod.ativos = form.ativos.value.trim();
            prod.concentracao = form.concentracao.value.trim();
            prod.formulacao = form.formulacao.value.trim();
          } else {
            App.state.produtos.push({
              id: U.uid('prod'),
              nome: nome,
              tipo: form.tipo.value,
              ativos: form.ativos.value.trim(),
              concentracao: form.concentracao.value.trim(),
              formulacao: form.formulacao.value.trim(),
              embalagem: form.embalagem.value,
              volumeEmb: vol,
              unidade: form.unidade.value,
              dosePadrao: 0,
              custoMedio: 0,
              criadoEm: U.nowISO()
            });
          }
          App.persist();
          close();
          App.refresh();
          App.ui.toast(isEdit ? 'Produto atualizado.' : 'Produto cadastrado no estoque.');
        });
      }
    });
  }

  /* =========================================================
     Modal Saída Avulsa / Ajuste de Estoque
     ========================================================= */
  function abrirAjusteModal() {
    const prods = C.opcoesProdutos();
    if (!prods.length) {
      App.ui.toast('Cadastre ao menos um produto antes de movimentar o estoque.', 'error');
      return;
    }

    App.ui.modal({
      title: 'Ajuste ou saída avulsa de estoque',
      subtitle: 'Registre perda, devolução, bonificação de semente ou acerto de inventário.',
      body:
        '<form id="adjForm">' +
          App.ui.field('Produto <span class="req">*</span>', '<select class="select" name="produtoId">' +
            prods.map(function (p) { return '<option value="' + p.id + '">' + U.esc(p.nome) + '</option>'; }).join('') +
          '</select>') +
          '<div class="grid-3">' +
            App.ui.field('Tipo de movimento', '<select class="select" name="tipo"><option value="saida_avulsa">Saída / perda / devolução</option><option value="entrada">Entrada / bonificação</option></select>') +
            App.ui.field('Quantidade <span class="req">*</span>', '<input class="input input-money" name="qtd" required inputmode="decimal" placeholder="0">') +
            App.ui.field('Unidade', '<select class="select" name="unidade"></select>') +
          '</div>' +
          '<div class="grid-2">' +
            App.ui.field('Data', '<input class="input" type="date" name="data" value="' + U.today() + '">') +
            App.ui.field('Valor total (R$)', '<input class="input input-money" name="valorTotal" inputmode="decimal" value="0,00">', 'Deixe 0,00 para bonificação sem custo.') +
          '</div>' +
          App.ui.field('Motivo / observação', '<input class="input" name="descricao" placeholder="Ex.: Bonificação 1 sc 20k, sobra de plantio, inventário…">') +
        '</form>',
      footer:
        '<button class="btn btn-outline" data-close>Cancelar</button>' +
        '<button class="btn btn-primary" type="submit" form="adjForm">' + U.icon('check') + ' Registrar movimento</button>',
      onMount: function (ov, close) {
        const form = ov.querySelector('#adjForm');
        function refreshUnits() {
          const p = C.produto(form.produtoId.value);
          const units = P && P.unitOptionsFor ? P.unitOptionsFor(p) : [p ? p.unidade : 'un'];
          const def = p && p.unidade === 'sem' ? 'sc' : (p ? p.unidade : 'un');
          form.unidade.innerHTML = units.map(function (u) {
            const lbl = u === 'bg' ? 'bg (Bag)' : (u === 'mil sem' || u === 'M sem' || u === 'sem' ? u : U.unitLabel(u));
            return '<option value="' + u + '"' + (u === def ? ' selected' : '') + '>' + U.esc(lbl) + '</option>';
          }).join('');
        }
        refreshUnits();
        form.produtoId.addEventListener('change', refreshUnits);

        form.addEventListener('submit', function (e) {
          e.preventDefault();
          const p = C.produto(form.produtoId.value);
          const qtd = U.num(form.qtd.value);
          const unit = form.unidade.value;
          const tipo = form.tipo.value;
          const valorTotal = U.num(form.valorTotal.value);
          if (!p || qtd <= 0) return App.ui.toast('Informe uma quantidade válida.', 'error');

          const conv = P && P.toBase ? P.toBase(qtd, unit, p) : { qtd: qtd, unidade: p.unidade };
          const valorUnit = conv.qtd > 0 ? (valorTotal > 0 ? valorTotal / conv.qtd : (tipo === 'saida_avulsa' ? U.num(p.custoMedio) : 0)) : 0;

          App.state.movimentos.push({
            id: U.uid('mov'),
            data: form.data.value || U.today(),
            produtoId: p.id,
            tipo: tipo,
            qtd: conv.qtd,
            unidade: p.unidade,
            valorUnit: valorUnit,
            valorTotal: Math.round(conv.qtd * valorUnit * 100) / 100,
            descricao: form.descricao.value.trim() || (tipo === 'entrada' ? 'Entrada avulsa / bonificação' : 'Saída avulsa'),
            criadoEm: U.nowISO()
          });
          p.custoMedio = C.estoqueProduto(p.id).custoMedio;
          App.persist();
          close();
          App.refresh();
          App.ui.toast('Movimentação registrada no estoque.');
        });
      }
    });
  }

  /* =========================================================
     Modal Extrato Rastreável do Produto
     ========================================================= */
  function abrirKardex(prodId) {
    const p = C.produto(prodId);
    if (!p) return;
    const peps = calcularEstoqueFisicoPEPS(p);
    const embs = embalagensDoProduto(p);
    const movs = App.state.movimentos
      .filter(function (m) { return m.produtoId === p.id; })
      .slice()
      .sort(U.byDateDesc);

    const notasEncontradas = {};

    App.ui.modal({
      title: 'Extrato de estoque — ' + p.nome,
      subtitle: (embs.length > 1 ? 'Embalagens mistas' : fmtEmbalagemInfo(p, embs)) + ' · Saldo atual: ' + fmtSaldo(peps.saldo, p.unidade),
      wide: true,
      body:
        '<div class="grid-3" style="margin-bottom:12px">' +
          '<div class="stock-stat"><span>Saldo atual</span><strong>' + U.esc(fmtSaldo(peps.saldo, p.unidade)) + '</strong></div>' +
          '<div class="stock-stat"><span>Embalagens equiv.</span><strong>' + embalagensDisponiveisTxt(p, peps.saldo, embs) + '</strong></div>' +
          '<div class="stock-stat"><span>Custo unit. atual</span><strong>' + U.esc(fmtCustoUnit(peps.custoUnitRef, p.unidade)) + '</strong></div>' +
        '</div>' +
        (!movs.length
          ? '<div class="notice notice-slate">Nenhuma movimentação registrada para este produto.</div>'
          : '<div class="table-wrap"><table class="data"><thead><tr><th>Data</th><th>Tipo</th><th>Descrição (clique para ver origem)</th><th class="num">Qtd.</th><th class="num">Unitário</th><th class="num">Total</th></tr></thead><tbody>' +
            movs.map(function (m, idx) {
              const isIn = m.tipo === 'entrada';
              const notaObj = isIn ? encontrarNotaDoMovimento(m, p) : null;
              const temOp = !isIn && m.refId && (App.state.operacoes || []).some(function (o) { return o.id === m.refId; });

              let descHtml = U.esc(m.descricao || '—');
              let embExtraHtml = '';

              if (notaObj) {
                const key = 'n_' + idx;
                notasEncontradas[key] = notaObj;
                descHtml = '<a href="#" data-open-nota-key="' + key + '" style="color:#15803d;font-weight:600;text-decoration:underline;text-underline-offset:2px" title="Abrir detalhes desta Nota Fiscal">' + descHtml + '</a>';

                const itNota = (notaObj.itens || []).find(function (it) {
                  return it.produtoId === p.id || U.norm(it.nome) === U.norm(p.nome);
                });
                if (itNota && U.num(itNota.unidades) > 0 && U.num(itNota.volumeEmb) > 0) {
                  const vTxt = p.unidade === 'sem'
                    ? ((P && P.fmtSementes) ? P.fmtSementes(itNota.volumeEmb) : U.fmt(itNota.volumeEmb, 0))
                    : (U.fmtQty(itNota.volumeEmb) + ' ' + U.unitLabel(p.unidade));
                  embExtraHtml = '<div class="text-muted" style="font-size:10.5px">' + U.fmtQty(itNota.unidades) + ' × ' + U.esc(itNota.embalagem || 'UN') + ' (' + U.esc(vTxt) + ')</div>';
                }
              } else if (temOp) {
                descHtml = '<a href="#" data-open-op="' + U.esc(m.refId) + '" style="color:#0f5132;font-weight:600;text-decoration:underline;text-underline-offset:2px" title="Abrir detalhes desta aplicação no campo">' + descHtml + '</a>';
              }

              return '<tr>' +
                '<td class="nowrap">' + U.fmtDate(m.data) + '</td>' +
                '<td><span class="badge ' + (isIn ? 'badge-green' : 'badge-amber') + '">' + (isIn ? 'Entrada' : 'Saída') + '</span></td>' +
                '<td>' + descHtml + '</td>' +
                '<td class="num nowrap" style="color:' + (isIn ? '#15803d' : '#b45309') + ';font-weight:600">' + (isIn ? '+' : '-') + U.esc(fmtSaldo(m.qtd, p.unidade)) + embExtraHtml + '</td>' +
                '<td class="num nowrap">' + U.esc(fmtCustoUnit(m.valorUnit, p.unidade)) + '</td>' +
                '<td class="num nowrap">' + U.brl(m.valorTotal) + '</td>' +
              '</tr>';
            }).join('') +
            '</tbody></table></div>'),
      footer: '<button class="btn btn-primary" data-close>Fechar</button>',
      onMount: function (ov) {
        ov.querySelectorAll('[data-open-nota-key]').forEach(function (link) {
          link.addEventListener('click', function (e) {
            e.preventDefault();
            const nota = notasEncontradas[link.dataset.openNotaKey];
            abrirDetalheNotaModal(nota);
          });
        });
        ov.querySelectorAll('[data-open-op]').forEach(function (link) {
          link.addEventListener('click', function (e) {
            e.preventDefault();
            abrirDetalheOperacaoModal(link.dataset.openOp);
          });
        });
      }
    });
  }

  /* ---------------- Ações ---------------- */
  App.actions.novoProduto = function () { abrirProdutoModal(null); };
  App.actions.editarProduto = function (el) {
    const p = C.produto(el.dataset.id);
    if (p) abrirProdutoModal(p);
  };
  App.actions.saidaAvulsa = function () { abrirAjusteModal(); };
  App.actions.verKardex = function (el) { abrirKardex(el.dataset.id); };

  App.actions.buscarEstoque = function () {
    const inp = document.getElementById('estoqueBuscaInput');
    if (inp) App.filters.estoqueBusca = inp.value;
    const chk = document.getElementById('estoqueApenasSaldoChk');
    if (chk) App.filters.estoqueApenasSaldo = chk.checked;
    App.refresh();
  };

  App.actions.limparFiltrosEstoque = function () {
    App.filters.estoqueBusca = '';
    App.filters.estoqueTipo = '';
    App.filters.estoqueApenasSaldo = false;
    App.refresh();
  };

  App.actions.excluirProduto = async function (el) {
    const p = C.produto(el.dataset.id);
    if (!p) return;
    const temMov = App.state.movimentos.some(function (m) { return m.produtoId === p.id; });
    if (temMov) {
      App.ui.toast('Este produto possui movimentações no histórico e não pode ser excluído.', 'error');
      return;
    }
    const ok = await App.ui.confirm({
      title: 'Excluir produto',
      message: 'Remover <strong>' + U.esc(p.nome) + '</strong> do cadastro?',
      confirmText: 'Excluir',
      danger: true
    });
    if (!ok) return;
    App.state.produtos = App.state.produtos.filter(function (x) { return x.id !== p.id; });
    App.persist();
    App.refresh();
    App.ui.toast('Produto excluído.');
  };

  /* Garante atualização imediata ao marcar/desmarcar o filtro de estoque */
  document.addEventListener('change', function (e) {
    const t = e.target;
    if (t && t.id === 'estoqueApenasSaldoChk') {
      App.filters.estoqueApenasSaldo = !!t.checked;
      App.refresh();
    }
  });
})();
