import type { TrafficSource } from './traffic-attribution';
import { analyticsTarget } from './analytics/input.ts';

export function analyticsPath(value: unknown): string | null {
  return analyticsTarget(value)?.path ?? null;
}

export function analyticsDays(value: string | null): 7 | 30 | 90 | null {
  if (value === null) return 30;
  return value === '7' || value === '30' || value === '90' ? Number(value) as 7 | 30 | 90 : null;
}

export interface TrafficSummary {
  days: number;
  since: string | null;
  totals: { views: number; sessions: number; profile_views: number; product_views: number };
  daily: { day: string; views: number; sessions: number }[];
  pages: { path: string; views: number }[];
}

export interface CustomerJourney {
  sessions: number;
  catalog: number;
  profiles: number;
  products: number;
  contacts: number;
  clicks: number;
  requests: number;
  saved: number;
}

export interface DetailedTrafficReport extends TrafficSummary {
  journey?: CustomerJourney;
  journey_sources?: (CustomerJourney & { entry_source: TrafficSource })[];
  environment: string;
  day: string;
  timezone: string;
  hourly: { hour: number; views: number }[];
  sources: { source: TrafficSource; views: number; sessions: number; phone: number; whatsapp: number }[];
  actions: { phone: number; whatsapp: number };
  business: { projects_created: number | null; projects_completed: number | null; requests: number | null; messages: number | null };
  recent: { path: string; kind: 'view' | 'phone' | 'whatsapp' | 'email' | 'website' | 'enquiry'; source: TrafficSource; occurred_at: string }[];
}
