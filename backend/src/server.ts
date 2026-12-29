import { randomUUID } from 'node:crypto';
import cors from 'cors';
import express, { Request, Response } from 'express';
import {
  ApplicationFailure,
  Client,
  Connection,
  TimeoutFailure,
  WorkflowFailedError,
  WorkflowHandle,
} from '@temporalio/client';
import { config } from './config';
import { suppliersRouter } from './suppliers';
import type { SearchInput } from './types';
import type { searchHotelsWorkflow } from './workflows';

export interface TemporalWorkflowClient {
  workflow: Pick<Client['workflow'], 'start'>;
}

let cachedClientPromise: Promise<TemporalWorkflowClient> | null = null;

async function getDefaultClient(): Promise<TemporalWorkflowClient> {
  if (!cachedClientPromise) {
    cachedClientPromise = Connection.connect({
      address: config.TEMPORAL_ADDRESS,
    })
      .then((connection) => new Client({ connection }))
      .catch((err: unknown) => {
        cachedClientPromise = null;
        throw err;
      });
  }
  return cachedClientPromise;
}

function validateSearchInput(body: unknown): { input?: SearchInput; error?: string } {
  if (typeof body !== 'object' || body === null) {
    return { error: 'Request body must be a JSON object.' };
  }

  const record = body as Record<string, unknown>;
  const { city, checkIn, checkOut } = record;

  if (
    typeof city !== 'string' ||
    city.trim().length === 0 ||
    typeof checkIn !== 'string' ||
    checkIn.trim().length === 0 ||
    typeof checkOut !== 'string' ||
    checkOut.trim().length === 0
  ) {
    return { error: 'city, checkIn, and checkOut are required.' };
  }

  const checkInMs = Date.parse(checkIn);
  const checkOutMs = Date.parse(checkOut);

  if (Number.isNaN(checkInMs) || Number.isNaN(checkOutMs)) {
    return { error: 'checkIn and checkOut must be valid dates.' };
  }

  if (checkOutMs <= checkInMs) {
    return { error: 'checkOut must be after checkIn.' };
  }

  return {
    input: {
      city: city.trim(),
      checkIn: checkIn.trim(),
      checkOut: checkOut.trim(),
    },
  };
}

function isAllSuppliersFailedError(err: WorkflowFailedError): boolean {
  return err.cause instanceof ApplicationFailure && err.cause.type === 'AllSuppliersFailed';
}

function isWorkflowTimeoutError(err: WorkflowFailedError): boolean {
  return err.cause instanceof TimeoutFailure;
}

export function createApp(injectedClient?: TemporalWorkflowClient): express.Express {
  const app = express();

  app.use(cors({ origin: 'http://localhost:5173' }));
  app.use(express.json());
  app.use(suppliersRouter);

  app.post('/api/search-hotels', async (req: Request, res: Response): Promise<void> => {
    const validation = validateSearchInput(req.body);
    if (!validation.input) {
      res.status(400).json({ error: validation.error });
      return;
    }

    let disconnected = false;
    let handle: WorkflowHandle<typeof searchHotelsWorkflow> | null = null;

    res.on('close', () => {
      if (!res.writableEnded) {
        disconnected = true;
        if (handle) {
          handle.cancel().catch(() => {});
        }
      }
    });

    try {
      const client = injectedClient ?? (await getDefaultClient());

      if (disconnected) {
        return;
      }

      handle = await client.workflow.start('searchHotelsWorkflow', {
        taskQueue: config.TASK_QUEUE,
        workflowId: `hotel-search-${randomUUID()}`,
        workflowExecutionTimeout: '30s',
        args: [validation.input],
      });

      if (disconnected) {
        await handle.cancel().catch(() => {});
        return;
      }

      const result = await handle.result();

      if (disconnected || res.writableEnded) {
        return;
      }

      res.status(200).json(result);
    } catch (err: unknown) {
      if (disconnected || res.writableEnded) {
        return;
      }

      if (err instanceof WorkflowFailedError) {
        if (isAllSuppliersFailedError(err)) {
          res.status(502).json({ error: 'Both suppliers failed. Please try again.' });
          return;
        }
        if (isWorkflowTimeoutError(err)) {
          res.status(503).json({ error: 'Hotel search timed out. Please try again.' });
          return;
        }
        res.status(503).json({ error: 'Hotel search workflow failed. Please try again.' });
        return;
      }

      res.status(503).json({ error: 'Temporal service is unavailable. Please try again.' });
    }
  });

  return app;
}

export const app = createApp();

if (require.main === module) {
  app.listen(config.PORT, () => {
    console.log(`Server listening on http://localhost:${config.PORT}`);
  });
}
