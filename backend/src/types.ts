export type SupplierName = 'Supplier A' | 'Supplier B';

export interface SearchInput {
  city: string;
  checkIn: string;
  checkOut: string;
}

export interface Hotel {
  hotelId: string;
  name: string;
  price: number;
}

export type HotelResult = Hotel & {
  supplier: SupplierName;
};

export interface SearchResult {
  hotel: HotelResult | null;
  message?: string;
}
