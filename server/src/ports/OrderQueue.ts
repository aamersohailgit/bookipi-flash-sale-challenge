export interface OrderMessage {
  saleId: string;
  userId: string;
  phoneHash: string;
  /** ISO timestamp of when the unit was secured. */
  securedAt: string;
}

export interface ReceivedOrder {
  body: OrderMessage;
  receiptHandle: string;
  /** How many times this message has been delivered, including this one. */
  receiveCount: number;
}

/** At-least-once delivery queue between the API (producer) and the order worker (consumer). */
export interface OrderQueue {
  publish(message: OrderMessage): Promise<void>;
  receive(maxMessages: number, waitSeconds: number): Promise<ReceivedOrder[]>;
  ack(receiptHandle: string): Promise<void>;
  /** Makes the message invisible for `delaySeconds` before it is redelivered. */
  retryLater(receiptHandle: string, delaySeconds: number): Promise<void>;
  depth(): Promise<{ visible: number; inFlight: number }>;
  purge(): Promise<void>;
}
