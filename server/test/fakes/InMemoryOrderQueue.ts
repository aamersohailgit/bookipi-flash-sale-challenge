import type { OrderMessage, OrderQueue, ReceivedOrder } from '../../src/ports/OrderQueue.js';

export class InMemoryOrderQueue implements OrderQueue {
  readonly published: OrderMessage[] = [];
  readonly acked: string[] = [];
  readonly retried: Array<{ receiptHandle: string; delaySeconds: number }> = [];
  nextReceiveCount = 1;
  /** Called before a publish is recorded; throw from it to simulate SQS failures. */
  beforePublish: (message: OrderMessage) => void = () => {};

  async publish(message: OrderMessage): Promise<void> {
    this.beforePublish(message);
    this.published.push(message);
  }

  async receive(maxMessages: number): Promise<ReceivedOrder[]> {
    return this.published.splice(0, maxMessages).map((body, i) => ({
      body,
      receiptHandle: `${body.userId}-${i}`,
      receiveCount: this.nextReceiveCount,
    }));
  }

  async ack(receiptHandle: string): Promise<void> {
    this.acked.push(receiptHandle);
  }

  async retryLater(receiptHandle: string, delaySeconds: number): Promise<void> {
    this.retried.push({ receiptHandle, delaySeconds });
  }

  async depth(): Promise<{ visible: number; inFlight: number }> {
    return { visible: this.published.length, inFlight: 0 };
  }

  async purge(): Promise<void> {
    this.published.length = 0;
  }
}
