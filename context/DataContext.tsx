import React, { createContext, useState, useContext, useEffect } from 'react';
import { supabase } from '../lib/supabaseClient';
import { Product, SalesMetric, SaleRecord, MONTHS, SaleItem } from '../types';

export interface MutationResult {
  success: boolean;
  error?: string;
  existingProduct?: Product;
}

const normalizeText = (value?: string) => (value || '').trim().replace(/\s+/g, ' ');

export const getProductKey = (category?: string, brand?: string, modelName?: string) =>
  `${normalizeText(category).toLowerCase()}||${normalizeText(brand).toLowerCase()}||${normalizeText(modelName).toLowerCase()}`;

interface DataContextType {
  products: Product[];
  addProduct: (product: Product) => Promise<MutationResult>;
  updateProduct: (product: Product) => Promise<MutationResult>;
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
      // 1. Fetch Products in chunks of 1000 with deterministic ordering (category + id)
      let allProdData: any[] = [];
      let prodFrom = 0;
      const batchSize = 1000;
      let hasMoreProds = true;
      let prodFetchError = false;

      while (hasMoreProds) {
        const { data, error } = await supabase
          .from('products')
          .select('*')
          .order('category', { ascending: true })
          .order('id', { ascending: true })
          .range(prodFrom, prodFrom + batchSize - 1);

        if (error) {
          prodFetchError = true;
          break;
        }
        if (!data || data.length === 0) {
          break;
        }
        allProdData = allProdData.concat(data);
        if (data.length < batchSize) {
          hasMoreProds = false;
        } else {
          prodFrom += batchSize;
        }
      }
      
      if (!prodFetchError) {
          // Deduplicate by id in case of concurrent writes during batching
          const uniqueProdMap = new Map<string, any>();
          allProdData.forEach((p: any) => {
            if (p && p.id && !uniqueProdMap.has(p.id)) {
              uniqueProdMap.set(p.id, p);
            }
          });

          const mappedProducts: Product[] = Array.from(uniqueProdMap.values()).map((p: any) => ({
              id: p.id,
              category: normalizeText(p.category),
              brand: normalizeText(p.brand),
              modelName: normalizeText(p.model_name),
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

      // 2. Fetch Sales History with batching and deterministic ordering
      let allSaleData: any[] = [];
      let saleFrom = 0;
      let hasMoreSales = true;
      let saleFetchError = false;

      while (hasMoreSales) {
        const { data, error } = await supabase
          .from('sales')
          .select(`
              *,
              sale_items (*)
          `)
          .order('timestamp', { ascending: false })
          .order('id', { ascending: true })
          .range(saleFrom, saleFrom + batchSize - 1);

        if (error) {
          saleFetchError = true;
          break;
        }
        if (!data || data.length === 0) {
          break;
        }
        allSaleData = allSaleData.concat(data);
        if (data.length < batchSize) {
          hasMoreSales = false;
        } else {
          saleFrom += batchSize;
        }
      }

      if (!saleFetchError) {
          const uniqueSaleMap = new Map<string, any>();
          allSaleData.forEach((s: any) => {
            if (s && s.id && !uniqueSaleMap.has(s.id)) {
              uniqueSaleMap.set(s.id, s);
            }
          });

          const mappedSales: SaleRecord[] = Array.from(uniqueSaleMap.values()).map((s: any) => ({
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
                  category: normalizeText(i.category),
                  brand: normalizeText(i.brand),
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

  const findExistingProduct = (category: string, brand: string, modelName: string, excludeId?: string): Product | undefined => {
    const targetKey = getProductKey(category, brand, modelName);
    const matches = products.filter(
      p => p.id !== excludeId && getProductKey(p.category, p.brand, p.modelName) === targetKey
    );
    if (matches.length === 0) return undefined;
    // Prefer an in-stock record if legacy duplicates exist
    return matches.find(m => m.quantity > 0) || matches[0];
  };

  const addProduct = async (product: Product): Promise<MutationResult> => {
    const cleanCategory = normalizeText(product.category);
    const cleanBrand = normalizeText(product.brand);
    const cleanModelName = normalizeText(product.modelName);

    if (!cleanCategory || !cleanBrand || !cleanModelName) {
      return { success: false, error: 'Category, Brand, and Model Name are required.' };
    }

    // 1. Check local state for duplicate
    const localExisting = findExistingProduct(cleanCategory, cleanBrand, cleanModelName);
    if (localExisting) {
      return {
        success: false,
        error: `"${localExisting.brand} ${localExisting.modelName}" already exists in "${localExisting.category}".`,
        existingProduct: localExisting
      };
    }

    // 2. Double-check Supabase directly in case another session created it
    const targetKey = getProductKey(cleanCategory, cleanBrand, cleanModelName);
    const { data: remoteRows } = await supabase
      .from('products')
      .select('*')
      .ilike('category', cleanCategory)
      .ilike('brand', cleanBrand);

    if (remoteRows && remoteRows.length > 0) {
      const remoteMatch = remoteRows.find(
        (r: any) => getProductKey(r.category, r.brand, r.model_name) === targetKey
      );
      if (remoteMatch) {
        const mappedExisting: Product = {
          id: remoteMatch.id,
          category: normalizeText(remoteMatch.category),
          brand: normalizeText(remoteMatch.brand),
          modelName: normalizeText(remoteMatch.model_name),
          price: Number(remoteMatch.price) || 0,
          quantity: Number(remoteMatch.quantity) || 0,
          description: remoteMatch.description || ''
        };
        await fetchData();
        return {
          success: false,
          error: `"${mappedExisting.brand} ${mappedExisting.modelName}" already exists in "${mappedExisting.category}".`,
          existingProduct: mappedExisting
        };
      }
    }

    const { error } = await supabase.from('products').insert([{
        category: cleanCategory,
        brand: cleanBrand,
        model_name: cleanModelName,
        price: Number(product.price) || 0,
        quantity: Number(product.quantity) || 0,
        description: product.description || ''
    }]);

    if (error) {
      console.error('Error adding product:', error);
      return { success: false, error: error.message || 'Failed to add product.' };
    }

    await fetchData(); // Refresh to get ID and ensure sync
    return { success: true };
  };

  const updateProduct = async (product: Product): Promise<MutationResult> => {
    const cleanCategory = normalizeText(product.category);
    const cleanBrand = normalizeText(product.brand);
    const cleanModelName = normalizeText(product.modelName);

    if (!cleanCategory || !cleanBrand || !cleanModelName) {
      return { success: false, error: 'Category, Brand, and Model Name are required.' };
    }

    const currentProduct = products.find(p => p.id === product.id);
    const currentKey = currentProduct
      ? getProductKey(currentProduct.category, currentProduct.brand, currentProduct.modelName)
      : '';
    const nextKey = getProductKey(cleanCategory, cleanBrand, cleanModelName);

    // Only block if renaming/moving into an identity that already belongs to another product
    if (nextKey !== currentKey) {
      const conflicting = findExistingProduct(cleanCategory, cleanBrand, cleanModelName, product.id);
      if (conflicting) {
        return {
          success: false,
          error: `Another product "${conflicting.brand} ${conflicting.modelName}" already exists in "${conflicting.category}".`,
          existingProduct: conflicting
        };
      }
    }

    const { error } = await supabase.from('products').update({
        category: cleanCategory,
        brand: cleanBrand,
        model_name: cleanModelName,
        price: Number(product.price) || 0,
        quantity: Number(product.quantity) || 0,
        description: product.description || ''
    }).eq('id', product.id);

    if (error) {
      console.error('Error updating product:', error);
      return { success: false, error: error.message || 'Failed to update product.' };
    }

    await fetchData();
    return { success: true };
  };

  const deleteProduct = async (id: string) => {
    const { error } = await supabase.from('products').delete().eq('id', id);
    if (error) {
      console.error('Error deleting product:', error);
      return;
    }
    await fetchData();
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

    await fetchData(); // Refresh Inventory and Sales History
    return true;
  };

  const updateSalePayment = async (saleId: string, paymentAmount: number, newCommitmentDate?: string) => {
      // Logic: Get current sale -> calculate new due -> update
      const sale = allSales.find(s => s.id === saleId);
      if (!sale) return;

      const newPaid = (sale.paidAmount || 0) + paymentAmount;
      const newDue = Math.max(0, sale.totalAmount - newPaid);

      const { error } = await supabase.from('sales').update({
          paid_amount: newPaid,
          due_amount: newDue,
          commitment_date: newDue > 0 ? newCommitmentDate : null
      }).eq('id', saleId);

      if (error) {
        console.error('Error updating sale payment:', error);
        return;
      }

      await fetchData();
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