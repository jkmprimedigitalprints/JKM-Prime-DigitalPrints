/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence, MotionConfig, useScroll, useSpring } from 'motion/react';
import {
  MapPin,
  Phone,
  Mail,
  Clock,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Send,
  ShoppingBag,
  Maximize2,
  CheckCircle2,
  Menu,
  X,
  User,
  Layers,
  Image as ImageIcon,
  Package,
  ExternalLink,
  Copy,
  Check,
  MessageCircle
} from 'lucide-react';
import {
  PRODUCTS,
  PORTFOLIO,
  GALLERY_ITEMS,
  FAQ_ITEMS,
  BUSINESS_INFO
} from '../utils/data';
import { useToast } from './Toast';
import OrderFormModal from './OrderFormModal';
import { OrderTracking } from './POS/OrderTracking';
import { CustomerDashboard } from './POS/CustomerDashboard';
import { BeforeAfterSlider } from './BeforeAfterSlider';
import { LiveChatWidget } from './LiveChatWidget';
import { FacebookReelsSlider } from './FacebookReelsSlider';
import { ImageLightbox, LightboxItem } from './ImageLightbox';
import { BrandWaves } from './BrandWaves';
import { Order, Product } from '../types';
import { notifyOrderUpdateByEmail } from '../utils/emailNotifications';

import {
  db,
  ordersCol,
  productsCol,
  handleFirestoreError,
  OperationType,
  sanitizeForFirestore
} from '../lib/firebase';
import { onSnapshot, doc, setDoc } from 'firebase/firestore';

interface LandingPageProps {
  onLoginClick: () => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({ onLoginClick: _onLoginClick }) => {
  const { toast } = useToast();

  // Live Firestore products & orders for catalog, tracking & customer dashboard
  const [liveProducts, setLiveProducts] = useState<Product[]>(PRODUCTS);
  const [orders, setOrders] = useState<Order[]>([]);

  useEffect(() => {
    const unsubProducts = onSnapshot(
      productsCol,
      (snapshot) => {
        if (!snapshot.empty) {
          const list: Product[] = [];
          snapshot.forEach((docSnap) => {
            list.push({ id: docSnap.id, ...docSnap.data() } as Product);
          });
          const visible = list.filter((p) => !p.isUnlisted);
          if (visible.length > 0) {
            setLiveProducts(visible);
          }
        }
      },
      () => {
        // Fallback to static PRODUCTS if offline
      }
    );

    const unsub = onSnapshot(
      ordersCol,
      (snapshot) => {
        const list: Order[] = [];
        snapshot.forEach((docSnap) => {
          list.push({ id: docSnap.id, ...docSnap.data() } as Order);
        });
        list.sort((a, b) => {
          const d1 = new Date(`${a.date} ${a.time}`);
          const d2 = new Date(`${b.date} ${b.time}`);
          return d2.getTime() - d1.getTime();
        });
        setOrders(list);
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'orders');
      }
    );

    return () => {
      unsubProducts();
      unsub();
    };
  }, []);

  const handleUpdateOrders = async (updatedOrders: Order[]) => {
    setOrders(updatedOrders);
    try {
      for (const u of updatedOrders) {
        const prev = orders.find((o) => o.id === u.id);
        if (!prev || JSON.stringify(prev) !== JSON.stringify(u)) {
          notifyOrderUpdateByEmail({
            prevOrder: prev,
            nextOrder: u,
            onResult: (res, eventType) => {
              if (res.deliveryMode === 'email') {
                const label =
                  eventType === 'payment_updated'
                    ? 'Payment update'
                    : eventType === 'order_created'
                    ? 'Order receipt'
                    : 'Order status update';
                toast.success(`${label} emailed to ${res.recipient}`);
              }
            },
          });
          const cleanU = sanitizeForFirestore(u);
          await setDoc(doc(db, 'orders', u.id), cleanU);
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'orders');
    }
  };

  // Scroll animation progress bar
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 180,
    damping: 30,
    restDelta: 0.001
  });

  // UI & Navigation state
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [customerView, setCustomerView] = useState<'home' | 'dashboard'>('home');
  const [isOrderModalOpen, setIsOrderModalOpen] = useState(false);
  const [initialReorderItem, setInitialReorderItem] = useState<{
    productName: string;
    quantity: number;
    notes: string;
  } | null>(null);

  // Filters & search
  const [selectedProductCategory, setSelectedProductCategory] = useState<string>('All');
  const [selectedGalleryCategory, setSelectedGalleryCategory] = useState<string>('All');
  const [activePortfolioCategory, setActivePortfolioCategory] = useState<string>('All');

  // Lightbox state (supports prev/next preview without download or order buttons on landing page)
  const [lightboxState, setLightboxState] = useState<{
    items: LightboxItem[];
    index: number;
  } | null>(null);

  // FAQ state
  const [openFAQId, setOpenFAQId] = useState<string | null>(FAQ_ITEMS[0]?.id || null);

  // Contact helpers
  const [copiedContact, setCopiedContact] = useState<'phone' | 'email' | null>(null);

  const navLinks = [
    { id: 'services', label: 'Services', icon: ShoppingBag },
    { id: 'gallery', label: 'Gallery', icon: ImageIcon },
    { id: 'portfolio', label: 'Portfolio', icon: Layers },
    { id: 'about', label: 'About', icon: CheckCircle2 },
    { id: 'tracking', label: 'Track Order', icon: Package },
    { id: 'contact', label: 'Contact', icon: Phone }
  ];

  const handleNavClick = (sectionId: string, view: 'home' | 'dashboard' = 'home') => {
    setCustomerView(view);
    setIsMobileMenuOpen(false);
    if (view === 'home') {
      if (!sectionId || sectionId === 'hero') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        setTimeout(() => {
          const element = document.getElementById(sectionId);
          if (element) {
            element.scrollIntoView({ behavior: 'smooth' });
          }
        }, 90);
      }
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleCopyContact = (value: string, type: 'phone' | 'email') => {
    navigator.clipboard.writeText(value);
    setCopiedContact(type);
    toast.success(`${type === 'phone' ? 'Phone number' : 'Email address'} copied to clipboard.`);
    setTimeout(() => setCopiedContact(null), 2000);
  };

  // Deduplicated, non-redundant Services & Starting Prices derived from live catalog
  const curatedServices = useMemo(() => {
    const findLowestPrice = (ids: string[], fallback: number) => {
      const matches = liveProducts.filter((p) => ids.includes(p.id));
      if (matches.length === 0) return fallback;
      return Math.min(...matches.map((p) => Number(p.basePrice) || fallback));
    };
    const findImage = (id: string, fallback: string) =>
      liveProducts.find((p) => p.id === id)?.imageUrl || fallback;

    return [
      {
        id: 'srv-apparel',
        category: 'Apparel',
        name: 'Custom Apparel & Uniforms',
        description: 'DTF T-shirts, polo shirts, hoodies, jackets, teamwear, etc.',
        startsAt: findLowestPrice(['prod-tshirt', 'prod-jacket'], 320),
        imageUrl: findImage('prod-tshirt', '/tshirtcover.jpg')
      },
      {
        id: 'srv-drinkware',
        category: 'Drinkware',
        name: 'Sublimated Drinkware',
        description: 'Ceramic coffee mugs, magic mugs, tumblers, vacuum flasks, etc.',
        startsAt: findLowestPrice(['prod-mug', 'prod-tumbler'], 90),
        imageUrl: findImage('prod-mug', '/mug2.jpg')
      },
      {
        id: 'srv-bags',
        category: 'Bags & Pouches',
        name: 'Canvas Bags & Pouches',
        description: 'Custom canvas tote bags, zippered coin purses, organizers, etc.',
        startsAt: findLowestPrice(['prod-tote', 'prod-wallet'], 59),
        imageUrl: findImage('prod-tote', '/totebag1.jpg')
      },
      {
        id: 'srv-stationery',
        category: 'Stationery',
        name: 'Notebooks & Calendars',
        description: 'Wirebound notebooks, journals, desk & wall calendars, etc.',
        startsAt: findLowestPrice(['prod-notebook', 'prod-calendar'], 79),
        imageUrl: findImage('prod-notebook', '/nbcover.jpg')
      },
      {
        id: 'srv-displays',
        category: 'Wall & Displays',
        name: 'Sintra Board Displays',
        description: '3mm waterproof Sintra photo panels, wall frames, signages, etc.',
        startsAt: findLowestPrice(['prod-sintra'], 120),
        imageUrl: findImage('prod-sintra', '/sintra1.jpg')
      },
      {
        id: 'srv-souvenirs',
        category: 'Souvenirs & Gifts',
        name: 'Event Souvenirs & Merch',
        description: 'Ref magnets, button pins, mirror badges, umbrellas, etc.',
        startsAt: findLowestPrice(['prod-magnet', 'prod-badge', 'prod-umbrella'], 25),
        imageUrl: findImage('prod-magnet', '/magnet1.jpg')
      },
      {
        id: 'srv-photo',
        category: 'Photo & ID',
        name: 'Rush Photo & ID Packages',
        description: '1x1, 2x2, passport IDs, 3R/4R/5R/A4 glossy photo prints, etc.',
        startsAt: findLowestPrice(['prod-photo', 'prod-id'], 15),
        imageUrl: findImage('prod-id', '/idpic.jpg')
      },
      {
        id: 'srv-docs',
        category: 'Print Services',
        name: 'Document Print & Lamination',
        description: 'B&W and colored laser prints, binding, thermal lamination, etc.',
        startsAt: findLowestPrice(['prod-doc'], 7),
        imageUrl: findImage('prod-doc', '/laminate.jpg')
      }
    ];
  }, [liveProducts]);

  const serviceCategories = useMemo(() => {
    const cats = Array.from(new Set(curatedServices.map((s) => s.category)));
    return ['All', ...cats];
  }, [curatedServices]);

  const filteredServices = useMemo(() => {
    if (selectedProductCategory === 'All') return curatedServices;
    return curatedServices.filter((s) => s.category === selectedProductCategory);
  }, [curatedServices, selectedProductCategory]);

  // Deduplicated Gallery items (distinct studio photos, avoiding repetitive duplicates)
  const curatedGalleryItems = useMemo(() => {
    const featuredIds = new Set([
      'gal-tshirt-6',
      'gal-mug-1',
      'gal-wallet-1',
      'gal-nb-4',
      'gal-sintra-2',
      'gal-souvenir-1',
      'gal-colored',
      'gal-umbrella'
    ]);
    return GALLERY_ITEMS.filter((g) => featuredIds.has(g.id));
  }, []);

  const galleryCategories = useMemo(() => {
    const cats = Array.from(new Set(curatedGalleryItems.map((g) => g.category)));
    return ['All', ...cats];
  }, [curatedGalleryItems]);

  const filteredGallery = useMemo(() => {
    if (selectedGalleryCategory === 'All') return curatedGalleryItems;
    return curatedGalleryItems.filter((g) => g.category === selectedGalleryCategory);
  }, [curatedGalleryItems, selectedGalleryCategory]);

  // Portfolio filters
  const portfolioCategories = ['All', 'Corporate', 'Academic', 'Custom Apparel'];
  const filteredPortfolio = useMemo(() => {
    return activePortfolioCategory === 'All'
      ? PORTFOLIO
      : PORTFOLIO.filter((item) => item.category === activePortfolioCategory);
  }, [activePortfolioCategory]);

  // Pre-built lightbox arrays
  const heroShowcaseItems: LightboxItem[] = [
    {
      url: '/tshirtcover.jpg',
      title: 'Custom DTF T-Shirts & Apparel',
      category: 'Apparel',
      description:
        'Stretchable, crack-resistant Direct-to-Film prints cured on 100% cotton and dri-fit garments.',
      downloadFilename: 'jkm-custom-dtf-apparel.jpg',
      productRef: 'Customized T-Shirts & Apparel'
    },
    {
      url: '/mug2.jpg',
      title: 'Sublimated Ceramic Coffee Mugs',
      category: 'Drinkware',
      description:
        'Full-wrap vibrant dye sublimation ceramic mugs ideal for gifts, birthdays, and events.',
      downloadFilename: 'jkm-sublimated-ceramic-mug.jpg',
      productRef: 'Customized Sublimation Mugs'
    },
    {
      url: '/Lyceum.png',
      title: 'Customized Wirebound Notebooks',
      category: 'Stationery',
      description:
        'Custom laminated softbound and hardbound double-loopwire notebooks printed in Taguig.',
      downloadFilename: 'jkm-customized-notebooks.png',
      productRef: 'Personalized Wirebound Notebooks'
    },
    {
      url: '/wallet 1.jpg',
      title: 'Custom Zippered Canvas Wallets',
      category: 'Bags & Pouches',
      description:
        'Personalized zippered canvas coin purses and giveaway pouches.',
      downloadFilename: 'jkm-canvas-zippered-wallet.jpg',
      productRef: 'Customized Canvas Wallets & Pouches'
    }
  ];

  const productLightboxItems: LightboxItem[] = useMemo(
    () =>
      filteredServices.map((s) => ({
        url: s.imageUrl,
        title: s.name,
        category: `${s.category} · Price starts at ₱${s.startsAt.toLocaleString()}`,
        description: s.description
      })),
    [filteredServices]
  );

  const galleryLightboxItems: LightboxItem[] = useMemo(
    () =>
      filteredGallery.map((g) => ({
        url: g.imageUrl,
        title: g.title,
        category: g.category,
        description: g.description
      })),
    [filteredGallery]
  );

  const portfolioLightboxItems: LightboxItem[] = useMemo(
    () =>
      filteredPortfolio.map((item) => ({
        url: item.imageUrl,
        title: item.title,
        category: `${item.category} Project`,
        description: item.description
      })),
    [filteredPortfolio]
  );

  return (
    <MotionConfig reducedMotion="user">
    <div
      id="landing-container"
      className="relative min-h-screen bg-[#F6F8FB] text-[#0F172A] font-sans flex flex-col selection:bg-[#0F172A] selection:text-white overflow-x-hidden"
    >
      <BrandWaves variant="backdrop" />

      {/* 1. EDITORIAL TOP NAVBAR */}
      <header className="fixed top-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200 shadow-xs">
        {customerView === 'home' && (
          <motion.div
            className="h-[3px] jkm-spectrum-bar origin-left"
            style={{ scaleX }}
          />
        )}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          {/* Brand Left */}
          <button
            type="button"
            onClick={() => handleNavClick('hero')}
            className="flex items-center gap-3 bg-transparent border-none text-left cursor-pointer transition-opacity hover:opacity-90 shrink-0"
            aria-label="JKM Prime Digital Prints Home"
          >
            <img
              src="/logo.png"
              alt="JKM Prime Digital Prints Logo"
              className="w-10 h-10 object-contain rounded-lg bg-white p-1 border border-slate-200 shrink-0"
              referrerPolicy="no-referrer"
            />
            <div className="leading-tight">
              <span className="font-display font-extrabold text-sm sm:text-base text-[#0F172A] tracking-tight block whitespace-nowrap">
                JKM Prime
              </span>
              <span className="text-[11px] font-mono uppercase tracking-[0.14em] text-[#0284C7] font-semibold block whitespace-nowrap">
                Digital Prints
              </span>
            </div>
          </button>

          {/* Desktop Navigation Center/Right */}
          <nav
            className="hidden lg:flex items-center gap-6"
            aria-label="Main Navigation"
          >
            {navLinks.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                className="text-sm font-semibold text-slate-600 hover:text-[#0284C7] transition-colors cursor-pointer whitespace-nowrap py-2"
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Right CTA & Mobile Drawer Trigger */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => handleNavClick('', 'dashboard')}
              className={`hidden lg:inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer min-h-[40px] whitespace-nowrap ${
                customerView === 'dashboard'
                  ? 'bg-[#FCC302] text-[#0F172A]'
                  : 'bg-[#0F172A] hover:bg-[#1E293B] text-white'
              }`}
              title="Login"
            >
              <User className="w-4 h-4 shrink-0" />
              <span>Login</span>
            </button>

            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
              className="lg:hidden inline-flex items-center justify-center w-11 h-11 rounded-lg text-[#0F172A] hover:bg-slate-100 border border-slate-200 transition-colors cursor-pointer shrink-0"
              aria-label="Toggle navigation menu"
              aria-expanded={isMobileMenuOpen}
            >
              {isMobileMenuOpen ? (
                <X className="w-5 h-5" />
              ) : (
                <Menu className="w-5 h-5" />
              )}
            </button>
          </div>
        </div>
      </header>
      <div
        className={customerView === 'home' ? 'h-[68px] shrink-0' : 'h-[65px] shrink-0'}
        aria-hidden="true"
      />

      {/* MOBILE DRAWER */}
      <AnimatePresence>
        {isMobileMenuOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsMobileMenuOpen(false)}
              className="lg:hidden fixed inset-0 top-[67px] bg-[#0F172A]/40 z-30"
              aria-hidden="true"
            />
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.16 }}
              className="lg:hidden fixed top-[67px] left-0 right-0 bg-white border-b border-slate-200 shadow-xl z-40 p-4 max-h-[calc(100vh-4.25rem)] overflow-y-auto"
            >
              <div className="space-y-1">
                {navLinks.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleNavClick(item.id)}
                      className="w-full flex items-center gap-3 px-4 py-3 min-h-[44px] rounded-xl text-sm font-semibold text-[#0F172A] hover:bg-[#F8FAFC] transition-colors text-left cursor-pointer"
                    >
                      <Icon className="w-4 h-4 text-[#0284C7] shrink-0" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="pt-3 mt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => handleNavClick('', 'dashboard')}
                  className="w-full flex items-center justify-center gap-2 py-3 px-4 min-h-[44px] rounded-xl text-sm font-semibold bg-[#FCC302] text-[#0F172A] hover:bg-[#EAB308] transition-colors cursor-pointer"
                >
                  <User className="w-4 h-4" />
                  <span>Login</span>
                </button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* MAIN CONTENT */}
      <main className="flex-1">
        {customerView === 'dashboard' ? (
          <div className="py-8 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full">
            <CustomerDashboard
              orders={orders}
              onUpdateOrders={handleUpdateOrders}
              onOpenOrderForm={() => {
                setInitialReorderItem(null);
                setIsOrderModalOpen(true);
              }}
              onOpenOrderFormWithReorder={(cartItems) => {
                if (cartItems && cartItems.length > 0) {
                  const firstItem = cartItems[0];
                  setInitialReorderItem({
                    productName: firstItem.product?.name || firstItem.productName || '',
                    quantity: firstItem.quantity,
                    notes: firstItem.notes || ''
                  });
                  setIsOrderModalOpen(true);
                }
              }}
              onBackToHome={() => setCustomerView('home')}
            />
          </div>
        ) : (
          <>
            {/* BULK ORDER ANNOUNCEMENT BAR BELOW NAVBAR */}
            <div className="relative z-20 bg-[#0F172A] text-white border-b border-slate-800">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2.5 flex flex-col sm:flex-row items-center justify-center sm:justify-between gap-2 text-center sm:text-left">
                <div className="flex items-center justify-center gap-2 text-xs sm:text-sm font-medium">
                  <Package className="w-4 h-4 text-[#FCC302] shrink-0" />
                  <span>
                    <strong className="font-bold text-[#FCC302]">
                      We accept bulk orders
                    </strong>{' '}
                    for company giveaways, shirt uniforms for businesses, corporate kits, event souvenirs, etc.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleNavClick('contact')}
                  className="inline-flex items-center gap-1 text-xs font-bold text-[#38D4FC] hover:text-white underline underline-offset-4 transition-colors cursor-pointer shrink-0"
                >
                  <span>Inquire for Bulk Quotes</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* 2. HERO SECTION */}
            <section
              id="hero"
              className="relative bg-[#F6F8FB] pt-10 pb-14 sm:pt-14 sm:pb-16 overflow-hidden"
            >
              <BrandWaves variant="hero" />
              <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
                  {/* Left Editorial Column */}
                  <motion.div
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.4, ease: 'easeOut' }}
                    className="lg:col-span-6 bg-white/95 backdrop-blur-xs border border-slate-200 rounded-3xl p-6 sm:p-8 shadow-sm space-y-6"
                  >
                    <p className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-[0.16em] text-[#0284C7] bg-[#E0F2FE] px-3 py-1 rounded-md font-semibold">
                      South Signal Village, Taguig · Home-Based Digital Printing
                    </p>

                    <h1 className="font-display font-extrabold text-3xl sm:text-4xl lg:text-5xl text-[#0F172A] tracking-tight leading-[1.12]">
                      Custom Prints Crafted for Everyday Brands &amp; Milestones.
                    </h1>

                    <p className="text-slate-600 text-base sm:text-lg leading-relaxed max-w-xl">
                      From single-piece DTF apparel, sublimated ceramic mugs, and customized umbrellas to wirebound notebooks, Sintra displays, and rush document prints — proofed digitally and produced with genuine Epson and Canon inks.
                    </p>

                    {/* Primary & Secondary CTAs */}
                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <button
                        type="button"
                        onClick={() => handleNavClick('services')}
                        className="inline-flex items-center justify-center gap-2 px-6 py-3.5 min-h-[46px] rounded-xl bg-[#0F172A] hover:bg-[#1E293B] text-white font-semibold text-sm transition-colors cursor-pointer shadow-xs"
                      >
                        <span>Explore Our Services</span>
                        <ChevronRight className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleNavClick('contact')}
                        className="inline-flex items-center justify-center gap-2 px-6 py-3.5 min-h-[46px] rounded-xl bg-[#FCC302] hover:bg-[#EAB308] text-[#0F172A] font-bold text-sm transition-colors cursor-pointer"
                      >
                        <span>Contact Us</span>
                      </button>
                    </div>

                    {/* Concise studio highlights */}
                    <div className="grid grid-cols-2 gap-x-6 gap-y-2.5 pt-3 border-t border-slate-200 text-xs sm:text-sm text-slate-700 font-medium max-w-lg">
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-[#0284C7] shrink-0" />
                        <span>Zero minimum &amp; bulk orders accepted</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-[#0284C7] shrink-0" />
                        <span>Digital layout proof before print</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-[#0284C7] shrink-0" />
                        <span>Same-day rush prints available</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-[#0284C7] shrink-0" />
                        <span>Scheduled pickup &amp; Metro Manila courier</span>
                      </div>
                    </div>
                  </motion.div>

                  {/* Right Visual Showcase Composition */}
                  <motion.div
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.45, delay: 0.08, ease: 'easeOut' }}
                    className="lg:col-span-6"
                  >
                    <div className="bg-[#0F172A] rounded-2xl p-4 sm:p-5 text-slate-200 shadow-lg border border-slate-800">
                      <div className="h-[2px] jkm-spectrum-bar rounded-full mb-3.5" />
                      <div className="grid grid-cols-12 gap-3">
                        {/* Primary feature frame */}
                        <button
                          type="button"
                          onClick={() =>
                            setLightboxState({ items: heroShowcaseItems, index: 0 })
                          }
                          className="col-span-12 sm:col-span-7 relative rounded-xl overflow-hidden bg-[#1E293B] aspect-[4/5] sm:aspect-auto sm:h-[320px] text-left group cursor-pointer"
                        >
                          <img
                            src="/tshirtcover.jpg"
                            alt="Custom DTF T-Shirts & Apparel"
                            className="w-full h-full object-cover group-hover:scale-103 transition-transform duration-300"
                            referrerPolicy="no-referrer"
                          />
                          <div className="absolute inset-x-0 bottom-0 bg-[#0F172A]/92 px-3.5 py-2.5 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-[11px] font-mono uppercase tracking-wider text-[#FCC302]">
                                Custom Apparel
                              </p>
                              <p className="text-xs sm:text-sm font-semibold text-white truncate">
                                DTF T-Shirts &amp; Uniforms
                              </p>
                            </div>
                            <Maximize2 className="w-4 h-4 text-[#38D4FC] shrink-0" />
                          </div>
                        </button>

                        {/* Stacked secondary frames */}
                        <div className="col-span-12 sm:col-span-5 grid grid-cols-2 sm:grid-cols-1 gap-3">
                          <button
                            type="button"
                            onClick={() =>
                              setLightboxState({ items: heroShowcaseItems, index: 1 })
                            }
                            className="relative rounded-xl overflow-hidden bg-[#1E293B] h-36 sm:h-[154px] text-left group cursor-pointer"
                          >
                            <img
                              src="/mug2.jpg"
                              alt="Customized Sublimation Mugs"
                              className="w-full h-full object-cover group-hover:scale-103 transition-transform duration-300"
                              referrerPolicy="no-referrer"
                            />
                            <div className="absolute inset-x-0 bottom-0 bg-[#0F172A]/90 px-3 py-2 flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-white truncate">
                                Ceramic Mugs · Starts at ₱90
                              </span>
                              <Maximize2 className="w-3.5 h-3.5 text-[#38D4FC] shrink-0" />
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              setLightboxState({ items: heroShowcaseItems, index: 2 })
                            }
                            className="relative rounded-xl overflow-hidden bg-[#1E293B] h-36 sm:h-[154px] text-left group cursor-pointer"
                          >
                            <img
                              src="/Lyceum.png"
                              alt="Personalized Wirebound Notebooks"
                              className="w-full h-full object-cover group-hover:scale-103 transition-transform duration-300"
                              referrerPolicy="no-referrer"
                            />
                            <div className="absolute inset-x-0 bottom-0 bg-[#0F172A]/90 px-3 py-2 flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-white truncate">
                                Notebooks · Starts at ₱79
                              </span>
                              <Maximize2 className="w-3.5 h-3.5 text-[#38D4FC] shrink-0" />
                            </div>
                          </button>
                        </div>
                      </div>

                      {/* Studio bar */}
                      <div className="mt-4 pt-3 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-300">
                        <span className="font-mono text-[#38D4FC]">
                          Click any preview to inspect full resolution
                        </span>
                        <button
                          type="button"
                          onClick={() => handleNavClick('gallery')}
                          className="font-semibold text-[#FCC302] hover:text-white inline-flex items-center gap-1 cursor-pointer transition-colors"
                        >
                          <span>Browse Print Samples</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </motion.div>
                </div>
              </div>
            </section>

            <BrandWaves variant="section-top" />

            {/* 3. CURATED SERVICES & STARTING PRICES */}
            <section
              id="services"
              className="relative z-10 py-16 sm:py-20 bg-white border-b border-slate-200 scroll-mt-16"
            >
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.12 }}
                  transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                  className="bg-[#F8FAFC] border border-slate-200 rounded-3xl p-6 sm:p-8 mb-8 flex flex-col md:flex-row md:items-end justify-between gap-6 shadow-xs"
                >
                  <div className="max-w-2xl">
                    <p className="text-xs font-mono uppercase tracking-[0.16em] text-[#0284C7] font-semibold mb-1">
                      Services &amp; Starting Rates
                    </p>
                    <h2 className="font-display font-bold text-2xl sm:text-3xl text-[#0F172A] tracking-tight">
                      Custom Printing Services
                    </h2>
                    <p className="text-sm text-slate-600 mt-1.5">
                      Explore our core printing lines—shirts, mugs, bags, notebooks, Sintra displays, souvenirs, IDs, documents, etc.—with starting rates. Message us for custom sizes or bulk quotes.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleNavClick('contact')}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[42px] rounded-xl bg-[#0F172A] hover:bg-[#1E293B] text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer shrink-0"
                  >
                    <MessageCircle className="w-4 h-4 text-[#FCC302]" />
                    <span>Inquire for Quotes</span>
                  </button>
                </motion.div>

                {/* Category Filter Tabs */}
                <motion.div
                  initial={{ opacity: 0, y: 14 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.15 }}
                  transition={{ duration: 0.35, ease: 'easeOut' }}
                  className="flex flex-wrap items-center gap-2 pb-6"
                >
                  {serviceCategories.map((cat) => {
                    const isSelected = selectedProductCategory === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setSelectedProductCategory(cat)}
                        className={`px-3.5 py-2 min-h-[40px] rounded-xl text-xs font-semibold transition-colors cursor-pointer border ${
                          isSelected
                            ? 'bg-[#0F172A] text-white border-[#0F172A]'
                            : 'bg-white text-[#0F172A] border-slate-200 hover:bg-[#E0F2FE]'
                        }`}
                      >
                        {cat}
                      </button>
                    );
                  })}
                </motion.div>

                {/* Curated Service Cards Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                  {filteredServices.map((service, index) => (
                    <motion.div
                      key={service.id}
                      initial={{ opacity: 0, y: 20 }}
                      whileInView={{ opacity: 1, y: 0 }}
                      viewport={{ once: true, amount: 0.1 }}
                      transition={{
                        duration: 0.4,
                        delay: Math.min(index * 0.05, 0.25),
                        ease: [0.22, 1, 0.36, 1]
                      }}
                      whileHover={{ y: -3 }}
                      className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col justify-between hover:border-[#0284C7]/60 transition-colors group shadow-xs"
                    >
                      <div>
                        <button
                          type="button"
                          onClick={() =>
                            setLightboxState({ items: productLightboxItems, index })
                          }
                          className="w-full aspect-[4/3] bg-[#F8FAFC] overflow-hidden relative block cursor-pointer border-b border-slate-200"
                          aria-label={`Preview ${service.name}`}
                        >
                          <img
                            src={service.imageUrl}
                            alt={service.name}
                            className="w-full h-full object-contain p-2 group-hover:scale-103 transition-transform duration-300"
                            referrerPolicy="no-referrer"
                            loading="lazy"
                          />
                          <span className="sr-only">Open full preview</span>
                        </button>

                        <div className="p-4 space-y-1.5">
                          <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-slate-500">
                            <span className="uppercase tracking-wider truncate">
                              {service.category}
                            </span>
                            <span className="font-bold text-[#0284C7] tabular-nums shrink-0">
                              Price starts at ₱{service.startsAt.toLocaleString()}
                            </span>
                          </div>
                          <h3 className="font-display font-bold text-[#0F172A] text-sm sm:text-base leading-snug">
                            {service.name}
                          </h3>
                          <p className="text-slate-600 text-xs leading-relaxed">
                            {service.description}
                          </p>
                        </div>
                      </div>

                      <div className="px-4 py-3 border-t border-slate-200 bg-[#F8FAFC]">
                        <button
                          type="button"
                          onClick={() =>
                            setLightboxState({ items: productLightboxItems, index })
                          }
                          className="w-full py-2 px-3 min-h-[38px] bg-[#E0F2FE] hover:bg-[#FCC302] text-[#0F172A] rounded-lg inline-flex items-center justify-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer"
                          title="Preview full image"
                          aria-label={`Preview full image for ${service.name}`}
                        >
                          <Maximize2 className="w-3.5 h-3.5" />
                          <span>Preview Sample</span>
                        </button>
                      </div>
                    </motion.div>
                  ))}
                </div>
              </div>
            </section>

            {/* 4. ORGANIZED PRODUCT GALLERY + COLOR CALIBRATION */}
            <section
              id="gallery"
              className="relative z-10 py-16 sm:py-20 bg-[#F6F8FB] border-b border-slate-200 scroll-mt-16"
            >
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.12 }}
                  transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                  className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-8"
                >
                  <div className="max-w-2xl">
                    <p className="text-xs font-mono uppercase tracking-[0.16em] text-[#0284C7] font-semibold mb-1">
                      Product Gallery
                    </p>
                    <h2 className="font-display font-bold text-2xl sm:text-3xl text-[#0F172A] tracking-tight">
                      Print Samples &amp; Project Gallery
                    </h2>
                    <p className="text-sm text-slate-600 mt-1.5">
                      Every portrait, square, and landscape sample is displayed uncropped. Click any photo to inspect full resolution with Next/Previous navigation.
                    </p>
                  </div>
                </motion.div>

                {/* Gallery Category Filter */}
                <motion.div
                  initial={{ opacity: 0, y: 14 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.15 }}
                  transition={{ duration: 0.35, ease: 'easeOut' }}
                  className="flex flex-wrap items-center gap-2 mb-8"
                >
                  {galleryCategories.map((cat) => {
                    const isSelected = selectedGalleryCategory === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setSelectedGalleryCategory(cat)}
                        className={`px-3.5 py-2 min-h-[40px] rounded-xl text-xs font-semibold transition-colors cursor-pointer border ${
                          isSelected
                            ? 'bg-[#0F172A] text-white border-[#0F172A]'
                            : 'bg-white text-[#0F172A] border-slate-200 hover:bg-[#E0F2FE]'
                        }`}
                      >
                        {cat}
                      </button>
                    );
                  })}
                </motion.div>

                {/* Gallery Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                  {filteredGallery.map((item, idx) => (
                    <motion.div
                      key={item.id}
                      initial={{ opacity: 0, y: 20 }}
                      whileInView={{ opacity: 1, y: 0 }}
                      viewport={{ once: true, amount: 0.1 }}
                      transition={{
                        duration: 0.4,
                        delay: Math.min(idx * 0.05, 0.25),
                        ease: [0.22, 1, 0.36, 1]
                      }}
                      whileHover={{ y: -3 }}
                      className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col justify-between hover:border-[#0284C7]/60 transition-colors group shadow-xs"
                    >
                      <div>
                        <button
                          type="button"
                          onClick={() =>
                            setLightboxState({ items: galleryLightboxItems, index: idx })
                          }
                          className="w-full h-64 bg-[#F8FAFC] flex items-center justify-center p-3 overflow-hidden border-b border-slate-200 cursor-pointer relative"
                          aria-label={`Open ${item.title} in image viewer`}
                        >
                          <img
                            src={item.imageUrl}
                            alt={item.title}
                            className="max-w-full max-h-full w-auto h-auto object-contain rounded-lg group-hover:scale-103 transition-transform duration-300"
                            referrerPolicy="no-referrer"
                            loading="lazy"
                          />
                        </button>

                        <div className="p-4 space-y-1">
                          <p className="text-[11px] font-mono uppercase tracking-wider text-[#0284C7]">
                            {item.category}
                          </p>
                          <h3 className="font-display font-bold text-sm text-[#0F172A] leading-snug">
                            {item.title}
                          </h3>
                          <p className="text-xs text-slate-600 leading-relaxed line-clamp-2">
                            {item.description}
                          </p>
                        </div>
                      </div>

                      <div className="px-4 py-3 border-t border-slate-200 bg-[#F8FAFC]">
                        <button
                          type="button"
                          onClick={() =>
                            setLightboxState({ items: galleryLightboxItems, index: idx })
                          }
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F172A] hover:text-[#0284C7] py-1.5 cursor-pointer transition-colors"
                        >
                          <Maximize2 className="w-3.5 h-3.5" />
                          <span>View Larger</span>
                        </button>
                      </div>
                    </motion.div>
                  ))}
                </div>

                {/* Before/After Color Calibration Comparison */}
                <motion.div
                  initial={{ opacity: 0, y: 24 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.12 }}
                  transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
                  className="mt-12 bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center shadow-xs"
                >
                  <div className="lg:col-span-5 space-y-3">
                    <p className="text-xs font-mono uppercase tracking-[0.16em] text-[#0284C7] bg-[#E0F2FE] inline-block px-2.5 py-1 rounded-md font-semibold">
                      Print Color Calibration
                    </p>
                    <h3 className="font-display font-bold text-xl sm:text-2xl text-[#0F172A]">
                      Compare Final Sublimation Output vs. Draft File
                    </h3>
                    <p className="text-sm text-slate-600 leading-relaxed">
                      Drag the divider handle left or right to inspect how calibrated ICC color profiles and controlled heat-press dwell time preserve crisp contrast and vibrant tones.
                    </p>
                  </div>
                  <div className="lg:col-span-7">
                    <BeforeAfterSlider />
                  </div>
                </motion.div>
              </div>
            </section>

            {/* 5. REAL COMPLETED PORTFOLIO PROJECTS */}
            <section
              id="portfolio"
              className="relative z-10 py-16 sm:py-20 bg-white border-b border-slate-200 scroll-mt-16"
            >
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.12 }}
                  transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                  className="bg-[#F8FAFC] border border-slate-200 rounded-3xl p-6 sm:p-8 flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10 shadow-xs"
                >
                  <div>
                    <p className="text-xs font-mono uppercase tracking-[0.16em] text-[#0284C7] font-semibold mb-1">
                      Completed Projects
                    </p>
                    <h2 className="font-display font-bold text-2xl sm:text-3xl text-[#0F172A] tracking-tight">
                      Selected Client Portfolio
                    </h2>
                    <p className="text-slate-600 text-sm mt-1 max-w-xl">
                      Actual production batches completed by JKM Prime Digital Prints for schools, clinics, businesses, and corporate teams.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {portfolioCategories.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setActivePortfolioCategory(cat)}
                        className={`px-3.5 py-2 min-h-[40px] rounded-xl text-xs font-semibold transition-colors cursor-pointer border ${
                          activePortfolioCategory === cat
                            ? 'bg-[#0F172A] text-white border-[#0F172A]'
                            : 'bg-white text-[#0F172A] border-slate-200 hover:bg-[#E0F2FE]'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                </motion.div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                  {filteredPortfolio.map((item, idx) => (
                    <motion.div
                      key={item.id}
                      initial={{ opacity: 0, y: 20 }}
                      whileInView={{ opacity: 1, y: 0 }}
                      viewport={{ once: true, amount: 0.1 }}
                      transition={{
                        duration: 0.4,
                        delay: Math.min(idx * 0.06, 0.25),
                        ease: [0.22, 1, 0.36, 1]
                      }}
                      whileHover={{ y: -3 }}
                      className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col justify-between hover:border-[#0284C7]/60 transition-colors group shadow-xs"
                    >
                      <div>
                        <button
                          type="button"
                          onClick={() =>
                            setLightboxState({ items: portfolioLightboxItems, index: idx })
                          }
                          className="w-full h-60 bg-[#F8FAFC] flex items-center justify-center p-3 overflow-hidden border-b border-slate-200 cursor-pointer"
                          aria-label={`Preview ${item.title}`}
                        >
                          <img
                            src={item.imageUrl}
                            alt={item.title}
                            className="max-w-full max-h-full w-auto h-auto object-contain rounded-lg group-hover:scale-103 transition-transform duration-300"
                            referrerPolicy="no-referrer"
                            loading="lazy"
                          />
                        </button>

                        <div className="p-5 space-y-2">
                          <p className="text-[11px] font-mono uppercase tracking-wider text-[#0284C7] font-semibold">
                            {item.category}
                          </p>
                          <h3 className="font-display font-bold text-[#0F172A] text-base leading-snug">
                            {item.title}
                          </h3>
                          <p className="text-slate-600 text-xs sm:text-sm leading-relaxed">
                            {item.description}
                          </p>
                        </div>
                      </div>

                      <div className="px-5 py-3.5 border-t border-slate-200 bg-[#F8FAFC]">
                        <button
                          type="button"
                          onClick={() =>
                            setLightboxState({ items: portfolioLightboxItems, index: idx })
                          }
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F172A] hover:text-[#0284C7] cursor-pointer transition-colors py-1"
                        >
                          <Maximize2 className="w-3.5 h-3.5" />
                          <span>Inspect Project</span>
                        </button>
                      </div>
                    </motion.div>
                  ))}
                </div>
              </div>
            </section>

            {/* 6. ABOUT US & WORKSHOP REELS */}
            <section
              id="about"
              className="relative z-10 py-16 sm:py-20 bg-[#F6F8FB] border-b border-slate-200 scroll-mt-16"
            >
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
                <motion.div
                  initial={{ opacity: 0, y: 22 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.12 }}
                  transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                  className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-10 shadow-xs space-y-4"
                >
                  <p className="text-xs font-mono uppercase tracking-[0.16em] text-[#0284C7] font-semibold">
                    About Us
                  </p>
                  <h2 className="font-display font-bold text-2xl sm:text-3xl text-[#0F172A] tracking-tight">
                    A Home-Based Printing Service Built in South Signal, Taguig
                  </h2>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-sm sm:text-base text-slate-600 leading-relaxed">
                    <p>{BUSINESS_INFO.description}</p>
                    <p>
                      Operating as a home-based printing business along GHQ Road, South Signal Village, we run calibrated Epson and Canon print systems, heat presses, loopwire binding equipment, and laminators in-house. Every custom mug, shirt, umbrella, ID photo sheet, or corporate notebook batch is personally checked for color accuracy and clean finishing before scheduled pickup or courier dispatch.
                    </p>
                  </div>
                </motion.div>

                {/* Workshop Production Reels integrated cleanly inside About */}
                <motion.div
                  initial={{ opacity: 0, y: 24 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.12 }}
                  transition={{ duration: 0.48, delay: 0.06, ease: [0.22, 1, 0.36, 1] }}
                  className="bg-[#0F172A] text-slate-200 rounded-3xl p-6 sm:p-10 border border-slate-800 shadow-lg space-y-6"
                >
                  <div className="max-w-2xl space-y-2">
                    <p className="text-xs font-mono uppercase tracking-[0.16em] text-[#FCC302] font-semibold">
                      Workshop In Action
                    </p>
                    <h3 className="font-display font-bold text-2xl sm:text-3xl text-white tracking-tight">
                      Inside Our Production Bench
                    </h3>
                    <p className="text-slate-300 text-sm sm:text-base">
                      Real mug pressing, wirebound notebook assembly, and DTF garment curing from our Facebook Reels feed.
                    </p>
                  </div>

                  <FacebookReelsSlider />
                </motion.div>
              </div>
            </section>

            {/* 7. LIVE ORDER TRACKING */}
            <section
              id="tracking"
              className="relative z-10 py-16 sm:py-20 bg-white border-b border-slate-200 scroll-mt-16"
            >
              <motion.div
                initial={{ opacity: 0, y: 22 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.1 }}
                transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8"
              >
                <div className="bg-[#F8FAFC] border border-slate-200 rounded-3xl p-6 sm:p-8 max-w-2xl mb-8 space-y-1.5 shadow-xs">
                  <p className="text-xs font-mono uppercase tracking-[0.16em] text-[#0284C7] font-semibold">
                    Order Tracking Desk
                  </p>
                  <h2 className="font-display font-bold text-2xl sm:text-3xl text-[#0F172A] tracking-tight">
                    Check Your Live Print Status
                  </h2>
                  <p className="text-slate-600 text-sm">
                    Enter your tracking number (e.g.{' '}
                    <span className="font-mono font-semibold text-[#0F172A]">
                      JKM-20260715-001
                    </span>
                    ) or customer name to view milestones, download attached files, or settle any remaining balance.
                  </p>
                </div>

                <OrderTracking orders={orders} onUpdateOrders={handleUpdateOrders} />
              </motion.div>
            </section>

            {/* 8. FREQUENTLY ASKED QUESTIONS */}
            <section
              id="faq"
              className="py-16 sm:py-20 bg-[#F6F8FB] border-b border-slate-200 scroll-mt-16"
            >
              <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
                <motion.div
                  initial={{ opacity: 0, y: 18 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.15 }}
                  transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
                  className="text-center max-w-2xl mx-auto mb-10 space-y-2"
                >
                  <p className="text-xs font-mono uppercase tracking-[0.16em] text-[#0284C7] font-semibold">
                    Information &amp; Policies
                  </p>
                  <h2 className="font-display font-bold text-2xl sm:text-3xl text-[#0F172A] tracking-tight">
                    Frequently Asked Questions
                  </h2>
                  <p className="text-slate-600 text-sm">
                    File formats, rush print availability, down payments, and delivery guidelines.
                  </p>
                </motion.div>

                <div className="space-y-3">
                  {FAQ_ITEMS.map((faq, idx) => {
                    const isOpen = openFAQId === faq.id;
                    return (
                      <motion.div
                        key={faq.id}
                        initial={{ opacity: 0, y: 14 }}
                        whileInView={{ opacity: 1, y: 0 }}
                        viewport={{ once: true, amount: 0.1 }}
                        transition={{
                          duration: 0.35,
                          delay: Math.min(idx * 0.03, 0.2),
                          ease: 'easeOut'
                        }}
                        className="bg-white border border-slate-200 rounded-xl overflow-hidden"
                      >
                        <button
                          type="button"
                          onClick={() => setOpenFAQId(isOpen ? null : faq.id)}
                          className="w-full flex items-center justify-between p-4 sm:p-5 text-left font-semibold text-[#0F172A] hover:text-[#0284C7] transition-colors cursor-pointer"
                          aria-expanded={isOpen}
                        >
                          <span className="text-sm sm:text-base pr-4">{faq.question}</span>
                          <span className="p-1.5 rounded-lg bg-[#E0F2FE] text-[#0284C7] shrink-0">
                            {isOpen ? (
                              <ChevronUp className="w-4 h-4 text-[#0284C7]" />
                            ) : (
                              <ChevronDown className="w-4 h-4" />
                            )}
                          </span>
                        </button>

                        <AnimatePresence initial={false}>
                          {isOpen && (
                            <motion.div
                              initial={{ height: 0, opacity: 0 }}
                              animate={{ height: 'auto', opacity: 1 }}
                              exit={{ height: 0, opacity: 0 }}
                              transition={{ duration: 0.16 }}
                            >
                              <div className="px-4 sm:px-5 pb-5 text-slate-600 text-xs sm:text-sm leading-relaxed border-t border-slate-200 pt-3">
                                {faq.answer}
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </motion.div>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* 9. CONTACT & LOCATION CTA SECTION */}
            <section
              id="contact"
              className="relative z-10 py-16 sm:py-20 bg-white scroll-mt-16"
            >
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
                <motion.div
                  initial={{ opacity: 0, y: 22 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.1 }}
                  transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                  className="grid grid-cols-1 lg:grid-cols-12 gap-10"
                >
                  {/* Left: Working Contact Cards + Google Map */}
                  <div className="lg:col-span-7 space-y-6">
                    <div>
                      <p className="text-xs font-mono uppercase tracking-[0.16em] text-[#0284C7] font-semibold mb-1">
                        Get In Touch
                      </p>
                      <h2 className="font-display font-bold text-2xl sm:text-3xl text-[#0F172A] tracking-tight">
                        Message or Order from JKM Prime Digital Prints
                      </h2>
                      <p className="text-slate-600 text-sm mt-1.5">
                        We operate as a home-based printing business. Message us directly for rush prints, layout questions, bulk quotes, or scheduled order pickups.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {/* Location */}
                      <a
                        href="https://maps.google.com/?q=GHQ+Road+South+Signal+Village+Taguig+City"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-4 bg-[#F8FAFC] border border-slate-200 hover:border-[#0284C7] rounded-2xl space-y-1.5 transition-colors block"
                      >
                        <div className="w-9 h-9 rounded-lg bg-[#E0F2FE] text-[#0284C7] flex items-center justify-center">
                          <MapPin className="w-4 h-4" />
                        </div>
                        <h4 className="font-bold text-[#0F172A] text-xs uppercase font-mono">
                          Pickup Address
                        </h4>
                        <p className="text-slate-600 text-xs leading-relaxed">
                          {BUSINESS_INFO.address}
                        </p>
                      </a>

                      {/* Phone */}
                      <div className="p-4 bg-[#F8FAFC] border border-slate-200 rounded-2xl space-y-1.5">
                        <div className="flex items-center justify-between">
                          <div className="w-9 h-9 rounded-lg bg-[#E0F2FE] text-[#0284C7] flex items-center justify-center">
                            <Phone className="w-4 h-4" />
                          </div>
                          <button
                            type="button"
                            onClick={() => handleCopyContact(BUSINESS_INFO.phone, 'phone')}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-[#0F172A] hover:bg-[#E0F2FE] transition-colors cursor-pointer"
                            title="Copy phone number"
                            aria-label="Copy phone number"
                          >
                            {copiedContact === 'phone' ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                        <h4 className="font-bold text-[#0F172A] text-xs uppercase font-mono">
                          Call / SMS
                        </h4>
                        <a
                          href={`tel:${BUSINESS_INFO.phone}`}
                          className="text-[#0F172A] hover:underline text-sm font-mono font-bold block"
                        >
                          {BUSINESS_INFO.phone}
                        </a>
                      </div>

                      {/* Email */}
                      <div className="p-4 bg-[#F8FAFC] border border-slate-200 rounded-2xl space-y-1.5">
                        <div className="flex items-center justify-between">
                          <div className="w-9 h-9 rounded-lg bg-[#E0F2FE] text-[#0284C7] flex items-center justify-center">
                            <Mail className="w-4 h-4" />
                          </div>
                          <button
                            type="button"
                            onClick={() => handleCopyContact(BUSINESS_INFO.email, 'email')}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-[#0F172A] hover:bg-[#E0F2FE] transition-colors cursor-pointer"
                            title="Copy email address"
                            aria-label="Copy email address"
                          >
                            {copiedContact === 'email' ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                        <h4 className="font-bold text-[#0F172A] text-xs uppercase font-mono">
                          Email Support
                        </h4>
                        <a
                          href={`mailto:${BUSINESS_INFO.email}?subject=Print%20Inquiry`}
                          className="text-[#0F172A] hover:underline text-xs font-mono font-semibold block truncate"
                        >
                          {BUSINESS_INFO.email}
                        </a>
                      </div>

                      {/* Hours */}
                      <div className="p-4 bg-[#F8FAFC] border border-slate-200 rounded-2xl space-y-1.5">
                        <div className="w-9 h-9 rounded-lg bg-[#E0F2FE] text-[#0284C7] flex items-center justify-center">
                          <Clock className="w-4 h-4" />
                        </div>
                        <h4 className="font-bold text-[#0F172A] text-xs uppercase font-mono">
                          Operating Hours
                        </h4>
                        <p className="text-slate-600 text-xs leading-relaxed">
                          {BUSINESS_INFO.hours}
                        </p>
                      </div>
                    </div>

                    {/* Google Map Embed */}
                    <div className="border border-slate-200 rounded-2xl overflow-hidden h-56 bg-white">
                      <iframe
                        title="JKM Prime Digital Prints Taguig Map"
                        src="https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3862.2472718166564!2d121.05658607590487!3d14.502072279262593!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x3397cf15c5afebdd%3A0xc31eb5c55be0cbe7!2sSouth%20Signal%2C%20Taguig%2C%20Metro%20Manila!5e0!3m2!1sen!2sph!4v1700000000000!5m2!1sen!2sph"
                        width="100%"
                        height="100%"
                        style={{ border: 0 }}
                        allowFullScreen={false}
                        loading="lazy"
                        referrerPolicy="no-referrer-when-downgrade"
                      />
                    </div>
                  </div>

                  {/* Right: Direct Studio Messaging */}
                  <div className="lg:col-span-5">
                    <div className="bg-[#F8FAFC] border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6 h-full flex flex-col justify-between">
                      <div className="space-y-4">
                        <div>
                          <p className="text-xs font-mono uppercase tracking-[0.16em] text-[#0284C7] font-semibold">
                            Direct Channels
                          </p>
                          <h3 className="font-display font-bold text-xl sm:text-2xl text-[#0F172A] mt-1">
                            Chat With Our Print Desk
                          </h3>
                          <p className="text-xs sm:text-sm text-slate-600 mt-1 leading-relaxed">
                            Send your print specifications, artwork files, or custom quote requests directly through Messenger, Email, or by logging in to your customer account.
                          </p>
                        </div>

                        <div className="p-4 rounded-xl bg-white border border-slate-200 space-y-2.5 text-xs text-slate-700">
                          <p className="font-semibold text-[#0F172A]">
                            What to include when inquiring:
                          </p>
                          <ul className="space-y-1.5">
                            <li className="flex items-start gap-2">
                              <CheckCircle2 className="w-3.5 h-3.5 text-[#0284C7] shrink-0 mt-0.5" />
                              <span>Preferred item or service (apparel, mugs, Sintra, notebooks, etc.)</span>
                            </li>
                            <li className="flex items-start gap-2">
                              <CheckCircle2 className="w-3.5 h-3.5 text-[#0284C7] shrink-0 mt-0.5" />
                              <span>Quantity, dimensions, and target pickup or delivery date</span>
                            </li>
                            <li className="flex items-start gap-2">
                              <CheckCircle2 className="w-3.5 h-3.5 text-[#0284C7] shrink-0 mt-0.5" />
                              <span>Design file or layout reference (PDF, PNG, JPG, DOCX)</span>
                            </li>
                          </ul>
                        </div>
                      </div>

                      <div className="space-y-3 pt-4 border-t border-slate-200">
                        <a
                          href={BUSINESS_INFO.messenger}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 min-h-[46px] bg-[#0F172A] hover:bg-[#1E293B] text-white font-semibold text-xs sm:text-sm rounded-xl transition-colors"
                        >
                          <MessageCircle className="w-4 h-4 text-[#FCC302]" />
                          <span>Message on Facebook Messenger</span>
                        </a>
                        <a
                          href={`mailto:${BUSINESS_INFO.email}?subject=Print%20Quote%20Inquiry`}
                          className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 min-h-[46px] bg-[#FCC302] hover:bg-[#EAB308] text-[#0F172A] font-bold text-xs sm:text-sm rounded-xl transition-colors"
                        >
                          <Send className="w-4 h-4" />
                          <span>Send Email Inquiry</span>
                        </a>
                      </div>
                    </div>
                  </div>
                </motion.div>
              </div>
            </section>

            {/* 10. FOOTER */}
            <footer className="bg-[#0F172A] text-slate-300">
              <div className="h-[3px] jkm-spectrum-bar" />
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
                <div className="grid grid-cols-1 md:grid-cols-4 gap-8 mb-8 pb-8 border-b border-slate-800">
                  {/* Brand */}
                  <div className="space-y-3 md:col-span-2">
                    <div className="flex items-center gap-3">
                      <img
                        src="/logo.png"
                        alt="JKM Prime Digital Prints Logo"
                        className="w-9 h-9 object-contain rounded-lg bg-white p-1"
                        referrerPolicy="no-referrer"
                      />
                      <div>
                        <span className="font-display font-extrabold text-base text-white tracking-tight block">
                          JKM Prime Digital Prints
                        </span>
                        <span className="text-[11px] font-mono text-[#FCC302]">
                          {BUSINESS_INFO.tagline}
                        </span>
                      </div>
                    </div>
                    <p className="text-slate-400 text-xs sm:text-sm leading-relaxed max-w-md">
                      {BUSINESS_INFO.description}
                    </p>
                  </div>

                  {/* Navigation */}
                  <div className="space-y-3">
                    <h4 className="font-bold text-xs uppercase font-mono text-[#FCC302] tracking-wider">
                      Explore
                    </h4>
                    <ul className="space-y-2 text-xs sm:text-sm">
                      {navLinks.map((item) => (
                        <li key={item.id}>
                          <button
                            type="button"
                            onClick={() => handleNavClick(item.id)}
                            className="hover:text-white transition-colors cursor-pointer"
                          >
                            {item.label}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Contact & Social */}
                  <div className="space-y-3">
                    <h4 className="font-bold text-xs uppercase font-mono text-[#FCC302] tracking-wider">
                      Connect
                    </h4>
                    <div className="flex flex-col gap-2 text-xs sm:text-sm">
                      <a
                        href={BUSINESS_INFO.messenger}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="hover:text-white transition-colors inline-flex items-center gap-1.5"
                      >
                        <span>Facebook Messenger</span>
                        <ExternalLink className="w-3.5 h-3.5 text-[#38D4FC]" />
                      </a>
                      <a
                        href={BUSINESS_INFO.facebook}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="hover:text-white transition-colors inline-flex items-center gap-1.5"
                      >
                        <span>Facebook Page</span>
                        <ExternalLink className="w-3.5 h-3.5 text-[#38D4FC]" />
                      </a>
                      <a
                        href={BUSINESS_INFO.instagram}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="hover:text-white transition-colors inline-flex items-center gap-1.5"
                      >
                        <span>Instagram</span>
                        <ExternalLink className="w-3.5 h-3.5 text-[#38D4FC]" />
                      </a>
                      <a
                        href={`tel:${BUSINESS_INFO.phone}`}
                        className="hover:text-white transition-colors font-mono text-xs pt-1"
                      >
                        {BUSINESS_INFO.phone}
                      </a>
                      <a
                        href={`mailto:${BUSINESS_INFO.email}`}
                        className="hover:text-white transition-colors font-mono text-xs truncate"
                      >
                        {BUSINESS_INFO.email}
                      </a>
                    </div>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row justify-between items-center gap-3 text-xs text-slate-400">
                  <span>
                    &copy; {new Date().getFullYear()} JKM Prime Digital Prints. All rights reserved.
                  </span>
                  <span className="font-mono text-[11px] text-[#38D4FC]">
                    {BUSINESS_INFO.address}
                  </span>
                </div>
              </div>
            </footer>
          </>
        )}
      </main>

      {/* UNIFIED LIGHTBOX VIEWER (Prev/Next + Keyboard + Touch; no downloads or order buttons on public landing page) */}
      <ImageLightbox
        items={lightboxState?.items || []}
        currentIndex={lightboxState ? lightboxState.index : null}
        onClose={() => setLightboxState(null)}
        onNavigate={(index) =>
          setLightboxState((prev) => (prev ? { ...prev, index } : null))
        }
        allowDownload={false}
      />

      {/* LIVE CHAT */}
      <LiveChatWidget />

      {/* ORDER FORM MODAL ONLY AVAILABLE INSIDE CUSTOMER PORTAL */}
      {customerView === 'dashboard' && (
        <OrderFormModal
          isOpen={isOrderModalOpen}
          onClose={() => setIsOrderModalOpen(false)}
          initialReorderItem={initialReorderItem}
        />
      )}
    </div>
    </MotionConfig>
  );
};
