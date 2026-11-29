import { describe, expect, it } from 'vitest';
import { createSqsClient, SqsOrderQueue } from '../../src/infra/sqs/SqsOrderQueue.js';
import { testEnv } from '../helpers/env.js';

// Separate queue name so this test never races with the worker or other suites.
const queueUrl = testEnv.sqsQueueUrl.replace('orders-queue', 'orders-queue-test');

describe('SqsOrderQueue (ElasticMQ)', () => {
  it('publishes, receives and acknowledges an order message', async () => {
    const client = createSqsClient({ region: 'us-east-1', endpoint: testEnv.sqsEndpoint });
    const queue = new SqsOrderQueue(client, queueUrl);
    await queue.purge();

    const message = {
      saleId: 's1',
      userId: 'alice',
      phoneHash: 'ph:alice',
      securedAt: new Date().toISOString(),
    };
    await queue.publish(message);

    const received = await queue.receive(10, 1);
    expect(received).toHaveLength(1);
    expect(received[0]?.body).toEqual(message);

    await queue.ack(received[0]!.receiptHandle);
    expect(await queue.depth()).toEqual({ visible: 0, inFlight: 0 });
  });

  it('reports the delivery count and redelivers after retryLater', async () => {
    const client = createSqsClient({ region: 'us-east-1', endpoint: testEnv.sqsEndpoint });
    const queue = new SqsOrderQueue(client, queueUrl);
    await queue.purge();
    await queue.publish({
      saleId: 's1',
      userId: 'bob',
      phoneHash: 'ph:bob',
      securedAt: new Date().toISOString(),
    });

    const [first] = await queue.receive(1, 1);
    expect(first?.receiveCount).toBe(1);

    await queue.retryLater(first!.receiptHandle, 0);
    const [second] = await queue.receive(1, 1);
    expect(second?.receiveCount).toBe(2);
    await queue.ack(second!.receiptHandle);
  });
});
