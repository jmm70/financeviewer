import { NextRequest, NextResponse } from 'next/server'
import connectToDatabase from '@/lib/mongodb'
import Asset from '@/lib/models/Asset'
import PriceData from '@/lib/models/PriceData'
import { ASSETS } from '@/lib/assets'
import YahooFinance from 'yahoo-finance2'

export const maxDuration = 60

const yahooFinance = new YahooFinance({ suppressNotices: ['yahooSurvey', 'ripHistorical'] })

async function insertDocs(docs: object[]) {
  if (docs.length === 0) return 0
  try {
    const result = await PriceData.insertMany(docs, { ordered: false })
    return result.length
  } catch (err: unknown) {
    if (err && typeof err === 'object' && 'insertedDocs' in err)
      return (err as { insertedDocs: unknown[] }).insertedDocs.length
    if (err && typeof err === 'object' && 'result' in err)
      return (err as { result: { insertedCount: number } }).result.insertedCount
    return 0
  }
}

export async function POST(req: NextRequest) {
  try {
    await connectToDatabase()

    let body: { symbol?: string } = {}
    try { body = await req.json() } catch { /* no body */ }

    // ── Seed asset metadata only ─────────────────────────────────────────────
    if (!body.symbol) {
      for (const asset of ASSETS) {
        await Asset.updateOne({ symbol: asset.symbol }, { $set: asset }, { upsert: true })
      }
      return NextResponse.json({ message: `Seeded metadata for ${ASSETS.length} assets.`, count: 0 })
    }

    // ── Fetch history year-by-year using chart() ──────────────────────────────
    const asset = ASSETS.find((a) => a.symbol === body.symbol)
    if (!asset) {
      return NextResponse.json({ error: `Unknown symbol: ${body.symbol}` }, { status: 400 })
    }

    const currentYear = new Date().getFullYear()
    let totalInserted = 0

    for (let year = 2010; year <= currentYear; year++) {
      const period1 = `${year}-01-01`
      const period2 = year === currentYear
        ? new Date().toISOString().split('T')[0]
        : `${year}-12-31`

      try {
        const result = await yahooFinance.chart(asset.symbol, {
          period1,
          period2,
          interval: '1d',
        }, { validateResult: false }) as { quotes?: Array<Record<string, unknown>> }

        const rows = result?.quotes ?? []

        if (rows.length > 0) {
          const docs = rows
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
          totalInserted += await insertDocs(docs)
          console.log(`[seed] ${asset.symbol} ${year}: inserted ${docs.length}`)
        }
      } catch (yearErr) {
        console.error(`[seed] ${asset.symbol} ${year}:`, String(yearErr))
      }
    }

    return NextResponse.json({
      message: `Inserted ${totalInserted} records for ${asset.symbol}.`,
      symbol: asset.symbol,
      count: totalInserted,
    })
  } catch (error) {
    console.error('Seed error:', error)
    return NextResponse.json(
      { error: 'Failed to seed data', details: String(error) },
      { status: 500 }
    )
  }
}
