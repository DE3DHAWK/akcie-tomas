# Tržní přehled (XTB watchlist)

Čisté HTML + CSS + JS na GitHub Pages. Ukazuje aktuální cenu a denní změnu (zelená/červená),
týdenní a měsíční graf, novinky, denní report a křivku rizikovosti trhu.

## Jak to funguje
- GitHub Action („Aktualizace dat“) v pracovní dny každých ~15 minut stáhne ceny z Yahoo Finance
  a novinky z Google News (záloha Bing News) do souboru `data.json`.
- Stránka na GitHub Pages si `data.json` jen přečte. Žádný server, žádné klíče, zdarma.
- Ceny jsou tedy zpožděné cca o 15–30 minut (GitHub plánované běhy občas zdrží).

## Nastavení na GitHubu (jednou, ~5 minut)
1. Na github.com vpravo nahoře **+ → New repository**. Název např. `akcie`, zvol **Public**, dej **Create repository**.
2. Na stránce nového repozitáře klikni na **uploading an existing file** a přetáhni tam
   **všechno ze složky** (`index.html`, `data.json`, `.nojekyll`, `server.js`, `README.md` a složky `.github`, `css`, `js`, `scripts`).
   Dole dej **Commit changes**.
3. **Settings → Pages**: Source = **Deploy from a branch**, Branch = **main**, složka **/ (root)** → **Save**.
4. **Actions**: pokud tam je tlačítko pro povolení workflow, povol je. Pak vlevo **Aktualizace dat → Run workflow** (první ruční běh).
5. Za 1–2 minuty je stránka na `https://<tvoje-jmeno>.github.io/akcie/`.

## Úpravy
- Instrumenty, tickery a dotazy pro novinky jsou v `js/config.js` (ticker hledej na finance.yahoo.com).
  Po uložení změny na GitHubu se data sama stáhnou znovu.
- Náhled na vlastním PC: `node scripts/update-data.mjs` a pak `node server.js` → http://localhost:8080

## Index rizikovosti (0–100)
- 50 % úroveň VIX (12 → 0, 40 → 100)
- 25 % odchylka S&P 500 od 50denního průměru (+3 % → 0, −7 % → 100)
- 25 % propad S&P 500 od maxima za 6 měsíců (0 % → 0, −20 % → 100)

Pásma: 0–25 nízké, 25–50 mírné, 50–75 zvýšené, 75–100 vysoké riziko. Orientační ukazatel, ne investiční doporučení.
