import { describe, expect, it } from 'vitest';
import {
  CITY_AREAS,
  SWEEP_BRANDS,
  SWEEP_CATEGORIES,
  areaFromAddress,
} from '../src/data/discoveryAreas';
import { buildSweepSteps } from '../src/services/discoverySweep';

describe('discovery sweep plan', () => {
  it('covers every neighbourhood, category and chain for a city', () => {
    const steps = buildSweepSteps('Nairobi', 2);
    const areas = steps.filter((step) => step.kind === 'area');
    const categories = steps.filter((step) => step.kind === 'category');
    const brands = steps.filter((step) => step.kind === 'brand');

    expect(areas).toHaveLength(CITY_AREAS.Nairobi.length);
    expect(categories).toHaveLength(SWEEP_CATEGORIES.length);
    expect(brands).toHaveLength(SWEEP_BRANDS.length);
  });

  it('scopes each query to its neighbourhood and requested city', () => {
    const steps = buildSweepSteps('Mombasa', 1);
    const nyali = steps.find((step) => step.label === 'Nyali');
    expect(nyali?.query).toBe('restaurants in Nyali, Mombasa, Kenya');
    expect(nyali?.pages).toBe(1);
    expect(nyali?.discoveryArea).toBe('Nyali');

    const pizza = steps.find((step) => step.kind === 'category' && step.label.startsWith('pizza'));
    expect(pizza?.query).toBe('pizza in Mombasa, Kenya');

    expect(steps.some((step) => step.query === 'Chicken Inn Mombasa')).toBe(true);
  });

  it('keeps brand checks to a single page', () => {
    const steps = buildSweepSteps('Nairobi', 3);
    for (const step of steps.filter((item) => item.kind === 'brand')) {
      expect(step.pages).toBe(1);
    }
    for (const step of steps.filter((item) => item.kind === 'area')) {
      expect(step.pages).toBe(3);
    }
  });

  it('does not repeat a query within one city plan', () => {
    const queries = buildSweepSteps('Kisumu').map((step) => step.query);
    expect(new Set(queries).size).toBe(queries.length);
  });
});

describe('areaFromAddress', () => {
  it('recognises known neighbourhoods in free-form addresses', () => {
    expect(areaFromAddress('Links Road, Nyali, Mombasa')).toBe('Nyali');
    expect(areaFromAddress('Ring Road, Westlands, Nairobi')).toBe('Westlands');
    expect(areaFromAddress('Mombasa Road, South C, Nairobi')).toBe('South C');
  });

  it('returns an empty string when no neighbourhood is known', () => {
    expect(areaFromAddress('Somewhere unknown')).toBe('');
    expect(areaFromAddress(undefined)).toBe('');
  });
});
