import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import { GoogleGenAI, Type } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const isProd = process.env.NODE_ENV === 'production';

let cachedTtsAi: GoogleGenAI | null = null;

function getTtsClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  if (!cachedTtsAi) {
    // speechMetadata and speechConfig require v1beta (SDK 3.0+ defaults to v1).
    cachedTtsAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedTtsAi;
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function computeBlockHash(payload: {
  prevHash: string;
  type: string;
  akad: string;
  title: string;
  amountIdr: number;
  currency: string;
  paymentMethod: string;
  sdgGoal: string;
  createdBy: string;
  salt: string;
}): string {
  const canonical = [
    payload.prevHash,
    payload.type,
    payload.akad,
    payload.title,
    String(payload.amountIdr),
    payload.currency,
    payload.paymentMethod,
    payload.sdgGoal,
    payload.createdBy,
    payload.salt,
  ].join('|');
  return crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '512kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  // --- Real-Time Gold & Silver Price Estimator (XAU / XAG + USD/IDR) ---
  interface MetalsPriceCache {
    fetchedAtMs: number;
    data: {
      source: 'live_spot' | 'referensi_pasar';
      updatedAt: string;
      usdIdrRate: number;
      goldUsdPerOz: number;
      silverUsdPerOz: number;
      goldIdrPerGram: number;
      silverIdrPerGram: number;
      dirhamIdr: number; // 1 Dirham = 2.975g pure silver
      dinarIdr: number;  // 1 Dinar = 4.25g gold
      nisabGoldAnnualIdr: number;   // 85g gold
      nisabGoldMonthlyIdr: number;
      nisabSilverAnnualIdr: number; // 595g silver (200 Dirham)
      nisabSilverMonthlyIdr: number;
    };
  }

  let metalsCache: MetalsPriceCache | null = null;
  const TROY_OZ_TO_GRAMS = 31.1034768;

  app.get('/api/metals/prices', async (req, res) => {
    const forceRefresh = req.query.refresh === '1';
    const nowMs = Date.now();
    if (!forceRefresh && metalsCache && nowMs - metalsCache.fetchedAtMs < 10 * 60 * 1000) {
      res.json(metalsCache.data);
      return;
    }

    let source: 'live_spot' | 'referensi_pasar' = 'referensi_pasar';
    let goldUsdPerOz = 2665.0;
    let silverUsdPerOz = 31.4;
    let usdIdrRate = 16050;

    try {
      const [xauRes, xagRes, fxRes] = await Promise.all([
        fetch('https://api.gold-api.com/price/XAU', { signal: AbortSignal.timeout(3500) }),
        fetch('https://api.gold-api.com/price/XAG', { signal: AbortSignal.timeout(3500) }),
        fetch('https://open.er-api.com/v6/latest/USD', { signal: AbortSignal.timeout(3500) }),
      ]);

      let liveHits = 0;
      if (xauRes.ok) {
        const xauJson = (await xauRes.json()) as { price?: number };
        if (typeof xauJson.price === 'number' && xauJson.price > 500) {
          goldUsdPerOz = xauJson.price;
          liveHits += 1;
        }
      }
      if (xagRes.ok) {
        const xagJson = (await xagRes.json()) as { price?: number };
        if (typeof xagJson.price === 'number' && xagJson.price > 5) {
          silverUsdPerOz = xagJson.price;
          liveHits += 1;
        }
      }
      if (fxRes.ok) {
        const fxJson = (await fxRes.json()) as { rates?: { IDR?: number } };
        if (typeof fxJson.rates?.IDR === 'number' && fxJson.rates.IDR > 5000) {
          usdIdrRate = fxJson.rates.IDR;
          liveHits += 1;
        }
      }
      if (liveHits >= 2) {
        source = 'live_spot';
      }
    } catch {
      // Fall back to calibrated market reference rates if external feeds are unreachable
    }

    const goldIdrPerGram = Math.round((goldUsdPerOz / TROY_OZ_TO_GRAMS) * usdIdrRate);
    const silverIdrPerGram = Math.round((silverUsdPerOz / TROY_OZ_TO_GRAMS) * usdIdrRate);
    const nisabGoldAnnualIdr = goldIdrPerGram * 85;
    const nisabSilverAnnualIdr = silverIdrPerGram * 595;

    const data: MetalsPriceCache['data'] = {
      source,
      updatedAt: new Date(nowMs).toISOString(),
      usdIdrRate: Math.round(usdIdrRate),
      goldUsdPerOz: Number(goldUsdPerOz.toFixed(2)),
      silverUsdPerOz: Number(silverUsdPerOz.toFixed(2)),
      goldIdrPerGram,
      silverIdrPerGram,
      dirhamIdr: Math.round(silverIdrPerGram * 2.975),
      dinarIdr: Math.round(goldIdrPerGram * 4.25),
      nisabGoldAnnualIdr,
      nisabGoldMonthlyIdr: Math.round(nisabGoldAnnualIdr / 12),
      nisabSilverAnnualIdr,
      nisabSilverMonthlyIdr: Math.round(nisabSilverAnnualIdr / 12),
    };

    metalsCache = { fetchedAtMs: nowMs, data };
    res.json(data);
  });

  app.post('/api/ledger/seal', (req, res) => {
    const body = req.body ?? {};
    const prevHash =
      typeof body.prevHash === 'string' && /^[a-f0-9]{64}$/.test(body.prevHash)
        ? body.prevHash
        : '0'.repeat(64);
    const type = typeof body.type === 'string' ? body.type.slice(0, 30) : '';
    const akad = typeof body.akad === 'string' ? body.akad.slice(0, 30) : '';
    const title = typeof body.title === 'string' ? body.title.slice(0, 140) : '';
    const amountIdr = typeof body.amountIdr === 'number' && Number.isFinite(body.amountIdr) ? body.amountIdr : 0;
    const currency = typeof body.currency === 'string' ? body.currency.slice(0, 10) : 'IDR';
    const paymentMethod = typeof body.paymentMethod === 'string' ? body.paymentMethod.slice(0, 50) : '';
    const sdgGoal = typeof body.sdgGoal === 'string' ? body.sdgGoal.slice(0, 10) : 'SDG8';
    const createdBy = typeof body.createdBy === 'string' ? body.createdBy.slice(0, 128) : '';

    if (!type || !akad || !title || amountIdr <= 0 || !paymentMethod || !createdBy) {
      res.status(400).json({ error: 'Data transaksi tidak lengkap untuk penyegelan blockchain.' });
      return;
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const blockHash = computeBlockHash({
      prevHash,
      type,
      akad,
      title,
      amountIdr,
      currency,
      paymentMethod,
      sdgGoal,
      createdBy,
      salt,
    });

    res.json({
      prevHash,
      blockHash,
      sealedAt: new Date().toISOString(),
    });
  });

  app.post('/api/ledger/verify', (req, res) => {
    const blocks = Array.isArray(req.body?.blocks) ? req.body.blocks : [];
    if (blocks.length > 500) {
      res.status(400).json({ error: 'Maksimal 500 blok per verifikasi.' });
      return;
    }

    const brokenLinks: string[] = [];
    for (let i = 0; i < blocks.length; i++) {
      const current = blocks[i];
      if (
        !current ||
        typeof current.blockHash !== 'string' ||
        !/^[a-f0-9]{64}$/.test(current.blockHash) ||
        typeof current.prevHash !== 'string' ||
        !/^[a-f0-9]{64}$/.test(current.prevHash)
      ) {
        brokenLinks.push(String(current?.id ?? i));
        continue;
      }
      if (i > 0 && current.prevHash !== blocks[i - 1].blockHash) {
        brokenLinks.push(String(current.id ?? i));
      }
    }

    res.json({
      valid: brokenLinks.length === 0,
      totalBlocks: blocks.length,
      brokenLinks,
      verifiedAt: new Date().toISOString(),
    });
  });

  app.post('/api/integrations/sync-channel', (req, res) => {
    const allowedChannels = ['BSI VA', 'Bank Muamalat', 'QRIS Syariah', 'Tokopedia Halal', 'Shopee Barokah', 'HalalMart IBO'];
    const channel = typeof req.body?.channel === 'string' ? req.body.channel : '';
    const skuCount = typeof req.body?.skuCount === 'number' ? Math.max(0, Math.min(10000, Math.floor(req.body.skuCount))) : 0;

    if (!allowedChannels.includes(channel)) {
      res.status(400).json({ error: 'Kanal integrasi tidak terdaftar pada daftar aman platform.' });
      return;
    }

    const receiptId = 'SYNC-' + crypto.randomBytes(4).toString('hex').toUpperCase();
    res.json({
      channel,
      syncedSkus: skuCount,
      receiptId,
      timestamp: new Date().toISOString(),
      status: 'synchronized',
    });
  });

  // --- Real-Time QRIS & Sharia Payment Gateway Simulation Engine ---
  type PaymentStatus = 'waiting_payment' | 'processing_settlement' | 'settled' | 'cancelled' | 'expired';

  interface PaymentSession {
    paymentId: string;
    purpose: 'donation' | 'checkout';
    title: string;
    akad: string;
    txType: string;
    amountIdr: number;
    currency: string;
    channel: string;
    sdgGoal: string;
    prevHash: string;
    createdBy: string;
    qrisPayload: string;
    merchantLabel: string;
    storefrontName?: string;
    nmid?: string;
    vaNumber: string;
    status: PaymentStatus;
    settlementRef: string | null;
    blockHash: string | null;
    createdAt: string;
    expiresAt: string;
    expiresAtMs: number;
  }

  const paymentSessions = new Map<string, PaymentSession>();
  const paymentStreamClients = new Map<string, Set<express.Response>>();

  function crc16Ccitt(input: string): string {
    let crc = 0xffff;
    for (let i = 0; i < input.length; i++) {
      crc ^= input.charCodeAt(i) << 8;
      for (let j = 0; j < 8; j++) {
        crc = (crc & 0x8000) !== 0 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
      }
    }
    return crc.toString(16).toUpperCase().padStart(4, '0');
  }

  function emvTag(id: string, value: string): string {
    const len = String(value.length).padStart(2, '0');
    return `${id}${len}${value}`;
  }

  function parseEmvTlv(payload: string): { id: string; value: string }[] {
    const trimmed = payload.trim();
    const tags: { id: string; value: string }[] = [];
    let cursor = 0;
    while (cursor + 4 <= trimmed.length) {
      const id = trimmed.slice(cursor, cursor + 2);
      const lenStr = trimmed.slice(cursor + 2, cursor + 4);
      if (!/^\d{2}$/.test(id) || !/^\d{2}$/.test(lenStr)) return [];
      const len = Number(lenStr);
      const end = cursor + 4 + len;
      if (end > trimmed.length) return [];
      tags.push({ id, value: trimmed.slice(cursor + 4, end) });
      cursor = end;
    }
    return cursor === trimmed.length ? tags : [];
  }

  function buildEmvQrisPayload(
    paymentId: string,
    amountIdr: number,
    merchantName: string,
    nmid = '936004510000313001',
    city = 'JAKARTA',
  ): string {
    const safeMerchant = merchantName.replace(/[^a-zA-Z0-9 ._-]/g, '').slice(0, 25) || 'UKM ISLAMICITY 4B';
    const safeCity = city.replace(/[^a-zA-Z0-9 ._-]/g, '').slice(0, 15) || 'JAKARTA';
    const safeNmid = nmid.replace(/[^A-Za-z0-9._-]/g, '').slice(0, 24) || '936004510000313001';
    const amountStr = String(Math.round(amountIdr));
    const merchantAccount =
      emvTag('00', 'ID.CO.ISLAMICITY.WWW') +
      emvTag('01', safeNmid) +
      emvTag('02', paymentId.slice(0, 20));

    const bodyWithoutCrc =
      emvTag('00', '01') +
      emvTag('01', '12') + // Dynamic QRIS
      emvTag('26', merchantAccount) +
      emvTag('52', '8398') +
      emvTag('53', '360') + // IDR
      emvTag('54', amountStr) +
      emvTag('58', 'ID') +
      emvTag('59', safeMerchant) +
      emvTag('60', safeCity) +
      emvTag('61', '12950') +
      emvTag('62', emvTag('05', paymentId.slice(0, 20))) +
      '6304';

    return bodyWithoutCrc + crc16Ccitt(bodyWithoutCrc);
  }

  function buildDynamicFromCustomQris(
    baseQrisPayload: string,
    paymentId: string,
    amountIdr: number,
    merchantName: string,
    nmid: string,
    city: string,
  ): string {
    const parsed = parseEmvTlv(baseQrisPayload);
    if (parsed.length === 0 || !parsed.some((t) => t.id === '00')) {
      return buildEmvQrisPayload(paymentId, amountIdr, merchantName, nmid, city);
    }

    const filtered = parsed.filter((t) => t.id !== '63' && t.id !== '54' && t.id !== '01');
    const parts: string[] = [];
    let insertedDynamic = false;
    let insertedAmount = false;
    let hasTag62 = false;

    for (const tag of filtered) {
      if (tag.id === '00') {
        parts.push(emvTag('00', tag.value));
        parts.push(emvTag('01', '12'));
        insertedDynamic = true;
        continue;
      }
      if (!insertedAmount && Number(tag.id) > 54) {
        parts.push(emvTag('54', String(Math.round(amountIdr))));
        insertedAmount = true;
      }
      if (tag.id === '62') {
        hasTag62 = true;
        const subTags = parseEmvTlv(tag.value).filter((sub) => sub.id !== '05');
        const next62 = [...subTags, { id: '05', value: paymentId.slice(0, 20) }]
          .map((sub) => emvTag(sub.id, sub.value))
          .join('');
        parts.push(emvTag('62', next62));
        continue;
      }
      parts.push(emvTag(tag.id, tag.value));
    }

    if (!insertedDynamic) parts.unshift(emvTag('01', '12'));
    if (!insertedAmount) parts.push(emvTag('54', String(Math.round(amountIdr))));
    if (!hasTag62) parts.push(emvTag('62', emvTag('05', paymentId.slice(0, 20))));

    const bodyWithoutCrc = `${parts.join('')}6304`;
    return bodyWithoutCrc + crc16Ccitt(bodyWithoutCrc);
  }

  function generateVaNumber(channel: string): string {
    const prefixMap: Record<string, string> = {
      'BSI Virtual Account': '900451',
      'Bank Muamalat': '881147',
      'BCA Syariah': '772038',
      'Voucher Belanja Haji (VH)': '313500',
      'Saldo Dirham': '297510',
      'QRIS Syariah': '936004',
    };
    const prefix = prefixMap[channel] || '936004';
    const suffix = String(crypto.randomInt(10000000, 99999999));
    return `${prefix}${suffix}`;
  }

  function broadcastPaymentEvent(session: PaymentSession) {
    const clients = paymentStreamClients.get(session.paymentId);
    if (!clients) return;
    const payload = `data: ${JSON.stringify(session)}\n\n`;
    for (const client of clients) {
      client.write(payload);
    }
  }

  app.post('/api/payments/create', (req, res) => {
    const body = req.body ?? {};
    const purpose = body.purpose === 'donation' ? 'donation' : 'checkout';
    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 140) : '';
    const akad = typeof body.akad === 'string' ? body.akad.slice(0, 30) : purpose === 'donation' ? 'ziswaf' : 'murabahah';
    const txType = typeof body.txType === 'string' ? body.txType.slice(0, 30) : purpose === 'donation' ? 'donation' : 'sale';
    const amountIdr = typeof body.amountIdr === 'number' && Number.isFinite(body.amountIdr) ? Math.round(body.amountIdr) : 0;
    const currency = typeof body.currency === 'string' ? body.currency.slice(0, 10) : 'IDR';
    const channel = typeof body.channel === 'string' ? body.channel.slice(0, 50) : 'QRIS Syariah';
    const sdgGoal = typeof body.sdgGoal === 'string' ? body.sdgGoal.slice(0, 10) : purpose === 'donation' ? 'SDG1' : 'SDG8';
    const prevHash =
      typeof body.prevHash === 'string' && /^[a-f0-9]{64}$/.test(body.prevHash)
        ? body.prevHash
        : '0'.repeat(64);
    const createdBy = typeof body.createdBy === 'string' ? body.createdBy.slice(0, 128) : '';

    const customQris = body.customQris && typeof body.customQris === 'object' ? body.customQris : null;
    const customMerchant =
      customQris && typeof customQris.merchantName === 'string'
        ? customQris.merchantName.trim().slice(0, 60)
        : '';
    const customStorefront =
      customQris && typeof customQris.storefrontName === 'string'
        ? customQris.storefrontName.trim().slice(0, 80)
        : '';
    const customNmid =
      customQris && typeof customQris.nmid === 'string'
        ? customQris.nmid.trim().slice(0, 40)
        : '';
    const customCity =
      customQris && typeof customQris.city === 'string'
        ? customQris.city.trim().slice(0, 40)
        : 'JAKARTA';
    const customBasePayload =
      customQris && typeof customQris.baseQrisPayload === 'string'
        ? customQris.baseQrisPayload.trim().slice(0, 512)
        : '';

    if (!title || amountIdr < 1000 || !createdBy) {
      res.status(400).json({ error: 'Nominal minimal Rp 1.000 dan keterangan pembayaran wajib diisi.' });
      return;
    }

    // Prune oldest if store grows beyond 500
    if (paymentSessions.size >= 500) {
      const oldestKey = paymentSessions.keys().next().value;
      if (oldestKey) paymentSessions.delete(oldestKey);
    }

    const paymentId = `PAY-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
    const now = Date.now();
    const expiresAtMs = now + 10 * 60 * 1000;
    const defaultMerchant = purpose === 'donation' ? 'BAITUL MAAL ISLAMICITY' : 'HALALMART UKM 4B';
    const merchantLabel = customMerchant || defaultMerchant;

    const qrisPayload = customBasePayload
      ? buildDynamicFromCustomQris(
          customBasePayload,
          paymentId,
          amountIdr,
          merchantLabel,
          customNmid || '936004510000313001',
          customCity,
        )
      : buildEmvQrisPayload(
          paymentId,
          amountIdr,
          merchantLabel,
          customNmid || '936004510000313001',
          customCity,
        );

    const session: PaymentSession = {
      paymentId,
      purpose,
      title,
      akad,
      txType,
      amountIdr,
      currency,
      channel,
      sdgGoal,
      prevHash,
      createdBy,
      qrisPayload,
      merchantLabel,
      storefrontName: customStorefront || undefined,
      nmid: customNmid || undefined,
      vaNumber: generateVaNumber(channel),
      status: 'waiting_payment',
      settlementRef: null,
      blockHash: null,
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(expiresAtMs).toISOString(),
      expiresAtMs,
    };

    paymentSessions.set(paymentId, session);
    res.json(session);
  });

  app.get('/api/payments/:paymentId', (req, res) => {
    const session = paymentSessions.get(req.params.paymentId);
    if (!session) {
      res.status(404).json({ error: 'Sesi pembayaran tidak ditemukan.' });
      return;
    }
    if (session.status === 'waiting_payment' && Date.now() > session.expiresAtMs) {
      session.status = 'expired';
    }
    res.json(session);
  });

  app.get('/api/payments/:paymentId/stream', (req, res) => {
    const paymentId = req.params.paymentId;
    const session = paymentSessions.get(paymentId);
    if (!session) {
      res.status(404).json({ error: 'Sesi pembayaran tidak ditemukan.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    if (!paymentStreamClients.has(paymentId)) {
      paymentStreamClients.set(paymentId, new Set());
    }
    paymentStreamClients.get(paymentId)!.add(res);

    res.write(`data: ${JSON.stringify(session)}\n\n`);

    const heartbeat = setInterval(() => {
      if (session.status === 'waiting_payment' && Date.now() > session.expiresAtMs) {
        session.status = 'expired';
        broadcastPaymentEvent(session);
      } else {
        res.write(': ping\n\n');
      }
    }, 15000);

    req.on('close', () => {
      clearInterval(heartbeat);
      const set = paymentStreamClients.get(paymentId);
      if (set) {
        set.delete(res);
        if (set.size === 0) paymentStreamClients.delete(paymentId);
      }
    });
  });

  app.post('/api/payments/:paymentId/confirm', (req, res) => {
    const session = paymentSessions.get(req.params.paymentId);
    if (!session) {
      res.status(404).json({ error: 'Sesi pembayaran tidak ditemukan.' });
      return;
    }
    if (session.status === 'settled') {
      res.json(session);
      return;
    }
    if (session.status === 'cancelled' || session.status === 'expired') {
      res.status(409).json({ error: `Sesi sudah berstatus ${session.status}.` });
      return;
    }

    session.status = 'processing_settlement';
    broadcastPaymentEvent(session);

    setTimeout(() => {
      const salt = crypto.randomBytes(16).toString('hex');
      session.settlementRef = `STL-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
      session.blockHash = computeBlockHash({
        prevHash: session.prevHash,
        type: session.txType,
        akad: session.akad,
        title: session.title,
        amountIdr: session.amountIdr,
        currency: session.currency,
        paymentMethod: session.channel,
        sdgGoal: session.sdgGoal,
        createdBy: session.createdBy,
        salt,
      });
      session.status = 'settled';
      broadcastPaymentEvent(session);
    }, 650);

    res.json(session);
  });

  app.post('/api/payments/:paymentId/cancel', (req, res) => {
    const session = paymentSessions.get(req.params.paymentId);
    if (!session) {
      res.status(404).json({ error: 'Sesi pembayaran tidak ditemukan.' });
      return;
    }
    if (session.status === 'waiting_payment') {
      session.status = 'cancelled';
      broadcastPaymentEvent(session);
    }
    res.json(session);
  });

  app.post('/api/ai/insight', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY belum dikonfigurasi pada Secrets panel. Silakan atur kunci API Gemini terlebih dahulu.',
      });
      return;
    }

    const language = typeof req.body?.language === 'string' && ['id', 'en', 'ar'].includes(req.body.language)
      ? req.body.language
      : 'id';
    const focusArea = typeof req.body?.focusArea === 'string' ? req.body.focusArea.slice(0, 60) : 'overall';
    const metrics = req.body?.metrics ?? {};

    const safeMetrics = {
      totalKasIdr: Number(metrics.totalKasIdr) || 0,
      totalOmzetIdr: Number(metrics.totalOmzetIdr) || 0,
      totalZiswafIdr: Number(metrics.totalZiswafIdr) || 0,
      productCount: Number(metrics.productCount) || 0,
      lowStockCount: Number(metrics.lowStockCount) || 0,
      jamaahCount: Number(metrics.jamaahCount) || 0,
      eventCount: Number(metrics.eventCount) || 0,
    };

    const langName = language === 'ar' ? 'Arabic' : language === 'en' ? 'English' : 'Indonesian';

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Analyze these real-time Mosque & Halal UMKM ecosystem metrics (focus: ${focusArea}): ${JSON.stringify(safeMetrics)}. Provide practical, concise, Sharia-compliant and SDG-aligned business & community advisory in ${langName}.`,
        config: {
          systemInstruction:
            `You are a senior Islamic Economics, Halal MSME (UMKM), and Mosque Baitul Maal strategic advisor for the UKM Islamicity 4B (Berdakwah, Bersyariah, Berjamaah, Bermuamalah) platform. Always respond strictly in ${langName}. Keep advice concrete, numbers-aware, grounded in Islamic financial principles (no riba/gharar) and UN SDGs (SDG 1, 8, 10, 12).`,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              headline: { type: Type.STRING, description: 'Concise strategic summary title' },
              shariaComplianceNote: { type: Type.STRING, description: 'Sharia governance & akad recommendation' },
              sdgImpactSummary: { type: Type.STRING, description: 'Brief evaluation of SDGs impact from current metrics' },
              cashflowOutlook: { type: Type.STRING, description: 'Short liquidity & growth outlook' },
              recommendations: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '3 actionable recommendations for masjid and UMKM managers',
              },
            },
            required: ['headline', 'shariaComplianceNote', 'sdgImpactSummary', 'cashflowOutlook', 'recommendations'],
          },
        },
      });

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText);
      res.json(parsed);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Gagal menghubungi layanan kecerdasan buatan.';
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/ai/syariah-consult', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'GEMINI_API_KEY belum dikonfigurasi pada panel Settings > Secrets. Silakan atur kunci API Gemini terlebih dahulu.',
      });
      return;
    }

    const body = req.body ?? {};
    const language =
      typeof body.language === 'string' && ['id', 'en', 'ar'].includes(body.language)
        ? body.language
        : 'id';
    const topic =
      typeof body.topic === 'string' &&
      ['muamalah', 'halal_umkm', 'keuangan_syariah'].includes(body.topic)
        ? body.topic
        : 'muamalah';
    const question = typeof body.question === 'string' ? body.question.trim().slice(0, 1200) : '';

    if (!question || question.length < 4) {
      res.status(400).json({ error: 'Pertanyaan konsultasi syariah minimal 4 karakter.' });
      return;
    }

    const rawHistory: unknown[] = Array.isArray(body.history) ? body.history.slice(-6) : [];
    const formattedHistory = rawHistory
      .filter(
        (item: unknown): item is { role: 'user' | 'assistant'; text: string } =>
          Boolean(item) &&
          typeof item === 'object' &&
          ((item as { role?: string }).role === 'user' ||
            (item as { role?: string }).role === 'assistant') &&
          typeof (item as { text?: unknown }).text === 'string',
      )
      .map(
        (item: { role: 'user' | 'assistant'; text: string }) =>
          `${item.role === 'user' ? 'Penanya' : 'Konsultan'}: ${item.text.slice(0, 500)}`,
      )
      .join('\n');

    const ctx = body.context && typeof body.context === 'object' ? body.context : {};
    const safeCtx = {
      kasIdr: Number((ctx as { kasIdr?: unknown }).kasIdr) || 0,
      omzetIdr: Number((ctx as { omzetIdr?: unknown }).omzetIdr) || 0,
      ziswafIdr: Number((ctx as { ziswafIdr?: unknown }).ziswafIdr) || 0,
      productCount: Number((ctx as { productCount?: unknown }).productCount) || 0,
      jamaahCount: Number((ctx as { jamaahCount?: unknown }).jamaahCount) || 0,
    };

    const langName = language === 'ar' ? 'Arabic' : language === 'en' ? 'English' : 'Indonesian';
    const topicLabels: Record<string, string> = {
      muamalah: 'Fiqh Muamalah & Hukum Transaksi Syariah (jual beli, akad UMKM, dropship, pre-order, utang piutang)',
      halal_umkm: 'Fatwa Halal UMKM & Sertifikasi Produk Halal (BPJPH, LPPOM MUI, titik kritis bahan & proses produksi)',
      keuangan_syariah: 'Panduan Keuangan Syariah Masjid & Baitul Maal (tata kelola ZISWAF, pembiayaan tanpa riba, zakat usaha)',
    };

    const promptText = [
      `Consultation Domain: ${topicLabels[topic]}`,
      `Ecosystem Context (UKM Islamicity 4B Mosque & Halal MSME): Kas Rp ${safeCtx.kasIdr.toLocaleString('id-ID')}, Omzet UMKM Rp ${safeCtx.omzetIdr.toLocaleString('id-ID')}, Dana ZISWAF Rp ${safeCtx.ziswafIdr.toLocaleString('id-ID')}, ${safeCtx.productCount} Produk Halal, ${safeCtx.jamaahCount} Jamaah.`,
      formattedHistory ? `Previous Conversation:\n${formattedHistory}` : '',
      `Current User Question:\n${question}`,
    ]
      .filter(Boolean)
      .join('\n\n');

    const systemInstruction = `You are an authoritative yet accessible AI Syariah Consultant (Dewan Pengawas Syariah & Pendamping Halal UMKM) for the UKM Islamicity 4B ecosystem. Always respond strictly in ${langName}.
Provide balanced, accurate guidance rooted in mainstream Sunni jurisprudence (Fiqh Muamalah), DSN-MUI fatwas, and BPJPH/LPPOM MUI halal standards.
- Clearly distinguish between definitive prohibitions (riba, gharar, maysir, haram ingredients) and valid Sharia contract solutions (Murabahah, Salam, Istishna, Wakalah, Mudharabah, Qardhul Hasan, ZISWAF).
- Keep every field concise, practical, and directly actionable for mosque treasurers (takmir) and Halal UMKM owners.`;

    let lastError: unknown = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: promptText,
          config: {
            systemInstruction,
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                hukumStatus: {
                  type: Type.STRING,
                  description:
                    'Short classification label in target language (e.g., "Halal / Diperbolehkan", "Perlu Syarat Akad", "Syubhat / Perlu Verifikasi", "Tidak Diperbolehkan")',
                },
                rulingSummary: {
                  type: Type.STRING,
                  description: 'Clear 2-3 sentence direct legal/fatwa conclusion answering the question.',
                },
                dalilAndFatwa: {
                  type: Type.STRING,
                  description:
                    'Concise reference to Qur’an/Hadith principles, Fiqh Muamalah maxims, or relevant DSN-MUI / BPJPH halal fatwa guidelines.',
                },
                recommendedAkad: {
                  type: Type.STRING,
                  description:
                    'Specific Sharia contract or compliance standard recommended (e.g. "Akad Istishna / Salam", "Sistem Jaminan Produk Halal BPJPH", "Akad Qardhul Hasan").',
                },
                practicalSteps: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                  description: '3 to 4 practical implementation steps for the user.',
                },
                cautionNote: {
                  type: Type.STRING,
                  description:
                    'Brief scholarly advisory note on edge cases or when formal verification by MUI/BPJPH/Dewan Syariah is needed.',
                },
              },
              required: [
                'hukumStatus',
                'rulingSummary',
                'dalilAndFatwa',
                'recommendedAkad',
                'practicalSteps',
                'cautionNote',
              ],
            },
          },
        });

        const rawText = (response.text ?? '{}')
          .trim()
          .replace(/^```json\s*/i, '')
          .replace(/```$/i, '')
          .trim();
        const parsed = JSON.parse(rawText);
        res.json(parsed);
        return;
      } catch (err: unknown) {
        lastError = err;
        const msg = err instanceof Error ? err.message : '';
        // Do not retry client/auth/quota errors
        if (/400|401|403|404|429|API_KEY|PERMISSION_DENIED|RESOURCE_EXHAUSTED/i.test(msg)) {
          break;
        }
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 450));
        }
      }
    }

    const message =
      lastError instanceof Error ? lastError.message : 'Gagal menghubungi layanan AI Syariah.';
    const statusCode = /API_KEY|PERMISSION_DENIED/i.test(message)
      ? 403
      : /RESOURCE_EXHAUSTED|429/i.test(message)
        ? 429
        : 502;
    res.status(statusCode).json({ error: message });
  });

  app.post('/api/ai/syariah-tts', async (req, res) => {
    const ttsAi = getTtsClient();
    if (!ttsAi) {
      res.status(503).json({
        error:
          'GEMINI_API_KEY belum dikonfigurasi pada panel Settings > Secrets. Silakan atur kunci API Gemini terlebih dahulu.',
      });
      return;
    }

    const body = req.body ?? {};
    const language =
      typeof body.language === 'string' && ['id', 'en', 'ar'].includes(body.language)
        ? body.language
        : 'id';
    const text = typeof body.text === 'string' ? body.text.trim().slice(0, 3500) : '';

    if (!text || text.length < 4) {
      res.status(400).json({ error: 'Teks fatwa tidak valid untuk dikonversi ke suara.' });
      return;
    }

    const stylePrompt =
      language === 'ar'
        ? 'Calm, warm, articulate Islamic scholar reading a fatwa clearly for elderly and visually impaired listeners'
        : language === 'en'
          ? 'Calm, warm, articulate Islamic advisor reading guidance clearly at a steady pace for elderly and visually impaired listeners'
          : 'Tenang, hangat, berwibawa, dan jelas dengan artikulasi ramah lansia dan tunanetra dalam bahasa Indonesia yang fasih';

    const voiceName = language === 'ar' ? 'Charon' : 'Kore';

    let lastError: unknown = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await ttsAi.models.generateContent({
          model: 'gemini-3.8-flash-lite-tts',
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text,
                  speechMetadata: {
                    style: stylePrompt,
                  },
                },
              ],
            },
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName },
              },
            },
          },
        });

        const inlinePart = response.candidates?.[0]?.content?.parts?.find(
          (p) => Boolean(p.inlineData?.data),
        );
        const base64Audio = inlinePart?.inlineData?.data;
        const mimeType = inlinePart?.inlineData?.mimeType || 'audio/wav';

        if (!base64Audio) {
          throw new Error('Model TTS tidak mengembalikan data audio.');
        }

        res.json({
          audioBase64: base64Audio,
          mimeType,
        });
        return;
      } catch (err: unknown) {
        lastError = err;
        const msg = err instanceof Error ? err.message : '';
        if (/400|401|403|404|429|API_KEY|PERMISSION_DENIED|RESOURCE_EXHAUSTED/i.test(msg)) {
          break;
        }
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 450));
        }
      }
    }

    const message =
      lastError instanceof Error ? lastError.message : 'Gagal menghasilkan audio Text-to-Speech.';
    const statusCode = /API_KEY|PERMISSION_DENIED/i.test(message)
      ? 403
      : /RESOURCE_EXHAUSTED|429/i.test(message)
        ? 429
        : 502;
    res.status(statusCode).json({ error: message });
  });

  app.post('/api/ai/virtual-assistant', async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'GEMINI_API_KEY belum dikonfigurasi pada panel Settings > Secrets. Silakan atur kunci API Gemini terlebih dahulu.',
      });
      return;
    }

    const body = req.body ?? {};
    const language =
      typeof body.language === 'string' && ['id', 'en', 'ar'].includes(body.language)
        ? body.language
        : 'id';
    const mode =
      typeof body.mode === 'string' &&
      ['terpadu', 'bisnis_ukm', 'keuangan_barter', 'syariah_komunitas'].includes(body.mode)
        ? body.mode
        : 'terpadu';
    const message = typeof body.message === 'string' ? body.message.trim().slice(0, 1500) : '';

    if (!message || message.length < 2) {
      res.status(400).json({ error: 'Pesan pertanyaan minimal 2 karakter.' });
      return;
    }

    const rawHistory: unknown[] = Array.isArray(body.history) ? body.history.slice(-8) : [];
    const safeHistory = rawHistory
      .filter(
        (item: unknown): item is { role: 'user' | 'assistant'; text: string } =>
          Boolean(item) &&
          typeof item === 'object' &&
          ((item as { role?: string }).role === 'user' ||
            (item as { role?: string }).role === 'assistant') &&
          typeof (item as { text?: unknown }).text === 'string',
      )
      .map((item) => ({
        role: item.role,
        text: item.text.trim().slice(0, 700),
      }));

    const snap = body.snapshot && typeof body.snapshot === 'object' ? body.snapshot : {};
    const safeStr = (val: unknown, max = 100) =>
      typeof val === 'string' ? val.trim().slice(0, max) : '';
    const safeNum = (val: unknown) =>
      typeof val === 'number' && Number.isFinite(val) ? val : 0;

    const fin = snap.finance && typeof snap.finance === 'object' ? snap.finance : {};
    const mkt = snap.marketplace && typeof snap.marketplace === 'object' ? snap.marketplace : {};
    const com = snap.community && typeof snap.community === 'object' ? snap.community : {};
    const gov = snap.governance && typeof snap.governance === 'object' ? snap.governance : {};

    const safeSnapshot = {
      activeTab: safeStr(snap.activeTab, 30) || 'overview',
      userRole: safeStr(snap.userRole, 30) || 'jamaah',
      displayName: safeStr(snap.displayName, 60) || 'Pengguna',
      currency: safeStr(snap.currency, 10) || 'IDR',
      finance: {
        totalKasIdr: safeNum(fin.totalKasIdr),
        totalOmzetIdr: safeNum(fin.totalOmzetIdr),
        totalZiswafIdr: safeNum(fin.totalZiswafIdr),
        verifiedTxCount: safeNum(fin.verifiedTxCount),
        pendingTxCount: safeNum(fin.pendingTxCount),
        activeRecurringCount: safeNum(fin.activeRecurringCount),
        monthlyRecurringTotalIdr: safeNum(fin.monthlyRecurringTotalIdr),
        sdgTotals: fin.sdgTotals && typeof fin.sdgTotals === 'object' ? {
          SDG1: safeNum(fin.sdgTotals.SDG1),
          SDG8: safeNum(fin.sdgTotals.SDG8),
          SDG10: safeNum(fin.sdgTotals.SDG10),
          SDG12: safeNum(fin.sdgTotals.SDG12),
        } : { SDG1: 0, SDG8: 0, SDG10: 0, SDG12: 0 },
        recentTransactions: Array.isArray(fin.recentTransactions)
          ? fin.recentTransactions.slice(0, 6).map((tx: Record<string, unknown>) => ({
              title: safeStr(tx?.title, 80),
              type: safeStr(tx?.type, 25),
              akad: safeStr(tx?.akad, 25),
              amountIdr: safeNum(tx?.amountIdr),
              status: safeStr(tx?.status, 15),
            }))
          : [],
      },
      marketplace: {
        productCount: safeNum(mkt.productCount),
        totalStockUnits: safeNum(mkt.totalStockUnits),
        lowStockItems: Array.isArray(mkt.lowStockItems)
          ? mkt.lowStockItems.slice(0, 8).map((p: Record<string, unknown>) => ({
              name: safeStr(p?.name, 80),
              sku: safeStr(p?.sku, 30),
              stock: safeNum(p?.stock),
              minStock: safeNum(p?.minStock),
            }))
          : [],
        topProducts: Array.isArray(mkt.topProducts)
          ? mkt.topProducts.slice(0, 8).map((p: Record<string, unknown>) => ({
              name: safeStr(p?.name, 80),
              sku: safeStr(p?.sku, 30),
              category: safeStr(p?.category, 25),
              priceIdr: safeNum(p?.priceIdr),
              stock: safeNum(p?.stock),
            }))
          : [],
        activeQrisCount: safeNum(mkt.activeQrisCount),
        defaultQrisName: safeStr(mkt.defaultQrisName, 80) || null,
        qrisStorefronts: Array.isArray(mkt.qrisStorefronts)
          ? mkt.qrisStorefronts.slice(0, 8).map((q: Record<string, unknown>) => ({
              storefrontName: safeStr(q?.storefrontName, 60),
              category: safeStr(q?.category, 25),
              isDefault: Boolean(q?.isDefault),
            }))
          : [],
      },
      community: {
        totalJamaah: safeNum(com.totalJamaah),
        segmentCounts: com.segmentCounts && typeof com.segmentCounts === 'object' ? {
          jamaah: safeNum(com.segmentCounts.jamaah),
          muzakki: safeNum(com.segmentCounts.muzakki),
          mustahik: safeNum(com.segmentCounts.mustahik),
          pelanggan_ukm: safeNum(com.segmentCounts.pelanggan_ukm),
        } : { jamaah: 0, muzakki: 0, mustahik: 0, pelanggan_ukm: 0 },
        upcomingEvents: Array.isArray(com.upcomingEvents)
          ? com.upcomingEvents.slice(0, 6).map((ev: Record<string, unknown>) => ({
              title: safeStr(ev?.title, 80),
              category: safeStr(ev?.category, 25),
              scheduledAt: safeStr(ev?.scheduledAt, 40),
              location: safeStr(ev?.location, 60),
              registeredCount: safeNum(ev?.registeredCount),
              capacity: safeNum(ev?.capacity),
            }))
          : [],
      },
      governance: {
        teamCount: safeNum(gov.teamCount),
        backupCount: safeNum(gov.backupCount),
      },
    };

    const langName = language === 'ar' ? 'Arabic' : language === 'en' ? 'English' : 'Indonesian';
    const modeDescriptions: Record<string, string> = {
      terpadu: 'Copilot Terpadu seluruh modul UKM Islamicity 4B (Dasbor, Marketplace, Keuangan & Barter, Komunitas, Tim RBAC, Keamanan).',
      bisnis_ukm: 'Konsultan Operasional & Pertumbuhan UMKM Halal (stok menipis, strategi harga, multi-QRIS dinamis tiap etalase, HalalMart IBO, sertifikasi halal).',
      keuangan_barter: 'Asisten Keuangan Syariah, ZISWAF, Autodebit Infaq Bulanan, Zakat, Dirham (2.975 gr perak murni), dan Sistem Barter Cerdas IslamicityPay (muamalah non-tunai bebas riba).',
      syariah_komunitas: 'Pendamping Fiqih Muamalah, Agenda Kajian Masjid, Pemberdayaan Jamaah/Mustahik, dan Dampak UN SDGs (SDG 1, 8, 10, 12).',
    };

    const systemInstruction = `You are the "Virtual Assistant Cerdas" for the **UKM Islamicity 4B Superapp** (Berdakwah · Bersyariah · Berjamaah · Bermuamalah).
Current specialist focus: ${modeDescriptions[mode]}
Always respond strictly in ${langName}.

Guidelines:
- Be warm, clear, concise, practical, and respectful of Islamic business ethics (no riba, gharar, or maysir). Use plain everyday prose (avoid markdown bold/headers clutter; simple line breaks and "- " bullets are fine).
- Ground every metric, product, low-stock alert, QRIS storefront, transaction, or event strictly in the live workspace snapshot provided below. If data is empty or zero, explain clearly and suggest loading data or adding the first record—never fabricate numbers.
- Explain how features in UKM Islamicity 4B help solve the user's goal (e.g., Multi-QRIS Etalase in tab 'marketplace', Barter IslamicityPay / Autodebit Infaq / Kalkulator Zakat in tab 'finance', Daftar Hadir & Ekspor Excel in tab 'community', Ekspor PDF Peran RBAC in tab 'team', Cadangan SHA-256 in tab 'security').
- Provide up to 3 concise metric/fact highlights in \`highlights\` when relevant to the user's question (empty array if purely conceptual).
- Provide 2 to 3 helpful next-step actions in \`suggestedActions\`:
  - Use \`type: "navigate"\` with \`targetTab\` strictly one of: "overview", "marketplace", "finance", "community", "team", "security" to jump the user right to the relevant module.
  - Use \`type: "prompt"\` with a short follow-up question in \`prompt\` to keep helping smoothly.
- Keep responses digestible (typically 80–220 words unless the user asks for a detailed step-by-step plan).`;

    const historyText = safeHistory
      .map((item) => `${item.role === 'user' ? 'User' : 'Assistant'}: ${item.text}`)
      .join('\n');

    const userInputText = [
      `LIVE WORKSPACE SNAPSHOT (non-PII):`,
      JSON.stringify(safeSnapshot),
      historyText ? `RECENT CONVERSATION:\n${historyText}` : '',
      `USER QUESTION:\n${message}`,
    ]
      .filter(Boolean)
      .join('\n\n');

    const responseSchema = {
      type: 'object',
      properties: {
        reply: {
          type: 'string',
          description: 'Helpful, well-structured response strictly in target language.',
        },
        highlights: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              label: { type: 'string' },
              value: { type: 'string' },
            },
            required: ['label', 'value'],
          },
          description: '0 to 3 crisp live-data takeaways.',
        },
        suggestedActions: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              type: { type: 'string', enum: ['navigate', 'prompt'] },
              label: { type: 'string' },
              targetTab: {
                type: 'string',
                enum: ['overview', 'marketplace', 'finance', 'community', 'team', 'security'],
              },
              prompt: { type: 'string' },
            },
            required: ['type', 'label'],
          },
          description: '2 to 3 actionable navigation or follow-up buttons.',
        },
      },
      required: ['reply', 'highlights', 'suggestedActions'],
    };

    let lastError: unknown = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const interaction = await ai.interactions.create({
          model: 'gemini-helium',
          input: userInputText,
          system_instruction: systemInstruction,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: responseSchema,
          },
          store: false,
        });

        const rawText = (interaction.output_text ?? '{}')
          .trim()
          .replace(/^```json\s*/i, '')
          .replace(/```$/i, '')
          .trim();
        const parsed = JSON.parse(rawText) as {
          reply?: unknown;
          highlights?: unknown;
          suggestedActions?: unknown;
        };

        const allowedTabs = new Set(['overview', 'marketplace', 'finance', 'community', 'team', 'security']);
        const reply =
          typeof parsed.reply === 'string' && parsed.reply.trim().length > 0
            ? parsed.reply.trim()
            : 'Maaf, belum ada jawaban yang dapat ditampilkan.';

        const highlights = Array.isArray(parsed.highlights)
          ? parsed.highlights
              .filter(
                (h): h is { label: string; value: string } =>
                  Boolean(h) &&
                  typeof h === 'object' &&
                  typeof (h as { label?: unknown }).label === 'string' &&
                  typeof (h as { value?: unknown }).value === 'string',
              )
              .slice(0, 3)
              .map((h) => ({
                label: h.label.trim().slice(0, 50),
                value: h.value.trim().slice(0, 60),
              }))
          : [];

        const suggestedActions = Array.isArray(parsed.suggestedActions)
          ? parsed.suggestedActions
              .filter((a): a is Record<string, unknown> => Boolean(a) && typeof a === 'object')
              .slice(0, 3)
              .map((a) => {
                const actionType = a.type === 'navigate' ? 'navigate' : 'prompt';
                const label = typeof a.label === 'string' ? a.label.trim().slice(0, 48) : '';
                if (!label) return null;
                if (actionType === 'navigate') {
                  const targetTab = typeof a.targetTab === 'string' && allowedTabs.has(a.targetTab)
                    ? a.targetTab
                    : null;
                  if (!targetTab) return null;
                  return { type: 'navigate' as const, label, targetTab };
                }
                const promptVal = typeof a.prompt === 'string' ? a.prompt.trim().slice(0, 220) : label;
                return { type: 'prompt' as const, label, prompt: promptVal };
              })
              .filter((item): item is NonNullable<typeof item> => item !== null)
          : [];

        res.json({ reply, highlights, suggestedActions });
        return;
      } catch (err: unknown) {
        lastError = err;
        const msg = err instanceof Error ? err.message : '';
        if (/400|401|403|404|429|API_KEY|PERMISSION_DENIED|RESOURCE_EXHAUSTED/i.test(msg)) {
          break;
        }
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 450));
        }
      }
    }

    const messageErr =
      lastError instanceof Error ? lastError.message : 'Gagal menghubungi Virtual Assistant Cerdas.';
    const statusCode = /API_KEY|PERMISSION_DENIED/i.test(messageErr)
      ? 403
      : /RESOURCE_EXHAUSTED|429/i.test(messageErr)
        ? 429
        : 502;
    res.status(statusCode).json({ error: messageErr });
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Islamicity 4B server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((error) => {
  console.error('Server startup failure:', error);
  process.exit(1);
});
