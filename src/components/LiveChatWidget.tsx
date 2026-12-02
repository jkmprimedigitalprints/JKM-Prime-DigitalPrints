/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { MessageSquare, X, Send, Paperclip, Minimize2, Loader2, Eye, Download, FileUp } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { db, supportChatsCol, createDbNotification } from '../lib/firebase';
import { onSnapshot, doc, setDoc } from 'firebase/firestore';
import { useToast } from './Toast';
import { downloadAsset } from '../utils/downloadUtils';
import { ImageLightbox, LightboxItem } from './ImageLightbox';

export const LiveChatWidget: React.FC = () => {
  const { toast } = useToast();
  const [previewLightbox, setPreviewLightbox] = useState<LightboxItem | null>(null);
  const [downloadingMsgId, setDownloadingMsgId] = useState<string | null>(null);
  
  // Widget Open/Closed state
  const [isOpen, setIsOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  
  // Chat Identity states
  const [chatId, setChatId] = useState<string>('');
  const [chatUser, setChatUser] = useState<{ id: string; name: string; isGuest: boolean } | null>(null);
  const [guestNameInput, setGuestNameInput] = useState('');
  
  // Message composition states
  const [messages, setMessages] = useState<any[]>([]);
  const [newMessage, setNewMessage] = useState('');
  const [attachmentBase64, setAttachmentBase64] = useState<string | null>(null);
  const [attachmentName, setAttachmentName] = useState('');
  const [isSending, setIsSending] = useState(false);
  
  const [lastViewed, setLastViewed] = useState<number>(Date.now());
  const chatEndRef = useRef<HTMLDivElement>(null);

  // 1. Resolve Active Customer or Guest Identity
  useEffect(() => {
    const resolveIdentity = () => {
      // Check for logged in customer session
      const activeSession = localStorage.getItem('jkm_active_customer_session');
      if (activeSession) {
        try {
          const parsed = JSON.parse(activeSession);
          if (parsed && parsed.id) {
            setChatId(parsed.id);
            setChatUser({ id: parsed.id, name: parsed.name, isGuest: false });
            return;
          }
        } catch (e) {
          console.warn('Stale customer session, clearing.');
        }
      }

      // Check for existing guest chat session
      const guestSession = localStorage.getItem('jkm_guest_chat_session');
      if (guestSession) {
        try {
          const parsed = JSON.parse(guestSession);
          if (parsed && parsed.id) {
            setChatId(parsed.id);
            setChatUser({ id: parsed.id, name: parsed.name, isGuest: true });
            
            // Ensure guest is registered in customer accounts so admin can load them
            registerGuestInCustomerList(parsed.id, parsed.name);
            return;
          }
        } catch (e) {
          console.warn('Stale guest session.');
        }
      }

      // Reset if neither
      setChatId('');
      setChatUser(null);
    };

    resolveIdentity();

    // Listen to session changes locally
    const handleStorageChange = () => {
      resolveIdentity();
    };
    window.addEventListener('storage', handleStorageChange);
    // Also periodic poll as fallback
    const interval = setInterval(resolveIdentity, 5000);

    return () => {
      window.removeEventListener('storage', handleStorageChange);
      clearInterval(interval);
    };
  }, []);

  // Helper to register guest in local customers ledger for admin portal visibility
  const registerGuestInCustomerList = (gId: string, gName: string) => {
    try {
      const rawAccounts = localStorage.getItem('jkm_customer_accounts_v2');
      const accounts = rawAccounts ? JSON.parse(rawAccounts) : [];
      const exists = accounts.some((a: any) => a.id === gId);
      if (!exists) {
        const guestAccount = {
          id: gId,
          username: `guest_${gId.substring(6).toLowerCase()}`,
          name: `${gName} (Guest)`,
          email: 'guest@jkmprime.com',
          phone: 'N/A',
          address: 'Online Support Visitor',
          points: 0,
          isVIP: false,
          birthday: ''
        };
        const updated = [...accounts, guestAccount];
        localStorage.setItem('jkm_customer_accounts_v2', JSON.stringify(updated));
        // Trigger storage event so admin modules reload if open in another tab
        window.dispatchEvent(new Event('storage'));
      }
    } catch (err) {
      console.error('Guest registration failure:', err);
    }
  };

  // 2. Load Chat History from Firestore in real-time
  useEffect(() => {
    if (!chatId) {
      setMessages([]);
      return;
    }

    const unsub = onSnapshot(supportChatsCol, (snapshot) => {
      const feed: any[] = [];
      snapshot.forEach((docSnap) => {
        const data = docSnap.data();
        if (data.chatId === chatId) {
          feed.push({ id: docSnap.id, ...data });
        }
      });
      // Sort by timestamp ascending
      feed.sort((a, b) => a.timestamp - b.timestamp);
      setMessages(feed);

      // Manage unread messages count
      if (!isOpen) {
        const unreads = feed.filter(msg => msg.senderId === 'admin' && msg.timestamp > lastViewed).length;
        setUnreadCount(unreads);
      } else {
        setUnreadCount(0);
        const now = Date.now();
        setLastViewed(now);
      }
    }, (err) => {
      console.error('LiveChatWidget Firestore error:', err);
    });

    return () => unsub();
  }, [chatId, isOpen, lastViewed]);

  // Auto scroll to bottom
  useEffect(() => {
    if (chatEndRef.current) {
      chatEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen]);

  // Reset unread count when opening chat
  useEffect(() => {
    if (isOpen) {
      setUnreadCount(0);
      const now = Date.now();
      setLastViewed(now);
    }
  }, [isOpen]);

  // Start Guest Session Handler
  const handleStartGuestChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!guestNameInput.trim()) {
      toast.error('Please enter your name to start.');
      return;
    }

    const gId = `GUEST-${Math.random().toString(36).substring(2, 7).toUpperCase()}`;
    const name = guestNameInput.trim();
    
    const guestObj = { id: gId, name, isGuest: true };
    localStorage.setItem('jkm_guest_chat_session', JSON.stringify(guestObj));
    
    registerGuestInCustomerList(gId, name);
    setChatId(gId);
    setChatUser(guestObj);
    toast.success(`Welcome, ${name}! Start chatting with our representative.`);
  };

  // Base64 Attachment Helper
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      toast.error('File size exceeds the 2MB attachment limit.');
      return;
    }

    const reader = new FileReader();
    reader.onloadend = () => {
      setAttachmentBase64(reader.result as string);
      setAttachmentName(file.name);
    };
    reader.readAsDataURL(file);
  };

  // Send Chat Message
  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatUser || (!newMessage.trim() && !attachmentBase64)) return;

    setIsSending(true);
    const messageId = `MSG-${Math.random().toString(36).substring(2, 9).toUpperCase()}`;
    const currentText = newMessage.trim();

    const msgDoc: any = {
      id: messageId,
      chatId: chatUser.id,
      senderId: chatUser.id,
      senderName: chatUser.name,
      message: currentText,
      timestamp: Date.now(),
    };

    if (attachmentBase64) {
      msgDoc.fileAttachment = {
        name: attachmentName,
        url: attachmentBase64,
        type: attachmentBase64.startsWith('data:image/') ? 'image' : 'file'
      };
    }

    try {
      // Write to Firestore support_chats
      await setDoc(doc(db, 'support_chats', messageId), msgDoc);

      // Clean composing states immediately
      setNewMessage('');
      setAttachmentBase64(null);
      setAttachmentName('');

      // Create Admin Notification
      await createDbNotification({
        recipientId: 'admin',
        title: 'New Support Inquiry',
        message: `${chatUser.name} sent a message: "${currentText || 'Sent a file attachment'}"`,
        type: 'chat',
        linkId: chatUser.id
      });
    } catch (err) {
      console.error('Failed to send message:', err);
      toast.error('Message failed to send. Please check your internet connection.');
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="fixed bottom-6 right-6 z-50 flex flex-col items-end font-sans">
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 30, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 30, scale: 0.95 }}
            transition={{ type: 'spring', damping: 20, stiffness: 200 }}
            className="w-80 sm:w-96 h-[500px] bg-white rounded-3xl border border-slate-100 shadow-2xl overflow-hidden flex flex-col mb-4"
          >
            {/* Header */}
            <div className="bg-[#0F172A] text-white shrink-0">
              <div className="px-5 py-4 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-full bg-[#FCC302] text-[#0F172A] flex items-center justify-center text-xs font-extrabold">
                    JKM
                  </div>
                  <div>
                    <h4 className="font-display font-bold text-xs block leading-none text-white">JKM Live Support</h4>
                    <span className="text-[11px] text-[#38D4FC] mt-1 block">Direct helpdesk · Home-Based Taguig</span>
                  </div>
                </div>
                <button 
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className="p-1.5 hover:bg-white/10 rounded-full text-slate-300 hover:text-white transition-colors cursor-pointer"
                  aria-label="Minimize live chat"
                >
                  <Minimize2 className="w-4 h-4" />
                </button>
              </div>
              <div className="h-[2px] jkm-spectrum-bar" />
            </div>

            {/* Content Container */}
            <div className="flex-1 flex flex-col overflow-hidden bg-[#F8FAFC]">
              {!chatUser ? (
                /* Registration Screen for Unauthenticated Visitors */
                <div className="flex-1 p-6 flex flex-col justify-center items-center text-center space-y-5">
                  <div className="w-14 h-14 bg-[#E0F2FE] rounded-full flex items-center justify-center text-[#0284C7] border border-slate-200">
                    <MessageSquare className="w-7 h-7" />
                  </div>
                  <div className="space-y-1.5">
                    <h5 className="font-display font-bold text-[#0F172A] text-sm">Chat with JKM Prints Support</h5>
                    <p className="text-xs text-slate-600 leading-relaxed max-w-xs">
                      Inquire about turnaround times, print finishes, materials, or order statuses in real-time.
                    </p>
                  </div>
                  
                  <form onSubmit={handleStartGuestChat} className="w-full space-y-3">
                    <input
                      type="text"
                      placeholder="Enter your name to start..."
                      value={guestNameInput}
                      onChange={(e) => setGuestNameInput(e.target.value)}
                      className="w-full bg-white border border-slate-300 rounded-xl px-4 py-2.5 text-xs text-[#0F172A] focus:outline-none focus:border-[#0284C7] font-medium"
                    />
                    <button
                      type="submit"
                      className="w-full bg-[#0F172A] hover:bg-[#1E293B] text-white py-2.5 rounded-xl font-semibold text-xs transition-colors cursor-pointer"
                    >
                      Start Live Chat
                    </button>
                  </form>
                </div>
              ) : (
                /* Chat Feed and Composition Workspace */
                <>
                  {/* Messages list */}
                  <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
                    {messages.length === 0 ? (
                      <div className="h-full flex flex-col items-center justify-center text-center space-y-2 text-slate-500 p-6">
                        <MessageSquare className="w-10 h-10 text-[#0284C7]" />
                        <h5 className="font-bold text-[#0F172A] text-xs">Start the Conversation</h5>
                        <p className="text-[11px] max-w-xs leading-normal">
                          Ask for design updates, pricing inquiries, production timelines, or custom specifications right here.
                        </p>
                      </div>
                    ) : (
                      messages.map((msg, i) => {
                        const isAdmin = msg.senderId === 'admin';
                        const msgKey = msg.id || String(i);
                        return (
                          <div key={msgKey} className={`flex ${isAdmin ? 'justify-start' : 'justify-end'}`}>
                            <div className="max-w-[85%] space-y-0.5">
                              <div className={`text-[10px] font-semibold text-slate-500 px-1 ${isAdmin ? 'text-left' : 'text-right'}`}>
                                {msg.senderName} · {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              </div>
                              <div className={`rounded-2xl p-3 text-xs leading-relaxed ${
                                isAdmin 
                                  ? 'bg-[#E0F2FE] text-[#0F172A] border border-sky-200 rounded-tl-none' 
                                  : 'bg-[#0F172A] text-white rounded-tr-none'
                              }`}>
                                <p className="whitespace-pre-wrap">{msg.message}</p>
                                
                                {msg.fileAttachment && (
                                  <div className="mt-2 pt-2 border-t border-current/15 text-left space-y-1.5">
                                    {msg.fileAttachment.type === 'image' ? (
                                      <div className="space-y-1.5">
                                        <button
                                          type="button"
                                          onClick={() => setPreviewLightbox({
                                            url: msg.fileAttachment.url,
                                            title: msg.fileAttachment.name || 'Chat Image Attachment',
                                            category: 'Support Attachment',
                                            downloadFilename: msg.fileAttachment.name
                                          })}
                                          className="block w-full relative group overflow-hidden rounded-lg border border-black/10 cursor-pointer"
                                        >
                                          <img src={msg.fileAttachment.url} alt={msg.fileAttachment.name || 'Attachment'} className="max-h-[140px] w-full object-cover rounded-lg" referrerPolicy="no-referrer" />
                                          <span className="absolute inset-0 bg-[#0F172A]/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-[11px] text-white font-semibold gap-1">
                                            <Eye className="w-3.5 h-3.5" /> Preview Image
                                          </span>
                                        </button>
                                        <button
                                          type="button"
                                          disabled={downloadingMsgId === msgKey}
                                          onClick={() => downloadAsset({
                                            url: msg.fileAttachment.url,
                                            filename: msg.fileAttachment.name,
                                            onStart: () => setDownloadingMsgId(msgKey),
                                            onSuccess: (name) => { setDownloadingMsgId(null); toast.success(`Downloaded ${name}`); },
                                            onError: (err) => { setDownloadingMsgId(null); toast.error(err); }
                                          })}
                                          className={`w-full px-2.5 py-1.5 rounded-lg flex items-center justify-center gap-1.5 text-[11px] font-medium cursor-pointer transition-colors ${
                                            isAdmin ? 'bg-white/85 hover:bg-white text-[#0F172A]' : 'bg-white/15 hover:bg-white/25 text-white'
                                          }`}
                                        >
                                          {downloadingMsgId === msgKey ? <Loader2 className="w-3 h-3 animate-spin" /> : <Download className="w-3 h-3" />}
                                          <span className="truncate">{msg.fileAttachment.name || 'Download Image'}</span>
                                        </button>
                                      </div>
                                    ) : (
                                      <button
                                        type="button"
                                        disabled={downloadingMsgId === msgKey}
                                        onClick={() => downloadAsset({
                                          url: msg.fileAttachment.url,
                                          filename: msg.fileAttachment.name,
                                          onStart: () => setDownloadingMsgId(msgKey),
                                          onSuccess: (name) => { setDownloadingMsgId(null); toast.success(`Downloaded ${name}`); },
                                          onError: (err) => { setDownloadingMsgId(null); toast.error(err); }
                                        })}
                                        className={`w-full px-2.5 py-1.5 rounded-lg flex items-center gap-1.5 text-[11px] font-medium truncate cursor-pointer transition-colors ${
                                          isAdmin ? 'bg-white/85 hover:bg-white text-[#0F172A]' : 'bg-white/15 hover:bg-white/25 text-white'
                                        }`}
                                      >
                                        <FileUp className="w-3.5 h-3.5 shrink-0" />
                                        <span className="truncate flex-1 text-left">{msg.fileAttachment.name}</span>
                                        {downloadingMsgId === msgKey ? <Loader2 className="w-3 h-3 animate-spin shrink-0" /> : <Download className="w-3 h-3 shrink-0" />}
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
                    <div ref={chatEndRef} />
                  </div>

                  {/* Input form */}
                  <form onSubmit={handleSendMessage} className="bg-white border-t border-slate-100 p-3 space-y-2 shrink-0">
                    {attachmentBase64 && (
                      <div className="bg-slate-50 p-2 rounded-xl border border-slate-150 flex items-center justify-between">
                        <div className="flex items-center gap-2 text-[10px]">
                          {attachmentBase64.startsWith('data:image/') ? (
                            <img src={attachmentBase64} alt="Attachment" className="w-7 h-7 object-cover rounded-lg border border-slate-200" referrerPolicy="no-referrer" />
                          ) : (
                            <div className="w-7 h-7 bg-[#FCC302]/30 rounded-lg flex items-center justify-center text-[7px] font-bold text-[#0F172A]">FILE</div>
                          )}
                          <span className="font-bold text-slate-700 truncate max-w-[150px]">{attachmentName}</span>
                        </div>
                        <button 
                          type="button" 
                          onClick={() => { setAttachmentBase64(null); setAttachmentName(''); }} 
                          className="text-[9px] text-rose-600 font-bold px-2 py-0.5 hover:bg-rose-50 rounded"
                        >
                          Remove
                        </button>
                      </div>
                    )}

                    <div className="flex gap-2">
                      <div className="relative flex items-center shrink-0">
                        <input
                          type="file"
                          id="widget-chat-file"
                          className="absolute inset-0 opacity-0 cursor-pointer w-8"
                          onChange={handleFileChange}
                        />
                        <button
                          type="button"
                          className="bg-slate-100 hover:bg-slate-200 p-2.5 rounded-xl text-slate-600 transition-all cursor-pointer"
                          title="Attach Image / Doc (Max 2MB)"
                        >
                          <Paperclip className="w-4 h-4" />
                        </button>
                      </div>

                      <input
                        type="text"
                        placeholder="Type a message..."
                        value={newMessage}
                        onChange={(e) => setNewMessage(e.target.value)}
                        className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-800 focus:outline-none focus:border-[#0284C7] font-semibold"
                      />

                      <button
                        type="submit"
                        disabled={isSending || (!newMessage.trim() && !attachmentBase64)}
                        className="bg-[#0F172A] hover:bg-[#1E293B] text-white p-2.5 rounded-xl transition-all disabled:opacity-50 cursor-pointer flex items-center justify-center shrink-0"
                        aria-label="Send message"
                      >
                        {isSending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                      </button>
                    </div>
                  </form>
                </>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating Toggle Button */}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className="w-13 h-13 bg-[#0F172A] hover:bg-[#1E293B] text-[#38D4FC] rounded-full flex items-center justify-center shadow-lg hover:shadow-xl transition-all relative cursor-pointer border border-slate-700"
        title="Chat with Customer Support"
        aria-label="Toggle customer support chat"
      >
        <AnimatePresence mode="wait">
          {isOpen ? (
            <motion.div
              key="close"
              initial={{ rotate: -45, opacity: 0 }}
              animate={{ rotate: 0, opacity: 1 }}
              exit={{ rotate: 45, opacity: 0 }}
              transition={{ duration: 0.15 }}
            >
              <X className="w-5 h-5" />
            </motion.div>
          ) : (
            <motion.div
              key="chat"
              initial={{ rotate: 45, opacity: 0 }}
              animate={{ rotate: 0, opacity: 1 }}
              exit={{ rotate: -45, opacity: 0 }}
              transition={{ duration: 0.15 }}
            >
              <MessageSquare className="w-5 h-5 shrink-0" />
            </motion.div>
          )}
        </AnimatePresence>

        {unreadCount > 0 && !isOpen && (
          <span className="absolute -top-1 -right-1 bg-[#FCC302] text-[#0F172A] text-[10px] font-bold w-5 h-5 rounded-full flex items-center justify-center border-2 border-white">
            {unreadCount}
          </span>
        )}
      </button>

      <ImageLightbox
        items={previewLightbox ? [previewLightbox] : []}
        currentIndex={previewLightbox ? 0 : null}
        onClose={() => setPreviewLightbox(null)}
        onNavigate={() => {}}
      />
    </div>
  );
};
