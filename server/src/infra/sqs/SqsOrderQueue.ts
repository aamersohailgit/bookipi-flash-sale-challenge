import {
  ChangeMessageVisibilityCommand,
  DeleteMessageCommand,
  GetQueueAttributesCommand,
  PurgeQueueCommand,
  ReceiveMessageCommand,
  SendMessageCommand,
  SQSClient,
} from '@aws-sdk/client-sqs';
import { NodeHttpHandler } from '@smithy/node-http-handler';
import type { OrderMessage, OrderQueue, ReceivedOrder } from '../../ports/OrderQueue.js';

/**
 * Same code talks to ElasticMQ locally and Amazon SQS in AWS: only `endpoint` differs.
 * Locally we pass dummy credentials; on AWS the default IAM credential chain is used.
 */
export function createSqsClient(opts: {
  region: string;
  endpoint?: string;
  /** Consumers that long-poll need a request timeout longer than the poll itself. */
  longPollSeconds?: number;
}): SQSClient {
  return new SQSClient({
    region: opts.region,
    // The SDK has no request timeout by default: a hung queue would hang purchases.
    // Producer: ~2 attempts × 1.5 s, then the API compensates and answers 503.
    maxAttempts: 2,
    requestHandler: new NodeHttpHandler({
      connectionTimeout: 1_000,
      requestTimeout: (opts.longPollSeconds ?? 0) * 1_000 + 1_500,
      throwOnRequestTimeout: true, // otherwise the SDK only logs a warning and keeps waiting
    }),
    ...(opts.endpoint && {
      endpoint: opts.endpoint,
      credentials: { accessKeyId: 'local', secretAccessKey: 'local' },
    }),
  });
}

export class SqsOrderQueue implements OrderQueue {
  constructor(
    private readonly client: SQSClient,
    private readonly queueUrl: string,
  ) {}

  async publish(message: OrderMessage): Promise<void> {
    await this.client.send(
      new SendMessageCommand({ QueueUrl: this.queueUrl, MessageBody: JSON.stringify(message) }),
    );
  }

  async receive(maxMessages: number, waitSeconds: number): Promise<ReceivedOrder[]> {
    const { Messages = [] } = await this.client.send(
      new ReceiveMessageCommand({
        QueueUrl: this.queueUrl,
        MaxNumberOfMessages: maxMessages,
        WaitTimeSeconds: waitSeconds,
        MessageSystemAttributeNames: ['ApproximateReceiveCount'],
      }),
    );
    return Messages.filter((m) => m.Body && m.ReceiptHandle).map((m) => ({
      body: JSON.parse(m.Body!) as OrderMessage,
      receiptHandle: m.ReceiptHandle!,
      receiveCount: Number(m.Attributes?.ApproximateReceiveCount ?? 1),
    }));
  }

  async ack(receiptHandle: string): Promise<void> {
    await this.client.send(
      new DeleteMessageCommand({ QueueUrl: this.queueUrl, ReceiptHandle: receiptHandle }),
    );
  }

  async retryLater(receiptHandle: string, delaySeconds: number): Promise<void> {
    await this.client.send(
      new ChangeMessageVisibilityCommand({
        QueueUrl: this.queueUrl,
        ReceiptHandle: receiptHandle,
        VisibilityTimeout: delaySeconds,
      }),
    );
  }

  async depth(): Promise<{ visible: number; inFlight: number }> {
    const { Attributes = {} } = await this.client.send(
      new GetQueueAttributesCommand({
        QueueUrl: this.queueUrl,
        AttributeNames: ['ApproximateNumberOfMessages', 'ApproximateNumberOfMessagesNotVisible'],
      }),
    );
    return {
      visible: Number(Attributes.ApproximateNumberOfMessages ?? 0),
      inFlight: Number(Attributes.ApproximateNumberOfMessagesNotVisible ?? 0),
    };
  }

  async purge(): Promise<void> {
    await this.client.send(new PurgeQueueCommand({ QueueUrl: this.queueUrl }));
  }
}
