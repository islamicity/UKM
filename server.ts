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

  function buildEmvQrisPayload(paymentId: string, amountIdr: number, merchantName: string): string {
    const safeMerchant = merchantName.replace(/[^a-zA-Z0-9 .-]/g, '').slice(0, 25) || 'ISLAMICITY 4B';
    const amountStr = String(Math.round(amountIdr));
    const merchantAccount =
      emvTag('00', 'ID.CO.ISLAMICITY.WWW') +
      emvTag('01', '936004510000313001') +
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
      emvTag('60', 'JAKARTA') +
      emvTag('61', '12950') +
      emvTag('62', emvTag('05', paymentId.slice(0, 20))) +
      '6304';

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
    const merchantLabel = purpose === 'donation' ? 'BAITUL MAAL ISLAMICITY' : 'HALALMART UKM 4B';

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
      qrisPayload: buildEmvQrisPayload(paymentId, amountIdr, merchantLabel),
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
