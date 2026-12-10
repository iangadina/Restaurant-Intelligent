import type { City, LeadStatus, RestaurantCategory, ScoreResult } from '@/types';

export interface StatusMeta {
  label: LeadStatus;
  hex: string;
  soft: string;
  text: string;
  dot: string;
  ring: string;
  description: string;
}

export const STATUS_META: Record<LeadStatus, StatusMeta> = {
  New: {
    label: 'New',
    hex: '#0ea5e9',
    soft: 'bg-sky-50',
    text: 'text-sky-700',
    dot: 'bg-sky-500',
    ring: 'ring-sky-200',
    description: 'Just discovered, not yet contacted',
  },
  Contacted: {
    label: 'Contacted',
    hex: '#6366f1',
    soft: 'bg-indigo-50',
    text: 'text-indigo-700',
    dot: 'bg-indigo-500',
    ring: 'ring-indigo-200',
    description: 'First outreach has been made',
  },
  Interested: {
    label: 'Interested',
    hex: '#f59e0b',
    soft: 'bg-amber-50',
    text: 'text-amber-700',
    dot: 'bg-amber-500',
    ring: 'ring-amber-200',
    description: 'Shown interest in a demo or quote',
  },
  'Follow-up': {
    label: 'Follow-up',
    hex: '#f97316',
    soft: 'bg-orange-50',
    text: 'text-orange-700',
    dot: 'bg-orange-500',
    ring: 'ring-orange-200',
    description: 'Awaiting a decision or callback',
  },
  Converted: {
    label: 'Converted',
    hex: '#10b981',
    soft: 'bg-emerald-50',
    text: 'text-emerald-700',
    dot: 'bg-emerald-500',
    ring: 'ring-emerald-200',
    description: 'Signed up for the POS platform',
  },
  Rejected: {
    label: 'Rejected',
    hex: '#94a3b8',
    soft: 'bg-slate-100',
    text: 'text-slate-600',
    dot: 'bg-slate-400',
    ring: 'ring-slate-200',
    description: 'Not a fit or lost to a competitor',
  },
};

export const STATUS_ORDER: LeadStatus[] = [
  'New',
  'Contacted',
  'Interested',
  'Follow-up',
  'Converted',
  'Rejected',
];

export const CATEGORY_META: Record<RestaurantCategory, { hex: string; soft: string; text: string }> = {
  Kenyan: { hex: '#16a34a', soft: 'bg-green-50', text: 'text-green-700' },
  Swahili: { hex: '#0d9488', soft: 'bg-teal-50', text: 'text-teal-700' },
  Seafood: { hex: '#0284c7', soft: 'bg-sky-50', text: 'text-sky-700' },
  Steakhouse: { hex: '#b91c1c', soft: 'bg-red-50', text: 'text-red-700' },
  Cafe: { hex: '#a16207', soft: 'bg-yellow-50', text: 'text-yellow-700' },
  'Asian Fusion': { hex: '#c026d3', soft: 'bg-fuchsia-50', text: 'text-fuchsia-700' },
  'Middle Eastern': { hex: '#ca8a04', soft: 'bg-amber-50', text: 'text-amber-700' },
  Continental: { hex: '#4f46e5', soft: 'bg-indigo-50', text: 'text-indigo-700' },
  Grill: { hex: '#ea580c', soft: 'bg-orange-50', text: 'text-orange-700' },
  'Bar & Grill': { hex: '#9333ea', soft: 'bg-purple-50', text: 'text-purple-700' },
  Bistro: { hex: '#0891b2', soft: 'bg-cyan-50', text: 'text-cyan-700' },
  Pizzeria: { hex: '#dc2626', soft: 'bg-red-50', text: 'text-red-700' },
  'Fast Food': { hex: '#d97706', soft: 'bg-amber-50', text: 'text-amber-700' },
  Lounge: { hex: '#7c3aed', soft: 'bg-violet-50', text: 'text-violet-700' },
  'Farm-to-table': { hex: '#65a30d', soft: 'bg-lime-50', text: 'text-lime-700' },
  Family: { hex: '#db2777', soft: 'bg-pink-50', text: 'text-pink-700' },
};

export const CITY_COORDS: Record<City, { lat: number; lng: number; zoom: number }> = {
  Nairobi: { lat: -1.2864, lng: 36.8172, zoom: 12 },
  Mombasa: { lat: -4.0435, lng: 39.6682, zoom: 12 },
  Kisumu: { lat: -0.0917, lng: 34.768, zoom: 12 },
  Nakuru: { lat: -0.3031, lng: 36.08, zoom: 12 },
  Eldoret: { lat: 0.5143, lng: 35.2698, zoom: 12 },
};

export const KENYA_CENTER = { lat: -0.7, lng: 37.2, zoom: 6 };

export const SCORE_TIERS: Record<ScoreResult['tier'], { hex: string; soft: string; text: string; label: string }> = {
  'High Potential': {
    hex: '#10b981',
    soft: 'bg-emerald-50',
    text: 'text-emerald-700',
    label: 'High Potential',
  },
  'Medium Potential': {
    hex: '#f59e0b',
    soft: 'bg-amber-50',
    text: 'text-amber-700',
    label: 'Medium Potential',
  },
  'Low Potential': {
    hex: '#94a3b8',
    soft: 'bg-slate-100',
    text: 'text-slate-600',
    label: 'Low Potential',
  },
};

export const CHART_COLORS = ['#ef8210', '#0ea5e9', '#8b5cf6', '#10b981', '#f43f5e', '#f59e0b', '#14b8a6', '#64748b'];

export const PAGE_META: Record<string, { title: string; subtitle: string }> = {
  '/': { title: 'Overview', subtitle: 'Your restaurant pipeline at a glance' },
  '/discover': { title: 'Discover Restaurants', subtitle: 'Find high-potential venues across Kenya' },
  '/leads': { title: 'Leads', subtitle: 'Manage every restaurant conversation' },
  '/pipeline': { title: 'Sales Pipeline', subtitle: 'Move deals from discovery to signed' },
  '/map': { title: 'Map Explorer', subtitle: 'Explore the market geographically' },
  '/analytics': { title: 'Analytics', subtitle: 'Understand what is driving growth' },
  '/settings': { title: 'Settings', subtitle: 'Workspace, scoring and data preferences' },
};
