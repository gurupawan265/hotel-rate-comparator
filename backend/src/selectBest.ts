import { HotelResult } from './types';

const SUPPLIER_PRIORITY: Record<HotelResult['supplier'], number> = {
  'Supplier A': 0,
  'Supplier B': 1,
};

function compareHotelResults(a: HotelResult, b: HotelResult): number {
  if (a.price !== b.price) {
    return a.price - b.price;
  }

  const supplierDiff = SUPPLIER_PRIORITY[a.supplier] - SUPPLIER_PRIORITY[b.supplier];
  if (supplierDiff !== 0) {
    return supplierDiff;
  }

  if (a.hotelId < b.hotelId) {
    return -1;
  }
  if (a.hotelId > b.hotelId) {
    return 1;
  }
  return 0;
}

export function selectBestHotel(results: readonly HotelResult[]): HotelResult | null {
  if (results.length === 0) {
    return null;
  }

  let best = results[0];
  for (let i = 1; i < results.length; i += 1) {
    const candidate = results[i];
    if (compareHotelResults(candidate, best) < 0) {
      best = candidate;
    }
  }
  return best;
}
