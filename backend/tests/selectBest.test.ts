import { selectBestHotel } from '../src/selectBest';
import { HotelResult } from '../src/types';

describe('selectBestHotel', () => {
  it('returns null when there are no results', () => {
    expect(selectBestHotel([])).toBeNull();
  });

  it('returns the cheapest hotel across suppliers', () => {
    const results: HotelResult[] = [
      { hotelId: 'a-1', name: 'Hotel A1', price: 180, supplier: 'Supplier A' },
      { hotelId: 'b-1', name: 'Hotel B1', price: 120, supplier: 'Supplier B' },
      { hotelId: 'a-2', name: 'Hotel A2', price: 150, supplier: 'Supplier A' },
    ];

    expect(selectBestHotel(results)).toEqual(results[1]);
  });

  it('prefers Supplier A when prices tie', () => {
    const results: HotelResult[] = [
      { hotelId: 'b-1', name: 'Hotel B1', price: 100, supplier: 'Supplier B' },
      { hotelId: 'a-2', name: 'Hotel A2', price: 100, supplier: 'Supplier A' },
    ];

    expect(selectBestHotel(results)).toEqual(results[1]);
  });

  it('prefers the lowest hotelId when price and supplier tie', () => {
    const results: HotelResult[] = [
      { hotelId: 'a-2', name: 'Hotel A2', price: 100, supplier: 'Supplier A' },
      { hotelId: 'a-1', name: 'Hotel A1', price: 100, supplier: 'Supplier A' },
    ];

    expect(selectBestHotel(results)).toEqual(results[1]);
  });
});
