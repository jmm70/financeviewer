# Finance Viewer — Context per a Claude

## Què és
App Next.js 15 + MongoDB Atlas + Yahoo Finance per visualitzar actius financers amb gràfics normalitzats a base $10.000.

## Stack
- **Frontend**: Next.js 15 (App Router), TypeScript, Tailwind CSS, lightweight-charts v4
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
- Escala normal/log, botons de període (1A/3A/5A/10A/MAX)
- CAGR i Drawdown màxim per asset i portfolios
- Seed per símbol (evita timeout Vercel), Update dades recents
- Colors assets: blau, ambre, lila, cian, taronja (eviten roig/verd dels portfolios)

## Variables d'entorn
- `MONGODB_URI` — connection string MongoDB Atlas (no commitejat)

## Desplegament
- Repo GitHub: https://github.com/jmm70/financeviewer
- Desplegat a Vercel
- MongoDB Atlas amb Network Access 0.0.0.0/0
