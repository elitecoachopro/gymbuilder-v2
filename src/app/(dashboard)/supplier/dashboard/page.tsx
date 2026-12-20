'use client';
import PromotionCheckout from '@/components/PromotionCheckout';

import Modal from '@/components/Modal';
import TrafficCounters from '@/components/TrafficCounters';
import SupplierPublicContactEmail from '@/components/SupplierPublicContactEmail';
import SuperPricePromotion, { SuperPriceRequest } from '@/components/SuperPricePromotion';
import type { PromotionAvailability } from '@/lib/promotions';
import { loginHref } from '@/lib/journeys';
import { logoutClient } from '@/lib/logout-client';
import { useSearchParams } from 'next/navigation';
import { useUiText } from '@/i18n/useUiText';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Package, TrendingUp, Plus, BarChart3, Megaphone, Star, LogOut, X, CheckCircle2, Crown, Zap, Mail, Phone, PackagePlus, Inbox, Send, Loader2, MessageSquare, ImagePlus, Trash2, Camera, ArrowUpRight, ArrowDownRight, Minus, ChevronDown, ChevronUp } from 'lucide-react';
import { useState, useEffect } from 'react';
import RequestChat from '@/components/RequestChat';
import NotificationBell from '@/components/NotificationBell';
import { useClientTranslations } from '@/i18n/client';

interface SupplierData {
  id: string;
  companyName: string;
  businessType?: string;
  serviceCount?: number;
  contactEmail: string | null;
  status: string;
  plan: string;
  planExpiresAt: string | null;
}

interface StatsData {
  totalProducts: number;
  activeProducts: number;
  totalContactRequests: number;
  contactRequestsThisMonth: number;
  reviewCount: number;
  avgRating: string;
}

interface Product {
  id: string;
  name: string;
  category: string;
  price_eur: number;
  status: string;
  images: string[];
  created_at: string;
}

interface ContactRequest {
  id: string;
  client_name: string;
  client_email: string;
  client_phone: string | null;
  message: string;
  product_id: string | null;
  status: string;
  created_at: string;
}

interface ProductAnalytics {
  product_id: string; product_name: string; product_image: string | null; price_eur: number; status: string;
  views_total: number; views_current_month: number; views_previous_month: number; views_change_percent: number | null;
  requests_total: number; requests_current_month: number; requests_previous_month: number; requests_change_percent: number | null;
}


export default function SupplierDashboard() {
  const ui = useUiText();
  const router = useRouter();
  const { t, locale } = useClientTranslations('supplierDashboard');
  const [toast, setToast] = useState('');
  const [logoutLoading, setLogoutLoading] = useState(false);
  const [showContactModal, setShowContactModal] = useState(false);
  const [contactType, setContactType] = useState<'oferta' | 'weekly' | 'super'>('oferta');
  const [slots, setSlots] = useState<PromotionAvailability | null>(null);
  const [slotsLoading, setSlotsLoading] = useState(true);

  // Reply states
  const [replyingTo, setReplyingTo] = useState<string | null>(null);
  const [replyMessage, setReplyMessage] = useState('');
  const [replySending, setReplySending] = useState(false);
  const [highlightedRequestId, setHighlightedRequestId] = useState<string | null>(null);

  // Chat states
  const searchParams = useSearchParams();
  const [openChat, setOpenChat] = useState<string | null>(searchParams?.get('chat') || null);
  useEffect(() => { setOpenChat(searchParams?.get('chat') || null); }, [searchParams]);

  // Analytics states
  const [analyticsData, setAnalyticsData] = useState<ProductAnalytics[]>([]);
  const [analyticsLoading, setAnalyticsLoading] = useState(true);

  // Gallery states
  const [galleryImages, setGalleryImages] = useState<{id: string; image_url: string; caption: string; created_at: string}[]>([]);
  const [galleryLoading, setGalleryLoading] = useState(false);
  const [galleryUploading, setGalleryUploading] = useState(false);
  const [galleryCaption, setGalleryCaption] = useState('');

  // Real data states
  const [loading, setLoading] = useState(true);
  const [supplier, setSupplier] = useState<SupplierData | null>(null);
  const [stats, setStats] = useState<StatsData | null>(null);
  const [recentProducts, setRecentProducts] = useState<Product[]>([]);
  const [recentRequests, setRecentRequests] = useState<ContactRequest[]>([]);
  const [error, setError] = useState('');

  const serviceOnly = supplier?.businessType === 'service';

  // Sidebar links (inside component to use t())
  const sidebarLinks = [
    { href: '/supplier/dashboard', label: t('sidebar.dashboard'), icon: BarChart3, active: true },
    { href: null, label: ui('Mesaje și cereri'), icon: MessageSquare, active: false, scrollTo: 'cereri' },
    { href: '/supplier/services', label: locale === 'en' ? 'Service and maintenance' : 'Service și mentenanță', icon: PackagePlus, active: false },
    { href: '/supplier/products', label: t('sidebar.myProducts'), icon: Package, active: false },
    { href: null, label: t('sidebar.analytics'), icon: TrendingUp, active: false, scrollTo: 'analytics' },
    { href: null, label: t('sidebar.gallery'), icon: Camera, active: false, scrollTo: 'gallery' },
    { href: null, label: t('sidebar.promotions'), icon: Megaphone, active: false, scrollTo: 'promotions' },
  ].filter(link => !serviceOnly || (link.href !== '/supplier/products' && link.scrollTo !== 'promotions'));

  useEffect(() => {
    const controller = new AbortController();
    async function fetchDashboardData() {
      try {
        const res = await fetch(`/api/supplier/dashboard?chat=${encodeURIComponent(searchParams?.get('chat') || '')}`, { signal: controller.signal });
        if (controller.signal.aborted) return;
        if (res.status === 401) {
          router.push(loginHref(`/supplier/dashboard${searchParams?.get('chat') ? `?chat=${encodeURIComponent(searchParams.get('chat')!)}` : ''}`));
          return;
        }
        if (res.status === 404) {
          setError(t('errors.noProfile'));
          if (!controller.signal.aborted) setLoading(false);
          return;
        }
        if (!res.ok) {
          setError(t('errors.loadError'));
          if (!controller.signal.aborted) setLoading(false);
          return;
        }
        const data = await res.json();
        if (controller.signal.aborted) return;
        setSupplier(data.supplier);
        setStats(data.stats);
        setRecentProducts(data.recentProducts || []);
        setRecentRequests(data.recentRequests || []);
      } catch {
        if (!controller.signal.aborted) setError(t('errors.connectionError'));
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    fetchDashboardData();
    return () => controller.abort();
  }, [router, t, searchParams]);

  // Handle hash-based navigation for notification deep linking
  useEffect(() => {
    function handleHash() {
      const hash = window.location.hash;
      if (hash.startsWith('#cereri')) {
        // Extract request ID from hash like #cereri-uuid
        const reqId = hash.replace('#cereri-', '').replace('#cereri', '');
        if (reqId && reqId.length > 10) {
          setHighlightedRequestId(reqId);
          // Scroll to the specific request after data loads
          setTimeout(() => {
            const el = document.getElementById(`request-${reqId}`);
            if (el) {
              el.scrollIntoView({ behavior: 'smooth', block: 'center' });
              el.classList.add('ring-2', 'ring-gold-400');
              setTimeout(() => el.classList.remove('ring-2', 'ring-gold-400'), 3000);
            }
          }, 800);
        } else {
          // Just scroll to cereri section
          setTimeout(() => {
            const el = document.getElementById('cereri');
            if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }, 500);
        }
      }
    }
    handleHash();
    window.addEventListener('hashchange', handleHash);
    return () => window.removeEventListener('hashchange', handleHash);
  }, []);

  useEffect(() => {
    async function fetchSlots() {
      try {
        const res = await fetch('/api/promotions');
        if (res.ok) {
          const data = await res.json();
          setSlots(data.slots || null);
        }
      } catch {
        // Silently fail
      } finally {
        setSlotsLoading(false);
      }
    }
    fetchSlots();
  }, []);

  // Gallery functions
  const fetchGallery = async () => {
    setGalleryLoading(true);
    try {
      const res = await fetch('/api/supplier/gallery');
      if (res.ok) {
        const data = await res.json();
        setGalleryImages(data.images || []);
      }
    } catch {} finally { setGalleryLoading(false); }
  };

  useEffect(() => { fetchGallery(); }, []);

  // Fetch analytics
  useEffect(() => {
    async function fetchAnalytics() {
      try {
        const res = await fetch('/api/supplier/analytics');
        if (res.ok) {
          const data = await res.json();
          setAnalyticsData(data.analytics || []);
        }
      } catch {} finally { setAnalyticsLoading(false); }
    }
    fetchAnalytics();
  }, []);

  const handleGalleryUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    if (!file) return;
    if (galleryImages.length >= 10) { showToast(t('gallery.limitReached')); return; }
    setGalleryUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('caption', galleryCaption);
      const res = await fetch('/api/supplier/gallery', { method: 'POST', body: formData });
      if (res.ok) {
        const data = await res.json();
        setGalleryImages(prev => [data.image, ...prev]);
        setGalleryCaption('');
        showToast(t('gallery.imageAdded'));
      } else {
        const err = await res.json();
        showToast(err.error || t('gallery.uploadError'));
      }
    } catch { showToast(t('gallery.uploadError')); }
    finally { setGalleryUploading(false); }
  };

  const handleGalleryDelete = async (imageId: string) => {
    if (!confirm(t('gallery.deleteConfirm'))) return;
    try {
      const res = await fetch(`/api/supplier/gallery?id=${imageId}`, { method: 'DELETE' });
      if (res.ok) {
        setGalleryImages(prev => prev.filter(img => img.id !== imageId));
        showToast(t('gallery.imageDeleted'));
      }
    } catch { showToast(t('gallery.deleteError')); }
  };

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3000);
  };

  const handleLogout = async () => {
    setLogoutLoading(true);
    try {
      await logoutClient();
      router.push('/login');
    } catch { window.alert(ui('Deconectarea nu a reușit. Încearcă din nou.')); } finally { setLogoutLoading(false); }
  };

  const openContactModal = (type: 'oferta' | 'weekly' | 'super') => {
    setContactType(type);
    setShowContactModal(true);
  };

  const contactTitle = contactType === 'super' ? t('promotions.modalReserveSuper') : contactType === 'oferta' ? t('promotions.modalReserveOferta') : t('promotions.modalReserveWeekly');
  const contactDescription = contactType === 'super' ? t('promotions.modalSuperDesc') : contactType === 'oferta' ? t('promotions.modalOfertaDesc') : t('promotions.modalWeeklyDesc');

  const dateLocale = locale === 'en' ? 'en-GB' : 'ro-RO';

  // Loading state
  if (loading) {
    return (
      <main className="min-h-screen bg-anthracite-950 flex items-center justify-center">
        <div className="text-center">
          <div className="w-10 h-10 border-2 border-gold-400 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <p className="text-anthracite-400 text-sm">{t('loading')}</p>
        </div>
      </main>
    );
  }

  // Error state
  if (error) {
    return (
      <main className="min-h-screen bg-anthracite-950 flex items-center justify-center px-4">
        <div className="text-center max-w-md">
          <div className="w-16 h-16 bg-red-500/10 rounded-full flex items-center justify-center mx-auto mb-4">
            <X className="w-8 h-8 text-red-400" />
          </div>
          <h2 className="text-xl font-bold text-white mb-2">{t('errors.title')}</h2>
          <p className="text-anthracite-400 mb-6">{ui(error)}</p>
          <Link href="/" className="btn-primary">{t('errors.backHome')}</Link>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-anthracite-950">
      {/* Toast */}
      {toast && (
        <div className="fixed top-4 right-4 z-50 bg-anthracite-800 border border-gold-400/30 text-gold-400 px-4 py-3 rounded-lg shadow-lg text-sm animate-fade-in">
          {ui(toast)}
        </div>
      )}

      {/* Contact Modal */}
      {showContactModal && (
        <Modal onClose={() => setShowContactModal(false)} label={ui("Contact")}>
          <div className="bg-anthracite-900 border border-anthracite-700 rounded-2xl p-8 max-w-md w-full relative">
            <button aria-label={ui("Închide")}
              onClick={() => setShowContactModal(false)}
              className="absolute top-4 right-4 text-anthracite-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="text-center mb-6">
              <div className="w-14 h-14 bg-gold-400/10 rounded-xl flex items-center justify-center mx-auto mb-4">
                {contactType === 'oferta' ? <Crown className="w-7 h-7 text-gold-400" /> : <Zap className="w-7 h-7 text-gold-400" />}
              </div>
              <h3 className="text-xl font-bold text-white">
                {ui(contactTitle)}
              </h3>
              <p className="text-anthracite-400 text-sm mt-2">
                {ui(contactDescription)}
              </p>
            </div>

            <div className="space-y-4">
              {contactType === 'super' ? <SuperPriceRequest /> : <>
              <a
                href={`mailto:contact@gymbuilder.app?subject=${encodeURIComponent(contactTitle)}&body=${encodeURIComponent(contactDescription)}`}
                className="flex items-center gap-3 w-full px-4 py-3 bg-gold-400/10 border border-gold-400/30 rounded-xl text-gold-400 hover:bg-gold-400/20 transition-colors"
              >
                <Mail className="w-5 h-5" />
                <div className="text-left">
                  <p className="text-sm font-medium">{t('promotions.email')}</p>
                  <p className="text-xs text-anthracite-400">contact@gymbuilder.app</p>
                </div>
              </a>

              </>}

              <a
                href="tel:+40743891218"
                className="flex items-center gap-3 w-full px-4 py-3 bg-anthracite-800 border border-anthracite-700 rounded-xl text-white hover:border-gold-400/30 transition-colors"
              >
                <Phone className="w-5 h-5 text-gold-400" />
                <div className="text-left">
                  <p className="text-sm font-medium">{t('promotions.phone')}</p>
                  <p className="text-xs text-anthracite-400">{t('promotions.phoneHours')}</p>
                </div>
              </a>
            </div>

            <p className="text-xs text-anthracite-500 text-center mt-6">
              {t('promotions.paymentNote')}
            </p>
          </div>
        </Modal>
      )}

      {/* Sidebar */}
      <aside className="fixed left-0 top-[var(--app-header-height)] bottom-0 w-64 bg-anthracite-900 border-r border-anthracite-800 p-6 hidden lg:block overflow-y-auto">

        <nav className="space-y-1">
          {sidebarLinks.map((link) => (
            link.href ? (
              <Link
                key={link.label}
                href={link.href}
                className={`flex items-center gap-3 px-4 py-2.5 rounded-lg text-sm ${
                  link.active
                    ? 'bg-gold-400/10 text-gold-400 font-medium'
                    : 'text-anthracite-300 hover:text-white hover:bg-anthracite-800'
                }`}
              >
                <link.icon className="w-4 h-4" /> {link.label}
              </Link>
            ) : (
              <button
                key={link.label}
                onClick={() => {
                  if (link.scrollTo) {
                    document.getElementById(link.scrollTo)?.scrollIntoView({ behavior: 'smooth' });
                  }
                }}
                className="flex items-center gap-3 px-4 py-2.5 rounded-lg text-anthracite-300 hover:text-white hover:bg-anthracite-800 text-sm w-full text-left"
              >
                <link.icon className="w-4 h-4" /> {link.label}
              </button>
            )
          ))}
        </nav>

        <div className="mt-6">
          <div className="bg-gold-400/5 border border-gold-400/20 rounded-xl p-4">
            <p className="text-xs text-gold-400 font-medium mb-1">
              {t('sidebar.plan')}: {ui(supplier?.plan === 'free' ? t('sidebar.planFree') : supplier?.plan === 'professional' ? t('sidebar.planProfessional') : supplier?.plan || t('sidebar.planFree'))}
            </p>
            <p className="text-xs text-anthracite-400">
              {serviceOnly ? `${supplier?.serviceCount || 0} ${locale === 'en' ? 'services' : 'servicii'}` : <>{stats?.activeProducts || 0} {t('sidebar.activeProducts')}</>}
            </p>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="lg:ml-64 p-8">
        <div className="max-w-6xl mx-auto">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
            <div>
              <h1 className="text-2xl font-bold text-white">{t('sidebar.dashboard')}</h1>
              <p className="text-anthracite-400 text-sm mt-1">
                {supplier?.companyName || t('supplier')} &middot;{ui(' ')}
                <span className={`${supplier?.status === 'approved' ? 'text-emerald-400' : supplier?.status === 'pending' ? 'text-yellow-400' : 'text-red-400'}`}>
                  {ui(supplier?.status === 'approved' ? t('status.approved') : supplier?.status === 'pending' ? t('status.pending') : t('status.rejected'))}
                </span>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <NotificationBell />
              <a href="#cereri" className="btn-primary min-h-12 inline-flex items-center gap-2">
                <MessageSquare className="w-5 h-5" aria-hidden="true" /> {ui('Mesaje și cereri')}
              </a>
              <Link href={serviceOnly ? '/supplier/services' : '/supplier/products/new'} className="btn-primary min-h-12 flex items-center gap-2">
                <Plus className="w-4 h-4" /> {serviceOnly ? (locale === 'en' ? 'Edit my services' : 'Editează serviciile mele') : t('products.addProduct')}
              </Link>
              <button
                onClick={handleLogout}
                disabled={logoutLoading}
                className="flex items-center gap-2 px-4 py-2 rounded-lg border border-anthracite-700 text-anthracite-300 hover:text-red-400 hover:border-red-400/30 text-sm font-medium transition-colors disabled:opacity-50"
              >
                <LogOut className="w-4 h-4" />
                {ui(logoutLoading ? t('loggingOut') : 'Logout')}
              </button>
            </div>
          </div>

          {recentRequests.length > 0 ? (
            <div id="cereri" className="card mb-8 scroll-mt-24 border-gold-400/30">
              <h3 className="font-semibold text-white mb-4">{ui('Mesaje și cereri de ofertă')}</h3>
              <p className="text-sm text-anthracite-300 mb-4">{ui('Deschide conversația unei cereri pentru a discuta cu clientul. Mesajele se actualizează automat.')}</p>
              <div className="space-y-3">
                {[...recentRequests].sort((a, b) => {
                  const isNewA = a.status === 'sent' || a.status === 'viewed' ? 0 : 1;
                  const isNewB = b.status === 'sent' || b.status === 'viewed' ? 0 : 1;
                  if (isNewA !== isNewB) return isNewA - isNewB;
                  return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
                }).map((req) => (
                  <div key={req.id} id={`request-${req.id}`} className={`p-4 rounded-xl transition-all duration-300 ${req.status === 'sent' ? 'bg-red-500/5 border border-red-500/20' : req.status === 'replied' || req.status === 'completed' ? 'bg-anthracite-800/50 border border-emerald-500/20' : 'bg-anthracite-800/50 border border-anthracite-700'} ${highlightedRequestId === req.id ? 'ring-2 ring-gold-400 ring-offset-2 ring-offset-anthracite-950' : ''}`}>
                    <div className="flex items-start gap-3">
                      <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${req.status === 'sent' ? 'bg-red-500/10' : 'bg-gold-400/10'}`}>
                        <Mail className={`w-4 h-4 ${req.status === 'sent' ? 'text-red-400' : 'text-gold-400'}`} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between flex-wrap gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="text-sm font-medium text-white">{req.client_name}</p>
                            <a href={`mailto:${req.client_email}`} className="text-xs text-gold-400 hover:underline">{req.client_email}</a>
                            {req.client_phone && (
                              <span className="text-xs text-anthracite-400 flex items-center gap-1"><Phone className="w-3 h-3" />{req.client_phone}</span>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            {req.status === 'sent' && (
                              <span className="text-xs bg-red-500/20 text-red-400 border border-red-500/30 px-2 py-0.5 rounded-full font-semibold animate-pulse">{t('requests.statusNew')}</span>
                            )}
                            {req.status === 'viewed' && (
                              <span className="text-xs bg-blue-500/10 text-blue-400 border border-blue-500/30 px-2 py-0.5 rounded-full">{t('requests.statusViewed')}</span>
                            )}
                            {(req.status === 'replied' || req.status === 'completed') && (
                              <span className="text-xs bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 px-2 py-0.5 rounded-full">{t('requests.statusReplied')}</span>
                            )}
                            <span className="text-xs text-anthracite-500">
                              {ui(new Date(req.created_at).toLocaleDateString(dateLocale))}
                            </span>
                          </div>
                        </div>
                        <p className="text-xs text-anthracite-500 mt-1">
                          {new Date(req.created_at).toLocaleString(dateLocale, { timeZone: 'Europe/Bucharest', hour: '2-digit', minute: '2-digit', day: '2-digit', month: 'short', year: 'numeric' })}
                        </p>
                        {req.product_id && (
                          <p className="text-xs text-blue-400 mt-1 flex items-center gap-1">
                            <Package className="w-3 h-3" /> {ui("Produs solicitat (ID: ")}{ui(req.product_id.substring(0, 8))}...)
                          </p>
                        )}
                        {req.message && (
                          <div className="mt-3 p-3 bg-anthracite-900/50 rounded-lg border border-anthracite-700/50">
                            <p className="text-sm text-anthracite-200 whitespace-pre-wrap">{req.message}</p>
                          </div>
                        )}
                        {req.status !== 'replied' && req.status !== 'completed' && (
                          <button
                            onClick={() => setReplyingTo(replyingTo === req.id ? null : req.id)}
                            className="mt-2 text-xs text-gold-400 hover:text-gold-300 flex items-center gap-1 transition-colors"
                          >
                            <MessageSquare className="w-3 h-3" /> {t('requests.reply')}
                          </button>
                        )}
                      </div>
                    </div>
                    {replyingTo === req.id && (
                      <div className="mt-3 ml-11">
                        <textarea
                          className="w-full bg-anthracite-900 border border-anthracite-600 rounded-lg px-3 py-2 text-sm text-white placeholder:text-anthracite-500 focus:outline-none focus:border-gold-400 resize-none"
                          rows={3}
                          placeholder={ui(t('requests.replyPlaceholder'))}
                          value={replyMessage}
                          onChange={(e) => setReplyMessage(e.target.value)}
                          disabled={replySending}
                        />
                        <div className="flex items-center gap-2 mt-2">
                          <button
                            onClick={async () => {
                              if (!replyMessage.trim()) return;
                              setReplySending(true);
                              try {
                                const res = await fetch('/api/contact/reply', {
                                  method: 'POST',
                                  headers: { 'Content-Type': 'application/json' },
                                  body: JSON.stringify({ requestId: req.id, replyMessage: replyMessage.trim() }),
                                });
                                const data = await res.json();
                                if (res.ok) {
                                  setToast(t(data.emailSent ? 'requests.replySent' : 'requests.replyRecordedNoEmail'));
                                  setReplyingTo(null);
                                  setReplyMessage('');
                                  setRecentRequests(prev => prev.map(r => r.id === req.id ? { ...r, status: 'replied' } : r));
                                } else {
                                  setToast(data.error || t('requests.replyError'));
                                }
                              } catch {
                                setToast(t('requests.networkError'));
                              } finally {
                                setReplySending(false);
                              }
                            }}
                            disabled={replySending || !replyMessage.trim()}
                            className="bg-gold-400 text-anthracite-950 text-xs font-bold px-3 py-1.5 rounded-lg hover:bg-gold-300 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1"
                          >
                            {replySending ? <Loader2 className="w-3 h-3 animate-spin" /> : <Send className="w-3 h-3" />}
                            {t('requests.send')}
                          </button>
                          <button
                            onClick={() => { setReplyingTo(null); setReplyMessage(''); }}
                            className="text-xs text-anthracite-400 hover:text-white transition-colors"
                          >
                            {t('requests.cancel')}
                          </button>
                        </div>
                      </div>
                    )}
                    {/* Chat toggle */}
                    <div className="mt-4">
                      <button
                        onClick={() => setOpenChat(openChat === req.id ? null : req.id)}
                        aria-expanded={openChat === req.id}
                        aria-controls={`conversation-${req.id}`}
                        className="min-h-12 w-full sm:w-auto px-4 py-3 rounded-lg border border-gold-400/50 bg-gold-400/10 text-gold-400 font-semibold flex items-center justify-center gap-2 hover:bg-gold-400/20 transition-colors"
                      >
                        <MessageSquare className="w-3 h-3" />
                        {ui(openChat === req.id ? t('chat.hideConversation') : t('chat.openConversation'))}
                        {openChat === req.id ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                      </button>
                      {openChat === req.id && (
                        <div id={`conversation-${req.id}`}><RequestChat requestId={req.id} userRole="supplier" /></div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <section id="cereri" className="card mb-8 scroll-mt-24">
              <h2 className="font-semibold text-white">{ui('Mesaje și cereri de ofertă')}</h2>
              <p className="mt-2 text-sm text-anthracite-300">{ui('Nu ai primit încă cereri de ofertă. Conversațiile cu clienții vor apărea aici.')}</p>
            </section>
          )}



          {/* Stats */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
            <div className="card">
              <div className="flex items-center justify-between mb-3">
                <div className="w-10 h-10 bg-gold-400/10 rounded-lg flex items-center justify-center">
                  <Package className="w-5 h-5 text-gold-400" />
                </div>
              </div>
              <div className="text-2xl font-bold text-white">{serviceOnly ? supplier?.serviceCount || 0 : stats?.activeProducts || 0}</div>
              <div className="text-xs text-anthracite-400 mt-1">{serviceOnly ? (locale === 'en' ? 'Services offered' : 'Servicii oferite') : t('stats.activeProducts')}</div>
            </div>

            <div className="card">
              <div className="flex items-center justify-between mb-3">
                <div className="w-10 h-10 bg-gold-400/10 rounded-lg flex items-center justify-center">
                  <TrendingUp className="w-5 h-5 text-gold-400" />
                </div>
              </div>
              <div className="text-2xl font-bold text-white">{stats?.contactRequestsThisMonth || 0}</div>
              <div className="text-xs text-anthracite-400 mt-1">{t('stats.requestsThisMonth')}</div>
            </div>

            <div className="card">
              <div className="flex items-center justify-between mb-3">
                <div className="w-10 h-10 bg-gold-400/10 rounded-lg flex items-center justify-center">
                  <Inbox className="w-5 h-5 text-gold-400" />
                </div>
              </div>
              <div className="text-2xl font-bold text-white">{stats?.totalContactRequests || 0}</div>
              <div className="text-xs text-anthracite-400 mt-1">{t('stats.totalRequests')}</div>
            </div>

            <div className="card">
              <div className="flex items-center justify-between mb-3">
                <div className="w-10 h-10 bg-gold-400/10 rounded-lg flex items-center justify-center">
                  <Star className="w-5 h-5 text-gold-400" />
                </div>
              </div>
              <div className="text-2xl font-bold text-white">
                {ui(stats?.reviewCount ? `${stats.avgRating}` : '—')}
              </div>
              <div className="text-xs text-anthracite-400 mt-1">
                {t('stats.avgRating')} {ui(stats?.reviewCount ? `(${stats.reviewCount} ${t('stats.reviews')})` : `(0 ${t('stats.reviews')})`)}
              </div>
            </div>
          </div>

          {/* Products Section */}
          {!serviceOnly && <div className="card mb-8">
            <div className="flex flex-wrap gap-2 items-center justify-between mb-4">
              <h3 className="font-semibold text-white">{t('products.title')}</h3>
              <Link href="/supplier/products/new" className="text-sm text-gold-400 hover:text-gold-300">
                + {t('products.addProduct')}
              </Link>
            </div>

            {recentProducts.length === 0 ? (
              /* Empty State */
              <div className="text-center py-12">
                <div className="w-16 h-16 bg-gold-400/10 rounded-2xl flex items-center justify-center mx-auto mb-4">
                  <PackagePlus className="w-8 h-8 text-gold-400" />
                </div>
                <h4 className="text-lg font-semibold text-white mb-2">{t('products.emptyTitle')}</h4>
                <p className="text-anthracite-400 text-sm mb-6 max-w-sm mx-auto">
                  {t('products.emptyDescription')}
                </p>
                <Link href="/supplier/products/new" className="btn-primary inline-flex items-center gap-2">
                  <Plus className="w-4 h-4" /> {t('products.addFirstProduct')}
                </Link>
              </div>
            ) : (
              /* Products Table */
              <div>
                <table className="block w-full md:table">
                  <thead className="hidden md:table-header-group">
                    <tr className="border-b border-anthracite-700">
                      <th className="text-left text-xs font-medium text-anthracite-400 pb-3">{t('products.tableProduct')}</th>
                      <th className="text-left text-xs font-medium text-anthracite-400 pb-3">{t('products.tableCategory')}</th>
                      <th className="text-left text-xs font-medium text-anthracite-400 pb-3">{t('products.tablePrice')}</th>
                      <th className="text-left text-xs font-medium text-anthracite-400 pb-3">{t('products.tableStatus')}</th>
                      <th className="text-left text-xs font-medium text-anthracite-400 pb-3">{t('products.tableAdded')}</th>
                    </tr>
                  </thead>
                  <tbody className="block md:table-row-group divide-y divide-anthracite-800">
                    {recentProducts.map((product) => (
                      <tr key={product.id} className="grid gap-1 py-3 md:table-row hover:bg-anthracite-800/50">
                        <td className="min-w-0 [overflow-wrap:anywhere] md:py-3 md:pr-3 text-sm text-white font-medium">{product.name}</td>
                        <td className="flex flex-wrap items-center justify-between gap-1 text-sm md:table-cell md:py-3 md:pr-2 text-anthracite-300 capitalize"><span className="md:hidden text-xs font-normal text-anthracite-300">{t('products.tableCategory')}</span>{ui(product.category)}</td>
                        <td className="flex flex-wrap items-center justify-between gap-1 text-sm md:table-cell md:py-3 md:pr-2 text-gold-400 font-medium"><span className="md:hidden text-xs font-normal text-anthracite-300">{t('products.tablePrice')}</span>&euro;{Number(product.price_eur).toLocaleString()}</td>
                        <td className="flex flex-wrap items-center justify-between gap-1 text-sm md:table-cell md:py-3 md:pr-2"><span className="md:hidden text-xs font-normal text-anthracite-300">{t('products.tableStatus')}</span>
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
                            product.status === 'active' ? 'bg-emerald-500/10 text-emerald-400' :
                            product.status === 'featured' ? 'bg-gold-400/10 text-gold-400' :
                            'bg-anthracite-700 text-anthracite-400'
                          }`}>
                            {ui(product.status === 'active' ? t('products.statusActive') : product.status === 'featured' ? t('products.statusFeatured') : t('products.statusInactive'))}
                          </span>
                        </td>
                        <td className="flex flex-wrap items-center justify-between gap-1 text-sm md:table-cell md:py-3 md:pr-2 text-anthracite-400"><span className="md:hidden text-xs font-normal text-anthracite-300">{t('products.tableAdded')}</span>
                          {ui(new Date(product.created_at).toLocaleDateString(dateLocale))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>}

          {/* Recent Contact Requests */}

          {/* Analytics Section */}
          <div id="analytics" className="mb-8 scroll-mt-[calc(var(--app-header-height)+1rem)]">
            <TrafficCounters audience="supplier" />
            {!serviceOnly && <>
            <div className="flex items-center gap-3 mb-5">
              <BarChart3 className="w-5 h-5 text-gold-400" />
              <h2 className="text-xl font-bold text-white">{t('analytics.title')}</h2>
            </div>

            <p className="mb-4 text-xs leading-relaxed text-anthracite-300">
              {locale === 'en' ? 'Lifetime totals and monthly comparisons are independent of the report period above.' : 'Totalurile de la publicare și comparațiile lunare sunt independente de perioada selectată mai sus.'}
            </p>
            {analyticsLoading ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="w-6 h-6 animate-spin text-gold-400" />
              </div>
            ) : analyticsData.length === 0 ? (
              <div className="bg-anthracite-800/50 rounded-xl p-6 text-center">
                <BarChart3 className="w-10 h-10 text-anthracite-600 mx-auto mb-2" />
                <p className="text-sm text-anthracite-400">{t('analytics.noData')}</p>
                <p className="text-xs text-anthracite-300 mt-1">{t('analytics.noDataHint')}</p>
              </div>
            ) : (
              <div className="bg-anthracite-800/50 border border-anthracite-700 rounded-xl">
                <div>
                {/* Table header */}
                <div className="hidden md:grid grid-cols-12 gap-2 px-4 py-3 border-b border-anthracite-700 text-xs font-medium text-anthracite-400 uppercase tracking-wider">
                  <div className="col-span-4">{t('analytics.product')}</div>
                  <div className="col-span-2 text-center">{t('analytics.views')}</div>
                  <div className="col-span-2 text-center">{t('analytics.requests')}</div>
                  <div className="col-span-2 text-center">{t('analytics.viewsVsLastMonth')}</div>
                  <div className="col-span-2 text-center">{t('analytics.requestsVsLastMonth')}</div>
                </div>
                {/* Table rows */}
                {analyticsData.map((item) => (
                  <div key={item.product_id} className="grid grid-cols-2 md:grid-cols-12 gap-3 md:gap-2 px-3 md:px-4 py-4 border-b border-anthracite-700/50 last:border-b-0 items-center hover:bg-anthracite-800/80 transition-colors">
                    <div className="col-span-2 md:col-span-4 flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-lg bg-anthracite-700 flex-shrink-0 overflow-hidden flex items-center justify-center">
                        {item.product_image ? (
                          <img src={item.product_image} alt={item.product_name} className="w-full h-full object-cover" />
                        ) : (
                          <Package className="w-4 h-4 text-anthracite-300" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm text-white font-medium [overflow-wrap:anywhere]">{item.product_name}</p>
                        <p className="text-xs text-anthracite-300">&euro;{Number(item.price_eur).toLocaleString()}</p>
                      </div>
                    </div>
                    <div className="min-w-0 md:col-span-2 text-center [overflow-wrap:anywhere]">
                      <p className="mb-1 text-xs text-anthracite-300 md:hidden">{t('analytics.views')}</p>
                      <span className="text-sm font-semibold text-white">{item.views_total}</span>
                      <p className="text-xs text-anthracite-300">{item.views_current_month} {t('analytics.thisMonth')}</p>
                    </div>
                    <div className="min-w-0 md:col-span-2 text-center [overflow-wrap:anywhere]">
                      <p className="mb-1 text-xs text-anthracite-300 md:hidden">{t('analytics.requests')}</p>
                      <span className="text-sm font-semibold text-white">{item.requests_total}</span>
                      <p className="text-xs text-anthracite-300">{item.requests_current_month} {t('analytics.thisMonth')}</p>
                    </div>
                    <div className="min-w-0 md:col-span-2 text-center [overflow-wrap:anywhere]">
                      <p className="mb-1 text-xs text-anthracite-300 md:hidden">{t('analytics.viewsVsLastMonth')}</p>
                      {item.views_change_percent === null ? (
                        <span className="inline-flex items-center gap-1 text-xs text-anthracite-300"><Minus className="w-3 h-3" /> N/A</span>
                      ) : item.views_change_percent > 0 ? (
                        <span className="inline-flex items-center gap-1 text-xs text-emerald-400 font-medium"><ArrowUpRight className="w-3 h-3" /> +{item.views_change_percent}%</span>
                      ) : item.views_change_percent < 0 ? (
                        <span className="inline-flex items-center gap-1 text-xs text-red-400 font-medium"><ArrowDownRight className="w-3 h-3" /> {item.views_change_percent}%</span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs text-anthracite-400"><Minus className="w-3 h-3" /> 0%</span>
                      )}
                    </div>
                    <div className="min-w-0 md:col-span-2 text-center [overflow-wrap:anywhere]">
                      <p className="mb-1 text-xs text-anthracite-300 md:hidden">{t('analytics.requestsVsLastMonth')}</p>
                      {item.requests_change_percent === null ? (
                        <span className="inline-flex items-center gap-1 text-xs text-anthracite-300"><Minus className="w-3 h-3" /> N/A</span>
                      ) : item.requests_change_percent > 0 ? (
                        <span className="inline-flex items-center gap-1 text-xs text-emerald-400 font-medium"><ArrowUpRight className="w-3 h-3" /> +{item.requests_change_percent}%</span>
                      ) : item.requests_change_percent < 0 ? (
                        <span className="inline-flex items-center gap-1 text-xs text-red-400 font-medium"><ArrowDownRight className="w-3 h-3" /> {item.requests_change_percent}%</span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs text-anthracite-400"><Minus className="w-3 h-3" /> 0%</span>
                      )}
                    </div>
                  </div>
                ))}
                </div>
              </div>
            )}
            </>}
          </div>

          {/* Galerie Foto Section */}
          <div id="gallery" className="mb-8">
            <div className="flex items-center justify-between mb-5">
              <div className="flex items-center gap-3">
                <Camera className="w-5 h-5 text-gold-400" />
                <h2 className="text-xl font-bold text-white">{t('gallery.title')}</h2>
                <span className="text-sm text-anthracite-400">({galleryImages.length}/10)</span>
              </div>
              {galleryImages.length < 10 && (
                <label className="relative cursor-pointer min-h-11 flex items-center gap-2 px-3 py-2 bg-gold-500/10 border border-gold-500/30 rounded-lg text-gold-400 text-sm hover:bg-gold-500/20 transition-colors">
                  <ImagePlus className="w-4 h-4" />
                  {ui(galleryUploading ? t('gallery.uploading') : t('gallery.addImage'))}
                  <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" aria-label={t('gallery.addImage')} className="absolute inset-0 w-full h-full opacity-0 cursor-pointer focus:opacity-10" onChange={handleGalleryUpload} disabled={galleryUploading} />
                </label>
              )}
            </div>

            {galleryLoading ? (
              <div className="flex items-center justify-center py-8"><Loader2 className="w-5 h-5 animate-spin text-anthracite-400" /></div>
            ) : galleryImages.length === 0 ? (
              <div className="bg-anthracite-800/50 rounded-xl p-8 text-center">
                <Camera className="w-10 h-10 text-anthracite-600 mx-auto mb-2" />
                <p className="text-anthracite-400 mb-1">{t('gallery.emptyTitle')}</p>
                <p className="text-anthracite-500 text-sm">{t('gallery.emptyDescription')}</p>
              </div>
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
                {galleryImages.map((img) => (
                  <div key={img.id} className="relative group rounded-lg overflow-hidden border border-anthracite-700 aspect-square">
                    <img src={img.image_url} alt={img.caption || 'Galerie'} className="w-full h-full object-cover" />
                    <div className="absolute top-1 right-1 flex items-center justify-center">
                      <button aria-label={ui("Șterge imaginea")} onClick={() => handleGalleryDelete(img.id)} className="min-h-11 min-w-11 flex items-center justify-center bg-red-500/80 rounded-full text-white hover:bg-red-600 transition-colors">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    {img.caption && (
                      <div className="absolute bottom-0 left-0 right-0 bg-black/70 px-2 py-1">
                        <p className="text-xs text-white truncate">{img.caption}</p>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Promovează-te Section */}
          {!serviceOnly && <div id="promotions" className="mb-8">
            <PromotionCheckout />
            <div className="flex items-center gap-3 mb-5">
              <Megaphone className="w-5 h-5 text-gold-400" />
              <h2 className="text-xl font-bold text-white">{t('promotions.title')}</h2>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
              <SuperPricePromotion onRequest={() => openContactModal('super')} />
              {/* Oferta Zilei Card */}
              <div className="bg-gradient-to-br from-gold-400/5 to-anthracite-900 border border-gold-400/30 rounded-2xl p-6 relative overflow-hidden">
                <div className="absolute top-0 right-0 w-32 h-32 bg-gold-400/5 rounded-full -translate-y-1/2 translate-x-1/2" />
                
                <div className="relative">
                  <div className="flex items-center gap-2 mb-3">
                    <Crown className="w-5 h-5 text-gold-400" />
                    <span className="text-xs font-semibold text-gold-400 uppercase tracking-wider">{t('promotions.premium')}</span>
                  </div>

                  <h3 className="text-lg font-bold text-white mb-1">{t('promotions.ofertaZilei')}</h3>
                  <p className="text-anthracite-400 text-sm mb-4">{t('promotions.ofertaDescription')}</p>

                  <div className="flex items-baseline gap-1 mb-4">
                    <span className="text-3xl font-bold text-gold-400">{t('promotions.ofertaPrice')}</span>
                    <span className="text-anthracite-400 text-sm">{t('promotions.ofertaPriceUnit')}</span>
                  </div>

                  <ul className="space-y-2 mb-5">
                    <li className="flex items-center gap-2 text-sm text-anthracite-200">
                      <CheckCircle2 className="w-4 h-4 text-gold-400 shrink-0" />
                      {t('promotions.ofertaFeature1')}
                    </li>
                    <li className="flex items-center gap-2 text-sm text-anthracite-200">
                      <CheckCircle2 className="w-4 h-4 text-gold-400 shrink-0" />
                      {t('promotions.ofertaFeature2')}
                    </li>
                    <li className="flex items-center gap-2 text-sm text-anthracite-200">
                      <CheckCircle2 className="w-4 h-4 text-gold-400 shrink-0" />
                      {t('promotions.ofertaFeature3')}
                    </li>
                    <li className="flex items-center gap-2 text-sm text-anthracite-200">
                      <CheckCircle2 className="w-4 h-4 text-gold-400 shrink-0" />
                      {t('promotions.ofertaFeature4')}
                    </li>
                  </ul>

                  {/* Available slots indicator */}
                  <div className="flex items-center justify-between mb-4 bg-anthracite-900/60 rounded-lg px-3 py-2">
                    <span className="text-xs text-anthracite-400">{t('promotions.slotsAvailable')}</span>
                    {slotsLoading ? (
                      <span className="text-xs text-anthracite-500">{t('promotions.slotsChecking')}</span>
                    ) : (
                      <span className={`text-sm font-bold ${
                        (slots?.ofertaZilei.available ?? 0) > 0 ? 'text-emerald-400' : 'text-red-400'
                      }`}>
                        {slots ? `${slots.ofertaZilei.available} / ${slots.ofertaZilei.total}` : t('promotions.availabilityUnknown')}
                      </span>
                    )}
                  </div>

                  <button
                    onClick={() => openContactModal('oferta')}
                    className="w-full py-3 bg-gold-400 text-anthracite-950 font-semibold rounded-xl hover:bg-gold-300 transition-colors text-sm"
                  >
                    {t('promotions.reserveOferta')}
                  </button>
                </div>
              </div>

              <div className="bg-anthracite-900 border border-anthracite-700 rounded-2xl p-6 relative overflow-hidden">
                <div className="absolute top-0 right-0 w-32 h-32 bg-gold-400/3 rounded-full -translate-y-1/2 translate-x-1/2" />
                
                <div className="relative">
                  <div className="flex items-center gap-2 mb-3">
                    <Zap className="w-5 h-5 text-gold-400" />
                    <span className="text-xs font-semibold text-anthracite-300 uppercase tracking-wider">{t('promotions.promotion')}</span>
                  </div>

                  <h3 className="text-lg font-bold text-white mb-1">{t('promotions.weeklyOffers')}</h3>
                  <p className="text-anthracite-400 text-sm mb-4">{t('promotions.weeklyDescription')}</p>

                  <div className="flex items-baseline gap-1 mb-4">
                    <span className="text-3xl font-bold text-gold-400">{t('promotions.weeklyPrice')}</span>
                    <span className="text-anthracite-400 text-sm">{t('promotions.weeklyPriceUnit')}</span>
                  </div>

                  <ul className="space-y-2 mb-5">
                    <li className="flex items-center gap-2 text-sm text-anthracite-200">
                      <CheckCircle2 className="w-4 h-4 text-gold-400 shrink-0" />
                      {t('promotions.weeklyFeature1')}
                    </li>
                    <li className="flex items-center gap-2 text-sm text-anthracite-200">
                      <CheckCircle2 className="w-4 h-4 text-gold-400 shrink-0" />
                      {t('promotions.weeklyFeature2')}
                    </li>
                    <li className="flex items-center gap-2 text-sm text-anthracite-200">
                      <CheckCircle2 className="w-4 h-4 text-gold-400 shrink-0" />
                      {t('promotions.weeklyFeature3')}
                    </li>
                    <li className="flex items-center gap-2 text-sm text-anthracite-200">
                      <CheckCircle2 className="w-4 h-4 text-gold-400 shrink-0" />
                      {t('promotions.weeklyFeature4')}
                    </li>
                  </ul>

                  <p className="mb-4 rounded-lg bg-anthracite-800/60 px-3 py-3 text-sm text-anthracite-200">
                    {slotsLoading ? t('promotions.slotsChecking') : slots ? `${slots.oferteleSaptamanii.occupied} ${t('promotions.weeklyActive')}` : t('promotions.availabilityUnknown')}
                  </p>

                  <button
                    onClick={() => openContactModal('weekly')}
                    className="w-full py-3 bg-anthracite-800 border border-gold-400/30 text-gold-400 font-semibold rounded-xl hover:bg-gold-400/10 transition-colors text-sm"
                  >
                    {t('promotions.reserveWeekly')}
                  </button>
                </div>
              </div>
            </div>
          </div>}
        </div>

        {/* Setări Cont */}
        <section className="mt-10 bg-anthracite-900 border border-anthracite-800 rounded-2xl p-6">
          <h3 className="text-lg font-bold text-white mb-4">{t('settings.title')}</h3>
          <SupplierPublicContactEmail initialEmail={supplier?.contactEmail ?? null} />
          <div className="border border-red-500/20 bg-red-500/5 rounded-xl p-5">
            <h4 className="text-sm font-semibold text-red-400 mb-2">{t('settings.deleteAccount')}</h4>
            <p className="text-anthracite-400 text-xs leading-relaxed mb-4">
              {t('settings.deleteDescription')}
            </p>
            <button
              onClick={async () => {
                if (!confirm(t('settings.deleteConfirm'))) return;
                const reason = prompt(t('settings.deleteReason')) || '';
                try {
                  const res = await fetch('/api/account/delete-request', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ reason }),
                  });
                  const data = await res.json();
                  if (res.ok) {
                    alert(data.message || t('settings.deleteSuccess'));
                  } else {
                    alert(data.error || t('settings.deleteError'));
                  }
                } catch {
                  alert(t('errors.connectionError'));
                }
              }}
              className="px-4 py-2 text-sm font-medium text-red-400 border border-red-500/30 rounded-lg hover:bg-red-500/10 transition-colors"
            >
              {t('settings.deleteButton')}
            </button>
            <Link href="/delete-account" className="mt-3 flex min-h-11 items-center text-sm text-gold-400 underline">{ui('Șterge contul Gym Builder')}</Link>
          </div>
        </section>
      </div>
    </main>
  );
}

