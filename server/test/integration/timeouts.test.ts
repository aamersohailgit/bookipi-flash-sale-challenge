import { createServer, type Server } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createRedisClient } from '../../src/infra/redis/client.js';
import { createSqsClient, SqsOrderQueue } from '../../src/infra/sqs/SqsOrderQueue.js';
import { testEnv } from '../helpers/env.js';

/** Accepts TCP connections and never answers: a hung dependency, not a dead one. */
let blackhole: Server;
let port: number;

beforeAll(async () => {
  blackhole = createServer(() => {});
  await new Promise<void>((resolve) => blackhole.listen(0, '127.0.0.1', resolve));
  port = (blackhole.address() as { port: number }).port;
});

afterAll(() => {
  blackhole.close();
});

describe('dependency timeouts (fail fast instead of hanging)', () => {
  it('SQS publish rejects within a few seconds when the queue does not respond', async () => {
    const endpoint = `http://127.0.0.1:${port}`;
    const queue = new SqsOrderQueue(
      createSqsClient({ region: 'us-east-1', endpoint }),
      `${endpoint}/000000000000/orders-queue`,
    );
    const started = Date.now();

    await expect(
      queue.publish({
        saleId: 's',
        userId: 'u',
        phoneHash: 'ph:u',
        securedAt: new Date().toISOString(),
      }),
    ).rejects.toThrow();
    expect(Date.now() - started).toBeLessThan(8_000);
  }, 15_000);

  it('a worker long-poll on an empty queue returns normally instead of timing out', async () => {
    const client = createSqsClient({
      region: 'us-east-1',
      endpoint: testEnv.sqsEndpoint,
      longPollSeconds: 5,
    });
    const queue = new SqsOrderQueue(
      client,
      testEnv.sqsQueueUrl.replace('orders-queue', 'orders-queue-timeout'),
    );
    await expect(queue.receive(1, 5)).resolves.toEqual([]);
  }, 20_000);

  it('Redis commands reject quickly when Redis accepts connections but stops answering', async () => {
    // Minimal RESP server: completes the client handshake, then goes silent (like a paused
    // or partitioned Redis).
    const silent = createServer((socket) => {
      socket.on('data', (chunk) => {
        const text = chunk.toString().toUpperCase();
        if (text.includes('INFO')) socket.write('$9\r\nloading:0\r\n');
        else if (/CLIENT|HELLO|SELECT/.test(text)) socket.write('+OK\r\n');
      });
    });
    await new Promise<void>((resolve) => silent.listen(0, '127.0.0.1', resolve));
    const silentPort = (silent.address() as { port: number }).port;
    const started = Date.now();
    const connectAndPing = async () => {
      const redis = await createRedisClient(`redis://127.0.0.1:${silentPort}`);
      try {
        await redis.ping();
      } finally {
        redis.disconnect();
      }
    };

    await expect(connectAndPing()).rejects.toThrow();
    expect(Date.now() - started).toBeLessThan(2_500);
    silent.close();
  }, 10_000);
});
