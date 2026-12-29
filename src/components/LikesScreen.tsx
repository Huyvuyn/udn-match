import { Badge } from './ui/badge-clean';
import { Button } from './ui/button-clean';
import { EmptyState } from './ui/empty-state-clean';
import { NotificationStack, type Notice } from './ui/notification-stack-clean';
import { DiagArrowIcon, HeartIcon } from '../lib/icons';
import { shortDistrict } from '../lib/api';
import type { StudentProfile } from '../lib/types';

interface LikesScreenProps {
  likesYou: StudentProfile[];
  verified: boolean;
  onOpenProfile: (profile: StudentProfile) => void;
  onSwipe: (profile: StudentProfile, action: 'like' | 'pass') => void;
  onGoDiscover: () => void;
  onGoProfile: () => void;
}

export function LikesScreen({
  likesYou,
  verified,
  onOpenProfile,
  onSwipe,
  onGoDiscover,
  onGoProfile
}: LikesScreenProps) {
  const notices: Notice[] = [
    ...(likesYou.length > 0
      ? [
          {
            id: 'likes-live-tip',
            badge: 'TÍN HIỆU ĐHĐN',
            title: `${likesYou.length} sinh viên đã thả tim bạn`,
            text: 'Chạm "MATCH" để mở cuộc trò chuyện và hẹn cà phê hoặc dạo biển Mỹ Khê.',
            pattern: 'orbit' as const
          }
        ]
      : []),
    {
      id: 'udn-verify-tip',
      badge: verified ? 'SV ĐHĐN ✓' : 'XÁC THỰC',
      title: verified ? 'Đã xác thực email .udn.vn' : 'Xác thực email sinh viên .udn.vn',
      text: verified
        ? 'Hồ sơ của bạn được ưu tiên hiển thị trong cộng đồng Đại học Đà Nẵng.'
        : 'Thêm email trường thuộc ĐHĐN để nhận dấu xác thực sinh viên.',
      action: verified ? undefined : { label: 'Cập nhật hồ sơ', onClick: onGoProfile },
      pattern: 'rays' as const
    }
  ];

  return (
    <div className="noir-screen">
      <div className="noir-sec-head">
        <div>
          <p className="noir-eyebrow">02 · TÍN HIỆU ĐỒNG MÔN</p>
          <h1 className="noir-title">
            THÍCH BẠN <i>đang chờ.</i>
          </h1>
        </div>
        {likesYou.length > 0 && <Badge tone="danger" count={likesYou.length} size="md" />}
      </div>

      {notices.length > 0 && (
        <div style={{ flexShrink: 0 }}>
          <NotificationStack notices={notices} />
        </div>
      )}

      {likesYou.length === 0 ? (
        <EmptyState
          tall
          icon={<HeartIcon />}
          title="Chưa có lượt thích mới"
          text="Vuốt thẻ hoặc tham gia Kèo ĐHĐN để nhiều đồng môn biết tới hồ sơ của bạn hơn."
          action={
            <Button variant="primary" size="sm" onClick={onGoDiscover}>
              Quay lại Swipe
            </Button>
          }
        />
      ) : (
        <div className="noir-grid">
          {likesYou.map((p) => (
            <article key={p.id} className="noir-gcard">
              <div className="noir-gphoto" onClick={() => onOpenProfile(p)}>
                <img src={p.avatar} alt={p.name} />
                <span className="noir-gbadge-l">
                  <span className="school-dot" style={{ background: p.schoolColor }} />
                  {p.schoolCode}
                </span>
                <span className="noir-gbadge-r">✦ {p.compatibility}%</span>
              </div>

              <div className="noir-gbody">
                <h3 className="noir-gname" onClick={() => onOpenProfile(p)}>
                  {p.name}, <i>{p.age}</i>
                </h3>
                <p className="noir-gmeta">
                  {p.major} · {shortDistrict(p.area)}
                </p>
                <div className="noir-gactions">
                  <button
                    type="button"
                    className="noir-gbtn-primary"
                    onClick={() => onSwipe(p, 'like')}
                  >
                    MATCH
                    <DiagArrowIcon />
                  </button>
                  <button
                    type="button"
                    className="noir-gbtn-ghost"
                    onClick={() => onSwipe(p, 'pass')}
                  >
                    Bỏ
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
