import { useEffect, useMemo, useState } from 'react';
import { Button } from './ui/button-clean';
import { Badge } from './ui/badge-clean';
import { Select } from './ui/select-clean';
import { TextField } from './ui/text-field-clean';
import { LockIcon, MailIcon } from '../lib/icons';
import { requestStudentOtp, verifyStudentOtp } from '../lib/api';
import { compressAvatarFile } from '../lib/image';
import type {
  BootstrapPayload,
  GenderType,
  IntentType,
  OtpRequestResponse,
  UdnSchool
} from '../lib/types';

interface AuthGateScreenProps {
  schools: UdnSchool[];
  activeNow: number;
  totalStudents: number;
  onBackToCover?: () => void;
  onAuthenticated: (state: BootstrapPayload, isNewAccount: boolean) => void;
  onOpenPrivacy: () => void;
}

function matchSchoolByEmail(email: string, schools: UdnSchool[]): UdnSchool | null {
  const clean = email.trim().toLowerCase();
  const parts = clean.split('@');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const domain = parts[1];
  return (
    schools.find((s) => (s.acceptedDomains || [s.domain]).includes(domain)) || null
  );
}

export function AuthGateScreen({
  schools,
  activeNow,
  totalStudents,
  onBackToCover,
  onAuthenticated,
  onOpenPrivacy
}: AuthGateScreenProps) {
  const [step, setStep] = useState<'email' | 'otp'>('email');
  const [email, setEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpMeta, setOtpMeta] = useState<OtpRequestResponse | null>(null);
  const [resendIn, setResendIn] = useState(0);

  // Quick setup fields when logging in with a brand-new ĐHĐN email
  const [name, setName] = useState('');
  const [age, setAge] = useState('20');
  const [gender, setGender] = useState<GenderType>('male');
  const [major, setMajor] = useState('');
  const [intent, setIntent] = useState<IntentType>('both');
  const [avatarDataUrl, setAvatarDataUrl] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (resendIn <= 0) return;
    const id = window.setInterval(() => {
      setResendIn((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [resendIn]);

  const detectedSchool = useMemo(
    () => matchSchoolByEmail(email, schools),
    [email, schools]
  );

  const hasTypedDomain = useMemo(() => {
    const parts = email.trim().split('@');
    return parts.length === 2 && parts[1].includes('.');
  }, [email]);

  const applySchoolDomain = (school: UdnSchool) => {
    setError(null);
    const trimmed = email.trim().toLowerCase();
    const localPart = trimmed.includes('@') ? trimmed.split('@')[0] : trimmed;
    const prefix = localPart.replace(/[^a-z0-9._+-]/g, '') || '102230001';
    setEmail(`${prefix}@${school.domain}`);
  };

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const trimmed = email.trim().toLowerCase();
    if (!trimmed) {
      setError('Vui lòng nhập email sinh viên do trường thuộc ĐH Đà Nẵng cấp.');
      return;
    }

    setBusy(true);
    try {
      const res = await requestStudentOtp(trimmed);
      setOtpMeta(res);
      setEmail(res.email);
      setOtpCode('');
      setResendIn(45);
      setStep('otp');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể gửi mã xác thực.');
    } finally {
      setBusy(false);
    }
  };

  const handleResendOtp = async () => {
    if (resendIn > 0 || !otpMeta || busy) return;
    setError(null);
    setBusy(true);
    try {
      const res = await requestStudentOtp(otpMeta.email);
      setOtpMeta(res);
      setResendIn(45);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể gửi lại mã.');
    } finally {
      setBusy(false);
    }
  };

  const handleAvatarPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const compressed = await compressAvatarFile(file);
      setAvatarDataUrl(compressed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xử lý ảnh đại diện.');
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otpMeta) return;
    setError(null);

    const cleanCode = otpCode.trim().replace(/\s+/g, '');
    if (!/^\d{6}$/.test(cleanCode)) {
      setError('Vui lòng nhập đủ 6 chữ số của mã xác thực OTP.');
      return;
    }

    if (!otpMeta.isExistingAccount && name.trim().length < 2) {
      setError('Vui lòng nhập tên hiển thị của bạn (tối thiểu 2 ký tự).');
      return;
    }

    setBusy(true);
    try {
      const res = await verifyStudentOtp({
        email: otpMeta.email,
        code: cleanCode,
        ...(otpMeta.isExistingAccount
          ? {}
          : {
              name: name.trim(),
              age: Number(age) || 20,
              gender,
              major: major.trim(),
              intent,
              ...(avatarDataUrl ? { avatar: avatarDataUrl } : {})
            })
      });
      onAuthenticated(res.state, res.isNewAccount);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Xác thực OTP thất bại.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="noir-stage">
      {/* Ambient architectural dashed circles (slhtte signature) */}
      <svg className="noir-bg-guides" viewBox="0 0 1440 900" aria-hidden="true">
        <circle cx="720" cy="450" r="360" />
        <circle cx="720" cy="450" r="560" />
        <path d="M720 0V900M0 450H1440" />
      </svg>

      <div className="noir-phone auth-phone">
        {/* Top Architectural Header */}
        <header className="noir-topbar">
          <button
            type="button"
            className="noir-brand-btn"
            onClick={() => onBackToCover?.()}
            title="Quay lại trang bìa Liquid"
          >
            <span className="noir-wordmark">
              <span className="i">u</span>
              <span>d</span>
              <span className="s">n</span>
              <span>m</span>
              <span className="i">a</span>
              <span>t</span>
              <span className="s">c</span>
              <span>h</span>
            </span>
            <span className="noir-campus-pill">ĐHĐN</span>
          </button>

          <div className="noir-top-actions">
            {onBackToCover && (
              <button type="button" className="noir-mini-btn" onClick={onBackToCover}>
                ← Bìa
              </button>
            )}
            <span className="auth-live-pill">
              <span className="sl-online-dot" aria-hidden="true" />
              {activeNow} SV
            </span>
          </div>
        </header>

        <main className="auth-body">
          {/* Editorial Security Intro */}
          <div className="auth-hero-block">
            <h1 className="auth-title">
              {step === 'email' ? (
                <>
                  ĐĂNG NHẬP <i>email trường.</i>
                </>
              ) : (
                <>
                  XÁC THỰC <i>mã OTP.</i>
                </>
              )}
            </h1>

            <p className="auth-lead">
              {step === 'email'
                ? 'Bắt buộc đăng nhập bằng email sinh viên do trường thuộc ĐH Đà Nẵng cấp. Không chấp nhận Gmail, Yahoo hay email cá nhân ngoài trường.'
                : 'Nhập mã xác thực 6 chữ số vừa gửi tới hộp thư sinh viên ĐH Đà Nẵng của bạn để mở khóa toàn bộ ứng dụng.'}
            </p>
          </div>

          {step === 'email' ? (
            <form className="auth-card" onSubmit={handleRequestOtp} noValidate>
              <label className="auth-field-label" htmlFor="udn-email-input">
                Email sinh viên ĐHĐN
              </label>

              <div
                className={`auth-input-shell ${
                  detectedSchool ? 'is-valid' : hasTypedDomain ? 'is-invalid' : ''
                }`}
              >
                <MailIcon />
                <input
                  id="udn-email-input"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="vd: 102230001@sv1.dut.udn.vn"
                  required
                />
              </div>

              {/* Instant Real-Time Domain Detection */}
              {detectedSchool ? (
                <div className="auth-detect-row valid">
                  <span
                    className="school-dot"
                    style={{ background: detectedSchool.color }}
                    aria-hidden="true"
                  />
                  <span>
                    Đã nhận diện: <strong>{detectedSchool.fullName}</strong> ✓
                  </span>
                </div>
              ) : hasTypedDomain ? (
                <div className="auth-detect-row invalid" role="alert">
                  <span>
                    ✕ Tên miền không thuộc 8 trường Đại học Đà Nẵng. Vui lòng dùng email do trường cấp.
                  </span>
                </div>
              ) : (
                <p className="auth-hint">
                  Chọn nhanh đuôi email trường của bạn bên dưới hoặc nhập trực tiếp:
                </p>
              )}

              {/* Interactive 8-School Official Domain Directory */}
              <div className="auth-domain-grid" role="group" aria-label="Danh sách 8 tên miền chính thức ĐHĐN">
                {schools.map((s) => {
                  const isActive = detectedSchool?.code === s.code;
                  return (
                    <button
                      key={s.code}
                      type="button"
                      className={`auth-domain-chip ${isActive ? 'active' : ''}`}
                      onClick={() => applySchoolDomain(s)}
                      title={s.fullName}
                    >
                      <span className="auth-domain-top">
                        <span
                          className="school-dot"
                          style={{ background: s.color }}
                          aria-hidden="true"
                        />
                        <strong>{s.code}</strong>
                      </span>
                      <span className="auth-domain-host">@{s.domain}</span>
                    </button>
                  );
                })}
              </div>

              {error && (
                <div className="auth-error-box" role="alert">
                  {error}
                </div>
              )}

              <Button
                type="submit"
                variant="primary"
                size="md"
                loading={busy}
                style={{ width: '100%' }}
              >
                Gửi mã xác thực OTP →
              </Button>
            </form>
          ) : (
            otpMeta && (
              <form className="auth-card" onSubmit={handleVerifyOtp} noValidate>
                {/* Verified Email Pill + Switch Link */}
                <div className="auth-locked-email">
                  <div className="auth-locked-left">
                    <span
                      className="school-dot"
                      style={{ background: otpMeta.school.color }}
                      aria-hidden="true"
                    />
                    <div className="auth-locked-meta">
                      <strong>{otpMeta.email}</strong>
                      <span>{otpMeta.school.fullName}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="auth-change-btn"
                    onClick={() => {
                      setStep('email');
                      setError(null);
                    }}
                  >
                    Đổi email
                  </button>
                </div>

                {/* Real Email Delivery Hint OR Local Demo Student Inbox Box */}
                {otpMeta.deliveryMode === 'email' ? (
                  <div className="auth-returning-box">
                    <div className="auth-returning-head">
                      <Badge tone="info">✉ ĐÃ GỬI EMAIL OTP</Badge>
                      <span>Hết hạn sau 5 phút</span>
                    </div>
                    <p>
                      Vui lòng kiểm tra hộp thư đến (hoặc mục Spam/Quảng cáo) của <strong>{otpMeta.email}</strong> để lấy mã xác thực 6 chữ số.
                    </p>
                  </div>
                ) : (
                  otpMeta.deliveryMode === 'local_inbox' &&
                  otpMeta.devOtp && (
                    <div className="auth-demo-inbox">
                      <div className="auth-demo-inbox-head">
                        <Badge tone="warning">HỘP THƯ SV (LOCAL DEMO)</Badge>
                        <button
                          type="button"
                          className="auth-autofill-btn"
                          onClick={() => {
                            setOtpCode(otpMeta.devOtp || '');
                            setError(null);
                          }}
                        >
                          Điền mã nhanh
                        </button>
                      </div>
                      <p>
                        Mã xác thực 6 số gửi tới <strong>{otpMeta.email}</strong> là:{' '}
                        <code className="auth-otp-code-pill">{otpMeta.devOtp}</code>
                      </p>
                    </div>
                  )
                )}

                <div>
                  <div className="auth-otp-label-row">
                    <label className="auth-field-label" htmlFor="udn-otp-input">
                      Mã xác thực 6 chữ số
                    </label>
                    <button
                      type="button"
                      className="auth-resend-btn"
                      disabled={resendIn > 0 || busy}
                      onClick={handleResendOtp}
                    >
                      {resendIn > 0 ? `Gửi lại (${resendIn}s)` : 'Gửi lại mã'}
                    </button>
                  </div>

                  <div className="auth-input-shell otp-shell">
                    <LockIcon />
                    <input
                      id="udn-otp-input"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      value={otpCode}
                      onChange={(e) => {
                        setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                        if (error) setError(null);
                      }}
                      placeholder="••••••"
                      required
                    />
                  </div>
                </div>

                {/* Returning Student Notice vs New Student Mini Setup */}
                {otpMeta.isExistingAccount ? (
                  <div className="auth-returning-box">
                    <div className="auth-returning-head">
                      <Badge tone="success">✓ TÀI KHOẢN ĐÃ LƯU</Badge>
                      {otpMeta.savedStats && (
                        <span>
                          {otpMeta.savedStats.matchesCount} chat · {otpMeta.savedStats.hangoutsCount} kèo
                        </span>
                      )}
                    </div>
                    <p>
                      Chào mừng bạn quay lại! Toàn bộ hồ sơ, ảnh đại diện, lượt tương hợp, tin nhắn và các kèo bạn đã đăng với email này sẽ được giữ nguyên sau khi xác thực OTP.
                    </p>
                  </div>
                ) : (
                  <div className="auth-new-setup">
                    <div className="auth-setup-heading">
                      <span>Tạo hồ sơ sinh viên {otpMeta.school.code}</span>
                      <Badge tone="success">Lần đầu tham gia</Badge>
                    </div>

                    <div className="auth-avatar-upload-row">
                      <img
                        src={avatarDataUrl || '/assets/avatars/me-default.svg'}
                        alt="Ảnh đại diện"
                        className="auth-avatar-preview"
                      />
                      <div className="auth-avatar-copy">
                        <strong>Ảnh thật của bạn (tùy chọn)</strong>
                        <span>Tải lên để xuất hiện trên thẻ vuốt & màn hình bìa Liquid</span>
                      </div>
                      <label className="auth-avatar-pick-btn">
                        {avatarDataUrl ? 'Đổi ảnh' : 'Chọn ảnh'}
                        <input type="file" accept="image/*" hidden onChange={handleAvatarPick} />
                      </label>
                    </div>

                    <div className="form-2col">
                      <TextField
                        label="Tên hiển thị"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="VD: Minh Quân"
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

                    <div className="auth-avatar-upload-row">
                      <img
                        src={avatarDataUrl || '/assets/avatars/me-default.svg'}
                        alt="Ảnh đại diện"
                        className="auth-avatar-preview"
                      />
                      <div className="auth-avatar-copy">
                        <strong>Ảnh thật của bạn (tùy chọn)</strong>
                        <span>Tải lên để xuất hiện trên thẻ vuốt & màn hình bìa Liquid</span>
                      </div>
                      <label className="auth-avatar-pick-btn">
                        {avatarDataUrl ? 'Đổi ảnh' : 'Chọn ảnh'}
                        <input type="file" accept="image/*" hidden onChange={handleAvatarPick} />
                      </label>
                    </div>

                    <div className="form-2col">
                      <Select
                        label="Giới tính"
                        value={gender}
                        onChange={(v) => setGender(v as GenderType)}
                        options={[
                          { value: 'male', label: 'Nam' },
                          { value: 'female', label: 'Nữ' },
                          { value: 'other', label: 'Khác' }
                        ]}
                      />
                      <Select
                        label="Mục tiêu"
                        value={intent}
                        onChange={(v) => setIntent(v as IntentType)}
                        options={[
                          { value: 'both', label: 'Cả hai' },
                          { value: 'love', label: 'Hẹn hò' },
                          { value: 'friends', label: 'Tìm bạn' }
                        ]}
                      />
                    </div>

                    <TextField
                      label="Ngành học"
                      value={major}
                      onChange={(e) => setMajor(e.target.value)}
                      placeholder="VD: Công nghệ Thông tin, Marketing..."
                      optional
                    />
                  </div>
                )}

                {error && (
                  <div className="auth-error-box" role="alert">
                    {error}
                  </div>
                )}

                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  loading={busy}
                  style={{ width: '100%' }}
                >
                  Xác thực & Vào UDN Match ✓
                </Button>
              </form>
            )
          )}

          {/* Compact Security Footer */}
          <div className="auth-foot-note">
            <div className="auth-trust-row">
              <span>✓ {totalStudents}+ SV ĐHĐN</span>
              <span>·</span>
              <span>Chặn 100% email ngoài trường</span>
            </div>
            <p>
              Hỗ trợ đủ 8 đơn vị: DUT · DUE · VKU · UFLS · UED · UTE · SMP · VNUK
            </p>
            <button type="button" className="auth-privacy-link" onClick={onOpenPrivacy}>
              Chính sách bảo mật & Quy tắc cộng đồng SV ĐHĐN ↗
            </button>
          </div>
        </main>
      </div>
    </div>
  );
}
