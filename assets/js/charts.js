/* =========================================================
   AgroGestão — Gráficos em Canvas (sem dependências externas)
   ========================================================= */
(function () {
  'use strict';
  const App = window.App;
  const U = App.util;
  const registry = {};

  const PALETTE = ['#15803d', '#f59e0b', '#0ea5e9', '#84cc16', '#7c3aed', '#dc2626', '#14b8a6', '#ea580c', '#64748b', '#84cc16'];

  function setup(canvas) {
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 10) return null;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.height * dpr);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, rect.width, rect.height);
    return { ctx: ctx, w: rect.width, h: rect.height };
  }

  function roundRect(ctx, x, y, w, h, r) {
    r = Math.min(r, h / 2, w / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function emptyMessage(ctx, w, h, text) {
    ctx.fillStyle = '#94a3b8';
    ctx.font = '500 12px Inter, Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(text || 'Sem dados suficientes para o gráfico.', w / 2, h / 2);
  }

  function truncate(ctx, text, maxWidth) {
    let t = String(text || '');
    if (ctx.measureText(t).width <= maxWidth) return t;
    while (t.length > 2 && ctx.measureText(t + '…').width > maxWidth) t = t.slice(0, -1);
    return t + '…';
  }

  function hbar(id, rows, opts) {
    opts = opts || {};
    const canvas = document.getElementById(id);
    const env = setup(canvas);
    if (!env) return;
    const ctx = env.ctx, w = env.w, h = env.h;
    rows = (rows || []).filter(function (r) { return r && isFinite(r.value); });
    if (!rows.length) return emptyMessage(ctx, w, h, opts.empty);
    const maxVal = Math.max.apply(null, rows.map(function (r) { return Math.max(0, r.value); }).concat([1]));
    const labelW = Math.min(opts.labelWidth || 128, w * 0.38);
    const valueW = Math.min(opts.valueWidth || 92, w * 0.32);
    const left = 4, right = w - 4;
    const plotLeft = left + labelW + 10;
    const plotRight = right - valueW;
    const rowH = (h - 6) / rows.length;
    const barH = Math.max(7, Math.min(opts.maxBarHeight || 24, rowH * 0.52));
    ctx.textBaseline = 'middle';
    rows.forEach(function (r, i) {
      const y = 3 + rowH * i + rowH / 2;
      ctx.font = '600 ' + (rows.length > 7 ? 10 : 11) + 'px Inter, Segoe UI, sans-serif';
      ctx.fillStyle = '#475569';
      ctx.textAlign = 'left';
      ctx.fillText(truncate(ctx, r.label, labelW), left, y);
      const bw = Math.max(2, (Math.max(0, r.value) / maxVal) * (plotRight - plotLeft));
      ctx.fillStyle = '#eef3ec';
      roundRect(ctx, plotLeft, y - barH / 2, Math.max(plotRight - plotLeft, 2), barH, 4);
      ctx.fill();
      const grad = ctx.createLinearGradient(plotLeft, 0, plotLeft + bw, 0);
      const color = r.color || opts.color || '#15803d';
      grad.addColorStop(0, color);
      grad.addColorStop(1, opts.light || color);
      ctx.fillStyle = grad;
      if (bw > 1) {
        roundRect(ctx, plotLeft, y - barH / 2, bw, barH, 4);
        ctx.fill();
      }
      ctx.fillStyle = '#0f241b';
      ctx.font = '700 ' + (rows.length > 7 ? 10 : 11.5) + 'px Inter, Segoe UI, sans-serif';
      ctx.textAlign = 'right';
      const fmt = opts.format || (function (v) { return U.fmt(v, 2); });
      ctx.fillText(fmt(r.value, r), w - 6, y);
    });
  }

  function vbar(id, rows, opts) {
    opts = opts || {};
    const canvas = document.getElementById(id);
    const env = setup(canvas);
    if (!env) return;
    const ctx = env.ctx, w = env.w, h = env.h;
    rows = (rows || []).filter(function (r) { return r && isFinite(r.value); });
    if (!rows.length) return emptyMessage(ctx, w, h, opts.empty);
    const pad = { top: 24, right: 10, bottom: 34, left: 44 };
    const plotW = w - pad.left - pad.right;
    const plotH = h - pad.top - pad.bottom;
    if (plotW < 20 || plotH < 20) return;
    const maxVal = Math.max.apply(null, rows.map(function (r) { return Math.max(0, r.value); }).concat([1]));
    const niceMax = maxVal === 0 ? 1 : maxVal * 1.1;
    ctx.strokeStyle = '#eef3ec';
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px Inter, Segoe UI, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let i = 0; i <= 4; i++) {
      const y = pad.top + plotH - (plotH * i / 4);
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(w - pad.right, y);
      ctx.stroke();
      const val = niceMax * i / 4;
      const fmt = opts.axisFormat || (function (v) { return U.fmt(v, 0); });
      ctx.fillText(fmt(val), pad.left - 7, y);
    }
    const gap = Math.max(4, plotW * 0.03);
    const barW = Math.max(4, (plotW - gap * (rows.length - 1)) / rows.length);
    rows.forEach(function (r, i) {
      const bh = Math.max(2, (Math.max(0, r.value) / niceMax) * plotH);
      const x = pad.left + i * (barW + gap);
      const y = pad.top + plotH - bh;
      ctx.fillStyle = r.color || PALETTE[i % PALETTE.length];
      roundRect(ctx, x, y, barW, bh, 4);
      ctx.fill();
      ctx.fillStyle = '#475569';
      ctx.font = '600 10px Inter, Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      const label = truncate(ctx, r.label, barW + gap - 2);
      ctx.fillText(label, x + barW / 2, pad.top + plotH + 7);
      if (opts.showValues !== false) {
        const fmt = opts.format || (function (v) { return U.fmt(v, 1); });
        ctx.fillStyle = '#0f241b';
        ctx.font = '700 9.5px Inter, Segoe UI, sans-serif';
        ctx.textBaseline = 'bottom';
        ctx.fillText(fmt(r.value, r), x + barW / 2, y - 4);
      }
    });
  }

  function donut(id, segments, opts) {
    opts = opts || {};
    const canvas = document.getElementById(id);
    const env = setup(canvas);
    if (!env) return;
    const ctx = env.ctx, w = env.w, h = env.h;
    segments = (segments || []).filter(function (s) { return s && Math.max(0, U.num(s.value)) > 0; });
    const total = segments.reduce(function (a, s) { return a + U.num(s.value); }, 0);
    const cx = w / 2, cy = h / 2;
    const radius = Math.min(w, h) * 0.36;
    const thickness = Math.max(16, radius * 0.3);
    if (!total) return emptyMessage(ctx, w, h, opts.empty);
    let start = -Math.PI / 2;
    const gap = 0.018;
    segments.forEach(function (s, i) {
      const angle = (U.num(s.value) / total) * Math.PI * 2;
      ctx.beginPath();
      ctx.strokeStyle = s.color || PALETTE[i % PALETTE.length];
      ctx.lineWidth = thickness;
      ctx.lineCap = 'butt';
      ctx.arc(cx, cy, radius, start + gap / 2, start + angle - gap / 2);
      ctx.stroke();
      start += angle;
    });
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#64746b';
    ctx.font = '600 9.5px Inter, Segoe UI, sans-serif';
    ctx.fillText((opts.label || 'TOTAL').toUpperCase(), cx, cy - 12);
    ctx.fillStyle = '#0b3d2e';
    ctx.font = '800 ' + (radius > 85 ? 17 : 13) + 'px Inter, Segoe UI, sans-serif';
    ctx.fillText(opts.format ? opts.format(total) : U.fmt(total, 0), cx, cy + 8);
    if (opts.sub) {
      ctx.fillStyle = '#94a3b8';
      ctx.font = '500 9.5px Inter, Segoe UI, sans-serif';
      ctx.fillText(opts.sub, cx, cy + 25);
    }
  }

  const Charts = (App.charts = {
    hbar: function (id, rows, opts) { registry[id] = { type: 'hbar', rows: rows, opts: opts || {} }; hbar(id, rows, opts); },
    vbar: function (id, rows, opts) { registry[id] = { type: 'vbar', rows: rows, opts: opts || {} }; vbar(id, rows, opts); },
    donut: function (id, segments, opts) { registry[id] = { type: 'donut', segments: segments, opts: opts || {} }; donut(id, segments, opts); },
    palette: PALETTE,
    redraw: function () {
      Object.keys(registry).forEach(function (id) {
        if (!document.getElementById(id)) return;
        const c = registry[id];
        if (c.type === 'hbar') hbar(id, c.rows, c.opts);
        else if (c.type === 'vbar') vbar(id, c.rows, c.opts);
        else if (c.type === 'donut') donut(id, c.segments, c.opts);
      });
    }
  });

  let resizeTimer = null;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () { Charts.redraw(); }, 160);
  });
})();
