/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  User, 
  Lock, 
  ShoppingBag, 
  CheckCircle, 
  Clock, 
  XCircle, 
  Download, 
  RefreshCcw, 
  MapPin, 
  Phone, 
  Mail, 
  Award, 
  Star, 
  CheckCircle2, 
  AlertCircle, 
  FileText, 
  Save, 
  PlusCircle, 
  Plus,
  Trash2,
  ChevronRight,
  ArrowLeft,
  ChevronDown,
  Loader2,
  ThumbsUp,
  MessageSquare,
  DollarSign,
  Eye,
  EyeOff,
  Upload,
  Send,
  Paperclip,
  FileText as FileUp,
  Bell,
  Check,
  Info,
  Receipt,
  Printer,
  Image as ImageIcon,
  ShieldCheck
} from 'lucide-react';
import { Order, CartItem, Product } from '../../types';
import { useToast } from '../Toast';
import { PRODUCTS } from '../../utils/data';
import { A6ReceiptPreview } from '../FormalReceipt';
import { downloadFormalReceiptPDF, downloadFormalReceiptImage } from '../../utils/receiptGenerator';
import { downloadAsset, readFileAsDataUrl } from '../../utils/downloadUtils';
import { ImageLightbox, LightboxItem } from '../ImageLightbox';
import {
  CustomerAccountRecord,
  isValidEmail,
  hashPassword,
  verifyPassword,
  requestEmailVerificationCode,
  verifyEmailCode,
  sendTransactionReceiptEmail,
} from '../../utils/emailNotifications';

// Firebase Database imports
import { db, customerUploadsCol, supportChatsCol, handleFirestoreError, OperationType, notificationsCol, createDbNotification, DbNotification } from '../../lib/firebase';
import { doc, setDoc, onSnapshot, query, where, updateDoc, deleteDoc, writeBatch } from 'firebase/firestore';

interface CustomerDashboardProps {
  orders: Order[];
  onUpdateOrders: (updatedOrders: Order[]) => void;
  onOpenOrderFormWithReorder: (cartItems: CartItem[]) => void;
  onOpenOrderForm?: () => void;
  onBackToHome: () => void;
}

type CustomerAccount = CustomerAccountRecord;

export const CustomerDashboard: React.FC<CustomerDashboardProps> = ({ 
  orders, 
  onUpdateOrders, 
  onOpenOrderFormWithReorder,
  onOpenOrderForm,
  onBackToHome
}) => {
  const { toast } = useToast();
  
  // Auth state
  const [isLoggedIn, setIsLoggedIn] = useState<boolean>(false);
  const [authView, setAuthView] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [regName, setRegName] = useState<string>('');
  const [regEmail, setRegEmail] = useState<string>('');
  const [regPhone, setRegPhone] = useState<string>('');
  const [regAddress, setRegAddress] = useState<string>('');
  const [regBday, setRegBday] = useState<string>('2000-01-01');
  const [regUsername, setRegUsername] = useState<string>('');
  const [regPassword, setRegPassword] = useState<string>('');
  const [regConfirmPassword, setRegConfirmPassword] = useState<string>('');
  const [showRegPassword, setShowRegPassword] = useState<boolean>(false);
  const [showRegConfirmPassword, setShowRegConfirmPassword] = useState<boolean>(false);
  const [showLoginPassword, setShowLoginPassword] = useState<boolean>(false);

  // Forgot Password Flow states
  const [isResettingPassword, setIsResettingPassword] = useState<boolean>(false);
  const [resetStep, setResetStep] = useState<'username' | 'security' | 'newPassword'>('username');
  const [resetUsernameOrEmail, setResetUsernameOrEmail] = useState<string>('');
  const [resetBirthday, setResetBirthday] = useState<string>('');
  const [resetNewPassword, setResetNewPassword] = useState<string>('');
  const [resetConfirmNewPassword, setResetConfirmNewPassword] = useState<string>('');
  const [resetAccount, setResetAccount] = useState<CustomerAccount | null>(null);
  const [showResetNewPassword, setShowResetNewPassword] = useState<boolean>(false);
  const [showResetConfirmNewPassword, setShowResetConfirmNewPassword] = useState<boolean>(false);

  // Profile Change Password Toggles
  const [showCurrentPassword, setShowCurrentPassword] = useState<boolean>(false);
  const [showProfileNewPassword, setShowProfileNewPassword] = useState<boolean>(false);
  const [showProfileConfirmPassword, setShowProfileConfirmPassword] = useState<boolean>(false);
  
  // Email Verification & Notification states
  const [regVerificationSent, setRegVerificationSent] = useState<boolean>(false);
  const [regVerificationCode, setRegVerificationCode] = useState<string>('');
  const [regEmailVerified, setRegEmailVerified] = useState<boolean>(false);
  const [regVerifiedEmail, setRegVerifiedEmail] = useState<string>('');
  const [regVerifiedAt, setRegVerifiedAt] = useState<string>('');
  const [regPreviewCode, setRegPreviewCode] = useState<string | null>(null);
  const [regVerificationToken, setRegVerificationToken] = useState<string>('');
  const [isSendingRegOtp, setIsSendingRegOtp] = useState<boolean>(false);
  const [isVerifyingRegOtp, setIsVerifyingRegOtp] = useState<boolean>(false);

  const [profileOtpSent, setProfileOtpSent] = useState<boolean>(false);
  const [profileOtpCode, setProfileOtpCode] = useState<string>('');
  const [profilePreviewOtp, setProfilePreviewOtp] = useState<string | null>(null);
  const [profileVerificationToken, setProfileVerificationToken] = useState<string>('');
  const [isSendingProfileOtp, setIsSendingProfileOtp] = useState<boolean>(false);
  const [isVerifyingProfileOtp, setIsVerifyingProfileOtp] = useState<boolean>(false);
  const [isSendingReceiptEmail, setIsSendingReceiptEmail] = useState<boolean>(false);

  const [isLoading, setIsLoading] = useState<boolean>(false);

  // Active logged-in customer info
  const [currentCustomer, setCurrentCustomer] = useState<CustomerAccount | null>(null);
  const [customerNotifications, setCustomerNotifications] = useState<DbNotification[]>([]);
  const [isNotifDropdownOpen, setIsNotifDropdownOpen] = useState<boolean>(false);

  // Active dashboard tabs
  const [activeTab, setActiveTab] = useState<'overview' | 'orders' | 'profile' | 'quotations' | 'uploads' | 'chat'>('overview');
  const [orderFilter, setOrderFilter] = useState<'all' | 'active' | 'completed' | 'cancelled'>('all');
  
  // Detail views
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [revisionNotes, setRevisionNotes] = useState<string>('');
  const [submittingApproval, setSubmittingApproval] = useState<boolean>(false);

  // General customer uploads state
  const [uploadedFileList, setUploadedFileList] = useState<any[]>([]);
  const [isUploadingGlobal, setIsUploadingGlobal] = useState(false);
  const [globalFileCategory, setGlobalFileCategory] = useState('Logo Artwork');
  const [globalFileName, setGlobalFileName] = useState('');
  const [globalLinkOrderId, setGlobalLinkOrderId] = useState('');
  const [globalFileBase64, setGlobalFileBase64] = useState<string | null>(null);
  const [globalFileReal, setGlobalFileReal] = useState<File | null>(null);
  const [orderFileBase64, setOrderFileBase64] = useState<string | null>(null);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [lightboxState, setLightboxState] = useState<{ items: LightboxItem[]; index: number } | null>(null);

  // Chat Support states
  const [chatMessages, setChatMessages] = useState<any[]>([]);
  const [newMessageText, setNewMessageText] = useState('');
  const [chatAttachmentBase64, setChatAttachmentBase64] = useState<string | null>(null);
  const [chatAttachmentName, setChatAttachmentName] = useState<string>('');
  const [isChatWidgetOpen, setIsChatWidgetOpen] = useState(false);
  const [lastViewedChat, setLastViewedChat] = useState<number>(() => {
    const saved = localStorage.getItem('jkm_customer_last_viewed_chat');
    return saved ? parseInt(saved, 10) : Date.now();
  });

  const chatEndRef = React.useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isChatWidgetOpen) {
      const now = Date.now();
      setLastViewedChat(now);
      localStorage.setItem('jkm_customer_last_viewed_chat', now.toString());
    }
  }, [isChatWidgetOpen, chatMessages]);

  useEffect(() => {
    if (chatEndRef.current) {
      chatEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [chatMessages, isChatWidgetOpen]);

  const unreadChatCount = chatMessages.filter(
    (msg) => msg.senderId === 'admin' && msg.timestamp > lastViewedChat
  ).length;

  // Synchronize customer uploads from Firestore
  useEffect(() => {
    if (!isLoggedIn || !currentCustomer) return;
    
    const q = query(
      customerUploadsCol,
      where('customerId', '==', currentCustomer.id)
    );
    
    const unsub = onSnapshot(q, (snapshot) => {
      const list: any[] = [];
      snapshot.forEach((docSnap) => {
        list.push({ id: docSnap.id, ...docSnap.data() });
      });
      // Sort by uploadedAt ISO string descending
      list.sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
      setUploadedFileList(list);
    }, (err) => {
      console.error("Error loading customer uploads:", err);
    });
    
    return () => unsub();
  }, [isLoggedIn, currentCustomer]);

  // Synchronize support chat messages from Firestore
  useEffect(() => {
    if (!isLoggedIn || !currentCustomer) return;
    
    const q = query(
      supportChatsCol,
      where('chatId', '==', currentCustomer.id)
    );
    
    const unsub = onSnapshot(q, (snapshot) => {
      const list: any[] = [];
      snapshot.forEach((docSnap) => {
        list.push({ id: docSnap.id, ...docSnap.data() });
      });
      // Sort by timestamp ascending
      list.sort((a, b) => a.timestamp - b.timestamp);
      setChatMessages(list);
    }, (err) => {
      console.error("Error loading chat messages:", err);
    });
    
    return () => unsub();
  }, [isLoggedIn, currentCustomer]);

  // Synchronize customer notifications from Firestore
  useEffect(() => {
    if (!isLoggedIn || !currentCustomer) {
      setCustomerNotifications([]);
      return;
    }
    
    const q = query(
      notificationsCol,
      where('recipientId', '==', currentCustomer.id)
    );
    
    const unsub = onSnapshot(q, (snapshot) => {
      const list: DbNotification[] = [];
      snapshot.forEach((docSnap) => {
        list.push({ id: docSnap.id, ...docSnap.data() } as DbNotification);
      });
      list.sort((a, b) => b.timestamp - a.timestamp);
      setCustomerNotifications(list);
    }, (err) => {
      console.error("Error loading customer notifications:", err);
    });
    
    return () => unsub();
  }, [isLoggedIn, currentCustomer]);

  const triggerFileRead = (file: File, isChat: boolean) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const base64 = reader.result as string;
      if (isChat) {
        setChatAttachmentBase64(base64);
        setChatAttachmentName(file.name);
      } else {
        setGlobalFileBase64(base64);
        setGlobalFileName(file.name);
        setGlobalFileReal(file);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleGlobalFileUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!globalFileName || !globalFileBase64) {
      toast.error("Please choose an actual file to upload first.");
      return;
    }
    
    setIsUploadingGlobal(true);
    try {
      const today = new Date();
      const fDate = today.toLocaleDateString('en-CA');
      const fTime = today.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
      
      const uploadId = `UPL-${Math.random().toString(36).substring(2, 9).toUpperCase()}`;
      const newUpload = {
        id: uploadId,
        customerId: currentCustomer!.id,
        customerName: currentCustomer!.name,
        fileName: globalFileName,
        category: globalFileCategory,
        size: globalFileReal ? `${(globalFileReal.size / (1024 * 1024)).toFixed(2)} MB` : 'Uploaded Asset',
        url: globalFileBase64,
        uploadedAt: today.toISOString(),
        orderId: globalLinkOrderId || null
      };
      
      await setDoc(doc(db, 'customer_uploads', uploadId), newUpload);
      
      // Notify Admin of new customer design upload
      await createDbNotification({
        recipientId: 'admin',
        title: 'New Artwork Upload',
        message: `${currentCustomer!.name} uploaded artwork "${globalFileName}" for category "${globalFileCategory}"${globalLinkOrderId ? ` linked to order ${globalLinkOrderId}` : ''}.`,
        type: 'file',
        linkId: globalLinkOrderId || currentCustomer!.id
      });
      
      const logId = `LOG-${Math.random().toString(36).substring(2, 9).toUpperCase()}`;
      const newLog = {
        id: logId,
        user: `Customer (${currentCustomer!.name})`,
        action: `Uploaded design asset "${globalFileName}" (${globalFileCategory})`,
        date: fDate,
        time: fTime
      };
      await setDoc(doc(db, 'user_logs', logId), newLog);

      if (globalLinkOrderId) {
        const orderObj = orders.find(o => o.id === globalLinkOrderId);
        if (orderObj) {
          const updatedFile = {
            name: globalFileName,
            url: newUpload.url,
            date: fDate,
            category: globalFileCategory,
            size: newUpload.size
          };
          const updatedFiles = Array.isArray(orderObj.uploadedFiles) 
            ? [...orderObj.uploadedFiles, updatedFile] 
            : [updatedFile];
          
          const newTrackingUpdate = {
            status: orderObj.status,
            timestamp: `${fDate} ${fTime}`,
            note: `General file uploaded and linked: "${globalFileName}"`
          };
          
          const updatedOrders = orders.map(o => {
            if (o.id === globalLinkOrderId) {
              return {
                ...o,
                uploadedFiles: updatedFiles,
                trackingUpdates: [newTrackingUpdate, ...(o.trackingUpdates || [])]
              };
            }
            return o;
          });
          
          onUpdateOrders(updatedOrders);
        }
      }
      
      toast.success("File uploaded successfully and synced to DB!");
      setGlobalFileName('');
      setGlobalFileBase64(null);
      setGlobalFileReal(null);
      setGlobalLinkOrderId('');
    } catch (err) {
      console.error("Failed to upload file:", err);
      toast.error("Error uploading file. Please try again.");
    } finally {
      setIsUploadingGlobal(false);
    }
  };

  const handleSendChatMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMessageText.trim() && !chatAttachmentBase64) return;
    
    const messageId = `MSG-${Math.random().toString(36).substring(2, 9).toUpperCase()}`;
    const msgDoc = {
      id: messageId,
      chatId: currentCustomer!.id,
      senderId: currentCustomer!.id,
      senderName: currentCustomer!.name,
      message: newMessageText.trim(),
      timestamp: Date.now(),
      fileAttachment: chatAttachmentBase64 ? {
        name: chatAttachmentName,
        url: chatAttachmentBase64,
        type: chatAttachmentBase64.startsWith('data:image/') ? 'image' : 'file'
      } : null
    };
    
    try {
      await setDoc(doc(db, 'support_chats', messageId), msgDoc);

      // Notify Admin of new support chat message
      await createDbNotification({
        recipientId: 'admin',
        title: `Chat from ${currentCustomer!.name}`,
        message: newMessageText.trim() || `Sent an attachment: ${chatAttachmentName}`,
        type: 'chat',
        linkId: currentCustomer!.id
      });

      setNewMessageText('');
      setChatAttachmentBase64(null);
      setChatAttachmentName('');
    } catch (err) {
      console.error("Failed to send chat message:", err);
      toast.error("Failed to send message. Please try again.");
    }
  };

  // File Upload states (retained for single order detail view link)
  const [uploadCategory, setUploadCategory] = useState<string>('Logo Artwork');
  const [customFileName, setCustomFileName] = useState<string>('');
  const [customFileSize, setCustomFileSize] = useState<string>('');
  const [isUploadingFile, setIsUploadingFile] = useState<boolean>(false);

  // Payment proof states
  const [payAmount, setPayAmount] = useState<string>('');
  const [payRef, setPayRef] = useState<string>('');
  const [payMethod, setPayMethod] = useState<string>('GCash');
  const [isUploadingPayment, setIsUploadingPayment] = useState<boolean>(false);

  // Change Password states
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');

  // Rewards states
  const [rewardsEnabled, setRewardsEnabled] = useState(true);
  const [minOrderValue, setMinOrderValue] = useState(149);
  const [pointsRatio, setPointsRatio] = useState(10);
  const [promoRewardTitle, setPromoRewardTitle] = useState('Free Photo ID Bundle Sheets');
  const [promoRewardPoints, setPromoRewardPoints] = useState(100);
  const [promoRewardDesc, setPromoRewardDesc] = useState('Redeem 100 points for free photo ID bundle sheets.');

  // Receipt view state
  const [viewingReceiptOrder, setViewingReceiptOrder] = useState<Order | null>(null);

  // Load custom registered accounts and check login session
  useEffect(() => {
    const loadRewardsConfig = () => {
      const configRaw = localStorage.getItem('jkm_rewards_config');
      if (configRaw) {
        const parsed = JSON.parse(configRaw);
        setRewardsEnabled(parsed.enabled ?? true);
        setMinOrderValue(parsed.minOrderValue ?? 149);
        setPointsRatio(parsed.pointsRatio ?? 10);
        setPromoRewardTitle(parsed.promoRewardTitle ?? 'Free Photo ID Bundle Sheets');
        setPromoRewardPoints(parsed.promoRewardPoints ?? 100);
        setPromoRewardDesc(parsed.promoRewardDesc ?? 'Redeem 100 points for free photo ID bundle sheets.');
      }
    };

    loadRewardsConfig();

    const savedAccounts = localStorage.getItem('jkm_customer_accounts_v2');
    if (!savedAccounts) {
      localStorage.setItem('jkm_customer_accounts_v2', JSON.stringify([]));
    }

    const activeSession = localStorage.getItem('jkm_active_customer_session');
    if (activeSession) {
      try {
        const parsed = JSON.parse(activeSession);
        if (savedAccounts) {
          const list = JSON.parse(savedAccounts);
          const fresh = list.find((a: CustomerAccount) => a.id === parsed.id);
          if (fresh) {
            const { password: _pw, ...safeFresh } = fresh;
            setCurrentCustomer(safeFresh);
            localStorage.setItem('jkm_active_customer_session', JSON.stringify(safeFresh));
          } else {
            const { password: _pw, ...safeParsed } = parsed;
            setCurrentCustomer(safeParsed);
          }
        } else {
          const { password: _pw, ...safeParsed } = parsed;
          setCurrentCustomer(safeParsed);
        }
        setIsLoggedIn(true);
      } catch {
        localStorage.removeItem('jkm_active_customer_session');
      }
    }

    const handleStorage = (e: StorageEvent) => {
      if (e.key === 'jkm_rewards_config') {
        loadRewardsConfig();
      } else if (e.key === 'jkm_customer_accounts_v2') {
        const listRaw = localStorage.getItem('jkm_customer_accounts_v2');
        const active = localStorage.getItem('jkm_active_customer_session');
        if (listRaw && active) {
          const list = JSON.parse(listRaw);
          const parsedActive = JSON.parse(active);
          const fresh = list.find((a: CustomerAccount) => a.id === parsedActive.id);
          if (fresh) {
            const { password: _pw, ...safeFresh } = fresh;
            setCurrentCustomer(safeFresh);
          }
        }
      }
    };

    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username || !password) {
      toast.error('Please enter username or email and password.');
      return;
    }

    setIsLoading(true);
    try {
      const accountsRaw = localStorage.getItem('jkm_customer_accounts_v2');
      const accounts: CustomerAccount[] = accountsRaw ? JSON.parse(accountsRaw) : [];

      const cleanUser = username.toLowerCase().trim();
      const foundIndex = accounts.findIndex(
        (a) => a.username.toLowerCase() === cleanUser || a.email.toLowerCase() === cleanUser
      );
      const found = foundIndex !== -1 ? accounts[foundIndex] : null;
      const isCorrectPassword = found ? await verifyPassword(password, found.password) : false;

      if (found && isCorrectPassword) {
        let updatedAccount = found;
        if (found.password && !found.password.startsWith('pbkdf2$')) {
          const upgradedHash = await hashPassword(password);
          updatedAccount = { ...found, password: upgradedHash };
          accounts[foundIndex] = updatedAccount;
          localStorage.setItem('jkm_customer_accounts_v2', JSON.stringify(accounts));
        }

        const { password: _pw, ...sessionAccount } = updatedAccount;
        setCurrentCustomer(sessionAccount);
        setIsLoggedIn(true);
        localStorage.setItem('jkm_active_customer_session', JSON.stringify(sessionAccount));
        toast.success(`Welcome back, ${updatedAccount.name}!`);
      } else {
        toast.error('Invalid customer credentials. Please check your username/email and password.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleSendRegVerification = async () => {
    if (!isValidEmail(regEmail)) {
      toast.error('Please enter a valid email address first.');
      return;
    }

    setIsSendingRegOtp(true);
    try {
      const res = await requestEmailVerificationCode(regEmail, regName);
      setRegVerificationSent(true);
      setRegEmailVerified(false);
      setRegVerificationToken(res.verificationToken || '');
      setRegPreviewCode(res.deliveryMode === 'preview' ? res.previewCode || null : null);
      if (res.deliveryMode === 'email') {
        toast.success(`Verification code sent to ${regEmail.trim()}.`);
      } else {
        toast.info(`Verification code generated for ${regEmail.trim()} (preview mode).`);
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Unable to send verification code.');
    } finally {
      setIsSendingRegOtp(false);
    }
  };

  const handleVerifyRegOtp = async () => {
    if (!isValidEmail(regEmail)) {
      toast.error('Please enter a valid email address.');
      return;
    }
    if (!/^\d{6}$/.test(regVerificationCode.trim())) {
      toast.error('Enter the 6-digit verification code sent to your email.');
      return;
    }

    setIsVerifyingRegOtp(true);
    try {
      const res = await verifyEmailCode(regEmail, regVerificationCode, regVerificationToken);
      setRegEmailVerified(true);
      setRegVerifiedEmail(res.verifiedEmail);
      setRegVerifiedAt(res.verifiedAt);
      setRegPreviewCode(null);
      setRegVerificationToken('');
      toast.success('Email address verified! You can now complete your registration.');
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setIsVerifyingRegOtp(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!regUsername || !regPassword || !regConfirmPassword || !regName || !regEmail) {
      toast.error('Please fill in all required fields.');
      return;
    }

    if (regUsername.trim().includes(' ')) {
      toast.error('Username must not contain spaces.');
      return;
    }

    if (!isValidEmail(regEmail)) {
      toast.error('Please enter a valid email address.');
      return;
    }

    const cleanEmail = regEmail.toLowerCase().trim();
    if (!regEmailVerified || regVerifiedEmail !== cleanEmail) {
      toast.error('Please verify your email address with the 6-digit verification code first.');
      return;
    }

    if (regPassword !== regConfirmPassword) {
      toast.error('Passwords do not match. Please re-enter your password.');
      return;
    }

    if (regPassword.length < 4) {
      toast.error('Password must be at least 4 characters long.');
      return;
    }

    setIsLoading(true);
    try {
      const accountsRaw = localStorage.getItem('jkm_customer_accounts_v2');
      const accounts: CustomerAccount[] = accountsRaw ? JSON.parse(accountsRaw) : [];

      const cleanUser = regUsername.toLowerCase().trim();

      if (accounts.some((a) => a.username.toLowerCase() === cleanUser)) {
        toast.error('Username already exists. Please choose another.');
        return;
      }

      if (accounts.some((a) => a.email.toLowerCase() === cleanEmail)) {
        toast.error('An account is already registered with this email.');
        return;
      }

      const passwordHash = await hashPassword(regPassword.trim());

      const newCust: CustomerAccount = {
        id: `CUST-${Math.random().toString(36).substring(2, 7).toUpperCase()}`,
        username: regUsername.trim(),
        name: regName.trim(),
        email: cleanEmail,
        phone: regPhone.trim() || 'N/A',
        address: regAddress.trim() || 'No saved address',
        points: 10,
        isVIP: false,
        birthday: regBday,
        password: passwordHash,
        emailVerified: true,
        verifiedAt: regVerifiedAt || new Date().toISOString(),
        emailNotificationsEnabled: true,
      };

      const updated = [...accounts, newCust];
      localStorage.setItem('jkm_customer_accounts_v2', JSON.stringify(updated));
      window.dispatchEvent(new StorageEvent('storage', { key: 'jkm_customer_accounts_v2' }));

      setAuthView('login');
      setUsername(regUsername.trim());
      setPassword('');

      setRegName('');
      setRegUsername('');
      setRegEmail('');
      setRegPhone('');
      setRegAddress('');
      setRegBday('2000-01-01');
      setRegPassword('');
      setRegConfirmPassword('');
      setRegVerificationSent(false);
      setRegVerificationCode('');
      setRegEmailVerified(false);
      setRegVerifiedEmail('');
      setRegVerifiedAt('');
      setRegPreviewCode(null);

      toast.success('Account created and email verified! Sign in with your username or email.');
    } finally {
      setIsLoading(false);
    }
  };

  // Forgot Password Flow Handlers
  const handleForgotPasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetUsernameOrEmail.trim()) {
      toast.error('Please enter your username or email.');
      return;
    }

    const accountsRaw = localStorage.getItem('jkm_customer_accounts_v2');
    const accounts: CustomerAccount[] = accountsRaw ? JSON.parse(accountsRaw) : [];

    const cleanInput = resetUsernameOrEmail.toLowerCase().trim();
    const found = accounts.find(
      a => a.username.toLowerCase() === cleanInput ||
           a.email.toLowerCase() === cleanInput
    );

    if (!found) {
      toast.error('Account not found with that username or email.');
      return;
    }

    setResetAccount(found);
    setResetStep('security');
    toast.info('Account located. Please complete security verification to reset your password.');
  };

  const handleVerifySecurity = (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetAccount) return;

    if (!resetBirthday) {
      toast.error('Please provide your birthday for verification.');
      return;
    }

    if (resetBirthday !== resetAccount.birthday) {
      toast.error('Birthdate verification failed. Incorrect security details.');
      return;
    }

    setResetStep('newPassword');
    toast.success('Security verification passed! Please set your new password.');
  };

  const handleSaveResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetAccount) return;

    if (!resetNewPassword || !resetConfirmNewPassword) {
      toast.error('Please complete both password fields.');
      return;
    }

    if (resetNewPassword !== resetConfirmNewPassword) {
      toast.error('Passwords do not match.');
      return;
    }

    if (resetNewPassword.length < 4) {
      toast.error('Password must be at least 4 characters long.');
      return;
    }

    const passwordHash = await hashPassword(resetNewPassword.trim());
    const accountsRaw = localStorage.getItem('jkm_customer_accounts_v2');
    const accounts: CustomerAccount[] = accountsRaw ? JSON.parse(accountsRaw) : [];

    const updated = accounts.map((a) => {
      if (a.id === resetAccount.id) {
        return {
          ...a,
          password: passwordHash,
        };
      }
      return a;
    });

    localStorage.setItem('jkm_customer_accounts_v2', JSON.stringify(updated));
    window.dispatchEvent(new StorageEvent('storage', { key: 'jkm_customer_accounts_v2' }));

    toast.success('Your password has been successfully reset! You can now log in.');
    setIsResettingPassword(false);
    setResetStep('username');
    setResetUsernameOrEmail('');
    setResetBirthday('');
    setResetNewPassword('');
    setResetConfirmNewPassword('');
    setResetAccount(null);
    setAuthView('login');
  };

  const handleLogout = () => {
    setCurrentCustomer(null);
    setIsLoggedIn(false);
    localStorage.removeItem('jkm_active_customer_session');
    setSelectedOrder(null);
    toast.success('Successfully logged out.');
  };

  // Customer Notification Handlers
  const customerUnreadCount = customerNotifications.filter(n => !n.isRead).length;

  const handleCustomerMarkAllAsRead = async () => {
    try {
      const unreads = customerNotifications.filter(n => !n.isRead);
      const batch = writeBatch(db);
      unreads.forEach(n => {
        batch.update(doc(db, 'notifications', n.id), { isRead: true });
      });
      await batch.commit();
    } catch (err) {
      console.error(err);
    }
  };

  const handleCustomerClearAll = async () => {
    try {
      const batch = writeBatch(db);
      customerNotifications.forEach(n => {
        batch.delete(doc(db, 'notifications', n.id));
      });
      await batch.commit();
    } catch (err) {
      console.error(err);
    }
  };

  const handleCustomerDismiss = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'notifications', id));
    } catch (err) {
      console.error(err);
    }
  };

  const handleCustomerNotifClick = async (notif: DbNotification) => {
    try {
      await updateDoc(doc(db, 'notifications', notif.id), { isRead: true });
    } catch (err) {
      console.error(err);
    }
    
    // Route customer to corresponding tab
    if (notif.type === 'chat') {
      setActiveTab('chat');
    } else if (notif.type === 'order') {
      setActiveTab('orders');
      if (notif.linkId) {
        const ord = orders.find(o => o.id === notif.linkId);
        if (ord) {
          setSelectedOrder(ord);
        }
      }
    } else if (notif.type === 'file') {
      setActiveTab('uploads');
    }
    setIsNotifDropdownOpen(false);
  };

  // Filter orders corresponding to the logged in customer
  const customerOrders = React.useMemo(() => {
    if (!currentCustomer) return [];
    // Match by customer name or contact number or email
    const nameLower = currentCustomer.name.toLowerCase();
    const phone = currentCustomer.phone;
    return orders.filter(o => {
      const matchName = o.customerName.toLowerCase().includes(nameLower) || nameLower.includes(o.customerName.toLowerCase());
      const matchPhone = phone && phone !== 'N/A' && o.customerContact?.includes(phone);
      return matchName || matchPhone;
    });
  }, [orders, currentCustomer]);

  // Status mapping to 10 production stages
  const getStageIndex = (status: string): number => {
    const stages = [
      'Pending',
      'Design',
      'Waiting for Approval',
      'Printing',
      'Cutting',
      'Laminating',
      'Assembly',
      'Quality Check',
      'Ready for Pickup',
      'Delivered'
    ];
    // Map existing order status to closer match if not exact
    let mapped = status;
    if (status === 'Order Received') mapped = 'Pending';
    if (status === 'Preparing Design') mapped = 'Design';
    if (status === 'Printing in Progress') mapped = 'Printing';
    if (status === 'Quality Checking') mapped = 'Quality Check';
    if (status === 'Out for Delivery') mapped = 'Ready for Pickup';
    if (status === 'Completed') mapped = 'Delivered';

    const idx = stages.indexOf(mapped);
    return idx >= 0 ? idx : 0;
  };

  const stagesList = [
    'Pending',
    'Design',
    'Approval Waiting',
    'Printing',
    'Cutting',
    'Laminating',
    'Assembly',
    'Quality Check',
    'Ready',
    'Delivered'
  ];

  // Design Approval Actions
  const handleDesignApproval = (orderId: string, approve: boolean) => {
    setSubmittingApproval(true);
    setTimeout(() => {
      setSubmittingApproval(false);
      
      const updatedOrders = orders.map(o => {
        if (o.id === orderId) {
          const nextStatus = approve ? 'Printing' : 'Design';
          const today = new Date();
          const fDate = today.toLocaleDateString('en-CA');
          const fTime = today.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
          
          const newUpdate = {
            status: nextStatus as any,
            timestamp: `${fDate} ${fTime}`,
            note: approve 
              ? `Design approved by customer ${currentCustomer?.name}. Production has automatically continued to printing phase.`
              : `Revision requested by customer: "${revisionNotes}". Re-routed back to design team.`,
            images: []
          };

          return {
            ...o,
            status: nextStatus as any,
            trackingUpdates: [newUpdate, ...(o.trackingUpdates || [])]
          };
        }
        return o;
      });

      onUpdateOrders(updatedOrders);
      
      // Update selectedOrder view
      const foundNew = updatedOrders.find(o => o.id === orderId);
      if (foundNew) setSelectedOrder(foundNew);

      if (approve) {
        toast.success('Design approved! Your order has been advanced to printing.');
      } else {
        toast.warning('Revision request submitted. Our artists are on it.');
      }
      setRevisionNotes('');
    }, 1200);
  };

  // Customer Upload File Action
  const handleUploadFile = (orderId: string, fileName: string, category: string, fileSize: string) => {
    if (!fileName || !orderFileBase64) {
      toast.error('Please select a file from your device before uploading.');
      return;
    }
    setIsUploadingFile(true);
    try {
      const today = new Date();
      const fDate = today.toLocaleDateString('en-CA');
      const fTime = today.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
      
      const newFile = {
        name: fileName,
        url: orderFileBase64,
        date: fDate,
        category: category,
        size: fileSize || 'Uploaded File'
      };

      const updatedOrders = orders.map(o => {
        if (o.id === orderId) {
          const uploadedFiles = Array.isArray(o.uploadedFiles) ? [...o.uploadedFiles, newFile] : [newFile];
          
          const newUpdate = {
            status: o.status,
            timestamp: `${fDate} ${fTime}`,
            note: `Artwork file uploaded by customer: "${fileName}" (Category: ${category}).`
          };

          return {
            ...o,
            uploadedFiles,
            trackingUpdates: [newUpdate, ...(o.trackingUpdates || [])]
          };
        }
        return o;
      });

      onUpdateOrders(updatedOrders);
      
      const foundNew = updatedOrders.find(o => o.id === orderId);
      if (foundNew) setSelectedOrder(foundNew);

      toast.success(`Artwork file "${fileName}" uploaded and linked to order ${orderId}!`);
      setCustomFileName('');
      setCustomFileSize('');
      setOrderFileBase64(null);
    } finally {
      setIsUploadingFile(false);
    }
  };

  // Customer Submit Payment Action
  const handleSubmitPayment = (orderId: string, amount: number, refNum: string, method: string) => {
    if (!amount || amount <= 0) {
      toast.error('Please enter a valid payment amount!');
      return;
    }
    if (!refNum) {
      toast.error('Reference number is required for GCash/Bank verification!');
      return;
    }

    setIsUploadingPayment(true);
    setTimeout(() => {
      setIsUploadingPayment(false);

      const today = new Date();
      const fDate = today.toLocaleDateString('en-CA');
      const fTime = today.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });

      const newSubmission = {
        id: `SUB-${Math.floor(1000 + Math.random() * 9000)}`,
        amount: amount,
        referenceNumber: refNum,
        method: method,
        date: fDate,
        status: 'Pending' as const,
        proofImage: '/gqr.jpg'
      };

      const updatedOrders = orders.map(o => {
        if (o.id === orderId) {
          const paymentSubmissions = Array.isArray(o.paymentSubmissions) 
            ? [...o.paymentSubmissions, newSubmission] 
            : [newSubmission];

          const newUpdate = {
            status: o.status,
            timestamp: `${fDate} ${fTime}`,
            note: `Submitted payment proof of ₱${amount.toLocaleString()} via ${method}. (Ref: ${refNum}). Pending Admin verification.`
          };

          return {
            ...o,
            paymentSubmissions,
            trackingUpdates: [newUpdate, ...(o.trackingUpdates || [])]
          };
        }
        return o;
      });

      onUpdateOrders(updatedOrders);

      // Update selectedOrder view
      const foundNew = updatedOrders.find(o => o.id === orderId);
      if (foundNew) setSelectedOrder(foundNew);

      toast.success(`Payment proof of ₱${amount.toLocaleString()} submitted! Admin will verify shortly.`);
      setPayAmount('');
      setPayRef('');
    }, 1500);
  };

  // Reorder flow
  const handleReorderClick = (items: CartItem[]) => {
    onOpenOrderFormWithReorder(items);
    toast.success('Items loaded into the checkout ordering form!');
  };

  const handleExportAsImage = async () => {
    if (!liveViewingReceiptOrder) return;
    const element = document.getElementById('customer-formal-printable-receipt');

    if (!element) {
      toast.error('Receipt container not found.');
      return;
    }

    toast.info('Preparing A6 receipt image...');

    try {
      await downloadFormalReceiptImage(element, liveViewingReceiptOrder);
      toast.success('A6 receipt image downloaded successfully!');
    } catch (err) {
      console.error('EXPORT ERROR DETAIL:', err);
      toast.error('Failed to export receipt image.');
    }
  };

  const handleExportAsPDF = async () => {
    if (!liveViewingReceiptOrder) return;
    toast.info('Generating A6 formal PDF receipt...');

    try {
      const element = document.getElementById('customer-formal-printable-receipt');
      await downloadFormalReceiptPDF(liveViewingReceiptOrder, element);
      toast.success('A6 formal receipt PDF downloaded!');
    } catch (err) {
      console.error('PDF EXPORT ERROR DETAIL:', err);
      toast.error('Failed to export receipt PDF.');
    }
  };

  const handleEmailReceipt = async () => {
    if (!liveViewingReceiptOrder || !currentCustomer) return;
    if (!isValidEmail(currentCustomer.email)) {
      toast.error('Add and verify an email address in your Profile settings first.');
      return;
    }

    setIsSendingReceiptEmail(true);
    try {
      const res = await sendTransactionReceiptEmail({
        toEmail: currentCustomer.email,
        customerName: currentCustomer.name,
        eventType: 'manual_receipt',
        order: liveViewingReceiptOrder,
      });
      if (res.deliveryMode === 'email') {
        toast.success(`Official receipt emailed to ${res.recipient}.`);
      } else {
        toast.info(`Receipt notification queued for ${res.recipient} (configure SMTP/Resend in Secrets for inbox delivery).`);
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to email receipt.');
    } finally {
      setIsSendingReceiptEmail(false);
    }
  };

  const handleSendProfileVerification = async () => {
    if (!currentCustomer || !isValidEmail(currentCustomer.email)) {
      toast.error('Please enter a valid email address first.');
      return;
    }
    setIsSendingProfileOtp(true);
    try {
      const res = await requestEmailVerificationCode(currentCustomer.email, currentCustomer.name);
      setProfileOtpSent(true);
      setProfileVerificationToken(res.verificationToken || '');
      setProfilePreviewOtp(res.deliveryMode === 'preview' ? res.previewCode || null : null);
      if (res.deliveryMode === 'email') {
        toast.success(`Verification code sent to ${currentCustomer.email.trim()}.`);
      } else {
        toast.info(`Verification code generated for ${currentCustomer.email.trim()} (preview mode).`);
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Unable to send verification code.');
    } finally {
      setIsSendingProfileOtp(false);
    }
  };

  const handleVerifyProfileOtp = async () => {
    if (!currentCustomer || !isValidEmail(currentCustomer.email)) {
      toast.error('Please enter a valid email address.');
      return;
    }
    if (!/^\d{6}$/.test(profileOtpCode.trim())) {
      toast.error('Enter the 6-digit verification code.');
      return;
    }

    setIsVerifyingProfileOtp(true);
    try {
      const res = await verifyEmailCode(currentCustomer.email, profileOtpCode, profileVerificationToken);
      const accountsRaw = localStorage.getItem('jkm_customer_accounts_v2');
      const accounts: CustomerAccount[] = accountsRaw ? JSON.parse(accountsRaw) : [];

      const updatedAccounts = accounts.map((a) => {
        if (a.id === currentCustomer.id) {
          return {
            ...a,
            email: res.verifiedEmail,
            emailVerified: true,
            verifiedAt: res.verifiedAt,
            emailNotificationsEnabled: a.emailNotificationsEnabled !== false,
          };
        }
        return a;
      });

      const updatedCustomer: CustomerAccount = {
        ...currentCustomer,
        email: res.verifiedEmail,
        emailVerified: true,
        verifiedAt: res.verifiedAt,
        emailNotificationsEnabled: currentCustomer.emailNotificationsEnabled !== false,
      };

      localStorage.setItem('jkm_customer_accounts_v2', JSON.stringify(updatedAccounts));
      localStorage.setItem('jkm_active_customer_session', JSON.stringify(updatedCustomer));
      window.dispatchEvent(new StorageEvent('storage', { key: 'jkm_customer_accounts_v2' }));

      setCurrentCustomer(updatedCustomer);
      setProfileOtpSent(false);
      setProfileOtpCode('');
      setProfilePreviewOtp(null);
      setProfileVerificationToken('');
      toast.success(`Email ${res.verifiedEmail} verified for transaction receipts!`);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setIsVerifyingProfileOtp(false);
    }
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentCustomer) return;
    if (!isValidEmail(currentCustomer.email)) {
      toast.error('Please provide a valid email address.');
      return;
    }

    const cleanEmail = currentCustomer.email.trim().toLowerCase();
    const accountsRaw = localStorage.getItem('jkm_customer_accounts_v2');
    const accounts: CustomerAccount[] = accountsRaw ? JSON.parse(accountsRaw) : [];

    if (accounts.some((a) => a.id !== currentCustomer.id && a.email.toLowerCase() === cleanEmail)) {
      toast.error('Another customer account is already using that email.');
      return;
    }

    const existingAccount = accounts.find((a) => a.id === currentCustomer.id);
    const emailChanged = existingAccount && existingAccount.email.toLowerCase() !== cleanEmail;
    const nextEmailVerified = emailChanged ? false : Boolean(currentCustomer.emailVerified);

    const updatedAccounts = accounts.map((a) => {
      if (a.id === currentCustomer.id) {
        return {
          ...a,
          name: currentCustomer.name,
          email: cleanEmail,
          phone: currentCustomer.phone,
          address: currentCustomer.address,
          birthday: currentCustomer.birthday,
          emailVerified: nextEmailVerified,
          verifiedAt: nextEmailVerified ? currentCustomer.verifiedAt : undefined,
          emailNotificationsEnabled: currentCustomer.emailNotificationsEnabled !== false,
        };
      }
      return a;
    });

    const updatedSessionCustomer: CustomerAccount = {
      ...currentCustomer,
      email: cleanEmail,
      emailVerified: nextEmailVerified,
      verifiedAt: nextEmailVerified ? currentCustomer.verifiedAt : undefined,
      emailNotificationsEnabled: currentCustomer.emailNotificationsEnabled !== false,
    };

    localStorage.setItem('jkm_customer_accounts_v2', JSON.stringify(updatedAccounts));
    localStorage.setItem('jkm_active_customer_session', JSON.stringify(updatedSessionCustomer));
    window.dispatchEvent(new StorageEvent('storage', { key: 'jkm_customer_accounts_v2' }));
    setCurrentCustomer(updatedSessionCustomer);

    if (emailChanged) {
      setProfileOtpSent(false);
      setProfileOtpCode('');
      setProfilePreviewOtp(null);
      toast.info('Profile saved! Please verify your updated email to keep receiving receipts.');
    } else {
      toast.success('Profile details saved successfully!');
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentCustomer) return;

    const accountsRaw = localStorage.getItem('jkm_customer_accounts_v2');
    const accounts: CustomerAccount[] = accountsRaw ? JSON.parse(accountsRaw) : [];
    const accountIndex = accounts.findIndex((a) => a.id === currentCustomer.id);

    if (accountIndex === -1) {
      toast.error('Account not found.');
      return;
    }

    const account = accounts[accountIndex];
    const isOldPasswordMatch = await verifyPassword(oldPassword, account.password);

    if (!isOldPasswordMatch) {
      toast.error('Incorrect current password.');
      return;
    }

    if (newPassword.length < 4) {
      toast.error('New password must be at least 4 characters long.');
      return;
    }

    if (newPassword !== confirmNewPassword) {
      toast.error('New passwords do not match.');
      return;
    }

    const nextHash = await hashPassword(newPassword.trim());
    accounts[accountIndex] = {
      ...account,
      password: nextHash,
    };

    localStorage.setItem('jkm_customer_accounts_v2', JSON.stringify(accounts));
    const { password: _pw, ...safeSession } = accounts[accountIndex];
    setCurrentCustomer(safeSession);
    localStorage.setItem('jkm_active_customer_session', JSON.stringify(safeSession));

    setOldPassword('');
    setNewPassword('');
    setConfirmNewPassword('');
    toast.success('Password changed successfully!');
  };

  // Filter list by selected sub-status
  const filteredOrders = customerOrders.filter(o => {
    if (orderFilter === 'all') return true;
    if (orderFilter === 'active') {
      return o.status !== 'Completed' && o.status !== 'Delivered' && o.status !== 'Cancelled';
    }
    if (orderFilter === 'completed') {
      return o.status === 'Completed' || o.status === 'Delivered';
    }
    if (orderFilter === 'cancelled') {
      return o.status === 'Cancelled';
    }
    return true;
  });

  const liveViewingReceiptOrder = viewingReceiptOrder 
    ? (orders.find(o => o.id === viewingReceiptOrder.id) || viewingReceiptOrder) 
    : null;

  return (
    <div className="w-full text-[#0F172A]">
      
      {/* 
        ========================================================================
        NOT LOGGED IN: LOGIN / REGISTRATION WORKFLOW
        ========================================================================
      */}
      {!isLoggedIn ? (
        <div className="max-w-md mx-auto my-12 bg-white rounded-3xl border border-slate-200 p-6 sm:p-8 shadow-xl relative overflow-hidden">
          <div className="absolute top-0 inset-x-0 h-1.5 jkm-spectrum-bar" />
          
          {isResettingPassword ? (
            <div>
              <div className="text-center mb-6">
                <h3 className="font-sans font-black text-xl text-slate-900 uppercase tracking-tight">Reset Password</h3>
                <p className="text-slate-500 text-xs mt-1">Follow the instructions below to securely recover your account.</p>
              </div>

              {resetStep === 'username' && (
                <form onSubmit={handleForgotPasswordSubmit} className="space-y-4">
                  <div className="bg-slate-50 border border-slate-100 p-3.5 rounded-xl">
                    <p className="text-[11px] text-slate-600 leading-normal">
                      <strong>Step 1 of 3: Locate Account</strong><br />
                      Please enter your registered portal username or email address below so we can locate your customer profile.
                    </p>
                  </div>

                  <div>
                    <label className="block text-[10px] uppercase tracking-wider font-extrabold text-slate-500 mb-1">Username or Email</label>
                    <div className="relative">
                      <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                        <User className="w-4 h-4" />
                      </span>
                      <input
                        type="text"
                        required
                        value={resetUsernameOrEmail}
                        onChange={(e) => setResetUsernameOrEmail(e.target.value)}
                        placeholder="Username or registered email"
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-10 pr-4 py-2.5 text-xs text-slate-900 focus:outline-none focus:border-[#0284C7] transition-all font-medium"
                      />
                    </div>
                  </div>

                  <div className="flex gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setIsResettingPassword(false);
                        setResetUsernameOrEmail('');
                      }}
                      className="flex-1 bg-slate-50 border border-slate-200 hover:bg-slate-100 text-slate-600 font-bold py-2.5 rounded-xl text-xs uppercase tracking-wider transition-all cursor-pointer text-center"
                    >
                      Back to Login
                    </button>
                      <button
                        type="submit"
                        className="flex-1 bg-[#0F172A] hover:bg-[#1E293B] text-white font-bold py-2.5 rounded-xl text-xs uppercase tracking-wider transition-all shadow-sm cursor-pointer text-center"
                      >
                        Verify Account
                      </button>
                  </div>
                </form>
              )}

              {resetStep === 'security' && resetAccount && (
                <form onSubmit={handleVerifySecurity} className="space-y-4">
                  <div className="bg-indigo-50 border border-indigo-100 p-3.5 rounded-xl">
                    <p className="text-[11px] text-indigo-900 leading-normal font-semibold">
                      <strong>Step 2 of 3: Identity Verification</strong><br />
                      Account found for <span className="text-slate-900">{resetAccount.name}</span>. For your security, enter your registered birthdate to verify your identity.
                    </p>
                  </div>

                  <div>
                    <label className="block text-[10px] uppercase tracking-wider font-extrabold text-slate-500 mb-1">Your Birthdate</label>
                    <input
                      type="date"
                      required
                      value={resetBirthday}
                      onChange={(e) => setResetBirthday(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 text-xs text-slate-900 focus:outline-none focus:border-[#0284C7] transition-all font-medium"
                    />
                  </div>

                  <div className="flex gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setResetStep('username');
                        setResetBirthday('');
                        setResetAccount(null);
                      }}
                      className="flex-1 bg-slate-50 border border-slate-200 hover:bg-slate-100 text-slate-600 font-bold py-2.5 rounded-xl text-xs uppercase tracking-wider transition-all cursor-pointer text-center"
                    >
                      Change Account
                    </button>
                    <button
                      type="submit"
                      className="flex-1 bg-[#0F172A] hover:bg-[#1E293B] text-white font-bold py-2.5 rounded-xl text-xs uppercase tracking-wider transition-all shadow-sm cursor-pointer text-center"
                    >
                      Verify Birthday
                    </button>
                  </div>
                </form>
              )}

              {resetStep === 'newPassword' && resetAccount && (
                <form onSubmit={handleSaveResetPassword} className="space-y-4">
                  <div className="bg-emerald-50 border border-emerald-100 p-3.5 rounded-xl">
                    <p className="text-[11px] text-emerald-900 leading-normal font-semibold">
                      <strong>Step 3 of 3: Choose New Password</strong><br />
                      Identity confirmed! Please set a new, secure password for your account <strong className="text-slate-900">@{resetAccount.username}</strong>.
                    </p>
                  </div>

                  <div>
                    <label className="block text-[10px] uppercase tracking-wider font-extrabold text-slate-500 mb-1">New Password</label>
                    <div className="relative">
                      <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                        <Lock className="w-4 h-4" />
                      </span>
                      <input
                        type={showResetNewPassword ? "text" : "password"}
                        required
                        value={resetNewPassword}
                        onChange={(e) => setResetNewPassword(e.target.value)}
                        placeholder="Minimum 4 characters"
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-10 pr-10 py-2.5 text-xs text-slate-900 focus:outline-none focus:border-[#0284C7] transition-all font-medium"
                      />
                      <button
                        type="button"
                        onClick={() => setShowResetNewPassword(!showResetNewPassword)}
                        className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-600 cursor-pointer transition-all"
                      >
                        {showResetNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10px] uppercase tracking-wider font-extrabold text-slate-500 mb-1">Confirm New Password</label>
                    <div className="relative">
                      <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                        <Lock className="w-4 h-4" />
                      </span>
                      <input
                        type={showResetConfirmNewPassword ? "text" : "password"}
                        required
                        value={resetConfirmNewPassword}
                        onChange={(e) => setResetConfirmNewPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-10 pr-10 py-2.5 text-xs text-slate-900 focus:outline-none focus:border-[#0284C7] transition-all font-medium"
                      />
                      <button
                        type="button"
                        onClick={() => setShowResetConfirmNewPassword(!showResetConfirmNewPassword)}
                        className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-600 cursor-pointer transition-all"
                      >
                        {showResetConfirmNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    className="w-full bg-emerald-500 hover:bg-emerald-600 text-white font-bold py-3 rounded-xl text-xs uppercase tracking-wider transition-all shadow-md shadow-emerald-500/10 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    Save New Password & Sign In
                  </button>
                </form>
              )}
            </div>
          ) : (
            <div>
              <div className="text-center mb-6">
                <h3 className="font-sans font-black text-2xl text-slate-900 uppercase tracking-tight">Customer Portal</h3>
                <p className="text-slate-500 text-xs mt-1">Access your printing dashboard, track loyalty rewards, and approve proofs.</p>
              </div>

              <div className="flex bg-slate-100 p-1 rounded-2xl mb-6">
                <button
                  onClick={() => setAuthView('login')}
                  className={`flex-1 py-2 rounded-xl text-xs font-bold transition-all ${
                    authView === 'login' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                  }`}
                >
                  Sign In
                </button>
                <button
                  onClick={() => setAuthView('register')}
                  className={`flex-1 py-2 rounded-xl text-xs font-bold transition-all ${
                    authView === 'register' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500'
                  }`}
                >
                  Register Account
                </button>
              </div>

              {authView === 'login' ? (
                <form onSubmit={handleLogin} className="space-y-4">
                  <div>
                    <label className="block text-[10px] uppercase tracking-wider font-extrabold text-slate-500 mb-1">Username or Email</label>
                    <div className="relative">
                      <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                        <User className="w-4 h-4" />
                      </span>
                      <input
                        type="text"
                        required
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="Username or Email Address"
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-10 pr-4 py-2.5 text-xs text-slate-900 focus:outline-none focus:border-[#0284C7] focus:ring-1 focus:ring-[#0284C7] transition-all font-medium"
                      />
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between items-center mb-1">
                      <label className="block text-[10px] uppercase tracking-wider font-extrabold text-slate-500">Password</label>
                      <button
                        type="button"
                        onClick={() => {
                          setIsResettingPassword(true);
                          setResetStep('username');
                        }}
                        className="text-[10px] font-bold text-[#0284C7] hover:text-[#0F172A] hover:underline cursor-pointer"
                      >
                        Forgot Password?
                      </button>
                    </div>
                    <div className="relative">
                      <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                        <Lock className="w-4 h-4" />
                      </span>
                      <input
                        type={showLoginPassword ? "text" : "password"}
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full bg-white border border-slate-200 rounded-xl pl-10 pr-10 py-2.5 text-xs text-[#0F172A] focus:outline-none focus:border-[#0284C7] transition-all font-medium"
                      />
                      <button
                        type="button"
                        onClick={() => setShowLoginPassword(!showLoginPassword)}
                        className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-[#0F172A] cursor-pointer transition-all"
                      >
                        {showLoginPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={isLoading}
                    className="w-full bg-[#0F172A] hover:bg-[#1E293B] text-white font-bold py-3 rounded-xl text-xs uppercase tracking-wider transition-all shadow-sm flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Sign In To Dashboard'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleRegister} className="space-y-4">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[10px] uppercase tracking-wider font-extrabold text-slate-500 mb-1">Full Name *</label>
                      <input
                        type="text"
                        required
                        value={regName}
                        onChange={(e) => setRegName(e.target.value)}
                        placeholder="Juan dela Cruz"
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-[#0284C7] transition-all font-medium"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] uppercase tracking-wider font-extrabold text-slate-500 mb-1">Username *</label>
                      <input
                        type="text"
                        required
                        value={regUsername}
                        onChange={(e) => setRegUsername(e.target.value)}
                        placeholder="juan123"
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-[#0284C7] transition-all font-medium"
                      />
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-[10px] uppercase tracking-wider font-extrabold text-slate-500">Email Address (Verified for Receipts) *</label>
                        {regEmailVerified && regVerifiedEmail === regEmail.trim().toLowerCase() && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                            <ShieldCheck className="w-3 h-3" />
                            Verified
                          </span>
                        )}
                      </div>
                      <div className="flex gap-2">
                        <input
                          type="email"
                          required
                          value={regEmail}
                          onChange={(e) => {
                            const val = e.target.value;
                            setRegEmail(val);
                            if (val.trim().toLowerCase() !== regVerifiedEmail) {
                              setRegEmailVerified(false);
                              setRegVerificationSent(false);
                              setRegVerificationCode('');
                              setRegPreviewCode(null);
                              setRegVerificationToken('');
                            }
                          }}
                          placeholder="juan@gmail.com"
                          className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-[#0284C7] transition-all font-medium"
                        />
                        <button
                          type="button"
                          onClick={handleSendRegVerification}
                          disabled={isSendingRegOtp || !isValidEmail(regEmail)}
                          className="px-3 py-2 rounded-xl bg-[#0284C7] hover:bg-[#0369A1] disabled:opacity-50 text-white text-[11px] font-bold whitespace-nowrap cursor-pointer transition-colors"
                        >
                          {isSendingRegOtp ? 'Sending...' : regVerificationSent ? 'Resend Code' : 'Send Code'}
                        </button>
                      </div>
                    </div>

                    {regVerificationSent && !regEmailVerified && (
                      <div className="bg-[#E0F2FE]/60 border border-[#38D4FC]/50 rounded-xl p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-[#0F172A]">
                            Enter the 6-digit verification code sent to your email:
                          </span>
                        </div>
                        {regPreviewCode && (
                          <div className="text-[11px] font-mono bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-[#0F172A]">
                            Preview verification code: <strong className="text-[#0284C7] tracking-widest">{regPreviewCode}</strong>
                          </div>
                        )}
                        <div className="flex gap-2">
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={6}
                            value={regVerificationCode}
                            onChange={(e) => setRegVerificationCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                            placeholder="6-digit code"
                            className="flex-1 bg-white border border-slate-200 rounded-lg px-3 py-1.5 text-xs font-mono tracking-widest text-[#0F172A] focus:outline-none focus:border-[#0284C7]"
                          />
                          <button
                            type="button"
                            onClick={handleVerifyRegOtp}
                            disabled={isVerifyingRegOtp || regVerificationCode.length !== 6}
                            className="px-3 py-1.5 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] disabled:opacity-50 text-white text-xs font-bold whitespace-nowrap cursor-pointer"
                          >
                            {isVerifyingRegOtp ? 'Verifying...' : 'Verify Email'}
                          </button>
                        </div>
                      </div>
                    )}

                    <div>
                      <label className="block text-[10px] uppercase tracking-wider font-extrabold text-slate-500 mb-1">Phone Number</label>
                      <input
                        type="text"
                        value={regPhone}
                        onChange={(e) => setRegPhone(e.target.value)}
                        placeholder="09171234567"
                        className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-[#0284C7] transition-all font-medium"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10px] uppercase tracking-wider font-extrabold text-slate-500 mb-1">Home / Delivery Address</label>
                    <input
                      type="text"
                      value={regAddress}
                      onChange={(e) => setRegAddress(e.target.value)}
                      placeholder="Street, Barangay, City, Province"
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5 text-xs text-slate-900 focus:outline-none focus:border-[#0284C7] transition-all font-medium"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] uppercase tracking-wider font-extrabold text-slate-500 mb-1">Birthday (Used for Security Pin Recovery) *</label>
                    <input
                      type="date"
                      required
                      value={regBday}
                      onChange={(e) => setRegBday(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 focus:outline-none focus:border-[#0284C7] transition-all font-medium"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[10px] uppercase tracking-wider font-extrabold text-slate-500 mb-1">Password *</label>
                      <div className="relative">
                        <input
                          type={showRegPassword ? "text" : "password"}
                          required
                          value={regPassword}
                          onChange={(e) => setRegPassword(e.target.value)}
                          placeholder="••••••••"
                          className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-3 pr-10 py-2.5 text-xs text-slate-900 focus:outline-none focus:border-[#0284C7] transition-all font-medium"
                        />
                        <button
                          type="button"
                          onClick={() => setShowRegPassword(!showRegPassword)}
                          className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 cursor-pointer transition-all"
                        >
                          {showRegPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>
                    <div>
                      <label className="block text-[10px] uppercase tracking-wider font-extrabold text-slate-500 mb-1">Confirm Password *</label>
                      <div className="relative">
                        <input
                          type={showRegConfirmPassword ? "text" : "password"}
                          required
                          value={regConfirmPassword}
                          onChange={(e) => setRegConfirmPassword(e.target.value)}
                          placeholder="••••••••"
                          className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-3 pr-10 py-2.5 text-xs text-slate-900 focus:outline-none focus:border-[#0284C7] transition-all font-medium"
                        />
                        <button
                          type="button"
                          onClick={() => setShowRegConfirmPassword(!showRegConfirmPassword)}
                          className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 cursor-pointer transition-all"
                        >
                          {showRegConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>
                  </div>

                  {regPassword && regConfirmPassword && regPassword !== regConfirmPassword && (
                    <div className="text-[10px] text-rose-500 font-bold flex items-center gap-1">
                      ⚠️ Passwords do not match
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={isLoading || !regEmailVerified}
                    className="w-full bg-[#0F172A] hover:bg-[#1E293B] disabled:opacity-55 text-white font-bold py-3 rounded-xl text-xs uppercase tracking-wider transition-all shadow-sm flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Register Verified Account'}
                  </button>
                </form>
              )}
            </div>
          )}

          <div className="mt-4 text-center">
            <button
              onClick={onBackToHome}
              className="text-slate-400 hover:text-slate-600 text-xs font-semibold flex items-center gap-1.5 mx-auto"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Return to Public Homepage
            </button>
          </div>
        </div>
      ) : (
        
        // LOGGED IN DASHBOARD
        <div className="space-y-6">
          
          {/* Top Bar with Brand & Live Notification Bell */}
          <div className="bg-white border border-slate-200 rounded-3xl px-6 py-4 flex items-center justify-between shadow-xs">
            <div className="flex items-center gap-2.5">
              <div className="h-2.5 w-2.5 rounded-full bg-[#0284C7]" />
              <span className="font-sans font-black text-[#0F172A] text-sm tracking-tight uppercase">Customer Workspace</span>
            </div>
            
            {/* Live Notification Bell */}
            <div className="flex items-center gap-3">
              <div className="relative">
                <button
                  onClick={() => setIsNotifDropdownOpen(!isNotifDropdownOpen)}
                  className="relative p-2.5 text-slate-700 hover:text-[#0F172A] hover:bg-[#E0F2FE] rounded-xl transition-all cursor-pointer border border-transparent hover:border-[#38D4FC]/40 flex items-center justify-center"
                  title="Notifications Panel"
                >
                  <Bell className={`w-5 h-5 ${customerUnreadCount > 0 ? 'text-[#0F172A]' : 'text-slate-600'}`} />
                  {customerUnreadCount > 0 && (
                    <span className="absolute top-1 right-1 h-4 min-w-4 px-1 flex items-center justify-center bg-[#FCC302] text-[#0F172A] text-[9px] font-black rounded-full leading-none border-2 border-white shadow-xs">
                      {customerUnreadCount}
                    </span>
                  )}
                </button>

                <AnimatePresence>
                  {isNotifDropdownOpen && (
                    <>
                      {/* Backdrop to dismiss dropdown */}
                      <div 
                        className="fixed inset-0 z-40" 
                        onClick={() => setIsNotifDropdownOpen(false)} 
                      />
                      <motion.div
                        initial={{ opacity: 0, y: 10, scale: 0.95 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 10, scale: 0.95 }}
                        transition={{ duration: 0.15 }}
                        className="absolute right-0 mt-2 w-80 bg-white border border-slate-200 rounded-2xl shadow-xl z-50 overflow-hidden flex flex-col max-h-[450px]"
                      >
                        {/* Dropdown Header */}
                        <div className="p-4 border-b border-slate-100 bg-[#F8FAFC] flex justify-between items-center shrink-0">
                          <div className="flex items-center gap-2">
                            <span className="font-sans font-black text-slate-950 text-xs uppercase tracking-wider">My Alerts</span>
                            {customerUnreadCount > 0 && (
                              <span className="bg-[#FCC302] text-[#0F172A] text-[9px] font-black px-2 py-0.5 rounded-full">
                                {customerUnreadCount} New
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            {customerUnreadCount > 0 && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.preventDefault();
                                  handleCustomerMarkAllAsRead();
                                }}
                                className="text-[10px] text-[#0284C7] hover:text-[#0F172A] font-extrabold cursor-pointer hover:underline"
                              >
                                Mark read
                              </button>
                            )}
                            {customerNotifications.length > 0 && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.preventDefault();
                                  handleCustomerClearAll();
                                }}
                                className="text-[10px] text-rose-600 hover:text-rose-700 font-extrabold cursor-pointer hover:underline"
                              >
                                Clear all
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Dropdown List */}
                        <div className="overflow-y-auto divide-y divide-slate-100 max-h-[350px] flex-grow">
                          {customerNotifications.length === 0 ? (
                            <div className="p-8 text-center text-slate-450 space-y-2">
                              <div className="w-12 h-12 bg-slate-50 border border-slate-100 rounded-full flex items-center justify-center mx-auto">
                                <Bell className="w-5 h-5 text-slate-400" />
                              </div>
                              <div className="space-y-0.5">
                                <p className="text-xs font-bold text-slate-800">No new alerts</p>
                                <p className="text-[10px] leading-relaxed text-slate-400">
                                  You'll see progress alerts here when our staff update your order status, confirm payments, or reply to chats.
                                </p>
                              </div>
                            </div>
                          ) : (
                            customerNotifications.map((notif) => {
                              const isRead = notif.isRead;
                              let IconComponent = Bell;
                              let iconColor = 'text-slate-500 bg-slate-50';
                              if (notif.type === 'order') {
                                IconComponent = Bell;
                                iconColor = 'text-[#0284C7] bg-[#E0F2FE]';
                              } else if (notif.type === 'file') {
                                IconComponent = FileUp;
                                iconColor = 'text-amber-700 bg-amber-50';
                              } else if (notif.type === 'chat') {
                                IconComponent = MessageSquare;
                                iconColor = 'text-emerald-600 bg-emerald-50';
                              } else if (notif.type === 'system') {
                                IconComponent = Info;
                                iconColor = 'text-sky-700 bg-sky-50';
                              }

                              return (
                                <div 
                                  key={notif.id} 
                                  className={`p-3.5 flex gap-3 transition-colors hover:bg-[#F8FAFC] relative group ${
                                    !isRead ? 'bg-[#E0F2FE]/45' : ''
                                  }`}
                                >
                                  <div 
                                    className="flex-grow flex gap-3 cursor-pointer min-w-0"
                                    onClick={() => handleCustomerNotifClick(notif)}
                                  >
                                    <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${iconColor}`}>
                                      <IconComponent className="w-4.5 h-4.5" />
                                    </div>
                                    <div className="min-w-0 flex-grow space-y-0.5 text-left">
                                      <div className="flex justify-between items-start gap-1">
                                        <span className={`text-xs block truncate ${!isRead ? 'font-black text-[#0F172A]' : 'font-bold text-slate-700'}`}>
                                          {notif.title}
                                        </span>
                                        {!isRead && (
                                          <span className="w-2 h-2 rounded-full bg-[#0284C7] shrink-0 mt-1.5" />
                                        )}
                                      </div>
                                      <p className="text-[11px] text-slate-500 leading-normal line-clamp-2">
                                        {notif.message}
                                      </p>
                                      <span className="text-[9px] font-mono font-bold text-slate-400 block pt-0.5">
                                        {new Date(notif.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                      </span>
                                    </div>
                                  </div>
                                  
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleCustomerDismiss(notif.id);
                                    }}
                                    className="opacity-0 group-hover:opacity-100 p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 transition-all self-center shrink-0 cursor-pointer"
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

              {/* Logout Button in top bar */}
              <button
                onClick={handleLogout}
                className="text-xs bg-slate-50 hover:bg-rose-50 hover:text-rose-600 text-slate-600 font-bold px-3 py-2 rounded-xl transition-all cursor-pointer border border-slate-200 hover:border-rose-100 font-sans"
              >
                Log Out
              </button>
            </div>
          </div>
          
          {/* PROFILE WELCOME CARD */}
          <div className="bg-[#0F172A] text-white rounded-3xl p-6 relative overflow-hidden shadow-xl border border-slate-800">
            <div className="absolute top-0 inset-x-0 h-1 jkm-spectrum-bar" />
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 relative z-10">
              <div className="flex items-center gap-3.5">
                <div className="bg-[#FCC302] p-3 rounded-2xl shadow-md text-[#0F172A]">
                  <User className="w-7 h-7" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-xl font-black tracking-tight">{currentCustomer?.name}</h2>
                    {currentCustomer?.isVIP && (
                      <span className="bg-[#FCC302]/20 text-[#FCC302] text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full border border-[#FCC302]/45 flex items-center gap-1">
                        <Award className="w-3 h-3" />
                        Rewards Member
                      </span>
                    )}
                  </div>
                  <p className="text-slate-300 text-xs mt-0.5 flex items-center gap-1">
                    <Mail className="w-3 h-3 text-[#38D4FC]" /> {currentCustomer?.email}
                  </p>
                </div>
              </div>

              {/* LOYALTY POINTS & ACTIONS */}
              <div className="flex items-center gap-4 self-stretch sm:self-auto border-t border-white/15 pt-4 sm:pt-0 sm:border-none">
                <div className="bg-[#1E293B] px-4 py-2.5 rounded-2xl border border-slate-700 text-center flex-1 sm:flex-initial">
                  <span className="text-[9px] font-mono tracking-widest text-[#38D4FC] uppercase font-black block">Loyalty Points</span>
                  <div className="flex items-center justify-center gap-1.5 mt-0.5">
                    <Star className="w-4 h-4 text-[#FCC302] fill-[#FCC302]" />
                    <span className="font-extrabold font-mono text-base text-[#FCC302] tabular-nums">{currentCustomer?.points} PTS</span>
                  </div>
                </div>

                <button
                  onClick={handleLogout}
                  className="bg-[#1E293B] hover:bg-slate-700 text-white px-4 py-3 rounded-2xl text-xs font-bold transition-all border border-slate-700 cursor-pointer"
                >
                  Sign Out
                </button>
              </div>
            </div>
          </div>

          {/* DASHBOARD SUMMARY METRICS */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {/* CARD 1: TOTAL ORDERS */}
            <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-xs flex items-center gap-4 relative overflow-hidden group hover:shadow-md transition-all">
              <div className="bg-[#E0F2FE] text-[#0284C7] p-3 rounded-2xl shrink-0">
                <ShoppingBag className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <span className="text-slate-500 text-[10px] font-mono uppercase font-black tracking-wider block">Total Orders</span>
                <span className="font-mono font-black text-2xl text-[#0F172A] mt-0.5 block tabular-nums">{customerOrders.length}</span>
              </div>
            </div>

            {/* CARD 2: PENDING ORDERS */}
            <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-xs flex items-center gap-4 relative overflow-hidden group hover:shadow-md transition-all">
              <div className="bg-[#FEF9C3] text-[#0F172A] p-3 rounded-2xl shrink-0">
                <Clock className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <span className="text-slate-500 text-[10px] font-mono uppercase font-black tracking-wider block">Pending Orders</span>
                <span className="font-mono font-black text-2xl text-[#0F172A] mt-0.5 block tabular-nums">
                  {customerOrders.filter(o => ['Waiting for Payment', 'Pending', 'Order Received', 'Waiting for Approval'].includes(o.status)).length}
                </span>
              </div>
            </div>

            {/* CARD 3: ACTIVE ORDERS */}
            <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-xs flex items-center gap-4 relative overflow-hidden group hover:shadow-md transition-all">
              <div className="bg-[#E0F2FE] text-[#0284C7] p-3 rounded-2xl shrink-0">
                <RefreshCcw className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <span className="text-slate-500 text-[10px] font-mono uppercase font-black tracking-wider block">Active Orders</span>
                <span className="font-mono font-black text-2xl text-[#0F172A] mt-0.5 block tabular-nums">
                  {customerOrders.filter(o => !['Completed', 'Delivered', 'Cancelled', 'Waiting for Payment'].includes(o.status)).length}
                </span>
              </div>
            </div>

            {/* CARD 4: COMPLETED ORDERS */}
            <div className="bg-white border border-slate-200 rounded-3xl p-5 shadow-xs flex items-center gap-4 relative overflow-hidden group hover:shadow-md transition-all">
              <div className="bg-emerald-50 text-emerald-700 p-3 rounded-2xl shrink-0">
                <CheckCircle className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <span className="text-slate-500 text-[10px] font-mono uppercase font-black tracking-wider block">Completed Orders</span>
                <span className="font-mono font-black text-2xl text-emerald-700 mt-0.5 block tabular-nums">
                  {customerOrders.filter(o => ['Completed', 'Delivered'].includes(o.status)).length}
                </span>
              </div>
            </div>
          </div>

          {/* INNER TABS BAR */}
          <div className="flex justify-between items-center border-b border-slate-200 pb-1 overflow-x-auto bg-white px-4 pt-3 rounded-2xl">
            <div className="flex gap-4 shrink-0">
              <button
                onClick={() => { setActiveTab('overview'); setSelectedOrder(null); }}
                className={`pb-3 text-xs font-bold uppercase tracking-wider transition-all border-b-2 px-1 cursor-pointer ${
                  activeTab === 'overview' ? 'border-[#0284C7] text-[#0F172A]' : 'border-transparent text-slate-500 hover:text-[#0F172A]'
                }`}
              >
                Overview
              </button>
              <button
                onClick={() => { setActiveTab('orders'); setSelectedOrder(null); }}
                className={`pb-3 text-xs font-bold uppercase tracking-wider transition-all border-b-2 px-1 cursor-pointer ${
                  activeTab === 'orders' ? 'border-[#0284C7] text-[#0F172A]' : 'border-transparent text-slate-500 hover:text-[#0F172A]'
                }`}
              >
                My Orders History ({customerOrders.length})
              </button>
              <button
                onClick={() => { setActiveTab('profile'); setSelectedOrder(null); }}
                className={`pb-3 text-xs font-bold uppercase tracking-wider transition-all border-b-2 px-1 cursor-pointer ${
                  activeTab === 'profile' ? 'border-[#0284C7] text-[#0F172A]' : 'border-transparent text-slate-500 hover:text-[#0F172A]'
                }`}
              >
                Saved Profile & Address
              </button>
              <button
                onClick={() => { setActiveTab('uploads'); setSelectedOrder(null); }}
                className={`pb-3 text-xs font-bold uppercase tracking-wider transition-all border-b-2 px-1 cursor-pointer ${
                  activeTab === 'uploads' ? 'border-[#0284C7] text-[#0F172A]' : 'border-transparent text-slate-500 hover:text-[#0F172A]'
                }`}
              >
                Upload Files & Artwork
              </button>
              <button
                onClick={() => { setActiveTab('chat'); setSelectedOrder(null); }}
                className={`pb-3 text-xs font-bold uppercase tracking-wider transition-all border-b-2 px-1 cursor-pointer ${
                  activeTab === 'chat' ? 'border-[#0284C7] text-[#0F172A]' : 'border-transparent text-slate-500 hover:text-[#0F172A]'
                }`}
              >
                Live Support Chat
              </button>
            </div>
            
            <div className="flex items-center gap-4 pb-2">
              {onOpenOrderForm && (
                <button
                  onClick={onOpenOrderForm}
                  className="bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs font-black uppercase tracking-wider px-4 py-2 rounded-xl transition-all cursor-pointer shadow-xs flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Place New Order
                </button>
              )}
              <button
                onClick={onBackToHome}
                className="text-slate-600 hover:text-[#0F172A] text-xs font-bold flex items-center gap-1 transition-all cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Return to Store
              </button>
            </div>
          </div>

          {/* TAB CONTENTS CONTAINER */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            
            {/* MAIN COMPONENT RENDERER */}
            <div className={`${
              ['profile', 'chat', 'uploads'].includes(activeTab) ? 'lg:col-span-12' : 'lg:col-span-8'
            } space-y-4`}>
              
              {activeTab === 'overview' && (
                <div className="space-y-6">
                  {/* Recent Orders Section */}
                  <div className="bg-white border border-slate-100 rounded-3xl p-6 shadow-xs space-y-4">
                    <div className="flex justify-between items-center pb-3 border-b border-slate-100">
                      <div>
                        <h4 className="font-sans font-black text-sm text-[#0F172A] uppercase tracking-tight flex items-center gap-2">
                          <ShoppingBag className="w-4.5 h-4.5 text-[#0284C7]" />
                          Recent Orders
                        </h4>
                        <p className="text-slate-400 text-[10px] mt-0.5">Quickly track and view details of your recent prints.</p>
                      </div>
                      <button
                        onClick={() => setActiveTab('orders')}
                        className="text-xs font-bold text-[#0284C7] hover:text-[#0F172A] transition-colors flex items-center gap-1 cursor-pointer"
                      >
                        View All
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>

                    {customerOrders.length === 0 ? (
                      <div className="p-8 text-center space-y-3">
                        <ShoppingBag className="w-10 h-10 text-slate-350 mx-auto" />
                        <h4 className="font-bold text-slate-800">No Orders Placed Yet</h4>
                        <p className="text-slate-500 text-xs max-w-xs mx-auto">
                          Ready to bring your designs to life? Click the button above to place your first order!
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-4">
                        {customerOrders.slice(0, 3).map(o => {
                          const stageIdx = getStageIndex(o.status);
                          return (
                            <div
                              key={o.id}
                              onClick={() => { setSelectedOrder(o); setActiveTab('orders'); }}
                              className="group bg-[#F8FAFC] hover:bg-white border border-slate-200 hover:border-[#0284C7]/50 rounded-2xl p-4.5 transition-all cursor-pointer flex flex-col md:flex-row justify-between items-start md:items-center gap-4 hover:shadow-xs"
                            >
                              <div className="space-y-1">
                                <div className="flex items-center gap-2">
                                  <span className="font-mono font-extrabold text-xs text-slate-900">{o.id}</span>
                                  <span className="text-[10px] text-slate-400 font-medium">| {o.date}</span>
                                </div>
                                <div className="text-xs font-semibold text-slate-700">
                                  {o.items.length} {o.items.length === 1 ? 'item' : 'items'} • <span className="font-bold text-slate-900">₱{o.grandTotal.toLocaleString()}</span>
                                </div>
                                <div className="flex flex-wrap gap-1.5 pt-1.5">
                                  {o.items.slice(0, 2).map((item, i) => (
                                    <span key={i} className="bg-white text-slate-600 text-[10px] px-2 py-0.5 rounded-lg border border-slate-200">
                                      {item.product?.name || item.productName} ({item.quantity}x)
                                    </span>
                                  ))}
                                  {o.items.length > 2 && (
                                    <span className="bg-slate-100 text-slate-500 text-[10px] px-2 py-0.5 rounded-lg">
                                      +{o.items.length - 2} more
                                    </span>
                                  )}
                                </div>
                              </div>

                              <div className="flex flex-col items-end gap-2 self-stretch md:self-auto">
                                <span className={`text-[10px] uppercase font-black tracking-wider px-2.5 py-1 rounded-full border ${
                                  o.status === 'Completed' || o.status === 'Delivered'
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : o.status === 'Cancelled'
                                      ? 'bg-rose-50 text-rose-700 border-rose-200'
                                      : 'bg-[#FEF9C3] text-[#0F172A] border-[#FCC302]'
                                }`}>
                                  {o.status}
                                </span>
                                <div className="w-32 bg-slate-100 rounded-full h-1.5 overflow-hidden">
                                  <div 
                                    className={`h-full rounded-full ${
                                      o.status === 'Completed' || o.status === 'Delivered'
                                        ? 'bg-emerald-500'
                                        : o.status === 'Cancelled'
                                          ? 'bg-rose-400'
                                          : 'bg-[#0284C7]'
                                    }`}
                                    style={{ width: `${Math.max(10, (stageIdx + 1) * 20)}%` }}
                                  />
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {activeTab === 'orders' && (
                <>
                  {!selectedOrder ? (
                    <div className="space-y-4">
                      {/* Sub filters */}
                      <div className="flex gap-2">
                        {(['all', 'active', 'completed', 'cancelled'] as const).map(f => (
                          <button
                            key={f}
                            onClick={() => setOrderFilter(f)}
                            className={`px-3 py-1.5 rounded-xl text-xs font-bold uppercase tracking-wider transition-all cursor-pointer ${
                              orderFilter === f 
                                ? 'bg-slate-900 text-white' 
                                : 'bg-slate-100 hover:bg-slate-200 text-slate-600'
                            }`}
                          >
                            {f}
                          </button>
                        ))}
                      </div>

                      {filteredOrders.length === 0 ? (
                        <div className="bg-white border border-slate-100 rounded-3xl p-10 text-center space-y-3">
                          <ShoppingBag className="w-10 h-10 text-slate-350 mx-auto" />
                          <h4 className="font-bold text-slate-800">No Orders Registered</h4>
                          <p className="text-slate-500 text-xs max-w-xs mx-auto">
                            We couldn't find any order transactions matching your profile name or mobile number in our databases.
                          </p>
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 gap-3.5">
                          {filteredOrders.map(o => {
                            const stageIdx = getStageIndex(o.status);
                            return (
                              <div
                                key={o.id}
                                onClick={() => setSelectedOrder(o)}
                                className="bg-white border border-slate-200 rounded-2xl p-4.5 hover:border-[#0284C7]/50 shadow-xs cursor-pointer transition-all flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4"
                              >
                                <div className="space-y-1">
                                  <div className="flex items-center gap-2">
                                    <span className="font-mono font-extrabold text-sm text-[#0F172A]">{o.id}</span>
                                    {o.paymentType === 'Down Payment' && (
                                      <span className="bg-amber-50 text-amber-700 text-[9px] px-2 py-0.5 rounded font-black uppercase">Partially Paid</span>
                                    )}
                                    {o.paymentType === 'Full Payment' && (
                                      <span className="bg-emerald-50 text-emerald-700 text-[9px] px-2 py-0.5 rounded font-black uppercase">Fully Paid</span>
                                    )}
                                  </div>
                                  <p className="text-xs text-slate-500">
                                    Placed on {o.date} at {o.time} • {o.items.length} items
                                  </p>
                                  <p className="text-xs text-[#0F172A] font-bold tabular-nums">
                                    Total Amount: ₱{o.grandTotal.toLocaleString()}
                                  </p>
                                </div>

                                <div className="flex items-center gap-3 w-full sm:w-auto justify-between sm:justify-end border-t sm:border-none border-slate-50 pt-3 sm:pt-0">
                                  {o.status !== 'Cancelled' && (
                                    <button
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setViewingReceiptOrder(o);
                                      }}
                                      className="bg-[#E0F2FE] hover:bg-[#38D4FC]/30 text-[#0F172A] p-2 rounded-xl border border-[#38D4FC]/50 transition-all cursor-pointer flex items-center gap-1 text-[10px] font-black uppercase tracking-wider shrink-0"
                                      title="View Receipt"
                                    >
                                      <Receipt className="w-3.5 h-3.5 text-[#0284C7]" />
                                      <span>Receipt</span>
                                    </button>
                                  )}
                                  <div className="text-right">
                                    <span className={`px-3 py-1 rounded-full text-xs font-black uppercase block ${
                                      o.status === 'Completed' || o.status === 'Delivered'
                                        ? 'bg-emerald-50 text-emerald-600'
                                        : o.status === 'Cancelled'
                                        ? 'bg-rose-50 text-rose-600'
                                        : 'bg-[#FEF9C3] text-[#0F172A]'
                                    }`}>
                                      {o.status}
                                    </span>
                                    <span className="text-[10px] text-slate-400 block mt-0.5">
                                      Stage: {stageIdx + 1} of 10 ({stagesList[stageIdx]})
                                    </span>
                                  </div>
                                  <ChevronRight className="w-5 h-5 text-slate-300 hidden sm:block" />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ) : (
                    
                    // SELECTED ORDER DETAILS VIEW (WITH STAGES AND DESIGN APPROVAL)
                    <div className="bg-white border border-slate-100 rounded-3xl p-5 sm:p-6 shadow-sm space-y-6">
                      <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                        <button
                          onClick={() => setSelectedOrder(null)}
                          className="text-slate-500 hover:text-slate-800 text-xs font-bold flex items-center gap-1"
                        >
                          <ArrowLeft className="w-4 h-4" />
                          Back to List
                        </button>
                        <div className="flex items-center gap-2.5">
                          <button
                            onClick={() => setViewingReceiptOrder(selectedOrder)}
                            className="bg-[#0F172A] hover:bg-[#1E293B] text-white font-bold px-3 py-1.5 rounded-xl text-xs flex items-center gap-1.5 transition-all cursor-pointer shadow-xs active:scale-95"
                          >
                            <Receipt className="w-3.5 h-3.5 text-[#38D4FC]" />
                            <span>View Receipt</span>
                          </button>
                          <span className="font-mono font-black text-sm text-[#0F172A]">{selectedOrder.id}</span>
                        </div>
                      </div>

                      {/* 10-STAGES TIMELINE STEPPER PROGRESS BAR */}
                      <div className="space-y-3.5">
                        <div className="flex items-center justify-between">
                          <h4 className="font-sans font-black text-xs text-[#0F172A] uppercase tracking-wider flex items-center gap-1.5">
                            <Clock className="w-4 h-4 text-[#0284C7]" />
                            Production Timeline Tracker
                          </h4>
                          <span className="bg-[#FEF9C3] text-[#0F172A] border border-[#FCC302]/60 text-[10px] font-black px-2.5 py-0.5 rounded uppercase">
                            {selectedOrder.status}
                          </span>
                        </div>

                        {/* Responsive timeline grid */}
                        <div className="grid grid-cols-2 sm:grid-cols-5 md:grid-cols-10 gap-2">
                          {stagesList.map((st, i) => {
                            const currentIdx = getStageIndex(selectedOrder.status);
                            const isCompleted = i < currentIdx;
                            const isActive = i === currentIdx;
                            
                            return (
                              <div 
                                key={st} 
                                className={`p-2 rounded-xl text-center border transition-all ${
                                  isActive 
                                    ? 'bg-[#0F172A] border-[#0F172A] text-white shadow-sm scale-102' 
                                    : isCompleted
                                    ? 'bg-emerald-50 border-emerald-100 text-emerald-700'
                                    : 'bg-slate-50 border-slate-100 text-slate-400'
                                }`}
                              >
                                <span className="font-mono text-[9px] block font-extrabold opacity-80">ST-{i+1}</span>
                                <span className="text-[8px] font-bold block truncate mt-0.5">{st}</span>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      {/* STEP-BY-STEP MILESTONE TIMELINE LOGS */}
                      {selectedOrder.trackingUpdates && selectedOrder.trackingUpdates.length > 0 && (
                        <div className="bg-[#F8FAFC] border border-slate-200 rounded-2xl p-5 space-y-3 animate-fadeIn">
                          <h5 className="font-sans font-black text-xs text-[#0F172A] uppercase tracking-wider flex items-center gap-1.5 border-b border-slate-200 pb-2">
                            <Clock className="w-4 h-4 text-[#0284C7]" />
                            Activity Log & Milestone History
                          </h5>
                          <div className="space-y-4 max-h-[220px] overflow-y-auto pr-1">
                            {selectedOrder.trackingUpdates.map((m, idx) => (
                              <div key={idx} className="relative pl-5 border-l-2 border-[#38D4FC]/60 last:border-l-0 pb-1.5 space-y-1">
                                <span className="absolute -left-[6px] top-1.5 h-2.5 w-2.5 rounded-full bg-[#0284C7] border-2 border-white" />
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-bold text-[10px] text-[#0284C7] bg-[#E0F2FE] px-1.5 py-0.5 rounded border border-[#38D4FC]/40 uppercase">{m.status}</span>
                                  <span className="text-[9px] text-slate-400 font-mono font-bold">{m.timestamp}</span>
                                </div>
                                {m.note && (
                                  <p className="text-[11px] text-slate-600 font-semibold leading-relaxed">{m.note}</p>
                                )}
                                {m.images && m.images.length > 0 && (
                                  <div className="flex flex-wrap gap-2 pt-1.5">
                                    {m.images.map((img, iIdx) => (
                                      <div key={iIdx} className="relative group aspect-[16/9] w-28 rounded-lg overflow-hidden border border-slate-200 bg-slate-100">
                                        <button
                                          type="button"
                                          onClick={() => setLightboxState({
                                            items: (m.images || []).map((u, idx2) => ({
                                              url: u,
                                              title: `${selectedOrder.id} · ${m.status} Photo ${idx2 + 1}`,
                                              category: 'Production Proof',
                                              downloadFilename: `${selectedOrder.id}-proof-${idx2 + 1}`
                                            })),
                                            index: iIdx
                                          })}
                                          className="w-full h-full block cursor-pointer"
                                          aria-label="Preview milestone photo"
                                        >
                                          <img src={img} alt="Milestone attachment" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                                          <div className="absolute inset-0 bg-slate-950/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                                            <Eye className="w-4 h-4 text-white" />
                                          </div>
                                        </button>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* DESIGN APPROVAL CONTROL WORKSPACE */}
                      {selectedOrder.status === 'Waiting for Approval' && (
                        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-5 space-y-4">
                          <div className="flex items-start gap-3">
                            <AlertCircle className="w-5 h-5 text-amber-600 mt-0.5 shrink-0" />
                            <div className="space-y-1">
                              <h5 className="font-bold text-xs text-amber-900 uppercase tracking-wider">Design Verification & Approval Needed</h5>
                              <p className="text-amber-700 text-xs leading-normal">
                                Our creative artists have uploaded an artwork design proof for your printing job. Please review it below. You can approve to proceed to immediate print, or request adjustments.
                              </p>
                            </div>
                          </div>

                          {/* Design Preview Mock */}
                          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col items-center">
                            <span className="text-[9px] uppercase tracking-wider text-slate-400 font-mono font-bold mb-2">Design Proof Attachment Preview</span>
                            <div className="w-full max-w-sm aspect-[4/3] bg-slate-100 rounded-lg flex items-center justify-center overflow-hidden border border-slate-200 relative">
                              <img 
                                src={selectedOrder.designLink || '/colored.jpg'} 
                                alt="Design Proof Mock" 
                                className="w-full h-full object-cover"
                                referrerPolicy="no-referrer"
                              />
                              <div className="absolute inset-0 bg-slate-950/10 backdrop-blur-[1px] flex items-end p-3">
                                <span className="bg-slate-900/80 text-white text-[9px] font-mono font-bold px-2 py-0.5 rounded">
                                  PROOF_SPEC_RGB_HIGH_RES.PNG
                                </span>
                              </div>
                            </div>
                          </div>

                          {/* Approval inputs */}
                          <div className="space-y-3.5">
                            <div>
                              <label className="block text-[10px] uppercase font-mono tracking-wider font-bold text-slate-600 mb-1">
                                Revision Requests / Notes (Only if requesting changes)
                              </label>
                              <textarea
                                rows={2.5}
                                value={revisionNotes}
                                onChange={(e) => setRevisionNotes(e.target.value)}
                                placeholder="Specify text modifications, font/color tweaks, or layout changes..."
                                className="w-full bg-white border border-slate-200 p-3 rounded-xl text-xs focus:outline-none focus:border-amber-500 transition-all text-slate-800"
                              />
                            </div>

                            <div className="grid grid-cols-2 gap-3">
                              <button
                                type="button"
                                disabled={submittingApproval}
                                onClick={() => handleDesignApproval(selectedOrder.id, false)}
                                className="bg-slate-100 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 border border-slate-200 text-slate-600 text-xs py-3 rounded-xl font-bold transition-all cursor-pointer disabled:opacity-50"
                              >
                                Request Adjustment
                              </button>
                              <button
                                type="button"
                                disabled={submittingApproval}
                                onClick={() => handleDesignApproval(selectedOrder.id, true)}
                                className="bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs py-3 rounded-xl font-black uppercase tracking-wider transition-all cursor-pointer shadow-md disabled:opacity-50 flex items-center justify-center gap-1.5"
                              >
                                <ThumbsUp className="w-4 h-4" />
                                Approve Design Proof
                              </button>
                            </div>
                          </div>
                        </div>
                      )}

                      {/* ORDER DETAILS & SUMMARY CARDS */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div className="space-y-3">
                          <h5 className="font-bold text-slate-900 text-xs uppercase tracking-wider border-b border-slate-100 pb-2">Fulfillment Details</h5>
                          <div className="space-y-2 text-xs">
                            <div className="flex justify-between">
                              <span className="text-slate-450">Delivery Method:</span>
                              <span className="font-bold text-slate-800 uppercase">
                                {selectedOrder.deliveryMethod === 'pickup' ? 'Store Pickup' : 
                                 selectedOrder.deliveryMethod === 'delivery' ? 'Customer Books Courier' : 
                                 selectedOrder.deliveryMethod || 'Store Pickup'}
                              </span>
                            </div>
                            {(selectedOrder.deliveryMethod === 'delivery' || selectedOrder.deliveryMethod === 'Customer Books Courier') && (
                              <div className="space-y-1 text-right">
                                <span className="text-slate-450 block">Courier & Address:</span>
                                <span className="font-bold text-slate-800 block text-[11px]">{selectedOrder.selectedCourier || 'Lalamove'}</span>
                                <span className="text-slate-500 block text-[10px]">{selectedOrder.deliveryAddress || 'No address specified'}</span>
                              </div>
                            )}
                            {selectedOrder.deliveryMethod === 'Meet Up' && (
                              <div className="space-y-1 text-right">
                                <span className="text-slate-450 block">Meet-Up Location:</span>
                                <span className="text-slate-500 block text-[10px]">{selectedOrder.deliveryAddress || 'No location specified'}</span>
                              </div>
                            )}
                            <div className="flex justify-between">
                              <span className="text-slate-450">Notes & Instructions:</span>
                              <span className="text-slate-700 italic">{selectedOrder.notes || 'None'}</span>
                            </div>
                          </div>
                        </div>

                        <div className="space-y-3">
                          <h5 className="font-bold text-slate-900 text-xs uppercase tracking-wider border-b border-slate-100 pb-2">Receipt Ledger</h5>
                          <div className="space-y-2 text-xs">
                            <div className="flex justify-between">
                              <span className="text-slate-450">Discount Applied:</span>
                              <span className="font-mono text-slate-800 tabular-nums">₱{selectedOrder.discount.toLocaleString()}</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-slate-450">Downpayment Made:</span>
                              <span className="font-mono text-emerald-600 font-bold tabular-nums">₱{selectedOrder.downPaymentAmount.toLocaleString()}</span>
                            </div>
                            <div className="flex justify-between border-t border-slate-50 pt-2 font-bold text-slate-900">
                              <span>Grand Total Amount:</span>
                              <span className="font-mono text-[#0F172A] tabular-nums">₱{selectedOrder.grandTotal.toLocaleString()}</span>
                            </div>
                            <div className="flex justify-between text-slate-500">
                              <span>Remaining Balance:</span>
                              <span className="font-mono font-bold text-slate-700 tabular-nums">₱{selectedOrder.remainingBalance.toLocaleString()}</span>
                            </div>
                          </div>
                          
                          <button
                            onClick={() => setViewingReceiptOrder(selectedOrder)}
                            className="w-full mt-3 bg-[#E0F2FE] hover:bg-[#38D4FC]/25 text-[#0F172A] font-bold py-2 rounded-xl text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer border border-[#38D4FC]/50 active:scale-95"
                          >
                            <Receipt className="w-4 h-4 text-[#0284C7]" />
                            <span>View Formal Receipt</span>
                          </button>
                        </div>
                      </div>

                      {/* NEW SECTION: CUSTOMER FILE TRANSFER SYSTEM & ARTWORK SUBMISSIONS */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
                        {/* 1. FILE UPLOAD BOX */}
                        <div className="bg-slate-50 rounded-2xl p-5 border border-slate-100 space-y-3">
                          <h5 className="font-bold text-[#0F172A] text-xs uppercase tracking-wider flex items-center gap-1.5 border-b border-slate-200 pb-2">
                            <Download className="w-4 h-4 text-[#0284C7] rotate-180" />
                            File Transfer: Upload Artwork
                          </h5>
                          
                          <p className="text-[11px] text-slate-500 leading-normal">
                            Need custom layouts printed? Select a category and enter file details to link high-resolution PDF or design vector sheets directly to this order.
                          </p>

                          <div className="space-y-2.5 pt-1 text-xs">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              <div>
                                <label className="block text-[9px] uppercase tracking-wider font-extrabold text-slate-400 mb-1">Asset Category</label>
                                <select 
                                  value={uploadCategory}
                                  onChange={(e) => setUploadCategory(e.target.value)}
                                  className="w-full bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs text-slate-700 focus:outline-none"
                                >
                                  <option value="Logo Artwork">Logo Artwork</option>
                                  <option value="High-res PDF">High-res PDF</option>
                                  <option value="Custom Instructions">Custom Instructions</option>
                                  <option value="Sintra Reference">Sintra Reference</option>
                                </select>
                              </div>
                              <div>
                                <label className="block text-[9px] uppercase tracking-wider font-extrabold text-slate-400 mb-1">Select File (Max 650KB) *</label>
                                <input
                                  type="file"
                                  accept="image/*,.pdf"
                                  onChange={async (e) => {
                                    const file = e.target.files?.[0];
                                    if (!file) return;
                                    if (file.size > 650 * 1024) {
                                      toast.error('File exceeds 650KB limit for direct order storage.');
                                      return;
                                    }
                                    try {
                                      const dataUrl = await readFileAsDataUrl(file);
                                      setOrderFileBase64(dataUrl);
                                      setCustomFileName(file.name);
                                      setCustomFileSize(`${(file.size / 1024).toFixed(0)} KB`);
                                    } catch {
                                      toast.error('Failed to read selected file.');
                                    }
                                  }}
                                  className="w-full text-[10px] text-slate-600 file:mr-2 file:py-1.5 file:px-2.5 file:rounded-lg file:border-0 file:bg-slate-200 file:text-slate-800 file:font-bold cursor-pointer"
                                />
                              </div>
                            </div>

                            <div>
                              <label className="block text-[9px] uppercase tracking-wider font-extrabold text-slate-400 mb-1">File Name / Label *</label>
                              <input 
                                type="text" 
                                placeholder="e.g. JKM_Stickers_HighRes_Final.pdf" 
                                value={customFileName}
                                onChange={(e) => setCustomFileName(e.target.value)}
                                className="w-full bg-white border border-slate-200 rounded-xl px-3 py-1.5 text-xs text-slate-700 focus:outline-none"
                              />
                            </div>

                            <button
                              type="button"
                              disabled={isUploadingFile || !customFileName || !orderFileBase64}
                              onClick={() => handleUploadFile(selectedOrder.id, customFileName, uploadCategory, customFileSize)}
                              className="w-full bg-[#0F172A] hover:bg-[#1E293B] text-white text-[11px] py-2.5 rounded-xl font-bold transition-all flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
                            >
                              {isUploadingFile ? 'Uploading Assets...' : 'Upload & Link File'}
                            </button>
                          </div>

                          {/* Render files already uploaded to this order */}
                          {selectedOrder.uploadedFiles && selectedOrder.uploadedFiles.length > 0 && (
                            <div className="pt-2 space-y-2">
                              <span className="text-[9px] uppercase tracking-wider font-mono font-bold text-slate-400 block">Uploaded Assets ({selectedOrder.uploadedFiles.length})</span>
                              <div className="space-y-1.5 max-h-[160px] overflow-y-auto">
                                {selectedOrder.uploadedFiles.map((f, i) => {
                                  const dlKey = `order-file-${selectedOrder.id}-${i}`;
                                  const isImg = f.url.startsWith('data:image/') || /\.(png|jpe?g|webp|gif)$/i.test(f.name);
                                  return (
                                    <div key={i} className="bg-white border border-slate-200 rounded-xl p-2.5 flex justify-between items-center text-[10px] gap-2">
                                      <div className="min-w-0 flex-1">
                                        <span className="font-bold text-slate-800 truncate block">{f.name}</span>
                                        <span className="text-slate-400 block font-mono">{f.category} · {f.size || 'File'}</span>
                                      </div>
                                      <div className="flex items-center gap-1 shrink-0">
                                        {isImg && (
                                          <button
                                            type="button"
                                            onClick={() => setLightboxState({
                                              items: [{ url: f.url, title: f.name, category: f.category, downloadFilename: f.name }],
                                              index: 0
                                            })}
                                            className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                                            title="Preview image"
                                          >
                                            <Eye className="w-3.5 h-3.5" />
                                          </button>
                                        )}
                                        <button
                                          type="button"
                                          disabled={downloadingKey === dlKey}
                                          onClick={() => downloadAsset({
                                            url: f.url,
                                            filename: f.name,
                                            onStart: () => setDownloadingKey(dlKey),
                                            onSuccess: (name) => { setDownloadingKey(null); toast.success(`Downloaded ${name}`); },
                                            onError: (err) => { setDownloadingKey(null); toast.error(err); }
                                          })}
                                          className="p-1.5 rounded-lg bg-[#0F172A] hover:bg-[#1E293B] text-white cursor-pointer disabled:opacity-60"
                                          title="Download original file"
                                        >
                                          {downloadingKey === dlKey ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                                        </button>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>

                        {/* 2. SUBMIT PAYMENT BOX */}
                        <div className="bg-slate-50 rounded-2xl p-5 border border-slate-100 space-y-3">
                          <h5 className="font-bold text-slate-900 text-xs uppercase tracking-wider flex items-center gap-1.5 border-b border-slate-200 pb-2">
                            <DollarSign className="w-4 h-4 text-emerald-500" />
                            GCash & Bank Payment Submission
                          </h5>

                          <p className="text-[11px] text-slate-500 leading-normal">
                            Submit your downpayment or full payment proof receipt here. Admin will instantly verify and credit the balance in real-time.
                          </p>

                          {selectedOrder.remainingBalance <= 0 ? (
                            <div className="bg-emerald-50 border border-emerald-100 text-emerald-700 rounded-xl p-3 text-center text-xs font-bold">
                              ✓ Order is fully paid! No balance remaining.
                            </div>
                          ) : (
                            <div className="space-y-2.5 pt-1 text-xs">
                              <div className="grid grid-cols-2 gap-2">
                                <div>
                                  <label className="block text-[9px] uppercase tracking-wider font-extrabold text-slate-400 mb-1">Method</label>
                                  <select 
                                    value={payMethod}
                                    onChange={(e) => setPayMethod(e.target.value)}
                                    className="w-full bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs text-slate-700 focus:outline-none"
                                  >
                                    <option value="GCash">GCash</option>
                                    <option value="Bank Transfer">Bank Transfer</option>
                                    <option value="BDO Transfer">BDO Transfer</option>
                                    <option value="BPI Transfer">BPI Transfer</option>
                                  </select>
                                </div>
                                <div>
                                  <label className="block text-[9px] uppercase tracking-wider font-extrabold text-slate-400 mb-1">Amount to Submit (₱)</label>
                                  <input 
                                    type="number" 
                                    placeholder={selectedOrder.remainingBalance.toString()}
                                    value={payAmount}
                                    onChange={(e) => setPayAmount(e.target.value)}
                                    className="w-full bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-xs text-slate-700 focus:outline-none font-mono"
                                  />
                                </div>
                              </div>

                              <div>
                                <label className="block text-[9px] uppercase tracking-wider font-extrabold text-slate-400 mb-1">GCash / Bank Reference Number *</label>
                                <input 
                                  type="text" 
                                  placeholder="e.g. 5013 4182 1930 14" 
                                  value={payRef}
                                  onChange={(e) => setPayRef(e.target.value)}
                                  className="w-full bg-white border border-slate-200 rounded-xl px-3 py-1.5 text-xs text-slate-700 focus:outline-none font-mono"
                                />
                              </div>

                              <button
                                type="button"
                                disabled={isUploadingPayment || !payRef}
                                onClick={() => handleSubmitPayment(selectedOrder.id, payAmount ? Number(payAmount) : selectedOrder.remainingBalance, payRef, payMethod)}
                                className="w-full bg-[#0F172A] hover:bg-[#1E293B] text-white text-[11px] py-2.5 rounded-xl font-bold transition-all flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer shadow-xs uppercase tracking-wider"
                              >
                                {isUploadingPayment ? 'Submitting Receipt...' : 'Submit Payment Proof'}
                              </button>
                            </div>
                          )}

                          {/* Render payments already submitted to this order */}
                          {selectedOrder.paymentSubmissions && selectedOrder.paymentSubmissions.length > 0 && (
                            <div className="pt-2 space-y-2">
                              <span className="text-[9px] uppercase tracking-wider font-mono font-bold text-slate-400 block">Submission History ({selectedOrder.paymentSubmissions.length})</span>
                              <div className="space-y-1.5 max-h-[120px] overflow-y-auto">
                                {selectedOrder.paymentSubmissions.map((s, i) => (
                                  <div key={i} className="bg-white border border-slate-100 rounded-xl p-2.5 flex justify-between items-center text-[10px]">
                                    <div className="min-w-0 pr-2">
                                      <span className="font-bold text-slate-800 block">₱{s.amount.toLocaleString()} via {s.method}</span>
                                      <span className="text-slate-400 block font-mono font-semibold">Ref: {s.referenceNumber}</span>
                                    </div>
                                    <span className={`text-[8px] px-1.5 py-0.5 rounded font-black uppercase font-mono ${
                                      s.status === 'Approved'
                                        ? 'bg-emerald-50 text-emerald-700'
                                        : s.status === 'Rejected'
                                        ? 'bg-rose-50 text-rose-700'
                                        : 'bg-amber-50 text-amber-700'
                                    }`}>
                                      {s.status}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* CART ITEMS CONTAINER */}
                      <div className="space-y-3">
                        <h5 className="font-bold text-slate-900 text-xs uppercase tracking-wider border-b border-slate-100 pb-2">Items Ordered</h5>
                        <div className="border border-slate-100 rounded-2xl divide-y divide-slate-100 overflow-hidden">
                          {selectedOrder.items.map(item => (
                            <div key={item.id} className="p-3.5 flex justify-between items-center bg-slate-50/50">
                              <div className="space-y-0.5">
                                <span className="font-bold text-xs text-slate-900">{item.product.name}</span>
                                <span className="text-[10px] text-slate-400 block">
                                  Quantity: {item.quantity} {item.product.unit || 'Piece'} • Price: ₱{item.product.basePrice}
                                </span>
                                {item.notes && <span className="text-[9px] text-slate-500 italic block">Spec: {item.notes}</span>}
                              </div>
                              <span className="font-mono font-bold text-xs text-slate-800">₱{item.subtotal.toLocaleString()}</span>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* FOOTER ACTIONS */}
                      <div className="flex flex-col sm:flex-row gap-2 pt-2">
                        <button
                          onClick={() => handleReorderClick(selectedOrder.items)}
                          className="flex-1 bg-slate-900 hover:bg-slate-800 text-white py-3 rounded-xl text-xs font-black uppercase tracking-widest flex items-center justify-center gap-1.5 cursor-pointer shadow-sm"
                        >
                          <RefreshCcw className="w-4 h-4" />
                          Easy Reorder Items
                        </button>
                        
                        <a
                          href="https://m.me/Jkmprimedigitalprints"
                          target="_blank"
                          rel="noreferrer"
                          className="flex-1 bg-[#0284C7] hover:bg-[#0369A1] text-white py-3 rounded-xl text-xs font-black uppercase tracking-widest flex items-center justify-center gap-1.5 cursor-pointer shadow-sm text-center"
                        >
                          <MessageSquare className="w-4 h-4" />
                          Chat support
                        </a>
                      </div>
                    </div>
                  )}
                </>
              )}

              {activeTab === 'profile' && (
                <div className="space-y-6">
                  <div className="bg-white border border-slate-100 rounded-3xl p-5 sm:p-6 shadow-sm">
                    <h4 className="font-sans font-black text-sm text-[#0F172A] uppercase tracking-wider mb-4">Edit Profile Settings</h4>
                    <form onSubmit={handleSaveProfile} className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-[10px] uppercase font-mono tracking-wider font-extrabold text-slate-500 mb-1">Full Name</label>
                          <input
                            type="text"
                            required
                            value={currentCustomer?.name || ''}
                            onChange={(e) => setCurrentCustomer(prev => prev ? { ...prev, name: e.target.value } : null)}
                            className="w-full bg-slate-50 border border-slate-200 px-4 py-2.5 rounded-xl text-xs focus:outline-none focus:border-[#0284C7] font-semibold"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] uppercase font-mono tracking-wider font-extrabold text-slate-500 mb-1">Mobile Phone Number</label>
                          <input
                            type="text"
                            required
                            value={currentCustomer?.phone || ''}
                            onChange={(e) => setCurrentCustomer(prev => prev ? { ...prev, phone: e.target.value } : null)}
                            className="w-full bg-slate-50 border border-slate-200 px-4 py-2.5 rounded-xl text-xs focus:outline-none focus:border-[#0284C7] font-semibold"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[10px] uppercase font-mono tracking-wider font-extrabold text-slate-500 mb-1">Saved Delivery Address</label>
                        <input
                          type="text"
                          required
                          value={currentCustomer?.address || ''}
                          onChange={(e) => setCurrentCustomer(prev => prev ? { ...prev, address: e.target.value } : null)}
                          className="w-full bg-slate-50 border border-slate-200 px-4 py-2.5 rounded-xl text-xs focus:outline-none focus:border-[#0284C7] font-semibold"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="block text-[10px] uppercase font-mono tracking-wider font-extrabold text-slate-500">Registered Email (For Receipts)</label>
                            {currentCustomer?.emailVerified ? (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                                <ShieldCheck className="w-3 h-3" /> Verified
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md">
                                Unverified
                              </span>
                            )}
                          </div>
                          <div className="flex gap-2">
                            <input
                              type="email"
                              required
                              value={currentCustomer?.email || ''}
                              onChange={(e) => {
                                const val = e.target.value;
                                setCurrentCustomer((prev) =>
                                  prev ? { ...prev, email: val, emailVerified: false } : null
                                );
                                setProfileOtpSent(false);
                                setProfileOtpCode('');
                                setProfilePreviewOtp(null);
                                setProfileVerificationToken('');
                              }}
                              className="flex-1 bg-slate-50 border border-slate-200 px-4 py-2.5 rounded-xl text-xs focus:outline-none focus:border-[#0284C7] font-semibold"
                            />
                            {!currentCustomer?.emailVerified && (
                              <button
                                type="button"
                                onClick={handleSendProfileVerification}
                                disabled={isSendingProfileOtp || !isValidEmail(currentCustomer?.email)}
                                className="px-3.5 py-2 rounded-xl bg-[#0284C7] hover:bg-[#0369A1] disabled:opacity-50 text-white text-xs font-bold whitespace-nowrap cursor-pointer"
                              >
                                {isSendingProfileOtp ? 'Sending...' : profileOtpSent ? 'Resend Code' : 'Verify Email'}
                              </button>
                            )}
                          </div>
                        </div>
                        <div>
                          <label className="block text-[10px] uppercase font-mono tracking-wider font-extrabold text-slate-500 mb-1">Birth Date</label>
                          <input
                            type="date"
                            value={currentCustomer?.birthday || ''}
                            onChange={(e) => setCurrentCustomer(prev => prev ? { ...prev, birthday: e.target.value } : null)}
                            className="w-full bg-slate-50 border border-slate-200 px-4 py-2.5 rounded-xl text-xs focus:outline-none focus:border-[#0284C7] font-semibold"
                          />
                        </div>
                      </div>

                      {profileOtpSent && !currentCustomer?.emailVerified && (
                        <div className="bg-[#E0F2FE]/60 border border-[#38D4FC]/50 rounded-2xl p-4 space-y-2.5">
                          <p className="text-xs font-semibold text-[#0F172A]">
                            Enter the 6-digit verification code sent to {currentCustomer?.email}:
                          </p>
                          {profilePreviewOtp && (
                            <div className="text-xs font-mono bg-white border border-slate-200 rounded-lg px-3 py-1.5 text-[#0F172A]">
                              Preview verification code: <strong className="text-[#0284C7] tracking-widest">{profilePreviewOtp}</strong>
                            </div>
                          )}
                          <div className="flex gap-2 max-w-sm">
                            <input
                              type="text"
                              inputMode="numeric"
                              maxLength={6}
                              value={profileOtpCode}
                              onChange={(e) => setProfileOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                              placeholder="6-digit code"
                              className="flex-1 bg-white border border-slate-200 rounded-xl px-3.5 py-2 text-xs font-mono tracking-widest text-[#0F172A] focus:outline-none focus:border-[#0284C7]"
                            />
                            <button
                              type="button"
                              onClick={handleVerifyProfileOtp}
                              disabled={isVerifyingProfileOtp || profileOtpCode.length !== 6}
                              className="px-4 py-2 rounded-xl bg-[#0F172A] hover:bg-[#1E293B] disabled:opacity-50 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                            >
                              {isVerifyingProfileOtp ? 'Verifying...' : 'Confirm Code'}
                            </button>
                          </div>
                        </div>
                      )}

                      <label className="flex items-center gap-2.5 bg-slate-50 border border-slate-200 rounded-xl px-4 py-3 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={currentCustomer?.emailNotificationsEnabled !== false}
                          onChange={(e) =>
                            setCurrentCustomer((prev) =>
                              prev ? { ...prev, emailNotificationsEnabled: e.target.checked } : null
                            )
                          }
                          className="w-4 h-4 accent-[#0284C7]"
                        />
                        <span className="text-xs text-[#0F172A] font-medium">
                          Send transaction receipts & order status notifications to my registered email
                        </span>
                      </label>

                      <div className="pt-2">
                        <button
                          type="submit"
                          className="bg-[#0F172A] hover:bg-[#1E293B] text-white font-bold px-5 py-3 rounded-xl text-xs uppercase tracking-wider cursor-pointer transition-all flex items-center gap-1.5"
                        >
                          <Save className="w-4 h-4" />
                          Save Profile & Email Preferences
                        </button>
                      </div>
                    </form>
                  </div>

                  <div className="bg-white border border-slate-100 rounded-3xl p-5 sm:p-6 shadow-sm">
                    <h4 className="font-sans font-black text-sm text-[#0F172A] uppercase tracking-wider mb-4 flex items-center gap-1.5">
                      <Lock className="w-4 h-4 text-[#0284C7]" />
                      Change Account Password
                    </h4>
                    <form onSubmit={handleChangePassword} className="space-y-4">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <div>
                          <label className="block text-[10px] uppercase font-mono tracking-wider font-extrabold text-slate-500 mb-1">Current Password</label>
                          <div className="relative">
                            <input
                              type={showCurrentPassword ? "text" : "password"}
                              required
                              placeholder="••••••••"
                              value={oldPassword}
                              onChange={(e) => setOldPassword(e.target.value)}
                              className="w-full bg-slate-50 border border-slate-200 pl-4 pr-10 py-2.5 rounded-xl text-xs focus:outline-none focus:border-[#0284C7] font-semibold"
                            />
                            <button
                              type="button"
                              onClick={() => setShowCurrentPassword(!showCurrentPassword)}
                              className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-600 cursor-pointer transition-all"
                            >
                              {showCurrentPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                            </button>
                          </div>
                        </div>
                        <div>
                          <label className="block text-[10px] uppercase font-mono tracking-wider font-extrabold text-slate-500 mb-1">New Password</label>
                          <div className="relative">
                            <input
                              type={showProfileNewPassword ? "text" : "password"}
                              required
                              placeholder="••••••••"
                              value={newPassword}
                              onChange={(e) => setNewPassword(e.target.value)}
                              className="w-full bg-slate-50 border border-slate-200 pl-4 pr-10 py-2.5 rounded-xl text-xs focus:outline-none focus:border-[#0284C7] font-semibold"
                            />
                            <button
                              type="button"
                              onClick={() => setShowProfileNewPassword(!showProfileNewPassword)}
                              className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-600 cursor-pointer transition-all"
                            >
                              {showProfileNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                            </button>
                          </div>
                        </div>
                        <div>
                          <label className="block text-[10px] uppercase font-mono tracking-wider font-extrabold text-slate-500 mb-1">Confirm New Password</label>
                          <div className="relative">
                            <input
                              type={showProfileConfirmPassword ? "text" : "password"}
                              required
                              placeholder="••••••••"
                              value={confirmNewPassword}
                              onChange={(e) => setConfirmNewPassword(e.target.value)}
                              className="w-full bg-slate-50 border border-slate-200 pl-4 pr-10 py-2.5 rounded-xl text-xs focus:outline-none focus:border-[#0284C7] font-semibold"
                            />
                            <button
                              type="button"
                              onClick={() => setShowProfileConfirmPassword(!showProfileConfirmPassword)}
                              className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-600 cursor-pointer transition-all"
                            >
                              {showProfileConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                            </button>
                          </div>
                        </div>
                      </div>
                      <div className="pt-2">
                        <button
                          type="submit"
                          className="bg-[#0F172A] hover:bg-[#1E293B] text-white font-bold px-5 py-3 rounded-xl text-xs uppercase tracking-wider cursor-pointer transition-all flex items-center gap-1.5"
                        >
                          <Save className="w-4 h-4" />
                          Update Password
                        </button>
                      </div>
                    </form>
                  </div>
                </div>
              )}

              {activeTab === 'uploads' && (
                <div className="space-y-6">
                  {/* Upload Box Card */}
                  <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-6 shadow-sm space-y-4">
                    <h4 className="font-sans font-black text-sm text-[#0F172A] uppercase tracking-wider flex items-center gap-2">
                      <Upload className="w-4 h-4 text-[#0284C7]" />
                      Upload Customer Design Assets
                    </h4>
                    <p className="text-slate-500 text-xs leading-relaxed">
                      Need custom templates, branding vector files, or high-definition pictures printed? Upload your assets here. Our prepress designers will verify them in real-time and link them to your active projects.
                    </p>

                    <form onSubmit={handleGlobalFileUpload} className="space-y-4">
                      {/* Drag & Drop File Zone */}
                      <div className="border-2 border-dashed border-slate-300 hover:border-[#0284C7] rounded-2xl p-6 text-center transition-all cursor-pointer bg-[#F8FAFC] hover:bg-[#E0F2FE]/50 relative">
                        <input
                          type="file"
                          id="global-file-picker"
                          className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) triggerFileRead(file, false);
                          }}
                        />
                        <div className="space-y-2 pointer-events-none">
                          <div className="w-10 h-10 rounded-full bg-[#E0F2FE] flex items-center justify-center mx-auto">
                            <Upload className="w-5 h-5 text-[#0284C7]" />
                          </div>
                          <div className="text-xs font-bold text-[#0F172A]">
                            {globalFileName ? `Selected: ${globalFileName}` : 'Drag & Drop your file or click to browse'}
                          </div>
                          <p className="text-[10px] text-slate-400">
                            Supports JPG, PNG, PDF, AI, PSD, and EPS vectors (Max 20MB)
                          </p>
                        </div>
                      </div>

                      {/* Manual input settings */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                        <div>
                          <label className="block text-[9px] uppercase tracking-wider font-extrabold text-slate-400 mb-1">Asset Category</label>
                          <select
                            value={globalFileCategory}
                            onChange={(e) => setGlobalFileCategory(e.target.value)}
                            className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-[#0F172A] focus:outline-none focus:border-[#0284C7] font-semibold"
                          >
                            <option value="Logo Artwork">Logo Artwork</option>
                            <option value="High-res PDF">High-res PDF</option>
                            <option value="Custom Instructions">Custom Instructions</option>
                            <option value="Sintra Reference">Sintra Reference</option>
                            <option value="Receipt / Proof">Receipt / Proof</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-[9px] uppercase tracking-wider font-extrabold text-slate-400 mb-1">Link to Order (Optional)</label>
                          <select
                            value={globalLinkOrderId}
                            onChange={(e) => setGlobalLinkOrderId(e.target.value)}
                            className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-[#0F172A] focus:outline-none focus:border-[#0284C7] font-semibold font-mono"
                          >
                            <option value="">-- No linked order --</option>
                            {customerOrders.map(o => (
                              <option key={o.id} value={o.id}>{o.id} ({o.status})</option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-[9px] uppercase tracking-wider font-extrabold text-slate-400 mb-1">Filename Override</label>
                          <input
                            type="text"
                            required
                            placeholder="File Label"
                            value={globalFileName}
                            onChange={(e) => setGlobalFileName(e.target.value)}
                            className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-[#0F172A] focus:outline-none focus:border-[#0284C7] font-semibold"
                          />
                        </div>
                      </div>

                      {globalFileBase64 && (
                        <div className="p-3 bg-[#E0F2FE]/60 rounded-xl border border-[#38D4FC]/40 flex items-center gap-3">
                          {globalFileBase64.startsWith('data:image/') ? (
                            <img src={globalFileBase64} alt="Preview" className="w-12 h-12 object-cover rounded-lg border border-slate-200" referrerPolicy="no-referrer" />
                          ) : (
                            <div className="w-12 h-12 rounded-lg bg-[#E0F2FE] flex items-center justify-center font-mono text-[9px] text-[#0284C7] font-bold uppercase">FILE</div>
                          )}
                          <div className="text-[11px] min-w-0 flex-1">
                            <span className="font-bold text-[#0F172A] block truncate">{globalFileName}</span>
                            <span className="text-slate-500 block font-mono">Ready to upload • {globalFileReal ? `${(globalFileReal.size / 1024).toFixed(0)} KB` : '1.5 MB'}</span>
                          </div>
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={isUploadingGlobal || !globalFileName}
                        className="w-full bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs py-3 rounded-xl font-bold transition-all flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer shadow-sm"
                      >
                        {isUploadingGlobal ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            Uploading & Syncing Design Assets...
                          </>
                        ) : (
                          <>
                            <Upload className="w-4 h-4" />
                            Upload & Share with Admin
                          </>
                        )}
                      </button>
                    </form>
                  </div>

                  {/* Upload List */}
                  <div className="bg-white border border-slate-100 rounded-3xl p-5 sm:p-6 shadow-sm space-y-4">
                    <h4 className="font-sans font-black text-xs text-slate-400 uppercase tracking-widest">
                      Your Upload History & Synced Files ({uploadedFileList.length})
                    </h4>

                    {uploadedFileList.length === 0 ? (
                      <div className="text-center py-8 text-slate-400 space-y-2">
                        <FileUp className="w-8 h-8 mx-auto text-slate-300" />
                        <p className="text-xs">No uploaded files yet. Choose a file above to get started.</p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {uploadedFileList.map((file) => {
                          const dlKey = `upload-list-${file.id}`;
                          const isImg = Boolean(file.url && (file.url.startsWith('data:image/') || /\.(png|jpe?g|webp|gif)$/i.test(file.fileName || '')));
                          return (
                            <div key={file.id} className="border border-slate-200 rounded-2xl p-3.5 bg-slate-50/50 hover:bg-slate-50 transition-all flex gap-3 items-center relative group">
                              {isImg ? (
                                <button
                                  type="button"
                                  onClick={() => setLightboxState({
                                    items: [{ url: file.url, title: file.fileName, category: file.category, downloadFilename: file.fileName }],
                                    index: 0
                                  })}
                                  className="w-12 h-12 rounded-lg border border-slate-200 overflow-hidden shrink-0 cursor-pointer"
                                  title="Preview image"
                                >
                                  <img src={file.url} alt={file.fileName} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                                </button>
                              ) : (
                                <div className="w-12 h-12 bg-white border border-slate-200 rounded-lg flex flex-col items-center justify-center font-mono text-[9px] text-[#0F172A] font-bold shrink-0">
                                  <FileUp className="w-4 h-4 mb-0.5 text-[#0284C7]" />
                                  DOC
                                </div>
                              )}
                              <div className="min-w-0 flex-1 text-xs">
                                <span className="font-bold text-slate-800 block truncate" title={file.fileName}>{file.fileName}</span>
                                <span className="text-[10px] text-slate-500 block font-mono">{file.category} · {file.size || 'Asset'}</span>
                                <span className="text-[9px] text-slate-400 block mt-0.5">{new Date(file.uploadedAt).toLocaleString()}</span>
                                {file.orderId && (
                                  <span className="inline-block mt-1 bg-[#E0F2FE] text-[#0284C7] text-[9px] font-mono px-1.5 py-0.5 rounded font-bold">
                                    Linked to {file.orderId}
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {isImg && (
                                  <button
                                    type="button"
                                    onClick={() => setLightboxState({
                                      items: [{ url: file.url, title: file.fileName, category: file.category, downloadFilename: file.fileName }],
                                      index: 0
                                    })}
                                    className="p-2 bg-white border border-slate-200 hover:border-[#0284C7] rounded-lg text-slate-600 hover:text-[#0F172A] transition-colors cursor-pointer"
                                    title="Preview Image"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={downloadingKey === dlKey}
                                  onClick={() => downloadAsset({
                                    url: file.url,
                                    filename: file.fileName,
                                    onStart: () => setDownloadingKey(dlKey),
                                    onSuccess: (name) => { setDownloadingKey(null); toast.success(`Downloaded ${name}`); },
                                    onError: (err) => { setDownloadingKey(null); toast.error(err); }
                                  })}
                                  className="p-2 bg-[#0F172A] hover:bg-[#1E293B] rounded-lg text-white transition-colors cursor-pointer disabled:opacity-60"
                                  title="Download Original Asset"
                                >
                                  {downloadingKey === dlKey ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {activeTab === 'chat' && (
                <div className="bg-white border border-slate-100 rounded-3xl shadow-sm flex flex-col overflow-hidden h-[580px]">
                  {/* Chat Header */}
                  <div className="bg-[#0F172A] text-white px-5 py-4 flex items-center justify-between relative">
                    <div className="absolute bottom-0 inset-x-0 h-[2px] jkm-spectrum-bar" />
                    <div className="flex items-center gap-3">
                      <div className="relative">
                        <div className="w-9 h-9 rounded-full bg-[#FCC302] text-[#0F172A] flex items-center justify-center text-xs font-black">
                          JKM
                        </div>
                        <span className="absolute bottom-0 right-0 w-2.5 h-2.5 bg-emerald-400 border-2 border-[#0F172A] rounded-full"></span>
                      </div>
                      <div>
                        <span className="font-bold text-xs block">JKM Prime Digital Prints Support</span>
                        <span className="text-[10px] text-slate-300 block font-medium">Real-Time Connected • Typically replies in minutes</span>
                      </div>
                    </div>
                  </div>

                  {/* Messages Feed */}
                  <div className="flex-1 overflow-y-auto p-5 space-y-4 bg-slate-50/50">
                    {chatMessages.length === 0 ? (
                      <div className="h-full flex flex-col items-center justify-center text-center space-y-2 text-slate-400 p-6">
                        <MessageSquare className="w-10 h-10 text-slate-300" />
                        <h5 className="font-bold text-slate-700 text-sm">Start a Conversation</h5>
                        <p className="text-xs max-w-xs leading-relaxed">
                          Ask for design updates, pricing inquiries, production timelines, or custom print requests right here.
                        </p>
                      </div>
                    ) : (
                      chatMessages.map((msg, i) => {
                        const isAdmin = msg.senderId === 'admin';
                        return (
                          <div key={msg.id || i} className={`flex ${isAdmin ? 'justify-start' : 'justify-end'}`}>
                            <div className={`max-w-[80%] space-y-1`}>
                              <div className={`text-[9px] font-bold text-slate-400 px-1 ${isAdmin ? 'text-left' : 'text-right'}`}>
                                {msg.senderName} • {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              </div>
                              <div className={`rounded-2xl p-3 text-xs leading-relaxed ${
                                isAdmin 
                                  ? 'bg-white border border-slate-200 text-[#0F172A] rounded-tl-none' 
                                  : 'bg-[#0F172A] text-white rounded-tr-none'
                              }`}>
                                <p className="whitespace-pre-wrap">{msg.message}</p>
                                
                                {msg.fileAttachment && (
                                  <div className="mt-2 pt-2 border-t border-slate-100/10 text-left space-y-1.5">
                                    {msg.fileAttachment.type === 'image' ? (
                                      <>
                                        <button
                                          type="button"
                                          onClick={() => setLightboxState({
                                            items: [{
                                              url: msg.fileAttachment.url,
                                              title: msg.fileAttachment.name || 'Chat Image',
                                              category: 'Chat Attachment',
                                              downloadFilename: msg.fileAttachment.name
                                            }],
                                            index: 0
                                          })}
                                          className="block w-full relative group overflow-hidden rounded-lg border border-slate-200 cursor-pointer"
                                        >
                                          <img src={msg.fileAttachment.url} alt="Attachment" className="max-h-[160px] w-full object-cover rounded-lg" referrerPolicy="no-referrer" />
                                          <span className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-[10px] text-white font-bold gap-1">
                                            <Eye className="w-3.5 h-3.5" /> View Image
                                          </span>
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => downloadAsset({
                                            url: msg.fileAttachment.url,
                                            filename: msg.fileAttachment.name,
                                            onSuccess: (n) => toast.success(`Downloaded ${n}`),
                                            onError: (err) => toast.error(err)
                                          })}
                                          className="w-full bg-slate-900/15 hover:bg-slate-900/25 px-3 py-1.5 rounded-lg flex items-center justify-center gap-1.5 text-[10px] font-bold cursor-pointer"
                                        >
                                          <Download className="w-3.5 h-3.5" />
                                          <span className="truncate">Download {msg.fileAttachment.name}</span>
                                        </button>
                                      </>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => downloadAsset({
                                          url: msg.fileAttachment.url,
                                          filename: msg.fileAttachment.name,
                                          onSuccess: (n) => toast.success(`Downloaded ${n}`),
                                          onError: (err) => toast.error(err)
                                        })}
                                        className="w-full bg-slate-900/10 hover:bg-slate-900/20 px-3 py-2 rounded-xl flex items-center gap-2 text-[10px] font-bold truncate cursor-pointer"
                                      >
                                        <FileUp className="w-4 h-4 text-[#0284C7] shrink-0" />
                                        <span className="truncate flex-1 text-left">{msg.fileAttachment.name}</span>
                                        <Download className="w-3.5 h-3.5 shrink-0" />
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>

                  {/* Chat Input form */}
                  <form onSubmit={handleSendChatMessage} className="bg-white border-t border-slate-100 p-3 space-y-2">
                    {chatAttachmentBase64 && (
                      <div className="bg-slate-50 p-2 rounded-xl border border-slate-150 flex items-center justify-between">
                        <div className="flex items-center gap-2 text-xs">
                          {chatAttachmentBase64.startsWith('data:image/') ? (
                            <img src={chatAttachmentBase64} alt="Attachment" className="w-8 h-8 object-cover rounded-lg border border-slate-200" referrerPolicy="no-referrer" />
                          ) : (
                            <div className="w-8 h-8 bg-[#E0F2FE] rounded-lg flex items-center justify-center text-[8px] font-bold text-[#0284C7]">FILE</div>
                          )}
                          <span className="font-bold text-slate-700 truncate max-w-[200px]">{chatAttachmentName}</span>
                        </div>
                        <button type="button" onClick={() => { setChatAttachmentBase64(null); setChatAttachmentName(''); }} className="text-[10px] text-rose-600 font-bold px-2 py-1 hover:bg-rose-50 rounded">Remove</button>
                      </div>
                    )}

                    <div className="flex gap-2">
                      <div className="relative flex items-center">
                        <input
                          type="file"
                          id="chat-file-picker"
                          className="absolute inset-0 opacity-0 cursor-pointer w-8"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) triggerFileRead(file, true);
                          }}
                        />
                        <button
                          type="button"
                          className="bg-slate-100 hover:bg-slate-200 p-2.5 rounded-xl text-slate-550 transition-all cursor-pointer"
                          title="Attach Photo or Document"
                        >
                          <Paperclip className="w-4 h-4" />
                        </button>
                      </div>

                      <input
                        type="text"
                        placeholder="Type your message here..."
                        value={newMessageText}
                        onChange={(e) => setNewMessageText(e.target.value)}
                        className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-4 py-2 text-xs text-[#0F172A] focus:outline-none focus:border-[#0284C7] font-semibold"
                      />

                      <button
                        type="submit"
                        disabled={!newMessageText.trim() && !chatAttachmentBase64}
                        className="bg-[#0F172A] hover:bg-[#1E293B] text-white p-2.5 rounded-xl transition-all disabled:opacity-50 cursor-pointer shadow-sm flex items-center justify-center shrink-0"
                      >
                        <Send className="w-4 h-4" />
                      </button>
                    </div>
                  </form>
                </div>
              )}

            </div>

            {/* RIGHT: DASHBOARD METRICS / VIP BENEFITS */}
            {!['profile', 'chat', 'uploads'].includes(activeTab) && (
              <div className="lg:col-span-4 space-y-4">
                <div className="bg-[#0F172A] text-white rounded-3xl p-5 border border-slate-800 shadow-md relative overflow-hidden">
                  <div className="absolute top-0 inset-x-0 h-1 jkm-spectrum-bar" />
                  <h5 className="font-sans font-black text-xs text-[#FCC302] uppercase tracking-widest mb-3 flex items-center gap-1.5">
                    <Star className="w-4 h-4 fill-[#FCC302] text-[#FCC302]" />
                    Customer Rewards Program
                  </h5>
                  <p className="text-slate-300 text-[11px] leading-relaxed">
                    Earn points automatically with completed orders of <strong>₱{minOrderValue}</strong> or more.
                  </p>
                  
                  <div className="space-y-2.5 mt-4 text-[11px]">
                    <div className="flex items-start gap-2">
                      <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                      <span>Get <strong>1 Point</strong> for every <strong>₱{pointsRatio} spent</strong> on qualified completed orders.</span>
                    </div>
                    {rewardsEnabled && (
                      <>
                        <div className="flex items-start gap-2">
                          <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                          <span>Active Promo: <strong>{promoRewardTitle}</strong>.</span>
                        </div>
                        <div className="flex items-start gap-2">
                          <CheckCircle className="w-4 h-4 text-[#38D4FC] shrink-0 mt-0.5" />
                          <span className="text-slate-300 italic">{promoRewardDesc} (Requires <strong>{promoRewardPoints} PTS</strong>)</span>
                        </div>
                      </>
                    )}
                    <div className="flex items-start gap-2">
                      <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                      <span>Points accumulate automatically on order completion.</span>
                    </div>
                  </div>
                </div>

                {/* QUICK STORE STATS */}
                <div className="bg-white border border-slate-100 rounded-3xl p-5 shadow-xs space-y-4">
                  <span className="text-[10px] uppercase font-mono tracking-wider font-extrabold text-slate-400 block">Fulfillment Summary</span>
                  
                  <div className="grid grid-cols-2 gap-3 text-center">
                    <div className="bg-slate-50 p-3 rounded-2xl border border-slate-100/50">
                      <span className="text-slate-400 text-[9px] font-bold block">Active Jobs</span>
                      <span className="font-mono font-black text-lg text-slate-800">
                        {customerOrders.filter(o => o.status !== 'Completed' && o.status !== 'Delivered' && o.status !== 'Cancelled').length}
                      </span>
                    </div>
                    <div className="bg-slate-50 p-3 rounded-2xl border border-slate-100/50">
                      <span className="text-slate-400 text-[9px] font-bold block">Past Prints</span>
                      <span className="font-mono font-black text-lg text-emerald-600">
                        {customerOrders.filter(o => o.status === 'Completed' || o.status === 'Delivered').length}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}

          </div>

        </div>
      )}

      {/* FORMAL RECEIPT OVERLAY PREVIEW MODAL (Exact A6 Portrait 105×148mm) */}
      <AnimatePresence>
        {liveViewingReceiptOrder && (
          <div className="fixed inset-0 bg-[#0F172A]/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 z-50 print:p-0 print:bg-white print:static print:block">
            <motion.div
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              className="bg-white rounded-2xl max-w-2xl w-full h-[min(92vh,760px)] overflow-hidden shadow-2xl border border-slate-200 flex flex-col relative print:shadow-none print:border-none print:h-auto print:max-w-none print:w-full print:bg-white"
            >
              {/* Header non print controls */}
              <div className="bg-[#0F172A] text-white px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 print:hidden shrink-0 relative">
                <div className="absolute bottom-0 inset-x-0 h-[2px] jkm-spectrum-bar" />
                <div className="flex items-center gap-2.5">
                  <Receipt className="w-4 h-4 text-[#38D4FC]" />
                  <div>
                    <span className="text-xs font-bold uppercase tracking-wider block">
                      Official Receipt
                    </span>
                    <span className="text-[11px] font-mono text-slate-300">
                      RCT-{liveViewingReceiptOrder.id} · A6 Portrait (105 × 148 mm)
                    </span>
                  </div>
                </div>
                <div className="flex items-center flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleEmailReceipt}
                    disabled={isSendingReceiptEmail}
                    className="bg-[#0284C7] hover:bg-[#0369A1] disabled:opacity-60 text-white font-semibold px-3 py-2 rounded-lg text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>{isSendingReceiptEmail ? 'Sending...' : 'Email Receipt'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportAsPDF}
                    className="bg-[#FCC302] hover:bg-[#EAB308] text-[#0F172A] font-bold px-3.5 py-2 rounded-lg text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportAsImage}
                    className="bg-white/15 hover:bg-white/25 text-white font-semibold px-3 py-2 rounded-lg text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <ImageIcon className="w-3.5 h-3.5" />
                    <span>Save PNG</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="bg-white/10 hover:bg-white/20 text-white font-bold px-3 py-2 rounded-lg text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewingReceiptOrder(null)}
                    className="p-1.5 hover:bg-white/15 rounded-lg text-white/80 hover:text-white transition-colors cursor-pointer"
                    title="Close receipt"
                  >
                    <XCircle className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* A6 Portrait Receipt Preview (Full Fit, No Scrollbars) */}
              <A6ReceiptPreview
                order={liveViewingReceiptOrder}
                id="customer-formal-printable-receipt"
              />
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <ImageLightbox
        items={lightboxState?.items || []}
        currentIndex={lightboxState ? lightboxState.index : null}
        onClose={() => setLightboxState(null)}
        onNavigate={(idx) => setLightboxState((prev) => (prev ? { ...prev, index: idx } : null))}
      />
    </div>
  );
};
