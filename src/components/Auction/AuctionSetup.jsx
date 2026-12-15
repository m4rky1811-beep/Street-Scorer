import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from '../../firebase';
import { matchesDB, playersDB, teamsDB, tournamentsDB } from '../../utils/db';
import {
    extractMatchParticipantIds,
    fetchPublicMatches,
    fetchPublicPlayersByIds,
    fetchPublicTournaments
} from '../../utils/syncService';
import {
    fetchPublicPlayersPage,
    normalizeUsername,
    searchRegisteredPlayerByUsername
} from '../../utils/playerDirectory';
import { computeCareerStatsFromMatches } from '../../utils/playerStats';
import { generateId } from '../../utils/utils';
import { uploadImage } from '../../utils/uploadImage';
import { Button, Card, Input, TeamAvatar } from '../Common';
import { useBackHandler } from '../../utils/backNavigation';
import './AuctionSetup.css';

const PAGE_SIZE = 10;

const DEFAULT_PRICE_CATEGORIES = [
    { id: 'cat_premium', name: 'Premium', basePrice: 500 },
    { id: 'cat_regular', name: 'Regular', basePrice: 300 },
    { id: 'cat_standard', name: 'Standard', basePrice: 200 },
    { id: 'cat_entry', name: 'Entry', basePrice: 100 }
];

const parseValidPrice = (raw) => {
    if (raw === '' || raw === null || raw === undefined) return null;
    const num = Number(raw);
    if (!Number.isFinite(num) || num < 0) return null;
    return Math.round(num);
};

const resolvePlayerPricing = (player, categories) => {
    const category = player?.categoryId
        ? categories.find((c) => c.id === player.categoryId) || null
        : null;

    if (player?.priceOverride !== null && player?.priceOverride !== undefined && player?.priceOverride !== '') {
        const customNum = parseValidPrice(player.priceOverride);
        if (customNum !== null) {
            return {
                basePrice: customNum,
                isCustom: true,
                categoryName: category?.name || null,
                valid: true
            };
        }
        return {
            basePrice: null,
            isCustom: true,
            categoryName: category?.name || null,
            valid: false
        };
    }

    if (category) {
        const catNum = parseValidPrice(category.basePrice);
        if (catNum !== null) {
            return {
                basePrice: catNum,
                isCustom: false,
                categoryName: category.name,
                valid: true
            };
        }
    }

    return {
        basePrice: null,
        isCustom: false,
        categoryName: null,
        valid: false
    };
};

const getDirectoryErrorMessage = (err) => {
    const code = err?.code || '';
    const message = String(err?.message || '').toLowerCase();
    if (code === 'permission-denied' || message.includes('permission')) {
        return 'Full cloud directory listing is blocked until firestore.rules is deployed. Showing registered players found across public tournaments, matches & exact @username search.';
    }
    if (code === 'unavailable' || message.includes('network') || message.includes('offline')) {
        return 'Network unavailable. Showing cached registered players only.';
    }
    return 'Could not load full cloud directory. Showing cached registered players only.';
};

const isGenuineRegisteredPlayer = (player) => Boolean(
    player &&
    player.id &&
    (
        player.isPublicProfile === true ||
        Boolean(player.userUid) ||
        (player.username && String(player.username).trim().length > 0)
    )
);

const matchesPlayerQuery = (player, rawQuery) => {
    const cleaned = String(rawQuery || '').trim().replace(/^@+/, '').toLowerCase();
    if (!cleaned) return true;
    const tokens = cleaned.split(/\s+/).filter(Boolean);
    const haystack = [
        player?.name,
        player?.displayName,
        player?.username,
        player?.village,
        player?.city,
        player?.cityName,
        player?.area,
        player?.location,
        ...(Array.isArray(player?.searchLocations) ? player.searchLocations : [])
    ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
    return tokens.every((token) => haystack.includes(token));
};

const collectTeamPlayerIds = (teams = [], candidateIds, metaHintsById = null, fallbackLocation = '') => {
    (Array.isArray(teams) ? teams : []).forEach((team) => {
        (team?.memberPlayerIds || []).forEach((pid) => {
            if (!pid) return;
            candidateIds.add(pid);
            if (metaHintsById && fallbackLocation) {
                const prev = metaHintsById.get(pid) || { searchLocations: [] };
                if (!prev.searchLocations.includes(fallbackLocation)) {
                    prev.searchLocations.push(fallbackLocation);
                }
                metaHintsById.set(pid, prev);
            }
        });
        (team?.players || []).forEach((ref) => {
            const pid = typeof ref === 'string' ? ref : ref?.id || ref?.resolvedPlayer?.id;
            if (!pid) return;
            candidateIds.add(pid);
            if (metaHintsById) {
                const refObj = typeof ref === 'object' && ref ? ref : {};
                const prev = metaHintsById.get(pid) || { searchLocations: [] };
                const city = refObj.city || refObj.cityName || refObj.resolvedPlayer?.city || prev.city || null;
                const village = refObj.village || refObj.resolvedPlayer?.village || prev.village || null;
                const area = refObj.area || refObj.resolvedPlayer?.area || prev.area || null;
                const locs = [...prev.searchLocations];
                [city, village, area, fallbackLocation].forEach((loc) => {
                    const cleanLoc = String(loc || '').trim();
                    if (cleanLoc && !locs.includes(cleanLoc)) locs.push(cleanLoc);
                });
                metaHintsById.set(pid, {
                    ...prev,
                    ...(city ? { city } : {}),
                    ...(village ? { village } : {}),
                    ...(area ? { area } : {}),
                    searchLocations: locs
                });
            }
        });
    });
};

const loadRegisteredFallbackPlayers = async (prefix = '', isSignedIn = false) => {
    const [allLocalPlayers, allTeams, allLocalTournaments, allLocalMatches, publicTournaments, publicMatches, userDoc] = await Promise.all([
        playersDB.getAll().catch(() => []),
        teamsDB.getAll().catch(() => []),
        tournamentsDB.getAll().catch(() => []),
        matchesDB.getAll().catch(() => []),
        isSignedIn ? fetchPublicTournaments().catch(() => []) : Promise.resolve([]),
        isSignedIn ? fetchPublicMatches().catch(() => []) : Promise.resolve([]),
        isSignedIn && auth.currentUser?.uid
            ? getDoc(doc(db, 'users', auth.currentUser.uid)).catch(() => null)
            : Promise.resolve(null)
    ]);

    const byId = new Map();
    const candidateIds = new Set();
    const metaHintsById = new Map();

    const userData = userDoc?.exists?.() ? userDoc.data() : null;
    if (userData?.linkedPlayerId) {
        const lid = userData.linkedPlayerId;
        candidateIds.add(lid);
        metaHintsById.set(lid, {
            city: userData.city || null,
            village: userData.village || null,
            area: userData.area || null,
            searchLocations: [userData.city, userData.village, userData.area].filter(Boolean)
        });
    }

    (Array.isArray(allLocalPlayers) ? allLocalPlayers : []).forEach((p) => {
        if (!p?.id) return;
        candidateIds.add(p.id);
        const pCity = p.city || p.cityName || null;
        const pVillage = p.village || null;
        const pArea = p.area || null;
        if (pCity || pVillage || pArea) {
            const prev = metaHintsById.get(p.id) || { searchLocations: [] };
            metaHintsById.set(p.id, {
                city: prev.city || pCity,
                village: prev.village || pVillage,
                area: prev.area || pArea,
                searchLocations: Array.from(new Set([...(prev.searchLocations || []), pCity, pVillage, pArea].filter(Boolean)))
            });
        }
        if (isGenuineRegisteredPlayer(p)) {
            const hints = metaHintsById.get(p.id) || {};
            byId.set(p.id, {
                id: p.id,
                name: p.fullName || p.name || p.username || 'Player',
                displayName: p.fullName || p.name || p.username || 'Player',
                username: p.username || null,
                city: pCity || hints.city || null,
                village: pVillage || hints.village || null,
                area: pArea || hints.area || null,
                searchLocations: hints.searchLocations || [],
                profilePhotoUrl: p.profilePhotoUrl || p.photoUrl || null,
                isRegistered: true,
                isPublicProfile: Boolean(p.isPublicProfile),
                stats: p.stats || null
            });
        }
    });

    collectTeamPlayerIds(allTeams, candidateIds, metaHintsById);

    [...(Array.isArray(allLocalTournaments) ? allLocalTournaments : []), ...(Array.isArray(publicTournaments) ? publicTournaments : [])]
        .forEach((tour) => {
            const tourLoc = [tour?.groundLocation, tour?.venue, tour?.city, tour?.groundName].filter(Boolean).join(' ');
            collectTeamPlayerIds(tour?.teams, candidateIds, metaHintsById, tourLoc);
        });

    [...(Array.isArray(allLocalMatches) ? allLocalMatches : []), ...(Array.isArray(publicMatches) ? publicMatches : [])]
        .forEach((match) => {
            if (!match) return;
            const matchLoc = [match?.city, match?.groundLocation, match?.venue].filter(Boolean).join(' ');
            collectTeamPlayerIds([match.teamA, match.teamB].filter(Boolean), candidateIds, metaHintsById, matchLoc);
            extractMatchParticipantIds(match).forEach((pid) => {
                if (!pid) return;
                candidateIds.add(pid);
                if (matchLoc) {
                    const prev = metaHintsById.get(pid) || { searchLocations: [] };
                    if (!prev.searchLocations.includes(matchLoc)) {
                        prev.searchLocations.push(matchLoc);
                    }
                    metaHintsById.set(pid, prev);
                }
            });
        });

    if (isSignedIn && candidateIds.size > 0) {
        const idsToFetch = Array.from(candidateIds);
        const publicMap = await fetchPublicPlayersByIds(idsToFetch).catch(() => ({}));
        Object.values(publicMap || {}).forEach((pub) => {
            if (!pub?.id) return;
            const prev = byId.get(pub.id);
            const hints = metaHintsById.get(pub.id) || {};
            byId.set(pub.id, {
                ...(prev || {}),
                ...pub,
                city: pub.city || prev?.city || hints.city || null,
                village: pub.village || prev?.village || hints.village || null,
                area: pub.area || prev?.area || hints.area || null,
                searchLocations: Array.from(new Set([
                    ...(prev?.searchLocations || []),
                    ...(hints.searchLocations || []),
                    pub.city,
                    pub.village
                ].filter(Boolean))),
                isRegistered: true
            });
        });
    }

    const registeredList = Array.from(byId.values()).sort((a, b) =>
        String(a.name || '').localeCompare(String(b.name || ''))
    );
    return registeredList.filter((p) => matchesPlayerQuery(p, prefix));
};

const PRESET_TEAM_COLORS = [
    '#4f46e5', '#22c55e', '#ef4444', '#3b82f6', '#f59e0b', '#8b5cf6', '#ec4899', '#06b6d4'
];

export const AuctionSetup = ({
    onComplete,
    initialDraft = null,
    onSaveDraft = null,
    onDiscardDraft = null
}) => {
    const isDraftInit = initialDraft?.status === 'DRAFT';
    const [currentUser, setCurrentUser] = useState(() => auth.currentUser);
    const [mode, setMode] = useState(() => (isDraftInit ? (initialDraft.mode || 'new-tournament') : 'independent'));
    const [auctionName, setAuctionName] = useState(() => (isDraftInit ? (initialDraft.name || '') : ''));
    const [budget, setBudget] = useState(() => (isDraftInit ? (initialDraft.config?.startingBudget || 5000) : 5000));

    // New Tournament Auction details & empty team shells
    const [tournamentMeta, setTournamentMeta] = useState(() => (
        isDraftInit && initialDraft.tournamentMeta
            ? {
                name: initialDraft.tournamentMeta.name || '',
                organizerName: initialDraft.tournamentMeta.organizerName || '',
                season: initialDraft.tournamentMeta.season || '',
                groundName: initialDraft.tournamentMeta.groundName || '',
                groundLocation: initialDraft.tournamentMeta.groundLocation || ''
            }
            : { name: '', organizerName: '', season: '', groundName: '', groundLocation: '' }
    ));
    const [newTournamentTeams, setNewTournamentTeams] = useState(() => (
        isDraftInit && Array.isArray(initialDraft.teams) ? initialDraft.teams : []
    ));
    const [teamFormName, setTeamFormName] = useState('');
    const [teamFormPurse, setTeamFormPurse] = useState('');
    const [teamFormPin, setTeamFormPin] = useState('');
    const [teamFormColor, setTeamFormColor] = useState(PRESET_TEAM_COLORS[0]);
    const [teamFormLogoUrl, setTeamFormLogoUrl] = useState('');
    const [isUploadingLogo, setIsUploadingLogo] = useState(false);
    const [editingNewTeamId, setEditingNewTeamId] = useState(null);
    const [newTeamError, setNewTeamError] = useState('');
    const [draftSavedAt, setDraftSavedAt] = useState(() => (isDraftInit ? (initialDraft.updatedAt || Date.now()) : null));

    // Configurable price categories & pool pricing
    const [priceCategories, setPriceCategories] = useState(() => (
        isDraftInit && Array.isArray(initialDraft.config?.priceCategories) && initialDraft.config.priceCategories.length > 0
            ? initialDraft.config.priceCategories
            : DEFAULT_PRICE_CATEGORIES
    ));
    const [newCatName, setNewCatName] = useState('');
    const [newCatPrice, setNewCatPrice] = useState('');
    const [catError, setCatError] = useState('');
    const [editingCatId, setEditingCatId] = useState(null);
    const [editCatName, setEditCatName] = useState('');
    const [editCatPrice, setEditCatPrice] = useState('');

    // Bulk selection & individual override state
    const [bulkSelectedIds, setBulkSelectedIds] = useState(() => new Set());
    const [bulkCategoryId, setBulkCategoryId] = useState(() => (
        isDraftInit && Array.isArray(initialDraft.config?.priceCategories) && initialDraft.config.priceCategories.length > 0
            ? (initialDraft.config.priceCategories[0]?.id || '')
            : DEFAULT_PRICE_CATEGORIES[0].id
    ));
    const [editingOverrideId, setEditingOverrideId] = useState(null);
    const [overrideDraft, setOverrideDraft] = useState('');

    // Independent mode teams
    const [teamDraft, setTeamDraft] = useState('');
    const [customTeams, setCustomTeams] = useState([]);

    // Tournament-linked mode
    const [ownedTournaments, setOwnedTournaments] = useState([]);
    const [tournamentsLoading, setTournamentsLoading] = useState(false);
    const [selectedTournamentId, setSelectedTournamentId] = useState('');

    // Registered player pool & search
    const [searchQuery, setSearchQuery] = useState('');
    const [activePrefix, setActivePrefix] = useState('');
    const [directoryPlayers, setDirectoryPlayers] = useState([]);
    const [nextCursor, setNextCursor] = useState(null);
    const [hasMore, setHasMore] = useState(false);
    const [directoryLoading, setDirectoryLoading] = useState(false);
    const [loadingMore, setLoadingMore] = useState(false);
    const [directoryError, setDirectoryError] = useState('');
    const [directoryNotice, setDirectoryNotice] = useState('');

    // Selected auction pool
    const [selectedPlayers, setSelectedPlayers] = useState(() => (
        isDraftInit && Array.isArray(initialDraft.players) ? initialDraft.players : []
    ));

    // Optional manual/guest fallback
    const [showManualAdd, setShowManualAdd] = useState(false);
    const [manualNamesInput, setManualNamesInput] = useState('');

    // Career stats match cache
    const [allMatches, setAllMatches] = useState([]);
    const [error, setError] = useState('');

    const requestSeqRef = useRef(0);
    const hasMountedRef = useRef(false);

    // Auto-save New Tournament Auction draft to IndexedDB (auctionsDB)
    useEffect(() => {
        if (!hasMountedRef.current) {
            hasMountedRef.current = true;
            return undefined;
        }
        if (mode !== 'new-tournament' || !onSaveDraft) return undefined;

        const hasMeaningfulDraft = Boolean(
            tournamentMeta.name.trim() ||
            tournamentMeta.organizerName.trim() ||
            tournamentMeta.season.trim() ||
            tournamentMeta.groundName.trim() ||
            tournamentMeta.groundLocation.trim() ||
            newTournamentTeams.length > 0 ||
            selectedPlayers.length > 0 ||
            auctionName.trim()
        );
        if (!hasMeaningfulDraft) return undefined;

        const timer = setTimeout(() => {
            onSaveDraft({
                name: auctionName.trim(),
                mode: 'new-tournament',
                tournamentId: null,
                tournamentName: tournamentMeta.name.trim() || null,
                tournamentMeta,
                teams: newTournamentTeams,
                players: selectedPlayers,
                config: {
                    startingBudget: Number(budget) || 5000,
                    priceCategories
                }
            });
            setDraftSavedAt(Date.now());
        }, 500);

        return () => clearTimeout(timer);
    }, [
        mode,
        auctionName,
        budget,
        tournamentMeta,
        newTournamentTeams,
        priceCategories,
        selectedPlayers,
        onSaveDraft
    ]);

    const handleLogoFileChange = async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setNewTeamError('');
        setIsUploadingLogo(true);
        try {
            const url = await uploadImage(file, 'team-logos');
            setTeamFormLogoUrl(url || '');
        } catch (err) {
            setNewTeamError(err?.message || 'Could not upload team logo.');
        } finally {
            setIsUploadingLogo(false);
        }
    };

    const handleSaveNewTournamentTeam = () => {
        setNewTeamError('');
        const trimmedName = teamFormName.trim();
        if (!trimmedName) {
            setNewTeamError('Team name is required.');
            return;
        }
        const duplicate = newTournamentTeams.some(
            (t) => t.id !== editingNewTeamId && t.name.toLowerCase() === trimmedName.toLowerCase()
        );
        if (duplicate) {
            setNewTeamError(`A team named "${trimmedName}" already exists.`);
            return;
        }

        const resolvedPurse = teamFormPurse !== '' ? Number(teamFormPurse) : Number(budget);
        if (!Number.isFinite(resolvedPurse) || resolvedPurse <= 0) {
            setNewTeamError('Team purse must be greater than 0.');
            return;
        }

        if (editingNewTeamId) {
            setNewTournamentTeams((prev) => prev.map((t) => (
                t.id === editingNewTeamId
                    ? {
                        ...t,
                        name: trimmedName,
                        logoUrl: teamFormLogoUrl || '',
                        color: teamFormColor || PRESET_TEAM_COLORS[0],
                        purse: Math.round(resolvedPurse),
                        ownerPin: teamFormPin.trim()
                    }
                    : t
            )));
            setEditingNewTeamId(null);
        } else {
            const nextColor = teamFormColor || PRESET_TEAM_COLORS[newTournamentTeams.length % PRESET_TEAM_COLORS.length];
            setNewTournamentTeams((prev) => [
                ...prev,
                {
                    id: generateId(),
                    name: trimmedName,
                    logoUrl: teamFormLogoUrl || '',
                    color: nextColor,
                    purse: Math.round(resolvedPurse),
                    ownerPin: teamFormPin.trim(),
                    players: []
                }
            ]);
        }

        setTeamFormName('');
        setTeamFormPurse('');
        setTeamFormPin('');
        setTeamFormLogoUrl('');
        setTeamFormColor(PRESET_TEAM_COLORS[(newTournamentTeams.length + 1) % PRESET_TEAM_COLORS.length]);
    };

    const handleEditNewTournamentTeam = (team) => {
        setNewTeamError('');
        setEditingNewTeamId(team.id);
        setTeamFormName(team.name || '');
        setTeamFormPurse(String(team.purse ?? budget));
        setTeamFormPin(team.ownerPin || '');
        setTeamFormColor(team.color || PRESET_TEAM_COLORS[0]);
        setTeamFormLogoUrl(team.logoUrl || '');
    };

    const handleCancelEditNewTeam = () => {
        setEditingNewTeamId(null);
        setTeamFormName('');
        setTeamFormPurse('');
        setTeamFormPin('');
        setTeamFormLogoUrl('');
        setTeamFormColor(PRESET_TEAM_COLORS[0]);
        setNewTeamError('');
    };

    const handleRemoveNewTournamentTeam = (teamId) => {
        setNewTournamentTeams((prev) => prev.filter((t) => t.id !== teamId));
        if (editingNewTeamId === teamId) {
            handleCancelEditNewTeam();
        }
    };

    const handleDiscardTournamentDraft = async () => {
        setTournamentMeta({ name: '', organizerName: '', season: '', groundName: '', groundLocation: '' });
        setNewTournamentTeams([]);
        setSelectedPlayers([]);
        setPriceCategories(DEFAULT_PRICE_CATEGORIES);
        setBulkCategoryId(DEFAULT_PRICE_CATEGORIES[0].id);
        setBulkSelectedIds(new Set());
        setEditingOverrideId(null);
        setOverrideDraft('');
        setAuctionName('');
        setDraftSavedAt(null);
        setCurrentStep(0);
        setError('');
        handleCancelEditNewTeam();
        await onDiscardDraft?.();
    };

    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, (user) => {
            setCurrentUser(user);
        });
        return () => unsubscribe();
    }, []);

    // Load eligible matches once for real career stats calculation
    useEffect(() => {
        let active = true;
        const loadMatches = async () => {
            try {
                const localMatches = await matchesDB.getAll().catch(() => []);
                let publicMatches = [];
                try {
                    publicMatches = await fetchPublicMatches();
                } catch {
                    publicMatches = [];
                }

                const byId = new Map();
                [...(Array.isArray(publicMatches) ? publicMatches : []), ...(Array.isArray(localMatches) ? localMatches : [])]
                    .forEach((m) => {
                        if (m?.id) byId.set(m.id, m);
                    });

                if (active) {
                    setAllMatches(Array.from(byId.values()));
                }
            } catch {
                if (active) setAllMatches([]);
            }
        };
        loadMatches();
        return () => { active = false; };
    }, [currentUser]);

    // Load tournaments owned by the current user
    useEffect(() => {
        let active = true;
        const loadOwnedTournaments = async () => {
            if (!currentUser?.uid) {
                setOwnedTournaments([]);
                setSelectedTournamentId('');
                return;
            }
            setTournamentsLoading(true);
            try {
                const localTournaments = await tournamentsDB.getAll().catch(() => []);
                let publicTournaments = [];
                try {
                    publicTournaments = await fetchPublicTournaments();
                } catch {
                    publicTournaments = [];
                }

                const merged = new Map();
                [...(Array.isArray(publicTournaments) ? publicTournaments : []), ...(Array.isArray(localTournaments) ? localTournaments : [])]
                    .forEach((t) => {
                        if (t?.id && t.ownerUid === currentUser.uid) {
                            merged.set(t.id, t);
                        }
                    });

                const list = Array.from(merged.values()).sort(
                    (a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0)
                );

                if (active) {
                    setOwnedTournaments(list);
                    if (list.length > 0 && !merged.has(selectedTournamentId)) {
                        setSelectedTournamentId(list[0].id);
                    } else if (list.length === 0) {
                        setSelectedTournamentId('');
                    }
                }
            } finally {
                if (active) setTournamentsLoading(false);
            }
        };
        loadOwnedTournaments();
        return () => { active = false; };
    }, [currentUser, selectedTournamentId]);

    const loadDirectoryPage = useCallback(async ({ prefix = '', cursor = null, append = false } = {}) => {
        const seq = ++requestSeqRef.current;
        if (!currentUser?.uid) {
            setDirectoryLoading(true);
            const registeredLocal = await loadRegisteredFallbackPlayers(prefix, false);
            if (seq !== requestSeqRef.current) return;
            setDirectoryPlayers(registeredLocal);
            setNextCursor(null);
            setHasMore(false);
            setActivePrefix(prefix);
            setDirectoryError('');
            setDirectoryNotice('Sign in to search and browse all registered StreetScorer players.');
            setDirectoryLoading(false);
            return;
        }

        if (append) {
            setLoadingMore(true);
        } else {
            setDirectoryLoading(true);
        }
        setDirectoryError('');
        setDirectoryNotice('');

        try {
            const result = await fetchPublicPlayersPage({
                pageSize: PAGE_SIZE,
                cursor,
                prefix
            });

            if (seq !== requestSeqRef.current) return;

            let pagePlayers = result.players;
            const normalized = normalizeUsername(prefix);

            // Exact username + name/village/city fallback when usernameLower prefix scan yields no docs
            if (!append && pagePlayers.length === 0 && prefix.trim().length > 0) {
                try {
                    if (normalized.length >= 3) {
                        const exact = await searchRegisteredPlayerByUsername(normalized);
                        if (seq !== requestSeqRef.current) return;
                        const exactPlayer = exact?.found ? exact.player : (exact?.id ? exact : null);
                        if (exactPlayer?.id) {
                            pagePlayers = [exactPlayer];
                        }
                    }
                    if (pagePlayers.length === 0) {
                        const fallbackMatches = await loadRegisteredFallbackPlayers(prefix, true);
                        if (seq !== requestSeqRef.current) return;
                        pagePlayers = fallbackMatches;
                    }
                } catch {
                    // Ignore fallback errors if primary page succeeded
                }
            }

            if (append) {
                setDirectoryPlayers((prev) => {
                    const seen = new Set(prev.map((p) => p.id));
                    const next = [...prev];
                    pagePlayers.forEach((p) => {
                        if (!seen.has(p.id)) {
                            seen.add(p.id);
                            next.push(p);
                        }
                    });
                    return next;
                });
            } else {
                setDirectoryPlayers(pagePlayers);
            }

            setNextCursor(result.nextCursor);
            setHasMore(result.hasMore);
            setActivePrefix(prefix);
        } catch (err) {
            if (seq !== requestSeqRef.current) return;
            const normalized = normalizeUsername(prefix);
            const fallbackPlayers = [];
            const seenFallback = new Set();

            if (!append && normalized.length >= 3) {
                try {
                    const exact = await searchRegisteredPlayerByUsername(normalized);
                    if (seq !== requestSeqRef.current) return;
                    const exactPlayer = exact?.found ? exact.player : (exact?.id ? exact : null);
                    if (exactPlayer?.id) {
                        seenFallback.add(exactPlayer.id);
                        fallbackPlayers.push(exactPlayer);
                    }
                } catch {
                    // Ignore exact username lookup error during fallback
                }
            }

            const registeredFallback = await loadRegisteredFallbackPlayers(prefix, true);
            if (seq !== requestSeqRef.current) return;
            registeredFallback.forEach((p) => {
                if (!seenFallback.has(p.id)) {
                    seenFallback.add(p.id);
                    fallbackPlayers.push(p);
                }
            });

            if (!append) {
                setDirectoryPlayers(fallbackPlayers);
                setNextCursor(null);
                setHasMore(false);
                setActivePrefix(prefix);
            }

            const msg = getDirectoryErrorMessage(err);
            if (fallbackPlayers.length > 0) {
                setDirectoryError('');
                setDirectoryNotice(msg);
            } else {
                setDirectoryNotice('');
                setDirectoryError(msg);
            }
        } finally {
            if (seq === requestSeqRef.current) {
                setDirectoryLoading(false);
                setLoadingMore(false);
            }
        }
    }, [currentUser]);

    // Debounced search & initial directory load
    useEffect(() => {
        const timer = setTimeout(() => {
            loadDirectoryPage({ prefix: searchQuery, cursor: null, append: false });
        }, 280);
        return () => clearTimeout(timer);
    }, [searchQuery, loadDirectoryPage]);

    const selectedPlayerIds = useMemo(
        () => new Set(selectedPlayers.map((p) => p.id)),
        [selectedPlayers]
    );

    const playerStatsMap = useMemo(() => {
        const map = new Map();
        const idsToCompute = new Set();
        directoryPlayers.forEach((p) => p?.id && idsToCompute.add(p.id));
        selectedPlayers.forEach((p) => p?.id && p.isRegistered && idsToCompute.add(p.id));

        idsToCompute.forEach((playerId) => {
            const { stats } = computeCareerStatsFromMatches(allMatches, playerId);
            map.set(playerId, {
                matches: stats.matches || 0,
                runs: stats.batting?.runs || 0,
                wickets: stats.bowling?.wickets || 0
            });
        });
        return map;
    }, [allMatches, directoryPlayers, selectedPlayers]);

    const selectedTournament = useMemo(
        () => ownedTournaments.find((t) => t.id === selectedTournamentId) || null,
        [ownedTournaments, selectedTournamentId]
    );

    const tournamentTeams = useMemo(() => {
        if (!selectedTournament || !Array.isArray(selectedTournament.teams)) return [];
        return selectedTournament.teams
            .filter((t) => t && t.name)
            .map((t) => ({
                id: t.id,
                name: String(t.name).trim(),
                logoUrl: t.logoUrl || null,
                color: t.color || null
            }));
    }, [selectedTournament]);

    const handleAddCustomTeams = () => {
        const parsed = teamDraft
            .split(/,|\n/)
            .map((name) => name.trim())
            .filter(Boolean);
        if (parsed.length === 0) return;

        setCustomTeams((prev) => {
            const existingNames = new Set(prev.map((t) => t.toLowerCase()));
            const next = [...prev];
            parsed.forEach((name) => {
                if (!existingNames.has(name.toLowerCase())) {
                    existingNames.add(name.toLowerCase());
                    next.push(name);
                }
            });
            return next;
        });
        setTeamDraft('');
    };

    const handleRemoveCustomTeam = (teamName) => {
        setCustomTeams((prev) => prev.filter((t) => t !== teamName));
    };

    const handleToggleRegisteredPlayer = (player) => {
        if (!player?.id) return;
        const alreadySelected = selectedPlayers.some((p) => p.id === player.id);
        if (alreadySelected) {
            setSelectedPlayers((prev) => prev.filter((p) => p.id !== player.id));
            setBulkSelectedIds((prev) => {
                if (!prev.has(player.id)) return prev;
                const next = new Set(prev);
                next.delete(player.id);
                return next;
            });
            return;
        }
        setSelectedPlayers((prev) => [
            ...prev,
            {
                id: player.id,
                name: player.name || player.displayName || player.username || 'Player',
                username: player.username || null,
                profilePhotoUrl: player.profilePhotoUrl || null,
                isRegistered: true,
                categoryId: null,
                priceOverride: null
            }
        ]);
    };

    const handleRemoveSelectedPlayer = (playerId) => {
        setSelectedPlayers((prev) => prev.filter((p) => p.id !== playerId));
        setBulkSelectedIds((prev) => {
            if (!prev.has(playerId)) return prev;
            const next = new Set(prev);
            next.delete(playerId);
            return next;
        });
        if (editingOverrideId === playerId) {
            setEditingOverrideId(null);
            setOverrideDraft('');
        }
    };

    const handleAddManualPlayers = () => {
        const names = manualNamesInput
            .split(/,|\n/)
            .map((n) => n.trim())
            .filter(Boolean);
        if (names.length === 0) return;

        setSelectedPlayers((prev) => {
            const existingManualNames = new Set(
                prev.filter((p) => !p.isRegistered).map((p) => p.name.toLowerCase())
            );
            const next = [...prev];
            names.forEach((name) => {
                if (!existingManualNames.has(name.toLowerCase())) {
                    existingManualNames.add(name.toLowerCase());
                    next.push({
                        id: `manual_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
                        name,
                        username: null,
                        profilePhotoUrl: null,
                        isRegistered: false,
                        categoryId: null,
                        priceOverride: null
                    });
                }
            });
            return next;
        });
        setManualNamesInput('');
    };

    // Category management
    const handleAddCategory = () => {
        setCatError('');
        const trimmedName = newCatName.trim();
        const validPrice = parseValidPrice(newCatPrice);
        if (!trimmedName) {
            setCatError('Enter a category name.');
            return;
        }
        if (priceCategories.some((c) => c.name.toLowerCase() === trimmedName.toLowerCase())) {
            setCatError(`Category "${trimmedName}" already exists.`);
            return;
        }
        if (validPrice === null) {
            setCatError('Enter a valid non-negative base price (0 or more).');
            return;
        }

        const newCat = {
            id: `cat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            name: trimmedName,
            basePrice: validPrice
        };
        setPriceCategories((prev) => [...prev, newCat]);
        if (!bulkCategoryId) setBulkCategoryId(newCat.id);
        setNewCatName('');
        setNewCatPrice('');
    };

    const handleStartEditCategory = (cat) => {
        setCatError('');
        setEditingCatId(cat.id);
        setEditCatName(cat.name);
        setEditCatPrice(String(cat.basePrice));
    };

    const handleSaveEditCategory = () => {
        setCatError('');
        const trimmedName = editCatName.trim();
        const validPrice = parseValidPrice(editCatPrice);
        if (!trimmedName) {
            setCatError('Category name cannot be empty.');
            return;
        }
        if (priceCategories.some((c) => c.id !== editingCatId && c.name.toLowerCase() === trimmedName.toLowerCase())) {
            setCatError(`Category "${trimmedName}" already exists.`);
            return;
        }
        if (validPrice === null) {
            setCatError('Enter a valid non-negative base price (0 or more).');
            return;
        }

        setPriceCategories((prev) => prev.map((c) => (
            c.id === editingCatId
                ? { ...c, name: trimmedName, basePrice: validPrice }
                : c
        )));
        setEditingCatId(null);
        setEditCatName('');
        setEditCatPrice('');
    };

    const handleRemoveCategory = (catId) => {
        setCatError('');
        setPriceCategories((prev) => {
            const remaining = prev.filter((c) => c.id !== catId);
            if (bulkCategoryId === catId) {
                setBulkCategoryId(remaining[0]?.id || '');
            }
            return remaining;
        });
        setSelectedPlayers((prev) => prev.map((p) => (
            p.categoryId === catId ? { ...p, categoryId: null } : p
        )));
        if (editingCatId === catId) {
            setEditingCatId(null);
        }
    };

    // Bulk & individual player pricing
    const toggleBulkPlayer = (playerId) => {
        setBulkSelectedIds((prev) => {
            const next = new Set(prev);
            if (next.has(playerId)) next.delete(playerId);
            else next.add(playerId);
            return next;
        });
    };

    const handleAssignBulkCategory = () => {
        if (bulkSelectedIds.size === 0 || !bulkCategoryId) return;
        setSelectedPlayers((prev) => prev.map((p) => (
            bulkSelectedIds.has(p.id)
                ? { ...p, categoryId: bulkCategoryId, priceOverride: null }
                : p
        )));
        setBulkSelectedIds(new Set());
        setError('');
    };

    const handleAssignPlayerCategory = (playerId, categoryId) => {
        setSelectedPlayers((prev) => prev.map((p) => (
            p.id === playerId
                ? { ...p, categoryId: categoryId || null, priceOverride: null }
                : p
        )));
        if (editingOverrideId === playerId) {
            setEditingOverrideId(null);
            setOverrideDraft('');
        }
        setError('');
    };

    const handleStartOverride = (player, currentResolvedPrice) => {
        setEditingOverrideId(player.id);
        setOverrideDraft(
            currentResolvedPrice !== null && currentResolvedPrice !== undefined
                ? String(currentResolvedPrice)
                : ''
        );
    };

    const handleSaveOverride = (playerId) => {
        const validPrice = parseValidPrice(overrideDraft);
        if (validPrice === null) {
            setError('Custom base price must be a valid non-negative number.');
            return;
        }
        setSelectedPlayers((prev) => prev.map((p) => (
            p.id === playerId ? { ...p, priceOverride: validPrice } : p
        )));
        setEditingOverrideId(null);
        setOverrideDraft('');
        setError('');
    };

    const handleClearOverride = (playerId) => {
        setSelectedPlayers((prev) => prev.map((p) => (
            p.id === playerId ? { ...p, priceOverride: null } : p
        )));
        if (editingOverrideId === playerId) {
            setEditingOverrideId(null);
            setOverrideDraft('');
        }
    };

    const unassignedPlayers = useMemo(
        () => selectedPlayers.filter((p) => !resolvePlayerPricing(p, priceCategories).valid),
        [selectedPlayers, priceCategories]
    );

    const [currentStep, setCurrentStep] = useState(0);

    const isIndependentMode = mode === 'independent';
    const wizardSteps = useMemo(() => (
        isIndependentMode
            ? ['Teams & Basics', 'Player Pool', 'Pricing', 'Review & Start']
            : ['Tournament Details', 'Teams', 'Player Pool', 'Pricing', 'Review & Start']
    ), [isIndependentMode]);
    const totalSteps = wizardSteps.length;
    const safeStep = Math.min(currentStep, totalSteps - 1);
    const isFirstStep = safeStep === 0;
    const isLastStep = safeStep === totalSteps - 1;
    const playerPoolStepIndex = isIndependentMode ? 1 : 2;
    const pricingStepIndex = isIndependentMode ? 2 : 3;

    const handleModeChange = (nextMode) => {
        if (nextMode === mode) return;
        setMode(nextMode);
        setCurrentStep(0);
        setError('');
    };

    const handleBackStep = () => {
        setError('');
        setCurrentStep((prev) => Math.max(0, prev - 1));
    };

    useBackHandler(!isFirstStep, () => {
        handleBackStep();
        return true;
    });

    const mergePendingIndependentTeams = () => {
        const pendingDraft = teamDraft
            .split(/,|\n/)
            .map((t) => t.trim())
            .filter(Boolean);
        const mergedNames = [...customTeams];
        const seen = new Set(mergedNames.map((t) => t.toLowerCase()));
        pendingDraft.forEach((name) => {
            if (!seen.has(name.toLowerCase())) {
                seen.add(name.toLowerCase());
                mergedNames.push(name);
            }
        });
        if (pendingDraft.length > 0) {
            setCustomTeams(mergedNames);
            setTeamDraft('');
        }
        return mergedNames;
    };

    const handleNextStep = () => {
        setError('');
        const numericBudget = Number(budget);

        if (safeStep === 0) {
            if (!Number.isFinite(numericBudget) || numericBudget <= 0) {
                setError('Starting team budget must be greater than 0.');
                return;
            }
            if (isIndependentMode) {
                const mergedNames = mergePendingIndependentTeams();
                if (mergedNames.length < 2) {
                    setError('Please add at least 2 teams.');
                    return;
                }
            } else if (mode === 'new-tournament') {
                if (!tournamentMeta.name.trim()) {
                    setError('Please enter a tournament name.');
                    return;
                }
            } else if (mode === 'tournament') {
                if (!selectedTournament) {
                    setError('Please select a tournament you own.');
                    return;
                }
            }
        } else if (!isIndependentMode && safeStep === 1) {
            if (mode === 'new-tournament') {
                if (newTournamentTeams.length < 2) {
                    setError('Please create at least 2 teams for the tournament auction.');
                    return;
                }
                const invalidTeam = newTournamentTeams.find(
                    (t) => !t?.name?.trim() || !Number.isFinite(Number(t.purse)) || Number(t.purse) <= 0
                );
                if (invalidTeam) {
                    setError('Every tournament team must have a valid name and purse greater than 0.');
                    return;
                }
            } else if (mode === 'tournament' && tournamentTeams.length < 2) {
                setError('Selected tournament must have at least 2 teams.');
                return;
            }
        } else if (safeStep === playerPoolStepIndex) {
            if (selectedPlayers.length < 1) {
                setError('Please add at least 1 player to the auction pool.');
                return;
            }
        } else if (safeStep === pricingStepIndex) {
            const invalidCategories = priceCategories.filter(
                (c) => !String(c.name || '').trim() || parseValidPrice(c.basePrice) === null
            );
            if (invalidCategories.length > 0) {
                setError('All price categories must have a valid name and non-negative price.');
                return;
            }
            const missing = [];
            const nonPositive = [];
            for (const player of selectedPlayers) {
                const pricing = resolvePlayerPricing(player, priceCategories);
                if (!pricing.valid) {
                    missing.push(player.name);
                } else if (mode === 'new-tournament' && pricing.basePrice <= 0) {
                    nonPositive.push(player.name);
                }
            }
            if (missing.length > 0) {
                const previewNames = missing.slice(0, 3).join(', ');
                const suffix = missing.length > 3 ? ` +${missing.length - 3} more` : '';
                setError(
                    `Assign a valid base price to all players before continuing (${missing.length} unassigned: ${previewNames}${suffix}).`
                );
                return;
            }
            if (nonPositive.length > 0) {
                const previewNames = nonPositive.slice(0, 3).join(', ');
                const suffix = nonPositive.length > 3 ? ` +${nonPositive.length - 3} more` : '';
                setError(
                    `Every player in a Tournament Auction must have a positive base price greater than ₹0 (${previewNames}${suffix}).`
                );
                return;
            }
        }

        setCurrentStep((prev) => Math.min(totalSteps - 1, prev + 1));
    };

    const handleSubmit = (e) => {
        e.preventDefault();
        if (!isLastStep) {
            handleNextStep();
            return;
        }
        setError('');

        let teamsToSubmit = [];
        let resolvedTournamentMeta = null;
        if (mode === 'new-tournament') {
            if (!tournamentMeta.name.trim()) {
                setError('Please enter a tournament name.');
                return;
            }
            if (newTournamentTeams.length < 2) {
                setError('Please create at least 2 teams for the tournament auction.');
                return;
            }
            const invalidTeam = newTournamentTeams.find(
                (t) => !t?.name?.trim() || !Number.isFinite(Number(t.purse)) || Number(t.purse) <= 0
            );
            if (invalidTeam) {
                setError('Every tournament team must have a valid name and purse greater than 0.');
                return;
            }
            teamsToSubmit = newTournamentTeams;
            resolvedTournamentMeta = {
                name: tournamentMeta.name.trim(),
                organizerName: tournamentMeta.organizerName.trim(),
                season: tournamentMeta.season.trim(),
                groundName: tournamentMeta.groundName.trim(),
                groundLocation: tournamentMeta.groundLocation.trim()
            };
        } else if (mode === 'tournament') {
            if (!selectedTournament) {
                setError('Please select a tournament you own.');
                return;
            }
            if (tournamentTeams.length < 2) {
                setError('Selected tournament must have at least 2 teams.');
                return;
            }
            teamsToSubmit = tournamentTeams;
        } else {
            const pendingDraft = teamDraft
                .split(/,|\n/)
                .map((t) => t.trim())
                .filter(Boolean);
            const mergedNames = [...customTeams];
            const seen = new Set(mergedNames.map((t) => t.toLowerCase()));
            pendingDraft.forEach((name) => {
                if (!seen.has(name.toLowerCase())) {
                    seen.add(name.toLowerCase());
                    mergedNames.push(name);
                }
            });
            if (mergedNames.length < 2) {
                setError('Please add at least 2 teams.');
                return;
            }
            teamsToSubmit = mergedNames;
        }

        if (selectedPlayers.length < 1) {
            setError('Please add at least 1 player to the auction pool.');
            return;
        }

        const numericBudget = Number(budget);
        if (!Number.isFinite(numericBudget) || numericBudget <= 0) {
            setError('Starting team budget must be greater than 0.');
            return;
        }

        const invalidCategories = priceCategories.filter(
            (c) => !String(c.name || '').trim() || parseValidPrice(c.basePrice) === null
        );
        if (invalidCategories.length > 0) {
            setError('All price categories must have a valid name and non-negative price.');
            return;
        }

        const missingPricePlayers = [];
        const nonPositivePlayers = [];
        const pricedPlayers = [];
        for (const player of selectedPlayers) {
            const pricing = resolvePlayerPricing(player, priceCategories);
            if (!pricing.valid) {
                missingPricePlayers.push(player.name);
            } else if (mode === 'new-tournament' && pricing.basePrice <= 0) {
                nonPositivePlayers.push(player.name);
            } else {
                pricedPlayers.push({
                    id: player.id,
                    name: player.name,
                    username: player.username || null,
                    profilePhotoUrl: player.profilePhotoUrl || null,
                    isRegistered: player.isRegistered !== false,
                    basePrice: pricing.basePrice,
                    priceCategory: pricing.categoryName || null,
                    isCustomPrice: pricing.isCustom
                });
            }
        }

        if (missingPricePlayers.length > 0) {
            const previewNames = missingPricePlayers.slice(0, 3).join(', ');
            const suffix = missingPricePlayers.length > 3 ? ` +${missingPricePlayers.length - 3} more` : '';
            setError(
                `Assign a valid base price to all players before starting (${missingPricePlayers.length} unassigned: ${previewNames}${suffix}).`
            );
            return;
        }

        if (nonPositivePlayers.length > 0) {
            const previewNames = nonPositivePlayers.slice(0, 3).join(', ');
            const suffix = nonPositivePlayers.length > 3 ? ` +${nonPositivePlayers.length - 3} more` : '';
            setError(
                `Every player in a Tournament Auction must have a positive base price greater than ₹0 (${previewNames}${suffix}).`
            );
            return;
        }

        onComplete({
            auctionName: auctionName.trim(),
            mode,
            tournamentId: mode === 'tournament' ? selectedTournament.id : null,
            tournamentName: mode === 'new-tournament'
                ? resolvedTournamentMeta.name
                : mode === 'tournament'
                    ? selectedTournament.name
                    : null,
            tournamentMeta: resolvedTournamentMeta,
            teams: teamsToSubmit,
            players: pricedPlayers,
            budget: numericBudget,
            priceCategories,
            basePrice: 0
        });
    };

    return (
        <form className="auction-setup-wrap" onSubmit={handleSubmit}>
            {/* Wizard Stepper Header */}
            <Card className="auction-wizard-header-card">
                <div className="auction-wizard-header-top">
                    <span className="auction-wizard-step-label">
                        Step {safeStep + 1} of {totalSteps} — {wizardSteps[safeStep]}
                    </span>
                    <span className="auction-count-pill">
                        {isIndependentMode ? 'Independent' : 'Tournament'}
                    </span>
                </div>
                <div className="auction-wizard-progress-dots" role="progressbar" aria-valuenow={safeStep + 1} aria-valuemin={1} aria-valuemax={totalSteps}>
                    {wizardSteps.map((label, idx) => (
                        <div
                            key={label}
                            className={`auction-wizard-dot ${idx === safeStep ? 'active' : idx < safeStep ? 'done' : ''}`}
                            title={label}
                        />
                    ))}
                </div>
            </Card>

            {safeStep === 0 && (
                <Card className="auction-setup-card">
                    <h2 className="auction-setup-title">Auction 2.0 Setup</h2>
                    <p className="auction-setup-subtitle">
                        Choose independent or tournament-linked mode to configure your auction.
                    </p>

                    {/* Mode Selection */}
                    <div className="auction-mode-tabs" role="tablist" aria-label="Auction mode">
                        <button
                            type="button"
                            role="tab"
                            aria-selected={mode === 'independent'}
                            className={`auction-mode-tab ${mode === 'independent' ? 'active' : ''}`}
                            onClick={() => handleModeChange('independent')}
                        >
                            <span className="auction-mode-tab-title">Independent Auction</span>
                            <span className="auction-mode-tab-desc">Create custom auction teams &amp; pick players</span>
                        </button>
                        <button
                            type="button"
                            role="tab"
                            aria-selected={mode === 'new-tournament' || mode === 'tournament'}
                            className={`auction-mode-tab ${(mode === 'new-tournament' || mode === 'tournament') ? 'active' : ''}`}
                            onClick={() => handleModeChange('new-tournament')}
                        >
                            <span className="auction-mode-tab-title">Tournament Auction</span>
                            <span className="auction-mode-tab-desc">Create a new tournament &amp; teams via auction</span>
                        </button>
                    </div>

                    {/* Auction Configuration */}
                    <Input
                        label="Auction Name (Optional)"
                        value={auctionName}
                        onChange={(e) => setAuctionName(e.target.value)}
                        placeholder={
                            mode === 'new-tournament' && tournamentMeta.name.trim()
                                ? `${tournamentMeta.name.trim()} Auction`
                                : mode === 'tournament' && selectedTournament
                                    ? `${selectedTournament.name} Auction`
                                    : 'e.g. StreetScorer Premier Auction'
                        }
                    />

                    <Input
                        label="Default Team Budget (Purse)"
                        type="number"
                        min="1"
                        value={budget}
                        onChange={(e) => setBudget(e.target.value)}
                        required
                    />
                </Card>
            )}

            {/* New Tournament Details (Step 1) */}
            {safeStep === 0 && mode === 'new-tournament' && (
                <Card className="auction-setup-card">
                    <div className="auction-section-header">
                        <h3 className="auction-section-title">Tournament Details</h3>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                            {draftSavedAt && (
                                <span className="auction-count-pill">Draft Saved</span>
                            )}
                            {(draftSavedAt || newTournamentTeams.length > 0 || tournamentMeta.name.trim()) && (
                                <button
                                    type="button"
                                    className="auction-player-action-btn remove"
                                    onClick={handleDiscardTournamentDraft}
                                >
                                    Discard Draft
                                </button>
                            )}
                        </div>
                    </div>

                    <Input
                        label="Tournament Name *"
                        value={tournamentMeta.name}
                        onChange={(e) => setTournamentMeta((prev) => ({ ...prev, name: e.target.value }))}
                        placeholder="e.g. StreetScorer Champions Cup"
                        required
                    />

                    <div className="auction-config-grid">
                        <Input
                            label="Organizer Name (Optional)"
                            value={tournamentMeta.organizerName}
                            onChange={(e) => setTournamentMeta((prev) => ({ ...prev, organizerName: e.target.value }))}
                            placeholder="Your name or club"
                        />
                        <Input
                            label="Season (Optional)"
                            value={tournamentMeta.season}
                            onChange={(e) => setTournamentMeta((prev) => ({ ...prev, season: e.target.value }))}
                            placeholder="e.g. 2026"
                        />
                    </div>

                    <div className="auction-config-grid">
                        <Input
                            label="Ground / Venue (Optional)"
                            value={tournamentMeta.groundName}
                            onChange={(e) => setTournamentMeta((prev) => ({ ...prev, groundName: e.target.value }))}
                            placeholder="e.g. Shivaji Park"
                        />
                        <Input
                            label="City / Location (Optional)"
                            value={tournamentMeta.groundLocation}
                            onChange={(e) => setTournamentMeta((prev) => ({ ...prev, groundLocation: e.target.value }))}
                            placeholder="e.g. Mumbai"
                        />
                    </div>

                    <div className="auction-manual-toggle" style={{ marginTop: '0.25rem' }}>
                        <button
                            type="button"
                            className="auction-manual-btn"
                            onClick={() => handleModeChange('tournament')}
                        >
                            Or link to an existing tournament you own
                        </button>
                    </div>
                </Card>
            )}

            {/* Existing Tournament Selection (Step 1 when mode === 'tournament') */}
            {safeStep === 0 && mode === 'tournament' && (
                <Card className="auction-setup-card">
                    <div className="auction-section-header">
                        <h3 className="auction-section-title">Select Existing Tournament</h3>
                    </div>

                    {!currentUser?.uid ? (
                        <div className="auction-state-box">
                            Sign in to load tournaments you own.
                        </div>
                    ) : tournamentsLoading ? (
                        <div className="auction-state-box">Loading your tournaments...</div>
                    ) : ownedTournaments.length === 0 ? (
                        <div className="auction-state-box">
                            No owned tournaments found. Create a tournament via auction instead.
                        </div>
                    ) : (
                        <select
                            className="auction-select"
                            value={selectedTournamentId}
                            onChange={(e) => setSelectedTournamentId(e.target.value)}
                            aria-label="Select Tournament"
                        >
                            {ownedTournaments.map((t) => (
                                <option key={t.id} value={t.id}>
                                    {t.name} ({Array.isArray(t.teams) ? t.teams.length : 0} teams)
                                </option>
                            ))}
                        </select>
                    )}

                    <div className="auction-manual-toggle" style={{ marginTop: '0.75rem' }}>
                        <button
                            type="button"
                            className="auction-manual-btn"
                            onClick={() => handleModeChange('new-tournament')}
                        >
                            ← Back to creating a new tournament via auction
                        </button>
                    </div>
                </Card>
            )}

            {/* Price Categories (Pricing Step) */}
            {safeStep === pricingStepIndex && (
            <Card className="auction-setup-card">
                <div className="auction-section-header">
                    <h3 className="auction-section-title">Price Categories</h3>
                    <span className="auction-count-pill">{priceCategories.length} Tiers</span>
                </div>

                {priceCategories.length === 0 ? (
                    <div className="auction-state-box">
                        No price categories configured. Add a category below or assign custom prices per player.
                    </div>
                ) : (
                    <div className="auction-cat-list">
                        {priceCategories.map((cat) => (
                            <div key={cat.id} className="auction-cat-row">
                                {editingCatId === cat.id ? (
                                    <div className="auction-cat-edit-row">
                                        <input
                                            type="text"
                                            className="auction-inline-input"
                                            value={editCatName}
                                            onChange={(e) => setEditCatName(e.target.value)}
                                            placeholder="Category name"
                                            aria-label="Category name"
                                        />
                                        <input
                                            type="number"
                                            min="0"
                                            className="auction-inline-input price"
                                            value={editCatPrice}
                                            onChange={(e) => setEditCatPrice(e.target.value)}
                                            placeholder="₹"
                                            aria-label="Category base price"
                                        />
                                        <button
                                            type="button"
                                            className="auction-player-action-btn add"
                                            onClick={handleSaveEditCategory}
                                        >
                                            Save
                                        </button>
                                        <button
                                            type="button"
                                            className="auction-player-action-btn"
                                            onClick={() => setEditingCatId(null)}
                                        >
                                            Cancel
                                        </button>
                                    </div>
                                ) : (
                                    <>
                                        <div className="auction-cat-info">
                                            <span className="auction-cat-name">{cat.name}</span>
                                            <span className="auction-cat-price">₹{cat.basePrice}</span>
                                        </div>
                                        <div className="auction-cat-actions">
                                            <button
                                                type="button"
                                                className="auction-player-action-btn"
                                                onClick={() => handleStartEditCategory(cat)}
                                            >
                                                Edit
                                            </button>
                                            <button
                                                type="button"
                                                className="auction-player-action-btn remove"
                                                onClick={() => handleRemoveCategory(cat.id)}
                                            >
                                                Remove
                                            </button>
                                        </div>
                                    </>
                                )}
                            </div>
                        ))}
                    </div>
                )}

                <div className="auction-cat-add-row">
                    <input
                        type="text"
                        className="auction-inline-input"
                        value={newCatName}
                        onChange={(e) => setNewCatName(e.target.value)}
                        placeholder="New category (e.g. Marquee)"
                        aria-label="New category name"
                    />
                    <input
                        type="number"
                        min="0"
                        className="auction-inline-input price"
                        value={newCatPrice}
                        onChange={(e) => setNewCatPrice(e.target.value)}
                        placeholder="Base ₹"
                        aria-label="New category base price"
                    />
                    <Button type="button" variant="secondary" onClick={handleAddCategory}>
                        + Add Tier
                    </Button>
                </div>
                {catError && <div className="auction-inline-error">{catError}</div>}
            </Card>
            )}

            {/* Teams Section (Independent Step 1 OR Tournament Step 2) */}
            {((isIndependentMode && safeStep === 0) || (!isIndependentMode && safeStep === 1)) && (
            <Card className="auction-setup-card">
                <div className="auction-section-header">
                    <h3 className="auction-section-title">
                        {mode === 'new-tournament'
                            ? 'Tournament Teams (Empty Rosters)'
                            : mode === 'tournament'
                                ? 'Tournament Teams'
                                : 'Auction Teams'}
                    </h3>
                    <span className="auction-count-pill">
                        {mode === 'new-tournament'
                            ? newTournamentTeams.length
                            : mode === 'tournament'
                                ? tournamentTeams.length
                                : customTeams.length} Teams
                    </span>
                </div>

                {mode === 'new-tournament' ? (
                    <>
                        <div className="auction-new-team-builder">
                            <div className="auction-new-team-preview">
                                <TeamAvatar
                                    name={teamFormName.trim() || 'Team'}
                                    logoUrl={teamFormLogoUrl}
                                    color={teamFormColor}
                                    size="44px"
                                    fontSize="1rem"
                                />
                                <div className="auction-config-grid" style={{ flex: 1 }}>
                                    <Input
                                        label="Team Name *"
                                        value={teamFormName}
                                        onChange={(e) => setTeamFormName(e.target.value)}
                                        placeholder="e.g. Mumbai Mavericks"
                                    />
                                    <Input
                                        label={`Team Purse (Default ₹${budget})`}
                                        type="number"
                                        min="1"
                                        value={teamFormPurse}
                                        onChange={(e) => setTeamFormPurse(e.target.value)}
                                        placeholder={String(budget)}
                                    />
                                    <Input
                                        label="Owner PIN (Optional)"
                                        value={teamFormPin}
                                        onChange={(e) => setTeamFormPin(e.target.value)}
                                        placeholder="e.g. 1234 (blank = open)"
                                    />
                                </div>
                            </div>

                            <div className="auction-team-style-row">
                                <div className="auction-color-picker">
                                    <span className="auction-style-lbl">Colour:</span>
                                    {PRESET_TEAM_COLORS.map((hex) => (
                                        <button
                                            key={hex}
                                            type="button"
                                            className={`auction-color-swatch ${teamFormColor === hex ? 'active' : ''}`}
                                            style={{ backgroundColor: hex }}
                                            onClick={() => setTeamFormColor(hex)}
                                            aria-label={`Select team color ${hex}`}
                                        />
                                    ))}
                                    <input
                                        type="color"
                                        value={teamFormColor}
                                        onChange={(e) => setTeamFormColor(e.target.value)}
                                        aria-label="Custom team color"
                                        className="auction-color-input"
                                    />
                                </div>

                                <div className="auction-logo-upload">
                                    <label className="auction-mini-chip-btn" style={{ cursor: 'pointer' }}>
                                        {isUploadingLogo ? 'Uploading...' : teamFormLogoUrl ? 'Change Logo' : 'Upload Logo'}
                                        <input
                                            type="file"
                                            accept="image/*"
                                            onChange={handleLogoFileChange}
                                            disabled={isUploadingLogo}
                                            style={{ display: 'none' }}
                                        />
                                    </label>
                                    {teamFormLogoUrl && (
                                        <button
                                            type="button"
                                            className="auction-mini-chip-btn"
                                            onClick={() => setTeamFormLogoUrl('')}
                                        >
                                            Remove Logo
                                        </button>
                                    )}
                                </div>
                            </div>

                            {newTeamError && <div className="auction-inline-error">{newTeamError}</div>}

                            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.5rem' }}>
                                <Button
                                    type="button"
                                    variant="secondary"
                                    disabled={isUploadingLogo}
                                    onClick={handleSaveNewTournamentTeam}
                                >
                                    {editingNewTeamId ? 'Save Team Changes' : '+ Add Tournament Team'}
                                </Button>
                                {editingNewTeamId && (
                                    <Button type="button" variant="secondary" onClick={handleCancelEditNewTeam}>
                                        Cancel Edit
                                    </Button>
                                )}
                            </div>
                        </div>

                        {newTournamentTeams.length === 0 ? (
                            <div className="auction-state-box">
                                Create at least 2 empty teams. Players will join their purchasing teams during the live auction.
                            </div>
                        ) : (
                            <div className="auction-player-list" style={{ marginTop: '0.75rem' }}>
                                {newTournamentTeams.map((team) => (
                                    <div key={team.id} className="auction-player-row">
                                        <div className="auction-player-info">
                                            <TeamAvatar
                                                name={team.name}
                                                logoUrl={team.logoUrl}
                                                color={team.color}
                                                size="38px"
                                                fontSize="0.92rem"
                                            />
                                            <div className="auction-player-meta">
                                                <div className="auction-player-name">{team.name}</div>
                                                <div className="auction-player-sub">
                                                    Purse: ₹{team.purse} • 0 players{team.ownerPin ? ` • PIN: ${team.ownerPin}` : ''}
                                                </div>
                                            </div>
                                        </div>
                                        <div style={{ display: 'flex', gap: '0.4rem' }}>
                                            <button
                                                type="button"
                                                className="auction-player-action-btn"
                                                onClick={() => handleEditNewTournamentTeam(team)}
                                            >
                                                Edit
                                            </button>
                                            <button
                                                type="button"
                                                className="auction-player-action-btn remove"
                                                onClick={() => handleRemoveNewTournamentTeam(team.id)}
                                            >
                                                Remove
                                            </button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </>
                ) : mode === 'tournament' ? (
                    !currentUser?.uid ? (
                        <div className="auction-state-box">
                            Sign in to load tournaments you own.
                        </div>
                    ) : !selectedTournament ? (
                        <div className="auction-state-box">
                            Select a tournament in Step 1 to preview its teams.
                        </div>
                    ) : tournamentTeams.length > 0 ? (
                        <div className="auction-tournament-teams">
                            {tournamentTeams.map((team) => (
                                <div key={team.id || team.name} className="auction-tournament-team-item">
                                    <TeamAvatar
                                        name={team.name}
                                        logoUrl={team.logoUrl}
                                        color={team.color}
                                        size="32px"
                                        fontSize="0.85rem"
                                    />
                                    <span className="auction-tournament-team-name">{team.name}</span>
                                </div>
                            ))}
                        </div>
                    ) : (
                        <div className="auction-state-box" style={{ marginTop: '0.75rem' }}>
                            This tournament has no teams yet. Add at least 2 teams in Tournaments first.
                        </div>
                    )
                ) : (
                    <>
                        <div className="auction-team-add-row">
                            <Input
                                value={teamDraft}
                                onChange={(e) => setTeamDraft(e.target.value)}
                                onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                        e.preventDefault();
                                        handleAddCustomTeams();
                                    }
                                }}
                                placeholder="Team name (or comma-separated names)"
                            />
                            <Button type="button" variant="secondary" onClick={handleAddCustomTeams}>
                                Add Team
                            </Button>
                        </div>

                        {customTeams.length > 0 ? (
                            <div className="auction-team-chips">
                                {customTeams.map((teamName) => (
                                    <span key={teamName} className="auction-team-chip">
                                        <TeamAvatar name={teamName} size="24px" fontSize="0.72rem" />
                                        <span>{teamName}</span>
                                        <button
                                            type="button"
                                            className="auction-team-chip-remove"
                                            onClick={() => handleRemoveCustomTeam(teamName)}
                                            aria-label={`Remove ${teamName}`}
                                        >
                                            ×
                                        </button>
                                    </span>
                                ))}
                            </div>
                        ) : (
                            <div className="auction-state-box">
                                Add at least 2 custom teams to start an independent auction.
                            </div>
                        )}
                    </>
                )}
            </Card>
            )}

            {/* Registered Player Pool (Player Pool Step) */}
            {safeStep === playerPoolStepIndex && (
            <>
            <Card className="auction-setup-card">
                <div className="auction-section-header">
                    <h3 className="auction-section-title">Registered Player Pool</h3>
                    <span className="auction-count-pill">Directory</span>
                </div>

                <div className="auction-search-bar">
                    <input
                        type="search"
                        className="auction-search-input"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search by name, @username, village or city..."
                        aria-label="Search registered players"
                    />
                    {searchQuery && (
                        <Button
                            type="button"
                            variant="secondary"
                            onClick={() => setSearchQuery('')}
                        >
                            Clear
                        </Button>
                    )}
                </div>

                {directoryNotice && !directoryLoading && !directoryError && (
                    <div className="auction-state-box" style={{ marginBottom: '0.75rem' }}>
                        {directoryNotice}
                    </div>
                )}

                {directoryLoading ? (
                    <div className="auction-state-box">Loading registered players...</div>
                ) : directoryError ? (
                    <div className="auction-state-box error">
                        <div>{directoryError}</div>
                        <Button
                            type="button"
                            variant="secondary"
                            style={{ marginTop: '0.65rem' }}
                            onClick={() => loadDirectoryPage({ prefix: searchQuery, cursor: null, append: false })}
                        >
                            Retry
                        </Button>
                    </div>
                ) : directoryPlayers.length === 0 ? (
                    <div className="auction-state-box">
                        {activePrefix
                            ? `No registered players found matching "${activePrefix.trim()}".`
                            : 'No searchable registered players found.'}
                    </div>
                ) : (
                    <>
                        <div className="auction-player-list">
                            {directoryPlayers.map((player) => {
                                const isAdded = selectedPlayerIds.has(player.id);
                                const stats = playerStatsMap.get(player.id) || { matches: 0, runs: 0, wickets: 0 };
                                return (
                                    <div
                                        key={player.id}
                                        className={`auction-player-row ${isAdded ? 'selected' : ''}`}
                                    >
                                        <div className="auction-player-info">
                                            <TeamAvatar
                                                name={player.name}
                                                logoUrl={player.profilePhotoUrl}
                                                size="40px"
                                                fontSize="0.95rem"
                                            />
                                            <div className="auction-player-meta">
                                                <div className="auction-player-name">{player.name}</div>
                                                <div className="auction-player-sub">
                                                    {[
                                                        player.username ? `@${player.username}` : 'Registered Player',
                                                        player.village || player.city || null
                                                    ].filter(Boolean).join(' • ')}
                                                </div>
                                                <div className="auction-player-stats">
                                                    <span>{stats.matches} M</span>
                                                    <span>•</span>
                                                    <span>{stats.runs} Runs</span>
                                                    <span>•</span>
                                                    <span>{stats.wickets} Wkts</span>
                                                </div>
                                            </div>
                                        </div>
                                        <button
                                            type="button"
                                            className={`auction-player-action-btn ${isAdded ? 'added' : 'add'}`}
                                            onClick={() => handleToggleRegisteredPlayer(player)}
                                        >
                                            {isAdded ? 'Added ✓' : '+ Add'}
                                        </button>
                                    </div>
                                );
                            })}
                        </div>

                        {hasMore && (
                            <div className="auction-load-more-wrap">
                                <Button
                                    type="button"
                                    variant="secondary"
                                    disabled={loadingMore}
                                    onClick={() => loadDirectoryPage({
                                        prefix: activePrefix,
                                        cursor: nextCursor,
                                        append: true
                                    })}
                                >
                                    {loadingMore ? 'Loading more...' : 'Load More Players'}
                                </Button>
                            </div>
                        )}
                    </>
                )}

                {/* Secondary Manual / Guest Player Fallback */}
                <div className="auction-manual-toggle">
                    <button
                        type="button"
                        className="auction-manual-btn"
                        onClick={() => setShowManualAdd((prev) => !prev)}
                    >
                        {showManualAdd ? 'Hide manual / guest player entry' : '+ Add manual / guest players'}
                    </button>

                    {showManualAdd && (
                        <div style={{ marginTop: '0.75rem' }}>
                            <div className="auction-team-add-row">
                                <Input
                                    value={manualNamesInput}
                                    onChange={(e) => setManualNamesInput(e.target.value)}
                                    placeholder="Enter guest names (comma-separated)"
                                />
                                <Button type="button" variant="secondary" onClick={handleAddManualPlayers}>
                                    Add Guests
                                </Button>
                            </div>
                        </div>
                    )}
                </div>
            </Card>

            {/* Compact Selected Players Summary on Player Pool Step */}
            <Card className="auction-setup-card">
                <div className="auction-section-header">
                    <h3 className="auction-section-title">Selected Players</h3>
                    <span className="auction-count-pill">{selectedPlayers.length} Selected</span>
                </div>
                {selectedPlayers.length === 0 ? (
                    <div className="auction-state-box">
                        Select at least 1 player from the directory above to continue.
                    </div>
                ) : (
                    <div className="auction-team-chips">
                        {selectedPlayers.map((player) => (
                            <span key={player.id} className="auction-team-chip">
                                <TeamAvatar
                                    name={player.name}
                                    logoUrl={player.profilePhotoUrl}
                                    size="24px"
                                    fontSize="0.72rem"
                                />
                                <span>{player.name}</span>
                                <button
                                    type="button"
                                    className="auction-team-chip-remove"
                                    onClick={() => handleRemoveSelectedPlayer(player.id)}
                                    aria-label={`Remove ${player.name}`}
                                >
                                    ×
                                </button>
                            </span>
                        ))}
                    </div>
                )}
            </Card>
            </>
            )}

            {/* Selected Player Pool & Pricing (Pricing Step) */}
            {safeStep === pricingStepIndex && (
            <Card className="auction-setup-card">
                <div className="auction-section-header">
                    <h3 className="auction-section-title">Selected Auction Pool</h3>
                    <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                        <span className="auction-count-pill">{selectedPlayers.length} Selected</span>
                        {unassignedPlayers.length > 0 && (
                            <span className="auction-warn-pill">{unassignedPlayers.length} Unassigned</span>
                        )}
                    </div>
                </div>

                {selectedPlayers.length > 0 && (
                    <div className="auction-bulk-bar">
                        <div className="auction-bulk-select-btns">
                            <button
                                type="button"
                                className="auction-mini-chip-btn"
                                onClick={() => setBulkSelectedIds(new Set(selectedPlayers.map((p) => p.id)))}
                            >
                                Select All
                            </button>
                            {unassignedPlayers.length > 0 && (
                                <button
                                    type="button"
                                    className="auction-mini-chip-btn"
                                    onClick={() => setBulkSelectedIds(new Set(unassignedPlayers.map((p) => p.id)))}
                                >
                                    Select Unassigned ({unassignedPlayers.length})
                                </button>
                            )}
                            {bulkSelectedIds.size > 0 && (
                                <button
                                    type="button"
                                    className="auction-mini-chip-btn"
                                    onClick={() => setBulkSelectedIds(new Set())}
                                >
                                    Clear ({bulkSelectedIds.size})
                                </button>
                            )}
                        </div>

                        {priceCategories.length > 0 && (
                            <div className="auction-bulk-assign-row">
                                <select
                                    className="auction-select compact"
                                    value={bulkCategoryId}
                                    onChange={(e) => setBulkCategoryId(e.target.value)}
                                    aria-label="Bulk price category"
                                >
                                    {priceCategories.map((cat) => (
                                        <option key={cat.id} value={cat.id}>
                                            {cat.name} (₹{cat.basePrice})
                                        </option>
                                    ))}
                                </select>
                                <Button
                                    type="button"
                                    variant="secondary"
                                    disabled={bulkSelectedIds.size === 0 || !bulkCategoryId}
                                    onClick={handleAssignBulkCategory}
                                >
                                    Assign ({bulkSelectedIds.size})
                                </Button>
                            </div>
                        )}
                    </div>
                )}

                {selectedPlayers.length === 0 ? (
                    <div className="auction-state-box">
                        No players selected yet. Add registered players from the directory above.
                    </div>
                ) : (
                    <div className="auction-player-list">
                        {selectedPlayers.map((player) => {
                            const stats = player.isRegistered
                                ? (playerStatsMap.get(player.id) || { matches: 0, runs: 0, wickets: 0 })
                                : null;
                            const pricing = resolvePlayerPricing(player, priceCategories);
                            const isChecked = bulkSelectedIds.has(player.id);
                            const isEditingOverride = editingOverrideId === player.id;

                            return (
                                <div
                                    key={player.id}
                                    className={`auction-player-row pool ${!pricing.valid ? 'unassigned' : ''} ${isChecked ? 'selected' : ''}`}
                                >
                                    <div className="auction-pool-top-row">
                                        <div className="auction-player-info">
                                            <input
                                                type="checkbox"
                                                className="auction-pool-checkbox"
                                                checked={isChecked}
                                                onChange={() => toggleBulkPlayer(player.id)}
                                                aria-label={`Select ${player.name} for bulk pricing`}
                                            />
                                            <TeamAvatar
                                                name={player.name}
                                                logoUrl={player.profilePhotoUrl}
                                                size="36px"
                                                fontSize="0.88rem"
                                            />
                                            <div className="auction-player-meta">
                                                <div className="auction-player-name">{player.name}</div>
                                                <div className="auction-player-sub">
                                                    {player.username
                                                        ? `@${player.username}`
                                                        : player.isRegistered
                                                            ? 'Registered Player'
                                                            : 'Guest / Manual Player'}
                                                </div>
                                                {stats && (
                                                    <div className="auction-player-stats">
                                                        <span>{stats.matches} M</span>
                                                        <span>•</span>
                                                        <span>{stats.runs} Runs</span>
                                                        <span>•</span>
                                                        <span>{stats.wickets} Wkts</span>
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                        <button
                                            type="button"
                                            className="auction-player-action-btn remove"
                                            onClick={() => handleRemoveSelectedPlayer(player.id)}
                                        >
                                            Remove
                                        </button>
                                    </div>

                                    <div className="auction-pool-price-row">
                                        <div className="auction-pool-price-status">
                                            {pricing.valid ? (
                                                <span className={`auction-price-badge ${pricing.isCustom ? 'custom' : 'assigned'}`}>
                                                    {pricing.isCustom
                                                        ? `Custom • ₹${pricing.basePrice}`
                                                        : `${pricing.categoryName} • ₹${pricing.basePrice}`}
                                                </span>
                                            ) : (
                                                <span className="auction-price-badge missing">
                                                    Price Required
                                                </span>
                                            )}
                                        </div>

                                        <div className="auction-pool-price-controls">
                                            {priceCategories.length > 0 && (
                                                <select
                                                    className="auction-select mini"
                                                    value={player.categoryId || ''}
                                                    onChange={(e) => handleAssignPlayerCategory(player.id, e.target.value)}
                                                    aria-label={`Price category for ${player.name}`}
                                                >
                                                    <option value="">Select Tier...</option>
                                                    {priceCategories.map((cat) => (
                                                        <option key={cat.id} value={cat.id}>
                                                            {cat.name} (₹{cat.basePrice})
                                                        </option>
                                                    ))}
                                                </select>
                                            )}

                                            {isEditingOverride ? (
                                                <div className="auction-override-editor">
                                                    <input
                                                        type="number"
                                                        min="0"
                                                        className="auction-inline-input price"
                                                        value={overrideDraft}
                                                        onChange={(e) => setOverrideDraft(e.target.value)}
                                                        placeholder="₹"
                                                        aria-label={`Custom base price for ${player.name}`}
                                                    />
                                                    <button
                                                        type="button"
                                                        className="auction-player-action-btn add"
                                                        onClick={() => handleSaveOverride(player.id)}
                                                    >
                                                        Save
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className="auction-player-action-btn"
                                                        onClick={() => setEditingOverrideId(null)}
                                                    >
                                                        Cancel
                                                    </button>
                                                </div>
                                            ) : (
                                                <>
                                                    <button
                                                        type="button"
                                                        className="auction-player-action-btn"
                                                        onClick={() => handleStartOverride(player, pricing.basePrice)}
                                                    >
                                                        {pricing.isCustom ? 'Edit Custom' : 'Custom ₹'}
                                                    </button>
                                                    {pricing.isCustom && (
                                                        <button
                                                            type="button"
                                                            className="auction-player-action-btn"
                                                            onClick={() => handleClearOverride(player.id)}
                                                        >
                                                            Reset
                                                        </button>
                                                    )}
                                                </>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </Card>
            )}

            {/* Review & Start Step */}
            {isLastStep && (
                <Card className="auction-setup-card">
                    <div className="auction-section-header">
                        <h3 className="auction-section-title">Review Auction Setup</h3>
                        <span className="auction-count-pill">Ready</span>
                    </div>

                    <div className="auction-review-grid">
                        <div className="auction-review-item">
                            <span className="auction-review-lbl">Auction Mode</span>
                            <strong className="auction-review-val">
                                {mode === 'new-tournament'
                                    ? 'New Tournament Auction'
                                    : mode === 'tournament'
                                        ? 'Existing Tournament Auction'
                                        : 'Independent Auction'}
                            </strong>
                        </div>
                        <div className="auction-review-item">
                            <span className="auction-review-lbl">Auction Name</span>
                            <strong className="auction-review-val">
                                {auctionName.trim() || (
                                    mode === 'new-tournament' && tournamentMeta.name.trim()
                                        ? `${tournamentMeta.name.trim()} Auction`
                                        : mode === 'tournament' && selectedTournament
                                            ? `${selectedTournament.name} Auction`
                                            : 'Player Auction'
                                )}
                            </strong>
                        </div>
                        <div className="auction-review-item">
                            <span className="auction-review-lbl">Default Purse</span>
                            <strong className="auction-review-val">₹{budget}</strong>
                        </div>
                        <div className="auction-review-item">
                            <span className="auction-review-lbl">Player Pool</span>
                            <strong className="auction-review-val">{selectedPlayers.length} Players</strong>
                        </div>
                    </div>

                    {mode === 'new-tournament' && (
                        <div className="auction-review-section">
                            <div className="auction-review-subhead">Tournament Details</div>
                            <div className="auction-review-detail-line">
                                <strong>{tournamentMeta.name.trim()}</strong>
                                {tournamentMeta.season.trim() ? ` • Season ${tournamentMeta.season.trim()}` : ''}
                                {tournamentMeta.groundName.trim() ? ` • ${tournamentMeta.groundName.trim()}` : ''}
                                {tournamentMeta.groundLocation.trim() ? ` (${tournamentMeta.groundLocation.trim()})` : ''}
                            </div>
                        </div>
                    )}

                    {mode === 'tournament' && selectedTournament && (
                        <div className="auction-review-section">
                            <div className="auction-review-subhead">Linked Tournament</div>
                            <div className="auction-review-detail-line">
                                <strong>{selectedTournament.name}</strong>
                            </div>
                        </div>
                    )}

                    <div className="auction-review-section">
                        <div className="auction-review-subhead">
                            Teams ({mode === 'new-tournament' ? newTournamentTeams.length : mode === 'tournament' ? tournamentTeams.length : customTeams.length})
                        </div>
                        <div className="auction-team-chips">
                            {(mode === 'new-tournament'
                                ? newTournamentTeams
                                : mode === 'tournament'
                                    ? tournamentTeams
                                    : customTeams.map((name) => ({ id: name, name, purse: budget }))
                            ).map((team) => (
                                <span key={team.id || team.name} className="auction-team-chip">
                                    <TeamAvatar
                                        name={team.name}
                                        logoUrl={team.logoUrl}
                                        color={team.color}
                                        size="24px"
                                        fontSize="0.72rem"
                                    />
                                    <span>{team.name}</span>
                                    <span style={{ color: 'var(--text-secondary)', fontSize: '0.76rem' }}>
                                        ₹{team.purse ?? budget}
                                    </span>
                                </span>
                            ))}
                        </div>
                    </div>

                    <div className="auction-review-section">
                        <div className="auction-review-subhead">Players &amp; Base Prices ({selectedPlayers.length})</div>
                        <div className="auction-review-players">
                            {selectedPlayers.map((player) => {
                                const pricing = resolvePlayerPricing(player, priceCategories);
                                return (
                                    <div key={player.id} className="auction-review-player-row">
                                        <span>{player.name}</span>
                                        <span className="auction-review-player-price">
                                            {pricing.isCustom ? 'Custom • ' : pricing.categoryName ? `${pricing.categoryName} • ` : ''}
                                            ₹{pricing.basePrice ?? 0}
                                        </span>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </Card>
            )}

            {error && <div className="auction-error-banner">{error}</div>}

            <div className="auction-wizard-nav">
                {!isFirstStep && (
                    <Button type="button" variant="secondary" onClick={handleBackStep}>
                        ← Back
                    </Button>
                )}
                {!isLastStep ? (
                    <Button type="button" onClick={handleNextStep} style={{ flex: 1 }}>
                        Continue →
                    </Button>
                ) : (
                    <Button type="submit" style={{ flex: 1 }}>
                        Start Auction ({selectedPlayers.length} Players)
                    </Button>
                )}
            </div>
        </form>
    );
};
