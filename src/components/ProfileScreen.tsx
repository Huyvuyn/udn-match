import { useEffect, useState } from 'react';
import { Card, CardContent, CardFooter, CardHeader } from './ui/card-clean';
import { Badge } from './ui/badge-clean';
import { Button } from './ui/button-clean';
import { TextField } from './ui/text-field-clean';
import { TextArea } from './ui/text-area-clean';
import { Select } from './ui/select-clean';
import { TagInput } from './ui/tag-input-clean';
import { TipsPanel } from './ui/tips-panel-clean';
import { Switch } from './ui/switch-clean';
import { AlertDialog } from './ui/dialog-clean';
import { LogoutIcon, ShieldCheckIcon, TrashIcon } from '../lib/icons';
import type { CurrentUser, GenderFilter, GenderType, IntentType, UdnSchool } from '../lib/types';

interface ProfileScreenProps {
  user: CurrentUser;
  schools: UdnSchool[];
  areas: string[];
  interestSuggestions: string[];
  onOpenOnboarding: () => void;
  onOpenPrivacy: () => void;
  onLogout: () => void;
  onDeleteAccount: () => Promise<void>;
  onSaveProfile: (payload: Record<string, unknown>) => Promise<void>;
  onToast: (msg: string) => void;
}

export function ProfileScreen({
  user,
  areas,
  interestSuggestions,
  onOpenOnboarding,
  onOpenPrivacy,
  onLogout,
  onDeleteAccount,
  onSaveProfile,
  onToast
}: ProfileScreenProps) {
  const [name, setName] = useState(user.name);
  const [age, setAge] = useState(String(user.age));
  const [major, setMajor] = useState(user.major || '');
  const [cohort, setCohort] = useState(user.cohort || '');
  const [area, setArea] = useState(user.area);
  const [intent, setIntent] = useState<IntentType>(user.intent);
  const [gender, setGender] = useState<GenderType>(user.gender);
  const [lookingForGender, setLookingForGender] = useState<GenderFilter>(user.lookingForGender);
  const [bio, setBio] = useState(user.bio || '');
  const [interests, setInterests] = useState<string[]>(user.interests || []);
  const [showOnCover, setShowOnCover] = useState<boolean>(user.showOnCover !== false);
  const [pendingAvatar, setPendingAvatar] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  useEffect(() => {
    setName(user.name);
    setAge(String(user.age));
    setMajor(user.major || '');
    setCohort(user.cohort || '');
    setArea(user.area);
    setIntent(user.intent);
    setGender(user.gender);
    setLookingForGender(user.lookingForGender);
    setBio(user.bio || '');
    setInterests(user.interests || []);
    setShowOnCover(user.showOnCover !== false);
  }, [user]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      onToast('Vui lòng chọn ảnh nhỏ hơn 5MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setPendingAvatar(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const toggleSuggestedInterest = (tag: string) => {
    if (interests.includes(tag)) {
      setInterests(interests.filter((t) => t !== tag));
    } else if (interests.length < 8) {
      setInterests([...interests, tag]);
    } else {
      onToast('Tối đa 8 sở thích nổi bật nhất thôi nhé!');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        name: name.trim(),
        age: Number(age) || 20,
        major: major.trim(),
        cohort: cohort.trim(),
        area,
        intent,
        gender,
        lookingForGender,
        bio: bio.trim(),
        interests,
        showOnCover,
        onboardingCompleted: true
      };
      if (pendingAvatar) payload.avatar = pendingAvatar;
      await onSaveProfile(payload);
      setPendingAvatar(null);
    } finally {
      setSaving(false);
    }
  };

  const avatarPreview = pendingAvatar || user.avatar;

  return (
    <div className="noir-screen">
      <div className="noir-sec-head">
        <div>
          <p className="noir-eyebrow">05 · DANH TÍNH SV ĐHĐN</p>
          <h1 className="noir-title">
            HỒ SƠ <i>cá nhân.</i>
          </h1>
        </div>
        <Badge tone="success" size="md">
          ✓ SV {user.schoolCode}
        </Badge>
      </div>

      {/* Verified University Email Identity Lock Banner */}
      <div className="profile-verified-lock">
        <div className="profile-verified-info">
          <span className="profile-verified-icon">
            <ShieldCheckIcon />
          </span>
          <div className="profile-verified-text">
            <strong>{user.studentEmail}</strong>
            <span>
              <span
                className="school-dot"
                style={{ background: user.schoolColor, marginRight: 5 }}
              />
              {user.schoolFullName} · Đã xác thực OTP
            </span>
          </div>
        </div>
        <button type="button" className="profile-logout-btn" onClick={onLogout}>
          <LogoutIcon />
          <span>Đăng xuất</span>
        </button>
      </div>

      {/* Identity Card */}
      <div className="profile-hero-card">
        <img src={avatarPreview} alt={name} className="profile-hero-photo" />
        <div style={{ flex: 1, minWidth: 0 }}>
          <strong
            style={{
              display: 'block',
              fontFamily: 'var(--font-serif)',
              fontSize: '1.2rem',
              fontWeight: 500
            }}
          >
            {name || user.name}, <i>{age || user.age}</i>
          </strong>
          <span
            style={{
              display: 'block',
              fontSize: '0.72rem',
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              color: 'var(--ink-muted)',
              marginTop: 3
            }}
          >
            {user.schoolCode} · {major || 'Sinh viên ĐHĐN'} ({cohort || 'K23'})
          </span>
          <div style={{ marginTop: 10, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                height: 28,
                padding: '0 10px',
                border: '1px solid var(--line-strong)',
                fontSize: '10.5px',
                letterSpacing: '0.1em',
                textTransform: 'uppercase',
                cursor: 'pointer'
              }}
            >
              Đổi ảnh
              <input type="file" accept="image/*" hidden onChange={handleFileChange} />
            </label>
            <button
              type="button"
              onClick={onOpenOnboarding}
              style={{
                height: 28,
                padding: '0 10px',
                border: '1px dashed var(--line-dashed)',
                fontSize: '10.5px',
                letterSpacing: '0.1em',
                textTransform: 'uppercase',
                color: 'var(--ink-soft)'
              }}
            >
              Thiết lập nhanh
            </button>
          </div>
        </div>
      </div>

      {/* Student Profile Form */}
      <form onSubmit={handleSave}>
        <Card>
          <CardHeader
            title="Thông tin sinh viên ĐH Đà Nẵng"
            description="Trường và email được khóa theo tài khoản ĐHĐN đã xác thực khi đăng nhập."
          />
          <CardContent>
            <div className="profile-form-stack">
              <div className="form-2col">
                <TextField
                  label="Tên hiển thị"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
                <TextField
                  label="Tuổi"
                  type="number"
                  min={18}
                  max={30}
                  value={age}
                  onChange={(e) => setAge(e.target.value)}
                  required
                />
              </div>

              <div className="form-2col">
                <TextField
                  label="Ngành học"
                  value={major}
                  onChange={(e) => setMajor(e.target.value)}
                />
                <TextField
                  label="Khóa"
                  value={cohort}
                  onChange={(e) => setCohort(e.target.value)}
                  placeholder="K23 / K49"
                />
              </div>

              <Select
                label="Khu vực tại Đà Nẵng"
                value={area}
                onChange={(val) => setArea(val)}
                options={areas.map((a) => ({ value: a, label: a }))}
              />

              <Select
                label="Mục tiêu tham gia"
                value={intent}
                onChange={(val) => setIntent(val as IntentType)}
                options={[
                  { value: 'both', label: 'Cả hai (Hẹn hò & Tìm bạn)' },
                  { value: 'love', label: 'Tìm người yêu' },
                  { value: 'friends', label: 'Tìm bạn hợp gu / Học nhóm' }
                ]}
              />

              <div className="form-2col">
                <Select
                  label="Giới tính"
                  value={gender}
                  onChange={(val) => setGender(val as GenderType)}
                  options={[
                    { value: 'male', label: 'Nam' },
                    { value: 'female', label: 'Nữ' },
                    { value: 'other', label: 'Khác' }
                  ]}
                />
                <Select
                  label="Muốn xem"
                  value={lookingForGender}
                  onChange={(val) => setLookingForGender(val as GenderFilter)}
                  options={[
                    { value: 'all', label: 'Mọi người' },
                    { value: 'female', label: 'Bạn nữ' },
                    { value: 'male', label: 'Bạn nam' }
                  ]}
                />
              </div>

              <TextArea
                label="Giới thiệu bản thân"
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                minRows={3}
                maxLength={400}
                counter
                placeholder="Chia sẻ ngắn về trường học, quán tủ Đà Nẵng hoặc gu của bạn..."
              />

              <TagInput
                label="Sở thích của bạn (tối đa 8)"
                value={interests}
                onChange={setInterests}
                max={8}
                placeholder="Nhập sở thích rồi nhấn Enter..."
              />

              <div className="hobby-quick-chips">
                {interestSuggestions.slice(0, 10).map((tag) => {
                  const selected = interests.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      className={`hobby-chip-btn ${selected ? 'selected' : ''}`}
                      onClick={() => toggleSuggestedInterest(tag)}
                    >
                      {selected ? '✓ ' : '+ '}
                      {tag}
                    </button>
                  );
                })}
              </div>

              <div className="profile-cover-toggle">
                <Switch
                  checked={showOnCover}
                  onChange={(e) => setShowOnCover(e.target.checked)}
                  label="Hiển thị ảnh đại diện trên màn hình bìa Liquid"
                  description="Ảnh thật bạn tải lên sẽ trôi nhẹ cùng ảnh sinh viên ĐHĐN khác trên trang đầu."
                />
              </div>
            </div>
          </CardContent>
          <CardFooter>
            <div style={{ marginInlineStart: 'auto' }}>
              <Button type="submit" variant="primary" size="md" loading={saving}>
                Lưu thay đổi hồ sơ
              </Button>
            </div>
          </CardFooter>
        </Card>
      </form>

      <TipsPanel
        title="An toàn sinh viên ĐH Đà Nẵng"
        tips={[
          {
            id: 'tip-udn-email',
            title: 'Xác thực email .udn.vn',
            description: 'Dùng email đuôi @*.udn.vn để chứng minh bạn là sinh viên thuộc ĐH Đà Nẵng.',
            action: 'Đã hiểu',
            doneLabel: 'Đã xác nhận',
            primary: true
          },
          {
            id: 'tip-first-meet',
            title: 'Hẹn gặp nơi công cộng',
            description: 'Ưu tiên quán cà phê khu Hòa Khánh, phố Bạch Đằng hoặc công viên Biển Đông cho buổi gặp đầu.',
            action: 'Ghi nhớ',
            doneLabel: 'Đã ghi nhớ'
          },
          {
            id: 'tip-report',
            title: 'Ẩn & hủy match bất kỳ lúc nào',
            description: 'Luôn có thể ẩn hồ sơ hoặc hủy kết nối ngay lập tức nếu thấy không phù hợp.',
            action: 'OK',
            doneLabel: 'Đã rõ'
          }
        ]}
      />

      {/* Privacy Policy & Permanent Account Deletion */}
      <div className="profile-danger-zone">
        <button type="button" className="profile-privacy-btn" onClick={onOpenPrivacy}>
          <ShieldCheckIcon />
          <span>Chính sách bảo mật & Quy tắc SV ĐHĐN</span>
        </button>

        <button
          type="button"
          className="profile-delete-btn"
          onClick={() => setDeleteOpen(true)}
        >
          <TrashIcon />
          <span>Xóa tài khoản vĩnh viễn</span>
        </button>
      </div>

      <AlertDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Xóa tài khoản vĩnh viễn?"
        description="Toàn bộ hồ sơ, ảnh đại diện, lượt tương hợp, tin nhắn và kèo ĐHĐN bạn đã đăng sẽ bị xóa vĩnh viễn và không thể khôi phục."
        cancelLabel="Giữ tài khoản"
        confirmLabel="Xóa vĩnh viễn"
        danger
        onConfirm={onDeleteAccount}
      />
    </div>
  );
}
