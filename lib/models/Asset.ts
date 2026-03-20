import mongoose, { Schema, Document, Model } from 'mongoose'

export interface IAsset extends Document {
  symbol: string
  name: string
  type: 'index' | 'etf'
}

const AssetSchema: Schema = new Schema(
  {
    symbol: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    type: { type: String, enum: ['index', 'etf'], required: true },
  },
  {
    collection: 'assets',
    timestamps: false,
  }
)

const Asset: Model<IAsset> =
  mongoose.models.Asset || mongoose.model<IAsset>('Asset', AssetSchema)

export default Asset
