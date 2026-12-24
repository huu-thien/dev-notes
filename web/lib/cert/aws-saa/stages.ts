import type { Stage } from '../types';
import { STAGE as FOUNDATIONS } from './foundations';
import { STAGE as IAM } from './iam';
import { VPC } from './vpc';
import { STAGE as COMPUTE } from './compute';
import { STAGE as SCALING } from './scaling';
import { STAGE as S3 } from './s3';
import { STAGE as STORAGE } from './storage';
import { STAGE as DATABASE } from './database';
import { STAGE as EDGE } from './edge';
import { STAGE as DECOUPLING } from './decoupling';
import { STAGE as SECURITY } from './security';
import { STAGE as RESILIENCE } from './resilience';
import { STAGE as ANALYTICS_MIGRATION } from './analytics-migration';
import { STAGE as COST_EXAM } from './cost-exam';

export const STAGES: Record<string, Stage> = Object.fromEntries(
  [FOUNDATIONS, IAM, VPC, COMPUTE, SCALING, S3, STORAGE, DATABASE, EDGE, DECOUPLING, SECURITY, RESILIENCE, ANALYTICS_MIGRATION, COST_EXAM].map((s) => [s.id, s]),
);
