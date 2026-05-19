import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { Payment } from './models/Payment.js';
import { Wallet } from './models/Wallet.js';

const PORT = Number(process.env.PORT) || 8080;
const MONGODB_URI = process.env.MONGODB_URI || '';
const KEY_ID = process.env.RAZORPAY_KEY_ID || '';
const KEY_SECRET = process.env.RAZORPAY_KEY_SECRET || '';
const PAYMENT_API_SECRET = process.env.PAYMENT_API_SECRET || '';

function razorpayBasicAuth() {
  const token = Buffer.from(`${KEY_ID}:${KEY_SECRET}`).toString('base64');
  return `Basic ${token}`;
}

function requireBearer(req, res, next) {
  if (!PAYMENT_API_SECRET) {
    return res.status(500).json({ error: 'Server misconfigured: PAYMENT_API_SECRET' });
  }
  const auth = req.headers.authorization || '';
  const expected = `Bearer ${PAYMENT_API_SECRET}`;
  if (auth !== expected) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  next();
}

const app = express();
app.use(cors({ origin: true }));
app.use(express.json());

app.get('/health', (_req, res) => {
  res.json({ ok: true });
});

app.post('/api/payments/create-order', requireBearer, async (req, res) => {
  try {
    if (!KEY_ID || !KEY_SECRET) {
      return res.status(500).json({ error: 'Missing Razorpay keys' });
    }

    const { amount, currency = 'INR', device_id } = req.body;
    if (!amount || typeof amount !== 'number' || amount < 100) {
      return res.status(400).json({ error: 'amount (paise) must be >= 100' });
    }

    const receipt = `d_${String(device_id || 'anon').slice(0, 12)}_${Date.now()}`;
    const rz = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: razorpayBasicAuth(),
      },
      body: JSON.stringify({
        amount,
        currency,
        receipt,
        notes: { device_id: device_id || '' },
      }),
    });

    const body = await rz.json();
    if (!rz.ok) {
      return res.status(400).json({
        error: body?.description || body?.error?.description || 'Order failed',
      });
    }

    return res.json({
      order_id: body.id,
      amount: body.amount,
      currency: body.currency,
    });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
});

app.post('/api/payments/verify', requireBearer, async (req, res) => {
  try {
    if (!KEY_ID || !KEY_SECRET) {
      return res.status(500).json({ error: 'Missing Razorpay keys' });
    }

    const { razorpay_order_id, razorpay_payment_id, razorpay_signature, device_id } =
      req.body;

    if (
      !razorpay_order_id ||
      !razorpay_payment_id ||
      !razorpay_signature ||
      !device_id
    ) {
      return res.status(400).json({ error: 'Missing payment fields' });
    }

    const expected = crypto
      .createHmac('sha256', KEY_SECRET)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest('hex');

    if (expected !== razorpay_signature) {
      return res.status(400).json({ error: 'Invalid signature' });
    }

    const orderRes = await fetch(
      `https://api.razorpay.com/v1/orders/${razorpay_order_id}`,
      { headers: { Authorization: razorpayBasicAuth() } },
    );
    const order = await orderRes.json();
    if (!orderRes.ok || typeof order.amount !== 'number') {
      return res.status(400).json({ error: 'Could not load order' });
    }

    const creditsAdded = Math.max(1, Math.floor(order.amount / 100));

    try {
      await Payment.create({
        razorpay_order_id,
        razorpay_payment_id,
        device_id,
        amount_paise: order.amount,
        currency: order.currency || 'INR',
        credits_added: creditsAdded,
        status: 'verified',
      });
    } catch (e) {
      if (e.code === 11000) {
        const wallet = await Wallet.findOne({ device_id });
        return res.json({
          credits_added: 0,
          credits_total: wallet?.credits ?? 0,
          duplicate: true,
        });
      }
      throw e;
    }

    const wallet = await Wallet.findOneAndUpdate(
      { device_id },
      { $inc: { credits: creditsAdded } },
      { upsert: true, new: true },
    );

    return res.json({
      credits_added: creditsAdded,
      credits_total: wallet.credits,
    });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
});

async function main() {
  if (!MONGODB_URI) {
    console.error('MONGODB_URI is required');
    process.exit(1);
  }
  await mongoose.connect(MONGODB_URI);
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Payment API listening on ${PORT}`);
  });
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
