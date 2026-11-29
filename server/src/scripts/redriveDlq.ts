/** Usage: node dist/scripts/redriveDlq.js — moves dead-lettered orders back for processing. */
import { bootstrap } from '../bootstrap.js';
import { loadConfig } from '../config.js';
import { createLogger } from '../logger.js';
import { redriveDeadLetters } from './redrive.js';

const logger = createLogger('redrive');
const c = await bootstrap(loadConfig(), logger);
if (!c.dlq) throw new Error('SQS_DLQ_URL is not configured');
logger.info({ moved: await redriveDeadLetters(c.dlq, c.queue) }, 'dead letters redriven');
await c.shutdown();
