'use client'

import { useEffect, useRef, useState, useCallback } from 'react'
import {
  createChart,
  IChartApi,
  ISeriesApi,
  LineData,
  PriceScaleMode,
  ColorType,
  Time,
} from 'lightweight-charts'

export interface SelectedAsset {
  symbol: string
  name: string
  color: string
  weight: number
}

interface PriceRecord {
  symbol: string
  date: string
  close: number
  adjClose: number
}

interface SeriesStats {
  name: string
  color: string
  cagr: number       // decimal, e.g. 0.123
  maxDrawdown: number // decimal, negative, e.g. -0.345
  dashed?: boolean
}

interface PriceChartProps {
  selectedAssets: SelectedAsset[]
  showPortfolio: boolean
  showPortfolioEur: boolean
  scale: 'normal' | 'log'
  onScaleChange: (scale: 'normal' | 'log') => void
  startDate: string
  onStartDateChange: (date: string) => void
  minStartDate: string
  refreshKey: number
  onRefresh: () => void
}

function getChartColors(isDark: boolean) {
  if (isDark) return { background: '#1a1a2e' as const, text: '#e2e8f0', grid: '#2d3748' }
  return { background: '#ffffff' as const, text: '#1a202c', grid: '#e2e8f0' }
}

const BASE_VALUE = 10000

function lookupRate(date: string, rateByDate: Record<string, number>, sortedDates: string[]): number | null {
  if (rateByDate[date]) return rateByDate[date]
  let lo = 0, hi = sortedDates.length - 1, best = -1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (sortedDates[mid] <= date) { best = mid; lo = mid + 1 } else { hi = mid - 1 }
  }
  return best >= 0 ? rateByDate[sortedDates[best]] : null
}

function calcStats(values: number[], firstDate: string, lastDate: string): { cagr: number; maxDrawdown: number } {
  if (values.length < 2) return { cagr: 0, maxDrawdown: 0 }
  const years = (new Date(lastDate).getTime() - new Date(firstDate).getTime()) / (365.25 * 24 * 60 * 60 * 1000)
  const cagr = years > 0 ? Math.pow(values[values.length - 1] / values[0], 1 / years) - 1 : 0
  let peak = values[0], maxDrawdown = 0
  for (const v of values) {
    if (v > peak) peak = v
    const dd = (v - peak) / peak
    if (dd < maxDrawdown) maxDrawdown = dd
  }
  return { cagr, maxDrawdown }
}

export default function PriceChart({
  selectedAssets,
  showPortfolio,
  showPortfolioEur,
  scale,
  onScaleChange,
  startDate,
  onStartDateChange,
  minStartDate,
  refreshKey,
  onRefresh,
}: PriceChartProps) {
  const chartContainerRef = useRef<HTMLDivElement>(null)
  const chartRef = useRef<IChartApi | null>(null)
  const seriesRef = useRef<ISeriesApi<'Line'>[]>([])
  const portfolioSeriesRef = useRef<ISeriesApi<'Line'> | null>(null)
  const portfolioEurSeriesRef = useRef<ISeriesApi<'Line'> | null>(null)
  const fit2Ref = useRef<ReturnType<typeof setTimeout> | null>(null)
  const maxDateRef = useRef<string | null>(null)
  const minDateRef = useRef<string | null>(null)

  // Refs per tenir sempre els valors actuals dins del callback sense recrear-lo
  const selectedAssetsRef = useRef(selectedAssets)
  const showPortfolioRef = useRef(showPortfolio)
  const showPortfolioEurRef = useRef(showPortfolioEur)
  const startDateRef = useRef(startDate)
  const scaleRef = useRef(scale)
  const isDarkRef = useRef(false)
  useEffect(() => { selectedAssetsRef.current = selectedAssets }, [selectedAssets])
  useEffect(() => { showPortfolioRef.current = showPortfolio }, [showPortfolio])
  useEffect(() => { showPortfolioEurRef.current = showPortfolioEur }, [showPortfolioEur])
  useEffect(() => { startDateRef.current = startDate }, [startDate])
  useEffect(() => { scaleRef.current = scale }, [scale])

  const [isDark, setIsDark] = useState(false)
  const [stats, setStats] = useState<SeriesStats[]>([])
  const [activePeriod, setActivePeriod] = useState<number | 'MAX' | null>(null)
  const [loading, setLoading] = useState(true)
  const [debugInfo, setDebugInfo] = useState<string>('—')

  useEffect(() => {
    const checkDark = () => {
      const dark = document.documentElement.classList.contains('dark')
      setIsDark(dark)
      isDarkRef.current = dark
    }
    checkDark()
    const observer = new MutationObserver(checkDark)
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    return () => observer.disconnect()
  }, [])

  // ResizeObserver: persistent, just resizes whatever chart is current
  useEffect(() => {
    if (!chartContainerRef.current) return
    const resizeObserver = new ResizeObserver((entries) => {
      if (entries.length === 0 || !chartRef.current) return
      const w = entries[0].contentRect.width
      const h = w < 480 ? 280 : w < 768 ? 360 : 480
      chartRef.current.applyOptions({ width: w, height: h })
    })
    resizeObserver.observe(chartContainerRef.current)
    return () => resizeObserver.disconnect()
  }, [])

  // Theme change → update existing chart colors
  useEffect(() => {
    if (!chartRef.current) return
    const colors = getChartColors(isDark)
    chartRef.current.applyOptions({
      layout: { background: { type: ColorType.Solid, color: colors.background }, textColor: colors.text, attributionLogo: false },
      grid: { vertLines: { color: colors.grid }, horzLines: { color: colors.grid } },
      timeScale: { borderColor: colors.grid },
      rightPriceScale: { borderColor: colors.grid },
    })
  }, [isDark])

  // Scale change → update existing chart
  useEffect(() => {
    if (!chartRef.current) return
    const minMove = scale === 'log' ? 1 : 10000
    const fmt = { type: 'price' as const, precision: 0, minMove }
    seriesRef.current.forEach((s) => s.applyOptions({ priceFormat: fmt }))
    portfolioSeriesRef.current?.applyOptions({ priceFormat: fmt })
    portfolioEurSeriesRef.current?.applyOptions({ priceFormat: fmt })
    chartRef.current.applyOptions({
      rightPriceScale: { mode: scale === 'log' ? PriceScaleMode.Logarithmic : PriceScaleMode.Normal },
    })
  }, [scale])

  const fitAll = useCallback(() => {
    if (minDateRef.current && maxDateRef.current) {
      chartRef.current?.timeScale().setVisibleRange({
        from: minDateRef.current as Time,
        to: maxDateRef.current as Time,
      })
    } else {
      chartRef.current?.timeScale().fitContent()
    }
  }, [])

  const zoomTo = useCallback((years: number | null) => {
    const newDate = years === null
      ? minStartDate
      : (() => {
          const toDate = maxDateRef.current ?? new Date().toISOString().split('T')[0]
          const from = new Date(toDate)
          from.setFullYear(from.getFullYear() - years)
          return from.toISOString().split('T')[0]
        })()
    // Actualitzem el ref directament per garantir que doFetch
    // llegirà el valor correcte quan onRefresh dispari el fetch
    startDateRef.current = newDate
    onStartDateChange(newDate)
    setActivePeriod(years === null ? 'MAX' : years)
    onRefresh()
  }, [onStartDateChange, onRefresh, minStartDate])

  // Main effect: recreate chart fresh on every refresh → clean state, no stale series
  useEffect(() => {
    if (!chartContainerRef.current) return
    let cancelled = false
    if (fit2Ref.current) clearTimeout(fit2Ref.current)

    const colors = getChartColors(isDarkRef.current)
    const currentScale = scaleRef.current

    // Destroy previous chart if any
    if (chartRef.current) {
      chartRef.current.remove()
      chartRef.current = null
    }

    // Create fresh chart
    const containerWidth = chartContainerRef.current.clientWidth || 800
    const chartHeight = containerWidth < 480 ? 280 : containerWidth < 768 ? 360 : 480
    const chart = createChart(chartContainerRef.current, {
      layout: {
        background: { type: ColorType.Solid, color: colors.background },
        textColor: colors.text,
        attributionLogo: false,
      },
      grid: {
        vertLines: { color: colors.grid },
        horzLines: { color: colors.grid },
      },
      width: containerWidth,
      height: chartHeight,
      localization: {
        priceFormatter: (price: number) => Math.round(price).toLocaleString('de-DE'),
      },
      timeScale: {
        borderColor: colors.grid,
        rightOffset: 5,
        shiftVisibleRangeOnNewBar: false,
      },
      rightPriceScale: {
        borderColor: colors.grid,
        mode: currentScale === 'log' ? PriceScaleMode.Logarithmic : PriceScaleMode.Normal,
      },
      handleScroll: { mouseWheel: true, pressedMouseMove: true, horzTouchDrag: true },
      handleScale: { mouseWheel: true, pinch: true, axisPressedMouseMove: true },
    })
    chartRef.current = chart
    seriesRef.current = []
    portfolioSeriesRef.current = null
    portfolioEurSeriesRef.current = null
    setStats([])
    setLoading(true)
    setDebugInfo('fetching...')

    const doFetch = async () => {
      const selectedAssets = selectedAssetsRef.current
      const showPortfolio = showPortfolioRef.current
      const showPortfolioEur = showPortfolioEurRef.current
      const startDate = startDateRef.current
      const scale = scaleRef.current
      console.log('[PriceChart] doFetch start, startDate:', startDate, 'refreshKey:', refreshKey)

      const minMove = scale === 'log' ? 1 : 10000
      const priceFormat = { type: 'price' as const, precision: 0, minMove }

      const activeAssets = selectedAssets.filter((a) => a.symbol)
      if (activeAssets.length === 0) return

      const symbolsToFetch = activeAssets.map((a) => a.symbol)
      if (showPortfolioEur) symbolsToFetch.push('EURUSD=X')

      const response = await fetch(`/api/prices?symbols=${encodeURIComponent(symbolsToFetch.join(','))}`)
      if (cancelled) return
      if (!response.ok) { setDebugInfo('API error ' + response.status); setLoading(false); return }
      const allPrices: PriceRecord[] = await response.json()
      if (cancelled) return
      console.log('[PriceChart] allPrices:', allPrices.length, 'records')

      const bySymbol: Record<string, PriceRecord[]> = {}
      for (const r of allPrices) {
        if (!bySymbol[r.symbol]) bySymbol[r.symbol] = []
        bySymbol[r.symbol].push(r)
      }

      const firstDates = activeAssets.map((a) => bySymbol[a.symbol]?.[0]?.date).filter(Boolean) as string[]
      if (!firstDates.length) return
      const latestFirst = firstDates.reduce((a, b) => (a > b ? a : b))
      const effectiveStart = startDate > latestFirst ? startDate : latestFirst

      const normalizedBySymbol: Record<string, Record<string, number>> = {}

      for (const asset of activeAssets) {
        if (cancelled) return
        const records = bySymbol[asset.symbol]
        if (!records?.length) continue
        const filtered = records.filter((r) => r.date >= effectiveStart)
        if (!filtered.length) continue
        const basePrice = filtered[0].adjClose || filtered[0].close
        if (!basePrice) continue

        normalizedBySymbol[asset.symbol] = {}
        const lineData: LineData[] = filtered.map((r) => {
          const value = ((r.adjClose || r.close) / basePrice) * BASE_VALUE
          normalizedBySymbol[asset.symbol][r.date] = value
          return { time: r.date as `${number}-${number}-${number}`, value }
        })

        const series = chart.addLineSeries({
          color: asset.color, lineWidth: 1, title: asset.name,
          priceLineVisible: false, lastValueVisible: true,
          priceFormat,
        })
        series.setData(lineData)
        seriesRef.current.push(series)
      }

      if (cancelled) return

      const assetsWithData = activeAssets.filter((a) => normalizedBySymbol[a.symbol])
      if (!assetsWithData.length) return

      const refAsset = assetsWithData.reduce((a, b) =>
        Object.keys(normalizedBySymbol[a.symbol]).length >= Object.keys(normalizedBySymbol[b.symbol]).length ? a : b
      )
      const dates = Object.keys(normalizedBySymbol[refAsset.symbol]).sort()
      if (!dates.length) return

      const newStats: SeriesStats[] = []

      for (const asset of assetsWithData) {
        const assetDates = Object.keys(normalizedBySymbol[asset.symbol]).sort()
        const values = assetDates.map((d) => normalizedBySymbol[asset.symbol][d])
        newStats.push({ name: asset.name, color: asset.color, ...calcStats(values, assetDates[0], assetDates[assetDates.length - 1]) })
      }

      if (showPortfolio && !cancelled) {
        const data: LineData[] = dates.map((date) => {
          let value = 0
          for (const asset of assetsWithData) {
            const v = normalizedBySymbol[asset.symbol]?.[date]
            if (v !== undefined) value += v * (asset.weight / 100)
          }
          return { time: date as `${number}-${number}-${number}`, value }
        })
        const s = chart.addLineSeries({
          color: '#ef4444', lineWidth: 2, title: 'Portfolio $',
          priceLineVisible: false, lastValueVisible: true, priceFormat,
        })
        s.setData(data)
        portfolioSeriesRef.current = s
        const portValues = data.map((d) => d.value as number)
        newStats.push({ name: 'Portfolio $', color: '#ef4444', ...calcStats(portValues, dates[0], dates[dates.length - 1]) })
      }

      if (showPortfolioEur && !cancelled) {
        const eurRecords = bySymbol['EURUSD=X'] ?? []
        const eurByDate: Record<string, number> = {}
        for (const r of eurRecords) eurByDate[r.date] = r.close || r.adjClose
        const eurSortedDates = Object.keys(eurByDate).sort()
        const baseEurRate = lookupRate(effectiveStart, eurByDate, eurSortedDates)

        if (baseEurRate) {
          const eurData: LineData[] = dates.flatMap((date) => {
            let usdValue = 0
            for (const asset of assetsWithData) {
              const v = normalizedBySymbol[asset.symbol]?.[date]
              if (v !== undefined) usdValue += v * (asset.weight / 100)
            }
            const eurRate = lookupRate(date, eurByDate, eurSortedDates)
            if (!eurRate) return []
            return [{ time: date as `${number}-${number}-${number}`, value: usdValue * (baseEurRate / eurRate) }]
          })

          if (eurData.length > 0 && !cancelled) {
            const s = chart.addLineSeries({
              color: '#22c55e', lineWidth: 2, title: 'Portfolio €',
              priceLineVisible: false, lastValueVisible: true, lineStyle: 2, priceFormat,
            })
            s.setData(eurData)
            portfolioEurSeriesRef.current = s
            const eurValues = eurData.map((d) => d.value as number)
            const eurDates = eurData.map((d) => d.time as string)
            newStats.push({ name: 'Portfolio €', color: '#22c55e', dashed: true, ...calcStats(eurValues, eurDates[0], eurDates[eurDates.length - 1]) })
          }
        }
      }

      if (cancelled) return
      setStats(newStats)
      setLoading(false)
      maxDateRef.current = dates[dates.length - 1]
      minDateRef.current = dates[0]

      const info = `startDate=${startDate} effectiveStart=${effectiveStart} dates=${dates.length} [${dates[0]}→${dates[dates.length-1]}]`
      setDebugInfo(info)
      console.log('[PriceChart] data ready:', info)
      console.log('[PriceChart] assetsWithData:', assetsWithData.map(a => a.symbol))

      // Try every timing to understand what works
      chart.timeScale().fitContent()
      console.log('[PriceChart] fitContent sync called')
      requestAnimationFrame(() => {
        if (!cancelled) { chart.timeScale().fitContent(); console.log('[PriceChart] fitContent rAF called') }
        fit2Ref.current = setTimeout(() => {
          if (!cancelled) { chart.timeScale().fitContent(); console.log('[PriceChart] fitContent 300ms called') }
          setTimeout(() => {
            if (!cancelled) { chart.timeScale().fitContent(); console.log('[PriceChart] fitContent 1000ms called') }
          }, 700)
        }, 300)
      })
    }

    doFetch()

    return () => {
      cancelled = true
      setLoading(true)
      if (fit2Ref.current) clearTimeout(fit2Ref.current)
      chart.remove()
      chartRef.current = null
      seriesRef.current = []
      portfolioSeriesRef.current = null
      portfolioEurSeriesRef.current = null
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey])

  return (
    <div className="w-full">
      <div className="flex items-center gap-1.5 mb-2 flex-wrap">
        <span className="text-xs font-medium text-gray-700 dark:text-gray-300">Escala:</span>
        <button
          onClick={() => onScaleChange('normal')}
          className={`px-2 py-0.5 text-xs rounded transition-colors ${
            scale === 'normal'
              ? 'bg-blue-600 text-white'
              : 'bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-300 dark:hover:bg-gray-600'
          }`}
        >Normal</button>
        <button
          onClick={() => onScaleChange('log')}
          className={`px-2 py-0.5 text-xs rounded transition-colors ${
            scale === 'log'
              ? 'bg-blue-600 text-white'
              : 'bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-300 dark:hover:bg-gray-600'
          }`}
        >Log</button>

        <span className="text-gray-300 dark:text-gray-600 select-none">|</span>

        {([1, 3, 5, 10] as const).map((y) => (
          <button
            key={y}
            onClick={() => zoomTo(y)}
            className={`px-2 py-0.5 text-xs rounded transition-colors ${
              activePeriod === y
                ? 'bg-blue-600 text-white'
                : 'bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-300 dark:hover:bg-gray-600'
            }`}
          >{y}A</button>
        ))}
        <button
          onClick={() => zoomTo(null)}
          className={`px-2 py-0.5 text-xs rounded transition-colors ${
            activePeriod === 'MAX'
              ? 'bg-blue-600 text-white'
              : 'bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-300 dark:hover:bg-gray-600'
          }`}
        >MAX</button>

        <button
          onClick={fitAll}
          className="ml-auto px-2 py-0.5 text-xs rounded bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300 hover:bg-gray-300 dark:hover:bg-gray-600 transition-colors"
        >↔</button>
      </div>

      <div className="relative">
        {loading && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-white dark:bg-gray-950 rounded-lg">
            <span className="text-xs text-gray-400">Carregant dades...</span>
          </div>
        )}
        <div
          ref={chartContainerRef}
          className="w-full rounded-lg overflow-hidden border border-gray-200 dark:border-gray-700"
        />
      </div>
      <div className="mt-1 text-xs text-gray-400 font-mono break-all">{debugInfo}</div>

      {stats.length > 0 && (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-gray-500 dark:text-gray-400 border-b border-gray-200 dark:border-gray-700">
                <th className="pb-1 pr-4 font-medium">Asset</th>
                <th className="pb-1 pr-4 font-medium text-right">CAGR</th>
                <th className="pb-1 font-medium text-right">Drawdown màx.</th>
              </tr>
            </thead>
            <tbody>
              {stats.map((s) => (
                <tr key={s.name} className="border-b border-gray-100 dark:border-gray-800 last:border-0">
                  <td className="py-1 pr-4">
                    <div className="flex items-center gap-2">
                      {s.dashed ? (
                        <svg width="20" height="4" className="flex-shrink-0">
                          <line x1="0" y1="2" x2="20" y2="2" stroke={s.color} strokeWidth="2" strokeDasharray="4 3" />
                        </svg>
                      ) : (
                        <span className="inline-block w-4 h-0.5 flex-shrink-0" style={{ backgroundColor: s.color }} />
                      )}
                      <span className="text-gray-800 dark:text-gray-200">{s.name}</span>
                    </div>
                  </td>
                  <td className={`py-1 pr-4 text-right font-medium tabular-nums ${s.cagr >= 0 ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`}>
                    {s.cagr >= 0 ? '+' : ''}{(s.cagr * 100).toFixed(1)}%
                  </td>
                  <td className="py-1 text-right font-medium tabular-nums text-red-600 dark:text-red-400">
                    {(s.maxDrawdown * 100).toFixed(1)}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
