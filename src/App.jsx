import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Capacitor } from '@capacitor/core';
import './App.css';
import { TeamList, TeamForm } from './pages/Teams';
import { MatchSetup } from './pages/MatchSetup';
import { ScoringDashboard } from './pages/Scoring';
import { MatchSummary } from './pages/Summary';
import { Scorecard } from './pages/Scorecard';
import { History } from './pages/History';
import { Auction } from './pages/Auction';
import { Settings } from './pages/Settings';
import { Tournaments } from './pages/Tournaments';
import { TournamentDetail } from './pages/TournamentDetail';
import { LiveViewer } from './pages/LiveViewer';
import { PlayerProfile } from './pages/PlayerProfile';
import { MyProfile } from './pages/MyProfile';
import { PlayerProfileSetup } from './pages/PlayerProfileSetup';
import { JoinTeam } from './pages/JoinTeam';
import { SignIn } from './pages/SignIn';
import { AppTour } from './components/AppTour';
import { SplashIntro } from './components/SplashIntro';
import { MigrationPrompt } from './components/MigrationPrompt';
import { ConfirmDialog, StreetScorerLogoMark } from './components/Common';
import { useToast } from './components/Feedback';
import { useTheme } from './context/ThemeContext';
import { SideMenu } from './components/SideMenu';
import { matchesDB, matchHistoryDB, playersDB, teamsDB, tournamentsDB, mergeUserData, initDB, setDatabaseScope, recoverLegacyAccountData, getGuestUnlinkedData } from './utils/db';
import { playerParticipatedInMatch } from './utils/playerStats';
import { subscribeToAuthChanges } from './utils/authService';
import { pullUserData, fetchMatchById, fetchPublicTournaments, fetchPublicMatchesByPlayerId, extractMatchParticipantIds } from './utils/syncService';
import { initSyncQueue, processSyncQueue } from './utils/syncQueue';
import { subscribeToPwaUpdate, applyPwaUpdate } from './utils/pwaUpdate';
import {
  executeAppBack,
  setRootBackFallback,
  subscribeBackStackDepth,
  useBackHandler
} from './utils/backNavigation';
import { doc, getDoc } from 'firebase/firestore';
import { db } from './firebase';

let hasPlayedColdLaunchIntro = false;

function App() {
  // 1. EARLY EXIT: Detection for Live Viewer Mode
  // We check before any state initialization to keep it lean.
  const getViewerId = () => {
    const path = window.location.pathname;
    const hash = window.location.hash;

    // Helper to clean ID from path/hash part
    const extractId = (str, prefix) => {
      if (!str.includes(prefix)) return null;
      const part = str.split(prefix)[1];
      // Capture everything until first / or ? or #
      const id = part.split(/[/?#]/)[0];
      return id || null;
    };

    return extractId(path, '/v/') ||
      extractId(path, '/live/') ||
      extractId(hash, '/v/') ||
      extractId(hash, '/live/');
  };

  const viewerId = getViewerId();
  const [showSplashIntro, setShowSplashIntro] = useState(
    () => !viewerId && !hasPlayedColdLaunchIntro && Capacitor.isNativePlatform()
  );

  const handleSplashComplete = useCallback(() => {
    hasPlayedColdLaunchIntro = true;
    setShowSplashIntro(false);
  }, []);

  useEffect(() => {
    if (!showSplashIntro) {
      try {
        window.StreetScorerNativeSplash?.hide?.();
      } catch {
        // Ignore when running outside Android WebView
      }
    }
  }, [showSplashIntro]);

  // 2. Detection for Join Team Link
  const getJoinData = () => {
    const params = new URLSearchParams(window.location.search);
    const teamId = params.get('teamId') || params.get('join');
    const token = params.get('token');
    return (teamId && token) ? { teamId, token } : null;
  };

  const initialJoinData = getJoinData();
  const getAuctionLinkData = () => {
    if (typeof window === 'undefined') return null;
    try {
      const params = new URLSearchParams(window.location.search);
      const auctionId = params.get('auctionId');
      const role = params.get('role');
      if (!auctionId) return null;
      return {
        auctionId,
        role: role === 'owner' || role === 'viewer' ? role : 'viewer'
      };
    } catch {
      return null;
    }
  };
  const initialAuctionLink = getAuctionLinkData();
  const getSharedMatchId = () => {
    if (typeof window === 'undefined') return null;
    try {
      const params = new URLSearchParams(window.location.search);
      return params.get('matchId');
    } catch (error) {
      console.error("Failed to parse shared match parameters:", error);
      return null;
    }
  };
  const sharedMatchIdFromUrl = getSharedMatchId();
  const formatMatchScore = (match) => {
    const innings = match?.innings || [];
    if (innings.length === 0) return '';
    const first = `${innings[0].totalRuns || 0}/${innings[0].totalWickets || 0}`;
    if (innings.length > 1) {
      return `${first} • ${innings[1].totalRuns || 0}/${innings[1].totalWickets || 0}`;
    }
    return first;
  };

  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const { showToast } = useToast();
  const { isDark, toggleTheme } = useTheme();
  const [searchQuery, setSearchQuery] = useState('');
  const [searchItems, setSearchItems] = useState([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [scheduledNotifications, setScheduledNotifications] = useState([]);
  const [showScheduledNotifications, setShowScheduledNotifications] = useState(false);
  const [searchTeamId, setSearchTeamId] = useState(null);
  const [sideMenuSearchAction, setSideMenuSearchAction] = useState(null);
  const [tournamentReturnScreen, setTournamentReturnScreen] = useState('tournaments');
  const [liveViewerTarget, setLiveViewerTarget] = useState(null);
  const [pwaUpdateAvailable, setPwaUpdateAvailable] = useState(false);
  const [pwaUpdateDismissed, setPwaUpdateDismissed] = useState(false);
  const [pwaDismissedDuringScoring, setPwaDismissedDuringScoring] = useState(false);
  const collectSearchText = (value, key = '') => {
    if (value == null || ['id', 'uid', 'ownerUid', 'isDirty', 'isPublic', 'logoUrl', 'photoUrl', 'profilePhotoUrl'].includes(key)) return [];
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return [String(value)];
    if (Array.isArray(value)) return value.flatMap(entry => collectSearchText(entry));
    if (typeof value === 'object') return Object.entries(value).flatMap(([childKey, child]) => collectSearchText(child, childKey));
    return [];
  };
  const tokenizeWords = (value) => String(value || '')
    .toLocaleLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  const matchesCompleteWords = (targetText, query) => {
    const queryTokens = tokenizeWords(query);
    if (queryTokens.length === 0) return false;
    const targetWordSet = new Set(tokenizeWords(targetText));
    return queryTokens.every(token => targetWordSet.has(token));
  };
  const getTournamentSearchStatus = (tournament, allMatches = []) => {
    const tourMatches = allMatches.filter(m => m.tournamentId === tournament.id);
    const finalMatch = tourMatches.find(m => m.stage === 'FINAL' && m.status === 'COMPLETED');
    const finalFixture = (tournament.fixtures || []).find(f => f.stage === 'FINAL' && f.status === 'COMPLETED');
    const hasWinner = Boolean(
      (finalMatch && (finalMatch.winnerName || (finalMatch.winnerId && !['TIE', 'NO_RESULT'].includes(finalMatch.winnerId)))) ||
      finalFixture?.winnerId ||
      finalFixture?.winnerName ||
      tournament.winnerName ||
      tournament.championTeamName
    );
    const hasStartedMatch = tourMatches.some(m => m.status === 'LIVE' || m.status === 'COMPLETED') ||
      (tournament.fixtures || []).some(f => f.status === 'LIVE' || f.status === 'COMPLETED');
    const startDate = tournament.startDate || tournament.date;
    const endDate = tournament.endDate;
    const todayStart = new Date().setHours(0, 0, 0, 0);
    const startsInFuture = Boolean(startDate && new Date(startDate).setHours(0, 0, 0, 0) > todayStart && !hasStartedMatch);
    const endedInPast = Boolean(endDate && new Date(endDate).setHours(0, 0, 0, 0) < todayStart);
    if (hasWinner || endedInPast) return 'Completed';
    if (startsInFuture) return 'Upcoming';
    return 'Live';
  };
  const handleSearchClick = async () => {
    setIsSearchOpen(true);
    setSearchQuery('');
    setSearchLoading(true);
    try {
      const [teams, players, matches, localTournaments, publicTournaments] = await Promise.all([
        teamsDB.getAll(),
        playersDB.getAll(),
        matchesDB.getAll(),
        tournamentsDB.getAll(),
        fetchPublicTournaments().catch(() => null)
      ]);
      const tournamentsById = new Map();
      (Array.isArray(publicTournaments) ? publicTournaments : []).forEach(t => {
        if (t?.id) tournamentsById.set(t.id, t);
      });
      (localTournaments || []).forEach(t => {
        if (!t?.id) return;
        const existing = tournamentsById.get(t.id);
        if (!existing || t.isDirty || (user?.uid && t.ownerUid === user.uid)) {
          tournamentsById.set(t.id, existing ? { ...existing, ...t } : t);
        }
      });
      const tournaments = Array.from(tournamentsById.values());
      const playerNames = new Map(players.map(player => [player.id, player.name]));
      const teamItems = teams.map(item => {
        const rosterNames = (item.players || []).map(player => typeof player === 'string' ? playerNames.get(player) : player?.resolvedPlayer?.name || player?.name || player?.tempName).filter(Boolean);
        return { type: 'Team', title: item.name, detail: rosterNames.length ? `Team · ${rosterNames.join(', ')}` : 'Team', item, searchText: [...collectSearchText(item), ...rosterNames].join(' ') };
      });
      const playerItems = players.map(item => ({ type: 'Player', title: item.name, detail: item.teamName || 'Player', item, searchText: collectSearchText(item).join(' ') }));
      const matchItems = matches.map(item => ({ type: 'Match', title: `${item.teamA?.name || 'Team A'} vs ${item.teamB?.name || 'Team B'}`, detail: `${item.venue ? `${item.venue} · ` : ''}${item.status || 'Match'}${item.date ? ` · ${new Date(item.date).toLocaleDateString()}` : ''}`, item, searchText: collectSearchText(item).join(' ') }));
      const tournamentItems = tournaments.map(item => {
        const status = getTournamentSearchStatus(item, matches);
        return {
          type: 'Tournament',
          title: item.name,
          status,
          detail: [item.venue || item.groundLocation || item.groundName, item.season, 'Tournament'].filter(Boolean).join(' · '),
          item,
          searchText: [item.name, item.venue, item.groundName, item.groundLocation, item.season, item.organizerName, item.matchFormat, status].filter(Boolean).join(' ')
        };
      });
      const menuItems = [
        ['Profile', 'profile'], ['Create Tournament / Series', 'tournament'], ['Start a Match', 'start-match'],
        ['Live Scoring', 'live-scoring'], ['My Matches', 'my-matches'], ['My Performance', 'my-performance'],
        ['My Teams & Players', 'my-teams'], ['Match Schedule', 'schedule'], ['Leaderboards', 'leaderboards'],
        ['Awards & Achievements', 'achievements'], ['Grounds & Venues', 'grounds'], ['Statistics & Records', 'records'],
        ['Store', 'store'], ['Contact Us', 'contact'], ['Share the App', 'share'], ['Rate Us', 'rate'], ['Settings', 'settings'],
        ['About StreetScorer', 'about'], ['Cricket Rules & Laws', 'rules'], ['Privacy Policy', 'privacy'], ['Terms of Service', 'terms']
      ].map(([title, action]) => ({ type: 'App', title, detail: 'Open app section', action, searchText: title }));
      setSearchItems([...teamItems, ...playerItems, ...matchItems, ...tournamentItems, ...menuItems].filter(entry => entry.title));
    } catch (error) {
      console.error('Search data could not be loaded:', error);
      setSearchItems([]);
    } finally {
      setSearchLoading(false);
    }
  };
  const openSearchResult = (result) => {
    setIsSearchOpen(false);
    if (result.action) {
      setSideMenuSearchAction(result.action);
      setIsSideMenuOpen(true);
    } else if (result.type === 'Player') {
      requireAuth('Player Profiles & Stats', () => {
        setPlayerProfileReturnScreen(currentScreen || 'welcome');
        setViewedPlayerId(result.item.id);
        setCurrentScreen('player-profile');
      });
    } else if (result.type === 'Team') {
      requireAuth('Team Management', () => {
        setSearchTeamId(result.item.id);
        setTeamsForCurrentPlayer(false);
        setCurrentScreen('teams');
      });
    } else if (result.type === 'Tournament') {
      const openTournament = () => {
        setTournamentReturnScreen(currentScreen || 'welcome');
        setSelectedTournament(result.item);
        setCurrentScreen('tournament-detail');
      };
      if (result.item?.isPublic) {
        openTournament();
      } else {
        requireAuth('Tournaments', openTournament);
      }
    } else {
      setMatchesReturnScreen(currentScreen || 'welcome');
      setViewedMatch(result.item);
      setSelectedTeamId(null);
      setCurrentScreen(result.item.status === 'COMPLETED' ? 'match-summary' : 'scorecard');
    }
  };

  const handleNotificationClick = async () => {
    if (!user) {
      requireAuth('Scheduled Matches');
      return;
    }
    try {
      await initDB();
      const [matches, tournaments, teams] = await Promise.all([matchesDB.getAll(), tournamentsDB.getAll(), teamsDB.getAll()]);
      const teamById = new Map((teams || []).map(team => [team.id, team]));
      (tournaments || []).forEach(tournament => (tournament.teams || []).forEach(team => teamById.set(team.id, team)));
      let player = user?.uid ? await playersDB.resolveForUser(user, userProfile) : null;
      if (!player && userProfile?.linkedPlayerId) player = await playersDB.getById(userProfile.linkedPlayerId);
      if (!player && (userProfile?.mobileNumber || user?.phoneNumber)) {
        player = await playersDB.getByPhoneNumber(userProfile?.mobileNumber || user?.phoneNumber);
      }
      const playerTeamIds = new Set((teams || [])
        .filter(team => player && (team.players || []).some(ref => (typeof ref === 'string' ? ref : ref?.id) === player.id))
        .map(team => team.id));
      (tournaments || []).forEach(tournament => (tournament.teams || []).forEach(team => {
        if (player && (team.players || []).some(ref => (typeof ref === 'string' ? ref : ref?.id) === player.id)) playerTeamIds.add(team.id);
      }));
      const now = new Date();
      const isUpcoming = match => ['SCHEDULED', 'UPCOMING'].includes(match.status)
        && (!match.date || new Date(match.date) >= new Date(now.toDateString()));
      const scheduled = (matches || []).filter(match => {
        if (!isUpcoming(match)) return false;
        const isOnPlayerTeam = player && (
          playerTeamIds.has(match.teamA?.id) || playerTeamIds.has(match.teamB?.id) ||
          [match.teamA, match.teamB].some(team => (team?.players || []).some(ref => (typeof ref === 'string' ? ref : ref?.id) === player.id))
        );
        return Boolean(isOnPlayerTeam || (player && match.scheduledByPlayerId === player.id) || (user?.uid && match.ownerUid === user.uid));
      });
      const fixtures = (tournaments || []).flatMap(tournament => (tournament.fixtures || [])
        .filter(fixture => isUpcoming(fixture))
        .filter(fixture => player && (playerTeamIds.has(fixture.team1Id) || playerTeamIds.has(fixture.team2Id)))
        .filter(fixture => !(matches || []).some(match => match.fixtureId === fixture.id))
        .map(fixture => ({ ...fixture, teamA: fixture.teamA || teamById.get(fixture.team1Id) || { name: fixture.team1Name || fixture.teamAName }, teamB: fixture.teamB || teamById.get(fixture.team2Id) || { name: fixture.team2Name || fixture.teamBName }, tournamentName: tournament.name })));
      const getTeamName = (team, id, fallbackName) => {
        const inlineName = typeof team === 'object' ? team?.name : '';
        if (inlineName && !/^Team [AB]$/.test(inlineName)) return inlineName;
        const indexedName = teamById.get(typeof team === 'string' ? team : team?.id || id)?.name;
        if (indexedName) return indexedName;
        if (typeof team === 'string' && team && !/^Team [AB]$/.test(team)) return team;
        if (fallbackName && !/^Team [AB]$/.test(fallbackName)) return fallbackName;
        return inlineName || 'Team';
      };
      const upcoming = [...scheduled, ...fixtures]
        .map(match => ({
          ...match,
          teamA: { ...(typeof match.teamA === 'object' ? match.teamA : {}), name: getTeamName(match.teamA, match.team1Id, match.team1Name || match.teamAName) },
          teamB: { ...(typeof match.teamB === 'object' ? match.teamB : {}), name: getTeamName(match.teamB, match.team2Id, match.team2Name || match.teamBName) }
        }))
        .sort((a, b) => new Date(a.date || 0) - new Date(b.date || 0));
      if (!upcoming.length) {
        showToast(player ? `No upcoming matches are scheduled for ${player.name}.` : 'Link your player profile to see your scheduled matches.', 'info');
        return;
      }
      setScheduledNotifications(upcoming);
      setShowScheduledNotifications(true);
    } catch (error) {
      console.error('Could not load scheduled match notifications:', error);
      showToast('Could not load scheduled matches. Please try again.', 'error');
    }
  };
  const [joinData, setJoinData] = useState(initialJoinData);
  const [currentScreen, setCurrentScreen] = useState(
    initialJoinData ? 'join-team' : initialAuctionLink ? 'auction' : 'welcome'
  );
  const [pendingSharedMatchId, setPendingSharedMatchId] = useState(sharedMatchIdFromUrl);
  const [activeMatch, setActiveMatch] = useState(null);
  const [viewedMatch, setViewedMatch] = useState(null);
  const [selectedTournament, setSelectedTournament] = useState(null);
  const [viewedPlayerId, setViewedPlayerId] = useState(null);
  const [playerProfileReturnScreen, setPlayerProfileReturnScreen] = useState('teams');
  const [editingTeam, setEditingTeam] = useState(null);
  const [selectedTeamId, setSelectedTeamId] = useState(null);
  const [tournamentMatchData, setTournamentMatchData] = useState(null);
  const GUEST_MODE_STORAGE_KEY = 'streetscorer_guest_mode';
  const [user, setUser] = useState(null);
  const [isGuestMode, setIsGuestMode] = useState(() => {
    try {
      return localStorage.getItem('streetscorer_guest_mode') === 'true';
    } catch {
      return false;
    }
  });
  const [authInitialized, setAuthInitialized] = useState(false);
  const [authPromptFeature, setAuthPromptFeature] = useState(null);
  const [pendingMigration, setPendingMigration] = useState(false);
  const [recentMatches, setRecentMatches] = useState([]);
  const [historyViewMode, setHistoryViewMode] = useState('area');
  const [historyTargetPlayerId, setHistoryTargetPlayerId] = useState(null);
  const [historyReturnScreen, setHistoryReturnScreen] = useState(null);
  const [matchesReturnScreen, setMatchesReturnScreen] = useState('history');
  const [profileReturnScreen, setProfileReturnScreen] = useState('welcome');
  const [teamsForCurrentPlayer, setTeamsForCurrentPlayer] = useState(false);
  const [shouldDownloadScorecard, setShouldDownloadScorecard] = useState(false);
  const [animationsEnabled, setAnimationsEnabled] = useState(() => {
    try {
      const saved = localStorage.getItem('animationsEnabled');
      return saved === null ? true : saved === 'true';
    } catch (error) {
      console.warn("localStorage not accessible:", error);
      return true;
    }
  });

  const [pendingCount, setPendingCount] = useState(0);

  const [profileStatus, setProfileStatus] = useState('checking'); // 'checking', 'incomplete', 'complete', 'skipped'
  const [hasPromptedProfile, setHasPromptedProfile] = useState(false);
  const [userProfile, setUserProfile] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [dbScopeKey, setDbScopeKey] = useState(0);
  const prevUidRef = useRef(undefined);
  const authSeqRef = useRef(0);
  const syncQueueStartedRef = useRef(false);

  const [isSideMenuOpen, setIsSideMenuOpen] = useState(false);
  const [backStackDepth, setBackStackDepth] = useState(0);
  const [popRevision, setPopRevision] = useState(0);
  const sentinelActiveRef = useRef(false);
  const sentinelUrlRef = useRef('');
  const ignoreNextPopRef = useRef(false);
  const screenBackRef = useRef(() => false);
  const [isPro, setIsPro] = useState(() => {
    try {
      return localStorage.getItem('streetscorer_pro_user') === 'true';
    } catch {
      return false;
    }
  });

  const handleTogglePro = (val) => {
    setIsPro(val);
    try {
      localStorage.setItem('streetscorer_pro_user', val ? 'true' : 'false');
    } catch (e) {
      console.warn("Could not save pro status:", e);
    }
  };

  useEffect(() => {
    if (!authReady) return undefined;
    let cancelled = false;

    const init = async () => {
      try {
        await initDB();

        const matches = await matchesDB.getAll();
        if (cancelled) return;
        const liveMatch = matches.find(m => m.status === 'LIVE');
        setActiveMatch(liveMatch || null);
      } catch (error) {
        console.error("Failed to initialize app storage:", error);
      }
    };
    init();

    if (!syncQueueStartedRef.current) {
      syncQueueStartedRef.current = true;
      initSyncQueue(); // Start background sync manager only after auth & DB scope are ready
    } else {
      processSyncQueue();
    }

    return () => {
      cancelled = true;
    };
  }, [authReady, dbScopeKey]);

  useEffect(() => {
    if (!authReady) return undefined;
    let mounted = true;
    const loadRecents = async () => {
      try {
        await initDB();
        const [localMatches, player] = await Promise.all([
          matchesDB.getAll(),
          user ? playersDB.resolveForUser(user, userProfile) : Promise.resolve(null)
        ]);
        if (!mounted) return;
        const playerId = player?.id || userProfile?.linkedPlayerId || null;
        const cloudMatches = (user && playerId)
          ? await fetchPublicMatchesByPlayerId(playerId).catch(() => null)
          : [];
        if (!mounted) return;

        const mergedMap = new Map();
        (Array.isArray(cloudMatches) ? cloudMatches : []).forEach(m => {
          if (m?.id) mergedMap.set(m.id, m);
        });
        (localMatches || []).forEach(m => {
          if (m?.id) mergedMap.set(m.id, m);
        });

        const completed = Array.from(mergedMap.values())
          .filter(match => {
            if (match.status !== 'COMPLETED') return false;
            if (!user) return !match.ownerUid;
            if (!playerId) return false;
            return extractMatchParticipantIds(match).includes(playerId) || playerParticipatedInMatch(match, playerId);
          })
          .sort((a, b) => new Date(b.date) - new Date(a.date))
          .slice(0, 3);
        setRecentMatches(completed);
      } catch (error) {
        console.warn("Failed to load recent matches:", error);
      }
    };
    loadRecents();
    return () => {
      mounted = false;
    };
  }, [authReady, dbScopeKey, user, userProfile, currentScreen]);

  useEffect(() => {
    if (!authReady || !pendingSharedMatchId) return;
    let cancelled = false;
    const loadSharedMatch = async () => {
      try {
        await initDB();
        let sharedMatch = await matchesDB.getById(pendingSharedMatchId);
        if (!sharedMatch) {
          sharedMatch = await fetchMatchById(pendingSharedMatchId);
        }
        if (!cancelled) {
          if (sharedMatch) {
            if (sharedMatch.status === 'LIVE') {
              setLiveViewerTarget({
                tournamentId: sharedMatch.tournamentId || null,
                matchId: sharedMatch.id,
                returnScreen: 'welcome'
              });
              setCurrentScreen('live-viewer');
            } else {
              setViewedMatch(sharedMatch);
              setSelectedTeamId(sharedMatch.teamA?.id || sharedMatch.teamB?.id || null);
              setCurrentScreen(['SCHEDULED', 'UPCOMING'].includes(sharedMatch.status) ? 'scorecard' : 'match-summary');
            }
          } else {
            showToast("Shared match could not be loaded.", 'error');
          }
        }
      } catch (error) {
        console.error("Shared match load failed:", error);
      } finally {
        if (!cancelled) {
          if (typeof window !== 'undefined') {
            try {
              const cleanedUrl = new URL(window.location.href);
              cleanedUrl.searchParams.delete('matchId');
              const relativeUrl = `${cleanedUrl.pathname}${cleanedUrl.search}${cleanedUrl.hash}`;
              window.history.replaceState(null, '', relativeUrl);
            } catch (err) {
              console.warn("Failed to clean shared match URL:", err);
            }
          }
          setPendingSharedMatchId(null);
        }
      }
    };
    loadSharedMatch();
    return () => {
      cancelled = true;
    };
  }, [authReady, pendingSharedMatchId]);

  useEffect(() => {
    return subscribeToPwaUpdate((available) => {
      if (available) setPwaUpdateAvailable(true);
    });
  }, []);

  // Lock body scroll when ONLY on ACTIVE scoring screen (Live)
  useEffect(() => {
    const isLiveScoring = currentScreen === 'scoring' && activeMatch?.status === 'LIVE';
    if (isLiveScoring) {
      document.body.style.overflow = 'hidden';
      document.body.style.height = '100dvh';
      document.body.style.position = 'fixed';
      document.body.style.width = '100%';
    } else {
      document.body.style.overflow = '';
      document.body.style.height = '';
      document.body.style.position = '';
      document.body.style.width = '';
    }
    return () => {
      document.body.style.overflow = '';
      document.body.style.height = '';
      document.body.style.position = '';
      document.body.style.width = '';
    };
  }, [currentScreen, activeMatch?.status]);

  const hasActiveLiveMatch = activeMatch?.status === 'LIVE';

  useEffect(() => {
    if (!hasActiveLiveMatch && pwaDismissedDuringScoring) {
      setPwaDismissedDuringScoring(false);
      setPwaUpdateDismissed(false);
    }
  }, [hasActiveLiveMatch, pwaDismissedDuringScoring]);

  const renderPwaUpdateBanner = () => {
    if (!pwaUpdateAvailable || pwaUpdateDismissed) return null;
    const isScoringScreen = currentScreen === 'scoring' && hasActiveLiveMatch;
    return (
      <div
        className={`pwa-update-banner ${isScoringScreen ? 'during-scoring' : ''}`}
        role="status"
        aria-live="polite"
      >
        <span className="pwa-update-text">
          {hasActiveLiveMatch
            ? 'Update ready — finish live match to refresh'
            : 'New version of StreetScorer is ready'}
        </span>
        <div className="pwa-update-actions">
          {!hasActiveLiveMatch && (
            <button
              type="button"
              className="pwa-update-refresh-btn"
              onClick={() => {
                if (!hasActiveLiveMatch) applyPwaUpdate();
              }}
            >
              Refresh
            </button>
          )}
          <button
            type="button"
            className="pwa-update-later-btn"
            onClick={() => {
              setPwaUpdateDismissed(true);
              if (hasActiveLiveMatch) {
                setPwaDismissedDuringScoring(true);
              }
            }}
          >
            Later
          </button>
        </div>
      </div>
    );
  };

  useEffect(() => {
    const unsubscribe = subscribeToAuthChanges(async (authUser) => {
      const seq = ++authSeqRef.current;
      const nextUid = authUser?.uid || null;
      const prevUid = prevUidRef.current;
      const isInitialAuth = prevUid === undefined;
      const isAccountChange = !isInitialAuth && prevUid !== nextUid;
      prevUidRef.current = nextUid;

      if (isAccountChange) {
        setActiveMatch(null);
        setViewedMatch(null);
        setSelectedTournament(null);
        setTournamentMatchData(null);
        setPendingMigration(false);
        setRecentMatches([]);
        setHistoryViewMode('area');
        setMatchesReturnScreen('history');
        setIsSearchOpen(false);
        setIsSideMenuOpen(false);
        setHasPromptedProfile(false);
        setUserProfile(null);
        setProfileStatus(authUser ? 'checking' : 'complete');
      }

      setUser(authUser);
      setAuthInitialized(true);

      try {
        await setDatabaseScope(nextUid);
      } catch (err) {
        console.error("[App] Failed to switch database scope:", err);
      }
      if (seq !== authSeqRef.current) return;

      if (authUser) {
        try {
          localStorage.removeItem(GUEST_MODE_STORAGE_KEY);
        } catch {
          // Ignore storage errors
        }
        setIsGuestMode(false);
        try {
          const userRef = doc(db, 'users', authUser.uid);
          const userSnap = await getDoc(userRef);
          if (seq !== authSeqRef.current) return;

          if (userSnap.exists()) {
            const data = userSnap.data();
            setUserProfile(data);
            setProfileStatus(
              data.profileCompleted
                ? 'complete'
                : data.profileSetupDismissed
                  ? 'skipped'
                  : 'incomplete'
            );
          } else {
            setUserProfile(null);
            setProfileStatus('incomplete');
          }
        } catch (err) {
          if (seq !== authSeqRef.current) return;
          console.error("[App] Profile Check Error:", err);
          // Non-blocking Flow: default to 'skipped' on error
          setProfileStatus('skipped');
        }

        // Trigger legacy recovery, initial cloud pull, and guest migration check on login
        if (isInitialAuth || isAccountChange) {
          try {
            await recoverLegacyAccountData(authUser.uid);
            if (seq !== authSeqRef.current) return;

            const cloudData = await pullUserData(authUser);
            if (seq !== authSeqRef.current) return;
            if (cloudData) {
              const merged = await mergeUserData(cloudData);
              if (!merged || seq !== authSeqRef.current) return;
            }

            const guestPromptKey = `guest_migration_prompt_${authUser.uid}`;
            let promptState = null;
            try {
              promptState = localStorage.getItem(guestPromptKey);
            } catch {
              promptState = null;
            }

            if (promptState !== 'done' && promptState !== 'dismissed') {
              const guestData = await getGuestUnlinkedData();
              if (seq !== authSeqRef.current) return;
              if (
                (guestData.players || []).length > 0 ||
                (guestData.teams || []).length > 0 ||
                (guestData.matches || []).length > 0 ||
                (guestData.tournaments || []).length > 0
              ) {
                setPendingMigration(true);
              }
            }
          } catch (err) {
            console.error("Migration/Sync Check Error:", err);
          }
        }
      } else {
        if (isAccountChange) {
          try {
            localStorage.removeItem(GUEST_MODE_STORAGE_KEY);
          } catch {
            // Ignore storage errors
          }
          setIsGuestMode(false);
        }
        setProfileStatus('complete'); // Reset for non-logged in users
        setUserProfile(null);
      }

      if (seq !== authSeqRef.current) return;
      setAuthReady(true);
      setDbScopeKey(k => k + 1);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('animationsEnabled', animationsEnabled);
    } catch (e) {
      console.warn("Could not save to localStorage:", e);
    }
  }, [animationsEnabled]);

  const handleStartMatch = (match) => {
    setActiveMatch(match);
    setViewedMatch(match);
    setCurrentScreen('scoring');
  };

  const handleNewMatchClick = () => {
    setActiveMatch(null);
    setViewedMatch(null);
    setCurrentScreen('match-setup');
  };

  const renderMatchesPage = (viewMode) => (
    <History
      user={user}
      userProfile={userProfile}
      viewMode={viewMode}
      targetPlayerId={historyTargetPlayerId}
      onBack={historyReturnScreen ? () => {
        const target = historyReturnScreen;
        setHistoryTargetPlayerId(null);
        setHistoryReturnScreen(null);
        setCurrentScreen(target);
      } : null}
      onSelectMatch={(match, teamId) => {
      setMatchesReturnScreen(currentScreen);
      setViewedMatch(match);
      setSelectedTeamId(teamId || null);
      if (currentScreen === 'my-matches') {
        setCurrentScreen('scorecard');
      } else if (match.status === 'LIVE') {
        setActiveMatch(match);
        setCurrentScreen('scoring');
      } else if (match.status === 'SCHEDULED' || match.status === 'UPCOMING') {
        setCurrentScreen('scorecard');
      } else {
        setCurrentScreen('match-summary');
      }
    }} />
  );

  const RESTRICTED_SCREEN_LABELS = {
    tournaments: 'Tournaments',
    'tournament-create': 'Tournaments',
    'tournament-detail': 'Tournaments',
    teams: 'Team Management',
    'team-form': 'Team Management',
    'my-profile': 'Player Profiles & Stats',
    'player-profile-setup': 'Player Profiles & Stats',
    'player-profile': 'Player Profiles & Stats',
    'my-matches': 'My Matches'
  };

  const effectiveScreen = (!user && RESTRICTED_SCREEN_LABELS[currentScreen]) ? 'welcome' : currentScreen;

  const handleScorecardBack = () => {
    setShouldDownloadScorecard(false);
    if (matchesReturnScreen === 'my-matches' || matchesReturnScreen === 'tournament-detail' || matchesReturnScreen === 'welcome') {
      setCurrentScreen(matchesReturnScreen);
    } else if (activeMatch && viewedMatch && activeMatch.id === viewedMatch.id && activeMatch.status === 'COMPLETED') {
      setCurrentScreen('scoring');
    } else if (viewedMatch && viewedMatch.status === 'COMPLETED') {
      setCurrentScreen('match-summary');
    } else if (viewedMatch && ['SCHEDULED', 'UPCOMING'].includes(viewedMatch.status)) {
      setCurrentScreen(matchesReturnScreen || 'welcome');
    } else {
      setCurrentScreen(activeMatch ? 'scoring' : (matchesReturnScreen || 'welcome'));
    }
  };

  const isRootBlockingGate = Boolean(
    viewerId
    || showSplashIntro
    || (initialAuctionLink?.role === 'viewer' && !user && !isGuestMode)
    || (authInitialized && !user && !isGuestMode)
    || (profileStatus === 'incomplete' && user && !hasPromptedProfile && currentScreen !== 'player-profile-setup')
  );

  const hasScreenBackTarget = !isRootBlockingGate && effectiveScreen !== 'welcome';
  const hasBackTarget = backStackDepth > 0 || hasScreenBackTarget;

  useBackHandler(isSearchOpen, () => {
    setIsSearchOpen(false);
    return true;
  });

  useBackHandler(showScheduledNotifications, () => {
    setShowScheduledNotifications(false);
    return true;
  });

  const handleScreenBack = () => {
    if (!hasScreenBackTarget) return false;

    switch (effectiveScreen) {
      case 'sign-in':
        setCurrentScreen('welcome');
        return true;
      case 'scorecard':
        handleScorecardBack();
        return true;
      case 'match-summary':
        setViewedMatch(null);
        setSelectedTeamId(null);
        setCurrentScreen(matchesReturnScreen || 'welcome');
        return true;
      case 'match-setup':
        if (tournamentMatchData?.tournamentId) {
          setTournamentMatchData(null);
          setCurrentScreen('tournament-detail');
        } else {
          setCurrentScreen('welcome');
        }
        return true;
      case 'scoring':
        if (activeMatch?.status === 'COMPLETED' && activeMatch?.tournamentId) {
          setActiveMatch(null);
          setViewedMatch(null);
          setSelectedTeamId(null);
          setCurrentScreen('tournament-detail');
        } else {
          setCurrentScreen('welcome');
        }
        return true;
      case 'history':
        if (historyReturnScreen) {
          const target = historyReturnScreen;
          setHistoryTargetPlayerId(null);
          setHistoryReturnScreen(null);
          setCurrentScreen(target);
        } else {
          setCurrentScreen('welcome');
        }
        return true;
      case 'my-matches':
      case 'auction':
      case 'tournaments':
      case 'tournament-create':
      case 'teams':
      case 'more':
      case 'join-team':
        if (effectiveScreen === 'join-team' && typeof window !== 'undefined') {
          window.history.replaceState({}, document.title, window.location.pathname);
        }
        setCurrentScreen('welcome');
        return true;
      case 'tournament-detail':
        setCurrentScreen(tournamentReturnScreen || 'tournaments');
        return true;
      case 'live-viewer': {
        const dest = liveViewerTarget?.returnScreen || 'tournament-detail';
        setLiveViewerTarget(null);
        setCurrentScreen(dest);
        return true;
      }
      case 'team-form':
        setEditingTeam(null);
        setCurrentScreen('teams');
        return true;
      case 'my-profile':
        setCurrentScreen(profileReturnScreen || 'welcome');
        return true;
      case 'player-profile-setup':
        setCurrentScreen('my-profile');
        return true;
      case 'player-profile':
        setCurrentScreen(playerProfileReturnScreen || 'teams');
        return true;
      default:
        setCurrentScreen('welcome');
        return true;
    }
  };

  useEffect(() => {
    screenBackRef.current = handleScreenBack;
  });

  useEffect(() => {
    window.__streetScorerHandleBack = executeAppBack;
    const unsubDepth = subscribeBackStackDepth(setBackStackDepth);
    const unsubFallback = setRootBackFallback(() => screenBackRef.current?.() ?? false);
    return () => {
      unsubDepth();
      unsubFallback();
      if (window.__streetScorerHandleBack === executeAppBack) {
        delete window.__streetScorerHandleBack;
      }
    };
  }, []);

  const isNativePlatform = Capacitor.isNativePlatform();

  useEffect(() => {
    if (!isNativePlatform) return;
    try {
      window.StreetScorerNativeBack?.setCanGoBack?.(hasBackTarget);
    } catch {
      // Ignore when running outside Android WebView
    }
  }, [isNativePlatform, hasBackTarget]);

  useEffect(() => {
    if (isNativePlatform || typeof window === 'undefined') return undefined;
    const onPopState = () => {
      if (ignoreNextPopRef.current) {
        ignoreNextPopRef.current = false;
        sentinelActiveRef.current = Boolean(window.history.state?.ssNav);
        return;
      }
      sentinelActiveRef.current = Boolean(window.history.state?.ssNav);
      const handled = executeAppBack();
      if (handled) {
        setPopRevision((rev) => rev + 1);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [isNativePlatform]);

  useEffect(() => {
    if (isNativePlatform || typeof window === 'undefined') return;
    if (hasBackTarget && !sentinelActiveRef.current) {
      try {
        window.history.pushState({ ssNav: true }, '', window.location.href);
        sentinelActiveRef.current = true;
        sentinelUrlRef.current = window.location.href;
      } catch {
        // Ignore restricted history state errors
      }
    } else if (!hasBackTarget && sentinelActiveRef.current) {
      sentinelActiveRef.current = false;
      if (window.history.state?.ssNav) {
        if (sentinelUrlRef.current === window.location.href) {
          ignoreNextPopRef.current = true;
          window.history.back();
        } else {
          window.history.replaceState(null, '', window.location.href);
        }
      }
    }
  }, [isNativePlatform, hasBackTarget, popRevision]);

  const requireAuth = (featureName, action) => {
    if (user) {
      action?.();
      return true;
    }
    setAuthPromptFeature(featureName);
    return false;
  };

  const navigateScreen = (screen) => {
    if (!user && RESTRICTED_SCREEN_LABELS[screen]) {
      setAuthPromptFeature(RESTRICTED_SCREEN_LABELS[screen]);
      return;
    }
    setCurrentScreen(screen);
  };

  const enterGuestMode = () => {
    try {
      localStorage.setItem(GUEST_MODE_STORAGE_KEY, 'true');
    } catch (error) {
      console.warn('Could not persist guest mode:', error);
    }
    setIsGuestMode(true);
    setCurrentScreen(joinData ? 'join-team' : 'welcome');
  };

  const handleUndoFinalBall = async (completedMatch) => {
    if (!completedMatch?.id) return;
    if (completedMatch.tournamentId && completedMatch.fixtureId && completedMatch.cloudSynced !== false) {
      showToast('Completed tournament fixture matches cannot be reverted once synced to cloud.', 'warning');
      return;
    }
    const snapshots = await matchHistoryDB.get(completedMatch.id);
    if (!Array.isArray(snapshots) || snapshots.length === 0) {
      showToast('No undo history is available for this match.', 'info');
      return;
    }

    const previousMatch = snapshots[snapshots.length - 1];
    if (!previousMatch || previousMatch.id !== completedMatch.id) {
      showToast('Could not restore the previous match state safely.', 'error');
      return;
    }

    const nextSnapshots = snapshots.slice(0, -1);
    await matchHistoryDB.save(completedMatch.id, nextSnapshots);
    await matchesDB.save(previousMatch);
    setActiveMatch(previousMatch);
    setViewedMatch(previousMatch);
    setCurrentScreen('scoring');
  };

  const renderScreen = () => {
    switch (effectiveScreen) {
    case 'sign-in':
      return <SignIn onComplete={() => {
        setCurrentScreen(joinData ? 'join-team' : 'welcome');
      }} onJoinWithCode={invite => {
        setJoinData(invite);
        setCurrentScreen('join-team');
      }} onContinueAsGuest={enterGuestMode} />;
    case 'welcome': {
        const isEntryMode = !activeMatch || activeMatch.status !== 'LIVE';
        const actionItems = [
          { title: 'Tournaments', subtitle: 'Local Leagues', icon: '🏆', color: '#00C853', onClick: () => navigateScreen('tournaments') },
          { title: 'My Matches', subtitle: 'History & Logs', icon: '📅', color: '#FF7043', onClick: () => navigateScreen('my-matches') },
          { title: 'My Teams', subtitle: 'Roster & Stats', icon: '👥', color: '#8B5CF6', onClick: () => requireAuth('Team Management', () => { setTeamsForCurrentPlayer(true); setCurrentScreen('teams'); }) },
          { title: 'Stats & Performance', subtitle: 'Player Analytics', icon: '📊', color: '#3B82F6', onClick: () => { setProfileReturnScreen('welcome'); navigateScreen('my-profile'); } },
          { title: 'Grounds', subtitle: 'Venues & Turfs', icon: '📍', color: '#0E7A3D', onClick: () => requireAuth('Grounds Management', () => setSideMenuSearchAction('grounds')) },
          { title: 'Auction', subtitle: 'Player Bidding', icon: '🔨', color: '#F59E0B', onClick: () => navigateScreen('auction') }
        ];

        return (
            <div className={`home-screen ${isEntryMode ? 'entry-animation' : ''}`} style={{ position: 'relative', zIndex: 1 }}>

            <section className="home-start-card">
              <div>
                <div className="home-start-title">Start a Match</div>
                <div className="home-start-subtitle">Score live and share with everyone</div>
              </div>
              <button className="home-start-icon" onClick={handleNewMatchClick} aria-label="Start match">
                Start Match
              </button>
            </section>

            <section className="home-action-grid">
              {actionItems.map(action => (
                <button
                  key={action.title}
                  className="home-action-card"
                  onClick={() => {
                    if (action.title === 'My Teams') setTeamsForCurrentPlayer(true);
                    action.onClick();
                  }}
                  type="button"
                >
                  <div className="home-action-icon">{action.icon}</div>
                  <div>
                    <div className="home-action-title">{action.title}</div>
                    <div className="home-action-subtitle">{action.subtitle}</div>
                  </div>
                </button>
              ))}
            </section>

            <section className="home-recent-section">
              <div className="home-section-heading">
                <h3>Recent Matches</h3>
                <button type="button" className="text-link" onClick={() => { setHistoryTargetPlayerId(null); setHistoryReturnScreen(null); setHistoryViewMode('played'); setCurrentScreen('history'); }}>View All</button>
              </div>
              <div className="home-recent-list">
                {recentMatches.length === 0 ? (
                  <div className="home-recent-empty">Completed matches will appear here.</div>
                ) : recentMatches.map(match => (
                  <div
                    key={match.id}
                    className="home-recent-card"
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      setMatchesReturnScreen('welcome');
                      setViewedMatch(match);
                      setSelectedTeamId(null);
                      setCurrentScreen('scorecard');
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        setMatchesReturnScreen('welcome');
                        setViewedMatch(match);
                        setSelectedTeamId(null);
                        setCurrentScreen('scorecard');
                      }
                    }}
                  >
                    <div className="home-recent-teams">
                      <span className="home-recent-chip">{match.teamA?.name || 'Team A'}</span>
                      <span className="home-recent-vs">vs</span>
                      <span className="home-recent-chip">{match.teamB?.name || 'Team B'}</span>
                    </div>
                    <div className="home-recent-score">{formatMatchScore(match)}</div>
                    <div className="home-recent-meta">
                      <span>
                        {(match.date && !Number.isNaN(new Date(match.date).getTime()))
                          ? new Date(match.date).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
                          : 'Unknown'}
                      </span>
                      <span className="home-recent-status">{match.status}</span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>
        );
      }
      case 'player-profile':
        return <PlayerProfile
          playerId={viewedPlayerId}
          onBack={() => {
            setCurrentScreen(playerProfileReturnScreen);
          }}
          onViewAllMatches={(targetId) => {
            setHistoryTargetPlayerId(targetId || viewedPlayerId);
            setHistoryReturnScreen('player-profile');
            setHistoryViewMode('played');
            setCurrentScreen('history');
          }}
        />;
      case 'teams':
        return <TeamList
          playerOnly={teamsForCurrentPlayer}
          userProfile={userProfile}
          selectedTeamId={searchTeamId}
          onSelectTeam={() => { /* setViewedTeam(team); */ setCurrentScreen('team-detail'); }}
          onAddTeam={() => { setEditingTeam(null); /* setIsTeamLocked(false); */ setCurrentScreen('team-form'); }}
          onEditTeam={async (team) => {
            setEditingTeam(team);
            setCurrentScreen('team-form');
          }}
          onSelectPlayer={(id) => requireAuth('Player Profiles & Stats', () => {
            setPlayerProfileReturnScreen('teams');
            setViewedPlayerId(id);
            setCurrentScreen('player-profile');
          })}
        />;
      case 'team-form':
        return <TeamForm
          onSave={() => { setEditingTeam(null); setCurrentScreen('teams'); }}
          onCancel={() => { setEditingTeam(null); setCurrentScreen('teams'); }}
          teamToEdit={editingTeam}
        />;
      case 'match-setup':
        return <MatchSetup
          key={tournamentMatchData ? `tour-${tournamentMatchData.tournamentId}-${tournamentMatchData.fixtureId}` : 'manual'}
          onStartMatch={handleStartMatch}
          onNavigate={setCurrentScreen}
          initialData={tournamentMatchData}
          user={user}
          userProfile={userProfile}
        />;
      case 'scoring':
        if (activeMatch && activeMatch.status === 'COMPLETED') {
          if (!viewedMatch || viewedMatch.id !== activeMatch.id) {
            setViewedMatch(activeMatch);
          }
          return (
            <MatchSummary
              match={activeMatch}
              onHome={() => { setActiveMatch(null); setViewedMatch(null); setCurrentScreen('welcome'); }}
              onNewMatch={() => { setActiveMatch(null); setViewedMatch(null); setCurrentScreen('match-setup'); }}
              onViewScorecard={(teamId) => {
                setSelectedTeamId(teamId || selectedTeamId);
                setCurrentScreen('scorecard');
              }}
              onDownloadScorecard={() => { setShouldDownloadScorecard(true); setCurrentScreen('scorecard'); }}
              onUndoFinalBall={handleUndoFinalBall}
              onBackToTournament={activeMatch.tournamentId ? () => {
                setActiveMatch(null);
                setViewedMatch(null);
                setSelectedTeamId(null);
                setCurrentScreen('tournament-detail');
              } : null}
            />
          );
        }
        return <ScoringDashboard initialMatch={activeMatch} onUpdateMatch={(match) => { setActiveMatch(match); setViewedMatch(match); }} />;
      case 'match-summary':
        return (
          <MatchSummary
            match={viewedMatch}
            onHome={() => { setActiveMatch(null); setViewedMatch(null); setSelectedTeamId(null); setCurrentScreen('welcome'); }}
            onNewMatch={() => { setActiveMatch(null); setViewedMatch(null); setSelectedTeamId(null); setCurrentScreen('match-setup'); }}
            onViewScorecard={(teamId) => {
              setSelectedTeamId(teamId || selectedTeamId);
              setCurrentScreen('scorecard');
            }}
            onDownloadScorecard={() => { setShouldDownloadScorecard(true); setCurrentScreen('scorecard'); }}
            onUndoFinalBall={viewedMatch?.status === 'COMPLETED' ? handleUndoFinalBall : null}
            onBack={() => { setViewedMatch(null); setSelectedTeamId(null); setCurrentScreen(matchesReturnScreen); }}
            onBackToTournament={viewedMatch.tournamentId ? () => {
              setCurrentScreen('tournament-detail');
              setViewedMatch(null);
              setSelectedTeamId(null);
            } : null}
          />
        );
      case 'scorecard':
        return <Scorecard
          match={viewedMatch}
          selectedTeamId={selectedTeamId}
          downloadOnMount={shouldDownloadScorecard}
          onDownloadComplete={() => setShouldDownloadScorecard(false)}
          onSelectPlayer={(id) => requireAuth('Player Profiles & Stats', () => {
            setPlayerProfileReturnScreen('scorecard');
            setViewedPlayerId(id);
            setCurrentScreen('player-profile');
          })}
          onBack={handleScorecardBack} />;
      case 'history':
        return renderMatchesPage(historyViewMode);
      case 'my-matches':
        return renderMatchesPage('player');
      case 'auction':
        return <Auction
          initialAuctionId={initialAuctionLink?.auctionId || null}
          initialRole={initialAuctionLink?.role || null}
          onRequireSignIn={() => setAuthPromptFeature('Auction')}
          onHome={() => setCurrentScreen('welcome')}
          onOpenTournament={(tour) => {
            setTournamentReturnScreen('tournaments');
            setSelectedTournament(tour);
            setCurrentScreen('tournament-detail');
          }}
        />;
      case 'tournaments':
        return <Tournaments
          user={user}
          userProfile={userProfile}
          onSelectTournament={(tour) => {
            setTournamentReturnScreen('tournaments');
            setSelectedTournament(tour);
            setCurrentScreen('tournament-detail');
          }}
        />;
      case 'tournament-create':
        return <Tournaments
          user={user}
          userProfile={userProfile}
          initialCreate
          onBack={() => setCurrentScreen('welcome')}
          onSelectTournament={(tour) => {
            setTournamentReturnScreen('tournaments');
            setSelectedTournament(tour);
            setCurrentScreen('tournament-detail');
          }}
        />;
      case 'tournament-detail':
        return <TournamentDetail
          tournamentId={selectedTournament?.id}
          user={user}
          userProfile={userProfile}
          onBack={() => setCurrentScreen(tournamentReturnScreen)}
          onStartMatch={(matchData) => {
            setTournamentMatchData(matchData);
            setCurrentScreen('match-setup');
          }}
          onViewScorecard={(match) => {
            setMatchesReturnScreen('tournament-detail');
            setViewedMatch(match);
            setSelectedTeamId(null);
            setShouldDownloadScorecard(false);
            setCurrentScreen('scorecard');
          }}
          onViewLiveMatch={(match) => {
            setLiveViewerTarget({
              tournamentId: match?.tournamentId || selectedTournament?.id,
              matchId: match?.id || null,
              returnScreen: 'tournament-detail'
            });
            setCurrentScreen('live-viewer');
          }}
          onViewPlayer={(playerId) => {
            setViewedPlayerId(playerId);
            setPlayerProfileReturnScreen('tournament-detail');
            setCurrentScreen('player-profile');
          }}
        />;
      case 'live-viewer':
        return (
          <LiveViewer
            embedded
            tournamentId={liveViewerTarget?.tournamentId}
            matchId={liveViewerTarget?.tournamentId ? null : liveViewerTarget?.matchId}
            initialMatchId={liveViewerTarget?.tournamentId ? liveViewerTarget?.matchId : null}
            backLabel={liveViewerTarget?.returnScreen === 'welcome' ? 'Home' : 'Tournament'}
            onHome={() => {
              const dest = liveViewerTarget?.returnScreen || 'tournament-detail';
              setLiveViewerTarget(null);
              setCurrentScreen(dest);
            }}
          />
        );
      case 'more':
        return (
          <Settings
            user={user}
            userProfile={userProfile}
            onEditProfile={() => {
              setProfileReturnScreen('more');
              navigateScreen('my-profile');
            }}
            animationsEnabled={animationsEnabled}
            onToggleAnimations={setAnimationsEnabled}
            onSignedOut={() => {
              setActiveMatch(null);
              setViewedMatch(null);
              setCurrentScreen('sign-in');
            }}
            onResetComplete={() => {
              setActiveMatch(null);
              setViewedMatch(null);
              setCurrentScreen('welcome');
            }}
          />
        );
      case 'my-profile':
        return <MyProfile
          user={user}
          userProfile={userProfile}
          onBack={() => setCurrentScreen(profileReturnScreen || 'welcome')}
          onEdit={() => setCurrentScreen('player-profile-setup')}
        />;
      case 'player-profile-setup':
        return <PlayerProfileSetup
          user={user}
          initialData={userProfile}
          onComplete={(profile) => {
            setUserProfile(profile);
            setProfileStatus('complete');
            setHasPromptedProfile(true);
            setCurrentScreen('my-profile');
          }}
          onSkip={() => {
            setProfileStatus('skipped');
            setHasPromptedProfile(true);
            setCurrentScreen('my-profile');
          }}
        />;
      case 'join-team':
        return (
          <JoinTeam
            teamId={joinData?.teamId}
            token={joinData?.token}
            user={user}
            userProfile={userProfile}
            onProfileUpdated={(updatedProfile) => {
              if (updatedProfile) setUserProfile(updatedProfile);
            }}
            onFinish={() => {
              // Clear URL params
              window.history.replaceState({}, document.title, window.location.pathname);
              setCurrentScreen('welcome');
            }}
          />
        );
      default:
        return <div>Coming Soon...</div>;
    }
  };

  // Sync status listener
  useEffect(() => {
    if (!authReady) return undefined;
    const checkSyncStatus = async () => {
      try {
        const db = await initDB();
        let totalDirty = 0;
        for (const storeName of ['players', 'teams', 'matches', 'tournaments']) {
          const all = await db.getAll(storeName);
          const count = all.filter(item => item && (item.isDirty === 1 || item.isDirty === true)).length;
          totalDirty += count;
        }
        setPendingCount(totalDirty);
      } catch (e) {
        console.error("Sync check failed:", e);
      }
    };

    const interval = setInterval(checkSyncStatus, 10000); // Check every 10s
    checkSyncStatus();
    return () => clearInterval(interval);
  }, [authReady, dbScopeKey]);

  if (viewerId) {
    return (
      <div className="app-container">
        <div style={{ background: 'var(--accent)', color: 'black', textAlign: 'center', fontSize: '0.6rem', fontWeight: 'bold' }}>VERSION 1.3.0 - VIEWER MODE</div>
        <LiveViewer
          tournamentId={viewerId}
          onHome={() => {
            window.location.href = window.location.origin;
          }}
        />
        {renderPwaUpdateBanner()}
      </div>
    );
  }

  if (initialAuctionLink?.role === 'viewer' && !user && !isGuestMode) {
    return (
      <div className="app-container">
        <main className="main-content">
          <Auction
            initialAuctionId={initialAuctionLink.auctionId}
            initialRole="viewer"
            onHome={() => {
              window.location.href = window.location.origin;
            }}
          />
        </main>
        {renderPwaUpdateBanner()}
      </div>
    );
  }

  return (
    <div className={`app-container ${!animationsEnabled ? 'animations-disabled' : ''} ${(currentScreen === 'scoring' && activeMatch?.status === 'LIVE') ? 'scoring-active' : ''}`}>
      {showSplashIntro && (
        <SplashIntro src="/splash-intro.mp4" onComplete={handleSplashComplete} />
      )}
      {authInitialized && !user && !isGuestMode && (
        <SignIn fullScreen onComplete={() => {
          setCurrentScreen(joinData ? 'join-team' : 'welcome');
        }} onJoinWithCode={invite => {
          setJoinData(invite);
          setCurrentScreen('join-team');
        }} onContinueAsGuest={enterGuestMode} />
      )}

      {!showSplashIntro && user && !localStorage.getItem('appTourCompleted') && currentScreen === 'welcome' && (
        <AppTour 
          currentScreen={currentScreen}
          onNavigate={setCurrentScreen}
          onComplete={() => {
            // Force re-render of App.jsx by setting any state
            setCurrentScreen(prev => {
              const next = prev === 'welcome' ? 'welcome' : prev;
              // We trigger a storage event so other tabs know, but locally we just need the render
              setTimeout(() => window.dispatchEvent(new Event('storage')), 0);
              return next;
            });
            // We also force a hard state change just in case
            setAnimationsEnabled(prev => !prev);
            setTimeout(() => setAnimationsEnabled(prev => !prev), 0);
          }} 
        />
      )}

      <SideMenu
        isOpen={isSideMenuOpen}
        onClose={() => setIsSideMenuOpen(false)}
        user={user}
        userProfile={userProfile}
        onStartMatch={handleStartMatch}
        onRequireAuth={requireAuth}
        onNavigate={(screen) => {
          if (screen === 'history') {
            setHistoryTargetPlayerId(null);
            setHistoryReturnScreen(null);
            setHistoryViewMode('player');
            navigateScreen('my-matches');
            return;
          }
          if (screen === 'teams') setTeamsForCurrentPlayer(false);
          navigateScreen(screen);
        }}
        activeMatch={activeMatch}
        isPro={isPro}
        onTogglePro={handleTogglePro}
        searchAction={sideMenuSearchAction}
        onSearchActionHandled={() => setSideMenuSearchAction(null)}
      />

      {!(currentScreen === 'scoring' && activeMatch?.status === 'LIVE') && (
        <>
          <header className="main-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <button
            type="button"
            className="header-menu-btn"
            onClick={() => setIsSideMenuOpen(true)}
            aria-label="Open side menu"
            id="side-menu-trigger"
          >
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <line x1="3" y1="6" x2="21" y2="6"></line>
              <line x1="3" y1="12" x2="21" y2="12"></line>
              <line x1="3" y1="18" x2="21" y2="18"></line>
            </svg>
          </button>
          <h1 className="logo" onClick={() => setCurrentScreen('welcome')} style={{ cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <StreetScorerLogoMark size={24} />
            <div>Street<span>Scorer</span></div>
          </h1>
        </div>

        <div className="header-actions" style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
          {!user && currentScreen !== 'scoring' && (
            <button type="button" className="header-signin-btn" onClick={() => setCurrentScreen('sign-in')}>
              Sign in
            </button>
          )}
          <button
            type="button"
            className="home-hero-icon"
            aria-label={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            aria-pressed={isDark}
            title={isDark ? 'Dark Mode active — Switch to Light Mode' : 'Light Mode active — Switch to Dark Mode'}
            onClick={toggleTheme}
          >
            {isDark ? (
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="4"></circle>
                <path d="M12 2v2"></path>
                <path d="M12 20v2"></path>
                <path d="m4.93 4.93 1.41 1.41"></path>
                <path d="m17.66 17.66 1.41 1.41"></path>
                <path d="M2 12h2"></path>
                <path d="M20 12h2"></path>
                <path d="m6.34 17.66-1.41 1.41"></path>
                <path d="m19.07 4.93-1.41 1.41"></path>
              </svg>
            ) : (
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"></path>
              </svg>
            )}
          </button>
          <button type="button" className="home-hero-icon" aria-label="Search in header" onClick={handleSearchClick}>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="11" cy="11" r="8"></circle>
              <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
            </svg>
          </button>
          <button type="button" className="home-hero-icon" aria-label="Notifications in header" onClick={handleNotificationClick}>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path>
              <path d="M13.73 21a2 2 0 0 1-3.46 0"></path>
            </svg>
          </button>

          {user && pendingCount > 0 && (
            <div className="sync-indicator" title={`${pendingCount} items pending sync`} onClick={processSyncQueue}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="spinning"><path d="M21 12a9 9 0 1 1-6.21-8.58"></path><path d="M22 2v6h-6"></path></svg>
              <span style={{ fontSize: '0.65rem', fontWeight: 'bold' }}>{pendingCount}</span>
            </div>
          )}
        </div>
      </header>
        </>
      )}

      {showScheduledNotifications && (
        <div
          role="presentation"
          onMouseDown={event => { if (event.target === event.currentTarget) setShowScheduledNotifications(false); }}
          className="scheduled-notifications-overlay"
        >
          <section role="dialog" aria-modal="true" aria-labelledby="scheduled-notifications-title" className="scheduled-notifications-dialog">
            <div className="scheduled-notifications-header">
              <h2 id="scheduled-notifications-title">Your Upcoming Matches</h2>
              <button type="button" onClick={() => setShowScheduledNotifications(false)} aria-label="Close scheduled matches" className="scheduled-notifications-close">Close</button>
            </div>
            <div className="scheduled-notifications-list">
              {scheduledNotifications.map((match, index) => (
                <button
                  type="button"
                  key={`${match.id || match.fixtureId || 'scheduled'}-${index}`}
                  className="scheduled-notification-match"
                  onClick={() => {
                    setMatchesReturnScreen(currentScreen || 'welcome');
                    setViewedMatch(match);
                    setSelectedTeamId(match.teamA?.id || match.teamB?.id || null);
                    setCurrentScreen(match.status === 'COMPLETED' ? 'match-summary' : 'scorecard');
                    setShowScheduledNotifications(false);
                  }}
                >
                  <strong className="scheduled-notification-title">{match.teamA?.name || 'Team A'} <span>vs</span> {match.teamB?.name || 'Team B'}</strong>
                  <span className="scheduled-notification-meta">
                    {[match.date && new Date(match.date).toLocaleDateString(), match.time, match.venue, match.tournamentName].filter(Boolean).join(' · ') || 'Match details'}
                  </span>
                </button>
              ))}
            </div>
          </section>
        </div>
      )}

      {isSearchOpen && (
        <div className="app-search-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setIsSearchOpen(false); }}>
          <section className="app-search-dialog" role="dialog" aria-modal="true" aria-labelledby="app-search-title">
            <div className="app-search-heading">
              <h2 id="app-search-title">Search StreetScorer</h2>
              <button type="button" className="app-search-close" onClick={() => setIsSearchOpen(false)} aria-label="Close search">×</button>
            </div>
            <input
              autoFocus
              type="search"
              className="app-search-input"
              placeholder="Search players, matches, venues, tournaments, app sections…"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              onKeyDown={(event) => { if (event.key === 'Escape') setIsSearchOpen(false); }}
            />
            <div className="app-search-results" role="listbox" aria-label="Search results">
              {searchLoading ? <p className="app-search-empty">Loading your app data…</p> : (() => {
                const query = searchQuery.trim().toLocaleLowerCase();
                const results = query ? searchItems.filter(entry => {
                  const searchable = `${entry.title} ${entry.detail} ${entry.type} ${entry.searchText || ''}`;
                  if (entry.type === 'Tournament') {
                    return matchesCompleteWords(searchable, query);
                  }
                  return searchable.toLocaleLowerCase().includes(query);
                }).slice(0, 50) : [];
                if (!query) return <p className="app-search-empty">Search saved data and open any section from the app menu.</p>;
                if (!results.length) return <p className="app-search-empty">No results found for “{searchQuery}”.</p>;
                return results.map((result, index) => (
                  <button type="button" className="app-search-result" role="option" aria-selected="false" key={`${result.type}-${result.item?.id || result.action || index}`} onClick={() => openSearchResult(result)}>
                    <span className="app-search-result-type">{result.type}</span>
                    <span className="app-search-result-copy"><strong>{result.title}</strong><small>{result.detail}</small></span>
                    {result.status && (
                      <span className={`app-search-result-status status-${result.status.toLowerCase()}`}>{result.status}</span>
                    )}
                    <span aria-hidden="true" className="app-search-arrow">›</span>
                  </button>
                ));
              })()}
            </div>
          </section>
        </div>
      )}

      <main className={`content ${(currentScreen === 'scoring' && activeMatch?.status === 'LIVE') ? 'scoring-layout-active' : ''}`}>
        <div className={`container ${(currentScreen === 'scoring' && activeMatch?.status === 'LIVE') ? 'scoring-container-active' : ''}`}>
          {/* Profile Setup Onboarding Logic */}
          {profileStatus === 'checking' && user && (
            <div style={{ position: 'fixed', top: '10px', right: '10px', zIndex: 3000, background: 'rgba(0,0,0,0.5)', padding: '4px 8px', borderRadius: '12px', fontSize: '0.6rem', color: 'var(--stadium-highlight)', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <div className="spinning" style={{ width: '10px', height: '10px', border: '2px solid var(--stadium-highlight)', borderTopColor: 'transparent', borderRadius: '50%' }} />
              Syncing Profile...
            </div>
          )}

          {profileStatus === 'incomplete' && user && !hasPromptedProfile && currentScreen !== 'player-profile-setup' ? (
            <PlayerProfileSetup
              user={user}
              initialData={userProfile}
              onComplete={(profile) => {
                setUserProfile(profile);
                setProfileStatus('complete');
                setHasPromptedProfile(true);
              }}
              onSkip={() => {
                setProfileStatus('skipped');
                setHasPromptedProfile(true);
              }}
            />
          ) : (
            <React.Fragment key={dbScopeKey}>
              {renderScreen()}
            </React.Fragment>
          )}
        </div>
      </main>

      {pendingMigration && user && (
        <MigrationPrompt
          user={user}
          userProfile={userProfile}
          onComplete={(linkedPlayerId, action) => {
            if (action === 'migrated' || action === 'dismissed') {
              try {
                localStorage.setItem(`guest_migration_prompt_${user.uid}`, action === 'migrated' ? 'done' : 'dismissed');
              } catch (e) {
                console.warn("Could not save guest migration state:", e);
              }
            }
            if (linkedPlayerId) {
              setUserProfile(prev => ({ ...(prev || { uid: user.uid }), linkedPlayerId }));
            }
            setPendingMigration(false);
            if (action === 'migrated') {
              setDbScopeKey(k => k + 1);
            }
          }}
        />
      )}

      {renderPwaUpdateBanner()}

      {currentScreen !== 'viewer' && currentScreen !== 'scoring' && (
        <nav className="bottom-nav">
          <button className={`nav-item ${currentScreen === 'welcome' ? 'active' : ''}`} onClick={() => { setTournamentMatchData(null); setCurrentScreen('welcome'); }}>
            <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 11.5 12 4l9 7.5"></path>
              <path d="M5 11.5v9h14v-9"></path>
            </svg>
            <span>Home</span>
          </button>
          <button className={`nav-item ${currentScreen === 'history' ? 'active' : ''}`} onClick={() => { setTournamentMatchData(null); setHistoryTargetPlayerId(null); setHistoryReturnScreen(null); setHistoryViewMode('area'); setCurrentScreen('history'); }}>
            <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
            <span>Matches</span>
          </button>
          <button className={`nav-item ${currentScreen === 'tournaments' || currentScreen === 'tournament-detail' ? 'active' : ''}`} onClick={() => requireAuth('Tournaments', () => { setTournamentMatchData(null); setCurrentScreen('tournaments'); })}>
            <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M8 21h8"></path><path d="M12 17v4"></path><path d="M7 4h10v5a5 5 0 0 1-10 0V4Z"></path><path d="M7 6H4v2a4 4 0 0 0 4 4"></path><path d="M17 6h3v2a4 4 0 0 1-4 4"></path></svg>
            <span>Tournaments</span>
          </button>
          <button className={`nav-item ${currentScreen === 'my-profile' ? 'active' : ''}`} onClick={() => requireAuth('Player Profiles & Stats', () => { setTournamentMatchData(null); setProfileReturnScreen('welcome'); setCurrentScreen('my-profile'); })}>
            <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
            <span>Profile</span>
          </button>
          <button className={`nav-item ${currentScreen === 'more' ? 'active' : ''}`} onClick={() => { setTournamentMatchData(null); setCurrentScreen('more'); }}>
            <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="3"></circle>
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
            </svg>
            <span>Settings</span>
          </button>
        </nav>
      )}
      <ConfirmDialog
        isOpen={Boolean(authPromptFeature)}
        title="Sign In Required"
        message={authPromptFeature ? `${authPromptFeature} requires a StreetScorer account. Sign in to continue, or cancel to stay in Guest Mode.` : ''}
        confirmLabel="Sign In"
        cancelLabel="Cancel"
        onCancel={() => setAuthPromptFeature(null)}
        onConfirm={() => {
          setAuthPromptFeature(null);
          setCurrentScreen('sign-in');
        }}
      />
    </div>
  );
}

const Button = ({ children, onClick, variant = 'primary', className = '', style }) => (
  <button
    className={`${variant === 'primary' ? 'btn-primary' : 'btn-secondary'} ${className}`}
    onClick={onClick}
    style={style}
  >
    {children}
  </button>
);

export default App;
