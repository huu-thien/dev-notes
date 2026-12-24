import type { Metadata } from 'next';
import Aquarium from '@/components/aquarium/Aquarium';

export const metadata: Metadata = { title: 'Bể cá nhỏ', description: 'Một bể thuỷ sinh để ngắm lúc nghỉ tay: cho cá ăn, gõ kính, tắt đèn đi ngủ.' };

export default function Page() {
  return <Aquarium />;
}
