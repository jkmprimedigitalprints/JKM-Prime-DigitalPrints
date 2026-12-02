/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { Search, Receipt, Trash2, DollarSign, ArrowRight, CheckCircle2, FileSpreadsheet, FileText, Calendar, Filter, Link, ExternalLink, Edit, X, Download, Eye, Check, AlertTriangle, Mail } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { Order, OrderStatus, PaymentMethod, PaymentType } from '../../types';
import { useToast } from '../Toast';
import { PRODUCTS } from '../../utils/data';
import { downloadAsset } from '../../utils/downloadUtils';
import { ImageLightbox, LightboxItem } from '../ImageLightbox';
import { isValidEmail, resolveCustomerRegisteredEmail } from '../../utils/emailNotifications';

interface LiveOrdersProps {
  orders: Order[];
  onUpdateOrders: (orders: Order[]) => void;
  userRole: string;
  onViewReceipt: (order: Order) => void;
}

export const LiveOrders: React.FC<LiveOrdersProps> = ({ orders, onUpdateOrders, userRole, onViewReceipt }) => {
  const { toast } = useToast();
  const [adminLightbox, setAdminLightbox] = useState<LightboxItem | null>(null);
  const [downloadingAdminKey, setDownloadingAdminKey] = useState<string | null>(null);

  const awardLoyaltyPointsIfQualifying = (order: Order) => {
    let minVal = 149;
    let ratio = 10;
    let enabled = true;
    const configRaw = localStorage.getItem('jkm_rewards_config');
    if (configRaw) {
      const parsed = JSON.parse(configRaw);
      enabled = parsed.enabled ?? true;
      minVal = parsed.minOrderValue ?? 149;
      ratio = parsed.pointsRatio ?? 10;
    }

    if (!enabled) return;

    if (order.grandTotal >= minVal) {
      const raw = localStorage.getItem('jkm_customer_accounts_v2');
      if (raw) {
        const customers = JSON.parse(raw);
        let foundAndAwarded = false;
        const updated = customers.map((c: any) => {
          const nameMatch = c.name.toLowerCase().trim() === order.customerName.toLowerCase().trim();
          const contactMatch = order.customerContact && (
            c.email.toLowerCase().trim() === order.customerContact.toLowerCase().trim() || 
            c.phone.trim() === order.customerContact.trim()
          );
          if (nameMatch || contactMatch) {
            const earned = Math.floor(order.grandTotal / ratio);
            const newPoints = (c.points || 0) + earned;
            foundAndAwarded = true;
            toast.success(`Loyalty points accumulated automatically! 🎁 Awarded +${earned} points to customer ${c.name}. (New total: ${newPoints} PTS)`);
            return { ...c, points: newPoints };
          }
          return c;
        });
        if (foundAndAwarded) {
          localStorage.setItem('jkm_customer_accounts_v2', JSON.stringify(updated));
          window.dispatchEvent(new StorageEvent('storage', { key: 'jkm_customer_accounts_v2' }));
        }
      }
    }
  };

  const [filterStatus, setFilterStatus] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedMonth, setSelectedMonth] = useState<string>('All');
  const [selectedSpecificDate, setSelectedSpecificDate] = useState<string>('');

  // Editing Order States
  const [editingOrder, setEditingOrder] = useState<Order | null>(null);
  const [activeEditTab, setActiveEditTab] = useState<'details' | 'tracking' | 'payment-files'>('details');
  const [editCustomerName, setEditCustomerName] = useState('');
  const [editCustomerContact, setEditCustomerContact] = useState('');
  const [editCustomerEmail, setEditCustomerEmail] = useState('');
  const [editProductName, setEditProductName] = useState('');
  const [editQuantity, setEditQuantity] = useState(1);
  const [editSubtotal, setEditSubtotal] = useState(0);
  const [editDiscount, setEditDiscount] = useState(0);
  const [editDownPayment, setEditDownPayment] = useState(0);
  const [editPaymentMethod, setEditPaymentMethod] = useState<PaymentMethod>('GCash');
  const [editPaymentType, setEditPaymentType] = useState<PaymentType>('Full Payment');
  const [editDeliveryMethod, setEditDeliveryMethod] = useState<'pickup' | 'delivery'>('pickup');
  const [editDeliveryAddress, setEditDeliveryAddress] = useState('');
  const [editSelectedCourier, setEditSelectedCourier] = useState('Lalamove');
  const [editDesignLink, setEditDesignLink] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editStatus, setEditStatus] = useState<OrderStatus>('Pending');
  
  // Tracking & Delivery states
  const [editEstimatedCompletionDate, setEditEstimatedCompletionDate] = useState('');
  const [editDeliveryStatus, setEditDeliveryStatus] = useState<any>('Waiting for Shipment');
  const [editDateShipped, setEditDateShipped] = useState('');
  const [editProofOfDelivery, setEditProofOfDelivery] = useState('');
  const [newMilestoneStatus, setNewMilestoneStatus] = useState<OrderStatus>('Order Received');
  const [newMilestoneNote, setNewMilestoneNote] = useState('');
  const [newMilestoneImage, setNewMilestoneImage] = useState('');

  // Settling Balance Modal States
  const [settlingOrder, setSettlingOrder] = useState<Order | null>(null);
  const [settleAmount, setSettleAmount] = useState<number>(0);
  const [settleMethod, setSettleMethod] = useState<PaymentMethod>('GCash');
  const [settleNotes, setSettleNotes] = useState('');

  // React Confirmation & Prompt Modals (replaces SweetAlert2)
  const [rejectPaymentModal, setRejectPaymentModal] = useState<{
    subId: string;
    amount: number;
    method: string;
    referenceNumber: string;
  } | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [deleteOrderConfirmId, setDeleteOrderConfirmId] = useState<string | null>(null);
  const [statusAdvanceOrder, setStatusAdvanceOrder] = useState<{
    id: string;
    currentStatus: OrderStatus;
    nextStatus: OrderStatus;
  } | null>(null);
  const [paymentStatusModalOrder, setPaymentStatusModalOrder] = useState<Order | null>(null);
  const [selectedPaymentType, setSelectedPaymentType] = useState<PaymentType>('Full Payment');
  const [downPaymentInput, setDownPaymentInput] = useState<string>('');
  const [paymentModalError, setPaymentModalError] = useState<string>('');

  const handleOpenEditModal = (order: Order) => {
    setEditingOrder(order);
    setActiveEditTab('details');
    setEditCustomerName(order.customerName || '');
    setEditCustomerContact(order.customerContact || '');
    setEditCustomerEmail(order.customerEmail || '');
    const firstItem = order.items?.[0];
    setEditProductName(firstItem ? firstItem.product.name : 'Customized Print');
    setEditQuantity(firstItem ? firstItem.quantity : 1);
    setEditSubtotal(order.subtotal || 0);
    setEditDiscount(order.discount || 0);
    setEditDownPayment(order.downPaymentAmount || 0);
    setEditPaymentMethod(order.paymentMethod || 'GCash');
    setEditPaymentType(order.paymentType || 'Full Payment');
    setEditDeliveryMethod(
      order.deliveryMethod === 'delivery' || order.deliveryMethod === 'Customer Books Courier'
        ? 'delivery'
        : 'pickup'
    );
    setEditDeliveryAddress(order.deliveryAddress || '');
    setEditSelectedCourier(order.selectedCourier || 'Lalamove');
    
    // Extract design link
    let linkVal = order.designLink || '';
    if (!linkVal && order.notes) {
      const linkMatch = order.notes.match(/Design Link:\s*([^\n]+)/i);
      if (linkMatch && linkMatch[1].trim().startsWith('http')) {
        linkVal = linkMatch[1].trim();
      }
    }
    setEditDesignLink(linkVal);
    setEditNotes(order.notes || '');
    setEditStatus(order.status || 'Pending');

    // Initialize tracking fields
    setEditEstimatedCompletionDate(order.estimatedCompletionDate || '');
    setEditDeliveryStatus(order.deliveryStatus || 'Waiting for Shipment');
    setEditDateShipped(order.dateShipped || '');
    setEditProofOfDelivery(order.proofOfDelivery || '');
    setNewMilestoneStatus(order.status || 'Pending');
    setNewMilestoneNote('');
    setNewMilestoneImage('');
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingOrder) return;

    const cleanEditEmail = editCustomerEmail.trim().toLowerCase();
    if (cleanEditEmail && !isValidEmail(cleanEditEmail)) {
      toast.error('Please enter a valid customer email address or leave email blank.');
      return;
    }

    const qty = Number(editQuantity) || 1;
    const sub = Number(editSubtotal) || 0;
    const disc = Number(editDiscount) || 0;
    const dp = Number(editDownPayment) || 0;
    const grand = Math.max(0, sub - disc);
    const rem = Math.max(0, grand - dp);
    const paid = dp > 0 ? dp : (editStatus === 'Completed' || editPaymentType === 'Fully Paid' || editPaymentType === 'Full Payment' ? grand : 0);
    const payType = editPaymentType;

    // Update notes to preserve other elements but also have design link
    let updatedNotes = editNotes;
    if (editDesignLink.trim()) {
      if (updatedNotes.includes('Design Link:')) {
        updatedNotes = updatedNotes.replace(/Design Link:\s*[^\n]*/i, `Design Link: ${editDesignLink.trim()}`);
      } else {
        updatedNotes = `${updatedNotes}\nDesign Link: ${editDesignLink.trim()}`;
      }
    }

    const updatedOrders = orders.map(o => {
      if (o.id === editingOrder.id) {
        // Prepare items array
        const origItems = [...(o.items || [])];
        if (origItems.length > 0) {
          origItems[0] = {
            ...origItems[0],
            product: {
              ...origItems[0].product,
              name: editProductName
            },
            quantity: qty,
            subtotal: sub,
            notes: editNotes
          };
        } else {
          origItems.push({
            id: `item-${Math.random().toString(36).substring(2, 7)}`,
            product: {
              id: 'custom',
              name: editProductName,
              category: 'Custom',
              basePrice: sub / qty,
              imageUrl: '/logo.png',
              description: editNotes || 'Custom print order'
            },
            quantity: qty,
            notes: editNotes,
            subtotal: sub
          });
        }

        // Preserve any milestones appended or payment proofs updated inside the modal
        let currentTimeline = [...(editingOrder.trackingUpdates || o.trackingUpdates || [])];
        if (currentTimeline.length === 0) {
          currentTimeline.push({
            status: 'Order Received',
            timestamp: `${o.date} ${o.time}`,
            note: 'Order request received.',
            images: []
          });
        }
        if (o.status !== editStatus) {
          const todayStr = new Date().toLocaleDateString('en-CA');
          const timeStr = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
          const alreadyLoggedStatus = currentTimeline[currentTimeline.length - 1]?.status === editStatus;
          if (!alreadyLoggedStatus) {
            currentTimeline.push({
              status: editStatus,
              timestamp: `${todayStr} ${timeStr}`,
              note: `Fulfillment status changed to: ${editStatus}.`,
              images: []
            });
          }
        }

        const updatedOrder: Order = {
          ...o,
          customerName: editCustomerName.trim(),
          customerContact: editCustomerContact.trim(),
          customerEmail: cleanEditEmail || undefined,
          subtotal: sub,
          discount: disc,
          grandTotal: grand,
          downPaymentAmount: dp,
          remainingBalance: rem,
          amountPaid: paid,
          paymentType: payType as any,
          paymentMethod: editPaymentMethod,
          deliveryMethod: editDeliveryMethod,
          deliveryAddress: editDeliveryMethod === 'delivery' ? editDeliveryAddress : undefined,
          selectedCourier: editDeliveryMethod === 'delivery' ? editSelectedCourier : undefined,
          designLink: editDesignLink.trim() || undefined,
          notes: updatedNotes,
          status: editStatus,
          items: origItems,
          trackingNumber: o.trackingNumber || o.id,
          estimatedCompletionDate: editEstimatedCompletionDate || undefined,
          deliveryStatus: editDeliveryMethod === 'delivery' ? editDeliveryStatus : undefined,
          dateShipped: editDeliveryMethod === 'delivery' && editDateShipped ? editDateShipped : undefined,
          proofOfDelivery: editDeliveryMethod === 'delivery' && editProofOfDelivery ? editProofOfDelivery : undefined,
          paymentSubmissions: editingOrder.paymentSubmissions ?? o.paymentSubmissions,
          trackingUpdates: currentTimeline
        };

        if (editStatus === 'Completed' && o.status !== 'Completed') {
          awardLoyaltyPointsIfQualifying(updatedOrder);
        }

        return updatedOrder;
      }
      return o;
    });

    onUpdateOrders(updatedOrders);
    setEditingOrder(null);
    toast.success(`Order ${editingOrder.id} details updated.`);
  };

  const handleApprovePayment = (subId: string) => {
    if (!editingOrder) return;
    const submission = editingOrder.paymentSubmissions?.find(s => s.id === subId);
    if (!submission) return;

    // Create updated submissions array
    const updatedSubmissions = (editingOrder.paymentSubmissions || []).map(s => {
      if (s.id === subId) {
        return { ...s, status: 'Approved' as const };
      }
      return s;
    });

    const approvedAmount = submission.amount;
    const newAmountPaid = (editingOrder.amountPaid || 0) + approvedAmount;
    const newRemaining = Math.max(0, editingOrder.grandTotal - newAmountPaid);
    
    // Determine new payment type
    let newPaymentType = editPaymentType;
    if (newRemaining <= 0) {
      newPaymentType = 'Fully Paid';
    } else {
      newPaymentType = 'Partially Paid';
    }

    // Update down payment field state if this was a partial/downpayment
    setEditDownPayment(prev => prev + approvedAmount);
    setEditPaymentType(newPaymentType);

    const todayStr = new Date().toLocaleDateString('en-CA');
    const timeStr = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    const nextMilestone = {
      status: 'Payment Verified' as OrderStatus,
      timestamp: `${todayStr} ${timeStr}`,
      note: `Payment Verified & Approved: ₱${approvedAmount.toLocaleString()} via ${submission.method} (Ref: ${submission.referenceNumber}).`,
      images: submission.proofImage ? [submission.proofImage] : []
    };

    const updatedTimeline = [...(editingOrder.trackingUpdates || []), nextMilestone];

    setEditingOrder({
      ...editingOrder,
      amountPaid: newAmountPaid,
      remainingBalance: newRemaining,
      paymentType: newPaymentType,
      paymentSubmissions: updatedSubmissions,
      trackingUpdates: updatedTimeline,
      status: 'Payment Verified'
    });
    setEditStatus('Payment Verified');

    toast.success(`Payment of ₱${approvedAmount.toLocaleString()} approved!`);
  };

  const handleRejectPayment = (subId: string) => {
    if (!editingOrder) return;
    const submission = editingOrder.paymentSubmissions?.find(s => s.id === subId);
    if (!submission) return;
    setRejectReason('');
    setRejectPaymentModal({
      subId,
      amount: submission.amount,
      method: submission.method,
      referenceNumber: submission.referenceNumber,
    });
  };

  const confirmRejectPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingOrder || !rejectPaymentModal) return;
    const reason = rejectReason.trim() || 'Unspecified reason';

    const updatedSubmissions = (editingOrder.paymentSubmissions || []).map(s => {
      if (s.id === rejectPaymentModal.subId) {
        return { ...s, status: 'Rejected' as const };
      }
      return s;
    });

    const todayStr = new Date().toLocaleDateString('en-CA');
    const timeStr = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    const nextMilestone = {
      status: editingOrder.status,
      timestamp: `${todayStr} ${timeStr}`,
      note: `Payment Rejected: ₱${rejectPaymentModal.amount.toLocaleString()} via ${rejectPaymentModal.method} (Ref: ${rejectPaymentModal.referenceNumber}). Reason: ${reason}`,
      images: []
    };

    const updatedTimeline = [...(editingOrder.trackingUpdates || []), nextMilestone];

    setEditingOrder({
      ...editingOrder,
      paymentSubmissions: updatedSubmissions,
      trackingUpdates: updatedTimeline
    });

    setRejectPaymentModal(null);
    setRejectReason('');
    toast.error('Payment proof rejected.');
  };

  // Dynamically extract unique available months from the orders
  const availableMonths = Array.from(new Set(orders.map(o => {
    if (o.date && o.date.length >= 7) {
      const yearMonth = o.date.substring(0, 7); // 'YYYY-MM'
      const parts = yearMonth.split('-');
      if (parts.length === 2) {
        const dateObj = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, 1);
        const label = dateObj.toLocaleString('default', { month: 'long', year: 'numeric' });
        return `${yearMonth}||${label}`;
      }
    }
    return '';
  }))).filter(Boolean).map(item => {
    const [value, label] = (item as string).split('||');
    return { value, label };
  }).sort((a, b) => b.value.localeCompare(a.value));

  // Settle DP balance
  const settleRemainingBalance = (order: Order) => {
    setSettlingOrder(order);
    setSettleAmount(order.remainingBalance);
    setSettleMethod(order.paymentMethod || 'GCash');
    setSettleNotes('');
  };

  // Delete transaction (Manager only)
  const deleteOrder = (orderId: string) => {
    if (userRole !== 'Manager') {
      toast.error('Restricted Access: Only managers can delete order records from history.');
      return;
    }
    setDeleteOrderConfirmId(orderId);
  };

  const confirmDeleteOrder = () => {
    if (!deleteOrderConfirmId) return;
    const updated = orders.filter(o => o.id !== deleteOrderConfirmId);
    onUpdateOrders(updated);
    toast.success(`Order ${deleteOrderConfirmId} removed permanently.`);
    setDeleteOrderConfirmId(null);
  };

  // Update status sequentially
  const updateOrderStatus = (orderId: string, currentStatus: OrderStatus) => {
    const statuses: OrderStatus[] = ['Pending', 'Printing', 'Ready for Pickup', 'Completed'];
    const currentIndex = statuses.indexOf(currentStatus);
    const nextStatus = currentIndex < statuses.length - 1 ? statuses[currentIndex + 1] : null;

    if (!nextStatus) {
      toast.info('Order is already fully completed.');
      return;
    }

    setStatusAdvanceOrder({ id: orderId, currentStatus, nextStatus });
  };

  const confirmUpdateOrderStatus = () => {
    if (!statusAdvanceOrder) return;
    const { id, nextStatus } = statusAdvanceOrder;
    const todayStr = new Date().toLocaleDateString('en-CA');
    const timeStr = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    const updated = orders.map(o => {
      if (o.id === id) {
        const nextTimeline = [
          ...(o.trackingUpdates || []),
          {
            status: nextStatus,
            timestamp: `${todayStr} ${timeStr}`,
            note: `Order fulfillment status updated from "${o.status}" to "${nextStatus}".`,
            images: []
          }
        ];
        const updatedOrder = { ...o, status: nextStatus, trackingUpdates: nextTimeline };
        if (nextStatus === 'Completed') {
          awardLoyaltyPointsIfQualifying(updatedOrder);
        }
        return updatedOrder;
      }
      return o;
    });
    onUpdateOrders(updated);
    toast.success(`Order ${id} updated to ${nextStatus}.`);
    setStatusAdvanceOrder(null);
  };

  // Admin-controlled update for Payment Status
  const updatePaymentStatus = (order: Order) => {
    setPaymentStatusModalOrder(order);
    const allowed: PaymentType[] = ['Full Payment', 'Down Payment', 'Pending - Waiting for Payment'];
    setSelectedPaymentType(allowed.includes(order.paymentType) ? order.paymentType : 'Full Payment');
    setDownPaymentInput(order.downPaymentAmount ? String(order.downPaymentAmount) : '');
    setPaymentModalError('');
  };

  const confirmUpdatePaymentStatus = (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentStatusModalOrder) return;
    const order = paymentStatusModalOrder;

    if (selectedPaymentType === 'Full Payment') {
      const updatedOrders = orders.map(o => {
        if (o.id === order.id) {
          return {
            ...o,
            paymentType: 'Full Payment' as const,
            downPaymentAmount: 0,
            remainingBalance: 0,
            amountPaid: o.grandTotal,
            change: 0
          };
        }
        return o;
      });
      onUpdateOrders(updatedOrders);
      toast.success(`Order ${order.id} updated to Full Payment.`);
      setPaymentStatusModalOrder(null);
    } else if (selectedPaymentType === 'Pending - Waiting for Payment') {
      const updatedOrders = orders.map(o => {
        if (o.id === order.id) {
          return {
            ...o,
            paymentType: 'Pending - Waiting for Payment' as const,
            downPaymentAmount: 0,
            remainingBalance: o.grandTotal,
            amountPaid: 0,
            change: 0
          };
        }
        return o;
      });
      onUpdateOrders(updatedOrders);
      toast.success(`Order ${order.id} updated to Waiting for Payment.`);
      setPaymentStatusModalOrder(null);
    } else if (selectedPaymentType === 'Down Payment') {
      const dpAmount = parseFloat(downPaymentInput);
      if (isNaN(dpAmount) || dpAmount < 0) {
        setPaymentModalError('Please enter a valid down payment amount.');
        return;
      }
      if (dpAmount > order.grandTotal) {
        setPaymentModalError('Down payment cannot exceed the Grand Total.');
        return;
      }
      const remaining = order.grandTotal - dpAmount;
      const updatedOrders = orders.map(o => {
        if (o.id === order.id) {
          return {
            ...o,
            paymentType: 'Down Payment' as const,
            downPaymentAmount: dpAmount,
            remainingBalance: remaining,
            amountPaid: dpAmount,
            change: 0
          };
        }
        return o;
      });
      onUpdateOrders(updatedOrders);
      toast.success(`Order ${order.id} logged with ₱${dpAmount.toLocaleString()} Down Payment.`);
      setPaymentStatusModalOrder(null);
    }
  };

  const exportToExcel = () => {
    if (filteredOrders.length === 0) {
      toast.error('No orders found to export!');
      return;
    }
    toast.info('Generating Excel/CSV export...');
    
    const headers = [
      'Order ID',
      'Date',
      'Time',
      'Customer Name',
      'Customer Contact',
      'Items Summary',
      'Subtotal',
      'Discount',
      'Grand Total',
      'Payment Type',
      'Payment Method',
      'Downpayment Collected',
      'Remaining Balance',
      'Fulfillment Status',
      'Notes'
    ];

    const rows = filteredOrders.map(o => {
      const itemsSummary = o.items.map(it => `${it.product.name} (Qty: ${it.quantity})`).join('; ');
      return [
        o.id,
        o.date,
        o.time,
        `"${o.customerName.replace(/"/g, '""')}"`,
        o.customerContact || 'N/A',
        `"${itemsSummary.replace(/"/g, '""')}"`,
        o.subtotal,
        o.discount,
        o.grandTotal,
        `"${o.paymentType}"`,
        `"${o.paymentMethod}"`,
        o.downPaymentAmount,
        o.remainingBalance,
        `"${o.status}"`,
        `"${(o.notes || '').replace(/"/g, '""')}"`
      ];
    });

    const csvContent = "data:text/csv;charset=utf-8,\uFEFF" 
      + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
       
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `JKM_Live_Orders_${selectedMonth !== 'All' ? selectedMonth : 'All'}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success('Excel/CSV file exported successfully!');
  };

  const exportToPDF = () => {
    if (filteredOrders.length === 0) {
      toast.error('No orders found to export!');
      return;
    }
    toast.info('Preparing PDF Report...');

    const reportDateStr = new Date().toLocaleDateString('default', { month: 'long', day: 'numeric', year: 'numeric' });
    const totalRevenue = filteredOrders.reduce((sum, o) => sum + o.grandTotal, 0);
    const totalOutstanding = filteredOrders.reduce((sum, o) => sum + o.remainingBalance, 0);

    const rowsHtml = filteredOrders.map(o => `
      <tr style="border-bottom: 1px solid #e2e8f0;">
        <td style="padding: 10px; font-family: monospace; font-weight: bold;">${o.id}</td>
        <td style="padding: 10px;">${o.date} <span style="font-size: 10px; color: #64748b; display: block;">${o.time}</span></td>
        <td style="padding: 10px;">
          <div style="font-weight: bold; color: #0f172a;">${o.customerName}</div>
          <div style="font-size: 10px; color: #64748b;">${o.customerContact || 'N/A'}</div>
        </td>
        <td style="padding: 10px; font-family: monospace; font-size: 11px;">
          ${o.items.map(it => `<div>${it.product.name} &times; ${it.quantity}</div>`).join('')}
        </td>
        <td style="padding: 10px; font-family: monospace; text-align: right; font-weight: bold;">₱${o.grandTotal.toLocaleString()}</td>
        <td style="padding: 10px; font-family: monospace; text-align: right; color: ${o.remainingBalance > 0 ? '#d97706' : '#10b981'}; font-weight: bold;">
          ₱${o.remainingBalance.toLocaleString()}
        </td>
        <td style="padding: 10px; text-align: center;">
          <span style="
            display: inline-block;
            padding: 4px 8px;
            border-radius: 9999px;
            font-size: 10px;
            font-weight: bold;
            text-transform: uppercase;
            ${
              o.status === 'Completed' ? 'background-color: #ecfdf5; color: #047857;' :
              o.status === 'Printing' ? 'background-color: #f0f9ff; color: #0369a1;' :
              o.status === 'Ready for Pickup' ? 'background-color: #f5f3ff; color: #4338ca;' :
              'background-color: #fffbeb; color: #b45309;'
            }
          ">${o.status}</span>
        </td>
      </tr>
    `).join('');

    const htmlDoc = `
      <html>
        <head>
          <title>JKM Prime Digital Prints - Orders Report</title>
          <style>
            @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap');
            body {
              font-family: 'Inter', sans-serif;
              color: #1e293b;
              margin: 40px;
              line-height: 1.5;
            }
            .header {
              display: flex;
              justify-content: space-between;
              align-items: center;
              border-bottom: 2px solid #0F172A;
              padding-bottom: 20px;
              margin-bottom: 30px;
            }
            .company-name {
              font-size: 22px;
              font-weight: 800;
              letter-spacing: -0.025em;
              color: #0F172A;
              margin: 0;
            }
            .subtitle {
              font-size: 12px;
              color: #64748b;
              margin: 4px 0 0 0;
            }
            .report-title {
              font-size: 18px;
              font-weight: 700;
              text-align: right;
              margin: 0;
              color: #0284C7;
            }
            .metadata {
              font-size: 11px;
              color: #64748b;
              text-align: right;
              margin-top: 5px;
            }
            .summary-cards {
              display: grid;
              grid-template-columns: repeat(3, 1fr);
              gap: 20px;
              margin-bottom: 30px;
            }
            .card {
              background: #f8fafc;
              border: 1px solid #e2e8f0;
              border-radius: 12px;
              padding: 15px;
            }
            .card-label {
              font-size: 10px;
              font-weight: bold;
              text-transform: uppercase;
              color: #64748b;
              letter-spacing: 0.05em;
            }
            .card-val {
              font-size: 20px;
              font-weight: 800;
              color: #0f172a;
              margin-top: 5px;
              font-family: monospace;
            }
            table {
              width: 100%;
              border-collapse: collapse;
              margin-bottom: 30px;
              font-size: 11px;
            }
            th {
              background: #f1f5f9;
              padding: 12px 10px;
              font-weight: bold;
              text-transform: uppercase;
              font-size: 10px;
              color: #475569;
              text-align: left;
              border-bottom: 2px solid #cbd5e1;
            }
            .footer {
              text-align: center;
              font-size: 10px;
              color: #94a3b8;
              border-top: 1px dashed #cbd5e1;
              padding-top: 20px;
              margin-top: 50px;
            }
            @media print {
              body { margin: 20px; }
              .no-print { display: none; }
            }
          </style>
        </head>
        <body>
          <div class="header">
            <div>
              <h1 class="company-name">JKM PRIME DIGITAL PRINTS</h1>
              <p class="subtitle">Precision Printing &bull; Premium Customization &bull; Fulfillments Report</p>
            </div>
            <div>
              <h2 class="report-title">Orders History Report</h2>
              <div class="metadata">
                Report Generated: <b>${reportDateStr}</b><br/>
                Month Filter: <b>${selectedMonth !== 'All' ? selectedMonth : 'All Months'}</b>
              </div>
            </div>
          </div>

          <div class="summary-cards">
            <div class="card">
              <div class="card-label">Total Selected Orders</div>
              <div class="card-val">${filteredOrders.length}</div>
            </div>
            <div class="card">
              <div class="card-label">Accumulated Revenue</div>
              <div class="card-val" style="color: #0284C7;">₱${totalRevenue.toLocaleString()}</div>
            </div>
            <div class="card">
              <div class="card-label">Total Active Balance</div>
              <div class="card-val" style="color: #be123c;">₱${totalOutstanding.toLocaleString()}</div>
            </div>
          </div>

          <table>
            <thead>
              <tr>
                <th style="width: 15%;">Order ID</th>
                <th style="width: 15%;">Timestamp</th>
                <th style="width: 20%;">Client Details</th>
                <th style="width: 20%;">Purchased Items</th>
                <th style="width: 10%; text-align: right;">Total Price</th>
                <th style="width: 10%; text-align: right;">Balance</th>
                <th style="width: 10%; text-align: center;">Fulfillment</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml}
            </tbody>
          </table>

          <div class="footer">
            <p>JKM PRIME DIGITAL PRINTS &bull; Confidential Internal Report</p>
          </div>
        </body>
      </html>
    `;

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const frameDoc = iframe.contentWindow?.document;
    if (!frameDoc) {
      document.body.removeChild(iframe);
      toast.error('Unable to prepare printable PDF report.');
      return;
    }

    frameDoc.open();
    frameDoc.write(htmlDoc);
    frameDoc.close();

    setTimeout(() => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } finally {
        setTimeout(() => {
          if (document.body.contains(iframe)) {
            document.body.removeChild(iframe);
          }
        }, 1500);
      }
    }, 350);
  };

  const filteredOrders = orders.filter(o => {
    const matchesStatus = filterStatus === 'All' || o.status === filterStatus;
    const matchesSearch = o.customerName.toLowerCase().includes(searchQuery.toLowerCase()) || 
                          o.id.toLowerCase().includes(searchQuery.toLowerCase());
    
    let matchesMonth = true;
    if (selectedMonth !== 'All' && o.date) {
      matchesMonth = o.date.startsWith(selectedMonth);
    }

    let matchesSpecificDate = true;
    if (selectedSpecificDate && o.date) {
      matchesSpecificDate = o.date === selectedSpecificDate;
    }

    return matchesStatus && matchesSearch && matchesMonth && matchesSpecificDate;
  });

  const pendingOnlineOrders = orders.filter(
    (o) => o.status === 'Pending' && (o.notes?.includes('[Online Order Request]') || o.designLink)
  );

  return (
    <div className="space-y-4 text-[#0F172A]">
      {pendingOnlineOrders.length > 0 && (
        <div className="bg-white border border-sky-200 text-[#0F172A] p-3.5 rounded-2xl flex flex-col sm:flex-row items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-2.5">
            <div className="bg-[#FEF9C3] text-[#0F172A] p-2 rounded-xl shrink-0">
              <Link className="w-4 h-4" />
            </div>
            <div>
              <p className="text-xs font-semibold text-[#0F172A] flex items-center gap-2">
                Pending Online Inquiries ({pendingOnlineOrders.length})
              </p>
              <p className="text-[11px] text-slate-600">
                {pendingOnlineOrders.length} order requests awaiting pricing review, customer files, or payment confirmation.
              </p>
            </div>
          </div>
          <button
            onClick={() => {
              setFilterStatus('Pending');
              setSearchQuery('');
              setSelectedMonth('All');
              setSelectedSpecificDate('');
            }}
            className="bg-[#0F172A] hover:bg-[#1E293B] text-white px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shadow-xs"
          >
            Review Pending
          </button>
        </div>
      )}

      {/* Controls Bar */}
      <div className="bg-white border border-slate-200 p-4 rounded-2xl flex flex-col gap-3.5 shadow-xs">
        
        {/* Row 1: Search and Export Actions */}
        <div className="flex flex-col lg:flex-row gap-3 items-center justify-between">
          <div className="relative w-full lg:max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search by Order ID or Client Name..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-[#F8FAFC] border border-slate-200 rounded-xl pl-9 pr-3.5 py-1.5 text-xs text-[#0F172A] focus:outline-none focus:border-[#0284C7] transition-colors font-mono"
            />
          </div>

          {/* Export Action Buttons */}
          <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto justify-end">
            <button
              onClick={exportToExcel}
              className="bg-white hover:bg-[#E0F2FE] text-[#0F172A] border border-slate-200 px-3 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Export dynamic filter set as Microsoft Excel sheet"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
              <span>Excel</span>
            </button>
            <button
              onClick={exportToPDF}
              className="bg-[#0F172A] hover:bg-[#1E293B] text-white px-3 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
              title="Compile and download stylized PDF audit sheet"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>PDF</span>
            </button>
          </div>
        </div>

        {/* Divider */}
        <div className="border-t border-slate-200" />

        {/* Row 2: Date Filters & Status Filters */}
        <div className="flex flex-col md:flex-row gap-3 items-start md:items-center justify-between">
          
          {/* Calendar & Month-Year Filters */}
          <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto">
            {/* Month Dropdown */}
            <div className="flex items-center gap-1.5 bg-[#F8FAFC] border border-slate-200 px-2.5 py-1.5 rounded-xl text-xs font-medium text-[#0F172A]">
              <Calendar className="w-3.5 h-3.5 text-[#0284C7]" />
              <select
                value={selectedMonth}
                onChange={(e) => {
                  setSelectedMonth(e.target.value);
                  setSelectedSpecificDate('');
                }}
                className="bg-transparent focus:outline-none cursor-pointer text-xs font-medium text-[#0F172A]"
              >
                <option value="All">All Months</option>
                {availableMonths.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Specific Date Picker */}
            <div className="flex items-center gap-1.5 bg-[#F8FAFC] border border-slate-200 px-2.5 py-1.5 rounded-xl text-xs font-medium text-[#0F172A]">
              <Filter className="w-3.5 h-3.5 text-[#0284C7]" />
              <span className="text-slate-500 text-xs mr-0.5">Date:</span>
              <input
                type="date"
                value={selectedSpecificDate}
                onChange={(e) => {
                  setSelectedSpecificDate(e.target.value);
                  setSelectedMonth('All');
                }}
                className="bg-transparent focus:outline-none text-[#0F172A] text-xs font-mono cursor-pointer"
              />
              {selectedSpecificDate && (
                <button
                  onClick={() => setSelectedSpecificDate('')}
                  className="text-slate-500 hover:text-rose-600 text-[10px] ml-1 font-semibold transition-colors cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {/* Status Tab Filters */}
          <div className="flex flex-wrap gap-1 w-full md:w-auto justify-start md:justify-end">
            {['All', 'Pending', 'Printing', 'Ready for Pickup', 'Completed'].map(status => (
              <button
                key={status}
                onClick={() => setFilterStatus(status)}
                className={`px-3 py-1.5 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                  filterStatus === status 
                    ? 'bg-[#0F172A] text-white font-semibold shadow-xs' 
                    : 'text-slate-600 hover:bg-[#E0F2FE]'
                }`}
              >
                {status}
              </button>
            ))}
          </div>

        </div>

      </div>

      {/* Orders Table Panel */}
      <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#0F172A] text-slate-200 uppercase font-mono text-[10px] font-semibold tracking-wider">
              <tr>
                <th className="px-4 py-3">Order ID</th>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Customer Details</th>
                <th className="px-4 py-3">Items</th>
                <th className="px-4 py-3">Total / Balance</th>
                <th className="px-4 py-3">Fulfillment Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white">
              {filteredOrders.map((order) => {
                let statusStyle = 'bg-[#E0F2FE] text-[#0F172A] border-sky-200';
                if (order.status === 'Pending') statusStyle = 'bg-[#FEF9C3] text-[#0F172A] border-[#FCC302]';
                if (order.status === 'Printing' || order.status === 'Printing in Progress') statusStyle = 'bg-[#E0F2FE] text-[#0284C7] border-sky-200';
                if (order.status === 'Ready for Pickup') statusStyle = 'bg-[#E0F2FE] text-[#0F172A] border-[#38D4FC]';
                if (order.status === 'Completed' || order.status === 'Delivered') statusStyle = 'bg-emerald-50 text-emerald-800 border-emerald-200';

                return (
                  <tr key={order.id} className="hover:bg-[#F8FAFC] transition-colors">
                    <td className="px-4 py-3.5 font-mono font-semibold text-[#0F172A]">{order.id}</td>
                    <td className="px-4 py-3.5 font-mono text-[11px] text-slate-500">
                      <span className="block text-slate-700 font-medium">{order.date}</span>
                      <span className="block text-slate-400 text-[10px] mt-0.5">{order.time}</span>
                    </td>
                    <td className="px-4 py-3.5">
                      <span className="block font-medium text-slate-900">{order.customerName}</span>
                      {order.customerContact && (
                        <span className="block text-slate-400 text-[10px] font-mono mt-0.5">{order.customerContact}</span>
                      )}
                      
                      {/* Delivery/Pickup Indicator & Details */}
                      {(() => {
                        const isDelivery = order.deliveryMethod === 'delivery' || order.notes?.toLowerCase().includes('delivery method: delivery');
                        const isPickup = order.deliveryMethod === 'pickup' || order.notes?.toLowerCase().includes('delivery method: pickup');
                        
                        let courierVal = order.selectedCourier;
                        let addressVal = order.deliveryAddress;
                        
                        if (isDelivery && !courierVal && order.notes) {
                          const courierMatch = order.notes.match(/Courier Choice:\s*([^\n]+)/i);
                          if (courierMatch) courierVal = courierMatch[1];
                        }
                        if (isDelivery && !addressVal && order.notes) {
                          const addressMatch = order.notes.match(/Delivery Address:\s*([^\n]+)/i);
                          if (addressMatch) addressVal = addressMatch[1];
                        }

                        if (isDelivery) {
                          return (
                            <div className="mt-1.5 p-1.5 bg-slate-50 border border-slate-200 rounded-md text-[10px] text-slate-700 space-y-0.5">
                              <span className="font-semibold text-slate-900">Delivery via {courierVal || 'Courier'}</span>
                              <div className="text-slate-500 truncate max-w-[200px]">{addressVal || 'Address not specified'}</div>
                            </div>
                          );
                        } else if (isPickup) {
                          return (
                            <div className="mt-1">
                              <span className="inline-flex items-center text-[10px] font-medium text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                                Store Pickup
                              </span>
                            </div>
                          );
                        }
                        return null;
                      })()}

                      {/* Customer Cloud Design Download Link */}
                      {(() => {
                        let linkVal = order.designLink;
                        if (!linkVal && order.notes) {
                          const linkMatch = order.notes.match(/Design Link:\s*([^\n]+)/i);
                          if (linkMatch && linkMatch[1].trim().startsWith('http')) {
                            linkVal = linkMatch[1].trim();
                          }
                        }
                        if (linkVal) {
                          return (
                            <div className="mt-1.5">
                              <a
                                href={linkVal}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-slate-700 hover:text-slate-950 bg-slate-100 hover:bg-slate-200 px-2 py-0.5 rounded text-[10px] font-medium transition-colors cursor-pointer"
                                title={linkVal}
                              >
                                <Link className="w-3 h-3" />
                                <span>Artwork File</span>
                                <ExternalLink className="w-2.5 h-2.5 opacity-60" />
                              </a>
                            </div>
                          );
                        }
                        return null;
                      })()}
                    </td>
                    <td className="px-4 py-3.5 font-mono text-slate-500 text-xs">
                      {order.items.reduce((sum, item) => sum + item.quantity, 0)} pcs
                    </td>
                    <td className="px-4 py-3.5 font-mono text-[11px]">
                      <span className="block font-medium text-slate-900">₱{order.grandTotal.toLocaleString()}</span>
                      {order.remainingBalance > 0 ? (
                        <span className="block text-amber-700 font-medium">Bal: ₱{order.remainingBalance.toLocaleString()}</span>
                      ) : (
                        <span className="block text-emerald-700 font-medium">Paid</span>
                      )}
                      
                      {/* Payment Status Badge */}
                      <div className="mt-1">
                        {order.paymentType === 'Pending - Waiting for Payment' ? (
                          <span className="text-[10px] text-rose-700 bg-rose-50 border border-rose-200 px-1.5 py-0.2 rounded font-medium">
                            Awaiting Payment
                          </span>
                        ) : order.paymentType === 'Down Payment' ? (
                          <span className="text-[10px] text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.2 rounded font-medium">
                            Down Payment
                          </span>
                        ) : (
                          <span className="text-[10px] text-emerald-800 bg-emerald-50 border border-emerald-200 px-1.5 py-0.2 rounded font-medium">
                            Full Settlement
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3.5">
                      <button
                        onClick={() => updateOrderStatus(order.id, order.status)}
                        className={`px-2.5 py-1 rounded-full text-[10px] font-medium border ${statusStyle} hover:opacity-85 transition-opacity flex items-center gap-1.5 cursor-pointer`}
                      >
                        <span className="h-1.5 w-1.5 rounded-full bg-current block" />
                        {order.status}
                        {order.status !== 'Completed' && <ArrowRight className="w-2.5 h-2.5 text-current inline" />}
                      </button>
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          onClick={() => handleOpenEditModal(order)}
                          className="text-slate-600 hover:text-slate-900 p-1.5 rounded-md hover:bg-slate-100 transition-colors cursor-pointer border border-slate-200"
                          title="Edit Order Details"
                        >
                          <Edit className="w-3.5 h-3.5" />
                        </button>

                        {order.remainingBalance > 0 && (
                          <button
                            onClick={() => settleRemainingBalance(order)}
                            className="text-emerald-700 hover:text-emerald-900 bg-emerald-50 hover:bg-emerald-100 p-1.5 rounded-md transition-colors text-xs font-medium flex items-center gap-1 cursor-pointer border border-emerald-200"
                            title="Settle Outstanding Downpayment"
                          >
                            <DollarSign className="w-3.5 h-3.5" />
                            <span className="hidden md:inline text-[10px]">Settle</span>
                          </button>
                        )}
                        <button
                          onClick={() => onViewReceipt(order)}
                          className="text-slate-600 hover:text-slate-900 p-1.5 rounded-md hover:bg-slate-100 border border-slate-200 transition-colors cursor-pointer"
                          title="Generate printable receipt"
                        >
                          <Receipt className="w-3.5 h-3.5" />
                        </button>
                        {userRole === 'Manager' && (
                          <button
                            onClick={() => deleteOrder(order.id)}
                            className="text-rose-600 hover:text-rose-700 p-1.5 rounded-md hover:bg-rose-50 border border-transparent hover:border-rose-100 transition-colors cursor-pointer"
                            title="Delete order"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}

              {filteredOrders.length === 0 && (
                <tr>
                  <td colSpan={7} className="text-center py-10 text-slate-400 font-medium">
                    No matching orders found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* EDIT DETAILS MODAL */}
      <AnimatePresence>
        {editingOrder && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F172A]/65 backdrop-blur-2xs overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              className="bg-white w-full max-w-lg rounded-3xl shadow-2xl border border-slate-200 overflow-hidden text-[#0F172A] my-8"
            >
              {/* Header */}
              <div className="bg-[#0F172A] px-6 py-5 flex items-center justify-between text-white border-b border-slate-800">
                <div className="flex items-center gap-2.5">
                  <div className="bg-[#FCC302]/20 p-1.5 rounded-lg text-[#FCC302]">
                    <Edit className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-sans font-bold text-sm uppercase tracking-wide">Edit Order Details</h3>
                    <p className="text-[10px] font-mono tracking-widest text-[#38D4FC] leading-none mt-0.5">Order ID: {editingOrder.id}</p>
                  </div>
                </div>
                <button
                  onClick={() => setEditingOrder(null)}
                  className="p-1 text-white/75 hover:text-white rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="h-[2px] jkm-spectrum-bar shrink-0" />

              {/* Tab Selector */}
              <div className="flex border-b border-slate-200 bg-[#F8FAFC] px-6">
                <button
                  type="button"
                  onClick={() => setActiveEditTab('details')}
                  className={`py-3 text-[10px] md:text-xs font-bold uppercase tracking-wider border-b-2 px-4 transition-all cursor-pointer ${
                    activeEditTab === 'details'
                      ? 'border-[#0284C7] text-[#0F172A]'
                      : 'border-transparent text-slate-500 hover:text-[#0F172A]'
                  }`}
                >
                  General Details
                </button>
                <button
                  type="button"
                  onClick={() => setActiveEditTab('tracking')}
                  className={`py-3 text-[10px] md:text-xs font-bold uppercase tracking-wider border-b-2 px-4 transition-all cursor-pointer ${
                    activeEditTab === 'tracking'
                      ? 'border-[#0284C7] text-[#0F172A]'
                      : 'border-transparent text-slate-500 hover:text-[#0F172A]'
                  }`}
                >
                  Tracking & Milestones
                </button>
                <button
                  type="button"
                  onClick={() => setActiveEditTab('payment-files')}
                  className={`py-3 text-[10px] md:text-xs font-bold uppercase tracking-wider border-b-2 px-4 transition-all cursor-pointer ${
                    activeEditTab === 'payment-files'
                      ? 'border-[#0284C7] text-[#0F172A]'
                      : 'border-transparent text-slate-500 hover:text-[#0F172A]'
                  }`}
                >
                  Payments & Files
                </button>
              </div>

              {/* Form */}
              <form onSubmit={handleSaveEdit} className="p-6 space-y-4 max-h-[70vh] overflow-y-auto">
                {activeEditTab === 'details' ? (
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-4">
                      {/* Customer Name */}
                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Customer Name</label>
                        <input
                          type="text"
                          required
                          value={editCustomerName}
                          onChange={(e) => setEditCustomerName(e.target.value)}
                          className="w-full bg-slate-50 border border-slate-200 px-3.5 py-2 rounded-xl text-xs font-semibold focus:outline-none focus:border-[#0284C7] transition-colors"
                        />
                      </div>

                      {/* Customer Contact */}
                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Contact Number</label>
                        <input
                          type="text"
                          value={editCustomerContact}
                          onChange={(e) => setEditCustomerContact(e.target.value)}
                          className="w-full bg-slate-50 border border-slate-200 px-3.5 py-2 rounded-xl text-xs font-semibold focus:outline-none focus:border-[#0284C7] transition-colors"
                        />
                      </div>
                    </div>

                    {/* Customer Email (Optional) */}
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                        Customer Email (Optional — For Status &amp; Receipt Updates)
                      </label>
                      <input
                        type="email"
                        placeholder="Optional: customer@email.com"
                        value={editCustomerEmail}
                        onChange={(e) => setEditCustomerEmail(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-200 px-3.5 py-2 rounded-xl text-xs font-semibold focus:outline-none focus:border-[#0284C7] transition-colors"
                      />
                    </div>

                    {/* Product Name Dropdown Sourced from POS */}
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Product Purchased</label>
                      <select
                        required
                        value={editProductName}
                        onChange={(e) => {
                          setEditProductName(e.target.value);
                          const matched = PRODUCTS.find(p => p.name === e.target.value);
                          if (matched) {
                            setEditSubtotal(matched.basePrice * editQuantity);
                          }
                        }}
                        className="w-full bg-slate-50 border border-slate-200 px-3.5 py-2.5 rounded-xl text-xs font-semibold focus:outline-none focus:border-[#0284C7] transition-colors"
                      >
                        <option value="">-- Select Product --</option>
                        {PRODUCTS.map(p => (
                          <option key={p.id} value={p.name}>{p.name} (₱{p.basePrice})</option>
                        ))}
                        <option value="Customized Print">Customized Print</option>
                        {!PRODUCTS.some(p => p.name === editProductName) && editProductName !== 'Customized Print' && editProductName !== '' && (
                          <option value={editProductName}>{editProductName}</option>
                        )}
                      </select>
                    </div>

                    <div className="grid grid-cols-3 gap-4">
                      {/* Quantity */}
                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Qty</label>
                        <input
                          type="number"
                          required
                          min={1}
                          value={editQuantity}
                          onChange={(e) => {
                            const val = Number(e.target.value) || 1;
                            setEditQuantity(val);
                            const matched = PRODUCTS.find(p => p.name === editProductName);
                            if (matched) {
                              setEditSubtotal(matched.basePrice * val);
                            }
                          }}
                          className="w-full bg-slate-50 border border-slate-200 px-3.5 py-2 rounded-xl text-xs font-semibold focus:outline-none focus:border-[#0284C7] transition-colors"
                        />
                      </div>

                      {/* Subtotal */}
                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Subtotal (₱)</label>
                        <input
                          type="number"
                          required
                          min={0}
                          value={editSubtotal}
                          onChange={(e) => setEditSubtotal(Number(e.target.value) || 0)}
                          className="w-full bg-slate-50 border border-slate-200 px-3.5 py-2 rounded-xl text-xs font-semibold focus:outline-none focus:border-[#0284C7] transition-colors"
                        />
                      </div>

                      {/* Discount */}
                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Discount (₱)</label>
                        <input
                          type="number"
                          min={0}
                          value={editDiscount}
                          onChange={(e) => setEditDiscount(Number(e.target.value) || 0)}
                          className="w-full bg-slate-50 border border-slate-200 px-3.5 py-2 rounded-xl text-xs font-semibold focus:outline-none focus:border-[#0284C7] transition-colors"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      {/* Down Payment */}
                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Down Payment (₱)</label>
                        <input
                          type="number"
                          min={0}
                          value={editDownPayment}
                          onChange={(e) => setEditDownPayment(Number(e.target.value) || 0)}
                          className="w-full bg-slate-50 border border-slate-200 px-3.5 py-2 rounded-xl text-xs font-semibold focus:outline-none focus:border-[#0284C7] transition-colors"
                        />
                      </div>

                      {/* Payment Method */}
                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Payment Method</label>
                        <select
                          value={editPaymentMethod}
                          onChange={(e) => setEditPaymentMethod(e.target.value as PaymentMethod)}
                          className="w-full bg-slate-50 border border-slate-200 px-3.5 py-2 rounded-xl text-xs font-semibold focus:outline-none focus:border-[#0284C7] transition-colors"
                        >
                          <option value="GCash">GCash</option>
                          <option value="Cash">Cash</option>
                          <option value="Bank Transfer">Bank Transfer</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      {/* Payment Type Selection (Conditional for Online orders vs POS) */}
                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Payment Status</label>
                        {editingOrder.id.startsWith('JKM-ONLINE') ? (
                          <select
                            value={editPaymentType}
                            onChange={(e) => setEditPaymentType(e.target.value as PaymentType)}
                            className="w-full bg-white border border-slate-200 px-3.5 py-2.5 rounded-xl text-xs font-bold text-[#0F172A] focus:outline-none focus:border-[#0284C7] transition-colors"
                          >
                            <option value="Pending Payment Verification">Pending Payment Verification</option>
                            <option value="Down Payment Received">Down Payment Received</option>
                            <option value="Partially Paid">Partially Paid</option>
                            <option value="Fully Paid">Fully Paid</option>
                            <option value="Payment Settled">Payment Settled</option>
                          </select>
                        ) : (
                          <select
                            value={editPaymentType}
                            onChange={(e) => setEditPaymentType(e.target.value as PaymentType)}
                            className="w-full bg-white border border-slate-200 px-3.5 py-2.5 rounded-xl text-xs font-bold text-[#0F172A] focus:outline-none focus:border-[#0284C7] transition-colors"
                          >
                            <option value="Full Payment">Full Payment (Walk-In)</option>
                            <option value="Down Payment">Down Payment (Walk-In)</option>
                            <option value="Pending - Waiting for Payment">Pending - Waiting for Payment</option>
                          </select>
                        )}
                      </div>

                      {/* Delivery Method */}
                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Fulfillment Method</label>
                        <select
                          value={editDeliveryMethod}
                          onChange={(e) => setEditDeliveryMethod(e.target.value as 'pickup' | 'delivery')}
                          className="w-full bg-white border border-slate-200 px-3.5 py-2 rounded-xl text-xs font-semibold focus:outline-none focus:border-[#0284C7] transition-colors"
                        >
                          <option value="pickup">Pick-up at GHQ</option>
                          <option value="delivery">Courier Delivery</option>
                        </select>
                      </div>
                    </div>

                    {editDeliveryMethod === 'delivery' && (
                      <div className="grid grid-cols-2 gap-4 p-3 bg-[#E0F2FE]/60 border border-sky-200 rounded-2xl animate-fadeIn">
                        {/* Courier */}
                        <div className="space-y-1">
                          <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Courier</label>
                          <select
                            value={editSelectedCourier}
                            onChange={(e) => setEditSelectedCourier(e.target.value)}
                            className="w-full bg-white border border-slate-200 px-3 py-1.5 rounded-xl text-xs font-semibold focus:outline-none focus:border-[#0284C7] transition-colors"
                          >
                            <option value="Lalamove">Lalamove</option>
                            <option value="Joyride">Joyride</option>
                            <option value="Grab">Grab</option>
                            <option value="J&T Express">J&T Express</option>
                          </select>
                        </div>

                        {/* Address */}
                        <div className="space-y-1">
                          <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Delivery Address</label>
                          <input
                            type="text"
                            value={editDeliveryAddress}
                            onChange={(e) => setEditDeliveryAddress(e.target.value)}
                            className="w-full bg-white border border-slate-200 px-3 py-1.5 rounded-xl text-xs font-semibold focus:outline-none focus:border-[#0284C7] transition-colors"
                          />
                        </div>
                      </div>
                    )}

                    {/* Design Cloud Link */}
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Design Cloud Link</label>
                      <input
                        type="url"
                        placeholder="Paste Drive, Canva, Dropbox, Imgur, etc."
                        value={editDesignLink}
                        onChange={(e) => setEditDesignLink(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-200 px-3.5 py-2 rounded-xl text-xs font-semibold focus:outline-none focus:border-[#0284C7] transition-colors"
                      />
                    </div>

                    {/* Additional Notes */}
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Internal Notes / Instructions</label>
                      <textarea
                        rows={2}
                        value={editNotes}
                        onChange={(e) => setEditNotes(e.target.value)}
                        className="w-full bg-slate-50 border border-slate-200 px-3.5 py-2 rounded-xl text-xs font-semibold focus:outline-none focus:border-[#0284C7] transition-colors"
                      />
                    </div>
                  </div>
                ) : activeEditTab === 'tracking' ? (
                  // TRACKING AND MILESTONES TAB
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-4">
                      {/* Estimated Completion Date */}
                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Est. Completion Date</label>
                        <input
                          type="date"
                          value={editEstimatedCompletionDate}
                          onChange={(e) => setEditEstimatedCompletionDate(e.target.value)}
                          className="w-full bg-slate-50 border border-slate-200 px-3.5 py-2 rounded-xl text-xs font-semibold focus:outline-none focus:border-[#0284C7] transition-colors"
                        />
                      </div>

                      {/* Overall Fulfillment Status */}
                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Fulfillment Status</label>
                        <select
                          value={editStatus}
                          onChange={(e) => setEditStatus(e.target.value as OrderStatus)}
                          className="w-full bg-white border border-slate-200 px-3.5 py-2.5 rounded-xl text-xs font-bold text-[#0F172A] focus:outline-none focus:border-[#0284C7] transition-colors"
                        >
                          <option value="Pending">Pending</option>
                          <option value="Order Received">Order Received</option>
                          <option value="Payment Verified">Payment Verified</option>
                          <option value="Preparing Design">Preparing Design</option>
                          <option value="Waiting for Approval">Waiting for Approval</option>
                          <option value="Printing in Progress">Printing in Progress</option>
                          <option value="Quality Checking">Quality Checking</option>
                          <option value="Ready for Pickup">Ready for Pickup</option>
                          <option value="Out for Delivery">Out for Delivery</option>
                          <option value="Delivered">Delivered</option>
                          <option value="Completed">Completed</option>
                          <option value="Cancelled">Cancelled</option>
                        </select>
                      </div>
                    </div>

                    {(() => {
                      const targetEmail = resolveCustomerRegisteredEmail({
                        customerName: editCustomerName,
                        customerContact: editCustomerContact,
                        customerEmail: editCustomerEmail,
                      });
                      return (
                        <div className={`px-3 py-2 rounded-xl border text-[11px] flex items-center gap-2 ${
                          targetEmail
                            ? 'bg-[#E0F2FE]/60 border-sky-200 text-[#0F172A]'
                            : 'bg-slate-50 border-slate-200 text-slate-500'
                        }`}>
                          <Mail className={`w-3.5 h-3.5 shrink-0 ${targetEmail ? 'text-[#0284C7]' : 'text-slate-400'}`} />
                          <span>
                            {targetEmail
                              ? `Saving status or milestone changes will automatically email ${targetEmail}.`
                              : 'No customer email on file. Add an email in General Details to send automatic status updates.'}
                          </span>
                        </div>
                      );
                    })()}

                    {editDeliveryMethod === 'delivery' && (
                      <div className="grid grid-cols-2 gap-4 p-3 bg-slate-50 border border-slate-200 rounded-2xl">
                        {/* Delivery Status */}
                        <div className="space-y-1">
                          <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Courier State</label>
                          <select
                            value={editDeliveryStatus}
                            onChange={(e) => setEditDeliveryStatus(e.target.value)}
                            className="w-full bg-white border border-slate-200 px-3 py-1.5 rounded-xl text-xs font-semibold focus:outline-none"
                          >
                            <option value="Waiting for Shipment">Waiting for Shipment</option>
                            <option value="Packed">Packed</option>
                            <option value="Shipped">Shipped</option>
                            <option value="Out for Delivery">Out for Delivery</option>
                            <option value="Delivered">Delivered</option>
                          </select>
                        </div>

                        {/* Date Shipped */}
                        <div className="space-y-1">
                          <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Date Shipped</label>
                          <input
                            type="date"
                            value={editDateShipped}
                            onChange={(e) => setEditDateShipped(e.target.value)}
                            className="w-full bg-white border border-slate-200 px-3 py-1 rounded-xl text-xs font-semibold"
                          />
                        </div>
                      </div>
                    )}

                    {/* Progress Milestone Append Form */}
                    <div className="bg-[#F8FAFC] p-4 rounded-2xl border border-slate-200 space-y-3">
                      <div className="flex items-center gap-1.5 pb-2 border-b border-slate-200">
                        <span className="h-2 w-2 rounded-full bg-[#0284C7]" />
                        <h4 className="font-sans font-bold text-xs text-[#0F172A] uppercase tracking-wider">Add Progress Update (Timeline)</h4>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Status Milestone</label>
                          <select
                            value={newMilestoneStatus}
                            onChange={(e) => setNewMilestoneStatus(e.target.value as OrderStatus)}
                            className="w-full bg-white border border-slate-200 px-3 py-1.5 rounded-xl text-xs font-semibold"
                          >
                            <option value="Order Received">Order Received</option>
                            <option value="Payment Verified">Payment Verified</option>
                            <option value="Preparing Design">Preparing Design</option>
                            <option value="Waiting for Approval">Waiting for Approval</option>
                            <option value="Printing in Progress">Printing in Progress</option>
                            <option value="Quality Checking">Quality Checking</option>
                            <option value="Ready for Pickup">Ready for Pickup</option>
                            <option value="Out for Delivery">Out for Delivery</option>
                            <option value="Delivered">Delivered</option>
                            <option value="Completed">Completed</option>
                            <option value="Cancelled">Cancelled</option>
                          </select>
                        </div>

                        <div className="space-y-1">
                          <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Simulated Photo Attachment</label>
                          <select
                            value={newMilestoneImage}
                            onChange={(e) => setNewMilestoneImage(e.target.value)}
                            className="w-full bg-white border border-slate-200 px-3 py-1.5 rounded-xl text-xs font-semibold"
                          >
                            <option value="">No Photo Attached</option>
                            <option value="/gqr.jpg">GCash Official Payment QR / Verified</option>
                            <option value="/colored.jpg">Full Color Photo Proofing Output</option>
                            <option value="/tshirtcover.jpg">DTF Heat Press Apparel Printing</option>
                            <option value="/mug2.jpg">Custom Sublimation Mug Production</option>
                            <option value="/lyceum.png">Bound Wirebook Journal Finished Batch</option>
                          </select>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Remarks / Public Note for Customer</label>
                        <textarea
                          placeholder="Provide details about the progress of this order update..."
                          value={newMilestoneNote}
                          onChange={(e) => setNewMilestoneNote(e.target.value)}
                          rows={2}
                          className="w-full bg-white border border-slate-200 px-3 py-2 rounded-xl text-xs font-semibold"
                        />
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          if (!newMilestoneNote.trim()) {
                            toast.error('Please input a milestone remark.');
                            return;
                          }
                          const todayStr = new Date().toLocaleDateString('en-CA');
                          const timeStr = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
                          const nextItem = {
                            status: newMilestoneStatus,
                            timestamp: `${todayStr} ${timeStr}`,
                            note: newMilestoneNote.trim(),
                            images: newMilestoneImage ? [newMilestoneImage] : []
                          };

                          const updatedTimeline = [...(editingOrder.trackingUpdates || []), nextItem];
                          setEditingOrder({
                            ...editingOrder,
                            trackingUpdates: updatedTimeline
                          });
                          setEditStatus(newMilestoneStatus);
                          setNewMilestoneNote('');
                          setNewMilestoneImage('');
                          toast.success('Progress milestone added directly!');
                        }}
                        className="w-full bg-[#0F172A] hover:bg-[#1E293B] text-white py-2 rounded-xl text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer flex items-center justify-center gap-1"
                      >
                        <CheckCircle2 className="w-4 h-4 text-[#FCC302]" />
                        Append Milestone Update
                      </button>
                    </div>

                    {/* Timeline Tracker Milestones Preview list */}
                    <div className="space-y-2">
                      <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">Current Milestone Timeline</span>
                      <div className="space-y-2 max-h-[160px] overflow-y-auto pr-1 bg-white p-2.5 rounded-xl border border-slate-200">
                        {(!editingOrder.trackingUpdates || editingOrder.trackingUpdates.length === 0) ? (
                          <p className="text-[10px] text-slate-400 italic text-center py-4">No tracking history milestones logged yet.</p>
                        ) : (
                          editingOrder.trackingUpdates.map((m, idx) => (
                            <div key={idx} className="bg-[#F8FAFC] p-2.5 rounded-lg border border-slate-200 flex justify-between items-start text-[11px] gap-2">
                              <div className="space-y-1">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="font-bold text-[#0F172A] uppercase font-mono text-[9px] bg-[#E0F2FE] px-1.5 py-0.5 rounded-md border border-sky-200">{m.status}</span>
                                  <span className="text-[9px] text-slate-400 font-mono font-bold">{m.timestamp}</span>
                                </div>
                                <p className="text-slate-600 leading-normal text-[10px] font-medium">{m.note}</p>
                                {m.images && m.images.length > 0 && (
                                  <div className="flex gap-1.5 pt-1">
                                    {m.images.map((img, iIndex) => (
                                      <img key={iIndex} src={img} alt="Attachment Proof" className="w-8 h-8 rounded object-cover border border-slate-200" />
                                    ))}
                                  </div>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  const updatedTimeline = editingOrder.trackingUpdates?.filter((_, itemI) => itemI !== idx) || [];
                                  setEditingOrder({
                                    ...editingOrder,
                                    trackingUpdates: updatedTimeline
                                  });
                                  toast.success('Milestone removed!');
                                }}
                                className="text-slate-400 hover:text-rose-500 transition-colors p-0.5"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </div>
                ) : (
                  // PAYMENTS & FILES TAB
                  <div className="space-y-6">
                    {/* Customer Uploaded Files */}
                    <div className="bg-white p-4.5 rounded-2xl border border-slate-200 space-y-3">
                      <div className="flex items-center gap-1.5 pb-2 border-b border-slate-200">
                        <FileText className="w-4 h-4 text-[#0284C7]" />
                        <h4 className="font-sans font-bold text-xs text-[#0F172A] uppercase tracking-wider">Customer Uploaded Files ({editingOrder.uploadedFiles?.length || 0})</h4>
                      </div>

                      {(!editingOrder.uploadedFiles || editingOrder.uploadedFiles.length === 0) ? (
                        <p className="text-[10px] text-slate-400 italic text-center py-4">No layout or image files uploaded for this order.</p>
                      ) : (
                        <div className="space-y-2 max-h-[180px] overflow-y-auto">
                          {editingOrder.uploadedFiles.map((file, fIdx) => {
                            const dlKey = `admin-file-${editingOrder.id}-${fIdx}`;
                            const isImg = file.url.startsWith('data:image/') || /\.(png|jpe?g|webp|gif)$/i.test(file.name);
                            return (
                              <div key={fIdx} className="bg-[#F8FAFC] p-3 rounded-xl border border-slate-200 flex justify-between items-center text-[11px] gap-2">
                                <div className="min-w-0 flex-1">
                                  <span className="font-bold text-[#0F172A] block truncate" title={file.name}>{file.name}</span>
                                  <span className="text-slate-500 font-mono text-[9px] block">Size: {file.size || 'Unknown'} · Uploaded: {file.date || 'N/A'}</span>
                                </div>
                                <div className="flex gap-1.5">
                                  {isImg && (
                                    <button
                                      type="button"
                                      onClick={() => setAdminLightbox({
                                        url: file.url,
                                        title: file.name,
                                        category: file.category || 'Customer File',
                                        downloadFilename: file.name
                                      })}
                                      className="bg-[#E0F2FE] hover:bg-sky-200 text-[#0284C7] p-2 rounded-lg transition-colors flex items-center justify-center cursor-pointer"
                                      title="Preview Image"
                                    >
                                      <Eye className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    disabled={downloadingAdminKey === dlKey}
                                    onClick={() => downloadAsset({
                                      url: file.url,
                                      filename: file.name,
                                      onStart: () => setDownloadingAdminKey(dlKey),
                                      onSuccess: (name) => { setDownloadingAdminKey(null); toast.success(`Downloaded ${name}`); },
                                      onError: (err) => { setDownloadingAdminKey(null); toast.error(err); }
                                    })}
                                    className="bg-slate-100 hover:bg-slate-200 text-slate-700 p-2 rounded-lg transition-colors flex items-center justify-center cursor-pointer disabled:opacity-50"
                                    title="Download Original File"
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Payment Submissions */}
                    <div className="bg-slate-50 p-4.5 rounded-2xl border border-slate-200/60 space-y-3">
                      <div className="flex items-center gap-1.5 pb-2 border-b border-slate-200">
                        <DollarSign className="w-4 h-4 text-emerald-500" />
                        <h4 className="font-sans font-black text-xs text-slate-700 uppercase tracking-wider">GCash / Bank Payment Proofs ({editingOrder.paymentSubmissions?.length || 0})</h4>
                      </div>

                      {(!editingOrder.paymentSubmissions || editingOrder.paymentSubmissions.length === 0) ? (
                        <p className="text-[10px] text-slate-400 italic text-center py-4">No manual payment verification requests submitted yet.</p>
                      ) : (
                        <div className="space-y-2.5 max-h-[250px] overflow-y-auto">
                          {editingOrder.paymentSubmissions.map((sub, sIdx) => (
                            <div key={sub.id || sIdx} className="bg-white p-3.5 rounded-xl border border-slate-100 space-y-3">
                              <div className="flex justify-between items-start gap-2">
                                <div className="space-y-0.5">
                                  <span className="font-bold text-slate-800 text-xs block">₱{sub.amount.toLocaleString()} via {sub.method}</span>
                                  <span className="text-slate-500 text-[10px] block font-mono font-bold">Reference Number: {sub.referenceNumber}</span>
                                  <span className="text-slate-400 text-[9px] block">Submitted Date: {sub.date || 'N/A'}</span>
                                </div>
                                <span className={`text-[9px] font-bold uppercase px-2 py-0.5 rounded-full ${
                                  sub.status === 'Approved'
                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                    : sub.status === 'Rejected'
                                    ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                    : 'bg-[#FEF9C3] text-[#0F172A] border border-[#FCC302]'
                                }`}>
                                  {sub.status}
                                </span>
                              </div>

                              {sub.proofImage && (
                                <div className="border border-slate-100 rounded-xl overflow-hidden bg-slate-50 relative aspect-[16/9] group max-h-[140px]">
                                  <img 
                                    src={sub.proofImage} 
                                    alt="Payment Receipt Proof" 
                                    className="w-full h-full object-cover"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => setAdminLightbox({
                                      url: sub.proofImage!,
                                      title: `Payment Proof · ${sub.referenceNumber}`,
                                      category: `${sub.method} Receipt`,
                                      downloadFilename: `${editingOrder.id}-payment-${sub.referenceNumber}`
                                    })}
                                    className="w-full absolute inset-0 bg-slate-950/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white gap-1.5 font-bold text-xs cursor-pointer"
                                  >
                                    <Eye className="w-4 h-4" />
                                    View & Download Receipt
                                  </button>
                                </div>
                              )}

                              {sub.status === 'Pending' && (
                                <div className="flex gap-2 pt-1">
                                  <button
                                    type="button"
                                    onClick={() => handleApprovePayment(sub.id)}
                                    className="flex-1 bg-emerald-500 hover:bg-emerald-600 text-white font-bold text-[10px] py-1.5 px-3 rounded-lg uppercase tracking-wider transition-colors flex items-center justify-center gap-1 cursor-pointer"
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                    Approve
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleRejectPayment(sub.id)}
                                    className="flex-1 bg-rose-500 hover:bg-rose-600 text-white font-bold text-[10px] py-1.5 px-3 rounded-lg uppercase tracking-wider transition-colors flex items-center justify-center gap-1 cursor-pointer"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                    Reject
                                  </button>
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Auto summary calculation display always visible at the footer */}
                <div className="p-4 bg-[#0F172A] rounded-2xl text-white space-y-1 font-mono text-[11px] leading-relaxed tabular-nums">
                  <div className="flex justify-between font-semibold">
                    <span>Subtotal:</span>
                    <span>₱{editSubtotal.toLocaleString()}</span>
                  </div>
                  {editDiscount > 0 && (
                    <div className="flex justify-between text-[#FCC302]">
                      <span>Discount Applied:</span>
                      <span>- ₱{editDiscount.toLocaleString()}</span>
                    </div>
                  )}
                  <div className="flex justify-between font-bold text-xs text-[#38D4FC] border-t border-white/15 pt-1">
                    <span>Grand Total:</span>
                    <span>₱{Math.max(0, editSubtotal - editDiscount).toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between text-[#FCC302] border-t border-white/10 pt-1">
                    <span>Amount Received / DP:</span>
                    <span>₱{editDownPayment.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between font-bold text-xs text-emerald-300 border-t border-white/15 pt-1">
                    <span>Remaining Balance:</span>
                    <span>₱{Math.max(0, (editSubtotal - editDiscount) - editDownPayment).toLocaleString()}</span>
                  </div>
                </div>

                {/* Submit buttons */}
                <div className="flex gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setEditingOrder(null)}
                    className="flex-1 bg-white border border-slate-200 hover:bg-slate-100 text-[#0F172A] py-3 rounded-xl text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="flex-1 bg-[#0F172A] hover:bg-[#1E293B] text-white py-3 rounded-xl text-xs font-bold uppercase tracking-wider shadow-sm transition-colors cursor-pointer"
                  >
                    Save & Update Details
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* SETTLE BALANCE MODAL */}
      <AnimatePresence>
        {settlingOrder && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              transition={{ duration: 0.2 }}
              className="bg-white w-full max-w-md rounded-3xl shadow-2xl border border-slate-100 overflow-hidden text-slate-800"
            >
              {/* Header */}
              <div className="bg-emerald-600 px-6 py-5 flex items-center justify-between text-white">
                <div className="flex items-center gap-2">
                  <DollarSign className="w-5 h-5 text-emerald-100" />
                  <div>
                    <h3 className="font-sans font-black text-sm uppercase tracking-wide">Settle Remaining Balance</h3>
                    <p className="text-[10px] text-emerald-100/90 font-mono">Order: {settlingOrder.id}</p>
                  </div>
                </div>
                <button
                  onClick={() => setSettlingOrder(null)}
                  className="p-1 text-emerald-100 hover:text-white rounded-lg hover:bg-emerald-700/50 transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Form Content */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!settlingOrder) return;

                  const amt = Number(settleAmount) || 0;
                  if (amt <= 0) {
                    toast.error('Payment amount must be greater than zero.');
                    return;
                  }

                  const updatedOrders = orders.map(o => {
                    if (o.id === settlingOrder.id) {
                      const newAmountPaid = o.amountPaid + amt;
                      const newRemaining = Math.max(0, o.remainingBalance - amt);
                      
                      // Payment status update
                      const isFullyPaid = newRemaining <= 0;
                      const newPayType = isFullyPaid ? 'Fully Paid' : 'Partially Paid';

                      const todayStr = new Date().toLocaleDateString('en-CA');
                      const timeStr = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
                      const currentTimeline = [...(o.trackingUpdates || [])];
                      currentTimeline.push({
                        status: isFullyPaid ? ('Payment Verified' as const) : o.status,
                        timestamp: `${todayStr} ${timeStr}`,
                        note: `Payment of ₱${amt} verified via ${settleMethod}. ${settleNotes ? `Ref: ${settleNotes}.` : ''} Remaining balance: ₱${newRemaining.toLocaleString()}`,
                        images: []
                      });

                      return {
                        ...o,
                        amountPaid: newAmountPaid,
                        remainingBalance: newRemaining,
                        paymentType: newPayType as any,
                        paymentMethod: settleMethod,
                        trackingUpdates: currentTimeline,
                        // If it is fully paid, maybe transition status if ready
                        status: (isFullyPaid && o.status === 'Order Received') ? 'Payment Verified' as const : o.status
                      };
                    }
                    return o;
                  });

                  onUpdateOrders(updatedOrders);
                  setSettlingOrder(null);
                  toast.success(`Payment of ₱${amt.toLocaleString()} verified & logged via ${settleMethod}.`);
                }}
                className="p-6 space-y-4"
              >
                {/* Info summary */}
                <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100 space-y-2">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-500 font-bold">Customer:</span>
                    <span className="text-slate-800 font-black">{settlingOrder.customerName}</span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-500 font-bold">Grand Total:</span>
                    <span className="text-slate-800 font-black">₱{settlingOrder.grandTotal.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between text-xs border-t border-slate-200/60 pt-2 text-emerald-600 font-black">
                    <span>Outstanding Balance:</span>
                    <span>₱{settlingOrder.remainingBalance.toLocaleString()}</span>
                  </div>
                </div>

                {/* Settle Amount */}
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Settle Amount (₱) *</label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={settlingOrder.remainingBalance}
                    value={settleAmount}
                    onChange={(e) => setSettleAmount(Number(e.target.value) || 0)}
                    className="w-full bg-slate-50 border border-slate-200 px-4 py-2.5 rounded-xl text-sm font-black focus:outline-none focus:border-emerald-500 transition-colors"
                  />
                </div>

                {/* Settle Payment Method */}
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Payment Method *</label>
                  <select
                    value={settleMethod}
                    onChange={(e) => setSettleMethod(e.target.value as PaymentMethod)}
                    className="w-full bg-slate-50 border border-slate-200 px-4 py-2.5 rounded-xl text-xs font-semibold focus:outline-none focus:border-emerald-500 transition-colors"
                  >
                    <option value="GCash">GCash</option>
                    <option value="Cash">Cash</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                  </select>
                </div>

                {/* Settle Notes */}
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Reference / Transaction ID / Notes</label>
                  <input
                    type="text"
                    placeholder="e.g. GCash Ref: #901239"
                    value={settleNotes}
                    onChange={(e) => setSettleNotes(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-200 px-4 py-2 rounded-xl text-xs font-medium focus:outline-none focus:border-emerald-500 transition-colors"
                  />
                </div>

                {/* Submit button */}
                <div className="flex gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setSettlingOrder(null)}
                    className="flex-1 bg-slate-100 hover:bg-slate-200 text-slate-700 py-3 rounded-xl text-xs font-black uppercase tracking-wider transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white py-3 rounded-xl text-xs font-black uppercase tracking-wider shadow-md shadow-emerald-500/10 transition-colors cursor-pointer"
                  >
                    Post Payment
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* REJECT PAYMENT REASON MODAL */}
      <AnimatePresence>
        {rejectPaymentModal && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-[#0F172A]/65 backdrop-blur-2xs">
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-slate-200 overflow-hidden text-[#0F172A]"
            >
              <div className="bg-[#0F172A] px-5 py-4 flex items-center justify-between text-white">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-[#FCC302]" />
                  <h3 className="font-semibold text-sm">Reject Payment Proof</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setRejectPaymentModal(null)}
                  className="p-1 text-white/75 hover:text-white rounded-lg cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={confirmRejectPayment} className="p-5 space-y-4">
                <div className="bg-[#F8FAFC] border border-slate-200 rounded-xl p-3 text-xs space-y-1">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Submitted Amount</span>
                    <span className="font-mono font-bold tabular-nums">₱{rejectPaymentModal.amount.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Reference</span>
                    <span className="font-mono font-medium">{rejectPaymentModal.method} • {rejectPaymentModal.referenceNumber}</span>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-[#0F172A]">Reason for rejection *</label>
                  <input
                    type="text"
                    required
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    placeholder="e.g., Invalid reference number, amount mismatch..."
                    className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-xs text-[#0F172A] focus:outline-none focus:border-[#0284C7]"
                  />
                </div>
                <div className="flex gap-2.5 justify-end pt-2 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => setRejectPaymentModal(null)}
                    className="px-4 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-[#0F172A] hover:bg-slate-100 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    Reject Payment
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* DELETE ORDER CONFIRMATION MODAL */}
      <AnimatePresence>
        {deleteOrderConfirmId && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-[#0F172A]/65 backdrop-blur-2xs">
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              className="bg-white w-full max-w-sm rounded-2xl shadow-2xl border border-slate-200 overflow-hidden text-[#0F172A]"
            >
              <div className="p-5 space-y-3">
                <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-semibold text-base text-[#0F172A]">Delete Order Record?</h3>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                    Are you sure you want to permanently remove order <span className="font-mono font-bold text-[#0F172A]">{deleteOrderConfirmId}</span>? This cannot be undone.
                  </p>
                </div>
              </div>
              <div className="px-5 py-3.5 bg-[#F8FAFC] border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDeleteOrderConfirmId(null)}
                  className="px-4 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-[#0F172A] hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={confirmDeleteOrder}
                  className="px-4 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
                >
                  Delete Order
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* ADVANCE ORDER STATUS CONFIRMATION MODAL */}
      <AnimatePresence>
        {statusAdvanceOrder && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-[#0F172A]/65 backdrop-blur-2xs">
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              className="bg-white w-full max-w-sm rounded-2xl shadow-2xl border border-slate-200 overflow-hidden text-[#0F172A]"
            >
              <div className="bg-[#0F172A] px-5 py-4 flex items-center justify-between text-white">
                <h3 className="font-semibold text-sm">Update Fulfillment Status</h3>
                <button
                  type="button"
                  onClick={() => setStatusAdvanceOrder(null)}
                  className="p-1 text-white/75 hover:text-white rounded-lg cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-5 space-y-3">
                <p className="text-xs text-slate-600 leading-relaxed">
                  Progress order <span className="font-mono font-bold text-[#0F172A]">{statusAdvanceOrder.id}</span> from{' '}
                  <span className="font-semibold text-[#0F172A]">"{statusAdvanceOrder.currentStatus}"</span> to{' '}
                  <span className="font-bold text-[#0284C7]">"{statusAdvanceOrder.nextStatus}"</span>?
                </p>
                {(() => {
                  const targetOrder = orders.find((o) => o.id === statusAdvanceOrder.id);
                  const targetEmail = targetOrder ? resolveCustomerRegisteredEmail(targetOrder) : null;
                  return targetEmail ? (
                    <div className="bg-[#E0F2FE]/60 border border-sky-200 rounded-xl px-3 py-2 text-[11px] text-[#0F172A] flex items-center gap-2">
                      <Mail className="w-3.5 h-3.5 text-[#0284C7] shrink-0" />
                      <span>
                        An email status update will be sent to <strong className="font-mono">{targetEmail}</strong>.
                      </span>
                    </div>
                  ) : null;
                })()}
                <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => setStatusAdvanceOrder(null)}
                    className="px-4 py-1.5 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-[#0F172A] hover:bg-slate-100 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={confirmUpdateOrderStatus}
                    className="px-4 py-1.5 rounded-xl bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs font-semibold cursor-pointer"
                  >
                    Update Status
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* UPDATE PAYMENT STATUS MODAL */}
      <AnimatePresence>
        {paymentStatusModalOrder && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-[#0F172A]/65 backdrop-blur-2xs">
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-slate-200 overflow-hidden text-[#0F172A]"
            >
              <div className="bg-[#0F172A] px-5 py-4 flex items-center justify-between text-white">
                <div className="flex items-center gap-2">
                  <DollarSign className="w-4 h-4 text-[#FCC302]" />
                  <div>
                    <h3 className="font-semibold text-sm">Update Payment Status</h3>
                    <p className="text-[10px] font-mono text-[#38D4FC]">{paymentStatusModalOrder.id} • {paymentStatusModalOrder.customerName}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPaymentStatusModalOrder(null)}
                  className="p-1 text-white/75 hover:text-white rounded-lg cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form onSubmit={confirmUpdatePaymentStatus} className="p-5 space-y-4">
                <div className="bg-[#F8FAFC] border border-slate-200 rounded-xl p-3 flex justify-between items-center text-xs">
                  <span className="text-slate-600 font-medium">Order Grand Total</span>
                  <span className="font-mono font-bold text-[#0F172A] tabular-nums">₱{paymentStatusModalOrder.grandTotal.toLocaleString()}</span>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-[#0F172A]">Payment Status</label>
                  <select
                    value={selectedPaymentType}
                    onChange={(e) => {
                      setSelectedPaymentType(e.target.value as PaymentType);
                      setPaymentModalError('');
                    }}
                    className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-xs font-semibold text-[#0F172A] focus:outline-none focus:border-[#0284C7]"
                  >
                    <option value="Full Payment">Full Payment (Mark as Paid)</option>
                    <option value="Down Payment">Down Payment (Log deposit & partial balance)</option>
                    <option value="Pending - Waiting for Payment">Pending - Waiting for Payment</option>
                  </select>
                </div>

                {selectedPaymentType === 'Down Payment' && (
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-[#0F172A]">Down Payment Amount Collected (₱)</label>
                    <input
                      type="number"
                      min={0}
                      max={paymentStatusModalOrder.grandTotal}
                      step="any"
                      required
                      value={downPaymentInput}
                      onChange={(e) => {
                        setDownPaymentInput(e.target.value);
                        setPaymentModalError('');
                      }}
                      placeholder="Enter deposit amount..."
                      className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-xs font-mono font-bold text-[#0F172A] focus:outline-none focus:border-[#0284C7]"
                    />
                  </div>
                )}

                {paymentModalError && (
                  <p className="text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 px-3 py-2 rounded-xl">
                    {paymentModalError}
                  </p>
                )}

                <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => setPaymentStatusModalOrder(null)}
                    className="px-4 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-[#0F172A] hover:bg-slate-100 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs font-semibold cursor-pointer"
                  >
                    Save Payment Status
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <ImageLightbox
        items={adminLightbox ? [adminLightbox] : []}
        currentIndex={adminLightbox ? 0 : null}
        onClose={() => setAdminLightbox(null)}
        onNavigate={() => {}}
      />
    </div>
  );
};
