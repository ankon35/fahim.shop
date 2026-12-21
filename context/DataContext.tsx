import React, { createContext, useState, useContext, useEffect, useMemo } from 'react';
import { supabase } from '../lib/supabaseClient';
import {
  Product,
  SalesMetric,
  SaleRecord,
  SaleType,
  InstallmentDetails,
  InstallmentPaymentRecord,
  MONTHS,
  SaleItem
} from '../types';
import { addMonthsToDate, getLocalToday } from '../lib/storeConfig';

export interface MutationResult {
  success: boolean;
  error?: string;
  existingProduct?: Product;
}

export interface RecordSaleParams {
  saleType?: SaleType;
  customerName: string;
  customerPhone?: string;
  date: string;
  items: Omit<SaleItem, 'buyingPrice' | 'productName' | 'category' | 'brand' | 'total'>[];
  paidAmount?: number;
  dueAmount?: number;
  commitmentDate?: string;
  installmentDetails?: Omit<InstallmentDetails, 'paymentHistory' | 'installmentsPaidCount'> & {
    installmentsPaidCount?: number;
    paymentHistory?: InstallmentPaymentRecord[];
  };
}

const normalizeText = (value?: string) => (value || '').trim().replace(/\s+/g, ' ');

export const getProductKey = (category?: string, brand?: string, modelName?: string) =>
  `${normalizeText(category).toLowerCase()}||${normalizeText(brand).toLowerCase()}||${normalizeText(modelName).toLowerCase()}`;

export const buildSafeInstallmentDetails = (sale: SaleRecord): InstallmentDetails => {
  const existing = sale.installmentDetails;
  const totalAmount = Number(sale.totalAmount) || 0;
  const paidAmount = Number(sale.paidAmount) || 0;
  const fallbackRemaining = Math.max(0, totalAmount - paidAmount);
  const remainingBalance =
    existing?.remainingBalance !== undefined && existing?.remainingBalance !== null
      ? Math.max(0, Number(existing.remainingBalance))
      : sale.dueAmount !== undefined && sale.dueAmount !== null
      ? Math.max(0, Number(sale.dueAmount))
      : fallbackRemaining;

  const downPayment =
    existing?.downPayment !== undefined ? Number(existing.downPayment) : Math.min(paidAmount, totalAmount);
  const totalFinanced =
    existing?.totalFinanced !== undefined ? Number(existing.totalFinanced) : Math.max(0, totalAmount - downPayment);
  const durationMonths =
    existing?.durationMonths && existing.durationMonths > 0 ? Number(existing.durationMonths) : 6;
  const monthlyAmount =
    existing?.monthlyAmount !== undefined && existing.monthlyAmount > 0
      ? Number(existing.monthlyAmount)
      : Math.round(totalFinanced / durationMonths);
  const nextDueDate =
    existing?.nextDueDate || sale.commitmentDate || (remainingBalance > 0 ? addMonthsToDate(sale.date, 1) : undefined);

  const history: InstallmentPaymentRecord[] =
    existing?.paymentHistory && Array.isArray(existing.paymentHistory) && existing.paymentHistory.length > 0
      ? existing.paymentHistory
      : downPayment > 0
      ? [
          {
            id: `dp-${sale.timestamp || Date.now()}`,
            date: sale.date,
            amount: downPayment,
            note: 'Down Payment (Initial Cash)',
            receiptNo: `RCP-DP-${String(sale.id).slice(-4).toUpperCase()}`,
            timestamp: sale.timestamp || Date.now(),
          },
        ]
      : [];

  return {
    downPayment,
    totalFinanced,
    durationMonths,
    monthlyAmount,
    remainingBalance,
    customerNid: existing?.customerNid,
    guarantorName: existing?.guarantorName,
    guarantorPhone: existing?.guarantorPhone,
    customerAddress: existing?.customerAddress,
    installmentsPaidCount:
      existing?.installmentsPaidCount ??
      Math.max(0, history.filter((h) => !h.id.startsWith('dp-') && !(h.receiptNo || '').startsWith('RCP-DP-')).length),
    nextDueDate,
    paymentHistory: history,
  };
};

interface DataContextType {
  products: Product[];
  addProduct: (product: Product) => Promise<MutationResult>;
  updateProduct: (product: Product) => Promise<MutationResult>;
  deleteProduct: (id: string) => Promise<void>;

  salesData: SalesMetric[];
  getFilteredSalesData: (month: string) => SalesMetric | undefined;

  recordSale: (transaction: RecordSaleParams) => Promise<SaleRecord | null>;
  updateSalePayment: (saleId: string, paymentAmount: number, newCommitmentDate?: string) => Promise<boolean>;
  recordInstallmentPayment: (saleId: string, amount: number, note?: string) => Promise<boolean>;

  recentSales: SaleRecord[];
  allSales: SaleRecord[];
  handcashSales: SaleRecord[];
  installmentSales: SaleRecord[];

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

  const [categories, setCategories] = useState<string[]>([]);
  const [brands, setBrands] = useState<string[]>([]);
  const [models, setModels] = useState<string[]>([]);

  const processDashboardStats = (sales: SaleRecord[]) => {
    const metrics: Record<string, SalesMetric> = {};

    MONTHS.forEach((m) => {
      metrics[m] = { month: m, totalSales: 0, totalProfit: 0, totalOrders: 0, revenue: 0 };
    });

    sales.forEach((sale) => {
      const d = new Date(sale.date);
      const monthName = MONTHS[d.getMonth()];

      if (metrics[monthName]) {
        const itemsQty = sale.items.reduce((acc, i) => acc + i.quantity, 0);
        metrics[monthName].totalSales += itemsQty;
        metrics[monthName].totalOrders += 1;
        metrics[monthName].revenue += sale.paidAmount || 0;

        const cost = sale.items.reduce((acc, i) => acc + (i.buyingPrice || 0) * (i.quantity || 0), 0);
        const due =
          sale.saleType === 'installment'
            ? sale.installmentDetails?.remainingBalance ?? sale.dueAmount ?? 0
            : sale.dueAmount || 0;
        if (due <= 0) {
          metrics[monthName].totalProfit += sale.totalAmount - cost;
        } else {
          const marginRate = sale.totalAmount > 0 ? (sale.totalAmount - cost) / sale.totalAmount : 0;
          metrics[monthName].totalProfit += (sale.paidAmount || 0) * marginRate;
        }
      }
    });

    setSalesData(Object.values(metrics));
  };

  const fetchData = async () => {
    setIsLoading(true);

    try {
      // 1. Fetch Products in chunks of 1000 with deterministic ordering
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
          description: p.description || '',
        }));
        setProducts(mappedProducts);

        const cats = new Set<string>();
        const brs = new Set<string>();
        const mods = new Set<string>();
        mappedProducts.forEach((p) => {
          if (p.category) cats.add(p.category);
          if (p.brand) brs.add(p.brand);
          if (p.modelName) mods.add(p.modelName);
        });
        setCategories(Array.from(cats).sort((a, b) => a.localeCompare(b)));
        setBrands(Array.from(brs).sort((a, b) => a.localeCompare(b)));
        setModels(Array.from(mods).sort((a, b) => a.localeCompare(b)));
      }

      // 2. Fetch Sales & Sale Items in chunks of 1000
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

      // 3. Fetch Installment Accounts & Payment History directly from Supabase
      const accountsBySaleId = new Map<string, any>();
      const paymentsBySaleId = new Map<string, InstallmentPaymentRecord[]>();

      try {
        const { data: accountRows, error: accError } = await supabase
          .from('installment_accounts')
          .select('*');

        if (!accError && accountRows) {
          accountRows.forEach((acc: any) => {
            if (acc.sale_id) accountsBySaleId.set(acc.sale_id, acc);
          });

          const { data: paymentRows, error: payError } = await supabase
            .from('installment_payments')
            .select('*')
            .order('timestamp', { ascending: true });

          if (!payError && paymentRows) {
            paymentRows.forEach((p: any) => {
              const list = paymentsBySaleId.get(p.sale_id) || [];
              list.push({
                id: p.id,
                date: p.date,
                amount: Number(p.amount) || 0,
                note: p.note || undefined,
                receiptNo: p.receipt_no || undefined,
                timestamp: Number(p.timestamp) || new Date(p.date).getTime(),
              });
              paymentsBySaleId.set(p.sale_id, list);
            });
          }
        }
      } catch {
        // Installment tables may not be created yet until supabase_installments_setup.sql is run
      }

      if (!saleFetchError) {
        const uniqueSaleMap = new Map<string, any>();
        allSaleData.forEach((s: any) => {
          if (s && s.id && !uniqueSaleMap.has(s.id)) {
            uniqueSaleMap.set(s.id, s);
          }
        });

        const mappedSales: SaleRecord[] = Array.from(uniqueSaleMap.values()).map((s: any) => {
          const items: SaleItem[] = (s.sale_items || []).map((i: any) => ({
            productId: i.product_id,
            productName: i.product_name || 'Product',
            category: normalizeText(i.category),
            brand: normalizeText(i.brand),
            quantity: Number(i.quantity) || 0,
            unitPrice: Number(i.unit_price) || 0,
            buyingPrice: Number(i.buying_price) || 0,
            total: Number(i.total) || (Number(i.quantity) || 0) * (Number(i.unit_price) || 0),
          }));

          const acc = accountsBySaleId.get(s.id);
          const isInstallment = s.sale_type === 'installment' || Boolean(acc);

          const totalAmount = Number(s.total_amount) || items.reduce((sum, item) => sum + item.total, 0);
          const paidAmount = Number(s.paid_amount) || 0;
          const dueAmount =
            s.due_amount !== null && s.due_amount !== undefined
              ? Math.max(0, Number(s.due_amount))
              : Math.max(0, totalAmount - paidAmount);

          let installmentDetails: InstallmentDetails | undefined;
          if (isInstallment) {
            const paymentHistory = paymentsBySaleId.get(s.id) || [];
            installmentDetails = {
              downPayment: acc ? Number(acc.down_payment) || 0 : Math.min(paidAmount, totalAmount),
              totalFinanced: acc ? Number(acc.total_financed) || 0 : Math.max(0, totalAmount - Math.min(paidAmount, totalAmount)),
              durationMonths: acc && Number(acc.duration_months) > 0 ? Number(acc.duration_months) : 6,
              monthlyAmount: acc ? Number(acc.monthly_amount) || 0 : Math.round(Math.max(0, totalAmount - paidAmount) / 6),
              remainingBalance: acc ? Math.max(0, Number(acc.remaining_balance)) : dueAmount,
              customerNid: acc?.customer_nid || undefined,
              guarantorName: acc?.guarantor_name || undefined,
              guarantorPhone: acc?.guarantor_phone || undefined,
              customerAddress: acc?.customer_address || undefined,
              installmentsPaidCount: acc ? Number(acc.installments_paid_count) || 0 : 0,
              nextDueDate: dueAmount > 0 ? acc?.next_due_date || s.commitment_date || undefined : undefined,
              paymentHistory,
            };
          }

          return {
            id: s.id,
            saleType: isInstallment ? 'installment' : 'handcash',
            customerName: s.customer_name || 'Customer',
            customerPhone: s.customer_phone || undefined,
            date: s.date,
            totalAmount,
            paidAmount,
            dueAmount,
            commitmentDate: s.commitment_date || undefined,
            installmentDetails,
            timestamp: Number(s.timestamp) || new Date(s.date).getTime(),
            items,
          };
        });

        setAllSales(mappedSales);

        const now = new Date();
        const currentMonthSales = mappedSales.filter((sale) => {
          const saleDate = new Date(sale.date);
          return saleDate.getMonth() === now.getMonth() && saleDate.getFullYear() === now.getFullYear();
        });
        setRecentSales(currentMonthSales);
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

  const handcashSales = useMemo(
    () => allSales.filter((s) => s.saleType !== 'installment'),
    [allSales]
  );

  const installmentSales = useMemo(
    () => allSales.filter((s) => s.saleType === 'installment'),
    [allSales]
  );

  const findExistingProduct = (
    category: string,
    brand: string,
    modelName: string,
    excludeId?: string
  ): Product | undefined => {
    const targetKey = getProductKey(category, brand, modelName);
    const matches = products.filter(
      (p) => p.id !== excludeId && getProductKey(p.category, p.brand, p.modelName) === targetKey
    );
    if (matches.length === 0) return undefined;
    return matches.find((m) => m.quantity > 0) || matches[0];
  };

  const addProduct = async (product: Product): Promise<MutationResult> => {
    const cleanCategory = normalizeText(product.category);
    const cleanBrand = normalizeText(product.brand);
    const cleanModelName = normalizeText(product.modelName);

    if (!cleanCategory || !cleanBrand || !cleanModelName) {
      return { success: false, error: 'Category, Brand, and Model Name are required.' };
    }

    const localExisting = findExistingProduct(cleanCategory, cleanBrand, cleanModelName);
    if (localExisting) {
      return {
        success: false,
        error: `"${localExisting.brand} ${localExisting.modelName}" already exists in "${localExisting.category}".`,
        existingProduct: localExisting,
      };
    }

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
          description: remoteMatch.description || '',
        };
        await fetchData();
        return {
          success: false,
          error: `"${mappedExisting.brand} ${mappedExisting.modelName}" already exists in "${mappedExisting.category}".`,
          existingProduct: mappedExisting,
        };
      }
    }

    const { error } = await supabase.from('products').insert([
      {
        category: cleanCategory,
        brand: cleanBrand,
        model_name: cleanModelName,
        price: Number(product.price) || 0,
        quantity: Number(product.quantity) || 0,
        description: product.description || '',
      },
    ]);

    if (error) {
      console.error('Error adding product:', error);
      return { success: false, error: error.message || 'Failed to add product.' };
    }

    await fetchData();
    return { success: true };
  };

  const updateProduct = async (product: Product): Promise<MutationResult> => {
    const cleanCategory = normalizeText(product.category);
    const cleanBrand = normalizeText(product.brand);
    const cleanModelName = normalizeText(product.modelName);

    if (!cleanCategory || !cleanBrand || !cleanModelName) {
      return { success: false, error: 'Category, Brand, and Model Name are required.' };
    }

    const currentProduct = products.find((p) => p.id === product.id);
    const currentKey = currentProduct
      ? getProductKey(currentProduct.category, currentProduct.brand, currentProduct.modelName)
      : '';
    const nextKey = getProductKey(cleanCategory, cleanBrand, cleanModelName);

    if (nextKey !== currentKey) {
      const conflicting = findExistingProduct(cleanCategory, cleanBrand, cleanModelName, product.id);
      if (conflicting) {
        return {
          success: false,
          error: `Another product "${conflicting.brand} ${conflicting.modelName}" already exists in "${conflicting.category}".`,
          existingProduct: conflicting,
        };
      }
    }

    const { error } = await supabase
      .from('products')
      .update({
        category: cleanCategory,
        brand: cleanBrand,
        model_name: cleanModelName,
        price: Number(product.price) || 0,
        quantity: Number(product.quantity) || 0,
        description: product.description || '',
      })
      .eq('id', product.id);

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
    return salesData.find((d) => d.month === month);
  };

  const recordSale = async (transaction: RecordSaleParams): Promise<SaleRecord | null> => {
    const saleType: SaleType = transaction.saleType || 'handcash';
    const ts = Date.now();

    const fullItems: SaleItem[] = transaction.items.map((item) => {
      const product = products.find((p) => p.id === item.productId);
      if (!product) throw new Error('Product not found');
      const qty = Number(item.quantity) || 0;
      const unitPrice = Number(item.unitPrice) || 0;
      return {
        productId: item.productId,
        productName: product.modelName,
        category: product.category,
        brand: product.brand,
        quantity: qty,
        unitPrice,
        total: qty * unitPrice,
        buyingPrice: Number(product.price) || 0,
      };
    });

    const totalAmount = fullItems.reduce((sum, item) => sum + item.total, 0);

    let paidAmount =
      transaction.paidAmount !== undefined ? Number(transaction.paidAmount) : totalAmount;
    let dueAmount =
      transaction.dueAmount !== undefined
        ? Math.max(0, Number(transaction.dueAmount))
        : Math.max(0, totalAmount - paidAmount);
    let commitmentDate = dueAmount > 0 ? transaction.commitmentDate || undefined : undefined;
    let installmentDetails: InstallmentDetails | undefined;

    if (saleType === 'installment' && transaction.installmentDetails) {
      const rawInst = transaction.installmentDetails;
      const downPayment = Math.min(totalAmount, Math.max(0, Number(rawInst.downPayment) || 0));
      const remainingBalance = Math.max(0, totalAmount - downPayment);
      const durationMonths = rawInst.durationMonths > 0 ? rawInst.durationMonths : 6;
      const monthlyAmount =
        rawInst.monthlyAmount !== undefined
          ? Math.round(rawInst.monthlyAmount)
          : Math.round(remainingBalance / durationMonths);
      const nextDueDate =
        remainingBalance > 0 ? rawInst.nextDueDate || addMonthsToDate(transaction.date, 1) : undefined;

      const initialHistory: InstallmentPaymentRecord[] =
        rawInst.paymentHistory && rawInst.paymentHistory.length > 0
          ? rawInst.paymentHistory
          : downPayment > 0
          ? [
              {
                id: `dp-${ts}`,
                date: transaction.date,
                amount: downPayment,
                note: 'Down Payment (Initial Cash)',
                receiptNo: `RCP-DP-${String(ts).slice(-4)}`,
                timestamp: ts,
              },
            ]
          : [];

      installmentDetails = {
        downPayment,
        totalFinanced: remainingBalance,
        durationMonths,
        monthlyAmount,
        remainingBalance,
        customerNid: rawInst.customerNid?.trim() || undefined,
        guarantorName: rawInst.guarantorName?.trim() || undefined,
        guarantorPhone: rawInst.guarantorPhone?.trim() || undefined,
        customerAddress: rawInst.customerAddress?.trim() || undefined,
        installmentsPaidCount: 0,
        nextDueDate,
        paymentHistory: initialHistory,
      };

      paidAmount = downPayment;
      dueAmount = remainingBalance;
      commitmentDate = nextDueDate;
    }

    // 1. Record core sale & decrement product stock via existing Supabase RPC
    const { error } = await supabase.rpc('record_sale_transaction', {
      p_customer_name: transaction.customerName.trim(),
      p_customer_phone: (transaction.customerPhone || '').trim(),
      p_date: transaction.date,
      p_paid_amount: paidAmount,
      p_due_amount: dueAmount,
      p_commitment_date: commitmentDate || null,
      p_timestamp: ts,
      p_items: fullItems.map((i) => ({
        productId: i.productId,
        productName: i.productName,
        category: i.category,
        brand: i.brand,
        quantity: i.quantity,
        unitPrice: i.unitPrice,
        buyingPrice: i.buyingPrice,
      })),
    });

    if (error) {
      console.error('Sale Error:', error);
      return null;
    }

    // 2. Find created Supabase sale ID by unique timestamp
    let saleId = '';
    const { data: createdRows } = await supabase
      .from('sales')
      .select('id')
      .eq('timestamp', ts)
      .limit(1);

    if (createdRows && createdRows.length > 0 && createdRows[0].id) {
      saleId = createdRows[0].id;
    }

    // 3. Persist sale_type and installment account/initial payment in Supabase
    if (saleId) {
      const { error: typeErr } = await supabase
        .from('sales')
        .update({ sale_type: saleType })
        .eq('id', saleId);
      if (typeErr) {
        console.warn('Could not set sales.sale_type (run supabase_installments_setup.sql):', typeErr.message);
      }

      if (saleType === 'installment' && installmentDetails) {
        const { data: accountRow, error: accErr } = await supabase
          .from('installment_accounts')
          .upsert(
            {
              sale_id: saleId,
              down_payment: installmentDetails.downPayment,
              total_financed: installmentDetails.totalFinanced,
              duration_months: installmentDetails.durationMonths,
              monthly_amount: installmentDetails.monthlyAmount,
              remaining_balance: installmentDetails.remainingBalance,
              customer_nid: installmentDetails.customerNid || null,
              guarantor_name: installmentDetails.guarantorName || null,
              guarantor_phone: installmentDetails.guarantorPhone || null,
              customer_address: installmentDetails.customerAddress || null,
              installments_paid_count: 0,
              next_due_date: installmentDetails.nextDueDate || null,
            },
            { onConflict: 'sale_id' }
          )
          .select('id')
          .single();

        if (accErr) {
          console.error('Installment account insert error (run supabase_installments_setup.sql):', accErr.message);
          await fetchData();
          return null;
        }

        if (accountRow?.id && installmentDetails.downPayment > 0) {
          const dp = installmentDetails.paymentHistory[0];
          const { error: dpErr } = await supabase.from('installment_payments').insert({
            account_id: accountRow.id,
            sale_id: saleId,
            date: dp?.date || transaction.date,
            amount: installmentDetails.downPayment,
            note: dp?.note || 'Down Payment (Initial Cash)',
            receipt_no: dp?.receiptNo || `RCP-DP-${String(ts).slice(-4)}`,
            timestamp: dp?.timestamp || ts,
          });
          if (dpErr) {
            console.error('Initial down payment insert error:', dpErr.message);
          }
        }
      }
    }

    const createdRecord: SaleRecord = {
      id: saleId || `${saleType === 'installment' ? 'inst' : 'sale'}-${ts}`,
      saleType,
      customerName: transaction.customerName.trim(),
      customerPhone: (transaction.customerPhone || '').trim() || undefined,
      items: fullItems,
      totalAmount,
      paidAmount,
      dueAmount,
      commitmentDate,
      installmentDetails,
      date: transaction.date,
      timestamp: ts,
    };

    await fetchData();
    return createdRecord;
  };

  const updateSalePayment = async (
    saleId: string,
    paymentAmount: number,
    newCommitmentDate?: string
  ): Promise<boolean> => {
    const sale = allSales.find((s) => s.id === saleId);
    if (!sale) return false;

    const safePayment = Math.max(0, Number(paymentAmount) || 0);
    if (safePayment <= 0) return false;

    const newPaid = Math.min(sale.totalAmount, (sale.paidAmount || 0) + safePayment);
    const newDue = Math.max(0, sale.totalAmount - newPaid);

    const { error } = await supabase
      .from('sales')
      .update({
        paid_amount: newPaid,
        due_amount: newDue,
        commitment_date: newDue > 0 ? newCommitmentDate || sale.commitmentDate || null : null,
      })
      .eq('id', saleId);

    if (error) {
      console.error('Error updating sale payment:', error);
      return false;
    }

    await fetchData();
    return true;
  };

  const recordInstallmentPayment = async (
    saleId: string,
    amount: number,
    note?: string
  ): Promise<boolean> => {
    const sale =
      installmentSales.find((s) => s.id === saleId) ||
      handcashSales.find((s) => s.id === saleId) ||
      allSales.find((s) => s.id === saleId);

    if (!sale) return false;

    const payAmount = Math.max(0, Number(amount) || 0);
    if (payAmount <= 0) return false;

    const ts = Date.now();
    const baseDetails = buildSafeInstallmentDetails(sale);
    const actualPay = Math.min(
      payAmount,
      baseDetails.remainingBalance || Math.max(0, sale.totalAmount - (sale.paidAmount || 0))
    );
    if (actualPay <= 0) return false;

    const newPaidAmount = Math.min(sale.totalAmount, (sale.paidAmount || 0) + actualPay);
    const newRemainingBalance = Math.max(0, baseDetails.remainingBalance - actualPay);
    const newPaidCount = baseDetails.installmentsPaidCount + 1;
    const newNextDueDate =
      newRemainingBalance > 0
        ? addMonthsToDate(baseDetails.nextDueDate || sale.date || getLocalToday(), 1)
        : undefined;

    const newPaymentRecord: InstallmentPaymentRecord = {
      id: `pay-${ts}`,
      date: getLocalToday(),
      amount: actualPay,
      note: note?.trim() || `Installment #${newPaidCount} Payment`,
      receiptNo: `RCP-INS-${String(ts).slice(-4)}`,
      timestamp: ts,
    };

    const updatedDetails: InstallmentDetails = {
      ...baseDetails,
      remainingBalance: newRemainingBalance,
      installmentsPaidCount: newPaidCount,
      nextDueDate: newNextDueDate,
      paymentHistory: [...baseDetails.paymentHistory, newPaymentRecord],
    };

    // Optimistic UI update
    setAllSales((prev) => {
      const next = prev.map((s) =>
        s.id === saleId
          ? {
              ...s,
              saleType: 'installment' as SaleType,
              paidAmount: newPaidAmount,
              dueAmount: newRemainingBalance,
              commitmentDate: newNextDueDate,
              installmentDetails: updatedDetails,
            }
          : s
      );
      processDashboardStats(next);
      return next;
    });

    // 1. Ensure parent installment_accounts row exists (upsert if missing)
    const { data: accountRow, error: accErr } = await supabase
      .from('installment_accounts')
      .upsert(
        {
          sale_id: saleId,
          down_payment: updatedDetails.downPayment,
          total_financed: updatedDetails.totalFinanced,
          duration_months: updatedDetails.durationMonths,
          monthly_amount: updatedDetails.monthlyAmount,
          remaining_balance: newRemainingBalance,
          customer_nid: updatedDetails.customerNid || null,
          guarantor_name: updatedDetails.guarantorName || null,
          guarantor_phone: updatedDetails.guarantorPhone || null,
          customer_address: updatedDetails.customerAddress || null,
          installments_paid_count: newPaidCount,
          next_due_date: newNextDueDate || null,
        },
        { onConflict: 'sale_id' }
      )
      .select('id')
      .single();

    if (accErr || !accountRow?.id) {
      console.error('Error upserting installment_accounts row (run supabase_installments_setup.sql):', accErr?.message);
      await fetchData();
      return false;
    }

    // 2. Insert installment payment record into Supabase
    const { error: payErr } = await supabase.from('installment_payments').insert({
      account_id: accountRow.id,
      sale_id: saleId,
      date: newPaymentRecord.date,
      amount: newPaymentRecord.amount,
      note: newPaymentRecord.note || null,
      receipt_no: newPaymentRecord.receiptNo || null,
      timestamp: newPaymentRecord.timestamp,
    });

    if (payErr) {
      console.error('Error inserting installment payment:', payErr.message);
      await fetchData();
      return false;
    }

    // 3. Update parent sales balance in Supabase
    const { error: saleErr } = await supabase
      .from('sales')
      .update({
        sale_type: 'installment',
        paid_amount: newPaidAmount,
        due_amount: newRemainingBalance,
        commitment_date: newNextDueDate || null,
      })
      .eq('id', saleId);

    if (saleErr) {
      console.error('Error updating sales balance:', saleErr.message);
      await fetchData();
      return false;
    }

    await fetchData();
    return true;
  };

  const removeCategory = (cat: string) => setCategories((prev) => prev.filter((c) => c !== cat));
  const removeBrand = (brand: string) => setBrands((prev) => prev.filter((b) => b !== brand));
  const removeModel = (model: string) => setModels((prev) => prev.filter((m) => m !== model));

  return (
    <DataContext.Provider
      value={{
        products,
        addProduct,
        updateProduct,
        deleteProduct,
        salesData,
        getFilteredSalesData,
        recordSale,
        updateSalePayment,
        recordInstallmentPayment,
        recentSales,
        allSales,
        handcashSales,
        installmentSales,
        categories,
        brands,
        models,
        removeCategory,
        removeBrand,
        removeModel,
        refreshData: fetchData,
        isLoading,
      }}
    >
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