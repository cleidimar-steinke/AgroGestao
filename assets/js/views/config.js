/* =========================================================
   AgroGestão — Configurações, nuvem Supabase, backup e instalação
   ========================================================= */
(function () {
  'use strict';
  const App = window.App;
  const U = App.util;
  const C = App.calc;

  function totalRegistros() {
    const st = App.state;
    return st.talhoes.length + st.cultivos.length + st.produtos.length + st.operacoes.length +
      st.notas.length + st.movimentos.length + st.colheitas.length + st.retiradas.length + st.financeiro.length;
  }

  function dataHora(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return U.fmtDate(iso);
    return d.toLocaleDateString('pt-BR') + ' às ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  }

  function badgeChave(ok) {
    return ok
      ? '<span class="badge badge-green"><span class="dot"></span>Chave configurada</span>'
      : '<span class="badge badge-amber"><span class="dot"></span>Não configurada</span>';
  }

  function badgeNuvem() {
    if (!App.cloud || !App.cloud.isConfigured()) {
      return '<span class="badge badge-slate"><span class="dot"></span>Não configurada</span>';
    }
    if (App.cloud.status === 'sincronizando') {
      return '<span class="badge badge-amber"><span class="dot"></span>Sincronizando…</span>';
    }
    if (App.cloud.status === 'erro') {
      return '<span class="badge badge-red"><span class="dot"></span>Erro na nuvem</span>';
    }
    if (navigator.onLine === false) {
      return '<span class="badge badge-amber"><span class="dot"></span>Offline (fila local)</span>';
    }
    return '<span class="badge badge-green"><span class="dot"></span>Conectado</span>';
  }

  App.views.config = function () {
    const st = App.state;
    const cfg = st.config;
    const keyOk = !!(cfg.geminiKey || '').trim();
    const cloudOk = !!(App.cloud && App.cloud.isConfigured());
    const seeded = !!(st.meta && st.meta.seeded);
    const total = totalRegistros();

    const datalistSafras = '<datalist id="cfgSafras">' +
      Array.from(new Set(C.safras().concat(App.const.SAFRAS_SUGERIDAS))).map((s) => '<option value="' + U.esc(s) + '">').join('') +
      '</datalist>';

    const resumo =
      '<div class="kpi-grid">' +
        '<div class="kpi"><div class="kpi-label">' + U.icon('box') + ' Registros salvos</div><div class="kpi-value">' + total + '</div><div class="kpi-foot">' + (cloudOk ? 'Local + Nuvem Supabase' : 'Neste dispositivo') + '</div></div>' +
        '<div class="kpi"><div class="kpi-label">' + U.icon('layers') + ' Estrutura</div><div class="kpi-value">' + st.talhoes.length + ' <small>talhões</small></div><div class="kpi-foot">' + st.cultivos.length + ' cultivo(s) · ' + st.produtos.length + ' produto(s)</div></div>' +
        '<div class="kpi highlight"><div class="kpi-label">' + U.icon('clipboard') + ' Movimentações</div><div class="kpi-value">' + (st.operacoes.length + st.notas.length + st.colheitas.length + st.retiradas.length) + '</div><div class="kpi-foot">Operações, notas, colheitas e vendas</div></div>' +
        '<div class="kpi ' + (seeded ? 'lime' : '') + '"><div class="kpi-label">' + U.icon('leaf') + ' Origem dos dados</div><div class="kpi-value" style="font-size:17px">' + (seeded ? 'Exemplo' : 'Reais') + '</div><div class="kpi-foot">' + (seeded ? 'Use “Limpar dados de exemplo”' : 'Base própria do produtor') + '</div></div>' +
      '</div>';

    return App.ui.pageHead(
      'Sistema',
      'Configurações',
      'Propriedade, sincronização gratuita na nuvem (Supabase), leitura de notas com IA e backups.',
      '<button class="btn btn-outline" data-action="importBackup">' + U.icon('upload') + ' Importar backup</button>' +
      '<button class="btn btn-primary" data-action="exportBackup">' + U.icon('download') + ' Exportar backup</button>'
    ) + datalistSafras + resumo + '<div class="mt-4"></div>' +

    '<div class="card" style="margin-bottom:14px"><div class="card-head"><div><div class="card-title">' + U.icon('cloud') + ' Sincronização em Nuvem (Supabase — Gratuito)</div><div class="card-sub">Mantém PC e celular sincronizados automaticamente, funcionando offline na lavoura.</div></div>' + badgeNuvem() + '</div>' +
      '<div class="card-body"><form id="cfgSupabaseForm">' +
        '<div class="grid-2">' +
          App.ui.field('Project URL do Supabase', '<input class="input" name="supabaseUrl" spellcheck="false" placeholder="https://seuprojeto.supabase.co" value="' + U.esc(cfg.supabaseUrl || '') + '">') +
          App.ui.field('Código / ID da Fazenda', '<input class="input" name="supabaseFazendaId" spellcheck="false" placeholder="Ex.: sua-fazenda" value="' + U.esc(cfg.supabaseFazendaId || 'fazenda-principal') + '">', 'Use exatamente o mesmo código no computador e no celular.') +
        '</div>' +
        '<div style="margin-top:10px">' +
          App.ui.field('Anon / Public Key', '<input class="input" type="password" name="supabaseKey" autocomplete="off" spellcheck="false" placeholder="Cole aqui a anon/public key do Supabase" value="' + U.esc(cfg.supabaseKey || '') + '">') +
        '</div>' +
        '<label class="checkbox-line" style="margin:-4px 0 8px"><input type="checkbox" id="cfgShowSupaKey"> Mostrar chave do Supabase</label>' +
        (cloudOk && App.cloud.lastSync ? '<div class="table-note" style="margin-bottom:8px">Última sincronização: <strong>' + U.esc(dataHora(App.cloud.lastSync)) + '</strong></div>' : '') +
        (cloudOk && App.cloud.lastError ? '<div class="notice notice-warn" style="margin-bottom:8px">' + U.icon('x') + '<div>' + U.esc(App.cloud.lastError) + '</div></div>' : '') +
        '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">' +
          '<button class="btn btn-primary" type="submit">' + U.icon('check') + ' Salvar e Sincronizar</button>' +
          '<button class="btn btn-outline" type="button" data-action="sincronizarAgora"' + (cloudOk ? '' : ' disabled') + '>' + U.icon('cloud') + ' Sincronizar agora</button>' +
          '<button class="btn btn-outline" type="button" data-action="forcarUploadNuvem"' + (cloudOk ? '' : ' disabled') + '>' + U.icon('upload') + ' Enviar este aparelho -&gt; Nuvem</button>' +
          '<button class="btn btn-outline" type="button" data-action="forcarDownloadNuvem"' + (cloudOk ? '' : ' disabled') + '>' + U.icon('download') + ' Baixar Nuvem -&gt; este aparelho</button>' +
          '<button class="btn btn-ghost" type="button" data-action="verSqlSupabase">' + U.icon('clipboard') + ' Ver SQL da tabela</button>' +
        '</div>' +
      '</form></div></div>' +

    '<div class="grid-2" style="align-items:start;gap:14px">' +

      '<div class="card"><div class="card-head"><div><div class="card-title">' + U.icon('home') + ' Propriedade</div><div class="card-sub">Dados que aparecem no topo do app e nos relatórios.</div></div></div>' +
        '<div class="card-body"><form id="cfgForm">' +
          App.ui.field('Nome da fazenda / propriedade', '<input class="input" name="fazenda" maxlength="80" placeholder="Ex.: Fazenda Boa Esperança" value="' + U.esc(cfg.fazenda || '') + '">') +
          '<div class="grid-2" style="margin-top:10px">' +
            App.ui.field('Responsável', '<input class="input" name="responsavel" maxlength="60" placeholder="Seu nome" value="' + U.esc(cfg.responsavel || '') + '">') +
            App.ui.field('Safra atual', '<input class="input" name="safraAtual" list="cfgSafras" placeholder="Ex.: 2025/26" value="' + U.esc(cfg.safraAtual || '') + '">') +
          '</div>' +
          '<div class="grid-2" style="margin-top:10px">' +
            App.ui.field('Cotação padrão (R$/sc)', '<input class="input input-money" name="cotacaoPadrao" inputmode="decimal" value="' + U.fmt(cfg.cotacaoPadrao, 2) + '">', 'Sugerida ao faturar sacas e usada no custo em sc/ha quando não há venda.') +
            App.ui.field('Funrural padrão (%)', '<input class="input input-money" name="funrural" inputmode="decimal" value="' + U.fmt(cfg.funrural, 2) + '">', 'Padrão 1,5%. Pode ser alterado para 0% em cada faturamento (semente/isento).') +
          '</div>' +
          '<div class="mt-3" style="display:flex;justify-content:flex-end"><button class="btn btn-primary" type="submit">' + U.icon('check') + ' Salvar propriedade</button></div>' +
        '</form></div></div>' +

      '<div class="card"><div class="card-head"><div><div class="card-title">' + U.icon('sparkles') + ' Inteligência Artificial</div><div class="card-sub">Leitura de foto/PDF de notas com o Google Gemini.</div></div>' + badgeChave(keyOk) + '</div>' +
        '<div class="card-body"><form id="cfgIAForm">' +
          App.ui.field('Chave da API do Gemini',
            '<input class="input" type="password" name="geminiKey" autocomplete="off" spellcheck="false" placeholder="Cole aqui a chave do Google AI Studio" value="' + U.esc(cfg.geminiKey || '') + '">',
            'A chave fica salva só neste aparelho e é usada apenas para enviar a foto/PDF ao Google.') +
          '<label class="checkbox-line" style="margin:-4px 0 8px"><input type="checkbox" id="cfgShowKey"> Mostrar chave digitada</label>' +
          App.ui.field('Modelo', '<select class="select" name="geminiModel">' + U.options(
            ['gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-3-flash-preview', 'gemini-2.5-flash'],
            cfg.geminiModel || 'gemini-3.5-flash-lite'
          ) + '</select>', 'Escolha gemini-3.5-flash-lite ou gemini-3.5-flash (modelos atuais gratuitos).') +
          '<div class="notice notice-slate" style="margin-top:10px">' + U.icon('cloud') +
            '<div>Sem internet ou sem chave, use o <strong>XML da NF-e</strong> ou o <strong>lançamento manual</strong>: os dois funcionam 100% offline.</div></div>' +
          '<div class="mt-3" style="display:flex;gap:8px;flex-wrap:wrap">' +
            '<button class="btn btn-primary" type="submit">' + U.icon('check') + ' Salvar IA</button>' +
            '<button class="btn btn-outline" type="button" data-action="testarGemini">' + U.icon('sparkles') + ' Testar chave</button>' +
          '</div>' +
        '</form></div></div>' +

      '<div class="card"><div class="card-head"><div><div class="card-title">' + U.icon('download') + ' Backup e dados</div><div class="card-sub">Leve sua base para outro celular ou computador.</div></div></div>' +
        '<div class="card-body">' +
          '<div class="setting-group" style="margin-bottom:12px">' +
            '<div class="config-row"><div class="config-row-main"><strong>Armazenamento</strong><span>LocalStorage + IndexedDB' + (cloudOk ? ' + Nuvem Supabase' : '') + '</span></div><span class="badge badge-green"><span class="dot"></span>Ativo</span></div>' +
            '<div class="config-row"><div class="config-row-main"><strong>Última atualização</strong><span>' + U.esc(dataHora(st.meta && st.meta.atualizadoEm)) + '</span></div></div>' +
            '<div class="config-row"><div class="config-row-main"><strong>Espaço utilizado</strong><span id="cfgStorage">Calculando…</span></div><span class="badge badge-slate">' + total + ' registros</span></div>' +
            '<div class="config-row"><div class="config-row-main"><strong>Service Worker / offline</strong><span id="cfgSW">Verificando…</span></div></div>' +
          '</div>' +
          '<div class="notice notice-info" style="margin-bottom:12px">' + U.icon('download') +
            '<div>Exporte um arquivo <strong>.json</strong> com tudo como cópia de segurança extra.</div></div>' +
          '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
            '<button class="btn btn-primary" data-action="exportBackup">' + U.icon('download') + ' Exportar Backup (JSON)</button>' +
            '<button class="btn btn-outline" data-action="importBackup">' + U.icon('upload') + ' Importar Backup</button>' +
            '<a class="btn btn-outline" href="#/relatorios">' + U.icon('chart') + ' Relatórios CSV/Excel</a>' +
          '</div>' +
        '</div></div>' +

      '<div class="card"><div class="card-head"><div><div class="card-title">' + U.icon('sun') + ' Instalar como aplicativo</div><div class="card-sub">Funciona em tela cheia, com ícone na tela inicial.</div></div></div>' +
        '<div class="card-body">' +
          '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">' +
            '<button class="btn btn-primary" data-action="installPwa">' + U.icon('download') + ' Instalar agora</button>' +
            '<span class="badge badge-lime">PWA · sem APK</span>' +
          '</div>' +
          '<div class="setting-group">' +
            '<h3>Android / Chrome</h3><p>Abra o menu do navegador e toque em “Instalar aplicativo” ou “Adicionar à tela inicial”.</p>' +
          '</div>' +
          '<div class="setting-group">' +
            '<h3>iPhone / Safari</h3><p>Toque no botão de compartilhar e escolha “Adicionar à Tela de Início”. O app abre em tela cheia.</p>' +
          '</div>' +
          '<div class="setting-group" style="margin-bottom:0">' +
            '<h3>Computador</h3><p>No Chrome/Edge, clique no ícone de instalação na barra de endereço ou use o botão acima.</p>' +
          '</div>' +
        '</div></div>' +

    '</div>' +

    '<div class="section-head"><div><div class="section-title">' + U.icon('settings') + ' Zona de risco</div><div class="section-sub">Ações irreversíveis. Exporte um backup antes.</div></div></div>' +
    '<div class="card"><div class="card-body">' +
      '<div class="config-row"><div class="config-row-main"><strong>Limpar dados de exemplo</strong><span>Remove os dados ilustrativos e deixa a base vazia, mantendo as configurações.</span></div>' +
        '<button class="btn btn-outline btn-sm" data-action="limparSeed"' + (seeded ? '' : ' disabled') + '>' + U.icon('trash', 'icon-sm') + ' Limpar exemplos</button></div>' +
      '<div class="config-row"><div class="config-row-main"><strong>Recarregar dados de exemplo</strong><span>Substitui a base atual pelo conjunto demonstrativo completo (5 talhões, 12 cultivos e histórico).</span></div>' +
        '<button class="btn btn-outline btn-sm" data-action="restaurarSeed">' + U.icon('sparkles', 'icon-sm') + ' Recarregar</button></div>' +
      '<div class="config-row"><div class="config-row-main"><strong>Apagar todos os dados</strong><span>Zera talhões, cultivos, notas, estoque, colheitas, vendas e financeiro deste dispositivo.</span></div>' +
        '<button class="btn btn-danger btn-sm" data-action="resetTudo">' + U.icon('trash', 'icon-sm') + ' Apagar tudo</button></div>' +
    '</div></div>' +
    '<div class="table-note" style="margin-top:12px">AgroGestão · versão 1.1 · offline-first com sincronização opcional em nuvem.</div>';
  };

  App.mount.config = function () {
    const supaForm = document.getElementById('cfgSupabaseForm');
    if (supaForm) {
      supaForm.addEventListener('submit', function (e) {
        e.preventDefault();
        const cfg = App.state.config;
        cfg.supabaseUrl = supaForm.supabaseUrl.value.trim().replace(/\/+$/, '');
        cfg.supabaseKey = supaForm.supabaseKey.value.trim();
        cfg.supabaseFazendaId = supaForm.supabaseFazendaId.value.trim() || 'fazenda-principal';
        if (App.cloud) App.cloud.resetClient();
        App.persist({ skipCloud: true });
        if (App.cloud && App.cloud.isConfigured()) {
          App.cloud.sync({ silent: false }).then(function () { App.refresh(); });
        } else {
          App.refresh();
          App.ui.toast('Configurações do Supabase removidas/salvas.');
        }
      });
      const showSupa = document.getElementById('cfgShowSupaKey');
      if (showSupa) {
        showSupa.addEventListener('change', function () {
          supaForm.supabaseKey.type = this.checked ? 'text' : 'password';
        });
      }
    }

    const form = document.getElementById('cfgForm');
    if (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        const cfg = App.state.config;
        cfg.fazenda = form.fazenda.value.trim() || 'Minha Propriedade';
        cfg.responsavel = form.responsavel.value.trim();
        cfg.safraAtual = form.safraAtual.value.trim();
        cfg.cotacaoPadrao = U.num(form.cotacaoPadrao.value);
        cfg.funrural = U.num(form.funrural.value);
        App.persist();
        App.refreshTopbar();
        App.refresh();
        App.ui.toast('Dados da propriedade salvos.');
      });
    }

    const iaForm = document.getElementById('cfgIAForm');
    if (iaForm) {
      iaForm.addEventListener('submit', function (e) {
        e.preventDefault();
        const cfg = App.state.config;
        cfg.geminiKey = iaForm.geminiKey.value.trim();
        cfg.geminiModel = iaForm.geminiModel.value;
        App.persist();
        App.refresh();
        App.ui.toast(cfg.geminiKey ? 'Chave da IA salva. Agora você pode ler fotos e PDFs de notas.' : 'Chave da IA removida.');
      });
      const showKey = document.getElementById('cfgShowKey');
      if (showKey) {
        showKey.addEventListener('change', function () {
          iaForm.geminiKey.type = this.checked ? 'text' : 'password';
        });
      }
    }

    const storageEl = document.getElementById('cfgStorage');
    if (storageEl) {
      if (navigator.storage && navigator.storage.estimate) {
        navigator.storage.estimate().then(function (est) {
          const mb = (est.usage || 0) / 1024 / 1024;
          storageEl.textContent = mb < 0.1 ? 'menos de 0,1 MB usados' : U.fmt(mb, 2) + ' MB usados';
        }).catch(function () { storageEl.textContent = 'Armazenamento local ativo'; });
      } else {
        storageEl.textContent = 'Armazenamento local ativo';
      }
    }

    const swEl = document.getElementById('cfgSW');
    if (swEl) {
      if (!('serviceWorker' in navigator)) {
        swEl.textContent = 'Não suportado neste navegador';
      } else if (location.protocol !== 'http:' && location.protocol !== 'https:') {
        swEl.textContent = 'Indisponível abrindo como arquivo — hospede em https/localhost';
      } else if (navigator.serviceWorker.controller) {
        swEl.textContent = 'Ativo — app disponível offline';
      } else {
        swEl.textContent = 'Registrando… recarregue a página após a primeira visita';
      }
    }
  };

  App.actions.sincronizarAgora = function () {
    if (!App.cloud) return;
    App.cloud.sync({ silent: false }).then(function () { App.refresh(); });
  };

  App.actions.forcarUploadNuvem = async function () {
    if (!App.cloud || !App.cloud.isConfigured()) return;
    const ok = await App.ui.confirm({
      title: 'Enviar dados deste aparelho para a nuvem',
      message: 'Isso vai <strong>sobrescrever o que está no Supabase</strong> pelos dados atuais deste aparelho (' + totalRegistros() + ' registros). Continuar?',
      confirmText: 'Enviar para nuvem',
      danger: true
    });
    if (!ok) return;
    await App.cloud.push();
    App.refresh();
    App.ui.toast('Dados enviados para a nuvem com sucesso.');
  };

  App.actions.forcarDownloadNuvem = async function () {
    if (!App.cloud || !App.cloud.isConfigured()) return;
    const ok = await App.ui.confirm({
      title: 'Baixar dados da nuvem para este aparelho',
      message: 'Isso vai <strong>substituir os dados atuais deste aparelho</strong> pelos dados salvos no Supabase. Continuar?',
      confirmText: 'Baixar da nuvem',
      danger: true
    });
    if (!ok) return;
    const okPull = await App.cloud.pull();
    if (okPull) {
      App.refresh();
      App.ui.toast('Dados baixados da nuvem com sucesso.');
    }
  };

  App.actions.verSqlSupabase = function () {
    const sql = (App.cloud && App.cloud.sql) || '';
    App.ui.modal({
      title: 'SQL da tabela no Supabase',
      subtitle: 'Você já executou este comando — guarde caso crie outro projeto no futuro',
      body: '<pre style="background:#0f172a;color:#e2e8f0;padding:12px;border-radius:8px;font-size:12px;overflow-x:auto;user-select:all">' + U.esc(sql) + '</pre>',
      footer: '<button class="btn btn-outline" data-close>Fechar</button>' +
        '<button class="btn btn-primary" data-action="copiarSqlSupabase">' + U.icon('copy') + ' Copiar SQL</button>'
    });
  };

  App.actions.copiarSqlSupabase = function () {
    const sql = (App.cloud && App.cloud.sql) || '';
    U.copy(sql).then(function () { App.ui.toast('SQL copiado!'); });
  };

  App.actions.exportBackup = function () {
    App.exportBackup();
  };
  App.actions.importBackup = function () {
    const input = document.getElementById('backupInput');
    if (!input) return;
    input.value = '';
    input.click();
  };

  App.actions.testarGemini = function () {
    const cfg = App.state.config;
    const key = (cfg.geminiKey || '').trim();
    if (!key) {
      App.ui.toast('Cole e salve a chave do Gemini antes de testar.', 'error');
      return;
    }
    const model = (cfg.geminiModel || 'gemini-3.5-flash-lite').trim();
    const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent?key=' + encodeURIComponent(key);
    App.ui.loading(true, 'Testando a chave do Gemini…');
    fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: 'Responda apenas com a palavra OK.' }] }],
        generationConfig: { temperature: 0, maxOutputTokens: 8 }
      })
    }).then(function (resp) {
      return resp.json().catch(function () { return {}; }).then(function (data) {
        if (!resp.ok) {
          const msg = (data && data.error && data.error.message) || ('erro HTTP ' + resp.status);
          if (resp.status === 400 || resp.status === 403) throw new Error('Chave inválida ou sem permissão. Confira a chave e o modelo.');
          if (resp.status === 429) throw new Error('Limite gratuito atingido. Tente novamente em alguns minutos.');
          throw new Error('Gemini: ' + msg);
        }
        return data;
      });
    }).then(function () {
      App.ui.loading(false);
      App.ui.toast('Chave válida! A leitura de notas por IA está pronta.', 'success');
    }).catch(function (err) {
      App.ui.loading(false);
      App.ui.toast(err.message || 'Não foi possível validar a chave.', 'error');
    });
  };

  App.actions.limparSeed = async function () {
    if (!App.state.meta || !App.state.meta.seeded) {
      App.ui.toast('A base atual não é de exemplo.', 'info');
      return;
    }
    const ok = await App.ui.confirm({
      title: 'Limpar dados de exemplo',
      message: 'Remover <strong>todos os dados ilustrativos</strong> e começar uma base vazia? Os dados da propriedade (nome, safra, cotação, nuvem, IA) são mantidos.',
      confirmText: 'Limpar exemplos',
      danger: true
    });
    if (!ok) return;
    const config = Object.assign({}, App.state.config);
    App.state = App.emptyState(config);
    App.state.meta.seeded = false;
    App.resetUiState();
    App.persist();
    App.refresh();
    App.ui.toast('Dados de exemplo removidos. Cadastre seus talhões para começar.');
  };

  App.actions.restaurarSeed = async function () {
    const ok = await App.ui.confirm({
      title: 'Recarregar dados de exemplo',
      message: 'Isso vai <strong>substituir todos os dados atuais</strong> pelo conjunto demonstrativo. Deseja continuar?',
      confirmText: 'Recarregar exemplo',
      danger: true
    });
    if (!ok) return;
    const config = Object.assign({}, App.state.config);
    App.state = App.buildSeed();
    App.state.config = Object.assign({}, App.state.config, {
      supabaseUrl: config.supabaseUrl || '',
      supabaseKey: config.supabaseKey || '',
      supabaseFazendaId: config.supabaseFazendaId || 'fazenda-principal',
      geminiKey: config.geminiKey || ''
    });
    App.resetUiState();
    App.persist();
    App.refresh();
    App.ui.toast('Dados de exemplo recarregados.');
  };

  App.actions.resetTudo = async function () {
    const ok = await App.ui.confirm({
      title: 'Apagar todos os dados',
      message: 'Apagar <strong>tudo</strong> deste dispositivo: talhões, cultivos, produtos, notas, estoque, colheitas, vendas e financeiro. Esta ação não pode ser desfeita.',
      confirmText: 'Apagar tudo',
      danger: true
    });
    if (!ok) return;
    const config = Object.assign({}, App.state.config);
    App.state = App.emptyState(config);
    App.resetUiState();
    App.persist();
    App.refresh();
    App.ui.toast('Todos os dados foram apagados.');
  };
})();
