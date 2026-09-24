import React, { createContext, useState, useContext, useEffect } from 'react';
import { supabase } from '../lib/supabaseClient';
import { Product, SalesMetric, SaleRecord, MONTHS, SaleItem } from '../types';

interface DataContextType {
  products: Product[];
  addProduct: (product: Product) => Promise<void>;
  updateProduct: (product: Product) => Promise<void>;
  deleteProduct: (id: string) => Promise<void>;
  
  salesData: SalesMetric[];
  getFilteredSalesData: (month: string) => SalesMetric | undefined;
  
  recordSale: (transaction: { 
    customerName: string, 
    customerPhone?: string, 
    date: string, 
    items: Omit<SaleItem, 'buyingPrice' | 'productName' | 'category' | 'brand' | 'total'>[],
    paidAmount?: number,
    dueAmount?: number,
    commitmentDate?: string
  }) => Promise<boolean>;
  
  updateSalePayment: (saleId: string, paymentAmount: number, newCommitmentDate?: string) => Promise<void>;

  recentSales: SaleRecord[];
  allSales: SaleRecord[];

  categories: string[];
  brands: string[];
  models: string[];
  
  removeCategory: (category: string) => void;
  removeBrand: (brand: string) => void;
  removeModel: (model: string) => void;
  
  refreshData: () => void;
  isLoading: boolean;
}

const DataContext = createContext<DataContextType | undefined>(undefined);

export const DataProvider = ({ children }: { children?: React.ReactNode }) => {
  const [products, setProducts] = useState<Product[]>([]);
  const [salesData, setSalesData] = useState<SalesMetric[]>([]);
  const [recentSales, setRecentSales] = useState<SaleRecord[]>([]);
  const [allSales, setAllSales] = useState<SaleRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Dynamic Lists State
  const [categories, setCategories] = useState<string[]>([]);
  const [brands, setBrands] = useState<string[]>([]);
  const [models, setModels] = useState<string[]>([]);

  const fetchData = async () => {
    setIsLoading(true);
    
    try {
      // 1. Fetch Products in chunks of 1000 to overcome PostgREST default limit
      let allProdData: any[] = [];
      let prodFrom = 0;
      const batchSize = 1000;
      let hasMoreProds = true;

      while (hasMoreProds) {
        const { data, error } = await supabase
          .from('products')
          .select('*')
          .order('category', { ascending: true })
          .range(prodFrom, prodFrom + batchSize - 1);

        if (error || !data || data.length === 0) {
          break;
        }
        allProdData = allProdData.concat(data);
        if (data.length < batchSize) {
          hasMoreProds = false;
        } else {
          prodFrom += batchSize;
        }
      }
      
      if (allProdData.length > 0) {
          // Map snake_case to camelCase and trim strings for consistency
          const mappedProducts: Product[] = allProdData.map((p: any) => ({
              id: p.id,
              category: (p.category || '').trim(),
              brand: (p.brand || '').trim(),
              modelName: (p.model_name || '').trim(),
              price: Number(p.price) || 0,
              quantity: Number(p.quantity) || 0,
              description: p.description || ''
          }));
          setProducts(mappedProducts);

          // Extract Lists
          const cats = new Set<string>();
          const brs = new Set<string>();
          const mods = new Set<string>();
          mappedProducts.forEach(p => {
              if (p.category) cats.add(p.category);
              if (p.brand) brs.add(p.brand);
              if (p.modelName) mods.add(p.modelName);
          });
          setCategories(Array.from(cats).sort((a, b) => a.localeCompare(b)));
          setBrands(Array.from(brs).sort((a, b) => a.localeCompare(b)));
          setModels(Array.from(mods).sort((a, b) => a.localeCompare(b)));
      }

      // 2. Fetch Sales History with batching
      let allSaleData: any[] = [];
      let saleFrom = 0;
      let hasMoreSales = true;

      while (hasMoreSales) {
        const { data, error } = await supabase
          .from('sales')
          .select(`
              *,
              sale_items (*)
          `)
          .order('timestamp', { ascending: false })
          .range(saleFrom, saleFrom + batchSize - 1);

        if (error || !data || data.length === 0) {
          break;
        }
        allSaleData = allSaleData.concat(data);
        if (data.length < batchSize) {
          hasMoreSales = false;
        } else {
          saleFrom += batchSize;
        }
      }

      if (allSaleData.length > 0) {
          const mappedSales: SaleRecord[] = allSaleData.map((s: any) => ({
              id: s.id,
              customerName: s.customer_name,
              customerPhone: s.customer_phone,
              date: s.date,
              totalAmount: s.total_amount,
              paidAmount: s.paid_amount,
              dueAmount: s.due_amount,
              commitmentDate: s.commitment_date,
              timestamp: s.timestamp,
              items: (s.sale_items || []).map((i: any) => ({
                  productId: i.product_id,
                  productName: i.product_name,
                  category: (i.category || '').trim(),
                  brand: (i.brand || '').trim(),
                  quantity: i.quantity,
                  unitPrice: i.unit_price,
                  buyingPrice: i.buying_price,
                  total: i.total
              }))
          }));

          setAllSales(mappedSales);
          
          // Filter for Recent (Current Month)
          const now = new Date();
          const currentMonthSales = mappedSales.filter(sale => {
              const saleDate = new Date(sale.date);
              return saleDate.getMonth() === now.getMonth() && saleDate.getFullYear() === now.getFullYear();
          });
          setRecentSales(currentMonthSales);

          // Process Dashboard Stats
          processDashboardStats(mappedSales);
      }
    } catch (err) {
      console.error('Error fetching data from Supabase:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const processDashboardStats = (sales: SaleRecord[]) => {
      const metrics: Record<string, SalesMetric> = {};
      
      MONTHS.forEach(m => {
          metrics[m] = { month: m, totalSales: 0, totalProfit: 0, totalOrders: 0, revenue: 0 };
      });

      sales.forEach(sale => {
          const d = new Date(sale.date);
          const monthName = MONTHS[d.getMonth()];
          
          if (metrics[monthName]) {
              const itemsQty = sale.items.reduce((acc, i) => acc + i.quantity, 0);
              metrics[monthName].totalSales += itemsQty;
              metrics[monthName].totalOrders += 1;
              metrics[monthName].revenue += (sale.paidAmount || 0);

              // Profit Calculation: Only if fully paid or calculate partial profit?
              // Simple logic: Profit = (Unit Price - Buying Price) * Qty
              // Recognized Profit logic: If due > 0, maybe don't count profit yet? 
              // Let's stick to: Count profit if sale is fully paid.
              if (!sale.dueAmount || sale.dueAmount <= 0) {
                  const cost = sale.items.reduce((acc, i) => acc + (i.buyingPrice * i.quantity), 0);
                  const saleProfit = sale.totalAmount - cost;
                  metrics[monthName].totalProfit += saleProfit;
              }
          }
      });
      
      setSalesData(Object.values(metrics));
  };

  const addProduct = async (product: Product) => {
    const cleanCategory = (product.category || '').trim();
    const cleanBrand = (product.brand || '').trim();
    const cleanModelName = (product.modelName || '').trim();

    // Optimistically update lists so new options show up immediately
    if (cleanCategory) {
      setCategories(prev => prev.includes(cleanCategory) ? prev : [...prev, cleanCategory].sort((a, b) => a.localeCompare(b)));
    }
    if (cleanBrand) {
      setBrands(prev => prev.includes(cleanBrand) ? prev : [...prev, cleanBrand].sort((a, b) => a.localeCompare(b)));
    }
    if (cleanModelName) {
      setModels(prev => prev.includes(cleanModelName) ? prev : [...prev, cleanModelName].sort((a, b) => a.localeCompare(b)));
    }

    await supabase.from('products').insert([{
        category: cleanCategory,
        brand: cleanBrand,
        model_name: cleanModelName,
        price: Number(product.price) || 0,
        quantity: Number(product.quantity) || 0,
        description: product.description || ''
    }]);
    await fetchData(); // Refresh to get ID and ensure sync
  };

  const updateProduct = async (product: Product) => {
    const cleanCategory = (product.category || '').trim();
    const cleanBrand = (product.brand || '').trim();
    const cleanModelName = (product.modelName || '').trim();

    if (cleanCategory) {
      setCategories(prev => prev.includes(cleanCategory) ? prev : [...prev, cleanCategory].sort((a, b) => a.localeCompare(b)));
    }
    if (cleanBrand) {
      setBrands(prev => prev.includes(cleanBrand) ? prev : [...prev, cleanBrand].sort((a, b) => a.localeCompare(b)));
    }
    if (cleanModelName) {
      setModels(prev => prev.includes(cleanModelName) ? prev : [...prev, cleanModelName].sort((a, b) => a.localeCompare(b)));
    }

    await supabase.from('products').update({
        category: cleanCategory,
        brand: cleanBrand,
        model_name: cleanModelName,
        price: Number(product.price) || 0,
        quantity: Number(product.quantity) || 0,
        description: product.description || ''
    }).eq('id', product.id);
    await fetchData();
  };

  const deleteProduct = async (id: string) => {
    await supabase.from('products').delete().eq('id', id);
    fetchData();
  };

  const getFilteredSalesData = (month: string) => {
    return salesData.find(d => d.month === month);
  };

  const recordSale = async (transaction: { 
    customerName: string, 
    customerPhone?: string, 
    date: string, 
    items: Omit<SaleItem, 'buyingPrice' | 'productName' | 'category' | 'brand' | 'total'>[],
    paidAmount?: number,
    dueAmount?: number,
    commitmentDate?: string
  }) => {
    
    // 1. Prepare items with full details for JSONB
    const fullItems = transaction.items.map(item => {
        const product = products.find(p => p.id === item.productId);
        if (!product) throw new Error("Product not found");
        return {
            productId: item.productId,
            productName: product.modelName,
            category: product.category,
            brand: product.brand,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            buyingPrice: product.price // Current buying cost
        };
    });

    // 2. Call RPC
    const { error } = await supabase.rpc('record_sale_transaction', {
        p_customer_name: transaction.customerName,
        p_customer_phone: transaction.customerPhone || '',
        p_date: transaction.date,
        p_paid_amount: transaction.paidAmount || 0,
        p_due_amount: transaction.dueAmount || 0,
        p_commitment_date: transaction.commitmentDate || null,
        p_timestamp: Date.now(),
        p_items: fullItems
    });

    if (error) {
        console.error("Sale Error:", error);
        return false;
    }

    fetchData(); // Refresh Inventory and Sales History
    return true;
  };

  const updateSalePayment = async (saleId: string, paymentAmount: number, newCommitmentDate?: string) => {
      // Logic: Get current sale -> calculate new due -> update
      const sale = allSales.find(s => s.id === saleId);
      if (!sale) return;

      const newPaid = (sale.paidAmount || 0) + paymentAmount;
      const newDue = Math.max(0, sale.totalAmount - newPaid);

      await supabase.from('sales').update({
          paid_amount: newPaid,
          due_amount: newDue,
          commitment_date: newDue > 0 ? newCommitmentDate : null
      }).eq('id', saleId);

      fetchData();
  };

  const removeCategory = (cat: string) => setCategories(prev => prev.filter(c => c !== cat));
  const removeBrand = (brand: string) => setBrands(prev => prev.filter(b => b !== brand));
  const removeModel = (model: string) => setModels(prev => prev.filter(m => m !== model));

  return (
    <DataContext.Provider value={{ 
      products, 
      addProduct, 
      updateProduct,
      deleteProduct, 
      salesData, 
      getFilteredSalesData, 
      recordSale,
      updateSalePayment,
      recentSales, 
      allSales,          
      categories,
      brands,
      models,
      removeCategory,
      removeBrand,
      removeModel,
      refreshData: fetchData,
      isLoading
    }}>
      {children}
    </DataContext.Provider>
  );
};

export const useData = () => {
  const context = useContext(DataContext);
  if (!context) {
    throw new Error('useData must be used within a DataProvider');
  }
  return context;
};