// backend/src/modules/subscriptions/payments/crypto.ts
// HMAC-MD5 підпис для WayForPay (генерація + верифікація)
// Приклад: verifySignature(req.body) → true/false

import crypto from 'crypto';
import type { PaymentCallbackData } from '../../types.js';

const MERCHANT_ACCOUNT = process.env.WAYFORPAY_MERCHANT ?? '';
const MERCHANT_SECRET  = process.env.WAYFORPAY_SECRET ?? '';

/** Будує рядок підпису за специфікацією WayForPay та хешує HMAC-MD5 */
export function generateSignature(data: PaymentCallbackData): string {
  const str = [
    MERCHANT_ACCOUNT,
    data.order_reference,
    data.amount.toString(),
    data.currency,
    ...(data.product_name  ?? []),
    ...(data.product_count ?? []).map(String),
    ...(data.product_price ?? []).map(String),
  ].join(';');

  return crypto.createHmac('md5', MERCHANT_SECRET).update(str).digest('hex');
}

/** Порівнює merchant_signature з обчисленим підписом */
export function verifySignature(payload: unknown): boolean {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload) || !MERCHANT_ACCOUNT || !MERCHANT_SECRET) return false;
  const data = payload as Record<string, unknown>;
  for (const [camel, snake] of [['merchantAccount', 'merchant_account'], ['orderReference', 'order_reference'], ['authCode', 'auth_code'], ['cardPan', 'card_pan'], ['transactionStatus', 'transaction_status'], ['reasonCode', 'reason_code'], ['merchantSignature', 'merchant_signature']]) {
    if (data[camel] != null && data[snake] != null && String(data[camel]) !== String(data[snake])) return false;
  }
  const get = (camel: string, snake: string) => data[camel] ?? data[snake];
  const merchant = get('merchantAccount', 'merchant_account');
  const order = get('orderReference', 'order_reference');
  const amount = data.amount;
  const currency = data.currency;
  const authCode = get('authCode', 'auth_code');
  const cardPan = get('cardPan', 'card_pan');
  const status = get('transactionStatus', 'transaction_status');
  const reason = get('reasonCode', 'reason_code');
  const signature = get('merchantSignature', 'merchant_signature');
  const validText = (value: unknown) => typeof value === 'string' && value.length > 0 && value.trim() === value && !value.includes(';');
  if (!validText(merchant) || merchant !== MERCHANT_ACCOUNT || !validText(order) || !validText(currency) || !validText(status)) return false;
  if (typeof authCode !== 'string' || authCode.includes(';') || typeof cardPan !== 'string' || cardPan.includes(';')) return false;
  if ((typeof amount !== 'string' && typeof amount !== 'number') || !/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(String(amount))) return false;
  if ((typeof reason !== 'string' && typeof reason !== 'number') || !/^\d+$/.test(String(reason))) return false;
  if (typeof signature !== 'string') return false;
  const signed = [merchant, order, String(amount), currency, authCode, cardPan, status, String(reason)].join(';');
  const expected = crypto.createHmac('md5', MERCHANT_SECRET).update(signed, 'utf8').digest('hex');
  const actual = signature.trim().toLowerCase();
  // FIX 2026-05-25 SIGNATURE_SAFE: avoid RangeError on malformed/dev signatures.
  if (!/^[0-9a-f]{32}$/i.test(actual)) return false;
  const expectedBuf = Buffer.from(expected, 'utf8');
  const actualBuf = Buffer.from(actual, 'utf8');
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}
