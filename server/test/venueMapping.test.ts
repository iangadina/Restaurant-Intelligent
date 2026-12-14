import { describe, expect, it } from 'vitest';
import { categoryFromText, detectBrand } from '../src/lib/restaurantMapping';
import {
  areaFromAddress,
  plusCodeFromAddress,
  stripPlusCode,
} from '../src/data/discoveryAreas';

describe('categoryFromText', () => {
  it('uses descriptions and normalises underscore labels', () => {
    expect(categoryFromText('Fast food restaurant')).toBe('Fast Food');
    expect(categoryFromText('fast_food')).toBe('Fast Food');
    expect(categoryFromText('Fried chicken restaurant chain')).toBe('Fast Food');
    expect(categoryFromText('Bakery')).toBe('Cafe');
    expect(categoryFromText('East African restaurant')).toBe('Kenyan');
    expect(categoryFromText('Yemeni restaurant')).toBe('Middle Eastern');
    expect(categoryFromText('Indian restaurant')).toBe('Asian Fusion');
  });

  it('keeps bars, grills and lounges distinct', () => {
    expect(categoryFromText('Bar & grill')).toBe('Bar & Grill');
    expect(categoryFromText('Barbecue restaurant')).toBe('Grill');
    expect(categoryFromText('Lounge bar')).toBe('Lounge');
  });

  it('falls back to Continental only for genuinely generic labels', () => {
    expect(categoryFromText('Restaurant')).toBe('Continental');
    expect(categoryFromText('Eclectic restaurant')).toBe('Continental');
  });
});

describe('detectBrand', () => {
  it('recognises chain branches and normalises punctuation', () => {
    expect(detectBrand('Chicken Inn Thika Road Mall')).toBe('Chicken Inn');
    expect(detectBrand('Pizza Inn-Bellevue')).toBe('Pizza Inn');
    expect(detectBrand("Galito's, Shell Lavington")).toBe('Galitos');
    expect(detectBrand('Java House Westlands')).toBe('Java House');
  });

  it('returns undefined for independent venues', () => {
    expect(detectBrand('Mama Oliech Restaurant')).toBeUndefined();
    expect(detectBrand('Starlight Chicken')).toBeUndefined();
  });
});

describe('Plus codes and neighbourhoods', () => {
  it('splits a leading Plus code out of the display address', () => {
    const address = 'PRR8+7R7, 3rd Parklands Ave, Nairobi';
    expect(plusCodeFromAddress(address)).toBe('PRR8+7R7');
    expect(stripPlusCode(address)).toBe('3rd Parklands Ave, Nairobi');
    expect(areaFromAddress(address)).toBe('Parklands');
  });

  it('leaves ordinary addresses untouched', () => {
    expect(plusCodeFromAddress('Links Road, Nyali, Mombasa')).toBeUndefined();
    expect(stripPlusCode('Links Road, Nyali, Mombasa')).toBe('Links Road, Nyali, Mombasa');
  });

  it('returns an empty area rather than a fake City-wide label', () => {
    expect(areaFromAddress('QVJW+VGW, Mwiki Rd, Nairobi')).toBe('');
    expect(areaFromAddress('Unknown place')).toBe('');
  });
});
