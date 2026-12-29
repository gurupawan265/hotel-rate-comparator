import { Context } from '@temporalio/activity';
import { config } from './config';
import { Hotel, SearchInput } from './types';

async function fetchSupplier(path: string, input: SearchInput): Promise<Hotel[]> {
  const ctx = Context.current();
  const params = new URLSearchParams({
    city: input.city,
    checkIn: input.checkIn,
    checkOut: input.checkOut,
  });
  const url = `${config.SUPPLIER_BASE_URL}${path}?${params.toString()}`;

  const heartbeatTimer = setInterval(() => {
    ctx.heartbeat();
  }, 500);

  try {
    const response = await fetch(url, { signal: ctx.cancellationSignal });
    if (!response.ok) {
      throw new Error(`Supplier ${path} failed with status ${response.status}`);
    }
    const data: unknown = await response.json();
    return data as Hotel[];
  } finally {
    clearInterval(heartbeatTimer);
  }
}

export async function fetchSupplierA(input: SearchInput): Promise<Hotel[]> {
  return fetchSupplier('/supplierA/hotels', input);
}

export async function fetchSupplierB(input: SearchInput): Promise<Hotel[]> {
  return fetchSupplier('/supplierB/hotels', input);
}
