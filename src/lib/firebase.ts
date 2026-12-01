/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { initializeApp } from 'firebase/app';
import {
  getFirestore,
  collection,
  doc,
  setDoc,
  getDocs,
  getDocFromServer,
  writeBatch,
} from 'firebase/firestore';
import { getAuth } from 'firebase/auth';
import config from '../../firebase-applet-config.json';
import { PRODUCTS, LEGACY_DEMO_ORDER_IDS, INITIAL_MATERIALS, PRELOADED_MATERIALS, DEFAULT_REELS } from '../utils/data';

// Initialize Firebase App
const app = initializeApp({
  apiKey: config.apiKey,
  authDomain: config.authDomain,
  projectId: config.projectId,
  storageBucket: config.storageBucket,
  messagingSenderId: config.messagingSenderId,
  appId: config.appId,
});

// Initialize Firestore with custom databaseId
export const db = getFirestore(app, config.firestoreDatabaseId);

// Initialize Auth
export const auth = getAuth(app);

// Collection references
export const productsCol = collection(db, 'products');
export const ordersCol = collection(db, 'orders');
export const inventoryCol = collection(db, 'inventory');
export const capitalMaterialsCol = collection(db, 'capital_materials');
export const expensesCol = collection(db, 'expenses');
export const userLogsCol = collection(db, 'user_logs');
export const materialsLibraryCol = collection(db, 'materials_library');
export const customerUploadsCol = collection(db, 'customer_uploads');
export const supportChatsCol = collection(db, 'support_chats');
export const notificationsCol = collection(db, 'notifications');
export const landingPageReelsCol = collection(db, 'landing_page_reels');
export const reconciliationArchivesCol = collection(db, 'reconciliation_archives');

export interface DbNotification {
  id: string;
  recipientId: string; // 'admin' or customerId
  title: string;
  message: string;
  type: 'order' | 'file' | 'chat' | 'system';
  timestamp: number;
  isRead: boolean;
  linkId?: string;
}

export async function createDbNotification(notification: Omit<DbNotification, 'id' | 'timestamp' | 'isRead'>) {
  try {
    const id = `NTF-${Math.random().toString(36).substring(2, 9).toUpperCase()}`;
    const newNotif: DbNotification = {
      ...notification,
      id,
      timestamp: Date.now(),
      isRead: false,
    };
    await setDoc(doc(db, 'notifications', id), newNotif);
    return id;
  } catch (error) {
    console.error('Error creating notification:', error);
  }
}

// Verify Firestore connection on boot
export async function testFirestoreConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, 'products', 'prod-tshirt'));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('Firestore client appears offline or unreachable.');
    }
    return false;
  }
}

// Custom operation types and error reporting for security rule diagnostic flows
export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Safely sanitize objects for firestore by removing undefined values
export const sanitizeForFirestore = (obj: any): any => {
  if (obj === null || obj === undefined) return null;
  if (Array.isArray(obj)) {
    return obj.map(sanitizeForFirestore);
  }
  if (typeof obj === 'object') {
    const cleaned: any = {};
    for (const key of Object.keys(obj)) {
      if (obj[key] !== undefined) {
        cleaned[key] = sanitizeForFirestore(obj[key]);
      }
    }
    return cleaned;
  }
  return obj;
};

// Seed default data if collections are empty and idempotently ensure new default products (e.g. prod-umbrella) exist
export async function seedDatabaseIfNeeded() {
  await testFirestoreConnection();

  // 1. Seed Products (and upsert missing default products without overwriting edited items)
  try {
    const prodSnap = await getDocs(productsCol);
    if (prodSnap.empty) {
      const batch = writeBatch(db);
      PRODUCTS.forEach((p) => {
        batch.set(doc(productsCol, p.id), sanitizeForFirestore(p));
      });
      await batch.commit();
    } else {
      const existingIds = new Set(prodSnap.docs.map((d) => d.id));
      const missingProducts = PRODUCTS.filter((p) => !existingIds.has(p.id));
      if (missingProducts.length > 0) {
        const batch = writeBatch(db);
        missingProducts.forEach((p) => {
          batch.set(doc(productsCol, p.id), sanitizeForFirestore(p));
        });
        await batch.commit();
      }
    }
  } catch (e) {
    console.warn('Products seeding note:', e);
  }

  // 2. Purge Legacy Demo Orders History (do not seed historical demo orders)
  try {
    const legacyIdSet = new Set(LEGACY_DEMO_ORDER_IDS);
    const orderSnap = await getDocs(ordersCol);
    const docsToDelete = orderSnap.docs.filter((d) => {
      if (legacyIdSet.has(d.id)) return true;
      const data = d.data() as { customerName?: string };
      return d.id === 'JKM-20261201-001' && data?.customerName === 'Test Receipt Customer';
    });

    if (docsToDelete.length > 0) {
      const batch = writeBatch(db);
      docsToDelete.forEach((d) => {
        batch.delete(d.ref);
      });
      await batch.commit();
    }

    if (typeof window !== 'undefined') {
      const savedOrdersRaw = window.localStorage.getItem('jkm_orders_v2');
      if (savedOrdersRaw) {
        const parsed = JSON.parse(savedOrdersRaw);
        if (Array.isArray(parsed)) {
          const filtered = parsed.filter(
            (o: { id?: string; customerName?: string }) =>
              o?.id &&
              !legacyIdSet.has(o.id) &&
              !(o.id === 'JKM-20261201-001' && o.customerName === 'Test Receipt Customer')
          );
          if (filtered.length !== parsed.length) {
            window.localStorage.setItem('jkm_orders_v2', JSON.stringify(filtered));
          }
        }
      }
    }
  } catch (e) {
    console.warn('Orders cleanup note:', e);
  }

  // 3. Seed Inventory with Preloaded Materials
  try {
    const invSnap = await getDocs(inventoryCol);
    if (invSnap.empty) {
      const batch = writeBatch(db);
      PRELOADED_MATERIALS.forEach((m) => {
        batch.set(doc(inventoryCol, m.id), sanitizeForFirestore(m));
      });
      await batch.commit();
    }
  } catch (e) {
    console.warn('Inventory seeding note:', e);
  }

  // 4. Seed Capital Materials / Equipment
  try {
    const matSnap = await getDocs(capitalMaterialsCol);
    if (matSnap.empty) {
      const batch = writeBatch(db);
      INITIAL_MATERIALS.forEach((m) => {
        batch.set(doc(capitalMaterialsCol, m.id), sanitizeForFirestore(m));
      });
      await batch.commit();
    }
  } catch (e) {
    console.warn('Capital materials seeding note:', e);
  }

  // 5. Seed Materials Library for Costing Module
  try {
    const libSnap = await getDocs(materialsLibraryCol);
    if (libSnap.empty) {
      const batch = writeBatch(db);
      PRELOADED_MATERIALS.forEach((m) => {
        const costingItem = {
          id: m.id,
          name: m.name,
          category: m.category,
          unit: m.unit,
          costPerPiece: m.price,
          costPerSheet: m.price,
          costPerMeter: 0,
          costPerRoll: 0,
          supplier: 'JKM Official Supplier',
          notes: `Packaging: ${m.packaging} - ₱${m.price}`,
          price: m.price,
          packaging: m.packaging,
          stock: m.stock,
          minThreshold: m.minThreshold,
        };
        batch.set(doc(materialsLibraryCol, m.id), sanitizeForFirestore(costingItem));
      });
      await batch.commit();
    }
  } catch (e) {
    console.warn('Materials library seeding note:', e);
  }

  // 6. Seed Landing Page Reels
  try {
    const reelsSnap = await getDocs(landingPageReelsCol);
    if (reelsSnap.empty) {
      const batch = writeBatch(db);
      DEFAULT_REELS.forEach((reel, index) => {
        batch.set(doc(landingPageReelsCol, reel.id), {
          ...reel,
          order: index,
        });
      });
      await batch.commit();
    }
  } catch (e) {
    console.warn('Landing page reels seeding note:', e);
  }
}
