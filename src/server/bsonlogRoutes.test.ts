import express from 'express';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBsonlogRouter } from './bsonlogRoutes.js';

describe('bsonlog generate route', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    delete process.env.HVYMETL_HOSTED;
    delete process.env.HVYMETL_HOSTED_URL;
  });

  async function withServer(run: (base: string) => Promise<void>): Promise<void> {
    const generate = vi.fn(async () => {
      throw new Error('generate should not run');
    });
    const app = express();
    app.use(express.json());
    app.use('/api/bsonlog', createBsonlogRouter({ generate }));
    const server = app.listen(0);
    await new Promise<void>((resolve) => server.once('listening', resolve));
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    try {
      await run(`http://127.0.0.1:${port}`);
      expect(generate).not.toHaveBeenCalled();
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve())),
      );
    }
  }

  it('rejects a generate body that is missing database or collection', async () => {
    await withServer(async (base) => {
      const res = await fetch(`${base}/api/bsonlog/generate`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ uri: 'mongodb+srv://user:pass@cluster.example.net/app' }),
      });
      const body = (await res.json()) as { error?: string };
      expect(res.status).toBe(400);
      expect(body.error).toMatch(/database, and collection are required/i);
    });
  });
});
