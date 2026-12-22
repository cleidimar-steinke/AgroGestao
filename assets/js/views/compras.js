/* =========================================================
   AgroGestão — Compras, NF-e (XML), IA e conferência
   - suporte completo a sementes em contagem (sem) e peso (Kg)
   - atalhos rápidos de volume para milho (60k/80k/20k/30k),
     soja (125k/150k/200k/5M/40kg) e inverno/cobertura (40/50/60kg)
   ========================================================= */
(function () {
  'use strict';
  const App = window.App;
  const U = App.util;
  const C = App.calc;
  const P = App.parser;

  function origemBadge(o) {
    if (o === 'xml') return '<span class="badge badge-blue">XML NF-e</span>';
    if (o === 'ia') return '<span class="badge badge-purple">' + U.icon('sparkles', 'icon-sm') + ' IA</span>';
    return '<span class="badge badge-slate">Manual</span>';
  }

  function embalagensList() {
    const base = (App.const && Array.isArray(App.const.EMBALAGENS)) ? App.const.EMBALAGENS.slice() : ['BD', 'GL', 'SC', 'FR', 'CX', 'L', 'KG', 'UN'];
    if (base.indexOf('BG') === -1) {
      const scIdx = base.indexOf('SC');
      if (scIdx > -1) base.splice(scIdx + 1, 0, 'BG');
      else base.push('BG');
    }
    return base;
  }

  function formatQtdResumo(qtd, unidade) {
    if (unidade === 'sem') {
      return P.fmtSementes ? P.fmtSementes(qtd) : (U.fmtQty(qtd) + ' sem');
    }
    return U.fmtQty(qtd) + ' ' + U.unitLabel(unidade);
  }

  function formatCustoResumo(valorUnit, unidade) {
    if (unidade === 'sem') {
      return U.brl(U.num(valorUnit) * 1000) + '/mil sem';
    }
    return U.brl(valorUnit) + '/' + unidade;
  }

  App.views.compras = function () {
    const st = App.state;
    const notas = st.notas.slice().sort(U.byDateDesc);
    const total = U.sum(notas, 'total');
    const itens = notas.reduce(function (a, n) { return a + (n.itens ? n.itens.length : 0); }, 0);
    const fornecedores = Array.from(new Set(notas.map((n) => n.fornecedor))).length;
    const keyOk = !!(st.config.geminiKey || '').trim();

    const cards =
      '<div class="entry-grid">' +
        '<button type="button" class="entry-card entry-ia" data-action="comprarIA">' +
          '<div class="entry-icon">' + U.icon('sparkles') + '</div>' +
          '<div class="entry-body"><h3>Ler Foto ou PDF da Nota</h3><p>Tire foto pelo celular ou envie o PDF. A IA do Google Gemini extrai cabeçalho e produtos para conferência.</p>' +
            '<span class="badge ' + (keyOk ? 'badge-green' : 'badge-amber') + '"><span class="dot"></span>' + (keyOk ? 'IA configurada' : 'Chave do Gemini pendente') + '</span></div>' +
          '<span class="entry-cta">Usar IA ' + U.icon('arrow', 'icon-sm') + '</span>' +
        '</button>' +
        '<button type="button" class="entry-card" data-action="comprarXML">' +
          '<div class="entry-icon blue">' + U.icon('receipt') + '</div>' +
          '<div class="entry-body"><h3>Importar XML da NF-e</h3><p>Leitura instantânea do arquivo oficial da nota, 100% offline. Ideal para notas emitidas contra o produtor.</p>' +
            '<span class="badge badge-blue">100% offline</span></div>' +
          '<span class="entry-cta">Escolher XML ' + U.icon('arrow', 'icon-sm') + '</span>' +
        '</button>' +
        '<button type="button" class="entry-card" data-action="comprarManual">' +
          '<div class="entry-icon amber">' + U.icon('edit') + '</div>' +
          '<div class="entry-body"><h3>Lançamento Manual</h3><p>Digite a nota e os itens na tela de conferência. Funciona para cupom, nota sem XML ou ajuste de estoque.</p>' +
            '<span class="badge badge-slate">Sempre disponível</span></div>' +
          '<span class="entry-cta">Digitar nota ' + U.icon('arrow', 'icon-sm') + '</span>' +
        '</button>' +
      '</div>';

    const kpis =
      '<div class="kpi-grid">' +
        '<div class="kpi"><div class="kpi-label">' + U.icon('receipt') + ' Notas lançadas</div><div class="kpi-value">' + notas.length + '</div><div class="kpi-foot">' + fornecedores + ' fornecedor(es)</div></div>' +
        '<div class="kpi highlight"><div class="kpi-label">' + U.icon('wallet') + ' Total em compras</div><div class="kpi-value">' + U.brl(total) + '</div><div class="kpi-foot">Somatório das notas conferidas</div></div>' +
        '<div class="kpi"><div class="kpi-label">' + U.icon('box') + ' Itens comprados</div><div class="kpi-value">' + itens + '</div><div class="kpi-foot">Linhas de produtos nas notas</div></div>' +
        '<div class="kpi"><div class="kpi-label">' + U.icon('cloud') + ' Funciona offline</div><div class="kpi-value" style="font-size:16px">XML + manual</div><div class="kpi-foot">A IA precisa de internet</div></div>' +
      '</div>';

    let lista = '';
    if (!notas.length) {
      lista = App.ui.cardEmpty(
        'Nenhuma nota lançada',
        'Importe o XML, leia a foto/PDF com IA ou faça o lançamento manual. Tudo passa pela tela de conferência antes de entrar no estoque.',
        '<button class="btn btn-primary" data-action="comprarManual">' + U.icon('plus') + ' Lançar primeira nota</button>',
        'receipt'
      );
    } else {
      lista = '<div class="card"><div class="table-wrap"><table class="data">' +
        '<thead><tr><th>Nº NF</th><th>Data</th><th>Fornecedor</th><th>Origem</th><th class="num">Itens</th><th class="num">Total</th><th>Fonte / vencimento</th><th></th></tr></thead>' +
        '<tbody>' + notas.map(function (n) {
          const fin = App.state.financeiro.find((e) => e.refTipo === 'nota' && e.refId === n.id);
          return '<tr>' +
            '<td><strong>' + U.esc(n.numero || 'S/N') + '</strong></td>' +
            '<td class="nowrap">' + U.fmtDate(n.data) + '</td>' +
            '<td>' + U.esc(n.fornecedor || '—') + '</td>' +
            '<td>' + origemBadge(n.origem) + '</td>' +
            '<td class="num">' + (n.itens || []).length + '</td>' +
            '<td class="num"><strong>' + U.brl(n.total) + '</strong></td>' +
            '<td><div>' + U.esc(n.fonte || '—') + '</div><div class="text-muted" style="font-size:10.5px">Venc. ' + U.fmtDate(n.vencimento) + (fin ? ' · ' + U.statusBadge(fin.status) : '') + '</div></td>' +
            '<td style="text-align:center;vertical-align:middle"><div class="row-actions" style="display:inline-flex;align-items:center;justify-content:center;gap:6px">' +
              '<button class="btn-icon" style="display:inline-flex;align-items:center;justify-content:center;padding:0;line-height:1" title="Ver nota" data-action="verNota" data-id="' + n.id + '">' + U.icon('search') + '</button>' +
              '<button class="btn-icon danger" style="display:inline-flex;align-items:center;justify-content:center;padding:0;line-height:1" title="Excluir nota e estornar estoque" data-action="excluirNota" data-id="' + n.id + '">' + U.icon('trash') + '</button></div></td>' +
          '</tr>';
        }).join('') + '</tbody></table></div>' +
        '<div class="card-foot"><div class="table-note">Somente notas com conferência confirmada entram no estoque. O custo médio é recalculado automaticamente.</div></div></div>';
    }

    return App.ui.pageHead(
      'Entrada de insumos',
      'Compras e NF-e',
      'Importe por foto/PDF (IA), XML da NF-e ou manualmente. Toda nota passa pela conferência editável antes de alimentar o estoque.',
      '<button class="btn btn-outline" data-action="comprarXML">' + U.icon('upload') + ' Importar XML</button>' +
      '<button class="btn btn-primary" data-action="comprarManual">' + U.icon('plus') + ' Nova entrada</button>'
    ) +
    '<div class="notice notice-info" style="margin-bottom:14px">' + U.icon('check') +
      '<div><strong>Conferência obrigatória.</strong> Nenhuma nota é salva direto no estoque. Você revisa fornecedor, fonte, embalagens (BD, GL, SC, BG, FR…), volume, unidades e valores. Para <strong>sementes</strong>, escolha entre contagem de sementes (<code>sem</code>) ou peso (<code>Kg</code>).</div></div>' +
    cards + '<div class="mt-4"></div>' + kpis +
    '<div class="section-head"><div><div class="section-title">' + U.icon('receipt') + ' Notas lançadas</div><div class="section-sub">Histórico de entradas com rastreabilidade de origem.</div></div></div>' +
    lista;
  };

  /* =========================================================
     Conferência da nota
     ========================================================= */
  function abrirConferencia(payload) {
    payload = payload || {};
    const header = payload.header || {};
    const itens = payload.itens || [];
    const origem = payload.origem || 'manual';
    const st = App.state;
    const fontes = App.const.FONTES;
    const hoje = U.today();
    const embOptions = embalagensList();

    const modal = App.ui.modal({
      title: 'Conferência da nota fiscal',
      subtitle: 'Revise tudo com calma. Só ao clicar em “Confirmar e Lançar” o estoque é atualizado.',
      xl: true,
      body:
        '<form id="nfForm">' +
          '<div class="notice notice-warn" style="margin-bottom:14px">' + U.icon('check') + '<div>Confira a <strong>embalagem</strong>, a <strong>base</strong> (<code>L</code>, <code>Kg</code>, <code>un</code> ou <code>sem</code>), o <strong>volume por embalagem</strong> e o <strong>nº de unidades</strong>. Para sementes de milho/soja em contagem, use <code>sem</code> com o total de sementes por saca/bag.</div></div>' +
          '<div class="grid-3">' +
            App.ui.field('Nº da NF', '<input class="input" name="numero" placeholder="Ex.: Cooperativa, Cerealista, Revenda…" value="' + U.esc(header.numero || '') + '" maxlength="30">') +
            App.ui.field('Data da nota', '<input class="input" type="date" name="data" value="' + U.esc(header.data || hoje) + '">') +
            App.ui.field('Fornecedor / origem', '<input class="input" name="fornecedor" list="fornecedoresList" placeholder="Ex.: Cooperativa, Cerealista, Revenda…" value="' + U.esc(header.fornecedor || '') + '">') +
          '</div>' +
          '<div class="grid-3">' +
            App.ui.field('Quem pagou / fonte financeira', '<select class="select" name="fonte">' + U.options(fontes, header.fonte || 'Dinheiro da Casa') + '</select>') +
            App.ui.field('Vencimento', '<input class="input" type="date" name="vencimento" value="' + U.esc(header.vencimento || hoje) + '">') +
            App.ui.field('Safra de referência', '<input class="input" name="safra" list="safrasList" placeholder="Ex.: Cooperativa, Cerealista, Revenda…" value="' + U.esc(header.safra || st.config.safraAtual || '') + '">') +
          '</div>' +
          '<datalist id="fornecedoresList">' + Array.from(new Set(
            App.state.notas.map(function (n) { return n.fornecedor; }).filter(Boolean)
              .concat(['Cooperativa', 'Cerealista', 'Revenda'])
          )).map(function (f) { return '<option value="' + U.esc(f) + '">'; }).join('') + '</datalist>' +
          '<datalist id="produtosNF">' + C.opcoesProdutos().map((p) => '<option value="' + U.esc(p.nome) + '">').join('') + '</datalist>' +
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin:6px 0 8px;flex-wrap:wrap">' +
            '<div class="card-title" style="font-size:13px">' + U.icon('box') + ' Itens da nota <span class="text-muted" style="font-weight:500;font-size:11px">(' + itens.length + ')</span></div>' +
            '<div class="chips">' + origemBadge(origem) + (payload.avisos && payload.avisos.length ? '<span class="badge badge-amber">Revise os avisos</span>' : '') + '</div>' +
          '</div>' +
          (payload.avisos && payload.avisos.length ? '<div class="notice notice-warn" style="margin-bottom:8px">' + U.icon('sparkles') + '<div>' + payload.avisos.map(U.esc).join('<br>') + '</div></div>' : '') +
          '<div class="conf-wrap"><table class="conf-table"><thead><tr>' +
            '<th style="min-width:185px">Produto</th><th>Tipo</th><th>Ativo(s)</th><th>Conc.</th><th>Form.</th><th>Emb.</th><th>Base</th><th>Vol./emb.</th><th>Unid.</th><th>Valor total</th><th>Qtd. total</th><th>R$/unid.</th><th></th>' +
          '</tr></thead><tbody id="nfBody"></tbody></table></div>' +
          '<div class="conf-foot"><span><strong id="nfCount">0</strong> itens</span><span>Total da nota: <strong id="nfTotal">R$ 0,00</strong></span></div>' +
          '<div class="mt-2"><button type="button" class="btn btn-outline btn-sm" id="nfAddItem">' + U.icon('plus', 'icon-sm') + ' Adicionar item</button></div>' +
        '</form>',
      footer:
        '<button class="btn btn-outline" data-close>Cancelar</button>' +
        '<button class="btn btn-primary" type="submit" form="nfForm">' + U.icon('check') + ' Confirmar e Lançar</button>',
      onMount: function (ov, close) {
        const form = ov.querySelector('#nfForm');
        const body = ov.querySelector('#nfBody');

        function renderSeedPresets(tr) {
          const box = tr.querySelector('.nf-seed-presets');
          if (!box) return;
          const tipo = tr.querySelector('[data-f="tipo"]').value;
          const nome = U.norm(tr.querySelector('[data-f="nome"]').value);
          const isSemente = tipo === 'Semente' || /semente|milho|soja|trigo|aveia|nabo|centeio|azevem|cobertura/.test(nome);
          if (!isSemente) {
            box.innerHTML = '';
            return;
          }
          const isMilho = /milho|dkb|30f|pioneer|brevante|vip3|pro3|pro4/.test(nome);
          const isSoja = /soja|intacta|i2x|conkesta|ence|brasmax|monsoy|nidera/.test(nome);
          const isInverno = /trigo|aveia|nabo|centeio|azevem|cobertura|mix/.test(nome);

          let presets = [];
          if (isMilho) {
            presets = [
              { label: '60k sem', emb: 'SC', base: 'sem', vol: 60000 },
              { label: '80k sem', emb: 'SC', base: 'sem', vol: 80000 },
              { label: '20k (bonif.)', emb: 'SC', base: 'sem', vol: 20000 },
              { label: '30k (bonif.)', emb: 'SC', base: 'sem', vol: 30000 }
            ];
          } else if (isSoja) {
            presets = [
              { label: '125k sem', emb: 'SC', base: 'sem', vol: 125000 },
              { label: '150k sem', emb: 'SC', base: 'sem', vol: 150000 },
              { label: '200k sem', emb: 'SC', base: 'sem', vol: 200000 },
              { label: 'Bag 5M sem', emb: 'BG', base: 'sem', vol: 5000000 },
              { label: '40 Kg', emb: 'SC', base: 'Kg', vol: 40 }
            ];
          } else if (isInverno) {
            presets = [
              { label: '40 Kg', emb: 'SC', base: 'Kg', vol: 40 },
              { label: '50 Kg', emb: 'SC', base: 'Kg', vol: 50 },
              { label: '60 Kg', emb: 'SC', base: 'Kg', vol: 60 }
            ];
          } else {
            presets = [
              { label: '60k sem', emb: 'SC', base: 'sem', vol: 60000 },
              { label: '80k sem', emb: 'SC', base: 'sem', vol: 80000 },
              { label: '200k sem', emb: 'SC', base: 'sem', vol: 200000 },
              { label: 'Bag 5M', emb: 'BG', base: 'sem', vol: 5000000 },
              { label: '40 Kg', emb: 'SC', base: 'Kg', vol: 40 },
              { label: '50 Kg', emb: 'SC', base: 'Kg', vol: 50 }
            ];
          }

          box.innerHTML =
            '<div style="display:flex;flex-wrap:wrap;gap:4px;margin-top:4px">' +
            presets.map(function (pr) {
              return '<button type="button" class="badge badge-green" style="cursor:pointer;border:1px solid #bbf7d0;padding:2px 6px;font-size:10px" ' +
                'data-preset-emb="' + pr.emb + '" data-preset-base="' + pr.base + '" data-preset-vol="' + pr.vol + '">' +
                U.esc(pr.label) + '</button>';
            }).join('') +
            '</div>';

          box.querySelectorAll('[data-preset-vol]').forEach(function (btn) {
            btn.addEventListener('click', function () {
              tr.querySelector('[data-f="embalagem"]').value = btn.dataset.presetEmb;
              tr.querySelector('[data-f="unidadeBase"]').value = btn.dataset.presetBase;
              const volVal = Number(btn.dataset.presetVol);
              tr.querySelector('[data-f="volume"]').value = btn.dataset.presetBase === 'sem'
                ? U.fmt(volVal, 0)
                : U.fmt(volVal, 2);
              recalc();
            });
          });
        }

        function recalc() {
          let total = 0;
          let count = 0;
          body.querySelectorAll('tr').forEach(function (tr) {
            const vol = U.num(tr.querySelector('[data-f="volume"]').value);
            const uni = U.num(tr.querySelector('[data-f="unidades"]').value);
            const vt = U.num(tr.querySelector('[data-f="valorTotal"]').value);
            const unidade = tr.querySelector('[data-f="unidadeBase"]').value || 'un';
            const qtd = vol * uni;
            const vu = qtd > 0 ? vt / qtd : 0;

            if (unidade === 'sem') {
              tr.querySelector('.nf-qtd').textContent = P.fmtSementes ? P.fmtSementes(qtd) : (U.fmt(qtd, 0) + ' sem');
              tr.querySelector('.nf-qtd-unit').textContent = '';
              tr.querySelector('.nf-vunit').textContent = U.brl(vu * 1000) + '/mil sem';
            } else {
              tr.querySelector('.nf-qtd').textContent = U.fmtQty(qtd);
              tr.querySelector('.nf-qtd-unit').textContent = unidade;
              tr.querySelector('.nf-vunit').textContent = U.brl(vu) + '/' + unidade;
            }
            total += vt;
            if (tr.querySelector('[data-f="nome"]').value.trim()) count++;
          });
          ov.querySelector('#nfTotal').textContent = U.brl(total);
          ov.querySelector('#nfCount').textContent = count;
        }

        function bindRow(tr) {
          tr.querySelectorAll('input, select').forEach(function (inp) {
            inp.addEventListener('input', recalc);
            inp.addEventListener('change', function () {
              if (inp.dataset.f === 'nome') {
                autoFill(tr);
                renderSeedPresets(tr);
              }
              if (inp.dataset.f === 'tipo') {
                const baseSel = tr.querySelector('[data-f="unidadeBase"]');
                const nome = tr.querySelector('[data-f="nome"]').value;
                if (inp.value === 'Semente' && P.detectarPadraoSemente) {
                  const det = P.detectarPadraoSemente(nome, tr.querySelector('[data-f="embalagem"]').value, tr.querySelector('[data-f="unidades"]').value);
                  if (det) {
                    baseSel.value = det.unidade;
                    tr.querySelector('[data-f="embalagem"]').value = det.embalagem;
                    if (U.num(tr.querySelector('[data-f="volume"]').value) <= 1) {
                      tr.querySelector('[data-f="volume"]').value = det.unidade === 'sem' ? U.fmt(det.volume, 0) : U.fmt(det.volume, 2);
                    }
                  }
                }
                renderSeedPresets(tr);
              }
              if (inp.dataset.f === 'embalagem') {
                const baseSel = tr.querySelector('[data-f="unidadeBase"]');
                if (baseSel.value !== 'sem') {
                  baseSel.value = inp.value === 'BG' ? 'Kg' : U.unitFromEmbalagem(inp.value);
                }
              }
              recalc();
            });
          });
          tr.querySelector('[data-remove]').addEventListener('click', function () {
            tr.remove();
            recalc();
          });
        }

        function autoFill(tr) {
          const nameInput = tr.querySelector('[data-f="nome"]');
          const nome = nameInput.value.trim();
          const link = tr.querySelector('.nf-link');
          if (!nome) { link.textContent = ''; tr.dataset.produtoId = ''; return; }
          let match = C.opcoesProdutos().find((p) => U.norm(p.nome) === U.norm(nome));
          if (!match) {
            const fz = P.fuzzyProduto(nome);
            if (fz.score >= 0.66) match = fz.produto;
          }
          if (!match) {
            tr.dataset.produtoId = '';
            link.innerHTML = '<span style="color:#b45309">Novo produto será cadastrado no estoque</span>';
            // Sugere tipo e padrão de semente se for produto novo
            const tipoSel = tr.querySelector('[data-f="tipo"]');
            const guessed = P.guessTipoProduto(nome);
            if (guessed && guessed !== 'Outro') tipoSel.value = guessed;
            if (guessed === 'Semente' && P.detectarPadraoSemente) {
              const det = P.detectarPadraoSemente(nome, tr.querySelector('[data-f="embalagem"]').value, tr.querySelector('[data-f="unidades"]').value);
              if (det && U.num(tr.querySelector('[data-f="volume"]').value) <= 0) {
                tr.querySelector('[data-f="embalagem"]').value = det.embalagem;
                tr.querySelector('[data-f="unidadeBase"]').value = det.unidade;
                tr.querySelector('[data-f="volume"]').value = det.unidade === 'sem' ? U.fmt(det.volume, 0) : U.fmt(det.volume, 2);
              }
            }
            return;
          }
          tr.dataset.produtoId = match.id;
          link.innerHTML = '<span style="color:#15803d">' + U.icon('check', 'icon-sm') + ' Vinculado: ' + U.esc(match.nome) + '</span>';
          const setIfEmpty = function (field, value) {
            const el = tr.querySelector('[data-f="' + field + '"]');
            if (el && !String(el.value || '').trim()) el.value = value;
          };
          setIfEmpty('tipo', match.tipo);
          setIfEmpty('ativos', match.ativos);
          setIfEmpty('concentracao', match.concentracao);
          setIfEmpty('formulacao', match.formulacao);
          const embEl = tr.querySelector('[data-f="embalagem"]');
          const baseEl = tr.querySelector('[data-f="unidadeBase"]');
          const volEl = tr.querySelector('[data-f="volume"]');
          if (embEl && !embEl.value) embEl.value = match.embalagem;
          if (baseEl && match.unidade) baseEl.value = match.unidade;
          if (volEl && U.num(volEl.value) <= 0) {
            volEl.value = match.unidade === 'sem' ? U.fmt(match.volumeEmb, 0) : U.fmt(match.volumeEmb, 2);
          }
          recalc();
        }

        function addRow(item) {
          item = item || {};
          const tr = document.createElement('tr');
          const emb = item.embalagem || 'BD';
          const baseUnit = item.unidade || (emb === 'BG' ? 'sem' : U.unitFromEmbalagem(emb));
          const volFormatted = item.volumeEmb !== undefined
            ? (baseUnit === 'sem' ? U.fmt(item.volumeEmb, 0) : U.fmt(item.volumeEmb, 2))
            : '';

          tr.innerHTML =
            '<td data-label="Produto"><input class="input" data-f="nome" list="produtosNF" placeholder="Ex.: Cooperativa, Cerealista, Revenda…" value="' + U.esc(item.nome || '') + '"><div class="hint nf-link" style="margin-top:3px"></div><div class="nf-seed-presets"></div></td>' +
            '<td data-label="Tipo"><select class="select" data-f="tipo">' + U.options(App.const.TIPOS_PRODUTO, item.tipo || 'Herbicida') + '</select></td>' +
            '<td data-label="Ativo(s)"><input class="input" data-f="ativos" placeholder="Ex.: Cooperativa, Cerealista, Revenda…" value="' + U.esc(item.ativos || '') + '"></td>' +
            '<td data-label="Concentração"><input class="input" data-f="concentracao" placeholder="Ex.: Cooperativa, Cerealista, Revenda…" value="' + U.esc(item.concentracao || '') + '" style="width:82px"></td>' +
            '<td data-label="Formulação"><input class="input" data-f="formulacao" placeholder="Ex.: Cooperativa, Cerealista, Revenda…" value="' + U.esc(item.formulacao || '') + '" style="width:62px"></td>' +
            '<td data-label="Embalagem"><select class="select" data-f="embalagem" style="width:68px">' + U.options(embOptions, emb) + '</select></td>' +
            '<td data-label="Base"><select class="select" data-f="unidadeBase" style="width:68px">' + U.options(['L', 'Kg', 'un', 'sem'], baseUnit) + '</select></td>' +
            '<td data-label="Volume/emb."><input class="input input-money" data-f="volume" inputmode="decimal" value="' + volFormatted + '" style="width:88px"></td>' +
            '<td data-label="Unidades"><input class="input input-money" data-f="unidades" inputmode="decimal" value="' + (item.unidades !== undefined ? U.fmt(item.unidades, 2) : '') + '" style="width:68px"></td>' +
            '<td data-label="Valor total"><input class="input input-money" data-f="valorTotal" inputmode="decimal" value="' + (item.valorTotal !== undefined ? U.fmt(item.valorTotal, 2) : '') + '" style="width:92px"></td>' +
            '<td data-label="Qtd. total" class="calc"><span class="nf-qtd">0</span> <span class="nf-qtd-unit">' + U.esc(baseUnit) + '</span></td>' +
            '<td data-label="Valor unitário" class="calc"><span class="nf-vunit">—</span></td>' +
            '<td class="actions-cell"><button type="button" class="remove-row" data-remove title="Remover item">' + U.icon('trash', 'icon-sm') + '</button></td>';
          body.appendChild(tr);
          bindRow(tr);
          if (item.nome) autoFill(tr);
          renderSeedPresets(tr);
          recalc();
          return tr;
        }

        itens.forEach(addRow);
        if (!itens.length) addRow();
        recalc();
        ov.querySelector('#nfAddItem').addEventListener('click', function () { addRow(); });

        form.addEventListener('submit', function (e) {
          e.preventDefault();
          const numero = form.numero.value.trim();
          const data = form.data.value || U.today();
          const fornecedor = form.fornecedor.value.trim();
          const fonte = form.fonte.value;
          const vencimento = form.vencimento.value || data;
          const safra = form.safra.value.trim();
          if (!fornecedor) return App.ui.toast('Informe o fornecedor/origem da nota.', 'error');
          const rows = Array.from(body.querySelectorAll('tr'));
          const parsed = [];
          let invalid = false;
          rows.forEach(function (tr) {
            const getVal = (f) => tr.querySelector('[data-f="' + f + '"]').value;
            const nome = getVal('nome').trim();
            const volume = U.num(getVal('volume'));
            const unidades = U.num(getVal('unidades'));
            const valorTotal = U.num(getVal('valorTotal'));
            const embalagem = getVal('embalagem');
            const unidadeBase = getVal('unidadeBase') || U.unitFromEmbalagem(embalagem);
            if (!nome && volume <= 0 && unidades <= 0 && valorTotal <= 0) return;
            if (!nome || volume <= 0 || unidades <= 0) { invalid = true; return; }
            parsed.push({
              nome: nome,
              tipo: getVal('tipo'),
              ativos: getVal('ativos').trim(),
              concentracao: getVal('concentracao').trim(),
              formulacao: getVal('formulacao').trim(),
              embalagem: embalagem,
              volumeEmb: volume,
              unidades: unidades,
              valorTotal: valorTotal,
              unidadeEmb: unidadeBase
            });
          });
          if (invalid) return App.ui.toast('Há itens sem nome, volume ou unidades. Corrija a tabela antes de confirmar.', 'error');
          if (!parsed.length) return App.ui.toast('Adicione pelo menos um item com quantidade.', 'error');

          const notaId = U.uid('nf');
          const nota = {
            id: notaId,
            numero: numero || 'S/N',
            data: data,
            fornecedor: fornecedor,
            fonte: fonte,
            vencimento: vencimento,
            safra: safra,
            origem: origem,
            itens: [],
            total: 0,
            criadoEm: U.nowISO()
          };
          const affected = {};

          parsed.forEach(function (item) {
            let prod = C.opcoesProdutos().find((p) => U.norm(p.nome) === U.norm(item.nome));
            if (!prod) {
              const fz = P.fuzzyProduto(item.nome);
              if (fz.score >= 0.68) prod = fz.produto;
            }
            if (!prod) {
              prod = {
                id: U.uid('prod'),
                nome: item.nome,
                tipo: item.tipo || 'Outro',
                ativos: item.ativos,
                concentracao: item.concentracao,
                formulacao: item.formulacao,
                embalagem: item.embalagem,
                volumeEmb: item.volumeEmb,
                unidade: item.unidadeEmb,
                dosePadrao: 0,
                custoMedio: 0,
                criadoEm: U.nowISO()
              };
              App.state.produtos.push(prod);
            } else {
              prod.tipo = item.tipo || prod.tipo;
              if (item.ativos) prod.ativos = item.ativos;
              if (item.concentracao) prod.concentracao = item.concentracao;
              if (item.formulacao) prod.formulacao = item.formulacao;
              prod.embalagem = item.embalagem;
              prod.volumeEmb = item.volumeEmb;
              if (item.unidadeEmb) prod.unidade = item.unidadeEmb;
            }
            const conv = P.toBase(item.volumeEmb * item.unidades, item.unidadeEmb, prod);
            const qtdBase = conv.qtd;
            const valorUnit = qtdBase > 0 ? item.valorTotal / qtdBase : 0;
            const snap = {
              produtoId: prod.id,
              nome: prod.nome,
              tipo: prod.tipo,
              ativos: item.ativos || prod.ativos,
              concentracao: item.concentracao || prod.concentracao,
              formulacao: item.formulacao || prod.formulacao,
              embalagem: item.embalagem,
              volumeEmb: item.volumeEmb,
              unidades: item.unidades,
              qtdTotal: qtdBase,
              unidade: prod.unidade,
              valorTotal: item.valorTotal,
              valorUnit: valorUnit
            };
            nota.itens.push(snap);
            nota.total += item.valorTotal;
            App.state.movimentos.push({
              id: U.uid('mov'),
              data: data,
              produtoId: prod.id,
              tipo: 'entrada',
              qtd: qtdBase,
              unidade: prod.unidade,
              valorUnit: valorUnit,
              valorTotal: item.valorTotal,
              notaId: notaId,
              fornecedor: fornecedor,
              descricao: 'NF ' + (numero || 'S/N') + ' · ' + fornecedor,
              criadoEm: U.nowISO()
            });
            affected[prod.id] = prod;
          });
          nota.total = Math.round(nota.total * 100) / 100;
          App.state.notas.push(nota);
          Object.keys(affected).forEach(function (pid) {
            const prod = C.produto(pid);
            if (prod) prod.custoMedio = C.estoqueProduto(pid).custoMedio;
          });
          App.state.financeiro.push({
            id: U.uid('fin'),
            data: data,
            descricao: 'NF ' + nota.numero + ' — ' + fornecedor,
            categoria: 'Insumos',
            fonte: fonte,
            valor: nota.total,
            tipo: 'pagar',
            status: 'Pendente',
            safra: safra,
            vencimento: vencimento,
            refTipo: 'nota',
            refId: notaId,
            criadoEm: U.nowISO()
          });
          App.persist();
          close();
          App.refresh();
          App.ui.toast('Nota conferida e lançada. Estoque e custo médio atualizados.');
        });
      }
    });

    return modal;
  }
  App.abrirConferenciaNF = abrirConferencia;

  /* =========================================================
     Processamento de arquivos
     ========================================================= */
  App.processIAFiles = function (files) {
    if (!files || !files.length) return;
    const key = (App.state.config.geminiKey || '').trim();
    if (!key) {
      App.actions.avisoGemini();
      return;
    }
    App.ui.loading(true, 'Lendo a nota com IA…');
    App.parser.parseIAFiles(files).then(function (payload) {
      App.ui.loading(false);
      abrirConferencia(payload);
    }).catch(function (err) {
      App.ui.loading(false);
      App.ui.toast(err.message || 'Não foi possível ler a nota.', 'error');
      if (err.code === 'NO_KEY') App.actions.avisoGemini();
    });
  };

  App.processXMLFile = function (file) {
    if (!file) return;
    App.ui.loading(true, 'Lendo XML da NF-e…');
    App.parser.parseXMLFile(file).then(function (payload) {
      App.ui.loading(false);
      abrirConferencia(payload);
    }).catch(function (err) {
      App.ui.loading(false);
      App.ui.toast(err.message || 'Falha ao ler o XML.', 'error');
    });
  };

  /* =========================================================
     Ações
     ========================================================= */
  App.actions.comprarIA = function () {
    const key = (App.state.config.geminiKey || '').trim();
    if (!key) return App.actions.avisoGemini();
    const input = document.getElementById('iaInput');
    input.value = '';
    input.click();
  };
  App.actions.comprarXML = function () {
    const input = document.getElementById('xmlInput');
    input.value = '';
    input.click();
  };
  App.actions.comprarManual = function () {
    const st = App.state;
    abrirConferencia({
      origem: 'manual',
      header: {
        numero: '',
        data: U.today(),
        fornecedor: '',
        fonte: 'Dinheiro da Casa',
        vencimento: U.today(),
        safra: st.config.safraAtual || C.safras()[0] || ''
      },
      itens: [],
      avisos: []
    });
  };
  App.actions.avisoGemini = function () {
    App.ui.modal({
      title: 'Ativar leitura por IA',
      subtitle: 'Chave gratuita do Google AI Studio',
      body:
        '<div class="notice notice-info" style="margin-bottom:12px">' + U.icon('sparkles') + '<div>A leitura de foto/PDF usa a API gratuita do <strong>Google Gemini</strong>. Sua chave fica salva apenas neste dispositivo e é enviada somente para o Google.</div></div>' +
        '<ol style="margin:0 0 14px 18px;padding:0;font-size:13px;line-height:1.9;color:#475569">' +
          '<li>Acesse <a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noopener" style="color:#15803d;font-weight:700;text-decoration:underline">aistudio.google.com/app/apikey</a>.</li>' +
          '<li>Entre com sua conta Google e clique em <strong>Create API key</strong>.</li>' +
          '<li>Copie a chave e cole em <strong>Configurações → Inteligência Artificial</strong>.</li>' +
        '</ol>' +
        '<div class="notice notice-slate">' + U.icon('cloud') + '<div>Sem internet, continue usando o <strong>XML da NF-e</strong> ou o lançamento manual — ambos 100% offline.</div></div>',
      footer:
        '<button class="btn btn-outline" data-close>Fechar</button>' +
        '<a class="btn btn-primary" href="#/config" data-action="fecharModal">' + U.icon('settings') + ' Abrir Configurações</a>'
    });
  };
  App.actions.fecharModal = function () { App.ui.closeModal(); };

  App.actions.verNota = function (el) {
    const n = App.state.notas.find((x) => x.id === el.dataset.id);
    if (!n) return;
    const fin = App.state.financeiro.find((e) => e.refTipo === 'nota' && e.refId === n.id);
    App.ui.modal({
      title: 'NF ' + (n.numero || 'S/N') + ' — ' + (n.fornecedor || 'Fornecedor'),
      subtitle: U.fmtDate(n.data) + ' · ' + (n.origem === 'ia' ? 'Leitura por IA' : n.origem === 'xml' ? 'Importada do XML' : 'Lançamento manual'),
      wide: true,
      body:
        '<div class="grid-3" style="margin-bottom:12px">' +
          '<div class="stock-stat"><span>Fornecedor</span><strong>' + U.esc(n.fornecedor) + '</strong></div>' +
          '<div class="stock-stat"><span>Fonte financeira</span><strong>' + U.esc(n.fonte) + '</strong></div>' +
          '<div class="stock-stat"><span>Vencimento</span><strong>' + U.fmtDate(n.vencimento) + '</strong></div>' +
        '</div>' +
        (fin ? '<div class="notice notice-slate" style="margin-bottom:10px">' + U.icon('wallet') + '<div>Financeiro: <strong>' + U.brl(fin.valor) + '</strong> · ' + U.statusBadge(fin.status) + '</div></div>' : '') +
        '<div class="table-wrap"><table class="data"><thead><tr><th>Produto</th><th>Embalagem</th><th class="num">Un.</th><th class="num">Qtd. total</th><th class="num">R$/unid.</th><th class="num">Total</th></tr></thead><tbody>' +
        (n.itens || []).map(function (i) {
          const embDesc = i.unidade === 'sem'
            ? (U.esc(i.embalagem) + ' ' + P.fmtSementes(i.volumeEmb))
            : (U.esc(i.embalagem) + ' ' + U.fmt(i.volumeEmb, 2) + ' ' + U.unitLabel(i.unidade || U.unitFromEmbalagem(i.embalagem)));
          return '<tr><td><strong>' + U.esc(i.nome) + '</strong><div class="text-muted" style="font-size:10px">' + U.esc(i.ativos || '') + '</div></td>' +
            '<td>' + embDesc + '</td>' +
            '<td class="num">' + U.fmtQty(i.unidades) + '</td>' +
            '<td class="num">' + formatQtdResumo(i.qtdTotal, i.unidade) + '</td>' +
            '<td class="num">' + formatCustoResumo(i.valorUnit, i.unidade) + '</td>' +
            '<td class="num"><strong>' + U.brl(i.valorTotal) + '</strong></td></tr>';
        }).join('') + '</tbody><tfoot><tr><td colspan="5">Total da nota</td><td class="num">' + U.brl(n.total) + '</td></tr></tfoot></table></div>',
      footer:
        '<button class="btn btn-danger left" data-action="excluirNota" data-id="' + n.id + '">' + U.icon('trash') + ' Excluir nota</button>' +
        '<button class="btn btn-primary" data-close>Fechar</button>'
    });
  };

  App.actions.excluirNota = async function (el) {
    const n = App.state.notas.find((x) => x.id === el.dataset.id);
    if (!n) return;
    const ok = await App.ui.confirm({
      title: 'Excluir nota fiscal',
      message: 'Excluir a <strong>NF ' + U.esc(n.numero) + '</strong> de ' + U.esc(n.fornecedor) + '? As entradas de estoque e o lançamento financeiro vinculados serão removidos. As baixas já feitas em operações permanecem.',
      confirmText: 'Excluir e estornar',
      danger: true
    });
    if (!ok) return;
    App.state.notas = App.state.notas.filter((x) => x.id !== n.id);
    App.state.movimentos = App.state.movimentos.filter((m) => m.notaId !== n.id);
    App.state.financeiro = App.state.financeiro.filter((f) => !(f.refTipo === 'nota' && f.refId === n.id));
    App.state.produtos.forEach(function (p) {
      p.custoMedio = C.estoqueProduto(p.id).custoMedio;
    });
    App.persist();
    App.ui.closeModal();
    App.refresh();
    App.ui.toast('Nota excluída, estoque e financeiro estornados.');
  };
})();
