export type IntentType = 'love' | 'friends' | 'both';
export type FilterIntent = 'all' | 'love' | 'friends';
export type GenderType = 'male' | 'female' | 'other';
export type GenderFilter = 'all' | 'male' | 'female';
export type TabView = 'home' | 'discover' | 'likes' | 'hangouts' | 'messages' | 'profile';

export interface UdnSchool {
  code: string;
  name: string;
  fullName: string;
  domain: string;
  acceptedDomains?: string[];
  area: string;
  address: string;
  color: string;
  bg: string;
}

export interface CoverPhotoItem {
  id: string;
  avatar: string;
  schoolCode: string;
  schoolName: string;
  schoolColor: string;
}

export interface AuthSessionPayload {
  authenticated: boolean;
  user: CurrentUser | null;
  schools: UdnSchool[];
  coverPhotos: CoverPhotoItem[];
  realtime?: 'sse' | 'poll';
  stats: {
    totalStudents: number;
    activeNow: number;
  };
}

export interface OtpRequestResponse {
  ok: boolean;
  email: string;
  school: UdnSchool;
  isExistingAccount: boolean;
  savedStats?: {
    matchesCount: number;
    hangoutsCount: number;
    swipesCount: number;
  };
  expiresInSec: number;
  deliveryMode: 'email' | 'local_inbox';
  devOtp?: string;
}

export interface DateSpot {
  id: string;
  name: string;
  tag: string;
  area: string;
  desc: string;
}

export interface ProfilePrompt {
  question: string;
  answer: string;
}

export interface StudentProfile {
  id: string;
  name: string;
  age: number;
  gender: GenderType;
  schoolCode: string;
  schoolName: string;
  schoolFullName: string;
  schoolColor: string;
  schoolBg: string;
  major: string;
  cohort: string;
  area: string;
  distanceKm: number;
  intent: IntentType;
  verified: boolean;
  studentEmail?: string;
  avatar: string;
  mbti?: string;
  zodiac?: string;
  bio: string;
  lookingFor: string;
  interests: string[];
  prompts: ProfilePrompt[];
  likesCurrentUser: boolean;
  online: boolean;
  isSeed?: boolean;
  compatibility: number;
  sharedInterests: string[];
}

export interface CurrentUser {
  id: string;
  name: string;
  age: number;
  gender: GenderType;
  lookingForGender: GenderFilter;
  schoolCode: string;
  schoolName: string;
  schoolFullName: string;
  schoolColor: string;
  schoolBg: string;
  major: string;
  cohort: string;
  area: string;
  intent: IntentType;
  verified: boolean;
  studentEmail?: string;
  avatar: string;
  mbti?: string;
  zodiac?: string;
  bio: string;
  lookingFor: string;
  interests: string[];
  prompts: ProfilePrompt[];
  onboardingCompleted: boolean;
  showOnCover?: boolean;
}

export interface DateInvitePayload {
  spotId: string;
  spotName: string;
  area: string;
  timeText: string;
  note?: string;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  type: 'text' | 'date_invite';
  text: string;
  invite?: DateInvitePayload;
  createdAt: number;
}

export interface MatchItem {
  id: string;
  profileId: string;
  createdAt: number;
  mode: string;
  unreadCount: number;
  profile: StudentProfile;
  lastMessage: ChatMessage | null;
  messageCount: number;
}

export interface HangoutItem {
  id: string;
  title: string;
  category: string;
  intent: IntentType;
  spot: string;
  timeText: string;
  hostId: string;
  hostName: string;
  hostSchool: string;
  hostSchoolName: string;
  hostSchoolColor: string;
  hostSchoolBg: string;
  hostAvatar: string;
  maxSlots: number;
  participants: string[];
  joined: boolean;
  isOwner?: boolean;
  currentCount: number;
  description: string;
}

export interface BootstrapPayload {
  meta: {
    schools: UdnSchool[];
    areas: string[];
    interests: string[];
    dateSpots: DateSpot[];
    icebreakers: string[];
  };
  user: CurrentUser;
  coverPhotos?: CoverPhotoItem[];
  discovery: StudentProfile[];
  likesYou: StudentProfile[];
  matches: MatchItem[];
  hangouts: HangoutItem[];
  stats: {
    totalStudents: number;
    activeNow: number;
    canRewind: boolean;
    unreadMessages: number;
  };
}

export interface DiscoverFilters {
  intent: FilterIntent;
  school: string;
  gender: GenderFilter;
  area: string;
  q: string;
}
