# Finance Viewer — Context per a Claude

## Què és
App Next.js 16 + MongoDB Atlas + Yahoo Finance per visualitzar actius financers amb gràfics normalitzats a base $10.000.

## Stack
- **Frontend**: Next.js 16 (App Router), TypeScript, Tailwind CSS, lightweight-charts v4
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
- `components/PriceChart.tsx` — gràfic lightweight-charts amb stats
- `components/ThemeToggle.tsx` — mode clar/fosc (next-themes)

## Funcionalitats implementades
- Fins a 5 assets seleccionables amb pesos (%)
- Normalització a $10.000 a la data d'inici configurable
- Portfolio $ (roig) i Portfolio € (verd discontinu)
- Escala normal/log, botons de període (1A/3A/5A/10A/MAX) — canvien startDate i refresquen
- CAGR i Drawdown màxim per asset i portfolios
- Seed per símbol (evita timeout Vercel), Update dades recents
- Colors assets: blau, ambre, lila, cian, taronja (eviten roig/verd dels portfolios)
- Botó "Actualitzar gràfic" manual: el gràfic NO s'actualitza automàticament en canviar assets/pesos
- Escala Y: minMove 10000 (normal) o 1 (log), formatter toLocaleString('de-DE')

## Arquitectura PriceChart (important)
- `refreshKey` (prop numèric) controla QUAN es fa el fetch — només canvia quan l'usuari clica "Actualitzar gràfic" o un botó de període
- Tots els valors (selectedAssets, showPortfolio, showPortfolioEur, startDate, scale) es guarden en **refs** i es llegeixen en el moment d'executar `fetchAndRenderData`
- `fetchAndRenderData` useCallback depèn SOLS de `[refreshKey]` — evita re-execucions innecessàries
- **Comptador de generació** (`fetchGenRef`): si una crida nova comença mentre l'anterior fa `await fetch`, l'anterior s'avorta en retornar (evita series solapades = race condition)
- `fixLeftEdge: true` i `fixRightEdge: true` al timeScale per limitar scroll
- `fitContent()` amb dos timeouts (50ms i 600ms) com a fallback

## Variables d'entorn
- `MONGODB_URI` — connection string MongoDB Atlas (no commitejat)

## Desplegament
- Repo GitHub: https://github.com/jmm70/financeviewer
- Desplegat a Vercel
- MongoDB Atlas amb Network Access 0.0.0.0/0

## Bugs coneguts / pendents
- El zoom manual (mouse wheel / pinch) no funciona bé amb fixLeftEdge/fixRightEdge actius

## Decisions d'arquitectura / futures extensions
- Tot el projecte és TypeScript — ràtios financers addicionals (Sharpe, Sortino, Beta, correlació) es farien directament en TS al client
- Si calgués ML/prediccions s'usaria Python (FastAPI) com a microservei separat, desplegat a Google Cloud Run (escala a zero, suporta càlculs llargs >60s que Vercel no permet)
- Vercel Functions tenen límit de 60s (ja al màxim) — càlculs pesats han d'anar fora de Vercel
