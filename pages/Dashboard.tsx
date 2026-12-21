import React, { useState, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Sparkles,
  Plus,
  AlertCircle,
  Store,
  ArrowRight,
  CreditCard,
  ShoppingBag,
  TrendingUp,
  DollarSign,
  Calendar,
} from 'lucide-react';
import { useData } from '../context/DataContext';
import StatCard from '../components/StatCard';
import { getRemainingDue } from '../types';
import { formatCurrency, getLocalToday } from '../lib/storeConfig';

type DatePreset = 'today' | 'all' | 'custom';

const Dashboard: React.FC = () => {
  const { allSales } = useData();
  const navigate = useNavigate();

  const today = getLocalToday();
  const [preset, setPreset] = useState<DatePreset>('today');
  const [customDate, setCustomDate] = useState<string>(today);

  const periodLabel = useMemo(() => {
    if (preset === 'today') return 'Today';
    if (preset === 'all') return 'All Time';
    return customDate || today;
  }, [preset, customDate, today]);

  const filteredSales = useMemo(() => {
    if (preset === 'all') return allSales;
    const startDate = preset === 'today' ? today : customDate || today;
    const endDate = startDate;
    return allSales.filter((sale) => sale.date >= startDate && sale.date <= endDate);
  }, [allSales, preset, customDate, today]);

  const metrics = useMemo(() => {
    let totalUnits = 0;
    let revenue = 0;
    let totalDue = 0;
    let dueCount = 0;
    let costOfGoods = 0;
    let totalProfit = 0;

    filteredSales.forEach((sale) => {
      const items = Array.isArray(sale.items) ? sale.items : [];
      const units =
        items.length > 0
          ? items.reduce((acc, item) => acc + (Number(item.quantity) || 0), 0)
          : 1;
      totalUnits += units;

      const paid = Number(sale.paidAmount) || 0;
      revenue += paid;

      const due = getRemainingDue(sale);
      if (due > 0) {
        totalDue += due;
        dueCount += 1;
      }

      const cost = items.reduce(
        (acc, item) => acc + (Number(item.buyingPrice) || 0) * (Number(item.quantity) || 0),
        0
      );
      costOfGoods += cost;

      if (due <= 0) {
        totalProfit += sale.totalAmount - cost;
      } else {
        const marginRate =
          sale.totalAmount > 0 ? (sale.totalAmount - cost) / sale.totalAmount : 0;
        totalProfit += paid * marginRate;
      }
    });

    return {
      orderCount: filteredSales.length,
      totalUnits,
      revenue,
      totalDue,
      dueCount,
      costOfGoods,
      netProfit: Math.round(totalProfit),
    };
  }, [filteredSales]);

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Header & Date Filter Bar */}
      <div className="bg-white rounded-2xl border border-gray-200 shadow-xs p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3.5">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-gray-900">Dashboard</h1>
          <p className="text-xs sm:text-sm text-gray-500 mt-0.5">
            Period: <span className="font-semibold text-gray-700">{periodLabel}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setPreset('today')}
            className={`min-h-[40px] sm:min-h-[38px] px-3.5 rounded-xl text-xs sm:text-sm font-semibold border transition-all ${
              preset === 'today'
                ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
            }`}
          >
            Today
          </button>

          <button
            type="button"
            onClick={() => setPreset('all')}
            className={`min-h-[40px] sm:min-h-[38px] px-3.5 rounded-xl text-xs sm:text-sm font-semibold border transition-all ${
              preset === 'all'
                ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
            }`}
          >
            All Time
          </button>

          <div className="relative">
            <Calendar
              size={15}
              className={`absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none ${
                preset === 'custom' ? 'text-blue-600' : 'text-gray-400'
              }`}
            />
            <input
              type="date"
              value={customDate}
              onChange={(e) => {
                setCustomDate(e.target.value);
                setPreset('custom');
              }}
              aria-label="Filter by custom date"
              className={`min-h-[40px] sm:min-h-[38px] pl-9 pr-3 rounded-xl text-xs sm:text-sm font-medium border transition-all focus:outline-none cursor-pointer ${
                preset === 'custom'
                  ? 'border-blue-500 bg-blue-50 text-blue-800 ring-2 ring-blue-500/15'
                  : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300'
              }`}
            />
          </div>
        </div>
      </div>

      {/* Net Shop Profit Hero Banner */}
      <div className="bg-gradient-to-br from-slate-900 via-blue-950 to-indigo-950 rounded-2xl p-5 sm:p-7 text-white shadow-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-400">
            <Sparkles size={14} />
            <span>Total Net Shop Profit</span>
          </div>
          <div className="text-2xl sm:text-3xl font-black tracking-tight">
            {formatCurrency(metrics.netProfit)}
          </div>
          <p className="text-xs sm:text-sm text-blue-100/80">
            Cash Collected: <span className="font-semibold text-white">{formatCurrency(metrics.revenue)}</span>
          </p>
        </div>

        <Link
          to="/sales?type=handcash"
          className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-sm transition-all shadow-sm active:scale-[0.99] shrink-0"
        >
          <Plus size={18} />
          <span>New Sale</span>
        </Link>
      </div>

      {/* Conditional Outstanding Dues Alert */}
      {metrics.totalDue > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-amber-800">
            <AlertCircle size={20} className="text-amber-600 shrink-0" />
            <p className="text-xs sm:text-sm font-medium">
              <span className="font-bold">Outstanding Dues:</span>{' '}
              {formatCurrency(metrics.totalDue)} ({metrics.dueCount}{' '}
              {metrics.dueCount === 1 ? 'invoice' : 'invoices'})
            </p>
          </div>

          <button
            type="button"
            onClick={() => navigate('/sales-history')}
            className="min-h-[40px] sm:min-h-[36px] px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs sm:text-sm font-bold transition-colors shrink-0"
          >
            View Dues
          </button>
        </div>
      )}

      {/* Shop Sales KPI Section */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-blue-50 text-blue-600 border border-blue-100">
              <Store size={18} />
            </div>
            <h2 className="text-base sm:text-lg font-bold text-gray-900">Shop Sales</h2>
          </div>

          <Link
            to="/sales-history"
            className="inline-flex items-center gap-1 text-xs sm:text-sm font-semibold text-blue-600 hover:text-blue-700"
          >
            <span>History</span>
            <ArrowRight size={15} />
          </Link>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
          <StatCard
            title="Total Revenue"
            value={formatCurrency(metrics.revenue)}
            icon={CreditCard}
            color="blue"
            subtitle={`${metrics.orderCount} ${metrics.orderCount === 1 ? 'order' : 'orders'}`}
          />

          <StatCard
            title="Cost of Goods"
            value={formatCurrency(metrics.costOfGoods)}
            icon={ShoppingBag}
            color="orange"
            subtitle="Wholesale cost"
          />

          <StatCard
            title="Shop Sales Profit"
            value={formatCurrency(metrics.netProfit)}
            icon={TrendingUp}
            color="green"
            subtitle="Net sales profit"
          />

          <StatCard
            title="Units Sold / Due"
            value={`${metrics.totalUnits} Units`}
            icon={DollarSign}
            color={metrics.totalDue > 0 ? 'red' : 'purple'}
            subtitle={metrics.totalDue > 0 ? `Due: ${formatCurrency(metrics.totalDue)}` : 'All settled'}
            onClick={() => navigate('/sales-history')}
          />
        </div>
      </section>
    </div>
  );
};

export default Dashboard;
