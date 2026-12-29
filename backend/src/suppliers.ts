import { Request, Response, Router } from 'express';
import { HotelOffer } from './types';

type SupplierMode = 'normal' | 'delay' | 'timeout' | 'empty' | 'error' | 'flaky';

interface SupplierConfig {
  name: string;
  envVar: 'SUPPLIER_A_MODE' | 'SUPPLIER_B_MODE';
  hotels: readonly HotelOffer[];
}

const SUPPLIER_A: SupplierConfig = {
  name: 'Supplier A',
  envVar: 'SUPPLIER_A_MODE',
  hotels: [
    { hotelId: 'a-1', name: 'Grand Horizon Hotel', price: 150 },
    { hotelId: 'a-2', name: 'City Central Inn', price: 120 },
    { hotelId: 'a-3', name: 'Harbor View Suites', price: 210 },
  ],
};

const SUPPLIER_B: SupplierConfig = {
  name: 'Supplier B',
  envVar: 'SUPPLIER_B_MODE',
  hotels: [
    { hotelId: 'b-1', name: 'Metro Park Hotel', price: 140 },
    { hotelId: 'b-2', name: 'Sunset Plaza', price: 110 },
    { hotelId: 'b-3', name: 'Lakeside Lodge', price: 195 },
  ],
};

const flakyCounts: Record<SupplierConfig['envVar'], number> = {
  SUPPLIER_A_MODE: 0,
  SUPPLIER_B_MODE: 0,
};

function getMode(envVar: SupplierConfig['envVar']): SupplierMode {
  const value = process.env[envVar];
  switch (value) {
    case 'delay':
    case 'timeout':
    case 'empty':
    case 'error':
    case 'flaky':
      return value;
    default:
      return 'normal';
  }
}

function sendAfterDelay(res: Response, hotels: readonly HotelOffer[], ms: number): void {
  const timer = setTimeout(() => {
    if (!res.writableEnded) {
      res.json(hotels);
    }
  }, ms);

  res.on('close', () => {
    clearTimeout(timer);
  });
}

function handleSupplierRequest(supplier: SupplierConfig) {
  return (req: Request, res: Response): void => {
    // Accepted query parameters (city, checkIn, checkOut)
    void req.query.city;
    void req.query.checkIn;
    void req.query.checkOut;

    const mode = getMode(supplier.envVar);

    switch (mode) {
      case 'normal':
        res.json(supplier.hotels);
        return;
      case 'delay':
        sendAfterDelay(res, supplier.hotels, 3000);
        return;
      case 'timeout':
        sendAfterDelay(res, supplier.hotels, 10000);
        return;
      case 'empty':
        res.json([]);
        return;
      case 'error':
        res.status(500).json({ error: `${supplier.name} returned a server error` });
        return;
      case 'flaky': {
        flakyCounts[supplier.envVar] += 1;
        if (flakyCounts[supplier.envVar] % 3 !== 0) {
          res.status(500).json({ error: `${supplier.name} temporary failure` });
          return;
        }
        res.json(supplier.hotels);
        return;
      }
    }
  };
}

export const suppliersRouter = Router();

suppliersRouter.get('/supplierA/hotels', handleSupplierRequest(SUPPLIER_A));
suppliersRouter.get('/supplierB/hotels', handleSupplierRequest(SUPPLIER_B));
