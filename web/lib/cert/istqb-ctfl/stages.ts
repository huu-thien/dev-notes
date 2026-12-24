import type { Stage } from '../types';
import { STAGE as FUNDAMENTALS } from './fundamentals';
import { STAGE as SDLC } from './sdlc';
import { STAGE as STATIC } from './static';
import { STAGE as TECHNIQUES } from './techniques';
import { STAGE as MANAGEMENT } from './management';
import { STAGE as TOOLS } from './tools';

export const STAGES: Record<string, Stage> = Object.fromEntries(
  [FUNDAMENTALS, SDLC, STATIC, TECHNIQUES, MANAGEMENT, TOOLS].map((s) => [s.id, s]),
);
