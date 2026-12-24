/** Logo chính thức của chứng chỉ, nằm trong ô nền riêng để rõ trên cả nền sáng lẫn tối. */
const FILES: Record<string, string> = {
  'aws-saa': 'aws-saa.svg', 'istqb-ctfl': 'istqb-ctfl.webp', 'kafka-ccdak': 'kafka-ccdak.svg', toeic: 'toeic.svg',
};

export default function CertLogo({ id }: { id: string }) {
  if (!FILES[id]) return null;
  // Tên chứng chỉ luôn nằm ngay cạnh nên ảnh không cần chữ thay thế.
  return (
    <span className="cert-logo" data-logo={id}>
      <img src={`${process.env.NEXT_PUBLIC_BASE_PATH ?? ''}/logos/${FILES[id]}`} alt="" />
    </span>
  );
}
