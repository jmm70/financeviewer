import { NextRequest, NextResponse } from 'next/server'
import connectToDatabase from '@/lib/mongodb'
import PriceData from '@/lib/models/PriceData'

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const symbolsParam = searchParams.get('symbols')

    if (!symbolsParam) {
      return NextResponse.json(
        { error: 'symbols query parameter is required' },
        { status: 400 }
      )
    }

    const symbols = symbolsParam.split(',').map((s) => s.trim()).filter(Boolean)

    if (symbols.length === 0) {
      return NextResponse.json(
        { error: 'At least one symbol is required' },
        { status: 400 }
      )
    }

    await connectToDatabase()

    const prices = await PriceData.find(
      { symbol: { $in: symbols } },
      { symbol: 1, date: 1, close: 1, adjClose: 1, _id: 0 }
    ).sort({ date: 1 })

    const result = prices.map((p) => ({
      symbol: p.symbol,
      date: p.date.toISOString().split('T')[0],
      close: p.close,
      adjClose: p.adjClose,
    }))

    return NextResponse.json(result)
  } catch (error) {
    console.error('Prices fetch error:', error)
    return NextResponse.json(
      { error: 'Failed to fetch prices', details: String(error) },
      { status: 500 }
    )
  }
}
