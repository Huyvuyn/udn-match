import { useCallback, useEffect, useRef, useState } from 'react';
import { AuthGateScreen } from './components/AuthGateScreen';
import { HomeHeroScreen } from './components/HomeHeroScreen';
import { DiscoverScreen } from './components/DiscoverScreen';
import { LikesScreen } from './components/LikesScreen';
import { HangoutsScreen } from './components/HangoutsScreen';
import { MessagesScreen } from './components/MessagesScreen';
import { ProfileScreen } from './components/ProfileScreen';
import {
  CreateHangoutDialog,
  DateInviteDialog,
  FilterDialog,
  MatchCelebrationDialog,
  OnboardingDialog,
  PrivacyPolicyDialog,
  ProfileDetailDialog,
  SuperCrushDialog
} from './components/AppDialogs';
import {
  ChatIcon,
  HeartIcon,
  LogoutIcon,
  SlidersIcon,
  SparkleIcon,
  UserIcon,
  UsersIcon
} from './lib/icons';
import {
  ApiError,
  createHangout,
  deleteHangout,
  deleteMyAccount,
  fetchAuthSession,
  fetchBootstrap,
  fetchMessages,
  logoutStudent,
  notifyTyping,
  reportProfile,
  resetSwipes,
  rewindSwipe,
  sendMessage,
  sendSwipe,
  toggleJoinHangout,
  triggerStudentReply,
  unmatchConversation,
  updateMyProfile
} from './lib/api';
import type {
  BootstrapPayload,
  ChatMessage,
  CoverPhotoItem,
  DateInvitePayload,
  DiscoverFilters,
  FilterIntent,
  MatchItem,
  StudentProfile,
  TabView,
  UdnSchool
} from './lib/types';

export function App() {
  const [authStatus, setAuthStatus] = useState<'checking' | 'unauthenticated' | 'authenticated'>('checking');
  const [realtimeMode, setRealtimeMode] = useState<'sse' | 'poll'>('poll');
  const [showAuthGate, setShowAuthGate] = useState(false);
  const [publicMeta, setPublicMeta] = useState<{
    schools: UdnSchool[];
    coverPhotos: CoverPhotoItem[];
    activeNow: number;
    totalStudents: number;
  }>({ schools: [], coverPhotos: [], activeNow: 1, totalStudents: 0 });

  const [tab, setTab] = useState<TabView>('home');
  const [filters, setFilters] = useState<DiscoverFilters>({
    intent: 'all',
    school: 'ALL',
    gender: 'all',
    area: 'ALL',
    q: ''
  });

  const [data, setData] = useState<BootstrapPayload | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSwiping, setIsSwiping] = useState(false);

  // Chat state
  const [activeMatchId, setActiveMatchId] = useState<string | null>(null);
  const [activeMessages, setActiveMessages] = useState<ChatMessage[]>([]);
  const [typingMatchId, setTypingMatchId] = useState<string | null>(null);
  const activeMatchRef = useRef<string | null>(null);
  const filtersRef = useRef<DiscoverFilters>(filters);
  const typingClearRef = useRef<number | null>(null);

  useEffect(() => {
    activeMatchRef.current = activeMatchId;
  }, [activeMatchId]);

  useEffect(() => {
    filtersRef.current = filters;
  }, [filters]);

  // AffectUI Dialogs & Mobile Bottom Sheets
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [createHangoutOpen, setCreateHangoutOpen] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [detailProfile, setDetailProfile] = useState<StudentProfile | null>(null);
  const [superCrushProfile, setSuperCrushProfile] = useState<StudentProfile | null>(null);
  const [celebrationMatch, setCelebrationMatch] = useState<{
    id: string;
    profile: StudentProfile;
  } | null>(null);
  const [dateInviteMatch, setDateInviteMatch] = useState<MatchItem | null>(null);

  // Monochrome Floating Toasts
  const [toasts, setToasts] = useState<{ id: number; text: string }[]>([]);

  const showToast = useCallback((text: string) => {
    const id = Date.now() + Math.random();
    setToasts((list) => [...list.slice(-2), { id, text }]);
    window.setTimeout(() => {
      setToasts((list) => list.filter((t) => t.id !== id));
    }, 2400);
  }, []);

  const resetToAuthGate = useCallback(async (message?: string, openLogin = true) => {
    setData(null);
    setActiveMatchId(null);
    setActiveMessages([]);
    setAuthStatus('unauthenticated');
    setShowAuthGate(openLogin);
    if (message) showToast(message);
    try {
      const pub = await fetchAuthSession();
      setPublicMeta({
        schools: pub.schools,
        coverPhotos: pub.coverPhotos || [],
        activeNow: pub.stats.activeNow,
        totalStudents: pub.stats.totalStudents
      });
    } catch {
      // ignore
    }
  }, [showToast]);

  const loadState = useCallback(
    async (customFilters?: DiscoverFilters) => {
      try {
        const payload = await fetchBootstrap(customFilters ?? filters);
        setData(payload);
        setErrorMsg(null);
        return payload;
      } catch (err) {
        if (err instanceof ApiError && (err.status === 401 || err.requireAuth)) {
          await resetToAuthGate('Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.');
          return null;
        }
        setErrorMsg(err instanceof Error ? err.message : 'Không thể tải dữ liệu UDN Match.');
        return null;
      }
    },
    [filters, resetToAuthGate]
  );

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const session = await fetchAuthSession();
        if (!active) return;
        setPublicMeta({
          schools: session.schools,
          coverPhotos: session.coverPhotos || [],
          activeNow: session.stats.activeNow,
          totalStudents: session.stats.totalStudents
        });
        setRealtimeMode(session.realtime === 'sse' ? 'sse' : 'poll');
        if (session.authenticated) {
          setAuthStatus('authenticated');
          setShowAuthGate(false);
          const loaded = await loadState(filters);
          if (loaded?.user.lookingForGender) {
            setFilters((prev) => ({ ...prev, gender: loaded.user.lookingForGender }));
          }
        } else {
          setAuthStatus('unauthenticated');
          setShowAuthGate(false);
        }
      } catch {
        if (!active) return;
        setAuthStatus('unauthenticated');
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleLogout = async () => {
    try {
      await logoutStudent();
    } catch {
      // ignore
    }
    setFilters({ intent: 'all', school: 'ALL', gender: 'all', area: 'ALL', q: '' });
    await resetToAuthGate('ĐÃ ĐĂNG XUẤT TÀI KHOẢN SV ĐHĐN');
  };

  const handleDeleteAccount = async () => {
    try {
      await deleteMyAccount();
      setFilters({ intent: 'all', school: 'ALL', gender: 'all', area: 'ALL', q: '' });
      await resetToAuthGate('ĐÃ XÓA VĨNH VIỄN TÀI KHOẢN & DỮ LIỆU');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không thể xóa tài khoản.');
    }
  };

  // Real-time sync: SSE on persistent Node server, smart visibility-aware polling on Vercel Serverless
  useEffect(() => {
    if (authStatus !== 'authenticated') return;

    if (realtimeMode === 'sse') {
      const es = new EventSource('/api/events');

      const handleMatchCreated = (ev: MessageEvent) => {
        try {
          const info = JSON.parse(ev.data) as { partnerName?: string; partnerSchool?: string };
          showToast(`♥ TƯƠNG HỢP MỚI · ${info.partnerName || 'SV ĐHĐN'} (${info.partnerSchool || 'ĐHĐN'})`);
        } catch {
          // ignore
        }
        loadState(filtersRef.current);
      };

      const handleLikesUpdated = (ev: MessageEvent) => {
        try {
          const info = JSON.parse(ev.data) as { fromSchool?: string };
          showToast(`♥ SV ${info.fromSchool || 'ĐHĐN'} VỪA THẢ TIM HỒ SƠ CỦA BẠN!`);
        } catch {
          // ignore
        }
        loadState(filtersRef.current);
      };

      const handleMessageNew = (ev: MessageEvent) => {
        try {
          const info = JSON.parse(ev.data) as {
            matchId: string;
            message: ChatMessage;
            senderName?: string;
          };
          if (activeMatchRef.current === info.matchId) {
            setActiveMessages((prev) =>
              prev.some((m) => m.id === info.message.id) ? prev : [...prev, info.message]
            );
            setTypingMatchId((cur) => (cur === info.matchId ? null : cur));
            fetchMessages(info.matchId).catch(() => {});
          } else {
            showToast(`TIN NHẮN MỚI TỪ ${info.senderName || 'SV ĐHĐN'}`);
          }
          loadState(filtersRef.current);
        } catch {
          // ignore
        }
      };

      const handleTyping = (ev: MessageEvent) => {
        try {
          const info = JSON.parse(ev.data) as { matchId: string };
          if (activeMatchRef.current === info.matchId) {
            setTypingMatchId(info.matchId);
            if (typingClearRef.current) window.clearTimeout(typingClearRef.current);
            typingClearRef.current = window.setTimeout(() => {
              setTypingMatchId((cur) => (cur === info.matchId ? null : cur));
            }, 2600);
          }
        } catch {
          // ignore
        }
      };

      const handleStateRefresh = () => {
        loadState(filtersRef.current);
      };

      es.addEventListener('match_created', handleMatchCreated);
      es.addEventListener('likes_updated', handleLikesUpdated);
      es.addEventListener('message_new', handleMessageNew);
      es.addEventListener('typing', handleTyping);
      es.addEventListener('state_refresh', handleStateRefresh);

      return () => {
        es.close();
        if (typingClearRef.current) window.clearTimeout(typingClearRef.current);
      };
    }

    // Serverless smart polling (paused when tab hidden; fast 2.5s inside open chat, 9s background sync)
    let cancelled = false;
    const pollChat = async () => {
      if (cancelled || document.visibilityState !== 'visible') return;
      const mid = activeMatchRef.current;
      if (!mid) return;
      try {
        const res = await fetchMessages(mid);
        if (!cancelled && activeMatchRef.current === mid) {
          setActiveMessages(res.messages || []);
        }
      } catch {
        // ignore transient errors
      }
    };

    const pollState = async () => {
      if (cancelled || document.visibilityState !== 'visible') return;
      await loadState(filtersRef.current);
    };

    const chatTimer = window.setInterval(pollChat, 2500);
    const stateTimer = window.setInterval(pollState, 9000);
    const onFocus = () => {
      pollState();
      pollChat();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);

    return () => {
      cancelled = true;
      window.clearInterval(chatTimer);
      window.clearInterval(stateTimer);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [authStatus, realtimeMode, loadState, showToast]);

  const refreshWithFilters = async (nextFilters: DiscoverFilters) => {
    setFilters(nextFilters);
    await loadState(nextFilters);
  };

  const handleQuickFilter = async (partial: { intent?: FilterIntent; school?: string }) => {
    const nextFilters: DiscoverFilters = {
      ...filters,
      intent: partial.intent ?? filters.intent,
      school: partial.school ?? filters.school
    };
    await refreshWithFilters(nextFilters);
  };

  const openChatRoom = async (matchId: string | null) => {
    setActiveMatchId(matchId);
    if (!matchId) {
      setActiveMessages([]);
      return;
    }
    try {
      const res = await fetchMessages(matchId);
      setActiveMessages(res.messages || []);
      await loadState(filters);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không thể tải tin nhắn.');
    }
  };

  const handleSwipeAction = async (
    profile: StudentProfile,
    action: 'like' | 'pass' | 'superlike',
    note = ''
  ) => {
    if (isSwiping) return;
    setIsSwiping(true);
    try {
      const res = await sendSwipe(profile.id, action, note);
      await loadState(filters);
      if (res.matched && res.match) {
        setCelebrationMatch({ id: res.match.id, profile: res.match.profile });
      } else if (action === 'like') {
        showToast(`ĐÃ THÍCH ${profile.name}`);
      } else if (action === 'pass') {
        showToast(`ĐÃ BỎ QUA ${profile.name}`);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Có lỗi xảy ra.');
    } finally {
      setIsSwiping(false);
    }
  };

  const dispatchChat = async (
    matchId: string,
    payload: { type: 'text' | 'date_invite'; text?: string; invite?: DateInvitePayload }
  ) => {
    try {
      const res = await sendMessage(matchId, payload);
      setActiveMessages((prev) =>
        prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]
      );

      // Only trigger simulated reply when talking to a local demo seed profile;
      // real ĐHĐN student accounts chat live 2-way over SSE!
      if (res.partnerIsSeed) {
        setTypingMatchId(matchId);
        window.setTimeout(async () => {
          try {
            const rep = await triggerStudentReply(matchId);
            if (rep.message) {
              setActiveMessages((prev) =>
                prev.some((m) => m.id === rep.message!.id) ? prev : [...prev, rep.message!]
              );
            }
          } catch {
            // ignore
          } finally {
            setTypingMatchId(null);
            await loadState(filtersRef.current);
          }
        }, 1050);
      } else {
        await loadState(filtersRef.current);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không gửi được tin nhắn.');
    }
  };

  // Keyboard shortcuts while on Swipe screen
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (authStatus !== 'authenticated' || tab !== 'discover' || document.querySelector('dialog[open]')) return;
      const tag = (document.activeElement as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const top = data?.discovery?.[0];
      if (!top) return;

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleSwipeAction(top, 'pass');
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleSwipeAction(top, 'like');
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSuperCrushProfile(top);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const activeFilterCount =
    (filters.school !== 'ALL' ? 1 : 0) +
    (filters.area !== 'ALL' ? 1 : 0) +
    (filters.gender !== 'all' ? 1 : 0) +
    (filters.q.trim() ? 1 : 0);

  if (authStatus === 'checking') {
    return (
      <div className="noir-stage">
        <div className="noir-phone auth-checking-screen">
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
          <p className="auth-checking-sub">ĐANG KIỂM TRA PHIÊN SINH VIÊN ĐH ĐÀ NẴNG...</p>
        </div>
      </div>
    );
  }

  const liveCoverPhotos = data?.coverPhotos ?? publicMeta.coverPhotos;

  if (authStatus !== 'authenticated') {
    return (
      <>
        {!showAuthGate ? (
          <HomeHeroScreen
            authenticated={false}
            coverPhotos={liveCoverPhotos}
            schools={publicMeta.schools}
            likesCount={0}
            hangoutsCount={0}
            unreadCount={0}
            discoverCount={0}
            activeNow={publicMeta.activeNow}
            onEnterAuth={() => setShowAuthGate(true)}
            onNavigate={() => setShowAuthGate(true)}
            onQuickFilter={() => setShowAuthGate(true)}
            onOpenFilters={() => setShowAuthGate(true)}
          />
        ) : (
          <AuthGateScreen
            schools={publicMeta.schools}
            activeNow={publicMeta.activeNow}
            totalStudents={publicMeta.totalStudents}
            onBackToCover={() => setShowAuthGate(false)}
            onOpenPrivacy={() => setPrivacyOpen(true)}
            onAuthenticated={(state, isNew) => {
              setData(state);
              setPublicMeta((prev) => ({
                ...prev,
                coverPhotos: state.coverPhotos || prev.coverPhotos
              }));
              setFilters((prev) => ({ ...prev, gender: state.user.lookingForGender || 'all' }));
              setAuthStatus('authenticated');
              setShowAuthGate(false);
              setTab('discover');
              showToast(
                isNew
                  ? `CHÀO MỪNG SV ${state.user.schoolCode} ĐẾN UDN MATCH ✓`
                  : `ĐÃ KHÔI PHỤC TÀI KHOẢN · ${state.user.name} (${state.user.schoolCode}) ✓`
              );
            }}
          />
        )}
        <PrivacyPolicyDialog open={privacyOpen} onOpenChange={setPrivacyOpen} />
        {toasts.length > 0 && (
          <div className="noir-toast-wrap" aria-live="polite">
            {toasts.map((t) => (
              <div key={t.id} className="noir-toast">
                {t.text}
              </div>
            ))}
          </div>
        )}
      </>
    );
  }

  return (
    <>
      {tab === 'home' ? (
        <HomeHeroScreen
          authenticated
          coverPhotos={liveCoverPhotos}
          schools={data?.meta.schools || publicMeta.schools}
          likesCount={data?.likesYou.length ?? 0}
          hangoutsCount={data?.hangouts.length ?? 0}
          unreadCount={data?.stats.unreadMessages ?? 0}
          discoverCount={data?.discovery.length ?? 0}
          activeNow={data?.stats.activeNow ?? publicMeta.activeNow}
          userEmail={data?.user.studentEmail}
          onLogout={handleLogout}
          onEnterAuth={() => setTab('discover')}
          onNavigate={(next) => setTab(next)}
          onQuickFilter={handleQuickFilter}
          onOpenFilters={() => setFilterOpen(true)}
        />
      ) : (
        <div className="noir-stage">
          {/* Subtle architectural dashed circles visible on wide screens */}
          <svg className="noir-bg-guides" viewBox="0 0 1440 900" aria-hidden="true">
            <circle cx="720" cy="450" r="360" />
            <circle cx="720" cy="450" r="560" />
            <path d="M720 0V900M0 450H1440" />
          </svg>

          {/* Phone-First Architectural Monochrome Frame */}
          <div className="noir-phone">
            <header className="noir-topbar">
              <button
                type="button"
                className="noir-brand-btn"
                title="Quay lại trang bìa slhtte"
                onClick={() => {
                  setTab('home');
                  setActiveMatchId(null);
                }}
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
                {tab === 'discover' && (
                  <button
                    type="button"
                    className={`noir-mini-btn ${activeFilterCount > 0 ? 'active' : ''}`}
                    onClick={() => setFilterOpen(true)}
                    aria-label="Mở bộ lọc trường ĐH Đà Nẵng"
                  >
                    <SlidersIcon />
                    <span>Lọc</span>
                    {activeFilterCount > 0 && <span className="noir-dot" />}
                  </button>
                )}

                <button
                  type="button"
                  className="noir-mini-btn"
                  onClick={() => {
                    setTab('home');
                    setActiveMatchId(null);
                  }}
                >
                  Bìa
                </button>

                <button
                  type="button"
                  className="noir-mini-btn noir-logout-mini"
                  onClick={handleLogout}
                  aria-label="Đăng xuất tài khoản SV ĐHĐN"
                  title="Đăng xuất"
                >
                  <LogoutIcon />
                </button>
              </div>
            </header>

            {/* Active Mobile Dating Screen */}
            <main className="noir-body">
              {errorMsg ? (
                <div className="noir-screen" style={{ justifyContent: 'center', textAlign: 'center' }}>
                  <p style={{ color: 'var(--ink-soft)' }}>{errorMsg}</p>
                </div>
              ) : !data ? (
                <div className="noir-screen" style={{ justifyContent: 'center', textAlign: 'center', color: 'var(--ink-muted)' }}>
                  ĐANG KẾT NỐI ĐH ĐÀ NẴNG...
                </div>
              ) : (
                <>
                  {tab === 'discover' && (
                    <DiscoverScreen
                      profiles={data.discovery}
                      schools={data.meta.schools}
                      filters={filters}
                      canRewind={data.stats.canRewind}
                      isSwiping={isSwiping}
                      onChangeFilters={refreshWithFilters}
                      onOpenProfile={setDetailProfile}
                      onOpenSuperCrush={setSuperCrushProfile}
                      onSwipe={(p, act) => handleSwipeAction(p, act)}
                      onRewind={async () => {
                        try {
                          await rewindSwipe();
                          showToast('ĐÃ HOÀN TÁC HỒ SƠ VỪA BỎ QUA');
                          await loadState(filters);
                        } catch (err) {
                          showToast(err instanceof Error ? err.message : 'Không thể hoàn tác.');
                        }
                      }}
                      onResetSwipes={async () => {
                        await resetSwipes();
                        showToast('ĐÃ LÀM MỚI DANH SÁCH ĐHĐN');
                        await loadState(filters);
                      }}
                      onClearFilters={() =>
                        refreshWithFilters({ intent: 'all', school: 'ALL', gender: 'all', area: 'ALL', q: '' })
                      }
                    />
                  )}

                  {tab === 'likes' && (
                    <LikesScreen
                      likesYou={data.likesYou}
                      verified={data.user.verified}
                      onOpenProfile={setDetailProfile}
                      onSwipe={(p, act) => handleSwipeAction(p, act)}
                      onGoDiscover={() => setTab('discover')}
                      onGoProfile={() => setTab('profile')}
                    />
                  )}

                  {tab === 'hangouts' && (
                    <HangoutsScreen
                      hangouts={data.hangouts}
                      onToggleJoin={async (id) => {
                        try {
                          const res = await toggleJoinHangout(id);
                          showToast(res.joined ? 'ĐÃ THAM GIA KÈO ĐHĐN' : 'ĐÃ RỜI KHỎI KÈO');
                          await loadState(filters);
                        } catch (err) {
                          showToast(err instanceof Error ? err.message : 'Không thể cập nhật kèo.');
                        }
                      }}
                      onDeleteHangout={async (id) => {
                        try {
                          await deleteHangout(id);
                          showToast('ĐÃ XÓA KÈO BẠN ĐÃ ĐĂNG');
                          await loadState(filters);
                        } catch (err) {
                          showToast(err instanceof Error ? err.message : 'Không thể xóa kèo.');
                        }
                      }}
                      onOpenCreate={() => setCreateHangoutOpen(true)}
                      onToast={showToast}
                    />
                  )}

                  {tab === 'messages' && (
                    <MessagesScreen
                      user={data.user}
                      matches={data.matches}
                      icebreakers={data.meta.icebreakers}
                      activeMatchId={activeMatchId}
                      messages={activeMessages}
                      isTyping={typingMatchId !== null && typingMatchId === activeMatchId}
                      onSelectMatch={openChatRoom}
                      onSendMessage={(matchId, text) => dispatchChat(matchId, { type: 'text', text })}
                      onTyping={(matchId) => {
                        notifyTyping(matchId).catch(() => {});
                      }}
                      onOpenDateInvite={setDateInviteMatch}
                      onUnmatch={async (matchId) => {
                        await unmatchConversation(matchId);
                        showToast('ĐÃ HỦY TƯƠNG HỢP');
                        await loadState(filters);
                      }}
                      onOpenProfile={setDetailProfile}
                      onGoDiscover={() => setTab('discover')}
                    />
                  )}

                  {tab === 'profile' && (
                    <ProfileScreen
                      user={data.user}
                      schools={data.meta.schools}
                      areas={data.meta.areas}
                      interestSuggestions={data.meta.interests}
                      onOpenOnboarding={() => setOnboardingOpen(true)}
                      onOpenPrivacy={() => setPrivacyOpen(true)}
                      onLogout={handleLogout}
                      onDeleteAccount={handleDeleteAccount}
                      onSaveProfile={async (payload) => {
                        await updateMyProfile(payload);
                        const nextGender =
                          (payload.lookingForGender as DiscoverFilters['gender']) || filters.gender;
                        const nextFilters = { ...filters, gender: nextGender };
                        setFilters(nextFilters);
                        await loadState(nextFilters);
                        showToast('ĐÃ LƯU HỒ SƠ SINH VIÊN ĐHĐN');
                      }}
                      onToast={showToast}
                    />
                  )}
                </>
              )}
            </main>

            {/* Thumb-Zone Monochrome Bottom Dock */}
            <nav className="noir-dock" aria-label="Điều hướng ứng dụng">
              <button
                type="button"
                className={`noir-dock-btn ${tab === 'discover' ? 'active' : ''}`}
                onClick={() => setTab('discover')}
              >
                <SparkleIcon />
                <span>Swipe</span>
              </button>

              <button
                type="button"
                className={`noir-dock-btn ${tab === 'likes' ? 'active' : ''}`}
                onClick={() => setTab('likes')}
              >
                <HeartIcon filled={tab === 'likes'} />
                <span>Thích</span>
                {data && data.likesYou.length > 0 && (
                  <span className="noir-dock-badge">{data.likesYou.length}</span>
                )}
              </button>

              <button
                type="button"
                className={`noir-dock-btn ${tab === 'hangouts' ? 'active' : ''}`}
                onClick={() => setTab('hangouts')}
              >
                <UsersIcon />
                <span>Kèo</span>
              </button>

              <button
                type="button"
                className={`noir-dock-btn ${tab === 'messages' ? 'active' : ''}`}
                onClick={() => setTab('messages')}
              >
                <ChatIcon />
                <span>Chat</span>
                {data && data.stats.unreadMessages > 0 && (
                  <span className="noir-dock-badge">{data.stats.unreadMessages}</span>
                )}
              </button>

              <button
                type="button"
                className={`noir-dock-btn ${tab === 'profile' ? 'active' : ''}`}
                onClick={() => setTab('profile')}
              >
                <UserIcon />
                <span>Hồ sơ</span>
              </button>
            </nav>
          </div>
        </div>
      )}

      {/* Monochrome Floating Toasts */}
      {toasts.length > 0 && (
        <div className="noir-toast-wrap" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className="noir-toast">
              {t.text}
            </div>
          ))}
        </div>
      )}

      {/* AffectUI Dialogs & Bottom Sheets (Themed in Monochrome Noir) */}
      {data && (
        <>
          <OnboardingDialog
            open={onboardingOpen}
            user={data.user}
            schools={data.meta.schools}
            onSkip={async () => {
              setOnboardingOpen(false);
              await updateMyProfile({ onboardingCompleted: true });
              await loadState(filters);
            }}
            onSubmit={async (payload) => {
              await updateMyProfile({ ...payload, onboardingCompleted: true });
              const nextFilters: DiscoverFilters = {
                ...filters,
                intent: payload.intent === 'both' ? 'all' : payload.intent,
                gender: payload.lookingForGender
              };
              setOnboardingOpen(false);
              showToast('ĐÃ CẬP NHẬT HỒ SƠ ĐH ĐÀ NẴNG');
              await refreshWithFilters(nextFilters);
            }}
          />

          <FilterDialog
            open={filterOpen}
            onOpenChange={setFilterOpen}
            filters={filters}
            schools={data.meta.schools}
            areas={data.meta.areas}
            onApply={(partial) => {
              refreshWithFilters({ ...filters, ...partial });
              if (tab === 'home') setTab('discover');
            }}
            onReset={() =>
              refreshWithFilters({ intent: 'all', school: 'ALL', gender: 'all', area: 'ALL', q: '' })
            }
          />

          <ProfileDetailDialog
            profile={detailProfile}
            onClose={() => setDetailProfile(null)}
            onLike={(p) => handleSwipeAction(p, 'like')}
            onPass={(p) => handleSwipeAction(p, 'pass')}
            onReport={async (p, reason) => {
              await reportProfile(p.id, reason);
              showToast(`ĐÃ CHẶN & BÁO CÁO ${p.name}`);
              await loadState(filters);
            }}
          />

          <SuperCrushDialog
            profile={superCrushProfile}
            onClose={() => setSuperCrushProfile(null)}
            onSend={async (p, note) => {
              await handleSwipeAction(p, 'superlike', note);
            }}
          />

          <MatchCelebrationDialog
            match={celebrationMatch}
            user={data.user}
            icebreakers={data.meta.icebreakers}
            onClose={() => setCelebrationMatch(null)}
            onOpenChat={(matchId) => {
              setTab('messages');
              openChatRoom(matchId);
            }}
            onQuickSend={async (matchId, text) => {
              setTab('messages');
              await openChatRoom(matchId);
              await dispatchChat(matchId, { type: 'text', text });
            }}
          />

          <CreateHangoutDialog
            open={createHangoutOpen}
            onOpenChange={setCreateHangoutOpen}
            onCreate={async (payload) => {
              await createHangout(payload);
              showToast('ĐÃ ĐĂNG KÈO MỚI LÊN BẢNG TIN ĐHĐN');
              await loadState(filters);
            }}
          />

          <DateInviteDialog
            match={dateInviteMatch}
            spots={data.meta.dateSpots}
            onClose={() => setDateInviteMatch(null)}
            onSendInvite={(matchId, invite) =>
              dispatchChat(matchId, {
                type: 'date_invite',
                text: `Mời bạn hẹn gặp tại ${invite.spotName} (${invite.timeText})`,
                invite
              })
            }
          />

          <PrivacyPolicyDialog open={privacyOpen} onOpenChange={setPrivacyOpen} />
        </>
      )}
    </>
  );
}
