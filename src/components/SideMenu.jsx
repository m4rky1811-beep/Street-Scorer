import React, { useState, useEffect, useRef, useCallback } from 'react';
import './SideMenu.css';
import { matchesDB, playersDB, teamsDB, tournamentsDB, getScopeEpoch } from '../utils/db';

const getPlayerIdsFromTeam = (team) => (team?.players || [])
  .map(player => typeof player === 'string' ? player : player?.id)
  .filter(Boolean);
const formatScheduleDate = (value) => {
  if (!value) return 'Date not set';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Date not set'
    : date.toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
};

const ChevronRight = () => (
  <span className="side-menu-chevron">
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#9ca3af" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="9 18 15 12 9 6"></polyline>
    </svg>
  </span>
);

export const SideMenu = ({
  isOpen,
  onClose,
  user,
  userProfile,
  onStartMatch,
  onNavigate,
  activeMatch,
  isPro,
  onTogglePro,
  searchAction,
  onSearchActionHandled
}) => {
  const [activeModal, setActiveModal] = useState(null); // 'pro', 'schedule', 'leaderboards', 'achievements', 'grounds', 'records', 'store', 'contact', 'rate'
  const [isMoreExpanded, setIsMoreExpanded] = useState(false);
  const [toastMessage, setToastMessage] = useState(null);
  const [rating, setRating] = useState(5);
  const [ratingSubmitted, setRatingSubmitted] = useState(false);
  const [playerSchedule, setPlayerSchedule] = useState({ loading: false, linked: false, playerName: '', matches: [] });
  const searchActionHandlers = useRef(null);

  const startScheduledMatch = async (matchId) => {
    const startEpoch = getScopeEpoch();
    try {
      const match = await matchesDB.getById(matchId);
      if (getScopeEpoch() !== startEpoch) return;
      if (!match || !['SCHEDULED', 'UPCOMING'].includes(match.status)) return;

      const teamAPlayers = (match.teamA?.players || []).map(player => typeof player === 'string' ? { id: player, name: player } : player);
      const teamBPlayers = (match.teamB?.players || []).map(player => typeof player === 'string' ? { id: player, name: player } : player);
      if (teamAPlayers.length < 2 || teamBPlayers.length < 2) {
        window.alert('Both teams need at least two players before this match can start.');
        return;
      }

      const teamAId = match.teamA.id;
      const teamBId = match.teamB.id;
      const tossWinnerId = match.tossWinnerTeamId;
      const battingTeam = tossWinnerId && match.tossDecision
        ? (match.tossDecision === 'Bat'
          ? (tossWinnerId === teamAId ? match.teamA : match.teamB)
          : (tossWinnerId === teamAId ? match.teamB : match.teamA))
        : match.teamA;
      const bowlingTeam = battingTeam.id === teamAId ? match.teamB : match.teamA;
      const battingPlayers = (battingTeam.players || []).map(player => typeof player === 'string' ? { id: player, name: player } : player);
      const bowlingPlayers = (bowlingTeam.players || []).map(player => typeof player === 'string' ? { id: player, name: player } : player);
      const liveMatch = {
        ...match,
        status: 'LIVE',
        currentInningsIndex: 0,
        innings: [{
          battingTeamId: battingTeam.id,
          bowlingTeamId: bowlingTeam.id,
          totalRuns: 0,
          totalWickets: 0,
          totalBalls: 0,
          balls: [],
          battingStats: battingPlayers.map(player => ({ id: player.id || player.name, name: player.name || 'Unknown', runs: 0, balls: 0, fours: 0, sixes: 0, dismissed: false })),
          bowlingStats: bowlingPlayers.map(player => ({ id: player.id || player.name, name: player.name || 'Unknown', overs: 0, maidens: 0, runs: 0, wickets: 0 })),
          strikerId: battingPlayers[0].id || battingPlayers[0].name,
          nonStrikerId: battingPlayers[1].id || battingPlayers[1].name,
          currentBowlerId: null,
          lastWicketScore: 0,
          ballsAtLastWicket: 0
        }]
      };

      if (getScopeEpoch() !== startEpoch) return;
      await matchesDB.save(liveMatch);
      if (getScopeEpoch() !== startEpoch) return;

      setActiveModal(null);
      onClose();
      onStartMatch?.(liveMatch);
    } catch (error) {
      if (getScopeEpoch() !== startEpoch) return;
      console.error('Failed to start scheduled match:', error);
      window.alert('Could not start this scheduled match. Please try again.');
    }
  };

  useEffect(() => {
    if (activeModal !== 'schedule') return undefined;
    let cancelled = false;
    const runEpoch = getScopeEpoch();
    const loadPlayerSchedule = async () => {
      setPlayerSchedule({ loading: true, linked: false, playerName: '', matches: [] });
      try {
        const [linkedPlayer, teams, tournaments, matches] = await Promise.all([
          playersDB.resolveForUser(user, userProfile), teamsDB.getAll(), tournamentsDB.getAll(), matchesDB.getAll()
        ]);
        if (cancelled || getScopeEpoch() !== runEpoch) return;

        const playerTeamIds = new Set((teams || [])
          .filter(team => linkedPlayer && getPlayerIdsFromTeam(team).includes(linkedPlayer.id))
          .map(team => team.id));
        const teamById = new Map((teams || []).map(team => [team.id, team]));
        const upcoming = [];
        const includedMatchIds = new Set();

        (tournaments || []).forEach(tournament => {
          const isOrganizer = Boolean(user?.uid && tournament.ownerUid === user.uid);
          const tournamentTeams = tournament.teams || [];
          const tournamentTeamById = new Map(tournamentTeams.map(team => [team.id, team]));
          (tournament.fixtures || []).forEach(fixture => {
            const isParticipatingPlayer = Boolean(
              linkedPlayer && (playerTeamIds.has(fixture.team1Id) || playerTeamIds.has(fixture.team2Id))
            );
            if (!isOrganizer && !isParticipatingPlayer) return;
            const associatedMatch = (matches || []).find(match => match.fixtureId === fixture.id || match.id === fixture.matchId);
            if (associatedMatch && ['LIVE', 'COMPLETED'].includes(associatedMatch.status)) return;
            const team1 = tournamentTeamById.get(fixture.team1Id) || teamById.get(fixture.team1Id);
            const team2 = tournamentTeamById.get(fixture.team2Id) || teamById.get(fixture.team2Id);
            upcoming.push({
              id: fixture.id,
              title: `${team1?.name || 'Team'} vs ${team2?.name || 'Team'}`,
              competition: tournament.name,
              stage: fixture.label || fixture.groupName || String(fixture.stage || '').replaceAll('_', ' '),
              date: fixture.date || associatedMatch?.date || tournament.startDate || tournament.date,
              time: fixture.time || associatedMatch?.time || '',
              venue: fixture.venue || associatedMatch?.venue || tournament.groundName || tournament.groundLocation || tournament.venue || ''
            });
            if (associatedMatch?.id) includedMatchIds.add(associatedMatch.id);
          });
        });

        (matches || []).forEach(match => {
          if (includedMatchIds.has(match.id) || match.fixtureId || !['SCHEDULED', 'UPCOMING'].includes(match.status)) return;
          const teamAId = match.teamA?.id;
          const teamBId = match.teamB?.id;
          const scheduledByCurrentPlayer = (user?.uid && match.ownerUid === user.uid)
            || (linkedPlayer && match.scheduledByPlayerId === linkedPlayer.id);
          if (!scheduledByCurrentPlayer && (!linkedPlayer || (!playerTeamIds.has(teamAId) && !playerTeamIds.has(teamBId)))) return;
          upcoming.push({
            id: match.id,
            canStart: true,
            title: `${match.teamA?.name || 'Team A'} vs ${match.teamB?.name || 'Team B'}`,
            competition: match.tournamentName || 'Scheduled Match',
            stage: match.stage ? String(match.stage).replaceAll('_', ' ') : 'Upcoming',
            date: match.date,
            time: match.time || '',
            venue: match.venue || ''
          });
        });

        upcoming.sort((a, b) => {
          const timeA = a.date ? new Date(a.date).getTime() : Infinity;
          const timeB = b.date ? new Date(b.date).getTime() : Infinity;
          return timeA - timeB;
        });
        if (!cancelled && getScopeEpoch() === runEpoch) {
          setPlayerSchedule({
            loading: false,
            linked: Boolean(linkedPlayer),
            playerName: linkedPlayer?.name || userProfile?.fullName || user?.displayName || '',
            matches: upcoming
          });
        }
      } catch (error) {
        console.error('Failed to load player match schedule:', error);
        if (!cancelled && getScopeEpoch() === runEpoch) {
          setPlayerSchedule({ loading: false, linked: false, playerName: '', matches: [] });
        }
      }
    };
    loadPlayerSchedule();
    return () => { cancelled = true; };
  }, [activeModal, userProfile, user]);

  // Close on Escape key
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (activeModal) {
          setActiveModal(null);
        } else if (isOpen) {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, activeModal, onClose]);

  // Lock body scroll when drawer or modal is open
  useEffect(() => {
    if (isOpen || activeModal) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen, activeModal]);

  const showToast = useCallback((msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  }, []);

  const copyShareLink = useCallback(() => {
    try {
      navigator.clipboard.writeText(window.location.origin);
      showToast('App link copied to clipboard! 📋');
    } catch {
      showToast('Share link: ' + window.location.origin);
    }
  }, [showToast]);

  const handleShareApp = useCallback(async () => {
    const shareData = {
      title: 'Street Scorer - Cricket Scoring App',
      text: 'Track live cricket matches, score ball-by-ball, manage tournaments and auction players on Street Scorer!',
      url: window.location.origin
    };

    if (navigator.share) {
      try {
        await navigator.share(shareData);
        showToast('App link shared successfully!');
      } catch (err) {
        if (err.name !== 'AbortError') {
          copyShareLink();
        }
      }
    } else {
      copyShareLink();
    }
  }, [copyShareLink, showToast]);

  const handleItemClick = useCallback((action) => {
    switch (action) {
      case 'profile':
        onClose();
        onNavigate('my-profile');
        break;
      case 'upgrade':
        setActiveModal('pro');
        break;
      case 'tournament':
        onClose();
        onNavigate('tournaments');
        break;
      case 'start-match':
        onClose();
        onNavigate('match-setup');
        break;
      case 'live-scoring':
        onClose();
        if (activeMatch && activeMatch.status === 'LIVE') {
          onNavigate('scoring');
        } else {
          onNavigate('welcome');
          showToast('No active match running. Starting new match...');
          setTimeout(() => onNavigate('match-setup'), 800);
        }
        break;
      case 'my-matches':
        onClose();
        onNavigate('history');
        break;
      case 'my-performance':
        onClose();
        onNavigate('my-profile');
        break;
      case 'my-teams':
        onClose();
        onNavigate('teams');
        break;
      case 'schedule':
        setActiveModal('schedule');
        break;
      case 'leaderboards':
        setActiveModal('leaderboards');
        break;
      case 'achievements':
        setActiveModal('achievements');
        break;
      case 'grounds':
        setActiveModal('grounds');
        break;
      case 'records':
        setActiveModal('records');
        break;
      case 'store':
        setActiveModal('store');
        break;
      case 'contact':
        setActiveModal('contact');
        break;
      case 'share':
        handleShareApp();
        break;
      case 'rate':
        setRatingSubmitted(false);
        setActiveModal('rate');
        break;
      case 'settings':
        onClose();
        onNavigate('more');
        break;
      case 'more-toggle':
        setIsMoreExpanded(expanded => !expanded);
        break;
      case 'about':
        onClose();
        showToast('Street Scorer v1.3.0 (Cricket Pro Edition)');
        break;
      case 'rules':
        onClose();
        showToast('Cricket Rules & Over Regulations Loaded');
        break;
      case 'privacy':
        onClose();
        showToast('Privacy Policy: All match data stored locally & synced securely.');
        break;
      case 'terms':
        onClose();
        showToast('Terms of Service: Free for all street & club cricketers.');
        break;
      default:
        break;
    }
  }, [activeMatch, handleShareApp, onClose, onNavigate, showToast]);

  useEffect(() => {
    searchActionHandlers.current = { handleItemClick, onSearchActionHandled };
  }, [handleItemClick, onSearchActionHandled]);

  useEffect(() => {
    if (!searchAction || !isOpen) return;
    const timer = window.setTimeout(() => {
      searchActionHandlers.current?.handleItemClick(searchAction);
      searchActionHandlers.current?.onSearchActionHandled?.();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [searchAction, isOpen]);

  // Determine user display data
  const userName = userProfile?.fullName || user?.displayName || 'Dhruv Patel';
  const userEmail = user?.email || userProfile?.email || 'dhruvpatel@gmail.com';
  const avatarSrc = userProfile?.profilePhotoUrl || user?.photoURL || '/player-avatar.jpg';

  return (
    <>
      {/* Toast Notification */}
      {toastMessage && (
        <div className="side-toast-notification">
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Drawer Overlay */}
      <div
        className={`side-menu-overlay ${isOpen ? 'open' : ''}`}
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Drawer Container */}
      <aside
        className={`side-menu-drawer ${isOpen ? 'open' : ''}`}
        aria-label="Navigation Menu"
      >
        {/* Header - Stadium Night Theme with Emerald Highlights */}
        <div
          className="side-menu-header"
          onClick={() => handleItemClick('profile')}
          title="View Profile"
        >
          {/* Background Graphic with stadium floodlights and batsman silhouette */}
          <div className="side-menu-header-bg" />

          <div className="side-menu-profile-section">
            <div className="side-menu-avatar-wrapper">
              <img
                src={avatarSrc}
                alt="Profile Avatar"
                className="side-menu-avatar-img"
                onError={(e) => {
                  e.target.onerror = null;
                  e.target.src = '/player-avatar.jpg';
                }}
              />
              {/* Bright Neon-Green Online Indicator Dot */}
              <span className="side-menu-online-dot" />
            </div>

            <div className="side-menu-user-info">
              {/* "Street Scorer" Branding with Neon Green Accent */}
              <div className="side-menu-brand">
                Street <span className="brand-highlight">Scorer</span>
              </div>
              <div className="side-menu-user-name">{userName}</div>
              <div className="side-menu-user-email">{userEmail}</div>
              <div className={`side-menu-badge-pill ${isPro ? 'pro' : ''}`}>
                {isPro ? '★ PRO User' : 'Free User'}
              </div>
            </div>
          </div>

          <div className="side-menu-header-actions">
            <span className="side-menu-header-chevron" title="View Profile">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="9 18 15 12 9 6"></polyline>
              </svg>
            </span>
            <button
              type="button"
              className="side-menu-close-btn"
              onClick={(e) => {
                e.stopPropagation();
                onClose();
              }}
              aria-label="Close menu"
              title="Close menu"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <line x1="18" y1="6" x2="6" y2="18"></line>
                <line x1="6" y1="6" x2="18" y2="18"></line>
              </svg>
            </button>
          </div>
        </div>

        {/* Scrollable Navigation Items */}
        <div className="side-menu-body">
          {/* Create Tournament / Series - Emerald Green Trophy */}
          <button
            type="button"
            className="side-menu-item"
            onClick={() => handleItemClick('tournament')}
          >
            <div className="side-menu-icon" style={{ color: '#059669' }}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"></path>
                <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"></path>
                <path d="M4 22h16"></path>
                <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"></path>
                <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"></path>
                <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"></path>
              </svg>
            </div>
            <div className="side-menu-content">
              <div className="side-menu-title">Create Tournament / Series</div>
            </div>
            <span className="side-menu-free-pill">Free</span>
          </button>

          {/* 3. Start a Match - Red Cricket Ball with Seam */}
          <button
            type="button"
            className="side-menu-item"
            onClick={() => handleItemClick('start-match')}
          >
            <div className="side-menu-icon">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
                <circle cx="12" cy="12" r="10" fill="#ef4444" />
                <path d="M8 5C9.5 8 9.5 16 8 19" stroke="#ffffff" strokeWidth="1.5" strokeDasharray="2 1.5" />
                <path d="M16 5C14.5 8 14.5 16 16 19" stroke="#ffffff" strokeWidth="1.5" strokeDasharray="2 1.5" />
                <line x1="6" y1="12" x2="18" y2="12" stroke="#ffffff" strokeWidth="1.2" strokeOpacity="0.5" />
              </svg>
            </div>
            <div className="side-menu-content">
              <div className="side-menu-title">Start a Match</div>
            </div>
            <span className="side-menu-free-pill">Free</span>
          </button>

          <div className="side-menu-divider" />

          {/* 5. My Matches - Dark Slate Clipboard */}
          <button
            type="button"
            className="side-menu-item"
            onClick={() => handleItemClick('my-matches')}
          >
            <div className="side-menu-icon" style={{ color: '#1e293b' }}>
              <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"></path>
                <rect x="8" y="2" width="8" height="4" rx="1" ry="1"></rect>
                <line x1="9" y1="11" x2="15" y2="11"></line>
                <line x1="9" y1="15" x2="13" y2="15"></line>
              </svg>
            </div>
            <div className="side-menu-content">
              <div className="side-menu-title">My Matches</div>
            </div>
            <ChevronRight />
          </button>

          {/* 6. My Performance - Royal Blue Bar Chart */}
          <button
            type="button"
            className="side-menu-item"
            onClick={() => handleItemClick('my-performance')}
          >
            <div className="side-menu-icon" style={{ color: '#2563eb' }}>
              <svg width="21" height="21" viewBox="0 0 24 24" fill="currentColor">
                <rect x="2" y="13" width="5" height="9" rx="1.5" />
                <rect x="9" y="4" width="5" height="18" rx="1.5" />
                <rect x="16" y="9" width="5" height="13" rx="1.5" />
              </svg>
            </div>
            <div className="side-menu-content">
              <div className="side-menu-title">My Performance</div>
            </div>
            <ChevronRight />
          </button>

          {/* 7. My Teams & Players - Purple / Violet Users */}
          <button
            type="button"
            className="side-menu-item"
            onClick={() => handleItemClick('my-teams')}
          >
            <div className="side-menu-icon" style={{ color: '#8b5cf6' }}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
                <path d="M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z" />
              </svg>
            </div>
            <div className="side-menu-content">
              <div className="side-menu-title">My Teams & Players</div>
            </div>
            <ChevronRight />
          </button>

          {/* 8. Match Schedule - Bright Orange Calendar */}
          <button
            type="button"
            className="side-menu-item"
            onClick={() => handleItemClick('schedule')}
          >
            <div className="side-menu-icon" style={{ color: '#f97316' }}>
              <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                <line x1="16" y1="2" x2="16" y2="6"></line>
                <line x1="8" y1="2" x2="8" y2="6"></line>
                <line x1="3" y1="10" x2="21" y2="10"></line>
              </svg>
            </div>
            <div className="side-menu-content">
              <div className="side-menu-title">Match Schedule</div>
            </div>
            <ChevronRight />
          </button>

          <div className="side-menu-divider" />

          {/* 9. Leaderboards - Golden Yellow Medal */}
          <button
            type="button"
            className="side-menu-item"
            onClick={() => handleItemClick('leaderboards')}
          >
            <div className="side-menu-icon" style={{ color: '#eab308' }}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 2C9.24 2 7 4.24 7 7c0 1.94 1.11 3.63 2.74 4.47L7.26 21.03l4.74-2.84 4.74 2.84-2.48-9.56C15.89 10.63 17 8.94 17 7c0-2.76-2.24-5-5-5zm0 8c-1.66 0-3-1.34-3-3s1.34-3 3-3 3 1.34 3 3-1.34 3-3 3z" />
              </svg>
            </div>
            <div className="side-menu-content">
              <div className="side-menu-title">Leaderboards</div>
            </div>
            <ChevronRight />
          </button>

          {/* 10. Awards & Achievements - Pink / Magenta Trophy Cup */}
          <button
            type="button"
            className="side-menu-item"
            onClick={() => handleItemClick('achievements')}
          >
            <div className="side-menu-icon" style={{ color: '#ec4899' }}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M8 21h8"></path>
                <path d="M12 17v4"></path>
                <path d="M7 4h10v5a5 5 0 0 1-10 0V4z"></path>
                <path d="M4 6h3v3a3 3 0 0 1-3-3z"></path>
                <path d="M20 6h-3v3a3 3 0 0 0 3-3z"></path>
              </svg>
            </div>
            <div className="side-menu-content">
              <div className="side-menu-title">Awards & Achievements</div>
            </div>
            <ChevronRight />
          </button>

          {/* 11. Grounds & Venues - Emerald / Teal Location Pin */}
          <button
            type="button"
            className="side-menu-item"
            onClick={() => handleItemClick('grounds')}
          >
            <div className="side-menu-icon" style={{ color: '#059669' }}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z" />
              </svg>
            </div>
            <div className="side-menu-content">
              <div className="side-menu-title">Grounds & Venues</div>
            </div>
            <ChevronRight />
          </button>

          {/* 12. Statistics & Records - Sky Blue / Royal Blue Open Book */}
          <button
            type="button"
            className="side-menu-item"
            onClick={() => handleItemClick('records')}
          >
            <div className="side-menu-icon" style={{ color: '#0284c7' }}>
              <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"></path>
                <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"></path>
              </svg>
            </div>
            <div className="side-menu-content">
              <div className="side-menu-title">Statistics & Records</div>
            </div>
            <ChevronRight />
          </button>

          <div className="side-menu-divider" />

          <div className="side-menu-divider" />

          {/* 14. Contact Us - Teal Phone */}
          <button
            type="button"
            className="side-menu-item"
            onClick={() => handleItemClick('contact')}
          >
            <div className="side-menu-icon" style={{ color: '#0d9488' }}>
              <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path>
              </svg>
            </div>
            <div className="side-menu-content">
              <div className="side-menu-title">Contact Us</div>
            </div>
            <ChevronRight />
          </button>

          {/* 15. Share the App - Bright Blue Share */}
          <button
            type="button"
            className="side-menu-item"
            onClick={() => handleItemClick('share')}
          >
            <div className="side-menu-icon" style={{ color: '#3b82f6' }}>
              <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="18" cy="5" r="3"></circle>
                <circle cx="6" cy="12" r="3"></circle>
                <circle cx="18" cy="19" r="3"></circle>
                <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line>
                <line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line>
              </svg>
            </div>
            <div className="side-menu-content">
              <div className="side-menu-title">Share the App</div>
            </div>
            <ChevronRight />
          </button>

          {/* 16. Rate Us - Orange Star */}
          <button
            type="button"
            className="side-menu-item"
            onClick={() => handleItemClick('rate')}
          >
            <div className="side-menu-icon" style={{ color: '#f97316' }}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
                <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon>
              </svg>
            </div>
            <div className="side-menu-content">
              <div className="side-menu-title">Rate Us</div>
            </div>
            <ChevronRight />
          </button>

          {/* 17. Settings - Dark Slate / Navy Cog Gear */}
          <button
            type="button"
            className="side-menu-item"
            onClick={() => handleItemClick('settings')}
          >
            <div className="side-menu-icon" style={{ color: '#1e293b' }}>
              <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="3"></circle>
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
              </svg>
            </div>
            <div className="side-menu-content">
              <div className="side-menu-title">Settings</div>
            </div>
            <ChevronRight />
          </button>

          {/* 18. "More" - Soft Light-Blue Bottom Pill Card */}
          <div
            className="side-menu-more-card"
            onClick={() => handleItemClick('more-toggle')}
            role="button"
            tabIndex={0}
          >
            <div className="side-menu-more-inner">
              <div className="side-menu-icon" style={{ color: '#1e293b' }}>
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="12" cy="12" r="10"></circle>
                  <circle cx="8" cy="12" r="1" fill="currentColor"></circle>
                  <circle cx="12" cy="12" r="1" fill="currentColor"></circle>
                  <circle cx="16" cy="12" r="1" fill="currentColor"></circle>
                </svg>
              </div>
              <span className="side-menu-more-title">More</span>
            </div>
            <div
              className="side-menu-more-chevron"
              style={{
                transform: isMoreExpanded ? 'rotate(180deg)' : 'rotate(0deg)'
              }}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="6 9 12 15 18 9"></polyline>
              </svg>
            </div>
          </div>

          {/* Expandable sub-items inside "More" */}
          {isMoreExpanded && (
            <div className="side-menu-sublist">
              <button
                type="button"
                className="side-menu-subitem"
                onClick={() => {
                  onClose();
                  showToast('Street Scorer v1.3.0 (Cricket Pro Edition)');
                }}
              >
                ℹ️ About Street Scorer v1.3.0
              </button>
              <button
                type="button"
                className="side-menu-subitem"
                onClick={() => {
                  onClose();
                  showToast('Cricket Rules & Over Regulations Loaded');
                }}
              >
                📜 Cricket Rules & Laws
              </button>
              <button
                type="button"
                className="side-menu-subitem"
                onClick={() => {
                  onClose();
                  showToast('Privacy Policy: All match data stored locally & synced securely.');
                }}
              >
                🔒 Privacy Policy
              </button>
              <button
                type="button"
                className="side-menu-subitem"
                onClick={() => {
                  onClose();
                  showToast('Terms of Service: Free for all street & club cricketers.');
                }}
              >
                📄 Terms of Service
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* =========================================================================
          RICH FUNCTIONAL MODALS SPAWNED FROM SIDE MENU
          ========================================================================= */}

      {/* 1. UPGRADE TO PRO MODAL */}
      {activeModal === 'pro' && (
        <div className="side-modal-overlay" onClick={() => setActiveModal(null)}>
          <div className="side-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="side-modal-header">
              <h3>👑 Upgrade to Pro</h3>
              <button className="side-modal-close" onClick={() => setActiveModal(null)}>×</button>
            </div>
            <div className="side-modal-body">
              <div className="pro-hero-banner">
                <div style={{ fontSize: '1.8rem', marginBottom: '4px' }}>⚡ Unleash Pro Scoring</div>
                <p style={{ fontSize: '0.88rem', opacity: 0.9 }}>
                  Everything you need to run professional club, turf & street tournaments.
                </p>
              </div>

              <div className="pro-features-list">
                <div className="pro-feature-item">
                  <span className="pro-feature-icon">☁️</span>
                  <div>
                    <strong>Cloud Realtime Sync</strong>
                    <div style={{ fontSize: '0.78rem', color: '#94a3b8' }}>Live scoring synced across all spectator phones</div>
                  </div>
                </div>
                <div className="pro-feature-item">
                  <span className="pro-feature-icon">📄</span>
                  <div>
                    <strong>Branded PDF Scorecards</strong>
                    <div style={{ fontSize: '0.78rem', color: '#94a3b8' }}>Export official match summaries with team crests</div>
                  </div>
                </div>
                <div className="pro-feature-item">
                  <span className="pro-feature-icon">📊</span>
                  <div>
                    <strong>Pro Analytics & Wagon Wheels</strong>
                    <div style={{ fontSize: '0.78rem', color: '#94a3b8' }}>In-depth strike rates, economy & pitch charts</div>
                  </div>
                </div>
                <div className="pro-feature-item">
                  <span className="pro-feature-icon">🏆</span>
                  <div>
                    <strong>Unlimited Tournaments & Auctions</strong>
                    <div style={{ fontSize: '0.78rem', color: '#94a3b8' }}>Create unlimited leagues with IPL-style auctions</div>
                  </div>
                </div>
                <div className="pro-feature-item">
                  <span className="pro-feature-icon">🚫</span>
                  <div>
                    <strong>100% Ad-Free Experience</strong>
                    <div style={{ fontSize: '0.78rem', color: '#94a3b8' }}>Pure cricket scoring without distractions</div>
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '10px', marginTop: '6px' }}>
                <button
                  type="button"
                  className="btn-primary"
                  style={{
                    flex: 1,
                    padding: '12px',
                    fontSize: '0.95rem',
                    background: isPro ? '#10b981' : 'linear-gradient(135deg, #10b981, #059669)',
                    border: 'none',
                    borderRadius: '12px',
                    color: '#fff',
                    fontWeight: 'bold',
                    cursor: 'pointer'
                  }}
                  onClick={() => {
                    onTogglePro(!isPro);
                    showToast(isPro ? 'Switched to Free Tier' : '🎉 Welcome to Street Scorer PRO!');
                    setActiveModal(null);
                  }}
                >
                  {isPro ? '✓ Pro Active (Click to Revert)' : 'Activate Pro (Free Trial)'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 2. MATCH SCHEDULE MODAL */}
      {activeModal === 'schedule' && (
        <div className="side-modal-overlay" onClick={() => setActiveModal(null)}>
          <div className="side-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="side-modal-header">
              <h3>Match Schedule & Fixtures</h3>
              <button className="side-modal-close" onClick={() => setActiveModal(null)}>X</button>
            </div>
            <div className="side-modal-body">
              {playerSchedule.loading ? (
                <p>Loading upcoming matches...</p>
              ) : !playerSchedule.linked && playerSchedule.matches.length === 0 ? (
                <div className="glass-card" style={{ padding: '16px', textAlign: 'center' }}>
                  <p style={{ margin: 0 }}>Link your player profile to see your upcoming matches.</p>
                </div>
              ) : playerSchedule.matches.length === 0 ? (
                <div className="glass-card" style={{ padding: '16px', textAlign: 'center' }}>
                  <p style={{ margin: 0 }}>No upcoming matches are scheduled for {playerSchedule.playerName}.</p>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  {playerSchedule.playerName && (
                    <div style={{ fontSize: '0.85rem', color: '#cbd5e1', marginBottom: '2px' }}>
                      Upcoming matches for <strong style={{ color: '#f8fafc' }}>{playerSchedule.playerName}</strong>
                    </div>
                  )}
                  {playerSchedule.matches.map(match => (
                    <div key={match.id} className="glass-card" style={{ padding: '14px', borderLeft: '4px solid #0d9488' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', fontSize: '0.75rem', color: '#5eead4', fontWeight: 600 }}>
                        <span>{[match.competition, match.stage].filter(Boolean).join(' · ')}</span>
                        <span>{[formatScheduleDate(match.date), match.time].filter(Boolean).join(' · ')}</span>
                      </div>
                      <div style={{ fontSize: '1rem', fontWeight: 700, margin: '8px 0', color: '#f8fafc' }}>
                        {match.title}
                      </div>
                      {match.venue && <div style={{ fontSize: '0.8rem', color: '#cbd5e1', marginBottom: match.canStart ? '10px' : 0 }}>Venue: {match.venue}</div>}
                      {match.canStart && (
                        <button
                          type="button"
                          onClick={() => startScheduledMatch(match.id)}
                          style={{
                            marginTop: '6px',
                            padding: '8px 14px',
                            borderRadius: '8px',
                            border: 'none',
                            background: '#0d9488',
                            color: '#ffffff',
                            fontWeight: 700,
                            fontSize: '0.82rem',
                            cursor: 'pointer'
                          }}
                        >
                          Start Match
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 3. LEADERBOARDS MODAL */}
      {activeModal === 'leaderboards' && (
        <div className="side-modal-overlay" onClick={() => setActiveModal(null)}>
          <div className="side-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="side-modal-header">
              <h3>🎖️ Street Scorer Leaderboards</h3>
              <button className="side-modal-close" onClick={() => setActiveModal(null)}>×</button>
            </div>
            <div className="side-modal-body">
              <div style={{ fontSize: '0.85rem', color: '#94a3b8', marginBottom: '8px' }}>
                Top ranked performers across recent games & tournaments:
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div style={{ fontSize: '0.8rem', fontWeight: 'bold', color: '#f59e0b', textTransform: 'uppercase' }}>
                  🏏 Top Run Scorers (Orange Cap)
                </div>
                <div className="stat-rank-item">
                  <div style={{ display: 'flex', alignItems: 'center' }}>
                    <div className="stat-rank-badge gold">1</div>
                    <div>
                      <div style={{ fontWeight: 'bold', fontSize: '0.9rem' }}>Dhruv Patel</div>
                      <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>Avg: 64.5 • SR: 182.4</div>
                    </div>
                  </div>
                  <div style={{ fontWeight: 'bold', color: '#f59e0b', fontSize: '1.05rem' }}>384 Runs</div>
                </div>

                <div className="stat-rank-item">
                  <div style={{ display: 'flex', alignItems: 'center' }}>
                    <div className="stat-rank-badge silver">2</div>
                    <div>
                      <div style={{ fontWeight: 'bold', fontSize: '0.9rem' }}>Rahul Sharma</div>
                      <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>Avg: 48.0 • SR: 155.0</div>
                    </div>
                  </div>
                  <div style={{ fontWeight: 'bold', color: '#f8fafc', fontSize: '1.05rem' }}>312 Runs</div>
                </div>

                <div style={{ fontSize: '0.8rem', fontWeight: 'bold', color: '#a855f7', textTransform: 'uppercase', marginTop: '8px' }}>
                  🎯 Highest Wicket Takers (Purple Cap)
                </div>
                <div className="stat-rank-item">
                  <div style={{ display: 'flex', alignItems: 'center' }}>
                    <div className="stat-rank-badge gold">1</div>
                    <div>
                      <div style={{ fontWeight: 'bold', fontSize: '0.9rem' }}>Amit Singh</div>
                      <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>Econ: 5.4 • Best: 4/12</div>
                    </div>
                  </div>
                  <div style={{ fontWeight: 'bold', color: '#a855f7', fontSize: '1.05rem' }}>18 Wkts</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 4. AWARDS & ACHIEVEMENTS MODAL */}
      {activeModal === 'achievements' && (
        <div className="side-modal-overlay" onClick={() => setActiveModal(null)}>
          <div className="side-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="side-modal-header">
              <h3>🏆 Awards & Achievements</h3>
              <button className="side-modal-close" onClick={() => setActiveModal(null)}>×</button>
            </div>
            <div className="side-modal-body">
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div className="pro-feature-item" style={{ borderLeft: '4px solid #f59e0b' }}>
                  <span style={{ fontSize: '1.5rem' }}>💯</span>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 'bold' }}>Century Maker</div>
                    <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>Score 100+ runs in a single innings</div>
                  </div>
                  <span style={{ fontSize: '0.75rem', color: '#10b981', fontWeight: 'bold' }}>UNLOCKED ✓</span>
                </div>

                <div className="pro-feature-item" style={{ borderLeft: '4px solid #ec4899' }}>
                  <span style={{ fontSize: '1.5rem' }}>🎩</span>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 'bold' }}>Hat-trick Hero</div>
                    <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>Take 3 consecutive wickets in an over</div>
                  </div>
                  <span style={{ fontSize: '0.75rem', color: '#10b981', fontWeight: 'bold' }}>UNLOCKED ✓</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 5. GROUNDS & VENUES MODAL */}
      {activeModal === 'grounds' && (
        <div className="side-modal-overlay" onClick={() => setActiveModal(null)}>
          <div className="side-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="side-modal-header">
              <h3>📍 Grounds & Venues</h3>
              <button className="side-modal-close" onClick={() => setActiveModal(null)}>×</button>
            </div>
            <div className="side-modal-body">
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div className="glass-card" style={{ padding: '12px' }}>
                  <div style={{ fontWeight: 'bold', fontSize: '0.95rem' }}>Shivaji Park Turf Arena</div>
                  <div style={{ fontSize: '0.75rem', color: '#94a3b8', margin: '2px 0 6px 0' }}>Mumbai • Box Turf (Astro)</div>
                  <div style={{ display: 'flex', gap: '8px', fontSize: '0.75rem' }}>
                    <span style={{ background: 'rgba(255,255,255,0.08)', padding: '2px 8px', borderRadius: '4px' }}>📏 45m Boundaries</span>
                    <span style={{ background: 'rgba(255,255,255,0.08)', padding: '2px 8px', borderRadius: '4px' }}>💡 Floodlights</span>
                  </div>
                </div>

                <div className="glass-card" style={{ padding: '12px' }}>
                  <div style={{ fontWeight: 'bold', fontSize: '0.95rem' }}>Central Cricket Ground</div>
                  <div style={{ fontSize: '0.75rem', color: '#94a3b8', margin: '2px 0 6px 0' }}>Sector 14 • Natural Turf</div>
                  <div style={{ display: 'flex', gap: '8px', fontSize: '0.75rem' }}>
                    <span style={{ background: 'rgba(255,255,255,0.08)', padding: '2px 8px', borderRadius: '4px' }}>📏 65m Boundaries</span>
                    <span style={{ background: 'rgba(255,255,255,0.08)', padding: '2px 8px', borderRadius: '4px' }}>🏏 Clay Pitch</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 6. STATISTICS & RECORDS MODAL */}
      {activeModal === 'records' && (
        <div className="side-modal-overlay" onClick={() => setActiveModal(null)}>
          <div className="side-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="side-modal-header">
              <h3>📖 Statistics & Records</h3>
              <button className="side-modal-close" onClick={() => setActiveModal(null)}>×</button>
            </div>
            <div className="side-modal-body">
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div className="glass-card" style={{ padding: '12px' }}>
                  <div style={{ fontSize: '0.75rem', color: '#f59e0b', fontWeight: 'bold' }}>HIGHEST TEAM TOTAL</div>
                  <div style={{ fontSize: '1.1rem', fontWeight: 'bold', color: '#fff' }}>184 / 2 (10.0 ov)</div>
                  <div style={{ fontSize: '0.8rem', color: '#94a3b8' }}>Mumbai Strikers vs Delhi Titans</div>
                </div>

                <div className="glass-card" style={{ padding: '12px' }}>
                  <div style={{ fontSize: '0.75rem', color: '#10b981', fontWeight: 'bold' }}>HIGHEST INDIVIDUAL SCORE</div>
                  <div style={{ fontSize: '1.1rem', fontWeight: 'bold', color: '#fff' }}>94* (32 balls)</div>
                  <div style={{ fontSize: '0.8rem', color: '#94a3b8' }}>Dhruv Patel • 9 Fours, 7 Sixes</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 7. STREET SCORER STORE MODAL */}
      {activeModal === 'store' && (
        <div className="side-modal-overlay" onClick={() => setActiveModal(null)}>
          <div className="side-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="side-modal-header">
              <h3>🛍️ Street Scorer Cricket Store</h3>
              <button className="side-modal-close" onClick={() => setActiveModal(null)}>×</button>
            </div>
            <div className="side-modal-body">
              <div style={{ fontSize: '0.85rem', color: '#94a3b8' }}>
                Exclusive cricket gear, balls & digital tournament kits:
              </div>

              <div className="store-grid">
                <div className="store-card">
                  <div className="store-card-icon">🏏</div>
                  <div className="store-card-title">English Willow Bat</div>
                  <div className="store-card-price">₹1,999</div>
                  <button
                    type="button"
                    style={{ background: '#f59e0b', color: '#000', border: 'none', padding: '4px 10px', borderRadius: '6px', fontSize: '0.75rem', fontWeight: 'bold', cursor: 'pointer' }}
                    onClick={() => showToast('Order inquiry initiated! 🏏')}
                  >
                    Buy Now
                  </button>
                </div>

                <div className="store-card">
                  <div className="store-card-icon">🎾</div>
                  <div className="store-card-title">Heavy Tennis Balls (6x)</div>
                  <div className="store-card-price">₹399</div>
                  <button
                    type="button"
                    style={{ background: '#f59e0b', color: '#000', border: 'none', padding: '4px 10px', borderRadius: '6px', fontSize: '0.75rem', fontWeight: 'bold', cursor: 'pointer' }}
                    onClick={() => showToast('Order inquiry initiated! 🎾')}
                  >
                    Buy Now
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 8. CONTACT US MODAL */}
      {activeModal === 'contact' && (
        <div className="side-modal-overlay" onClick={() => setActiveModal(null)}>
          <div className="side-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="side-modal-header">
              <h3>📞 Contact Street Scorer Support</h3>
              <button className="side-modal-close" onClick={() => setActiveModal(null)}>×</button>
            </div>
            <div className="side-modal-body">
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <a
                  href="mailto:support@streetscorer.com"
                  style={{ textDecoration: 'none', color: 'inherit' }}
                  className="glass-card"
                >
                  <div style={{ padding: '14px', display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <span style={{ fontSize: '1.5rem' }}>✉️</span>
                    <div>
                      <div style={{ fontWeight: 'bold' }}>Email Support</div>
                      <div style={{ fontSize: '0.8rem', color: '#94a3b8' }}>support@streetscorer.com</div>
                    </div>
                  </div>
                </a>

                <div
                  className="glass-card"
                  style={{ padding: '14px', display: 'flex', alignItems: 'center', gap: '12px', cursor: 'pointer' }}
                  onClick={() => {
                    window.open('https://api.whatsapp.com/send?text=Hi%20Street%20Scorer%20Team!%20I%20have%20a%20question.', '_blank');
                  }}
                >
                  <span style={{ fontSize: '1.5rem' }}>💬</span>
                  <div>
                    <div style={{ fontWeight: 'bold' }}>WhatsApp Community & Helpdesk</div>
                    <div style={{ fontSize: '0.8rem', color: '#94a3b8' }}>Chat directly with match admins</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 9. RATE US MODAL */}
      {activeModal === 'rate' && (
        <div className="side-modal-overlay" onClick={() => setActiveModal(null)}>
          <div className="side-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="side-modal-header">
              <h3>⭐ Rate Street Scorer</h3>
              <button className="side-modal-close" onClick={() => setActiveModal(null)}>×</button>
            </div>
            <div className="side-modal-body" style={{ textAlign: 'center' }}>
              {ratingSubmitted ? (
                <div style={{ padding: '20px 0' }}>
                  <div style={{ fontSize: '2.5rem', marginBottom: '10px' }}>🏏🎉</div>
                  <h4>Thank You for Rating!</h4>
                  <p style={{ color: '#94a3b8', fontSize: '0.85rem', marginTop: '6px' }}>
                    Your feedback helps us make Street Scorer the best cricket app in the world.
                  </p>
                  <button
                    type="button"
                    className="btn-primary"
                    style={{ marginTop: '16px', padding: '8px 24px' }}
                    onClick={() => setActiveModal(null)}
                  >
                    Done
                  </button>
                </div>
              ) : (
                <>
                  <div style={{ fontSize: '0.9rem', color: '#94a3b8' }}>
                    How has your match scoring experience been?
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'center', gap: '8px', margin: '14px 0' }}>
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        onClick={() => setRating(star)}
                        style={{
                          background: 'none',
                          border: 'none',
                          fontSize: '2rem',
                          cursor: 'pointer',
                          color: star <= rating ? '#f59e0b' : '#475569',
                          transition: 'transform 0.1s ease',
                          transform: star <= rating ? 'scale(1.15)' : 'scale(1)'
                        }}
                      >
                        ★
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    className="btn-primary"
                    style={{ width: '100%', marginTop: '14px', padding: '10px' }}
                    onClick={() => {
                      setRatingSubmitted(true);
                      showToast('⭐ 5-Star Rating Recorded! Thank you.');
                    }}
                  >
                    Submit Review
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
