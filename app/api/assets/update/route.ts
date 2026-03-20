// Vercel: allow up to 60s for updating all symbols with recent data
export const maxDuration = 60

import { NextResponse } from 'next/server'
import connectToDatabase from '@/lib/mongodb'
import PriceData from '@/lib/models/PriceData'
import { ASSETS } from '@/lib/assets'
import YahooFinance from 'yahoo-finance2'

const yahooFinance = new YahooFinance({ suppressNotices: ['yahooSurvey', 'ripHistorical'] })

interface UpdateResult {
  symbol: string
  newRecords: number
}

export async function POST() {
  try {
    await connectToDatabase()

    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const todayStr = today.toISOString().split('T')[0]

    const updated: UpdateResult[] = []

    for (const asset of ASSETS) {
      try {
        // Find the latest date in the prices collection for this symbol
        const latest = await PriceData.findOne(
          { symbol: asset.symbol },
          { date: 1 },
          { sort: { date: -1 } }
        )

        let fromDate: Date
        if (latest) {
          // Start from the day after the latest record
          fromDate = new Date(latest.date)
          fromDate.setDate(fromDate.getDate() + 1)
          fromDate.setHours(0, 0, 0, 0)
        } else {
          // No data at all, start from 2010
          fromDate = new Date('2010-01-01')
        }

        // If fromDate is today or in the future, skip
        if (fromDate >= today) {
          updated.push({ symbol: asset.symbol, newRecords: 0 })
          continue
        }

        const fromDateStr = fromDate.toISOString().split('T')[0]

        const chartResult = await yahooFinance.chart(asset.symbol, {
          period1: fromDateStr,
          period2: todayStr,
          interval: '1d',
        }, { validateResult: false }) as { quotes?: Array<Record<string, unknown>> }

        const historical = chartResult?.quotes ?? []

        let insertedCount = 0
        if (historical.length > 0) {
          const docs = historical
            .filter((row) => row.close != null)
            .map((row) => ({
              symbol: asset.symbol,
              date: new Date(row.date as string),
              open: (row.open as number) ?? 0,
              high: (row.high as number) ?? 0,
              low: (row.low as number) ?? 0,
              close: (row.close as number) ?? 0,
              volume: (row.volume as number) ?? 0,
              adjClose: (row.adjclose as number) ?? (row.close as number) ?? 0,
            }))

          try {
            const result = await PriceData.insertMany(docs, { ordered: false })
            insertedCount = result.length
          } catch (insertErr: unknown) {
            if (
              insertErr &&
              typeof insertErr === 'object' &&
              'insertedDocs' in insertErr
            ) {
              const bulkErr = insertErr as { insertedDocs: unknown[] }
              insertedCount = bulkErr.insertedDocs.length
            } else if (
              insertErr &&
              typeof insertErr === 'object' &&
              'result' in insertErr
            ) {
              const bulkErr = insertErr as { result: { insertedCount: number } }
              insertedCount = bulkErr.result.insertedCount
            }
          }
        }

        updated.push({ symbol: asset.symbol, newRecords: insertedCount })

        // Small delay to avoid rate limiting
        await new Promise((resolve) => setTimeout(resolve, 100))
      } catch (symbolErr) {
        console.error(`Error updating ${asset.symbol}:`, symbolErr)
        updated.push({ symbol: asset.symbol, newRecords: 0 })
      }
    }

    const totalNew = updated.reduce((sum, u) => sum + u.newRecords, 0)

    return NextResponse.json({
      message: `Update complete. Added ${totalNew} new records across ${ASSETS.length} assets.`,
      updated,
    })
  } catch (error) {
    console.error('Update error:', error)
    return NextResponse.json(
      { error: 'Failed to update data', details: String(error) },
      { status: 500 }
    )
  }
}
