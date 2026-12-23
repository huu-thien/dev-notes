import type { CSSProperties } from 'react';

/** Logo và màu thương hiệu theo thư mục ghi chú. Không ghi màu: logo đen trắng, lấy theo màu chữ. */
const LOGOS: Record<string, [file: string, color?: string]> = {
  git: ['git', '#f03c2e'],
  csharp: ['csharp', '#512bd4'],
  go: ['go', '#00a0c8'],
  javascript: ['javascript', '#d9b300'],
  typescript: ['typescript', '#3178c6'],
  angular: ['angular', '#dd0031'],
  'html-css': ['html5', '#e34f26'],
  nextjs: ['nextdotjs'],
  react: ['react', '#149eca'],
  rxjs: ['reactivex', '#b7178c'],
  nestjs: ['nestjs', '#e0234e'],
  nodejs: ['nodedotjs', '#5fa04e'],
  mongodb: ['mongodb', '#47a248'],
  'postgres-study-pack': ['postgresql', '#4169e1'],
  redis: ['redis', '#ff4438'],
  'kafka-study-pack': ['apachekafka'],
  mqtt: ['mqtt', '#8a1a8a'],
  aws: ['amazonaws', '#ec8c00'],
  docker: ['docker', '#2496ed'],
  kubernetes: ['kubernetes', '#326ce5'],
  linux: ['linux'],
  nginx: ['nginx', '#009639'],
  terraform: ['terraform', '#844fba'],
  'aws-saa': ['amazonaws', '#ec8c00'],
  'kafka-ccdak': ['apachekafka'],
};

export const hasLogo = (id: string) => id in LOGOS;

export default function TechLogo({ id }: { id: string }) {
  if (!hasLogo(id)) return null;
  const [file, color] = LOGOS[id];
  const url = `url(${process.env.NEXT_PUBLIC_BASE_PATH ?? ''}/logos/tech/${file}.svg)`;
  return <i className="tech-logo" style={{ '--logo': url, '--brand': color } as CSSProperties} aria-hidden />;
}
