import type { Stage } from '../types';
import { VPC } from './vpc';

export const STAGES: Record<string, Stage> = { [VPC.id]: VPC };
