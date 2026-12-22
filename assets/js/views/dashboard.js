/* =========================================================
   AgroGestão — Dashboard consolidado
   ========================================================= */
(function () {
  'use strict';
  const App = window.App;
  const U = App.util;
  const C = App.calc;

  function saudacao() {
    const now = new Date();
    const minutes = now.getHours() * 60 + now.getMinutes();
    if (minutes >= 5 * 60 && minutes <= 11 * 60 + 59) return 'Bom dia';
    if (minutes >= 12 * 60 && minutes <= 17 * 60 + 59) return 'Boa tarde';
    return 'Boa noite';
  }

  function buscarUsuarioPorChave(lista, loginAtual, idAtual) {
    if (!Array.isArray(lista) || !lista.length) return null;
    return lista.find(function (u) {
      if (!u || typeof u !== 'object') return false;
      const uLogin = String(u.login || u.usuario || u.username || u.user || u.email || '').trim().toLowerCase();
      const uId = String(u.id || u.userId || u.uid || u.acessoId || '').trim();
      return (loginAtual && uLogin === loginAtual) || (idAtual && uId === idAtual);
    }) || null;
  }

  function lerStorageSeguro(storage) {
    const out = [];
    if (!storage) return out;
    try {
      for (let i = 0; i < storage.length; i++) {
        const k = storage.key(i);
        if (!k) continue;
        if (!/auth|sess|user|login|acesso|agro/i.test(k)) continue;
        const raw = storage.getItem(k);
        if (!raw || (raw[0] !== '{' && raw[0] !== '[')) continue;
        try {
          out.push({ key: k, val: JSON.parse(raw) });
        } catch (e) {}
      }
    } catch (e) {}
    return out;
  }

  function nomeUsuarioAtual(st) {
    if (window.AgroAuth && typeof window.AgroAuth.getSession === 'function') {
      const sess = window.AgroAuth.getSession();
      if (sess && sess.label && String(sess.label).trim()) return String(sess.label).trim();
      if (sess && sess.login && String(sess.login).trim()) return String(sess.login).trim();
    }

    const fontesObj = [
      st.auth, st.sessao, st.session, st.usuarioAtual, st.usuario, st.perfil,
      App.auth, App.sessao, App.session, App.usuario, App.user, App.state && App.state.sessao,
      window.__AUTH_USER__, window.__SESSION__, window.AUTH_USER
    ].filter(function (x) { return x && typeof x === 'object'; });

    const listasUsuarios = [
      st.acessos, st.usuarios, st.contas, st.membros, st.produtores,
      App.acessos, App.usuarios, App.auth && App.auth.usuarios,
      st.config && st.config.acessos, st.config && st.config.usuarios
    ];

    let loginAtual = '';
    let idAtual = '';

    for (let i = 0; i < fontesObj.length; i++) {
      const f = fontesObj[i];
      const inner = (f.user && typeof f.user === 'object') ? f.user : ((f.usuario && typeof f.usuario === 'object') ? f.usuario : f);
      if (!loginAtual) {
        loginAtual = String(
          f.login || f.usuario || f.username || f.user || f.email ||
          inner.login || inner.usuario || inner.username || inner.email || ''
        ).trim().toLowerCase();
      }
      if (!idAtual) {
        idAtual = String(f.id || f.userId || f.uid || inner.id || inner.userId || inner.uid || '').trim();
      }
    }

    if (!loginAtual) {
      loginAtual = String(
        st.usuarioLogado || st.loginAtual || st.login || App.usuarioLogado || App.loginAtual || ''
      ).trim().toLowerCase();
    }
    if (!idAtual) {
      idAtual = String(st.usuarioId || App.usuarioId || '').trim();
    }

    const storageEntries = lerStorageSeguro(window.sessionStorage).concat(lerStorageSeguro(window.localStorage));
    for (let i = 0; i < storageEntries.length; i++) {
      const v = storageEntries[i].val;
      if (!v || typeof v !== 'object') continue;
      if (!loginAtual || !idAtual) {
        const candLogin = String(v.login || v.usuario || v.username || (v.user && (v.user.login || v.user.username)) || '').trim().toLowerCase();
        const candId = String(v.id || v.userId || (v.user && v.user.id) || '').trim();
        if (!loginAtual && candLogin) loginAtual = candLogin;
        if (!idAtual && candId) idAtual = candId;
      }
      if (Array.isArray(v)) {
        listasUsuarios.push(v);
      } else if (Array.isArray(v.acessos)) {
        listasUsuarios.push(v.acessos);
      } else if (Array.isArray(v.usuarios)) {
        listasUsuarios.push(v.usuarios);
      }
    }

    for (let i = 0; i < listasUsuarios.length; i++) {
      const encontrado = buscarUsuarioPorChave(listasUsuarios[i], loginAtual, idAtual);
      if (encontrado) {
        const rotulo = encontrado.nome || encontrado.rotulo || encontrado.label || encontrado.nomeRotulo || encontrado.apelido;
        if (rotulo && String(rotulo).trim()) return String(rotulo).trim();
      }
    }

    for (let i = 0; i < fontesObj.length; i++) {
      const f = fontesObj[i];
      const inner = (f.user && typeof f.user === 'object') ? f.user : f;
      const direto = f.nome || f.rotulo || f.label || f.nomeRotulo || inner.nome || inner.rotulo || inner.label;
      if (direto && String(direto).trim()) return String(direto).trim();
    }

    const diretoSt = st.nomeUsuario || st.responsavelSessao || App.nomeUsuario;
    if (diretoSt && String(diretoSt).trim()) return String(diretoSt).trim();

    if (loginAtual) return loginAtual;

    return 'Produtor';
  }

  function nomeFazendaAtual(config) {
    if (window.AgroAuth && typeof window.AgroAuth.getSharedFarmName === 'function') {
      const farm = window.AgroAuth.getSharedFarmName();
      if (farm && String(farm).trim()) return String(farm).trim();
    }
    return (config && config.fazenda) || 'Minha Propriedade';
  }

  function kpi(opts) {
    const baseAlign = 'position:relative;overflow:hidden;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;min-height:118px;padding:16px 14px;gap:8px;';
    const extraStyle = opts.style ? opts.style : '';
    return '<div class="kpi ' + (opts.className || '') + '" style="' + baseAlign + extraStyle + '">' +
      '<style>.kpi-grid .kpi::before,.kpi-grid .kpi::after{display:none!important;content:none!important;background:none!important;}</style>' +
      '<div class="kpi-label" style="color:#111827;justify-content:center;text-align:center;margin:0">' + U.icon(opts.icon || 'chart') + U.esc(opts.label) + '</div>' +
      '<div class="kpi-value" style="color:#111827;text-align:center;margin:0;line-height:1.15">' + opts.value + '</div>' +
      '</div>';
  }

  function resumoAreasLavoura(st) {
    const talhoes = st.talhoes || [];
    const cultivos = st.cultivos || [];
    const areaTotalTalhoes = U.sum(talhoes, 'area');

    // Considera cultivos com safra em andamento (não encerrados)
    const emAndamento = cultivos.filter(function (c) {
      return c.status !== 'encerrado';
    });

    const porCultura = {};
    const areaEmCultivoPorTalhao = {};

    talhoes.forEach(function (t) {
      const cap = U.num(t.area);
      const cultsTalhao = emAndamento.filter(function (c) { return c.talhaoId === t.id; });
      const somaBruta = U.sum(cultsTalhao, 'area');
      const fator = (somaBruta > cap && cap > 0) ? (cap / somaBruta) : 1;

      let ocupadoTalhao = 0;
      cultsTalhao.forEach(function (c) {
        const areaEfetiva = Math.max(0, U.num(c.area) * fator);
        if (areaEfetiva <= 0) return;
        const nomeCult = (c.cultura || 'Cultura').trim();
        porCultura[nomeCult] = (porCultura[nomeCult] || 0) + areaEfetiva;
        ocupadoTalhao += areaEfetiva;
      });
      areaEmCultivoPorTalhao[t.id] = Math.min(cap, ocupadoTalhao);
    });

    emAndamento.forEach(function (c) {
      const temTalhao = talhoes.some(function (t) { return t.id === c.talhaoId; });
      if (!temTalhao) {
        const a = Math.max(0, U.num(c.area));
        if (a > 0) {
          const nomeCult = (c.cultura || 'Cultura').trim();
          porCultura[nomeCult] = (porCultura[nomeCult] || 0) + a;
        }
      }
    });

    const culturasAtivas = Object.keys(porCultura)
      .filter(function (cult) { return porCultura[cult] > 0.0001; })
      .sort(function (a, b) { return porCultura[b] - porCultura[a]; });

    let areaAguardando = 0;
    talhoes.forEach(function (t) {
      const cap = U.num(t.area);
      const ocupado = areaEmCultivoPorTalhao[t.id] || 0;
      areaAguardando += Math.max(0, cap - ocupado);
    });

    // Garante que a soma das culturas + aguardando = área total de cultivo
    const somaAtivas = culturasAtivas.reduce(function (acc, k) { return acc + porCultura[k]; }, 0);
    if (areaTotalTalhoes > 0 && Math.abs((somaAtivas + areaAguardando) - areaTotalTalhoes) > 0.001) {
      areaAguardando = Math.max(0, areaTotalTalhoes - somaAtivas);
    }

    return {
      areaTotalTalhoes: areaTotalTalhoes,
      culturasAtivas: culturasAtivas,
      porCultura: porCultura,
      areaAguardando: areaAguardando
    };
  }

  App.views.dashboard = function () {
    const st = App.state;
    const f = App.filters;
    const d = C.dashboard(f);
    const t = d.totals;
    const config = st.config;

    const safras = C.safras();
    const culturas = C.culturas();
    const cultivosOpt = C.cultivoOptions({ safra: f.safra, cultura: f.cultura });

    const areas = resumoAreasLavoura(st);

    const cardVerde =
      '<div style="background:#14532d;border:1px solid #14532d;border-radius:10px;padding:7px 11px;display:flex;align-items:center;justify-content:space-between;gap:10px;color:#ffffff">' +
        '<span style="font-size:10px;font-weight:700;letter-spacing:.4px;text-transform:uppercase;color:#dcfce7;display:inline-flex;align-items:center;gap:5px;white-space:nowrap">' +
          U.icon('layers', 'icon-sm') + ' Área de cultivo' +
        '</span>' +
        '<strong style="font-size:13px;font-weight:800;color:#ffffff;white-space:nowrap">' + U.fmt(areas.areaTotalTalhoes, 2) + ' ha</strong>' +
      '</div>';

    const cardsCulturas = areas.culturasAtivas.map(function (cult) {
      const valHa = areas.porCultura[cult] || 0;
      return '<div style="background:#d9f99d;border:1px solid #a3e635;border-radius:10px;padding:7px 11px;display:flex;align-items:center;justify-content:space-between;gap:10px;color:#1a2e05">' +
        '<span style="font-size:10px;font-weight:700;letter-spacing:.4px;text-transform:uppercase;color:#365314;display:inline-flex;align-items:center;gap:5px;white-space:nowrap">' +
          U.icon('wheat', 'icon-sm') + ' ' + U.esc(cult) +
        '</span>' +
        '<strong style="font-size:13px;font-weight:800;color:#1a2e05;white-space:nowrap">' + U.fmt(valHa, 2) + ' ha</strong>' +
      '</div>';
    }).join('');

    const cardAguardando = areas.areaAguardando > 0.004
      ? '<div style="background:#fee2e2;border:1px solid #fca5a5;border-radius:10px;padding:7px 11px;display:flex;align-items:center;justify-content:space-between;gap:10px;color:#7f1d1d">' +
          '<span style="font-size:10px;font-weight:700;letter-spacing:.4px;text-transform:uppercase;color:#991b1b;display:inline-flex;align-items:center;gap:5px;white-space:nowrap">' +
            U.icon('leaf', 'icon-sm') + ' Área aguardando cultivo' +
          '</span>' +
          '<strong style="font-size:13px;font-weight:800;color:#7f1d1d;white-space:nowrap">' + U.fmt(areas.areaAguardando, 2) + ' ha</strong>' +
        '</div>'
      : '';

    const heroSideCompact =
      '<div style="display:flex;flex-direction:column;gap:5px;min-width:255px;max-width:320px;align-self:center">' +
        cardVerde +
        cardsCulturas +
        cardAguardando +
      '</div>';

    const filtroAtivo = f.safra || f.cultura || f.cultivo;

    const filtrBar =
      '<div class="filters">' +
        '<label class="filter-field"><span class="filter-label">Safra</span><select class="select" data-change="setFilter" data-filter="safra">' +
          U.options(safras, f.safra, 'Todas as safras') + '</select></label>' +
        '<label class="filter-field"><span class="filter-label">Cultura</span><select class="select" data-change="setFilter" data-filter="cultura">' +
          U.options(culturas, f.cultura, 'Todas as culturas') + '</select></label>' +
        '<label class="filter-field"><span class="filter-label">Cultivo / Talhão</span><select class="select" data-change="setFilter" data-filter="cultivo">' +
          '<option value="">Todos os cultivos</option>' +
          cultivosOpt.map(function (c) { return '<option value="' + c.id + '"' + (c.id === f.cultivo ? ' selected' : '') + '>' + U.esc(C.cultivoOpcao(c)) + '</option>'; }).join('') +
        '</select></label>' +
        (filtroAtivo ? '<button class="btn btn-outline btn-sm" data-action="limparFiltros">Limpar filtros</button>' : '') +
        '<button class="btn btn-primary btn-sm" data-action="novaOperacao">' + U.icon('plus') + ' Nova operação</button>' +
      '</div>';

    const rentHaColor = t.rentHa >= 0 ? '#15803d' : '#dc2626';

    let content = '';
    if (!st.cultivos.length) {
      content = '<div class="card">' + App.ui.empty(
        'Comece pela sua lavoura',
        'Cadastre seus talhões e inicie o primeiro cultivo/safra para acompanhar custos, produtividade e rentabilidade.',
        '<button class="btn btn-primary" data-action="iniciarCultivo">' + U.icon('plus') + ' Iniciar cultivo</button> ' +
        '<a class="btn btn-outline" href="#/lavouras">' + U.icon('layers') + ' Cadastrar talhões</a>',
        'wheat'
      ) + '</div>';
    } else if (!d.rows.length) {
      content = '<div class="card">' + App.ui.empty(
        'Nenhum cultivo com estes filtros',
        'Ajuste a safra, cultura ou cultivo para visualizar os números.',
        '<button class="btn btn-outline" data-action="limparFiltros">Limpar filtros</button>',
        'search'
      ) + '</div>';
    } else {
      content =
        '<div class="kpi-grid" style="align-items:stretch">' +
          kpi({
            label: 'Faturamento bruto',
            icon: 'trend',
            value: '<span style="color:#111827">' + U.brl(t.faturamentoBruto) + '</span>',
            style: 'background:#bbf7d0;border-color:#86efac;color:#111827;'
          }) +
          kpi({
            label: 'Faturamento líquido',
            icon: 'wallet',
            value: '<span style="color:#111827">' + U.brl(t.faturamentoLiquido) + '</span>',
            style: 'background:#bbf7d0;border-color:#86efac;color:#111827;'
          }) +
          kpi({
            label: 'Custo total',
            icon: 'wallet',
            value: '<span style="color:#111827">' + U.brl(t.custoTotal) + '</span>',
            style: 'background:#facc15;border-color:#eab308;color:#111827;'
          }) +
          kpi({
            label: 'Custo por hectare',
            icon: 'chart',
            value: '<span style="color:#111827">' + U.brl(t.custoHa) + '</span>',
            style: 'background:#facc15;border-color:#eab308;color:#111827;'
          }) +
          kpi({
            label: 'Rentabilidade aproximada por ha',
            icon: 'leaf',
            value: '<span style="color:' + rentHaColor + ';font-weight:800">' + U.brl(t.rentHa) + '</span>',
            style: 'background:#ffffff;border-color:var(--border);'
          }) +
        '</div>' +

        '<div class="section-head"><div><div class="section-title">' + U.icon('layers') + ' Consolidado por cultivo</div><div class="section-sub">Cada linha respeita a área congelada do cultivo na safra e os custos lançados naquele cultivo.</div></div>' +
          '<a class="btn btn-outline btn-sm" href="#/relatorios">' + U.icon('download') + ' Exportar relatórios</a></div>' +

        '<div class="card"><div class="table-wrap"><table class="data">' +
          '<thead><tr><th>Cultivo / safra</th><th class="num">Área</th><th class="num">Insumos</th><th class="num">Outros</th><th class="num">Custo total</th><th class="num">Custo/ha</th><th class="num">Custo sc/ha</th><th class="num">Produtiv.</th><th class="num">Faturamento líq.</th><th class="num">Rentabilidade</th><th class="num">Rent./ha</th><th></th></tr></thead>' +
          '<tbody>' +
            d.rows.map(function (r) {
              const color = U.culturaColor(r.cultura);
              return '<tr>' +
                '<td><div style="display:flex;align-items:center;gap:7px"><span style="width:8px;height:8px;border-radius:50%;background:' + color + ';flex:0 0 auto"></span><div><strong>' + U.esc(r.talhao ? r.talhao.nome : 'Talhão') + '</strong><div class="text-muted" style="font-size:10.5px">' + U.esc(r.cultura) + ' · ' + U.esc(r.safra) + '</div></div></div></td>' +
                '<td class="num">' + U.fmt(r.area, 2) + ' ha</td>' +
                '<td class="num">' + U.brl(r.custoInsumos) + '</td>' +
                '<td class="num">' + U.brl(r.custoOutros) + '</td>' +
                '<td class="num"><strong>' + U.brl(r.custoTotal) + '</strong></td>' +
                '<td class="num">' + U.brl(r.custoHa) + '</td>' +
                '<td class="num">' + U.fmt(r.custoScHa, 2) + '</td>' +
                '<td class="num">' + U.fmt(r.produtividade, 1) + ' sc/ha</td>' +
                '<td class="num">' + U.brl(r.faturamentoLiquido) + '</td>' +
                '<td class="num"><span class="' + (r.rentabilidade >= 0 ? 'money-pos' : 'money-neg') + '">' + U.brl(r.rentabilidade) + '</span></td>' +
                '<td class="num">' + U.brl(r.rentHa) + '</td>' +
                '<td><button class="btn-icon" title="Abrir caderno de campo" data-action="abrirCultivoCampo" data-id="' + r.cultivo.id + '">' + U.icon('arrow') + '</button></td>' +
              '</tr>';
            }).join('') +
          '</tbody>' +
          '<tfoot><tr><td>Total ' + (filtroAtivo ? '(filtro)' : 'geral') + '</td>' +
            '<td class="num">' + U.fmt(t.area, 2) + ' ha</td>' +
            '<td class="num">' + U.brl(t.custoInsumos) + '</td>' +
            '<td class="num">' + U.brl(t.custoOutros) + '</td>' +
            '<td class="num">' + U.brl(t.custoTotal) + '</td>' +
            '<td class="num">' + U.brl(t.custoHa) + '</td>' +
            '<td class="num">' + U.fmt(t.custoScHa, 2) + '</td>' +
            '<td class="num">' + U.fmt(t.produtividade, 1) + ' sc/ha</td>' +
            '<td class="num">' + U.brl(t.faturamentoLiquido) + '</td>' +
            '<td class="num"><span class="' + (t.rentabilidade >= 0 ? 'money-pos' : 'money-neg') + '">' + U.brl(t.rentabilidade) + '</span></td>' +
            '<td class="num">' + U.brl(t.rentHa) + '</td><td></td></tr></tfoot>' +
        '</table></div>' +
        '<div class="card-foot"><div class="table-note">' + U.icon('cloud', 'icon-sm') + ' Faturamento considera apenas sacas efetivamente faturadas. A receita é apropriada por produção entre os cultivos filtrados. Custos gerais sem cultivo vinculado entram nos totais, mas não nas linhas.</div></div>' +
        '</div>';
    }

    return App.ui.pageHead(
      'Painel geral',
      'Dashboard da safra',
      'Visão consolidada de área, custos, produtividade e rentabilidade — por safra, cultura e cultivo.',
      '<button class="btn btn-primary" data-action="iniciarCultivo">' + U.icon('wheat') + ' Iniciar safra</button>' +
      '<button class="btn btn-outline" data-action="novaOperacao">' + U.icon('plus') + ' Nova operação</button>' +
      '<a class="btn btn-outline" href="#/colheita">' + U.icon('wheat') + ' Colheita</a>' +
      '<a class="btn btn-outline" href="#/financeiro">' + U.icon('wallet') + ' Financeiro</a>'
    ) +
    '<div class="hero">' +
      '<div><div class="eyebrow" style="color:#bef264">' + U.esc(saudacao()) + ', ' + U.esc(nomeUsuarioAtual(st)) + '</div>' +
        '<h2 data-shared-farm-title="true">' + U.esc(nomeFazendaAtual(config)) + '</h2>' +
        '<p>Sua operação em números. Tudo salvo neste dispositivo, funcionando mesmo sem internet.</p>' +

      '</div>' + heroSideCompact +
    '</div>' +
    content;
  };

  App.mount.dashboard = function () {
    // Gráficos "Custo total por cultura" e "Composição do custo" removidos
  };
})();
