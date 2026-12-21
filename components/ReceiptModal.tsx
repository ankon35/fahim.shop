import React, { useState, useMemo, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  X,
  Printer,
  Bluetooth,
  BluetoothConnected,
  Copy,
  Check,
  AlertCircle,
  Loader2,
  History,
  Plus,
  FileText,
  Receipt,
  CheckCircle2,
  Info,
} from 'lucide-react';
import { SaleRecord, getRemainingDue } from '../types';
import { STORE_CONFIG } from '../lib/storeConfig';
import {
  buildPlainTextReceipt,
  checkBluetoothAvailability,
  connectPrinter,
  disconnectPrinter,
  formatReceiptNumber,
  getConnectedPrinterInfo,
  printViaBluetooth58mm,
} from '../lib/bluetoothPrinter';

interface ReceiptModalProps {
  sale: SaleRecord;
  cashierName?: string;
  onClose: () => void;
  onNewSale?: () => void;
}

type FeedbackState = { type: 'success' | 'info' | 'error'; message: string } | null;

const ReceiptModal: React.FC<ReceiptModalProps> = ({ sale, cashierName, onClose, onNewSale }) => {
  const [printFormat, setPrintFormat] = useState<'58mm' | 'a4'>('58mm');
  const [fontMode, setFontMode] = useState<'auto' | 'compact'>('auto');
  const [printerInfo, setPrinterInfo] = useState(() => getConnectedPrinterInfo());
  const [isPrinting, setIsPrinting] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [showConnectPrompt, setShowConnectPrompt] = useState(false);
  const [copied, setCopied] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackState>(null);

  useEffect(() => {
    setPrinterInfo(getConnectedPrinterInfo());
  }, []);

  const isInstallment = sale.saleType === 'installment';
  const receiptNo = useMemo(() => formatReceiptNumber(sale), [sale]);
  const remainingDue = useMemo(() => getRemainingDue(sale), [sale]);
  const paidAmount = Math.round(sale.paidAmount || 0);
  const totalQty = useMemo(
    () => sale.items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0),
    [sale.items]
  );

  // Dynamically compute 58mm thermal font size so long names/addresses never clip
  const computedFontSize = useMemo(() => {
    if (fontMode === 'compact') return '8px';

    const maxProductLen = sale.items.reduce((max, item) => Math.max(max, (item.productName || '').length), 0);
    const custLen = (sale.customerName || '').length;
    const addrLen = (sale.installmentDetails?.customerAddress || '').length;
    const guarantorLen = (sale.installmentDetails?.guarantorName || '').length;
    const maxPriceLen = Math.max(
      String(Math.round(sale.totalAmount)).length,
      ...sale.items.map((item) => String(Math.round(item.total)).length)
    );

    if (
      maxProductLen > 24 ||
      custLen > 22 ||
      addrLen > 38 ||
      guarantorLen > 20 ||
      sale.items.length >= 6 ||
      maxPriceLen >= 7
    ) {
      return '8px';
    }
    if (maxProductLen > 16 || custLen > 15 || addrLen > 20 || sale.items.length >= 4) {
      return '8.6px';
    }
    return '9.2px';
  }, [fontMode, sale]);

  const handleCopyPlainText = async () => {
    try {
      const text = buildPlainTextReceipt(sale, cashierName);
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setFeedback({ type: 'success', message: 'Plain-text receipt copied to clipboard.' });
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setFeedback({ type: 'error', message: 'Could not copy receipt text in this browser.' });
    }
  };

  const handleConnectBluetooth = async (autoPrintAfter = false) => {
    const availability = checkBluetoothAvailability();
    if (!availability.available) {
      setFeedback({
        type: 'info',
        message: availability.message || 'Bluetooth unavailable. Use System Print (USB / OS Paired).',
      });
      return;
    }

    setIsConnecting(true);
    setFeedback(null);
    try {
      const info = await connectPrinter();
      setPrinterInfo({ connected: true, deviceName: info.deviceName });
      setShowConnectPrompt(false);

      if (autoPrintAfter) {
        setIsPrinting(true);
        await printViaBluetooth58mm(sale, cashierName);
        setFeedback({ type: 'success', message: `Receipt printed via ${info.deviceName}.` });
      } else {
        setFeedback({ type: 'success', message: `Connected to ${info.deviceName}.` });
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Bluetooth connection cancelled or failed.';
      setFeedback({ type: 'error', message });
    } finally {
      setIsConnecting(false);
      setIsPrinting(false);
    }
  };

  const handleDisconnectBluetooth = () => {
    disconnectPrinter();
    setPrinterInfo({ connected: false, deviceName: '' });
    setFeedback({ type: 'info', message: 'Bluetooth printer disconnected.' });
  };

  const handleDirectPrint = async () => {
    const current = getConnectedPrinterInfo();
    setPrinterInfo(current);

    if (!current.connected) {
      setShowConnectPrompt(true);
      return;
    }

    setIsPrinting(true);
    setFeedback(null);
    try {
      const res = await printViaBluetooth58mm(sale, cashierName);
      setPrinterInfo({ connected: true, deviceName: res.deviceName });
      setFeedback({ type: 'success', message: `Receipt printed directly via ${res.deviceName}.` });
    } catch (err: unknown) {
      setPrinterInfo(getConnectedPrinterInfo());
      const message = err instanceof Error ? err.message : 'Direct Bluetooth print failed.';
      setFeedback({ type: 'error', message });
    } finally {
      setIsPrinting(false);
    }
  };

  const handleSystemPrint = () => {
    setShowConnectPrompt(false);
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-gray-100 w-full sm:max-w-2xl rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[95vh]">
        {/* Top Dark Modal Header */}
        <div className="no-print bg-slate-950 text-white px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-blue-600 flex items-center justify-center font-black text-base shrink-0">
              {STORE_CONFIG.shortMark}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-bold text-sm sm:text-base truncate">#{receiptNo}</h3>
                <span className="text-[10px] font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 px-2 py-0.5 rounded-full">
                  58mm POS Ready
                </span>
              </div>
              <p className="text-[11px] text-slate-400 truncate">
                {STORE_CONFIG.name} • {isInstallment ? 'Installment Voucher' : 'Sales Cash Memo'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleCopyPlainText}
              className="p-2 min-w-[40px] min-h-[40px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors flex items-center justify-center"
              title="Copy plain-text receipt"
            >
              {copied ? <Check size={17} className="text-emerald-400" /> : <Copy size={17} />}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 min-w-[40px] min-h-[40px] rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors flex items-center justify-center"
              title="Close"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Printer Toolbar */}
        <div className="no-print bg-slate-900 text-white px-4 sm:px-5 py-2.5 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 flex-wrap">
            {printerInfo.connected ? (
              <div className="flex items-center gap-2 bg-emerald-500/15 border border-emerald-400/30 text-emerald-200 px-2.5 py-1.5 rounded-lg text-xs">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                <BluetoothConnected size={14} className="text-emerald-300" />
                <span className="font-medium max-w-[140px] truncate">
                  Bluetooth: {printerInfo.deviceName}
                </span>
                <button
                  type="button"
                  onClick={handleDisconnectBluetooth}
                  className="text-emerald-300 hover:text-white underline text-[11px] ml-1"
                >
                  Disconnect
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => handleConnectBluetooth(false)}
                disabled={isConnecting}
                className="flex items-center gap-1.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-60 border border-slate-700 text-slate-100 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors min-h-[36px]"
              >
                {isConnecting ? <Loader2 size={14} className="animate-spin" /> : <Bluetooth size={14} />}
                <span>Connect Bluetooth</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleDirectPrint}
              disabled={isPrinting || isConnecting}
              className="flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors min-h-[36px] shadow-sm"
            >
              {isPrinting ? <Loader2 size={14} className="animate-spin" /> : <Printer size={14} />}
              <span>Print Receipt</span>
            </button>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {/* Format Switcher */}
            <div className="flex bg-slate-800 p-0.5 rounded-lg border border-slate-700 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setPrintFormat('58mm')}
                className={`px-2.5 py-1 rounded-md flex items-center gap-1 transition-colors ${
                  printFormat === '58mm' ? 'bg-blue-600 text-white' : 'text-slate-300 hover:text-white'
                }`}
              >
                <Receipt size={12} /> 58mm
              </button>
              <button
                type="button"
                onClick={() => setPrintFormat('a4')}
                className={`px-2.5 py-1 rounded-md flex items-center gap-1 transition-colors ${
                  printFormat === 'a4' ? 'bg-blue-600 text-white' : 'text-slate-300 hover:text-white'
                }`}
              >
                <FileText size={12} /> A4
              </button>
            </div>

            {/* Font Size Control for 58mm */}
            {printFormat === '58mm' && (
              <div className="flex bg-slate-800 p-0.5 rounded-lg border border-slate-700 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setFontMode('auto')}
                  className={`px-2 py-1 rounded-md transition-colors ${
                    fontMode === 'auto' ? 'bg-slate-600 text-white' : 'text-slate-300 hover:text-white'
                  }`}
                  title={`Auto font (${computedFontSize})`}
                >
                  Auto
                </button>
                <button
                  type="button"
                  onClick={() => setFontMode('compact')}
                  className={`px-2 py-1 rounded-md transition-colors ${
                    fontMode === 'compact' ? 'bg-slate-600 text-white' : 'text-slate-300 hover:text-white'
                  }`}
                  title="Compact 8px font"
                >
                  8px
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Dismissible Feedback Banner */}
        {feedback && (
          <div
            className={`no-print px-4 py-2.5 text-xs font-medium flex items-center justify-between gap-2 border-b ${
              feedback.type === 'success'
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : feedback.type === 'error'
                ? 'bg-red-50 text-red-800 border-red-200'
                : 'bg-blue-50 text-blue-800 border-blue-200'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {feedback.type === 'success' ? (
                <CheckCircle2 size={15} className="shrink-0" />
              ) : feedback.type === 'error' ? (
                <AlertCircle size={15} className="shrink-0" />
              ) : (
                <Info size={15} className="shrink-0" />
              )}
              <span>{feedback.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="p-1 rounded hover:bg-black/5 shrink-0"
              aria-label="Dismiss message"
            >
              <X size={14} />
            </button>
          </div>
        )}

        {/* Scrollable Receipt Preview Area */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 flex justify-center bg-gray-100">
          <div
            id="receipt-print"
            className={
              printFormat === 'a4'
                ? 'print-wide bg-white w-full max-w-xl rounded-xl border border-gray-200 shadow-sm p-6 sm:p-8 text-gray-900'
                : 'bg-white w-[280px] rounded-xl border border-gray-200 shadow-sm p-4 text-gray-900 font-mono'
            }
            style={{
              ['--receipt-font-size' as string]: printFormat === '58mm' ? computedFontSize : '12px',
              fontSize: printFormat === '58mm' ? 'var(--receipt-font-size)' : undefined,
            }}
          >
            {/* Store Header */}
            <div className="text-center border-b border-dashed border-gray-400 pb-3 mb-3">
              <div className="w-9 h-9 bg-slate-900 text-white rounded-lg flex items-center justify-center font-black text-base mx-auto mb-1.5">
                {STORE_CONFIG.shortMark}
              </div>
              <h2 className="font-black text-base uppercase tracking-wide text-gray-900 leading-tight">
                {STORE_CONFIG.name}
              </h2>
              <p className="text-[10px] text-gray-600 mt-0.5">{STORE_CONFIG.tagline}</p>
              <p className="text-[10px] text-gray-600">{STORE_CONFIG.address}</p>
              <p className="text-[10px] text-gray-700 font-semibold">Helpline: {STORE_CONFIG.helpline}</p>

              <div className="mt-2 inline-block px-2.5 py-0.5 rounded border border-gray-800 text-[10px] font-bold uppercase tracking-wider">
                {isInstallment ? 'Installment Voucher' : 'Sales Cash Memo'}
              </div>
            </div>

            {/* Metadata */}
            <div className="space-y-0.5 text-[10px] border-b border-dashed border-gray-400 pb-2.5 mb-2.5">
              <div className="flex justify-between gap-2">
                <span className="text-gray-600">Receipt #:</span>
                <span className="font-bold text-gray-900">{receiptNo}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-gray-600">Date:</span>
                <span className="font-semibold text-gray-900">{sale.date}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-gray-600">Cashier:</span>
                <span className="font-semibold text-gray-900 truncate">{cashierName || 'Staff'}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-gray-600">Method:</span>
                <span className="font-bold uppercase text-gray-900">
                  {isInstallment ? 'Installment (EMI)' : 'Handcash'}
                </span>
              </div>
            </div>

            {/* Customer Info */}
            <div className="space-y-0.5 text-[10px] border-b border-dashed border-gray-400 pb-2.5 mb-2.5">
              <div className="flex justify-between gap-2">
                <span className="text-gray-600 shrink-0">Customer:</span>
                <span className="font-bold text-gray-900 text-right">{sale.customerName}</span>
              </div>
              {sale.customerPhone && (
                <div className="flex justify-between gap-2">
                  <span className="text-gray-600 shrink-0">Phone:</span>
                  <span className="font-semibold text-gray-900">{sale.customerPhone}</span>
                </div>
              )}
              {isInstallment && sale.installmentDetails?.customerNid && (
                <div className="flex justify-between gap-2">
                  <span className="text-gray-600 shrink-0">NID:</span>
                  <span className="font-semibold text-gray-900">{sale.installmentDetails.customerNid}</span>
                </div>
              )}
              {isInstallment && sale.installmentDetails?.customerAddress && (
                <div className="flex justify-between gap-2">
                  <span className="text-gray-600 shrink-0">Address:</span>
                  <span className="text-gray-800 text-right">{sale.installmentDetails.customerAddress}</span>
                </div>
              )}
              {isInstallment && sale.installmentDetails?.guarantorName && (
                <div className="flex justify-between gap-2 pt-1 border-t border-dotted border-gray-300 mt-1">
                  <span className="text-gray-600 shrink-0">Guarantor:</span>
                  <span className="font-semibold text-gray-900 text-right">
                    {sale.installmentDetails.guarantorName}
                  </span>
                </div>
              )}
              {isInstallment && sale.installmentDetails?.guarantorPhone && (
                <div className="flex justify-between gap-2">
                  <span className="text-gray-600 shrink-0">Guar. Ph:</span>
                  <span className="text-gray-900">{sale.installmentDetails.guarantorPhone}</span>
                </div>
              )}
            </div>

            {/* Items Table — Strictly NO buying price, NO cost, NO profit */}
            <table className="w-full text-[10px] border-b border-dashed border-gray-400 mb-2.5">
              <thead>
                <tr className="border-b border-gray-400 text-left">
                  <th className="py-1 font-bold w-4">#</th>
                  <th className="py-1 font-bold">Item / Details</th>
                  <th className="py-1 font-bold text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-dotted divide-gray-300">
                {sale.items.map((item, idx) => (
                  <tr key={`${item.productId}-${idx}`} className="align-top">
                    <td className="py-1.5 pr-1 text-gray-600">{idx + 1}.</td>
                    <td className="py-1.5 pr-1">
                      <div className="font-bold text-gray-900 leading-tight">{item.productName}</div>
                      <div className="text-[9px] text-gray-600">
                        {item.brand} • {item.quantity} × {STORE_CONFIG.currencySymbol}
                        {Math.round(item.unitPrice).toLocaleString()}
                      </div>
                    </td>
                    <td className="py-1.5 text-right font-bold text-gray-900 whitespace-nowrap">
                      {STORE_CONFIG.currencySymbol}
                      {Math.round(item.total).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Financial Summary */}
            <div className="space-y-1 text-[10px] border-b border-double border-gray-700 pb-2.5 mb-2.5">
              <div className="flex justify-between">
                <span className="text-gray-600">Total Items:</span>
                <span className="font-semibold">
                  {sale.items.length} ({totalQty} qty)
                </span>
              </div>
              <div className="flex justify-between text-xs font-black text-gray-900 pt-1 border-t border-dotted border-gray-300">
                <span>GRAND TOTAL</span>
                <span>
                  {STORE_CONFIG.currencySymbol}
                  {Math.round(sale.totalAmount).toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-700">Paid Amount:</span>
                <span className="font-bold">
                  {STORE_CONFIG.currencySymbol}
                  {paidAmount.toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between font-bold">
                <span>{isInstallment ? 'Financed Due:' : 'Due Balance:'}</span>
                <span>
                  {remainingDue > 0
                    ? `${STORE_CONFIG.currencySymbol}${Math.round(remainingDue).toLocaleString()}`
                    : `${STORE_CONFIG.currencySymbol}0.00 (PAID)`}
                </span>
              </div>
            </div>

            {/* Installment Agreement Block */}
            {isInstallment && sale.installmentDetails && (
              <div className="border border-gray-800 rounded-md p-2 mb-2.5 space-y-1 text-[10px]">
                <div className="font-black uppercase text-center border-b border-dotted border-gray-400 pb-1 mb-1">
                  Installment Agreement
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600">Down Payment:</span>
                  <span className="font-semibold">
                    {STORE_CONFIG.currencySymbol}
                    {Math.round(sale.installmentDetails.downPayment || 0).toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600">Financed Amount:</span>
                  <span className="font-semibold">
                    {STORE_CONFIG.currencySymbol}
                    {Math.round(sale.installmentDetails.totalFinanced || 0).toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600">Tenure:</span>
                  <span className="font-semibold">{sale.installmentDetails.durationMonths} Months</span>
                </div>
                <div className="flex justify-between font-bold border-t border-dotted border-gray-300 pt-1">
                  <span>Monthly EMI:</span>
                  <span>
                    {STORE_CONFIG.currencySymbol}
                    {Math.round(sale.installmentDetails.monthlyAmount || 0).toLocaleString()}
                  </span>
                </div>
                {sale.installmentDetails.nextDueDate && remainingDue > 0 && (
                  <div className="flex justify-between">
                    <span className="text-gray-600">First/Next Due:</span>
                    <span className="font-bold">{sale.installmentDetails.nextDueDate}</span>
                  </div>
                )}
              </div>
            )}

            {/* Notices & Thank You Footer */}
            <div className="text-[9px] text-gray-600 space-y-0.5 border-b border-dashed border-gray-400 pb-2 mb-2">
              <p>• Goods once sold cannot be returned without valid invoice.</p>
              <p>• Physical, liquid, or burn damage is not covered under warranty.</p>
            </div>
            <div className="text-center text-[10px] space-y-0.5">
              <p className="font-bold text-gray-900">Thank you for shopping with us!</p>
              <p className="text-gray-600">{STORE_CONFIG.name}</p>
            </div>
          </div>
        </div>

        {/* Bottom Actions Bar */}
        <div className="no-print bg-white border-t border-gray-200 px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDirectPrint}
              disabled={isPrinting || isConnecting}
              className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs sm:text-sm font-bold flex items-center gap-2 transition-colors shadow-sm"
            >
              {isPrinting ? <Loader2 size={16} className="animate-spin" /> : <Bluetooth size={16} />}
              <span>Print Receipt</span>
            </button>

            <button
              type="button"
              onClick={handleSystemPrint}
              className="min-h-[44px] px-4 rounded-xl bg-white hover:bg-gray-50 border border-gray-300 text-gray-700 text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors"
            >
              <Printer size={16} />
              <span>System Print</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/sales-history"
              onClick={onClose}
              className="min-h-[44px] px-3.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-colors"
            >
              <History size={16} />
              <span>Sales History</span>
            </Link>

            {onNewSale ? (
              <button
                type="button"
                onClick={onNewSale}
                className="min-h-[44px] px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 transition-colors"
              >
                <Plus size={16} />
                <span>New Sale</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-semibold transition-colors"
              >
                Close
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Bluetooth Connect Popup Prompt */}
      {showConnectPrompt && (
        <div className="no-print fixed inset-0 z-[60] bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-sm w-full p-5 sm:p-6 space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto">
              <Bluetooth size={24} />
            </div>
            <div className="text-center space-y-1">
              <h4 className="font-bold text-gray-900 text-base">
                Please connect your printer through Bluetooth
              </h4>
              <p className="text-xs text-gray-500">
                Pair your 58mm thermal printer once and receipts will print directly with one tap.
              </p>
            </div>
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => handleConnectBluetooth(true)}
                disabled={isConnecting || isPrinting}
                className="w-full min-h-[44px] rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors"
              >
                {isConnecting || isPrinting ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <Bluetooth size={16} />
                )}
                <span>Connect Bluetooth Printer</span>
              </button>
              <button
                type="button"
                onClick={handleSystemPrint}
                className="w-full min-h-[44px] rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-800 font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors"
              >
                <Printer size={16} />
                <span>Print with System Dialog (USB / OS Paired)</span>
              </button>
              <button
                type="button"
                onClick={() => setShowConnectPrompt(false)}
                className="w-full py-2 text-xs font-medium text-gray-500 hover:text-gray-700"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ReceiptModal;
