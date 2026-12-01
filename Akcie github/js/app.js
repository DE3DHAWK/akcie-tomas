(() => {
  'use strict';
  const C = window.APP_CONFIG;
  const $ = (s, el = document) => el.querySelector(s);
  const UP = '#2fbf71', DOWN = '#ef5350', GRID = 'rgba(139,151,166,.12)', TICK = '#8b97a6';

  const state = { assets: {}, risk: null, news: [], filter: 'all', charts: [] };

  // ---------- helpers ----------
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : '#');
  const clamp = (x) => Math.max(0, Math.min(1, x));
  const avg = (a) => a.reduce((s, x) => s + x, 0) / a.length;
  const pct = (a, b) => (a / b - 1) * 100;
  const fmtPct = (p) => (p == null || !isFinite(p) ? '—' : (p > 0 ? '+' : p < 0 ? '−' : '') + Math.abs(p).toLocaleString('cs-CZ', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' %');
  const fmtMoney = (v, cur, dec) => {
    if (v == null) return '—';
    const d = dec ?? (Math.abs(v) < 1 ? 4 : 2);
    try { return v.toLocaleString('cs-CZ', { style: 'currency', currency: cur || 'USD', minimumFractionDigits: d, maximumFractionDigits: d }); }
    catch { return v.toFixed(d) + ' ' + (cur || ''); }
  };
  const fmtSigned = (v, cur) => (v > 0 ? '+' : v < 0 ? '−' : '') + fmtMoney(Math.abs(v), cur, 2);
  const cls = (v) => (v > 0 ? 'up' : v < 0 ? 'down' : '');
  const dayKey = (ms, tz) => new Date(ms).toLocaleDateString('en-CA', { timeZone: tz || 'UTC' });
  const ago = (d) => {
    const m = Math.round((Date.now() - d) / 60000);
    if (m < 60) return `před ${Math.max(m, 1)} min`;
    const h = Math.round(m / 60);
    if (h < 24) return `před ${h} h`;
    const dd = Math.round(h / 24);
    return dd === 1 ? 'včera' : `před ${dd} dny`;
  };

  // ---------- data ----------
  // Ceny a novinky stahuje GitHub Action do data.json (viz scripts/update-data.mjs).
  let DATA = null;
  async function fetchData() {
    const res = await fetch('data.json?t=' + Date.now(), { cache: 'no-store' });
    if (!res.ok) throw new Error(`data.json se nepodařilo načíst (HTTP ${res.status})`);
    DATA = await res.json();
  }
  async function chart(symbol, range, interval) {
    const d = DATA?.charts?.[`${symbol}|${range}|${interval}`];
    if (!d) throw new Error(`V data.json chybí ${symbol}`);
    return d;
  }
  async function news(a) { return DATA?.news?.[a.id] || []; }

  // ---------- charts ----------
  function lineChart(canvas, pts, labelFmt, opts = {}) {
    const first = pts[0]?.v, last = pts[pts.length - 1]?.v;
    const color = opts.color || (last >= first ? UP : DOWN);
    const ctx = canvas.getContext('2d');
    const h = canvas.clientHeight || 130;
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, color + '55');
    grad.addColorStop(1, color + '00');
    const ch = new Chart(canvas, {
      type: 'line',
      data: {
        labels: pts.map((p) => labelFmt(p.t)),
        datasets: [{ data: pts.map((p) => p.v), borderColor: color, backgroundColor: grad, fill: true, borderWidth: 2, pointRadius: 0, pointHoverRadius: 4, tension: 0.25 }],
      },
      options: {
        responsive: true, maintainAspectRatio: false, animation: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: { displayColors: false, callbacks: { label: (c) => opts.fmt ? opts.fmt(c.parsed.y) : c.parsed.y.toLocaleString('cs-CZ', { maximumFractionDigits: 2 }) } },
        },
        scales: {
          x: { ticks: { color: TICK, maxTicksLimit: opts.xTicks || 5, maxRotation: 0, font: { size: 11 } }, grid: { display: false } },
          y: { ticks: { color: TICK, maxTicksLimit: 4, font: { size: 11 } }, grid: { color: GRID }, ...(opts.y || {}) },
        },
      },
      plugins: opts.plugins || [],
    });
    state.charts.push(ch);
    return ch;
  }
  const fmtHour = (tz) => (t) => new Date(t).toLocaleString('cs-CZ', { weekday: 'short', hour: '2-digit', minute: '2-digit', timeZone: tz });
  const fmtDay = (t) => new Date(t).toLocaleDateString('cs-CZ', { day: 'numeric', month: 'numeric' });

  // ---------- assets ----------
  function buildCards() {
    const wrap = $('#assets');
    wrap.innerHTML = '';
    const tpl = $('#asset-tpl');
    for (const a of C.ASSETS) {
      const el = tpl.content.firstElementChild.cloneNode(true);
      el.id = 'a-' + a.id;
      $('.a-name', el).textContent = a.name;
      $('.a-type', el).textContent = a.type;
      $('.a-sym', el).textContent = `XTB: ${a.xtb}`;
      wrap.appendChild(el);
    }
  }

  async function loadAsset(a) {
    const el = $('#a-' + a.id);
    try {
      const [mo, wk, d1] = await Promise.all([chart(a.symbol, '1mo', '1d'), chart(a.symbol, '5d', '60m'), chart(a.symbol, '1d', '1d')]);
      const { price, time, cur, tz } = mo.meta;
      const today = dayKey(time, tz);
      const prevPt = [...mo.pts].reverse().find((p) => dayKey(p.t, tz) < today);
      const prev = d1.meta.prevClose ?? prevPt?.v; // oficiální předchozí close, záloha z denních dat
      const chg = prev ? price - prev : null;
      const chgP = prev ? pct(price, prev) : null;
      const wkP = wk.pts.length ? pct(price, wk.pts[0].v) : null;
      const moP = mo.pts.length ? pct(price, mo.pts[0].v) : null;

      $('.a-price', el).textContent = fmtMoney(price, cur);
      const c = $('.a-change', el);
      c.className = 'a-change mono ' + cls(chg);
      c.textContent = chg == null ? '—' : `${fmtSigned(chg, cur)}  ${fmtPct(chgP)}`;
      c.title = 'Změna proti včerejší závěrečné ceně';
      const w = $('.a-wk', el); w.textContent = fmtPct(wkP); w.className = 'mono a-wk ' + cls(wkP);
      const m = $('.a-mo', el); m.textContent = fmtPct(moP); m.className = 'mono a-mo ' + cls(moP);
      $('.a-sym', el).textContent = `XTB: ${a.xtb} · ${mo.meta.exch}`;

      const wkPts = [...wk.pts]; if (wkPts.length) wkPts[wkPts.length - 1] = { t: time, v: price };
      const fmt = (v) => fmtMoney(v, cur);
      lineChart($('.c-week', el), wkPts, fmtHour(tz), { fmt, xTicks: 5 });
      lineChart($('.c-month', el), mo.pts, fmtDay, { fmt, xTicks: 6 });

      state.assets[a.id] = { a, price, cur, chg, chgP, wkP, moP, time };
    } catch (e) {
      $('.a-price', el).textContent = '—';
      $('.a-change', el).textContent = 'chyba dat';
      state.assets[a.id] = { a, error: e.message };
      throw e;
    }
  }

  async function loadNews(a) {
    const ul = $('.a-news', $('#a-' + a.id));
    try {
      const items = await news(a);
      items.forEach((n) => state.news.push({ ...n, asset: a }));
      ul.innerHTML = items.length
        ? items.slice(0, C.NEWS_PER_ASSET).map(newsLi).join('')
        : '<li class="muted">Za posledních 7 dní žádné zprávy.</li>';
    } catch (e) {
      ul.innerHTML = `<li class="muted">Novinky se nepodařilo načíst (${esc(e.message)}).</li>`;
    }
  }
  const newsLi = (n) => `<li><a href="${esc(safeUrl(n.link))}" target="_blank" rel="noopener noreferrer">${esc(n.title)}</a><span class="n-meta">${esc(n.src)} · ${n.date ? ago(n.date) : ''}</span></li>`;

  function renderAllNews() {
    const chips = $('#news-filter');
    const opts = [{ id: 'all', name: 'Vše' }, ...C.ASSETS.map((a) => ({ id: a.id, name: a.short || a.name }))];
    chips.innerHTML = opts.map((o) => `<button class="chip" data-f="${o.id}" aria-pressed="${state.filter === o.id}">${esc(o.name)}</button>`).join('');
    const seen = new Set();
    const list = state.news
      .filter((n) => state.filter === 'all' || n.asset.id === state.filter)
      .sort((a, b) => b.date - a.date)
      .filter((n) => (seen.has(n.title) ? false : seen.add(n.title)))
      .slice(0, 40);
    $('#news-all').innerHTML = list.length
      ? list.map((n) => `<li><span class="n-tag">${esc(n.asset.short || n.asset.name)}</span><div>${newsLi(n).slice(4, -5)}</div></li>`).join('')
      : '<li class="muted">Žádné zprávy.</li>';
  }
  $('#news-filter').addEventListener('click', (e) => {
    const b = e.target.closest('[data-f]');
    if (!b) return;
    state.filter = b.dataset.f;
    renderAllNews();
  });

  // ---------- risk index ----------
  // Skóre 0–100 složené ze 3 částí:
  //  50 % úroveň VIX (12 → 0, 40 → 100)
  //  25 % trend: vzdálenost S&P 500 od 50denního průměru (+3 % → 0, −7 % → 100)
  //  25 % propad S&P 500 od maxima za 6 měsíců (0 % → 0, −20 % → 100)
  const ZONES = [
    { max: 25, name: 'Nízké riziko', color: '#2fbf71', text: 'trh je klidný, volatilita nízká' },
    { max: 50, name: 'Mírné riziko', color: '#c9c23a', text: 'běžná nervozita, nic dramatického' },
    { max: 75, name: 'Zvýšené riziko', color: '#f0913a', text: 'trh je nervózní, počítej s většími výkyvy' },
    { max: 101, name: 'Vysoké riziko', color: '#ef5350', text: 'strach na trhu, silné výkyvy a výprodeje' },
  ];
  const zoneOf = (s) => ZONES.find((z) => s < z.max);

  function computeRisk(vix, spx) {
    const vmap = new Map(vix.pts.map((p) => [dayKey(p.t, 'America/New_York'), p.v]));
    const out = [];
    for (let i = 49; i < spx.pts.length; i++) {
      const p = spx.pts[i];
      const v = vmap.get(dayKey(p.t, 'America/New_York'));
      if (v == null) continue;
      const ma50 = avg(spx.pts.slice(i - 49, i + 1).map((x) => x.v));
      const hi = Math.max(...spx.pts.slice(Math.max(0, i - 125), i + 1).map((x) => x.v));
      const dist = pct(p.v, ma50), dd = pct(p.v, hi);
      const sV = clamp((v - 12) / 28), sT = clamp((3 - dist) / 10), sD = clamp(-dd / 20);
      out.push({ t: p.t, score: Math.round(100 * (0.5 * sV + 0.25 * sT + 0.25 * sD)), vix: v, dist, dd });
    }
    return out;
  }

  async function loadRisk() {
    const [vix, spx] = await Promise.all([chart(C.RISK.vix, '1y', '1d'), chart(C.RISK.index, '1y', '1d')]);
    const series = computeRisk(vix, spx).slice(-130);
    const now = series[series.length - 1];
    const wkAgo = series[series.length - 6];
    const z = zoneOf(now.score);
    state.risk = { ...now, zone: z, weekAgo: wkAgo?.score };
    $('#risk-gauge').innerHTML = `
      <div class="risk-score" style="color:${z.color}">${now.score}</div>
      <div class="risk-label" style="color:${z.color}">${z.name}</div>
      <div class="risk-bar"><i style="left:${now.score}%"></i></div>
      <div class="muted small">${z.text}${wkAgo ? ` · před týdnem ${wkAgo.score}` : ''}</div>
      <ul class="risk-parts">
        <li>VIX (index strachu): <b>${now.vix.toFixed(2)}</b></li>
        <li>S&amp;P 500 vs. 50denní průměr: <b class="${cls(now.dist)}">${fmtPct(now.dist)}</b></li>
        <li>S&amp;P 500 od 6měs. maxima: <b class="${cls(now.dd)}">${fmtPct(now.dd)}</b></li>
      </ul>`;

    const bands = {
      id: 'bands',
      beforeDatasetsDraw(ch) {
        const { ctx, chartArea: a, scales: { y } } = ch;
        let lo = 0;
        for (const zz of ZONES) {
          const hi = Math.min(zz.max, 100);
          ctx.fillStyle = zz.color + '14';
          ctx.fillRect(a.left, y.getPixelForValue(hi), a.right - a.left, y.getPixelForValue(lo) - y.getPixelForValue(hi));
          lo = hi;
        }
      },
    };
    const canvas = $('#risk-canvas');
    lineChart(canvas, series.map((s) => ({ t: s.t, v: s.score })), fmtDay, {
      color: z.color, xTicks: 8, plugins: [bands],
      fmt: (v) => `Riziko ${v} – ${zoneOf(v).name}`,
      y: { min: 0, max: 100, ticks: { color: TICK, stepSize: 25, font: { size: 11 } } },
    });
  }

  // ---------- daily report ----------
  function renderReport() {
    const ok = Object.values(state.assets).filter((x) => !x.error && x.chgP != null);
    const box = $('#report');
    if (!ok.length) { box.innerHTML = '<p class="muted">Bez dat nelze report sestavit.</p>'; return; }
    const ups = ok.filter((x) => x.chgP > 0).length;
    const sorted = [...ok].sort((a, b) => b.chgP - a.chgP);
    const best = sorted[0], worst = sorted[sorted.length - 1];
    const avgD = avg(ok.map((x) => x.chgP));
    const mood = avgD > 0.5 ? 'Den je výrazně v zelených číslech' : avgD > 0 ? 'Den je mírně v plusu' : avgD > -0.5 ? 'Den je mírně v minusu' : 'Den je výrazně v červených číslech';
    const r = state.risk;
    const riskTxt = r ? ` Index rizikovosti je na <b style="color:${r.zone.color}">${r.score}/100 (${r.zone.name.toLowerCase()})</b>${r.weekAgo != null ? `, před týdnem ${r.weekAgo}` : ''}.` : '';
    const top = [...state.news].sort((a, b) => b.date - a.date).slice(0, 3);

    box.innerHTML = `
      <p class="report-lead">${mood}: <b>${ups} z ${ok.length}</b> instrumentů roste, průměrná denní změna <b class="${cls(avgD)}">${fmtPct(avgD)}</b>.
        Nejlépe si vede <b>${esc(best.a.name)}</b> (<span class="${cls(best.chgP)}">${fmtPct(best.chgP)}</span>),
        nejhůř <b>${esc(worst.a.name)}</b> (<span class="${cls(worst.chgP)}">${fmtPct(worst.chgP)}</span>).${riskTxt}</p>
      <div class="table-wrap"><table class="report-table">
        <thead><tr><th>Instrument</th><th class="num">Cena</th><th class="num">Den</th><th class="num">Týden</th><th class="num">Měsíc</th></tr></thead>
        <tbody>${C.ASSETS.map((a) => {
          const x = state.assets[a.id];
          if (!x || x.error) return `<tr><td>${esc(a.name)}</td><td class="num muted" colspan="4">data nedostupná</td></tr>`;
          return `<tr><td>${esc(a.name)}</td><td class="num mono">${fmtMoney(x.price, x.cur)}</td>
            <td class="num mono ${cls(x.chgP)}">${fmtPct(x.chgP)}</td><td class="num mono ${cls(x.wkP)}">${fmtPct(x.wkP)}</td><td class="num mono ${cls(x.moP)}">${fmtPct(x.moP)}</td></tr>`;
        }).join('')}</tbody></table></div>
      ${top.length ? `<div><div class="muted small" style="margin-bottom:4px">Nejnovější zprávy</div><ul class="news">${top.map(newsLi).join('')}</ul></div>` : ''}`;

    state.reportText = [
      `Denní report ${new Date().toLocaleDateString('cs-CZ')}`,
      `${mood}: ${ups} z ${ok.length} roste, průměr ${fmtPct(avgD)}.`,
      r ? `Riziko trhu: ${r.score}/100 (${r.zone.name}).` : '',
      '',
      ...C.ASSETS.map((a) => { const x = state.assets[a.id]; return x && !x.error ? `${a.name}: ${fmtMoney(x.price, x.cur)} | den ${fmtPct(x.chgP)} | týden ${fmtPct(x.wkP)} | měsíc ${fmtPct(x.moP)}` : `${a.name}: n/a`; }),
    ].join('\n');
  }
  $('#copy-report').addEventListener('click', async (e) => {
    if (!state.reportText) return;
    await navigator.clipboard.writeText(state.reportText);
    e.target.textContent = 'Zkopírováno ✓';
    setTimeout(() => (e.target.textContent = 'Kopírovat text'), 1500);
  });

  // ---------- main ----------
  async function loadAll() {
    const btn = $('#refresh');
    btn.disabled = true;
    $('#updated').textContent = 'Načítám…';
    state.charts.forEach((c) => c.destroy());
    state.charts = []; state.assets = {}; state.news = []; state.risk = null;
    buildCards();

    try { await fetchData(); }
    catch (e) {
      const err = $('#error');
      err.hidden = false;
      err.innerHTML = `<b>Data nejsou k dispozici.</b> ${esc(e.message)}<br>
        Soubor <code>data.json</code> vytváří GitHub Action „Aktualizace dat“. Zkontroluj na GitHubu záložku Actions, nebo lokálně spusť <code>node scripts/update-data.mjs</code>.`;
      $('#updated').textContent = 'Bez dat';
      btn.disabled = false;
      return;
    }

    const results = await Promise.allSettled([
      ...C.ASSETS.map((a) => loadAsset(a)),
      ...C.ASSETS.map((a) => loadNews(a)),
      loadRisk().catch((e) => { $('#risk-gauge').innerHTML = `<p class="muted">Index rizika nelze spočítat (${esc(e.message)}).</p>`; throw e; }),
    ]);
    const failed = results.filter((r) => r.status === 'rejected');
    const err = $('#error');
    if (failed.length === results.length || (failed.length && Object.values(state.assets).every((x) => x.error))) {
      err.hidden = false;
      err.innerHTML = `<b>V data.json chybí ceny.</b> ${esc(failed[0].reason?.message || '')}<br>
        Zkontroluj na GitHubu v záložce Actions poslední běh „Aktualizace dat“.`;
    } else err.hidden = true;

    renderReport();
    renderAllNews();
    const upd = new Date(DATA.updated);
    const sameDay = upd.toDateString() === new Date().toDateString();
    $('#updated').textContent = 'Data z ' + (sameDay ? '' : upd.toLocaleDateString('cs-CZ', { day: 'numeric', month: 'numeric' }) + ' ')
      + upd.toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit' });
    $('#updated').title = 'Ceny se na GitHubu aktualizují zhruba každých 15 minut v pracovní dny';
    btn.disabled = false;
  }

  $('#today').textContent = new Date().toLocaleDateString('cs-CZ', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  $('#refresh').addEventListener('click', () => loadAll());
  loadAll();
  setInterval(() => { if (!document.hidden) loadAll(); }, C.REFRESH_MINUTES * 60000);
})();
