import { randomUUID } from 'node:crypto';
import { CITY_AREAS, SWEEP_BRANDS, SWEEP_CATEGORIES, areaFromAddress } from '../data/discoveryAreas';
import { config } from '../config/env';
import type { City, Restaurant } from '../types';
import { mapSerpApiRestaurant, searchSerpApiLocal } from './serpApiService';
import { storeDiscoveredRestaurants, type DiscoveryPersistence } from './discoveryStore';

export type SweepStatus = 'running' | 'done' | 'error';

export interface DiscoverySweepStep {
  kind: 'area' | 'category' | 'brand';
  label: string;
  query: string;
  pages: number;
  discoveryArea: string;
}

export interface DiscoverySweepSummary {
  id: string;
  city: City;
  status: SweepStatus;
  totalSteps: number;
  completedSteps: number;
  current: string;
  searches: number;
  uniqueVenues: number;
  areasCovered: number;
  categoriesChecked: number;
  brandsChecked: number;
  newCount?: number;
  existingCount?: number;
  checkedAt?: string;
  startedAt: string;
  finishedAt?: string;
  warnings: string[];
  error?: string;
}

interface SweepJob extends DiscoverySweepSummary {
  steps: DiscoverySweepStep[];
  restaurants: Map<string, Restaurant>;
  persistence?: DiscoveryPersistence;
}

const jobs = new Map<string, SweepJob>();
const runningByCity = new Map<City, string>();
const JOB_TTL_MS = 2 * 60 * 60 * 1000;
const MAX_JOBS = 20;

/** Builds the complete area/category/brand query plan for one city. */
export function buildSweepSteps(
  city: City,
  pagesPerArea = config.sweepPagesPerArea,
): DiscoverySweepStep[] {
  const areas = CITY_AREAS[city].map<DiscoverySweepStep>((area) => ({
    kind: 'area',
    label: area,
    query: `restaurants in ${area}, ${city}, Kenya`,
    pages: pagesPerArea,
    discoveryArea: area,
  }));

  const categories = SWEEP_CATEGORIES.map<DiscoverySweepStep>((category) => ({
    kind: 'category',
    label: `${category} · city-wide`,
    query: `${category} in ${city}, Kenya`,
    pages: pagesPerArea,
    discoveryArea: 'City-wide',
  }));

  const brands = SWEEP_BRANDS.map<DiscoverySweepStep>((brand) => ({
    kind: 'brand',
    label: brand,
    query: `${brand} ${city}`,
    pages: 1,
    discoveryArea: 'City-wide',
  }));

  return [...areas, ...categories, ...brands];
}

function toSummary(job: SweepJob): DiscoverySweepSummary {
  return {
    id: job.id,
    city: job.city,
    status: job.status,
    totalSteps: job.totalSteps,
    completedSteps: job.completedSteps,
    current: job.current,
    searches: job.searches,
    uniqueVenues: job.uniqueVenues,
    areasCovered: job.areasCovered,
    categoriesChecked: job.categoriesChecked,
    brandsChecked: job.brandsChecked,
    newCount: job.newCount,
    existingCount: job.existingCount,
    checkedAt: job.checkedAt,
    startedAt: job.startedAt,
    finishedAt: job.finishedAt,
    warnings: job.warnings,
    error: job.error,
  };
}

function cleanupJobs(): void {
  const now = Date.now();
  for (const [id, job] of jobs) {
    if (job.status !== 'running' && job.finishedAt && now - Date.parse(job.finishedAt) > JOB_TTL_MS) {
      jobs.delete(id);
    }
  }
  if (jobs.size <= MAX_JOBS) return;
  // Prune the oldest finished jobs first; never drop a sweep that is running.
  const finished = [...jobs.entries()]
    .filter(([, job]) => job.status !== 'running')
    .sort((a, b) => Date.parse(a[1].startedAt) - Date.parse(b[1].startedAt));
  for (const [id] of finished) {
    if (jobs.size <= MAX_JOBS) break;
    jobs.delete(id);
  }
}

/** Starts a full-city sweep, or returns the one already running for that city. */
export function startDiscoverySweep(city: City): DiscoverySweepSummary {
  cleanupJobs();

  const runningId = runningByCity.get(city);
  if (runningId) {
    const running = jobs.get(runningId);
    if (running?.status === 'running') return toSummary(running);
  }

  const steps = buildSweepSteps(city);
  const job: SweepJob = {
    id: randomUUID(),
    city,
    status: 'running',
    totalSteps: steps.length,
    completedSteps: 0,
    current: steps[0]?.label ?? 'Starting',
    searches: 0,
    uniqueVenues: 0,
    areasCovered: 0,
    categoriesChecked: 0,
    brandsChecked: 0,
    startedAt: new Date().toISOString(),
    warnings: [],
    steps,
    restaurants: new Map(),
  };

  jobs.set(job.id, job);
  runningByCity.set(city, job.id);
  void runSweep(job).catch((error: unknown) => {
    job.status = 'error';
    job.error = error instanceof Error ? error.message : 'Discovery sweep failed.';
    job.finishedAt = new Date().toISOString();
    runningByCity.delete(city);
  });

  return toSummary(job);
}

export function getDiscoverySweep(id: string): DiscoverySweepSummary | null {
  const job = jobs.get(id);
  return job ? toSummary(job) : null;
}

async function runSweep(job: SweepJob): Promise<void> {
  try {
    await runPool(job.steps, config.sweepConcurrency, async (step) => {
      job.current = step.kind === 'area' ? `Scanning ${step.label}` : `Checking ${step.label}`;
      try {
        const results = await searchStep(step);
        job.searches += Math.min(step.pages, Math.max(1, Math.ceil(results.length / 20)));

        for (const result of results) {
          const restaurant = mapSerpApiRestaurant(result, job.city);
          if (!restaurant) continue;

          if (step.kind === 'area') {
            restaurant.discoveryArea = step.discoveryArea;
            if (!restaurant.area) restaurant.area = step.discoveryArea;
          } else {
            restaurant.discoveryArea = restaurant.discoveryArea ?? step.discoveryArea;
            if (!restaurant.area) restaurant.area = areaFromAddress(restaurant.address) || 'City-wide';
          }

          const existing = job.restaurants.get(restaurant.id);
          if (existing) {
            // Keep the neighbourhood discovered by an area step rather than
            // downgrading it to a city-wide category hit.
            if (existing.discoveryArea === 'City-wide' && step.kind === 'area') {
              existing.discoveryArea = step.discoveryArea;
            }
            existing.rating = Math.max(existing.rating, restaurant.rating);
            existing.reviewCount = Math.max(existing.reviewCount, restaurant.reviewCount);
            existing.phone = existing.phone ?? restaurant.phone;
            existing.website = existing.website ?? restaurant.website;
            existing.area = existing.area || restaurant.area;
          } else {
            job.restaurants.set(restaurant.id, restaurant);
          }
        }

        if (step.kind === 'area') job.areasCovered += 1;
        if (step.kind === 'category') job.categoriesChecked += 1;
        if (step.kind === 'brand') job.brandsChecked += 1;
      } catch (error) {
        const message = error instanceof Error ? error.message : 'query failed';
        job.warnings.push(`${step.label}: ${message.slice(0, 180)}`);
      }

      job.completedSteps += 1;
      job.uniqueVenues = job.restaurants.size;
    });

    const restaurants = [...job.restaurants.values()];
    job.persistence = await storeDiscoveredRestaurants(restaurants);
    job.newCount = job.persistence.newCount;
    job.existingCount = job.persistence.existingCount;
    job.checkedAt = job.persistence.checkedAt;
    job.status = 'done';
    job.current = `Finished ${job.city}`;
  } catch (error) {
    job.status = 'error';
    job.error = error instanceof Error ? error.message : 'Discovery sweep failed.';
  } finally {
    job.warnings = job.warnings.slice(0, 8);
    job.finishedAt = new Date().toISOString();
    runningByCity.delete(job.city);
  }
}

async function searchStep(step: DiscoverySweepStep): Promise<Awaited<ReturnType<typeof searchSerpApiLocal>>> {
  const limit = step.pages * 20;
  try {
    return await searchSerpApiLocal(step.query, limit);
  } catch (error) {
    // Google Maps intermittently rejects otherwise-valid queries under load.
    await new Promise((resolve) => setTimeout(resolve, 1500));
    try {
      return await searchSerpApiLocal(step.query, limit);
    } catch {
      throw error;
    }
  }
}

async function runPool<T>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  let index = 0;
  const workers = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    while (index < items.length) {
      const item = items[index];
      index += 1;
      await worker(item);
    }
  });
  await Promise.all(workers);
}
