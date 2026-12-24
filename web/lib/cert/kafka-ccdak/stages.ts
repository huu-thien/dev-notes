import type { Stage } from '../types';
import { STAGE as FOUNDATIONS } from './foundations';
import { STAGE as STORAGE } from './storage';
import { STAGE as PRODUCER } from './producer';
import { STAGE as CONSUMER } from './consumer';
import { STAGE as DELIVERY } from './delivery';
import { STAGE as SCHEMA } from './schema';
import { STAGE as CONNECT } from './connect';
import { STAGE as STREAMS } from './streams';
import { STAGE as OPERATIONS } from './operations';

export const STAGES: Record<string, Stage> = Object.fromEntries(
  [FOUNDATIONS, STORAGE, PRODUCER, CONSUMER, DELIVERY, SCHEMA, CONNECT, STREAMS, OPERATIONS].map((s) => [s.id, s]),
);
