import React, { useState, useMemo, useEffect } from 'react';
import { useData, getProductKey } from '../context/DataContext';
import { Product } from '../types';
import Pagination from '../components/Pagination';
import { Plus, Search, Filter, Tag, DollarSign, Box, Layers, Smartphone, ChevronDown, Trash2, CheckCircle, AlertTriangle, AlertCircle } from 'lucide-react';

// Custom Dropdown Component with Delete capability
const CustomDropdown = ({ 
  options, 
  value, 
  onChange, 
  onDelete, 
  placeholder,
  icon: Icon
}: {
  options: string[], 
  value: string, 
  onChange: (val: string) => void, 
  onDelete: (val: string) => void,
  placeholder: string,
  icon: React.ElementType
}) => {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div className="relative">
      <div className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none z-10">
        <Icon size={16} />
      </div>
      
      <div 
        onClick={() => setIsOpen(!isOpen)} 
        className="w-full pl-10 pr-10 py-2 border border-gray-300 rounded-lg bg-white text-gray-900 cursor-pointer min-h-[42px] flex items-center shadow-sm hover:border-blue-400 transition-colors"
      >
        {value ? (
          <span>{value}</span>
        ) : (
          <span className="text-gray-400">{placeholder}</span>
        )}
      </div>

      <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-gray-400">
        <ChevronDown size={16} />
      </div>

      {isOpen && (
        <>
          <div className="fixed inset-0 z-30" onClick={() => setIsOpen(false)} />
          <div className="absolute z-40 w-full mt-1 bg-white border border-gray-200 rounded-lg shadow-xl max-h-60 overflow-y-auto animate-in fade-in zoom-in-95 duration-100">
            {options.length === 0 ? (
              <div className="p-3 text-gray-500 text-sm text-center">No options available</div>
            ) : (
              options.map(option => (
                <div key={option} className="flex justify-between items-center px-3 py-2 hover:bg-gray-50 group border-b border-gray-50 last:border-0">
                  <span 
                    className="flex-1 cursor-pointer text-gray-700 font-medium" 
                    onClick={() => {
                      onChange(option);
                      setIsOpen(false);
                    }}
                  >
                    {option}
                  </span>
                  <button 
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDelete(option);
                      // If the deleted option was selected, clear selection
                      if (value === option) onChange('');
                    }}
                    className="text-gray-300 hover:text-red-500 hover:bg-red-50 p-1.5 rounded-md transition-all"
                    title="Delete option"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))
            )}
          </div>
        </>
      )}
    </div>
  );
};

const Products = () => {
  const { 
    products, 
    addProduct, 
    updateProduct,
    deleteProduct,
    categories, 
    brands, 
    models, 
    removeCategory, 
    removeBrand, 
    removeModel 
  } = useData();

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [isModalOpen, setIsModalOpen] = useState(false);
  
  // Notification State
  const [notification, setNotification] = useState<{show: boolean, message: string}>({ show: false, message: '' });

  // Delete Confirmation State
  const [deleteId, setDeleteId] = useState<string | null>(null);

  // Form State
  const [formData, setFormData] = useState<Partial<Product>>({
    category: '',
    brand: '',
    modelName: '',
    price: 0,
    quantity: 0
  });

  const [editingId, setEditingId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // UI State for toggling "Add New" inputs
  const [isCustomCategory, setIsCustomCategory] = useState(false);
  const [isCustomBrand, setIsCustomBrand] = useState(false);
  const [isCustomModel, setIsCustomModel] = useState(false);

  // Detect duplicate product for current form inputs
  const duplicateMatch = useMemo(() => {
    const cat = (formData.category || '').trim();
    const br = (formData.brand || '').trim();
    const mod = (formData.modelName || '').trim();
    if (!cat || !br || !mod) return undefined;

    const targetKey = getProductKey(cat, br, mod);
    if (editingId) {
      const current = products.find(p => p.id === editingId);
      if (current && getProductKey(current.category, current.brand, current.modelName) === targetKey) {
        return undefined;
      }
    }

    const matches = products.filter(
      p => p.id !== editingId && getProductKey(p.category, p.brand, p.modelName) === targetKey
    );
    if (matches.length === 0) return undefined;
    return matches.find(m => m.quantity > 0) || matches[0];
  }, [formData.category, formData.brand, formData.modelName, editingId, products]);

  // Derived options for the form
  const formBrands = useMemo(() => {
    // If no category selected, show all brands
    if (!formData.category) return brands;

    // Filter products by selected category
    const relevantProducts = products.filter(p => p.category === formData.category);
    
    // If this category has existing products, filter brands to only those used in this category
    if (relevantProducts.length > 0) {
       const brandSet = new Set<string>();
       relevantProducts.forEach(p => brandSet.add(p.brand));
       return Array.from(brandSet).sort();
    }
    
    // If category is new (no products yet), show all brands to allow reuse
    return brands;
  }, [formData.category, products, brands]);

  const formModels = useMemo(() => {
     // If no category/brand selected, show all models
     if (!formData.category && !formData.brand) return models;

     // Filter products based on current selection
     const relevantProducts = products.filter(p => {
         const catMatch = !formData.category || p.category === formData.category;
         const brandMatch = !formData.brand || p.brand === formData.brand;
         return catMatch && brandMatch;
     });

     // If combinations exist, show specific models
     if (relevantProducts.length > 0) {
         const modelSet = new Set<string>();
         relevantProducts.forEach(p => modelSet.add(p.modelName));
         return Array.from(modelSet).sort();
     }

     // If new combination, show all models (or could be empty, but showing all allows reuse if needed)
     return models;
  }, [formData.category, formData.brand, products, models]);


  const showToast = (message: string) => {
    setNotification({ show: true, message });
    setTimeout(() => setNotification({ show: false, message: '' }), 3000);
  };

  const handleDeleteConfirm = () => {
    if (deleteId) {
      deleteProduct(deleteId);
      setDeleteId(null);
      showToast('Product deleted successfully');
    }
  };

  const openModal = (product?: Product) => {
    setFormError('');
    if (product) {
        setEditingId(product.id);
        setFormData({
            category: product.category,
            brand: product.brand,
            modelName: product.modelName,
            price: product.price,
            quantity: product.quantity
        });
        // Check if values exist in lists to toggle custom mode
        setIsCustomCategory(!categories.includes(product.category));
        setIsCustomBrand(!brands.includes(product.brand));
        setIsCustomModel(!models.includes(product.modelName));
    } else {
        setEditingId(null);
        // Better default initialization
        setFormData({
            category: categories[0] || '',
            brand: '', // Start empty to force user to pick/type relevant brand
            modelName: '', 
            price: 0,
            quantity: 0
        });
        setIsCustomCategory(false);
        setIsCustomBrand(false);
        setIsCustomModel(false);
    }
    setIsModalOpen(true);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormError('');
    setFormData(prev => ({
      ...prev,
      [name]: name === 'price' || name === 'quantity' ? Number(value) : value
    }));
  };

  const handleAddStockToExisting = async () => {
    if (!duplicateMatch || isSubmitting) return;
    const addedQty = Math.max(0, Number(formData.quantity) || 0);
    const enteredPrice = Number(formData.price) || 0;
    const updatedProduct: Product = {
      ...duplicateMatch,
      quantity: duplicateMatch.quantity + addedQty,
      price: enteredPrice > 0 ? enteredPrice : duplicateMatch.price
    };

    setIsSubmitting(true);
    setFormError('');
    const result = await updateProduct(updatedProduct);
    setIsSubmitting(false);

    if (result.success) {
      setIsModalOpen(false);
      showToast(`Added ${addedQty} stock to existing "${duplicateMatch.modelName}" (Total: ${updatedProduct.quantity})!`);
    } else {
      setFormError(result.error || 'Failed to update existing product.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const cat = (formData.category || '').trim();
    const br = (formData.brand || '').trim();
    const mod = (formData.modelName || '').trim();

    if (!cat || !br || !mod) {
      setFormError('Category, Brand, and Model Name are required.');
      return;
    }

    if (duplicateMatch) {
      setFormError(`"${duplicateMatch.brand} ${duplicateMatch.modelName}" already exists in "${duplicateMatch.category}". Duplicate products are not allowed.`);
      return;
    }

    if (formData.price !== undefined) {
      setIsSubmitting(true);
      setFormError('');
      if (editingId) {
          const updatedProduct: Product = {
            id: editingId,
            category: cat,
            brand: br,
            modelName: mod,
            price: Number(formData.price) || 0,
            quantity: Number(formData.quantity) || 0,
            description: ''
          };
          const result = await updateProduct(updatedProduct);
          setIsSubmitting(false);
          if (result.success) {
            setIsModalOpen(false);
            showToast('Product updated successfully!');
          } else {
            setFormError(result.error || 'Failed to update product.');
          }
      } else {
          const product: Product = {
            id: Date.now().toString(),
            category: cat,
            brand: br,
            modelName: mod,
            price: Number(formData.price) || 0,
            quantity: Number(formData.quantity) || 0,
            description: ''
          };
          const result = await addProduct(product);
          setIsSubmitting(false);
          if (result.success) {
            setIsModalOpen(false);
            showToast(`Product added successfully under "${cat}"!`);
          } else {
            setFormError(result.error || 'Failed to add product.');
          }
      }
    }
  };

  const filteredProducts = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    const selCat = selectedCategory.trim().toLowerCase();

    return products
      .filter(product => {
        const pCat = (product.category || '').trim().toLowerCase();
        const pBrand = (product.brand || '').trim().toLowerCase();
        const pModel = (product.modelName || '').trim().toLowerCase();

        const matchesSearch = !term || pModel.includes(term) || pBrand.includes(term) || pCat.includes(term);
        const matchesCategory = selCat === 'all' || pCat === selCat;

        return matchesSearch && matchesCategory;
      })
      .sort((a, b) => {
        const aInStock = a.quantity > 0 ? 0 : 1;
        const bInStock = b.quantity > 0 ? 0 : 1;
        return aInStock - bInStock;
      });
  }, [products, searchTerm, selectedCategory]);

  // Pagination State
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(12);

  // Reset page when search or category filter changes
  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, selectedCategory]);

  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / itemsPerPage));

  // Products slice for the current page
  const paginatedProducts = useMemo(() => {
    const startIndex = (currentPage - 1) * itemsPerPage;
    return filteredProducts.slice(startIndex, startIndex + itemsPerPage);
  }, [filteredProducts, currentPage, itemsPerPage]);

  const handlePageChange = (page: number) => {
    setCurrentPage(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className="space-y-6 relative">
      
      {/* Toast Notification */}
      {notification.show && (
        <div className="fixed top-6 right-6 z-50 animate-in fade-in slide-in-from-top-5 duration-300">
          <div className="bg-green-600 text-white px-6 py-3 rounded-lg shadow-lg flex items-center gap-3">
            <CheckCircle size={20} />
            <span className="font-medium">{notification.message}</span>
          </div>
        </div>
      )}

      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h2 className="text-2xl font-bold text-gray-800">Product Management</h2>
          <p className="text-gray-500 text-sm">Add, edit and organize your product catalog.</p>
        </div>
        <button 
          onClick={() => openModal()}
          className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg flex items-center gap-2 transition-colors shadow-md shadow-blue-500/20"
        >
          <Plus size={20} />
          Add Product
        </button>
      </div>

      {/* Controls */}
      <div className="bg-white p-4 rounded-xl shadow-sm border border-gray-100 flex flex-col md:flex-row gap-4 items-center">
        <div className="relative flex-1 w-full">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" size={20} />
          <input 
            type="text" 
            placeholder="Search by product name, brand, or category..." 
            className="w-full pl-10 pr-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 bg-white text-gray-900 placeholder-gray-500"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
        <div className="flex items-center gap-2 w-full md:w-72">
          <Filter size={20} className="text-gray-500 shrink-0" />
          <select 
            className="w-full border border-gray-200 rounded-lg p-2 focus:outline-none focus:border-blue-500 bg-white text-gray-900 font-medium"
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
          >
            <option value="All">All Categories ({categories.length})</option>
            {categories.map(cat => (
              <option key={cat} value={cat}>{cat}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Product Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {paginatedProducts.map(product => (
          <div key={product.id} className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden hover:shadow-md transition-shadow group flex flex-col">
            <div className="h-32 bg-gray-50 flex items-center justify-center border-b border-gray-100 relative group-hover:bg-blue-50/50 transition-colors">
              {/* Centered Brand Name */}
              <h2 className="text-2xl font-black text-gray-300 group-hover:text-blue-600 transition-colors uppercase tracking-wide select-none px-4 text-center truncate">
                {product.brand}
              </h2>
              
              {/* Delete Icon */}
              <button 
                onClick={(e) => {
                  e.stopPropagation();
                  setDeleteId(product.id);
                }}
                className="absolute top-3 right-3 p-2 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-full transition-all"
                title="Delete Product"
              >
                <Trash2 size={18} />
              </button>
            </div>
            
            <div className="p-5 flex-1 flex flex-col justify-between">
              <div>
                <div className="flex justify-between items-start mb-2">
                  <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-600">
                    {product.category}
                  </span>
                  <span className="font-bold text-gray-900">৳{product.price.toLocaleString()}</span>
                </div>
                <h3 className="font-bold text-gray-800 text-lg mb-1">{product.modelName}</h3>
              </div>
              
              <div className="flex items-center justify-between pt-4 mt-4 border-t border-gray-100">
                <span className="text-sm text-gray-600">Stock: <span className="font-medium text-gray-900">{product.quantity}</span></span>
                <button 
                  onClick={() => openModal(product)}
                  className="text-sm text-blue-600 font-medium hover:underline"
                >
                  Edit Details
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Pagination component with page numbers 1, 2, 3... */}
      {filteredProducts.length > 0 && (
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 p-2">
          <Pagination
            currentPage={currentPage}
            totalPages={totalPages}
            totalItems={filteredProducts.length}
            itemsPerPage={itemsPerPage}
            onPageChange={handlePageChange}
            onItemsPerPageChange={(size) => {
              setItemsPerPage(size);
              setCurrentPage(1);
            }}
            pageSizeOptions={[12, 24, 48, 96]}
            itemLabel="products"
          />
        </div>
      )}

      {filteredProducts.length === 0 && (
        <div className="text-center py-12 text-gray-500 bg-white rounded-xl border border-dashed border-gray-300">
          <Box size={48} className="mx-auto mb-3 opacity-50" />
          <p>No products found matching your criteria.</p>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteId && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-sm overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div className="p-6 text-center">
              <div className="w-12 h-12 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4 text-red-600">
                <AlertTriangle size={24} />
              </div>
              <h3 className="text-lg font-bold text-gray-900 mb-2">Delete Product?</h3>
              <p className="text-gray-500 mb-6 text-sm">
                Are you sure you want to delete this product? This action cannot be undone.
              </p>
              <div className="flex gap-3">
                <button 
                  onClick={() => setDeleteId(null)}
                  className="flex-1 px-4 py-2 text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg font-medium transition-colors"
                >
                  Cancel
                </button>
                <button 
                  onClick={handleDeleteConfirm}
                  className="flex-1 px-4 py-2 text-white bg-red-600 hover:bg-red-700 rounded-lg font-medium transition-colors shadow-lg shadow-red-500/30"
                >
                  Delete
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add/Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-md overflow-hidden max-h-[90vh] overflow-y-auto">
            <div className="p-6 border-b border-gray-100 flex justify-between items-center bg-white sticky top-0 z-10">
              <h3 className="text-xl font-bold text-gray-800">{editingId ? 'Edit Product' : 'Add New Product'}</h3>
              <button onClick={() => setIsModalOpen(false)} className="text-gray-400 hover:text-gray-600">
                <span className="text-2xl">&times;</span>
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-6 space-y-5">
              
              {/* Category Field */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Category</label>
                {isCustomCategory ? (
                   <div className="relative">
                    <Tag className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" size={16} />
                    <input
                      type="text"
                      name="category"
                      required
                      value={formData.category}
                      onChange={handleInputChange}
                      className="w-full pl-10 pr-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 bg-white text-gray-900"
                      placeholder="Enter new category name"
                      autoFocus
                    />
                  </div>
                ) : (
                  <CustomDropdown 
                    options={categories}
                    value={formData.category || ''}
                    onChange={(val) => setFormData(prev => ({...prev, category: val}))}
                    onDelete={removeCategory}
                    placeholder="Select Category"
                    icon={Tag}
                  />
                )}
                <button 
                  type="button" 
                  onClick={() => {
                    setIsCustomCategory(!isCustomCategory);
                    if (!isCustomCategory) setFormData(prev => ({...prev, category: ''}));
                  }}
                  className="text-xs text-blue-600 font-medium mt-1.5 hover:underline flex items-center gap-1"
                >
                  {isCustomCategory ? "Select existing category" : "+ Add new category"}
                </button>
              </div>

              {/* Brand Field */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Brand Name</label>
                {isCustomBrand ? (
                   <div className="relative">
                    <Layers className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" size={16} />
                    <input
                      type="text"
                      name="brand"
                      required
                      value={formData.brand}
                      onChange={handleInputChange}
                      className="w-full pl-10 pr-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 bg-white text-gray-900"
                      placeholder="Enter new brand name"
                      autoFocus
                    />
                  </div>
                ) : (
                  <CustomDropdown 
                    options={formBrands}
                    value={formData.brand || ''}
                    onChange={(val) => setFormData(prev => ({...prev, brand: val}))}
                    onDelete={removeBrand}
                    placeholder="Select Brand"
                    icon={Layers}
                  />
                )}
                <button 
                  type="button" 
                  onClick={() => {
                    setIsCustomBrand(!isCustomBrand);
                    if (!isCustomBrand) setFormData(prev => ({...prev, brand: ''}));
                  }}
                  className="text-xs text-blue-600 font-medium mt-1.5 hover:underline flex items-center gap-1"
                >
                  {isCustomBrand ? "Select existing brand" : "+ Add new brand"}
                </button>
              </div>

              {/* Model Field */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Model Name</label>
                {isCustomModel ? (
                   <div className="relative">
                    <Smartphone className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" size={16} />
                    <input
                      type="text"
                      name="modelName"
                      required
                      value={formData.modelName}
                      onChange={handleInputChange}
                      className="w-full pl-10 pr-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 bg-white text-gray-900"
                      placeholder="Enter new model name"
                      autoFocus
                    />
                  </div>
                ) : (
                  <CustomDropdown 
                    options={formModels}
                    value={formData.modelName || ''}
                    onChange={(val) => setFormData(prev => ({...prev, modelName: val}))}
                    onDelete={removeModel}
                    placeholder="Select Model"
                    icon={Smartphone}
                  />
                )}
                <button 
                  type="button" 
                  onClick={() => {
                    setIsCustomModel(!isCustomModel);
                    if (!isCustomModel) setFormData(prev => ({...prev, modelName: ''}));
                  }}
                  className="text-xs text-blue-600 font-medium mt-1.5 hover:underline flex items-center gap-1"
                >
                  {isCustomModel ? "Select existing model" : "+ Add new model"}
                </button>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Price (৳)</label>
                  <div className="relative">
                    <DollarSign className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" size={16} />
                    <input
                      type="number"
                      name="price"
                      required
                      min="0"
                      value={formData.price}
                      onChange={handleInputChange}
                      className="w-full pl-8 pr-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 bg-white text-gray-900"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Quantity</label>
                  <div className="relative">
                    <Box className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" size={16} />
                    <input
                      type="number"
                      name="quantity"
                      required
                      min="0"
                      value={formData.quantity}
                      onChange={handleInputChange}
                      className="w-full pl-8 pr-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 bg-white text-gray-900"
                    />
                  </div>
                </div>
              </div>

              {/* Duplicate Product Warning & Quick Actions */}
              {duplicateMatch && (
                <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-lg text-sm space-y-2.5">
                  <div className="flex items-start gap-2 text-amber-800">
                    <AlertTriangle size={18} className="shrink-0 mt-0.5 text-amber-600" />
                    <div>
                      <p className="font-semibold">Product already exists</p>
                      <p className="text-xs text-amber-700 mt-0.5">
                        <span className="font-medium">{duplicateMatch.brand} {duplicateMatch.modelName}</span> ({duplicateMatch.category}) is already in your catalog with Stock: <span className="font-bold">{duplicateMatch.quantity}</span> and Price: <span className="font-bold">৳{duplicateMatch.price.toLocaleString()}</span>.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => openModal(duplicateMatch)}
                      className="px-3 py-1.5 bg-white border border-amber-300 text-amber-800 hover:bg-amber-100 rounded-md text-xs font-semibold transition-colors"
                    >
                      Edit Existing Product
                    </button>
                    {!editingId && (Number(formData.quantity) || 0) > 0 && (
                      <button
                        type="button"
                        disabled={isSubmitting}
                        onClick={handleAddStockToExisting}
                        className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 disabled:bg-amber-400 text-white rounded-md text-xs font-semibold transition-colors"
                      >
                        {isSubmitting ? 'Updating...' : `Add +${Number(formData.quantity)} Stock to Existing`}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {formError && !duplicateMatch && (
                <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-lg flex items-center gap-2">
                  <AlertCircle size={16} className="shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="pt-4 flex gap-3">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  disabled={isSubmitting}
                  className="flex-1 px-4 py-2 text-gray-700 bg-gray-100 hover:bg-gray-200 disabled:opacity-50 rounded-lg font-medium transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting || Boolean(duplicateMatch)}
                  className="flex-1 px-4 py-2 text-white bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 disabled:cursor-not-allowed rounded-lg font-medium transition-colors shadow-lg shadow-blue-500/30"
                >
                  {isSubmitting ? 'Saving...' : (editingId ? 'Save Changes' : 'Add Product')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Products;