/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { Search, RotateCcw, Edit2, AlertCircle, Eye, EyeOff, Plus, Save, CheckCircle2, XCircle } from 'lucide-react';
import { Product } from '../../types';
import { PRODUCTS } from '../../utils/data';
import { useToast } from '../Toast';

interface ProductsCatalogProps {
  products: Product[];
  onProductsChange: (updatedProducts: Product[]) => void;
}

const DEFAULT_CATEGORIES = [
  'Apparel',
  'Drinkware',
  'Bags & Pouches',
  'Wall & Displays',
  'Stationery',
  'Souvenirs & Gifts',
  'Photo & ID',
  'Print Services',
  'General Merchandise',
];

export const ProductsCatalog: React.FC<ProductsCatalogProps> = ({ products, onProductsChange }) => {
  const { toast } = useToast();
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [statusFilter, setStatusFilter] = useState<'all' | 'listed' | 'unlisted'>('all');

  // Modals state
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [editName, setEditName] = useState('');
  const [editCategory, setEditCategory] = useState('Apparel');
  const [editPrice, setEditPrice] = useState<number>(0);
  const [editUnit, setEditUnit] = useState('pc');
  const [editDescription, setEditDescription] = useState('');
  const [editImageUrl, setEditImageUrl] = useState('');

  const [showAddModal, setShowAddModal] = useState(false);
  const [showResetModal, setShowResetModal] = useState(false);

  // New Product form state
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState('Souvenirs & Gifts');
  const [newPrice, setNewPrice] = useState<number>(50);
  const [newUnit, setNewUnit] = useState('pc');
  const [newDescription, setNewDescription] = useState('');
  const [newImageUrl, setNewImageUrl] = useState('');

  const categories = ['All', ...Array.from(new Set([...DEFAULT_CATEGORIES, ...products.map(p => p.category)]))];

  const filteredProducts = products.filter(p => {
    const matchesSearch =
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      p.category.toLowerCase().includes(search.toLowerCase());
    const matchesCategory = selectedCategory === 'All' || p.category === selectedCategory;

    let matchesStatus = true;
    if (statusFilter === 'listed') matchesStatus = !p.isUnlisted;
    if (statusFilter === 'unlisted') matchesStatus = !!p.isUnlisted;

    return matchesSearch && matchesCategory && matchesStatus;
  });

  const handleToggleListing = (product: Product) => {
    const isUnlisting = !product.isUnlisted;
    const updated = products.map(p =>
      p.id === product.id ? { ...p, isUnlisted: isUnlisting } : p
    );
    onProductsChange(updated);
    if (isUnlisting) {
      toast.info(`Unlisted "${product.name}". Hidden from POS ordering terminal & storefront.`);
    } else {
      toast.success(`Listed "${product.name}". Active in POS ordering terminal & storefront.`);
    }
  };

  const handleEditClick = (p: Product) => {
    setEditingProduct(p);
    setEditName(p.name);
    setEditCategory(p.category);
    setEditPrice(p.basePrice);
    setEditUnit(p.unit || 'pc');
    setEditDescription(p.description || '');
    setEditImageUrl(p.imageUrl || '');
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProduct) return;

    if (!editName.trim()) {
      toast.error('Product name cannot be empty.');
      return;
    }

    if (editPrice < 0) {
      toast.error('Price cannot be negative.');
      return;
    }

    const updated = products.map(p =>
      p.id === editingProduct.id
        ? {
            ...p,
            name: editName.trim(),
            category: editCategory,
            basePrice: editPrice,
            unit: editUnit.trim() || 'pc',
            description: editDescription.trim(),
            imageUrl: editImageUrl.trim() || p.imageUrl || '/logo.png',
          }
        : p
    );

    onProductsChange(updated);
    toast.success(`Updated "${editName.trim()}" (₱${editPrice.toLocaleString()}).`);
    setEditingProduct(null);
  };

  const handleAddProduct = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) {
      toast.error('Product name is required.');
      return;
    }

    const newProd: Product = {
      id: `prod-${Date.now()}`,
      name: newName.trim(),
      category: newCategory,
      basePrice: newPrice,
      unit: newUnit.trim() || 'pc',
      description: newDescription.trim() || 'Custom JKM product',
      imageUrl: newImageUrl.trim() || '/logo.png',
      isUnlisted: false,
    };

    onProductsChange([...products, newProd]);
    toast.success(`Added "${newProd.name}" to POS product catalog!`);
    setShowAddModal(false);
    setNewName('');
    setNewDescription('');
    setNewImageUrl('');
    setNewUnit('pc');
    setNewPrice(50);
  };

  const confirmResetToDefaults = () => {
    const customOnly = products.filter(p => !PRODUCTS.some(def => def.id === p.id));
    onProductsChange([...PRODUCTS, ...customOnly]);
    localStorage.removeItem('jkm_products_v2');
    setShowResetModal(false);
    toast.success('Restored default JKM catalog items and prices.');
  };

  const listedCount = products.filter(p => !p.isUnlisted).length;
  const unlistedCount = products.filter(p => p.isUnlisted).length;

  return (
    <div className="space-y-6 text-slate-900">
      {/* Top Banner & Control Panel */}
      <div className="bg-white border border-slate-200 rounded-3xl p-6 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6 pb-4 border-b border-slate-100">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="text-[10px] font-mono tracking-widest text-[#0369A1] font-extrabold uppercase bg-[#E0F2FE] border border-sky-200 px-2.5 py-0.5 rounded-lg">
                POS &amp; Storefront Catalog
              </span>
            </div>
            <h3 className="font-display font-bold text-lg text-[#0F172A] tracking-tight">
              Product Catalog Manager
            </h3>
            <p className="text-xs text-slate-600 mt-1 max-w-2xl">
              Manage pricing, descriptions, categories, and visibility. Changes sync live to both the POS Terminal and Public Storefront.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowAddModal(true)}
              className="flex items-center gap-1.5 px-4 py-2.5 bg-[#0F172A] hover:bg-[#1E293B] text-white rounded-xl text-xs font-bold uppercase tracking-wider transition-all cursor-pointer shadow-xs"
            >
              <Plus className="w-4 h-4 text-[#38D4FC]" />
              Add Product
            </button>
            <button
              type="button"
              onClick={() => setShowResetModal(true)}
              className="flex items-center gap-1.5 px-3.5 py-2.5 bg-white hover:bg-[#E0F2FE] border border-slate-200 text-[#0F172A] rounded-xl text-xs font-bold transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5 text-[#0284C7]" />
              Restore Defaults
            </button>
          </div>
        </div>

        {/* Status Filter Badges */}
        <div className="flex flex-wrap gap-2 mb-4">
          <button
            type="button"
            onClick={() => setStatusFilter('all')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer tabular-nums ${
              statusFilter === 'all'
                ? 'bg-[#0F172A] text-white'
                : 'bg-slate-50 border border-slate-200 text-slate-700 hover:bg-[#E0F2FE]'
            }`}
          >
            All Products ({products.length})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('listed')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 tabular-nums ${
              statusFilter === 'listed'
                ? 'bg-emerald-700 text-white'
                : 'bg-emerald-50 border border-emerald-200 text-emerald-800 hover:bg-emerald-100'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            Listed / Active ({listedCount})
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('unlisted')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 tabular-nums ${
              statusFilter === 'unlisted'
                ? 'bg-[#FCC302] text-[#0F172A]'
                : 'bg-[#FEF9C3] border border-[#FCC302] text-[#0F172A] hover:bg-[#FCC302]/40'
            }`}
          >
            <EyeOff className="w-3.5 h-3.5" />
            Unlisted / Disabled ({unlistedCount})
          </button>
        </div>

        {/* Search & Category Filter */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="relative sm:col-span-2">
            <Search className="absolute left-3.5 top-3 w-4 h-4 text-slate-400" />
            <input
              type="text"
              placeholder="Search products by name or category..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-slate-50 border border-slate-200 pl-10 pr-4 py-2.5 rounded-xl text-xs focus:outline-none focus:bg-white focus:border-[#0284C7] font-semibold text-slate-900"
            />
          </div>
          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            className="bg-slate-50 border border-slate-200 px-4 py-2.5 rounded-xl text-xs focus:outline-none focus:bg-white focus:border-[#0284C7] font-semibold text-slate-900"
          >
            {categories.map(cat => (
              <option key={cat} value={cat}>{cat}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Products Grid */}
      <div className="bg-white border border-slate-200 rounded-3xl p-6 shadow-xs">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredProducts.map(product => {
            const isUnlisted = !!product.isUnlisted;
            const isDocOrPhoto = product.category === 'Print Services' || product.category === 'Photo & ID';
            const onlinePrice = isDocOrPhoto ? product.basePrice : Math.max(0, product.basePrice - 5);

            return (
              <div
                key={product.id}
                className={`border rounded-2xl p-4 transition-all flex flex-col justify-between ${
                  isUnlisted
                    ? 'border-[#FCC302] bg-[#FEF9C3]/60 opacity-90'
                    : 'border-slate-200 bg-slate-50/70 hover:bg-white'
                }`}
              >
                <div>
                  <div className="flex justify-between items-start gap-2 mb-3">
                    <span className="text-[9px] font-mono font-bold uppercase text-[#0369A1] bg-[#E0F2FE] border border-sky-200 px-2 py-0.5 rounded-md">
                      {product.category}
                    </span>

                    {isUnlisted ? (
                      <span className="text-[9px] font-mono font-bold uppercase text-[#0F172A] bg-[#FCC302] px-2 py-0.5 rounded-md flex items-center gap-1">
                        <EyeOff className="w-2.5 h-2.5" />
                        Unlisted
                      </span>
                    ) : (
                      <span className="text-[9px] font-mono font-bold uppercase text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-md flex items-center gap-1">
                        <CheckCircle2 className="w-2.5 h-2.5" />
                        Active
                      </span>
                    )}
                  </div>

                  <div className="flex items-start gap-3">
                    <img
                      src={product.imageUrl || '/logo.png'}
                      alt={product.name}
                      className="w-14 h-14 rounded-xl object-cover border border-slate-200 bg-white shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <h4 className="font-bold text-xs text-[#0F172A] line-clamp-2">
                        {product.name}
                      </h4>
                      <p className="text-[11px] text-slate-500 mt-1 line-clamp-2">
                        {product.description}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="border-t border-slate-200/80 pt-3 mt-4 flex items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[9px] font-bold text-slate-500 uppercase">POS:</span>
                      <span className="font-mono text-sm font-black text-[#0F172A] tabular-nums">
                        ₱{product.basePrice.toLocaleString()}
                      </span>
                      {product.unit && (
                        <span className="text-[10px] text-slate-500 font-mono">/{product.unit}</span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[9px] font-bold text-slate-500 uppercase">Online:</span>
                      <span className="font-mono text-xs font-bold text-emerald-700 tabular-nums">
                        ₱{onlinePrice.toLocaleString()}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleEditClick(product)}
                      className="p-2 bg-white hover:bg-[#E0F2FE] border border-slate-200 text-slate-700 hover:text-[#0369A1] rounded-xl transition-colors cursor-pointer flex items-center gap-1"
                      title="Edit Product Details"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleListing(product)}
                      className={`px-2.5 py-1.5 rounded-xl border text-[10px] font-bold uppercase tracking-wider transition-all cursor-pointer flex items-center gap-1 ${
                        isUnlisted
                          ? 'bg-emerald-700 hover:bg-emerald-800 text-white border-emerald-700'
                          : 'bg-[#FEF9C3] hover:bg-[#FCC302] text-[#0F172A] border-[#FCC302]'
                      }`}
                    >
                      {isUnlisted ? (
                        <>
                          <Eye className="w-3 h-3" />
                          List
                        </>
                      ) : (
                        <>
                          <EyeOff className="w-3 h-3" />
                          Unlist
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {filteredProducts.length === 0 && (
          <div className="text-center py-12">
            <AlertCircle className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            <p className="text-xs text-slate-500 font-bold">No products found matching your criteria.</p>
          </div>
        )}
      </div>

      {/* Edit Product Modal */}
      {editingProduct && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white border border-slate-200 rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <span className="text-[10px] font-mono font-bold text-[#0284C7] uppercase">{editingProduct.id}</span>
                <h4 className="font-display font-bold text-base text-[#0F172A]">Edit Product Details</h4>
              </div>
              <button
                type="button"
                onClick={() => setEditingProduct(null)}
                className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-3.5 text-xs">
              <div>
                <label className="block text-[10px] uppercase font-mono tracking-wider font-bold text-slate-500 mb-1">
                  Product Name
                </label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 px-3.5 py-2.5 rounded-xl text-xs focus:outline-none focus:bg-white focus:border-[#0284C7] font-semibold text-slate-900"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] uppercase font-mono tracking-wider font-bold text-slate-500 mb-1">
                    Category
                  </label>
                  <select
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 px-3 py-2.5 rounded-xl text-xs focus:outline-none focus:bg-white focus:border-[#0284C7] font-semibold text-slate-900"
                  >
                    {Array.from(new Set([...DEFAULT_CATEGORIES, editCategory])).map(cat => (
                      <option key={cat} value={cat}>{cat}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] uppercase font-mono tracking-wider font-bold text-slate-500 mb-1">
                    POS Base Price (₱)
                  </label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="0.01"
                    value={editPrice}
                    onChange={(e) => setEditPrice(Number(e.target.value) || 0)}
                    className="w-full bg-slate-50 border border-slate-200 px-3.5 py-2.5 rounded-xl text-xs focus:outline-none focus:bg-white focus:border-[#0284C7] font-mono font-bold text-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] uppercase font-mono tracking-wider font-bold text-slate-500 mb-1">
                    Unit Label
                  </label>
                  <input
                    type="text"
                    value={editUnit}
                    onChange={(e) => setEditUnit(e.target.value)}
                    placeholder="pc, sheet, sq.ft"
                    className="w-full bg-slate-50 border border-slate-200 px-3.5 py-2.5 rounded-xl text-xs focus:outline-none focus:bg-white focus:border-[#0284C7] font-semibold text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[10px] uppercase font-mono tracking-wider font-bold text-slate-500 mb-1">
                    Image Path / URL
                  </label>
                  <input
                    type="text"
                    value={editImageUrl}
                    onChange={(e) => setEditImageUrl(e.target.value)}
                    placeholder="/logo.png"
                    className="w-full bg-slate-50 border border-slate-200 px-3.5 py-2.5 rounded-xl text-xs focus:outline-none focus:bg-white focus:border-[#0284C7] font-mono text-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] uppercase font-mono tracking-wider font-bold text-slate-500 mb-1">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 p-3 rounded-xl text-xs focus:outline-none focus:bg-white focus:border-[#0284C7] text-slate-900"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingProduct(null)}
                  className="flex-1 bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 py-2.5 rounded-xl text-xs font-bold uppercase transition-colors cursor-pointer text-center"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 bg-[#0F172A] hover:bg-[#1E293B] text-white py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <Save className="w-4 h-4" />
                  Save Changes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Custom Product Modal */}
      {showAddModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white border border-slate-200 rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h4 className="font-display font-bold text-base text-[#0F172A]">Add New POS Product</h4>
                <p className="text-[11px] text-slate-500 mt-0.5">Syncs automatically to POS &amp; Online Catalog</p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAddProduct} className="space-y-3.5 text-xs">
              <div>
                <label className="block text-[10px] uppercase font-mono tracking-wider font-bold text-slate-500 mb-1">
                  Product Name
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Sublimation Keychains"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 px-4 py-2.5 rounded-xl text-xs font-semibold text-slate-900 focus:outline-none focus:bg-white focus:border-[#0284C7]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] uppercase font-mono tracking-wider font-bold text-slate-500 mb-1">
                    Category
                  </label>
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 px-3 py-2.5 rounded-xl text-xs font-semibold focus:outline-none focus:bg-white focus:border-[#0284C7] text-slate-900"
                  >
                    {DEFAULT_CATEGORIES.map(cat => (
                      <option key={cat} value={cat}>{cat}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] uppercase font-mono tracking-wider font-bold text-slate-500 mb-1">
                    POS Base Price (₱)
                  </label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="1"
                    value={newPrice}
                    onChange={(e) => setNewPrice(Number(e.target.value) || 0)}
                    className="w-full bg-slate-50 border border-slate-200 px-4 py-2.5 rounded-xl text-xs font-mono font-bold text-slate-900 focus:outline-none focus:bg-white focus:border-[#0284C7]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] uppercase font-mono tracking-wider font-bold text-slate-500 mb-1">
                    Unit Label
                  </label>
                  <input
                    type="text"
                    value={newUnit}
                    onChange={(e) => setNewUnit(e.target.value)}
                    placeholder="pc, sheet, sq.ft"
                    className="w-full bg-slate-50 border border-slate-200 px-3.5 py-2.5 rounded-xl text-xs font-semibold text-slate-900 focus:outline-none focus:bg-white focus:border-[#0284C7]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] uppercase font-mono tracking-wider font-bold text-slate-500 mb-1">
                    Image Path / URL
                  </label>
                  <input
                    type="text"
                    value={newImageUrl}
                    onChange={(e) => setNewImageUrl(e.target.value)}
                    placeholder="/logo.png"
                    className="w-full bg-slate-50 border border-slate-200 px-3.5 py-2.5 rounded-xl text-xs font-mono text-slate-900 focus:outline-none focus:bg-white focus:border-[#0284C7]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] uppercase font-mono tracking-wider font-bold text-slate-500 mb-1">
                  Description
                </label>
                <textarea
                  rows={2}
                  placeholder="Short description..."
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 p-3 rounded-xl text-xs text-slate-900 focus:outline-none focus:bg-white focus:border-[#0284C7]"
                />
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="flex-1 bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 py-2.5 rounded-xl text-xs font-bold uppercase transition-colors cursor-pointer text-center"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 bg-[#0F172A] hover:bg-[#1E293B] text-white py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer flex items-center justify-center gap-1"
                >
                  <Plus className="w-4 h-4 text-[#38D4FC]" />
                  Add Product
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Restore Defaults React Confirmation Modal */}
      {showResetModal && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 max-w-sm w-full shadow-2xl space-y-4">
            <h4 className="font-display font-bold text-base text-[#0F172A]">
              Restore Default Catalog Pricing?
            </h4>
            <p className="text-xs text-slate-600 leading-relaxed">
              This resets default JKM products (including Customized Umbrella) back to their standard catalog pricing and active status while preserving any custom products you added.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowResetModal(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmResetToDefaults}
                className="px-4 py-2 rounded-xl bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs font-bold cursor-pointer"
              >
                Restore Defaults
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
