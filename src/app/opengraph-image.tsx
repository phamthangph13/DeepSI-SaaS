import { ImageResponse } from 'next/og';

export const size = {
  width: 1200,
  height: 630,
};

export const contentType = 'image/png';

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          backgroundColor: '#EFF6FF',
          border: '16px solid #0EA5E9',
          padding: '64px',
          fontFamily: 'sans-serif',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          <svg width="52" height="52" viewBox="0 0 40 40" fill="none">
            <rect x="2" y="4" width="9" height="32" rx="4.5" fill="#0F172A" />
            <path
              d="M14 4H21C30.3888 4 38 11.1634 38 20C38 28.8366 30.3888 36 21 36H14V4Z"
              fill="#0EA5E9"
            />
            <circle cx="24" cy="20" r="7.5" fill="#FFFFFF" />
            <circle cx="25.5" cy="20" r="3.4" fill="#0EA5E9" />
          </svg>
          <div style={{ display: 'flex', fontSize: '40px', fontWeight: 700 }}>
            <span style={{ color: '#0F172A' }}>deep</span>
            <span style={{ color: '#0EA5E9' }}>si</span>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div style={{ fontSize: '52px', fontWeight: 700, color: '#0F172A', lineHeight: 1.15 }}>
            Tuyển đúng vị trí bạn thiếu. Không phải trả lương trực ca.
          </div>
          <div style={{ fontSize: '26px', color: '#475569', lineHeight: 1.4 }}>
            Đội ngũ Nhân sự CSKH & Sales AI chạy 24/7 trên DeepSI-M1 · Free 1B Token/tháng · Mythos Không giới hạn
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            borderTop: '2px solid #BAE6FD',
            paddingTop: '24px',
            fontSize: '22px',
            color: '#0369A1',
            fontWeight: 600,
          }}
        >
          <span>Hệ thống của bạn không bao giờ ngủ.</span>
          <span>deepsi.vn</span>
        </div>
      </div>
    ),
    { ...size }
  );
}
