(function () {
  const USERS_KEY = 'agrogestao_auth_users_v1';
  const SESSION_KEY = 'agrogestao_auth_session_v1';

  // Hash simples determinístico local (para uso familiar offline)
  function hashPin(login, pin) {
    const str = `agro:${String(login).trim().toLowerCase()}:${String(pin).trim()}`;
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return 'h_' + (h >>> 0).toString(16);
  }

  function normalizeLogin(raw) {
    return String(raw || '').toLowerCase().replace(/[^a-z]/g, '');
  }

  function loadUsers() {
    let users = [];
    try {
      users = JSON.parse(localStorage.getItem(USERS_KEY) || '[]');
    } catch (_) {
      users = [];
    }
    if (!Array.isArray(users) || !users.some((u) => u.role === 'admin')) {
      const admin = {
        id: 'u_admin',
        login: 'admin',
        label: 'Administrador',
        role: 'admin',
        active: true,
        pinHash: hashPin('admin', '0000'),
        createdAt: new Date().toISOString()
      };
      users = [admin, ...(Array.isArray(users) ? users : [])];
      saveUsers(users);
    }
    return users;
  }

  function saveUsers(users) {
    localStorage.setItem(USERS_KEY, JSON.stringify(users));
  }

  function getSession() {
    try {
      const s = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
      if (!s || !s.userId) return null;
      const users = loadUsers();
      const user = users.find((u) => u.id === s.userId && u.active);
      if (!user) {
        localStorage.removeItem(SESSION_KEY);
        return null;
      }
      return {
        userId: user.id,
        login: user.login,
        label: user.label,
        role: user.role
      };
    } catch (_) {
      return null;
    }
  }

  function isAdmin() {
    const s = getSession();
    return Boolean(s && s.role === 'admin');
  }

  function authenticate(rawLogin, rawPin) {
    const login = normalizeLogin(rawLogin);
    const pin = String(rawPin || '').trim();
    if (!login || !/^[0-9]{4}$/.test(pin)) {
      return { ok: false, error: 'Informe um login (apenas letras) e um PIN de 4 dígitos.' };
    }
    const users = loadUsers();
    const user = users.find((u) => u.login === login);
    if (!user) return { ok: false, error: 'Login não encontrado.' };
    if (!user.active) return { ok: false, error: 'Acesso pausado pelo administrador.' };
    if (user.pinHash !== hashPin(login, pin)) {
      return { ok: false, error: 'PIN incorreto.' };
    }
    const session = {
      userId: user.id,
      login: user.login,
      label: user.label,
      role: user.role,
      loggedAt: new Date().toISOString()
    };
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    applyUIState();
    return { ok: true, session };
  }

  function logout() {
    localStorage.removeItem(SESSION_KEY);
    applyUIState();
  }

  function createUser({ login, label, pin }) {
    if (!isAdmin()) throw new Error('Apenas o administrador pode criar acessos.');
    const cleanLogin = normalizeLogin(login);
    const cleanPin = String(pin || '').trim();
    const cleanLabel = String(label || cleanLogin).trim();
    if (!cleanLogin) throw new Error('Login deve conter apenas letras.');
    if (!/^[0-9]{4}$/.test(cleanPin)) throw new Error('O PIN precisa ter exatamente 4 dígitos.');
    const users = loadUsers();
    if (users.some((u) => u.login === cleanLogin)) {
      throw new Error('Já existe um acesso com esse login.');
    }
    const user = {
      id: 'u_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      login: cleanLogin,
      label: cleanLabel || cleanLogin,
      role: 'produtor',
      active: true,
      pinHash: hashPin(cleanLogin, cleanPin),
      createdAt: new Date().toISOString()
    };
    users.push(user);
    saveUsers(users);
    return user;
  }

  function updatePin(userId, newPin) {
    if (!isAdmin()) throw new Error('Apenas o administrador pode alterar PINs.');
    const cleanPin = String(newPin || '').trim();
    if (!/^[0-9]{4}$/.test(cleanPin)) throw new Error('O novo PIN deve ter 4 dígitos.');
    const users = loadUsers();
    const user = users.find((u) => u.id === userId);
    if (!user) throw new Error('Usuário não encontrado.');
    user.pinHash = hashPin(user.login, cleanPin);
    saveUsers(users);
    return user;
  }

  function toggleActive(userId) {
    if (!isAdmin()) throw new Error('Apenas o administrador pode alterar status.');
    const users = loadUsers();
    const user = users.find((u) => u.id === userId);
    if (!user || user.role === 'admin') return null;
    user.active = !user.active;
    saveUsers(users);
    return user;
  }

  function removeUser(userId) {
    if (!isAdmin()) throw new Error('Apenas o administrador pode remover acessos.');
    const users = loadUsers();
    const user = users.find((u) => u.id === userId);
    if (!user || user.role === 'admin') return false;
    saveUsers(users.filter((u) => u.id !== userId));
    return true;
  }

  // Escopo de dados por produtor (isolamento total)
  function tagRecord(record) {
    const s = getSession();
    if (!s || !record || typeof record !== 'object') return record;
    return {
      ...record,
      ownerId: record.ownerId || s.userId,
      createdByLabel: record.createdByLabel || s.label
    };
  }

  function filterScoped(list) {
    if (!Array.isArray(list)) return [];
    const s = getSession();
    if (!s) return [];
    if (s.role === 'admin') return list;
    return list.filter((item) => item && item.ownerId === s.userId);
  }

  function renderOwnerNote(record) {
    if (!isAdmin() || !record || !record.createdByLabel) return '';
    return `<small class="owner-note">Criado por ${String(record.createdByLabel)}</small>`;
  }

  function applyUIState() {
    const gate = document.getElementById('authGate');
    const session = getSession();
    if (gate) {
      gate.classList.toggle('hidden', Boolean(session));
    }
    const adminNodes = document.querySelectorAll('[data-admin-only="true"]');
    adminNodes.forEach((el) => {
      el.classList.toggle('hidden', !(session && session.role === 'admin'));
    });
    const badge = document.getElementById('activeUserBadge');
    if (badge) {
      badge.textContent = session
        ? `${session.label} (${session.role === 'admin' ? 'Admin' : 'Produtor'})`
        : '';
    }
  }

  function bindGateEvents() {
    const form = document.getElementById('authForm');
    if (form && !form.dataset.bound) {
      form.dataset.bound = '1';
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const loginInput = document.getElementById('authLoginInput');
        const pinInput = document.getElementById('authPinInput');
        const errorBox = document.getElementById('authError');
        const res = authenticate(loginInput.value, pinInput.value);
        if (!res.ok) {
          errorBox.textContent = res.error;
          errorBox.classList.remove('hidden');
          return;
        }
        errorBox.classList.add('hidden');
        pinInput.value = '';
        if (window.AgroApp && typeof window.AgroApp.render === 'function') {
          window.AgroApp.render();
        } else {
          window.dispatchEvent(new HashChangeEvent('hashchange'));
        }
      });
    }

    document.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action="logoutAuth"]');
      if (btn) {
        e.preventDefault();
        logout();
      }
    });
  }

  function init() {
    loadUsers();
    bindGateEvents();
    applyUIState();
  }

  window.AgroAuth = {
    init,
    getSession,
    isAdmin,
    loadUsers,
    authenticate,
    logout,
    createUser,
    updatePin,
    toggleActive,
    removeUser,
    tagRecord,
    filterScoped,
    renderOwnerNote,
    applyUIState
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
