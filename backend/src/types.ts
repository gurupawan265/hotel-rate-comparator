export interface HotelOffer {
  hotelId: string;
  name: string;
  price: number;
}

export interface SearchRequest {
  city: string;
  checkIn: string;
  checkOut: string;
}

export interface BestHotelResult {
  hotelId: string;
  name: string;
  price: number;
  supplier: 'Supplier A' | 'Supplier B';
}
