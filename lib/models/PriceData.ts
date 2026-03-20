import mongoose, { Schema, Document, Model } from 'mongoose'

export interface IPriceData extends Document {
  symbol: string
  date: Date
  open: number
  high: number
  low: number
  close: number
  volume: number
  adjClose: number
}

const PriceDataSchema: Schema = new Schema(
  {
    symbol: { type: String, required: true },
    date: { type: Date, required: true },
    open: { type: Number },
    high: { type: Number },
    low: { type: Number },
    close: { type: Number },
    volume: { type: Number },
    adjClose: { type: Number },
  },
  {
    collection: 'prices',
    timestamps: false,
  }
)

PriceDataSchema.index({ symbol: 1, date: 1 }, { unique: true })

const PriceData: Model<IPriceData> =
  mongoose.models.PriceData || mongoose.model<IPriceData>('PriceData', PriceDataSchema)

export default PriceData
