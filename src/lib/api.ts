import type {
  AuthSessionPayload,
  BootstrapPayload,
  ChatMessage,
  CurrentUser,
  DateInvitePayload,
  DiscoverFilters,
  GenderType,
  IntentType,
  OtpRequestResponse,
  StudentProfile
} from './types';

export class ApiError extends Error {
  status: number;
  requireAuth: boolean;
  constructor(message: string, status: number, requireAuth = false) {
    super(message);
    this.status = status;
    this.requireAuth = requireAuth;
  }
}

async function apiRequest<T>(url: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(url, {
    credentials: 'same-origin',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    },
    ...options
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const body = data as { error?: string; requireAuth?: boolean };
    throw new ApiError(body.error || `Lỗi kết nối (${res.status})`, res.status, Boolean(body.requireAuth));
  }
  return data as T;
}

export function fetchAuthSession(): Promise<AuthSessionPayload> {
  return apiRequest<AuthSessionPayload>('/api/auth/me');
}

export function requestStudentOtp(email: string): Promise<OtpRequestResponse> {
  return apiRequest<OtpRequestResponse>('/api/auth/request-otp', {
    method: 'POST',
    body: JSON.stringify({ email })
  });
}

export function verifyStudentOtp(payload: {
  email: string;
  code: string;
  name?: string;
  age?: number;
  gender?: GenderType;
  major?: string;
  cohort?: string;
  intent?: IntentType;
  avatar?: string;
}): Promise<{ ok: boolean; isNewAccount: boolean; user: CurrentUser; state: BootstrapPayload }> {
  return apiRequest('/api/auth/verify-otp', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export function logoutStudent(): Promise<{ ok: boolean }> {
  return apiRequest('/api/auth/logout', { method: 'POST' });
}

export function deleteMyAccount(): Promise<{ ok: boolean }> {
  return apiRequest('/api/account/me', { method: 'DELETE' });
}

export function fetchBootstrap(filters: Partial<DiscoverFilters> = {}): Promise<BootstrapPayload> {
  const params = new URLSearchParams();
  if (filters.intent && filters.intent !== 'all') params.set('intent', filters.intent);
  if (filters.school && filters.school !== 'ALL') params.set('school', filters.school);
  if (filters.gender && filters.gender !== 'all') params.set('gender', filters.gender);
  if (filters.area && filters.area !== 'ALL') params.set('area', filters.area);
  if (filters.q) params.set('q', filters.q);
  const qs = params.toString();
  return apiRequest<BootstrapPayload>(`/api/bootstrap${qs ? `?${qs}` : ''}`);
}

export function updateMyProfile(payload: Record<string, unknown>) {
  return apiRequest<{ ok: boolean; state: BootstrapPayload }>('/api/profile/me', {
    method: 'PUT',
    body: JSON.stringify(payload)
  });
}

export function sendSwipe(targetId: string, action: 'like' | 'pass' | 'superlike', note = '') {
  return apiRequest<{
    ok: boolean;
    matched: boolean;
    match: { id: string; profile: StudentProfile; messages: ChatMessage[] } | null;
    state: BootstrapPayload;
  }>('/api/swipe', {
    method: 'POST',
    body: JSON.stringify({ targetId, action, note })
  });
}

export function rewindSwipe() {
  return apiRequest<{ ok: boolean; restoredId: string; state: BootstrapPayload }>('/api/swipe/rewind', {
    method: 'POST'
  });
}

export function resetSwipes() {
  return apiRequest<{ ok: boolean; state: BootstrapPayload }>('/api/swipe/reset', {
    method: 'POST'
  });
}

export function fetchMessages(matchId: string) {
  return apiRequest<{ matchId: string; profile: StudentProfile | null; messages: ChatMessage[] }>(
    `/api/matches/${encodeURIComponent(matchId)}/messages`
  );
}

export function sendMessage(
  matchId: string,
  payload: { type: 'text' | 'date_invite'; text?: string; invite?: DateInvitePayload }
) {
  return apiRequest<{ ok: boolean; message: ChatMessage; partnerIsSeed?: boolean }>(
    `/api/matches/${encodeURIComponent(matchId)}/messages`,
    {
      method: 'POST',
      body: JSON.stringify(payload)
    }
  );
}

export function notifyTyping(matchId: string) {
  return apiRequest<{ ok: boolean }>(
    `/api/matches/${encodeURIComponent(matchId)}/typing`,
    {
      method: 'POST'
    }
  );
}

export function triggerStudentReply(matchId: string) {
  return apiRequest<{ ok: boolean; skipped?: boolean; message: ChatMessage | null }>(
    `/api/matches/${encodeURIComponent(matchId)}/reply`,
    {
      method: 'POST'
    }
  );
}

export function unmatchConversation(matchId: string) {
  return apiRequest<{ ok: boolean; state: BootstrapPayload }>(
    `/api/matches/${encodeURIComponent(matchId)}`,
    {
      method: 'DELETE'
    }
  );
}

export function createHangout(payload: Record<string, unknown>) {
  return apiRequest<{ ok: boolean; state: BootstrapPayload }>('/api/hangouts', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export function toggleJoinHangout(hangoutId: string) {
  return apiRequest<{ ok: boolean; joined: boolean; state: BootstrapPayload }>(
    `/api/hangouts/${encodeURIComponent(hangoutId)}/toggle-join`,
    {
      method: 'POST'
    }
  );
}

export function deleteHangout(hangoutId: string) {
  return apiRequest<{ ok: boolean; state: BootstrapPayload }>(
    `/api/hangouts/${encodeURIComponent(hangoutId)}`,
    {
      method: 'DELETE'
    }
  );
}

export function reportProfile(targetId: string, reason?: string) {
  return apiRequest<{ ok: boolean; state: BootstrapPayload }>('/api/report', {
    method: 'POST',
    body: JSON.stringify({ targetId, reason })
  });
}

export function formatRelativeTime(ts?: number | null): string {
  if (!ts) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 45) return 'Vừa xong';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}p`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}g`;
  const d = new Date(ts);
  return `${d.getDate()}/${d.getMonth() + 1}`;
}

export function formatClock(ts?: number): string {
  const d = new Date(ts || Date.now());
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function shortDistrict(area: string): string {
  return area.replace(/\s*\([^)]*\)/, '');
}

export function intentLabel(intent: string): string {
  if (intent === 'love') return 'Tìm người yêu';
  if (intent === 'friends') return 'Tìm bạn hợp gu';
  return 'Hẹn hò & Tìm bạn';
}
