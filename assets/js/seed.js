/* =========================================================
   AgroGestão — Base inicial limpa (sem dados pessoais)
   ========================================================= */
(function () {
  'use strict';
  const App = window.App;

  App.buildSeed = function () {
    const state = App.emptyState({
      fazenda: 'Minha Propriedade',
      responsavel: '',
      cotacaoPadrao: 0,
      funrural: 1.5,
      supabaseUrl: '',
      supabaseKey: '',
      supabaseFazendaId: 'fazenda-principal',
      geminiKey: ''
    });
    state.meta.seeded = false;
    return state;
  };

  App.seedState = function () {
    App.state = App.buildSeed();
    App.persist();
    return App.state;
  };
})();
