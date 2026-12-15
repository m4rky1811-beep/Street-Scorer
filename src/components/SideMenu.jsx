import React, { useState, useEffect, Suspense } from 'react';
import './SideMenu.css';
import { groundsDB, matchesDB, playersDB, teamsDB, tournamentsDB, getScopeEpoch } from '../utils/db';
import { fetchPublicGrounds, fetchPublicMatches, fetchPublicPlayersByIds } from '../utils/syncService';
import { calculateMVPScore } from '../utils/mvpCalculator';
import { calculatePlayerAchievements } from '../utils/achievementUtils';
import { generateId, formatStageLabel } from '../utils/utils';
import { ConfirmDialog, StreetScorerLogoMark } from './Common';
import { AchievementCategoryIcon, AchievementBadgeIcon, AchievementTrailingIcon } from './AchievementIcons';
import { useToast } from './Feedback';
import { LEGAL_EMAIL } from '../utils/legalConstants';
import { useBackHandler } from '../utils/backNavigation';

const APP_VERSION = import.meta.env.VITE_APP_VERSION || '1.0.3';

const AboutModal = React.lazy(() =>
  import('./AboutModal').then((module) => ({ default: module.AboutModal }))
);
const CricketRulesModal = React.lazy(() =>
  import('./CricketRulesModal').then((module) => ({ default: module.CricketRulesModal }))
);
const PrivacyPolicyModal = React.lazy(() =>
  import('./PrivacyPolicyModal').then((module) => ({ default: module.PrivacyPolicyModal }))
);
const TermsOfServiceModal = React.lazy(() =>
  import('./TermsOfServiceModal').then((module) => ({ default: module.TermsOfServiceModal }))
);

class ModalErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="side-modal-overlay" onClick={this.props.onClose}>
          <div className="side-modal-card" onClick={(e) => e.stopPropagation()} role="alertdialog" aria-modal="true">
            <div className="side-modal-header">
              <h3>Unable to Open Section</h3>
              <button type="button" className="side-modal-close" onClick={this.props.onClose}>Close</button>
            </div>
            <div className="side-modal-body">
              <div className="about-feedback-status error">
                This screen could not be loaded right now. Please try again.
              </div>
              <button
                type="button"
                className="about-action-btn primary"
                onClick={() => this.setState({ hasError: false })}
              >
                Retry
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const ChevronRight = () => (
  <span className="side-menu-chevron">
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#64748B" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="9 18 15 12 9 6"></polyline>
    </svg>
  </span>
);
const groundInputStyle = { width: '100%', boxSizing: 'border-box', padding: 10, borderRadius: 8, border: '1px solid var(--border-subtle)', background: 'var(--surface-subtle)', color: 'var(--text-primary)' };
const compressGroundImage = file => new Promise((resolve, reject) => {
  if (!file?.type?.startsWith('image/')) return reject(new Error('Choose an image file.'));
  if (file.size > 8 * 1024 * 1024) return reject(new Error('Image must be smaller than 8 MB.'));
  const reader = new FileReader();
  reader.onerror = () => reject(new Error('Could not read this image.'));
  reader.onload = () => {
    const image = new Image();
    image.onerror = () => reject(new Error('Could not open this image.'));
    image.onload = () => {
      const scale = Math.min(1, 1200 / Math.max(image.width, image.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/jpeg', 0.82));
    };
    image.src = reader.result;
  };
  reader.readAsDataURL(file);
});

const formatScheduleDate = (value) => {
  if (!value) return 'Date not set';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? 'Date not set'
    : date.toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
};

export const SideMenu = ({
  isOpen,
  onClose,
  user,
  userProfile,
  onStartMatch,
  onRequireAuth,
  onNavigate,
  activeMatch,
  isPro,
  onTogglePro,
  searchAction,
  onSearchActionHandled
}) => {
  const { showToast: showGlobalToast } = useToast();
  const [activeModal, setActiveModal] = useState(null); // 'pro', 'schedule', 'leaderboards', 'achievements', 'grounds', 'records', 'store', 'contact', 'rate', 'about', 'privacy', 'terms'
  const [legalReturnModal, setLegalReturnModal] = useState(null);
  const [isMoreExpanded, setIsMoreExpanded] = useState(false);
  const [toastMessage, setToastMessage] = useState(null);
  const [rating, setRating] = useState(5);
  const [ratingSubmitted, setRatingSubmitted] = useState(false);
  const [playerSchedule, setPlayerSchedule] = useState({ loading: false, linked: false, playerName: '', matches: [] });
  const [expandedScheduleMatchId, setExpandedScheduleMatchId] = useState(null);
  const [scheduledMatchSetup, setScheduledMatchSetup] = useState(null);
  const [scheduledMatchError, setScheduledMatchError] = useState('');
  const [leaderboardCity, setLeaderboardCity] = useState('all');
  const [activeLeaderboardTab, setActiveLeaderboardTab] = useState('bat');
  const [leaderboardData, setLeaderboardData] = useState({ loading: false, cities: [], runScorers: [], wicketTakers: [], mvps: [] });
  const [achievementData, setAchievementData] = useState({ loading: false, groups: [] });
  const [openedAchievementId, setOpenedAchievementId] = useState(null);
  const [groundsData, setGroundsData] = useState({ loading: false, items: [] });
  const [linkedPlayerName, setLinkedPlayerName] = useState('');
  const [openedGroundId, setOpenedGroundId] = useState(null);
  const [editingGroundId, setEditingGroundId] = useState(null);
  const [groundCity, setGroundCity] = useState(userProfile?.city || 'all');
  const [showAddGround, setShowAddGround] = useState(false);
  const [groundForm, setGroundForm] = useState({ name: '', village: '', city: userProfile?.city || '', groundType: '', pitchType: '' });
  const [groundImage, setGroundImage] = useState('');
  const [groundError, setGroundError] = useState('');
  const [groundPendingDelete, setGroundPendingDelete] = useState(null);
  const [isDeletingGround, setIsDeletingGround] = useState(false);
  const [scheduleItemPendingDelete, setScheduleItemPendingDelete] = useState(null);
  const [isDeletingScheduleItem, setIsDeletingScheduleItem] = useState(false);

  const openGrounds = () => {
    setGroundCity('all');
    setOpenedGroundId(null);
    setEditingGroundId(null);
    setShowAddGround(false);
    setGroundError('');
    setGroundsData(current => ({ ...current, loading: true }));
    setActiveModal('grounds');
  };

  const prepareScheduledMatch = async (scheduleItem) => {
    try {
      const targetMatchId = typeof scheduleItem === 'string'
        ? scheduleItem
        : (scheduleItem?.matchId || (!scheduleItem?.isTournamentFixture ? scheduleItem?.id : null));
      const existingMatch = targetMatchId ? await matchesDB.getById(targetMatchId) : null;
      const match = existingMatch || (typeof scheduleItem === 'object' ? scheduleItem?.matchDraft : null);
      if (!match || !['SCHEDULED', 'UPCOMING'].includes(match.status)) return;
      const savedPlayers = await playersDB.getAll();
      const playerById = new Map((savedPlayers || []).map(player => [player.id, player]));
      const normalizeRoster = team => (team?.players || []).map(playerRef => {
        const id = typeof playerRef === 'string' ? playerRef : playerRef?.id || playerRef?.resolvedPlayer?.id;
        const savedPlayer = playerById.get(id) || playerRef?.resolvedPlayer || {};
        const isIdOnly = typeof playerRef === 'string' && /^[a-z0-9_-]{16,}$/i.test(playerRef);
        const refName = typeof playerRef === 'object' ? playerRef?.name || playerRef?.fullName : null;
        const cleanRefName = refName && !/^unknown(\s+player)?$/i.test(String(refName).trim()) ? refName : null;
        return {
          ...(typeof playerRef === 'object' ? playerRef : {}),
          id,
          name: cleanRefName || savedPlayer.fullName || savedPlayer.name || team?.playerNames?.[id] || (isIdOnly ? '' : playerRef) || 'Unknown player',
          role: (typeof playerRef === 'object' ? playerRef?.role : '') || savedPlayer.role || savedPlayer.playerRole || 'Player'
        };
      }).filter(player => player.id || player.name);
      const teamAPlayers = normalizeRoster(match.teamA);
      const teamBPlayers = normalizeRoster(match.teamB);
      if (teamAPlayers.length < 2 || teamBPlayers.length < 2) {
        showGlobalToast('Both teams need at least two players before this match can start.', 'warning');
        return;
      }
      setScheduledMatchError('');
      setScheduledMatchSetup({
        match,
        teamAPlayers,
        teamBPlayers,
        selectedXI: {
          A: teamAPlayers.slice(0, 11).map(player => player.id || player.name),
          B: teamBPlayers.slice(0, 11).map(player => player.id || player.name)
        },
        step: 'xi',
        tossWinnerTeamId: match.tossWinnerTeamId || '',
        tossDecision: match.tossDecision || '',
        saving: false
      });
    } catch (error) {
      console.error('Failed to prepare scheduled match:', error);
      showGlobalToast('Could not load this match roster. Please try again.', 'error');
    }
  };

  const toggleScheduledXIPlayer = (side, player) => {
    const key = player.id || player.name;
    setScheduledMatchSetup(current => {
      if (!current) return current;
      const selected = current.selectedXI[side];
      if (selected.includes(key)) {
        return { ...current, selectedXI: { ...current.selectedXI, [side]: selected.filter(id => id !== key) } };
      }
      if (selected.length >= 11) return current;
      return { ...current, selectedXI: { ...current.selectedXI, [side]: [...selected, key] } };
    });
  };

  const startScheduledMatch = async () => {
    if (!scheduledMatchSetup || scheduledMatchSetup.saving) return;
    const { match, teamAPlayers, teamBPlayers, selectedXI, tossWinnerTeamId, tossDecision } = scheduledMatchSetup;
    const selectedTeamAPlayers = teamAPlayers.filter(player => selectedXI.A.includes(player.id || player.name));
    const selectedTeamBPlayers = teamBPlayers.filter(player => selectedXI.B.includes(player.id || player.name));
    if (selectedTeamAPlayers.length < 2 || selectedTeamBPlayers.length < 2) {
      setScheduledMatchError('Select at least two players for each team.');
      return;
    }
    if (!tossWinnerTeamId || !tossDecision) {
      setScheduledMatchError('Select the toss winner and their decision.');
      return;
    }
    setScheduledMatchSetup(current => ({ ...current, saving: true }));
    setScheduledMatchError('');
    try {
      const teamA = { ...match.teamA, players: selectedTeamAPlayers };
      const teamB = { ...match.teamB, players: selectedTeamBPlayers };
      const battingTeam = tossDecision === 'Bat'
        ? (tossWinnerTeamId === teamA.id ? teamA : teamB)
        : (tossWinnerTeamId === teamA.id ? teamB : teamA);
      const bowlingTeam = battingTeam.id === teamA.id ? teamB : teamA;
      const battingPlayers = battingTeam.players;
      const bowlingPlayers = bowlingTeam.players;
      const liveMatch = {
        ...match,
        id: match.id || generateId(),
        teamA,
        teamB,
        tossWinnerTeamId,
        tossDecision,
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
      await matchesDB.save(liveMatch);
      setScheduledMatchSetup(null);
      setActiveModal(null);
      onClose();
      onStartMatch(liveMatch);
    } catch (error) {
      console.error('Failed to start scheduled match:', error);
      setScheduledMatchError('Could not start this match. Please try again.');
      setScheduledMatchSetup(current => current ? { ...current, saving: false } : null);
    }
  };


  useEffect(() => {
    if (activeModal !== 'grounds') return undefined;
    let cancelled = false;
    const normalizeGrounds = (list) => (list || [])
      .map(ground => ({
        ...ground,
        name: String(ground?.name || ground?.venue || '').trim(),
        city: String(ground?.city || ground?.location || '').trim()
      }))
      .filter(ground => ground.name)
      .sort((a, b) => a.name.localeCompare(b.name));

    const loadGrounds = async () => {
      try {
        const savedGrounds = await groundsDB.getAll();
        if (!cancelled) {
          setGroundsData({ loading: false, items: normalizeGrounds(savedGrounds) });
        }
        const cloudGrounds = await fetchPublicGrounds();
        if (cancelled || !Array.isArray(cloudGrounds)) return;
        await groundsDB.cachePublic(cloudGrounds);
        const mergedGrounds = await groundsDB.getAll();
        if (!cancelled) {
          setGroundsData({ loading: false, items: normalizeGrounds(mergedGrounds) });
        }
      } catch (error) {
        console.error('Failed to load grounds:', error);
        if (!cancelled) setGroundsData({ loading: false, items: [] });
      }
    };

    loadGrounds();
    return () => { cancelled = true; };
  }, [activeModal]);

  useEffect(() => {
    if (activeModal !== 'achievements') return undefined;
    let cancelled = false;
    const runEpoch = getScopeEpoch();
    const loadAchievements = async () => {
      setAchievementData({ loading: true, groups: [] });
      setOpenedAchievementId(null);
      try {
        const [players, matches, tournaments, currentPlayer] = await Promise.all([
          playersDB.getAll(),
          matchesDB.getAll(),
          tournamentsDB.getAll(),
          playersDB.resolveForUser(user, userProfile)
        ]);
        if (cancelled || getScopeEpoch() !== runEpoch) return;
        const groups = calculatePlayerAchievements(currentPlayer?.id || '__no_linked_player__', matches, tournaments, players);
        if (!cancelled && getScopeEpoch() === runEpoch) setAchievementData({ loading: false, groups });
      } catch (error) {
        console.error('Failed to load player achievements:', error);
        if (!cancelled && getScopeEpoch() === runEpoch) setAchievementData({ loading: false, groups: [] });
      }
    };
    loadAchievements();
    return () => { cancelled = true; };
  }, [activeModal, userProfile, user]);

  useEffect(() => {
    if (activeModal !== 'leaderboards') return undefined;
    let cancelled = false;
    const runEpoch = getScopeEpoch();
    const normalizeCity = (value) => String(value || '').trim().toLocaleLowerCase();
    const loadLeaderboards = async () => {
      setLeaderboardData(current => ({ ...current, loading: true }));
      try {
        const [
          localPlayers,
          localTeams,
          localMatches,
          publicTournamentMatches,
          cloudMatches,
          currentUserPlayer
        ] = await Promise.all([
          playersDB.getAll(),
          teamsDB.getAll().catch(() => []),
          matchesDB.getAll(),
          matchesDB.getPublicTournamentMatches().catch(() => []),
          fetchPublicMatches().catch(() => []),
          playersDB.resolveForUser(user, userProfile)
        ]);
        if (cancelled || getScopeEpoch() !== runEpoch) return;

        // Merge local and public matches by ID (preferring COMPLETED local/newer copies)
        const matchById = new Map();
        [...(cloudMatches || []), ...(publicTournamentMatches || []), ...(localMatches || [])].forEach(match => {
          if (!match?.id) return;
          const existing = matchById.get(match.id);
          if (!existing) {
            matchById.set(match.id, match);
            return;
          }
          const nextCompleted = match.status === 'COMPLETED';
          const prevCompleted = existing.status === 'COMPLETED';
          if (nextCompleted && !prevCompleted) {
            matchById.set(match.id, match);
            return;
          }
          const nextTs = Number(match.updatedAt || match.completedAt || match.date || 0);
          const prevTs = Number(existing.updatedAt || existing.completedAt || existing.date || 0);
          if (nextCompleted === prevCompleted && nextTs >= prevTs) {
            matchById.set(match.id, match);
          }
        });
        const completedMatches = [...matchById.values()].filter(match => match.status === 'COMPLETED');

        // Build unified player directory using each player's profile city only
        const profileCity = String(userProfile?.city || '').trim();
        const playerById = new Map();
        const upsertPlayer = (id, data = {}) => {
          if (!id) return;
          const prev = playerById.get(id) || { id };
          const rawName = String(data.fullName || data.name || data.displayName || prev.name || '').trim();
          const cleanName = rawName && !/^unknown(\s+player)?$/i.test(rawName) ? rawName : prev.name || '';
          const nextCity = String(prev.city || data.city || data.cityName || '').trim();
          playerById.set(id, { ...prev, ...data, id, name: cleanName || prev.name || 'Unknown Player', city: nextCity });
        };

        (localPlayers || []).forEach(player => {
          const isCurrentUser = currentUserPlayer?.id && player.id === currentUserPlayer.id;
          upsertPlayer(player.id, {
            ...player,
            city: player.city || player.cityName || (isCurrentUser ? profileCity : '')
          });
        });

        (localTeams || []).forEach(team => {
          (team?.players || []).forEach(ref => {
            const id = typeof ref === 'string' ? ref : ref?.id || ref?.resolvedPlayer?.id;
            if (!id) return;
            const refObj = typeof ref === 'object' ? ref : {};
            const name = refObj?.fullName || refObj?.name || refObj?.resolvedPlayer?.fullName || refObj?.resolvedPlayer?.name || team?.playerNames?.[id] || '';
            upsertPlayer(id, { name, city: refObj?.city || refObj?.cityName || '' });
          });
        });

        const allMatchPlayerIds = new Set();
        completedMatches.forEach(match => {
          [match.teamA, match.teamB].forEach(team => {
            (team?.players || []).forEach(ref => {
              const id = typeof ref === 'string' ? ref : ref?.id || ref?.resolvedPlayer?.id;
              if (!id) return;
              allMatchPlayerIds.add(id);
              const refObj = typeof ref === 'object' ? ref : {};
              const name = refObj?.fullName || refObj?.name || refObj?.resolvedPlayer?.fullName || refObj?.resolvedPlayer?.name || team?.playerNames?.[id] || '';
              if (name || refObj?.city || refObj?.cityName) {
                upsertPlayer(id, { name, city: refObj?.city || refObj?.cityName || '' });
              }
            });
          });
          (match.innings || []).forEach(innings => {
            (innings.battingStats || []).forEach(stat => {
              if (stat?.id) {
                allMatchPlayerIds.add(stat.id);
                if (stat.name) upsertPlayer(stat.id, { name: stat.name });
              }
            });
            (innings.bowlingStats || []).forEach(stat => {
              if (stat?.id) {
                allMatchPlayerIds.add(stat.id);
                if (stat.name) upsertPlayer(stat.id, { name: stat.name });
              }
            });
          });
        });

        const missingPublicIds = [...allMatchPlayerIds].filter(id => {
          const existing = playerById.get(id);
          return !existing || !existing.name || existing.name === 'Unknown Player';
        });
        if (missingPublicIds.length > 0) {
          const publicPlayers = await fetchPublicPlayersByIds(missingPublicIds).catch(() => ({}));
          if (cancelled || getScopeEpoch() !== runEpoch) return;
          Object.values(publicPlayers || {}).forEach(pub => {
            if (pub?.id) upsertPlayer(pub.id, pub);
          });
        }

        const totals = new Map();
        const ensureTotalRow = (id, fallbackName) => {
          const player = playerById.get(id);
          const resolvedName = player?.name || fallbackName || 'Unknown Player';
          const resolvedCity = String(player?.city || player?.cityName || '').trim();
          const row = totals.get(id) || {
            id,
            name: resolvedName,
            city: resolvedCity,
            runs: 0,
            balls: 0,
            wickets: 0,
            runsConceded: 0,
            ballsBowled: 0
          };
          if ((!row.name || row.name === 'Unknown Player') && resolvedName) row.name = resolvedName;
          if (!row.city && resolvedCity) row.city = resolvedCity;
          totals.set(id, row);
          return row;
        };

        completedMatches.forEach(match => {
          (match.innings || []).forEach(innings => {
            (innings.battingStats || []).forEach(stat => {
              if (!stat?.id) return;
              const row = ensureTotalRow(stat.id, stat.name);
              row.runs += Number(stat.runs) || 0;
              row.balls += Number(stat.balls) || 0;
            });
            (innings.bowlingStats || []).forEach(stat => {
              if (!stat?.id) return;
              const row = ensureTotalRow(stat.id, stat.name);
              row.wickets += Number(stat.wickets) || 0;
              row.runsConceded += Number(stat.runs) || 0;
              row.ballsBowled += Number(stat.totalBalls) || 0;
            });
          });
        });

        const rows = [...totals.values()];
        const cityDisplayByKey = new Map();
        [...rows.map(row => row.city), ...[...playerById.values()].map(p => p.city)].forEach(city => {
          const trimmed = String(city || '').trim();
          const key = normalizeCity(trimmed);
          if (key && !cityDisplayByKey.has(key)) {
            cityDisplayByKey.set(key, trimmed);
          }
        });
        const sortedCities = [...cityDisplayByKey.values()].sort((a, b) => a.localeCompare(b));

        if (!cancelled) setLeaderboardData({
          loading: false,
          cities: sortedCities,
          runScorers: rows.filter(row => row.runs > 0).sort((a, b) => b.runs - a.runs),
          wicketTakers: rows.filter(row => row.wickets > 0).sort((a, b) => b.wickets - a.wickets),
          mvps: rows.map(row => ({ ...row, mvpScore: calculateMVPScore({ runsScored: row.runs, ballsFaced: row.balls, wicketsTaken: row.wickets, runsConceded: row.runsConceded, ballsBowled: row.ballsBowled }) })).filter(row => row.mvpScore > 0).sort((a, b) => b.mvpScore - a.mvpScore)
        });
      } catch (error) {
        console.error('Failed to load leaderboards:', error);
        if (!cancelled) setLeaderboardData({ loading: false, cities: [], runScorers: [], wicketTakers: [], mvps: [] });
      }
    };
    loadLeaderboards();
    return () => { cancelled = true; };
  }, [activeModal, userProfile, user]);

  useEffect(() => {
    if (activeModal !== 'schedule') return undefined;
    let cancelled = false;
    const runEpoch = getScopeEpoch();
    const loadPlayerSchedule = async () => {
      setPlayerSchedule({ loading: true, linked: false, playerName: '', matches: [] });
      try {
        const [teams, tournaments, matches, linkedPlayer] = await Promise.all([
          teamsDB.getAll(),
          tournamentsDB.getAll(),
          matchesDB.getAll(),
          playersDB.resolveForUser(user, userProfile)
        ]);
        if (cancelled || getScopeEpoch() !== runEpoch) return;

        const playerId = linkedPlayer?.id || userProfile?.linkedPlayerId || null;
        const teamById = new Map((teams || []).map(team => [team.id, team]));
        const upcoming = [];
        const includedMatchIds = new Set();
        const ownedTournamentIds = new Set();
        const ownedTournamentNameById = new Map();

        (tournaments || []).forEach(tournament => {
          const organizedByUser = Boolean(user?.uid && tournament.ownerUid === user.uid);
          if (!organizedByUser) return;
          if (tournament?.id) {
            ownedTournamentIds.add(tournament.id);
            ownedTournamentNameById.set(tournament.id, tournament.name || 'Tournament');
          }
          const tournamentTeams = tournament.teams || [];
          const tournamentTeamById = new Map(tournamentTeams.map(team => [team.id, team]));
          (tournament.fixtures || []).forEach(fixture => {
            const matchingMatches = (matches || []).filter(match =>
              (match.fixtureId && match.fixtureId === fixture.id)
              || (fixture.matchId && match.id === fixture.matchId)
            );
            matchingMatches.forEach(match => {
              if (match?.id) includedMatchIds.add(match.id);
            });
            if (!['SCHEDULED', 'UPCOMING'].includes(fixture.status || 'SCHEDULED')) return;
            if (matchingMatches.some(match => !['SCHEDULED', 'UPCOMING'].includes(match.status))) return;
            const associatedMatch = matchingMatches[0] || null;
            const tourTeam1 = tournamentTeamById.get(fixture.team1Id);
            const tourTeam2 = tournamentTeamById.get(fixture.team2Id);
            const savedTeam1 = teamById.get(fixture.team1Id);
            const savedTeam2 = teamById.get(fixture.team2Id);
            const mergeTeamData = (tourTeam, savedTeam, assocTeam, fallbackId) => {
              const base = assocTeam || tourTeam || savedTeam || { id: fallbackId, name: 'Team' };
              const mergedNames = { ...(savedTeam?.playerNames || {}), ...(tourTeam?.playerNames || {}), ...(assocTeam?.playerNames || {}) };
              const playersList = (assocTeam?.players?.length ? assocTeam.players : (tourTeam?.players?.length ? tourTeam.players : savedTeam?.players)) || [];
              return {
                ...base,
                id: base.id || fallbackId,
                name: base.name || tourTeam?.name || savedTeam?.name || 'Team',
                players: playersList,
                playerNames: mergedNames
              };
            };
            const team1 = mergeTeamData(tourTeam1, savedTeam1, associatedMatch?.teamA, fixture.team1Id);
            const team2 = mergeTeamData(tourTeam2, savedTeam2, associatedMatch?.teamB, fixture.team2Id);
            const venueLabel = fixture.venue || associatedMatch?.venue || tournament.groundName || tournament.groundLocation || tournament.venue || '';
            const matchDraft = associatedMatch || {
              id: null,
              teamA: team1,
              teamB: team2,
              tossWinnerTeamId: '',
              tossDecision: '',
              oversPerInnings: Number(tournament.matchOvers) || 20,
              venue: venueLabel,
              matchFormat: tournament.matchFormat || 'T20',
              ballType: tournament.ballType || 'TENNIS',
              tournamentId: tournament.id,
              tournamentName: tournament.name,
              fixtureId: fixture.id,
              stage: fixture.stage || 'LEAGUE',
              ownerUid: tournament.ownerUid || user?.uid || null,
              scheduledByPlayerId: playerId || null,
              isPublic: true,
              date: fixture.date || tournament.startDate || tournament.date || Date.now(),
              time: fixture.time || '',
              status: 'SCHEDULED'
            };
            const formattedStage = formatStageLabel(fixture.stage || associatedMatch?.stage);
            const stageLabel = fixture.groupName && formattedStage
              ? `${formattedStage} (${fixture.groupName})`
              : (formattedStage || fixture.groupName || fixture.label || 'Upcoming');
            upcoming.push({
              id: fixture.id,
              tournamentId: tournament.id,
              fixtureId: fixture.id,
              matchId: associatedMatch?.id || null,
              isTournamentFixture: true,
              canStart: true,
              matchDraft,
              title: `${team1?.name || 'Team'} vs ${team2?.name || 'Team'}`,
              scheduledByYou: true,
              competition: tournament.name,
              stage: stageLabel,
              date: fixture.date || associatedMatch?.date || tournament.startDate || tournament.date,
              time: fixture.time || associatedMatch?.time || '',
              venue: venueLabel
            });
          });
        });

        (matches || []).forEach(match => {
          if (includedMatchIds.has(match.id) || !['SCHEDULED', 'UPCOMING'].includes(match.status)) return;
          const organizedByUser = Boolean(
            (user?.uid && match.ownerUid === user.uid)
            || (playerId && match.scheduledByPlayerId === playerId)
            || (match.tournamentId && ownedTournamentIds.has(match.tournamentId))
          );
          if (!organizedByUser) return;
          upcoming.push({
            id: match.id,
            matchId: match.id,
            tournamentId: match.tournamentId || null,
            fixtureId: match.fixtureId || null,
            isTournamentFixture: false,
            canStart: true,
            scheduledByYou: true,
            title: `${match.teamA?.name || 'Team A'} vs ${match.teamB?.name || 'Team B'}`,
            competition: match.tournamentName || ownedTournamentNameById.get(match.tournamentId) || 'Scheduled Match',
            stage: formatStageLabel(match.stage) || 'Upcoming',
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
        if (!cancelled) setPlayerSchedule({ loading: false, linked: Boolean(user?.uid || playerId), playerName: linkedPlayer?.name || userProfile?.fullName || user?.displayName || '', matches: upcoming });
      } catch (error) {
        console.error('Failed to load player match schedule:', error);
        if (!cancelled) setPlayerSchedule({ loading: false, linked: false, playerName: '', matches: [] });
      }
    };
    loadPlayerSchedule();
    return () => { cancelled = true; };
  }, [activeModal, userProfile, user, activeMatch?.id, activeMatch?.status]);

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

  useBackHandler(Boolean(isOpen || activeModal), () => {
    if (activeModal === 'grounds' && (showAddGround || editingGroundId)) {
      resetGroundEditor(userProfile?.city || '');
      return true;
    }
    if (activeModal === 'grounds' && openedGroundId) {
      setOpenedGroundId(null);
      return true;
    }
    if (activeModal === 'achievements' && openedAchievementId) {
      setOpenedAchievementId(null);
      return true;
    }
    if (activeModal) {
      setActiveModal(null);
      return true;
    }
    if (isOpen) {
      onClose?.();
      return true;
    }
    return false;
  });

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

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const canManageGround = (ground) => {
    if (!ground) return false;
    if (user?.uid) {
      return Boolean(ground.ownerUid && ground.ownerUid === user.uid);
    }
    return !ground.ownerUid;
  };

  const resetGroundEditor = (cityValue = '') => {
    setEditingGroundId(null);
    setGroundForm({ name: '', village: '', city: cityValue, groundType: '', pitchType: '' });
    setGroundImage('');
    setGroundError('');
    setShowAddGround(false);
  };

  const handleEditGround = (ground) => {
    if (!canManageGround(ground)) return;
    setEditingGroundId(ground.id);
    setGroundForm({
      name: ground.name || '',
      village: ground.village || '',
      city: ground.city || '',
      groundType: ground.groundType || '',
      pitchType: ground.pitchType || ''
    });
    setGroundImage(ground.image || '');
    setGroundError('');
    setShowAddGround(true);
  };

  const handleDeleteGround = (ground) => {
    if (!canManageGround(ground) || !ground.id) return;
    setGroundPendingDelete(ground);
  };

  const confirmDeleteGround = async () => {
    if (!groundPendingDelete || !canManageGround(groundPendingDelete) || !groundPendingDelete.id) return;
    setIsDeletingGround(true);
    try {
      await groundsDB.delete(groundPendingDelete.id);
      setGroundsData(current => ({
        ...current,
        items: current.items.filter(item => item.id !== groundPendingDelete.id)
      }));
      setOpenedGroundId(current => (current === groundPendingDelete.id ? null : current));
      if (editingGroundId === groundPendingDelete.id) {
        resetGroundEditor(userProfile?.city || '');
      }
      setGroundPendingDelete(null);
      showToast('Ground deleted.');
    } catch (error) {
      console.error('Failed to delete ground:', error);
      setGroundError('Could not delete this ground. Please try again.');
    } finally {
      setIsDeletingGround(false);
    }
  };

  const confirmDeleteScheduleItem = async () => {
    if (!scheduleItemPendingDelete || isDeletingScheduleItem) return;
    setIsDeletingScheduleItem(true);
    try {
      if (scheduleItemPendingDelete.isTournamentFixture && scheduleItemPendingDelete.tournamentId) {
        const tournament = await tournamentsDB.getById(scheduleItemPendingDelete.tournamentId);
        if (tournament && Array.isArray(tournament.fixtures)) {
          const updatedFixtures = tournament.fixtures.filter(f => f.id !== scheduleItemPendingDelete.fixtureId);
          await tournamentsDB.save({ ...tournament, fixtures: updatedFixtures });
        }
        const allMatches = await matchesDB.getAll();
        const matchesToDelete = (allMatches || []).filter(m =>
          ((scheduleItemPendingDelete.fixtureId && m.fixtureId === scheduleItemPendingDelete.fixtureId)
            || (scheduleItemPendingDelete.matchId && m.id === scheduleItemPendingDelete.matchId))
          && m.status !== 'COMPLETED'
        );
        for (const m of matchesToDelete) {
          await matchesDB.delete(m.id);
        }
      } else {
        await matchesDB.delete(scheduleItemPendingDelete.matchId || scheduleItemPendingDelete.id);
      }
      setPlayerSchedule(current => ({
        ...current,
        matches: current.matches.filter(item => item.id !== scheduleItemPendingDelete.id)
      }));
      setExpandedScheduleMatchId(current => (current === scheduleItemPendingDelete.id ? null : current));
      setScheduleItemPendingDelete(null);
      showGlobalToast('Match removed from schedule.', 'success');
    } catch (error) {
      console.error('Failed to delete scheduled match:', error);
      showGlobalToast('Could not delete this match. Please try again.', 'error');
    } finally {
      setIsDeletingScheduleItem(false);
    }
  };

  const handleAddGround = async (event) => {
    event.preventDefault();
    const name = groundForm.name.trim();
    const village = groundForm.village.trim();
    const city = groundForm.city.trim();
    if (!name || !village || !city) {
      setGroundError('Ground name, village, and city are required.');
      return;
    }
    const existingGround = editingGroundId
      ? groundsData.items.find(item => item.id === editingGroundId)
      : null;
    if (editingGroundId && existingGround && !canManageGround(existingGround)) {
      setGroundError('Only the user who registered this ground can edit it.');
      return;
    }
    const ground = {
      ...(existingGround || {}),
      id: existingGround?.id || globalThis.crypto?.randomUUID?.() || `ground-${Date.now()}`,
      ownerUid: existingGround?.ownerUid || user?.uid || null,
      name,
      village,
      city,
      groundType: groundForm.groundType,
      pitchType: groundForm.pitchType,
      image: groundImage || null,
      createdAt: existingGround?.createdAt || Date.now(),
      ...(existingGround ? { updatedAt: Date.now() } : {})
    };
    try {
      await groundsDB.save(ground);
      setGroundsData(current => {
        const nextItems = existingGround
          ? current.items.map(item => (item.id === ground.id ? ground : item))
          : [...current.items, ground];
        return { ...current, items: nextItems.sort((a, b) => a.name.localeCompare(b.name)) };
      });
      if (!existingGround || groundCity !== 'all') {
        setGroundCity(city);
      }
      if (existingGround) {
        setOpenedGroundId(ground.id);
      }
      resetGroundEditor(city);
      showToast(existingGround ? 'Ground updated.' : 'Ground saved.');
    } catch (error) {
      console.error('Failed to save ground:', error);
      setGroundError('Could not save this ground. Please try again.');
    }
  };

  const handleShareApp = async () => {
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
  };

  const copyShareLink = async () => {
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(window.location.origin);
        showToast('App link copied to clipboard!');
        return;
      } catch {
        // Fall through to link display
      }
    }
    showToast('Share link: ' + window.location.origin);
  };

  const handleItemClick = (action) => {
    const runProtected = (featureName, callback) => {
      if (user) {
        callback();
        return;
      }
      onClose();
      onRequireAuth?.(featureName, callback);
    };

    switch (action) {
      case 'profile':
        runProtected('Player Profiles & Stats', () => {
          onClose();
          onNavigate('my-profile');
        });
        break;
      case 'upgrade':
        runProtected('Pro Upgrade', () => {
          setActiveModal('pro');
        });
        break;
      case 'tournament':
        runProtected('Tournaments', () => {
          onClose();
          onNavigate('tournament-create');
        });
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
        runProtected('My Matches', () => {
          onClose();
          onNavigate('history');
        });
        break;
      case 'my-performance':
        runProtected('Player Profiles & Stats', () => {
          onClose();
          onNavigate('my-profile');
        });
        break;
      case 'my-teams':
        runProtected('Team Management', () => {
          onClose();
          onNavigate('teams');
        });
        break;
      case 'schedule':
        runProtected('Match Schedule', () => {
          setActiveModal('schedule');
        });
        break;
      case 'leaderboards':
        runProtected('Leaderboards', () => {
          setActiveModal('leaderboards');
        });
        break;
      case 'achievements':
        runProtected('Achievements', () => {
          setActiveModal('achievements');
        });
        break;
      case 'grounds':
        runProtected('Grounds Management', () => {
          openGrounds();
        });
        break;
      case 'records':
        runProtected('Statistics & Records', () => {
          setActiveModal('records');
        });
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
        setIsMoreExpanded(!isMoreExpanded);
        break;
      case 'about':
        setLegalReturnModal(null);
        setActiveModal('about');
        break;
      case 'rules':
        setLegalReturnModal(null);
        setActiveModal('rules');
        break;
      case 'privacy':
        setLegalReturnModal(null);
        setActiveModal('privacy');
        break;
      case 'terms':
        setLegalReturnModal(null);
        setActiveModal('terms');
        break;
      default:
        break;
    }
  };

  const handleItemClickRef = React.useRef(handleItemClick);
  useEffect(() => {
    handleItemClickRef.current = handleItemClick;
  });

  useEffect(() => {
    if (!searchAction) return undefined;
    const timer = setTimeout(() => {
      handleItemClickRef.current(searchAction);
      onSearchActionHandled?.();
    }, 0);
    return () => clearTimeout(timer);
  }, [searchAction, onSearchActionHandled]);

  useEffect(() => {
    let cancelled = false;
    if (!userProfile?.linkedPlayerId || userProfile?.fullName || user?.displayName) {
      return undefined;
    }
    playersDB.getById(userProfile.linkedPlayerId).then(player => {
      if (!cancelled && player) {
        setLinkedPlayerName(player.fullName || player.name || '');
      }
    }).catch(() => { });
    return () => { cancelled = true; };
  }, [userProfile?.linkedPlayerId, userProfile?.fullName, user?.displayName]);

  // Determine user display data
  const userName = userProfile?.fullName || userProfile?.name || user?.displayName || linkedPlayerName || (user ? 'Player' : 'Guest');
  const userEmail = user?.email || userProfile?.email || (userProfile?.username ? `@${userProfile.username}` : '') || (user ? 'Signed in' : 'Guest mode');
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
              {/* "Street Scorer" Branding with S Emblem & Cricket Green Accent */}
              <div className="side-menu-brand">
                <StreetScorerLogoMark size={20} />
                <span>Street <span className="brand-highlight">Scorer</span></span>
              </div>
              <div className="side-menu-user-name">{userName}</div>
              <div className="side-menu-user-email">{userEmail}</div>
              {isPro && (
                <div className="side-menu-badge-pill pro">
                  ★ PRO User
                </div>
              )}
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
            <div className="side-menu-icon" style={{ color: '#111827' }}>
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
          </button>

          {/* 3. Start a Match - Red Cricket Ball with Seam */}
          <button
            type="button"
            className="side-menu-item"
            onClick={() => handleItemClick('start-match')}
          >
            <div className="side-menu-icon">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
                <circle cx="12" cy="12" r="10" fill="#EF4444" />
                <path d="M8 5C9.5 8 9.5 16 8 19" stroke="#ffffff" strokeWidth="1.5" strokeDasharray="2 1.5" />
                <path d="M16 5C14.5 8 14.5 16 16 19" stroke="#ffffff" strokeWidth="1.5" strokeDasharray="2 1.5" />
                <line x1="6" y1="12" x2="18" y2="12" stroke="#ffffff" strokeWidth="1.2" strokeOpacity="0.5" />
              </svg>
            </div>
            <div className="side-menu-content">
              <div className="side-menu-title">Start a Match</div>
            </div>
          </button>

          <div className="side-menu-divider" />

          {/* 5. My Matches - Dark Slate Clipboard */}
          <button
            type="button"
            className="side-menu-item"
            onClick={() => handleItemClick('my-matches')}
          >
            <div className="side-menu-icon" style={{ color: '#111827' }}>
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
            <div className="side-menu-icon" style={{ color: '#111827' }}>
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
            <div className="side-menu-icon" style={{ color: '#111827' }}>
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
            <div className="side-menu-icon" style={{ color: '#111827' }}>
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
            <div className="side-menu-icon" style={{ color: '#111827' }}>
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
            <div className="side-menu-icon" style={{ color: '#111827' }}>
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
            onClick={openGrounds}
          >
            <div className="side-menu-icon" style={{ color: '#111827' }}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z" />
              </svg>
            </div>
            <div className="side-menu-content">
              <div className="side-menu-title">Grounds & Venues</div>
            </div>
            <ChevronRight />
          </button>

          <div className="side-menu-divider" />

          {/* 14. Contact Us - Teal Phone */}
          <button
            type="button"
            className="side-menu-item"
            onClick={() => handleItemClick('contact')}
          >
            <div className="side-menu-icon" style={{ color: '#111827' }}>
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
            <div className="side-menu-icon" style={{ color: '#111827' }}>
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
            <div className="side-menu-icon" style={{ color: '#111827' }}>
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
            <div className="side-menu-icon" style={{ color: '#111827' }}>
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
              <div className="side-menu-icon" style={{ color: '#111827' }}>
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
                onClick={() => handleItemClick('about')}
              >
                ℹ️ About Street Scorer v{APP_VERSION}
              </button>
              <button
                type="button"
                className="side-menu-subitem"
                onClick={() => handleItemClick('rules')}
              >
                📜 Cricket Rules & Laws
              </button>
              <button
                type="button"
                className="side-menu-subitem"
                onClick={() => handleItemClick('privacy')}
              >
                🔒 Privacy Policy
              </button>
              <button
                type="button"
                className="side-menu-subitem"
                onClick={() => handleItemClick('terms')}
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
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>Live scoring synced across all spectator phones</div>
                  </div>
                </div>
                <div className="pro-feature-item">
                  <span className="pro-feature-icon">📄</span>
                  <div>
                    <strong>Branded PDF Scorecards</strong>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>Export official match summaries with team crests</div>
                  </div>
                </div>
                <div className="pro-feature-item">
                  <span className="pro-feature-icon">📊</span>
                  <div>
                    <strong>Pro Analytics & Wagon Wheels</strong>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>In-depth strike rates, economy & pitch charts</div>
                  </div>
                </div>
                <div className="pro-feature-item">
                  <span className="pro-feature-icon">🏆</span>
                  <div>
                    <strong>Unlimited Tournaments & Auctions</strong>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>Create unlimited leagues with IPL-style auctions</div>
                  </div>
                </div>
                <div className="pro-feature-item">
                  <span className="pro-feature-icon">🚫</span>
                  <div>
                    <strong>100% Ad-Free Experience</strong>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>Pure cricket scoring without distractions</div>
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
                    background: isPro ? '#10B981' : '#39FF14',
                    border: 'none',
                    borderRadius: '12px',
                    color: isPro ? '#FFFFFF' : '#111827',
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
              <h3>Match Schedule</h3>
              <button className="side-modal-close" onClick={() => setActiveModal(null)}>X</button>
            </div>
            <div className="side-modal-body">
              {playerSchedule.loading ? (
                <p>Loading upcoming matches...</p>
              ) : !playerSchedule.linked && playerSchedule.matches.length === 0 ? (
                <div className="glass-card" style={{ padding: '16px', textAlign: 'center' }}>
                  <p style={{ margin: 0 }}>Link your player profile with the mobile number on your player record to see its upcoming matches.</p>
                </div>
              ) : playerSchedule.matches.length === 0 ? (
                <div className="glass-card" style={{ padding: '16px', textAlign: 'center' }}>
                  <p style={{ margin: 0 }}>No upcoming matches organized by {playerSchedule.playerName || 'you'} yet.</p>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  {playerSchedule.matches.map(match => (
                    <div
                      key={match.id}
                      className="glass-card"
                      role="button"
                      tabIndex={0}
                      aria-expanded={expandedScheduleMatchId === match.id}
                      onClick={() => setExpandedScheduleMatchId(current => current === match.id ? null : match.id)}
                      onKeyDown={event => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          setExpandedScheduleMatchId(current => current === match.id ? null : match.id);
                        }
                      }}
                      style={{ padding: '14px', borderLeft: '4px solid #16803D', cursor: 'pointer' }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', fontSize: '0.75rem', color: 'var(--selected-text)', fontWeight: 600 }}>
                        <span>{[match.competition, match.stage, match.scheduledByYou && 'Scheduled by you'].filter(Boolean).join(' · ')}</span>
                        <span>{[formatScheduleDate(match.date), match.time].filter(Boolean).join(' · ')}</span>
                      </div>
                      <div style={{ fontSize: '1rem', fontWeight: 700, margin: '8px 0', color: 'var(--text-primary)' }}>
                        {match.title}
                      </div>
                      {match.venue && <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Venue: {match.venue}</div>}
                      {expandedScheduleMatchId === match.id && (
                        <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--border-subtle)', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                          <div><strong>Competition:</strong> {match.competition || 'Not set'}</div>
                          <div><strong>Stage:</strong> {match.stage || 'Not set'}</div>
                          <div><strong>Date and time:</strong> {[formatScheduleDate(match.date), match.time].filter(Boolean).join(' · ')}</div>
                          <div><strong>Venue:</strong> {match.venue || 'Not set'}</div>
                        </div>
                      )}
                      <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                        {match.canStart && <button
                          type="button"
                          className="btn-primary"
                          style={{ flex: 1, padding: '10px 14px', borderRadius: 10, fontWeight: 700 }}
                          onClick={event => { event.stopPropagation(); prepareScheduledMatch(match); }}
                        >Start Match</button>}
                        <button
                          type="button"
                          aria-label={`Delete ${match.title}`}
                          title="Delete Match"
                          onClick={event => { event.stopPropagation(); setScheduleItemPendingDelete(match); }}
                          style={{
                            padding: '10px 12px',
                            borderRadius: 10,
                            border: '1px solid rgba(239, 68, 68, 0.25)',
                            background: 'rgba(239, 68, 68, 0.08)',
                            color: '#EF4444',
                            fontWeight: 600,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: 'pointer'
                          }}
                        >
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M3 6h18" />
                            <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
                            <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
                            <line x1="10" y1="11" x2="10" y2="17" />
                            <line x1="14" y1="11" x2="14" y2="17" />
                          </svg>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {scheduledMatchSetup && (
        <div className="side-modal-overlay" onClick={() => setScheduledMatchSetup(null)}>
          <div className="side-modal-card scheduled-start-card" onClick={event => event.stopPropagation()}>
            <div className="side-modal-header">
              <div>
                <h3>{scheduledMatchSetup.step === 'xi' ? 'Select Playing XI' : 'Toss Selection'}</h3>
                <div style={{ color: 'var(--text-secondary)', fontSize: '0.78rem', marginTop: 4 }}>{scheduledMatchSetup.match.teamA?.name} vs {scheduledMatchSetup.match.teamB?.name}</div>
              </div>
              <button className="side-modal-close" aria-label="Close" onClick={() => setScheduledMatchSetup(null)}>×</button>
            </div>
            <div className="side-modal-body">
              {scheduledMatchSetup.step === 'xi' ? (
                <>
                  <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>Choose up to 11 players for each team.</p>
                  {[
                    ['A', scheduledMatchSetup.match.teamA, scheduledMatchSetup.teamAPlayers],
                    ['B', scheduledMatchSetup.match.teamB, scheduledMatchSetup.teamBPlayers]
                  ].map(([side, team, players]) => (
                    <section key={side} style={{ padding: 12, border: '1px solid var(--border-subtle)', borderRadius: 12 }}>
                      <h4 style={{ margin: '0 0 10px', color: 'var(--selected-text)' }}>{team?.name || `Team ${side}`} · {scheduledMatchSetup.selectedXI[side].length}/11</h4>
                      <div style={{ display: 'grid', gap: 8 }}>
                        {players.map((player, index) => {
                          const key = player.id || player.name;
                          const selected = scheduledMatchSetup.selectedXI[side].includes(key);
                          const limitReached = scheduledMatchSetup.selectedXI[side].length >= 11 && !selected;
                          return <button
                            key={key || index}
                            type="button"
                            aria-pressed={selected}
                            disabled={limitReached}
                            onClick={() => toggleScheduledXIPlayer(side, player)}
                            style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 12px', borderRadius: 8, border: `1px solid ${selected ? 'var(--primary)' : 'var(--border-subtle)'}`, background: selected ? 'var(--selected-bg)' : 'var(--surface-subtle)', color: selected ? 'var(--selected-text)' : 'var(--text-primary)', textAlign: 'left', opacity: limitReached ? 0.45 : 1 }}
                          >
                            <span>{player.name || 'Unknown player'}</span>
                            <span style={{ color: selected ? 'var(--selected-text)' : 'var(--text-secondary)' }}>{selected ? 'Selected' : 'Select'}</span>
                          </button>;
                        })}
                      </div>
                    </section>
                  ))}
                </>
              ) : (
                <>
                  <section>
                    <h4 style={{ margin: '0 0 10px', color: 'var(--text-primary)' }}>Toss winner</h4>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                      {[[scheduledMatchSetup.match.teamA, 'A'], [scheduledMatchSetup.match.teamB, 'B']].map(([team, side]) => (
                        <button key={side} type="button" aria-pressed={scheduledMatchSetup.tossWinnerTeamId === team?.id} onClick={() => setScheduledMatchSetup(current => ({ ...current, tossWinnerTeamId: team?.id || '' }))} style={{ padding: '12px 8px', borderRadius: 9, border: `1px solid ${scheduledMatchSetup.tossWinnerTeamId === team?.id ? 'var(--primary)' : 'var(--border-subtle)'}`, background: scheduledMatchSetup.tossWinnerTeamId === team?.id ? 'var(--selected-bg)' : 'var(--surface-subtle)', color: scheduledMatchSetup.tossWinnerTeamId === team?.id ? 'var(--selected-text)' : 'var(--text-primary)' }}>
                          {team?.name || `Team ${side}`}
                        </button>
                      ))}
                    </div>
                  </section>
                  <section>
                    <h4 style={{ margin: '0 0 10px', color: 'var(--text-primary)' }}>Toss decision</h4>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                      {['Bat', 'Bowl'].map(decision => <button key={decision} type="button" aria-pressed={scheduledMatchSetup.tossDecision === decision} onClick={() => setScheduledMatchSetup(current => ({ ...current, tossDecision: decision }))} style={{ padding: '12px 8px', borderRadius: 9, border: `1px solid ${scheduledMatchSetup.tossDecision === decision ? 'var(--primary)' : 'var(--border-subtle)'}`, background: scheduledMatchSetup.tossDecision === decision ? 'var(--selected-bg)' : 'var(--surface-subtle)', color: scheduledMatchSetup.tossDecision === decision ? 'var(--selected-text)' : 'var(--text-primary)' }}>Choose to {decision}</button>)}
                    </div>
                  </section>
                </>
              )}
              {scheduledMatchError && <p role="alert" style={{ margin: 0, color: '#EF4444', fontSize: '0.85rem' }}>{scheduledMatchError}</p>}
              <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
                {scheduledMatchSetup.step === 'xi' ? (
                  <>
                    <button type="button" onClick={() => setScheduledMatchSetup(null)} style={{ flex: 1, padding: 12, borderRadius: 9, border: '1px solid var(--border-subtle)', background: 'var(--bg-surface-muted)', color: 'var(--text-primary)' }}>Cancel</button>
                    <button type="button" disabled={scheduledMatchSetup.selectedXI.A.length < 2 || scheduledMatchSetup.selectedXI.B.length < 2} onClick={() => { setScheduledMatchError(''); setScheduledMatchSetup(current => ({ ...current, step: 'toss' })); }} style={{ flex: 1, padding: 12, borderRadius: 9, border: 0, background: '#39FF14', color: '#111827', fontWeight: 700 }}>Continue to Toss</button>
                  </>
                ) : (
                  <>
                    <button type="button" onClick={() => { setScheduledMatchError(''); setScheduledMatchSetup(current => ({ ...current, step: 'xi' })); }} style={{ flex: 1, padding: 12, borderRadius: 9, border: '1px solid var(--border-subtle)', background: 'var(--bg-surface-muted)', color: 'var(--text-primary)' }}>Back</button>
                    <button type="button" disabled={scheduledMatchSetup.saving || !scheduledMatchSetup.tossWinnerTeamId || !scheduledMatchSetup.tossDecision} onClick={startScheduledMatch} style={{ flex: 1, padding: 12, borderRadius: 9, border: 0, background: '#39FF14', color: '#111827', fontWeight: 700 }}>{scheduledMatchSetup.saving ? 'Starting…' : 'Start Match'}</button>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 3. LEADERBOARDS MODAL */}
      {activeModal === 'leaderboards' && (
        <div className="side-modal-overlay" onClick={() => setActiveModal(null)}>
          <div className="side-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="side-modal-header">
              <h3>Street Scorer Leaderboards</h3>
              <button className="side-modal-close" onClick={() => setActiveModal(null)}>Close</button>
            </div>
            <div className="side-modal-body">
              <div role="tablist" aria-label="Leaderboard category" style={{ display: 'flex', gap: 8, overflowX: 'auto', padding: '2px 0', flexShrink: 0 }}>
                {[
                  { key: 'bat', label: 'Bat' },
                  { key: 'bowl', label: 'Bowl' },
                  { key: 'field', label: 'Field' },
                  { key: 'mvp', label: 'MVP' }
                ].map(tab => <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={activeLeaderboardTab === tab.key}
                  onClick={() => setActiveLeaderboardTab(tab.key)}
                  style={{ flex: '1 0 auto', minWidth: 64, padding: '10px 14px', borderRadius: 28, border: activeLeaderboardTab === tab.key ? '1px solid var(--primary)' : '1px solid var(--border-subtle)', background: activeLeaderboardTab === tab.key ? 'var(--selected-bg)' : 'var(--surface-subtle)', color: activeLeaderboardTab === tab.key ? 'var(--selected-text)' : 'var(--text-primary)', fontWeight: 700, cursor: 'pointer' }}
                >{tab.label}</button>)}
              </div>
              <div>
                <label htmlFor="leaderboard-city" style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: 6 }}>Rank players by city</label>
                <select id="leaderboard-city" value={leaderboardCity} onChange={event => setLeaderboardCity(event.target.value)} style={{ width: '100%', padding: '10px 12px', borderRadius: 8, color: 'var(--text-primary)', background: 'var(--surface-subtle)', border: '1px solid var(--border-subtle)' }}>
                  <option value="all">All cities</option>
                  {leaderboardData.cities.map(city => <option key={city} value={city}>{city}</option>)}
                </select>
              </div>
              {leaderboardData.loading ? <div style={{ color: '#94a3b8', textAlign: 'center', padding: 18 }}>Loading player rankings...</div> : (() => {
                const visibleRows = rows => rows.filter(row => (leaderboardCity === 'all' || (row.city && row.city.toLocaleLowerCase() === leaderboardCity.toLocaleLowerCase()))).slice(0, 10);
                const renderRows = (rows, statKey, suffix, color) => {
                  const filtered = visibleRows(rows);
                  if (!filtered.length) return <div style={{ color: '#94a3b8', fontSize: '0.82rem', padding: '8px 0 14px' }}>No players with completed-match stats are available for this city yet.</div>;
                  return filtered.map((player, index) => <div className="stat-rank-item" key={`${statKey}-${player.id}`}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div className={`stat-rank-badge ${index === 0 ? 'gold' : index === 1 ? 'silver' : ''}`}>{index + 1}</div>
                      <div><div style={{ fontWeight: 'bold', fontSize: '0.9rem' }}>{player.name}</div><div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>{player.city || 'City not set'}</div></div>
                    </div>
                    <div style={{ fontWeight: 'bold', color, fontSize: '1.05rem' }}>{player[statKey]} {suffix}</div>
                  </div>);
                };
                if (activeLeaderboardTab === 'field') return <div style={{ color: '#94a3b8', fontSize: '0.85rem', padding: '12px 0' }}>Fielding stats are not recorded in match data yet.</div>;
                const config = {
                  bat: { title: 'Top Run Scorers', rows: leaderboardData.runScorers, stat: 'runs', suffix: 'Runs', color: '#f59e0b' },
                  bowl: { title: 'Top Wicket Takers', rows: leaderboardData.wicketTakers, stat: 'wickets', suffix: 'Wkts', color: '#a855f7' },
                  mvp: { title: 'Most Valuable Players', rows: leaderboardData.mvps || [], stat: 'mvpScore', suffix: 'Pts', color: '#0f9f92' }
                }[activeLeaderboardTab];
                return <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ fontSize: '0.8rem', fontWeight: 'bold', color: config.color, textTransform: 'uppercase' }}>{config.title}</div>
                  {renderRows(config.rows, config.stat, config.suffix, config.color)}
                </div>;
              })()}
            </div>
          </div>
        </div>
      )}

      {/* 4. AWARDS & ACHIEVEMENTS MODAL */}
      {activeModal === 'achievements' && (
        <div className="side-modal-overlay" onClick={() => setActiveModal(null)}>
          <div className="side-modal-card" onClick={event => event.stopPropagation()}>
            <div className="side-modal-header">
              <h3>Awards & Achievements</h3>
              <button className="side-modal-close" onClick={() => setActiveModal(null)}>Close</button>
            </div>
            <div className="side-modal-body">
              {achievementData.loading ? (
                <div className="achievements-empty-state">Loading achievements...</div>
              ) : achievementData.groups.length === 0 ? (
                <div className="achievements-empty-state">Complete your player profile and play completed matches to track achievements.</div>
              ) : achievementData.groups.map(group => (
                <section key={group.name} className="achievements-group">
                  <h4 className="achievements-group-heading">
                    <AchievementCategoryIcon groupName={group.name} />
                    <span>{group.name}</span>
                  </h4>
                  <div className="achievements-list">
                    {group.achievements.map(item => {
                      const isOpen = openedAchievementId === item.id;
                      return <div key={item.id} className={`achievement-card ${item.unlocked ? 'is-unlocked' : 'is-locked'}`}>
                        <button type="button" disabled={!item.unlocked} onClick={() => setOpenedAchievementId(isOpen ? null : item.id)} aria-expanded={item.unlocked ? isOpen : undefined} className="achievement-card-trigger">
                          <AchievementBadgeIcon achievementId={item.id} unlocked={item.unlocked} />
                          <span className="achievement-card-meta">
                            <strong className="achievement-card-title">{item.title}</strong>
                            <small className="achievement-card-status">{item.unlocked ? 'UNLOCKED' : 'LOCKED'}</small>
                          </span>
                          <AchievementTrailingIcon unlocked={item.unlocked} isOpen={isOpen} />
                        </button>
                        {isOpen && item.unlocked && <div className="achievement-card-details">
                          <div>{item.description}</div>
                          {item.result && <strong className="achievement-card-result">{item.result}</strong>}
                        </div>}
                      </div>;
                    })}
                  </div>
                </section>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 5. GROUNDS & VENUES MODAL */}
      {activeModal === 'grounds' && (
        <div className="side-modal-overlay" onClick={() => setActiveModal(null)}>
          <div className="side-modal-card" onClick={event => event.stopPropagation()}>
            <div className="side-modal-header">
              <h3>Grounds & Venues</h3>
              <button className="side-modal-close" onClick={() => setActiveModal(null)}>Close</button>
            </div>
            <div className="side-modal-body">
              <label htmlFor="ground-city-filter" style={{ display: 'block', fontSize: '.8rem', color: 'var(--text-secondary)', marginBottom: 6 }}>Show grounds in</label>
              <div style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
                <select id="ground-city-filter" value={groundCity} onChange={event => { setGroundCity(event.target.value); setOpenedGroundId(null); }} style={{ flex: 1, minWidth: 0, padding: 10, borderRadius: 8, color: 'var(--text-primary)', background: 'var(--surface-subtle)', border: '1px solid var(--border-subtle)' }}>
                  <option value="all">All cities</option>
                  {[...new Set([...groundsData.items.map(item => item.city), userProfile?.city].filter(Boolean))].sort((a, b) => a.localeCompare(b)).map(city => <option key={city} value={city}>{city}</option>)}
                </select>
                <button type="button" onClick={() => {
                  if (showAddGround) {
                    resetGroundEditor(userProfile?.city || (groundCity !== 'all' ? groundCity : ''));
                  } else {
                    setEditingGroundId(null);
                    setGroundForm({ name: '', village: '', city: userProfile?.city || (groundCity !== 'all' ? groundCity : ''), groundType: '', pitchType: '' });
                    setGroundImage('');
                    setGroundError('');
                    setShowAddGround(true);
                  }
                }} style={{ padding: '9px 12px', borderRadius: 8, border: 0, background: '#39FF14', color: '#111827', fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}>
                  {showAddGround ? 'Cancel' : 'Add Ground'}
                </button>
              </div>
              {showAddGround && <form onSubmit={handleAddGround} style={{ display: 'grid', gap: 8, padding: 12, marginBottom: 14, borderRadius: 10, background: 'var(--bg-surface-muted)', border: '1px solid var(--border-subtle)' }}>
                <input aria-label="Ground name" placeholder="Ground name *" value={groundForm.name} onChange={event => setGroundForm(current => ({ ...current, name: event.target.value }))} required style={groundInputStyle} />
                <input aria-label="Village" placeholder="Village *" value={groundForm.village} onChange={event => setGroundForm(current => ({ ...current, village: event.target.value }))} required style={groundInputStyle} />
                <input aria-label="City" placeholder="City *" value={groundForm.city} onChange={event => setGroundForm(current => ({ ...current, city: event.target.value }))} required style={groundInputStyle} />
                <label style={{ display: 'grid', gap: 6, color: 'var(--text-secondary)', fontSize: '.8rem' }}>
                  Ground type *
                  <select aria-label="Ground type" value={groundForm.groundType} onChange={event => setGroundForm(current => ({ ...current, groundType: event.target.value }))} required style={groundInputStyle}>
                    <option value="" disabled>Select ground type</option>
                    <option value="Turf">Turf</option>
                    <option value="Natural Grass">Natural Grass</option>
                  </select>
                </label>
                <label style={{ display: 'grid', gap: 6, color: 'var(--text-secondary)', fontSize: '.8rem' }}>
                  Pitch type *
                  <select aria-label="Pitch type" value={groundForm.pitchType} onChange={event => setGroundForm(current => ({ ...current, pitchType: event.target.value }))} required style={groundInputStyle}>
                    <option value="" disabled>Select pitch type</option>
                    <option value="Cement Pitch">Cement Pitch</option>
                    <option value="Matting Pitch">Matting Pitch</option>
                  </select>
                </label>
                <label style={{ display: 'grid', gap: 7, color: 'var(--text-secondary)', fontSize: '.8rem' }}>
                  Ground image (optional)
                  <input type="file" accept="image/*" aria-label="Choose ground image" onChange={async event => {
                    const file = event.target.files?.[0];
                    if (!file) return;
                    try {
                      setGroundImage(await compressGroundImage(file));
                      setGroundError('');
                    } catch (error) {
                      setGroundError(error.message || 'Could not load this image.');
                      event.target.value = '';
                    }
                  }} style={{ color: 'var(--text-secondary)', fontSize: '.8rem' }} />
                </label>
                {groundImage && <div style={{ position: 'relative' }}>
                  <img src={groundImage} alt="Ground preview" style={{ width: '100%', maxHeight: 180, objectFit: 'cover', borderRadius: 8 }} />
                  <button type="button" onClick={() => setGroundImage('')} style={{ marginTop: 5, padding: '5px 9px', borderRadius: 6, border: '1px solid var(--border-subtle)', background: 'var(--surface-subtle)', color: 'var(--text-primary)', cursor: 'pointer' }}>Remove image</button>
                </div>}
                {groundError && <div role="alert" style={{ color: '#EF4444', fontSize: '.8rem' }}>{groundError}</div>}
                <button type="submit" style={{ padding: 10, borderRadius: 8, border: 0, background: '#39FF14', color: '#111827', fontWeight: 700, cursor: 'pointer' }}>{editingGroundId ? 'Update Ground' : 'Save Ground'}</button>
              </form>}
              {groundsData.loading ? <div style={{ color: 'var(--text-secondary)', textAlign: 'center', padding: 18 }}>Loading grounds...</div> : (() => {
                const filteredGrounds = groundsData.items.filter(item => groundCity === 'all' || String(item.city || '').toLocaleLowerCase() === groundCity.toLocaleLowerCase());
                if (!filteredGrounds.length) return <div style={{ color: 'var(--text-secondary)', textAlign: 'center', padding: '24px 10px', fontSize: '.85rem' }}>No grounds saved for this city yet. Add a ground to get started.</div>;
                return <div style={{ display: 'grid', gap: 10 }}>{filteredGrounds.map(ground => {
                  const groundKey = ground.id || `${ground.name}|${ground.city}`;
                  const isOpen = openedGroundId === groundKey;
                  const canManage = canManageGround(ground);
                  if (!isOpen) {
                    return <button
                      key={groundKey}
                      type="button"
                      className="glass-card"
                      aria-expanded={false}
                      onClick={() => setOpenedGroundId(groundKey)}
                      style={{
                        width: '100%',
                        padding: '14px 16px',
                        textAlign: 'left',
                        fontFamily: 'inherit',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10
                      }}
                    >
                      <span style={{ minWidth: 0 }}>
                        <span style={{ display: 'block', fontWeight: 800, fontSize: '.95rem', color: 'var(--text-primary)' }}>{ground.name}</span>
                        {(ground.city || ground.village) && (
                          <span style={{ display: 'block', fontSize: '.78rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                            {[ground.village, ground.city].filter(Boolean).join(' · ')}
                          </span>
                        )}
                      </span>
                      <span aria-hidden="true" style={{ color: 'var(--text-secondary)', fontWeight: 700, fontSize: '1.1rem' }}>›</span>
                    </button>;
                  }
                  return <article key={groundKey} className="glass-card" style={{ padding: 12 }}>
                    <button
                      type="button"
                      aria-expanded={true}
                      onClick={() => setOpenedGroundId(null)}
                      style={{
                        width: '100%',
                        padding: 0,
                        border: 0,
                        background: 'transparent',
                        textAlign: 'left',
                        fontFamily: 'inherit',
                        cursor: 'pointer',
                        display: 'block'
                      }}
                    >
                      {ground.image && <img src={ground.image} alt={ground.name} loading="lazy" style={{ display: 'block', width: '100%', maxHeight: 200, objectFit: 'cover', borderRadius: 8, marginBottom: 10 }} />}
                      <div style={{ fontWeight: 800, fontSize: '1rem', color: 'var(--text-primary)' }}>{ground.name}</div>
                      {ground.village && <div style={{ color: 'var(--text-secondary)', fontSize: '.85rem', fontWeight: 500, marginTop: 4 }}>Village: {ground.village}</div>}
                      <div style={{ color: 'var(--selected-text)', fontSize: '.85rem', fontWeight: 700, marginTop: 4 }}>{ground.city}</div>
                      {ground.groundType && <div style={{ color: 'var(--text-secondary)', fontSize: '.8rem', fontWeight: 500, marginTop: 5 }}>Ground type: {ground.groundType}</div>}
                      {ground.pitchType && <div style={{ color: 'var(--text-secondary)', fontSize: '.8rem', fontWeight: 500, marginTop: 4 }}>Pitch type: {ground.pitchType}</div>}
                    </button>
                    {canManage && (
                      <div style={{ display: 'flex', gap: 8, marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--border-subtle)' }}>
                        <button
                          type="button"
                          onClick={() => handleEditGround(ground)}
                          style={{ flex: 1, padding: '8px 12px', borderRadius: 8, border: '1px solid var(--primary)', background: 'var(--selected-bg)', color: 'var(--selected-text)', fontWeight: 700, fontSize: '.85rem', cursor: 'pointer' }}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteGround(ground)}
                          style={{ flex: 1, padding: '8px 12px', borderRadius: 8, border: '1px solid rgba(239, 68, 68, 0.45)', background: 'var(--danger-surface)', color: '#EF4444', fontWeight: 700, fontSize: '.85rem', cursor: 'pointer' }}
                        >
                          Delete
                        </button>
                      </div>
                    )}
                  </article>;
                })}</div>;
              })()}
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
                  <div style={{ fontSize: '1.1rem', fontWeight: 'bold', color: 'var(--text-primary)' }}>184 / 2 (10.0 ov)</div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Mumbai Strikers vs Delhi Titans</div>
                </div>

                <div className="glass-card" style={{ padding: '12px' }}>
                  <div style={{ fontSize: '0.75rem', color: '#10B981', fontWeight: 'bold' }}>HIGHEST INDIVIDUAL SCORE</div>
                  <div style={{ fontSize: '1.1rem', fontWeight: 'bold', color: 'var(--text-primary)' }}>94* (32 balls)</div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Dhruv Patel • 9 Fours, 7 Sixes</div>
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
                  href={`mailto:${LEGAL_EMAIL}`}
                  style={{ textDecoration: 'none', color: 'inherit' }}
                  className="glass-card"
                >
                  <div style={{ padding: '14px', display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <span style={{ fontSize: '1.5rem' }}>✉️</span>
                    <div>
                      <div style={{ fontWeight: 'bold' }}>Email Support</div>
                      <div style={{ fontSize: '0.8rem', color: '#94a3b8' }}>{LEGAL_EMAIL}</div>
                    </div>
                  </div>
                </a>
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

      {(activeModal === 'about' || activeModal === 'rules' || activeModal === 'privacy' || activeModal === 'terms') && (
        <ModalErrorBoundary
          key={activeModal}
          onClose={() => {
            setLegalReturnModal(null);
            setActiveModal(null);
          }}
        >
          <Suspense
            fallback={(
              <div className="side-modal-overlay" onClick={() => setActiveModal(null)}>
                <div className="side-modal-card" onClick={(e) => e.stopPropagation()}>
                  <div className="side-modal-header">
                    <h3>Loading...</h3>
                    <button type="button" className="side-modal-close" onClick={() => setActiveModal(null)}>Close</button>
                  </div>
                  <div className="side-modal-body" style={{ textAlign: 'center', color: 'var(--text-secondary)' }}>
                    Loading section...
                  </div>
                </div>
              </div>
            )}
          >
            {activeModal === 'about' && (
              <AboutModal
                onClose={() => {
                  setLegalReturnModal(null);
                  setActiveModal(null);
                }}
                onOpenRules={() => {
                  setLegalReturnModal('about');
                  setActiveModal('rules');
                }}
                onOpenPrivacy={() => {
                  setLegalReturnModal('about');
                  setActiveModal('privacy');
                }}
                onOpenTerms={() => {
                  setLegalReturnModal('about');
                  setActiveModal('terms');
                }}
              />
            )}
            {activeModal === 'rules' && (
              <CricketRulesModal
                onBack={() => {
                  const target = legalReturnModal === 'about' ? 'about' : null;
                  setLegalReturnModal(null);
                  setActiveModal(target);
                }}
                onClose={() => {
                  setLegalReturnModal(null);
                  setActiveModal(null);
                }}
              />
            )}
            {activeModal === 'privacy' && (
              <PrivacyPolicyModal
                onBack={
                  legalReturnModal === 'about'
                    ? () => {
                        setLegalReturnModal(null);
                        setActiveModal('about');
                      }
                    : undefined
                }
                onClose={() => {
                  setLegalReturnModal(null);
                  setActiveModal(null);
                }}
              />
            )}
            {activeModal === 'terms' && (
              <TermsOfServiceModal
                onBack={
                  legalReturnModal === 'about'
                    ? () => {
                        setLegalReturnModal(null);
                        setActiveModal('about');
                      }
                    : undefined
                }
                onClose={() => {
                  setLegalReturnModal(null);
                  setActiveModal(null);
                }}
              />
            )}
          </Suspense>
        </ModalErrorBoundary>
      )}

      <ConfirmDialog
        isOpen={Boolean(groundPendingDelete)}
        title="Delete Ground"
        message={groundPendingDelete ? `Delete "${groundPendingDelete.name}"?` : ''}
        confirmLabel="Delete Ground"
        variant="destructive"
        isProcessing={isDeletingGround}
        onCancel={() => setGroundPendingDelete(null)}
        onConfirm={confirmDeleteGround}
      />

      <ConfirmDialog
        isOpen={Boolean(scheduleItemPendingDelete)}
        title="Delete Scheduled Match"
        message={scheduleItemPendingDelete ? `Remove "${scheduleItemPendingDelete.title}" from your match schedule?` : ''}
        confirmLabel="Delete Match"
        variant="destructive"
        isProcessing={isDeletingScheduleItem}
        onCancel={() => setScheduleItemPendingDelete(null)}
        onConfirm={confirmDeleteScheduleItem}
      />
    </>
  );
};
