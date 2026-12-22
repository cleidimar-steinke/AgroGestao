/* =========================================================
   AgroGestão — Inteligência de campo
   - fuzzy match de produtos
   - interpretador de anotação estilo WhatsApp
   - conversão de unidades (mL/g/sc/bg/sementes/embalagens)
   - XML NF-e 100% offline (com detecção de sementes de milho/soja/inverno)
   - leitura de foto/PDF via Gemini API
   ========================================================= */
(function () {
  'use strict';
  const App = window.App;
  const U = App.util;
  const P = (App.parser = {});

  const UNIT_ALIASES = {
    ml: 'ml', mls: 'ml', mililitro: 'ml', mililitros: 'ml',
    l: 'L', lt: 'L', lts: 'L', litro: 'L', litros: 'L',
    g: 'g', gr: 'g', grs: 'g', grama: 'g', gramas: 'g',
    kg: 'Kg', kgs: 'Kg', quilo: 'Kg', quilos: 'Kg', kilo: 'Kg', kilos: 'Kg',
    t: 't', ton: 't', tonelada: 't', toneladas: 't',
    sc: 'sc', saca: 'sc', sacas: 'sc', saco: 'sc', sacos: 'sc',
    bg: 'bg', bag: 'bg', bags: 'bg', bigbag: 'bg',
    un: 'un', und: 'un', unid: 'un', unidade: 'un', unidades: 'un',
    bd: 'BD', bds: 'BD', bombona: 'BD', bombonas: 'BD',
    gl: 'GL', gls: 'GL', galao: 'GL', galoes: 'GL', galão: 'GL', galões: 'GL',
    fr: 'FR', frs: 'FR', frasco: 'FR', frascos: 'FR',
    cx: 'CX', cxs: 'CX', caixa: 'CX', caixas: 'CX',
    sem: 'sem', semente: 'sem', sementes: 'sem',
    milsem: 'mil sem', ksem: 'mil sem', milsementes: 'mil sem',
    msem: 'M sem', milhoes: 'M sem', milhao: 'M sem'
  };

  const TIPO_KEYWORDS = [
    { tipo: 'Dessecação', re: /dessec|dessek|desseca/i },
    { tipo: 'Herbicida', re: /herbicid|capina|glifosato|pós.?emerg|pos.?emerg/i },
    { tipo: 'Fungicida', re: /fungicid|ferrugem|mancha|mofo/i },
    { tipo: 'Inseticida', re: /inseticid|lagarta|percevejo|pulgao|pulgão|mosca/i },
    { tipo: 'Adubação', re: /aduba|adubo|ureia|map|kcl|fosfat|potass|nitrogen|calcario|calcário/i },
    { tipo: 'Plantio', re: /plantio|semea|semeadura|plantar/i },
    { tipo: 'Tratamento de Sementes', re: /tratamento de semente|trat\.? ?semente|\bts\b/i },
    { tipo: 'Colheita', re: /colheita|colher/i },
    { tipo: 'Irrigação', re: /irriga|molha/i }
  ];

  function normalizeUnitToken(tok) {
    if (!tok) return '';
    const clean = String(tok).toLowerCase().replace(/[\s.]+/g, '');
    return UNIT_ALIASES[clean] || '';
  }

  /* ---------------- Helpers de Semente e Dose ---------------- */
  P.isSementeContagem = function (produto) {
    return !!(produto && produto.unidade === 'sem');
  };

  P.fmtSementes = function (qtdSem) {
    const q = U.num(qtdSem);
    if (Math.abs(q) >= 1000000) {
      return U.fmtQty(q / 1000000) + ' M sem';
    }
    if (Math.abs(q) >= 1000) {
      return U.fmtQty(q / 1000) + ' mil sem';
    }
    return U.fmtQty(q) + ' sem';
  };

  P.fmtCustoBase = function (custoUnit, unidade) {
    const c = U.num(custoUnit);
    if (unidade === 'sem') {
      return U.brl(c * 1000) + '/mil sem';
    }
    return U.brl(c) + '/' + (unidade || 'un');
  };

  P.fmtDoseHa = function (qtdBase, area, baseUnit) {
    const a = U.num(area);
    const q = U.num(qtdBase);
    if (!(a > 0)) return '—';
    const dose = q / a;
    if (baseUnit === 'sem') {
      return U.fmtQty(dose / 1000) + ' mil sem/ha';
    }
    if (baseUnit === 'L') {
      if (dose > 0 && dose < 1) {
        return Math.round(dose * 1000) + ' mL/ha';
      }
      return U.fmtQty(dose) + ' L/ha';
    }
    if (baseUnit === 'Kg') {
      if (dose > 0 && dose < 1) {
        return Math.round(dose * 1000) + ' g/ha';
      }
      return U.fmtQty(dose) + ' Kg/ha';
    }
    return U.fmtQty(dose) + ' ' + U.unitLabel(baseUnit || 'un') + '/ha';
  };

  P.detectarPadraoSemente = function (nome, uCom, qCom) {
    const n = U.norm(nome);
    const u = String(uCom || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const qty = U.num(qCom);
    const isMilho = /\bmilho\b|\bdkb\b|\b30f\b|\bpioneer\b|\bbrevante\b|\bstatus\b|\bformula\b|\bvip3\b|\bpro3\b|\bpro4\b/.test(n) && !/soja|trigo|aveia/.test(n);
    const isSoja = /\bsoja\b|\bintacta\b|\bi2x\b|\bconkesta\b|\bence\b|\bbrasmax\b|\bmonsoy\b|\bnidera\b|\bho\b|\bdm\b/.test(n) && !/milho|trigo|aveia/.test(n);
    const isInverno = /\btrigo\b|\baveia\b|\bnabo\b|\bcenteio\b|\bazevem\b|\bcobertura\b|\bmix\b/.test(n);
    const isSemente = /semente/.test(n) || isMilho || isSoja || isInverno;

    if (!isSemente) return null;

    let semPorEmb = 0;
    const mMilhoes = n.match(/\b(5)\s*(?:milhoes|milhao|m\b|000\s*000)/);
    const mMil = n.match(/\b(20|30|60|80|125|150|200)\s*(?:mil\b|m\b|000\b|k\b)/);
    if (mMilhoes) {
      semPorEmb = Number(mMilhoes[1]) * 1000000;
    } else if (mMil) {
      semPorEmb = Number(mMil[1]) * 1000;
    }

    if (isMilho) {
      if (!semPorEmb) {
        if (/bonif|brinde|amostra/.test(n)) semPorEmb = 20000;
        else semPorEmb = 60000;
      }
      if ((u === 'MIL' || u === 'M' || u === 'SEM') && qty >= 1000) {
        const vol = semPorEmb || 60000;
        return {
          unidade: 'sem',
          embalagem: 'SC',
          volume: vol,
          unidades: qty / vol
        };
      }
      if ((u === 'MIL' || u === 'M') && qty > 0 && qty < 1000) {
        const totalSem = qty * 1000;
        const vol = [20000, 30000, 60000, 80000].find(function (v) { return Math.abs(totalSem % v) < 1e-6; }) || semPorEmb || 60000;
        return {
          unidade: 'sem',
          embalagem: 'SC',
          volume: vol,
          unidades: totalSem / vol
        };
      }
      return {
        unidade: 'sem',
        embalagem: 'SC',
        volume: semPorEmb,
        unidades: qty > 0 ? qty : 1
      };
    }

    if (isSoja) {
      const veioEmPeso = (u === 'KG' || u === 'KILO' || u === 'QUILO' || u === 'T' || u === 'TON') && !semPorEmb && !/\bbag\b|\bbig\b/.test(n);
      if (veioEmPeso) {
        const kgTotal = (u === 'T' || u === 'TON') ? qty * 1000 : qty;
        const volKg = kgTotal >= 40 && Math.abs(kgTotal % 40) < 1e-6 ? 40 : (kgTotal >= 50 && Math.abs(kgTotal % 50) < 1e-6 ? 50 : (kgTotal || 40));
        return {
          unidade: 'Kg',
          embalagem: 'SC',
          volume: volKg,
          unidades: kgTotal > 0 ? kgTotal / volKg : 1
        };
      }
      if (!semPorEmb) {
        if (/\bbag\b|\bbig/.test(n) || u === 'BG' || u === 'BAG') semPorEmb = 5000000;
        else semPorEmb = 200000;
      }
      const isBag = semPorEmb >= 1000000 || /\bbag\b|\bbig/.test(n) || u === 'BG' || u === 'BAG';
      if ((u === 'MIL' || u === 'M') && qty > 0 && qty < 10000) {
        const totalSem = qty * 1000;
        return {
          unidade: 'sem',
          embalagem: isBag ? 'BG' : 'SC',
          volume: semPorEmb,
          unidades: totalSem / semPorEmb
        };
      }
      if ((u === 'SEM' || u === 'UN') && qty >= 50000) {
        return {
          unidade: 'sem',
          embalagem: qty >= 1000000 ? 'BG' : 'SC',
          volume: semPorEmb,
          unidades: qty / semPorEmb
        };
      }
      return {
        unidade: 'sem',
        embalagem: isBag ? 'BG' : 'SC',
        volume: semPorEmb,
        unidades: qty > 0 ? qty : 1
      };
    }

    if (isInverno) {
      let kgTotal = qty;
      if (u === 'T' || u === 'TON') kgTotal = qty * 1000;
      else if (u === 'G') kgTotal = qty / 1000;

      let volSc = 40;
      const mKg = n.match(/\b(20|25|30|40|50|60)\s*kg\b/);
      if (mKg) {
        volSc = Number(mKg[1]);
      } else if (u === 'SC' || u === 'SACA') {
        volSc = 40;
        kgTotal = qty * volSc;
      } else if (kgTotal >= 50 && Math.abs(kgTotal % 50) < 1e-6 && Math.abs(kgTotal % 40) > 1e-6) {
        volSc = 50;
      } else if (kgTotal >= 60 && Math.abs(kgTotal % 60) < 1e-6 && Math.abs(kgTotal % 40) > 1e-6) {
        volSc = 60;
      } else if (kgTotal > 0 && kgTotal < 40) {
        volSc = kgTotal;
      }
      return {
        unidade: 'Kg',
        embalagem: 'SC',
        volume: volSc,
        unidades: kgTotal > 0 ? kgTotal / volSc : 1
      };
    }

    return null;
  };

  /* ---------------- Similaridade / fuzzy ---------------- */
  function levenshtein(a, b) {
    if (a === b) return 0;
    const al = a.length, bl = b.length;
    if (!al) return bl;
    if (!bl) return al;
    let prev = new Array(bl + 1);
    for (let j = 0; j <= bl; j++) prev[j] = j;
    for (let i = 1; i <= al; i++) {
      const cur = [i];
      for (let j = 1; j <= bl; j++) {
        const cost = a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1;
        cur[j] = Math.min(cur[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
      }
      prev = cur;
    }
    return prev[bl];
  }

  function similarity(a, b) {
    a = U.norm(a); b = U.norm(b);
    if (!a || !b) return 0;
    if (a === b) return 1;
    if (a.indexOf(b) > -1 || b.indexOf(a) > -1) {
      const ratio = Math.min(a.length, b.length) / Math.max(a.length, b.length);
      return 0.72 + ratio * 0.26;
    }
    const at = a.split(' ').filter(Boolean);
    const bt = b.split(' ').filter(Boolean);
    if (at.length && bt.length) {
      const allIn = at.every(function (t) { return bt.indexOf(t) > -1; });
      if (allIn) return 0.88;
      if (at[0] === bt[0]) return 0.8;
      const overlap = at.filter(function (t) { return bt.indexOf(t) > -1; }).length;
      if (overlap > 0) {
        const base = overlap / Math.max(at.length, bt.length);
        return 0.5 + base * 0.4;
      }
    }
    const maxLen = Math.max(a.length, b.length);
    return Math.max(0, 1 - levenshtein(a, b) / maxLen);
  }

  P.fuzzyProduto = function (nome, lista) {
    lista = lista || App.calc.opcoesProdutos();
    const target = U.norm(nome);
    if (!target) return { produto: null, score: 0 };
    let best = { produto: null, score: 0 };
    lista.forEach(function (p) {
      let score = similarity(target, p.nome);
      const first = U.norm(p.nome).split(' ')[0];
      if (first && U.norm(nome).indexOf(first) === 0) score = Math.max(score, 0.9);
      if (score > best.score) best = { produto: p, score: score };
    });
    return best;
  };

  /* ---------------- Unidades ---------------- */
  P.toBase = function (qtd, unit, produto) {
    const q = U.num(qtd);
    const u = String(unit || '').trim();
    const base = produto ? String(produto.unidade || '') : '';
    if (!u) return { qtd: q, unidade: base || 'un' };
    if (u === base) return { qtd: q, unidade: base };

    if (u === 'sem') {
      if (base === 'mil sem') return { qtd: q / 1000, unidade: 'mil sem' };
      return { qtd: q, unidade: base || 'sem' };
    }
    if (u === 'mil sem') {
      if (base === 'sem') return { qtd: q * 1000, unidade: 'sem' };
      return { qtd: q * 1000, unidade: base || 'sem' };
    }
    if (u === 'M sem') {
      if (base === 'sem') return { qtd: q * 1000000, unidade: 'sem' };
      return { qtd: q * 1000000, unidade: base || 'sem' };
    }

    if ((u === 'BD' || u === 'GL' || u === 'FR' || u === 'CX' || u === 'BG' || u === 'bg') && produto) {
      const vol = U.num(produto.volumeEmb);
      if (vol > 0) {
        if (base === 'sem') return { qtd: q * vol, unidade: 'sem' };
        const fam = U.unitFromEmbalagem(produto.embalagem);
        if (fam === base) return { qtd: q * vol, unidade: base };
        if (u === 'CX' && base === 'un') return { qtd: q, unidade: 'un' };
      }
    }

    if (u === 'sc') {
      if (base === 'sem') {
        const volSem = produto && U.num(produto.volumeEmb) > 0 ? U.num(produto.volumeEmb) : 60000;
        return { qtd: q * volSem, unidade: 'sem' };
      }
      const volSc = produto && produto.embalagem === 'SC' && U.num(produto.volumeEmb) > 0 ? U.num(produto.volumeEmb) : 60;
      if (base === 'Kg') return { qtd: q * volSc, unidade: 'Kg' };
      if (base === 'un') return { qtd: q, unidade: 'un' };
      return { qtd: q * volSc, unidade: base || 'Kg' };
    }

    if (u === 'ml') {
      if (base === 'Kg') return { qtd: q / 1000, unidade: 'Kg' };
      return { qtd: q / 1000, unidade: base || 'L' };
    }
    if (u === 'g') {
      if (base === 'L') return { qtd: q / 1000, unidade: 'L' };
      return { qtd: q / 1000, unidade: base || 'Kg' };
    }
    if (u === 'L') {
      if (base === 'Kg') return { qtd: q, unidade: 'Kg' };
      if (base === 'un') return { qtd: q, unidade: 'un' };
      return { qtd: q, unidade: base || 'L' };
    }
    if (u === 'Kg' || u === 't') {
      const v = u === 't' ? q * 1000 : q;
      if (base === 'L') return { qtd: v, unidade: 'L' };
      if (base === 'un') return { qtd: v, unidade: 'un' };
      return { qtd: v, unidade: base || 'Kg' };
    }
    if (u === 'un') {
      if (base === 'sem' && produto && U.num(produto.volumeEmb) > 0) {
        return { qtd: q * U.num(produto.volumeEmb), unidade: 'sem' };
      }
      if (base === 'L') return { qtd: q, unidade: 'L' };
      if (base === 'Kg') return { qtd: q, unidade: 'Kg' };
      return { qtd: q, unidade: 'un' };
    }
    return { qtd: q, unidade: base || u };
  };

  P.unitOptionsFor = function (produto) {
    const base = produto ? produto.unidade : 'L';
    if (base === 'sem') return ['mil sem', 'sc', 'bg', 'M sem', 'sem'];
    if (base === 'L') return ['L', 'ml', 'BD', 'GL', 'FR'];
    if (base === 'Kg') return ['Kg', 'g', 'sc'];
    return ['un', 'CX'];
  };

  /* ---------------- Tipos de produto ---------------- */
  P.guessTipoProduto = function (nome) {
    const n = U.norm(nome);
    if (/herbic|glifo|cleto|finale|baruc|preciso|roundup|2 4 d|dessec/.test(n)) return 'Herbicida';
    if (/fungic|mancozeb|azox|tebucon|priori|opera|fox|azimut/.test(n)) return 'Fungicida';
    if (/insetic|engeo|lambda|tiametox|imidaclo|acefato|cipermetrina/.test(n)) return 'Inseticida';
    if (/ureia|map|kcl|fosfato|potass|nitrato|adubo|fertil|calcario|sulfato/.test(n)) return 'Adubação';
    if (/semente|soja|milho|trigo|aveia|nabo|sementes|centeio|azevem|cobertura/.test(n)) return 'Semente';
    if (/oleo|óleo|nimbus|assist|adjuv|surfact|espalhante/.test(n)) return 'Adjuvante';
    if (/biolog|trichoderma|bacillus|azospir|inocul/.test(n)) return 'Biológico';
    if (/calcario|cal|gesso/.test(n)) return 'Corretivo';
    return 'Outro';
  };

  P.normalizeEmbalagem = function (value, unidadeNota) {
    const raw = String(value || '').toUpperCase().replace(/[^A-Z]/g, '');
    const map = {
      BOMBONA: 'BD', BOMBONAS: 'BD', BD: 'BD',
      GALAO: 'GL', GALÃO: 'GL', GL: 'GL',
      SACO: 'SC', SACARIA: 'SC', SC: 'SC',
      BAG: 'BG', BIGBAG: 'BG', BG: 'BG',
      FRASCO: 'FR', FR: 'FR',
      CAIXA: 'CX', CX: 'CX',
      LITRO: 'L', LITROS: 'L', L: 'L',
      KG: 'KG', QUILO: 'KG', QUILOS: 'KG',
      UN: 'UN', UNIDADE: 'UN', UND: 'UN', UNIDADES: 'UN'
    };
    if (map[raw]) return map[raw];
    const u = String(unidadeNota || '').toUpperCase();
    if (u === 'L' || u === 'LT' || u === 'ML') return 'BD';
    if (u === 'KG' || u === 'G') return 'SC';
    if (u === 'CX' || u === 'CXA') return 'CX';
    if (u === 'BG' || u === 'BAG') return 'BG';
    return 'UN';
  };

  P.heuristicaEmbalagem = function (nome, uCom, qCom) {
    const semDetect = P.detectarPadraoSemente(nome, uCom, qCom);
    if (semDetect) return semDetect;

    const u = String(uCom || '').toUpperCase().replace(/[^A-Z]/g, '');
    let qty = U.num(qCom);
    let unidade = 'un';
    let embalagem = 'UN';
    let volume = Math.max(qty, 1);
    if (u === 'ML' || u === 'G') {
      qty = qty / 1000;
      unidade = u === 'ML' ? 'L' : 'Kg';
      volume = qty;
      embalagem = u === 'ML' ? 'BD' : 'SC';
    } else if (u === 'L' || u === 'LT' || u === 'LITRO' || u === 'LITROS') {
      unidade = 'L';
      if (qty >= 20 && Math.abs(qty % 20) < 1e-6) volume = 20;
      else if (qty >= 10 && Math.abs(qty % 10) < 1e-6) volume = 10;
      else if (qty >= 5 && Math.abs(qty % 5) < 1e-6) volume = 5;
      else volume = qty;
      embalagem = volume >= 10 ? 'BD' : 'GL';
    } else if (u === 'KG' || u === 'KILO' || u === 'QUILO') {
      unidade = 'Kg';
      if (qty >= 1000 && Math.abs(qty % 1000) < 1e-6) {
        volume = 1000;
      } else if (qty >= 50 && Math.abs(qty % 50) < 1e-6) {
        volume = 50;
      } else if (qty >= 40 && Math.abs(qty % 40) < 1e-6) {
        volume = 40;
      } else {
        volume = qty;
      }
      embalagem = 'SC';
    } else if (u === 'T' || u === 'TON') {
      qty = qty * 1000; unidade = 'Kg'; volume = Math.min(1000, qty); embalagem = 'SC';
    } else if (u === 'CX' || u === 'CXA') {
      unidade = 'un'; volume = 1; embalagem = 'CX';
    } else {
      unidade = 'un'; volume = 1; embalagem = 'UN';
    }
    if (!(volume > 0)) volume = qty || 1;
    const unidades = qty > 0 ? qty / volume : 1;
    return { unidade: unidade, embalagem: embalagem, volume: volume, unidades: Math.max(unidades, 0) };
  };

  /* ---------------- Interpretador WhatsApp ---------------- */
  function detectTipo(line) {
    for (let i = 0; i < TIPO_KEYWORDS.length; i++) {
      if (TIPO_KEYWORDS[i].re.test(line)) return TIPO_KEYWORDS[i].tipo;
    }
    return '';
  }
  function detectTalhao(line) {
    const m = line.match(/talh[aã]o\s*(?:n[º°o.]*\s*)?(\d+)/i);
    if (m) {
      const idx = parseInt(m[1], 10) - 1;
      if (App.state.talhoes[idx]) return App.state.talhoes[idx];
    }
    const n = U.norm(line);
    for (let i = 0; i < App.state.talhoes.length; i++) {
      const t = App.state.talhoes[i];
      if (n.indexOf(U.norm(t.nome)) > -1) return t;
    }
    return null;
  }
  function detectCultura(line) {
    const n = U.norm(line);
    const found = App.const.CULTURAS.find(function (c) {
      const nc = U.norm(c);
      return nc && (n.indexOf(nc) > -1 || (nc === 'mix cobertura' && n.indexOf('cobertura') > -1));
    });
    return found || '';
  }

  function parseItemLine(line) {
    let s = String(line || '').replace(/^[-•*·]\s*/, '').trim();
    if (!s) return null;

    let mSem = s.match(/^([0-9]+(?:[.,][0-9]+)?)\s*(mil\s*sem(?:entes)?|k\s*sem|M\s*sem(?:entes)?|milh[õo]es\s*(?:de\s*)?sem(?:entes)?|sem(?:entes)?)\s*(?:\/\s*ha\b|\bpor\s*ha\b)?\s*[-–—:]*\s*(.*)$/i);
    if (mSem) {
      const isDose = /\/\s*ha\b|\bpor\s*ha\b/i.test(s);
      const rawUnit = mSem[2].toLowerCase();
      const unit = /^m\s*sem|milh/.test(rawUnit) ? 'M sem' : (/^mil|^k/.test(rawUnit) ? 'mil sem' : 'sem');
      const nome = (mSem[3] || '').replace(/^de\s+/i, '').trim();
      if (nome) return { qtd: U.num(mSem[1]), unidade: unit, nome: nome, isDose: isDose, raw: s };
    }

    let m = s.match(/^([0-9]+(?:[.,][0-9]+)?)\s*([A-Za-zÀ-ÿ]+)?\s*[-–—:]*\s*(.*)$/);
    if (!m) {
      m = s.match(/^(.+?)\s+([0-9]+(?:[.,][0-9]+)?)\s*(ml|mL|L|l|g|G|kg|Kg|KG|sc|SC|bg|BG|bag|BAG|un|UN|bd|BD|gl|GL|fr|FR|cx|CX|sem)\b\.?$/);
      if (m) {
        return { qtd: U.num(m[2]), unidade: normalizeUnitToken(m[3]), nome: m[1].trim(), raw: s };
      }
      return null;
    }
    let unit = normalizeUnitToken(m[2]);
    let nome = (m[3] || '').trim();
    if (m[2] && !unit) {
      nome = (m[2] + ' ' + nome).trim();
      unit = '';
    }
    if (!nome) return null;
    let isDose = false;
    if (/\/\s*ha\b|\bpor\s*ha\b/i.test(nome)) {
      isDose = true;
      nome = nome.replace(/\/?\s*ha\b/gi, '').replace(/\bpor\s*$/i, '').trim();
    }
    nome = nome.replace(/^de\s+/i, '').replace(/\s*[-–—]\s*$/, '').replace(/\s{2,}/g, ' ').trim();
    if (!nome) return null;
    return { qtd: U.num(m[1]), unidade: unit, nome: nome, isDose: isDose, raw: s };
  }

  P.interpretar = function (texto) {
    const linhas = String(texto || '').split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
    const result = {
      tipo: '',
      cultivoId: '',
      area: 0,
      talhaoId: '',
      produtos: [],
      desconhecidos: [],
      avisos: [],
      linhas: linhas.length
    };
    let talhao = null;
    let cultura = '';
    let isDose = false;

    linhas.forEach(function (line) {
      const item = parseItemLine(line);
      if (!item) {
        const tipo = detectTipo(line);
        if (tipo) result.tipo = tipo;
        const t = detectTalhao(line);
        if (t) talhao = t;
        const c = detectCultura(line);
        if (c) cultura = c;
        return;
      }
      isDose = isDose || item.isDose;
      const match = P.fuzzyProduto(item.nome);
      const produto = match.score >= 0.56 ? match.produto : null;
      let unidadeUsada = item.unidade;
      if (!unidadeUsada && produto) {
        unidadeUsada = produto.unidade === 'sem' ? 'mil sem' : produto.unidade;
      }
      const conv = produto ? P.toBase(item.qtd, unidadeUsada, produto) : { qtd: item.qtd, unidade: unidadeUsada || 'un' };
      result.produtos.push({
        produtoId: produto ? produto.id : '',
        nome: produto ? produto.nome : item.nome,
        nomeOriginal: item.nome,
        qtd: item.qtd,
        unidade: unidadeUsada || 'un',
        qtdBase: conv.qtd,
        baseUnidade: conv.unidade,
        isDose: item.isDose,
        score: match.score,
        raw: line
      });
      if (!produto) result.desconhecidos.push(item.nome);
    });

    if (talhao) {
      result.talhaoId = talhao.id;
      let cands = App.state.cultivos.filter(function (c) { return c.talhaoId === talhao.id; });
      if (cultura) {
        const comCultura = cands.filter(function (c) { return U.norm(c.cultura) === U.norm(cultura); });
        if (comCultura.length) cands = comCultura;
      }
      if (App.filters.safra) {
        const daSafra = cands.filter(function (c) { return c.safra === App.filters.safra; });
        if (daSafra.length) cands = daSafra;
      }
      cands.sort(function (a, b) {
        return String(b.safra).localeCompare(String(a.safra)) || String(b.dataInicio || '').localeCompare(String(a.dataInicio || ''));
      });
      if (cands.length) {
        result.cultivoId = cands[0].id;
        result.area = U.num(cands[0].area);
      } else {
        result.avisos.push('Talhão encontrado, mas sem cultivo ativo na safra. Selecione o cultivo manualmente.');
      }
    } else if (App.filters.cultivo && App.state.cultivos.find(function (c) { return c.id === App.filters.cultivo; })) {
      result.cultivoId = App.filters.cultivo;
      const c = App.calc.cultivo(result.cultivoId);
      result.area = c ? U.num(c.area) : 0;
    } else if (App.state.cultivos.length) {
      result.avisos.push('Não identifiquei o talhão. Selecione o cultivo na conferência.');
    }

    if (!result.tipo) result.tipo = 'Manejo';
    if (!result.cultivoId && App.state.cultivos.length === 1) {
      result.cultivoId = App.state.cultivos[0].id;
      result.area = U.num(App.state.cultivos[0].area);
    }

    if (isDose) {
      if (result.area > 0) {
        result.produtos.forEach(function (p) {
          if (!p.isDose) return;
          p.qtd = U.num(p.qtd) * result.area;
          const prod = p.produtoId ? App.calc.produto(p.produtoId) : null;
          const conv = prod ? P.toBase(p.qtd, p.unidade, prod) : { qtd: p.qtd, unidade: p.unidade };
          p.qtdBase = conv.qtd;
          p.baseUnidade = conv.unidade;
        });
      } else {
        result.avisos.push('As quantidades parecem ser por hectare, mas a área do cultivo não foi identificada.');
      }
    }
    if (!result.produtos.length) result.avisos.push('Nenhum produto com quantidade foi reconhecido. Use linhas como “160 ml baruc” ou “65 mil sem/ha milho”.');
    if (result.desconhecidos.length) result.avisos.push('Sem correspondência no estoque: ' + result.desconhecidos.join(', ') + '. Selecione o produto manualmente.');

    return result;
  };

  /* ---------------- XML NF-e ---------------- */
  function xmlEls(parent, name) {
    try { return Array.prototype.slice.call(parent.getElementsByTagNameNS('*', name)); }
    catch (e) { return []; }
  }
  function xmlText(parent, name) {
    const els = xmlEls(parent, name);
    return els.length ? String(els[0].textContent || '').trim() : '';
  }

  P.parseXML = function (xmlString) {
    const doc = new DOMParser().parseFromString(xmlString, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('XML inválido ou corrompido.');
    const numero = xmlTextFunc(doc, 'nNF');
    if (!numero) throw new Error('Não encontrei o número da NF-e. Verifique se o arquivo é o XML oficial da nota.');
    const emit = xmlEls(doc, 'emit')[0] || doc;
    const fornecedor = (function () { for (let i = 0; i < 1; i++) return xmlText(emit, 'xNome'); })() || 'Fornecedor não identificado';
    const dataRaw = xmlText(doc, 'dhEmi') || xmlText(doc, 'dEmi');
    const data = dataRaw ? dataRaw.slice(0, 10) : U.today();
    const dups = xmlEls(doc, 'dup');
    let venc = '';
    if (dups.length) {
      const dv = xmlText(dups[0], 'dVenc');
      if (dv) venc = dv.slice(0, 10);
    }
    if (!venc) venc = data;
    const totalNota = U.num(xmlText(doc, 'vNF'));
    const dets = xmlEls(doc, 'det');
    const avisos = ['Confira as embalagens sugeridas: o XML informa apenas a unidade comercial da nota.'];
    let temSementeContagem = false;

    const itens = dets.map(function (det, idx) {
      const prod = xmlEls(det, 'prod')[0] || det;
      const nome = xmlText(prod, 'xProd') || ('Item ' + (idx + 1));
      const uCom = xmlText(prod, 'uCom') || 'UN';
      const qCom = U.num(xmlText(prod, 'qCom'));
      const vProd = U.num(xmlText(prod, 'vProd'));
      const vUn = U.num(xmlText(prod, 'vUnCom'));
      const emb = P.heuristicaEmbalagem(nome, uCom, qCom);
      const valorTotal = vProd || (vUn * qCom);
      const qtdTotal = emb.volume * Math.max(emb.unidades, 0.0001);
      if (emb.unidade === 'sem') temSementeContagem = true;
      return {
        nome: nome,
        tipo: P.guessTipoProduto(nome),
        ativos: '',
        concentracao: '',
        formulacao: '',
        embalagem: emb.embalagem,
        volumeEmb: emb.volume,
        unidades: Math.max(emb.unidades, 0.0001),
        qtdTotal: qtdTotal,
        unidade: emb.unidade,
        valorTotal: valorTotal,
        valorUnit: valorTotal / (qtdTotal || 1),
        ncm: xmlText(prod, 'NCM'),
        cfop: xmlText(prod, 'CFOP'),
        unidadeNota: uCom
      };
    });
    if (temSementeContagem) {
      avisos.push('Semente(s) detectada(s) por contagem de sementes: confira o nº de sementes por saca/bag (ex.: milho 60.000/80.000 ou bonificação 20.000/30.000; soja 125.000/150.000/200.000 ou Bag 5.000.000).');
    }
    const total = itens.length ? U.sum(itens, 'valorTotal') : totalNota;
    return {
      origem: 'xml',
      header: {
        numero: numero,
        data: data,
        fornecedor: fornecedor,
        fonte: 'Dinheiro da Casa',
        vencimento: venc,
        safra: App.state.config.safraAtual || (App.calc.safras()[0] || ''),
        total: total
      },
      itens: itens,
      avisos: avisos
    };
  };

  function xmlTextFunc(doc, name) { return xmlText(doc, name); }

  P.parseXMLFile = function (file) {
    return U.readFileAsText(file).then(function (text) { return P.parseXML(text); });
  };

  /* ---------------- Gemini (foto / PDF) ---------------- */
  const PROMPT = [
    'Você é especialista em notas fiscais brasileiras de insumos agrícolas.',
    'Analise TODAS as imagens/PDF enviados (podem ser frente e verso ou várias páginas da mesma nota) e extraia os dados em JSON.',
    'Formato exato:',
    '{"numero":"123","data":"2025-10-12","fornecedor":"Camera","itens":[{"nome":"Baruc S","tipo":"Herbicida","ativos":"Cletodim","concentracao":"240 g/L","formulacao":"EC","embalagem":"BD","unidadeBase":"L","volume":20,"unidades":2,"valorTotal":760.00}]}',
    'Regras:',
    '- "embalagem": BD=bombona (litros), GL=galão (litros), SC=saco (kg ou sementes), BG=big bag (sementes ou kg), FR=frasco (litros), CX=caixa (unidades), L=litro, KG=quilo, UN=unidade.',
    '- "unidadeBase": "L", "Kg", "un" ou "sem" (sementes).',
    '- REGRAS ESPECIAIS PARA SEMENTES:',
    '  * Milho: quase sempre vem por contagem de sementes → use unidadeBase="sem", embalagem="SC" e volume = 60000 ou 80000 (ou 20000 ou 30000 se for bonificação).',
    '  * Soja: se vier por contagem de sementes → use unidadeBase="sem", embalagem="SC" (volume 125000, 150000 ou 200000) ou embalagem="BG" (volume 5000000 para bag de 5 milhões). Se vier em peso (kg), use unidadeBase="Kg", embalagem="SC" e volume em kg (ex.: 40).',
    '  * Trigo, aveia, nabo e cobertura: geralmente vêm em peso → use unidadeBase="Kg", embalagem="SC" e volume em kg por saca (ex.: 40, 50 ou 60).',
    '- "volume" é a quantidade de litros, kg ou sementes POR embalagem (ex.: BD de 20 L → 20; SC milho 60 mil sem → 60000; Bag soja 5M → 5000000).',
    '- "unidades" é o número de embalagens/sacos/bags compradas.',
    '- Se o produto for granel, use embalagem L ou KG, volume igual à quantidade total e 1 unidade.',
    '- Se a nota informar apenas a quantidade total, calcule unidades = quantidade total / volume.',
    '- "valorTotal" é o valor total do item (sem impostos destacados), em reais.',
    '- Ativos = princípios ativos separados por vírgula; concentração ex. "240 g/L"; formulação ex. "EC", "SC", "WG", "SL".',
    '- Tipo: Herbicida, Fungicida, Inseticida, Adubação, Semente, Adjuvante, Biológico, Corretivo ou Outro.',
    '- Datas no formato AAAA-MM-DD. Não invente dados ausentes; deixe vazio quando não houver.',
    '- Responda SOMENTE o JSON, sem explicações.'
  ].join('\n');

  function parseJSONLoose(text) {
    let s = String(text || '').trim();
    s = s.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
    const first = s.indexOf('{');
    const last = s.lastIndexOf('}');
    if (first > -1 && last > first) s = s.slice(first, last + 1);
    return JSON.parse(s);
  }

  function normalizeIAItem(raw) {
    const nome = raw.nome || raw.produto || raw.descricao || raw.xProd || 'Item';
    const tipo = raw.tipo || P.guessTipoProduto(nome);
    let embalagem = P.normalizeEmbalagem(raw.embalagem || raw.embalagemTipo || raw.unidade, raw.unidade);
    let volume = U.num(raw.volume !== undefined ? raw.volume : raw.volumeEmb);
    let unidades = U.num(raw.unidades !== undefined ? raw.unidades : raw.quantidadeEmbalagens);
    let qtdTotal = U.num(raw.qtdTotal !== undefined ? raw.qtdTotal : raw.quantidade);
    const valorTotal = U.num(raw.valorTotal !== undefined ? raw.valorTotal : raw.total);

    let unidade = String(raw.unidadeBase || '').trim();
    if (!['L', 'Kg', 'un', 'sem'].includes(unidade)) {
      const semInfo = P.detectarPadraoSemente(nome, raw.unidade || embalagem, unidades || qtdTotal);
      if (semInfo && (tipo === 'Semente' || /semente|milho|soja/.test(U.norm(nome)))) {
        unidade = semInfo.unidade;
        if (!raw.embalagem) embalagem = semInfo.embalagem;
        if (!volume || (unidade === 'sem' && volume < 1000)) volume = semInfo.volume;
      } else {
        unidade = U.unitFromEmbalagem(embalagem);
      }
    }
    if (unidade === 'sem' && volume > 0 && volume < 1000) {
      if (volume === 5 && (embalagem === 'BG' || /bag|5\s*m/i.test(nome))) volume = 5000000;
      else volume = volume * 1000;
    }

    if (!volume && qtdTotal && unidades) volume = qtdTotal / unidades;
    if (!volume) volume = 1;
    if (!unidades) unidades = qtdTotal ? qtdTotal / volume : 1;
    if (!qtdTotal) qtdTotal = volume * unidades;

    if (String(raw.unidade || '').toUpperCase() === 'ML') { volume /= 1000; qtdTotal /= 1000; unidade = 'L'; embalagem = 'BD'; }
    if (String(raw.unidade || '').toUpperCase() === 'G') { volume /= 1000; qtdTotal /= 1000; unidade = 'Kg'; embalagem = 'SC'; }
    return {
      nome: String(nome).trim(),
      tipo: tipo,
      ativos: raw.ativos || raw.principioAtivo || '',
      concentracao: raw.concentracao || '',
      formulacao: raw.formulacao || '',
      embalagem: embalagem,
      volumeEmb: volume || 1,
      unidades: unidades || 1,
      qtdTotal: qtdTotal || (volume * unidades),
      unidade: unidade,
      valorTotal: valorTotal,
      valorUnit: valorTotal / ((volume * unidades) || 1)
    };
  }

  P.parseIAFiles = async function (files) {
    const key = (App.state.config.geminiKey || '').trim();
    if (!key) {
      const err = new Error('Configure sua chave gratuita do Google AI Studio em Configurações para usar a leitura por IA.');
      err.code = 'NO_KEY';
      throw err;
    }
    if (!files || !files.length) throw new Error('Nenhum arquivo selecionado.');
    const parts = [{ text: PROMPT }];
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const dataUrl = await U.readFileAsDataURL(file);
      const comma = dataUrl.indexOf(',');
      const base64 = dataUrl.slice(comma + 1);
      let mime = file.type || 'image/jpeg';
      if (/\.pdf$/i.test(file.name) && mime.indexOf('pdf') === -1) mime = 'application/pdf';
      if (mime.indexOf('image') !== 0 && mime !== 'application/pdf') {
        throw new Error('Formato não suportado: ' + file.name + '. Envie imagem ou PDF.');
      }
      parts.push({ inline_data: { mime_type: mime, data: base64 } });
    }
    const model = (App.state.config.geminiModel || 'gemini-2.0-flash').trim();
    const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent?key=' + encodeURIComponent(key);
    let resp;
    try {
      resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: parts }],
          generationConfig: { temperature: 0.1, responseMimeType: 'application/json' }
        })
      });
    } catch (e) {
      throw new Error('Não foi possível conectar à API do Gemini. Verifique sua internet ou tente o XML/manual.');
    }
    const data = await resp.json().catch(function () { return {}; });
    if (!resp.ok) {
      const msg = (data && data.error && data.error.message) || ('Erro HTTP ' + resp.status);
      if (resp.status === 400 && /API key/i.test(msg)) throw new Error('Chave da API inválida. Confira a chave em Configurações.');
      if (resp.status === 429) throw new Error('Limite gratuito do Gemini atingido. Tente novamente em alguns minutos ou use o XML/manual.');
      throw new Error('Gemini: ' + msg);
    }
    const candidate = data.candidates && data.candidates[0];
    const text = candidate && candidate.content && candidate.content.parts ? candidate.content.parts.map(function (p) { return p.text || ''; }).join('\n') : '';
    if (!text) {
      if (data.promptFeedback && data.promptFeedback.blockReason) {
        throw new Error('A IA bloqueou a análise da imagem (' + data.promptFeedback.blockReason + '). Tente uma foto mais nítida ou use o XML/manual.');
      }
      throw new Error('A IA não retornou dados. Tente novamente com uma foto mais legível.');
    }
    let json;
    try { json = parseJSONLoose(text); }
    catch (e) { throw new Error('A IA retornou um formato inesperado. Tente novamente ou use o XML/manual.'); }
    if (Array.isArray(json)) json = json[0] || {};
    if (json.nota) json = json.nota;
    const itensRaw = json.itens || json.items || json.produtos || [];
    if (!itensRaw.length) throw new Error('Nenhum produto foi identificado na nota. Tente uma foto mais nítida ou o lançamento manual.');
    const itens = itensRaw.map(normalizeIAItem);
    return {
      origem: 'ia',
      header: {
        numero: String(json.numero || json.nNF || json.numeroNota || '').trim(),
        data: String(json.data || json.dataEmissao || U.today()).slice(0, 10),
        fornecedor: String(json.fornecedor || json.emitente || json.razaoSocial || '').trim(),
        fonte: 'Dinheiro da Casa',
        vencimento: String(json.vencimento || json.dataVencimento || json.data || U.today()).slice(0, 10),
        safra: App.state.config.safraAtual || (App.calc.safras()[0] || ''),
        total: U.sum(itens, 'valorTotal')
      },
      itens: itens,
      avisos: ['Dados extraídos por IA. Confira todos os itens, embalagens e contagem de sementes antes de confirmar.']
    };
  };

  /* ---------------- Resumo WhatsApp de operação ---------------- */
  P.resumoOperacao = function (op) {
    const c = App.calc.cultivo(op.cultivoId);
    const talhao = c ? App.calc.talhao(c.talhaoId) : null;
    const linhas = [];
    linhas.push('*' + (op.tipo || 'Operação') + ' — ' + (talhao ? talhao.nome : 'Talhão') + '*');
    if (c) linhas.push('🌱 ' + c.cultura + ' · Safra ' + c.safra);
    linhas.push('📅 ' + U.fmtDate(op.data) + ' · 📐 ' + U.fmt(op.areaAplicada, 2) + ' ha');
    linhas.push('');
    (op.produtos || []).forEach(function (p) {
      const base = U.num(p.qtdBase || p.qtd);
      const area = U.num(op.areaAplicada);
      const baseUnit = p.baseUnidade || p.unidade || 'un';
      const doseTxt = P.fmtDoseHa(base, area, baseUnit);
      if (baseUnit === 'sem') {
        linhas.push('• ' + p.nome + ': ' + P.fmtSementes(base) + ' (' + doseTxt + ')');
      } else {
        linhas.push('• ' + p.nome + ': ' + U.fmtQty(p.qtd) + ' ' + U.unitLabel(p.unidade) + ' (' + doseTxt + ')');
      }
    });
    linhas.push('');
    linhas.push('💰 Custo insumos: ' + U.brl(op.custoInsumos || 0));
    if (op.obs) linhas.push('📝 ' + op.obs);
    return linhas.join('\n');
  };
})();
