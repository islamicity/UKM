import jsQR from 'jsqr';

export interface EmvTagEntry {
  id: string;
  value: string;
}

export interface ParsedQrisInfo {
  isValidEmv: boolean;
  merchantName: string;
  city: string;
  nmid: string;
  bankAcquirer: string;
}

export const TAMANKULINER_OFFICIAL_QRIS = {
  id: 'qris_tamankuliner_official',
  storefrontName: 'TamanKuliner Islamicity',
  merchantName: 'ISLAMICITY - tamankuliner',
  nmid: 'ID1022178048081',
  city: 'KOTA DEPOK',
  bankAcquirer: 'InterActive QRIS',
  category: 'kuliner' as const,
  qrisPayload:
    '00020101021126680016ID.CO.TELKOM.WWW011893600898026685104202150001952668510420303UMI51440014ID.CO.QRIS.WWW0215ID10221780480810303UMI5204549953033605502015802ID5925ISLAMICITY - tamankuliner6010KOTA DEPOK61051651562220511100081501320703A046304ED2D',
  cardImageUrl: '/assets/aistudio/image_19013e8b.png',
  logoUrl: '/assets/aistudio/image_6ea4c3e8.png',
  portalUrl: 'https://tamankuliner.islamicity.tv',
  instagramUrl: 'https://www.instagram.com/p/CenzDtZlhh3/?utm_source=ig_web_copy_link',
  tagline: 'Apapun tanamannya tetap di TamanKuliner · Apapun Kulinernya juga tetap di TamanKuliner',
} as const;

export function crc16Ccitt(input: string): string {
  let crc = 0xffff;
  for (let i = 0; i < input.length; i++) {
    crc ^= input.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      crc = (crc & 0x8000) !== 0 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export function emvTag(id: string, value: string): string {
  const len = String(value.length).padStart(2, '0');
  return `${id}${len}${value}`;
}

export function parseEmvTlv(payload: string): EmvTagEntry[] {
  const trimmed = payload.trim();
  const tags: EmvTagEntry[] = [];
  let cursor = 0;
  while (cursor + 4 <= trimmed.length) {
    const id = trimmed.slice(cursor, cursor + 2);
    const lenStr = trimmed.slice(cursor + 2, cursor + 4);
    if (!/^\d{2}$/.test(id) || !/^\d{2}$/.test(lenStr)) {
      return [];
    }
    const len = Number(lenStr);
    const valueStart = cursor + 4;
    const valueEnd = valueStart + len;
    if (valueEnd > trimmed.length) {
      return [];
    }
    tags.push({ id, value: trimmed.slice(valueStart, valueEnd) });
    cursor = valueEnd;
  }
  return cursor === trimmed.length ? tags : [];
}

function inferAcquirerFromDomain(domain: string): string {
  const upper = domain.toUpperCase();
  if (upper.includes('BSI') || upper.includes('SYARIAHINDONESIA')) return 'BSI QRIS';
  if (upper.includes('MUAMALAT')) return 'Bank Muamalat';
  if (upper.includes('BCASYARIAH') || upper.includes('BCA')) return 'BCA Syariah';
  if (upper.includes('BRI')) return 'BRI QRIS';
  if (upper.includes('MANDIRI')) return 'Mandiri QRIS';
  if (upper.includes('GOPAY')) return 'GoPay Merchant';
  if (upper.includes('OVO')) return 'OVO Merchant';
  if (upper.includes('SHOPEE')) return 'ShopeePay QRIS';
  if (upper.includes('DANA')) return 'DANA Bisnis';
  if (upper.includes('LINKAJA')) return 'LinkAja Syariah';
  if (upper.includes('TELKOM')) return 'InterActive QRIS';
  return 'QRIS Nasional BI';
}

export function parseQrisPayloadInfo(rawPayload: string): ParsedQrisInfo {
  const tags = parseEmvTlv(rawPayload);
  if (tags.length === 0) {
    return {
      isValidEmv: false,
      merchantName: '',
      city: '',
      nmid: '',
      bankAcquirer: 'QRIS Nasional BI',
    };
  }

  let merchantName = '';
  let city = '';
  let nmid = '';
  let fallbackNmid = '';
  let bankAcquirer = 'QRIS Nasional BI';

  for (const tag of tags) {
    if (tag.id === '59') merchantName = tag.value;
    if (tag.id === '60') city = tag.value;
    if (Number(tag.id) >= 26 && Number(tag.id) <= 51) {
      const subTags = parseEmvTlv(tag.value);
      for (const sub of subTags) {
        if (sub.id === '00' && bankAcquirer === 'QRIS Nasional BI') {
          bankAcquirer = inferAcquirerFromDomain(sub.value);
        }
        if (tag.id === '51' && sub.id === '02' && sub.value) {
          nmid = sub.value;
        } else if (tag.id === '51' && sub.id === '01' && sub.value && !nmid) {
          nmid = sub.value;
        }
      }
      if (!fallbackNmid && tag.id !== '51') {
        const sub01 = subTags.find((s) => s.id === '01');
        if (sub01?.value) fallbackNmid = sub01.value;
      }
    }
  }

  if (!nmid && fallbackNmid) {
    nmid = fallbackNmid;
  }

  return {
    isValidEmv: tags.some((t) => t.id === '00') && tags.some((t) => t.id === '63'),
    merchantName,
    city,
    nmid,
    bankAcquirer,
  };
}

export function buildStandardStaticOrDynamicQris(params: {
  merchantName: string;
  nmid: string;
  city: string;
  amountIdr?: number;
  refId?: string;
}): string {
  const safeMerchant = params.merchantName.replace(/[^a-zA-Z0-9 ._-]/g, '').trim().slice(0, 25) || 'UKM HALAL 4B';
  const safeCity = params.city.replace(/[^a-zA-Z0-9 ._-]/g, '').trim().slice(0, 15) || 'JAKARTA';
  const safeNmid = params.nmid.replace(/[^A-Za-z0-9._-]/g, '').trim().slice(0, 24) || 'ID1020031345678';

  const merchantAccount26 =
    emvTag('00', 'ID.CO.ISLAMICITY.WWW') +
    emvTag('01', safeNmid) +
    emvTag('03', 'UMI');

  const isDynamic = typeof params.amountIdr === 'number' && params.amountIdr >= 1;
  let body =
    emvTag('00', '01') +
    emvTag('01', isDynamic ? '12' : '11') +
    emvTag('26', merchantAccount26) +
    emvTag('51', emvTag('00', 'ID.CO.QRIS.WWW') + emvTag('02', safeNmid) + emvTag('03', 'UMI')) +
    emvTag('52', '5499') +
    emvTag('53', '360');

  if (isDynamic && params.amountIdr) {
    body += emvTag('54', String(Math.round(params.amountIdr)));
  }

  body += emvTag('58', 'ID') + emvTag('59', safeMerchant) + emvTag('60', safeCity) + emvTag('61', '12950');

  if (params.refId) {
    body += emvTag('62', emvTag('05', params.refId.slice(0, 20)));
  }

  const withCrcPrefix = `${body}6304`;
  return withCrcPrefix + crc16Ccitt(withCrcPrefix);
}

export function toDynamicQrisFromBase(
  baseQrisPayload: string,
  amountIdr: number,
  refId: string,
  fallbackMeta?: { merchantName?: string; nmid?: string; city?: string },
): string {
  const parsed = parseEmvTlv(baseQrisPayload);
  if (parsed.length === 0 || !parsed.some((t) => t.id === '00')) {
    return buildStandardStaticOrDynamicQris({
      merchantName: fallbackMeta?.merchantName || 'UKM HALAL 4B',
      nmid: fallbackMeta?.nmid || 'ID1020031345678',
      city: fallbackMeta?.city || 'JAKARTA',
      amountIdr,
      refId,
    });
  }

  const filtered = parsed.filter((t) => t.id !== '63' && t.id !== '54' && t.id !== '01');
  const rebuiltParts: string[] = [];
  let insertedDynamic = false;
  let insertedAmount = false;
  let hasTag62 = false;

  for (const tag of filtered) {
    if (tag.id === '00') {
      rebuiltParts.push(emvTag('00', tag.value));
      rebuiltParts.push(emvTag('01', '12'));
      insertedDynamic = true;
      continue;
    }
    if (!insertedAmount && Number(tag.id) > 54) {
      rebuiltParts.push(emvTag('54', String(Math.max(1, Math.round(amountIdr)))));
      insertedAmount = true;
    }
    if (tag.id === '62') {
      hasTag62 = true;
      const existing62 = parseEmvTlv(tag.value).filter((sub) => sub.id !== '05');
      const next62 = [...existing62, { id: '05', value: refId.slice(0, 20) }]
        .map((sub) => emvTag(sub.id, sub.value))
        .join('');
      rebuiltParts.push(emvTag('62', next62));
      continue;
    }
    rebuiltParts.push(emvTag(tag.id, tag.value));
  }

  if (!insertedDynamic) {
    rebuiltParts.unshift(emvTag('01', '12'));
  }
  if (!insertedAmount) {
    rebuiltParts.push(emvTag('54', String(Math.max(1, Math.round(amountIdr)))));
  }
  if (!hasTag62) {
    rebuiltParts.push(emvTag('62', emvTag('05', refId.slice(0, 20))));
  }

  const bodyWithoutCrc = `${rebuiltParts.join('')}6304`;
  return bodyWithoutCrc + crc16Ccitt(bodyWithoutCrc);
}

function tryJsQrOnRegion(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  targetSize: number,
  highContrast: boolean,
): string | null {
  const workCanvas = document.createElement('canvas');
  workCanvas.width = targetSize;
  workCanvas.height = targetSize;
  const wctx = workCanvas.getContext('2d');
  if (!wctx) return null;

  wctx.fillStyle = '#ffffff';
  wctx.fillRect(0, 0, targetSize, targetSize);
  wctx.drawImage(ctx.canvas, sx, sy, sw, sh, 0, 0, targetSize, targetSize);

  const imgData = wctx.getImageData(0, 0, targetSize, targetSize);
  if (highContrast) {
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      const v = lum < 140 ? 0 : 255;
      d[i] = v;
      d[i + 1] = v;
      d[i + 2] = v;
    }
  }

  const decoded = jsQR(imgData.data, targetSize, targetSize, {
    inversionAttempts: 'attemptBoth',
  });
  return decoded?.data?.trim() || null;
}

export async function decodeQrisFromImageFile(file: File): Promise<string | null> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Gagal membaca file gambar QRIS.'));
      el.src = objectUrl;
    });

    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth || img.width;
    canvas.height = img.naturalHeight || img.height;
    const ctx = canvas.getContext('2d');
    if (!ctx || canvas.width === 0 || canvas.height === 0) return null;

    ctx.drawImage(img, 0, 0);

    // Pass 1: full image at native resolution (capped to 1400px)
    const maxDim = Math.min(1400, Math.max(canvas.width, canvas.height));
    const scale = maxDim / Math.max(canvas.width, canvas.height);
    const w = Math.max(1, Math.round(canvas.width * scale));
    const h = Math.max(1, Math.round(canvas.height * scale));
    const fullCanvas = document.createElement('canvas');
    fullCanvas.width = w;
    fullCanvas.height = h;
    const fctx = fullCanvas.getContext('2d');
    if (fctx) {
      fctx.drawImage(img, 0, 0, w, h);
      const fullData = fctx.getImageData(0, 0, w, h);
      const direct = jsQR(fullData.data, w, h, { inversionAttempts: 'attemptBoth' });
      if (direct?.data?.trim()) return direct.data.trim();
    }

    // Pass 2 & 3: center square & lower-center crop (common on QRIS standees/cards)
    const minSide = Math.min(canvas.width, canvas.height);
    const regions = [
      { sx: (canvas.width - minSide) / 2, sy: (canvas.height - minSide) / 2, sw: minSide, sh: minSide },
      { sx: canvas.width * 0.15, sy: canvas.height * 0.2, sw: canvas.width * 0.7, sh: canvas.height * 0.65 },
      { sx: 0, sy: 0, sw: canvas.width, sh: canvas.height },
    ];

    for (const r of regions) {
      for (const highContrast of [false, true]) {
        const result = tryJsQrOnRegion(ctx, r.sx, r.sy, r.sw, r.sh, 720, highContrast);
        if (result) return result;
      }
    }

    return null;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
