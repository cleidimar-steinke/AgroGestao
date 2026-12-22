(function(){
  const App = window.App = window.App || {};

  function getGeminiKey(){
    const cfg = (App.state && App.state.config) || {};
    const keys = [
      cfg.geminiKey, cfg.apiKeyGemini, cfg.apiKey, cfg.geminiApiKey, cfg.chaveGemini,
      localStorage.getItem('agro_gemini_key'),
      localStorage.getItem('geminiKey'),
      localStorage.getItem('gemini_api_key')
    ];
    for(const k of keys){
      if(k && typeof k === 'string' && k.trim().length > 10) return k.trim();
    }
    return '';
  }

  function getGeminiModel(){
    const cfg = (App.state && App.state.config) || {};
    return (cfg.geminiModel || cfg.modeloGemini || 'gemini-2.5-flash').trim();
  }

  function setLoading(show, text){
    const ov = document.getElementById('loadingOverlay');
    const tx = document.getElementById('loadingText');
    if(tx && text) tx.textContent = text;
    if(ov) ov.classList.toggle('hidden', !show);
  }

  function fileToBase64(file){
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const res = String(reader.result || '');
        const idx = res.indexOf(',');
        resolve(idx >= 0 ? res.slice(idx + 1) : res);
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  async function callGeminiWithFallback(apiKey, preferredModel, base64Data, mimeType, prompt){
    const candidates = [preferredModel, 'gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.0-flash']
      .filter((v, i, a) => v && a.indexOf(v) === i);

    let lastErr = null;
    for(const model of candidates){
      for(let attempt = 0; attempt < 2; attempt++){
        try{
          const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
          const resp = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{
                parts: [
                  { text: prompt },
                  { inline_data: { mime_type: mimeType || 'image/jpeg', data: base64Data } }
                ]
              }],
              generationConfig: {
                temperature: 0.1,
                responseMimeType: 'application/json'
              }
            })
          });

          if(resp.status === 503 || resp.status === 429){
            lastErr = new Error(`Modelo ${model} ocupado (${resp.status})`);
            await new Promise(r => setTimeout(r, 900 * (attempt + 1)));
            continue;
          }
          if(!resp.ok){
            const errTxt = await resp.text();
            throw new Error(`Falha na API Gemini (${resp.status}): ${errTxt.slice(0, 180)}`);
          }

          const json = await resp.json();
          const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text || '';
          const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
          return JSON.parse(cleaned);
        }catch(e){
          lastErr = e;
        }
      }
    }
    throw lastErr || new Error('Não foi possível ler o romaneio com a IA.');
  }

  App.lerRomaneioIA = async function(file, onSuccess){
    const apiKey = getGeminiKey();
    if(!apiKey){
      if(App.toast) App.toast('Configure a chave da API Gemini em Configurações antes de ler romaneios.', 'error');
      return;
    }
    if(!file) return;

    setLoading(true, 'Lendo romaneio com IA…');
    try{
      const b64 = await fileToBase64(file);
      const prompt = [
        'Você é um especialista em romaneios agrícolas brasileiros.',
        'Extraia os dados deste ticket de balança/romaneio de entrega de grãos.',
        'IMPORTANTE: Ignore completamente o campo MOTORISTA.',
        'Identifique a cultura exata em "cultura": "Soja", "Milho" ou "Trigo".',
        'Cada item de classificação no romaneio possui 3 colunas: RESUL. (resul), DESC. % (desc) e PESO descontado em kg (peso).',
        'Retorne EXCLUSIVAMENTE um JSON válido no formato:',
        '{',
        '  "cultura": "Soja" | "Milho" | "Trigo",',
        '  "data": "YYYY-MM-DD",',
        '  "romaneio": "string",',
        '  "local": "string (ex: Camera)",',
        '  "pesoLiquidoCarga": number (PS LIQUIDO antes dos descontos, em kg),',
        '  "pesoFinal": number (PESO FINAL líquido após descontos, em kg),',
        '  "descontoTotalKg": number (soma dos descontos em kg),',
        '  "itens": {',
        '    "umidade": { "resul": number, "desc": number, "peso": number },',
        '    "impureza": { "resul": number, "desc": number, "peso": number },',
        '    "avariado": { "resul": number, "desc": number, "peso": number },',
        '    "esverdeados": { "resul": number, "desc": number, "peso": number },',
        '    "intacta": { "resul": string|number, "desc": number, "peso": number },',
        '    "ardido": { "resul": number, "desc": number, "peso": number },',
        '    "ph": { "resul": number, "desc": number, "peso": number },',
        '    "triguilho": { "resul": number, "desc": number, "peso": number },',
        '    "germinado": { "resul": number, "desc": number, "peso": number },',
        '    "taxaOperacional": { "resul": number, "desc": number, "peso": number },',
        '    "secagem": { "resul": number, "desc": number, "peso": number }',
        '  }',
        '}',
        'Use 0 quando um campo numérico não aparecer ou estiver zerado no ticket.'
      ].join('\n');

      const data = await callGeminiWithFallback(apiKey, getGeminiModel(), b64, file.type, prompt);
      if(typeof onSuccess === 'function') onSuccess(data);
      if(App.toast) App.toast('Romaneio lido com sucesso!', 'success');
    }catch(err){
      console.error(err);
      if(App.toast) App.toast(err.message || 'Erro ao ler romaneio.', 'error');
    }finally{
      setLoading(false);
    }
  };

  App.romaneioIA = App.lerRomaneioIA;
})();
