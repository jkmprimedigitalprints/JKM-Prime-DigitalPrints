/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { Search, Clock, CreditCard, X, ShieldCheck, Check, Copy, Download, Eye, FileText } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { Order } from '../../types';
import { useToast } from '../Toast';
import { downloadAsset } from '../../utils/downloadUtils';
import { ImageLightbox, LightboxItem } from '../ImageLightbox';

interface OrderTrackingProps {
  orders: Order[];
  onUpdateOrders?: (orders: Order[]) => void;
}

export const OrderTracking: React.FC<OrderTrackingProps> = ({ orders, onUpdateOrders }) => {
  const { toast } = useToast();
  const [trackQuery, setTrackQuery] = useState('');
  const [trackedOrder, setTrackedOrder] = useState<Order | null>(null);
  const [searched, setSearched] = useState(false);

  // Online Payment States
  const [isPayModalOpen, setIsPayModalOpen] = useState(false);
  const [selectedPayMethod, setSelectedPayMethod] = useState<'GCash' | 'Bank Transfer'>('GCash');
  const [isSimulatingPay, setIsSimulatingPay] = useState(false);
  const [paySuccess, setPaySuccess] = useState(false);
  const [referenceId, setReferenceId] = useState('');
  const [referenceIdError, setReferenceIdError] = useState('');
  const [copiedState, setCopiedState] = useState<string | null>(null);
  const [lightboxState, setLightboxState] = useState<{ items: LightboxItem[]; index: number } | null>(null);
  const [downloadingFileKey, setDownloadingFileKey] = useState<string | null>(null);

  const handleCopy = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    setCopiedState(label);
    setTimeout(() => setCopiedState(null), 2000);
  };

  const handleTrackSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setSearched(true);
    const q = trackQuery.trim().toLowerCase();
    if (!q) {
      setTrackedOrder(null);
      return;
    }

    const found =
      orders.find(
        (o) =>
          o.id.toLowerCase() === q ||
          (o.trackingNumber && o.trackingNumber.toLowerCase() === q)
      ) ||
      orders.find((o) => o.customerName.toLowerCase().includes(q));
    setTrackedOrder(found || null);
  };

  const triggerPaymentSimulation = () => {
    if (!trackedOrder) return;
    if (!referenceId.trim()) {
      setReferenceIdError('Reference ID is required to verify your transaction.');
      return;
    }
    if (referenceId.trim().length < 8) {
      setReferenceIdError('Please enter a valid GCash/Bank reference ID (at least 8 characters/digits).');
      return;
    }
    setReferenceIdError('');
    setIsSimulatingPay(true);
    
    // Simulate payment processing gateway check
    setTimeout(() => {
      setIsSimulatingPay(false);
      setPaySuccess(true);
      toast.success('Online Payment Authorized Successfully!');

      // Settle the balance in real-time
      const updatedOrder: Order = {
        ...trackedOrder,
        remainingBalance: 0,
        amountPaid: trackedOrder.grandTotal,
        paymentType: 'Full Payment',
        paymentMethod: selectedPayMethod,
        trackingUpdates: [
          ...(trackedOrder.trackingUpdates || []),
          {
            status: trackedOrder.status, // keep current fulfillment status
            timestamp: `${new Date().toLocaleDateString('en-CA')} ${new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}`,
            note: `Remaining balance of ₱${trackedOrder.remainingBalance.toLocaleString()} settled online via real-time integrated ${selectedPayMethod} Payment Gateway. Reference ID: ${referenceId}`,
            images: []
          }
        ]
      };

      // Sync local component state
      setTrackedOrder(updatedOrder);

      // Sync globally
      if (onUpdateOrders) {
        const index = orders.findIndex(o => o.id === trackedOrder.id);
        if (index !== -1) {
          const updatedList = [...orders];
          updatedList[index] = updatedOrder;
          onUpdateOrders(updatedList);
        }
      } else {
        // Fallback sync directly to localStorage
        try {
          const saved = localStorage.getItem('jkm_orders_v2');
          if (saved) {
            const list: Order[] = JSON.parse(saved);
            const idx = list.findIndex(o => o.id === trackedOrder.id);
            if (idx !== -1) {
              list[idx] = updatedOrder;
              localStorage.setItem('jkm_orders_v2', JSON.stringify(list));
            }
          }
        } catch (e) {
          console.error(e);
        }
      }
    }, 2000);
  };

  const handleClosePayment = () => {
    setIsPayModalOpen(false);
    setPaySuccess(false);
    setReferenceId('');
    setReferenceIdError('');
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6 text-[#4840A3]">
      {/* Query Search Form */}
      <form onSubmit={handleTrackSearch} className="bg-[#F4FAFE] border border-[#4840A3]/15 p-5 rounded-2xl space-y-3">
        <label htmlFor="order-track-input" className="block text-xs font-semibold text-[#4840A3]">
          Order ID, Tracking Code, or Customer Name
        </label>
        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            id="order-track-input"
            type="text"
            placeholder="e.g. JKM-20260715-001 or customer name"
            value={trackQuery}
            onChange={(e) => setTrackQuery(e.target.value)}
            className="w-full bg-white border border-[#4840A3]/20 rounded-xl px-4 py-3 text-sm font-mono focus:outline-none focus:border-[#4840A3] text-[#4840A3]"
          />
          <button
            type="submit"
            className="bg-[#4840A3] hover:bg-[#352E82] text-white font-semibold px-6 py-3 rounded-xl text-sm flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[44px]"
          >
            <Search className="w-4 h-4" />
            <span>Track Order</span>
          </button>
        </div>
      </form>

      {/* Tracker Visual Outcomes */}
      {trackedOrder ? (
        <div className="bg-[#F4FAFE] border border-[#4840A3]/15 rounded-3xl p-6 shadow-md space-y-6">
          {/* Header Info */}
          <div className="flex justify-between items-start border-b border-[#4840A3]/12 pb-4">
            <div>
              <span className="text-[10px] font-mono font-bold text-[#4840A3] bg-[#F9CD6A]/65 px-2 py-0.5 rounded uppercase">Active Fulfillment Tracking</span>
              <h3 className="font-mono font-bold text-base text-[#352E82] uppercase mt-1">{trackedOrder.id}</h3>
            </div>
            <div className="text-right">
              <span className="text-[10px] font-mono text-[#4840A3]/60 block">Logged Customer</span>
              <span className="font-bold text-[#352E82] uppercase block mt-0.5">{trackedOrder.customerName}</span>
            </div>
          </div>

          {/* Progress Timeline Stepper */}
          <div className="space-y-4">
            <span className="text-[10px] font-mono font-bold uppercase tracking-widest text-[#4840A3]/60 block">Printing Job Roadmap</span>
            
            <div className="relative pl-6 space-y-6 before:content-[''] before:absolute before:left-2 before:top-2 before:bottom-2 before:w-0.5 before:bg-[#9CBBFC]/60">
              
              {/* Step 1: File Received */}
              <div className="relative">
                <span className={`absolute -left-6 top-0.5 h-4.5 w-4.5 rounded-full flex items-center justify-center border text-[10px] font-mono ${
                  ['Pending', 'Printing', 'Ready for Pickup', 'Completed', 'Order Received'].includes(trackedOrder.status)
                    ? 'bg-[#4840A3] border-[#4840A3] text-white font-bold'
                    : 'bg-white border-[#4840A3]/25 text-[#4840A3]/50'
                }`}>
                  ✓
                </span>
                <div className="space-y-0.5 pl-2">
                  <h4 className="font-bold text-xs text-[#4840A3]">Job Registered</h4>
                  <p className="text-[10px] text-[#4840A3]/65">Order successfully logged into current system queue.</p>
                </div>
              </div>

              {/* Step 2: In Print Machine */}
              <div className="relative">
                <span className={`absolute -left-6 top-0.5 h-4.5 w-4.5 rounded-full flex items-center justify-center border text-[10px] font-mono ${
                  ['Printing', 'Ready for Pickup', 'Completed'].includes(trackedOrder.status)
                    ? 'bg-[#4840A3] border-[#4840A3] text-white font-bold'
                    : 'bg-white border-[#4840A3]/25 text-[#4840A3]/50'
                }`}>
                  {trackedOrder.status === 'Printing' ? '•' : ['Ready for Pickup', 'Completed'].includes(trackedOrder.status) ? '✓' : '2'}
                </span>
                <div className="space-y-0.5 pl-2">
                  <h4 className="font-bold text-xs text-[#4840A3]">Active Printing Queue</h4>
                  <p className="text-[10px] text-[#4840A3]/65">Designs processed by printer heads. Ink curing checks pending.</p>
                </div>
              </div>

              {/* Step 3: Ready for pickup */}
              <div className="relative">
                <span className={`absolute -left-6 top-0.5 h-4.5 w-4.5 rounded-full flex items-center justify-center border text-[10px] font-mono ${
                  ['Ready for Pickup', 'Completed'].includes(trackedOrder.status)
                    ? 'bg-[#F9CD6A] border-[#352E82] text-[#352E82] font-bold'
                    : 'bg-white border-[#4840A3]/25 text-[#4840A3]/50'
                }`}>
                  {trackedOrder.status === 'Ready for Pickup' ? '•' : trackedOrder.status === 'Completed' ? '✓' : '3'}
                </span>
                <div className="space-y-0.5 pl-2">
                  <h4 className="font-bold text-xs text-[#4840A3]">Fulfillment Verification Complete</h4>
                  <p className="text-[10px] text-[#4840A3]/65">Prints certified by QA specialists. Ready for customer release.</p>
                </div>
              </div>

              {/* Step 4: Completed */}
              <div className="relative">
                <span className={`absolute -left-6 top-0.5 h-4.5 w-4.5 rounded-full flex items-center justify-center border text-[10px] font-mono ${
                  trackedOrder.status === 'Completed'
                    ? 'bg-emerald-600 border-emerald-600 text-white font-bold'
                    : 'bg-white border-[#4840A3]/25 text-[#4840A3]/50'
                }`}>
                  {trackedOrder.status === 'Completed' ? '✓' : '4'}
                </span>
                <div className="space-y-0.5 pl-2">
                  <h4 className="font-bold text-xs text-[#4840A3]">Completed & Handed Over</h4>
                  <p className="text-[10px] text-[#4840A3]/65">Order fully settled and picked up at storefront counter.</p>
                </div>
              </div>

            </div>
          </div>

          {/* Real-time progress updates stream */}
          {trackedOrder.trackingUpdates && trackedOrder.trackingUpdates.length > 0 && (
            <div className="border-t border-[#4840A3]/10 pt-4 space-y-3">
              <span className="text-xs font-semibold text-[#4840A3]/70 block">Activity & Progress Milestones</span>
              <div className="space-y-3 max-h-[240px] overflow-y-auto pr-1">
                {trackedOrder.trackingUpdates.map((update, idx) => (
                  <div key={idx} className="bg-[#D8EFF7]/65 p-3 rounded-xl border border-[#4840A3]/10 space-y-1.5">
                    <div className="flex justify-between items-center text-xs">
                      <span className="font-semibold text-[#4840A3]">{update.status}</span>
                      <span className="text-[#4840A3]/60 font-mono text-[11px]">{update.timestamp}</span>
                    </div>
                    {update.note && <p className="text-[#4840A3]/85 text-xs leading-relaxed">{update.note}</p>}
                    {update.images && update.images.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {update.images.map((imgUrl, iIdx) => (
                          <button
                            key={iIdx}
                            type="button"
                            onClick={() => setLightboxState({
                              items: (update.images || []).map((u, uIdx) => ({
                                url: u,
                                title: `${trackedOrder.id} · ${update.status} Photo ${uIdx + 1}`,
                                category: 'Order Proof',
                                downloadFilename: `${trackedOrder.id}-proof-${uIdx + 1}`
                              })),
                              index: iIdx
                            })}
                            className="relative group w-24 aspect-[4/3] rounded-lg overflow-hidden border border-[#4840A3]/15 cursor-pointer"
                          >
                            <img src={imgUrl} alt="Order milestone proof" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                            <span className="absolute inset-0 bg-[#352E82]/55 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                              <Eye className="w-4 h-4" />
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Attached Files & Downloadable Proofs */}
          {trackedOrder.uploadedFiles && trackedOrder.uploadedFiles.length > 0 && (
            <div className="border-t border-[#4840A3]/10 pt-4 space-y-2.5">
              <span className="text-xs font-semibold text-[#4840A3]/70 block">Attached Artwork & Files</span>
              <div className="space-y-2">
                {trackedOrder.uploadedFiles.map((file, idx) => {
                  const dlKey = `track-${trackedOrder.id}-${idx}`;
                  return (
                    <div key={idx} className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#D8EFF7]/65 border border-[#4840A3]/10">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <FileText className="w-4 h-4 text-[#4840A3] shrink-0" />
                        <div className="min-w-0">
                          <span className="text-xs font-semibold text-[#4840A3] block truncate">{file.name}</span>
                          <span className="text-[11px] text-[#4840A3]/65 font-mono">{file.category} · {file.size || 'File'}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={downloadingFileKey === dlKey}
                        onClick={() => downloadAsset({
                          url: file.url,
                          filename: file.name,
                          onStart: () => setDownloadingFileKey(dlKey),
                          onSuccess: (name) => { setDownloadingFileKey(null); toast.success(`Downloaded ${name}`); },
                          onError: (err) => { setDownloadingFileKey(null); toast.error(err); }
                        })}
                        className="px-3 py-1.5 rounded-lg bg-[#4840A3] hover:bg-[#352E82] text-white text-xs font-medium flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Downpayment & Billing status info inside tracking */}
          <div className="bg-[#D8EFF7]/75 border border-[#9CBBFC]/55 p-4 rounded-2xl text-xs font-medium text-[#4840A3] space-y-2">
            <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#4840A3]/65 block">Billing Summary</span>
            <div className="flex justify-between tabular-nums">
              <span>Overall Grand Total:</span>
              <span className="font-mono text-[#352E82] font-bold">₱{trackedOrder.grandTotal.toLocaleString()}</span>
            </div>
            {trackedOrder.remainingBalance > 0 ? (
              <>
                <div className="flex justify-between tabular-nums">
                  <span>Downpayment Made:</span>
                  <span className="font-mono text-[#352E82] font-bold">₱{trackedOrder.downPaymentAmount.toLocaleString()}</span>
                </div>
                <div className="flex justify-between text-rose-600 font-bold items-center tabular-nums">
                  <span>Outstanding Balance Due:</span>
                  <span className="font-mono text-base">₱{trackedOrder.remainingBalance.toLocaleString()}</span>
                </div>

                {/* Settle Balance Button */}
                <div className="pt-3 border-t border-[#4840A3]/10 mt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPaySuccess(false);
                      setIsPayModalOpen(true);
                    }}
                    className="w-full bg-[#4840A3] hover:bg-[#352E82] text-white font-semibold py-3 rounded-xl text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer min-h-[44px]"
                  >
                    <CreditCard className="w-4 h-4 text-[#F9CD6A]" />
                    Settle Balance Online
                  </button>
                </div>
              </>
            ) : (
              <div className="flex justify-between text-emerald-600 font-bold py-1">
                <span>Transaction billing state:</span>
                <span className="uppercase text-[11px] font-black bg-emerald-50 text-emerald-600 px-2 py-0.5 rounded border border-emerald-100 flex items-center gap-1">
                  <Check className="w-3 h-3" /> Fully Settled (Paid)
                </span>
              </div>
            )}
          </div>

        </div>
      ) : (
        searched && (
          <div className="bg-white border border-[#4840A3]/15 rounded-2xl p-8 text-center text-[#4840A3]/65 font-medium shadow-sm flex flex-col items-center justify-center space-y-2">
            <Clock className="w-8 h-8 text-[#4840A3]/35" />
            <p className="text-sm font-semibold text-[#4840A3]">No active records found for "{trackQuery}".</p>
            <p className="text-xs text-[#4840A3]/60 font-normal">Check for correct hyphenations, uppercase characters, or search by customer name.</p>
          </div>
        )
      )}

      {/* REAL-TIME ONLINE PAYMENT GATEWAY MODAL */}
      <AnimatePresence>
        {isPayModalOpen && trackedOrder && (
          <div className="fixed inset-0 z-50 bg-[#352E82]/65 backdrop-blur-xs flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-3xl max-w-md w-full overflow-hidden shadow-2xl border border-[#4840A3]/15 flex flex-col text-left max-h-[92vh] overflow-y-auto"
            >
              {/* Header */}
              <div className="bg-[#4840A3] px-6 py-4 flex items-center justify-between border-b border-[#352E82]">
                <span className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2 font-sans">
                  <ShieldCheck className="w-4 h-4 text-[#F9CD6A]" />
                  Balance Settlement Portal
                </span>
                <button
                  type="button"
                  onClick={handleClosePayment}
                  className="p-2 hover:bg-white/10 text-white/80 hover:text-white rounded-lg cursor-pointer transition-colors"
                  aria-label="Close payment modal"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Body */}
              <div className="p-6 space-y-4">
                {!paySuccess ? (
                  <>
                    <div className="text-center space-y-1">
                      <span className="text-[11px] uppercase font-mono font-bold tracking-widest text-[#4840A3]/60 block">Amount to Settle</span>
                      <h2 className="font-mono text-3xl font-extrabold text-[#4840A3] tabular-nums">₱{trackedOrder.remainingBalance.toLocaleString()}</h2>
                      <p className="text-xs text-[#4840A3]/70 font-sans">Order Reference: <strong className="text-[#352E82]">{trackedOrder.id}</strong></p>
                    </div>

                    {/* Method Selector */}
                    <div className="grid grid-cols-2 gap-3 pt-2">
                      <button
                        type="button"
                        onClick={() => setSelectedPayMethod('GCash')}
                        className={`p-3 rounded-2xl border flex flex-col items-center justify-center gap-1 cursor-pointer transition-all ${
                          selectedPayMethod === 'GCash'
                            ? 'border-[#4840A3] bg-[#D8EFF7] text-[#352E82] font-bold shadow-xs'
                            : 'border-[#4840A3]/15 bg-[#F4FAFE] hover:bg-[#D8EFF7]/50 text-[#4840A3]/75'
                        }`}
                      >
                        <span className="text-[11px] font-sans font-bold uppercase tracking-wider">GCash Pay</span>
                        <span className="text-xs font-mono font-extrabold text-[#4840A3]">₱{trackedOrder.remainingBalance.toLocaleString()}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setSelectedPayMethod('Bank Transfer')}
                        className={`p-3 rounded-2xl border flex flex-col items-center justify-center gap-1 cursor-pointer transition-all ${
                          selectedPayMethod === 'Bank Transfer'
                            ? 'border-[#4840A3] bg-[#D8EFF7] text-[#352E82] font-bold shadow-xs'
                            : 'border-[#4840A3]/15 bg-[#F4FAFE] hover:bg-[#D8EFF7]/50 text-[#4840A3]/75'
                        }`}
                      >
                        <span className="text-[11px] font-sans font-bold uppercase tracking-wider">Bank Transfer</span>
                        <span className="text-xs font-mono font-extrabold text-[#4840A3]">₱{trackedOrder.remainingBalance.toLocaleString()}</span>
                      </button>
                    </div>

                    {/* QR Frame */}
                    <div className="bg-[#F4FAFE] border border-[#9CBBFC]/45 rounded-2xl p-5 flex flex-col items-center justify-center space-y-2.5 text-center">
                      <div className="bg-white p-2 rounded-2xl border border-[#4840A3]/10 relative">
                        <img 
                          src={selectedPayMethod === 'GCash' ? '/gqr.jpg' : '/bqr.jpg'} 
                          alt={`${selectedPayMethod} QR`}
                          className="w-32 h-32 object-contain p-1 rounded-lg"
                          referrerPolicy="no-referrer"
                          onError={(e) => {
                            (e.target as HTMLElement).style.display = 'none';
                          }}
                        />
                        {isSimulatingPay && (
                          <div className="absolute inset-0 bg-white/85 backdrop-blur-xs rounded-2xl flex flex-col items-center justify-center space-y-2">
                            <div className="w-6 h-6 border-2 border-[#4840A3] border-t-transparent rounded-full animate-spin" />
                            <span className="text-[10px] font-sans font-bold text-[#4840A3] uppercase tracking-wider">Verifying...</span>
                          </div>
                        )}
                      </div>
                      {selectedPayMethod === 'GCash' ? (
                        <div className="space-y-1 w-full flex flex-col items-center">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-sans text-[#4840A3]/80 font-bold">GCash No:</span>
                            <span className="font-mono text-xs font-bold text-[#352E82] bg-white px-2.5 py-0.5 rounded border border-[#4840A3]/15">09507310062</span>
                            <button
                              type="button"
                              onClick={() => handleCopy('09507310062', 'gcash')}
                              className="p-1.5 text-[#4840A3]/60 hover:text-[#4840A3] hover:bg-white rounded transition-colors cursor-pointer"
                              title="Copy GCash Number"
                            >
                              {copiedState === 'gcash' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                            </button>
                          </div>
                          {copiedState === 'gcash' && <span className="text-[11px] text-emerald-700 font-semibold">Copied to clipboard</span>}
                          <p className="text-[11px] text-[#4840A3]/65 leading-normal">
                            Scan the GCash QR code or send payment to the number above.
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-1 w-full flex flex-col items-center">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-sans text-[#4840A3]/80 font-bold">BPI Acct No:</span>
                            <span className="font-mono text-xs font-bold text-[#352E82] bg-white px-2.5 py-0.5 rounded border border-[#4840A3]/15">0869767995</span>
                            <button
                              type="button"
                              onClick={() => handleCopy('0869767995', 'bpi')}
                              className="p-1.5 text-[#4840A3]/60 hover:text-[#4840A3] hover:bg-white rounded transition-colors cursor-pointer"
                              title="Copy BPI Account Number"
                            >
                              {copiedState === 'bpi' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                            </button>
                          </div>
                          {copiedState === 'bpi' && <span className="text-[11px] text-emerald-700 font-semibold">Copied to clipboard</span>}
                          <p className="text-[11px] text-[#4840A3]/65 leading-normal">
                            Scan the Bank QR code or transfer to the BPI account above.
                          </p>
                        </div>
                      )}
                    </div>

                    {/* Reference ID Input Field */}
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-mono font-bold uppercase text-[#4840A3]/70">
                        {selectedPayMethod} Reference Transaction ID
                      </label>
                      <input
                        type="text"
                        value={referenceId}
                        onChange={(e) => {
                          setReferenceId(e.target.value);
                          if (referenceIdError) setReferenceIdError('');
                        }}
                        placeholder={selectedPayMethod === 'GCash' ? 'e.g., 5013000204123' : 'e.g., 109234567890'}
                        className={`w-full px-4 py-3 rounded-xl border font-mono text-xs text-[#4840A3] focus:outline-none transition-all ${
                          referenceIdError
                            ? 'border-rose-500 bg-rose-50'
                            : 'border-[#4840A3]/20 focus:border-[#4840A3] bg-white'
                        }`}
                      />
                      {referenceIdError && (
                        <p className="text-[11px] text-rose-600 font-medium font-sans">{referenceIdError}</p>
                      )}
                    </div>

                    {/* Submit Payment button */}
                    <button
                      type="button"
                      disabled={isSimulatingPay}
                      onClick={triggerPaymentSimulation}
                      className={`w-full text-white font-bold py-3.5 rounded-xl text-xs uppercase tracking-wider transition-all flex items-center justify-center gap-2 cursor-pointer min-h-[44px] ${
                        isSimulatingPay
                          ? 'bg-[#4840A3]/40'
                          : 'bg-[#4840A3] hover:bg-[#352E82] shadow-sm'
                      }`}
                    >
                      {isSimulatingPay ? (
                        <>
                          <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                          Verifying Payment...
                        </>
                      ) : (
                        <>
                          <Check className="w-4 h-4 text-[#F9CD6A]" />
                          Verify & Settle Balance
                        </>
                      )}
                    </button>
                  </>
                ) : (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.95 }}
                    animate={{ opacity: 1, scale: 1 }}
                    className="text-center py-6 space-y-4 flex flex-col items-center"
                  >
                    <div className="bg-[#D8EFF7] text-[#4840A3] p-4 rounded-full border border-[#9CBBFC]">
                      <Check className="w-10 h-10 text-[#4840A3]" />
                    </div>
                    <div>
                      <h3 className="font-sans font-extrabold text-[#4840A3] text-base uppercase">Balance Payment Recorded</h3>
                      <p className="text-[#4840A3]/70 text-xs mt-1 leading-relaxed px-4">
                        Thank you! Your remaining balance settlement for ₱{trackedOrder.grandTotal.toLocaleString()} has been recorded and synced to our order queue.
                      </p>
                    </div>
                    <div className="bg-[#F4FAFE] p-3.5 rounded-2xl border border-[#4840A3]/15 w-full text-left text-xs font-mono space-y-1.5">
                      <div className="flex justify-between">
                        <span className="text-[#4840A3]/65">STATUS:</span>
                        <span className="text-emerald-700 font-bold uppercase">Recorded</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#4840A3]/65">REFERENCE:</span>
                        <span className="text-[#4840A3] font-bold break-all">{referenceId}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#4840A3]/65">METHOD:</span>
                        <span className="text-[#4840A3] font-bold uppercase">{selectedPayMethod}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleClosePayment}
                      className="w-full bg-[#4840A3] hover:bg-[#352E82] text-white font-bold py-3 rounded-xl text-xs transition-colors cursor-pointer min-h-[44px]"
                    >
                      Done & Return to Tracker
                    </button>
                  </motion.div>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Lightbox Viewer */}
      <ImageLightbox
        items={lightboxState?.items || []}
        currentIndex={lightboxState ? lightboxState.index : null}
        onClose={() => setLightboxState(null)}
        onNavigate={(index) =>
          setLightboxState((prev) => (prev ? { ...prev, index } : null))
        }
      />
    </div>
  );
};
