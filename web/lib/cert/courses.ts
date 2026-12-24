import { EXAM as AWS_EXAM } from './aws-saa/exam';
import { ROADMAP as AWS_ROADMAP } from './aws-saa/roadmap';
import { STAGES as AWS_STAGES } from './aws-saa/stages';
import { EXAM as ISTQB_EXAM } from './istqb-ctfl/exam';
import { ROADMAP as ISTQB_ROADMAP } from './istqb-ctfl/roadmap';
import { STAGES as ISTQB_STAGES } from './istqb-ctfl/stages';
import { EXAM as KAFKA_EXAM } from './kafka-ccdak/exam';
import { ROADMAP as KAFKA_ROADMAP } from './kafka-ccdak/roadmap';
import { STAGES as KAFKA_STAGES } from './kafka-ccdak/stages';
import { TOEIC_ROADMAP } from './toeic/roadmap';
import { TOEIC_STAGES } from './toeic/stages';
import { TOEIC_VOCAB } from './toeic/vocab';
import { AWS_SAA_META, ISTQB_CTFL_META, KAFKA_CCDAK_META, TOEIC_META, type CourseMeta } from './meta';
import type { Question, RoadmapItem, Stage, VocabTopic } from './types';

export interface Course extends CourseMeta {
  roadmap: RoadmapItem[];
  stages: Record<string, Stage>;
  /** Đề thi thử hoặc bộ từ vựng, tuỳ khoá. */
  exam?: Question[];
  vocab?: VocabTopic[];
}

export const COURSES: Record<string, Course> = {
  [AWS_SAA_META.id]: { ...AWS_SAA_META, roadmap: AWS_ROADMAP, stages: AWS_STAGES, exam: AWS_EXAM },
  [ISTQB_CTFL_META.id]: { ...ISTQB_CTFL_META, roadmap: ISTQB_ROADMAP, stages: ISTQB_STAGES, exam: ISTQB_EXAM },
  [KAFKA_CCDAK_META.id]: { ...KAFKA_CCDAK_META, roadmap: KAFKA_ROADMAP, stages: KAFKA_STAGES, exam: KAFKA_EXAM },
  [TOEIC_META.id]: { ...TOEIC_META, roadmap: TOEIC_ROADMAP, stages: TOEIC_STAGES, vocab: TOEIC_VOCAB },
};
