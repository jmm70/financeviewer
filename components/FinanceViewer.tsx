'use client'

import { useState, useCallback } from 'react'
import { Database, RefreshCw } from 'lucide-react'
import ThemeToggle from './ThemeToggle'
import PriceChart, { SelectedAsset } from './PriceChart'
import { ASSETS, SELECTABLE_ASSETS } from '@/lib/assets'

const ASSET_COLORS = ['#3b82f6', '#f59e0b', '#8b5cf6', '#06b6d4', '#f97316']

const MAX_ASSETS = 5

interface AssetRow {
  symbol: string
  weight: number
}

interface UpdateResult {
  symbol: string
  newRecords: number
}

export default function FinanceViewer() {
  const [assetRows, setAssetRows] = useState<AssetRow[]>([
    { symbol: 'SPY', weight: 60 },
    { symbol: 'TLT', weight: 40 },
    { symbol: '', weight: 0 },
    { symbol: '', weight: 0 },
    { symbol: '', weight: 0 },
  ])
  const [showPortfolio, setShowPortfolio] = useState(true)
  const [showPortfolioEur, setShowPortfolioEur] = useState(true)
  const [scale, setScale] = useState<'normal' | 'log'>('normal')
  const [startDate, setStartDate] = useState('2010-01-01')
  const MIN_START_DATE = '2010-01-01'
  const [seedLoading, setSeedLoading] = useState(false)
  const [seedProgress, setSeedProgress] = useState<{ current: number; total: number } | null>(null)
  const [updateLoading, setUpdateLoading] = useState(false)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [statusType, setStatusType] = useState<'success' | 'error' | 'info'>('info')
  const [refreshKey, setRefreshKey] = useState(0)
  const handleRefresh = useCallback(() => setRefreshKey((k) => k + 1), [])

  const activeRows = assetRows.filter((r) => r.symbol !== '')
  const totalWeight = activeRows.reduce((sum, r) => sum + r.weight, 0)
  const weightError = activeRows.length > 0 && Math.abs(totalWeight - 100) > 0.01

  const selectedAssets: SelectedAsset[] = assetRows
    .map((row, i) => ({
      symbol: row.symbol,
      name: ASSETS.find((a) => a.symbol === row.symbol)?.name ?? row.symbol,
      color: ASSET_COLORS[i],
      weight: row.weight,
    }))
    .filter((a) => a.symbol !== '')

  const handleSymbolChange = (index: number, symbol: string) => {
    setAssetRows((prev) => {
      const updated = [...prev]
      updated[index] = { ...updated[index], symbol }
      return updated
    })
  }

  const handleWeightChange = (index: number, weight: number) => {
    setAssetRows((prev) => {
      const updated = [...prev]
      updated[index] = { ...updated[index], weight: isNaN(weight) ? 0 : weight }
      return updated
    })
  }

  const handleSeed = async () => {
    setSeedLoading(true)
    setSeedProgress(null)
    setStatusMessage('Seeding asset metadata...')
    setStatusType('info')
    try {
      // Step 1: seed asset metadata (fast)
      const metaRes = await fetch('/api/assets/seed', { method: 'POST' })
      if (!metaRes.ok) {
        const data = await metaRes.json()
        throw new Error(data.error ?? 'Failed to seed metadata')
      }

      // Step 2: seed historical prices one symbol at a time
      let totalInserted = 0
      for (let i = 0; i < ASSETS.length; i++) {
        const asset = ASSETS[i]
        setSeedProgress({ current: i + 1, total: ASSETS.length })
        setStatusMessage(`Fetching ${asset.symbol} (${i + 1}/${ASSETS.length})...`)

        const res = await fetch('/api/assets/seed', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ symbol: asset.symbol }),
        })
        const data = await res.json()
        if (res.ok) {
          totalInserted += data.count ?? 0
        } else {
          console.error(`Seed error for ${asset.symbol}:`, data.error)
        }
      }

      setStatusMessage(`Seed complete. Inserted ${totalInserted} total price records.`)
      setStatusType('success')
    } catch (err) {
      setStatusMessage(`Error: ${String(err)}`)
      setStatusType('error')
    } finally {
      setSeedLoading(false)
      setSeedProgress(null)
    }
  }

  const handleUpdate = async () => {
    setUpdateLoading(true)
    setStatusMessage('Fetching recent data...')
    setStatusType('info')
    try {
      const res = await fetch('/api/assets/update', { method: 'POST' })
      const data = await res.json()
      if (res.ok) {
        const details = (data.updated as UpdateResult[])
          .filter((u) => u.newRecords > 0)
          .map((u) => `${u.symbol}: +${u.newRecords}`)
          .join(', ')
        const summary = details
          ? `${data.message} (${details})`
          : data.message ?? 'Update complete. No new records.'
        setStatusMessage(summary)
        setStatusType('success')
      } else {
        setStatusMessage(`Error: ${data.error ?? 'Unknown error'}`)
        setStatusType('error')
      }
    } catch (err) {
      setStatusMessage(`Network error: ${String(err)}`)
      setStatusType('error')
    } finally {
      setUpdateLoading(false)
    }
  }

  const statusColors = {
    success: 'bg-green-50 dark:bg-green-900/20 text-green-800 dark:text-green-300 border-green-200 dark:border-green-800',
    error: 'bg-red-50 dark:bg-red-900/20 text-red-800 dark:text-red-300 border-red-200 dark:border-red-800',
    info: 'bg-blue-50 dark:bg-blue-900/20 text-blue-800 dark:text-blue-300 border-blue-200 dark:border-blue-800',
  }

  return (
    <div className="min-h-screen bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100">
      <div className="max-w-7xl mx-auto px-3 py-3">
        {/* Header */}
        <header className="flex items-center justify-between mb-3">
          <h1 className="text-lg font-bold text-gray-900 dark:text-gray-100">
            Finance Viewer
          </h1>
          <div className="flex items-center gap-2 flex-wrap justify-end">
            {/* Portfolio USD toggle */}
            <label className="flex items-center gap-1 cursor-pointer">
              <input
                type="checkbox"
                checked={showPortfolio}
                onChange={(e) => setShowPortfolio(e.target.checked)}
                className="w-3.5 h-3.5 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
              />
              <span className="text-xs font-medium text-gray-700 dark:text-gray-300">Port. $</span>
              <span className="inline-block w-2.5 h-2.5 rounded-full" style={{ backgroundColor: '#ef4444' }} />
            </label>
            {/* Portfolio EUR toggle */}
            <label className="flex items-center gap-1 cursor-pointer">
              <input
                type="checkbox"
                checked={showPortfolioEur}
                onChange={(e) => setShowPortfolioEur(e.target.checked)}
                className="w-3.5 h-3.5 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
              />
              <span className="text-xs font-medium text-gray-700 dark:text-gray-300">Port. €</span>
              <span className="inline-block w-2.5 h-2.5 rounded-full" style={{ backgroundColor: '#22c55e' }} />
            </label>
            <ThemeToggle />
          </div>
        </header>

        {/* Chart */}
        <div className="mb-3 p-2 rounded-xl bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-800">
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
              Evolució — Base $10.000
            </h2>
            <div className="flex items-center gap-1.5">
              <label className="text-xs text-gray-500 dark:text-gray-400">Inici:</label>
              <input
                type="date"
                value={startDate}
                max={new Date().toISOString().split('T')[0]}
                onChange={(e) => setStartDate(e.target.value)}
                className="px-1.5 py-0.5 text-xs rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
          </div>
          <PriceChart
            selectedAssets={selectedAssets}
            showPortfolio={showPortfolio && !weightError}
            showPortfolioEur={showPortfolioEur && !weightError}
            scale={scale}
            onScaleChange={setScale}
            startDate={startDate}
            onStartDateChange={setStartDate}
            minStartDate={MIN_START_DATE}
            refreshKey={refreshKey}
            onRefresh={handleRefresh}
          />
        </div>

        {/* Asset Selector */}
        <div className="mb-3 p-2 rounded-xl bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-800">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 mb-2">
            Assets (màx. {MAX_ASSETS})
          </h2>

          <div className="space-y-1.5">
            {assetRows.map((row, index) => (
              <div key={index} className="flex items-center gap-2">
                <div
                  className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                  style={{ backgroundColor: ASSET_COLORS[index] }}
                />
                <select
                  value={row.symbol}
                  onChange={(e) => handleSymbolChange(index, e.target.value)}
                  className="flex-1 px-2 py-1 text-xs rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-1 focus:ring-blue-500"
                >
                  <option value="">— None —</option>
                  {ASSETS.filter((a) => SELECTABLE_ASSETS.includes(a.symbol)).map((asset) => (
                    <option key={asset.symbol} value={asset.symbol}>
                      {asset.symbol} — {asset.name}
                    </option>
                  ))}
                </select>
                <div className="flex items-center gap-0.5 flex-shrink-0">
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step={1}
                    value={row.symbol ? row.weight : ''}
                    disabled={!row.symbol}
                    onChange={(e) => handleWeightChange(index, parseFloat(e.target.value))}
                    placeholder="0"
                    className="w-14 px-1.5 py-1 text-xs rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:opacity-40 disabled:cursor-not-allowed"
                  />
                  <span className="text-xs text-gray-500 dark:text-gray-400">%</span>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-2 flex items-center gap-3">
            <span className="text-xs text-gray-600 dark:text-gray-400">
              Total:{' '}
              <span className={`font-semibold ${weightError ? 'text-red-600 dark:text-red-400' : 'text-green-600 dark:text-green-400'}`}>
                {totalWeight.toFixed(1)}%
              </span>
            </span>
            {weightError && (
              <span className="text-xs text-red-600 dark:text-red-400 font-medium">
                Ha de ser 100%
              </span>
            )}
            <button
              onClick={handleRefresh}
              disabled={weightError}
              className="ml-auto flex items-center gap-1.5 px-3 py-1 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-300 dark:disabled:bg-gray-700 disabled:cursor-not-allowed text-white rounded text-xs font-medium transition-colors"
            >
              <RefreshCw className="w-3 h-3" />
              Actualitzar
            </button>
          </div>
        </div>

        {/* Data Management */}
        <div className="p-2 rounded-xl bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-800">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400 mb-2">
            Data Management
          </h2>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={handleSeed}
              disabled={seedLoading || updateLoading}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:bg-indigo-400 text-white rounded text-xs font-medium transition-colors"
            >
              <Database className={`w-3.5 h-3.5 ${seedLoading ? 'animate-pulse' : ''}`} />
              {seedLoading
                ? seedProgress
                  ? `Seeding... (${seedProgress.current}/${seedProgress.total})`
                  : 'Seeding...'
                : 'Seed Historical Data'}
            </button>
            <button
              onClick={handleUpdate}
              disabled={seedLoading || updateLoading}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-400 text-white rounded text-xs font-medium transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${updateLoading ? 'animate-spin' : ''}`} />
              {updateLoading ? 'Updating...' : 'Update Recent Data'}
            </button>
          </div>

          {statusMessage && (
            <div className={`mt-2 px-3 py-1.5 rounded border text-xs ${statusColors[statusType]}`}>
              {statusMessage}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
