import mongoose from 'mongoose';

const paymentSchema = new mongoose.Schema(
  {
    razorpay_order_id: { type: String, required: true, index: true },
    razorpay_payment_id: { type: String, required: true, unique: true },
    device_id: { type: String, required: true, index: true },
    amount_paise: { type: Number, required: true },
    currency: { type: String, default: 'INR' },
    credits_added: { type: Number, required: true },
    status: {
      type: String,
      enum: ['verified', 'duplicate'],
      default: 'verified',
    },
  },
  { timestamps: true },
);

export const Payment = mongoose.models.Payment || mongoose.model('Payment', paymentSchema);
