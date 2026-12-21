import React, { useState, useMemo } from 'react';
import {
  Search,
  X,
  RotateCcw,
  Phone,
  Calendar,
  CreditCard,
  Banknote,
  CalendarClock,
  CheckCircle2,
  AlertCircle,
  Printer,
  Bluetooth,
  Loader2,
  ShoppingBag,
  TrendingUp,
  DollarSign,
  FileText,
  ChevronDown,
  ChevronUp,
  User,
  MapPin,
  ShieldCheck,
  Receipt,
} from 'lucide-react';
import { useData, buildSafeInstallmentDetails } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import StatCard from '../components/StatCard';
import { SaleRecord, getRemainingDue, isSaleSettled } from '../types';
import { formatCurrency, getLocalToday, STORE_CONFIG } from '../lib/storeConfig';
import { formatReceiptNumber, printViaBluetooth58mm } from '../lib/bluetoothPrinter';

type ViewFilter = 'all' | 'handcash' | 'installment';
type DateRangeFilter = 'all' | 'today' | '7d' | '30d';
type StatusFilter = 'all' | 'settled' | 'due';

const getDateNDaysAgo = (days: number): string => {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// Hidden print-only 58mm thermal receipt block for USB/System Print from History modals
const PrintOnlyReceipt: React.FC<{ sale: SaleRecord; cashierName?: string }> = ({ sale, cashierName }) => {
  const isInstallment = sale.saleType === 'installment';
  const remainingDue = getRemainingDue(sale);
  const receiptNo = formatReceiptNumber(sale);
  const effectiveInst = isInstallment ? buildSafeInstallmentDetails(sale) : undefined;
  const totalQty = sale.items.reduce((s, i) => s + (Number(i.quantity) || 0), 0);

  return (
    <div id="receipt-print" className="hidden print:block bg-white text-black font-mono">
      <div className="text-center border-b border-dashed border-black pb-2 mb-2">
        <div className="font-bold text-sm uppercase">{STORE_CONFIG.name}</div>
        <div>{STORE_CONFIG.tagline}</div>
        <div>{STORE_CONFIG.address}</div>
        <div>Helpline: {STORE_CONFIG.helpline}</div>
        <div className="font-bold mt-1">
          {isInstallment ? 'INSTALLMENT VOUCHER' : 'SALES CASH MEMO'}
        </div>
      </div>
      <div className="border-b border-dashed border-black pb-1.5 mb-1.5 space-y-0.5">
        <div className="flex justify-between"><span>Receipt #:</span><span>{receiptNo}</span></div>
        <div className="flex justify-between"><span>Date:</span><span>{sale.date}</span></div>
        <div className="flex justify-between"><span>Cashier:</span><span>{cashierName || 'Staff'}</span></div>
        <div className="flex justify-between"><span>Type:</span><span>{isInstallment ? 'Installment' : 'Handcash'}</span></div>
      </div>
      <div className="border-b border-dashed border-black pb-1.5 mb-1.5 space-y-0.5">
        <div>Customer: {sale.customerName}</div>
        {sale.customerPhone && <div>Phone: {sale.customerPhone}</div>}
        {effectiveInst?.customerNid && <div>NID: {effectiveInst.customerNid}</div>}
        {effectiveInst?.customerAddress && <div>Addr: {effectiveInst.customerAddress}</div>}
      </div>
      <div className="border-b border-dashed border-black pb-1.5 mb-1.5 space-y-1">
        <div className="flex justify-between font-bold border-b border-black pb-0.5">
          <span>ITEM / QTY</span><span>TOTAL</span>
        </div>
        {sale.items.map((item, idx) => (
          <div key={idx}>
            <div className="font-bold">{idx + 1}. {item.productName}</div>
            <div className="flex justify-between">
              <span>{item.quantity} x {Math.round(item.unitPrice)}</span>
              <span>{formatCurrency(item.total)}</span>
            </div>
          </div>
        ))}
      </div>
      <div className="border-b border-double border-black pb-1.5 mb-1.5 space-y-0.5">
        <div className="flex justify-between"><span>Items:</span><span>{sale.items.length} ({totalQty} qty)</span></div>
        <div className="flex justify-between font-bold"><span>GRAND TOTAL:</span><span>{formatCurrency(sale.totalAmount)}</span></div>
        <div className="flex justify-between"><span>Paid:</span><span>{formatCurrency(sale.paidAmount)}</span></div>
        <div className="flex justify-between font-bold">
          <span>{isInstallment ? 'Financed Due:' : 'Due Balance:'}</span>
          <span>{remainingDue > 0 ? formatCurrency(remainingDue) : `${STORE_CONFIG.currencySymbol}0.00 (PAID)`}</span>
        </div>
      </div>
      {effectiveInst && (
        <div className="border-b border-dashed border-black pb-1.5 mb-1.5 space-y-0.5">
          <div className="font-bold">INSTALLMENT SCHEDULE:</div>
          <div className="flex justify-between"><span>Down Payment:</span><span>{formatCurrency(effectiveInst.downPayment)}</span></div>
          <div className="flex justify-between"><span>Financed:</span><span>{formatCurrency(effectiveInst.totalFinanced)}</span></div>
          <div className="flex justify-between"><span>Tenure:</span><span>{effectiveInst.durationMonths} Mos</span></div>
          <div className="flex justify-between font-bold"><span>Monthly EMI:</span><span>{formatCurrency(effectiveInst.monthlyAmount)}</span></div>
          {effectiveInst.nextDueDate && remainingDue > 0 && (
            <div className="flex justify-between"><span>Next Due:</span><span>{effectiveInst.nextDueDate}</span></div>
          )}
        </div>
      )}
      <div className="text-center mt-2">
        <div>Thank you for your purchase!</div>
        <div>{STORE_CONFIG.name}</div>
      </div>
    </div>
  );
};

const SalesHistory: React.FC = () => {
  const { allSales, handcashSales, installmentSales, updateSalePayment, recordInstallmentPayment } = useData();
  const { user } = useAuth();

  // Filters
  const [viewFilter, setViewFilter] = useState<ViewFilter>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [dateFilter, setDateFilter] = useState<DateRangeFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [expandedCards, setExpandedCards] = useState<Record<string, boolean>>({});

  // Modal Selection IDs (derive live from context so payments update immediately)
  const [activeHandcashId, setActiveHandcashId] = useState<string | null>(null);
  const [activeInstallmentId, setActiveInstallmentId] = useState<string | null>(null);

  // Handcash Due Payment Form
  const [duePayAmount, setDuePayAmount] = useState('');
  const [duePayDate, setDuePayDate] = useState('');
  const [duePayLoading, setDuePayLoading] = useState(false);
  const [duePayFeedback, setDuePayFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Installment EMI Payment Form
  const [emiPayAmount, setEmiPayAmount] = useState('');
  const [emiPayNote, setEmiPayNote] = useState('');
  const [emiPayLoading, setEmiPayLoading] = useState(false);
  const [emiPayFeedback, setEmiPayFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Bluetooth Print Feedback inside modals
  const [btPrinting, setBtPrinting] = useState(false);
  const [btFeedback, setBtFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const activeHandcashSale = useMemo(
    () => (activeHandcashId ? allSales.find((s) => s.id === activeHandcashId) || null : null),
    [activeHandcashId, allSales]
  );

  const activeInstallmentLedger = useMemo(() => {
    if (!activeInstallmentId) return null;
    return (
      installmentSales.find((s) => s.id === activeInstallmentId) ||
      allSales.find((s) => s.id === activeInstallmentId) ||
      null
    );
  }, [activeInstallmentId, installmentSales, allSales]);

  const effectiveInstallmentDetails = useMemo(
    () => (activeInstallmentLedger ? buildSafeInstallmentDetails(activeInstallmentLedger) : null),
    [activeInstallmentLedger]
  );

  const filteredSales = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    const today = getLocalToday();
    const sevenDaysAgo = getDateNDaysAgo(6);
    const thirtyDaysAgo = getDateNDaysAgo(29);

    return allSales
      .filter((sale) => {
        if (viewFilter === 'handcash' && sale.saleType === 'installment') return false;
        if (viewFilter === 'installment' && sale.saleType !== 'installment') return false;

        if (dateFilter === 'today' && sale.date !== today) return false;
        if (dateFilter === '7d' && (sale.date < sevenDaysAgo || sale.date > today)) return false;
        if (dateFilter === '30d' && (sale.date < thirtyDaysAgo || sale.date > today)) return false;

        const settled = isSaleSettled(sale);
        if (statusFilter === 'settled' && !settled) return false;
        if (statusFilter === 'due' && settled) return false;

        if (query) {
          const matchesCustomer = (sale.customerName || '').toLowerCase().includes(query);
          const matchesPhone = (sale.customerPhone || '').toLowerCase().includes(query);
          const matchesId = (sale.id || '').toLowerCase().includes(query) || formatReceiptNumber(sale).toLowerCase().includes(query);
          const matchesNid = (sale.installmentDetails?.customerNid || '').toLowerCase().includes(query);
          const matchesGuarantor = (sale.installmentDetails?.guarantorName || '').toLowerCase().includes(query);
          const matchesItems = (sale.items || []).some(
            (item) =>
              (item.productName || '').toLowerCase().includes(query) ||
              (item.brand || '').toLowerCase().includes(query) ||
              (item.category || '').toLowerCase().includes(query)
          );
          if (!matchesCustomer && !matchesPhone && !matchesId && !matchesNid && !matchesGuarantor && !matchesItems) {
            return false;
          }
        }

        return true;
      })
      .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
  }, [allSales, viewFilter, searchTerm, dateFilter, statusFilter]);

  const summary = useMemo(() => {
    return filteredSales.reduce(
      (acc, sale) => {
        acc.count += 1;
        acc.volume += Number(sale.totalAmount) || 0;
        acc.collected += Number(sale.paidAmount) || 0;
        acc.due += getRemainingDue(sale);
        return acc;
      },
      { count: 0, volume: 0, collected: 0, due: 0 }
    );
  }, [filteredSales]);

  const hasActiveFilters =
    viewFilter !== 'all' || searchTerm.trim() !== '' || dateFilter !== 'all' || statusFilter !== 'all';

  const resetFilters = () => {
    setViewFilter('all');
    setSearchTerm('');
    setDateFilter('all');
    setStatusFilter('all');
  };

  const countLabel =
    viewFilter === 'handcash'
      ? 'Cash Orders'
      : viewFilter === 'installment'
      ? 'Installment Accounts'
      : 'Transactions';

  const openHandcashModal = (sale: SaleRecord) => {
    setActiveInstallmentId(null);
    setActiveHandcashId(sale.id);
    setDuePayAmount('');
    setDuePayDate(sale.commitmentDate || '');
    setDuePayFeedback(null);
    setBtFeedback(null);
  };

  const openInstallmentModal = (sale: SaleRecord) => {
    setActiveHandcashId(null);
    setActiveInstallmentId(sale.id);
    setEmiPayAmount('');
    setEmiPayNote('');
    setEmiPayFeedback(null);
    setBtFeedback(null);
  };

  const closeModals = () => {
    setActiveHandcashId(null);
    setActiveInstallmentId(null);
    setDuePayFeedback(null);
    setEmiPayFeedback(null);
    setBtFeedback(null);
  };

  const handleHandcashDueSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeHandcashSale || duePayLoading) return;

    const currentDue = getRemainingDue(activeHandcashSale);
    const amount = Number(duePayAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setDuePayFeedback({ type: 'error', message: 'Enter a valid payment amount greater than 0.' });
      return;
    }
    if (amount > currentDue) {
      setDuePayFeedback({ type: 'error', message: `Payment cannot exceed due (${formatCurrency(currentDue)}).` });
      return;
    }

    setDuePayLoading(true);
    setDuePayFeedback(null);
    const ok = await updateSalePayment(
      activeHandcashSale.id,
      amount,
      currentDue - amount > 0 ? duePayDate || undefined : undefined
    );
    setDuePayLoading(false);

    if (ok) {
      setDuePayAmount('');
      setDuePayFeedback({
        type: 'success',
        message: `Payment of ${formatCurrency(amount)} recorded successfully!`,
      });
    } else {
      setDuePayFeedback({ type: 'error', message: 'Failed to record payment. Please try again.' });
    }
  };

  const handleInstallmentPaySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeInstallmentLedger || !effectiveInstallmentDetails || emiPayLoading) return;

    const remaining = effectiveInstallmentDetails.remainingBalance;
    const amount = Number(emiPayAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setEmiPayFeedback({ type: 'error', message: 'Enter a valid installment amount greater than 0.' });
      return;
    }
    if (amount > remaining) {
      setEmiPayFeedback({
        type: 'error',
        message: `Amount cannot exceed remaining balance (${formatCurrency(remaining)}).`,
      });
      return;
    }

    setEmiPayLoading(true);
    setEmiPayFeedback(null);
    const ok = await recordInstallmentPayment(activeInstallmentLedger.id, amount, emiPayNote);
    setEmiPayLoading(false);

    if (ok) {
      setEmiPayAmount('');
      setEmiPayNote('');
      setEmiPayFeedback({
        type: 'success',
        message: `EMI payment of ${formatCurrency(amount)} recorded and ledger updated!`,
      });
    } else {
      setEmiPayFeedback({ type: 'error', message: 'Failed to record EMI payment. Please try again.' });
    }
  };

  const handleBluetoothPrint = async (sale: SaleRecord) => {
    setBtPrinting(true);
    setBtFeedback(null);
    try {
      const res = await printViaBluetooth58mm(sale, user?.name);
      setBtFeedback({ type: 'success', message: `Printed via ${res.deviceName}.` });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Bluetooth print failed.';
      setBtFeedback({ type: 'error', message: msg });
    } finally {
      setBtPrinting(false);
    }
  };

  const activePrintSale = activeHandcashSale || activeInstallmentLedger;

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Header & View Switcher Pills */}
      <div className="no-print bg-white rounded-2xl border border-gray-200 shadow-xs p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-gray-900">Sales History &amp; Ledgers</h1>
          <p className="text-xs sm:text-sm text-gray-500 mt-0.5">
            Track handcash invoices, installment accounts, due collections, and thermal receipts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setViewFilter('all')}
            className={`min-h-[40px] px-3.5 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 border transition-all ${
              viewFilter === 'all'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
            }`}
          >
            <span>All</span>
            <span
              className={`px-1.5 py-0.5 rounded-md text-[11px] ${
                viewFilter === 'all' ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-600'
              }`}
            >
              {allSales.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setViewFilter('handcash')}
            className={`min-h-[40px] px-3.5 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 border transition-all ${
              viewFilter === 'handcash'
                ? 'bg-blue-600 text-white border-blue-600'
                : 'bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100'
            }`}
          >
            <span>Cash</span>
            <span
              className={`px-1.5 py-0.5 rounded-md text-[11px] ${
                viewFilter === 'handcash' ? 'bg-white/20 text-white' : 'bg-blue-100 text-blue-800'
              }`}
            >
              {handcashSales.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setViewFilter('installment')}
            className={`min-h-[40px] px-3.5 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 border transition-all ${
              viewFilter === 'installment'
                ? 'bg-purple-600 text-white border-purple-600'
                : 'bg-purple-50 text-purple-700 border-purple-200 hover:bg-purple-100'
            }`}
          >
            <span>EMI</span>
            <span
              className={`px-1.5 py-0.5 rounded-md text-[11px] ${
                viewFilter === 'installment' ? 'bg-white/20 text-white' : 'bg-purple-100 text-purple-800'
              }`}
            >
              {installmentSales.length}
            </span>
          </button>
        </div>
      </div>

      {/* Dynamic Metrics Summary Bar */}
      <div className="no-print grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        <StatCard
          title={countLabel}
          value={summary.count.toLocaleString()}
          icon={FileText}
          color={viewFilter === 'installment' ? 'purple' : 'blue'}
          subtitle="Filtered records"
        />
        <StatCard
          title="Sales Volume"
          value={formatCurrency(summary.volume)}
          icon={ShoppingBag}
          color="indigo"
          subtitle="Total invoiced"
        />
        <StatCard
          title="Cash Collected"
          value={formatCurrency(summary.collected)}
          icon={TrendingUp}
          color="emerald"
          subtitle="Total paid"
        />
        <StatCard
          title="Remaining Due"
          value={formatCurrency(summary.due)}
          icon={DollarSign}
          color={summary.due > 0 ? 'amber' : 'green'}
          subtitle={summary.due > 0 ? 'Outstanding balance' : 'All settled'}
        />
      </div>

      {/* Search & Filter Bar */}
      <div className="no-print bg-white rounded-2xl border border-gray-200 shadow-xs p-4 space-y-3">
        <div className="flex flex-col md:flex-row gap-3">
          {/* Search Input */}
          <div className="relative flex-1">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search customer, phone, invoice ID, NID, guarantor, or item..."
              className="w-full min-h-[42px] pl-10 pr-9 rounded-xl border border-gray-200 bg-gray-50 focus:bg-white text-sm text-gray-900 focus:outline-none focus:border-blue-500"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-gray-400 hover:text-gray-700 hover:bg-gray-200"
                title="Clear search"
              >
                <X size={14} />
              </button>
            )}
          </div>

          {/* Status Dropdown */}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
            className="min-h-[42px] px-3 rounded-xl border border-gray-200 bg-white text-sm font-medium text-gray-800 focus:outline-none focus:border-blue-500 md:w-52"
          >
            <option value="all">Status: All</option>
            <option value="settled">Status: Settled / Paid</option>
            <option value="due">Status: Active / Has Due</option>
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="min-h-[42px] px-4 rounded-xl border border-gray-200 bg-gray-50 hover:bg-gray-100 text-gray-700 text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 shrink-0"
            >
              <RotateCcw size={14} />
              <span>Reset</span>
            </button>
          )}
        </div>

        {/* Scrollable Date Filter Pills */}
        <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
          {(
            [
              { id: 'all', label: 'All Time' },
              { id: 'today', label: 'Today' },
              { id: '7d', label: '7 Days' },
              { id: '30d', label: '30 Days' },
            ] as { id: DateRangeFilter; label: string }[]
          ).map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setDateFilter(pill.id)}
              className={`min-h-[36px] px-3.5 rounded-full text-xs font-semibold whitespace-nowrap border transition-colors ${
                dateFilter === pill.id
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>
      </div>

      {/* Empty State */}
      {filteredSales.length === 0 ? (
        <div className="no-print bg-white rounded-2xl border border-dashed border-gray-300 p-12 text-center space-y-3">
          <Receipt size={38} className="mx-auto text-gray-300" />
          <p className="text-sm font-semibold text-gray-700">No sales records found</p>
          <p className="text-xs text-gray-500">Try adjusting your search or filter selections.</p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="mt-2 min-h-[40px] px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold"
            >
              Clear Filters
            </button>
          )}
        </div>
      ) : (
        <>
          {/* MOBILE CARD VIEW (md:hidden) */}
          <div className="no-print md:hidden space-y-3">
            {filteredSales.map((sale) => {
              const isInst = sale.saleType === 'installment';
              const remDue = getRemainingDue(sale);
              const settled = isSaleSettled(sale);
              const receiptNo = formatReceiptNumber(sale);
              const isExpanded = Boolean(expandedCards[sale.id]);
              const visibleItems = isExpanded ? sale.items : sale.items.slice(0, 2);
              const hiddenCount = sale.items.length - 2;
              const instDetails = isInst ? buildSafeInstallmentDetails(sale) : undefined;
              const pendingDate = isInst ? instDetails?.nextDueDate : sale.commitmentDate;

              return (
                <div
                  key={sale.id}
                  className="bg-white rounded-2xl border border-gray-200 shadow-xs p-4 space-y-3"
                >
                  {/* Top Row: Type badge + #id + Status pill */}
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border ${
                          isInst
                            ? 'bg-purple-50 text-purple-700 border-purple-200'
                            : 'bg-blue-50 text-blue-700 border-blue-200'
                        }`}
                      >
                        {isInst ? 'Installment' : 'Handcash'}
                      </span>
                      <span className="text-[11px] font-mono text-gray-500">#{receiptNo}</span>
                    </div>

                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                        settled
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-amber-50 text-amber-700 border-amber-200'
                      }`}
                    >
                      {settled ? 'Settled' : isInst ? 'Active EMI' : 'Has Due'}
                    </span>
                  </div>

                  {/* Customer Row */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-gray-900 truncate">{sale.customerName}</h3>
                      <div className="flex items-center gap-2 flex-wrap text-[11px] text-gray-500 mt-0.5">
                        <span className="inline-flex items-center gap-1">
                          <Calendar size={11} /> {sale.date}
                        </span>
                        {instDetails?.customerNid && (
                          <span className="font-mono bg-gray-100 text-gray-600 px-1.5 py-0.5 rounded">
                            NID: {instDetails.customerNid}
                          </span>
                        )}
                      </div>
                    </div>

                    {sale.customerPhone && (
                      <a
                        href={`tel:${sale.customerPhone}`}
                        className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-semibold"
                      >
                        <Phone size={12} />
                        <span>Call</span>
                      </a>
                    )}
                  </div>

                  {/* Items Box */}
                  <div className="bg-gray-50 border border-gray-100 rounded-xl p-2.5 space-y-1.5">
                    <div className="flex flex-wrap gap-1.5">
                      {visibleItems.map((item, idx) => (
                        <span
                          key={`${item.productId}-${idx}`}
                          className="text-[11px] font-medium bg-white border border-gray-200 text-gray-700 px-2 py-0.5 rounded-lg"
                        >
                          {item.productName} ({item.quantity}x)
                        </span>
                      ))}
                    </div>
                    {hiddenCount > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedCards((prev) => ({ ...prev, [sale.id]: !isExpanded }))
                        }
                        className="text-[11px] font-semibold text-blue-600 inline-flex items-center gap-0.5"
                      >
                        {isExpanded ? (
                          <>
                            <ChevronUp size={13} /> Show Less
                          </>
                        ) : (
                          <>
                            <ChevronDown size={13} /> +{hiddenCount} more items
                          </>
                        )}
                      </button>
                    )}
                    {isInst && instDetails && (
                      <p className="text-[11px] font-semibold text-purple-700 pt-1 border-t border-gray-200">
                        EMI Plan: {instDetails.durationMonths} Mos | {formatCurrency(instDetails.monthlyAmount)}/mo
                      </p>
                    )}
                  </div>

                  {/* 3-Box Financial Mini Grid */}
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="bg-gray-50 rounded-xl p-2 border border-gray-100">
                      <p className="text-[10px] uppercase font-semibold text-gray-500">Total</p>
                      <p className="text-xs font-bold text-gray-900 mt-0.5">{formatCurrency(sale.totalAmount)}</p>
                    </div>
                    <div className="bg-emerald-50/70 rounded-xl p-2 border border-emerald-100">
                      <p className="text-[10px] uppercase font-semibold text-emerald-700">Paid</p>
                      <p className="text-xs font-bold text-emerald-700 mt-0.5">{formatCurrency(sale.paidAmount)}</p>
                    </div>
                    <div
                      className={`rounded-xl p-2 border ${
                        remDue > 0
                          ? 'bg-amber-50/80 border-amber-200'
                          : 'bg-gray-50 border-gray-100'
                      }`}
                    >
                      <p className={`text-[10px] uppercase font-semibold ${remDue > 0 ? 'text-amber-700' : 'text-gray-500'}`}>
                        {isInst ? 'Balance' : 'Due'}
                      </p>
                      <p className={`text-xs font-bold mt-0.5 ${remDue > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>
                        {formatCurrency(remDue)}
                      </p>
                    </div>
                  </div>

                  {/* Pending Date Banner */}
                  {remDue > 0 && pendingDate && (
                    <div className="px-3 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold flex items-center justify-between">
                      <span>{isInst ? 'Next EMI Due:' : 'Promised Date:'}</span>
                      <span>{pendingDate}</span>
                    </div>
                  )}

                  {/* Full-width 44px CTA */}
                  <button
                    type="button"
                    onClick={() => (isInst ? openInstallmentModal(sale) : openHandcashModal(sale))}
                    className={`w-full min-h-[44px] rounded-xl text-white font-bold text-xs flex items-center justify-center gap-2 transition-colors ${
                      isInst
                        ? 'bg-purple-600 hover:bg-purple-700'
                        : 'bg-blue-600 hover:bg-blue-700'
                    }`}
                  >
                    {isInst ? <CalendarClock size={15} /> : <Banknote size={15} />}
                    <span>{isInst ? 'Ledger & Collect EMI' : 'View Invoice & Collect Due'}</span>
                  </button>
                </div>
              );
            })}
          </div>

          {/* DESKTOP TABLE VIEW (hidden md:block) */}
          <div className="no-print hidden md:block bg-white rounded-2xl border border-gray-200 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-gray-50 border-b border-gray-200 text-[11px] font-bold uppercase tracking-wider text-gray-500">
                  <tr>
                    <th className="px-4 py-3.5">Type &amp; Invoice</th>
                    <th className="px-4 py-3.5">Customer</th>
                    <th className="px-4 py-3.5">Particulars / Items</th>
                    <th className="px-4 py-3.5 text-right">Total (৳)</th>
                    <th className="px-4 py-3.5 text-right">Paid (৳)</th>
                    <th className="px-4 py-3.5 text-right">Remaining / Due</th>
                    <th className="px-4 py-3.5 text-center">Status</th>
                    <th className="px-4 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {filteredSales.map((sale) => {
                    const isInst = sale.saleType === 'installment';
                    const remDue = getRemainingDue(sale);
                    const settled = isSaleSettled(sale);
                    const receiptNo = formatReceiptNumber(sale);
                    const instDetails = isInst ? buildSafeInstallmentDetails(sale) : undefined;
                    const pendingDate = isInst ? instDetails?.nextDueDate : sale.commitmentDate;

                    return (
                      <tr key={sale.id} className="hover:bg-gray-50/70 transition-colors align-top">
                        <td className="px-4 py-3.5 whitespace-nowrap">
                          <span
                            className={`inline-block text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border ${
                              isInst
                                ? 'bg-purple-50 text-purple-700 border-purple-200'
                                : 'bg-blue-50 text-blue-700 border-blue-200'
                            }`}
                          >
                            {isInst ? 'Installment' : 'Handcash'}
                          </span>
                          <div className="text-[11px] font-mono text-gray-500 mt-1">#{receiptNo}</div>
                          <div className="text-[11px] text-gray-400">{sale.date}</div>
                        </td>

                        <td className="px-4 py-3.5">
                          <div className="font-semibold text-gray-900">{sale.customerName}</div>
                          {sale.customerPhone && (
                            <a
                              href={`tel:${sale.customerPhone}`}
                              className="text-xs text-emerald-700 hover:underline inline-flex items-center gap-1 mt-0.5"
                            >
                              <Phone size={11} /> {sale.customerPhone}
                            </a>
                          )}
                          {instDetails?.customerNid && (
                            <div className="text-[11px] font-mono text-gray-500 mt-0.5">
                              NID: {instDetails.customerNid}
                            </div>
                          )}
                        </td>

                        <td className="px-4 py-3.5 max-w-[260px]">
                          <div className="text-xs text-gray-800 space-y-0.5">
                            {sale.items.map((item, idx) => (
                              <div key={`${item.productId}-${idx}`} className="truncate">
                                <span className="font-medium">{item.productName}</span>{' '}
                                <span className="text-gray-400">({item.quantity}x)</span>
                              </div>
                            ))}
                          </div>
                          {isInst && instDetails && (
                            <div className="text-[11px] font-semibold text-purple-700 mt-1">
                              EMI: {instDetails.durationMonths} Mos • {formatCurrency(instDetails.monthlyAmount)}/mo
                            </div>
                          )}
                        </td>

                        <td className="px-4 py-3.5 text-right font-bold text-gray-900 whitespace-nowrap">
                          {formatCurrency(sale.totalAmount)}
                        </td>

                        <td className="px-4 py-3.5 text-right whitespace-nowrap">
                          <div className="font-bold text-emerald-700">{formatCurrency(sale.paidAmount)}</div>
                          {isInst && instDetails && (
                            <div className="text-[10px] text-gray-500">
                              (DP: {formatCurrency(instDetails.downPayment)})
                            </div>
                          )}
                        </td>

                        <td className="px-4 py-3.5 text-right whitespace-nowrap">
                          {settled ? (
                            <div className="text-xs font-semibold text-emerald-700">
                              {isInst ? 'Fully Paid' : '0 (Paid)'}
                            </div>
                          ) : (
                            <>
                              <div className="font-bold text-amber-700">{formatCurrency(remDue)}</div>
                              {pendingDate && (
                                <div className="text-[10px] text-gray-500 mt-0.5">
                                  Due: {pendingDate}
                                </div>
                              )}
                            </>
                          )}
                        </td>

                        <td className="px-4 py-3.5 text-center whitespace-nowrap">
                          <span
                            className={`inline-block text-[11px] font-bold px-2.5 py-1 rounded-full border ${
                              settled
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-amber-50 text-amber-700 border-amber-200'
                            }`}
                          >
                            {settled ? 'Settled' : isInst ? 'Active EMI' : 'Has Due'}
                          </span>
                        </td>

                        <td className="px-4 py-3.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => (isInst ? openInstallmentModal(sale) : openHandcashModal(sale))}
                            className={`min-h-[36px] px-3 rounded-xl text-xs font-bold border transition-colors ${
                              isInst
                                ? 'bg-purple-50 hover:bg-purple-100 text-purple-700 border-purple-200'
                                : 'bg-blue-50 hover:bg-blue-100 text-blue-700 border-blue-200'
                            }`}
                          >
                            {isInst ? 'Ledger & Pay' : 'Invoice / Pay'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* MODAL A: HANDCASH INVOICE & DUE COLLECTION */}
      {activeHandcashSale && (
        <div className="no-print fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-xl rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
            {/* Header */}
            <div className="bg-blue-600 text-white px-5 py-4 flex items-start justify-between gap-3">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider bg-white/20 px-2 py-0.5 rounded-full">
                  Handcash Invoice
                </span>
                <h3 className="text-lg font-bold mt-1">{activeHandcashSale.customerName}</h3>
                <p className="text-xs text-blue-100">
                  #{formatReceiptNumber(activeHandcashSale)} • Sale Date: {activeHandcashSale.date}
                </p>
              </div>
              <button
                type="button"
                onClick={closeModals}
                className="p-2 rounded-xl bg-white/15 hover:bg-white/25 transition-colors"
              >
                <X size={18} />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
              {/* Customer Info */}
              <div className="bg-gray-50 rounded-xl border border-gray-200 p-3.5 flex items-center justify-between gap-3">
                <div className="text-xs space-y-1">
                  <div className="flex items-center gap-1.5 text-gray-700 font-semibold">
                    <User size={14} className="text-gray-400" />
                    <span>{activeHandcashSale.customerName}</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-gray-500">
                    <Calendar size={14} className="text-gray-400" />
                    <span>Date of Sale: {activeHandcashSale.date}</span>
                  </div>
                </div>
                {activeHandcashSale.customerPhone && (
                  <a
                    href={`tel:${activeHandcashSale.customerPhone}`}
                    className="min-h-[40px] px-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold inline-flex items-center gap-1.5"
                  >
                    <Phone size={14} />
                    <span>{activeHandcashSale.customerPhone}</span>
                  </a>
                )}
              </div>

              {/* Items Purchased */}
              <div className="space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-gray-500">
                  Items Purchased
                </h4>
                {/* Mobile stacked */}
                <div className="sm:hidden space-y-2">
                  {activeHandcashSale.items.map((item, idx) => (
                    <div
                      key={`${item.productId}-${idx}`}
                      className="p-3 rounded-xl border border-gray-200 flex justify-between gap-2 text-xs"
                    >
                      <div>
                        <p className="font-bold text-gray-900">{item.productName}</p>
                        <p className="text-gray-500">
                          {item.brand} • {item.quantity} × {formatCurrency(item.unitPrice)}
                        </p>
                      </div>
                      <span className="font-bold text-gray-900">{formatCurrency(item.total)}</span>
                    </div>
                  ))}
                </div>
                {/* Desktop table */}
                <div className="hidden sm:block border border-gray-200 rounded-xl overflow-hidden">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-gray-50 text-gray-500 font-semibold">
                      <tr>
                        <th className="px-3 py-2">Product</th>
                        <th className="px-3 py-2 text-center">Qty</th>
                        <th className="px-3 py-2 text-right">Price</th>
                        <th className="px-3 py-2 text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {activeHandcashSale.items.map((item, idx) => (
                        <tr key={`${item.productId}-${idx}`}>
                          <td className="px-3 py-2">
                            <span className="font-semibold text-gray-900">{item.productName}</span>
                            <span className="text-gray-400 ml-1">({item.brand})</span>
                          </td>
                          <td className="px-3 py-2 text-center">{item.quantity}</td>
                          <td className="px-3 py-2 text-right">{formatCurrency(item.unitPrice)}</td>
                          <td className="px-3 py-2 text-right font-bold">{formatCurrency(item.total)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Financial Breakdown */}
              <div className="grid grid-cols-3 gap-2.5 text-center">
                <div className="bg-gray-50 border border-gray-200 rounded-xl p-3">
                  <p className="text-[10px] font-bold uppercase text-gray-500">Grand Total</p>
                  <p className="text-sm sm:text-base font-black text-gray-900 mt-0.5">
                    {formatCurrency(activeHandcashSale.totalAmount)}
                  </p>
                </div>
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3">
                  <p className="text-[10px] font-bold uppercase text-emerald-700">Amount Paid</p>
                  <p className="text-sm sm:text-base font-black text-emerald-700 mt-0.5">
                    {formatCurrency(activeHandcashSale.paidAmount)}
                  </p>
                </div>
                <div
                  className={`border rounded-xl p-3 ${
                    getRemainingDue(activeHandcashSale) > 0
                      ? 'bg-orange-50 border-orange-200'
                      : 'bg-gray-50 border-gray-200'
                  }`}
                >
                  <p className="text-[10px] font-bold uppercase text-orange-700">Due Balance</p>
                  <p className="text-sm sm:text-base font-black text-orange-700 mt-0.5">
                    {formatCurrency(getRemainingDue(activeHandcashSale))}
                  </p>
                </div>
              </div>

              {/* Settle Remaining Due Form */}
              {getRemainingDue(activeHandcashSale) > 0 ? (
                <form
                  onSubmit={handleHandcashDueSubmit}
                  className="bg-orange-50 border border-orange-200 rounded-xl p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <h4 className="text-xs font-bold uppercase text-orange-800">
                      Settle Remaining Due
                    </h4>
                    <button
                      type="button"
                      onClick={() =>
                        setDuePayAmount(String(getRemainingDue(activeHandcashSale)))
                      }
                      className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-white border border-orange-300 text-orange-700 hover:bg-orange-100"
                    >
                      Fill Full Due ({formatCurrency(getRemainingDue(activeHandcashSale))})
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-orange-900 mb-1">
                        Payment Amount (৳)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={getRemainingDue(activeHandcashSale)}
                        value={duePayAmount}
                        onChange={(e) => setDuePayAmount(e.target.value)}
                        placeholder="Enter amount"
                        className="w-full min-h-[42px] px-3 rounded-xl border border-orange-200 bg-white text-sm text-gray-900 focus:outline-none focus:border-orange-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-orange-900 mb-1">
                        Next Promised Date (if partial)
                      </label>
                      <input
                        type="date"
                        value={duePayDate}
                        onChange={(e) => setDuePayDate(e.target.value)}
                        className="w-full min-h-[42px] px-3 rounded-xl border border-orange-200 bg-white text-sm text-gray-900 focus:outline-none focus:border-orange-500"
                      />
                    </div>
                  </div>

                  {duePayFeedback && (
                    <div
                      className={`text-xs font-medium px-3 py-2 rounded-lg flex items-center gap-1.5 ${
                        duePayFeedback.type === 'success'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-red-100 text-red-700'
                      }`}
                    >
                      {duePayFeedback.type === 'success' ? (
                        <CheckCircle2 size={14} />
                      ) : (
                        <AlertCircle size={14} />
                      )}
                      <span>{duePayFeedback.message}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={duePayLoading}
                    className="w-full min-h-[44px] rounded-xl bg-orange-600 hover:bg-orange-700 disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2"
                  >
                    {duePayLoading ? (
                      <Loader2 size={16} className="animate-spin" />
                    ) : (
                      <CreditCard size={16} />
                    )}
                    <span>{duePayLoading ? 'Recording...' : 'Record Payment'}</span>
                  </button>
                </form>
              ) : (
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-emerald-800 text-xs font-bold flex items-center justify-center gap-2">
                  <CheckCircle2 size={16} />
                  <span>Invoice is fully settled.</span>
                </div>
              )}

              {btFeedback && (
                <div
                  className={`text-xs font-medium px-3 py-2 rounded-xl flex items-center gap-2 border ${
                    btFeedback.type === 'success'
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-red-50 text-red-700 border-red-200'
                  }`}
                >
                  {btFeedback.type === 'success' ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
                  <span>{btFeedback.message}</span>
                </div>
              )}
            </div>

            {/* Footer Actions */}
            <div className="border-t border-gray-200 bg-gray-50 px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleBluetoothPrint(activeHandcashSale)}
                  disabled={btPrinting}
                  className="min-h-[42px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1.5"
                >
                  {btPrinting ? <Loader2 size={14} className="animate-spin" /> : <Bluetooth size={14} />}
                  <span>Print (Bluetooth 58mm)</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="min-h-[42px] px-3.5 rounded-xl bg-white hover:bg-gray-100 border border-gray-300 text-gray-800 text-xs font-semibold flex items-center gap-1.5"
                >
                  <Printer size={14} />
                  <span>Print (USB)</span>
                </button>
              </div>
              <button
                type="button"
                onClick={closeModals}
                className="min-h-[42px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL B: INSTALLMENT LEDGER & EMI COLLECTION */}
      {activeInstallmentLedger && effectiveInstallmentDetails && (
        <div className="no-print fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-2xl rounded-t-3xl sm:rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[93vh]">
            {/* Purple Header */}
            <div className="bg-purple-600 text-white px-5 py-4 flex items-start justify-between gap-3">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider bg-white/20 px-2 py-0.5 rounded-full">
                  Agreement Ledger
                </span>
                <h3 className="text-lg font-bold mt-1">{activeInstallmentLedger.customerName}</h3>
                <p className="text-xs text-purple-100">
                  Account #{formatReceiptNumber(activeInstallmentLedger)} • Registered:{' '}
                  {activeInstallmentLedger.date}
                </p>
              </div>
              <button
                type="button"
                onClick={closeModals}
                className="p-2 rounded-xl bg-white/15 hover:bg-white/25 transition-colors"
              >
                <X size={18} />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
              {/* Customer & Guarantor Card */}
              <div className="bg-gray-50 rounded-xl border border-gray-200 p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="space-y-1">
                  <p className="text-[10px] font-bold uppercase text-gray-400">Customer Details</p>
                  <p className="font-bold text-gray-900">{activeInstallmentLedger.customerName}</p>
                  {activeInstallmentLedger.customerPhone && (
                    <a
                      href={`tel:${activeInstallmentLedger.customerPhone}`}
                      className="text-emerald-700 font-semibold inline-flex items-center gap-1 hover:underline"
                    >
                      <Phone size={12} /> {activeInstallmentLedger.customerPhone}
                    </a>
                  )}
                  {effectiveInstallmentDetails.customerNid && (
                    <p className="font-mono text-gray-600">
                      NID: {effectiveInstallmentDetails.customerNid}
                    </p>
                  )}
                  {effectiveInstallmentDetails.customerAddress && (
                    <p className="text-gray-600 flex items-start gap-1">
                      <MapPin size={12} className="shrink-0 mt-0.5 text-gray-400" />
                      <span>{effectiveInstallmentDetails.customerAddress}</span>
                    </p>
                  )}
                </div>
                <div className="space-y-1 sm:border-l sm:border-gray-200 sm:pl-3">
                  <p className="text-[10px] font-bold uppercase text-gray-400">Guarantor Details</p>
                  <p className="font-semibold text-gray-800">
                    {effectiveInstallmentDetails.guarantorName || 'Not provided'}
                  </p>
                  {effectiveInstallmentDetails.guarantorPhone && (
                    <a
                      href={`tel:${effectiveInstallmentDetails.guarantorPhone}`}
                      className="text-emerald-700 font-semibold inline-flex items-center gap-1 hover:underline"
                    >
                      <Phone size={12} /> {effectiveInstallmentDetails.guarantorPhone}
                    </a>
                  )}
                </div>
              </div>

              {/* 4-Box Plan Summary */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
                <div className="bg-gray-50 border border-gray-200 rounded-xl p-3">
                  <p className="text-[10px] font-bold uppercase text-gray-500">Total Cost</p>
                  <p className="text-sm font-black text-gray-900 mt-0.5">
                    {formatCurrency(activeInstallmentLedger.totalAmount)}
                  </p>
                </div>
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3">
                  <p className="text-[10px] font-bold uppercase text-emerald-700">Down Payment</p>
                  <p className="text-sm font-black text-emerald-700 mt-0.5">
                    {formatCurrency(effectiveInstallmentDetails.downPayment)}
                  </p>
                </div>
                <div className="bg-purple-50 border border-purple-200 rounded-xl p-3">
                  <p className="text-[10px] font-bold uppercase text-purple-700">Monthly EMI</p>
                  <p className="text-sm font-black text-purple-700 mt-0.5">
                    {formatCurrency(effectiveInstallmentDetails.monthlyAmount)}
                  </p>
                  <p className="text-[10px] text-purple-600">
                    {effectiveInstallmentDetails.durationMonths} Mos
                  </p>
                </div>
                <div
                  className={`border rounded-xl p-3 ${
                    effectiveInstallmentDetails.remainingBalance > 0
                      ? 'bg-amber-50 border-amber-200'
                      : 'bg-emerald-50 border-emerald-200'
                  }`}
                >
                  <p className="text-[10px] font-bold uppercase text-amber-800">Remaining Due</p>
                  <p className="text-sm font-black text-amber-800 mt-0.5">
                    {formatCurrency(effectiveInstallmentDetails.remainingBalance)}
                  </p>
                  {effectiveInstallmentDetails.nextDueDate &&
                    effectiveInstallmentDetails.remainingBalance > 0 && (
                      <p className="text-[10px] text-amber-700">
                        Due: {effectiveInstallmentDetails.nextDueDate}
                      </p>
                    )}
                </div>
              </div>

              {/* Collect Installment Payment Form OR Settled Banner */}
              {effectiveInstallmentDetails.remainingBalance > 0 ? (
                <form
                  onSubmit={handleInstallmentPaySubmit}
                  className="bg-purple-50 border border-purple-200 rounded-xl p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <h4 className="text-xs font-bold uppercase text-purple-900">
                      Collect Installment Payment
                    </h4>
                    <button
                      type="button"
                      onClick={() =>
                        setEmiPayAmount(
                          String(
                            Math.min(
                              effectiveInstallmentDetails.monthlyAmount || effectiveInstallmentDetails.remainingBalance,
                              effectiveInstallmentDetails.remainingBalance
                            )
                          )
                        )
                      }
                      className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-white border border-purple-300 text-purple-700 hover:bg-purple-100"
                    >
                      Fill 1 Month EMI (
                      {formatCurrency(
                        Math.min(
                          effectiveInstallmentDetails.monthlyAmount || effectiveInstallmentDetails.remainingBalance,
                          effectiveInstallmentDetails.remainingBalance
                        )
                      )}
                      )
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-purple-900 mb-1">
                        Amount (৳)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={effectiveInstallmentDetails.remainingBalance}
                        value={emiPayAmount}
                        onChange={(e) => setEmiPayAmount(e.target.value)}
                        placeholder="Enter EMI amount"
                        className="w-full min-h-[42px] px-3 rounded-xl border border-purple-200 bg-white text-sm text-gray-900 focus:outline-none focus:border-purple-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-purple-900 mb-1">
                        Note (optional)
                      </label>
                      <input
                        type="text"
                        value={emiPayNote}
                        onChange={(e) => setEmiPayNote(e.target.value)}
                        placeholder="e.g. Month 2 EMI, Bank"
                        className="w-full min-h-[42px] px-3 rounded-xl border border-purple-200 bg-white text-sm text-gray-900 focus:outline-none focus:border-purple-500"
                      />
                    </div>
                  </div>

                  {emiPayFeedback && (
                    <div
                      className={`text-xs font-medium px-3 py-2 rounded-lg flex items-center gap-1.5 ${
                        emiPayFeedback.type === 'success'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-red-100 text-red-700'
                      }`}
                    >
                      {emiPayFeedback.type === 'success' ? (
                        <CheckCircle2 size={14} />
                      ) : (
                        <AlertCircle size={14} />
                      )}
                      <span>{emiPayFeedback.message}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={emiPayLoading}
                    className="w-full min-h-[44px] rounded-xl bg-purple-600 hover:bg-purple-700 disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2"
                  >
                    {emiPayLoading ? (
                      <Loader2 size={16} className="animate-spin" />
                    ) : (
                      <ShieldCheck size={16} />
                    )}
                    <span>{emiPayLoading ? 'Saving Payment...' : 'Confirm Payment'}</span>
                  </button>
                </form>
              ) : (
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5 text-emerald-800 text-xs font-bold flex items-center justify-center gap-2">
                  <CheckCircle2 size={16} />
                  <span>All installments paid — Account Settled!</span>
                </div>
              )}

              {/* Installment Payment History */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-gray-500">
                    Installment Payment History
                  </h4>
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">
                    {effectiveInstallmentDetails.paymentHistory.length}
                  </span>
                </div>

                {effectiveInstallmentDetails.paymentHistory.length === 0 ? (
                  <p className="text-xs text-gray-400 italic py-3 text-center border border-dashed border-gray-200 rounded-xl">
                    No payments recorded yet.
                  </p>
                ) : (
                  <>
                    {/* Mobile Cards */}
                    <div className="sm:hidden space-y-2">
                      {effectiveInstallmentDetails.paymentHistory.map((pay) => (
                        <div
                          key={pay.id}
                          className="p-3 rounded-xl border border-gray-200 bg-white flex items-center justify-between gap-2 text-xs"
                        >
                          <div>
                            <p className="font-bold text-gray-900">{pay.date}</p>
                            <p className="text-[11px] font-mono text-gray-500">{pay.receiptNo || '-'}</p>
                            {pay.note && <p className="text-[11px] text-gray-600 mt-0.5">{pay.note}</p>}
                          </div>
                          <span className="font-black text-emerald-700 text-sm">
                            {formatCurrency(pay.amount)}
                          </span>
                        </div>
                      ))}
                    </div>

                    {/* Desktop Table */}
                    <div className="hidden sm:block border border-gray-200 rounded-xl overflow-hidden">
                      <table className="w-full text-xs text-left">
                        <thead className="bg-gray-50 text-gray-500 font-semibold">
                          <tr>
                            <th className="px-3 py-2">Date</th>
                            <th className="px-3 py-2">Receipt #</th>
                            <th className="px-3 py-2">Note</th>
                            <th className="px-3 py-2 text-right">Amount</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                          {effectiveInstallmentDetails.paymentHistory.map((pay) => (
                            <tr key={pay.id}>
                              <td className="px-3 py-2 text-gray-700 whitespace-nowrap">{pay.date}</td>
                              <td className="px-3 py-2 font-mono text-gray-500">{pay.receiptNo || '-'}</td>
                              <td className="px-3 py-2 text-gray-600">{pay.note || '-'}</td>
                              <td className="px-3 py-2 text-right font-bold text-emerald-700 whitespace-nowrap">
                                {formatCurrency(pay.amount)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </div>

              {btFeedback && (
                <div
                  className={`text-xs font-medium px-3 py-2 rounded-xl flex items-center gap-2 border ${
                    btFeedback.type === 'success'
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-red-50 text-red-700 border-red-200'
                  }`}
                >
                  {btFeedback.type === 'success' ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
                  <span>{btFeedback.message}</span>
                </div>
              )}
            </div>

            {/* Footer Actions */}
            <div className="border-t border-gray-200 bg-gray-50 px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleBluetoothPrint(activeInstallmentLedger)}
                  disabled={btPrinting}
                  className="min-h-[42px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1.5"
                >
                  {btPrinting ? <Loader2 size={14} className="animate-spin" /> : <Bluetooth size={14} />}
                  <span>Print (Bluetooth 58mm)</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="min-h-[42px] px-3.5 rounded-xl bg-white hover:bg-gray-100 border border-gray-300 text-gray-800 text-xs font-semibold flex items-center gap-1.5"
                >
                  <Printer size={14} />
                  <span>Print (USB)</span>
                </button>
              </div>
              <button
                type="button"
                onClick={closeModals}
                className="min-h-[42px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Hidden Print-Only 58mm Receipt for USB/System Print from History Modals */}
      {activePrintSale && <PrintOnlyReceipt sale={activePrintSale} cashierName={user?.name} />}
    </div>
  );
};

export default SalesHistory;
