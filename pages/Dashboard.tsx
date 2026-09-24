import React, { useState, useMemo } from 'react';
import { useData } from '../context/DataContext';
import StatCard from '../components/StatCard';
import { DollarSign, TrendingUp, CreditCard, Calendar, Package, ShoppingBag, BarChart3, List } from 'lucide-react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer
} from 'recharts';

const StockTooltip = ({ active, payload }: any) => {
  if (active && payload && payload.length) {
    const data = payload[0].payload;
    return (
      <div className="bg-white p-3.5 border border-gray-100 shadow-xl rounded-xl text-sm max-w-xs z-50">
        <div className="font-bold text-gray-900 border-b border-gray-100 pb-1.5 mb-2 flex items-center justify-between gap-2">
          <span>{data.name}</span>
          <span className="text-xs font-normal text-blue-600 bg-blue-50 px-2 py-0.5 rounded">
            {data.productCount} models
          </span>
        </div>
        <div className="space-y-1.5">
          <div className="flex justify-between items-center text-xs">
            <span className="text-gray-500">In Stock:</span>
            <span className="font-bold text-blue-600 text-sm">{data.totalUnits} units</span>
          </div>
          <div className="flex justify-between items-center text-xs">
            <span className="text-gray-500">Total Value:</span>
            <span className="font-semibold text-gray-800">৳{data.totalValue.toLocaleString()}</span>
          </div>
          {data.topBrands && data.topBrands.length > 0 && (
            <div className="pt-2 border-t border-gray-100">
              <span className="text-[11px] font-medium text-gray-400 block mb-1">Top Brands:</span>
              <div className="flex flex-wrap gap-1">
                {data.topBrands.map((b: any) => (
                  <span key={b.name} className="text-[10px] bg-gray-100 text-gray-700 px-1.5 py-0.5 rounded">
                    {b.name} ({b.qty})
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }
  return null;
};

// Helper to get local date string YYYY-MM-DD
const getTodayString = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const Dashboard = () => {
  const { allSales, products } = useData();
  
  // 1. Initialize with current date
  const [selectedDate, setSelectedDate] = useState(getTodayString);
  const [stockViewMode, setStockViewMode] = useState<'chart' | 'table'>('chart');

  // Filter Sales based on selection
  const dateSales = useMemo(() => {
    return allSales.filter(sale => sale.date === selectedDate);
  }, [allSales, selectedDate]);

  // Get Stats
  const currentStats = useMemo(() => {
      const stats = {
          totalSales: 0,
          totalProfit: 0,
          revenue: 0
      };
      
      dateSales.forEach(sale => {
          // Total Items Sold (Qty)
          const itemsQty = sale.items.reduce((acc, i) => acc + i.quantity, 0);
          stats.totalSales += itemsQty;
          
          // Revenue (Paid Amount for sales on this day)
          stats.revenue += (sale.paidAmount || 0);

          // Profit (Only for fully paid sales to keep it simple/safe)
          if (!sale.dueAmount || sale.dueAmount <= 0) {
               const cost = sale.items.reduce((acc, i) => acc + (i.buyingPrice * i.quantity), 0);
               const saleProfit = sale.totalAmount - cost;
               stats.totalProfit += saleProfit;
          }
      });
      return stats;
  }, [dateSales]);

  // 1. Generate Daily Sales Breakdown (List of sold items)
  const soldItemsBreakdown = useMemo(() => {
      const itemsMap: Record<string, { name: string, brand: string, category: string, qty: number }> = {};
      
      dateSales.forEach(sale => {
          sale.items.forEach(item => {
              // Create a unique key for grouping (Product Name + Brand)
              const key = `${item.productName}-${item.brand}`;
              if (!itemsMap[key]) {
                  itemsMap[key] = {
                      name: item.productName,
                      brand: item.brand,
                      category: item.category,
                      qty: 0
                  };
              }
              itemsMap[key].qty += item.quantity;
          });
      });

      // Sort by Quantity Descending
      return Object.values(itemsMap).sort((a, b) => b.qty - a.qty);
  }, [dateSales]);

  // 2. Generate Category Stock Data (Clean Aggregation per Category)
  const { categoryStockData, totalInventoryUnits, totalInventoryValue } = useMemo(() => {
    const map = new Map<string, {
      name: string;
      totalUnits: number;
      productCount: number;
      totalValue: number;
      brands: Record<string, number>;
    }>();

    let totalUnits = 0;
    let totalValue = 0;

    products.forEach(p => {
      const cat = (p.category || 'Uncategorized').trim() || 'Uncategorized';
      const brand = (p.brand || 'Unknown').trim() || 'Unknown';
      const qty = Number(p.quantity) || 0;
      const price = Number(p.price) || 0;

      totalUnits += qty;
      totalValue += (price * qty);

      const existing = map.get(cat) || {
        name: cat,
        totalUnits: 0,
        productCount: 0,
        totalValue: 0,
        brands: {}
      };

      existing.totalUnits += qty;
      existing.productCount += 1;
      existing.totalValue += (price * qty);
      existing.brands[brand] = (existing.brands[brand] || 0) + qty;
      map.set(cat, existing);
    });

    const data = Array.from(map.values())
      .map(c => {
        const sortedBrands = Object.entries(c.brands)
          .map(([b, q]) => ({ name: b, qty: q }))
          .sort((a, b) => b.qty - a.qty);
        return {
          name: c.name,
          totalUnits: c.totalUnits,
          productCount: c.productCount,
          totalValue: c.totalValue,
          topBrands: sortedBrands.slice(0, 4)
        };
      })
      .sort((a, b) => b.totalUnits - a.totalUnits);

    return { 
      categoryStockData: data,
      totalInventoryUnits: totalUnits,
      totalInventoryValue: totalValue
    };
  }, [products]);

  // Helper to safely format currency
  const formatCurrency = (val?: number) => val ? `৳${val.toLocaleString()}` : '৳0';

  // Format date for display safe (avoid timezone shifts)
  const dateDisplay = useMemo(() => {
    if (!selectedDate) return '';
    const [y, m, d] = selectedDate.split('-').map(Number);
    const dateObj = new Date(y, m - 1, d);
    return dateObj.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  }, [selectedDate]);

  return (
    <div className="space-y-6">
      {/* Header & Filter */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold text-gray-800">Dashboard Overview</h2>
          <p className="text-gray-500 text-sm">
             Performance metrics for {dateDisplay}
          </p>
        </div>
        
        {/* Date Filter */}
        <div className="relative">
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-gray-500">
               <Calendar size={16} />
            </div>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="appearance-none bg-white border border-gray-300 text-gray-700 py-2 pl-10 pr-4 rounded-lg leading-tight focus:outline-none focus:bg-white focus:border-blue-500 cursor-pointer shadow-sm font-medium"
            />
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* 1. Daily Revenue */}
        <StatCard 
          title="Daily Revenue" 
          value={formatCurrency(currentStats.revenue)} 
          icon={CreditCard} 
          color="orange" 
        />
        
        {/* 2. Total Profit */}
        <StatCard 
          title="Total Profit" 
          value={formatCurrency(currentStats.totalProfit)} 
          icon={TrendingUp} 
          color="green" 
        />
        
        {/* 3. Total Sales */}
        <StatCard 
          title="Total Sales" 
          value={currentStats.totalSales + ' units'} 
          icon={ShoppingBag} 
          color="blue" 
        />
      </div>

      {/* Charts Section */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        
        {/* Left: Daily Sales Breakdown (Items List) */}
        <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100 flex flex-col h-[440px] overflow-hidden">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-semibold text-gray-800 flex items-center gap-2">
              <DollarSign size={18} className="text-blue-600" />
              Daily Sales Breakdown
            </h3>
            <span className="text-xs font-medium text-gray-500 bg-gray-100 px-2.5 py-1 rounded-full">
              {soldItemsBreakdown.length} items sold
            </span>
          </div>
          
          <div className="flex-1 overflow-y-auto pr-1">
            {soldItemsBreakdown.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-gray-400">
                <ShoppingBag size={32} className="mb-2 opacity-50" />
                <p>No sales recorded for this date</p>
              </div>
            ) : (
              <table className="w-full text-left text-sm">
                  <thead className="bg-gray-50 text-gray-500 font-medium sticky top-0 z-10">
                      <tr>
                          <th className="px-3 py-2 bg-gray-50 rounded-tl-lg">Product</th>
                          <th className="px-3 py-2 bg-gray-50">Brand</th>
                          <th className="px-3 py-2 bg-gray-50">Category</th>
                          <th className="px-3 py-2 bg-gray-50 text-right rounded-tr-lg">Qty</th>
                      </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                      {soldItemsBreakdown.map((item, idx) => (
                          <tr key={idx} className="hover:bg-gray-50 transition-colors">
                              <td className="px-3 py-3 font-medium text-gray-800">{item.name}</td>
                              <td className="px-3 py-3 text-gray-600">{item.brand}</td>
                              <td className="px-3 py-3">
                                  <span className="bg-blue-50 text-blue-600 px-2 py-0.5 rounded text-xs font-medium">
                                      {item.category}
                                  </span>
                              </td>
                              <td className="px-3 py-3 text-right font-bold text-gray-900">{item.qty}</td>
                          </tr>
                      ))}
                  </tbody>
              </table>
            )}
          </div>
        </div>

        {/* Right: Category Stock Breakdown */}
        <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-100 h-[440px] flex flex-col overflow-hidden">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-lg font-semibold text-gray-800 flex items-center gap-2">
                <Package size={18} className="text-emerald-600" />
                Current Stock Level (Category)
              </h3>
              <p className="text-xs text-gray-500 mt-0.5">
                {categoryStockData.length} categories • {totalInventoryUnits.toLocaleString()} total units in stock
              </p>
            </div>
            
            {/* View Mode Toggle */}
            <div className="flex items-center bg-gray-100 p-1 rounded-lg border border-gray-200">
              <button
                type="button"
                onClick={() => setStockViewMode('chart')}
                className={`p-1.5 rounded-md transition-all ${
                  stockViewMode === 'chart'
                    ? 'bg-white text-blue-600 shadow-sm'
                    : 'text-gray-500 hover:text-gray-700'
                }`}
                title="Bar Chart View"
              >
                <BarChart3 size={16} />
              </button>
              <button
                type="button"
                onClick={() => setStockViewMode('table')}
                className={`p-1.5 rounded-md transition-all ${
                  stockViewMode === 'table'
                    ? 'bg-white text-blue-600 shadow-sm'
                    : 'text-gray-500 hover:text-gray-700'
                }`}
                title="Table View"
              >
                <List size={16} />
              </button>
            </div>
          </div>

          <div className="flex-1 w-full min-h-0 relative">
            {categoryStockData.length === 0 ? (
               <div className="h-full flex items-center justify-center text-gray-400">
                 No inventory data available
               </div>
            ) : stockViewMode === 'chart' ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart 
                  data={categoryStockData} 
                  margin={{ top: 15, right: 10, left: -20, bottom: 50 }}
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f0f0f0" />
                  <XAxis 
                    dataKey="name" 
                    axisLine={false} 
                    tickLine={false} 
                    tick={{ fill: '#64748B', fontSize: 11 }}
                    interval={0}
                    angle={-32}
                    textAnchor="end"
                    dy={5}
                  />
                  <YAxis 
                    axisLine={false} 
                    tickLine={false} 
                    tick={{ fill: '#94A3B8', fontSize: 11 }} 
                  />
                  <Tooltip content={<StockTooltip />} cursor={{ fill: 'rgba(59, 130, 246, 0.05)' }} />
                  <Bar 
                    dataKey="totalUnits" 
                    fill="#3B82F6" 
                    radius={[6, 6, 0, 0]}
                    name="In Stock Units"
                  />
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full overflow-y-auto pr-1">
                <table className="w-full text-left text-sm">
                  <thead className="bg-gray-50 text-gray-500 font-medium sticky top-0 z-10">
                    <tr>
                      <th className="px-3 py-2 bg-gray-50 rounded-tl-lg">Category</th>
                      <th className="px-3 py-2 bg-gray-50 text-center">Models</th>
                      <th className="px-3 py-2 bg-gray-50 text-right">In Stock Units</th>
                      <th className="px-3 py-2 bg-gray-50 text-right rounded-tr-lg">Total Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {categoryStockData.map((cat, idx) => (
                      <tr key={idx} className="hover:bg-gray-50 transition-colors">
                        <td className="px-3 py-2.5 font-medium text-gray-800">
                          {cat.name}
                        </td>
                        <td className="px-3 py-2.5 text-center text-gray-600">
                          <span className="bg-gray-100 text-gray-700 px-2 py-0.5 rounded text-xs">
                            {cat.productCount}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-right font-bold text-blue-600">
                          {cat.totalUnits.toLocaleString()}
                        </td>
                        <td className="px-3 py-2.5 text-right font-medium text-gray-800">
                          ৳{cat.totalValue.toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

      </div>
    </div>
  );
};

export default Dashboard;
