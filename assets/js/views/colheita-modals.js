/* ==========================================================================
   AgroGestao — Modais de Colheita e Faturamento (com leitura IA de Romaneio)
   ========================================================================== */
(function () {
  'use strict';

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function num(v) {
    if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
    if (!v) return 0;
    var s = String(v).trim().replace(/[^\d.,-]/g, '');
    if (s.indexOf(',') >= 0 && s.indexOf('.') >= 0) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else if (s.indexOf(',') >= 0) {
      s = s.replace(',', '.');
    }
    var n = parseFloat(s);
    return Number.isFinite(n) ? n : 0;
  }

  function fmtNum(v, dec) {
    var d = dec == null ? 2 : dec;
    var n = Number(v) || 0;
    return n.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
  }

  function fmtMoney(v) {
    return (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  }

  function normCult(c) {
    var s = String(c || '').toLowerCase();
    if (s.indexOf('milho') >= 0) return 'Milho';
    if (s.indexOf('trigo') >= 0) return 'Trigo';
    return 'Soja';
  }

  var PONTOS_CULTURA = {
    Soja: [
      { key: 'umidade', label: 'Umidade', unit: '%' },
      { key: 'impureza', label: 'Impureza', unit: '%' },
      { key: 'avariado', label: 'Avariado', unit: '%' },
      { key: 'esverdeados', label: 'Grãos Esverdeados', unit: '%' },
      { key: 'intacta', label: 'Intacta Decla', unit: '%' }
    ],
    Milho: [
      { key: 'umidade', label: 'Umidade', unit: '%' },
      { key: 'impureza', label: 'Impureza', unit: '%' },
      { key: 'ardido', label: 'Ardido', unit: '%' },
      { key: 'taxaOp', label: 'Taxa Operacional', unit: '%' },
      { key: 'secagem', label: 'Secagem', unit: '%' }
    ],
    Trigo: [
      { key: 'umidade', label: 'Umidade', unit: '%' },
      { key: 'impureza', label: 'Impureza', unit: '%' },
      { key: 'ph', label: 'PH', unit: '' },
      { key: 'triguilho', label: 'Triguilho', unit: '%' },
      { key: 'germinado', label: 'Germinado', unit: '%' },
      { key: 'esverdeados', label: 'Grãos Esverdeados', unit: '%' },
      { key: 'taxaOp', label: 'Taxa Operacional', unit: '%' },
      { key: 'secagem', label: 'Secagem', unit: '%' }
    ]
  };

  function getApiKey() {
    var st = (window.App && App.state) || {};
    var cfg = st.config || {};
    var k = cfg.geminiKey || cfg.apiKeyGemini || cfg.apiKey || cfg.geminiApiKey || cfg.chaveGemini || '';
    if (!k) {
      try {
        var raw = localStorage.getItem('agro_state') || localStorage.getItem('agrogestao_state');
        if (raw) {
          var parsed = JSON.parse(raw);
          var c2 = parsed.config || {};
          k = c2.geminiKey || c2.apiKeyGemini || c2.apiKey || c2.geminiApiKey || '';
        }
      } catch (e) {}
    }
    return String(k || '').trim();
  }

  function showCenterLoader(msg) {
    var old = document.getElementById('agroCenterLoader');
    if (old) old.remove();
    var el = document.createElement('div');
    el.id = 'agroCenterLoader';
    el.style.cssText = [
      'position:fixed',
      'inset:0',
      'z-index:2147483647',
      'background:rgba(6,37,27,0.68)',
      'backdrop-filter:blur(4px)',
      'display:flex',
      'align-items:center',
      'justify-content:center',
      'padding:16px'
    ].join(';');
    el.innerHTML =
      '<div style="background:#ffffff;border-radius:16px;padding:24px 32px;max-width:340px;width:100%;text-align:center;box-shadow:0 24px 50px rgba(0,0,0,0.35);border:1px solid #e2e8f0">' +
        '<div style="width:42px;height:42px;margin:0 auto 14px;border:4px solid #dcfce7;border-top-color:#15803d;border-radius:50%;animation:agroSpin .8s linear infinite"></div>' +
        '<div style="font-weight:700;font-size:15px;color:#0f172a;margin-bottom:4px">' + esc(msg || 'Lendo romaneio com IA…') + '</div>' +
        '<div style="font-size:12.5px;color:#64748b">Aguarde um instante.</div>' +
      '</div>' +
      '<style>@keyframes agroSpin{to{transform:rotate(360deg)}}</style>';
    document.body.appendChild(el);
  }

  function hideCenterLoader() {
    var el = document.getElementById('agroCenterLoader');
    if (el) el.remove();
    var ov = document.getElementById('loadingOverlay');
    if (ov) ov.classList.add('hidden');
  }

  function toast(msg, type) {
    if (window.App && typeof App.toast === 'function') {
      App.toast(msg, type);
      return;
    }
    var root = document.getElementById('toastRoot');
    if (!root) return;
    var item = document.createElement('div');
    item.className = 'toast ' + (type === 'error' ? 'toast-error' : 'toast-success');
    item.textContent = msg;
    root.appendChild(item);
    setTimeout(function () { item.remove(); }, 4500);
  }

  function redimensionarImagem(file) {
    return new Promise(function (resolve, reject) {
      if (file.type === 'application/pdf') {
        var rPdf = new FileReader();
        rPdf.onload = function () {
          resolve({ mimeType: 'application/pdf', base64: String(rPdf.result).split(',')[1] });
        };
        rPdf.onerror = reject;
        rPdf.readAsDataURL(file);
        return;
      }
      var reader = new FileReader();
      reader.onload = function (ev) {
        var img = new Image();
        img.onload = function () {
          var maxSide = 1400;
          var w = img.width;
          var h = img.height;
          if (w > maxSide || h > maxSide) {
            if (w > h) { h = Math.round(h * maxSide / w); w = maxSide; }
            else { w = Math.round(w * maxSide / h); h = maxSide; }
          }
          var canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          var ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          var dataUrl = canvas.toDataURL('image/jpeg', 0.85);
          resolve({ mimeType: 'image/jpeg', base64: dataUrl.split(',')[1] });
        };
        img.onerror = function () {
          resolve({ mimeType: file.type || 'image/jpeg', base64: String(ev.target.result).split(',')[1] });
        };
        img.src = ev.target.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  function sleep(ms) {
    return new Promise(function (r) { setTimeout(r, ms); });
  }

  async function lerRomaneioGemini(file) {
    var apiKey = getApiKey();
    if (!apiKey) throw new Error('Chave API do Gemini não configurada em Configurações.');

    var imgData = await redimensionarImagem(file);
    var cfg = (window.App && App.state && App.state.config) || {};
    var preferred = String(cfg.geminiModel || '').trim();

    var modelos = [];
    if (preferred && preferred.indexOf('2.0') < 0) modelos.push(preferred);
    ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-3-flash-preview'].forEach(function (m) {
      if (modelos.indexOf(m) < 0) modelos.push(m);
    });

    var prompt = [
      'Analise esta imagem de romaneio / ticket de balança agrícola e retorne APENAS um JSON válido (sem markdown).',
      'Ignore completamente dados do motorista ou placa.',
      'Use exatamente estas chaves:',
      '{',
      '  "data": "YYYY-MM-DD",',
      '  "romaneio": "numero do romaneio",',
      '  "local": "nome da cooperativa/armazem (ex: Camera)",',
      '  "cultura": "Soja" ou "Milho" ou "Trigo",',
      '  "pesoCarga": numero (PS LIQUIDO antes dos descontos de classificacao, em kg),',
      '  "pesoFinal": numero (PESO FINAL liquido apos descontos, em kg),',
      '  "descontoTotal": numero (soma dos descontos em kg),',
      '  "pontos": {',
      '    "umidade": { "resul": num, "desc": num, "peso": num },',
      '    "impureza": { "resul": num, "desc": num, "peso": num },',
      '    "avariado": { "resul": num, "desc": num, "peso": num },',
      '    "esverdeados": { "resul": num, "desc": num, "peso": num },',
      '    "intacta": { "resul": num, "desc": num, "peso": num },',
      '    "ardido": { "resul": num, "desc": num, "peso": num },',
      '    "ph": { "resul": num, "desc": num, "peso": num },',
      '    "triguilho": { "resul": num, "desc": num, "peso": num },',
      '    "germinado": { "resul": num, "desc": num, "peso": num },',
      '    "taxaOp": { "resul": num, "desc": num, "peso": num },',
      '    "secagem": { "resul": num, "desc": num, "peso": num }',
      '  }',
      '}'
    ].join('\n');

    var body = {
      contents: [{
        parts: [
          { text: prompt },
          { inline_data: { mime_type: imgData.mimeType, data: imgData.base64 } }
        ]
      }],
      generationConfig: { temperature: 0.1 }
    };

    var ultimoErro = '';
    for (var i = 0; i < modelos.length; i++) {
      var modelo = modelos[i];
      for (var tentativa = 1; tentativa <= 2; tentativa++) {
        var ctrl = new AbortController();
        var timer = setTimeout(function () { ctrl.abort(); }, 25000);
        try {
          var url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(modelo) + ':generateContent?key=' + encodeURIComponent(apiKey);
          var resp = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
            signal: ctrl.signal
          });
          clearTimeout(timer);
          if (!resp.ok) {
            var errTxt = await resp.text();
            ultimoErro = modelo + ' (' + resp.status + ')';
            if (resp.status === 503 || resp.status === 429) {
              await sleep(1200 * tentativa);
              continue;
            }
            break;
          }
          var json = await resp.json();
          var rawText = (json.candidates && json.candidates[0] && json.candidates[0].content && json.candidates[0].content.parts && json.candidates[0].content.parts[0] && json.candidates[0].content.parts[0].text) || '';
          var cleaned = rawText.replace(/```json/gi, '').replace(/```/g, '').trim();
          var mObj = cleaned.match(/\{[\s\S]*\}/);
          if (!mObj) throw new Error('Resposta da IA sem JSON válido.');
          return JSON.parse(mObj[0]);
        } catch (err) {
          clearTimeout(timer);
          ultimoErro = err && err.name === 'AbortError' ? (modelo + ' (tempo esgotado)') : (err.message || String(err));
          await sleep(800);
        }
      }
    }
    throw new Error('Servidores da IA ocupados no momento (' + ultimoErro + '). Tente novamente em alguns segundos.');
  }

  function closeModal() {
    var root = document.getElementById('modalRoot');
    if (root) root.innerHTML = '';
  }

  function openModalHtml(innerHtml) {
    var root = document.getElementById('modalRoot');
    if (!root) return;
    root.innerHTML =
      '<div class="modal-backdrop" id="agroColModalBackdrop" style="position:fixed;inset:0;z-index:9990;background:rgba(15,23,42,0.55);display:flex;align-items:center;justify-content:center;padding:12px;overflow-y:auto">' +
        '<div class="modal-card" style="background:#fff;border-radius:16px;max-width:680px;width:100%;padding:20px;box-shadow:0 20px 45px rgba(0,0,0,0.25);max-height:94vh;overflow-y:auto">' +
          innerHtml +
        '</div>' +
      '</div>';
    var bd = document.getElementById('agroColModalBackdrop');
    if (bd) {
      bd.addEventListener('click', function (e) {
        if (e.target === bd) closeModal();
      });
    }
  }

  function abrirColheita(editId) {
    var st = App.state || {};
    var cultivos = st.cultivos || [];
    var talhoes = st.talhoes || [];
    var colheitas = st.colheitas || [];
    var item = editId ? colheitas.find(function (c) { return c.id === editId; }) : null;

    var hoje = new Date().toISOString().slice(0, 10);
    var filtroCulturaIA = '';
    var mostrarTodosCultivos = false;

    function nomeCultivo(c) {
      var t = talhoes.find(function (x) { return x.id === c.talhaoId; });
      return (c.safra || '') + ' · ' + (t ? t.nome : 'Talhão') + ' · ' + (c.cultura || '') + ' (' + fmtNum(c.areaHa || 0, 2) + ' ha)';
    }

    function getCultivoAtual(id) {
      return cultivos.find(function (c) { return c.id === id; }) || cultivos[0] || null;
    }

    var cultInicial = item ? getCultivoAtual(item.cultivoId) : (cultivos[cultivos.length - 1] || cultivos[0]);
    var culturaAtual = normCult((item && item.cultura) || (cultInicial && cultInicial.cultura) || 'Soja');

    var html =
      '<div style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin-bottom:12px">' +
        '<div>' +
          '<h3 style="margin:0;font-size:18px;font-weight:700;color:#0f172a">' + (item ? 'Editar colheita' : 'Registrar colheita') + '</h3>' +
          '<p style="margin:2px 0 0;font-size:12.5px;color:#64748b">Lance pelo romaneio (IA) ou preencha o peso e descontos.</p>' +
        '</div>' +
        '<div style="display:flex;align-items:center;gap:8px">' +
          '<button type="button" id="btnLerRomaneioIA" class="btn btn-outline btn-sm" style="border-color:#15803d;color:#15803d;font-weight:600">' +
            '<svg class="icon"><use href="#i-camera"/></svg> Ler romaneio (IA)' +
          '</button>' +
          '<button type="button" id="btnFecharColModal" class="icon-btn" aria-label="Fechar"><svg class="icon"><use href="#i-x"/></svg></button>' +
        '</div>' +
      '</div>' +
      '<input type="file" id="inpRomaneioFile" accept="image/*,application/pdf" hidden />' +

      '<div style="margin-bottom:10px">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">' +
          '<label style="font-size:12px;font-weight:600;color:#334155">Cultivo / Talhão</label>' +
          '<button type="button" id="btnToggleTodosCultivos" style="display:none;background:none;border:none;color:#15803d;font-size:11.5px;font-weight:600;cursor:pointer;padding:0">Mostrar todos</button>' +
        '</div>' +
        '<select id="colCultivoId" class="input" style="width:100%"></select>' +
      '</div>' +

      '<div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin-bottom:10px">' +
        '<div><label style="font-size:11.5px;font-weight:600;color:#334155;display:block;margin-bottom:3px">Data</label>' +
          '<input type="date" id="colData" class="input" value="' + esc((item && item.data) || hoje) + '" /></div>' +
        '<div><label style="font-size:11.5px;font-weight:600;color:#334155;display:block;margin-bottom:3px">Nº Romaneio</label>' +
          '<input type="text" id="colRomaneio" class="input" placeholder="Ex.: 0012371" value="' + esc((item && item.romaneio) || '') + '" /></div>' +
        '<div><label style="font-size:11.5px;font-weight:600;color:#334155;display:block;margin-bottom:3px">Local / Armazém</label>' +
          '<input type="text" id="colLocal" class="input" placeholder="Ex.: Camera ou Casa" value="' + esc((item && item.local) || 'Camera') + '" /></div>' +
        '<div><label style="font-size:11.5px;font-weight:600;color:#334155;display:block;margin-bottom:3px">Peso Carga (kg)</label>' +
          '<input type="number" step="1" id="colPesoBruto" class="input" placeholder="Ex.: 8960" value="' + (item ? (item.pesoBruto || item.pesoKg || '') : '') + '" /></div>' +
      '</div>' +

      '<div id="boxMediaCasa" style="display:none;background:#fefce8;border:1px solid #fde047;border-radius:10px;padding:7px 10px;margin-bottom:10px;align-items:center;justify-content:space-between;gap:8px">' +
        '<span id="txtMediaCasa" style="font-size:12px;color:#854d0e"></span>' +
        '<button type="button" id="btnAplicarMediaCasa" class="btn btn-sm" style="background:#ca8a04;color:#fff;font-size:11.5px;padding:4px 10px">Aplicar média</button>' +
      '</div>' +

      '<div style="border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;margin-bottom:10px">' +
        '<div style="display:grid;grid-template-columns:1.6fr 1fr 1fr 1fr;background:#f8fafc;padding:6px 10px;border-bottom:1px solid #e2e8f0;font-size:11px;font-weight:700;color:#475569;text-transform:uppercase">' +
          '<div id="lblClassifCultura">Classificação (' + culturaAtual + ')</div>' +
          '<div style="text-align:center">RESUL.</div>' +
          '<div style="text-align:center">DESC. %</div>' +
          '<div style="text-align:center">PESO (kg)</div>' +
        '</div>' +
        '<div id="tbodyPontosClassif"></div>' +
      '</div>' +

      '<div style="display:grid;grid-template-columns:140px 1fr;gap:8px;margin-bottom:10px">' +
        '<div><label style="font-size:11.5px;font-weight:600;color:#334155;display:block;margin-bottom:3px">Desconto Total (kg)</label>' +
          '<input type="number" step="1" id="colDescTotal" class="input" value="' + (item ? (item.descontoKg || 0) : 0) + '" /></div>' +
        '<div><label style="font-size:11.5px;font-weight:600;color:#334155;display:block;margin-bottom:3px">Observações</label>' +
          '<input type="text" id="colObs" class="input" placeholder="Opcional (talhão, observação...)" value="' + esc((item && item.obs) || '') + '" /></div>' +
      '</div>' +

      '<div style="background:#ecfdf5;border:1px solid #a7f3d0;border-radius:12px;padding:10px 14px;display:flex;justify-content:space-between;align-items:center;margin-bottom:14px">' +
        '<div>' +
          '<div style="font-size:10.5px;font-weight:700;color:#065f46;text-transform:uppercase">PESO FINAL LÍQUIDO</div>' +
          '<div id="resPesoFinal" style="font-size:17px;font-weight:800;color:#064e3b">0 kg · 0,0 sc</div>' +
        '</div>' +
        '<div style="text-align:right">' +
          '<div style="font-size:10.5px;font-weight:700;color:#065f46;text-transform:uppercase">PRODUTIVIDADE DESTA CARGA</div>' +
          '<div id="resProdCarga" style="font-size:17px;font-weight:800;color:#15803d">0,0 sc/ha</div>' +
        '</div>' +
      '</div>' +

      '<div style="display:flex;justify-content:flex-end;gap:8px">' +
        '<button type="button" id="btnCancelColModal" class="btn btn-outline">Cancelar</button>' +
        '<button type="button" id="btnSalvarColheita" class="btn btn-primary">Salvar colheita</button>' +
      '</div>';

    openModalHtml(html);

    var selCultivo = document.getElementById('colCultivoId');
    var btnTodos = document.getElementById('btnToggleTodosCultivos');
    var tbodyPontos = document.getElementById('tbodyPontosClassif');
    var lblClassif = document.getElementById('lblClassifCultura');
    var inpPesoBruto = document.getElementById('colPesoBruto');
    var inpDescTotal = document.getElementById('colDescTotal');
    var inpLocal = document.getElementById('colLocal');

    function popularCultivos(selectIdPreferido) {
      var lista = cultivos.slice();
      if (filtroCulturaIA && !mostrarTodosCultivos) {
        var filtrados = lista.filter(function (c) { return normCult(c.cultura) === filtroCulturaIA; });
        if (filtrados.length > 0) {
          lista = filtrados;
          btnTodos.style.display = 'inline';
          btnTodos.textContent = 'Mostrar todos (' + cultivos.length + ')';
        } else {
          btnTodos.style.display = 'none';
        }
      } else {
        btnTodos.style.display = 'none';
      }
      selCultivo.innerHTML = lista.map(function (c) {
        return '<option value="' + esc(c.id) + '">' + esc(nomeCultivo(c)) + '</option>';
      }).join('');
      if (selectIdPreferido && lista.some(function (c) { return c.id === selectIdPreferido; })) {
        selCultivo.value = selectIdPreferido;
      } else if (lista.length > 0) {
        selCultivo.value = lista[lista.length - 1].id;
      }
    }

    function renderPontos(cult, pontosSalvos) {
      culturaAtual = normCult(cult);
      lblClassif.textContent = 'Classificação (' + culturaAtual + ')';
      var defs = PONTOS_CULTURA[culturaAtual] || PONTOS_CULTURA.Soja;
      var ps = pontosSalvos || (item && item.pontos) || {};
      tbodyPontos.innerHTML = defs.map(function (p, idx) {
        var d = ps[p.key] || {};
        var bg = idx % 2 === 1 ? 'background:#fafafa;' : '';
        return (
          '<div style="display:grid;grid-template-columns:1.6fr 1fr 1fr 1fr;align-items:center;padding:5px 10px;border-bottom:1px solid #f1f5f9;' + bg + '">' +
            '<div style="font-size:12.5px;font-weight:600;color:#1e293b">' + esc(p.label) + (p.unit ? ' <span style="color:#94a3b8;font-weight:400">(' + p.unit + ')</span>' : '') + '</div>' +
            '<div style="padding:0 3px"><input type="number" step="0.01" data-ponto-key="' + p.key + '" data-ponto-col="resul" class="input" style="padding:4px 6px;font-size:12px;text-align:right;height:30px" value="' + (d.resul != null ? d.resul : '') + '" placeholder="0,00" /></div>' +
            '<div style="padding:0 3px"><input type="number" step="0.01" data-ponto-key="' + p.key + '" data-ponto-col="desc" class="input" style="padding:4px 6px;font-size:12px;text-align:right;height:30px" value="' + (d.desc != null ? d.desc : '') + '" placeholder="0,00" /></div>' +
            '<div style="padding:0 3px"><input type="number" step="1" data-ponto-key="' + p.key + '" data-ponto-col="peso" class="input inp-ponto-peso" style="padding:4px 6px;font-size:12px;text-align:right;height:30px" value="' + (d.peso != null ? d.peso : '') + '" placeholder="0" /></div>' +
          '</div>'
        );
      }).join('');

      tbodyPontos.querySelectorAll('.inp-ponto-peso').forEach(function (el) {
        el.addEventListener('input', function () {
          var soma = 0;
          tbodyPontos.querySelectorAll('.inp-ponto-peso').forEach(function (pEl) {
            soma += num(pEl.value);
          });
          inpDescTotal.value = Math.round(soma);
          recalcular();
        });
      });
    }

    function verificarMediaCasa() {
      var box = document.getElementById('boxMediaCasa');
      var txt = document.getElementById('txtMediaCasa');
      var loc = String(inpLocal.value || '').trim().toLowerCase();
      var cultObj = getCultivoAtual(selCultivo.value);
      if (!cultObj || loc !== 'casa') {
        box.style.display = 'none';
        return;
      }
      var entregas = colheitas.filter(function (c) {
        return c.id !== editId && c.cultivoId === cultObj.id && String(c.local || '').toLowerCase() !== 'casa' && (c.pesoBruto || c.pesoKg) > 0;
      });
      if (entregas.length === 0) {
        box.style.display = 'none';
        return;
      }
      var totBruto = entregas.reduce(function (a, b) { return a + num(b.pesoBruto || b.pesoKg); }, 0);
      var totDesc = entregas.reduce(function (a, b) { return a + num(b.descontoKg); }, 0);
      var pct = totBruto > 0 ? (totDesc / totBruto) * 100 : 0;
      box.style.display = 'flex';
      box.dataset.pct = String(pct);
      txt.textContent = 'Média de desconto das ' + entregas.length + ' carga(s) entregue(s): ' + fmtNum(pct, 2) + '%';
    }

    function recalcular() {
      var bruto = num(inpPesoBruto.value);
      var desc = num(inpDescTotal.value);
      var liq = Math.max(0, bruto - desc);
      var sacas = liq / 60;
      var cultObj = getCultivoAtual(selCultivo.value);
      var area = cultObj ? num(cultObj.areaHa) : 0;
      var prod = area > 0 ? (sacas / area) : 0;
      document.getElementById('resPesoFinal').textContent = fmtNum(liq, 0) + ' kg · ' + fmtNum(sacas, 1) + ' sc';
      document.getElementById('resProdCarga').textContent = fmtNum(prod, 1) + ' sc/ha';
      verificarMediaCasa();
    }

    popularCultivos(item ? item.cultivoId : (cultInicial && cultInicial.id));
    renderPontos(culturaAtual, item && item.pontos);
    recalcular();

    selCultivo.addEventListener('change', function () {
      var c = getCultivoAtual(selCultivo.value);
      if (c) renderPontos(c.cultura, null);
      recalcular();
    });

    btnTodos.addEventListener('click', function () {
      mostrarTodosCultivos = true;
      popularCultivos(selCultivo.value);
    });

    inpPesoBruto.addEventListener('input', recalcular);
    inpDescTotal.addEventListener('input', recalcular);
    inpLocal.addEventListener('input', recalcular);

    document.getElementById('btnAplicarMediaCasa').addEventListener('click', function () {
      var pct = num(document.getElementById('boxMediaCasa').dataset.pct);
      var bruto = num(inpPesoBruto.value);
      inpDescTotal.value = Math.round(bruto * (pct / 100));
      recalcular();
    });

    document.getElementById('btnFecharColModal').addEventListener('click', closeModal);
    document.getElementById('btnCancelColModal').addEventListener('click', closeModal);

    var btnIA = document.getElementById('btnLerRomaneioIA');
    var inpFile = document.getElementById('inpRomaneioFile');
    btnIA.addEventListener('click', function () {
      inpFile.value = '';
      inpFile.click();
    });

    inpFile.addEventListener('change', async function () {
      var f = inpFile.files && inpFile.files[0];
      if (!f) return;
      showCenterLoader('Lendo romaneio com IA…');
      try {
        var dados = await lerRomaneioGemini(f);
        if (dados.data) document.getElementById('colData').value = dados.data;
        if (dados.romaneio) document.getElementById('colRomaneio').value = dados.romaneio;
        if (dados.local) document.getElementById('colLocal').value = dados.local;

        var cultLida = normCult(dados.cultura || culturaAtual);
        filtroCulturaIA = cultLida;
        mostrarTodosCultivos = false;
        popularCultivos();
        renderPontos(cultLida, dados.pontos || {});

        var bruto = num(dados.pesoCarga || dados.pesoBruto || dados.psLiquido);
        if (bruto > 0) inpPesoBruto.value = Math.round(bruto);

        var somaPontos = 0;
        tbodyPontos.querySelectorAll('.inp-ponto-peso').forEach(function (el) {
          somaPontos += num(el.value);
        });
        var descFinal = somaPontos > 0 ? somaPontos : num(dados.descontoTotal || (bruto > 0 && num(dados.pesoFinal) > 0 ? bruto - num(dados.pesoFinal) : 0));
        inpDescTotal.value = Math.round(descFinal);

        recalcular();
        toast('Romaneio de ' + cultLida + ' lido com sucesso!', 'success');
      } catch (err) {
        toast(err.message || 'Não foi possível ler o romaneio.', 'error');
      } finally {
        hideCenterLoader();
      }
    });

    document.getElementById('btnSalvarColheita').addEventListener('click', function () {
      var cultObj = getCultivoAtual(selCultivo.value);
      var bruto = num(inpPesoBruto.value);
      if (!cultObj || bruto <= 0) {
        toast('Informe o cultivo e o peso da carga (kg).', 'error');
        return;
      }
      var desc = num(inpDescTotal.value);
      var liq = Math.max(0, bruto - desc);
      var sacas = liq / 60;
      var pontosObj = {};
      tbodyPontos.querySelectorAll('[data-ponto-key]').forEach(function (el) {
        var k = el.dataset.pontoKey;
        var col = el.dataset.pontoCol;
        if (!pontosObj[k]) pontosObj[k] = {};
        pontosObj[k][col] = el.value === '' ? null : num(el.value);
      });

      var reg = {
        id: item ? item.id : ('col_' + Date.now()),
        cultivoId: cultObj.id,
        safra: cultObj.safra,
        cultura: cultObj.cultura,
        data: document.getElementById('colData').value || hoje,
        romaneio: document.getElementById('colRomaneio').value.trim(),
        local: document.getElementById('colLocal').value.trim() || 'Camera',
        pesoBruto: bruto,
        descontoKg: desc,
        pesoLiquido: liq,
        sacasLiquidas: Number(sacas.toFixed(2)),
        umidade: pontosObj.umidade ? num(pontosObj.umidade.resul) : 0,
        impureza: pontosObj.impureza ? num(pontosObj.impureza.resul) : 0,
        ph: pontosObj.ph ? num(pontosObj.ph.resul) : 0,
        pontos: pontosObj,
        obs: document.getElementById('colObs').value.trim()
      };

      if (item) {
        var idx = App.state.colheitas.findIndex(function (x) { return x.id === item.id; });
        if (idx >= 0) App.state.colheitas[idx] = reg;
      } else {
        App.state.colheitas.push(reg);
      }

      if (typeof App.save === 'function') App.save();
      closeModal();
      toast('Colheita salva com sucesso!', 'success');
      if (typeof App.render === 'function') App.render();
    });
  }

  function abrirObsFaturamento(r) {
    var obs = String((r && (r.obs || r.observacao)) || '').trim() || 'Nenhuma observação registrada.';
    var html =
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">' +
        '<div>' +
          '<h3 style="margin:0;font-size:16px;font-weight:700;color:#0f172a">Destino / Observação do faturamento</h3>' +
          '<div style="font-size:12px;color:#64748b">' + esc(r.cultura || '') + ' · ' + esc(r.local || '') + ' · ' + fmtNum(r.sacas || 0, 1) + ' sc (' + fmtMoney(r.valorLiquido || 0) + ')</div>' +
        '</div>' +
        '<button type="button" id="btnFecharObsFat" class="icon-btn"><svg class="icon"><use href="#i-x"/></svg></button>' +
      '</div>' +
      '<div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:14px;font-size:13.5px;color:#1e293b;line-height:1.5;white-space:pre-wrap;margin-bottom:14px">' + esc(obs) + '</div>' +
      '<div style="display:flex;justify-content:flex-end">' +
        '<button type="button" id="btnOkObsFat" class="btn btn-primary">Fechar</button>' +
      '</div>';
    openModalHtml(html);
    document.getElementById('btnFecharObsFat').addEventListener('click', closeModal);
    document.getElementById('btnOkObsFat').addEventListener('click', closeModal);
  }

  function coletarCulturasDisponiveis(st) {
    var set = {};
    ['Soja', 'Milho', 'Trigo'].forEach(function (c) { set[c] = true; });
    (st.cultivos || []).forEach(function (c) {
      var nome = String((c && c.cultura) || '').trim();
      if (nome) set[nome] = true;
    });
    (st.colheitas || []).forEach(function (h) {
      var nome = String((h && h.cultura) || '').trim();
      if (nome) set[nome] = true;
    });
    (st.retiradas || []).concat(st.vendas || []).forEach(function (r) {
      var nome = String((r && r.cultura) || '').trim();
      if (nome) set[nome] = true;
    });
    return Object.keys(set);
  }

  function listarOpcoesSafraCultivo(st, talhoes) {
    var cultivos = st.cultivos || [];
    var colheitas = st.colheitas || [];
    var opts = [];
    var seen = {};

    cultivos.forEach(function (c) {
      var safra = String((c && c.safra) || '').trim();
      var cult = String((c && c.cultura) || '').trim();
      var talhao = (talhoes || []).find(function (t) { return t.id === c.talhaoId; });
      var tNome = talhao ? talhao.nome : 'Talhão';
      var area = num(c.area || c.areaHa);
      var key = safra + '||' + cult + '||' + tNome;
      if (!seen[key]) {
        seen[key] = true;
        opts.push({
          safra: safra,
          cultura: cult,
          label: (tNome || 'Talhão') + (cult ? ' · ' + cult : '') + (safra ? ' · ' + safra : '') + (area > 0 ? ' (' + fmtNum(area, 1) + ' ha)' : '')
        });
      }
    });

    colheitas.forEach(function (h) {
      var safra = String((h && h.safra) || '').trim();
      var cult = String((h && h.cultura) || '').trim();
      var local = String((h && h.local) || '').trim();
      var key = safra + '||' + cult + '||' + local;
      if ((safra || cult) && !seen[key]) {
        seen[key] = true;
        opts.push({
          safra: safra,
          cultura: cult,
          label: (cult || 'Cultura') + (safra ? ' · Safra ' + safra : '') + (local ? ' · ' + local : '')
        });
      }
    });

    return opts;
  }

  function abrirObsFaturamento(r) {
    var obs = String((r && (r.obs || r.observacao)) || '').trim() || 'Nenhuma observação registrada.';
    var html =
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">' +
        '<div>' +
          '<h3 style="margin:0;font-size:16px;font-weight:700;color:#0f172a">Destino / Observação do faturamento</h3>' +
          '<div style="font-size:12px;color:#64748b">' + esc(r.cultura || '') + (r.safra ? ' · Safra ' + esc(r.safra) : '') + ' · ' + esc(r.local || '') + ' · ' + fmtNum(r.sacas || 0, 1) + ' sc (' + fmtMoney(r.valorLiquido || 0) + ')</div>' +
        '</div>' +
        '<button type="button" id="btnFecharObsFat" class="icon-btn"><svg class="icon"><use href="#i-x"/></svg></button>' +
      '</div>' +
      '<div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:14px;font-size:13.5px;color:#1e293b;line-height:1.5;white-space:pre-wrap;margin-bottom:14px">' + esc(obs) + '</div>' +
      '<div style="display:flex;justify-content:flex-end">' +
        '<button type="button" id="btnOkObsFat" class="btn btn-primary">Fechar</button>' +
      '</div>';
    openModalHtml(html);
    document.getElementById('btnFecharObsFat').addEventListener('click', closeModal);
    document.getElementById('btnOkObsFat').addEventListener('click', closeModal);
  }

  function abrirFaturamento(editId, preset) {
    var st = App.state || {};
    var cultivos = st.cultivos || [];
    var talhoes = st.talhoes || [];
    var retiradas = st.retiradas || [];
    var vendas = st.vendas || [];
    var item = editId ? (retiradas.find(function (v) { return v.id === editId; }) || vendas.find(function (v) { return v.id === editId; })) : null;
    var hoje = new Date().toISOString().slice(0, 10);

    var culturasOpts = coletarCulturasDisponiveis(st);
    var origemOpts = listarOpcoesSafraCultivo(st, talhoes);

    var safraInit = (item && item.safra) || (preset && preset.safra) || (cultivos[cultivos.length - 1] && cultivos[cultivos.length - 1].safra) || '';
    var cultInit = (item && item.cultura) || (preset && preset.cultura) || (cultivos[cultivos.length - 1] && cultivos[cultivos.length - 1].cultura) || culturasOpts[0] || 'Soja';
    if (cultInit && culturasOpts.indexOf(cultInit) < 0) culturasOpts.push(cultInit);
    var localInit = (item && item.local) || (preset && preset.local) || '';
    var fnInit = item ? (item.funruralPct != null ? item.funruralPct : (item.funrural != null && item.funrural <= 10 ? item.funrural : 1.5)) : 1.5;
    var obsInit = (item && (item.obs || item.observacao)) || '';
    var notaUrlInit = (item && item.notaUrl) || '';
    var qtdKgInit = item ? (item.quantidadeKg != null ? item.quantidadeKg : (num(item.sacas) > 0 ? Number((num(item.sacas) * 60).toFixed(2)) : '')) : '';

    var locaisHistSet = {};
    (st.colheitas || []).forEach(function (h) {
      var l = String((h && h.local) || '').trim();
      if (l) locaisHistSet[l] = true;
    });
    retiradas.concat(vendas).forEach(function (r) {
      var l = String((r && r.local) || '').trim();
      if (l) locaisHistSet[l] = true;
    });
    var locaisHist = Object.keys(locaisHistSet).sort(function (a, b) { return a.localeCompare(b, 'pt-BR'); });
    var datalistLocaisHtml = '<datalist id="listaLocaisHistorico">' +
      locaisHist.map(function (l) { return '<option value="' + esc(l) + '"></option>'; }).join('') +
    '</datalist>';

    var origemHtml = origemOpts.length
      ? '<div style="margin-bottom:10px">' +
          '<label style="font-size:11.5px;font-weight:600;color:#334155;display:block;margin-bottom:3px">Puxar safra e cultura da lavoura / colheita</label>' +
          '<select id="fatOrigemSafra" class="input" style="width:100%">' +
            '<option value="">— Selecionar cultivo / colheita de origem —</option>' +
            origemOpts.map(function (o, idx) {
              var sel = (o.safra === safraInit && o.cultura === cultInit) ? ' selected' : '';
              return '<option value="' + idx + '"' + sel + '>' + esc(o.label) + '</option>';
            }).join('') +
          '</select>' +
        '</div>'
      : '';

    var html =
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">' +
        '<h3 style="margin:0;font-size:18px;font-weight:700">' + (item ? 'Editar faturamento' : 'Faturar retirada de grãos') + '</h3>' +
        '<button type="button" id="btnFecharFatModal" class="icon-btn"><svg class="icon"><use href="#i-x"/></svg></button>' +
      '</div>' +
      origemHtml +
      datalistLocaisHtml +
      '<div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin-bottom:10px">' +
        '<div><label style="font-size:11.5px;font-weight:600">Data</label><input type="date" id="fatData" class="input" value="' + esc((item && item.data) || hoje) + '" /></div>' +
        '<div><label style="font-size:11.5px;font-weight:600">Safra do grão</label><input type="text" id="fatSafra" class="input" placeholder="Ex.: 2024 ou 2024/2025" value="' + esc(safraInit) + '" /></div>' +
        '<div><label style="font-size:11.5px;font-weight:600">Cultura</label><select id="fatCultura" class="input">' +
          culturasOpts.map(function (c) {
            return '<option value="' + esc(c) + '"' + (cultInit === c ? ' selected' : '') + '>' + esc(c) + '</option>';
          }).join('') +
        '</select></div>' +
        '<div><label style="font-size:11.5px;font-weight:600">Local</label><input type="text" id="fatLocal" class="input" list="listaLocaisHistorico" placeholder="Digite o local" value="' + esc(localInit) + '" /></div>' +
      '</div>' +
      '<div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin-bottom:10px">' +
        '<div><label style="font-size:11.5px;font-weight:600">Quantidade (Kg)</label><input type="number" step="0.01" id="fatQtdKg" class="input" placeholder="Ex.: 6000" value="' + esc(qtdKgInit) + '" /></div>' +
        '<div><label style="font-size:11.5px;font-weight:600">Sacas (60 kg)</label><input type="number" step="0.01" id="fatSacas" class="input" readonly style="background:#f8fafc;color:#0f172a;font-weight:600" value="' + (item ? item.sacas : '') + '" /></div>' +
        '<div><label style="font-size:11.5px;font-weight:600">Cotação (R$/sc)</label><input type="number" step="0.01" id="fatPreco" class="input" value="' + (item ? (item.precoSaca || item.cotacao) : '') + '" /></div>' +
        '<div><label style="font-size:11.5px;font-weight:600">Funrural (%)</label><input type="number" step="0.1" id="fatFunrural" class="input" value="' + fnInit + '" /></div>' +
      '</div>' +
      '<div style="display:flex;align-items:flex-end;gap:10px;margin-bottom:12px">' +
        '<div style="flex:0 0 auto">' +
          '<label style="font-size:11.5px;font-weight:600;display:block;margin-bottom:3px">&nbsp;</label>' +
          '<button type="button" id="btnSuaNotaFatura" class="btn btn-outline" style="white-space:nowrap;height:38px;padding:0 12px;font-size:12.5px">Sua nota de fatura</button>' +
          '<input type="hidden" id="fatNotaUrl" value="' + esc(notaUrlInit) + '" />' +
        '</div>' +
        '<div style="flex:1 1 auto">' +
          '<label style="font-size:11.5px;font-weight:600;display:block;margin-bottom:3px">Observação / Destino do recurso (opcional)</label>' +
          '<input type="text" id="fatObs" class="input" placeholder="Ex.: Pagamento adubo, parcela maquinário, custeio..." value="' + esc(obsInit) + '" />' +
        '</div>' +
      '</div>' +
      '<div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:10px 14px;display:flex;justify-content:space-between;margin-bottom:14px">' +
        '<div><div style="font-size:11px;color:#64748b">BRUTO</div><strong id="fatResBruto">R$ 0,00</strong></div>' +
        '<div><div style="font-size:11px;color:#64748b">FUNRURAL</div><strong id="fatResFun">R$ 0,00</strong></div>' +
        '<div><div style="font-size:11px;color:#065f46">LÍQUIDO A RECEBER</div><strong id="fatResLiq" style="color:#15803d">R$ 0,00</strong></div>' +
      '</div>' +
      '<div style="display:flex;justify-content:flex-end;gap:8px">' +
        '<button type="button" id="btnCancelFat" class="btn btn-outline">Cancelar</button>' +
        '<button type="button" id="btnSaveFat" class="btn btn-primary">Salvar faturamento</button>' +
      '</div>';

    openModalHtml(html);

    var selOrigem = document.getElementById('fatOrigemSafra');
    var inpSafra = document.getElementById('fatSafra');
    var selCult = document.getElementById('fatCultura');

    if (selOrigem) {
      selOrigem.addEventListener('change', function () {
        var idxSel = parseInt(selOrigem.value, 10);
        if (!isNaN(idxSel) && origemOpts[idxSel]) {
          var chosen = origemOpts[idxSel];
          if (chosen.safra) inpSafra.value = chosen.safra;
          if (chosen.cultura) {
            if (culturasOpts.indexOf(chosen.cultura) < 0) {
              culturasOpts.push(chosen.cultura);
              var optEl = document.createElement('option');
              optEl.value = chosen.cultura;
              optEl.textContent = chosen.cultura;
              selCult.appendChild(optEl);
            }
            selCult.value = chosen.cultura;
          }
        }
      });
    }

    function calcFat() {
      var kg = num(document.getElementById('fatQtdKg').value);
      var sc = kg > 0 ? (kg / 60) : 0;
      document.getElementById('fatSacas').value = kg > 0 ? sc.toFixed(2) : '';
      var pr = num(document.getElementById('fatPreco').value);
      var fn = num(document.getElementById('fatFunrural').value);
      var bruto = sc * pr;
      var descFn = bruto * (fn / 100);
      var liq = bruto - descFn;
      document.getElementById('fatResBruto').textContent = fmtMoney(bruto);
      document.getElementById('fatResFun').textContent = fmtMoney(descFn);
      document.getElementById('fatResLiq').textContent = fmtMoney(liq);
    }

    ['fatQtdKg', 'fatPreco', 'fatFunrural'].forEach(function (id) {
      document.getElementById(id).addEventListener('input', calcFat);
    });
    calcFat();

    var btnNota = document.getElementById('btnSuaNotaFatura');
    if (btnNota) {
      btnNota.addEventListener('click', function () {
        var inpUrl = document.getElementById('fatNotaUrl');
        var atual = (inpUrl && inpUrl.value.trim()) || '';
        var boxOld = document.getElementById('agroNotaUrlPopup');
        if (boxOld) boxOld.remove();

        var pop = document.createElement('div');
        pop.id = 'agroNotaUrlPopup';
        pop.style.cssText = 'position:fixed;inset:0;z-index:10010;background:rgba(15,23,42,0.5);display:flex;align-items:center;justify-content:center;padding:12px';
        pop.innerHTML =
          '<div style="background:#fff;border-radius:12px;padding:16px;width:100%;max-width:420px;box-shadow:0 16px 36px rgba(0,0,0,0.28)">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">' +
              '<strong style="font-size:14.5px;color:#0f172a">Sua nota de fatura (NF-e / DANFE)</strong>' +
              '<button type="button" id="btnFecharNotaPop" class="icon-btn"><svg class="icon"><use href="#i-x"/></svg></button>' +
            '</div>' +
            '<input type="url" id="inpNotaPopUrl" class="input" placeholder="Cole aqui o link da NF-e / DANFE" value="' + esc(atual) + '" style="width:100%;margin-bottom:10px" />' +
            '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px">' +
              (atual ? '<a id="linkAbrirNotaPop" href="' + esc(atual) + '" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm">Abrir nota ↗</a>' : '<span></span>') +
              '<div style="display:flex;gap:6px">' +
                '<button type="button" id="btnCancelarNotaPop" class="btn btn-outline btn-sm">Fechar</button>' +
                '<button type="button" id="btnSalvarNotaPop" class="btn btn-primary btn-sm">Salvar link</button>' +
              '</div>' +
            '</div>' +
          '</div>';
        document.body.appendChild(pop);

        var fecharPop = function () { pop.remove(); };
        pop.addEventListener('click', function (e) { if (e.target === pop) fecharPop(); });
        pop.querySelector('#btnFecharNotaPop').addEventListener('click', fecharPop);
        pop.querySelector('#btnCancelarNotaPop').addEventListener('click', fecharPop);
        pop.querySelector('#btnSalvarNotaPop').addEventListener('click', function () {
          var v = pop.querySelector('#inpNotaPopUrl').value.trim();
          if (inpUrl) inpUrl.value = v;
          fecharPop();
        });
      });
    }

    document.getElementById('btnFecharFatModal').addEventListener('click', closeModal);
    document.getElementById('btnCancelFat').addEventListener('click', closeModal);
    document.getElementById('btnSaveFat').addEventListener('click', function () {
      var sc = num(document.getElementById('fatSacas').value);
      var pr = num(document.getElementById('fatPreco').value);
      if (sc <= 0 || pr <= 0) {
        toast('Informe sacas e cotação.', 'error');
        return;
      }
      var fn = num(document.getElementById('fatFunrural').value);
      var bruto = sc * pr;
      var descFn = bruto * (fn / 100);
      var liq = bruto - descFn;
      var reg = {
        id: item ? item.id : ('fat_' + Date.now()),
        data: document.getElementById('fatData').value || hoje,
        safra: inpSafra.value.trim(),
        cultura: selCult.value,
        local: document.getElementById('fatLocal').value.trim(),
        quantidadeKg: num(document.getElementById('fatQtdKg').value),
        sacas: sc,
        precoSaca: pr,
        cotacao: pr,
        funruralPct: fn,
        funrural: fn,
        funruralValor: descFn,
        valorBruto: bruto,
        valorLiquido: liq,
        obs: document.getElementById('fatObs').value.trim(),
        notaUrl: (document.getElementById('fatNotaUrl') && document.getElementById('fatNotaUrl').value.trim()) || '',
        status: (item && item.status) || 'Recebido'
      };

      App.state.retiradas = App.state.retiradas || [];
      App.state.vendas = App.state.vendas || [];
      [App.state.retiradas, App.state.vendas].forEach(function (arr) {
        var i = arr.findIndex(function (x) { return x.id === reg.id; });
        if (i >= 0) arr[i] = reg;
        else arr.push(reg);
      });

      if (typeof App.persist === 'function') App.persist();
      else if (typeof App.save === 'function') App.save();
      closeModal();
      toast('Faturamento salvo!', 'success');
      if (typeof App.refresh === 'function') App.refresh();
      else if (typeof App.render === 'function') App.render();
    });
  }

  window.App = window.App || {};
  App.colheitaModals = {
    abrirColheita: abrirColheita,
    abrirFaturamento: abrirFaturamento,
    abrirObsFaturamento: abrirObsFaturamento
  };
  App.abrirModalColheita = abrirColheita;
  App.abrirModalFaturamento = abrirFaturamento;
})();
