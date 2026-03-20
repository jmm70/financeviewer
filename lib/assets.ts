export interface AssetDefinition {
  symbol: string
  name: string
  type: 'index' | 'etf' | 'fx'
}

// Assets available in the portfolio selector (excludes internal FX data)
export const SELECTABLE_ASSETS = ['SPY','QQQ','^GSPC','^IXIC','^DJI','IWM','GLD','TLT','EFA','EEM','VTI','BTC-USD','SHV','BIL']

export const ASSETS: AssetDefinition[] = [
  { symbol: 'SPY', name: 'S&P 500 ETF', type: 'etf' },
  { symbol: 'QQQ', name: 'Nasdaq 100 ETF', type: 'etf' },
  { symbol: '^GSPC', name: 'S&P 500 Index', type: 'index' },
  { symbol: '^IXIC', name: 'Nasdaq Composite', type: 'index' },
  { symbol: '^DJI', name: 'Dow Jones', type: 'index' },
  { symbol: 'IWM', name: 'Russell 2000 ETF', type: 'etf' },
  { symbol: 'GLD', name: 'Gold ETF', type: 'etf' },
  { symbol: 'TLT', name: '20Y Treasury ETF', type: 'etf' },
  { symbol: 'EFA', name: 'MSCI EAFE ETF', type: 'etf' },
  { symbol: 'EEM', name: 'Emerging Markets ETF', type: 'etf' },
  { symbol: 'VTI', name: 'Total Stock Market ETF', type: 'etf' },
  { symbol: 'BTC-USD', name: 'Bitcoin USD', type: 'etf' },
  { symbol: 'SHV', name: 'Short-Term T-Bills ETF (Cash)', type: 'etf' },
  { symbol: 'BIL', name: '1-3M T-Bills ETF (Cash)', type: 'etf' },
  { symbol: 'EURUSD=X', name: 'EUR/USD (intern)', type: 'fx' },
]
