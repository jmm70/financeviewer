'use client'

import { useState, useCallback, useEffect, useRef, useMemo } from 'react'
import ReactECharts from 'echarts-for-react'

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
  cagr: number
  maxDrawdown: number
  dashed?: boolean
}

interface SeriesEntry {
  name: string
  color: string
  width: number
  dashed: boolean
  data: [number, number][]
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

const BASE_VALUE = 10000

function dateToMs(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number)
  return Date.UTC(y, m - 1, d)
}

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
  const echartsRef = useRef<ReactECharts>(null)
  const maxDateRef = useRef<string | null>(null)

  const selectedAssetsRef = useRef(selectedAssets)
  const showPortfolioRef = useRef(showPortfolio)
  const showPortfolioEurRef = useRef(showPortfolioEur)
  const startDateRef = useRef(startDate)
  useEffect(() => { selectedAssetsRef.current = selectedAssets }, [selectedAssets])
  useEffect(() => { showPortfolioRef.current = showPortfolio }, [showPortfolio])
  useEffect(() => { showPortfolioEurRef.current = showPortfolioEur }, [showPortfolioEur])
  useEffect(() => { startDateRef.current = startDate }, [startDate])

  const [isDark, setIsDark] = useState(false)
  const [stats, setStats] = useState<SeriesStats[]>([])
  const [activePeriod, setActivePeriod] = useState<number | 'MAX' | null>(null)
  const [loading, setLoading] = useState(true)
  const [seriesData, setSeriesData] = useState<SeriesEntry[]>([])
  const [chartHeight, setChartHeight] = useState(480)

  useEffect(() => {
    const checkDark = () => setIsDark(document.documentElement.classList.contains('dark'))
    checkDark()
    const obs = new MutationObserver(checkDark)
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    return () => obs.disconnect()
  }, [])

  useEffect(() => {
    const update = () => setChartHeight(window.innerWidth < 480 ? 280 : window.innerWidth < 768 ? 360 : 480)
    update()
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [])

  const option = useMemo(() => {
    const textColor = isDark ? '#e2e8f0' : '#1a202c'
    const gridColor = isDark ? '#2d3748' : '#e2e8f0'
    return {
      animation: false,
      backgroundColor: 'transparent',
      grid: { left: 72, right: 16, top: 10, bottom: 36 },
      xAxis: {
        type: 'time',
        axisLabel: { color: textColor, fontSize: 10 },
        axisLine: { lineStyle: { color: gridColor } },
        splitLine: { lineStyle: { color: gridColor } },
      },
      yAxis: {
        type: scale === 'log' ? 'log' : 'value',
        axisLabel: {
          formatter: (v: number) => Math.round(v).toLocaleString('de-DE'),
          color: textColor,
          fontSize: 10,
        },
        axisLine: { lineStyle: { color: gridColor } },
        splitLine: { lineStyle: { color: gridColor } },
      },
      tooltip: {
        trigger: 'axis',
        backgroundColor: isDark ? '#1e293b' : '#ffffff',
        borderColor: gridColor,
        textStyle: { color: textColor, fontSize: 11 },
        axisPointer: { type: 'cross', label: { show: false } },
        formatter: (params: unknown) => {
          const p = params as { value: [number, number]; seriesName: string; color: string }[]
          if (!p?.length) return ''
          const date = new Date(p[0].value[0]).toISOString().split('T')[0]
          const lines = p.map((s) =>
            `<span style="color:${s.color}">●</span> ${s.seriesName}: <b>${Math.round(s.value[1]).toLocaleString('de-DE')}</b>`
          ).join('<br/>')
          return `${date}<br/>${lines}`
        },
      },
      series: seriesData.filter((s) => {
        if (s.name === 'Portfolio $') return showPortfolio
        if (s.name === 'Portfolio €') return showPortfolioEur
        return true
      }).map((s) => ({
        name: s.name,
        type: 'line',
        data: s.data,
        lineStyle: { color: s.color, width: s.width, type: s.dashed ? 'dashed' : 'solid' },
        itemStyle: { color: s.color },
        symbol: 'none',
        emphasis: { disabled: true },
        large: true,
        largeThreshold: 200,
      })),
      dataZoom: [{ type: 'inside', filterMode: 'none', zoomOnMouseWheel: true }],
    }
  }, [isDark, scale, seriesData, showPortfolio, showPortfolioEur])

  const fitAll = useCallback(() => {
    echartsRef.current?.getEchartsInstance().dispatchAction({ type: 'dataZoom', start: 0, end: 100 })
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
    startDateRef.current = newDate
    onStartDateChange(newDate)
    setActivePeriod(years === null ? 'MAX' : years)
    onRefresh()
  }, [onStartDateChange, onRefresh, minStartDate])

  // Data fetch — runs on every refresh
  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setSeriesData([])
    setStats([])

    const doFetch = async () => {
      const selectedAssets = selectedAssetsRef.current
      const showPortfolio = showPortfolioRef.current
      const showPortfolioEur = showPortfolioEurRef.current
      const startDate = startDateRef.current

      const activeAssets = selectedAssets.filter((a) => a.symbol)
      if (activeAssets.length === 0) { setLoading(false); return }

      const symbolsToFetch = activeAssets.map((a) => a.symbol)
      if (showPortfolioEur) symbolsToFetch.push('EURUSD=X')

      const response = await fetch(`/api/prices?symbols=${encodeURIComponent(symbolsToFetch.join(','))}`)
      if (cancelled) return
      if (!response.ok) { setLoading(false); return }
      const allPrices: PriceRecord[] = await response.json()
      if (cancelled) return

      const bySymbol: Record<string, PriceRecord[]> = {}
      for (const r of allPrices) {
        if (!bySymbol[r.symbol]) bySymbol[r.symbol] = []
        bySymbol[r.symbol].push(r)
      }

      const firstDates = activeAssets.map((a) => bySymbol[a.symbol]?.[0]?.date).filter(Boolean) as string[]
      if (!firstDates.length) { setLoading(false); return }
      const latestFirst = firstDates.reduce((a, b) => (a > b ? a : b))
      const effectiveStart = startDate > latestFirst ? startDate : latestFirst

      const normalizedBySymbol: Record<string, Record<string, number>> = {}
      const newSeriesData: SeriesEntry[] = []

      for (const asset of activeAssets) {
        if (cancelled) return
        const records = bySymbol[asset.symbol]
        if (!records?.length) continue
        const filtered = records.filter((r) => r.date >= effectiveStart)
        if (!filtered.length) continue
        const basePrice = filtered[0].adjClose || filtered[0].close
        if (!basePrice) continue

        normalizedBySymbol[asset.symbol] = {}
        const data: [number, number][] = filtered.map((r) => {
          const value = ((r.adjClose || r.close) / basePrice) * BASE_VALUE
          normalizedBySymbol[asset.symbol][r.date] = value
          return [dateToMs(r.date), value]
        })
        newSeriesData.push({ name: asset.name, color: asset.color, width: 1, dashed: false, data })
      }

      if (cancelled) return

      const assetsWithData = activeAssets.filter((a) => normalizedBySymbol[a.symbol])
      if (!assetsWithData.length) { setLoading(false); return }

      const refAsset = assetsWithData.reduce((a, b) =>
        Object.keys(normalizedBySymbol[a.symbol]).length >= Object.keys(normalizedBySymbol[b.symbol]).length ? a : b
      )
      const dates = Object.keys(normalizedBySymbol[refAsset.symbol]).sort()
      if (!dates.length) { setLoading(false); return }

      const newStats: SeriesStats[] = []

      for (const asset of assetsWithData) {
        const assetDates = Object.keys(normalizedBySymbol[asset.symbol]).sort()
        const values = assetDates.map((d) => normalizedBySymbol[asset.symbol][d])
        newStats.push({ name: asset.name, color: asset.color, ...calcStats(values, assetDates[0], assetDates[assetDates.length - 1]) })
      }

      if (showPortfolio && !cancelled) {
        const data: [number, number][] = dates.map((date) => {
          let value = 0
          for (const asset of assetsWithData) {
            const v = normalizedBySymbol[asset.symbol]?.[date]
            if (v !== undefined) value += v * (asset.weight / 100)
          }
          return [dateToMs(date), value]
        })
        newSeriesData.push({ name: 'Portfolio $', color: '#ef4444', width: 2, dashed: false, data })
        const portValues = data.map((d) => d[1])
        newStats.push({ name: 'Portfolio $', color: '#ef4444', ...calcStats(portValues, dates[0], dates[dates.length - 1]) })
      }

      if (showPortfolioEur && !cancelled) {
        const eurRecords = bySymbol['EURUSD=X'] ?? []
        const eurByDate: Record<string, number> = {}
        for (const r of eurRecords) eurByDate[r.date] = r.close || r.adjClose
        const eurSortedDates = Object.keys(eurByDate).sort()
        const baseEurRate = lookupRate(effectiveStart, eurByDate, eurSortedDates)

        if (baseEurRate) {
          const eurData: [number, number][] = dates.flatMap((date) => {
            let usdValue = 0
            for (const asset of assetsWithData) {
              const v = normalizedBySymbol[asset.symbol]?.[date]
              if (v !== undefined) usdValue += v * (asset.weight / 100)
            }
            const eurRate = lookupRate(date, eurByDate, eurSortedDates)
            if (!eurRate) return []
            return [[dateToMs(date), usdValue * (baseEurRate / eurRate)] as [number, number]]
          })
          if (eurData.length > 0 && !cancelled) {
            newSeriesData.push({ name: 'Portfolio €', color: '#22c55e', width: 2, dashed: true, data: eurData })
            const eurValues = eurData.map((d) => d[1])
            const eurDates = eurData.map((d) => new Date(d[0]).toISOString().split('T')[0])
            newStats.push({ name: 'Portfolio €', color: '#22c55e', dashed: true, ...calcStats(eurValues, eurDates[0], eurDates[eurDates.length - 1]) })
          }
        }
      }

      if (cancelled) return
      maxDateRef.current = dates[dates.length - 1]
      setSeriesData(newSeriesData)
      setStats(newStats)
      setLoading(false)
    }

    doFetch()
    return () => { cancelled = true }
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

      <div
        className="w-full rounded-lg overflow-hidden border border-gray-200 dark:border-gray-700"
        style={{ height: chartHeight }}
      >
        {loading ? (
          <div className="w-full h-full flex items-center justify-center">
            <span className="text-xs text-gray-400">Carregant dades...</span>
          </div>
        ) : (
          <ReactECharts
            ref={echartsRef}
            option={option}
            style={{ width: '100%', height: '100%' }}
            notMerge={false}
            opts={{ renderer: 'canvas' }}
          />
        )}
      </div>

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
