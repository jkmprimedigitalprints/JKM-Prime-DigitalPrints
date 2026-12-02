/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  TrendingUp, 
  ShoppingCart, 
  Clock, 
  Package, 
  Cpu, 
  TrendingDown, 
  Scale, 
  FileText, 
  Search, 
  LogOut, 
  Printer, 
  X,
  Menu,
  ChevronRight,
  UserCheck,
  Image,
  Send,
  Users,
  Lock,
  Shield,
  Save,
  Calculator,
  Bell,
  Check,
  Trash2,
  Info,
  MessageSquare,
  FileUp,
  Tag,
  Film,
  Mail
} from 'lucide-react';
import { PRODUCTS, INITIAL_MATERIALS, INITIAL_EXPENSES } from '../utils/data';
import { Order, MaterialEquipment, Expense, Product, UserLog, InventoryItem, MonthlyReconciliationArchive } from '../types';
import { useToast } from './Toast';
import { BrandWaves } from './BrandWaves';
import { A6ReceiptPreview } from './FormalReceipt';
import { downloadFormalReceiptImage, downloadFormalReceiptPDF } from '../utils/receiptGenerator';
import { buildMonthlyArchiveRecord, getCompletedUnclosedPeriods } from '../utils/reconciliationUtils';
import {
  resolveCustomerRegisteredEmail,
  sendTransactionReceiptEmail,
  isValidEmail,
  detectOrderEmailEvent,
  notifyOrderUpdateByEmail,
} from '../utils/emailNotifications';

// Firebase imports
import { 
  seedDatabaseIfNeeded, 
  db, 
  productsCol, 
  ordersCol, 
  inventoryCol, 
  capitalMaterialsCol, 
  expensesCol, 
  userLogsCol,
  reconciliationArchivesCol,
  handleFirestoreError,
  OperationType,
  notificationsCol,
  createDbNotification,
  DbNotification,
  sanitizeForFirestore
} from '../lib/firebase';
import { onSnapshot, doc, setDoc, getDoc, getDocs, deleteDoc, writeBatch, query, where, updateDoc } from 'firebase/firestore';

// Subcomponents
import { Dashboard } from './POS/Dashboard';
import { Ordering } from './POS/Ordering';
import { LiveOrders } from './POS/LiveOrders';
import { Inventory } from './POS/Inventory';
import { Materials } from './POS/Materials';
import { ExpensesModule } from './POS/ExpensesModule';
import { Reconciliation } from './POS/Reconciliation';
import { Quotation } from './POS/Quotation';
import { CustomersModule } from './POS/CustomersModule';
import { ProductsCatalog } from './POS/ProductsCatalog';
import { Settings } from './POS/Settings';
import { ProductCosting } from './POS/ProductCosting';

interface POSSystemProps {
  userDisplayName: string;
  userRole: 'Staff' | 'Manager';
  onLogout: () => void;
}

type TabType = 
  | 'dashboard' 
  | 'ordering' 
  | 'live_orders' 
  | 'inventory' 
  | 'pos_products'
  | 'materials' 
  | 'expenses' 
  | 'reconciliation' 
  | 'quotation'
  | 'customers'
  | 'settings'
  | 'costing';

const RECONCILIATION_ARCHIVES_STORAGE_KEY = 'jkm_reconciliation_archives_v1';

const isFirestorePermissionError = (err: unknown): boolean => {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: string }).code;
  const message = (err as { message?: string }).message || '';
  return (
    code === 'permission-denied' ||
    message.includes('Missing or insufficient permissions') ||
    message.includes('PERMISSION_DENIED')
  );
};

const loadLocalArchives = (): MonthlyReconciliationArchive[] => {
  try {
    const raw = localStorage.getItem(RECONCILIATION_ARCHIVES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.sort((a, b) => (b.periodKey || b.id).localeCompare(a.periodKey || a.id));
  } catch {
    return [];
  }
};

const saveLocalArchives = (list: MonthlyReconciliationArchive[]) => {
  try {
    const sorted = [...list].sort((a, b) => (b.periodKey || b.id).localeCompare(a.periodKey || a.id));
    localStorage.setItem(RECONCILIATION_ARCHIVES_STORAGE_KEY, JSON.stringify(sorted));
  } catch {
    // Ignore storage quota errors
  }
};

const mergeArchivesByPeriod = (
  primary: MonthlyReconciliationArchive[],
  secondary: MonthlyReconciliationArchive[]
): MonthlyReconciliationArchive[] => {
  const map = new Map<string, MonthlyReconciliationArchive>();
  for (const item of secondary) {
    const key = item.periodKey || item.id;
    if (key) map.set(key, item);
  }
  for (const item of primary) {
    const key = item.periodKey || item.id;
    if (key) map.set(key, item);
  }
  return Array.from(map.values()).sort((a, b) =>
    (b.periodKey || b.id).localeCompare(a.periodKey || a.id)
  );
};

export const POSSystem: React.FC<POSSystemProps> = ({ userDisplayName, userRole, onLogout }) => {
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState<TabType>('dashboard');
  const [inventorySubTab, setInventorySubTab] = useState<'stocks' | 'products'>('stocks');
  const [isSidebarOpen, setIsSidebarOpen] = useState<boolean>(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      return false;
    }
    const saved = localStorage.getItem('jkm_sidebar_expanded');
    return saved !== null ? JSON.parse(saved) : true;
  });
  const isExpanded = isSidebarOpen;
  const [showLogoutModal, setShowLogoutModal] = useState(false);

  // SHARED STATES
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [materials, setMaterials] = useState<MaterialEquipment[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [userLogs, setUserLogs] = useState<UserLog[]>([]);
  const [reconciliationArchives, setReconciliationArchives] = useState<MonthlyReconciliationArchive[]>(() =>
    loadLocalArchives()
  );
  const [archivesLoaded, setArchivesLoaded] = useState(false);
  const archivesFirestoreAllowedRef = useRef<boolean>(true);
  const autoClosingInFlightRef = useRef<Set<string>>(new Set());
  const [adminNotifications, setAdminNotifications] = useState<DbNotification[]>([]);
  const [isNotifDropdownOpen, setIsNotifDropdownOpen] = useState(false);

  // REAL-TIME FIREBASE FIRESTORE LISTENERS
  useEffect(() => {
    const syncDatabase = async () => {
      // Seed default collections if empty
      await seedDatabaseIfNeeded();

      // Listen to Admin Notifications
      const qNotifs = query(notificationsCol, where('recipientId', '==', 'admin'));
      const unsubNotifs = onSnapshot(qNotifs, (snapshot) => {
        const list: DbNotification[] = [];
        snapshot.forEach((docSnap) => {
          list.push({ id: docSnap.id, ...docSnap.data() } as DbNotification);
        });
        list.sort((a, b) => b.timestamp - a.timestamp);
        setAdminNotifications(list);
      }, (err) => {
        console.error("Error listening to admin notifications:", err);
      });

      // Listen to Products
      const unsubProducts = onSnapshot(productsCol, (snapshot) => {
        const list: Product[] = [];
        snapshot.forEach((doc) => {
          list.push({ id: doc.id, ...doc.data() } as Product);
        });
        setProducts(list);
      }, (err) => {
        handleFirestoreError(err, OperationType.LIST, 'products');
      });

      // Listen to Orders
      const unsubOrders = onSnapshot(ordersCol, (snapshot) => {
        const list: Order[] = [];
        snapshot.forEach((doc) => {
          list.push({ id: doc.id, ...doc.data() } as Order);
        });
        // Sort by date / time descending
        list.sort((a, b) => {
          const d1 = new Date(`${a.date} ${a.time}`);
          const d2 = new Date(`${b.date} ${b.time}`);
          return d2.getTime() - d1.getTime();
        });
        setOrders(list);
      }, (err) => {
        handleFirestoreError(err, OperationType.LIST, 'orders');
      });

      // Listen to Inventory
      const unsubInventory = onSnapshot(inventoryCol, (snapshot) => {
        const list: InventoryItem[] = [];
        snapshot.forEach((doc) => {
          list.push({ id: doc.id, ...doc.data() } as InventoryItem);
        });
        setInventory(list);
      }, (err) => {
        handleFirestoreError(err, OperationType.LIST, 'inventory');
      });

      // Listen to Capital Materials
      const unsubMaterials = onSnapshot(capitalMaterialsCol, (snapshot) => {
        const list: MaterialEquipment[] = [];
        snapshot.forEach((doc) => {
          list.push({ id: doc.id, ...doc.data() } as MaterialEquipment);
        });
        setMaterials(list);
      }, (err) => {
        handleFirestoreError(err, OperationType.LIST, 'capital_materials');
      });

      // Listen to Expenses
      const unsubExpenses = onSnapshot(expensesCol, (snapshot) => {
        const list: Expense[] = [];
        snapshot.forEach((doc) => {
          list.push({ id: doc.id, ...doc.data() } as Expense);
        });
        // Sort by date descending
        list.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
        setExpenses(list);
      }, (err) => {
        handleFirestoreError(err, OperationType.LIST, 'expenses');
      });

      // Listen to User Logs
      const unsubLogs = onSnapshot(userLogsCol, (snapshot) => {
        const list: UserLog[] = [];
        snapshot.forEach((doc) => {
          list.push({ id: doc.id, ...doc.data() } as UserLog);
        });
        // Sort logs descending by timestamp
        list.sort((a, b) => {
          const d1 = new Date(`${a.date} ${a.time}`);
          const d2 = new Date(`${b.date} ${b.time}`);
          return d2.getTime() - d1.getTime();
        });
        setUserLogs(list);
      }, (err) => {
        handleFirestoreError(err, OperationType.LIST, 'user_logs');
      });

      // Listen to Non-Destructive Monthly Reconciliation Archives
      const unsubArchives = onSnapshot(reconciliationArchivesCol, (snapshot) => {
        archivesFirestoreAllowedRef.current = true;
        const remoteList: MonthlyReconciliationArchive[] = [];
        snapshot.forEach((docSnap) => {
          remoteList.push({ id: docSnap.id, ...docSnap.data() } as MonthlyReconciliationArchive);
        });
        const merged = mergeArchivesByPeriod(remoteList, loadLocalArchives());
        saveLocalArchives(merged);
        setReconciliationArchives(merged);
        setArchivesLoaded(true);
      }, (err) => {
        if (isFirestorePermissionError(err)) {
          archivesFirestoreAllowedRef.current = false;
          setReconciliationArchives((prev) => mergeArchivesByPeriod(prev, loadLocalArchives()));
        } else {
          console.warn('Reconciliation archives listener fallback to local cache:', err);
        }
        setArchivesLoaded(true);
      });

      return () => {
        unsubNotifs();
        unsubProducts();
        unsubOrders();
        unsubInventory();
        unsubMaterials();
        unsubExpenses();
        unsubLogs();
        unsubArchives();
      };
    };

    let cleanupFunction: any;
    syncDatabase().then(unsub => {
      cleanupFunction = unsub;
    });

    return () => {
      if (cleanupFunction) cleanupFunction();
    };
  }, []);

  // Idempotent, non-destructive Asia/Manila automatic month-end archive compiler
  useEffect(() => {
    if (!archivesLoaded || (orders.length === 0 && expenses.length === 0)) {
      return;
    }

    const unclosedPeriods = getCompletedUnclosedPeriods(orders, expenses, reconciliationArchives);
    if (unclosedPeriods.length === 0) return;

    const runAutoClose = async () => {
      let archivedAny = false;
      const newlyArchived: MonthlyReconciliationArchive[] = [];

      for (const periodKey of unclosedPeriods) {
        if (autoClosingInFlightRef.current.has(periodKey)) continue;
        autoClosingInFlightRef.current.add(periodKey);
        try {
          const archiveRecord = buildMonthlyArchiveRecord({
            periodKey,
            orders,
            expenses,
            closedBy: 'System (Auto Month-End Manila)',
            triggerMode: 'auto',
          });

          if (archivesFirestoreAllowedRef.current) {
            try {
              const targetRef = doc(reconciliationArchivesCol, periodKey);
              const existingSnap = await getDoc(targetRef);
              if (existingSnap.exists()) {
                newlyArchived.push({ id: existingSnap.id, ...existingSnap.data() } as MonthlyReconciliationArchive);
                continue;
              }
              await setDoc(targetRef, sanitizeForFirestore(archiveRecord));
            } catch (firestoreErr) {
              if (isFirestorePermissionError(firestoreErr)) {
                archivesFirestoreAllowedRef.current = false;
              } else {
                throw firestoreErr;
              }
            }
          }

          newlyArchived.push(archiveRecord);
          archivedAny = true;
          await logAction(`Auto-archived completed fiscal period ${archiveRecord.monthYear} (${periodKey}) non-destructively`);
        } catch (err) {
          console.warn(`Auto-archive fallback notice for ${periodKey}:`, err);
        } finally {
          autoClosingInFlightRef.current.delete(periodKey);
        }
      }

      if (newlyArchived.length > 0) {
        setReconciliationArchives((prev) => {
          const merged = mergeArchivesByPeriod(newlyArchived, prev);
          saveLocalArchives(merged);
          return merged;
        });
      }

      if (archivedAny) {
        toast.info('Completed month-end reports have been automatically archived (existing orders & expenses preserved).');
      }
    };

    runAutoClose();
  }, [archivesLoaded, orders, expenses, reconciliationArchives]);

  // Admin Notification Handlers
  const adminUnreadCount = adminNotifications.filter(n => !n.isRead).length;

  const handleMarkAllAsRead = async () => {
    try {
      const unreads = adminNotifications.filter(n => !n.isRead);
      const batch = writeBatch(db);
      unreads.forEach(n => {
        batch.update(doc(db, 'notifications', n.id), { isRead: true });
      });
      await batch.commit();
    } catch (err) {
      console.error(err);
    }
  };

  const handleClearAll = async () => {
    try {
      const batch = writeBatch(db);
      adminNotifications.forEach(n => {
        batch.delete(doc(db, 'notifications', n.id));
      });
      await batch.commit();
    } catch (err) {
      console.error(err);
    }
  };

  const handleDismiss = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'notifications', id));
    } catch (err) {
      console.error(err);
    }
  };

  const handleNotifClick = async (notif: DbNotification) => {
    try {
      await updateDoc(doc(db, 'notifications', notif.id), { isRead: true });
    } catch (err) {
      console.error(err);
    }
    
    if (notif.type === 'chat' || notif.type === 'file') {
      setActiveTab('customers');
    } else if (notif.type === 'order') {
      setActiveTab('live_orders');
    }
    setIsNotifDropdownOpen(false);
  };

  // Shared state setters writing back directly to Cloud Firestore
  const handleProductsChange = async (updated: Product[]) => {
    try {
      const batch = writeBatch(db);
      updated.forEach((p) => {
        const ref = doc(db, 'products', p.id);
        batch.set(ref, p);
      });
      await batch.commit();
      
      const currentIds = updated.map(p => p.id);
      const deleted = products.filter(p => !currentIds.includes(p.id));
      for (const d of deleted) {
        await deleteDoc(doc(db, 'products', d.id));
      }
    } catch (err) {
      console.error('Failed to save products to Firestore:', err);
    }
  };

  const handleUpdateInventory = async (updatedInventory: InventoryItem[]) => {
    try {
      for (const item of updatedInventory) {
        await setDoc(doc(db, 'inventory', item.id), item);
      }
    } catch (err) {
      console.error('Failed to sync inventory to Firestore:', err);
    }
  };

  // Receipt Modal State (Triggered upon order creation in Ordering panel)
  const [viewingReceiptOrder, setViewingReceiptOrder] = useState<Order | null>(null);
  const [isSendingReceiptEmail, setIsSendingReceiptEmail] = useState(false);

  // Admin Change Password states
  const [adminOldPassword, setAdminOldPassword] = useState('');
  const [adminNewPassword, setAdminNewPassword] = useState('');
  const [adminConfirmNewPassword, setAdminConfirmNewPassword] = useState('');

  // Logging Utility (Pushes log entry directly to Firestore cloud)
  const logAction = async (action: string) => {
    const logId = `LOG-${Math.random().toString(36).substring(2, 9).toUpperCase()}`;
    const now = new Date();
    const formattedDate = now.toLocaleDateString('en-CA');
    const formattedTime = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    const newLog: UserLog = {
      id: logId,
      user: userDisplayName,
      action: action,
      date: formattedDate,
      time: formattedTime
    };
    try {
      await setDoc(doc(db, 'user_logs', logId), newLog);
    } catch (err) {
      console.error('Failed to write log to cloud:', err);
    }
  };

  const handleClearUserLogs = async () => {
    try {
      const snap = await getDocs(userLogsCol);
      for (let i = 0; i < snap.docs.length; i += 450) {
        const batch = writeBatch(db);
        snap.docs.slice(i, i + 450).forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
      if (typeof window !== 'undefined') {
        window.localStorage.removeItem('jkm_user_logs_v2');
      }
      setUserLogs([]);
      toast.success('Audit trail history cleared.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, 'user_logs');
    }
  };

  const deductInventoryMaterials = async (newOrder: Order) => {
    let updatedInventory = [...inventory];
    let logsOfDeductions: string[] = [];

    newOrder.items.forEach(cartItem => {
      const qty = cartItem.quantity;
      const prodName = cartItem.product.name.toLowerCase();
      const prodCat = cartItem.product.category.toLowerCase();

      // Formula 1: Sintraboard Deduction (User's specific request)
      // halimbawa sa sintraboard: 1 sintra, 1 Photo Sticker, 1 Phototop, 4pcs corner protector, 1 opp plastic
      if (prodName.includes('sintra') || prodCat.includes('sintra') || prodName.includes('sintraboard')) {
        const sintraNeeded = 1 * qty;
        const stickerNeeded = 1 * qty;
        const phototopNeeded = 1 * qty;
        const cornerNeeded = 4 * qty;
        const oppNeeded = 1 * qty;

        updatedInventory = updatedInventory.map(item => {
          if (item.id === 'inv-8') return { ...item, stock: Math.max(0, item.stock - sintraNeeded) };
          if (item.id === 'inv-10') return { ...item, stock: Math.max(0, item.stock - stickerNeeded) };
          if (item.id === 'inv-11') return { ...item, stock: Math.max(0, item.stock - phototopNeeded) };
          if (item.id === 'inv-12') return { ...item, stock: Math.max(0, item.stock - cornerNeeded) };
          if (item.id === 'inv-13') return { ...item, stock: Math.max(0, item.stock - oppNeeded) };
          return item;
        });

        logsOfDeductions.push(
          `Sintra Board: ${sintraNeeded}x Sintra, ${stickerNeeded}x Sticker, ${phototopNeeded}x Phototop, ${cornerNeeded}x Corners, ${oppNeeded}x OPP Wrapper`
        );
      }
      // Formula 2: Customized Mugs Deduction
      else if (prodCat.includes('mug') || prodName.includes('mug')) {
        const mugId = prodName.includes('magic') ? 'inv-3' : 'inv-2';
        const mugsNeeded = 1 * qty;

        updatedInventory = updatedInventory.map(item => {
          if (item.id === mugId) return { ...item, stock: Math.max(0, item.stock - mugsNeeded) };
          return item;
        });

        logsOfDeductions.push(`Mugs: ${mugsNeeded}x Blank Mug (${prodName.includes('magic') ? 'Magic' : 'White'})`);
      }
      // Formula 3: Customized T-Shirts Deduction
      else if (prodCat.includes('shirt') || prodName.includes('shirt') || prodName.includes('jacket')) {
        const shirtNeeded = 1 * qty;

        updatedInventory = updatedInventory.map(item => {
          if (item.id === 'inv-5') return { ...item, stock: Math.max(0, item.stock - shirtNeeded) };
          return item;
        });

        logsOfDeductions.push(`Apparel: ${shirtNeeded}x Blank Fabric Shirt/Jacket`);
      }
      // Formula 4: Customized Tumbler Deduction
      else if (prodCat.includes('tumbler') || prodName.includes('tumbler')) {
        const tumblerNeeded = 1 * qty;

        updatedInventory = updatedInventory.map(item => {
          if (item.id === 'inv-4') return { ...item, stock: Math.max(0, item.stock - tumblerNeeded) };
          return item;
        });

        logsOfDeductions.push(`Tumblers: ${tumblerNeeded}x Blank Drink Tumbler`);
      }
      // Formula 5: Magnetic Sheets Deduction
      else if (prodCat.includes('magnet') || prodName.includes('magnet')) {
        const magnetsNeeded = 1 * qty;

        updatedInventory = updatedInventory.map(item => {
          if (item.id === 'inv-7') return { ...item, stock: Math.max(0, item.stock - magnetsNeeded) };
          return item;
        });

        logsOfDeductions.push(`Magnets: ${magnetsNeeded}x ATM Magnetic Sheet`);
      }
      // Formula 6: Papers Deduction for general printing
      else if (prodCat.includes('photo') || prodName.includes('photo') || prodCat.includes('id') || prodName.includes('id')) {
        const papersNeeded = Math.ceil(qty / 4);

        updatedInventory = updatedInventory.map(item => {
          if (item.id === 'inv-1') return { ...item, stock: Math.max(0, item.stock - papersNeeded) };
          return item;
        });

        logsOfDeductions.push(`Photo Papers: ${papersNeeded}x A4 Glossy Photo Sheets`);
      }
    });

    // Alert if any item goes below threshold
    updatedInventory.forEach(item => {
      const originalItem = inventory.find(i => i.id === item.id);
      if (originalItem && item.stock < item.minThreshold && originalItem.stock >= originalItem.minThreshold) {
        toast.warning(`Stock Warning: "${item.name}" has dropped below minimum threshold! Current stock: ${item.stock}.`);
      }
    });

    await handleUpdateInventory(updatedInventory);

    if (logsOfDeductions.length > 0) {
      await logAction(`Auto-deducted inventory for order ${newOrder.id}: ${logsOfDeductions.join(', ')}`);
      toast.info(`Raw materials successfully subtracted from inventory stocks!`);
    }
  };

  const handleLogoutClick = () => {
    setShowLogoutModal(true);
  };

  const handleAdminChangePassword = (e: React.FormEvent) => {
    e.preventDefault();
    const currentPassword = localStorage.getItem('jkm_admin_custom_password') || 'Jkmprime@2027';

    if (adminOldPassword !== currentPassword && adminOldPassword !== 'password') {
      toast.error('Incorrect current admin password.');
      return;
    }

    if (adminNewPassword.length < 6) {
      toast.error('New password must be at least 6 characters long.');
      return;
    }

    if (adminNewPassword !== adminConfirmNewPassword) {
      toast.error('Confirm password does not match.');
      return;
    }

    localStorage.setItem('jkm_admin_custom_password', adminNewPassword);
    setAdminOldPassword('');
    setAdminNewPassword('');
    setAdminConfirmNewPassword('');
    toast.success('Admin account password changed successfully!');
    logAction(`Admin updated secure account password`);
  };

  const handleSaveReconciliationArchive = async (archive: MonthlyReconciliationArchive) => {
    const cleanArchive = sanitizeForFirestore(archive) as MonthlyReconciliationArchive;

    setReconciliationArchives((prev) => {
      const merged = mergeArchivesByPeriod([cleanArchive], prev);
      saveLocalArchives(merged);
      return merged;
    });

    if (archivesFirestoreAllowedRef.current) {
      try {
        await setDoc(doc(reconciliationArchivesCol, archive.periodKey), cleanArchive);
      } catch (err) {
        if (isFirestorePermissionError(err)) {
          archivesFirestoreAllowedRef.current = false;
        } else {
          throw err;
        }
      }
    }

    await logAction(
      `Saved ${archive.status.toLowerCase()} reconciliation archive for ${archive.monthYear} (${archive.periodKey})`
    );
  };

  const findCustomerIdForOrder = (orderName: string, orderContact?: string): string | null => {
    try {
      const raw = localStorage.getItem('jkm_customer_accounts_v2');
      if (!raw) return null;
      const accounts = JSON.parse(raw) as any[];
      const nameLower = orderName.toLowerCase();
      const phone = orderContact;
      const found = accounts.find(acc => {
        const accNameLower = acc.name.toLowerCase();
        const matchName = accNameLower.includes(nameLower) || nameLower.includes(accNameLower);
        const matchPhone = phone && acc.phone && acc.phone !== 'N/A' && phone.includes(acc.phone);
        return matchName || matchPhone;
      });
      return found ? found.id : null;
    } catch (err) {
      console.error(err);
      return null;
    }
  };

  const handleUpdateOrders = async (updatedOrders: Order[]) => {
    // Optimistic local state update to ensure instant synchronization
    setOrders(updatedOrders);
    
    // Also save to localStorage under 'jkm_orders_v2' to ensure local robustness & offline/draft backup
    try {
      localStorage.setItem('jkm_orders_v2', JSON.stringify(updatedOrders));
    } catch (err) {
      console.warn('Failed to save orders to localStorage:', err);
    }

    try {
      if (updatedOrders.length < orders.length) {
        const deleted = orders.filter(o => !updatedOrders.some(u => u.id === o.id));
        for (const d of deleted) {
          await deleteDoc(doc(db, 'orders', d.id));
          await logAction(`Deleted order transaction record ${d.id} from active databases`);
        }
      } else {
        for (const u of updatedOrders) {
          const prev = orders.find(o => o.id === u.id);
          // Only write if it's new or has changed (compare serialized representations to prevent infinite update loops / redundant writes)
          if (!prev || JSON.stringify(prev) !== JSON.stringify(u)) {
            const detectedEmailEvent = detectOrderEmailEvent(prev, u);

            if (prev) {
              const statusChanged = prev.status !== u.status;
              const trackingChanged =
                JSON.stringify(prev.trackingUpdates || []) !== JSON.stringify(u.trackingUpdates || []);
              const deliveryChanged =
                prev.deliveryStatus !== u.deliveryStatus ||
                prev.estimatedCompletionDate !== u.estimatedCompletionDate ||
                prev.dateShipped !== u.dateShipped;
              const balanceChanged = prev.remainingBalance !== u.remainingBalance;

              if (statusChanged) {
                await logAction(`Updated status of order ${u.id} from "${prev.status}" to "${u.status}"`);

                const customerId = findCustomerIdForOrder(u.customerName, u.customerContact);
                if (customerId) {
                  await createDbNotification({
                    recipientId: customerId,
                    title: `Order Status Updated`,
                    message: `Your order ${u.id} status is now "${u.status}".`,
                    type: 'order',
                    linkId: u.id
                  });
                }
              } else if (trackingChanged || deliveryChanged) {
                await logAction(`Updated tracking progress or delivery status for order ${u.id}`);

                const customerId = findCustomerIdForOrder(u.customerName, u.customerContact);
                if (customerId) {
                  const latestNote = detectedEmailEvent?.latestUpdate?.note;
                  await createDbNotification({
                    recipientId: customerId,
                    title: `Order Progress Updated`,
                    message: latestNote || `Tracking details for order ${u.id} have been updated.`,
                    type: 'order',
                    linkId: u.id
                  });
                }
              } else if (balanceChanged) {
                await logAction(`Settled outstanding balance of ₱${prev.remainingBalance.toLocaleString()} for order ${u.id}`);

                const customerId = findCustomerIdForOrder(u.customerName, u.customerContact);
                if (customerId) {
                  await createDbNotification({
                    recipientId: customerId,
                    title: `Payment Received`,
                    message: `We updated your payments for order ${u.id}. Remaining balance: ₱${u.remainingBalance.toLocaleString()}.`,
                    type: 'order',
                    linkId: u.id
                  });
                }
              }
            } else {
              await logAction(`Created new customer order ${u.id} totaling ₱${u.grandTotal.toLocaleString()}`);
            }

            if (detectedEmailEvent) {
              notifyOrderUpdateByEmail({
                prevOrder: prev,
                nextOrder: u,
                onResult: (res, eventType) => {
                  if (res.deliveryMode === 'email') {
                    const label =
                      eventType === 'order_created'
                        ? 'Order receipt'
                        : eventType === 'payment_updated'
                        ? 'Payment update'
                        : 'Order status update';
                    toast.success(`${label} emailed to ${res.recipient}`);
                  }
                },
                onError: (msg) => {
                  toast.warning(`Order saved, but email notification failed: ${msg}`);
                },
              });
            }

            const cleanU = sanitizeForFirestore(u);
            await setDoc(doc(db, 'orders', u.id), cleanU);
          }
        }
      }
    } catch (err) {
      console.error('Failed to update order in Firestore:', err);
      toast.error('Sync Error: Failed to save changes to cloud database.');
      throw err;
    }
  };

  const handleUpdateMaterials = async (updatedMaterials: MaterialEquipment[]) => {
    try {
      if (updatedMaterials.length > materials.length) {
        const added = updatedMaterials.find(u => !materials.some(m => m.id === u.id));
        if (added) {
          logAction(`Logged new capital contribution: ${added.name} (${added.type}) by ${added.contributor}`);
          await setDoc(doc(db, 'capital_materials', added.id), added);
        }
      } else if (updatedMaterials.length < materials.length) {
        const deleted = materials.filter(m => !updatedMaterials.some(u => u.id === m.id));
        for (const d of deleted) {
          await deleteDoc(doc(db, 'capital_materials', d.id));
          logAction(`Deleted material/equipment record: ${d.name}`);
        }
      } else {
        for (const u of updatedMaterials) {
          await setDoc(doc(db, 'capital_materials', u.id), u);
        }
      }
    } catch (err) {
      console.error('Failed to update materials in Firestore:', err);
    }
  };

  const handleUpdateExpenses = async (updatedExpenses: Expense[]) => {
    try {
      if (updatedExpenses.length > expenses.length) {
        const added = updatedExpenses.find(u => !expenses.some(e => e.id === u.id));
        if (added) {
          logAction(`Logged overhead expense: ₱${added.amount.toLocaleString()} for ${added.category} (${added.description})`);
          await setDoc(doc(db, 'expenses', added.id), added);
        }
      } else if (updatedExpenses.length < expenses.length) {
        const deleted = expenses.filter(e => !updatedExpenses.some(u => u.id === e.id));
        for (const d of deleted) {
          await deleteDoc(doc(db, 'expenses', d.id));
          logAction(`Removed overhead expense entry: ₱${d.amount.toLocaleString()} - ${d.description}`);
        }
      } else {
        for (const u of updatedExpenses) {
          await setDoc(doc(db, 'expenses', u.id), u);
        }
      }
    } catch (err) {
      console.error('Failed to update expenses in Firestore:', err);
    }
  };

  const handleExportAsImage = async () => {
    if (!viewingReceiptOrder) return;
    const element = document.getElementById('formal-printable-receipt');

    if (!element) {
      toast.error('Receipt container not found.');
      return;
    }

    toast.info('Preparing A6 receipt image...');

    try {
      await downloadFormalReceiptImage(element, viewingReceiptOrder);
      toast.success('Formal A6 receipt image downloaded!');
    } catch (err) {
      console.error('EXPORT ERROR DETAIL:', err);
      toast.error('Failed to export receipt image.');
    }
  };

  const handleExportAsPDF = async () => {
    if (!viewingReceiptOrder) return;
    toast.info('Generating A6 formal PDF receipt...');

    try {
      const element = document.getElementById('formal-printable-receipt');
      await downloadFormalReceiptPDF(viewingReceiptOrder, element);
      toast.success('Formal A6 PDF receipt downloaded!');
    } catch (err) {
      console.error('PDF EXPORT ERROR DETAIL:', err);
      toast.error('Failed to generate formal PDF receipt.');
    }
  };

  const triggerPrintReceipt = () => {
    toast.info('Opening print preview...');
    setTimeout(() => {
      window.print();
    }, 250);
  };

  const handleAdminEmailReceipt = async () => {
    if (!viewingReceiptOrder) return;
    const recipient = resolveCustomerRegisteredEmail(viewingReceiptOrder);
    if (!recipient || !isValidEmail(recipient)) {
      toast.warning('No registered customer email found on this order.');
      return;
    }
    setIsSendingReceiptEmail(true);
    try {
      const res = await sendTransactionReceiptEmail({
        toEmail: recipient,
        customerName: viewingReceiptOrder.customerName,
        eventType: 'manual_receipt',
        order: viewingReceiptOrder,
      });
      if (res.deliveryMode === 'email') {
        toast.success(`Official receipt emailed to ${res.recipient}!`);
      } else {
        toast.info(`Receipt prepared for ${res.recipient} (configure SMTP/Resend in Secrets for live inbox delivery).`);
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to email receipt.');
    } finally {
      setIsSendingReceiptEmail(false);
    }
  };

  const toggleSidebar = () => {
    setIsSidebarOpen((prev) => {
      const next = !prev;
      localStorage.setItem('jkm_sidebar_expanded', JSON.stringify(next));
      return next;
    });
  };

  const getActivePageTitle = (tab: TabType): string => {
    switch (tab) {
      case 'dashboard':
        return 'Dashboard';
      case 'ordering':
        return 'POS Terminal';
      case 'live_orders':
        return 'Orders';
      case 'quotation':
        return 'Quotation';
      case 'inventory':
        return 'Inventory';
      case 'pos_products':
        return 'Products';
      case 'materials':
        return 'Materials & Equipment';
      case 'expenses':
        return 'Expenses';
      case 'costing':
        return 'Product Costing';
      case 'reconciliation':
        return 'Reports';
      case 'customers':
        return 'Customers';
      case 'settings':
        return 'Settings';
      default:
        return 'Dashboard';
    }
  };

  // Grouped Navigation Config
  const groupedNavigation = [
    {
      group: 'Sales & Orders',
      items: [
        { id: 'dashboard', label: 'Dashboard', icon: TrendingUp, roles: ['Staff', 'Manager'] },
        { id: 'ordering', label: 'POS Terminal', icon: ShoppingCart, roles: ['Staff', 'Manager'] },
        { id: 'live_orders', label: 'Orders', icon: Clock, roles: ['Staff', 'Manager'] },
        { id: 'quotation', label: 'Quotation', icon: FileText, roles: ['Staff', 'Manager'] },
      ]
    },
    {
      group: 'Inventory & Products',
      items: [
        { id: 'inventory', label: 'Inventory', icon: Package, roles: ['Staff', 'Manager'] },
        { id: 'pos_products', label: 'Products', icon: Tag, roles: ['Staff', 'Manager'] },
        { id: 'materials', label: 'Materials & Equipment', icon: Cpu, roles: ['Staff', 'Manager'] },
      ]
    },
    {
      group: 'Financials & Reports',
      items: [
        { id: 'expenses', label: 'Expenses', icon: TrendingDown, roles: ['Staff', 'Manager'] },
        { id: 'costing', label: 'Product Costing', icon: Calculator, roles: ['Staff', 'Manager'] },
        { id: 'reconciliation', label: 'Reports', icon: Scale, roles: ['Manager'] },
      ]
    },
    {
      group: 'Customers',
      items: [
        { id: 'customers', label: 'Customers', icon: Users, roles: ['Staff', 'Manager'] },
      ]
    },
    {
      group: 'Settings',
      items: [
        { id: 'settings', label: 'Settings', icon: Film, roles: ['Staff', 'Manager'] },
      ]
    }
  ];

  return (
    <div className="h-screen bg-[#F6F8FB] relative flex flex-row font-sans select-none text-[#0F172A] overflow-hidden print:bg-white print:h-auto print:overflow-visible">
      <div className="print:hidden">
        <BrandWaves variant="backdrop" />
      </div>

      {/* Mobile & Tablet Overlay Backdrop */}
      {isSidebarOpen && (
        <div
          onClick={() => setIsSidebarOpen(false)}
          className="fixed inset-0 bg-[#0F172A]/50 z-40 lg:hidden cursor-pointer transition-opacity"
          aria-label="Close navigation overlay"
        />
      )}

      {/* Navigation Sidebar */}
      <aside
        className={`bg-[#0F172A] text-white border-r border-slate-800 flex flex-col justify-between shrink-0 transition-all duration-200 z-50 print:hidden fixed lg:static top-0 bottom-0 left-0 h-full shadow-xl lg:shadow-none ${
          isSidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        } ${
          isExpanded ? 'w-64 sm:w-72 lg:w-64' : 'lg:w-16'
        }`}
      >
        {/* Sidebar Brand & Hamburger Header */}
        <div
          className={`h-16 px-3.5 border-b border-slate-800 flex items-center shrink-0 relative ${
            isExpanded ? 'justify-between' : 'justify-center'
          }`}
        >
          <div className="absolute bottom-0 inset-x-0 h-[2px] jkm-spectrum-bar opacity-85" />
          {isExpanded ? (
            <>
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-white p-1 shrink-0 flex items-center justify-center shadow-xs">
                  <img
                    src="/logo.png"
                    alt="JKM Prime Logo"
                    className="w-full h-full object-contain"
                    referrerPolicy="no-referrer"
                  />
                </div>
                <div className="min-w-0">
                  <div className="font-display font-bold text-xs sm:text-sm tracking-tight text-white leading-tight truncate">
                    JKM PRIME
                  </div>
                  <div className="text-[10px] font-semibold text-[#38D4FC] tracking-wider uppercase truncate">
                    Digital Prints
                  </div>
                </div>
              </div>

              <button
                onClick={toggleSidebar}
                className="p-1.5 text-slate-300 hover:text-white hover:bg-slate-800 rounded-lg transition-colors cursor-pointer shrink-0"
                title={isSidebarOpen ? 'Collapse sidebar' : 'Expand sidebar'}
                aria-label="Toggle sidebar"
              >
                <Menu className="w-4 h-4" />
              </button>
            </>
          ) : (
            <button
              onClick={toggleSidebar}
              className="p-2 text-slate-200 hover:text-white hover:bg-slate-800 rounded-lg transition-colors cursor-pointer flex items-center justify-center"
              title="Expand sidebar"
              aria-label="Expand sidebar"
            >
              <Menu className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Navigation items list */}
        <div className="p-3 space-y-4 overflow-y-auto flex-1">
          {groupedNavigation.map(group => {
            const allowedItems = group.items.filter(item => item.roles.includes(userRole));
            if (allowedItems.length === 0) return null;

            return (
              <div key={group.group} className="space-y-1">
                {isExpanded ? (
                  <span className="text-[10px] font-semibold tracking-wider text-slate-400 uppercase px-2.5 block mb-1.5 whitespace-nowrap overflow-hidden text-ellipsis">
                    {group.group}
                  </span>
                ) : (
                  <div className="h-[1px] bg-white/15 my-2 mx-1" />
                )}

                {allowedItems.map(item => {
                  const isSelected = activeTab === item.id;
                  const pendingOnlineCount =
                    item.id === 'live_orders'
                      ? orders.filter(
                          o =>
                            o.status === 'Pending' &&
                            (o.notes?.includes('[Online Order Request]') || o.designLink)
                        ).length
                      : 0;

                  return (
                    <button
                      key={item.id}
                      onClick={() => {
                        setActiveTab(item.id as TabType);
                        if (window.innerWidth < 1024) setIsSidebarOpen(false);
                      }}
                      className={`w-full px-2.5 py-2.5 rounded-xl text-xs font-medium transition-colors flex items-center group cursor-pointer ${
                        isExpanded ? 'justify-between' : 'justify-center'
                      } ${
                        isSelected
                          ? 'bg-[#FCC302] text-[#0F172A] font-semibold shadow-sm'
                          : 'text-slate-200 hover:bg-slate-800 hover:text-white'
                      }`}
                      title={!isExpanded ? item.label : undefined}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <item.icon
                          className={`w-4 h-4 shrink-0 transition-colors ${
                            isSelected ? 'text-[#0F172A]' : 'text-[#38D4FC] group-hover:text-white'
                          }`}
                        />
                        {isExpanded && (
                          <span className="flex items-center gap-1.5 whitespace-nowrap overflow-hidden text-ellipsis">
                            {item.label}
                            {pendingOnlineCount > 0 && (
                              <span className="bg-[#0F172A] text-[#FCC302] text-[9px] font-mono font-bold px-1.5 py-0.5 rounded leading-none shrink-0 tabular-nums">
                                {pendingOnlineCount}
                              </span>
                            )}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>

        {/* Sidebar Footer */}
        <div className="p-3 border-t border-slate-800 text-[10px] text-slate-400 font-mono text-center shrink-0">
          {isExpanded ? 'JKM Prime • Admin POS' : 'JKM'}
        </div>
      </aside>

      {/* Main Workspace (Top Header + Page Content) */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden relative z-10 print:overflow-visible print:h-auto">

        {/* Top Header */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between sticky top-0 z-30 shadow-xs print:hidden shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setIsSidebarOpen(true)}
              className="p-1.5 text-[#0F172A] hover:bg-[#E0F2FE] border border-slate-200 rounded-lg transition-colors cursor-pointer shrink-0 lg:hidden"
              title="Open navigation drawer"
              aria-label="Open navigation drawer"
            >
              <Menu className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-2.5 min-w-0">
              <h1 className="font-display text-base sm:text-lg font-bold text-[#0F172A] tracking-tight truncate">
                {getActivePageTitle(activeTab)}
              </h1>
              <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg text-[10px] font-semibold bg-[#E0F2FE] text-[#0284C7] border border-[#38D4FC]/40 shrink-0">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-600 block" />
                Cloud Synced
              </span>
            </div>
          </div>

          {/* Operator details and actions */}
          <div className="flex items-center gap-3 shrink-0">
            {/* Admin Notification Bell Dropdown */}
            <div className="relative">
              <button
                onClick={() => setIsNotifDropdownOpen(!isNotifDropdownOpen)}
                className="relative p-2 text-[#0F172A] hover:bg-[#E0F2FE] rounded-xl transition-colors cursor-pointer border border-slate-200 bg-white flex items-center justify-center"
                title="Notifications Panel"
              >
                <Bell className="w-4 h-4 text-[#0F172A]" />
                {adminUnreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 h-4 min-w-4 px-1 flex items-center justify-center bg-[#FCC302] text-[#0F172A] text-[9px] font-bold rounded-full leading-none border-2 border-white shadow-xs tabular-nums">
                    {adminUnreadCount}
                  </span>
                )}
              </button>

              <AnimatePresence>
                {isNotifDropdownOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-40"
                      onClick={() => setIsNotifDropdownOpen(false)}
                    />
                    <motion.div
                      initial={{ opacity: 0, y: 8, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 8, scale: 0.98 }}
                      transition={{ duration: 0.12 }}
                      className="absolute right-0 mt-2 w-80 sm:w-96 bg-white border border-slate-200 rounded-2xl shadow-xl z-50 overflow-hidden flex flex-col max-h-[460px]"
                    >
                      <div className="p-3.5 border-b border-slate-200 bg-[#F8FAFC] flex justify-between items-center shrink-0">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-[#0F172A] text-xs">Activity Alerts</span>
                          {adminUnreadCount > 0 && (
                            <span className="bg-[#FEF9C3] text-[#0F172A] text-[10px] font-semibold px-2 py-0.5 rounded-md border border-[#FCC302]/50 tabular-nums">
                              {adminUnreadCount} unread
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2 text-xs">
                          {adminUnreadCount > 0 && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.preventDefault();
                                handleMarkAllAsRead();
                              }}
                              className="text-[#0284C7] hover:text-[#0F172A] font-medium cursor-pointer"
                            >
                              Mark read
                            </button>
                          )}
                          {adminNotifications.length > 0 && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.preventDefault();
                                handleClearAll();
                              }}
                              className="text-rose-600 hover:text-rose-700 font-medium cursor-pointer"
                            >
                              Clear
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="overflow-y-auto divide-y divide-slate-100 max-h-[350px] flex-grow">
                        {adminNotifications.length === 0 ? (
                          <div className="p-8 text-center text-slate-500 space-y-2">
                            <Bell className="w-6 h-6 text-slate-300 mx-auto" />
                            <div>
                              <p className="text-xs font-semibold text-[#0F172A]">No active alerts</p>
                              <p className="text-[11px] text-slate-500 mt-0.5">
                                New customer orders, artwork uploads, and chat inquiries will sync here.
                              </p>
                            </div>
                          </div>
                        ) : (
                          adminNotifications.map((notif) => {
                            const isRead = notif.isRead;
                            let IconComponent = Bell;
                            let iconColor = 'text-[#0284C7] bg-[#E0F2FE]';
                            if (notif.type === 'order') {
                              IconComponent = ShoppingCart;
                              iconColor = 'text-[#0284C7] bg-[#E0F2FE]';
                            } else if (notif.type === 'file') {
                              IconComponent = FileUp;
                              iconColor = 'text-[#0F172A] bg-[#FEF9C3]';
                            } else if (notif.type === 'chat') {
                              IconComponent = MessageSquare;
                              iconColor = 'text-emerald-800 bg-emerald-100';
                            } else if (notif.type === 'system') {
                              IconComponent = Info;
                              iconColor = 'text-rose-700 bg-rose-100';
                            }

                            return (
                              <div
                                key={notif.id}
                                className={`p-3 flex gap-3 transition-colors hover:bg-[#F8FAFC] relative group ${
                                  !isRead ? 'bg-[#E0F2FE]/45' : ''
                                }`}
                              >
                                <div
                                  className="flex-grow flex gap-2.5 cursor-pointer min-w-0"
                                  onClick={() => handleNotifClick(notif)}
                                >
                                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${iconColor}`}>
                                    <IconComponent className="w-4 h-4" />
                                  </div>
                                  <div className="min-w-0 flex-grow space-y-0.5 text-left">
                                    <div className="flex justify-between items-start gap-1">
                                      <span
                                        className={`text-xs block truncate ${
                                          !isRead ? 'font-semibold text-[#0F172A]' : 'font-medium text-slate-700'
                                        }`}
                                      >
                                        {notif.title}
                                      </span>
                                      {!isRead && (
                                        <span className="w-1.5 h-1.5 rounded-full bg-[#FCC302] border border-[#0F172A] shrink-0 mt-1.5" />
                                      )}
                                    </div>
                                    <p className="text-[11px] text-slate-600 leading-normal line-clamp-2">
                                      {notif.message}
                                    </p>
                                    <span className="text-[10px] font-mono text-slate-400 block pt-0.5">
                                      {new Date(notif.timestamp).toLocaleTimeString([], {
                                        hour: '2-digit',
                                        minute: '2-digit',
                                      })}
                                    </span>
                                  </div>
                                </div>

                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleDismiss(notif.id);
                                  }}
                                  className="opacity-0 group-hover:opacity-100 p-1.5 text-slate-400 hover:text-rose-600 rounded hover:bg-rose-50 transition-all self-center shrink-0 cursor-pointer"
                                  title="Dismiss notification"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </motion.div>
                  </>
                )}
              </AnimatePresence>
            </div>

            <div className="h-5 w-[1px] bg-slate-200 hidden sm:block" />

            {/* Operator Chip */}
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-full bg-[#0F172A] text-white flex items-center justify-center font-bold text-xs shrink-0">
                {userDisplayName.charAt(0).toUpperCase()}
              </div>
              <div className="text-left hidden sm:block">
                <span className="text-xs font-semibold text-[#0F172A] block leading-tight">{userDisplayName}</span>
                <span className="text-[10px] font-mono text-slate-500 block leading-tight">{userRole}</span>
              </div>
            </div>

            {/* Logout Button */}
            <button
              onClick={handleLogoutClick}
              className="p-2 text-slate-700 hover:text-rose-600 hover:bg-rose-50 rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer text-xs font-semibold border border-transparent hover:border-rose-200"
              title="Logout operator session"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden md:inline">Exit</span>
            </button>
          </div>
        </header>

        {/* Sub-workspace renderer panel */}
        <main
          className={`flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto w-full min-w-0 flex flex-col print:p-0 print:overflow-visible ${
            activeTab === 'ordering' ? 'h-full overflow-hidden' : 'overflow-y-auto'
          }`}
        >
          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 5 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -5 }}
              transition={{ duration: 0.15 }}
              className={activeTab === 'ordering' ? 'h-full flex flex-col overflow-hidden' : ''}
            >
              {activeTab === 'dashboard' && (
                <Dashboard orders={orders} expenses={expenses} userLogs={userLogs} onClearUserLogs={handleClearUserLogs} />
              )}
              {activeTab === 'ordering' && (
                <Ordering 
                  products={products} 
                  orders={orders} 
                  onOrderCreated={async (newOrder) => {
                    try {
                      await handleUpdateOrders([newOrder, ...orders]);
                      await logAction(`Submitted new order transaction ${newOrder.id} for ${newOrder.customerName}`);
                      setViewingReceiptOrder(newOrder);
                      await deductInventoryMaterials(newOrder);
                    } catch (err) {
                      console.error("Error submitting order in checkout handler:", err);
                      throw err; // rethrow to let Ordering panel know it failed
                    }
                  }}
                  userDisplayName={userDisplayName}
                />
              )}
              {activeTab === 'live_orders' && (
                <LiveOrders 
                  orders={orders} 
                  onUpdateOrders={handleUpdateOrders} 
                  userRole={userRole} 
                  onViewReceipt={setViewingReceiptOrder}
                />
              )}
              {activeTab === 'customers' && (
                <CustomersModule 
                  orders={orders} 
                  onUpdateOrders={handleUpdateOrders}
                />
              )}
              {activeTab === 'inventory' && (
                <div className="space-y-6">
                  <div className="flex border-b border-slate-200 bg-white px-4 pt-3 rounded-t-2xl">
                    <button
                      onClick={() => setInventorySubTab('stocks')}
                      className={`pb-2.5 px-4 font-sans text-xs font-bold uppercase tracking-wider border-b-2 transition-all cursor-pointer ${
                        inventorySubTab === 'stocks'
                          ? 'border-[#0284C7] text-[#0F172A]'
                          : 'border-transparent text-slate-500 hover:text-[#0F172A]'
                      }`}
                    >
                      Raw Stock Levels
                    </button>
                    <button
                      onClick={() => setInventorySubTab('products')}
                      className={`pb-2.5 px-4 font-sans text-xs font-bold uppercase tracking-wider border-b-2 transition-all cursor-pointer ${
                        inventorySubTab === 'products'
                          ? 'border-[#0284C7] text-[#0F172A]'
                          : 'border-transparent text-slate-500 hover:text-[#0F172A]'
                      }`}
                    >
                      Products Catalog Pricing
                    </button>
                  </div>
                  {inventorySubTab === 'stocks' ? (
                    <Inventory items={inventory} onItemsChange={setInventory} />
                  ) : (
                    <ProductsCatalog products={products} onProductsChange={handleProductsChange} />
                  )}
                </div>
              )}
              {activeTab === 'materials' && (
                <Materials 
                  materials={materials} 
                  onUpdateMaterials={handleUpdateMaterials} 
                  userDisplayName={userDisplayName}
                />
              )}
              {activeTab === 'expenses' && (
                <ExpensesModule 
                  expenses={expenses} 
                  onUpdateExpenses={handleUpdateExpenses} 
                  userDisplayName={userDisplayName}
                />
              )}
              {activeTab === 'reconciliation' && (
                <Reconciliation 
                  orders={orders} 
                  expenses={expenses} 
                  archives={reconciliationArchives}
                  onSaveArchive={handleSaveReconciliationArchive}
                  userRole={userRole}
                  userDisplayName={userDisplayName}
                />
              )}
              {activeTab === 'pos_products' && (
                <ProductsCatalog products={products} onProductsChange={handleProductsChange} />
              )}
              {activeTab === 'quotation' && (
                <Quotation products={products} />
              )}
              {activeTab === 'settings' && (
                <Settings userDisplayName={userDisplayName} userRole={userRole} />
              )}
              {activeTab === 'costing' && (
                <ProductCosting products={products} onProductsChange={handleProductsChange} />
              )}
            </motion.div>
          </AnimatePresence>
        </main>

      </div>

      {/* FORMAL RECEIPT OVERLAY PREVIEW MODAL (Exact A6 Portrait 105×148mm) */}
      <AnimatePresence>
        {viewingReceiptOrder && (
          <div className="fixed inset-0 bg-[#0F172A]/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 z-50 print:p-0 print:bg-white print:static print:block">
            <motion.div
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              className="bg-white rounded-2xl max-w-2xl w-full h-[min(92vh,760px)] overflow-hidden shadow-2xl border border-slate-200 flex flex-col print:shadow-none print:border-none print:h-auto print:max-w-none print:w-full print:bg-white"
            >
              {/* Header non print controls */}
              <div className="bg-[#0F172A] text-white px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 print:hidden shrink-0 relative">
                <div className="absolute bottom-0 inset-x-0 h-[2px] jkm-spectrum-bar" />
                <div className="flex items-center gap-2.5">
                  <FileText className="w-4 h-4 text-[#38D4FC]" />
                  <div>
                    <span className="text-xs font-bold block leading-tight">
                      Official Receipt • RCT-{viewingReceiptOrder.id}
                    </span>
                    <span className="text-[10px] text-slate-300">
                      {viewingReceiptOrder.customerName} · A6 Portrait (105 × 148 mm)
                    </span>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleAdminEmailReceipt}
                    disabled={isSendingReceiptEmail}
                    className="bg-[#0284C7] hover:bg-[#0369A1] disabled:opacity-60 text-white font-semibold px-3.5 py-2 rounded-xl text-xs flex items-center gap-1.5 cursor-pointer transition-all shadow-xs"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    {isSendingReceiptEmail ? 'Sending...' : 'Email Receipt'}
                  </button>
                  <button
                    type="button"
                    onClick={handleExportAsPDF}
                    className="bg-[#FCC302] hover:bg-[#EAB308] text-[#0F172A] font-bold px-3.5 py-2 rounded-xl text-xs flex items-center gap-1.5 cursor-pointer transition-all shadow-xs"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    Download PDF
                  </button>
                  <button
                    type="button"
                    onClick={handleExportAsImage}
                    className="bg-white/15 hover:bg-white/25 text-white font-bold px-3.5 py-2 rounded-xl text-xs flex items-center gap-1.5 cursor-pointer transition-all shadow-xs"
                  >
                    <Image className="w-3.5 h-3.5" />
                    Save Image
                  </button>
                  <button
                    type="button"
                    onClick={triggerPrintReceipt}
                    className="bg-white/10 hover:bg-white/20 text-white font-semibold px-3.5 py-2 rounded-xl text-xs flex items-center gap-1.5 cursor-pointer transition-all"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Print
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewingReceiptOrder(null)}
                    className="bg-white/15 hover:bg-white/25 text-white px-3 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1"
                  >
                    <X className="w-3.5 h-3.5" />
                    Close
                  </button>
                </div>
              </div>

              {/* Formal Printable A6 Portrait Receipt Preview (Full Fit, No Scrollbars) */}
              <A6ReceiptPreview
                order={viewingReceiptOrder}
                id="formal-printable-receipt"
              />
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* CUSTOM LOGOUT CONFIRMATION MODAL */}
      <AnimatePresence>
        {showLogoutModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 bg-[#0F172A]/60 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => setShowLogoutModal(false)}
          >
            <motion.div
              initial={{ scale: 0.96, y: 8 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.96, y: 8 }}
              transition={{ duration: 0.15 }}
              className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 max-w-sm w-full shadow-xl space-y-4 relative"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="space-y-1">
                <h3 className="font-display font-bold text-base text-[#0F172A]">Sign out of operator session?</h3>
                <p className="text-slate-600 text-xs leading-normal">
                  You are about to end your current session. Make sure all open orders or edits have been saved.
                </p>
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  onClick={() => setShowLogoutModal(false)}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-[#0F172A] hover:bg-[#F8FAFC] font-semibold text-xs transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  onClick={() => {
                    setShowLogoutModal(false);
                    onLogout();
                  }}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold text-xs transition-colors cursor-pointer shadow-xs"
                >
                  Sign Out
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

    </div>
  );
};
