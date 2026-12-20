'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { getCookieConsent } from '@/components/CookieConsent';
import { analyticsPath } from '@/lib/analytics';
import { trafficContact, trafficSession, trafficSource } from '@/lib/traffic-attribution';

export default function PageViewTracker() {
  const pathname = usePathname();
  const firstPage = useRef(true);
  const currentView = useRef<{ path: string; id: string } | null>(null);
  useEffect(() => {
    const path = analyticsPath(pathname);
    if (!path) { currentView.current = null; return; }
    function record(kind: 'view' | 'phone' | 'whatsapp' | 'email' | 'website' = 'view', target = path) {
      try {
        if (getCookieConsent() !== 'all') {
          sessionStorage.removeItem('gb_session_id');
          sessionStorage.removeItem('gb_analytics_source');
          currentView.current = null;
          return;
        }
        const incoming = trafficSource(location.search, document.referrer, location.origin);
        const { session, source } = trafficSession(sessionStorage, incoming, firstPage.current);
        firstPage.current = false;
        if (!currentView.current || currentView.current.path !== path) currentView.current = { path: path!, id: crypto.randomUUID() };
        const eventId = kind === 'view' ? currentView.current.id : crypto.randomUUID();
        void fetch('/api/analytics/events', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ path: target, session_id: session, consent: 'all', source, kind, event_id: eventId }),
          keepalive: true,
        }).catch(() => {});
      } catch { /* Storage blocked: leave analytics disabled. */ }
    }
    function consentGranted() { record(); }
    function consentChanged(event: StorageEvent) {
      if (event.key === 'gymbuilder_cookie_consent' || event.key === null) record();
    }
    function contactClicked(event: MouseEvent) {
      if (event.defaultPrevented || !(event.target instanceof Element)) return;
      const anchor = event.target.closest<HTMLAnchorElement>('a[href]');
      if (!anchor) return;
      const tag = anchor.dataset.contactKind;
      const kind = tag === 'email' || tag === 'website' ? tag : trafficContact(anchor.href);
      const target = analyticsPath(anchor.closest<HTMLElement>('[data-contact-path]')?.dataset.contactPath);
      if (kind) record(kind, target ?? path);
    }
    record();
    window.addEventListener('cookie-consent-changed', consentGranted);
    window.addEventListener('storage', consentChanged);
    document.addEventListener('click', contactClicked);
    return () => {
      window.removeEventListener('cookie-consent-changed', consentGranted);
      window.removeEventListener('storage', consentChanged);
      document.removeEventListener('click', contactClicked);
    };
  }, [pathname]);
  return null;
}
