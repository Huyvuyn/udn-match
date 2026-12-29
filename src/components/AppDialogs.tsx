import { useEffect, useState } from 'react';
import { AlertDialog, Dialog } from './ui/dialog-clean';
import { Button } from './ui/button-clean';
import { Badge } from './ui/badge-clean';
import { TextField } from './ui/text-field-clean';
import { TextArea } from './ui/text-area-clean';
import { Select } from './ui/select-clean';
import { NumberTicker } from './ui/number-ticker';
import { intentLabel, shortDistrict } from '../lib/api';
import type {
  CurrentUser,
  DateInvitePayload,
  DateSpot,
  DiscoverFilters,
  GenderFilter,
  IntentType,
  MatchItem,
  StudentProfile,
  UdnSchool
} from '../lib/types';

/* ---------- 1. Onboarding Dialog ---------- */
export function OnboardingDialog({
  open,
  user,
  schools,
  onSkip,
  onSubmit
}: {
  open: boolean;
  user: CurrentUser;
  schools: UdnSchool[];
  onSkip: () => void;
  onSubmit: (payload: {
    name: string;
    schoolCode: string;
    major: string;
    studentEmail: string;
    intent: IntentType;
    lookingForGender: GenderFilter;
  }) => Promise<void>;
}) {
  const [name, setName] = useState(user.name);
  const [major, setMajor] = useState(user.major);
  const [intent, setIntent] = useState<IntentType>(user.intent);
  const [lookingForGender, setLookingForGender] = useState<GenderFilter>(user.lookingForGender);
  const [busy, setBusy] = useState(false);

  const handleConfirm = async () => {
    setBusy(true);
    try {
      await onSubmit({
        name: name.trim() || user.name,
        schoolCode: user.schoolCode,
        major: major.trim(),
        studentEmail: user.studentEmail || '',
        intent,
        lookingForGender
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onSkip();
      }}
      width={396}
      title="Thiết lập nhanh hồ sơ SV ĐHĐN"
      description={`${user.schoolFullName} · ${user.studentEmail || ''}`}
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onSkip}>
            Bỏ qua
          </Button>
          <Button variant="primary" size="sm" loading={busy} onClick={handleConfirm}>
            Lưu & tiếp tục ♥
          </Button>
        </>
      }
    >
      <div className="sheet-stack">
        <TextField label="Tên hiển thị" value={name} onChange={(e) => setName(e.target.value)} />
        <TextField
          label="Ngành học"
          value={major}
          onChange={(e) => setMajor(e.target.value)}
          placeholder="VD: Công nghệ Thông tin"
        />
        <div className="form-2col">
          <Select
            label="Mục tiêu"
            value={intent}
            onChange={(v) => setIntent(v as IntentType)}
            options={[
              { value: 'both', label: 'Cả hai' },
              { value: 'love', label: 'Tìm người yêu' },
              { value: 'friends', label: 'Tìm bạn hợp gu' }
            ]}
          />
          <Select
            label="Hiển thị"
            value={lookingForGender}
            onChange={(v) => setLookingForGender(v as GenderFilter)}
            options={[
              { value: 'all', label: 'Mọi người' },
              { value: 'female', label: 'Bạn nữ' },
              { value: 'male', label: 'Bạn nam' }
            ]}
          />
        </div>
      </div>
    </Dialog>
  );
}

/* ---------- 2. Campus Filter Bottom Sheet ---------- */
export function FilterDialog({
  open,
  onOpenChange,
  filters,
  schools,
  areas,
  onApply,
  onReset
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  filters: DiscoverFilters;
  schools: UdnSchool[];
  areas: string[];
  onApply: (next: Partial<DiscoverFilters>) => void;
  onReset: () => void;
}) {
  const [school, setSchool] = useState(filters.school);
  const [area, setArea] = useState(filters.area);
  const [gender, setGender] = useState<GenderFilter>(filters.gender);
  const [q, setQ] = useState(filters.q);

  useEffect(() => {
    if (open) {
      setSchool(filters.school);
      setArea(filters.area);
      setGender(filters.gender);
      setQ(filters.q);
    }
  }, [open, filters]);

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      width={396}
      title="Bộ lọc sinh viên ĐH Đà Nẵng"
      description="Chọn trường thành viên, khu vực hoặc từ khóa sở thích bạn quan tâm."
      footer={
        <>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              onReset();
              onOpenChange(false);
            }}
          >
            Đặt lại
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              onApply({ school, area, gender, q });
              onOpenChange(false);
            }}
          >
            Áp dụng lọc
          </Button>
        </>
      }
    >
      <div className="sheet-stack">
        <Select
          label="Trường thành viên ĐHĐN"
          value={school}
          onChange={setSchool}
          options={[
            { value: 'ALL', label: 'Tất cả trường ĐHĐN' },
            ...schools.map((s) => ({ value: s.code, label: `${s.code} · ${s.name}` }))
          ]}
        />
        <Select
          label="Khu vực Đà Nẵng"
          value={area}
          onChange={setArea}
          options={[
            { value: 'ALL', label: 'Mọi khu vực Đà Nẵng' },
            ...areas.map((a) => ({ value: a, label: a }))
          ]}
        />
        <Select
          label="Giới tính"
          value={gender}
          onChange={(v) => setGender(v as GenderFilter)}
          options={[
            { value: 'all', label: 'Mọi giới tính' },
            { value: 'female', label: 'Bạn nữ' },
            { value: 'male', label: 'Bạn nam' }
          ]}
        />
        <TextField
          label="Tìm ngành học / sở thích"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="VD: Marketing, cầu lông, Mỹ Khê..."
          clearable
        />
      </div>
    </Dialog>
  );
}

/* ---------- 3. Full Student Profile Sheet ---------- */
export function ProfileDetailDialog({
  profile,
  onClose,
  onLike,
  onPass,
  onReport
}: {
  profile: StudentProfile | null;
  onClose: () => void;
  onLike: (profile: StudentProfile) => void;
  onPass: (profile: StudentProfile) => void;
  onReport: (profile: StudentProfile, reason?: string) => Promise<void>;
}) {
  const [confirmReport, setConfirmReport] = useState(false);
  const [reportReason, setReportReason] = useState('Nội dung hoặc hành vi không phù hợp');

  if (!profile) return null;

  return (
    <>
      <Dialog
        open={Boolean(profile)}
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
        width={404}
        title={`${profile.name}, ${profile.age}`}
        description={`${profile.schoolFullName} · ${profile.major} (${profile.cohort})`}
        footer={
          <>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setConfirmReport(true)}
            >
              Ẩn / Báo cáo
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                onClose();
                onPass(profile);
              }}
            >
              Bỏ qua
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                onClose();
                onLike(profile);
              }}
            >
              {profile.intent === 'friends' ? '✦ Kết bạn' : '♥ Thích'}
            </Button>
          </>
        }
      >
        <div className="sheet-stack">
          <img src={profile.avatar} alt={profile.name} className="detail-photo-hero" />

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
            <Badge tone={profile.intent === 'friends' ? 'info' : 'danger'} size="md">
              {intentLabel(profile.intent)}
            </Badge>
            <Badge tone="purple" size="md">
              ✦ {profile.compatibility}% Hợp gu
            </Badge>
            <Badge tone="neutral" size="md">
              📍 {shortDistrict(profile.area)} ({profile.distanceKm} km)
            </Badge>
            {profile.mbti && <Badge tone="neutral">{profile.mbti}</Badge>}
            {profile.zodiac && <Badge tone="neutral">{profile.zodiac}</Badge>}
          </div>

          <p style={{ margin: 0, fontSize: '0.88rem', lineHeight: 1.55 }}>{profile.bio}</p>

          <div>
            <div style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--ink-muted)', marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.12em' }}>
              Sở thích
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {profile.interests.map((tag) => {
                const isShared = profile.sharedInterests.includes(tag);
                return (
                  <Badge key={tag} tone={isShared ? 'danger' : 'neutral'} size="md">
                    {isShared ? '✦ ' : ''}
                    {tag}
                  </Badge>
                );
              })}
            </div>
          </div>

          {profile.prompts.map((pr, i) => (
            <div key={i} className="prompt-note">
              <div className="prompt-note-q">{pr.question}</div>
              <p className="prompt-note-a">{pr.answer}</p>
            </div>
          ))}

          <div className="prompt-note" style={{ borderLeft: '3px solid var(--rose)' }}>
            <div className="prompt-note-q">Đang tìm kiếm</div>
            <p className="prompt-note-a">{profile.lookingFor}</p>
          </div>
        </div>
      </Dialog>

      <Dialog
        open={confirmReport}
        onOpenChange={setConfirmReport}
        width={384}
        title={`Chặn & báo cáo ${profile.name}?`}
        description="Hai bên sẽ bị ẩn hoàn toàn khỏi nhau (Swipe, Thích, Chat và Kèo ĐHĐN)."
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setConfirmReport(false)}>
              Hủy
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={async () => {
                await onReport(profile, reportReason);
                setConfirmReport(false);
                onClose();
              }}
            >
              Xác nhận chặn & báo cáo
            </Button>
          </>
        }
      >
        <div className="sheet-stack">
          <Select
            label="Lý do báo cáo"
            value={reportReason}
            onChange={setReportReason}
            options={[
              { value: 'Nội dung hoặc hành vi không phù hợp', label: 'Nội dung / hành vi không phù hợp' },
              { value: 'Quấy rối hoặc tin nhắn làm phiền', label: 'Quấy rối hoặc làm phiền' },
              { value: 'Nghi ngờ giả mạo thông tin sinh viên', label: 'Nghi ngờ giả mạo thông tin' },
              { value: 'Spam / quảng cáo', label: 'Spam / quảng cáo' }
            ]}
          />
        </div>
      </Dialog>
    </>
  );
}

/* ---------- 4. Super Crush Note Dialog ---------- */
export function SuperCrushDialog({
  profile,
  onClose,
  onSend
}: {
  profile: StudentProfile | null;
  onClose: () => void;
  onSend: (profile: StudentProfile, note: string) => Promise<void>;
}) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setNote('');
  }, [profile?.id]);

  if (!profile) return null;

  const submit = async () => {
    const clean = note.trim();
    if (!clean) return;
    setBusy(true);
    try {
      await onSend(profile, clean);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={Boolean(profile)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      width={396}
      title={`Gửi tín hiệu tới ${profile.name} ★`}
      description={`Kèm lời chào ấn tượng để kết nối ngay với sinh viên ${profile.schoolName}.`}
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onClose}>
            Hủy
          </Button>
          <Button variant="primary" size="sm" loading={busy} disabled={!note.trim()} onClick={submit}>
            ★ Gửi tín hiệu
          </Button>
        </>
      }
    >
      <TextArea
        label="Lời mở lời của bạn"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        minRows={3}
        maxLength={200}
        counter
        placeholder={`VD: Chào ${profile.name}! Thấy bạn cũng mê biển Mỹ Khê và cà phê chạy deadline, tụi mình làm quen nhé?`}
      />
    </Dialog>
  );
}

/* ---------- 5. Match Celebration Dialog ---------- */
export function MatchCelebrationDialog({
  match,
  user,
  icebreakers,
  onClose,
  onOpenChat,
  onQuickSend
}: {
  match: { id: string; profile: StudentProfile } | null;
  user: CurrentUser;
  icebreakers: string[];
  onClose: () => void;
  onOpenChat: (matchId: string) => void;
  onQuickSend: (matchId: string, text: string) => void;
}) {
  if (!match) return null;
  const p = match.profile;

  return (
    <Dialog
      open={Boolean(match)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      width={396}
      title="Tương hợp ĐH Đà Nẵng! ♥"
      description={`Bạn và ${p.name} (${p.schoolCode} · ${p.major}) đã kết nối với nhau.`}
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onClose}>
            Lướt tiếp
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              onClose();
              onOpenChat(match.id);
            }}
          >
            Nhắn tin ngay
          </Button>
        </>
      }
    >
      <div style={{ textAlign: 'center' }}>
        <div className="match-avatars-row">
          <img src={user.avatar} alt={user.name} />
          <span className="match-heart-pill">♥</span>
          <img src={p.avatar} alt={p.name} />
        </div>

        <Badge tone="danger" size="md">
          ✦ <NumberTicker value={p.compatibility} duration={600} />% Hợp gu
        </Badge>

        <p style={{ fontSize: '0.78rem', color: 'var(--ink-muted)', margin: '12px 0 8px' }}>
          Gửi nhanh câu mở lời kiểu Đà Nẵng:
        </p>

        <div className="sheet-stack" style={{ gap: 6 }}>
          {icebreakers.slice(0, 2).map((line) => (
            <button
              key={line}
              type="button"
              className="spot-tile"
              style={{ fontSize: '0.78rem', lineHeight: 1.4 }}
              onClick={() => {
                onClose();
                onQuickSend(match.id, line);
              }}
            >
              “{line}”
            </button>
          ))}
        </div>
      </div>
    </Dialog>
  );
}

/* ---------- 6. Create Hangout Dialog ---------- */
export function CreateHangoutDialog({
  open,
  onOpenChange,
  onCreate
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreate: (payload: Record<string, unknown>) => Promise<void>;
}) {
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Học nhóm');
  const [maxSlots, setMaxSlots] = useState('4');
  const [spot, setSpot] = useState('');
  const [timeText, setTimeText] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!title.trim() || !spot.trim() || !timeText.trim()) return;
    setBusy(true);
    try {
      await onCreate({
        title: title.trim(),
        category,
        maxSlots: Number(maxSlots) || 4,
        spot: spot.trim(),
        timeText: timeText.trim(),
        description: description.trim()
      });
      setTitle('');
      setSpot('');
      setTimeText('');
      setDescription('');
      onOpenChange(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      width={396}
      title="Tạo kèo ĐHĐN mới"
      description="Rủ đồng môn đi cà phê chạy deadline, thể thao hoặc food tour."
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={() => onOpenChange(false)}>
            Hủy
          </Button>
          <Button
            variant="primary"
            size="sm"
            loading={busy}
            disabled={!title.trim() || !spot.trim() || !timeText.trim()}
            onClick={submit}
          >
            Đăng kèo ngay
          </Button>
        </>
      }
    >
      <div className="sheet-stack">
        <TextField
          label="Tên kèo"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="VD: Cà phê chạy bài khu Hòa Khánh"
        />
        <div className="form-2col">
          <Select
            label="Danh mục"
            value={category}
            onChange={setCategory}
            options={[
              { value: 'Học nhóm', label: 'Học nhóm' },
              { value: 'Thể thao', label: 'Thể thao' },
              { value: 'Ăn uống', label: 'Ăn uống' },
              { value: 'Đi chơi', label: 'Đi chơi' }
            ]}
          />
          <TextField
            label="Số lượng tối đa"
            type="number"
            min={2}
            max={12}
            value={maxSlots}
            onChange={(e) => setMaxSlots(e.target.value)}
          />
        </div>
        <TextField
          label="Địa điểm tại Đà Nẵng"
          value={spot}
          onChange={(e) => setSpot(e.target.value)}
          placeholder="VD: Biển Mỹ Khê / Chợ Bắc Mỹ An"
        />
        <TextField
          label="Thời gian"
          value={timeText}
          onChange={(e) => setTimeText(e.target.value)}
          placeholder="VD: Thứ 7 · 16:30"
        />
        <TextArea
          label="Ghi chú thêm"
          optional
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          minRows={2}
          maxLength={240}
          counter
          placeholder="Chi phí dự kiến, trình độ hoặc lời nhắn cho mọi người..."
        />
      </div>
    </Dialog>
  );
}

/* ---------- 7. Da Nang Date Invite Dialog ---------- */
export function DateInviteDialog({
  match,
  spots,
  onClose,
  onSendInvite
}: {
  match: MatchItem | null;
  spots: DateSpot[];
  onClose: () => void;
  onSendInvite: (matchId: string, invite: DateInvitePayload) => void;
}) {
  const [spotId, setSpotId] = useState(spots[0]?.id || 'mykhe');
  const [timeText, setTimeText] = useState('Chiều Thứ 7 · 17:00');
  const [note, setNote] = useState('');

  if (!match) return null;

  const submit = () => {
    const spot = spots.find((s) => s.id === spotId) || spots[0];
    if (!spot || !timeText.trim()) return;
    onSendInvite(match.id, {
      spotId: spot.id,
      spotName: spot.name,
      area: spot.area,
      timeText: timeText.trim(),
      note: note.trim()
    });
    setNote('');
    onClose();
  };

  return (
    <Dialog
      open={Boolean(match)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      width={396}
      title="Hẹn gặp tại Đà Nẵng 📍"
      description={`Chọn địa điểm quen thuộc để rủ ${match.profile.name} đi cùng.`}
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onClose}>
            Hủy
          </Button>
          <Button variant="primary" size="sm" disabled={!timeText.trim()} onClick={submit}>
            Gửi thẻ hẹn gặp
          </Button>
        </>
      }
    >
      <div className="sheet-stack">
        <div className="spot-grid-mobile">
          {spots.map((s) => (
            <button
              key={s.id}
              type="button"
              className={`spot-tile ${s.id === spotId ? 'selected' : ''}`}
              onClick={() => setSpotId(s.id)}
            >
              <strong>{s.name}</strong>
              <span>
                {s.tag} · {s.area}
              </span>
            </button>
          ))}
        </div>
        <TextField
          label="Thời gian dự kiến"
          value={timeText}
          onChange={(e) => setTimeText(e.target.value)}
        />
        <TextField
          label="Lời nhắn thêm"
          optional
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="VD: Hết tiết ghé qua nha, mình mời ly đầu tiên!"
        />
      </div>
    </Dialog>
  );
}

/* ---------- 8. Privacy Policy & Community Safety Dialog ---------- */
export function PrivacyPolicyDialog({
  open,
  onOpenChange
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      width={404}
      title="Bảo mật & Quy tắc SV ĐH Đà Nẵng"
      description="Cam kết quyền riêng tư và môi trường kết nối văn minh."
      footer={
        <Button variant="primary" size="sm" onClick={() => onOpenChange(false)}>
          Đã hiểu
        </Button>
      }
    >
      <div className="sheet-stack">
        <div className="prompt-note">
          <div className="prompt-note-q">1. Xác thực email trường ĐHĐN</div>
          <p className="prompt-note-a" style={{ fontFamily: 'var(--font-sans)', fontSize: '0.82rem' }}>
            Chỉ chấp nhận email sinh viên thuộc 8 đơn vị ĐH Đà Nẵng (DUT, DUE, VKU, UFLS, UED, UTE, SMP, VNUK). Email của bạn được giữ riêng tư, không hiển thị công khai trên thẻ vuốt và chỉ dùng để xác nhận danh tính sinh viên.
          </p>
        </div>

        <div className="prompt-note">
          <div className="prompt-note-q">2. Bảo vệ dữ liệu & ảnh đại diện</div>
          <p className="prompt-note-a" style={{ fontFamily: 'var(--font-sans)', fontSize: '0.82rem' }}>
            Phiên đăng nhập được bảo vệ bằng cookie HttpOnly mã hóa; ảnh đại diện tải lên chỉ hiển thị cho sinh viên ĐHĐN đã đăng nhập. Chúng tôi không bán hoặc chia sẻ dữ liệu cho bên thứ ba.
          </p>
        </div>

        <div className="prompt-note">
          <div className="prompt-note-q">3. Chặn 2 chiều & Xóa tài khoản vĩnh viễn</div>
          <p className="prompt-note-a" style={{ fontFamily: 'var(--font-sans)', fontSize: '0.82rem' }}>
            Khi bạn báo cáo/chặn một tài khoản, hai bên sẽ lập tức bị ẩn hoàn toàn khỏi nhau. Bạn có thể tự xóa tài khoản cùng toàn bộ tin nhắn, ảnh và kèo đã đăng bất cứ lúc nào trong mục Hồ sơ.
          </p>
        </div>
      </div>
    </Dialog>
  );
}
