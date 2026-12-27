import React, { useEffect, useState } from 'react';
import { Printer, Download, X, Share2 } from 'lucide-react';
import { Receipt } from '../types/erp';
import { useErp } from '../context/ErpContext';
import { buildWhatsAppUrl, formatBDT, formatDateDDMMYYYY } from '../utils/formatters';
import { exportReceiptToPdf, generateQrDataUrl } from '../utils/exporters';
import { incrementReceiptPrintCount } from '../services/erpService';

export function ReceiptModal({
  receipt,
  onClose,
}: {
  receipt: Receipt;
  onClose: () => void;
}) {
  const { settings, notify, refreshSection } = useErp();
  const [format, setFormat] = useState<'a4' | '80mm'>('a4');
  const [lang, setLang] = useState<'en' | 'bn'>('en');
  const [copyType, setCopyType] = useState<'customer' | 'office'>('customer');
  const [qrUrl, setQrUrl] = useState<string>('');
  const [isDuplicate, setIsDuplicate] = useState<boolean>(receipt.printCount > 0);
  const [localPrintCount, setLocalPrintCount] = useState<number>(receipt.printCount);

  useEffect(() => {
    generateQrDataUrl(
      `DMS|${receipt.receiptNumber}|${receipt.date}|${formatBDT(receipt.paidPaisa, false)}|${receipt.customerName}`
    ).then(setQrUrl);
  }, [receipt]);

  const handlePrint = async () => {
    try {
      await incrementReceiptPrintCount(receipt.id);
      const nextCount = localPrintCount + 1;
      setLocalPrintCount(nextCount);
      if (nextCount > 1) setIsDuplicate(true);
      await refreshSection('receipts');
    } catch {
      // Allow printing even if counter update hits offline
    }
    setTimeout(() => window.print(), 150);
  };

  const handlePdf = async () => {
    try {
      await exportReceiptToPdf(receipt, settings, isDuplicate);
      notify('Receipt PDF downloaded.', 'success');
    } catch {
      notify('Failed to generate PDF.', 'error');
    }
  };

  const handleWhatsApp = () => {
    const msg =
      `Dynamic Medical Service (DMS)\n` +
      `Receipt: ${receipt.receiptNumber}\n` +
      `Date: ${formatDateDDMMYYYY(receipt.date)}\n` +
      `Customer: ${receipt.customerName}\n` +
      `${receipt.receiptType === 'collection' ? 'Payment Collected' : 'Bill Total'}: ${formatBDT(receipt.receiptType === 'collection' ? receipt.paidPaisa : receipt.grandTotalPaisa)}\n` +
      `Paid: ${formatBDT(receipt.paidPaisa)}\n` +
      `Due: ${formatBDT(receipt.duePaisa)}\n` +
      `Phone: ${settings.phone1}, ${settings.phone2}\n` +
      `${settings.website}`;
    const url = buildWhatsAppUrl(receipt.customerPhone || '', msg);
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.click();
  };

  const isCollection = receipt.receiptType === 'collection';

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-start justify-center overflow-y-auto p-3 sm:p-6">
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 w-full max-w-4xl overflow-hidden">
        {/* Toolbar (hidden when printing) */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg text-xs">
              <button
                onClick={() => setFormat('a4')}
                className={`px-3 py-1.5 rounded-md font-medium whitespace-nowrap cursor-pointer ${
                  format === 'a4' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                A4 Invoice
              </button>
              <button
                onClick={() => setFormat('80mm')}
                className={`px-3 py-1.5 rounded-md font-medium whitespace-nowrap cursor-pointer ${
                  format === '80mm' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                80mm Thermal
              </button>
            </div>

            <div className="flex items-center p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg text-xs">
              <button
                onClick={() => setLang('en')}
                className={`px-2.5 py-1.5 rounded-md font-medium cursor-pointer ${
                  lang === 'en' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                English
              </button>
              <button
                onClick={() => setLang('bn')}
                className={`px-2.5 py-1.5 rounded-md font-medium cursor-pointer ${
                  lang === 'bn' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                বাংলা
              </button>
            </div>

            <div className="flex items-center p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg text-xs">
              <button
                onClick={() => setCopyType('customer')}
                className={`px-2.5 py-1.5 rounded-md font-medium cursor-pointer ${
                  copyType === 'customer' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {lang === 'bn' ? 'গ্রাহক কপি' : 'Customer Copy'}
              </button>
              <button
                onClick={() => setCopyType('office')}
                className={`px-2.5 py-1.5 rounded-md font-medium cursor-pointer ${
                  copyType === 'office' ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs' : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {lang === 'bn' ? 'অফিস কপি' : 'Office Copy'}
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {receipt.customerPhone && (
              <button
                onClick={handleWhatsApp}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-teal-700 dark:text-teal-300 border border-teal-200 dark:border-teal-800 rounded-lg hover:bg-teal-50 dark:hover:bg-teal-950/40 whitespace-nowrap cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5" />
                WhatsApp
              </button>
            )}
            <button
              onClick={handlePdf}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              PDF
            </button>
            <button
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#0B2545] text-white rounded-lg hover:bg-[#133B6B] whitespace-nowrap cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print
            </button>
            <button
              onClick={onClose}
              aria-label="Close receipt preview"
              className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white rounded-lg cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Document Surface */}
        <div className="p-4 sm:p-8 bg-slate-100 dark:bg-slate-950 flex justify-center">
          {format === 'a4' ? (
            <div className="receipt-a4 relative bg-white text-slate-900 w-full max-w-[210mm] border border-slate-200 p-6 sm:p-8 shadow-xs">
              {/* Header */}
              <div className="flex items-start justify-between gap-4 pb-5 border-b-2 border-[#0B2545]">
                <div className="flex items-start gap-4">
                  <img
                    src={settings.logoUrl}
                    alt="DMS Logo"
                    referrerPolicy="no-referrer"
                    className="w-16 h-16 object-contain border border-slate-200 rounded-lg p-1 bg-white shrink-0"
                  />
                  <div>
                    <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#0B2545]">
                      DYNAMIC MEDICAL SERVICE
                    </h1>
                    <p className="text-xs font-semibold text-[#0D9488] tracking-wide mt-0.5">
                      {settings.subtitle}
                    </p>
                    <p className="text-xs text-slate-700 mt-1.5 font-bengali">
                      {settings.addressBn}
                    </p>
                    <p className="text-xs text-slate-600 mt-0.5 tabular-nums">
                      Phone: {settings.phone1}, {settings.phone2} · {settings.website}
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  {qrUrl && (
                    <img src={qrUrl} alt="Receipt QR Code" className="w-16 h-16 ml-auto border border-slate-200 p-0.5" />
                  )}
                  <p className="text-[11px] font-medium text-slate-500 mt-1">
                    {copyType === 'customer' ? (lang === 'bn' ? 'গ্রাহক কপি' : 'Customer Copy') : (lang === 'bn' ? 'অফিস কপি' : 'Office Copy')}
                    {isDuplicate ? ' · DUPLICATE' : ''}
                  </p>
                </div>
              </div>

              {/* Document Title & Metadata */}
              <div className="flex flex-wrap items-center justify-between gap-4 py-4 border-b border-slate-200">
                <div>
                  <h2 className="text-base font-bold text-[#0B2545]">
                    {isCollection
                      ? lang === 'bn'
                        ? 'মানি কালেকশন রিসিপ্ট (বকেয়া আদায়)'
                        : 'MONEY COLLECTION RECEIPT'
                      : lang === 'bn'
                      ? 'ক্যাশ মেমো ও মানি রিসিপ্ট'
                      : 'INVOICE & MONEY RECEIPT'}
                  </h2>
                  {isCollection && (
                    <p className="text-xs text-slate-500 mt-0.5">
                      {lang === 'bn'
                        ? 'পূর্বের বকেয়া বাবদ প্রাপ্ত অর্থ (নতুন বিক্রয় নয়)'
                        : 'Payment received against previous balance — not new product sales revenue'}
                    </p>
                  )}
                </div>
                <div className="text-xs sm:text-sm text-right space-y-0.5 tabular-nums">
                  <p>
                    <span className="text-slate-500">{lang === 'bn' ? 'রিসিপ্ট নং:' : 'Receipt No:'}</span>{' '}
                    <span className="font-mono font-semibold text-[#0B2545]">{receipt.receiptNumber}</span>
                  </p>
                  <p>
                    <span className="text-slate-500">{lang === 'bn' ? 'চালান / রেফ:' : 'Invoice / Ref:'}</span>{' '}
                    <span className="font-mono">{receipt.invoiceNumber || '-'}</span>
                  </p>
                  <p>
                    <span className="text-slate-500">{lang === 'bn' ? 'তারিখ ও সময়:' : 'Date & Time:'}</span>{' '}
                    <span>{formatDateDDMMYYYY(receipt.date)} · {receipt.time}</span>
                  </p>
                </div>
              </div>

              {/* Customer Info */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-4 text-xs sm:text-sm border-b border-slate-200">
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-slate-500">
                    {lang === 'bn' ? 'গ্রাহকের তথ্য' : 'Bill / Received From'}
                  </p>
                  <p className="font-semibold text-slate-900">{receipt.customerName}</p>
                  {receipt.orgName && <p className="text-slate-700">{receipt.orgName}</p>}
                  {receipt.customerAddress && <p className="text-slate-600">{receipt.customerAddress}</p>}
                </div>
                <div className="space-y-1 sm:text-right">
                  <p className="text-xs font-semibold text-slate-500">
                    {lang === 'bn' ? 'যোগাযোগ ও প্রস্তুতকারী' : 'Contact & Prepared By'}
                  </p>
                  <p className="tabular-nums text-slate-800">{lang === 'bn' ? 'মোবাইল:' : 'Phone:'} {receipt.customerPhone || '-'}</p>
                  <p className="text-slate-600">{lang === 'bn' ? 'প্রস্তুতকারী:' : 'Prepared By:'} {receipt.preparedBy}</p>
                  {localPrintCount > 1 && (
                    <p className="text-xs font-semibold text-red-700">
                      Reprint #{localPrintCount} (Duplicate Copy)
                    </p>
                  )}
                </div>
              </div>

              {/* Items Table (for sales) */}
              {!isCollection && receipt.items && receipt.items.length > 0 && (
                <div className="py-4 overflow-x-auto">
                  <table className="w-full text-xs sm:text-sm border-collapse">
                    <thead>
                      <tr className="bg-[#0B2545] text-white">
                        <th className="text-left py-2 px-3 font-medium">#</th>
                        <th className="text-left py-2 px-3 font-medium">{lang === 'bn' ? 'পণ্যের বিবরণ' : 'Product'}</th>
                        <th className="text-left py-2 px-3 font-medium">{lang === 'bn' ? 'কোড' : 'Code'}</th>
                        <th className="text-right py-2 px-3 font-medium">{lang === 'bn' ? 'পরিমাণ' : 'Qty'}</th>
                        <th className="text-right py-2 px-3 font-medium">{lang === 'bn' ? 'দর' : 'Unit Price'}</th>
                        <th className="text-right py-2 px-3 font-medium">{lang === 'bn' ? 'মোট' : 'Total'}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {receipt.items.map((it, idx) => (
                        <tr key={idx} className="border-b border-slate-200">
                          <td className="py-2 px-3 tabular-nums text-slate-500">{idx + 1}</td>
                          <td className="py-2 px-3">
                            <div className="font-medium text-slate-900">{it.productName}</div>
                            {(it.batchNumber || it.serialNumber) && (
                              <div className="text-[11px] text-slate-500 font-mono">
                                {it.batchNumber ? `Batch: ${it.batchNumber}` : ''}
                                {it.batchNumber && it.serialNumber ? ' · ' : ''}
                                {it.serialNumber ? `SN: ${it.serialNumber}` : ''}
                              </div>
                            )}
                          </td>
                          <td className="py-2 px-3 font-mono text-xs text-slate-600">{it.sku}</td>
                          <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap">{it.qty} {it.unit}</td>
                          <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap">{formatBDT(it.unitPricePaisa)}</td>
                          <td className="py-2 px-3 text-right tabular-nums font-medium whitespace-nowrap">{formatBDT(it.totalPaisa)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Totals & Amount in Words */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 py-4">
                <div className="space-y-3 text-xs sm:text-sm">
                  {lang === 'bn' ? (
                    <div>
                      <p className="text-xs font-semibold text-slate-500">কথায়</p>
                      <p className="font-bengali font-medium text-slate-900 mt-0.5">{receipt.amountInWordsBn}</p>
                    </div>
                  ) : (
                    <div>
                      <p className="text-xs font-semibold text-slate-500">Amount in Words</p>
                      <p className="font-medium text-slate-900 mt-0.5">{receipt.amountInWordsEn}</p>
                    </div>
                  )}
                  {receipt.payments.length > 0 && (
                    <div>
                      <p className="text-xs font-semibold text-slate-500">
                        {lang === 'bn' ? 'পরিশোধের মাধ্যম' : 'Payment Method'}
                      </p>
                      <ul className="mt-1 space-y-0.5 text-xs text-slate-700 tabular-nums">
                        {receipt.payments.map((p, idx) => (
                          <li key={idx}>
                            {p.method} ({p.accountName}): <span className="font-semibold">{formatBDT(p.amountPaisa)}</span>
                            {p.reference ? ` · Ref: ${p.reference}` : ''}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                <div className="space-y-1.5 text-xs sm:text-sm tabular-nums">
                  {isCollection ? (
                    <>
                      <div className="flex justify-between py-1 border-b border-slate-100">
                        <span className="text-slate-600">{lang === 'bn' ? 'পূর্বের বকেয়া' : 'Previous Due'}</span>
                        <span>{formatBDT(receipt.previousDuePaisa)}</span>
                      </div>
                      <div className="flex justify-between py-2 border-b border-[#0B2545] font-bold text-[#0D9488] text-base">
                        <span>{lang === 'bn' ? 'জমা প্রাপ্ত টাকা' : 'Paid Amount Now'}</span>
                        <span>{formatBDT(receipt.paidPaisa)}</span>
                      </div>
                      <div className="flex justify-between py-1 font-semibold">
                        <span>{lang === 'bn' ? 'অবশিষ্ট বকেয়া' : 'Remaining Due'}</span>
                        <span>{formatBDT(receipt.duePaisa)}</span>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="flex justify-between py-1">
                        <span className="text-slate-600">{lang === 'bn' ? 'মোট মূল্য' : 'Subtotal'}</span>
                        <span>{formatBDT(receipt.subtotalPaisa)}</span>
                      </div>
                      {receipt.discountPaisa > 0 && (
                        <div className="flex justify-between py-1">
                          <span className="text-slate-600">{lang === 'bn' ? 'ছাড়' : 'Discount'}</span>
                          <span>-{formatBDT(receipt.discountPaisa)}</span>
                        </div>
                      )}
                      {receipt.vatPaisa > 0 && (
                        <div className="flex justify-between py-1">
                          <span className="text-slate-600">VAT</span>
                          <span>{formatBDT(receipt.vatPaisa)}</span>
                        </div>
                      )}
                      {receipt.transportPaisa > 0 && (
                        <div className="flex justify-between py-1">
                          <span className="text-slate-600">{lang === 'bn' ? 'পরিবহন' : 'Transport'}</span>
                          <span>{formatBDT(receipt.transportPaisa)}</span>
                        </div>
                      )}
                      <div className="flex justify-between py-1.5 border-t border-b border-slate-300 font-bold text-[#0B2545]">
                        <span>{lang === 'bn' ? 'সর্বমোট বিল' : 'Grand Total'}</span>
                        <span>{formatBDT(receipt.grandTotalPaisa)}</span>
                      </div>
                      <div className="flex justify-between py-1 text-slate-600">
                        <span>{lang === 'bn' ? 'পূর্বের বকেয়া' : 'Previous Due'}</span>
                        <span>{formatBDT(receipt.previousDuePaisa)}</span>
                      </div>
                      <div className="flex justify-between py-1 font-semibold text-[#0D9488]">
                        <span>{lang === 'bn' ? 'পরিশোধিত টাকা' : 'Paid Amount'}</span>
                        <span>{formatBDT(receipt.paidPaisa)}</span>
                      </div>
                      <div className="flex justify-between py-1 font-bold text-slate-900">
                        <span>{lang === 'bn' ? 'বর্তমান বকেয়া' : 'Remaining Due'}</span>
                        <span>{formatBDT(receipt.duePaisa)}</span>
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Signatures */}
              <div className="grid grid-cols-2 gap-8 pt-14 pb-4 text-xs text-slate-700">
                <div className="text-center">
                  <div className="border-t border-slate-400 pt-1.5 max-w-[180px] mx-auto">
                    {lang === 'bn' ? 'গ্রাহকের স্বাক্ষর' : "Customer's Signature"}
                  </div>
                </div>
                <div className="text-center">
                  <div className="border-t border-slate-400 pt-1.5 max-w-[180px] mx-auto">
                    {lang === 'bn' ? 'অনুমোদিত স্বাক্ষর (DMS)' : 'Authorized Signature (DMS)'}
                  </div>
                </div>
              </div>

              <div className="text-center text-[11px] text-slate-500 pt-3 border-t border-slate-200">
                {settings.receiptFooter}
              </div>
            </div>
          ) : (
            /* 80mm Thermal Receipt Layout */
            <div className="receipt-thermal-80mm bg-white text-black w-[80mm] p-3 border border-slate-300 font-mono text-[11px] leading-snug">
              <div className="text-center pb-2 border-b border-dashed border-black">
                <div className="font-bold text-sm">DYNAMIC MEDICAL SERVICE</div>
                <div className="text-[10px]">MEDICAL REAGENTS &amp; MACHINERIES</div>
                <div className="text-[10px] font-bengali mt-0.5">{settings.addressBn}</div>
                <div className="text-[10px] mt-0.5">Tel: {settings.phone1}, {settings.phone2}</div>
                <div className="text-[9px]">{settings.website}</div>
                {isDuplicate && <div className="font-bold mt-1 text-[10px]">** DUPLICATE COPY **</div>}
              </div>

              <div className="py-2 border-b border-dashed border-black space-y-0.5 text-[10px]">
                <div className="flex justify-between">
                  <span>Receipt:</span>
                  <span className="font-bold">{receipt.receiptNumber}</span>
                </div>
                <div className="flex justify-between">
                  <span>Date:</span>
                  <span>{formatDateDDMMYYYY(receipt.date)} {receipt.time}</span>
                </div>
                <div>Customer: {receipt.customerName}</div>
                {receipt.customerPhone && <div>Phone: {receipt.customerPhone}</div>}
                <div>Copy: {copyType === 'customer' ? 'Customer' : 'Office'}</div>
              </div>

              {!isCollection && receipt.items && receipt.items.length > 0 && (
                <div className="py-2 border-b border-dashed border-black">
                  <div className="flex justify-between font-bold border-b border-dotted border-black pb-1 mb-1">
                    <span>Item</span>
                    <span>Total</span>
                  </div>
                  {receipt.items.map((it, idx) => (
                    <div key={idx} className="mb-1">
                      <div className="truncate">{it.productName}</div>
                      <div className="flex justify-between text-[10px]">
                        <span>{it.qty} x {formatBDT(it.unitPricePaisa, false)}</span>
                        <span>{formatBDT(it.totalPaisa, false)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="py-2 border-b border-dashed border-black space-y-0.5 tabular-nums">
                {!isCollection && (
                  <>
                    <div className="flex justify-between"><span>Subtotal</span><span>{formatBDT(receipt.subtotalPaisa, false)}</span></div>
                    {receipt.discountPaisa > 0 && <div className="flex justify-between"><span>Discount</span><span>-{formatBDT(receipt.discountPaisa, false)}</span></div>}
                    {receipt.vatPaisa > 0 && <div className="flex justify-between"><span>VAT</span><span>{formatBDT(receipt.vatPaisa, false)}</span></div>}
                    <div className="flex justify-between font-bold text-xs"><span>TOTAL</span><span>BDT {formatBDT(receipt.grandTotalPaisa, false)}</span></div>
                  </>
                )}
                <div className="flex justify-between"><span>Prev Due</span><span>{formatBDT(receipt.previousDuePaisa, false)}</span></div>
                <div className="flex justify-between font-bold"><span>PAID</span><span>BDT {formatBDT(receipt.paidPaisa, false)}</span></div>
                <div className="flex justify-between font-bold"><span>DUE</span><span>BDT {formatBDT(receipt.duePaisa, false)}</span></div>
              </div>

              <div className="py-2 text-center space-y-1">
                <div className={lang === 'bn' ? 'text-[10px] font-bengali' : 'text-[10px]'}>
                  {lang === 'bn' ? receipt.amountInWordsBn : receipt.amountInWordsEn}
                </div>
                {qrUrl && <img src={qrUrl} alt="QR" className="w-16 h-16 mx-auto my-1" />}
                <div className="text-[10px]">Thank you — DMS Tangail</div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
