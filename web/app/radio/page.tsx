import type { Metadata } from 'next';
import RainRadio from '@/components/radio/RainRadio';

export const metadata: Metadata = { title: 'Đài radio đêm mưa' };

export default function RadioPage() {
  return <RainRadio />;
}
