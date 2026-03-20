# Finance Viewer — Context per a Claude

## Què és
App Next.js 16 + MongoDB Atlas + Yahoo Finance per visualitzar actius financers amb gràfics normalitzats a base $10.000.

## Stack
- **Frontend**: Next.js 16 (App Router), TypeScript, Tailwind CSS, ECharts (Apache) + echarts-for-react
- **Backend**: Next.js API Routes, Mongoose + MongoDB Atlas
- **Dades**: yahoo-finance2 v3 (usa `chart()`, no `historical()`)
- **Deploy**: Vercel (maxDuration=60, serverExternalPackages: mongoose)
- **Node**: >= 22 (requerit per yahoo-finance2 v3)

## Estructura clau
- `lib/assets.ts` — llista d'assets i SELECTABLE_ASSETS (exclou EURUSD=X dels dropdowns)
- `lib/mongodb.ts` — connexió singleton Mongoose
- `lib/models/PriceData.ts` — col·lecció `prices`, índex únic {symbol, date}
- `lib/models/Asset.ts` — col·lecció `assets`
- `app/api/assets/seed/route.ts` — seed metadata (sense body) o prices per símbol ({symbol})
- `app/api/assets/update/route.ts` — afegeix dades recents que falten
- `app/api/prices/route.ts` — GET ?symbols=SPY,TLT → [{symbol, date, close, adjClose}]
- `components/FinanceViewer.tsx` — component principal amb estat
- `components/PriceChart.tsx` — gràfic ECharts amb stats
- `components/ThemeToggle.tsx` — mode clar/fosc (next-themes)

## Funcionalitats implementades
- Fins a 5 assets seleccionables amb pesos (%)
- Normalització a $10.000 a la data d'inici configurable
- Portfolio $ (roig) i Portfolio € (verd discontinu) — toggles independents al header
- Escala normal/log, botons de període (1A/3A/5A/10A/MAX) — canvien startDate i refresquen
- CAGR i Drawdown màxim per asset i portfolios
- Seed per símbol (evita timeout Vercel), Update dades recents
- Colors assets: blau, ambre, lila, cian, taronja (eviten roig/verd dels portfolios)
- Botó "Actualitzar gràfic" manual: el gràfic NO s'actualitza automàticament en canviar assets/pesos
- Zoom/pan amb ratolí i touch (dataZoom inside de ECharts), botó ↔ per resetar zoom
- Y axis formatter toLocaleString('de-DE')

## Arquitectura PriceChart (important)
- `refreshKey` (prop numèric) controla QUAN es fa el fetch — només canvia quan l'usuari clica "Actualitzar gràfic" o un botó de període
- `doFetch` s'executa dins de `useEffect([refreshKey])` — llegeix selectedAssets, startDate, showPortfolio, showPortfolioEur via **refs** per evitar stale closures
- **Race condition**: variable `cancelled` local a cada invocació de l'effect; cada `await` comprova `if (cancelled) return`
- Resultat del fetch: `setSeriesData(newSeriesData)` — array de `SeriesEntry` amb `[timestamp_ms, value][]`
- **Toggles Portfolio $/$€**: filtrats directament al `useMemo` de l'option ECharts (no requereixen re-fetch). Per tant `showPortfolio`/`showPortfolioEur` estan a les deps del useMemo
- `notMerge={true}` al ReactECharts: substitueix l'option complet (si fos false, ECharts fa merge i les sèries eliminades no desapareixen)
- Dates com a timestamps UTC (`Date.UTC(y, m-1, d)`) per evitar problemes de timezone al xAxis `type: 'time'`

## Per què ECharts (no lightweight-charts)
lightweight-charts v4.2.0 tenia un bug en producció (Vercel, sense React Strict Mode): en recrear el chart al mateix contenidor DOM després d'interacció, llençava "Value is null" internament, causant charts en blanc per a 3A/5A/10A. A més, `fitContent()` tenia un límit de `minBarSpacing` que impedia mostrar el rang complet de MAX (~4000 bars). Cap workaround (innerHTML clearing, chart persistent, setVisibleRange) va resoldre el problema. ECharts no té cap d'aquests problemes.

## Variables d'entorn
- `MONGODB_URI` — connection string MongoDB Atlas (no commitejat)

## Desplegament
- Repo GitHub: https://github.com/jmm70/financeviewer
- Desplegat a Vercel
- MongoDB Atlas amb Network Access 0.0.0.0/0

## Bugs coneguts / pendents
- Cap conegut actualment

## Decisions d'arquitectura / futures extensions
- Tot el projecte és TypeScript — ràtios financers addicionals (Sharpe, Sortino, Beta, correlació) es farien directament en TS al client
- Si calgués ML/prediccions s'usaria Python (FastAPI) com a microservei separat, desplegat a Google Cloud Run (escala a zero, suporta càlculs llargs >60s que Vercel no permet)
- Vercel Functions tenen límit de 60s (ja al màxim) — càlculs pesats han d'anar fora de Vercel
