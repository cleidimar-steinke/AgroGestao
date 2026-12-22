/* =========================================================
   AgroGestão — Bootstrap, rotas, ações globais e PWA
   ========================================================= */
(function () {
  'use strict';
  const App = window.App;
  const U = App.util;

  const ROUTES = {
    dashboard: { label: 'Dashboard', desc: 'Custos, produtividade e rentabilidade', icon: 'home' },
    lavouras: { label: 'Talhões e Safras', desc: 'Estrutura física e cultivos', icon: 'layers' },
    campo: { label: 'Caderno de Campo', desc: 'Operações e colagem do WhatsApp', icon: 'clipboard' },
    compras: { label: 'Compras / NF-e', desc: 'XML, foto/PDF com IA e manual', icon: 'receipt' },
    estoque: { label: 'Estoque', desc: 'Saldos, embalagens e saídas', icon: 'box' },
    colheita: { label: 'Colheita e Vendas', desc: 'Sacas, armazém e faturamento', icon: 'wheat' },
    financeiro: { label: 'Financeiro', desc: 'Fontes, acertos e status', icon: 'wallet' },
    relatorios: { label: 'Relatórios', desc: 'CSV, Excel e gráficos', icon: 'chart' },
    acessos: { label: 'Acessos', desc: 'Gestão de logins e PINs familiares', icon: 'users', adminOnly: true },
    config: { label: 'Configurações', desc: 'Propriedade, IA, nuvem e backup', icon: 'settings', adminOnly: true }
  };

  App.ROUTES = ROUTES;
  App.route = 'dashboard';

  function isAdmin() {
    return Boolean(window.AgroAuth && typeof window.AgroAuth.isAdmin === 'function' && window.AgroAuth.isAdmin());
  }

  App.resetUiState = function () {
    App.filters.safra = '';
    App.filters.cultura = '';
    App.filters.cultivo = '';
    App.uiState.lavourasSafra = '';
    App.uiState.tabColheita = 'colheitas';
    App.uiState.estoqueFiltro = 'estoque';
    App.uiState.finFiltro = { safra: '', fonte: '', status: '' };
  };
  App.resetUiState();

  function currentRoute() {
    const m = String(location.hash || '').match(/^#\/([A-Za-z0-9_-]+)/);
    const route = m ? m[1].toLowerCase() : '';
    if (route === 'acessos') return 'acessos';
    return typeof App.views[route] === 'function' ? route : 'dashboard';
  }

  App.refreshTopbar = function () {
    const el = document.getElementById('farmName');
    if (el) el.textContent = (App.state && App.state.config && App.state.config.fazenda) || 'Minha Propriedade';
  };

  /* ---------------- Render / router ---------------- */
  let renderToken = 0;

  App.refresh = function () {
    const main = document.getElementById('app');
    if (!main || !App.state) return;

    if (window.AgroAuth && typeof window.AgroAuth.applyUIState === 'function') {
      window.AgroAuth.applyUIState();
    }

    let route = currentRoute();

    // Bloqueio de rotas exclusivas para Administrador
    if ((route === 'acessos' || route === 'config') && !isAdmin()) {
      try { history.replaceState(null, '', '#/dashboard'); }
      catch (e) { location.hash = '#/dashboard'; }
      route = 'dashboard';
      if (App.ui && App.ui.toast) {
        App.ui.toast('Acesso restrito ao administrador.', 'error');
      }
    }

    const routeChanged = route !== App.route;
    App.route = route;
    const token = ++renderToken;

    document.querySelectorAll('[data-nav]').forEach(function (el) {
      el.classList.toggle('active', el.dataset.nav === route);
    });
    App.refreshTopbar();

    try {
      if (route === 'acessos') {
        if (!window.AgroViews || typeof window.AgroViews.acessos !== 'function') {
          throw new Error('A tela "acessos" não foi carregada. Verifique se assets/js/views/acessos.js está no lugar certo.');
        }
        window.AgroViews.acessos(main);
      } else {
        if (typeof App.views[route] !== 'function') {
          throw new Error('A tela "' + route + '" não foi carregada. Verifique se todos os arquivos da pasta assets/js/views estão no lugar certo.');
        }
        main.innerHTML = App.views[route]();
        if (typeof App.mount[route] === 'function') App.mount[route]();
      }

      main.classList.remove('page-enter');
      void main.offsetWidth;
      main.classList.add('page-enter');
      if (routeChanged) {
        try { window.scrollTo({ top: 0, left: 0, behavior: 'auto' }); } catch (e) { window.scrollTo(0, 0); }
      }
      document.title = (ROUTES[route] ? ROUTES[route].label : 'AgroGestão') + ' · AgroGestão';
      setTimeout(function () {
        if (token !== renderToken) return;
        if (App.charts && App.charts.redraw) App.charts.redraw();
      }, 90);
      App.closeSidebar();
    } catch (err) {
      console.error('Falha ao renderizar a tela', route, err);
      main.innerHTML =
        '<div class="card"><div class="empty-state">' +
          '<div class="empty-icon">' + U.icon('x') + '</div>' +
          '<h3>Não foi possível abrir esta tela</h3>' +
          '<p>' + U.esc(err && err.message ? err.message : 'Erro inesperado.') + '</p>' +
          '<div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap">' +
            '<button class="btn btn-primary" data-action="recarregarApp">Recarregar aplicativo</button>' +
            '<a class="btn btn-outline" href="#/dashboard">Voltar ao início</a>' +
          '</div>' +
        '</div></div>';
    }
  };

  App.navigate = function (route) {
    if (!ROUTES[route]) route = 'dashboard';
    if ((route === 'acessos' || route === 'config') && !isAdmin()) {
      route = 'dashboard';
      if (App.ui && App.ui.toast) {
        App.ui.toast('Acesso restrito ao administrador.', 'error');
      }
    }
    const target = '#/' + route;
    if (location.hash === target) App.refresh();
    else location.hash = target;
  };

  /* ---------------- Sidebar / menu ---------------- */
  App.openSidebar = function () {
    const sidebar = document.getElementById('sidebar');
    const scrim = document.getElementById('sidebarScrim');
    if (sidebar) sidebar.classList.add('open');
    if (scrim) scrim.classList.add('show');
  };
  App.closeSidebar = function () {
    const sidebar = document.getElementById('sidebar');
    const scrim = document.getElementById('sidebarScrim');
    if (sidebar) sidebar.classList.remove('open');
    if (scrim) scrim.classList.remove('show');
  };

  App.actions.toggleSidebar = function () {
    const sidebar = document.getElementById('sidebar');
    if (!sidebar) return;
    if (sidebar.classList.contains('open')) App.closeSidebar();
    else App.openSidebar();
  };
  App.actions.closeSidebar = function () { App.closeSidebar(); };

  App.actions.navegar = function (el) {
    const route = el.dataset.route;
    App.ui.closeModal();
    App.navigate(route);
  };

  App.actions.abrirMais = function () {
    const adm = isAdmin();
    const items = Object.keys(ROUTES)
      .filter(function (route) { return !ROUTES[route].adminOnly || adm; })
      .map(function (route) {
        const r = ROUTES[route];
        return '<button type="button" class="more-item" data-action="navegar" data-route="' + route + '">' +
          '<span class="more-item-icon">' + U.icon(r.icon) + '</span>' +
          '<span class="more-item-text"><strong>' + U.esc(r.label) + '</strong><span>' + U.esc(r.desc) + '</span></span>' +
          U.icon('arrow', 'icon-sm') +
        '</button>';
      }).join('');
    App.ui.modal({
      title: 'Menu completo',
      subtitle: 'Todas as áreas do AgroGestão',
      body: '<div class="more-grid">' + items + '</div>' +
        '<div style="margin-top:14px;padding-top:14px;border-top:1px solid var(--border)">' +
          '<div class="card-title" style="font-size:12px;margin-bottom:8px">' + U.icon('download') + ' Backup e relatórios</div>' +
          '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
            (adm ? '<button class="btn btn-outline btn-sm" data-action="importBackup">' + U.icon('upload', 'icon-sm') + ' Importar backup</button>' : '') +
            (adm ? '<button class="btn btn-outline btn-sm" data-action="exportBackup">' + U.icon('download', 'icon-sm') + ' Exportar backup</button>' : '') +
            '<a class="btn btn-primary btn-sm" href="#/relatorios" data-action="fecharModal">' + U.icon('chart', 'icon-sm') + ' Relatórios CSV/Excel</a>' +
          '</div>' +
        '</div>',
      footer: '<button class="btn btn-outline" data-close>Fechar</button>'
    });
  };

  /* ---------------- Filtros e navegação contextual ---------------- */
  App.actions.setFilter = function (el) {
    const key = el.dataset.filter;
    if (!key || !(key in App.filters)) return;
    App.filters[key] = el.value;

    if (key === 'safra') {
      if (App.filters.safra && App.filters.cultura) {
        const hasCulturaInSafra = (App.state.cultivos || []).some(function (c) {
          return c.safra === App.filters.safra && c.cultura === App.filters.cultura;
        });
        if (!hasCulturaInSafra) App.filters.cultura = '';
      }
      if (App.filters.cultivo) {
        const c = App.calc.cultivo(App.filters.cultivo);
        const stillValid = c &&
          (!App.filters.safra || c.safra === App.filters.safra) &&
          (!App.filters.cultura || c.cultura === App.filters.cultura);
        if (!stillValid) App.filters.cultivo = '';
      }
    }

    if (key === 'cultura') {
      if (App.filters.cultivo) {
        const c = App.calc.cultivo(App.filters.cultivo);
        const stillValid = c &&
          (!App.filters.safra || c.safra === App.filters.safra) &&
          (!App.filters.cultura || c.cultura === App.filters.cultura);
        if (!stillValid) App.filters.cultivo = '';
      }
    }

    if (key === 'cultivo' && App.filters.cultivo) {
      const c = App.calc.cultivo(App.filters.cultivo);
      if (c) {
        if (App.filters.safra && c.safra !== App.filters.safra) {
          App.filters.safra = c.safra;
        }
        if (App.filters.cultura && c.cultura !== App.filters.cultura) {
          App.filters.cultura = c.cultura;
        }
      }
    }

    App.refresh();
  };

  App.actions.limparFiltros = function (el) {
    App.filters.safra = '';
    App.filters.cultura = '';
    App.filters.cultivo = '';
    if (el !== false) App.refresh();
  };

  App.actions.abrirCultivoCampo = function (el) {
    const c = App.calc.cultivo(el.dataset.id);
    if (!c) return;
    App.filters.safra = c.safra || '';
    App.filters.cultura = c.cultura || '';
    App.filters.cultivo = c.id;
    if (currentRoute() === 'campo') App.refresh();
    else location.hash = '#/campo';
  };

  App.actions.recarregarApp = function () { location.reload(); };

  /* ---------------- PWA / instalação ---------------- */
  let deferredPrompt = null;

  App.actions.installPwa = function () {
    if (deferredPrompt) {
      const promptEvent = deferredPrompt;
      deferredPrompt = null;
      promptEvent.prompt();
      Promise.resolve(promptEvent.userChoice).then(function (choice) {
        if (choice && choice.outcome === 'accepted') App.ui.toast('Instalando o AgroGestão…');
        const btn = document.getElementById('installBtn');
        if (btn) btn.classList.add('hidden');
      }).catch(function () { /* silencioso */ });
      return;
    }
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    App.ui.modal({
      title: 'Instalar o AgroGestão',
      subtitle: isIOS ? 'iPhone / iPad · Safari' : 'Android, Chrome ou Edge',
      body:
        (isIOS
          ? '<ol style="margin:0 0 14px 18px;padding:0;font-size:13px;line-height:2;color:#475569">' +
              '<li>Abra este endereço no <strong>Safari</strong>.</li>' +
              '<li>Toque no botão <strong>Compartilhar</strong> (quadrado com seta).</li>' +
              '<li>Escolha <strong>Adicionar à Tela de Início</strong>.</li>' +
              '<li>Confirme em <strong>Adicionar</strong>.</li>' +
            '</ol>'
          : '<ol style="margin:0 0 14px 18px;padding:0;font-size:13px;line-height:2;color:#475569">' +
              '<li>Use <strong>Chrome</strong> ou <strong>Edge</strong> no computador/Android.</li>' +
              '<li>Toque no menu do navegador (três pontos).</li>' +
              '<li>Escolha <strong>Instalar aplicativo</strong> ou <strong>Adicionar à tela inicial</strong>.</li>' +
            '</ol>') +
        '<div class="notice notice-info">' + U.icon('cloud') +
          '<div>O botão automático de instalação aparece quando o app é aberto por <strong>https</strong> ou localhost. Aberto como arquivo local, use as instruções acima para criar o atalho.</div></div>',
      footer: '<button class="btn btn-primary" data-close>Entendi</button>'
    });
  };

  if ('serviceWorker' in navigator && (location.protocol === 'http:' || location.protocol === 'https:')) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function (err) {
        console.warn('Service worker não registrado:', err);
      });
    });
  }

  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferredPrompt = e;
    const btn = document.getElementById('installBtn');
    if (btn) btn.classList.remove('hidden');
  });
  window.addEventListener('appinstalled', function () {
    deferredPrompt = null;
    const btn = document.getElementById('installBtn');
    if (btn) btn.classList.add('hidden');
    App.ui.toast('AgroGestão instalado com sucesso.', 'success');
  });

  /* ---------------- Estado de rede ---------------- */
  function updateNetwork() {
    if (App.cloud && App.cloud.updateNetBadge) {
      App.cloud.updateNetBadge();
      return;
    }
    const el = document.getElementById('netStatus');
    if (!el) return;
    const online = navigator.onLine !== false;
    el.classList.toggle('offline', !online);
    el.innerHTML = '<span class="dot"></span> ' + (online ? 'Offline-first · dados locais' : 'Sem internet · dados locais');
  }
  window.addEventListener('online', updateNetwork);
  window.addEventListener('offline', updateNetwork);

  /* ---------------- Delegação global de eventos ---------------- */
  document.addEventListener('click', function (e) {
    const actionEl = e.target.closest('[data-action]');
    if (actionEl) {
      const href = actionEl.tagName === 'A' ? actionEl.getAttribute('href') : null;
      if (href === '#' || href === '') e.preventDefault();
      if (actionEl.disabled) return;
      const name = actionEl.dataset.action;
      const fn = App.actions[name];
      if (typeof fn === 'function') {
        try {
          const result = fn(actionEl, e);
          if (result && typeof result.catch === 'function') {
            result.catch(function (err) {
              console.error('Erro na ação ' + name, err);
              App.ui.toast(err && err.message ? err.message : 'Não foi possível concluir a ação.', 'error');
            });
          }
        } catch (err) {
          console.error('Erro na ação ' + name, err);
          App.ui.toast(err && err.message ? err.message : 'Não foi possível concluir a ação.', 'error');
        }
      } else {
        console.warn('Ação não registrada:', name);
      }
    }
    if (e.target.closest('a[href^="#/"]')) {
      setTimeout(App.closeSidebar, 60);
    }
  });

  document.addEventListener('change', function (e) {
    const el = e.target.closest('[data-change]');
    if (!el) return;
    const name = el.dataset.change;
    const fn = App.actions[name];
    if (typeof fn === 'function') {
      try {
        const result = fn(el, e);
        if (result && typeof result.catch === 'function') {
          result.catch(function (err) {
            console.error('Erro no evento ' + name, err);
            App.ui.toast('Não foi possível atualizar a seleção.', 'error');
          });
        }
      } catch (err) {
        console.error('Erro no evento ' + name, err);
        App.ui.toast('Não foi possível atualizar a seleção.', 'error');
      }
    } else {
      console.warn('Evento não registrado:', name);
    }
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') App.closeSidebar();
  });

  /* ---------------- Inputs de arquivo ---------------- */
  function bindFileInputs() {
    const xml = document.getElementById('xmlInput');
    if (xml) {
      xml.addEventListener('change', function () {
        const file = this.files && this.files[0];
        this.value = '';
        if (file) App.processXMLFile(file);
      });
    }
    const ia = document.getElementById('iaInput');
    if (ia) {
      ia.addEventListener('change', function () {
        const files = Array.prototype.slice.call(this.files || []);
        this.value = '';
        if (files.length) App.processIAFiles(files);
      });
    }
  }

  /* ---------------- Boot ---------------- */
  function boot() {
    bindFileInputs();
    updateNetwork();

    App.loadState().then(function (saved) {
      let firstRun = false;
      if (saved) {
        App.state = App.normalizeState(saved);
      } else {
        App.seedState();
        App.state = App.normalizeState(App.state);
        firstRun = true;
      }
      App.refreshTopbar();

      if (!/^#\/[A-Za-z0-9_-]+/.test(location.hash || '')) {
        try { history.replaceState(null, '', '#/dashboard'); }
        catch (e) { location.hash = '#/dashboard'; }
      }
      App.refresh();
      updateNetwork();

      if (App.cloud && App.cloud.isConfigured()) {
        App.cloud.sync({ silent: true });
      } else if (firstRun) {
        setTimeout(function () {
          App.ui.toast('Dados de exemplo carregados. Em Configurações você pode limpá-los e começar do zero.', 'info');
        }, 900);
      }
    }).catch(function (err) {
      console.error('Falha ao carregar os dados', err);
      App.state = App.emptyState();
      App.refresh();
      App.ui.toast('Não foi possível carregar os dados salvos. O app iniciou vazio.', 'error');
    });
  }

  window.addEventListener('hashchange', function () {
    App.refresh();
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
