import React, { useState, useMemo, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Banknote,
  CalendarClock,
  CheckCircle2,
  AlertCircle,
  Plus,
  ShoppingCart,
  Trash2,
  User,
  Phone,
  Calendar,
  CreditCard,
  MapPin,
  ShieldCheck,
  RotateCcw,
  Tag,
  Layers,
  X,
  Loader2,
} from 'lucide-react';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { SaleItem, SaleRecord, SaleType } from '../types';
import { addMonthsToDate, formatCurrency, getLocalToday } from '../lib/storeConfig';
import ReceiptModal from '../components/ReceiptModal';

const TENURE_OPTIONS = [3, 6, 9, 12];
const DOWN_PAYMENT_PRESETS = [0.2, 0.3, 0.5];

const SalesEntry: React.FC = () => {
  const { products, categories, brands, recordSale } = useData();
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const urlType = searchParams.get('type');
  const selectedMode: SaleType | null =
    urlType === 'handcash' || urlType === 'installment' ? urlType : null;

  // Customer State
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [saleDate, setSaleDate] = useState(getLocalToday());

  // Installment-only Customer & Guarantor State
  const [customerNid, setCustomerNid] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [guarantorName, setGuarantorName] = useState('');
  const [guarantorPhone, setGuarantorPhone] = useState('');

  // Item Selection State
  const [filterCategory, setFilterCategory] = useState('All');
  const [filterBrand, setFilterBrand] = useState('All');
  const [selectedProductId, setSelectedProductId] = useState('');
  const [quantity, setQuantity] = useState<number>(1);
  const [unitPriceInput, setUnitPriceInput] = useState<string>('');

  // Cart State
  const [cart, setCart] = useState<SaleItem[]>([]);

  // Installment Plan State
  const [downPaymentInput, setDownPaymentInput] = useState<string>('');
  const [durationMonths, setDurationMonths] = useState<number>(6);
  const [firstDueDate, setFirstDueDate] = useState<string>(() => addMonthsToDate(getLocalToday(), 1));

  // Validation / UI Feedback
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [completedSale, setCompletedSale] = useState<SaleRecord | null>(null);

  const showToast = (type: 'success' | 'error', message: string) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 3500);
  };

  const resetAllFields = () => {
    setCustomerName('');
    setCustomerPhone('');
    setSaleDate(getLocalToday());
    setCustomerNid('');
    setCustomerAddress('');
    setGuarantorName('');
    setGuarantorPhone('');
    setFilterCategory('All');
    setFilterBrand('All');
    setSelectedProductId('');
    setQuantity(1);
    setUnitPriceInput('');
    setCart([]);
    setDownPaymentInput('');
    setDurationMonths(6);
    setFirstDueDate(addMonthsToDate(getLocalToday(), 1));
    setErrors({});
  };

  const selectMode = (mode: SaleType) => {
    resetAllFields();
    setSearchParams({ type: mode });
  };

  const handleChangeMethod = () => {
    resetAllFields();
    setSearchParams({});
  };

  // Sync first due date when saleDate changes (only if not yet manually overridden)
  useEffect(() => {
    setFirstDueDate(addMonthsToDate(saleDate || getLocalToday(), 1));
  }, [saleDate]);

  // Cascading Brand Filter
  const availableBrands = useMemo(() => {
    if (filterCategory === 'All') return brands;
    const catLower = filterCategory.trim().toLowerCase();
    const set = new Set<string>();
    products.forEach((p) => {
      if ((p.category || '').trim().toLowerCase() === catLower && p.brand) {
        set.add(p.brand.trim());
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [filterCategory, products, brands]);

  // Cascading Product Filter (in-stock sorted first)
  const filteredProducts = useMemo(() => {
    const catLower = filterCategory.trim().toLowerCase();
    const brandLower = filterBrand.trim().toLowerCase();
    return products
      .filter((p) => {
        const catMatch = catLower === 'all' || (p.category || '').trim().toLowerCase() === catLower;
        const brandMatch = brandLower === 'all' || (p.brand || '').trim().toLowerCase() === brandLower;
        return catMatch && brandMatch;
      })
      .sort((a, b) => (a.quantity > 0 ? 0 : 1) - (b.quantity > 0 ? 0 : 1));
  }, [products, filterCategory, filterBrand]);

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === selectedProductId),
    [products, selectedProductId]
  );

  const qtyInCartForSelected = useMemo(
    () =>
      cart
        .filter((item) => item.productId === selectedProductId)
        .reduce((sum, item) => sum + item.quantity, 0),
    [cart, selectedProductId]
  );

  const availableStock = selectedProduct
    ? Math.max(0, selectedProduct.quantity - qtyInCartForSelected)
    : 0;

  const cartTotal = useMemo(
    () => cart.reduce((sum, item) => sum + item.total, 0),
    [cart]
  );

  const totalCartItemsQty = useMemo(
    () => cart.reduce((sum, item) => sum + item.quantity, 0),
    [cart]
  );

  // Installment Calculations
  const resolvedDownPayment = useMemo(() => {
    if (cartTotal <= 0) return 0;
    if (downPaymentInput.trim() === '') return Math.round(cartTotal * 0.2);
    const parsed = Number(downPaymentInput);
    return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
  }, [cartTotal, downPaymentInput]);

  const financedBalance = Math.max(0, cartTotal - resolvedDownPayment);
  const monthlyEmi = durationMonths > 0 ? Math.round(financedBalance / durationMonths) : 0;

  const clearError = (key: string) => {
    if (errors[key]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  const handleCategoryChange = (val: string) => {
    setFilterCategory(val);
    setFilterBrand('All');
    setSelectedProductId('');
    setUnitPriceInput('');
    setQuantity(1);
    clearError('product');
  };

  const handleBrandChange = (val: string) => {
    setFilterBrand(val);
    setSelectedProductId('');
    setUnitPriceInput('');
    setQuantity(1);
    clearError('product');
  };

  const handleProductChange = (val: string) => {
    setSelectedProductId(val);
    // Explicitly do NOT auto-fill unit price so staff enters selling price
    setUnitPriceInput('');
    setQuantity(1);
    clearError('product');
    clearError('unitPrice');
    clearError('quantity');
  };

  const handleAddToCart = () => {
    const nextErrors: Record<string, string> = {};

    if (!selectedProduct) {
      nextErrors.product = 'Please select a product.';
    }

    const safeQty = Number(quantity);
    if (!Number.isFinite(safeQty) || safeQty < 1) {
      nextErrors.quantity = 'Quantity must be at least 1.';
    } else if (selectedProduct && safeQty > availableStock) {
      nextErrors.quantity = `Only ${availableStock} left in stock.`;
    }

    const parsedPrice = Number(unitPriceInput);
    if (unitPriceInput.trim() === '' || !Number.isFinite(parsedPrice) || parsedPrice < 0) {
      nextErrors.unitPrice = 'Enter a valid selling price (0 or higher).';
    }

    if (Object.keys(nextErrors).length > 0 || !selectedProduct) {
      setErrors((prev) => ({ ...prev, ...nextErrors }));
      return;
    }

    setCart((prev) => {
      const existingIdx = prev.findIndex((item) => item.productId === selectedProduct.id);
      if (existingIdx >= 0) {
        const updated = [...prev];
        const nextQty = updated[existingIdx].quantity + safeQty;
        updated[existingIdx] = {
          ...updated[existingIdx],
          quantity: nextQty,
          unitPrice: parsedPrice,
          total: nextQty * parsedPrice,
        };
        return updated;
      }

      return [
        ...prev,
        {
          productId: selectedProduct.id,
          productName: selectedProduct.modelName,
          category: selectedProduct.category,
          brand: selectedProduct.brand,
          quantity: safeQty,
          unitPrice: parsedPrice,
          total: safeQty * parsedPrice,
          buyingPrice: Number(selectedProduct.price) || 0,
        },
      ];
    });

    // Reset selector/qty/price after adding
    setSelectedProductId('');
    setQuantity(1);
    setUnitPriceInput('');
    clearError('product');
    clearError('quantity');
    clearError('unitPrice');
    clearError('cart');
  };

  const handleRemoveFromCart = (index: number) => {
    setCart((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmitCheckout = async () => {
    if (isSubmitting || !selectedMode) return;

    const nextErrors: Record<string, string> = {};

    if (!customerName.trim()) {
      nextErrors.customerName = 'Customer Name is required.';
    }

    if (cart.length === 0) {
      nextErrors.cart = 'Please add at least one product to the cart.';
    }

    if (selectedMode === 'installment') {
      if (!customerPhone.trim()) {
        nextErrors.customerPhone = 'Phone number is required for installments.';
      }
      if (!customerNid.trim()) {
        nextErrors.customerNid = 'National ID (NID) is required for installments.';
      }
      if (resolvedDownPayment > cartTotal) {
        nextErrors.downPayment = 'Down payment cannot exceed grand total.';
      }
      if (financedBalance > 0 && !firstDueDate) {
        nextErrors.firstDueDate = 'First installment due date is required.';
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      showToast('error', Object.values(nextErrors)[0]);
      return;
    }

    setIsSubmitting(true);
    try {
      const isInstallment = selectedMode === 'installment';
      const createdSale = await recordSale({
        saleType: selectedMode,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim() || undefined,
        date: saleDate || getLocalToday(),
        items: cart.map((item) => ({
          productId: item.productId,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
        })),
        paidAmount: isInstallment ? resolvedDownPayment : cartTotal,
        dueAmount: isInstallment ? financedBalance : 0,
        commitmentDate: isInstallment && financedBalance > 0 ? firstDueDate : undefined,
        installmentDetails: isInstallment
          ? {
              downPayment: resolvedDownPayment,
              totalFinanced: financedBalance,
              durationMonths,
              monthlyAmount: monthlyEmi,
              remainingBalance: financedBalance,
              customerNid: customerNid.trim(),
              customerAddress: customerAddress.trim() || undefined,
              guarantorName: guarantorName.trim() || undefined,
              guarantorPhone: guarantorPhone.trim() || undefined,
              nextDueDate: financedBalance > 0 ? firstDueDate : undefined,
            }
          : undefined,
      });

      if (!createdSale) {
        showToast('error', 'Failed to complete sale. Please try again.');
        return;
      }

      showToast(
        'success',
        isInstallment
          ? 'Installment agreement generated successfully!'
          : 'Handcash sale completed successfully!'
      );
      resetAllFields();
      setCompletedSale(createdSale);
    } catch (err) {
      console.error(err);
      showToast('error', 'An error occurred while completing the sale.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // STEP 1: MODE SELECTION SCREEN
  if (!selectedMode) {
    return (
      <div className="min-h-[65vh] flex flex-col items-center justify-center py-8 px-2">
        <div className="text-center mb-6 sm:mb-8">
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">Select Sales Type</h1>
          <p className="text-sm text-gray-500 mt-1">Choose transaction method to continue</p>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:gap-4 max-w-lg w-full">
          <button
            type="button"
            onClick={() => selectMode('handcash')}
            className="group bg-white rounded-2xl border-2 border-gray-200 hover:border-blue-500 hover:shadow-md p-5 sm:p-7 text-center transition-all active:scale-[0.98] flex flex-col items-center gap-3 min-h-[168px] justify-center"
          >
            <div className="w-14 h-14 rounded-2xl bg-blue-50 text-blue-600 group-hover:bg-blue-600 group-hover:text-white transition-colors flex items-center justify-center">
              <Banknote size={28} />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-gray-900">Handcash</h2>
              <p className="text-xs sm:text-sm text-gray-500 mt-0.5">Full Cash Sale</p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => selectMode('installment')}
            className="group bg-white rounded-2xl border-2 border-gray-200 hover:border-purple-500 hover:shadow-md p-5 sm:p-7 text-center transition-all active:scale-[0.98] flex flex-col items-center gap-3 min-h-[168px] justify-center"
          >
            <div className="w-14 h-14 rounded-2xl bg-purple-50 text-purple-600 group-hover:bg-purple-600 group-hover:text-white transition-colors flex items-center justify-center">
              <CalendarClock size={28} />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-gray-900">Installment</h2>
              <p className="text-xs sm:text-sm text-gray-500 mt-0.5">EMI Plan</p>
            </div>
          </button>
        </div>

        {completedSale && (
          <ReceiptModal
            sale={completedSale}
            cashierName={user?.name}
            onClose={() => setCompletedSale(null)}
            onNewSale={() => setCompletedSale(null)}
          />
        )}
      </div>
    );
  }

  const isInstallment = selectedMode === 'installment';

  // STEP 2: ENTRY FORM
  return (
    <div className="space-y-4 sm:space-y-6 relative">
      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed top-5 right-5 z-50 px-4 py-3 rounded-xl shadow-lg text-white text-sm font-semibold flex items-center gap-2.5 max-w-sm ${
            toast.type === 'success' ? 'bg-emerald-600' : 'bg-red-600'
          }`}
        >
          {toast.type === 'success' ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
          <span>{toast.message}</span>
          <button type="button" onClick={() => setToast(null)} className="ml-1 opacity-80 hover:opacity-100">
            <X size={15} />
          </button>
        </div>
      )}

      {/* Top Control Bar */}
      <div className="bg-white rounded-2xl border border-gray-200 shadow-xs p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={handleChangeMethod}
            className="min-h-[40px] px-3.5 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-colors"
          >
            <ArrowLeft size={16} />
            <span>Change Method</span>
          </button>

          <span
            className={`px-3 py-1.5 rounded-xl text-xs font-bold uppercase tracking-wider border ${
              isInstallment
                ? 'bg-purple-50 text-purple-700 border-purple-200'
                : 'bg-blue-50 text-blue-700 border-blue-200'
            }`}
          >
            {isInstallment ? 'Installment Mode' : 'Handcash Mode'}
          </span>
        </div>

        <button
          type="button"
          onClick={resetAllFields}
          className="min-h-[40px] px-3.5 rounded-xl border border-gray-200 bg-gray-50 hover:bg-gray-100 text-gray-700 text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-colors"
        >
          <RotateCcw size={15} />
          <span>Clear Form</span>
        </button>
      </div>

      {/* Main 12-Col Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
        {/* LEFT COLUMN (7 cols) */}
        <div className="lg:col-span-7 space-y-5">
          {/* Customer Information Card */}
          <div className="bg-white rounded-2xl border border-gray-200 shadow-xs p-4 sm:p-6">
            <div className="flex items-center justify-between gap-2 mb-4">
              <h2 className="text-base sm:text-lg font-bold text-gray-900 flex items-center gap-2">
                <User size={19} className={isInstallment ? 'text-purple-600' : 'text-blue-600'} />
                <span>Customer Information</span>
              </h2>
              {isInstallment && (
                <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-purple-50 text-purple-700 border border-purple-200">
                  NID Required
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Customer Name <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <User size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => {
                      setCustomerName(e.target.value);
                      clearError('customerName');
                    }}
                    placeholder="Full name"
                    className={`w-full min-h-[44px] pl-9 pr-3 rounded-xl border text-sm bg-white text-gray-900 focus:outline-none focus:ring-2 ${
                      errors.customerName
                        ? 'border-red-300 focus:border-red-500 focus:ring-red-500/15'
                        : 'border-gray-300 focus:border-blue-500 focus:ring-blue-500/15'
                    }`}
                  />
                </div>
                {errors.customerName && (
                  <p className="text-xs text-red-600 mt-1">{errors.customerName}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Phone Number {isInstallment && <span className="text-red-500">*</span>}
                </label>
                <div className="relative">
                  <Phone size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    type="tel"
                    value={customerPhone}
                    onChange={(e) => {
                      setCustomerPhone(e.target.value);
                      clearError('customerPhone');
                    }}
                    placeholder="017..."
                    className={`w-full min-h-[44px] pl-9 pr-3 rounded-xl border text-sm bg-white text-gray-900 focus:outline-none focus:ring-2 ${
                      errors.customerPhone
                        ? 'border-red-300 focus:border-red-500 focus:ring-red-500/15'
                        : 'border-gray-300 focus:border-blue-500 focus:ring-blue-500/15'
                    }`}
                  />
                </div>
                {errors.customerPhone && (
                  <p className="text-xs text-red-600 mt-1">{errors.customerPhone}</p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Sale Date</label>
                <div className="relative">
                  <Calendar size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    type="date"
                    value={saleDate}
                    onChange={(e) => setSaleDate(e.target.value)}
                    className="w-full min-h-[44px] pl-9 pr-3 rounded-xl border border-gray-300 text-sm bg-white text-gray-900 focus:outline-none focus:ring-2 focus:border-blue-500 focus:ring-blue-500/15"
                  />
                </div>
              </div>
            </div>

            {/* Installment Additional Fields */}
            {isInstallment && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4 pt-4 border-t border-gray-100">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    National ID (NID) <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <CreditCard size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-purple-400" />
                    <input
                      type="text"
                      value={customerNid}
                      onChange={(e) => {
                        setCustomerNid(e.target.value);
                        clearError('customerNid');
                      }}
                      placeholder="e.g. 1995XXXXXXXXX"
                      className={`w-full min-h-[44px] pl-9 pr-3 rounded-xl border text-sm bg-white text-gray-900 focus:outline-none focus:ring-2 ${
                        errors.customerNid
                          ? 'border-red-300 focus:border-red-500 focus:ring-red-500/15'
                          : 'border-purple-200 focus:border-purple-500 focus:ring-purple-500/15'
                      }`}
                    />
                  </div>
                  {errors.customerNid && (
                    <p className="text-xs text-red-600 mt-1">{errors.customerNid}</p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Customer Present Address
                  </label>
                  <div className="relative">
                    <MapPin size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input
                      type="text"
                      value={customerAddress}
                      onChange={(e) => setCustomerAddress(e.target.value)}
                      placeholder="House, road, area"
                      className="w-full min-h-[44px] pl-9 pr-3 rounded-xl border border-gray-300 text-sm bg-white text-gray-900 focus:outline-none focus:ring-2 focus:border-purple-500 focus:ring-purple-500/15"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Guarantor Name
                  </label>
                  <div className="relative">
                    <User size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input
                      type="text"
                      value={guarantorName}
                      onChange={(e) => setGuarantorName(e.target.value)}
                      placeholder="Guarantor full name"
                      className="w-full min-h-[44px] pl-9 pr-3 rounded-xl border border-gray-300 text-sm bg-white text-gray-900 focus:outline-none focus:ring-2 focus:border-purple-500 focus:ring-purple-500/15"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Guarantor Phone
                  </label>
                  <div className="relative">
                    <Phone size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input
                      type="tel"
                      value={guarantorPhone}
                      onChange={(e) => setGuarantorPhone(e.target.value)}
                      placeholder="017..."
                      className="w-full min-h-[44px] pl-9 pr-3 rounded-xl border border-gray-300 text-sm bg-white text-gray-900 focus:outline-none focus:ring-2 focus:border-purple-500 focus:ring-purple-500/15"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Add Products to Cart Card */}
          <div className="bg-white rounded-2xl border border-gray-200 shadow-xs p-4 sm:p-6 space-y-4">
            <h2 className="text-base sm:text-lg font-bold text-gray-900 flex items-center gap-2">
              <ShoppingCart size={19} className={isInstallment ? 'text-purple-600' : 'text-blue-600'} />
              <span>Add Products to Cart</span>
            </h2>

            {/* Cascading Filters */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wide text-gray-500 mb-1">
                  Category Filter
                </label>
                <div className="relative">
                  <Tag size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                  <select
                    value={filterCategory}
                    onChange={(e) => handleCategoryChange(e.target.value)}
                    className="w-full min-h-[42px] pl-9 pr-3 rounded-xl border border-gray-200 bg-gray-50 focus:bg-white text-sm text-gray-900 focus:outline-none focus:border-blue-500"
                  >
                    <option value="All">All Categories</option>
                    {categories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wide text-gray-500 mb-1">
                  Brand Filter
                </label>
                <div className="relative">
                  <Layers size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                  <select
                    value={filterBrand}
                    onChange={(e) => handleBrandChange(e.target.value)}
                    disabled={availableBrands.length === 0}
                    className="w-full min-h-[42px] pl-9 pr-3 rounded-xl border border-gray-200 bg-gray-50 focus:bg-white text-sm text-gray-900 focus:outline-none focus:border-blue-500 disabled:opacity-60"
                  >
                    <option value="All">All Brands</option>
                    {availableBrands.map((brand) => (
                      <option key={brand} value={brand}>
                        {brand}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Product Selector */}
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Select Product <span className="text-red-500">*</span>
              </label>
              <select
                value={selectedProductId}
                onChange={(e) => handleProductChange(e.target.value)}
                className={`w-full min-h-[44px] px-3 rounded-xl border text-sm bg-white text-gray-900 focus:outline-none focus:ring-2 ${
                  errors.product
                    ? 'border-red-300 focus:border-red-500 focus:ring-red-500/15'
                    : 'border-gray-300 focus:border-blue-500 focus:ring-blue-500/15'
                }`}
              >
                <option value="">
                  {filteredProducts.length === 0 ? '-- No products found --' : '-- Choose a Product --'}
                </option>
                {filteredProducts.map((p) => {
                  const inCart = cart
                    .filter((item) => item.productId === p.id)
                    .reduce((sum, item) => sum + item.quantity, 0);
                  const rem = p.quantity - inCart;
                  const stockLabel = rem > 0 ? `${rem} in stock` : 'Out of Stock';
                  return (
                    <option key={p.id} value={p.id} disabled={rem <= 0}>
                      {p.modelName} ({p.brand}) — {formatCurrency(p.price)} [{stockLabel}]
                    </option>
                  );
                })}
              </select>
              {errors.product && <p className="text-xs text-red-600 mt-1">{errors.product}</p>}
            </div>

            {/* 3-Column Input Row */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-gray-700">Quantity</label>
                  {selectedProduct && (
                    <span className="text-[11px] font-medium text-gray-500">
                      ({availableStock} left)
                    </span>
                  )}
                </div>
                <input
                  type="number"
                  min={1}
                  max={Math.max(1, availableStock)}
                  value={quantity}
                  onChange={(e) => {
                    setQuantity(Number(e.target.value));
                    clearError('quantity');
                  }}
                  className={`w-full min-h-[44px] px-3 rounded-xl border text-sm bg-white text-gray-900 focus:outline-none focus:ring-2 ${
                    errors.quantity
                      ? 'border-red-300 focus:border-red-500 focus:ring-red-500/15'
                      : 'border-gray-300 focus:border-blue-500 focus:ring-blue-500/15'
                  }`}
                />
                {errors.quantity && <p className="text-xs text-red-600 mt-1">{errors.quantity}</p>}
              </div>

              <div>
                <div className="flex items-center justify-between gap-1 mb-1">
                  <label className="text-xs font-semibold text-gray-700">
                    Unit Price (৳) <span className="text-red-500">*</span>
                  </label>
                  {selectedProduct && (
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 whitespace-nowrap">
                      MRP: {formatCurrency(selectedProduct.price)}
                    </span>
                  )}
                </div>
                <input
                  type="number"
                  min={0}
                  value={unitPriceInput}
                  onChange={(e) => {
                    setUnitPriceInput(e.target.value);
                    clearError('unitPrice');
                  }}
                  placeholder={
                    selectedProduct ? `Base: ${formatCurrency(selectedProduct.price)}` : 'Enter selling price'
                  }
                  className={`w-full min-h-[44px] px-3 rounded-xl border text-sm bg-white text-gray-900 focus:outline-none focus:ring-2 ${
                    errors.unitPrice
                      ? 'border-red-300 focus:border-red-500 focus:ring-red-500/15'
                      : 'border-gray-300 focus:border-blue-500 focus:ring-blue-500/15'
                  }`}
                />
                {errors.unitPrice && <p className="text-xs text-red-600 mt-1">{errors.unitPrice}</p>}
              </div>

              <button
                type="button"
                onClick={handleAddToCart}
                disabled={Boolean(selectedProduct && availableStock <= 0)}
                className={`w-full min-h-[44px] px-4 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition-all active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed ${
                  isInstallment
                    ? 'bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200'
                    : 'bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200'
                }`}
              >
                <Plus size={17} />
                <span>Add to Cart</span>
              </button>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN (5 cols): BILLING CART & SETTLEMENT */}
        <div className="lg:col-span-5 space-y-5">
          <div className="bg-white rounded-2xl border border-gray-200 shadow-xs p-4 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base sm:text-lg font-bold text-gray-900">Billing Cart</h2>
              <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-gray-100 text-gray-700">
                {cart.length} {cart.length === 1 ? 'item' : 'items'}
              </span>
            </div>

            {errors.cart && (
              <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
                <AlertCircle size={15} className="shrink-0" />
                <span>{errors.cart}</span>
              </div>
            )}

            {cart.length === 0 ? (
              <div className="py-10 px-4 text-center border-2 border-dashed border-gray-200 rounded-xl bg-gray-50/70">
                <ShoppingCart size={32} className="mx-auto text-gray-300 mb-2" />
                <p className="text-sm font-medium text-gray-500">Cart is empty</p>
                <p className="text-xs text-gray-400 mt-0.5">Select a product and click Add to Cart</p>
              </div>
            ) : (
              <div className="divide-y divide-gray-100 border border-gray-200 rounded-xl overflow-hidden">
                {cart.map((item, idx) => (
                  <div
                    key={`${item.productId}-${idx}`}
                    className="p-3 flex items-start justify-between gap-3 bg-white hover:bg-gray-50/70 transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-gray-900 truncate">{item.productName}</p>
                      <p className="text-xs text-gray-500 mt-0.5">
                        {item.brand} • {item.quantity} × {formatCurrency(item.unitPrice)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-sm font-bold text-gray-900">
                        {formatCurrency(item.total)}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveFromCart(idx)}
                        className="p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors"
                        title="Remove item"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Grand Total Summary */}
            <div className="rounded-xl bg-gray-50 border border-gray-200 p-4 space-y-1.5">
              <div className="flex justify-between text-xs text-gray-600">
                <span>Subtotal Items</span>
                <span className="font-semibold text-gray-800">{totalCartItemsQty} units</span>
              </div>
              <div className="flex justify-between items-center pt-1.5 border-t border-gray-200">
                <span className="text-sm font-bold text-gray-800">Grand Total</span>
                <span
                  className={`text-xl font-black ${
                    isInstallment ? 'text-purple-700' : 'text-blue-700'
                  }`}
                >
                  {formatCurrency(cartTotal)}
                </span>
              </div>
            </div>

            {/* Settlement Section */}
            {!isInstallment ? (
              <div className="space-y-3">
                <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 flex items-center justify-between">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wide text-emerald-700">
                      Payment Terms
                    </p>
                    <p className="text-sm font-semibold text-emerald-900">Full Cash Received</p>
                  </div>
                  <span className="text-lg font-black text-emerald-700">
                    {formatCurrency(cartTotal)}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={handleSubmitCheckout}
                  disabled={cart.length === 0 || isSubmitting}
                  className="w-full min-h-[48px] px-5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-gray-300 disabled:cursor-not-allowed text-white font-bold text-sm flex items-center justify-center gap-2 transition-all shadow-sm active:scale-[0.99]"
                >
                  {isSubmitting ? (
                    <Loader2 size={18} className="animate-spin" />
                  ) : (
                    <CheckCircle2 size={18} />
                  )}
                  <span>
                    {isSubmitting
                      ? 'Completing Sale...'
                      : `Complete Handcash Sale (${formatCurrency(cartTotal)})`}
                  </span>
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="rounded-xl bg-purple-50 border border-purple-200 p-4 space-y-4">
                  {/* Down Payment */}
                  <div>
                    <label className="block text-xs font-bold text-purple-900 mb-1.5">
                      Down Payment (Initial Cash)
                    </label>
                    <div className="grid grid-cols-3 gap-2 mb-2">
                      {DOWN_PAYMENT_PRESETS.map((pct) => {
                        const presetVal = Math.round(cartTotal * pct);
                        const isActive = cartTotal > 0 && resolvedDownPayment === presetVal;
                        return (
                          <button
                            key={pct}
                            type="button"
                            onClick={() => {
                              setDownPaymentInput(String(presetVal));
                              clearError('downPayment');
                            }}
                            className={`min-h-[38px] px-2 rounded-lg text-[11px] font-bold border transition-colors ${
                              isActive
                                ? 'bg-purple-600 text-white border-purple-600'
                                : 'bg-white text-purple-700 border-purple-200 hover:bg-purple-100'
                            }`}
                          >
                            {Math.round(pct * 100)}% ({formatCurrency(presetVal)})
                          </button>
                        );
                      })}
                    </div>
                    <input
                      type="number"
                      min={0}
                      max={cartTotal}
                      value={downPaymentInput}
                      onChange={(e) => {
                        setDownPaymentInput(e.target.value);
                        clearError('downPayment');
                      }}
                      placeholder={
                        cartTotal > 0
                          ? `Default 20%: ${formatCurrency(Math.round(cartTotal * 0.2))}`
                          : 'Enter down payment'
                      }
                      className={`w-full min-h-[44px] px-3 rounded-xl border text-sm bg-white text-gray-900 focus:outline-none focus:ring-2 ${
                        errors.downPayment
                          ? 'border-red-300 focus:border-red-500 focus:ring-red-500/15'
                          : 'border-purple-200 focus:border-purple-500 focus:ring-purple-500/15'
                      }`}
                    />
                    {errors.downPayment && (
                      <p className="text-xs text-red-600 mt-1">{errors.downPayment}</p>
                    )}
                  </div>

                  {/* Duration Tenure */}
                  <div>
                    <label className="block text-xs font-bold text-purple-900 mb-1.5">
                      Installment Duration (Tenure)
                    </label>
                    <div className="grid grid-cols-4 gap-2">
                      {TENURE_OPTIONS.map((months) => (
                        <button
                          key={months}
                          type="button"
                          onClick={() => setDurationMonths(months)}
                          className={`min-h-[40px] rounded-lg text-xs font-bold border transition-colors ${
                            durationMonths === months
                              ? 'bg-purple-600 text-white border-purple-600'
                              : 'bg-white text-purple-700 border-purple-200 hover:bg-purple-100'
                          }`}
                        >
                          {months} Mos
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Live Calculation Box */}
                  <div className="bg-white rounded-xl border border-purple-200 p-3 space-y-1.5 text-xs">
                    <div className="flex justify-between">
                      <span className="text-gray-600">Remaining to Finance</span>
                      <span className="font-bold text-gray-900">
                        {formatCurrency(financedBalance)}
                      </span>
                    </div>
                    <div className="flex justify-between items-center pt-1.5 border-t border-purple-100">
                      <span className="font-bold text-purple-900">Monthly EMI ({durationMonths} Mos)</span>
                      <span className="text-base font-black text-purple-700">
                        {formatCurrency(monthlyEmi)}/mo
                      </span>
                    </div>
                  </div>

                  {/* First Installment Due Date */}
                  <div>
                    <label className="block text-xs font-bold text-purple-900 mb-1">
                      First Installment Due Date
                    </label>
                    <div className="relative">
                      <Calendar size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-purple-400" />
                      <input
                        type="date"
                        value={firstDueDate}
                        onChange={(e) => {
                          setFirstDueDate(e.target.value);
                          clearError('firstDueDate');
                        }}
                        className={`w-full min-h-[44px] pl-9 pr-3 rounded-xl border text-sm bg-white text-gray-900 focus:outline-none focus:ring-2 ${
                          errors.firstDueDate
                            ? 'border-red-300 focus:border-red-500 focus:ring-red-500/15'
                            : 'border-purple-200 focus:border-purple-500 focus:ring-purple-500/15'
                        }`}
                      />
                    </div>
                    {errors.firstDueDate && (
                      <p className="text-xs text-red-600 mt-1">{errors.firstDueDate}</p>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleSubmitCheckout}
                  disabled={cart.length === 0 || isSubmitting}
                  className="w-full min-h-[48px] px-5 rounded-xl bg-purple-600 hover:bg-purple-700 disabled:bg-gray-300 disabled:cursor-not-allowed text-white font-bold text-sm flex items-center justify-center gap-2 transition-all shadow-sm active:scale-[0.99]"
                >
                  {isSubmitting ? (
                    <Loader2 size={18} className="animate-spin" />
                  ) : (
                    <ShieldCheck size={18} />
                  )}
                  <span>
                    {isSubmitting
                      ? 'Generating Agreement...'
                      : `Generate Installment Agreement (${formatCurrency(cartTotal)})`}
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Receipt Modal on Checkout Success */}
      {completedSale && (
        <ReceiptModal
          sale={completedSale}
          cashierName={user?.name}
          onClose={() => setCompletedSale(null)}
          onNewSale={() => {
            setCompletedSale(null);
            handleChangeMethod();
          }}
        />
      )}
    </div>
  );
};

export default SalesEntry;