import { randomUUID } from 'node:crypto';
import { Context } from '@temporalio/activity';
import {
  ApplicationFailure,
  CancelledFailure,
  WorkflowFailedError,
} from '@temporalio/client';
import { TestWorkflowEnvironment } from '@temporalio/testing';
import { bundleWorkflowCode, Worker, WorkflowBundleWithSourceMap } from '@temporalio/worker';
import { Hotel, SearchInput } from '../src/types';
import { searchHotelsWorkflow } from '../src/workflows';

jest.setTimeout(30000);

const SAMPLE_INPUT: SearchInput = {
  city: 'Delhi',
  checkIn: '2027-01-10',
  checkOut: '2027-01-12',
};

interface MockActivities {
  fetchSupplierA: (input: SearchInput) => Promise<Hotel[]>;
  fetchSupplierB: (input: SearchInput) => Promise<Hotel[]>;
}

function waitForCancelWithHeartbeat(onCancel: () => void): Promise<Hotel[]> {
  const ctx = Context.current();
  ctx.heartbeat();
  const heartbeatTimer = setInterval(() => {
    ctx.heartbeat();
  }, 500);

  return new Promise<Hotel[]>((_, reject) => {
    const handleAbort = (): void => {
      onCancel();
      clearInterval(heartbeatTimer);
      reject(ctx.cancellationSignal.reason ?? new Error('Activity cancelled'));
    };

    if (ctx.cancellationSignal.aborted) {
      handleAbort();
      return;
    }

    ctx.cancellationSignal.addEventListener('abort', handleAbort, { once: true });
  });
}

describe('searchHotelsWorkflow', () => {
  let testEnv: TestWorkflowEnvironment;
  let workflowBundle: WorkflowBundleWithSourceMap;

  beforeAll(async () => {
    [testEnv, workflowBundle] = await Promise.all([
      TestWorkflowEnvironment.createTimeSkipping(),
      bundleWorkflowCode({ workflowsPath: require.resolve('../src/workflows') }),
    ]);
  });

  afterAll(async () => {
    await testEnv?.teardown();
  });

  async function runWithActivities<T>(
    activities: MockActivities,
    fn: (taskQueue: string, workflowId: string) => Promise<T>,
  ): Promise<T> {
    const taskQueue = `hotel-search-test-${randomUUID()}`;
    const workflowId = `workflow-${randomUUID()}`;
    const worker = await Worker.create({
      connection: testEnv.nativeConnection,
      taskQueue,
      workflowBundle,
      activities,
    });

    return worker.runUntil(() => fn(taskQueue, workflowId));
  }

  it('1. Supplier A cheaper returns A', async () => {
    const result = await runWithActivities(
      {
        fetchSupplierA: async () => [{ hotelId: 'a-1', name: 'Hotel A', price: 100 }],
        fetchSupplierB: async () => [{ hotelId: 'b-1', name: 'Hotel B', price: 150 }],
      },
      (taskQueue, workflowId) =>
        testEnv.client.workflow.execute(searchHotelsWorkflow, {
          taskQueue,
          workflowId,
          args: [SAMPLE_INPUT],
        }),
    );

    expect(result).toEqual({
      hotel: { hotelId: 'a-1', name: 'Hotel A', price: 100, supplier: 'Supplier A' },
    });
  });

  it('2. Supplier B cheaper returns B', async () => {
    const result = await runWithActivities(
      {
        fetchSupplierA: async () => [{ hotelId: 'a-1', name: 'Hotel A', price: 200 }],
        fetchSupplierB: async () => [{ hotelId: 'b-1', name: 'Hotel B', price: 120 }],
      },
      (taskQueue, workflowId) =>
        testEnv.client.workflow.execute(searchHotelsWorkflow, {
          taskQueue,
          workflowId,
          args: [SAMPLE_INPUT],
        }),
    );

    expect(result).toEqual({
      hotel: { hotelId: 'b-1', name: 'Hotel B', price: 120, supplier: 'Supplier B' },
    });
  });

  it('3. Same rate returns Supplier A', async () => {
    const result = await runWithActivities(
      {
        fetchSupplierA: async () => [{ hotelId: 'a-1', name: 'Hotel A', price: 125 }],
        fetchSupplierB: async () => [{ hotelId: 'b-1', name: 'Hotel B', price: 125 }],
      },
      (taskQueue, workflowId) =>
        testEnv.client.workflow.execute(searchHotelsWorkflow, {
          taskQueue,
          workflowId,
          args: [SAMPLE_INPUT],
        }),
    );

    expect(result).toEqual({
      hotel: { hotelId: 'a-1', name: 'Hotel A', price: 125, supplier: 'Supplier A' },
    });
  });

  it('4. A fails, B succeeds returns B', async () => {
    const result = await runWithActivities(
      {
        fetchSupplierA: async () => {
          throw ApplicationFailure.nonRetryable('Supplier A down');
        },
        fetchSupplierB: async () => [{ hotelId: 'b-1', name: 'Hotel B', price: 140 }],
      },
      (taskQueue, workflowId) =>
        testEnv.client.workflow.execute(searchHotelsWorkflow, {
          taskQueue,
          workflowId,
          args: [SAMPLE_INPUT],
        }),
    );

    expect(result).toEqual({
      hotel: { hotelId: 'b-1', name: 'Hotel B', price: 140, supplier: 'Supplier B' },
    });
  });

  it('5. Both fail returns error type AllSuppliersFailed', async () => {
    let caughtError: unknown;

    try {
      await runWithActivities(
        {
          fetchSupplierA: async () => {
            throw ApplicationFailure.nonRetryable('Supplier A down');
          },
          fetchSupplierB: async () => {
            throw ApplicationFailure.nonRetryable('Supplier B down');
          },
        },
        (taskQueue, workflowId) =>
          testEnv.client.workflow.execute(searchHotelsWorkflow, {
            taskQueue,
            workflowId,
            args: [SAMPLE_INPUT],
          }),
      );
    } catch (err: unknown) {
      caughtError = err;
    }

    expect(caughtError).toBeInstanceOf(WorkflowFailedError);
    const workflowError = caughtError as WorkflowFailedError;
    expect(workflowError.cause).toBeInstanceOf(ApplicationFailure);
    expect((workflowError.cause as ApplicationFailure).type).toBe('AllSuppliersFailed');
  });

  it('6. One returns empty uses the other', async () => {
    const result = await runWithActivities(
      {
        fetchSupplierA: async () => [],
        fetchSupplierB: async () => [{ hotelId: 'b-1', name: 'Hotel B', price: 160 }],
      },
      (taskQueue, workflowId) =>
        testEnv.client.workflow.execute(searchHotelsWorkflow, {
          taskQueue,
          workflowId,
          args: [SAMPLE_INPUT],
        }),
    );

    expect(result).toEqual({
      hotel: { hotelId: 'b-1', name: 'Hotel B', price: 160, supplier: 'Supplier B' },
    });
  });

  it('7. Both empty returns "No hotels found"', async () => {
    const result = await runWithActivities(
      {
        fetchSupplierA: async () => [],
        fetchSupplierB: async () => [],
      },
      (taskQueue, workflowId) =>
        testEnv.client.workflow.execute(searchHotelsWorkflow, {
          taskQueue,
          workflowId,
          args: [SAMPLE_INPUT],
        }),
    );

    expect(result).toEqual({
      hotel: null,
      message: 'No hotels found',
    });
  });

  it('8. One supplier takes >5s: slow activity is cancelled and other result is returned', async () => {
    let slowActivityCancelled = false;

    const result = await runWithActivities(
      {
        fetchSupplierA: () =>
          waitForCancelWithHeartbeat(() => {
            slowActivityCancelled = true;
          }),
        fetchSupplierB: async () => [{ hotelId: 'b-1', name: 'Hotel B', price: 130 }],
      },
      (taskQueue, workflowId) =>
        testEnv.client.workflow.execute(searchHotelsWorkflow, {
          taskQueue,
          workflowId,
          args: [SAMPLE_INPUT],
        }),
    );

    expect(result).toEqual({
      hotel: { hotelId: 'b-1', name: 'Hotel B', price: 130, supplier: 'Supplier B' },
    });
    expect(slowActivityCancelled).toBe(true);
  });

  it('9. A fails twice then succeeds: succeeds with 3 attempts', async () => {
    let attempts = 0;

    const result = await runWithActivities(
      {
        fetchSupplierA: async () => {
          attempts += 1;
          if (attempts < 3) {
            throw new Error(`Transient error ${attempts}`);
          }
          return [{ hotelId: 'a-1', name: 'Hotel A', price: 95 }];
        },
        fetchSupplierB: async () => [{ hotelId: 'b-1', name: 'Hotel B', price: 180 }],
      },
      (taskQueue, workflowId) =>
        testEnv.client.workflow.execute(searchHotelsWorkflow, {
          taskQueue,
          workflowId,
          args: [SAMPLE_INPUT],
        }),
    );

    expect(attempts).toBe(3);
    expect(result).toEqual({
      hotel: { hotelId: 'a-1', name: 'Hotel A', price: 95, supplier: 'Supplier A' },
    });
  });

  it('10. Cancel mid-way: workflow fails with CancelledFailure and activities observe cancel', async () => {
    let aCancelled = false;
    let bCancelled = false;
    let markAStarted!: () => void;
    let markBStarted!: () => void;

    const aStarted = new Promise<void>((resolve) => {
      markAStarted = resolve;
    });
    const bStarted = new Promise<void>((resolve) => {
      markBStarted = resolve;
    });

    let caughtError: unknown;

    try {
      await runWithActivities(
        {
          fetchSupplierA: () => {
            markAStarted();
            return waitForCancelWithHeartbeat(() => {
              aCancelled = true;
            });
          },
          fetchSupplierB: () => {
            markBStarted();
            return waitForCancelWithHeartbeat(() => {
              bCancelled = true;
            });
          },
        },
        async (taskQueue, workflowId) => {
          const handle = await testEnv.client.workflow.start(searchHotelsWorkflow, {
            taskQueue,
            workflowId,
            args: [SAMPLE_INPUT],
          });

          await Promise.all([aStarted, bStarted]);
          await handle.cancel();
          await handle.result();
        },
      );
    } catch (err: unknown) {
      caughtError = err;
    }

    expect(caughtError).toBeInstanceOf(WorkflowFailedError);
    expect((caughtError as WorkflowFailedError).cause).toBeInstanceOf(CancelledFailure);
    expect(aCancelled).toBe(true);
    expect(bCancelled).toBe(true);
  });
});
