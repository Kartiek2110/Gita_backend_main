import mongoose from 'mongoose';

const walletSchema = new mongoose.Schema(
  {
    device_id: { type: String, required: true, unique: true, index: true },
    credits: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true },
);

export const Wallet = mongoose.models.Wallet || mongoose.model('Wallet', walletSchema);
