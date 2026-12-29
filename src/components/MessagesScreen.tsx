import { useEffect, useRef, useState } from 'react';
import { Avatar } from './ui/avatar-clean';
import { Badge } from './ui/badge-clean';
import { Button } from './ui/button-clean';
import { IconButton } from './ui/icon-button-clean';
import { EmptyState } from './ui/empty-state-clean';
import { ThinkingLoader } from './ui/thinking-loader-clean';
import { AlertDialog } from './ui/dialog-clean';
import { BackIcon, ChatIcon, PinIcon, SendIcon, TrashIcon } from '../lib/icons';
import { formatClock, formatRelativeTime } from '../lib/api';
import type { ChatMessage, CurrentUser, MatchItem, StudentProfile } from '../lib/types';

interface MessagesScreenProps {
  user: CurrentUser;
  matches: MatchItem[];
  icebreakers: string[];
  activeMatchId: string | null;
  messages: ChatMessage[];
  isTyping: boolean;
  onSelectMatch: (matchId: string | null) => void;
  onSendMessage: (matchId: string, text: string) => void;
  onTyping?: (matchId: string) => void;
  onOpenDateInvite: (match: MatchItem) => void;
  onUnmatch: (matchId: string) => Promise<void>;
  onOpenProfile: (profile: StudentProfile) => void;
  onGoDiscover: () => void;
}

export function MessagesScreen({
  user,
  matches,
  icebreakers,
  activeMatchId,
  messages,
  isTyping,
  onSelectMatch,
  onSendMessage,
  onTyping,
  onOpenDateInvite,
  onUnmatch,
  onOpenProfile,
  onGoDiscover
}: MessagesScreenProps) {
  const [draft, setDraft] = useState('');
  const [unmatchOpen, setUnmatchOpen] = useState(false);
  const feedRef = useRef<HTMLDivElement>(null);
  const lastTypingSentRef = useRef<number>(0);

  const activeMatch = activeMatchId ? matches.find((m) => m.id === activeMatchId) ?? null : null;

  useEffect(() => {
    if (feedRef.current) {
      feedRef.current.scrollTop = feedRef.current.scrollHeight;
    }
  }, [messages.length, isTyping, activeMatchId]);

  if (matches.length === 0) {
    return (
      <div className="noir-screen">
        <div className="noir-sec-head">
          <div>
            <p className="noir-eyebrow">04 · TRÒ CHUYỆN</p>
            <h1 className="noir-title">
              TIN NHẮN <i>trống.</i>
            </h1>
          </div>
        </div>
        <EmptyState
          tall
          icon={<ChatIcon />}
          title="Chưa có cuộc trò chuyện nào"
          text="Thả tim hoặc gửi lời chào ở mục Swipe để kết nối ngay với sinh viên ĐH Đà Nẵng."
          action={
            <Button variant="primary" size="sm" onClick={onGoDiscover}>
              Đi vuốt thẻ ngay
            </Button>
          }
        />
      </div>
    );
  }

  // LEVEL 2: Full-Viewport Phone-First Chat Room (always fits cleanly above bottom dock!)
  if (activeMatch) {
    const partner = activeMatch.profile;

    const handleSubmit = (e: React.FormEvent) => {
      e.preventDefault();
      const text = draft.trim();
      if (!text) return;
      setDraft('');
      onSendMessage(activeMatch.id, text);
    };

    return (
      <div className="chat-room-mobile">
        <div className="chat-room-bar">
          <IconButton
            icon={<BackIcon />}
            label="Quay lại danh sách tin nhắn"
            variant="ghost"
            size="md"
            onClick={() => onSelectMatch(null)}
          />

          <button type="button" className="chat-partner-btn" onClick={() => onOpenProfile(partner)}>
            <Avatar
              name={partner.name}
              src={partner.avatar}
              size={32}
              status={partner.online ? 'online' : undefined}
            />
            <div className="chat-partner-text">
              <strong>
                {partner.name}, {partner.age}
              </strong>
              <span>
                {partner.schoolCode} · {partner.major} ({partner.cohort})
              </span>
            </div>
          </button>

          <IconButton
            icon={<PinIcon />}
            label="Mời hẹn gặp Đà Nẵng"
            variant="secondary"
            size="md"
            onClick={() => onOpenDateInvite(activeMatch)}
          />

          <IconButton
            icon={<TrashIcon />}
            label="Hủy tương hợp"
            variant="ghost"
            size="md"
            onClick={() => setUnmatchOpen(true)}
          />
        </div>

        <div className="chat-feed" ref={feedRef}>
          {messages.map((msg) => {
            const isMe = msg.senderId === user.id;
            if (msg.type === 'date_invite' && msg.invite) {
              return (
                <div key={msg.id} className={`msg-col ${isMe ? 'me' : 'them'}`}>
                  <div className="invite-card-msg">
                    <Badge tone="danger">📍 HẸN GẶP ĐÀ NẴNG</Badge>
                    <h4>{msg.invite.spotName}</h4>
                    <p>Khu vực: {msg.invite.area || 'Đà Nẵng'}</p>
                    <p>
                      Thời gian: <strong>{msg.invite.timeText}</strong>
                    </p>
                    {msg.invite.note && (
                      <p style={{ marginTop: 5, fontStyle: 'italic' }}>“{msg.invite.note}”</p>
                    )}
                  </div>
                  <span className="msg-clock">{formatClock(msg.createdAt)}</span>
                </div>
              );
            }

            return (
              <div key={msg.id} className={`msg-col ${isMe ? 'me' : 'them'}`}>
                <div className="msg-bubble">{msg.text}</div>
                <span className="msg-clock">{formatClock(msg.createdAt)}</span>
              </div>
            );
          })}

          {isTyping && (
            <div className="msg-col them">
              <ThinkingLoader
                phases={[`${partner.name} đang soạn tin...`, 'Đang gõ trả lời...']}
                interval={900}
                size="sm"
                variant="pill"
              />
            </div>
          )}
        </div>

        <div className="icebreaker-rail">
          {icebreakers.map((line) => (
            <button
              key={line}
              type="button"
              className="ice-chip"
              onClick={() => setDraft(line)}
            >
              {line}
            </button>
          ))}
        </div>

        <form className="chat-input-bar" onSubmit={handleSubmit}>
          <input
            type="text"
            value={draft}
            onChange={(e) => {
              const val = e.target.value;
              setDraft(val);
              if (val.trim() && onTyping && Date.now() - lastTypingSentRef.current > 1800) {
                lastTypingSentRef.current = Date.now();
                onTyping(activeMatch.id);
              }
            }}
            placeholder={`Nhắn cho ${partner.name}...`}
            aria-label={`Nhắn cho ${partner.name}`}
          />
          <Button type="submit" variant="primary" size="sm" icon={<SendIcon />}>
            Gửi
          </Button>
        </form>

        <AlertDialog
          open={unmatchOpen}
          onOpenChange={setUnmatchOpen}
          title={`Hủy tương hợp với ${partner.name}?`}
          description="Cuộc trò chuyện này sẽ được xóa khỏi danh sách tin nhắn của bạn."
          cancelLabel="Giữ lại"
          confirmLabel="Hủy match"
          danger
          onConfirm={async () => {
            await onUnmatch(activeMatch.id);
            onSelectMatch(null);
          }}
        />
      </div>
    );
  }

  // LEVEL 1: Mobile Matches & Conversation List
  return (
    <div className="noir-screen">
      <div className="noir-sec-head">
        <div>
          <p className="noir-eyebrow">04 · TRÒ CHUYỆN ĐHĐN</p>
          <h1 className="noir-title">
            TIN NHẮN <i>{matches.length} kết nối.</i>
          </h1>
        </div>
      </div>

      <div>
        <div className="noir-rail-label">Tương hợp gần đây</div>
        <div className="matches-rail">
          {matches.map((m) => (
            <button
              key={m.id}
              type="button"
              className="match-bubble-btn"
              onClick={() => onSelectMatch(m.id)}
            >
              <Avatar
                name={m.profile.name}
                src={m.profile.avatar}
                size={40}
                status={m.profile.online ? 'online' : undefined}
              />
              <span>{m.profile.name}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="thread-list">
        {matches.map((m) => {
          const p = m.profile;
          return (
            <button
              key={m.id}
              type="button"
              className="thread-row"
              onClick={() => onSelectMatch(m.id)}
            >
              <Avatar
                name={p.name}
                src={p.avatar}
                size={40}
                status={p.online ? 'online' : undefined}
              />
              <div className="thread-body">
                <div className="thread-top">
                  <span className="thread-name">
                    {p.name} · {p.schoolCode}
                  </span>
                  <span className="thread-time">
                    {formatRelativeTime(m.lastMessage?.createdAt || m.createdAt)}
                  </span>
                </div>
                <div className="thread-preview">
                  {m.lastMessage?.text || 'Bắt đầu câu chuyện mới ngay!'}
                </div>
              </div>
              {m.unreadCount > 0 && <Badge tone="danger" count={m.unreadCount} />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
