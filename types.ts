export type Category = string;

export const CATEGORIES: Category[] = [
  'Smartphone',
  'Button Phone',
  'Airbuds',
  'Neckband',
  'Smart Watch',
  'Power Bank'
];

export const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

export interface Product {
  id: string;
  category: Category;
  brand: string;
  modelName: string;
  price: number;        // Wholesale/buying price (base cost for COGS & profit)
  quantity: number;     // Available stock
  description?: string;
}

export interface SalesMetric {
  month: string;
  totalSales: number;
  totalProfit: number;
  totalOrders: number;
  revenue: number;
}

export interface CategorySales {
  name: string;
  sales: number;
}

export interface RevenueDistribution {
  name: string;
  value: number;
}

export interface SaleItem {
  productId: string;
  productName: string;
  category: string;
  brand: string;
  quantity: number;
  unitPrice: number;    // Selling price entered at checkout
  total: number;        // quantity * unitPrice
  buyingPrice: number;  // Snapshot of Product.price at time of sale (for profit/COGS)
}

export type SaleType = 'handcash' | 'installment';

export interface InstallmentPaymentRecord {
  id: string;
  date: string;         // YYYY-MM-DD
  amount: number;
  note?: string;
  receiptNo?: string;
  timestamp: number;
}

export interface InstallmentDetails {
  downPayment: number;
  totalFinanced: number;
  durationMonths: number;
  monthlyAmount: number;
  remainingBalance: number;
  customerNid?: string;
  guarantorName?: string;
  guarantorPhone?: string;
  customerAddress?: string;
  installmentsPaidCount: number;
  nextDueDate?: string;
  paymentHistory: InstallmentPaymentRecord[];
}

export interface SaleRecord {
  id: string;           // e.g. 'sale-' + Date.now() or 'inst-' + Date.now() or Supabase UUID
  saleType: SaleType;
  customerName: string;
  customerPhone?: string;
  items: SaleItem[];
  totalAmount: number;
  paidAmount?: number;
  dueAmount?: number;
  commitmentDate?: string;
  installmentDetails?: InstallmentDetails;
  date: string;         // Local YYYY-MM-DD
  timestamp: number;
}

export const getRemainingDue = (sale: SaleRecord): number => {
  if (sale.saleType === 'installment') {
    return (
      sale.installmentDetails?.remainingBalance ??
      sale.dueAmount ??
      Math.max(0, sale.totalAmount - (sale.paidAmount || 0))
    );
  }
  return sale.dueAmount || 0;
};

export const isSaleSettled = (sale: SaleRecord): boolean => getRemainingDue(sale) <= 0;