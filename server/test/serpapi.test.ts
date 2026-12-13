import { describe, expect, it } from 'vitest';
import {
  mapSerpApiRestaurant,
  parseSerpApiLocalResult,
  pickOfficialWebsite,
  type SerpApiLocalResult,
  type SerpApiWebResult,
} from '../src/services/serpApiService';

describe('SerpAPI discovery mapping', () => {
  const base: SerpApiLocalResult = {
    title: 'About Thyme Restaurant',
    rating: 4.5,
    reviews: 2808,
    address: 'Eldama Ravine Road, Westlands, Nairobi',
    phone: '0721 850026',
    website: 'https://about-thyme.com/',
    placeId: 'ChIJaboutthyme',
    type: 'Restaurant',
    types: ['Restaurant', 'Fine dining restaurant'],
    price: '$$',
    latitude: -1.259,
    longitude: 36.785,
  };

  it('maps a live result onto a restaurant', () => {
    const restaurant = mapSerpApiRestaurant(base, 'Nairobi');
    expect(restaurant).not.toBeNull();
    expect(restaurant?.id).toBe('s-ChIJaboutthyme');
    expect(restaurant?.name).toBe('About Thyme Restaurant');
    expect(restaurant?.city).toBe('Nairobi');
    expect(restaurant?.phone).toBe('0721 850026');
    expect(restaurant?.website).toBe('https://about-thyme.com/');
    expect(restaurant?.source).toBe('serpapi');
    expect(restaurant?.isDemo).toBe(false);
    expect(restaurant?.priceLevel).toBe(2);
    expect(restaurant?.placeId).toBe('ChIJaboutthyme');
  });

  it('infers category and falls back to the requested city', () => {
    const pizza = mapSerpApiRestaurant(
      { ...base, title: 'Ridge Pizza', type: 'Pizza restaurant', address: 'Kilimani', placeId: 'p1' },
      'Nakuru',
    );
    expect(pizza?.category).toBe('Pizzeria');
    expect(pizza?.city).toBe('Nakuru');

    const seafood = mapSerpApiRestaurant(
      { ...base, title: 'Creek Seafood', type: 'Seafood restaurant', placeId: 'p2' },
      'Mombasa',
    );
    expect(seafood?.category).toBe('Seafood');
  });

  it('rejects results without coordinates', () => {
    expect(mapSerpApiRestaurant({ ...base, latitude: undefined }, 'Nairobi')).toBeNull();
    expect(mapSerpApiRestaurant({ ...base, longitude: undefined }, 'Nairobi')).toBeNull();
  });

  it('rejects non-restaurant businesses from name searches', () => {
    const nonFood: SerpApiLocalResult[] = [
      { ...base, title: 'Riverside Primary School', type: 'Primary school', types: [], placeId: 'p3' },
      {
        ...base,
        title: 'Starlight Electronics',
        type: 'Electronics repair shop',
        types: [],
        placeId: 'p4',
      },
      { ...base, title: 'Starlight Hotel', type: 'Hotel', types: [], placeId: 'p5' },
      { ...base, title: 'City Hardware', type: 'Hardware store', types: ['Hardware store'], placeId: 'p6' },
      {
        ...base,
        title: 'Starlight Cereals Shop',
        type: 'Wholesale food store',
        types: [],
        placeId: 'p8',
      },
    ];
    for (const result of nonFood) {
      expect(mapSerpApiRestaurant(result, 'Nairobi')).toBeNull();
    }
    expect(
      mapSerpApiRestaurant(
        { ...base, title: 'Starlight Chicken', type: undefined, types: [], placeId: 'p7' },
        'Nairobi',
      )?.category,
    ).toBe('Continental');
  });

  it('keeps coffee shops and cafes that a generic shop rule used to drop', () => {
    const coffeeShop = mapSerpApiRestaurant(
      {
        ...base,
        title: 'Second Cup',
        type: 'Coffee shop',
        types: ['Coffee shop', 'Cafe'],
        placeId: 'p9',
      },
      'Mombasa',
    );
    expect(coffeeShop).not.toBeNull();
    expect(coffeeShop?.category).toBe('Cafe');

    const teaHouse = mapSerpApiRestaurant(
      { ...base, title: 'Java House', type: 'Coffee shop', types: [], placeId: 'p10' },
      'Nairobi',
    );
    expect(teaHouse).not.toBeNull();
  });

  it('rejects hotels and stores even when the type mentions food', () => {
    expect(
      mapSerpApiRestaurant(
        { ...base, title: 'Sarova Hotel Restaurant', type: 'Hotel restaurant', placeId: 'p11' },
        'Nairobi',
      ),
    ).toBeNull();
    expect(
      mapSerpApiRestaurant(
        { ...base, title: 'Mama Ngina Grocery', type: 'Grocery store', types: [], placeId: 'p12' },
        'Nairobi',
      ),
    ).toBeNull();
  });

  it('records the neighbourhood in both the area and discovery scope', () => {
    const venue = mapSerpApiRestaurant(
      { ...base, title: 'Nyali Seafood', address: 'Links Road, Nyali, Mombasa', placeId: 'p13' },
      'Mombasa',
    );
    expect(venue?.area).toBe('Nyali');
    expect(venue?.city).toBe('Mombasa');
  });
});

describe('SerpAPI raw parsing', () => {
  it('reads a type that arrives as an array', () => {
    const parsed = parseSerpApiLocalResult({
      title: 'Second Cup Mombasa,Kenya',
      place_id: 'ChIJsecondcup',
      address: 'Links Rd, Mombasa',
      rating: 4.6,
      reviews: 512,
      website: 'https://www.sckenya.com/',
      type: ['Cafe'],
      gps_coordinates: { latitude: -4.0278266, longitude: 39.7171797 },
    });
    expect(parsed?.type).toBe('Cafe');
    expect(parsed?.types).toEqual(['Cafe']);

    const restaurant = parsed ? mapSerpApiRestaurant(parsed, 'Mombasa') : null;
    expect(restaurant).not.toBeNull();
    expect(restaurant?.name).toBe('Second Cup Mombasa,Kenya');
    expect(restaurant?.category).toBe('Cafe');
    expect(restaurant?.city).toBe('Mombasa');
  });

  it('reads the normal string type and nested types', () => {
    const parsed = parseSerpApiLocalResult({
      title: 'Ridge Pizza',
      place_id: 'p20',
      type: 'Pizza restaurant',
      types: ['Pizza restaurant', 'Fast food restaurant'],
      gps_coordinates: { latitude: -1.2, longitude: 36.8 },
    });
    expect(parsed?.type).toBe('Pizza restaurant');
    expect(parsed?.types).toEqual(['Pizza restaurant', 'Fast food restaurant']);
  });
});

describe('SerpAPI official website selection', () => {
  const web = (url: string, title = 'About Thyme Restaurant'): SerpApiWebResult => ({
    url,
    title,
    snippet: 'A garden restaurant in Nairobi.',
  });

  it('skips directories and social pages', () => {
    const results = [
      web('https://www.instagram.com/about.thyme/'),
      web('https://www.tripadvisor.com/Restaurant_Review-about-thyme'),
      web('https://about-thyme.com/'),
    ];
    expect(pickOfficialWebsite(results, 'About Thyme')).toBe('https://about-thyme.com/');
  });

  it('does not crawl an unrelated page', () => {
    const results = [
      web('https://dailynews.example/story/nairobi-food-guide', 'Nairobi food guide'),
      web('https://some-directory.example/venue/123', 'Venue listing'),
    ];
    expect(pickOfficialWebsite(results, 'About Thyme')).toBeUndefined();
  });

  it('ignores fictional demo domains', () => {
    expect(
      pickOfficialWebsite([web('https://riftridgepizza.example.com/', 'Rift Ridge Pizza')], 'Rift Ridge Pizza'),
    ).toBeUndefined();
  });
});
