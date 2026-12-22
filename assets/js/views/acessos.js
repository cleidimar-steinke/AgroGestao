(function () {
  function generatePin4() {
    return String(Math.floor(1000 + Math.random() * 9000));
  }

  function renderAcessos(container) {
    if (!window.AgroAuth || !window.AgroAuth.isAdmin()) {
      container.innerHTML = `
        <div class="acessos-kpi-card">
          <div class="acessos-kpi-label">Acesso restrito</div>
          <p>Apenas o administrador pode gerenciar os acessos da propriedade.</p>
        </div>`;
      return;
    }

    const users = window.AgroAuth.loadUsers();
    const produtores = users.filter((u) => u.role !== 'admin');
    const ativos = produtores.filter((u) => u.active).length;
    const pausados = produtores.length - ativos;

    const rows = users.map((u) => {
      const isAdm = u.role === 'admin';
      return `
        <tr>
          <td><strong>${u.label}</strong></td>
          <td><code>${u.login}</code></td>
          <td>${isAdm ? 'Administrador' : 'Produtor (talhões próprios)'}</td>
          <td>
            <span class="badge-status ${u.active ? 'badge-ativo' : 'badge-pausado'}">
              ${u.active ? 'Ativo' : 'Pausado'}
            </span>
          </td>
          <td style="white-space:nowrap; display:flex; gap:0.4rem;">
            <button class="btn btn-outline btn-sm" data-acesso-pin="${u.id}" data-acesso-login="${u.login}">Alterar PIN</button>
            ${!isAdm ? `<button class="btn btn-outline btn-sm" data-acesso-toggle="${u.id}">${u.active ? 'Pausar' : 'Ativar'}</button>` : ''}
            ${!isAdm ? `<button class="btn btn-outline btn-sm" data-acesso-del="${u.id}">Remover</button>` : ''}
          </td>
        </tr>`;
    }).join('');

    container.innerHTML = `
      <section class="page-head" style="margin-bottom:1rem;">
        <div>
          <h2 style="margin:0;font-size:1.35rem;font-weight:700;color:#0b3d2e;">Acessos</h2>
          <p style="margin:0.2rem 0 0;color:#6b7280;font-size:0.9rem;">
            Cada produtor vê e lança apenas os próprios talhões, estoque, notas fiscais, caixa e colheita.
          </p>
        </div>
      </section>

      <div class="acessos-kpis">
        <div class="acessos-kpi-card action-card">
          <div class="acessos-kpi-label">Novo acesso familiar</div>
          <div style="font-size:0.85rem;color:#166534;">Login alfabético + PIN de 4 dígitos</div>
          <button id="btnNovoAcesso" class="btn btn-primary btn-sm" type="button">+ Gerar novo acesso</button>
        </div>
        <div class="acessos-kpi-card">
          <div class="acessos-kpi-label">Produtores ativos</div>
          <div class="acessos-kpi-value">${ativos}</div>
        </div>
        <div class="acessos-kpi-card">
          <div class="acessos-kpi-label">Acessos pausados</div>
          <div class="acessos-kpi-value">${pausados}</div>
        </div>
      </div>

      <div class="acessos-table-wrap">
        <table class="acessos-table">
          <thead>
            <tr>
              <th>Nome / Rótulo</th>
              <th>Login</th>
              <th>Perfil</th>
              <th>Status</th>
              <th>Ações</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    `;

    container.querySelector('#btnNovoAcesso')?.addEventListener('click', () => {
      const label = prompt('Nome de exibição (ex.: Pai, Irmão):');
      if (!label) return;
      const login = prompt('Login (apenas letras, ex.: pai):', label.toLowerCase().replace(/[^a-z]/g, ''));
      if (!login) return;
      const pinSugerido = generatePin4();
      const pin = prompt('PIN de 4 dígitos:', pinSugerido);
      if (!pin) return;
      try {
        const criado = window.AgroAuth.createUser({ login, label, pin });
        alert(`Acesso criado!
Login: ${criado.login}
PIN: ${pin}`);
        renderAcessos(container);
      } catch (err) {
        alert(err.message);
      }
    });

    container.querySelectorAll('[data-acesso-pin]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.acessoPin;
        const login = btn.dataset.acessoLogin;
        const newPin = prompt(`Novo PIN de 4 dígitos para "${login}":`);
        if (!newPin) return;
        try {
          window.AgroAuth.updatePin(id, newPin);
          alert(`PIN de "${login}" atualizado com sucesso.`);
        } catch (err) {
          alert(err.message);
        }
      });
    });

    container.querySelectorAll('[data-acesso-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        window.AgroAuth.toggleActive(btn.dataset.acessoToggle);
        renderAcessos(container);
      });
    });

    container.querySelectorAll('[data-acesso-del]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!confirm('Remover este acesso? Os dados já lançados continuarão visíveis para o Admin.')) return;
        window.AgroAuth.removeUser(btn.dataset.acessoDel);
        renderAcessos(container);
      });
    });
  }

  window.AgroViews = window.AgroViews || {};
  window.AgroViews.acessos = renderAcessos;
})();
