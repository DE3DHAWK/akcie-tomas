// Stáhne ceny (Yahoo Finance) a novinky (Google News, záloha Bing News) do data.json.
// Spouští ho GitHub Action každých 15 minut; lokálně: node scripts/update-data.mjs
// Nepotřebuje žádné balíčky, stačí Node 18+.
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'js/config.js'), 'utf8'), sandbox);
const C = sandbox.window.APP_CONFIG;

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(url, type = 'text') {
  let lastErr;
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: '*/*' } });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return type === 'json' ? await r.json() : await r.text();
    } catch (e) { lastErr = e; await sleep(1500 * (i + 1)); }
  }
  throw new Error(`${new URL(url).hostname}: ${lastErr.message}`);
}

// ---------- ceny ----------
async function chart(symbol, range, interval) {
  const q = `v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=${interval}&includePrePost=false`;
  let j;
  try { j = await get(`https://query1.finance.yahoo.com/${q}`, 'json'); }
  catch { j = await get(`https://query2.finance.yahoo.com/${q}`, 'json'); }
  const r = j?.chart?.result?.[0];
  if (!r) throw new Error(j?.chart?.error?.description || `Žádná data pro ${symbol}`);
  const ts = r.timestamp || [];
  const cl = r.indicators?.quote?.[0]?.close || [];
  const round = (v) => Math.round(v * 10000) / 10000;
  const m = r.meta;
  return {
    meta: { price: m.regularMarketPrice, prevClose: m.previousClose ?? m.chartPreviousClose, time: m.regularMarketTime * 1000,
      cur: m.currency, tz: m.exchangeTimezoneName, exch: m.fullExchangeName },
    pts: ts.map((t, i) => ({ t: t * 1000, v: cl[i] })).filter((p) => p.v != null).map((p) => ({ t: p.t, v: round(p.v) })),
  };
}

// ---------- novinky ----------
const decode = (s) => s
  .replace(/^<!\[CDATA\[([\s\S]*)\]\]>$/, '$1')
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
  .replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
  .trim();
const tag = (chunk, name) => { const m = chunk.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, 'i')); return m ? decode(m[1]) : ''; };
const rssItems = (xml) => {
  if (!/<rss|<channel/i.test(xml)) throw new Error('neplatné RSS');
  return xml.split(/<item>/i).slice(1).map((c) => c.split(/<\/item>/i)[0]);
};

async function googleNews(q) {
  const L = C.NEWS_LANG;
  const xml = await get(`https://news.google.com/rss/search?q=${encodeURIComponent(q + ' when:7d')}&hl=${L.hl}&gl=${L.gl}&ceid=${L.ceid}`);
  return rssItems(xml).slice(0, 20).map((it) => {
    const src = tag(it, 'source');
    let title = tag(it, 'title');
    if (src && title.endsWith(' - ' + src)) title = title.slice(0, -(src.length + 3));
    return { title, link: tag(it, 'link'), date: Date.parse(tag(it, 'pubDate')) || 0, src };
  });
}

async function bingNews(q) {
  const L = C.NEWS_LANG;
  const xml = await get(`https://www.bing.com/news/search?q=${encodeURIComponent(q)}&format=rss&setlang=${L.hl}&cc=${L.gl}`);
  const weekAgo = Date.now() - 7 * 864e5;
  return rssItems(xml).map((it) => {
    let link = tag(it, 'link');
    try { link = new URL(link).searchParams.get('url') || link; } catch { /* nech původní */ }
    let src = tag(it, 'News:Source');
    if (!src) { try { src = new URL(link).hostname.replace(/^www\./, ''); } catch { /* bez zdroje */ } }
    return { title: tag(it, 'title'), link, date: Date.parse(tag(it, 'pubDate')) || 0, src };
  }).filter((n) => n.date >= weekAgo).sort((a, b) => b.date - a.date).slice(0, 20);
}

async function news(a) {
  if (process.env.NEWS_SOURCE === 'bing') return bingNews(a.bing || a.news); // pro testování
  try {
    const items = await googleNews(a.news);
    if (items.length) return items;
  } catch (e) { console.warn(`Google News (${a.id}): ${e.message}, zkouším Bing`); }
  return bingNews(a.bing || a.news);
}

// ---------- hlavní běh ----------
const out = { updated: Date.now(), charts: {}, news: {}, errors: [] };
const jobs = [];
for (const a of C.ASSETS) {
  for (const [range, interval] of [['1mo', '1d'], ['5d', '60m'], ['1d', '1d']]) jobs.push(['chart', a.symbol, range, interval]);
  jobs.push(['news', a]);
}
for (const s of [C.RISK.vix, C.RISK.index]) jobs.push(['chart', s, '1y', '1d']);

for (const job of jobs) {
  try {
    if (job[0] === 'chart') {
      const [, s, r, i] = job;
      out.charts[`${s}|${r}|${i}`] = await chart(s, r, i);
    } else {
      out.news[job[1].id] = await news(job[1]);
    }
  } catch (e) {
    const what = job[0] === 'chart' ? job.slice(1).join(' ') : `novinky ${job[1].id}`;
    out.errors.push(`${what}: ${e.message}`);
    console.error(`Chyba – ${what}: ${e.message}`);
  }
  await sleep(250); // šetrně k Yahoo
}

// Když se nepovede skoro nic, nepřepisuj dobrá data špatnými.
const total = jobs.length;
if (out.errors.length > total / 2 && fs.existsSync(path.join(ROOT, 'data.json'))) {
  console.error(`Selhalo ${out.errors.length} z ${total} stažení, data.json nechávám beze změny.`);
  process.exit(1);
}
fs.writeFileSync(path.join(ROOT, 'data.json'), JSON.stringify(out));
console.log(`Hotovo: ${total - out.errors.length}/${total} v pořádku, data.json uložen.`);
