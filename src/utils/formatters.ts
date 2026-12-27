// Integer Paisa-based BDT financial arithmetic to prevent floating-point errors

export function toPaisa(taka: number | string): number {
  const num = typeof taka === 'string' ? parseFloat(taka.replace(/,/g, '')) : taka;
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100);
}

export function fromPaisa(paisa: number): number {
  return (paisa || 0) / 100;
}

export function formatBDT(paisa: number, showSymbol = true): string {
  const isNeg = paisa < 0;
  const abs = Math.abs(paisa || 0) / 100;
  // Bangladeshi lakh/crore grouping (en-IN matches BD numbering: 1,00,000.00)
  const formatted = abs.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${isNeg ? '-' : ''}${showSymbol ? '৳ ' : ''}${formatted}`;
}

export function formatBDTCompact(paisa: number): string {
  const abs = Math.abs(paisa || 0) / 100;
  const sign = paisa < 0 ? '-' : '';
  if (abs >= 10000000) return `${sign}৳ ${(abs / 10000000).toFixed(2)} Cr`;
  if (abs >= 100000) return `${sign}৳ ${(abs / 100000).toFixed(2)} L`;
  return formatBDT(paisa, true);
}

export function todayISO(): string {
  // Asia/Dhaka date in YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function nowTimeDhaka(): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Dhaka',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(new Date());
}

export function formatDateDDMMYYYY(isoDate?: string): string {
  if (!isoDate) return '-';
  const clean = isoDate.slice(0, 10);
  const parts = clean.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}-${parts[1]}-${parts[0]}`;
}

export function formatDateTimeDDMMYYYY(iso?: string): string {
  if (!iso) return '-';
  try {
    const d = new Date(iso);
    const datePart = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Dhaka',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    })
      .format(d)
      .replace(/\//g, '-');
    const timePart = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Dhaka',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(d);
    return `${datePart} ${timePart}`;
  } catch {
    return iso;
  }
}

export function newIdempotencyKey(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

// ─── English Amount in Words (Bangladeshi Crore/Lakh System) ────────
const EN_ONES = [
  '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
  'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
  'Seventeen', 'Eighteen', 'Nineteen',
];
const EN_TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function enBelowHundred(n: number): string {
  if (n < 20) return EN_ONES[n];
  const t = Math.floor(n / 10);
  const o = n % 10;
  return `${EN_TENS[t]}${o ? ' ' + EN_ONES[o] : ''}`;
}

function enBelowThousand(n: number): string {
  if (n < 100) return enBelowHundred(n);
  const h = Math.floor(n / 100);
  const r = n % 100;
  return `${EN_ONES[h]} Hundred${r ? ' ' + enBelowHundred(r) : ''}`;
}

export function amountToWordsEn(paisa: number): string {
  const absPaisa = Math.abs(Math.round(paisa || 0));
  const taka = Math.floor(absPaisa / 100);
  const poisha = absPaisa % 100;
  if (taka === 0 && poisha === 0) return 'Zero Taka Only';

  let n = taka;
  const parts: string[] = [];
  const crore = Math.floor(n / 10000000);
  if (crore > 0) {
    parts.push(`${enBelowThousand(crore % 1000)} Crore`);
    n %= 10000000;
  }
  const lakh = Math.floor(n / 100000);
  if (lakh > 0) {
    parts.push(`${enBelowHundred(lakh)} Lakh`);
    n %= 100000;
  }
  const thousand = Math.floor(n / 1000);
  if (thousand > 0) {
    parts.push(`${enBelowHundred(thousand)} Thousand`);
    n %= 1000;
  }
  if (n > 0) {
    parts.push(enBelowThousand(n));
  }

  let result = parts.join(' ').trim() + ' Taka';
  if (poisha > 0) {
    result += ` and ${enBelowHundred(poisha)} Poisha`;
  }
  return result + ' Only';
}

// ─── Bengali Amount in Words (টাকা ও পয়সা) ──────────────────────────
const BN_WORDS_0_99: string[] = [
  'শূন্য', 'এক', 'দুই', 'তিন', 'চার', 'পাঁচ', 'ছয়', 'সাত', 'আট', 'নয়',
  'দশ', 'এগারো', 'বারো', 'তেরো', 'চৌদ্দ', 'পনেরো', 'ষোলো', 'সতেরো', 'আঠারো', 'উনিশ',
  'বিশ', 'একুশ', 'বাইশ', 'তেইশ', 'চব্বিশ', 'পঁচিশ', 'ছাব্বিশ', 'সাতাশ', 'আটাশ', 'ঊনত্রিশ',
  'ত্রিশ', 'একত্রিশ', 'বত্রিশ', 'তেত্রিশ', 'চৌত্রিশ', 'পঁয়ত্রিশ', 'ছত্রিশ', 'সাঁইত্রিশ', 'আটত্রিশ', 'ঊনচল্লিশ',
  'চল্লিশ', 'একচল্লিশ', 'বিয়াল্লিশ', 'তেতাল্লিশ', 'চুয়াল্লিশ', 'পঁয়তাল্লিশ', 'ছেচল্লিশ', 'সাতচল্লিশ', 'আটচল্লিশ', 'ঊনপঞ্চাশ',
  'পঞ্চাশ', 'একান্ন', 'বায়ান্ন', 'তিপ্পান্ন', 'চুয়ান্ন', 'পঞ্চান্ন', 'ছাপ্পান্ন', 'সাতান্ন', 'আটান্ন', 'ঊনষাট',
  'ষাট', 'একষট্টি', 'বাষট্টি', 'তেষট্টি', 'চৌষট্টি', 'পঁয়ষট্টি', 'ছেষট্টি', 'সাতষট্টি', 'আটষট্টি', 'ঊনসত্তর',
  'সত্তর', 'একাত্তর', 'বাহাত্তর', 'তিয়াত্তর', 'চুয়াত্তর', 'পঁচাত্তর', 'ছিয়াত্তর', 'সাতাত্তর', 'আটাত্তর', 'ঊনাশি',
  'আশি', 'একাশি', 'বিরাশি', 'তিরাশি', 'চুরাশি', 'পঁচাশি', 'ছিয়াশি', 'সাতাশি', 'আটাশি', 'ঊননব্বই',
  'নব্বই', 'একানব্বই', 'বিরানব্বই', 'তিরানব্বই', 'চুরানব্বই', 'পঁচানব্বই', 'ছিয়ানব্বই', 'সাতানব্বই', 'আটানব্বই', 'নিরানব্বই',
];

function bnBelowThousand(n: number): string {
  if (n < 100) return BN_WORDS_0_99[n];
  const h = Math.floor(n / 100);
  const r = n % 100;
  return `${BN_WORDS_0_99[h]} শত${r ? ' ' + BN_WORDS_0_99[r] : ''}`;
}

export function amountToWordsBn(paisa: number): string {
  const absPaisa = Math.abs(Math.round(paisa || 0));
  const taka = Math.floor(absPaisa / 100);
  const poisha = absPaisa % 100;
  if (taka === 0 && poisha === 0) return 'শূন্য টাকা মাত্র';

  let n = taka;
  const parts: string[] = [];
  const crore = Math.floor(n / 10000000);
  if (crore > 0) {
    parts.push(`${bnBelowThousand(crore % 1000)} কোটি`);
    n %= 10000000;
  }
  const lakh = Math.floor(n / 100000);
  if (lakh > 0) {
    parts.push(`${BN_WORDS_0_99[lakh]} লক্ষ`);
    n %= 100000;
  }
  const thousand = Math.floor(n / 1000);
  if (thousand > 0) {
    parts.push(`${BN_WORDS_0_99[thousand]} হাজার`);
    n %= 1000;
  }
  if (n > 0) {
    parts.push(bnBelowThousand(n));
  }

  let result = parts.join(' ').trim() + ' টাকা';
  if (poisha > 0) {
    result += ` ${BN_WORDS_0_99[poisha]} পয়সা`;
  }
  return result + ' মাত্র';
}

export function buildWhatsAppUrl(phone: string, text: string): string {
  let clean = (phone || '').replace(/[^0-9]/g, '');
  if (clean.startsWith('01')) clean = '88' + clean;
  return `https://wa.me/${clean}?text=${encodeURIComponent(text)}`;
}
