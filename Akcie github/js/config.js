// ===== Nastavení aplikace =====
// Tady můžeš přidávat / měnit sledované instrumenty.
// symbol = ticker na Yahoo Finance (odtud se berou ceny), xtb = jak instrument najdeš v XTB.
// Po změně se nové instrumenty objeví po dalším běhu GitHub Action (do 15 min).
window.APP_CONFIG = {
  REFRESH_MINUTES: 5,      // jak často si otevřená stránka znovu načte data.json
  NEWS_PER_ASSET: 4,       // kolik novinek ukázat v kartě
  NEWS_LANG: { hl: 'cs', gl: 'CZ', ceid: 'CZ:cs' },  // pro anglické zprávy: { hl:'en-US', gl:'US', ceid:'US:en' }

  // news = dotaz pro Google News, bing = jednodušší dotaz pro Bing (záloha, Bing neumí OR)
  ASSETS: [
    { id: 'csg',  short: 'CSG', name: 'CSG – Czechoslovak Group', symbol: 'CSG.AS',  xtb: 'CSG.NL',   type: 'Akcie',
      news: '"Czechoslovak Group" OR "CSG" zbrojovka', bing: 'Czechoslovak Group' },
    { id: 'msci', short: 'MSCI World',name: 'iShares Core MSCI World',  symbol: 'EUNL.DE', xtb: 'EUNL.DE',  type: 'ETF',
      news: '"MSCI World"' },
    { id: 'ftse', short: 'FTSE All-World',name: 'Vanguard FTSE All-World',  symbol: 'VWCE.DE', xtb: 'VWCE.DE',  type: 'ETF',
      news: '"FTSE All-World" OR VWCE', bing: 'FTSE All-World' },
    { id: 'gold', short: 'Zlato',name: 'iShares Physical Gold',    symbol: 'IGLN.L',  xtb: 'IGLN.UK',  type: 'ETC zlato',
      news: 'cena zlata' },
    { id: 'silv', short: 'Stříbro',name: 'iShares Physical Silver',  symbol: 'ISLN.L',  xtb: 'ISLN.UK',  type: 'ETC stříbro',
      news: 'cena stříbra' },
    { id: 'nvda', short: 'NVIDIA',name: 'NVIDIA',                   symbol: 'NVDA',    xtb: 'NVDA.US',  type: 'CFD',
      news: 'Nvidia akcie' },
  ],

  // Index rizikovosti trhu: VIX + S&P 500
  RISK: { vix: '^VIX', index: '^GSPC' },
};
