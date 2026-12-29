import { useState } from 'react';
import { SegmentedControl } from './ui/segmented-control-clean';
import { Card, CardContent, CardFooter, CardHeader } from './ui/card-clean';
import { Avatar } from './ui/avatar-clean';
import { Badge } from './ui/badge-clean';
import { Button } from './ui/button-clean';
import { ReactionBar } from './ui/reaction-bar-clean';
import { PlusIcon, TrashIcon } from '../lib/icons';
import type { HangoutItem } from '../lib/types';

interface HangoutsScreenProps {
  hangouts: HangoutItem[];
  onToggleJoin: (hangoutId: string) => void;
  onDeleteHangout: (hangoutId: string) => Promise<void>;
  onOpenCreate: () => void;
  onToast: (msg: string) => void;
}

const CATEGORIES = ['Tất cả', 'Của bạn', 'Học nhóm', 'Thể thao', 'Ăn uống', 'Đi chơi'] as const;

function categoryTone(cat: string): 'info' | 'success' | 'warning' | 'purple' {
  if (cat === 'Học nhóm') return 'info';
  if (cat === 'Thể thao') return 'success';
  if (cat === 'Ăn uống') return 'warning';
  return 'purple';
}

export function HangoutsScreen({
  hangouts,
  onToggleJoin,
  onDeleteHangout,
  onOpenCreate,
  onToast
}: HangoutsScreenProps) {
  const [category, setCategory] = useState<string>('Tất cả');
  const [busyId, setBusyId] = useState<string | null>(null);

  const visible =
    category === 'Tất cả'
      ? hangouts
      : category === 'Của bạn'
        ? hangouts.filter((h) => h.isOwner || h.joined)
        : hangouts.filter((h) => h.category === category);

  const handleToggle = async (id: string) => {
    setBusyId(id);
    try {
      await onToggleJoin(id);
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    try {
      await onDeleteHangout(id);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="noir-screen">
      <div className="noir-sec-head">
        <div>
          <p className="noir-eyebrow">03 · GẶP GỠ ĐÀ NẴNG</p>
          <h1 className="noir-title">
            KÈO ĐHĐN <i>cùng đi.</i>
          </h1>
        </div>

        <Button variant="primary" size="sm" icon={<PlusIcon />} onClick={onOpenCreate}>
          Tạo kèo
        </Button>
      </div>

      <SegmentedControl
        aria-label="Danh mục kèo ĐHĐN"
        size="sm"
        value={category}
        onChange={setCategory}
        options={CATEGORIES.map((c) => ({ value: c, label: c }))}
      />

      <div className="noir-hangout-list">
        {visible.map((h, idx) => {
          const pct = Math.min(100, Math.round((h.currentCount / h.maxSlots) * 100));
          const isFull = !h.joined && h.currentCount >= h.maxSlots;

          return (
            <Card key={h.id} as="article">
              <CardHeader
                icon={<Avatar name={h.hostName} src={h.hostAvatar} size={32} />}
                title={h.title}
                description={`${h.hostName}${h.isOwner ? ' (Bạn)' : ''} · ${h.hostSchool} (${h.hostSchoolName})`}
                action={
                  <div style={{ display: 'flex', gap: 5, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                    {h.isOwner && <Badge tone="danger">Của bạn</Badge>}
                    <Badge tone={categoryTone(h.category)}>{h.category}</Badge>
                  </div>
                }
              />

              <CardContent>
                {h.description && (
                  <p style={{ margin: '0 0 10px', fontSize: '0.82rem', color: 'var(--ink-soft)', lineHeight: 1.5 }}>
                    {h.description}
                  </p>
                )}

                <div className="hangout-meta-box">
                  <span>
                    📍 <strong>{h.spot}</strong>
                  </span>
                  <span>🕒 {h.timeText}</span>
                </div>

                <div className="slot-progress">
                  <div className="slot-progress-head">
                    <span>Đã tham gia</span>
                    <span>
                      {h.currentCount}/{h.maxSlots} SV
                    </span>
                  </div>
                  <div className="slot-track">
                    <div className="slot-fill" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              </CardContent>

              <CardFooter>
                <ReactionBar
                  actions={['like', 'share']}
                  reactions={{
                    like: { count: 4 + ((idx * 3) % 9) },
                    share: { count: 1 + (idx % 4) }
                  }}
                  onReact={(key) => {
                    if (key === 'share') onToast('Đã sao chép lời mời kèo ĐHĐN');
                  }}
                />
                <div style={{ marginInlineStart: 'auto', display: 'flex', gap: 6, alignItems: 'center' }}>
                  {h.isOwner ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={<TrashIcon />}
                      loading={busyId === h.id}
                      onClick={() => handleDelete(h.id)}
                    >
                      Xóa kèo
                    </Button>
                  ) : (
                    <Button
                      variant={h.joined ? 'secondary' : 'primary'}
                      size="sm"
                      disabled={isFull}
                      loading={busyId === h.id}
                      onClick={() => handleToggle(h.id)}
                    >
                      {h.joined ? '✓ Đã tham gia' : isFull ? 'Đã đủ slot' : 'Tham gia'}
                    </Button>
                  )}
                </div>
              </CardFooter>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
