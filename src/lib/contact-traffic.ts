import { trafficSources, type TrafficSource } from './traffic-attribution.ts';

// A missing consent or blocked storage must never prevent an enquiry.
export function contactTraffic() {
  try {
    if (localStorage.getItem('gymbuilder_cookie_consent') !== 'all') return {};
    const session_id = sessionStorage.getItem('gb_session_id');
    const source = sessionStorage.getItem('gb_analytics_source') as TrafficSource | null;
    if (session_id && source && trafficSources.includes(source)) {
      return { traffic: { consent: 'all', session_id, source } };
    }
  } catch { /* No analytics. */ }
  return {};
}
