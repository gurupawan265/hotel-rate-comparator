import {
  ApplicationFailure,
  CancellationScope,
  isCancellation,
  proxyActivities,
} from '@temporalio/workflow';
import type * as activities from './activities';
import { selectBestHotel } from './selectBest';
import type { Hotel, HotelResult, SearchInput, SearchResult, SupplierName } from './types';

const { fetchSupplierA, fetchSupplierB } = proxyActivities<typeof activities>({
  startToCloseTimeout: '5s',
  heartbeatTimeout: '2s',
  retry: {
    maximumAttempts: 3,
    initialInterval: '200ms',
    backoffCoefficient: 2,
  },
});

interface SupplierOutcome {
  ok: boolean;
  results: HotelResult[];
}

async function callSupplierWithTimeout(
  supplier: SupplierName,
  fn: () => Promise<Hotel[]>,
): Promise<SupplierOutcome> {
  try {
    const hotels = await CancellationScope.withTimeout('5s', fn);
    return {
      ok: true,
      results: hotels.map((hotel) => ({ ...hotel, supplier })),
    };
  } catch (err: unknown) {
    if (isCancellation(err) && CancellationScope.current().consideredCancelled) {
      throw err;
    }
    return { ok: false, results: [] };
  }
}

export async function searchHotelsWorkflow(input: SearchInput): Promise<SearchResult> {
  const [outcomeA, outcomeB] = await Promise.all([
    callSupplierWithTimeout('Supplier A', () => fetchSupplierA(input)),
    callSupplierWithTimeout('Supplier B', () => fetchSupplierB(input)),
  ]);

  if (!outcomeA.ok && !outcomeB.ok) {
    throw ApplicationFailure.nonRetryable('Both suppliers failed', 'AllSuppliersFailed');
  }

  const allResults = [...outcomeA.results, ...outcomeB.results];
  const best = selectBestHotel(allResults);

  if (best === null) {
    return { hotel: null, message: 'No hotels found' };
  }

  return { hotel: best };
}
