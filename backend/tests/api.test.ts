import http from 'node:http';
import { AddressInfo } from 'node:net';
import { ApplicationFailure, WorkflowFailedError } from '@temporalio/client';
import request from 'supertest';
import { createApp, TemporalWorkflowClient } from '../src/server';
import { SearchResult } from '../src/types';

function makeMockClient(
  startImpl: TemporalWorkflowClient['workflow']['start'],
): TemporalWorkflowClient {
  return {
    workflow: {
      start: startImpl,
    },
  };
}

describe('POST /api/search-hotels', () => {
  it('returns 400 when required fields are missing', async () => {
    const start = jest.fn();
    const app = createApp(makeMockClient(start));

    const res = await request(app)
      .post('/api/search-hotels')
      .send({ city: 'Delhi', checkIn: '2027-01-10' });

    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty('error');
    expect(start).not.toHaveBeenCalled();
  });

  it('returns 400 when dates are invalid or checkOut is not after checkIn', async () => {
    const start = jest.fn();
    const app = createApp(makeMockClient(start));

    const invalidDateRes = await request(app)
      .post('/api/search-hotels')
      .send({ city: 'Delhi', checkIn: 'not-a-date', checkOut: '2027-01-12' });
    expect(invalidDateRes.status).toBe(400);

    const reversedDatesRes = await request(app)
      .post('/api/search-hotels')
      .send({ city: 'Delhi', checkIn: '2027-01-12', checkOut: '2027-01-10' });
    expect(reversedDatesRes.status).toBe(400);
    expect(start).not.toHaveBeenCalled();
  });

  it('returns 502 when both suppliers fail (AllSuppliersFailed)', async () => {
    const failure = new WorkflowFailedError(
      'Workflow execution failed',
      ApplicationFailure.nonRetryable('Both suppliers failed', 'AllSuppliersFailed'),
      'NON_RETRYABLE_FAILURE',
    );

    const start = jest.fn().mockResolvedValue({
      result: jest.fn().mockRejectedValue(failure),
      cancel: jest.fn().mockResolvedValue(undefined),
    });

    const app = createApp(makeMockClient(start));

    const res = await request(app)
      .post('/api/search-hotels')
      .send({ city: 'Delhi', checkIn: '2027-01-10', checkOut: '2027-01-12' });

    expect(res.status).toBe(502);
    expect(res.body).toEqual({ error: 'Both suppliers failed. Please try again.' });
  });

  it('calls handle.cancel() when client disconnects mid-request', async () => {
    let markStarted!: () => void;
    const workflowStarted = new Promise<void>((resolve) => {
      markStarted = resolve;
    });

    const cancel = jest.fn().mockResolvedValue(undefined);
    let rejectResult!: (err: Error) => void;
    const pendingResult = new Promise<SearchResult>((_, reject) => {
      rejectResult = reject;
    });

    const start = jest.fn().mockImplementation(async () => {
      markStarted();
      return {
        result: () => pendingResult,
        cancel,
      };
    });

    const app = createApp(makeMockClient(start));
    const server = app.listen(0);
    const { port } = server.address() as AddressInfo;

    try {
      const payload = JSON.stringify({
        city: 'Delhi',
        checkIn: '2027-01-10',
        checkOut: '2027-01-12',
      });

      const req = http.request({
        hostname: '127.0.0.1',
        port,
        path: '/api/search-hotels',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload),
        },
      });
      req.on('error', () => {
        // Expected when socket is destroyed mid-request
      });
      req.write(payload);
      req.end();

      await workflowStarted;
      req.destroy();

      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(cancel).toHaveBeenCalledTimes(1);
    } finally {
      rejectResult(new Error('cleanup'));
      await pendingResult.catch(() => {});
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
