import React, { useEffect, useMemo, useState } from 'react';
import {
  BadgeCheck,
  ChevronLeft,
  ChevronRight,
  Gift,
  Heart,
  Image as ImageIcon,
  MapPin,
  MessageSquare,
  Search,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import { APP_CONFIG } from '../config/appConfig';
import type { GeoCoords, MemberProfile } from '../types';
import { formatDistance, formatRelativeTime, haversineDistanceMeters } from '../utils/geo';
import { Avatar } from './Avatar';
import { BrandLogo } from './BrandLogo';

interface ExploreViewProps {
  me: MemberProfile;
  members: MemberProfile[];
  myCoords: GeoCoords | null;
  likedUids: string[];
  onOpenLiveMap: () => void;
  onOpenChats: () => void;
  onInviteFriends: () => void;
  onSelectMember: (member: MemberProfile) => void;
  onToggleLike: (member: MemberProfile) => Promise<void>;
  onStartChat: (member: MemberProfile) => void;
  onSendSpark: (member: MemberProfile) => Promise<void>;
}

type SortMode = 'distance' | 'online' | 'recent';

interface BannerSlide {
  id: string;
  eyebrow: string;
  title: string;
  subtitle: string;
  primaryLabel: string;
  primaryAction: 'map' | 'chats' | 'invite';
  secondaryLabel: string;
  secondaryAction: 'map' | 'chats' | 'invite';
  gradientClass: string;
  showLogoHero?: boolean;
  showTownPills?: boolean;
  showChatPreview?: boolean;
}

const SLIDES: BannerSlide[] = [
  {
    id: 'live',
    eyebrow: 'BENUE CONNECT · LIVE',
    title: 'Meet real people across Benue right now.',
    subtitle:
      'Discover active young adults in Makurdi, Gboko, Otukpo, and Katsina-Ala. Real-time presence, live map pins, and effortless private chats.',
    primaryLabel: 'Open Live Map',
    primaryAction: 'map',
    secondaryLabel: 'Invite Friends',
    secondaryAction: 'invite',
    gradientClass: 'from-[#1B0F2E]/88 via-[#311245]/76 to-[#5B1A43]/72',
    showLogoHero: true,
  },
  {
    id: 'chat',
    eyebrow: 'REAL-TIME PHOTO CHAT',
    title: 'Instant chats with live typing & photo drops.',
    subtitle:
      'See who is online, watch messages deliver and get read live, and share crisp photos that clear automatically after 30 days.',
    primaryLabel: 'Open Chats',
    primaryAction: 'chats',
    secondaryLabel: 'Open Live Map',
    secondaryAction: 'map',
    gradientClass: 'from-[#10132C]/88 via-[#261447]/80 to-[#6A1B4D]/70',
    showChatPreview: true,
  },
  {
    id: 'towns',
    eyebrow: 'BENUE YOUTH HUB',
    title: 'Find your vibe across every town.',
    subtitle:
      'Jump straight to friends chilling near your neighborhood — from High Level and Wadata to Gboko, Otukpo, and Vandeikya.',
    primaryLabel: 'Invite Friends',
    primaryAction: 'invite',
    secondaryLabel: 'Open Live Map',
    secondaryAction: 'map',
    gradientClass: 'from-[#1D0F28]/90 via-[#3B1442]/78 to-[#7C2D3C]/68',
    showTownPills: true,
  },
];

export const ExploreView: React.FC<ExploreViewProps> = ({
  me,
  members,
  myCoords,
  likedUids,
  onOpenLiveMap,
  onOpenChats,
  onInviteFriends,
  onSelectMember,
  onToggleLike,
  onStartChat,
  onSendSpark,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [onlineOnly, setOnlineOnly] = useState(false);
  const [nearbyOnly, setNearbyOnly] = useState(false);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [selectedInterest, setSelectedInterest] = useState<string>('');
  const [selectedTown, setSelectedTown] = useState<string>('');
  const [showInterestsBar, setShowInterestsBar] = useState(false);
  const [sortBy, setSortBy] = useState<SortMode>('distance');
  const [busySparkUid, setBusySparkUid] = useState<string | null>(null);

  // Interactive live banner state
  const [slideIndex, setSlideIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;
    const timer = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      setSlideIndex((prev) => (prev + 1) % SLIDES.length);
    }, 5800);
    return () => window.clearInterval(timer);
  }, [paused]);

  const activeSlide = SLIDES[slideIndex];
  const onlineTotal = useMemo(() => members.filter((m) => m.isOnline).length, [members]);

  const runBannerAction = (action: BannerSlide['primaryAction']) => {
    if (action === 'map') onOpenLiveMap();
    else if (action === 'chats') onOpenChats();
    else onInviteFriends();
  };

  const enriched = useMemo(() => {
    const q = searchQuery.trim().replace(/^@+/, '').toLowerCase();
    return members
      .filter((m) => m.uid !== me.uid)
      .map((m) => ({
        member: m,
        distanceMeters:
          myCoords &&
          m.shareLocation &&
          typeof m.lat === 'number' &&
          typeof m.lng === 'number'
            ? haversineDistanceMeters(myCoords.lat, myCoords.lng, m.lat, m.lng)
            : typeof me.lat === 'number' &&
                typeof me.lng === 'number' &&
                me.shareLocation &&
                m.shareLocation &&
                typeof m.lat === 'number' &&
                typeof m.lng === 'number'
              ? haversineDistanceMeters(me.lat, me.lng, m.lat, m.lng)
              : null,
      }))
      .filter(({ member, distanceMeters }) => {
        if (onlineOnly && !member.isOnline) return false;
        if (verifiedOnly && !member.verified) return false;
        if (nearbyOnly && (distanceMeters === null || distanceMeters > 25000)) return false;
        if (selectedInterest && !member.interests.includes(selectedInterest)) return false;
        if (selectedTown && !member.city.toLowerCase().includes(selectedTown.toLowerCase())) {
          return false;
        }
        if (!q) return true;
        return (
          member.usernameLower.includes(q) ||
          member.displayName.toLowerCase().includes(q) ||
          member.city.toLowerCase().includes(q) ||
          (member.vibe || '').toLowerCase().includes(q) ||
          member.interests.some((i) => i.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => {
        if (sortBy === 'online' && a.member.isOnline !== b.member.isOnline) {
          return a.member.isOnline ? -1 : 1;
        }
        if (sortBy === 'recent') {
          return (b.member.lastSeenAt || 0) - (a.member.lastSeenAt || 0);
        }
        if (a.distanceMeters !== null && b.distanceMeters !== null) {
          return a.distanceMeters - b.distanceMeters;
        }
        if (a.distanceMeters !== null) return -1;
        if (b.distanceMeters !== null) return 1;
        return (b.member.lastSeenAt || 0) - (a.member.lastSeenAt || 0);
      });
  }, [
    members,
    me,
    myCoords,
    onlineOnly,
    nearbyOnly,
    verifiedOnly,
    selectedInterest,
    selectedTown,
    searchQuery,
    sortBy,
  ]);

  const handleSpark = async (member: MemberProfile) => {
    setBusySparkUid(member.uid);
    try {
      await onSendSpark(member);
    } finally {
      setBusySparkUid(null);
    }
  };

  const renderPrimaryIcon = (action: BannerSlide['primaryAction']) => {
    if (action === 'map') return <MapPin className="w-4 h-4" />;
    if (action === 'chats') return <MessageSquare className="w-4 h-4" />;
    return <Gift className="w-4 h-4" />;
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-28 lg:pb-12 space-y-6 animate-tab-in">
      {/* TWICE-AS-TALL Live Animated Interactive Liquid Glass Hero Banner */}
      <section
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
        className="relative min-h-[480px] sm:min-h-[540px] lg:min-h-[580px] rounded-[34px] overflow-hidden border border-white/20 shadow-[0_28px_72px_-20px_rgba(124,58,237,0.45)] flex flex-col justify-between"
      >
        {/* Background Photo + Dynamic Slide Gradient */}
        <img
          src={APP_CONFIG.assets.heroBg}
          alt="Benue evening skyline"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover object-center scale-105 transition-transform duration-700"
        />
        <div
          className={`absolute inset-0 bg-gradient-to-br ${activeSlide.gradientClass} transition-colors duration-700`}
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0E0A19]/95 via-transparent to-[#0E0A19]/35" />

        {/* Ambient Floating Glass Orbs inside Banner */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-12 -right-12 w-72 h-72 rounded-full bg-[#FF7B6B]/28 blur-[80px] animate-aurora-a"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-16 -left-16 w-80 h-80 rounded-full bg-[#8B5CF6]/32 blur-[90px] animate-aurora-b"
        />
        {/* Specular Sheen Sweep */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 w-44 bg-gradient-to-r from-transparent via-white/8 to-transparent animate-sheen"
        />

        {/* Top Bar Inside Banner: Slide Progress Bars + Live Stats */}
        <div className="relative z-10 px-5 sm:px-9 pt-5 sm:pt-7 space-y-4">
          <div className="grid grid-cols-3 gap-2">
            {SLIDES.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                aria-label={`Show banner slide ${idx + 1}`}
                onClick={() => setSlideIndex(idx)}
                className="h-1.5 rounded-full bg-white/18 overflow-hidden cursor-pointer"
              >
                {idx < slideIndex && <div className="h-full w-full bg-white/90" />}
                {idx === slideIndex && (
                  <div
                    key={`${slideIndex}-${paused}`}
                    className={`h-full w-full bg-gradient-to-r from-[#FF7B6B] via-[#E04862] to-[#C084FC] ${
                      paused ? '' : 'animate-banner-progress'
                    }`}
                  />
                )}
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between gap-3">
            <div className="glass-pill rounded-full px-3.5 py-1.5 inline-flex items-center gap-2 text-xs font-semibold text-white">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span className="font-mono-data">{onlineTotal}</span>
              <span className="text-purple-100/80">online</span>
              <span aria-hidden="true" className="text-white/30">·</span>
              <span className="font-mono-data">{members.length}</span>
              <span className="text-purple-100/80 hidden sm:inline">members</span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Previous slide"
                onClick={() => setSlideIndex((i) => (i - 1 + SLIDES.length) % SLIDES.length)}
                className="w-9 h-9 rounded-full glass-pill flex items-center justify-center text-white hover:bg-white/16 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Next slide"
                onClick={() => setSlideIndex((i) => (i + 1) % SLIDES.length)}
                className="w-9 h-9 rounded-full glass-pill flex items-center justify-center text-white hover:bg-white/16 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Center Live Animated Showcase Content */}
        <div
          key={activeSlide.id}
          className="relative z-10 flex-1 flex flex-col justify-center px-5 sm:px-9 py-6 animate-tab-in"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            <div className="lg:col-span-7 space-y-4">
              <p className="text-[11px] font-extrabold tracking-[0.22em] text-[#FF9B85] uppercase">
                {activeSlide.eyebrow}
              </p>

              <h1 className="font-display text-4xl sm:text-5xl lg:text-[54px] font-extrabold tracking-tight text-white leading-[1.03] [text-wrap:balance] drop-shadow-[0_4px_24px_rgba(0,0,0,0.4)]">
                {activeSlide.title}
              </h1>

              <p className="text-sm sm:text-base text-purple-50/85 leading-relaxed max-w-xl">
                {activeSlide.subtitle}
              </p>

              {activeSlide.showTownPills && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {APP_CONFIG.townsCatalog.slice(0, 6).map((town) => {
                    const active = selectedTown === town;
                    return (
                      <button
                        key={town}
                        type="button"
                        onClick={() => setSelectedTown(active ? '' : town)}
                        className={`px-3.5 py-1.5 rounded-full text-xs font-bold cursor-pointer transition-all ${
                          active ? 'btn-coral text-white' : 'glass-pill text-white hover:bg-white/15'
                        }`}
                      >
                        {town}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="pt-2 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => runBannerAction(activeSlide.primaryAction)}
                  className="min-h-[48px] flex-1 sm:flex-initial px-6 rounded-2xl btn-coral text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap"
                >
                  {renderPrimaryIcon(activeSlide.primaryAction)}
                  {activeSlide.primaryLabel}
                </button>
                <button
                  type="button"
                  onClick={() => runBannerAction(activeSlide.secondaryAction)}
                  className="min-h-[48px] flex-1 sm:flex-initial px-6 rounded-2xl btn-purple-glass text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-all cursor-pointer whitespace-nowrap"
                >
                  {renderPrimaryIcon(activeSlide.secondaryAction)}
                  {activeSlide.secondaryLabel}
                </button>
              </div>
            </div>

            {/* Right Interactive Visual Panel */}
            <div className="lg:col-span-5 flex flex-col items-center justify-center">
              {activeSlide.showLogoHero && (
                <div className="flex flex-col items-center">
                  <div className="relative">
                    <div
                      aria-hidden="true"
                      className="absolute -inset-6 rounded-full bg-gradient-to-tr from-[#FF7B6B]/30 via-[#E04862]/25 to-[#8B5CF6]/35 blur-2xl animate-pulse"
                    />
                    <BrandLogo size="xl" showText={false} animated />
                  </div>
                  <svg
                    viewBox="0 0 260 32"
                    className="mt-4 w-52 h-6"
                    fill="none"
                    aria-hidden="true"
                  >
                    <defs>
                      <linearGradient id="bannerWaveGrad" x1="0" y1="0" x2="260" y2="0" gradientUnits="userSpaceOnUse">
                        <stop offset="0%" stopColor="#FF7B6B" />
                        <stop offset="50%" stopColor="#E04862" />
                        <stop offset="100%" stopColor="#C084FC" />
                      </linearGradient>
                    </defs>
                    <path
                      d="M0 16 H80 L94 16 L108 4 L120 28 L134 9 L146 23 L158 16 H260"
                      stroke="rgba(255,255,255,0.16)"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <path
                      d="M0 16 H80 L94 16 L108 4 L120 28 L134 9 L146 23 L158 16 H260"
                      stroke="url(#bannerWaveGrad)"
                      strokeWidth="2.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className="animate-wave-dash"
                    />
                  </svg>
                </div>
              )}

              {activeSlide.showChatPreview && (
                <div className="w-full max-w-xs rounded-3xl glass-card p-4 space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-1.5 font-bold text-emerald-300">
                      <span className="w-2 h-2 rounded-full bg-emerald-400" />
                      Online Now
                    </span>
                    <span className="text-purple-200/60 font-medium">Live status</span>
                  </div>
                  <div className="rounded-2xl bg-white/10 px-3.5 py-2.5 text-xs text-white flex items-center gap-2">
                    <ImageIcon className="w-4 h-4 text-[#FF9B85] shrink-0" />
                    Share photos straight in chat
                  </div>
                  <div className="flex justify-end">
                    <div className="rounded-2xl btn-coral px-3.5 py-2 text-xs text-white font-semibold">
                      Delivered & Seen ticks live
                    </div>
                  </div>
                  <div className="inline-flex items-center gap-1.5 rounded-2xl bg-white/10 px-3.5 py-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-purple-200 animate-typing-dot-1" />
                    <span className="w-1.5 h-1.5 rounded-full bg-purple-200 animate-typing-dot-2" />
                    <span className="w-1.5 h-1.5 rounded-full bg-purple-200 animate-typing-dot-3" />
                    <span className="ml-1 text-[11px] text-purple-100/75">typing...</span>
                  </div>
                </div>
              )}

              {activeSlide.showTownPills && (
                <div className="w-full max-w-xs rounded-3xl glass-card p-5 text-center space-y-2.5">
                  <BrandLogo size="lg" showText={false} animated />
                  <p className="font-display text-xl font-extrabold text-white pt-1">
                    @{me.username}
                  </p>
                  <p className="text-xs text-purple-100/75">
                    Tap any town chip to filter members near that spot instantly.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Bottom Subtle Status Bar */}
        <div className="relative z-10 px-5 sm:px-9 pb-5 flex flex-wrap items-center justify-between gap-2 text-xs text-purple-100/75">
          <span>Signed in as <strong className="text-white">@{me.username}</strong></span>
          <div className="flex items-center gap-1.5">
            {SLIDES.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSlideIndex(idx)}
                aria-label={`Slide ${idx + 1}`}
                className={`h-2 rounded-full transition-all cursor-pointer ${
                  idx === slideIndex ? 'w-6 bg-white' : 'w-2 bg-white/30 hover:bg-white/50'
                }`}
              />
            ))}
          </div>
        </div>
      </section>

      {/* Search Bar */}
      <div className="relative">
        <Search className="w-4 h-4 text-purple-200/55 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search members by @username, town, vibe, or interests..."
          aria-label="Search members"
          className="w-full min-h-[50px] rounded-2xl glass-card pl-11 pr-10 text-sm text-white placeholder:text-purple-200/45 focus:outline-none focus:ring-2 focus:ring-[#C084FC]/70"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            aria-label="Clear search"
            className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-purple-200/60 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Liquid Glass Filter Controls + Town Chips */}
      <div className="space-y-2.5">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          <button
            type="button"
            onClick={() => setOnlineOnly((v) => !v)}
            className={`min-h-[40px] px-4 rounded-full text-xs font-bold flex items-center gap-1.5 border transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              onlineOnly
                ? 'bg-emerald-500/25 border-emerald-400/70 text-emerald-100'
                : 'glass-pill text-purple-100/85 hover:bg-white/14'
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-emerald-400" />
            Online Now
          </button>
          <button
            type="button"
            onClick={() => setNearbyOnly((v) => !v)}
            className={`min-h-[40px] px-4 rounded-full text-xs font-bold flex items-center gap-1.5 border transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              nearbyOnly
                ? 'bg-[#E04862]/30 border-[#FF7B6B]/70 text-rose-100'
                : 'glass-pill text-purple-100/85 hover:bg-white/14'
            }`}
          >
            <MapPin className="w-3.5 h-3.5 text-[#FF9B85]" />
            Nearby
          </button>
          <button
            type="button"
            onClick={() => setVerifiedOnly((v) => !v)}
            className={`min-h-[40px] px-4 rounded-full text-xs font-bold flex items-center gap-1.5 border transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              verifiedOnly
                ? 'bg-violet-500/30 border-violet-300/70 text-violet-100'
                : 'glass-pill text-purple-100/85 hover:bg-white/14'
            }`}
          >
            <BadgeCheck className="w-3.5 h-3.5 text-sky-400" />
            Verified Only
          </button>
          <button
            type="button"
            onClick={() => setShowInterestsBar((v) => !v)}
            className={`min-h-[40px] px-4 rounded-full text-xs font-bold flex items-center gap-1.5 border transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              showInterestsBar || selectedInterest
                ? 'bg-[#9D4EDD]/35 border-[#C084FC]/70 text-purple-100'
                : 'glass-pill text-purple-100/85 hover:bg-white/14'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-[#FF9B85]" />
            {selectedInterest || 'Interests'}
          </button>
          {selectedTown && (
            <button
              type="button"
              onClick={() => setSelectedTown('')}
              className="min-h-[40px] px-4 rounded-full text-xs font-bold flex items-center gap-1.5 btn-coral text-white cursor-pointer whitespace-nowrap shrink-0"
            >
              {selectedTown}
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {showInterestsBar && (
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={() => setSelectedInterest('')}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold cursor-pointer border ${
                !selectedInterest
                  ? 'bg-white text-[#120E1D] border-white'
                  : 'glass-pill text-purple-100/80'
              }`}
            >
              All
            </button>
            {APP_CONFIG.interestsCatalog.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => setSelectedInterest(selectedInterest === tag ? '' : tag)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold cursor-pointer border ${
                  selectedInterest === tag
                    ? 'btn-coral text-white border-transparent'
                    : 'glass-pill text-purple-100/80 hover:bg-white/14'
                }`}
              >
                {tag}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Section Header + Sort Selector */}
      <div className="flex items-center justify-between gap-4 pt-1">
        <h2 className="font-display text-xl sm:text-2xl font-extrabold text-white leading-tight">
          Members Nearby ({enriched.length})
        </h2>
        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as SortMode)}
          aria-label="Sort members"
          className="rounded-xl glass-card px-3.5 py-2 text-xs font-semibold text-purple-100 focus:outline-none focus:ring-2 focus:ring-[#C084FC]/60 cursor-pointer"
        >
          <option value="distance" className="bg-[#1B1429]">Sort: Nearest</option>
          <option value="online" className="bg-[#1B1429]">Sort: Online Now</option>
          <option value="recent" className="bg-[#1B1429]">Sort: Recently Active</option>
        </select>
      </div>

      {/* Member Cards Grid */}
      {enriched.length === 0 ? (
        <div className="rounded-[28px] glass-card p-10 text-center">
          <div className="flex justify-center">
            <BrandLogo size="lg" showText={false} animated />
          </div>
          <p className="mt-4 font-display text-xl font-extrabold text-white">
            {members.length <= 1 ? 'Invite your friends to join in' : 'No members match right now'}
          </p>
          <p className="mt-1.5 text-sm text-purple-100/70 max-w-sm mx-auto">
            {members.length <= 1
              ? 'Share your Benue Connect invite link so real friends across town appear right here and on the Live Map.'
              : 'Try clearing a filter or searching by another @username or town.'}
          </p>
          <button
            type="button"
            onClick={
              members.length <= 1
                ? onInviteFriends
                : () => {
                    setOnlineOnly(false);
                    setNearbyOnly(false);
                    setVerifiedOnly(false);
                    setSelectedInterest('');
                    setSelectedTown('');
                    setSearchQuery('');
                  }
            }
            className="mt-5 min-h-[44px] px-6 rounded-2xl btn-coral text-white text-xs font-bold cursor-pointer"
          >
            {members.length <= 1 ? 'Invite Friends' : 'Show Everyone'}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {enriched.map(({ member, distanceMeters }) => {
            const liked = likedUids.includes(member.uid);
            return (
              <article
                key={member.uid}
                className="rounded-[28px] glass-card p-4 sm:p-5 flex flex-col justify-between gap-4 hover:border-white/30 transition-all"
              >
                <button
                  type="button"
                  onClick={() => onSelectMember(member)}
                  className="flex items-start gap-3.5 text-left cursor-pointer group"
                >
                  <Avatar
                    src={member.avatarUrl}
                    name={member.displayName}
                    size="lg"
                    shape="rounded"
                    online={member.isOnline}
                    showOnlineDot
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-display text-lg font-extrabold text-white truncate flex items-center gap-1.5">
                        <span className="truncate">
                          {member.displayName}, {member.age}
                        </span>
                        {member.verified && (
                          <BadgeCheck className="w-4 h-4 text-sky-400 shrink-0 fill-sky-400/20" />
                        )}
                      </h3>
                      <ChevronRight className="w-4 h-4 text-purple-200/40 group-hover:text-white shrink-0" />
                    </div>
                    <p className="text-xs font-bold text-[#C084FC] truncate">
                      @{member.username}
                    </p>
                    <p className="mt-1 text-xs text-purple-100/70 truncate">
                      {member.city ? `${member.city} · ` : ''}
                      <span className={member.isOnline ? 'text-emerald-300 font-semibold' : ''}>
                        {member.isOnline ? 'Online now' : `Seen ${formatRelativeTime(member.lastSeenAt)}`}
                      </span>
                      {distanceMeters !== null ? (
                        <>
                          {' · '}
                          <span className="font-mono-data text-purple-100/90">
                            {formatDistance(distanceMeters)}
                          </span>
                        </>
                      ) : null}
                    </p>
                    {member.vibe && (
                      <p className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-bold text-[#FF9B85]">
                        <Sparkles className="w-3 h-3" />
                        {member.vibe}
                      </p>
                    )}
                  </div>
                </button>

                {member.bio && (
                  <p className="text-sm text-purple-50/82 leading-relaxed line-clamp-2">
                    {member.bio}
                  </p>
                )}

                <div className="grid grid-cols-3 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void onToggleLike(member)}
                    className={`min-h-[42px] rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                      liked
                        ? 'btn-coral text-white'
                        : 'glass-pill hover:bg-white/15 text-purple-100'
                    }`}
                  >
                    <Heart className={`w-3.5 h-3.5 ${liked ? 'fill-white' : ''}`} />
                    {liked ? 'Liked' : 'Like'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onStartChat(member)}
                    className="min-h-[42px] rounded-xl btn-purple-glass text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    Chat
                  </button>
                  <button
                    type="button"
                    disabled={busySparkUid === member.uid}
                    onClick={() => void handleSpark(member)}
                    className="min-h-[42px] rounded-xl glass-pill hover:bg-white/15 text-amber-200 text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-60 whitespace-nowrap"
                  >
                    <Zap className="w-3.5 h-3.5 text-amber-400" />
                    {busySparkUid === member.uid ? 'Sent!' : 'Spark'}
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
