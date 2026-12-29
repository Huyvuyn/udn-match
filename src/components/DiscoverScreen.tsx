import { useEffect, useRef, useState } from 'react';
import { Button } from './ui/button-clean';
import { EmptyState } from './ui/empty-state-clean';
import {
  CardsIcon,
  CloseXIcon,
  DiagArrowIcon,
  GridIcon,
  HeartIcon,
  RewindIcon,
  SearchIcon,
  SparkleIcon,
  StarIcon
} from '../lib/icons';
import { shortDistrict } from '../lib/api';
import type { DiscoverFilters, FilterIntent, StudentProfile, UdnSchool } from '../lib/types';

interface DiscoverScreenProps {
  profiles: StudentProfile[];
  schools: UdnSchool[];
  filters: DiscoverFilters;
  canRewind: boolean;
  isSwiping: boolean;
  onChangeFilters: (next: DiscoverFilters) => void;
  onOpenProfile: (profile: StudentProfile) => void;
  onOpenSuperCrush: (profile: StudentProfile) => void;
  onSwipe: (profile: StudentProfile, action: 'like' | 'pass') => void;
  onRewind: () => void;
  onResetSwipes: () => void;
  onClearFilters: () => void;
}

export function DiscoverScreen({
  profiles,
  schools,
  filters,
  canRewind,
  isSwiping,
  onChangeFilters,
  onOpenProfile,
  onOpenSuperCrush,
  onSwipe,
  onRewind,
  onResetSwipes,
  onClearFilters
}: DiscoverScreenProps) {
  const [layout, setLayout] = useState<'deck' | 'grid'>('deck');
  const [searchDraft, setSearchDraft] = useState(filters.q);

  // Touch/Pointer Drag state for mobile swipe deck
  const [drag, setDrag] = useState({ x: 0, y: 0, active: false });
  const [flying, setFlying] = useState<'like' | 'pass' | null>(null);
  const dragStartRef = useRef<{ id: number; x: number; y: number } | null>(null);

  const topProfile = profiles[0] ?? null;
  const nextProfile = profiles[1] ?? null;

  useEffect(() => {
    setSearchDraft(filters.q);
  }, [filters.q]);

  useEffect(() => {
    setDrag({ x: 0, y: 0, active: false });
    setFlying(null);
  }, [topProfile?.id]);

  useEffect(() => {
    if (searchDraft === filters.q) return;
    const id = window.setTimeout(() => {
      onChangeFilters({ ...filters, q: searchDraft });
    }, 220);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchDraft]);

  const triggerDeckSwipe = (action: 'like' | 'pass') => {
    if (!topProfile || isSwiping || flying) return;
    setFlying(action);
    window.setTimeout(() => {
      onSwipe(topProfile, action);
    }, 180);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isSwiping || flying) return;
    if ((e.target as HTMLElement).closest('button')) return;
    dragStartRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrag({ x: 0, y: 0, active: true });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = dragStartRef.current;
    if (!start || start.id !== e.pointerId) return;
    setDrag({
      x: e.clientX - start.x,
      y: (e.clientY - start.y) * 0.22,
      active: true
    });
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = dragStartRef.current;
    if (!start || start.id !== e.pointerId) return;
    dragStartRef.current = null;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;

    if (dx > 86) {
      triggerDeckSwipe('like');
    } else if (dx < -86) {
      triggerDeckSwipe('pass');
    } else {
      setDrag({ x: 0, y: 0, active: false });
      if (Math.hypot(dx, dy) < 9 && topProfile) {
        onOpenProfile(topProfile);
      }
    }
  };

  const hasActiveFilters =
    filters.intent !== 'all' ||
    filters.school !== 'ALL' ||
    filters.gender !== 'all' ||
    filters.area !== 'ALL' ||
    Boolean(filters.q.trim());

  const cardTransform = flying
    ? `translate(${flying === 'like' ? '125%' : '-125%'}, -18px) rotate(${flying === 'like' ? 14 : -14}deg)`
    : `translate(${drag.x}px, ${drag.y}px) rotate(${(drag.x * 0.04).toFixed(2)}deg)`;

  const likeAlpha = flying === 'like' ? 1 : Math.min(1, Math.max(0, (drag.x - 24) / 72));
  const passAlpha = flying === 'pass' ? 1 : Math.min(1, Math.max(0, (-drag.x - 24) / 72));

  return (
    <div className={`noir-discover ${layout === 'grid' ? 'is-grid' : ''}`}>
      {/* Intent Tabs + Deck/Grid Switch */}
      <div className="noir-controls-row">
        <div className="noir-intent-group" role="tablist" aria-label="Mục tiêu tìm kiếm">
          {(
            [
              ['all', 'Tất cả'],
              ['love', 'Hẹn hò'],
              ['friends', 'Tìm bạn']
            ] as [FilterIntent, string][]
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              role="tab"
              aria-selected={filters.intent === val}
              className={`noir-intent-btn intent-${val} ${filters.intent === val ? 'active' : ''}`}
              onClick={() => onChangeFilters({ ...filters, intent: val })}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="noir-layout-toggle">
          <button
            type="button"
            className={`noir-icon-sq ${layout === 'deck' ? 'active' : ''}`}
            aria-label="Chế độ vuốt thẻ"
            title="Vuốt thẻ"
            onClick={() => setLayout('deck')}
          >
            <CardsIcon />
          </button>
          <button
            type="button"
            className={`noir-icon-sq ${layout === 'grid' ? 'active' : ''}`}
            aria-label="Chế độ lưới"
            title="Xem dạng lưới"
            onClick={() => setLayout('grid')}
          >
            <GridIcon />
          </button>
        </div>
      </div>

      {/* Horizontal 8-School Filter Rail with authentic school accent dots */}
      <div className="noir-school-rail" role="group" aria-label="Trường thành viên ĐH Đà Nẵng">
        <button
          type="button"
          className={`noir-chip ${filters.school === 'ALL' ? 'active' : ''}`}
          onClick={() => onChangeFilters({ ...filters, school: 'ALL' })}
        >
          8 Trường
        </button>
        {schools.map((s) => (
          <button
            key={s.code}
            type="button"
            className={`noir-chip ${filters.school === s.code ? 'active' : ''}`}
            onClick={() => onChangeFilters({ ...filters, school: s.code })}
          >
            <span className="school-dot" style={{ background: s.color }} aria-hidden="true" />
            {s.code}
          </button>
        ))}
      </div>

      {/* Search bar in grid view */}
      {layout === 'grid' && (
        <label className="noir-search-bar">
          <SearchIcon />
          <input
            type="search"
            value={searchDraft}
            onChange={(e) => setSearchDraft(e.target.value)}
            placeholder="Tìm tên, ngành, quán tủ Đà Nẵng..."
            aria-label="Tìm kiếm sinh viên"
          />
        </label>
      )}

      {/* Empty State */}
      {profiles.length === 0 ? (
        <div style={{ flex: 1, display: 'grid', placeItems: 'center' }}>
          <EmptyState
            tall
            icon={<SparkleIcon />}
            title={hasActiveFilters ? 'Không tìm thấy hồ sơ' : 'Bạn đã xem hết hôm nay'}
            text={
              hasActiveFilters
                ? 'Thử mở rộng bộ lọc trường ĐHĐN hoặc mục tiêu tìm kiếm.'
                : 'Làm mới danh sách để xem lại sinh viên 8 trường Đại học Đà Nẵng.'
            }
            action={
              hasActiveFilters ? (
                <Button variant="primary" size="sm" onClick={onClearFilters}>
                  Xóa bộ lọc
                </Button>
              ) : (
                <Button variant="primary" size="sm" onClick={onResetSwipes}>
                  Làm mới danh sách
                </Button>
              )
            }
          />
        </div>
      ) : layout === 'deck' && topProfile ? (
        <>
          {/* Phone-First Full-Color Swipe Card on Noir Stage */}
          <div className="swipe-deck-area">
            {nextProfile && (
              <div className="swipe-card-back" aria-hidden="true">
                <img src={nextProfile.avatar} alt="" />
              </div>
            )}

            <div
              key={topProfile.id}
              className="swipe-card"
              style={{
                transform: cardTransform,
                transition: drag.active
                  ? 'none'
                  : 'transform 0.24s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.24s ease',
                opacity: flying ? 0.2 : 1
              }}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerEnd}
              onPointerCancel={() => {
                dragStartRef.current = null;
                setDrag({ x: 0, y: 0, active: false });
              }}
            >
              <img
                src={topProfile.avatar}
                alt={topProfile.name}
                className="swipe-card-photo"
              />

              {/* Subtle dashed slhtte architectural frame */}
              <div className="swipe-card-guides" aria-hidden="true" />

              {/* Top Meta: Online status + School color + Intent Pill */}
              <div className="swipe-card-top">
                <span className="swipe-index-tag">
                  {topProfile.online ? (
                    <span className="swipe-live-dot" title="Đang online" />
                  ) : (
                    <span className="school-dot" style={{ background: topProfile.schoolColor }} />
                  )}
                  {topProfile.schoolCode} · {shortDistrict(topProfile.area)} · {topProfile.distanceKm}KM
                </span>

                <span className={`swipe-intent-pill tone-${topProfile.intent}`}>
                  {topProfile.intent === 'love'
                    ? '♥ Hẹn hò'
                    : topProfile.intent === 'friends'
                      ? '✦ Tìm bạn'
                      : '✦ Hẹn hò & Bạn'}
                </span>
              </div>

              {/* Swipe Stamps */}
              {likeAlpha > 0.05 && (
                <div className="swipe-stamp like" style={{ opacity: likeAlpha }}>
                  {topProfile.intent === 'friends' ? 'KẾT BẠN ↗' : 'THÍCH ♥'}
                </div>
              )}
              {passAlpha > 0.05 && (
                <div className="swipe-stamp pass" style={{ opacity: passAlpha }}>
                  BỎ QUA ×
                </div>
              )}

              {/* Bottom Student Identity Scrim */}
              <div className="swipe-card-scrim">
                <div className="swipe-name-row">
                  <h2 className="swipe-name">
                    {topProfile.name}, <i>{topProfile.age}</i>
                    {topProfile.verified && (
                      <span className="verified-check" title="Đã xác thực SV ĐHĐN">
                        ✓
                      </span>
                    )}
                  </h2>
                  <span className="swipe-compat">✦ {topProfile.compatibility}% HỢP</span>
                </div>

                <p className="swipe-sub">
                  <span
                    className="school-dot"
                    style={{ background: topProfile.schoolColor, display: 'inline-block', marginRight: 6 }}
                  />
                  {topProfile.schoolName} · {topProfile.major} ({topProfile.cohort})
                </p>

                <p className="swipe-bio">{topProfile.bio}</p>

                <div className="swipe-tags">
                  {topProfile.interests.slice(0, 3).map((tag) => {
                    const shared = topProfile.sharedInterests.includes(tag);
                    return (
                      <span key={tag} className={`swipe-tag ${shared ? 'shared' : ''}`}>
                        {shared ? '✦ ' : ''}
                        {tag}
                      </span>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Thumb-Zone Action Bar with Semantic Accents */}
          <div className="swipe-action-dock" role="group" aria-label="Hành động ghép đôi">
            <button
              type="button"
              className="act-btn act-rewind"
              disabled={!canRewind || isSwiping}
              aria-label="Hoàn tác hồ sơ vừa bỏ qua"
              title="Hoàn tác"
              onClick={onRewind}
            >
              <RewindIcon />
            </button>

            <button
              type="button"
              className="act-btn act-pass"
              disabled={isSwiping}
              aria-label="Bỏ qua"
              title="Bỏ qua"
              onClick={() => triggerDeckSwipe('pass')}
            >
              <CloseXIcon />
            </button>

            <button
              type="button"
              className="act-btn act-star"
              disabled={isSwiping}
              aria-label="Gửi lời chào đặc biệt"
              title="Gửi lời chào đặc biệt"
              onClick={() => onOpenSuperCrush(topProfile)}
            >
              <StarIcon />
            </button>

            <button
              type="button"
              className={`act-btn act-like ${topProfile.intent === 'friends' ? 'mode-friends' : ''}`}
              disabled={isSwiping}
              aria-label={topProfile.intent === 'friends' ? 'Kết bạn hợp gu' : 'Thả tim'}
              title={topProfile.intent === 'friends' ? 'Kết bạn' : 'Thả tim'}
              onClick={() => triggerDeckSwipe('like')}
            >
              <HeartIcon filled />
            </button>

            <button
              type="button"
              className="act-btn act-detail"
              aria-label="Xem chi tiết hồ sơ"
              title="Chi tiết hồ sơ"
              onClick={() => onOpenProfile(topProfile)}
            >
              <DiagArrowIcon />
            </button>
          </div>
        </>
      ) : (
        /* 2-Column Full-Color Portrait Grid on Dark Noir */
        <div className="noir-grid">
          {profiles.map((p) => (
            <article key={p.id} className="noir-gcard">
              <div className="noir-gphoto" onClick={() => onOpenProfile(p)}>
                <img src={p.avatar} alt={p.name} loading="lazy" />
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
                    className={`noir-gbtn-primary ${p.intent === 'friends' ? 'tone-friends' : ''}`}
                    disabled={isSwiping}
                    onClick={() => onSwipe(p, 'like')}
                  >
                    {p.intent === 'friends' ? 'KẾT BẠN' : 'THÍCH ♥'}
                  </button>
                  <button
                    type="button"
                    className="noir-gbtn-ghost"
                    onClick={() => onOpenProfile(p)}
                  >
                    Xem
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
